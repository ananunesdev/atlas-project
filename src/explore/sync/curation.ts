import { load as loadAtlasData } from '../../storage';
import type { Note } from '../../types';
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
  ExploreItem,
  ExploreItemSnapshot,
  ExploreStore,
  ExploreSyncedCache,
  ExploreThemeId,
  WeeklyBookEntry,
} from '../types';
import {
  compareCandidatesDeterministic,
  dedupeCuratedCandidates,
  normalizeTitleForDedupe,
} from './dedupe';
import {
  assessRecordQuality,
  buildTransparentEditorialNote,
  scoreCuratedCandidate,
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
  SyncCacheMergeResult,
} from './types';

const DEFAULT_MAX_PER_CATEGORY = 7;
const DEFAULT_MAX_PER_SOURCE_PER_CATEGORY = 3;
const DEFAULT_MIN_RELEVANCE_SCORE = 38;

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
): {
  selected: CuratedSyncCandidate[];
  rejected: CuratedRejectionEntry[];
} {
  const remaining = [...pool].sort(compareCandidatesDeterministic);
  const selected: CuratedSyncCandidate[] = [];
  const rejected: CuratedRejectionEntry[] = [];
  const sourceCounts = new Map<string, number>();
  const seenPrimaryThemes = new Set<ExploreThemeId>();

  while (remaining.length > 0 && selected.length < maxPerCategory) {
    let bestIdx = -1;
    let bestPriority = Number.NEGATIVE_INFINITY;

    for (let i = 0; i < remaining.length; i += 1) {
      const candidate = remaining[i];
      const div = resolveSourceDiversityKey(candidate);
      const effectiveCap = Math.min(maxPerSourcePerCategory, div.cap);
      const usedFromSource = sourceCounts.get(div.key) ?? 0;

      if (usedFromSource >= effectiveCap) {
        continue;
      }

      const sourceNoveltyBonus =
        usedFromSource === 0 ? 6 : usedFromSource === 1 ? 2 : 0;
      const primaryTheme = candidate.themeMatches[0]?.themeId;
      const themeNoveltyBonus =
        primaryTheme && !seenPrimaryThemes.has(primaryTheme) ? 4 : 0;

      const priority =
        candidate.scoreBreakdown.total + sourceNoveltyBonus + themeNoveltyBonus;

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

    if (bestIdx === -1) {
      break;
    }

    const [chosen] = remaining.splice(bestIdx, 1);
    const div = resolveSourceDiversityKey(chosen);
    sourceCounts.set(div.key, (sourceCounts.get(div.key) ?? 0) + 1);
    if (chosen.themeMatches[0]) {
      seenPrimaryThemes.add(chosen.themeMatches[0].themeId);
    }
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

function buildWeeklyBookFromCandidate(
  candidate: CuratedSyncCandidate,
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
    createdAt: item.createdAt,
    status: 'real',
    origin: 'synced',
    syncMeta: item.syncMeta ? { ...item.syncMeta } : undefined,
    coverKicker: 'Curadoria sincronizada',
    coverEdition: item.publishedAt
      ? `Edição · ${formatPublishedDate(item.publishedAt)}`
      : 'Curadoria Atlas',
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

  const existingIdentities = collectExistingSyncedIdentities(
    options.existingCache,
    options.existingStore,
  );

  const statsByCategory = createEmptyStats();
  const rejected: CuratedRejectionEntry[] = [];
  const qualified: CuratedSyncCandidate[] = [];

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

    const scoreBreakdown = scoreCuratedCandidate(
      record,
      themeOutcome.matches,
      referenceDate,
    );

    if (scoreBreakdown.total < minRelevanceScore) {
      rejected.push({
        recordId: record.id,
        sourceId: record.sourceId,
        type: record.type,
        title: record.title,
        reason: 'below_relevance_threshold',
        detail: `Pontuação ${scoreBreakdown.total}/100 abaixo do mínimo exigido (${minRelevanceScore}).`,
      });
      continue;
    }

    const identity = resolveStableIdentity(record, existingIdentities, updatedAt);
    const dedupeKey = `${record.sourceId}:${record.externalId}`;
    const editorialNote = buildTransparentEditorialNote(
      record,
      themeOutcome.matches,
      scoreBreakdown,
    );

    const item: ExploreItem = {
      id: identity.id,
      type: record.type,
      themeIds: themeOutcome.themeIds,
      title: record.title,
      description: record.description,
      editorialNote,
      source: record.sourceName,
      url: record.url,
      publishedAt: record.publishedAt,
      createdAt: identity.createdAt,
      status: 'real',
      origin: 'synced',
      syncMeta: {
        provider: record.sourceId,
        externalId: record.externalId,
        canonicalUrl: record.canonicalUrl,
        dedupeKey,
        relevanceScore: scoreBreakdown.total,
        lastSyncedAt: updatedAt,
        availability: 'active',
      },
    };

    qualified.push({
      record,
      item,
      themeMatches: themeOutcome.matches,
      scoreBreakdown,
      normalizedTitleKey: normalizeTitleForDedupe(record.title),
    });
  }

  const deduped = dedupeCuratedCandidates(qualified);
  rejected.push(...deduped.rejected);

  const selectedCandidates: CuratedSyncCandidate[] = [];
  for (const category of CATEGORY_ORDER) {
    const categoryPool = deduped.unique.filter((c) => c.record.type === category);
    statsByCategory[category].qualifiedCount = categoryPool.length;

    const { selected, rejected: capRejected } = selectDiverseCategoryCandidates(
      categoryPool,
      maxPerCategory,
      maxPerSourcePerCategory,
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

  const topBookCandidate = selectedCandidates.find(
    (c) => c.record.type === 'livro',
  );
  const weeklyBook =
    options.includeWeeklyBook === false || !topBookCandidate
      ? null
      : buildWeeklyBookFromCandidate(topBookCandidate);

  return {
    items: selectedCandidates.map((c) => c.item),
    weeklyBook,
    updatedAt,
    candidates: selectedCandidates,
    rejected,
    statsByCategory,
    themeCoverage,
  };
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

  const nextCache: ExploreSyncedCache = {
    version: 1,
    items: curation.items,
    weeklyBook: curation.weeklyBook,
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
