import type {
  ExploreContentType,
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

export type ExploreSourceFormat = 'json' | 'rss';

export interface ExploreSourceDefinition {
  id: ExploreSourceId;
  name: string;
  category: ExploreContentType;
  scope: ExploreSourceScope;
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
  | 'no_theme_match'
  | 'below_relevance_threshold'
  | 'duplicate_external_id'
  | 'duplicate_canonical_url'
  | 'duplicate_title'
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

export interface RelevanceScoreBreakdown {
  total: number;
  titleQuality: number;
  descriptionQuality: number;
  sourceReliability: number;
  themeAlignment: number;
  recency: number;
  metadataRichness: number;
  recencyMode: RecencyEvaluationMode;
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
