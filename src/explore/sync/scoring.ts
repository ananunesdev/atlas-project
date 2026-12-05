import { norm } from '../../storage';
import { THEME_NAME_BY_ID } from '../data';
import type {
  CurationDropReason,
  ExploreSourceId,
  ExploreSourceScope,
  NormalizedSyncRecord,
  RecencyEvaluationMode,
  RelevanceScoreBreakdown,
  ThemeMatchResult,
} from './types';

export interface QualityAssessmentResult {
  ok: boolean;
  reason?: Extract<
    CurationDropReason,
    'demo_excluded' | 'low_quality_title' | 'low_quality_description'
  >;
  detail?: string;
}

const SOURCE_RELIABILITY_SCORE: Record<ExploreSourceId, number> = {
  'aeon-essays': 20,
  'quanta-magazine': 20,
  crossref: 19,
  'dw-brasil': 18,
  'agencia-brasil': 18,
  'open-library': 17,
  'spaceflight-news': 16,
  'apple-podcasts': 15,
  'dev-to': 15,
  'wikipedia-pt': 15,
  'internet-archive': 13,
  'wikimedia-commons': 13,
};

const SCOPE_LABELS_PT: Record<ExploreSourceScope, string> = {
  broad_news: 'cobertura jornalística ampla',
  specialized_news: 'cobertura jornalística especializada',
  essays: 'ensaio ou artigo editorial',
  academic: 'publicação acadêmica com resumo',
  encyclopedic: 'verbete enciclopédico de referência',
  podcasts: 'episódio de podcast',
  documentaries: 'registro documental ou audiovisual',
  books: 'registro bibliográfico',
};

const GENERIC_TITLE_RE =
  /^(?:sample|test|teste|untitled|sem\s+titulo|file|video|audio|clip|img|dsc|vid|recording|draft|placeholder|dummy)[\s._-]*\d*$/i;
const PURE_DIGITS_OR_SYMBOLS_RE = /^[\d\W_]+$/;
const FILE_EXT_TITLE_RE = /\.(?:mp4|webm|ogv|mov|mkv|mp3|wav|jpg|jpeg|png|pdf)$/i;
const PLACEHOLDER_DESC_RE =
  /(?:lorem\s+ipsum|no\s+description\s+available|test\s+description|sample\s+audio|sample\s+video|conteudo\s+ficticio|exemplo\s+ilustrativo)/i;

export function isDemoLikeRecord(record: NormalizedSyncRecord): boolean {
  const idLower = record.id.trim().toLowerCase();
  const extLower = record.externalId.trim().toLowerCase();
  if (idLower.startsWith('demo-') || extLower.startsWith('demo-')) {
    return true;
  }

  const normalizedTitle = norm(record.title);
  const normalizedSource = norm(record.sourceName);
  const normalizedDesc = norm(record.description);

  if (
    /\(\s*(?:exemplo|demo)\s*\)/.test(normalizedTitle) ||
    /\(\s*demo\s*\)/.test(normalizedSource) ||
    normalizedSource.includes('serie editorial atlas') ||
    normalizedDesc.includes('conteudo ficticio de demonstracao') ||
    normalizedDesc.includes('obra ficticia de demonstracao')
  ) {
    return true;
  }

  return false;
}

function extractAlnumWords(text: string): string[] {
  return norm(text)
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 2);
}

export function assessRecordQuality(
  record: NormalizedSyncRecord,
): QualityAssessmentResult {
  if (isDemoLikeRecord(record)) {
    return {
      ok: false,
      reason: 'demo_excluded',
      detail: 'Conteúdo demonstrativo excluído das recomendações sincronizadas.',
    };
  }

  const title = record.title.trim();
  const titleWords = extractAlnumWords(title);

  if (
    title.length < 6 ||
    GENERIC_TITLE_RE.test(title) ||
    PURE_DIGITS_OR_SYMBOLS_RE.test(title) ||
    /^https?:\/\//i.test(title) ||
    FILE_EXT_TITLE_RE.test(title) ||
    titleWords.length === 0
  ) {
    return {
      ok: false,
      reason: 'low_quality_title',
      detail: 'Título ausente, genérico ou insuficiente para curadoria.',
    };
  }

  const singleWordAllowed =
    record.type === 'livro' || record.sourceScope === 'encyclopedic';
  if (
    titleWords.length < 2 &&
    !(singleWordAllowed && titleWords[0].length >= 5)
  ) {
    return {
      ok: false,
      reason: 'low_quality_title',
      detail: 'Título curto demais sem contexto suficiente.',
    };
  }

  const description = record.description.trim();
  const descWords = extractAlnumWords(description);
  if (
    description.length < 28 ||
    descWords.length < 5 ||
    PLACEHOLDER_DESC_RE.test(norm(description))
  ) {
    return {
      ok: false,
      reason: 'low_quality_description',
      detail: 'Descrição ausente, muito curta ou de preenchimento genérico.',
    };
  }

  return { ok: true };
}

export function resolveRecencyMode(
  record: NormalizedSyncRecord,
): RecencyEvaluationMode {
  if (record.type === 'noticia') {
    return 'news_decay';
  }
  if (
    record.type === 'livro' ||
    record.type === 'video' ||
    record.sourceScope === 'academic' ||
    record.sourceScope === 'encyclopedic'
  ) {
    return 'timeless_or_longform';
  }
  return 'article_decay';
}

function parsePublishedTimestamp(publishedAt?: string): number | null {
  if (!publishedAt) return null;
  const trimmed = publishedAt.trim();
  if (/^\d{4}$/.test(trimmed)) {
    const year = Number(trimmed);
    return Date.UTC(year, 6, 1);
  }
  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (isoMatch) {
    return Date.UTC(
      Number(isoMatch[1]),
      Number(isoMatch[2]) - 1,
      Number(isoMatch[3]),
    );
  }
  const ms = Date.parse(trimmed);
  return Number.isFinite(ms) ? ms : null;
}

export function evaluateRecencyScore(
  record: NormalizedSyncRecord,
  referenceDate: Date = new Date(),
): { score: number; mode: RecencyEvaluationMode } {
  const mode = resolveRecencyMode(record);
  const pubMs = parsePublishedTimestamp(record.publishedAt);

  if (pubMs === null) {
    if (mode === 'news_decay') return { score: 1, mode };
    if (mode === 'article_decay') return { score: 4, mode };
    return { score: 6, mode };
  }

  const ageDays = Math.max(
    0,
    (referenceDate.getTime() - pubMs) / (1000 * 60 * 60 * 24),
  );

  if (mode === 'news_decay') {
    if (ageDays <= 2) return { score: 12, mode };
    if (ageDays <= 5) return { score: 10, mode };
    if (ageDays <= 14) return { score: 7, mode };
    if (ageDays <= 30) return { score: 4, mode };
    if (ageDays <= 90) return { score: 2, mode };
    return { score: 1, mode };
  }

  if (mode === 'article_decay') {
    if (ageDays <= 30) return { score: 12, mode };
    if (ageDays <= 90) return { score: 10, mode };
    if (ageDays <= 365) return { score: 8, mode };
    if (ageDays <= 365 * 3) return { score: 6, mode };
    return { score: 4, mode };
  }

  // timeless_or_longform: livros, documentários, artigos acadêmicos e verbetes
  // clássicos mantêm pontuação alta de validade temporal
  if (ageDays <= 365) return { score: 11, mode };
  if (ageDays <= 365 * 5) return { score: 10, mode };
  return { score: 9, mode };
}

export function scoreCuratedCandidate(
  record: NormalizedSyncRecord,
  themeMatches: ReadonlyArray<ThemeMatchResult>,
  referenceDate: Date = new Date(),
): RelevanceScoreBreakdown {
  const title = record.title.trim();
  const titleWords = extractAlnumWords(title);

  // 1. Title quality (0-15)
  let titleQuality = 7;
  if (title.length >= 18 && title.length <= 120) titleQuality += 4;
  else if (title.length > 120) titleQuality += 2;
  if (titleWords.length >= 4) titleQuality += 3;
  else if (titleWords.length >= 2) titleQuality += 1;
  const isAllCaps = title === title.toUpperCase() && /[A-Z]/.test(title);
  if (!isAllCaps && !title.endsWith('…')) titleQuality += 1;
  if (isAllCaps) titleQuality -= 2;
  titleQuality = Math.max(0, Math.min(15, titleQuality));

  // 2. Description quality (0-25)
  const desc = record.description.trim();
  const descWords = extractAlnumWords(desc);
  const uniqueDescWords = new Set(descWords).size;
  let descriptionQuality = 0;

  if (desc.length >= 180) descriptionQuality += 12;
  else if (desc.length >= 90) descriptionQuality += 9;
  else if (desc.length >= 45) descriptionQuality += 6;
  else descriptionQuality += 3;

  if (uniqueDescWords >= 20) descriptionQuality += 8;
  else if (uniqueDescWords >= 12) descriptionQuality += 6;
  else if (uniqueDescWords >= 6) descriptionQuality += 4;
  else descriptionQuality += 2;

  const isSyntheticCatalogSummary = /^Autoria:\s/.test(desc);
  descriptionQuality += isSyntheticCatalogSummary ? 2 : 5;
  descriptionQuality = Math.max(0, Math.min(25, descriptionQuality));

  // 3. Source reliability (0-20)
  const sourceReliability = SOURCE_RELIABILITY_SCORE[record.sourceId] ?? 12;

  // 4. Theme alignment (0-20)
  const topThemeScore = themeMatches[0]?.score ?? 0;
  const secondaryThemes = Math.max(0, themeMatches.length - 1);
  const themeAlignment = Math.max(
    0,
    Math.min(20, Math.round(topThemeScore * 1.45) + Math.min(4, secondaryThemes * 2)),
  );

  // 5. Recency (0-12)
  const { score: recency, mode: recencyMode } = evaluateRecencyScore(
    record,
    referenceDate,
  );

  // 6. Metadata richness (0-8)
  let metadataRichness = 0;
  if (record.author && record.author.trim()) metadataRichness += 3;
  if (record.rawTopics.length > 0) metadataRichness += 3;
  if (record.publishedAt && record.publishedAt.trim()) metadataRichness += 2;

  const total = Math.max(
    0,
    Math.min(
      100,
      Math.round(
        titleQuality +
          descriptionQuality +
          sourceReliability +
          themeAlignment +
          recency +
          metadataRichness,
      ),
    ),
  );

  return {
    total,
    titleQuality,
    descriptionQuality,
    sourceReliability,
    themeAlignment,
    recency,
    metadataRichness,
    recencyMode,
  };
}

export function buildTransparentEditorialNote(
  record: NormalizedSyncRecord,
  themeMatches: ReadonlyArray<ThemeMatchResult>,
  breakdown: RelevanceScoreBreakdown,
): string {
  const themeNames = themeMatches
    .map((m) => THEME_NAME_BY_ID[m.themeId])
    .filter(Boolean);
  const themeText =
    themeNames.length > 0 ? themeNames.join(' e ') : 'tema identificado por regras';

  const signals = [
    ...new Set([
      ...themeMatches.flatMap((m) => m.matchedKeywords),
      ...record.rawTopics,
    ]),
  ]
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 3);

  const signalPart =
    signals.length > 0 ? ` (sinais verificáveis: ${signals.join(', ')})` : '';
  const scopeLabel = SCOPE_LABELS_PT[record.sourceScope] || record.sourceScope;

  const metaBits: string[] = [];
  if (record.author) metaBits.push(`autoria: ${record.author}`);
  if (record.publishedAt) metaBits.push(`data: ${record.publishedAt}`);
  const metaSuffix = metaBits.length > 0 ? ` · ${metaBits.join(' · ')}` : '';

  return (
    `Classificação automática por regras no Atlas: relacionado a ${themeText}${signalPart}. ` +
    `Fonte: ${record.sourceName} (${scopeLabel})${metaSuffix}. ` +
    `Incluído por correspondência temática, consistência de descrição e pontuação objetiva ${breakdown.total}/100.`
  );
}
