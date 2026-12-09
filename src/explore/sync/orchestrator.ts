import { load as loadAtlasData } from '../../storage';
import type { Note } from '../../types';
import {
  canonicalizeExploreUrl,
  createExploreSnapshot,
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
  WeeklyBookEntry,
} from '../types';
import { runAllSyncConnectors } from './connectors';
import { mergeCuratedCatalogWithCache } from './curation';
import { EXPLORE_SYNC_SOURCES } from './sources';
import type {
  ConnectorFetchResult,
  ExploreSourceId,
  ExploreSyncCooldownState,
  ExploreSyncRunResult,
  ExploreSyncSourceSummary,
  RunExploreSyncOptions,
} from './types';
import { dedupeNormalizedRecordsByExternalKey } from './utils';

export const EXPLORE_SYNC_META_KEY = 'atlas.explore.sync.meta.v1';
export const DEFAULT_SYNC_COOLDOWN_MS = 45_000;
export const DEFAULT_FAST_TIMEOUT_MS = 8_000;
export const DEFAULT_OPEN_LIBRARY_TIMEOUT_MS = 12_000;

const FAST_SOURCE_IDS: ReadonlyArray<ExploreSourceId> = EXPLORE_SYNC_SOURCES.filter(
  (s) => s.id !== 'open-library',
).map((s) => s.id);

const CATEGORY_ORDER: ReadonlyArray<ExploreContentType> = [
  'noticia',
  'artigo',
  'podcast',
  'video',
  'livro',
];

let activeSyncPromise: Promise<ExploreSyncRunResult> | null = null;
let memoryCooldownState: ExploreSyncCooldownState | null = null;

export function isExploreSyncInFlight(): boolean {
  return activeSyncPromise !== null;
}

export function resetSyncOrchestratorForTests(): void {
  activeSyncPromise = null;
  memoryCooldownState = null;
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.removeItem(EXPLORE_SYNC_META_KEY);
    } catch {
      // ignore
    }
  }
}

export function loadExploreSyncCooldownState(): ExploreSyncCooldownState {
  if (typeof localStorage !== 'undefined') {
    try {
      const raw = localStorage.getItem(EXPLORE_SYNC_META_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<ExploreSyncCooldownState>;
        const state: ExploreSyncCooldownState = {
          lastAttemptAt:
            typeof parsed.lastAttemptAt === 'string' ? parsed.lastAttemptAt : '',
          lastSuccessAt:
            typeof parsed.lastSuccessAt === 'string' ? parsed.lastSuccessAt : '',
          lastStatus:
            typeof parsed.lastStatus === 'string'
              ? parsed.lastStatus
              : 'idle',
        };
        memoryCooldownState = state;
        return state;
      }
    } catch {
      // ignore storage errors
    }
  }

  return (
    memoryCooldownState ?? {
      lastAttemptAt: '',
      lastSuccessAt: '',
      lastStatus: 'idle',
    }
  );
}

function saveExploreSyncCooldownState(next: ExploreSyncCooldownState): void {
  memoryCooldownState = next;
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(EXPLORE_SYNC_META_KEY, JSON.stringify(next));
    } catch {
      // ignore storage errors
    }
  }
}

export function getSyncCooldownRemainingMs(
  cooldownMs: number = DEFAULT_SYNC_COOLDOWN_MS,
  nowMs: number = Date.now(),
): number {
  if (cooldownMs <= 0) return 0;
  const state = loadExploreSyncCooldownState();
  if (!state.lastAttemptAt) return 0;
  const lastMs = Date.parse(state.lastAttemptAt);
  if (!Number.isFinite(lastMs)) return 0;
  const elapsed = nowMs - lastMs;
  if (elapsed < 0 || elapsed >= cooldownMs) return 0;
  return cooldownMs - elapsed;
}

function toSourceSummary(res: ConnectorFetchResult): ExploreSyncSourceSummary {
  return {
    sourceId: res.sourceId,
    sourceName: res.sourceName,
    category: res.category,
    ok: res.ok,
    recordCount: res.records.length,
    status: res.status,
    timedOut: res.timedOut,
    error: res.error,
    durationMs: res.durationMs,
  };
}

function readPreviousCache(options: RunExploreSyncOptions): ExploreSyncedCache {
  if (options.existingCache) return options.existingCache;
  if (typeof localStorage !== 'undefined') return loadExploreSyncCache();
  return { version: 1, items: [], weeklyBook: null, updatedAt: '' };
}

function readPreviousStore(options: RunExploreSyncOptions): ExploreStore {
  if (options.existingStore) return options.existingStore;
  if (typeof localStorage !== 'undefined') return loadExploreStore();
  return {
    version: 1,
    items: [],
    savedIds: [],
    folders: [],
    savedEntries: [],
    weeklyBooks: [],
    preservedSnapshots: {},
  };
}

function readExistingNotes(
  options: RunExploreSyncOptions,
): ReadonlyArray<Note> {
  if (options.existingNotes) return options.existingNotes;
  if (typeof localStorage !== 'undefined') return loadAtlasData().notes;
  return [];
}

function collectReferencedIds(
  store: ExploreStore,
  notes: ReadonlyArray<Note>,
): Set<string> {
  const refs = new Set<string>();
  for (const entry of store.savedEntries) {
    if (entry.itemId) refs.add(entry.itemId);
  }
  for (const note of notes) {
    if (note.exploreOriginId) refs.add(note.exploreOriginId);
    for (const id of note.exploreRefs || []) {
      if (id) refs.add(id);
    }
  }
  return refs;
}

function mergeRetainedItemsFromFailedSources(
  freshCuratedItems: ReadonlyArray<ExploreItem>,
  previousCache: ExploreSyncedCache,
  failedSourceIds: ReadonlySet<ExploreSourceId>,
  maxPerCategory: number,
): {
  items: ExploreItem[];
  retainedSources: ExploreSourceId[];
} {
  if (failedSourceIds.size === 0 || previousCache.items.length === 0) {
    return {
      items: [...freshCuratedItems],
      retainedSources: [],
    };
  }

  const seenIds = new Set<string>();
  const seenUrls = new Set<string>();
  const byCategory = new Map<ExploreContentType, ExploreItem[]>();
  for (const cat of CATEGORY_ORDER) {
    byCategory.set(cat, []);
  }

  for (const item of freshCuratedItems) {
    seenIds.add(item.id);
    const canon =
      item.syncMeta?.canonicalUrl || canonicalizeExploreUrl(item.url);
    if (canon) seenUrls.add(canon);
    byCategory.get(item.type)?.push(item);
  }

  const retainedSourcesSet = new Set<ExploreSourceId>();

  for (const prevItem of previousCache.items) {
    const provider = prevItem.syncMeta?.provider as ExploreSourceId | undefined;
    if (!provider || !failedSourceIds.has(provider)) continue;
    if (seenIds.has(prevItem.id)) continue;
    const canon =
      prevItem.syncMeta?.canonicalUrl || canonicalizeExploreUrl(prevItem.url);
    if (canon && seenUrls.has(canon)) continue;

    const list = byCategory.get(prevItem.type);
    if (!list || list.length >= maxPerCategory) continue;

    seenIds.add(prevItem.id);
    if (canon) seenUrls.add(canon);
    list.push(prevItem);
    retainedSourcesSet.add(provider);
  }

  const merged: ExploreItem[] = [];
  for (const cat of CATEGORY_ORDER) {
    merged.push(...(byCategory.get(cat) || []));
  }

  return {
    items: merged,
    retainedSources: [...retainedSourcesSet],
  };
}

function buildFinalMergedState(
  sourceResults: ReadonlyArray<ConnectorFetchResult>,
  pendingOrFailedSources: ReadonlySet<ExploreSourceId>,
  previousCache: ExploreSyncedCache,
  previousStore: ExploreStore,
  notes: ReadonlyArray<Note>,
  options: RunExploreSyncOptions,
  startedAt: string,
  persist: boolean,
): {
  status: 'success' | 'partial' | 'error';
  updatedAt: string;
  rawFoundCount: number;
  curatedSelectedCount: number;
  respondedSources: ExploreSyncSourceSummary[];
  failedSources: ExploreSyncSourceSummary[];
  partialRetentionSources: ExploreSourceId[];
  cache: ExploreSyncedCache;
  store: ExploreStore;
  preservedSnapshotIds: string[];
  persisted: boolean;
} {
  const respondedRaw = sourceResults.filter((s) => s.ok);
  const failedRaw = sourceResults.filter((s) => !s.ok);
  const respondedSources = respondedRaw.map(toSourceSummary);
  const failedSources = failedRaw.map(toSourceSummary);

  const combinedFresh = dedupeNormalizedRecordsByExternalKey(
    respondedRaw.flatMap((s) => s.records),
  );

  if (respondedRaw.length === 0) {
    return {
      status: 'error',
      updatedAt: previousCache.updatedAt,
      rawFoundCount: 0,
      curatedSelectedCount: 0,
      respondedSources,
      failedSources,
      partialRetentionSources: [],
      cache: previousCache,
      store: previousStore,
      preservedSnapshotIds: [],
      persisted: false,
    };
  }

  const updatedAt = new Date(options.now ?? Date.now()).toISOString();
  const maxPerCategory = Math.max(1, options.maxPerCategory ?? 7);

  const mergeRes = mergeCuratedCatalogWithCache(combinedFresh, {
    maxPerCategory,
    maxPerSourcePerCategory: options.maxPerSourcePerCategory,
    minRelevanceScore: options.minRelevanceScore,
    referenceDate:
      options.referenceDate ??
      (options.now !== undefined ? new Date(options.now) : undefined),
    updatedAt,
    existingCache: previousCache,
    existingStore: previousStore,
    existingNotes: notes,
  });

  const retainSet = new Set<ExploreSourceId>([
    ...pendingOrFailedSources,
    ...failedRaw.map((s) => s.sourceId),
  ]);

  const { items: finalItems, retainedSources } =
    mergeRetainedItemsFromFailedSources(
      mergeRes.cache.items,
      previousCache,
      retainSet,
      maxPerCategory,
    );

  const finalItemIds = new Set(finalItems.map((i) => i.id));
  let finalWeeklyBook: WeeklyBookEntry | null = mergeRes.cache.weeklyBook ?? null;
  if (
    !finalWeeklyBook &&
    previousCache.weeklyBook &&
    previousCache.weeklyBook.origin === 'synced'
  ) {
    finalWeeklyBook = previousCache.weeklyBook;
  }

  // Ensure snapshots exist for any previously cached referenced item that is no longer active
  const referencedIds = collectReferencedIds(previousStore, notes);
  const nextSnapshots: Record<string, ExploreItemSnapshot> = {
    ...(previousStore.preservedSnapshots || {}),
  };
  const preservedSnapshotIds: string[] = [];

  const prevPool: ExploreItem[] = [
    ...previousCache.items,
    ...(previousCache.weeklyBook
      ? [weeklyBookToExploreItem(previousCache.weeklyBook)]
      : []),
  ];

  for (const prevItem of prevPool) {
    if (
      prevItem.origin === 'synced' &&
      referencedIds.has(prevItem.id) &&
      !finalItemIds.has(prevItem.id) &&
      !nextSnapshots[prevItem.id]
    ) {
      nextSnapshots[prevItem.id] = createExploreSnapshot(prevItem, updatedAt);
      preservedSnapshotIds.push(prevItem.id);
    }
  }

  const nextStore: ExploreStore = {
    ...previousStore,
    preservedSnapshots: nextSnapshots,
  };

  const nextCache: ExploreSyncedCache = {
    version: 1,
    items: finalItems,
    weeklyBook: finalWeeklyBook,
    weeklyBookHistory: mergeRes.cache.weeklyBookHistory ?? previousCache.weeklyBookHistory ?? [],
    updatedAt,
  };

  let persisted = false;
  if (persist && typeof localStorage !== 'undefined') {
    let storeOk = true;
    if (preservedSnapshotIds.length > 0) {
      storeOk = saveExploreStore(nextStore);
    }
    const cacheOk = saveExploreSyncCache(nextCache);
    persisted = storeOk && cacheOk;
  }

  const status = failedRaw.length > 0 ? 'partial' : 'success';
  void startedAt;

  return {
    status,
    updatedAt,
    rawFoundCount: combinedFresh.length,
    curatedSelectedCount: mergeRes.curation.items.length,
    respondedSources,
    failedSources,
    partialRetentionSources: retainedSources,
    cache: nextCache,
    store: nextStore,
    preservedSnapshotIds,
    persisted,
  };
}

export async function runOnDemandExploreSync(
  options: RunExploreSyncOptions = {},
): Promise<ExploreSyncRunResult> {
  const startedAt = new Date(options.now ?? Date.now()).toISOString();
  const previousCache = readPreviousCache(options);
  const previousStore = readPreviousStore(options);
  const notes = readExistingNotes(options);

  if (activeSyncPromise) {
    return {
      status: 'already_in_progress',
      startedAt,
      finishedAt: startedAt,
      updatedAt: previousCache.updatedAt,
      cooldownRemainingMs: 0,
      rawFoundCount: 0,
      curatedSelectedCount: 0,
      totalSources: EXPLORE_SYNC_SOURCES.length,
      respondedSources: [],
      failedSources: [],
      partialRetentionSources: [],
      cache: previousCache,
      store: previousStore,
      preservedSnapshotIds: [],
      persisted: false,
    };
  }

  const cooldownMs = options.cooldownMs ?? DEFAULT_SYNC_COOLDOWN_MS;
  const nowMs = options.now ?? Date.now();
  if (!options.force) {
    const remaining = getSyncCooldownRemainingMs(cooldownMs, nowMs);
    if (remaining > 0) {
      return {
        status: 'cooldown',
        startedAt,
        finishedAt: startedAt,
        updatedAt: previousCache.updatedAt,
        cooldownRemainingMs: remaining,
        rawFoundCount: 0,
        curatedSelectedCount: 0,
        totalSources: EXPLORE_SYNC_SOURCES.length,
        respondedSources: [],
        failedSources: [],
        partialRetentionSources: [],
        cache: previousCache,
        store: previousStore,
        preservedSnapshotIds: [],
        persisted: false,
      };
    }
  }

  const prevMeta = loadExploreSyncCooldownState();
  saveExploreSyncCooldownState({
    lastAttemptAt: new Date(nowMs).toISOString(),
    lastSuccessAt: prevMeta.lastSuccessAt,
    lastStatus: 'syncing',
  });

  const execute = async (): Promise<ExploreSyncRunResult> => {
    options.onProgress?.({
      phase: 'started',
      activeLabel: 'Consultando fontes públicas…',
      respondedCount: 0,
      totalSourcesCount: EXPLORE_SYNC_SOURCES.length,
    });

    const fastPromise = runAllSyncConnectors({
      query: options.query,
      timeoutMs: options.fastTimeoutMs ?? DEFAULT_FAST_TIMEOUT_MS,
      fetchImpl: options.fetchImpl,
      sourceIds: FAST_SOURCE_IDS,
    });

    const openLibraryPromise = runAllSyncConnectors({
      query: options.query,
      timeoutMs:
        options.openLibraryTimeoutMs ?? DEFAULT_OPEN_LIBRARY_TIMEOUT_MS,
      fetchImpl: options.fetchImpl,
      sourceIds: ['open-library'],
    });

    let workingCache = previousCache;
    let workingStore = previousStore;
    const accumulatedSnapshotIds = new Set<string>();

    // Emit partial result immediately when the 11 faster sources settle,
    // without blocking on Open Library's higher latency.
    const fastBatch = await fastPromise;
    const fastRespondedCount = fastBatch.sources.filter((s) => s.ok).length;

    if (fastRespondedCount > 0) {
      const intermediate = buildFinalMergedState(
        fastBatch.sources,
        new Set<ExploreSourceId>(['open-library']),
        workingCache,
        workingStore,
        notes,
        options,
        startedAt,
        true,
      );
      workingCache = intermediate.cache;
      workingStore = intermediate.store;
      for (const sid of intermediate.preservedSnapshotIds) {
        accumulatedSnapshotIds.add(sid);
      }

      const partialRun: ExploreSyncRunResult = {
        ...intermediate,
        startedAt,
        finishedAt: new Date().toISOString(),
        cooldownRemainingMs: 0,
        totalSources: EXPLORE_SYNC_SOURCES.length,
      };

      options.onProgress?.(
        {
          phase: 'fast_ready',
          activeLabel:
            'Fontes principais atualizadas · aguardando catálogo de livros…',
          respondedCount: fastRespondedCount,
          totalSourcesCount: EXPLORE_SYNC_SOURCES.length,
        },
        partialRun,
      );
    }

    const openLibraryBatch = await openLibraryPromise;

    const bySourceId = new Map<ExploreSourceId, ConnectorFetchResult>();
    for (const s of [...fastBatch.sources, ...openLibraryBatch.sources]) {
      bySourceId.set(s.sourceId, s);
    }
    const orderedSources = EXPLORE_SYNC_SOURCES.map(
      (def) => bySourceId.get(def.id),
    ).filter((s): s is ConnectorFetchResult => Boolean(s));

    const finalState = buildFinalMergedState(
      orderedSources,
      new Set<ExploreSourceId>(),
      previousCache,
      workingStore,
      notes,
      options,
      startedAt,
      true,
    );
    for (const sid of finalState.preservedSnapshotIds) {
      accumulatedSnapshotIds.add(sid);
    }

    const finishedAt = new Date().toISOString();
    const result: ExploreSyncRunResult = {
      ...finalState,
      preservedSnapshotIds: [...accumulatedSnapshotIds],
      startedAt,
      finishedAt,
      cooldownRemainingMs: 0,
      totalSources: orderedSources.length,
    };

    saveExploreSyncCooldownState({
      lastAttemptAt: new Date(nowMs).toISOString(),
      lastSuccessAt:
        finalState.status === 'error'
          ? prevMeta.lastSuccessAt
          : result.updatedAt,
      lastStatus: finalState.status,
    });

    options.onProgress?.(
      {
        phase: 'completed',
        activeLabel:
          result.status === 'error'
            ? 'Nenhuma fonte externa respondeu.'
            : 'Sincronização concluída.',
        respondedCount: result.respondedSources.length,
        totalSourcesCount: result.totalSources,
      },
      result,
    );

    return result;
  };

  activeSyncPromise = execute().finally(() => {
    activeSyncPromise = null;
  });

  return activeSyncPromise;
}
