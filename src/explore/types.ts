export type ExploreSectionId =
  | 'overview'
  | 'news'
  | 'articles'
  | 'podcasts'
  | 'videos'
  | 'books'
  | 'collection';

export type ExploreContentType =
  | 'noticia'
  | 'artigo'
  | 'podcast'
  | 'video'
  | 'livro';

export type ExploreContentStatus = 'demo' | 'real';

export type ExploreContentOrigin = 'manual' | 'synced' | 'demo';

export type ExploreItemAvailability = 'active' | 'unavailable_upstream';

export type ExploreCurationMethod = 'rules' | 'rules+semantic';

export interface ExploreSyncMeta {
  provider: string;
  externalId: string;
  canonicalUrl: string;
  dedupeKey: string;
  relevanceScore?: number;
  lastSyncedAt: string;
  availability: ExploreItemAvailability;
  curationMethod?: ExploreCurationMethod;
  baselineScore?: number;
  semanticAdjustment?: number;
}

export type ExploreThemeId =
  | 'historia-cultura'
  | 'sociedade-politica'
  | 'psicologia-comportamento'
  | 'arte-literatura'
  | 'ciencia-tecnologia'
  | 'filosofia-pensamento'
  | 'atualidades-mundo';

export interface ExploreSectionTab {
  id: ExploreSectionId;
  label: string;
  description: string;
}

export interface ExploreTheme {
  id: ExploreThemeId;
  name: string;
  subtitle: string;
}

export interface ExploreItem {
  id: string;
  type: ExploreContentType;
  themeIds: ExploreThemeId[];
  title: string;
  description: string;
  editorialNote: string;
  source: string;
  url: string;
  publishedAt?: string;
  createdAt: string;
  status: ExploreContentStatus;
  origin?: ExploreContentOrigin;
  syncMeta?: ExploreSyncMeta;
  author?: string;
  publisher?: string;
  editionInfo?: string;
  language?: 'pt' | 'en' | 'multi';
  coverUrl?: string;
}

export interface ExploreItemSnapshot {
  id: string;
  type: ExploreContentType;
  themeIds: ExploreThemeId[];
  title: string;
  description: string;
  editorialNote: string;
  source: string;
  url: string;
  publishedAt?: string;
  createdAt: string;
  status: ExploreContentStatus;
  origin: ExploreContentOrigin;
  syncMeta?: ExploreSyncMeta;
  author?: string;
  publisher?: string;
  editionInfo?: string;
  language?: 'pt' | 'en' | 'multi';
  coverUrl?: string;
  snapshotAt: string;
}

export interface WeeklyBookEntry {
  id: string;
  title: string;
  author: string;
  themeIds: ExploreThemeId[];
  summary: string;
  editorialNote: string;
  source: string;
  url?: string;
  publishedAt?: string;
  createdAt: string;
  status: ExploreContentStatus;
  origin?: ExploreContentOrigin;
  syncMeta?: ExploreSyncMeta;
  publisher?: string;
  language?: 'pt' | 'en' | 'multi';
  coverUrl?: string;
  coverKicker?: string;
  coverEdition?: string;
}

export interface WeeklyBookSyncHistoryEntry {
  id: string;
  title: string;
  weekKey: string;
  selectedAt: string;
}

export interface ExploreFolder {
  id: string;
  name: string;
  createdAt: string;
}

export interface ExploreSavedEntry {
  itemId: string;
  folderId: string | null;
  savedAt: string;
  snapshot?: ExploreItemSnapshot;
}

export interface ExploreStore {
  version: 1;
  items: ExploreItem[];
  savedIds: string[];
  folders: ExploreFolder[];
  savedEntries: ExploreSavedEntry[];
  weeklyBooks: WeeklyBookEntry[];
  weeklyBookMode?: 'auto' | 'manual';
  preservedSnapshots?: Record<string, ExploreItemSnapshot>;
}

export interface ExploreSyncedCache {
  version: 1;
  items: ExploreItem[];
  weeklyBook?: WeeklyBookEntry | null;
  weeklyBookHistory?: WeeklyBookSyncHistoryEntry[];
  updatedAt: string;
}
