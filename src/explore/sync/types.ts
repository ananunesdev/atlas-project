import type {
  ExploreContentType,
  ExploreCurationMethod,
  ExploreItem,
  ExploreStore,
  ExploreSyncedCache,
  ExploreThemeId,
  WeeklyBookEntry,
} from '../types';
import type { Note } from '../../types';

export type ExploreSourceId =
  | 'dw-brasil'
  | 'agencia-brasil'
  | 'spaceflight-news'
  | 'aeon-essays'
  | 'quanta-magazine'
  | 'dev-to'
  | 'crossref'
  | 'wikipedia-pt'
  | 'apple-podcasts'
  | 'internet-archive'
  | 'wikimedia-commons'
  | 'open-library';

export type ExploreSourceScope =
  | 'broad_news'
  | 'specialized_news'
  | 'essays'
  | 'academic'
  | 'encyclopedic'
  | 'podcasts'
  | 'documentaries'
  | 'books';

export type SourceEditorialNature =
  | 'curated_editorial'
  | 'peer_academic'
  | 'established_journalism'
  | 'specialized_journalism'
  | 'bibliographic_catalog'
  | 'open_publishing'
  | 'encyclopedic_reference'
  | 'podcast_directory'
  | 'open_media_archive';

export type ExploreSourceFormat = 'json' | 'rss';

export interface ExploreSourceDefinition {
  id: ExploreSourceId;
  name: string;
  category: ExploreContentType;
  scope: ExploreSourceScope;
  editorialNature: SourceEditorialNature;
  format: ExploreSourceFormat;
  language: 'pt' | 'en' | 'multi';
  description: string;
  buildRequestUrl: (query?: string) => string;
}

export interface NormalizedSyncRecord {
  id: string;
  sourceId: ExploreSourceId;
  sourceName: string;
  sourceScope: ExploreSourceScope;
  externalId: string;
  type: ExploreContentType;
  title: string;
  description: string;
  author?: string;
  publisher?: string;
  editionInfo?: string;
  detectedLanguages?: string[];
  hasSyntheticDescription?: boolean;
  coverUrl?: string;
  url: string;
  canonicalUrl: string;
  publishedAt?: string;
  language: 'pt' | 'en' | 'multi';
  rawTopics: string[];
  fetchedAt: string;
}

export interface ConnectorFetchResult {
  sourceId: ExploreSourceId;
  sourceName: string;
  category: ExploreContentType;
  scope: ExploreSourceScope;
  ok: boolean;
  status?: number;
  timedOut?: boolean;
  error?: string;
  durationMs: number;
  records: NormalizedSyncRecord[];
  droppedCount: number;
}

export interface SyncBatchResult {
  startedAt: string;
  finishedAt: string;
  totalRecords: number;
  sources: ConnectorFetchResult[];
  records: NormalizedSyncRecord[];
}

export type FetchLike = (
  input: string,
  init?: RequestInit,
) => Promise<Response>;

export interface SyncConnectorOptions {
  query?: string;
  timeoutMs?: number;
  fetchImpl?: FetchLike;
  sourceIds?: ReadonlyArray<ExploreSourceId>;
  categories?: ReadonlyArray<ExploreContentType>;
}

export type CurationDropReason =
  | 'demo_excluded'
  | 'low_quality_title'
  | 'low_quality_description'
  | 'low_intellectual_depth'
  | 'insufficient_category_metadata'
  | 'no_theme_match'
  | 'below_relevance_threshold'
  | 'duplicate_external_id'
  | 'duplicate_canonical_url'
  | 'duplicate_title'
  | 'similar_subject'
  | 'source_cap_reached'
  | 'category_limit_reached';

export interface ThemeMatchResult {
  themeId: ExploreThemeId;
  score: number;
  textualScore: number;
  matchedKeywords: string[];
  matchedFields: Array<'title' | 'topics' | 'description' | 'scope'>;
}

export type RecencyEvaluationMode =
  | 'news_decay'
  | 'article_decay'
  | 'timeless_or_longform';

export type IntellectualDepthDimension =
  | 'analysis'
  | 'context'
  | 'argumentation'
  | 'evidence';

export interface SourceCredibilityAssessment {
  nature: SourceEditorialNature;
  natureLabel: string;
  baseScore: number;
  transparencyBonus: number;
  score: number;
  maxScore: number;
  limitations: string[];
}

export interface IntellectualDepthAssessment {
  dimensions: IntellectualDepthDimension[];
  isClickbaitOrHype: boolean;
  hasKeywordStuffing: boolean;
  lexicalDiversity: number;
  sentenceCount: number;
  penalty: number;
}

export type SemanticSuperficialityFlag =
  | 'none'
  | 'promotional'
  | 'clickbait'
  | 'hollow';

export interface SemanticItemAssessment {
  id: string;
  themeIds: ExploreThemeId[];
  semanticContextScore: number;
  depthQualityScore: number;
  superficialityFlag: SemanticSuperficialityFlag;
  editorialSummary: string;
}

export interface SemanticEvaluationCandidateInput {
  record: NormalizedSyncRecord;
  baselineThemeIds: ExploreThemeId[];
  baselineScore: RelevanceScoreBreakdown;
}

export interface SemanticEvaluationAdapter {
  readonly name?: string;
  evaluate(
    candidates: ReadonlyArray<SemanticEvaluationCandidateInput>,
  ): Promise<ReadonlyArray<unknown>> | ReadonlyArray<unknown>;
}

export interface SemanticCurationStats {
  attempted: boolean;
  appliedCount: number;
  fallbackCount: number;
  invalidCount: number;
  rejectedBySuperficialityCount: number;
  error?: string;
}

export interface RelevanceScoreBreakdown {
  total: number;
  titleQuality: number;
  descriptionQuality: number;
  sourceReliability: number;
  themeAlignment: number;
  recency: number;
  metadataRichness: number;
  recencyMode: RecencyEvaluationMode;
  baselineTotal?: number;
  semanticAdjustment?: number;
  curationMethod?: ExploreCurationMethod;
}

export interface CuratedRejectionEntry {
  recordId: string;
  sourceId: ExploreSourceId;
  type: ExploreContentType;
  title: string;
  reason: CurationDropReason;
  detail?: string;
}

export interface CuratedSyncCandidate {
  record: NormalizedSyncRecord;
  item: ExploreItem;
  themeMatches: ThemeMatchResult[];
  scoreBreakdown: RelevanceScoreBreakdown;
  normalizedTitleKey: string;
  semanticAssessment?: SemanticItemAssessment;
}

export interface CurationOptions {
  maxPerCategory?: number;
  maxPerSourcePerCategory?: number;
  minRelevanceScore?: number;
  referenceDate?: Date;
  updatedAt?: string;
  existingCache?: ExploreSyncedCache;
  existingStore?: ExploreStore;
  existingNotes?: ReadonlyArray<Note>;
  includeWeeklyBook?: boolean;
  semanticAdapter?: SemanticEvaluationAdapter;
  semanticAssessments?: ReadonlyArray<unknown> | Record<string, unknown>;
}

export interface CategoryCurationStats {
  inputCount: number;
  qualifiedCount: number;
  selectedCount: number;
  droppedCount: number;
  sourcesUsed: ExploreSourceId[];
}

export type CurationStatsByCategory = Record<
  ExploreContentType,
  CategoryCurationStats
>;

export interface CurationResult {
  items: ExploreItem[];
  weeklyBook: WeeklyBookEntry | null;
  updatedAt: string;
  candidates: CuratedSyncCandidate[];
  rejected: CuratedRejectionEntry[];
  statsByCategory: CurationStatsByCategory;
  themeCoverage: Record<ExploreThemeId, number>;
  curationMethod?: ExploreCurationMethod;
  semanticStats?: SemanticCurationStats;
}

export interface SyncCacheMergeResult {
  cache: ExploreSyncedCache;
  store: ExploreStore;
  curation: CurationResult;
  preservedSnapshotIds: string[];
  previousItemCount: number;
  nextItemCount: number;
  persisted: boolean;
}

export type ExploreSyncLifecycleStatus =
  | 'idle'
  | 'syncing'
  | 'success'
  | 'partial'
  | 'error'
  | 'cooldown';

export interface ExploreSyncSourceSummary {
  sourceId: ExploreSourceId;
  sourceName: string;
  category: ExploreContentType;
  ok: boolean;
  recordCount: number;
  status?: number;
  timedOut?: boolean;
  error?: string;
  durationMs: number;
}

export interface ExploreSyncProgress {
  phase: 'started' | 'fast_ready' | 'completed';
  activeLabel: string;
  respondedCount: number;
  totalSourcesCount: number;
}

export interface ExploreSyncCooldownState {
  lastAttemptAt: string;
  lastSuccessAt: string;
  lastStatus: ExploreSyncLifecycleStatus;
}

export interface ExploreSyncRunResult {
  status: 'success' | 'partial' | 'error' | 'cooldown' | 'already_in_progress';
  startedAt: string;
  finishedAt: string;
  updatedAt: string;
  cooldownRemainingMs: number;
  rawFoundCount: number;
  curatedSelectedCount: number;
  totalSources: number;
  respondedSources: ExploreSyncSourceSummary[];
  failedSources: ExploreSyncSourceSummary[];
  partialRetentionSources: ExploreSourceId[];
  cache: ExploreSyncedCache;
  store: ExploreStore;
  preservedSnapshotIds: string[];
  persisted: boolean;
}

export interface RunExploreSyncOptions {
  force?: boolean;
  cooldownMs?: number;
  fastTimeoutMs?: number;
  openLibraryTimeoutMs?: number;
  fetchImpl?: FetchLike;
  query?: string;
  maxPerCategory?: number;
  maxPerSourcePerCategory?: number;
  minRelevanceScore?: number;
  referenceDate?: Date;
  now?: number;
  existingCache?: ExploreSyncedCache;
  existingStore?: ExploreStore;
  existingNotes?: ReadonlyArray<Note>;
  onProgress?: (
    progress: ExploreSyncProgress,
    partialResult?: ExploreSyncRunResult,
  ) => void;
}
