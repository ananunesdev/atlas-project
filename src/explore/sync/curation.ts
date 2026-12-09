import { load as loadAtlasData } from '../../storage';
import type { Note } from '../../types';
import { THEME_NAME_BY_ID } from '../data';
import {
  createExploreSnapshot,
  formatPublishedDate,
  loadExploreStore,
  loadExploreSyncCache,
  saveExploreStore,
  saveExploreSyncCache,
  weeklyBookToExploreItem,
} from '../storage';
import type {
  ExploreContentType,
  ExploreCurationMethod,
  ExploreItem,
  ExploreItemSnapshot,
  ExploreStore,
  ExploreSyncedCache,
  ExploreThemeId,
  WeeklyBookEntry,
} from '../types';
import {
  compareCandidatesDeterministic,
  computeTokenOverlap,
  dedupeCuratedCandidates,
  extractSalientSubjectTokens,
  normalizeTitleForDedupe,
} from './dedupe';
import {
  assessCategorySpecificQuality,
  assessRecordQuality,
  buildHybridEditorialNote,
  buildTransparentEditorialNote,
  fuseSemanticScoreBreakdown,
  isPortugueseRecord,
  scoreCuratedCandidate,
  validateSemanticItemAssessment,
} from './scoring';
import { SOURCE_BY_ID } from './sources';
import { classifyRecordThemes } from './themes';
import type {
  CurationOptions,
  CurationResult,
  CurationStatsByCategory,
  CuratedRejectionEntry,
  CuratedSyncCandidate,
  ExploreSourceId,
  NormalizedSyncRecord,
  RelevanceScoreBreakdown,
  SemanticCurationStats,
  SemanticEvaluationCandidateInput,
  SemanticItemAssessment,
  SyncCacheMergeResult,
  ThemeMatchResult,
} from './types';

const DEFAULT_MAX_PER_CATEGORY = 7;
const DEFAULT_MAX_PER_SOURCE_PER_CATEGORY = 3;
const DEFAULT_MIN_RELEVANCE_SCORE = 44;

const CATEGORY_ORDER: ReadonlyArray<ExploreContentType> = [
  'noticia',
  'artigo',
  'podcast',
  'video',
  'livro',
];

const ALL_THEME_IDS: ReadonlyArray<ExploreThemeId> = [
  'historia-cultura',
  'sociedade-politica',
  'psicologia-comportamento',
  'arte-literatura',
  'ciencia-tecnologia',
  'filosofia-pensamento',
  'atualidades-mundo',
];

function fnv1aHexPair(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i += 1) {
    const code = input.charCodeAt(i);
    h1 ^= code;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= code + ((i + 1) & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  const part1 = (h1 >>> 0).toString(16).padStart(8, '0');
  const part2 = (h2 >>> 0).toString(16).padStart(8, '0');
  return `${part1}${part2}`;
}

export function buildStableSyncedItemId(
  sourceId: ExploreSourceId,
  externalId: string,
): string {
  const cleanExt = externalId.trim();
  if (/^[A-Za-z0-9_-]{1,40}$/.test(cleanExt)) {
    return `sync:${sourceId}:${cleanExt}`;
  }
  return `sync:${sourceId}:${fnv1aHexPair(`${sourceId}:${cleanExt}`)}`;
}

interface ExistingSyncedIdentity {
  id: string;
  createdAt: string;
}

function collectExistingSyncedIdentities(
  existingCache?: ExploreSyncedCache,
  existingStore?: ExploreStore,
): Map<string, ExistingSyncedIdentity> {
  const byLookupKey = new Map<string, ExistingSyncedIdentity>();

  const registerItem = (item: Pick<ExploreItem, 'id' | 'createdAt' | 'origin' | 'syncMeta'>) => {
    if (item.origin !== 'synced') return;
    const identity: ExistingSyncedIdentity = {
      id: item.id,
      createdAt: item.createdAt,
    };
    if (item.syncMeta?.dedupeKey && !byLookupKey.has(`dedupe:${item.syncMeta.dedupeKey}`)) {
      byLookupKey.set(`dedupe:${item.syncMeta.dedupeKey}`, identity);
    }
    if (
      item.syncMeta?.provider &&
      item.syncMeta?.canonicalUrl &&
      !byLookupKey.has(`url:${item.syncMeta.provider}:${item.syncMeta.canonicalUrl}`)
    ) {
      byLookupKey.set(
        `url:${item.syncMeta.provider}:${item.syncMeta.canonicalUrl}`,
        identity,
      );
    }
  };

  if (existingCache) {
    for (const item of existingCache.items) {
      registerItem(item);
    }
    if (existingCache.weeklyBook) {
      registerItem(weeklyBookToExploreItem(existingCache.weeklyBook));
    }
  }

  if (existingStore) {
    for (const entry of existingStore.savedEntries) {
      if (entry.snapshot) {
        registerItem(entry.snapshot);
      }
    }
    if (existingStore.preservedSnapshots) {
      for (const snap of Object.values(existingStore.preservedSnapshots)) {
        registerItem(snap);
      }
    }
  }

  return byLookupKey;
}

function resolveStableIdentity(
  record: NormalizedSyncRecord,
  existingMap: Map<string, ExistingSyncedIdentity>,
  fallbackTimestamp: string,
): ExistingSyncedIdentity {
  const dedupeKey = `${record.sourceId}:${record.externalId}`;
  const byDedupe = existingMap.get(`dedupe:${dedupeKey}`);
  if (byDedupe) return byDedupe;

  if (record.canonicalUrl) {
    const byUrl = existingMap.get(`url:${record.sourceId}:${record.canonicalUrl}`);
    if (byUrl) return byUrl;
  }

  return {
    id: buildStableSyncedItemId(record.sourceId, record.externalId),
    createdAt: fallbackTimestamp,
  };
}

function resolveSourceDiversityKey(candidate: CuratedSyncCandidate): {
  key: string;
  cap: number;
} {
  const { record } = candidate;
  const def = SOURCE_BY_ID.get(record.sourceId);
  // Multi-show / multi-author catalog APIs represent distinct shows/authors in sourceName
  if (
    (record.sourceId === 'apple-podcasts' || record.sourceId === 'open-library') &&
    def &&
    record.sourceName !== def.name
  ) {
    return {
      key: `${record.sourceId}:outlet:${record.sourceName.toLowerCase()}`,
      cap: 2,
    };
  }
  return {
    key: record.sourceId,
    cap: Number.POSITIVE_INFINITY,
  };
}

function selectDiverseCategoryCandidates(
  pool: ReadonlyArray<CuratedSyncCandidate>,
  maxPerCategory: number,
  maxPerSourcePerCategory: number,
  globalThemeCounts: Map<ExploreThemeId, number>,
): {
  selected: CuratedSyncCandidate[];
  rejected: CuratedRejectionEntry[];
} {
  const remaining = [...pool].sort(compareCandidatesDeterministic);
  const selected: CuratedSyncCandidate[] = [];
  const rejected: CuratedRejectionEntry[] = [];
  const sourceCounts = new Map<string, number>();
  const categoryThemeCounts = new Map<ExploreThemeId, number>();
  const selectedSubjectTokenList: Array<{ tokens: string[]; numsKey: string }> =
    [];
  const subjectTokensById = new Map<string, string[]>(
    remaining.map((c) => [c.record.id, extractSalientSubjectTokens(c.record)]),
  );

  while (remaining.length > 0 && selected.length < maxPerCategory) {
    let bestIdx = -1;
    let bestPriority = Number.NEGATIVE_INFINITY;
    const similarIndicesToDrop: number[] = [];

    for (let i = 0; i < remaining.length; i += 1) {
      const candidate = remaining[i];
      const candTokens = subjectTokensById.get(candidate.record.id) ?? [];
      const candNums = candTokens.filter((t) => /^\d+$/.test(t)).join(',');

      // Evita repetição muito próxima de assunto dentro da mesma categoria
      let maxOverlap = 0;
      let tooSimilar = false;
      for (const kept of selectedSubjectTokenList) {
        const overlap = computeTokenOverlap(candTokens, kept.tokens);
        if (overlap.jaccard > maxOverlap) maxOverlap = overlap.jaccard;
        if (
          candNums === kept.numsKey &&
          (overlap.jaccard >= 0.62 ||
            (overlap.sharedCount >= 4 && overlap.containment >= 0.78))
        ) {
          tooSimilar = true;
          break;
        }
      }
      if (tooSimilar) {
        similarIndicesToDrop.push(i);
        continue;
      }

      const div = resolveSourceDiversityKey(candidate);
      const effectiveCap = Math.min(maxPerSourcePerCategory, div.cap);
      const usedFromSource = sourceCounts.get(div.key) ?? 0;

      if (usedFromSource >= effectiveCap) {
        continue;
      }

      const sourceNoveltyBonus =
        usedFromSource === 0 ? 7 : usedFromSource === 1 ? 1 : -5;
      const primaryTheme = candidate.themeMatches[0]?.themeId;
      const catThemeUsed = primaryTheme
        ? (categoryThemeCounts.get(primaryTheme) ?? 0)
        : 0;
      const globalThemeUsed = primaryTheme
        ? (globalThemeCounts.get(primaryTheme) ?? 0)
        : 0;

      const themeDiversityBonus = !primaryTheme
        ? 0
        : (catThemeUsed === 0 ? 5 : -Math.min(5, catThemeUsed * 2)) +
          (globalThemeUsed === 0
            ? 3
            : globalThemeUsed >= 4
              ? -Math.min(4, globalThemeUsed - 3)
              : 0);

      const subjectRepetitionPenalty = maxOverlap >= 0.38 ? -8 : 0;
      const portugueseBookPriority =
        candidate.record.type === 'livro' && isPortugueseRecord(candidate.record)
          ? 4
          : 0;

      const priority =
        candidate.scoreBreakdown.total +
        sourceNoveltyBonus +
        themeDiversityBonus +
        subjectRepetitionPenalty +
        portugueseBookPriority;

      if (
        priority > bestPriority ||
        (priority === bestPriority &&
          bestIdx >= 0 &&
          compareCandidatesDeterministic(candidate, remaining[bestIdx]) < 0)
      ) {
        bestPriority = priority;
        bestIdx = i;
      }
    }

    // Remove itens descartados por similaridade de assunto de trás para frente
    if (similarIndicesToDrop.length > 0) {
      for (let k = similarIndicesToDrop.length - 1; k >= 0; k -= 1) {
        const dropIdx = similarIndicesToDrop[k];
        const [dropped] = remaining.splice(dropIdx, 1);
        rejected.push({
          recordId: dropped.record.id,
          sourceId: dropped.record.sourceId,
          type: dropped.record.type,
          title: dropped.record.title,
          reason: 'similar_subject',
          detail:
            'Assunto muito semelhante a outro item já selecionado nesta categoria.',
        });
        if (bestIdx > dropIdx) bestIdx -= 1;
        else if (bestIdx === dropIdx) bestIdx = -1;
      }
    }

    if (bestIdx === -1) {
      break;
    }

    const [chosen] = remaining.splice(bestIdx, 1);
    const div = resolveSourceDiversityKey(chosen);
    sourceCounts.set(div.key, (sourceCounts.get(div.key) ?? 0) + 1);
    if (chosen.themeMatches[0]) {
      const tid = chosen.themeMatches[0].themeId;
      categoryThemeCounts.set(tid, (categoryThemeCounts.get(tid) ?? 0) + 1);
      globalThemeCounts.set(tid, (globalThemeCounts.get(tid) ?? 0) + 1);
    }
    const chosenTokens = subjectTokensById.get(chosen.record.id) ?? [];
    selectedSubjectTokenList.push({
      tokens: chosenTokens,
      numsKey: chosenTokens.filter((t) => /^\d+$/.test(t)).join(','),
    });
    selected.push(chosen);
  }

  for (const leftover of remaining) {
    const div = resolveSourceDiversityKey(leftover);
    const effectiveCap = Math.min(maxPerSourcePerCategory, div.cap);
    const hitCap = (sourceCounts.get(div.key) ?? 0) >= effectiveCap;
    rejected.push({
      recordId: leftover.record.id,
      sourceId: leftover.record.sourceId,
      type: leftover.record.type,
      title: leftover.record.title,
      reason: hitCap ? 'source_cap_reached' : 'category_limit_reached',
      detail: hitCap
        ? `Limite de diversidade da fonte atingido nesta categoria (${effectiveCap}).`
        : `Limite máximo da categoria atingido (${maxPerCategory}).`,
    });
  }

  selected.sort(compareCandidatesDeterministic);
  return { selected, rejected };
}

export function getIsoWeekKey(input: Date | string): string {
  const parsed = input instanceof Date ? new Date(input.getTime()) : new Date(input);
  const d = Number.isNaN(parsed.getTime()) ? new Date() : parsed;
  const utc = new Date(
    Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()),
  );
  const dayNum = utc.getUTCDay() || 7;
  utc.setUTCDate(utc.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(utc.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(
    ((utc.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7,
  );
  return `${utc.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

function pickPreferredBookCandidate(
  candidatePool: ReadonlyArray<CuratedSyncCandidate>,
): CuratedSyncCandidate | undefined {
  if (candidatePool.length === 0) return undefined;
  const topOverall = candidatePool[0];
  const topPortuguese = candidatePool.find((c) => isPortugueseRecord(c.record));

  if (
    topPortuguese &&
    (topPortuguese.scoreBreakdown.total >= 60 ||
      topOverall.scoreBreakdown.total - topPortuguese.scoreBreakdown.total <= 12)
  ) {
    if (!topPortuguese.record.coverUrl) {
      const portugueseWithCover = candidatePool.find(
        (c) =>
          isPortugueseRecord(c.record) &&
          Boolean(c.record.coverUrl) &&
          topPortuguese.scoreBreakdown.total - c.scoreBreakdown.total <= 5,
      );
      if (portugueseWithCover) {
        return portugueseWithCover;
      }
    }
    return topPortuguese;
  }

  if (!topOverall.record.coverUrl) {
    const overallWithCover = candidatePool.find(
      (c) =>
        Boolean(c.record.coverUrl) &&
        topOverall.scoreBreakdown.total - c.scoreBreakdown.total <= 4,
    );
    if (overallWithCover) {
      return overallWithCover;
    }
  }

  return topOverall;
}

function selectWeeklyBookCandidate(
  selectedCandidates: ReadonlyArray<CuratedSyncCandidate>,
  existingCache?: ExploreSyncedCache,
  referenceDate: Date = new Date(),
): CuratedSyncCandidate | undefined {
  const bookCandidates = selectedCandidates.filter(
    (c) => c.record.type === 'livro',
  );
  if (bookCandidates.length === 0) return undefined;

  const sortedBooks = [...bookCandidates].sort(compareCandidatesDeterministic);
  const currentWeekKey = getIsoWeekKey(referenceDate);

  const excludedIds = new Set<string>();
  const excludedTitles = new Set<string>();

  const prevBook = existingCache?.weeklyBook;
  if (prevBook && prevBook.origin === 'synced') {
    const prevBookWeek = getIsoWeekKey(
      prevBook.syncMeta?.lastSyncedAt || prevBook.createdAt,
    );
    if (prevBookWeek !== currentWeekKey) {
      excludedIds.add(prevBook.id);
      excludedTitles.add(normalizeTitleForDedupe(prevBook.title));
    }
  }

  if (existingCache?.weeklyBookHistory?.length) {
    const prevWeekEntry = existingCache.weeklyBookHistory.find(
      (entry) => entry.weekKey !== currentWeekKey,
    );
    if (prevWeekEntry) {
      excludedIds.add(prevWeekEntry.id);
      excludedTitles.add(normalizeTitleForDedupe(prevWeekEntry.title));
    }
  }

  const nonRepeatingPool =
    excludedIds.size > 0 || excludedTitles.size > 0
      ? sortedBooks.filter(
          (c) =>
            !excludedIds.has(c.item.id) &&
            !excludedTitles.has(normalizeTitleForDedupe(c.item.title)),
        )
      : sortedBooks;

  const candidatePool =
    nonRepeatingPool.length > 0 ? nonRepeatingPool : sortedBooks;
  return pickPreferredBookCandidate(candidatePool);
}

function buildWeeklyBookFromCandidate(
  candidate: CuratedSyncCandidate,
  selectionTimestamp?: string,
): WeeklyBookEntry {
  const { record, item } = candidate;
  const def = SOURCE_BY_ID.get(record.sourceId);
  const cleanSource = def?.name || item.source;
  const author = record.author?.trim() || 'Autoria conforme registro da fonte';

  return {
    id: item.id,
    title: item.title,
    author,
    themeIds: [...item.themeIds],
    summary: item.description,
    editorialNote: item.editorialNote,
    source: cleanSource,
    url: item.url,
    publishedAt: item.publishedAt,
    createdAt: selectionTimestamp || item.createdAt,
    status: 'real',
    origin: 'synced',
    syncMeta: item.syncMeta ? { ...item.syncMeta } : undefined,
    publisher: record.publisher,
    language: record.language,
    coverUrl: record.coverUrl,
    coverKicker: 'Curadoria sincronizada',
    coverEdition:
      record.editionInfo ||
      (item.publishedAt
        ? `Edição · ${formatPublishedDate(item.publishedAt)}`
        : 'Curadoria Atlas'),
  };
}

function createEmptyStats(): CurationStatsByCategory {
  return {
    noticia: {
      inputCount: 0,
      qualifiedCount: 0,
      selectedCount: 0,
      droppedCount: 0,
      sourcesUsed: [],
    },
    artigo: {
      inputCount: 0,
      qualifiedCount: 0,
      selectedCount: 0,
      droppedCount: 0,
      sourcesUsed: [],
    },
    podcast: {
      inputCount: 0,
      qualifiedCount: 0,
      selectedCount: 0,
      droppedCount: 0,
      sourcesUsed: [],
    },
    video: {
      inputCount: 0,
      qualifiedCount: 0,
      selectedCount: 0,
      droppedCount: 0,
      sourcesUsed: [],
    },
    livro: {
      inputCount: 0,
      qualifiedCount: 0,
      selectedCount: 0,
      droppedCount: 0,
      sourcesUsed: [],
    },
  };
}

function createEmptyThemeCoverage(): Record<ExploreThemeId, number> {
  return {
    'historia-cultura': 0,
    'sociedade-politica': 0,
    'psicologia-comportamento': 0,
    'arte-literatura': 0,
    'ciencia-tecnologia': 0,
    'filosofia-pensamento': 0,
    'atualidades-mundo': 0,
  };
}

interface DeterministicStageEntry {
  record: NormalizedSyncRecord;
  themeMatches: ThemeMatchResult[];
  themeIds: ExploreThemeId[];
  baselineBreakdown: RelevanceScoreBreakdown;
}

function isPromiseLike(value: unknown): value is PromiseLike<unknown> {
  return (
    Boolean(value) &&
    (typeof value === 'object' || typeof value === 'function') &&
    typeof (value as { then?: unknown }).then === 'function'
  );
}

function collectRawSemanticEntries(
  rawInput: unknown,
  validIds: ReadonlySet<string>,
): {
  validById: Map<string, SemanticItemAssessment>;
  invalidCount: number;
  containerInvalid: boolean;
} {
  const validById = new Map<string, SemanticItemAssessment>();
  let invalidCount = 0;

  let entries: unknown[];
  if (Array.isArray(rawInput)) {
    entries = rawInput;
  } else if (rawInput && typeof rawInput === 'object') {
    entries = Object.values(rawInput as Record<string, unknown>);
  } else {
    return { validById, invalidCount: 1, containerInvalid: true };
  }

  for (const entry of entries) {
    const check = validateSemanticItemAssessment(entry);
    if (!check.ok || !check.value) {
      invalidCount += 1;
      continue;
    }
    if (!validIds.has(check.value.id) || validById.has(check.value.id)) {
      invalidCount += 1;
      continue;
    }
    validById.set(check.value.id, check.value);
  }

  return { validById, invalidCount, containerInvalid: false };
}

function mergeThemeMatchesWithSemantics(
  baselineMatches: ReadonlyArray<ThemeMatchResult>,
  assessment: SemanticItemAssessment,
): ThemeMatchResult[] {
  const byId = new Map<ExploreThemeId, ThemeMatchResult>(
    baselineMatches.map((m) => [m.themeId, m]),
  );
  return assessment.themeIds.map((themeId) => {
    const existing = byId.get(themeId);
    if (existing) return existing;
    return {
      themeId,
      score: Math.max(4, Math.round(assessment.semanticContextScore)),
      textualScore: 0,
      matchedKeywords: [],
      matchedFields: [],
    };
  });
}

function evaluateDeterministicBaseline(
  records: ReadonlyArray<NormalizedSyncRecord>,
  referenceDate: Date,
  minRelevanceScore: number,
): {
  statsByCategory: CurationStatsByCategory;
  rejected: CuratedRejectionEntry[];
  baselineEntries: DeterministicStageEntry[];
} {
  const statsByCategory = createEmptyStats();
  const rejected: CuratedRejectionEntry[] = [];
  const baselineEntries: DeterministicStageEntry[] = [];

  for (const record of records) {
    statsByCategory[record.type].inputCount += 1;

    const quality = assessRecordQuality(record);
    if (!quality.ok && quality.reason) {
      rejected.push({
        recordId: record.id,
        sourceId: record.sourceId,
        type: record.type,
        title: record.title,
        reason: quality.reason,
        detail: quality.detail,
      });
      continue;
    }

    const themeOutcome = classifyRecordThemes(record);
    if (themeOutcome.rejectedReason) {
      rejected.push({
        recordId: record.id,
        sourceId: record.sourceId,
        type: record.type,
        title: record.title,
        reason: themeOutcome.rejectedReason,
        detail: themeOutcome.diagnosticDetail,
      });
      continue;
    }

    const categoryQuality = assessCategorySpecificQuality(record, referenceDate);
    if (!categoryQuality.ok && categoryQuality.reason) {
      rejected.push({
        recordId: record.id,
        sourceId: record.sourceId,
        type: record.type,
        title: record.title,
        reason: categoryQuality.reason,
        detail: categoryQuality.detail,
      });
      continue;
    }

    const baselineBreakdown = scoreCuratedCandidate(
      record,
      themeOutcome.matches,
      referenceDate,
    );

    if (baselineBreakdown.total < minRelevanceScore) {
      rejected.push({
        recordId: record.id,
        sourceId: record.sourceId,
        type: record.type,
        title: record.title,
        reason: 'below_relevance_threshold',
        detail: `Pontuação ${baselineBreakdown.total}/100 abaixo do mínimo exigido (${minRelevanceScore}).`,
      });
      continue;
    }

    baselineEntries.push({
      record,
      themeMatches: themeOutcome.matches,
      themeIds: themeOutcome.themeIds,
      baselineBreakdown,
    });
  }

  return { statsByCategory, rejected, baselineEntries };
}

function finalizeCurationWithResolvedSemantics(
  baselineEntries: ReadonlyArray<DeterministicStageEntry>,
  statsByCategory: CurationStatsByCategory,
  rejected: CuratedRejectionEntry[],
  options: CurationOptions,
  referenceDate: Date,
  updatedAt: string,
  maxPerCategory: number,
  maxPerSourcePerCategory: number,
  minRelevanceScore: number,
  semanticResolution: {
    attempted: boolean;
    validById: Map<string, SemanticItemAssessment>;
    invalidCount: number;
    error?: string;
  },
): CurationResult {
  const existingIdentities = collectExistingSyncedIdentities(
    options.existingCache,
    options.existingStore,
  );

  const qualified: CuratedSyncCandidate[] = [];
  let appliedCount = 0;
  let fallbackCount = 0;
  let rejectedBySuperficialityCount = 0;

  for (const entry of baselineEntries) {
    const { record } = entry;
    const semantic = semanticResolution.validById.get(record.id);

    let finalBreakdown = entry.baselineBreakdown;
    let finalThemeMatches = entry.themeMatches;
    let finalThemeIds = entry.themeIds;
    let editorialNote = buildTransparentEditorialNote(
      record,
      finalThemeMatches,
      finalBreakdown,
    );
    let curationMethod: ExploreCurationMethod = 'rules';

    if (semantic) {
      const fusion = fuseSemanticScoreBreakdown(
        record,
        entry.baselineBreakdown,
        semantic,
        minRelevanceScore,
      );

      if (fusion.rejectedBySuperficiality) {
        rejectedBySuperficialityCount += 1;
        rejected.push({
          recordId: record.id,
          sourceId: record.sourceId,
          type: record.type,
          title: record.title,
          reason: 'low_intellectual_depth',
          detail: fusion.rejectionDetail,
        });
        continue;
      }

      if (fusion.breakdown.total < minRelevanceScore) {
        rejected.push({
          recordId: record.id,
          sourceId: record.sourceId,
          type: record.type,
          title: record.title,
          reason: 'below_relevance_threshold',
          detail: `Pontuação após fusão semântica (${fusion.breakdown.total}/100) abaixo do mínimo exigido (${minRelevanceScore}).`,
        });
        continue;
      }

      finalBreakdown = fusion.breakdown;
      finalThemeMatches = mergeThemeMatchesWithSemantics(
        entry.themeMatches,
        semantic,
      );
      finalThemeIds = [...semantic.themeIds];
      editorialNote = buildHybridEditorialNote(
        record,
        finalThemeMatches,
        finalBreakdown,
        semantic,
      );
      curationMethod = 'rules+semantic';
      appliedCount += 1;
    } else if (semanticResolution.attempted) {
      fallbackCount += 1;
    }

    const identity = resolveStableIdentity(record, existingIdentities, updatedAt);
    const dedupeKey = `${record.sourceId}:${record.externalId}`;

    const item: ExploreItem = {
      id: identity.id,
      type: record.type,
      themeIds: finalThemeIds,
      title: record.title,
      description: record.description,
      editorialNote,
      source: record.sourceName,
      url: record.url,
      publishedAt: record.publishedAt,
      createdAt: identity.createdAt,
      status: 'real',
      origin: 'synced',
      author: record.author,
      publisher: record.publisher,
      editionInfo: record.editionInfo,
      language: record.language,
      coverUrl: record.coverUrl,
      syncMeta: {
        provider: record.sourceId,
        externalId: record.externalId,
        canonicalUrl: record.canonicalUrl,
        dedupeKey,
        relevanceScore: finalBreakdown.total,
        lastSyncedAt: updatedAt,
        availability: 'active',
        ...(semanticResolution.attempted || curationMethod === 'rules+semantic'
          ? {
              curationMethod,
              ...(curationMethod === 'rules+semantic' &&
              finalBreakdown.baselineTotal !== undefined
                ? {
                    baselineScore: finalBreakdown.baselineTotal,
                    semanticAdjustment: finalBreakdown.semanticAdjustment,
                  }
                : {}),
            }
          : {}),
      },
    };

    qualified.push({
      record,
      item,
      themeMatches: finalThemeMatches,
      scoreBreakdown: finalBreakdown,
      normalizedTitleKey: normalizeTitleForDedupe(record.title),
      ...(semantic ? { semanticAssessment: semantic } : {}),
    });
  }

  const deduped = dedupeCuratedCandidates(qualified);
  rejected.push(...deduped.rejected);

  const selectedCandidates: CuratedSyncCandidate[] = [];
  const globalThemeCounts = new Map<ExploreThemeId, number>();

  for (const category of CATEGORY_ORDER) {
    const categoryPool = deduped.unique.filter((c) => c.record.type === category);
    statsByCategory[category].qualifiedCount = categoryPool.length;

    const { selected, rejected: capRejected } = selectDiverseCategoryCandidates(
      categoryPool,
      maxPerCategory,
      maxPerSourcePerCategory,
      globalThemeCounts,
    );
    rejected.push(...capRejected);
    selectedCandidates.push(...selected);

    statsByCategory[category].selectedCount = selected.length;
    statsByCategory[category].droppedCount =
      statsByCategory[category].inputCount - selected.length;
    statsByCategory[category].sourcesUsed = [
      ...new Set(selected.map((c) => c.record.sourceId)),
    ];
  }

  const themeCoverage = createEmptyThemeCoverage();
  for (const candidate of selectedCandidates) {
    for (const themeId of candidate.item.themeIds) {
      if (ALL_THEME_IDS.includes(themeId)) {
        themeCoverage[themeId] += 1;
      }
    }
  }

  const topBookCandidate = selectWeeklyBookCandidate(
    selectedCandidates,
    options.existingCache,
    referenceDate,
  );
  const weeklyBook =
    options.includeWeeklyBook === false || !topBookCandidate
      ? null
      : buildWeeklyBookFromCandidate(topBookCandidate, updatedAt);

  const resultMethod: ExploreCurationMethod =
    appliedCount > 0 ? 'rules+semantic' : 'rules';

  return {
    items: selectedCandidates.map((c) => c.item),
    weeklyBook,
    updatedAt,
    candidates: selectedCandidates,
    rejected,
    statsByCategory,
    themeCoverage,
    curationMethod: resultMethod,
    ...(semanticResolution.attempted
      ? {
          semanticStats: {
            attempted: true,
            appliedCount,
            fallbackCount,
            invalidCount: semanticResolution.invalidCount,
            rejectedBySuperficialityCount,
            ...(semanticResolution.error
              ? { error: semanticResolution.error }
              : {}),
          },
        }
      : {}),
  };
}

export function curateSyncRecords(
  records: ReadonlyArray<NormalizedSyncRecord>,
  options: CurationOptions = {},
): CurationResult {
  const referenceDate = options.referenceDate ?? new Date();
  const updatedAt = options.updatedAt ?? new Date().toISOString();
  const maxPerCategory = Math.max(
    1,
    options.maxPerCategory ?? DEFAULT_MAX_PER_CATEGORY,
  );
  const maxPerSourcePerCategory = Math.max(
    1,
    options.maxPerSourcePerCategory ?? DEFAULT_MAX_PER_SOURCE_PER_CATEGORY,
  );
  const minRelevanceScore = Math.max(
    0,
    options.minRelevanceScore ?? DEFAULT_MIN_RELEVANCE_SCORE,
  );

  const { statsByCategory, rejected, baselineEntries } =
    evaluateDeterministicBaseline(records, referenceDate, minRelevanceScore);

  const validIds = new Set(baselineEntries.map((e) => e.record.id));
  const validById = new Map<string, SemanticItemAssessment>();
  let attempted = false;
  let invalidCount = 0;
  let semanticError: string | undefined;

  if (options.semanticAssessments !== undefined && baselineEntries.length > 0) {
    attempted = true;
    const collected = collectRawSemanticEntries(
      options.semanticAssessments,
      validIds,
    );
    for (const [k, v] of collected.validById.entries()) validById.set(k, v);
    invalidCount = collected.invalidCount;
    if (collected.containerInvalid) {
      semanticError = 'Estrutura de avaliações semânticas inválida.';
    }
  } else if (options.semanticAdapter && baselineEntries.length > 0) {
    attempted = true;
    const adapterInputs: SemanticEvaluationCandidateInput[] =
      baselineEntries.map((e) => ({
        record: e.record,
        baselineThemeIds: e.themeIds,
        baselineScore: e.baselineBreakdown,
      }));
    try {
      const rawOutput = options.semanticAdapter.evaluate(adapterInputs);
      if (isPromiseLike(rawOutput)) {
        semanticError =
          'Adaptador assíncrono requer curateSyncRecordsWithSemantics; aplicado fallback por regras.';
      } else {
        const collected = collectRawSemanticEntries(rawOutput, validIds);
        for (const [k, v] of collected.validById.entries()) validById.set(k, v);
        invalidCount = collected.invalidCount;
        if (collected.containerInvalid) {
          semanticError = 'Adaptador semântico retornou estrutura inválida.';
        }
      }
    } catch (err) {
      semanticError =
        err instanceof Error
          ? err.message
          : 'Erro inesperado no adaptador semântico.';
    }
  }

  return finalizeCurationWithResolvedSemantics(
    baselineEntries,
    statsByCategory,
    rejected,
    options,
    referenceDate,
    updatedAt,
    maxPerCategory,
    maxPerSourcePerCategory,
    minRelevanceScore,
    {
      attempted,
      validById,
      invalidCount,
      error: semanticError,
    },
  );
}

export async function curateSyncRecordsWithSemantics(
  records: ReadonlyArray<NormalizedSyncRecord>,
  options: CurationOptions = {},
): Promise<CurationResult> {
  const referenceDate = options.referenceDate ?? new Date();
  const updatedAt = options.updatedAt ?? new Date().toISOString();
  const maxPerCategory = Math.max(
    1,
    options.maxPerCategory ?? DEFAULT_MAX_PER_CATEGORY,
  );
  const maxPerSourcePerCategory = Math.max(
    1,
    options.maxPerSourcePerCategory ?? DEFAULT_MAX_PER_SOURCE_PER_CATEGORY,
  );
  const minRelevanceScore = Math.max(
    0,
    options.minRelevanceScore ?? DEFAULT_MIN_RELEVANCE_SCORE,
  );

  const { statsByCategory, rejected, baselineEntries } =
    evaluateDeterministicBaseline(records, referenceDate, minRelevanceScore);

  const validIds = new Set(baselineEntries.map((e) => e.record.id));
  const validById = new Map<string, SemanticItemAssessment>();
  let attempted = false;
  let invalidCount = 0;
  let semanticError: string | undefined;

  if (options.semanticAssessments !== undefined && baselineEntries.length > 0) {
    attempted = true;
    const collected = collectRawSemanticEntries(
      options.semanticAssessments,
      validIds,
    );
    for (const [k, v] of collected.validById.entries()) validById.set(k, v);
    invalidCount = collected.invalidCount;
    if (collected.containerInvalid) {
      semanticError = 'Estrutura de avaliações semânticas inválida.';
    }
  } else if (options.semanticAdapter && baselineEntries.length > 0) {
    attempted = true;
    const adapterInputs: SemanticEvaluationCandidateInput[] =
      baselineEntries.map((e) => ({
        record: e.record,
        baselineThemeIds: e.themeIds,
        baselineScore: e.baselineBreakdown,
      }));
    try {
      const rawOutput = await options.semanticAdapter.evaluate(adapterInputs);
      const collected = collectRawSemanticEntries(rawOutput, validIds);
      for (const [k, v] of collected.validById.entries()) validById.set(k, v);
      invalidCount = collected.invalidCount;
      if (collected.containerInvalid) {
        semanticError = 'Adaptador semântico retornou estrutura inválida.';
      }
    } catch (err) {
      semanticError =
        err instanceof Error
          ? err.message
          : 'Erro inesperado no adaptador semântico.';
    }
  }

  return finalizeCurationWithResolvedSemantics(
    baselineEntries,
    statsByCategory,
    rejected,
    options,
    referenceDate,
    updatedAt,
    maxPerCategory,
    maxPerSourcePerCategory,
    minRelevanceScore,
    {
      attempted,
      validById,
      invalidCount,
      error: semanticError,
    },
  );
}

function collectReferencedExploreIds(
  store: ExploreStore,
  notes: ReadonlyArray<Note>,
): Set<string> {
  const referenced = new Set<string>();
  for (const entry of store.savedEntries) {
    if (entry.itemId) referenced.add(entry.itemId);
  }
  for (const note of notes) {
    if (note.exploreOriginId) referenced.add(note.exploreOriginId);
    for (const refId of note.exploreRefs || []) {
      if (refId) referenced.add(refId);
    }
  }
  return referenced;
}

export function mergeCuratedCatalogWithCache(
  records: ReadonlyArray<NormalizedSyncRecord>,
  options: CurationOptions = {},
): SyncCacheMergeResult {
  const canUseLocalStorage = typeof localStorage !== 'undefined';
  const previousCache: ExploreSyncedCache =
    options.existingCache ??
    (canUseLocalStorage
      ? loadExploreSyncCache()
      : { version: 1, items: [], weeklyBook: null, updatedAt: '' });
  const previousStore: ExploreStore =
    options.existingStore ??
    (canUseLocalStorage
      ? loadExploreStore()
      : {
          version: 1,
          items: [],
          savedIds: [],
          folders: [],
          savedEntries: [],
          weeklyBooks: [],
          preservedSnapshots: {},
        });
  const notes: ReadonlyArray<Note> =
    options.existingNotes ??
    (canUseLocalStorage ? loadAtlasData().notes : []);

  const curation = curateSyncRecords(records, {
    ...options,
    existingCache: previousCache,
    existingStore: previousStore,
    existingNotes: notes,
  });

  const referencedIds = collectReferencedExploreIds(previousStore, notes);
  const nextSnapshots: Record<string, ExploreItemSnapshot> = {
    ...(previousStore.preservedSnapshots || {}),
  };
  const preservedSnapshotIds: string[] = [];

  const previousSyncedPool: ExploreItem[] = [
    ...previousCache.items,
    ...(previousCache.weeklyBook
      ? [weeklyBookToExploreItem(previousCache.weeklyBook)]
      : []),
  ];

  for (const prevItem of previousSyncedPool) {
    if (
      prevItem.origin === 'synced' &&
      referencedIds.has(prevItem.id) &&
      !nextSnapshots[prevItem.id]
    ) {
      nextSnapshots[prevItem.id] = createExploreSnapshot(
        prevItem,
        curation.updatedAt,
      );
      preservedSnapshotIds.push(prevItem.id);
    }
  }

  const nextStore: ExploreStore = {
    ...previousStore,
    preservedSnapshots: nextSnapshots,
  };

  const resolvedWeeklyBook: WeeklyBookEntry | null =
    options.includeWeeklyBook === false
      ? null
      : curation.weeklyBook ??
        (previousCache.weeklyBook?.origin === 'synced'
          ? previousCache.weeklyBook
          : null);

  const currentWeekKey = getIsoWeekKey(options.referenceDate ?? curation.updatedAt);
  const prevHistory = previousCache.weeklyBookHistory || [];
  const nextHistory = resolvedWeeklyBook
    ? [
        {
          id: resolvedWeeklyBook.id,
          title: resolvedWeeklyBook.title,
          weekKey: currentWeekKey,
          selectedAt: curation.updatedAt,
        },
        ...prevHistory.filter((entry) => entry.weekKey !== currentWeekKey),
      ].slice(0, 8)
    : prevHistory;

  const nextCache: ExploreSyncedCache = {
    version: 1,
    items: curation.items,
    weeklyBook: resolvedWeeklyBook,
    weeklyBookHistory: nextHistory,
    updatedAt: curation.updatedAt,
  };

  return {
    cache: nextCache,
    store: nextStore,
    curation,
    preservedSnapshotIds,
    previousItemCount: previousCache.items.length,
    nextItemCount: nextCache.items.length,
    persisted: false,
  };
}

export function commitCuratedSyncToCache(
  records: ReadonlyArray<NormalizedSyncRecord>,
  options: CurationOptions = {},
): SyncCacheMergeResult {
  const result = mergeCuratedCatalogWithCache(records, options);
  if (typeof localStorage === 'undefined') {
    return result;
  }

  let snapshotsOk = true;
  if (result.preservedSnapshotIds.length > 0) {
    snapshotsOk = saveExploreStore(result.store);
  }
  const cacheOk = saveExploreSyncCache(result.cache);

  return {
    ...result,
    persisted: snapshotsOk && cacheOk,
  };
}

export interface WeeklyBookRotationResult {
  status: 'updated' | 'no_alternatives' | 'no_books';
  changed: boolean;
  cache: ExploreSyncedCache;
  previousWeeklyBook: WeeklyBookEntry | null;
  weeklyBook: WeeklyBookEntry | null;
  message: string;
}

function exploreItemToSyncRecordForRotation(
  item: ExploreItem,
): NormalizedSyncRecord {
  const providerRaw = item.syncMeta?.provider || 'open-library';
  const sourceId = SOURCE_BY_ID.has(providerRaw as ExploreSourceId)
    ? (providerRaw as ExploreSourceId)
    : 'open-library';
  const def = SOURCE_BY_ID.get(sourceId);
  const inferredAuthor =
    item.author?.trim() ||
    (item.source.includes('·') ? item.source.split('·')[0].trim() : undefined);

  return {
    id: `${sourceId}:${item.syncMeta?.externalId || item.id}`,
    sourceId,
    sourceName: def?.name || item.source,
    sourceScope: def?.scope || 'books',
    type: item.type,
    title: item.title,
    description: item.description,
    url: item.url,
    canonicalUrl: item.syncMeta?.canonicalUrl || item.url,
    externalId: item.syncMeta?.externalId || item.id,
    publishedAt: item.publishedAt,
    author: inferredAuthor,
    publisher: item.publisher,
    editionInfo: item.editionInfo,
    coverUrl: item.coverUrl,
    hasSyntheticDescription: /^Autoria:\s/.test(item.description.trim()),
    rawTopics: item.themeIds
      .map((id) => THEME_NAME_BY_ID[id])
      .filter(Boolean),
    language: item.language || 'multi',
    fetchedAt: item.syncMeta?.lastSyncedAt || item.createdAt,
  };
}

export function rotateWeeklyBookRecommendation(
  existingCache?: ExploreSyncedCache,
  options: { now?: number; persist?: boolean } = {},
): WeeklyBookRotationResult {
  const canUseLocalStorage = typeof localStorage !== 'undefined';
  const currentCache: ExploreSyncedCache =
    existingCache ??
    (canUseLocalStorage
      ? loadExploreSyncCache()
      : { version: 1, items: [], weeklyBook: null, updatedAt: '' });

  const previousWeeklyBook = currentCache.weeklyBook ?? null;
  const nowMs = options.now ?? Date.now();
  const referenceDate = new Date(nowMs);
  const selectionIso = referenceDate.toISOString();

  const syncedBooks = currentCache.items.filter(
    (item) =>
      item.type === 'livro' &&
      item.status === 'real' &&
      item.origin === 'synced',
  );

  if (syncedBooks.length === 0) {
    return {
      status: 'no_books',
      changed: false,
      cache: currentCache,
      previousWeeklyBook,
      weeklyBook: previousWeeklyBook,
      message:
        'Nenhum livro sincronizado disponível. Utilize Atualizar conteúdos ao final da página.',
    };
  }

  const candidates: CuratedSyncCandidate[] = [];
  for (const item of syncedBooks) {
    const rec = exploreItemToSyncRecordForRotation(item);
    const themeOutcome = classifyRecordThemes(rec);
    const themeMatches: ThemeMatchResult[] =
      themeOutcome.matches.length > 0
        ? themeOutcome.matches
        : item.themeIds.map((themeId) => ({
            themeId,
            score: 4,
            textualScore: 4,
            matchedKeywords: [],
            matchedFields: ['topics'],
          }));
    const computedScore = scoreCuratedCandidate(rec, themeMatches, referenceDate);
    const storedScore = item.syncMeta?.relevanceScore;
    const scoreBreakdown =
      typeof storedScore === 'number' && Number.isFinite(storedScore)
        ? {
            ...computedScore,
            total: Math.max(computedScore.total, Math.round(storedScore)),
          }
        : computedScore;

    candidates.push({
      record: rec,
      item,
      themeMatches,
      scoreBreakdown,
      normalizedTitleKey: normalizeTitleForDedupe(item.title),
    });
  }

  candidates.sort(compareCandidatesDeterministic);

  const currentId = previousWeeklyBook?.origin === 'synced' ? previousWeeklyBook.id : '';
  const currentTitleKey =
    previousWeeklyBook?.origin === 'synced'
      ? normalizeTitleForDedupe(previousWeeklyBook.title)
      : '';

  const nonCurrentCandidates = candidates.filter(
    (c) =>
      (!currentId || c.item.id !== currentId) &&
      (!currentTitleKey || c.normalizedTitleKey !== currentTitleKey),
  );

  if (nonCurrentCandidates.length === 0) {
    return {
      status: 'no_alternatives',
      changed: false,
      cache: currentCache,
      previousWeeklyBook,
      weeklyBook: previousWeeklyBook,
      message:
        'Não há outras alternativas disponíveis no catálogo sincronizado atual.',
    };
  }

  const prevHistory = currentCache.weeklyBookHistory || [];
  const historyIds = new Set(prevHistory.map((h) => h.id));
  const historyTitles = new Set(
    prevHistory.map((h) => normalizeTitleForDedupe(h.title)),
  );

  const unseenCandidates = nonCurrentCandidates.filter(
    (c) =>
      !historyIds.has(c.item.id) && !historyTitles.has(c.normalizedTitleKey),
  );

  const selectionPool =
    unseenCandidates.length > 0 ? unseenCandidates : nonCurrentCandidates;
  const chosenCandidate = pickPreferredBookCandidate(selectionPool)!;
  const nextWeeklyBook = buildWeeklyBookFromCandidate(
    chosenCandidate,
    selectionIso,
  );

  const weekKey = getIsoWeekKey(referenceDate);
  const nextHistory = [
    {
      id: nextWeeklyBook.id,
      title: nextWeeklyBook.title,
      weekKey,
      selectedAt: selectionIso,
    },
    ...prevHistory.filter(
      (entry) =>
        !(entry.weekKey === weekKey && entry.id === nextWeeklyBook.id),
    ),
  ].slice(0, 12);

  // Importante: preserva items e updatedAt originais da última sincronização geral
  const nextCache: ExploreSyncedCache = {
    version: 1,
    items: currentCache.items,
    weeklyBook: nextWeeklyBook,
    weeklyBookHistory: nextHistory,
    updatedAt: currentCache.updatedAt,
  };

  if (options.persist !== false && canUseLocalStorage) {
    saveExploreSyncCache(nextCache);
  }

  return {
    status: 'updated',
    changed: true,
    cache: nextCache,
    previousWeeklyBook,
    weeklyBook: nextWeeklyBook,
    message: 'Recomendação atualizada a partir do catálogo sincronizado.',
  };
}
