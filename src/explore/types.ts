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

export interface ExploreSyncMeta {
  provider: string;
  externalId: string;
  canonicalUrl: string;
  dedupeKey: string;
  relevanceScore?: number;
  lastSyncedAt: string;
  availability: ExploreItemAvailability;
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
  coverKicker?: string;
  coverEdition?: string;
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
  preservedSnapshots?: Record<string, ExploreItemSnapshot>;
}

export interface ExploreSyncedCache {
  version: 1;
  items: ExploreItem[];
  weeklyBook?: WeeklyBookEntry | null;
  updatedAt: string;
}
