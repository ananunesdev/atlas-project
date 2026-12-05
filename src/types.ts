export type SourceType =
  | 'Book'
  | 'Article'
  | 'Website'
  | 'Paper'
  | 'Video'
  | 'Podcast'
  | 'Course'
  | 'Other';

export interface SourceRef {
  id: string;
  name: string;
  url: string;
  type: SourceType | string;
}

export interface Note {
  id: string;
  title: string;
  desc: string;
  cat: string;
  tags: string[];
  content: string;
  reflection: string;
  refs: SourceRef[];
  related: string[];
  created: string;
  updated: string;
  fav: boolean;
  exploreOriginId?: string;
  exploreRefs?: string[];
}

export interface NoteDraft {
  id: string;
  title: string;
  desc: string;
  cat: string;
  tags: string[];
  content: string;
  reflection: string;
  refs: SourceRef[];
  related: string[];
  fav: boolean;
  created?: string;
  updated?: string;
  exploreOriginId?: string;
  exploreRefs?: string[];
}

export type SortOrder = 'updated' | 'oldest' | 'title' | 'created';
export type LibraryLayout = 'grid' | 'list';

export interface Settings {
  name: string;
  sort: SortOrder;
  view: LibraryLayout;
}

export interface AtlasData {
  notes: Note[];
  cats: string[];
  settings: Settings;
}

export type ViewName =
  | 'home'
  | 'library'
  | 'categories'
  | 'connections'
  | 'explore'
  | 'settings'
  | 'note'
  | 'edit';

export interface EditorState {
  note: Note | null;
  key: string;
}

export interface ParsedRoute {
  view: ViewName;
  id?: string | null;
}
