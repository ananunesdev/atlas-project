import { DEMO_EXPLORE_ITEMS, DEMO_WEEKLY_BOOK, EXPLORE_THEMES } from './data';
import type {
  ExploreContentOrigin,
  ExploreContentStatus,
  ExploreContentType,
  ExploreFolder,
  ExploreItem,
  ExploreItemSnapshot,
  ExploreSavedEntry,
  ExploreStore,
  ExploreSyncedCache,
  ExploreSyncMeta,
  ExploreThemeId,
  WeeklyBookEntry,
} from './types';

export const EXPLORE_KEY = 'atlas.explore.v1';
export const EXPLORE_SYNC_CACHE_KEY = 'atlas.explore.cache.v1';

const VALID_TYPES = new Set<ExploreContentType>([
  'noticia',
  'artigo',
  'podcast',
  'video',
  'livro',
]);

const VALID_THEMES = new Set<ExploreThemeId>(EXPLORE_THEMES.map((t) => t.id));

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const PT_SHORT_MONTHS = [
  'jan',
  'fev',
  'mar',
  'abr',
  'mai',
  'jun',
  'jul',
  'ago',
  'set',
  'out',
  'nov',
  'dez',
];

const TRACKING_QUERY_PARAMS = new Set([
  'fbclid',
  'gclid',
  'mc_cid',
  'mc_eid',
  'igshid',
  'ref',
  'ref_src',
  'source',
]);

export function resolveItemOrigin(item: {
  status: ExploreContentStatus;
  origin?: ExploreContentOrigin;
}): ExploreContentOrigin {
  if (item.status === 'demo' || item.origin === 'demo') return 'demo';
  if (item.origin === 'synced') return 'synced';
  return 'manual';
}

export function isManualExploreItem(item: {
  status: ExploreContentStatus;
  origin?: ExploreContentOrigin;
}): boolean {
  return item.status === 'real' && resolveItemOrigin(item) === 'manual';
}

export function isSyncedExploreItem(item: {
  status: ExploreContentStatus;
  origin?: ExploreContentOrigin;
}): boolean {
  return item.status === 'real' && resolveItemOrigin(item) === 'synced';
}

export function isIsoDateString(raw?: string): boolean {
  if (!raw) return false;
  const match = ISO_DATE_RE.exec(raw.trim());
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const d = new Date(year, month - 1, day);
  return (
    d.getFullYear() === year &&
    d.getMonth() === month - 1 &&
    d.getDate() === day
  );
}

export function formatPublishedDate(raw?: string): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  if (isIsoDateString(trimmed)) {
    const [, y, m, d] = ISO_DATE_RE.exec(trimmed)!;
    const monthLabel = PT_SHORT_MONTHS[Number(m) - 1];
    return `${Number(d)} ${monthLabel} ${y}`;
  }
  return trimmed;
}

export function validateExploreUrl(
  raw: string,
  required = true,
): { valid: boolean; normalized: string; error?: string } {
  const trimmed = raw.trim();
  if (!trimmed) {
    return required
      ? { valid: false, normalized: '', error: 'Informe a URL original.' }
      : { valid: true, normalized: '' };
  }

  if (/\s/.test(trimmed)) {
    return {
      valid: false,
      normalized: '',
      error: 'A URL não pode conter espaços.',
    };
  }

  const hasScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed);
  const candidate = hasScheme ? trimmed : 'https://' + trimmed;

  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return {
        valid: false,
        normalized: '',
        error: 'Use uma URL iniciando com http:// ou https://.',
      };
    }
    if (!parsed.hostname || !parsed.hostname.includes('.')) {
      return {
        valid: false,
        normalized: '',
        error: 'Informe um domínio válido (ex.: https://exemplo.org/artigo).',
      };
    }
    return { valid: true, normalized: parsed.href };
  } catch {
    return {
      valid: false,
      normalized: '',
      error: 'Informe uma URL válida (ex.: https://exemplo.org/artigo).',
    };
  }
}

export function safeExploreUrl(raw?: string): string {
  if (!raw) return '';
  const res = validateExploreUrl(raw, false);
  return res.valid ? res.normalized : '';
}

export function canonicalizeExploreUrl(raw?: string): string {
  const safe = safeExploreUrl(raw);
  if (!safe) return '';
  try {
    const parsed = new URL(safe);
    parsed.hash = '';
    parsed.hostname = parsed.hostname.toLowerCase().replace(/^www\./, '');
    for (const key of [...parsed.searchParams.keys()]) {
      const lower = key.toLowerCase();
      if (lower.startsWith('utm_') || TRACKING_QUERY_PARAMS.has(lower)) {
        parsed.searchParams.delete(key);
      }
    }
    parsed.searchParams.sort();
    if (parsed.pathname.length > 1) {
      parsed.pathname = parsed.pathname.replace(/\/+$/, '');
    }
    return parsed.toString();
  } catch {
    return safe;
  }
}

export function weeklyBookToExploreItem(book: WeeklyBookEntry): ExploreItem {
  const sourceLabel = book.source.includes(book.author)
    ? book.source
    : `${book.author} · ${book.source}`;
  return {
    id: book.id,
    type: 'livro',
    themeIds: book.themeIds,
    title: book.title,
    description: book.summary,
    editorialNote: book.editorialNote,
    source: sourceLabel,
    url: book.url || '',
    publishedAt: book.publishedAt,
    createdAt: book.createdAt,
    status: book.status,
    origin: resolveItemOrigin(book),
    syncMeta: book.syncMeta,
    author: book.author,
    publisher: book.publisher,
    editionInfo: book.coverEdition,
    language: book.language,
    coverUrl: book.coverUrl,
  };
}

export function createExploreSnapshot(
  item: ExploreItem,
  snapshotAt = new Date().toISOString(),
): ExploreItemSnapshot {
  return {
    id: item.id,
    type: item.type,
    themeIds: [...item.themeIds],
    title: item.title,
    description: item.description,
    editorialNote: item.editorialNote,
    source: item.source,
    url: item.url,
    publishedAt: item.publishedAt,
    createdAt: item.createdAt,
    status: item.status,
    origin: resolveItemOrigin(item),
    syncMeta: item.syncMeta ? { ...item.syncMeta } : undefined,
    author: item.author,
    publisher: item.publisher,
    editionInfo: item.editionInfo,
    language: item.language,
    coverUrl: item.coverUrl,
    snapshotAt,
  };
}

export function snapshotToExploreItem(
  snapshot: ExploreItemSnapshot,
  markUnavailableIfSynced = false,
): ExploreItem {
  const origin = resolveItemOrigin(snapshot);
  const syncMeta =
    snapshot.syncMeta && origin === 'synced'
      ? {
          ...snapshot.syncMeta,
          availability: markUnavailableIfSynced
            ? ('unavailable_upstream' as const)
            : snapshot.syncMeta.availability,
        }
      : snapshot.syncMeta;

  return {
    id: snapshot.id,
    type: snapshot.type,
    themeIds: [...snapshot.themeIds],
    title: snapshot.title,
    description: snapshot.description,
    editorialNote: snapshot.editorialNote,
    source: snapshot.source,
    url: snapshot.url,
    publishedAt: snapshot.publishedAt,
    createdAt: snapshot.createdAt,
    status: snapshot.status,
    origin,
    syncMeta,
    author: snapshot.author,
    publisher: snapshot.publisher,
    editionInfo: snapshot.editionInfo,
    language: snapshot.language,
    coverUrl: snapshot.coverUrl,
  };
}

function emptyStore(): ExploreStore {
  return {
    version: 1,
    items: [],
    savedIds: [],
    folders: [],
    savedEntries: [],
    weeklyBooks: [],
    weeklyBookMode: 'auto',
    preservedSnapshots: {},
  };
}

function emptySyncCache(): ExploreSyncedCache {
  return {
    version: 1,
    items: [],
    weeklyBook: null,
    weeklyBookHistory: [],
    updatedAt: '',
  };
}

function sanitizeItemLanguage(
  raw: unknown,
): 'pt' | 'en' | 'multi' | undefined {
  if (raw === 'pt' || raw === 'en' || raw === 'multi') return raw;
  return undefined;
}

function sanitizeThemes(raw: unknown): ExploreThemeId[] {
  if (!Array.isArray(raw)) return [];
  const unique: ExploreThemeId[] = [];
  for (const val of raw) {
    if (
      typeof val === 'string' &&
      VALID_THEMES.has(val as ExploreThemeId) &&
      !unique.includes(val as ExploreThemeId)
    ) {
      unique.push(val as ExploreThemeId);
    }
  }
  return unique;
}

function sanitizeSyncMeta(raw: unknown): ExploreSyncMeta | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const o = raw as Record<string, unknown>;
  const provider = typeof o.provider === 'string' ? o.provider.trim() : '';
  const externalId = typeof o.externalId === 'string' ? o.externalId.trim() : '';
  const canonicalUrl =
    typeof o.canonicalUrl === 'string' ? canonicalizeExploreUrl(o.canonicalUrl) : '';
  const dedupeKey = typeof o.dedupeKey === 'string' ? o.dedupeKey.trim() : '';
  if (!provider || !externalId || !dedupeKey) return undefined;

  const relevanceScore =
    typeof o.relevanceScore === 'number' && Number.isFinite(o.relevanceScore)
      ? Math.max(0, Math.min(100, o.relevanceScore))
      : undefined;
  const lastSyncedAt =
    typeof o.lastSyncedAt === 'string' && o.lastSyncedAt.trim()
      ? o.lastSyncedAt.trim()
      : new Date().toISOString();
  const availability =
    o.availability === 'unavailable_upstream' ? 'unavailable_upstream' : 'active';
  const curationMethod =
    o.curationMethod === 'rules' || o.curationMethod === 'rules+semantic'
      ? o.curationMethod
      : undefined;
  const baselineScore =
    typeof o.baselineScore === 'number' && Number.isFinite(o.baselineScore)
      ? Math.max(0, Math.min(100, Math.round(o.baselineScore)))
      : undefined;
  const semanticAdjustment =
    typeof o.semanticAdjustment === 'number' &&
    Number.isFinite(o.semanticAdjustment)
      ? Math.max(-18, Math.min(15, Math.round(o.semanticAdjustment)))
      : undefined;

  return {
    provider,
    externalId,
    canonicalUrl,
    dedupeKey,
    relevanceScore,
    lastSyncedAt,
    availability,
    ...(curationMethod ? { curationMethod } : {}),
    ...(baselineScore !== undefined ? { baselineScore } : {}),
    ...(semanticAdjustment !== undefined ? { semanticAdjustment } : {}),
  };
}

function sanitizeItem(
  raw: unknown,
  opts?: { forceSynced?: boolean; allowEmptyUrlForDemo?: boolean },
): ExploreItem | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const o = raw as Record<string, unknown>;
  if (typeof o.id !== 'string' || !o.id.trim()) return null;
  if (typeof o.title !== 'string' || !o.title.trim()) return null;
  if (typeof o.type !== 'string' || !VALID_TYPES.has(o.type as ExploreContentType)) {
    return null;
  }
  const themeIds = sanitizeThemes(o.themeIds);
  if (themeIds.length === 0) return null;

  const description = typeof o.description === 'string' ? o.description.trim() : '';
  const source = typeof o.source === 'string' ? o.source.trim() : '';
  if (!description || !source) return null;

  const rawStatus: ExploreContentStatus = o.status === 'demo' ? 'demo' : 'real';
  const status: ExploreContentStatus = opts?.forceSynced ? 'real' : rawStatus;
  const url = typeof o.url === 'string' ? safeExploreUrl(o.url) : '';
  if (!url && !(status === 'demo' && opts?.allowEmptyUrlForDemo)) {
    return null;
  }

  const origin: ExploreContentOrigin = opts?.forceSynced
    ? 'synced'
    : status === 'demo'
      ? 'demo'
      : o.origin === 'synced'
        ? 'synced'
        : 'manual';

  const editorialNote =
    typeof o.editorialNote === 'string' ? o.editorialNote.trim() : '';
  const publishedAt =
    typeof o.publishedAt === 'string' && o.publishedAt.trim()
      ? o.publishedAt.trim()
      : undefined;
  const createdAt =
    typeof o.createdAt === 'string' && o.createdAt.trim()
      ? o.createdAt.trim()
      : new Date().toISOString();
  const syncMeta = origin === 'synced' ? sanitizeSyncMeta(o.syncMeta) : undefined;
  const author =
    typeof o.author === 'string' && o.author.trim() ? o.author.trim() : undefined;
  const publisher =
    typeof o.publisher === 'string' && o.publisher.trim()
      ? o.publisher.trim()
      : undefined;
  const editionInfo =
    typeof o.editionInfo === 'string' && o.editionInfo.trim()
      ? o.editionInfo.trim()
      : undefined;
  const language = sanitizeItemLanguage(o.language);
  const coverUrl =
    typeof o.coverUrl === 'string' && o.coverUrl.trim()
      ? safeExploreUrl(o.coverUrl) || undefined
      : undefined;

  return {
    id: o.id.trim(),
    type: o.type as ExploreContentType,
    themeIds,
    title: o.title.trim(),
    description,
    editorialNote,
    source,
    url,
    publishedAt,
    createdAt,
    status,
    origin,
    syncMeta,
    author,
    publisher,
    editionInfo,
    language,
    coverUrl,
  };
}

function sanitizeSnapshot(raw: unknown): ExploreItemSnapshot | null {
  const item = sanitizeItem(raw, { allowEmptyUrlForDemo: true });
  if (!item) return null;
  const o = raw as Record<string, unknown>;
  const snapshotAt =
    typeof o.snapshotAt === 'string' && o.snapshotAt.trim()
      ? o.snapshotAt.trim()
      : item.createdAt;
  return createExploreSnapshot(item, snapshotAt);
}

function sanitizeWeeklyBook(
  raw: unknown,
  opts?: { forceSynced?: boolean },
): WeeklyBookEntry | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const o = raw as Record<string, unknown>;
  if (typeof o.id !== 'string' || !o.id.trim()) return null;
  if (typeof o.title !== 'string' || !o.title.trim()) return null;
  if (typeof o.author !== 'string' || !o.author.trim()) return null;
  const themeIds = sanitizeThemes(o.themeIds);
  if (themeIds.length === 0) return null;

  const summary = typeof o.summary === 'string' ? o.summary.trim() : '';
  const editorialNote =
    typeof o.editorialNote === 'string' ? o.editorialNote.trim() : '';
  const source = typeof o.source === 'string' ? o.source.trim() : '';
  if (!summary || !editorialNote || !source) return null;

  const url = typeof o.url === 'string' ? safeExploreUrl(o.url) : '';
  const publishedAt =
    typeof o.publishedAt === 'string' && o.publishedAt.trim()
      ? o.publishedAt.trim()
      : undefined;
  const createdAt =
    typeof o.createdAt === 'string' && o.createdAt.trim()
      ? o.createdAt.trim()
      : new Date().toISOString();

  const status: ExploreContentStatus = opts?.forceSynced
    ? 'real'
    : o.status === 'demo'
      ? 'demo'
      : 'real';
  const origin: ExploreContentOrigin = opts?.forceSynced
    ? 'synced'
    : status === 'demo'
      ? 'demo'
      : o.origin === 'synced'
        ? 'synced'
        : 'manual';
  const syncMeta = origin === 'synced' ? sanitizeSyncMeta(o.syncMeta) : undefined;
  const publisher =
    typeof o.publisher === 'string' && o.publisher.trim()
      ? o.publisher.trim()
      : undefined;
  const language = sanitizeItemLanguage(o.language);
  const coverUrl =
    typeof o.coverUrl === 'string' && o.coverUrl.trim()
      ? safeExploreUrl(o.coverUrl) || undefined
      : undefined;
  const coverKicker =
    typeof o.coverKicker === 'string' && o.coverKicker.trim()
      ? o.coverKicker.trim()
      : undefined;
  const coverEdition =
    typeof o.coverEdition === 'string' && o.coverEdition.trim()
      ? o.coverEdition.trim()
      : publishedAt
        ? `Edição · ${formatPublishedDate(publishedAt)}`
        : 'Curadoria Atlas';

  return {
    id: o.id.trim(),
    title: o.title.trim(),
    author: o.author.trim(),
    themeIds,
    summary,
    editorialNote,
    source,
    url: url || undefined,
    publishedAt,
    createdAt,
    status,
    origin,
    syncMeta,
    publisher,
    language,
    coverUrl,
    coverKicker,
    coverEdition,
  };
}

function sanitizeFolder(raw: unknown): ExploreFolder | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const o = raw as Record<string, unknown>;
  if (typeof o.id !== 'string' || !o.id.trim()) return null;
  if (typeof o.name !== 'string' || !o.name.trim()) return null;
  const createdAt =
    typeof o.createdAt === 'string' && o.createdAt.trim()
      ? o.createdAt.trim()
      : new Date().toISOString();
  return {
    id: o.id.trim(),
    name: o.name.trim(),
    createdAt,
  };
}

export function migrateExploreStore(parsed: unknown): ExploreStore {
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return emptyStore();
  }
  const obj = parsed as Record<string, unknown>;

  const items = Array.isArray(obj.items)
    ? obj.items
        .map((raw) => sanitizeItem(raw))
        .filter((item): item is ExploreItem => Boolean(item))
    : [];

  const foldersRaw = Array.isArray(obj.folders)
    ? obj.folders
        .map(sanitizeFolder)
        .filter((folder): folder is ExploreFolder => Boolean(folder))
    : [];
  const seenFolderIds = new Set<string>();
  const folders: ExploreFolder[] = [];
  for (const folder of foldersRaw) {
    if (!seenFolderIds.has(folder.id)) {
      seenFolderIds.add(folder.id);
      folders.push(folder);
    }
  }

  const weeklyBooks = Array.isArray(obj.weeklyBooks)
    ? obj.weeklyBooks
        .map((raw) => sanitizeWeeklyBook(raw))
        .filter((book): book is WeeklyBookEntry => Boolean(book))
    : [];

  const preservedSnapshots: Record<string, ExploreItemSnapshot> = {};
  if (
    obj.preservedSnapshots &&
    typeof obj.preservedSnapshots === 'object' &&
    !Array.isArray(obj.preservedSnapshots)
  ) {
    for (const [key, val] of Object.entries(
      obj.preservedSnapshots as Record<string, unknown>,
    )) {
      const snap = sanitizeSnapshot(val);
      if (snap) {
        preservedSnapshots[snap.id || key] = snap;
      }
    }
  }

  // Lookup map to backfill missing snapshots on existing savedEntries
  const lookupById = new Map<string, ExploreItem>();
  for (const item of items) lookupById.set(item.id, item);
  for (const book of weeklyBooks) {
    if (!lookupById.has(book.id)) lookupById.set(book.id, weeklyBookToExploreItem(book));
  }
  for (const demo of DEMO_EXPLORE_ITEMS) {
    if (!lookupById.has(demo.id)) lookupById.set(demo.id, demo);
  }
  if (!lookupById.has(DEMO_WEEKLY_BOOK.id)) {
    lookupById.set(
      DEMO_WEEKLY_BOOK.id,
      weeklyBookToExploreItem(DEMO_WEEKLY_BOOK),
    );
  }

  const savedEntries: ExploreSavedEntry[] = [];
  const seenItemIds = new Set<string>();

  if (Array.isArray(obj.savedEntries)) {
    for (const entryRaw of obj.savedEntries) {
      if (!entryRaw || typeof entryRaw !== 'object' || Array.isArray(entryRaw)) {
        continue;
      }
      const eo = entryRaw as Record<string, unknown>;
      const itemId = typeof eo.itemId === 'string' ? eo.itemId.trim() : '';
      if (!itemId || seenItemIds.has(itemId)) continue;
      seenItemIds.add(itemId);

      const rawFolderId =
        typeof eo.folderId === 'string' && eo.folderId.trim()
          ? eo.folderId.trim()
          : null;
      const folderId =
        rawFolderId && seenFolderIds.has(rawFolderId) ? rawFolderId : null;
      const savedAt =
        typeof eo.savedAt === 'string' && eo.savedAt.trim()
          ? eo.savedAt.trim()
          : new Date().toISOString();

      let snapshot = sanitizeSnapshot(eo.snapshot) || undefined;
      if (!snapshot) {
        const known = lookupById.get(itemId);
        if (known) {
          snapshot = createExploreSnapshot(known, savedAt);
        } else if (preservedSnapshots[itemId]) {
          snapshot = preservedSnapshots[itemId];
        }
      }

      savedEntries.push({ itemId, folderId, savedAt, snapshot });
    }
  } else if (Array.isArray(obj.savedIds)) {
    const migratedAt = new Date().toISOString();
    for (const id of obj.savedIds) {
      if (typeof id === 'string' && id.trim() && !seenItemIds.has(id.trim())) {
        const itemId = id.trim();
        seenItemIds.add(itemId);
        const known = lookupById.get(itemId);
        const snapshot = known
          ? createExploreSnapshot(known, migratedAt)
          : preservedSnapshots[itemId];
        savedEntries.push({ itemId, folderId: null, savedAt: migratedAt, snapshot });
      }
    }
  }

  const savedIds = savedEntries.map((entry) => entry.itemId);
  const weeklyBookMode: 'auto' | 'manual' =
    obj.weeklyBookMode === 'auto'
      ? 'auto'
      : obj.weeklyBookMode === 'manual'
        ? weeklyBooks.length > 0
          ? 'manual'
          : 'auto'
        : weeklyBooks.length > 0
          ? 'manual'
          : 'auto';

  return {
    version: 1,
    items,
    savedIds,
    folders,
    savedEntries,
    weeklyBooks,
    weeklyBookMode,
    preservedSnapshots,
  };
}

export function loadExploreStore(): ExploreStore {
  try {
    const raw = localStorage.getItem(EXPLORE_KEY);
    if (!raw) return emptyStore();
    const parsed = JSON.parse(raw) as unknown;
    return migrateExploreStore(parsed);
  } catch {
    return emptyStore();
  }
}

export function saveExploreStore(store: ExploreStore): boolean {
  try {
    const normalized: ExploreStore = {
      ...store,
      version: 1,
      savedIds: store.savedEntries.map((entry) => entry.itemId),
      weeklyBookMode:
        store.weeklyBookMode === 'manual' && store.weeklyBooks.length > 0
          ? 'manual'
          : store.weeklyBookMode === 'auto'
            ? 'auto'
            : store.weeklyBooks.length > 0
              ? 'manual'
              : 'auto',
      preservedSnapshots: store.preservedSnapshots || {},
    };
    localStorage.setItem(EXPLORE_KEY, JSON.stringify(normalized));
    return true;
  } catch {
    return false;
  }
}

export function loadExploreSyncCache(): ExploreSyncedCache {
  try {
    const raw = localStorage.getItem(EXPLORE_SYNC_CACHE_KEY);
    if (!raw) return emptySyncCache();
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return emptySyncCache();
    }
    const obj = parsed as Record<string, unknown>;
    const items = Array.isArray(obj.items)
      ? obj.items
          .map((item) => sanitizeItem(item, { forceSynced: true }))
          .filter((item): item is ExploreItem => Boolean(item))
      : [];
    const weeklyBook = obj.weeklyBook
      ? sanitizeWeeklyBook(obj.weeklyBook, { forceSynced: true })
      : null;
    const weeklyBookHistory = Array.isArray(obj.weeklyBookHistory)
      ? obj.weeklyBookHistory
          .map((entry) => {
            if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
              return null;
            }
            const e = entry as Record<string, unknown>;
            const id = typeof e.id === 'string' ? e.id.trim() : '';
            const title = typeof e.title === 'string' ? e.title.trim() : '';
            const weekKey = typeof e.weekKey === 'string' ? e.weekKey.trim() : '';
            const selectedAt =
              typeof e.selectedAt === 'string' ? e.selectedAt.trim() : '';
            if (!id || !title || !weekKey) return null;
            return { id, title, weekKey, selectedAt };
          })
          .filter(
            (
              e,
            ): e is {
              id: string;
              title: string;
              weekKey: string;
              selectedAt: string;
            } => Boolean(e),
          )
      : [];
    const updatedAt =
      typeof obj.updatedAt === 'string' ? obj.updatedAt.trim() : '';

    return {
      version: 1,
      items,
      weeklyBook,
      weeklyBookHistory,
      updatedAt,
    };
  } catch {
    return emptySyncCache();
  }
}

export function saveExploreSyncCache(cache: ExploreSyncedCache): boolean {
  try {
    const normalized: ExploreSyncedCache = {
      version: 1,
      items: cache.items.map((item) => ({
        ...item,
        status: 'real',
        origin: 'synced',
      })),
      weeklyBook: cache.weeklyBook
        ? { ...cache.weeklyBook, status: 'real', origin: 'synced' }
        : null,
      weeklyBookHistory: Array.isArray(cache.weeklyBookHistory)
        ? cache.weeklyBookHistory.slice(0, 8)
        : [],
      updatedAt: typeof cache.updatedAt === 'string' ? cache.updatedAt : '',
    };
    localStorage.setItem(EXPLORE_SYNC_CACHE_KEY, JSON.stringify(normalized));
    return true;
  } catch {
    return false;
  }
}

export function mergeDisplayExploreItems(
  manualItems: ReadonlyArray<ExploreItem>,
  syncedItems: ReadonlyArray<ExploreItem>,
): ExploreItem[] {
  const seenIds = new Set<string>();
  const seenUrls = new Set<string>();
  const out: ExploreItem[] = [];

  for (const item of manualItems) {
    seenIds.add(item.id);
    const canon = canonicalizeExploreUrl(item.url);
    if (canon) seenUrls.add(canon);
    out.push(item);
  }

  for (const item of syncedItems) {
    if (seenIds.has(item.id)) continue;
    const canon = item.syncMeta?.canonicalUrl || canonicalizeExploreUrl(item.url);
    if (canon && seenUrls.has(canon)) continue;
    seenIds.add(item.id);
    if (canon) seenUrls.add(canon);
    out.push(item);
  }

  return out;
}

export function buildAllKnownExploreItems(
  store: ExploreStore,
  syncCache: ExploreSyncedCache = loadExploreSyncCache(),
): ExploreItem[] {
  const byId = new Map<string, ExploreItem>();

  for (const item of store.items) {
    byId.set(item.id, item);
  }
  for (const item of syncCache.items) {
    if (!byId.has(item.id)) {
      byId.set(item.id, item);
    }
  }
  for (const entry of store.savedEntries) {
    if (!byId.has(entry.itemId) && entry.snapshot) {
      byId.set(entry.itemId, snapshotToExploreItem(entry.snapshot, true));
    }
  }
  if (store.preservedSnapshots) {
    for (const snap of Object.values(store.preservedSnapshots)) {
      if (!byId.has(snap.id)) {
        byId.set(snap.id, snapshotToExploreItem(snap, true));
      }
    }
  }

  return [...byId.values()];
}

export function preserveExploreSnapshots(
  itemIds: ReadonlyArray<string>,
  pool: ReadonlyArray<ExploreItem>,
): ExploreStore {
  const store = loadExploreStore();
  if (itemIds.length === 0) return store;

  const poolById = new Map<string, ExploreItem>();
  for (const item of pool) {
    if (!poolById.has(item.id)) poolById.set(item.id, item);
  }

  const nextSnapshots: Record<string, ExploreItemSnapshot> = {
    ...(store.preservedSnapshots || {}),
  };
  let changed = false;

  for (const id of itemIds) {
    const cleanId = id.trim();
    if (!cleanId) continue;
    const item = poolById.get(cleanId);
    if (!item || item.status === 'demo') continue;
    if (!nextSnapshots[cleanId]) {
      nextSnapshots[cleanId] = createExploreSnapshot(item);
      changed = true;
    }
  }

  if (!changed) return store;

  const nextStore: ExploreStore = {
    ...store,
    preservedSnapshots: nextSnapshots,
  };
  saveExploreStore(nextStore);
  return nextStore;
}
