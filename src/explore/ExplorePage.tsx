import { useEffect, useMemo, useRef, useState } from 'react';
import { pruneActivityForTarget, recordActivity } from '../activity/storage';
import { Ic } from '../components/Icons';
import { norm, nowIso, uid } from '../storage';
import type { Note } from '../types';
import { CollectionView } from './CollectionView';
import { ExploreCard } from './ExploreCard';
import { ExploreDetailModal } from './ExploreDetailModal';
import { ExploreFormModal } from './ExploreFormModal';
import { ExploreNav } from './ExploreNav';
import { ExploreThemes } from './ExploreThemes';
import { SaveToCollectionModal } from './SaveToCollectionModal';
import { WeeklyBookFormModal, WeeklyBookHistoryModal } from './WeeklyBookModal';
import { WeeklyBookSpotlight } from './WeeklyBookSpotlight';
import {
  CONTENT_TYPE_OPTIONS,
  DEMO_EXPLORE_ITEMS,
  DEMO_WEEKLY_BOOK,
  EXPLORE_SECTIONS,
  EXPLORE_THEMES,
  SECTION_TO_TYPE,
  THEME_NAME_BY_ID,
  TYPE_LABEL_BY_KEY,
} from './data';
import {
  buildAllKnownExploreItems,
  canonicalizeExploreUrl,
  createExploreSnapshot,
  isManualExploreItem,
  loadExploreStore,
  loadExploreSyncCache,
  mergeDisplayExploreItems,
  saveExploreStore,
  weeklyBookToExploreItem,
} from './storage';
import {
  DEFAULT_SYNC_COOLDOWN_MS,
  getSyncCooldownRemainingMs,
  rotateWeeklyBookRecommendation,
  runOnDemandExploreSync,
  type ExploreSyncProgress,
  type ExploreSyncRunResult,
} from './sync';
import type {
  ExploreContentStatus,
  ExploreContentType,
  ExploreFolder,
  ExploreItem,
  ExploreSavedEntry,
  ExploreSectionId,
  ExploreStore,
  ExploreSyncedCache,
  ExploreThemeId,
  WeeklyBookEntry,
} from './types';

function formatSyncTimestamp(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const datePart = d.toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: 'short',
  });
  const timePart = d.toLocaleTimeString('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
  });
  return `${datePart} às ${timePart}`;
}

function matchesItemFilters(
  item: ExploreItem,
  themeId: ExploreThemeId | null,
  normalizedQuery: string,
): boolean {
  if (themeId && !item.themeIds.includes(themeId)) {
    return false;
  }
  if (!normalizedQuery) return true;

  const themeNames = item.themeIds
    .map((id) => THEME_NAME_BY_ID[id] || '')
    .join(' ');
  const haystack = norm(
    `${item.title} ${item.description} ${item.source} ${themeNames} ${TYPE_LABEL_BY_KEY[item.type]}`,
  );
  return haystack.includes(normalizedQuery);
}

interface SaveTarget {
  id: string;
  title: string;
  type: ExploreContentType;
  status: ExploreContentStatus;
}

export function ExplorePage({
  notes = [],
  initialItemId = null,
  onClearInitialItem,
  onAddToLibrary,
  onOpenLibraryNote,
  onExploreContentDeleted,
  onExploreCatalogChange,
  onExploreActivityChange,
}: {
  notes?: ReadonlyArray<Note>;
  initialItemId?: string | null;
  onClearInitialItem?: () => void;
  onAddToLibrary?: (item: ExploreItem) => { note: Note; created: boolean };
  onOpenLibraryNote?: (noteId: string) => void;
  onExploreContentDeleted?: (itemId: string) => void;
  onExploreCatalogChange?: () => void;
  onExploreActivityChange?: () => void;
}) {
  const [store, setStore] = useState<ExploreStore>(loadExploreStore);
  const [syncCache, setSyncCache] =
    useState<ExploreSyncedCache>(loadExploreSyncCache);
  const [activeSection, setActiveSection] =
    useState<ExploreSectionId>('overview');
  const [activeThemeId, setActiveThemeId] = useState<ExploreThemeId | null>(
    null,
  );
  const [activeTypeFilter, setActiveTypeFilter] =
    useState<ExploreContentType | null>(null);
  const [collectionTypeFilter, setCollectionTypeFilter] =
    useState<ExploreContentType | null>(null);
  const [query, setQuery] = useState('');

  const [detailItem, setDetailItem] = useState<ExploreItem | null>(null);
  const [saveTarget, setSaveTarget] = useState<SaveTarget | null>(null);
  const [libraryBanner, setLibraryBanner] = useState<{
    noteId: string;
    title: string;
    alreadyExists: boolean;
  } | null>(null);
  const [showAddForm, setShowAddForm] = useState(false);
  const [editingItem, setEditingItem] = useState<ExploreItem | null>(null);
  const [showBookForm, setShowBookForm] = useState(false);
  const [showBookHistory, setShowBookHistory] = useState(false);

  const [isSyncing, setIsSyncing] = useState(false);
  const [syncProgress, setSyncProgress] = useState<ExploreSyncProgress | null>(
    null,
  );
  const [syncFeedback, setSyncFeedback] = useState<ExploreSyncRunResult | null>(
    null,
  );
  const [cooldownSeconds, setCooldownSeconds] = useState<number>(() =>
    Math.ceil(getSyncCooldownRemainingMs(DEFAULT_SYNC_COOLDOWN_MS) / 1000),
  );
  const [recommendationNotice, setRecommendationNotice] = useState<string | null>(
    null,
  );
  const syncInFlightRef = useRef(false);

  useEffect(() => {
    if (cooldownSeconds <= 0) return;
    const timer = window.setInterval(() => {
      const remSec = Math.ceil(
        getSyncCooldownRemainingMs(DEFAULT_SYNC_COOLDOWN_MS) / 1000,
      );
      setCooldownSeconds(remSec);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldownSeconds]);

  const handleSyncContents = async () => {
    if (syncInFlightRef.current || isSyncing) return;
    const remMs = getSyncCooldownRemainingMs(DEFAULT_SYNC_COOLDOWN_MS);
    if (remMs > 0) {
      setCooldownSeconds(Math.ceil(remMs / 1000));
      return;
    }

    syncInFlightRef.current = true;
    setIsSyncing(true);
    setSyncFeedback(null);
    setSyncProgress({
      phase: 'started',
      activeLabel: 'Consultando fontes públicas…',
      respondedCount: 0,
      totalSourcesCount: 12,
    });

    try {
      const result = await runOnDemandExploreSync({
        existingStore: store,
        existingCache: syncCache,
        existingNotes: notes,
        onProgress: (progress, partialResult) => {
          setSyncProgress(progress);
          if (partialResult && partialResult.status !== 'error') {
            setSyncCache(partialResult.cache);
            if (partialResult.preservedSnapshotIds.length > 0) {
              setStore(partialResult.store);
            }
            onExploreCatalogChange?.();
          }
        },
      });

      if (result.status === 'cooldown') {
        setCooldownSeconds(Math.ceil(result.cooldownRemainingMs / 1000));
        return;
      }

      if (result.status !== 'already_in_progress') {
        if (result.status !== 'error') {
          setSyncCache(result.cache);
          setRecommendationNotice(null);
          if (result.preservedSnapshotIds.length > 0) {
            setStore(result.store);
          }
          onExploreCatalogChange?.();
        }
        setSyncFeedback(result);
        setCooldownSeconds(
          Math.ceil(getSyncCooldownRemainingMs(DEFAULT_SYNC_COOLDOWN_MS) / 1000),
        );
      }
    } finally {
      syncInFlightRef.current = false;
      setIsSyncing(false);
      setSyncProgress(null);
    }
  };

  const manualCatalogItems = useMemo(
    () => store.items.filter(isManualExploreItem),
    [store.items],
  );

  const syncedCatalogItems = useMemo(() => {
    const manualUrls = new Set<string>();
    for (const item of manualCatalogItems) {
      const canon = canonicalizeExploreUrl(item.url);
      if (canon) manualUrls.add(canon);
    }
    return syncCache.items.filter((item) => {
      const canon =
        item.syncMeta?.canonicalUrl || canonicalizeExploreUrl(item.url);
      return !canon || !manualUrls.has(canon);
    });
  }, [manualCatalogItems, syncCache.items]);

  const catalogRealItems = useMemo(
    () => mergeDisplayExploreItems(store.items, syncCache.items),
    [store.items, syncCache.items],
  );

  const allCollectionPool = useMemo<ExploreItem[]>(() => {
    const knownReal = buildAllKnownExploreItems(store, syncCache);
    const weeklyPool = [
      ...store.weeklyBooks,
      ...(syncCache.weeklyBook ? [syncCache.weeklyBook] : []),
      DEMO_WEEKLY_BOOK,
    ].map(weeklyBookToExploreItem);
    return [...knownReal, ...DEMO_EXPLORE_ITEMS, ...weeklyPool];
  }, [store, syncCache]);

  const poolById = useMemo(() => {
    const byId = new Map<string, ExploreItem>();
    for (const item of allCollectionPool) {
      if (!byId.has(item.id)) byId.set(item.id, item);
    }
    return byId;
  }, [allCollectionPool]);

  useEffect(() => {
    if (!initialItemId) return;
    const target = poolById.get(initialItemId);
    if (target) {
      setDetailItem(target);
    }
    onClearInitialItem?.();
  }, [initialItemId, poolById, onClearInitialItem]);

  const libraryNoteIdByExploreId = useMemo(() => {
    const map = new Map<string, string>();
    for (const note of notes) {
      if (note.exploreOriginId && !map.has(note.exploreOriginId)) {
        map.set(note.exploreOriginId, note.id);
      }
    }
    return map;
  }, [notes]);

  const handleAddToLibrary = (item: ExploreItem) => {
    if (!onAddToLibrary) return;
    const res = onAddToLibrary(item);
    if (res.created && item.origin === 'synced') {
      setStore(loadExploreStore());
    }
    setLibraryBanner({
      noteId: res.note.id,
      title: res.note.title,
      alreadyExists: !res.created,
    });
  };

  const updateStore = (updater: (prev: ExploreStore) => ExploreStore) => {
    setStore((prev) => {
      const next = updater(prev);
      saveExploreStore(next);
      return next;
    });
  };

  const upsertSavedEntry = (itemId: string, folderId: string | null) => {
    const resolvedItem = poolById.get(itemId);
    updateStore((prev) => {
      const validFolderId =
        folderId && prev.folders.some((f) => f.id === folderId)
          ? folderId
          : null;
      const existingEntry = prev.savedEntries.find((e) => e.itemId === itemId);
      const snapshot = resolvedItem
        ? createExploreSnapshot(resolvedItem)
        : existingEntry?.snapshot || prev.preservedSnapshots?.[itemId];

      const nextEntries: ExploreSavedEntry[] = existingEntry
        ? prev.savedEntries.map((e) =>
            e.itemId === itemId
              ? { ...e, folderId: validFolderId, snapshot: snapshot || e.snapshot }
              : e,
          )
        : [
            {
              itemId,
              folderId: validFolderId,
              savedAt: nowIso(),
              snapshot,
            },
            ...prev.savedEntries,
          ];
      return {
        ...prev,
        savedEntries: nextEntries,
        savedIds: nextEntries.map((e) => e.itemId),
      };
    });
  };

  const removeFromCollection = (itemId: string) => {
    updateStore((prev) => {
      const nextEntries = prev.savedEntries.filter((e) => e.itemId !== itemId);
      return {
        ...prev,
        savedEntries: nextEntries,
        savedIds: nextEntries.map((e) => e.itemId),
      };
    });
  };

  const createFolder = (
    rawName: string,
  ): { ok: boolean; folder?: ExploreFolder; error?: string } => {
    const cleanName = rawName.trim();
    if (!cleanName) {
      return { ok: false, error: 'Informe um nome para a pasta.' };
    }
    const duplicate = store.folders.some(
      (f) => norm(f.name) === norm(cleanName),
    );
    if (duplicate) {
      return { ok: false, error: 'Já existe uma pasta com esse nome.' };
    }
    const newFolder: ExploreFolder = {
      id: 'fld-' + uid(),
      name: cleanName,
      createdAt: nowIso(),
    };
    updateStore((prev) => ({
      ...prev,
      folders: [...prev.folders, newFolder],
    }));
    return { ok: true, folder: newFolder };
  };

  const renameFolder = (
    folderId: string,
    rawName: string,
  ): { ok: boolean; error?: string } => {
    const cleanName = rawName.trim();
    if (!cleanName) {
      return { ok: false, error: 'O nome da pasta não pode ficar vazio.' };
    }
    const duplicate = store.folders.some(
      (f) => f.id !== folderId && norm(f.name) === norm(cleanName),
    );
    if (duplicate) {
      return { ok: false, error: 'Já existe outra pasta com esse nome.' };
    }
    updateStore((prev) => ({
      ...prev,
      folders: prev.folders.map((f) =>
        f.id === folderId ? { ...f, name: cleanName } : f,
      ),
    }));
    return { ok: true };
  };

  const deleteFolder = (folderId: string) => {
    updateStore((prev) => ({
      ...prev,
      folders: prev.folders.filter((f) => f.id !== folderId),
      savedEntries: prev.savedEntries.map((entry) =>
        entry.folderId === folderId ? { ...entry, folderId: null } : entry,
      ),
    }));
  };

  const deleteExploreContent = (itemId: string) => {
    const isManualItem = store.items.some(
      (item) => item.id === itemId && isManualExploreItem(item),
    );
    const isManualWeeklyBook = store.weeklyBooks.some(
      (book) => book.id === itemId && isManualExploreItem(book),
    );
    if (!isManualItem && !isManualWeeklyBook) return;

    updateStore((prev) => {
      const nextEntries = prev.savedEntries.filter((e) => e.itemId !== itemId);
      const nextSnapshots = { ...(prev.preservedSnapshots || {}) };
      delete nextSnapshots[itemId];
      return {
        ...prev,
        items: prev.items.filter(
          (item) => !(item.id === itemId && isManualExploreItem(item)),
        ),
        weeklyBooks: prev.weeklyBooks.filter(
          (book) => !(book.id === itemId && isManualExploreItem(book)),
        ),
        savedEntries: nextEntries,
        savedIds: nextEntries.map((e) => e.itemId),
        preservedSnapshots: nextSnapshots,
      };
    });

    setDetailItem((curr) => (curr && curr.id === itemId ? null : curr));
    setSaveTarget((curr) => (curr && curr.id === itemId ? null : curr));
    pruneActivityForTarget('explore', itemId);
    onExploreContentDeleted?.(itemId);
    onExploreActivityChange?.();
  };

  const handleAddContent = (newItem: ExploreItem) => {
    updateStore((prev) => ({
      ...prev,
      items: [newItem, ...prev.items],
    }));
    recordActivity('explore_create', newItem.id, newItem.createdAt);
    onExploreActivityChange?.();
    setShowAddForm(false);

    if (activeSection === 'collection') {
      const targetOpt = CONTENT_TYPE_OPTIONS.find(
        (opt) => opt.value === newItem.type,
      );
      setActiveSection(targetOpt ? targetOpt.section : 'overview');
    } else if (activeSection !== 'overview') {
      const currentType = SECTION_TO_TYPE[activeSection];
      if (currentType !== newItem.type) {
        const targetOpt = CONTENT_TYPE_OPTIONS.find(
          (opt) => opt.value === newItem.type,
        );
        if (targetOpt) setActiveSection(targetOpt.section);
      }
    }

    if (activeThemeId && !newItem.themeIds.includes(activeThemeId)) {
      setActiveThemeId(null);
    }
    if (activeTypeFilter && activeTypeFilter !== newItem.type) {
      setActiveTypeFilter(null);
    }
    if (query.trim()) {
      const themeNames = newItem.themeIds
        .map((id) => THEME_NAME_BY_ID[id] || '')
        .join(' ');
      const haystack = norm(
        `${newItem.title} ${newItem.description} ${newItem.source} ${themeNames} ${TYPE_LABEL_BY_KEY[newItem.type]}`,
      );
      if (!haystack.includes(norm(query.trim()))) {
        setQuery('');
      }
    }
  };

  const handleUpdateContent = (updatedItem: ExploreItem) => {
    updateStore((prev) => ({
      ...prev,
      items: prev.items.map((item) =>
        item.id === updatedItem.id ? updatedItem : item,
      ),
    }));
    setDetailItem((curr) =>
      curr && curr.id === updatedItem.id ? updatedItem : curr,
    );
    setEditingItem(null);
  };

  const handleAddWeeklyBook = (entry: WeeklyBookEntry) => {
    updateStore((prev) => ({
      ...prev,
      weeklyBooks: [entry, ...prev.weeklyBooks],
      weeklyBookMode: 'manual',
    }));
    recordActivity('explore_create', entry.id, entry.createdAt);
    onExploreActivityChange?.();
    setRecommendationNotice(null);
    setShowBookForm(false);
  };

  const handleUseAutomaticWeeklyBook = () => {
    updateStore((prev) => ({
      ...prev,
      weeklyBookMode: 'auto',
    }));
    setRecommendationNotice(null);
  };

  const handleRotateRecommendation = () => {
    const result = rotateWeeklyBookRecommendation(syncCache, { persist: true });
    if (result.changed) {
      setSyncCache(result.cache);
      setRecommendationNotice(null);
    } else {
      setRecommendationNotice(result.message);
    }
  };

  const isManualWeeklyBookActive =
    store.weeklyBookMode !== 'auto' && store.weeklyBooks.length > 0;

  const fallbackSyncedBook = useMemo<WeeklyBookEntry | null>(() => {
    if (syncCache.weeklyBook) return syncCache.weeklyBook;
    const firstBook = syncCache.items.find((item) => item.type === 'livro');
    if (!firstBook) return null;
    return {
      id: firstBook.id,
      title: firstBook.title,
      author: firstBook.author || firstBook.source,
      themeIds: firstBook.themeIds,
      summary: firstBook.description,
      editorialNote: firstBook.editorialNote,
      source: firstBook.source,
      url: firstBook.url,
      publishedAt: firstBook.publishedAt,
      createdAt: firstBook.createdAt,
      status: 'real',
      origin: 'synced',
      syncMeta: firstBook.syncMeta,
      publisher: firstBook.publisher,
      language: firstBook.language,
      coverUrl: firstBook.coverUrl,
      coverKicker: 'Curadoria sincronizada',
      coverEdition: firstBook.editionInfo,
    };
  }, [syncCache.weeklyBook, syncCache.items]);

  const activeWeeklyBook = isManualWeeklyBookActive
    ? store.weeklyBooks[0]
    : fallbackSyncedBook || DEMO_WEEKLY_BOOK;

  const entryByItemId = useMemo(() => {
    const map = new Map<string, ExploreSavedEntry>();
    for (const entry of store.savedEntries) {
      map.set(entry.itemId, entry);
    }
    return map;
  }, [store.savedEntries]);

  const folderNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const folder of store.folders) {
      map.set(folder.id, folder.name);
    }
    return map;
  }, [store.folders]);

  const collectionItems = useMemo<ExploreItem[]>(() => {
    return store.savedEntries
      .map((entry) => poolById.get(entry.itemId))
      .filter((item): item is ExploreItem => Boolean(item));
  }, [poolById, store.savedEntries]);

  const saveModalCounts = useMemo(() => {
    const folderCounts: Record<string, number> = {};
    let unassignedCount = 0;
    for (const item of collectionItems) {
      const fid = entryByItemId.get(item.id)?.folderId ?? null;
      if (fid && folderNameById.has(fid)) {
        folderCounts[fid] = (folderCounts[fid] || 0) + 1;
      } else {
        unassignedCount += 1;
      }
    }
    return { folderCounts, unassignedCount };
  }, [collectionItems, entryByItemId, folderNameById]);

  const openSaveModalById = (id: string) => {
    const item = poolById.get(id);
    if (!item) return;
    setSaveTarget({
      id: item.id,
      title: item.title,
      type: item.type,
      status: item.status,
    });
  };

  const getFolderLabel = (itemId: string): string | undefined => {
    const entry = entryByItemId.get(itemId);
    if (!entry) return undefined;
    if (entry.folderId && folderNameById.has(entry.folderId)) {
      return folderNameById.get(entry.folderId);
    }
    return 'Sem pasta';
  };

  const themeCounts = useMemo(() => {
    const counts: Record<ExploreThemeId, number> = {
      'historia-cultura': 0,
      'sociedade-politica': 0,
      'psicologia-comportamento': 0,
      'arte-literatura': 0,
      'ciencia-tecnologia': 0,
      'filosofia-pensamento': 0,
      'atualidades-mundo': 0,
    };
    const pool =
      activeTypeFilter && activeSection === 'overview'
        ? catalogRealItems.filter((item) => item.type === activeTypeFilter)
        : catalogRealItems;
    pool.forEach((item) => {
      item.themeIds.forEach((themeId) => {
        counts[themeId] = (counts[themeId] || 0) + 1;
      });
    });
    return counts;
  }, [catalogRealItems, activeSection, activeTypeFilter]);

  const normalizedQuery = norm(query.trim());

  const sectionType =
    activeSection !== 'overview' && activeSection !== 'collection'
      ? SECTION_TO_TYPE[activeSection]
      : activeSection === 'overview'
        ? activeTypeFilter
        : null;

  const manualItemsInScope = useMemo(
    () =>
      sectionType
        ? manualCatalogItems.filter((item) => item.type === sectionType)
        : manualCatalogItems,
    [manualCatalogItems, sectionType],
  );

  const filteredManualItems = useMemo(
    () =>
      manualItemsInScope.filter((item) =>
        matchesItemFilters(item, activeThemeId, normalizedQuery),
      ),
    [manualItemsInScope, activeThemeId, normalizedQuery],
  );

  const syncedItemsInScope = useMemo(
    () =>
      sectionType
        ? syncedCatalogItems.filter((item) => item.type === sectionType)
        : syncedCatalogItems,
    [syncedCatalogItems, sectionType],
  );

  const filteredSyncedItems = useMemo(
    () =>
      syncedItemsInScope.filter((item) =>
        matchesItemFilters(item, activeThemeId, normalizedQuery),
      ),
    [syncedItemsInScope, activeThemeId, normalizedQuery],
  );

  const filteredDemoItems = useMemo(() => {
    const demoPool = sectionType
      ? DEMO_EXPLORE_ITEMS.filter((item) => item.type === sectionType)
      : DEMO_EXPLORE_ITEMS;
    return demoPool.filter((item) =>
      matchesItemFilters(item, activeThemeId, normalizedQuery),
    );
  }, [sectionType, activeThemeId, normalizedQuery]);

  const currentSectionTab =
    EXPLORE_SECTIONS.find((s) => s.id === activeSection) || EXPLORE_SECTIONS[0];
  const activeTheme = activeThemeId
    ? EXPLORE_THEMES.find((t) => t.id === activeThemeId) || null
    : null;

  const hasFilters = Boolean(
    activeThemeId ||
      normalizedQuery ||
      (activeSection === 'overview' && activeTypeFilter) ||
      (activeSection === 'collection' && collectionTypeFilter),
  );

  const clearFilters = () => {
    setActiveThemeId(null);
    setActiveTypeFilter(null);
    setCollectionTypeFilter(null);
    setQuery('');
  };

  const formInitialType: ExploreContentType =
    activeSection !== 'overview' && activeSection !== 'collection'
      ? SECTION_TO_TYPE[activeSection]
      : activeTypeFilter || 'artigo';

  const renderDemoShowcase = () => (
    <section
      className="ex-section ex-demo-section"
      aria-labelledby="ex-demo-heading"
    >
      <div className="ex-sec-head">
        <div>
          <h2 id="ex-demo-heading">Exemplos demonstrativos (ilustrativos)</h2>
          <p className="ex-sec-sub">
            Conteúdos fictícios exibidos apenas para ilustrar o layout
            editorial. Não representam recomendações reais do Atlas nem possuem
            links externos.
          </p>
        </div>
        <span className="ex-count-lbl">
          {filteredDemoItems.length}{' '}
          {filteredDemoItems.length === 1 ? 'exemplo' : 'exemplos'}
        </span>
      </div>

      {filteredDemoItems.length > 0 ? (
        <div className="ex-grid">
          {filteredDemoItems.map((item) => (
            <ExploreCard
              key={item.id}
              item={item}
              saved={entryByItemId.has(item.id)}
              folderLabel={getFolderLabel(item.id)}
              libraryNoteId={libraryNoteIdByExploreId.get(item.id) || null}
              onOpen={setDetailItem}
              onToggleSave={openSaveModalById}
              onAddToLibrary={onAddToLibrary ? handleAddToLibrary : undefined}
              onOpenLibraryNote={onOpenLibraryNote}
              onSelectTheme={(themeId) => setActiveThemeId(themeId)}
            />
          ))}
        </div>
      ) : (
        <div className="ex-empty">
          <h3>Nenhum exemplo demonstrativo para este filtro</h3>
          <p>
            Os exemplos ilustrativos não correspondem aos filtros atuais.
          </p>
        </div>
      )}
    </section>
  );

  return (
    <div className="page ex-page">
      <header className="ex-header">
        <div className="ex-header-copy">
          <div className="ex-eyebrow">
            Curadoria pessoal · Referências cadastradas separadas dos exemplos
            demonstrativos
          </div>
          <h1>Explore</h1>
          <p className="ex-subtitle">
            Descubra ideias, conheça perspectivas e amplie seu repertório.
          </p>
        </div>
      </header>

      <div className="ex-sticky-bar">
        <label className="ex-search">
          <Ic n="search" s={16} />
          <input
            type="search"
            aria-label={
              activeSection === 'collection'
                ? 'Pesquisar na coleção'
                : 'Pesquisar no Explore'
            }
            placeholder={
              activeSection === 'collection'
                ? 'Pesquisar na coleção…'
                : 'Pesquisar títulos, temas ou fontes…'
            }
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          {query && (
            <button
              type="button"
              className="ex-search-clear"
              aria-label="Limpar pesquisa do Explore"
              onClick={() => setQuery('')}
            >
              <Ic n="x" s={14} />
            </button>
          )}
        </label>
        <div className="ex-sticky-actions">
          <button
            type="button"
            className="btn ghost ex-add-btn"
            onClick={() => setShowAddForm(true)}
          >
            <Ic n="plus" s={15} />
            <span>Adicionar conteúdo</span>
          </button>
        </div>
      </div>

      <ExploreNav
        sections={EXPLORE_SECTIONS}
        activeSection={activeSection}
        onSelectSection={setActiveSection}
        savedCount={collectionItems.length}
      />

      {libraryBanner && (
        <div className="ex-library-banner" role="status">
          <div className="ex-library-banner-copy">
            <Ic n="lib" s={15} />
            <span>
              {libraryBanner.alreadyExists
                ? 'Este conteúdo já está na Biblioteca:'
                : 'Nota adicionada à Biblioteca:'}{' '}
              <strong>{libraryBanner.title}</strong>
            </span>
          </div>
          <div className="ex-library-banner-actions">
            {onOpenLibraryNote && (
              <button
                type="button"
                className="btn ghost sm"
                onClick={() => onOpenLibraryNote(libraryBanner.noteId)}
              >
                Abrir nota
              </button>
            )}
            <button
              type="button"
              className="ibtn"
              aria-label="Fechar aviso"
              onClick={() => setLibraryBanner(null)}
            >
              <Ic n="x" s={15} />
            </button>
          </div>
        </div>
      )}

      {activeSection === 'overview' && (
        <>
          {!hasFilters && (
            <WeeklyBookSpotlight
              book={activeWeeklyBook}
              historyCount={store.weeklyBooks.length}
              saved={entryByItemId.has(activeWeeklyBook.id)}
              folders={store.folders}
              currentFolderId={
                entryByItemId.get(activeWeeklyBook.id)?.folderId ?? null
              }
              libraryNoteId={
                libraryNoteIdByExploreId.get(activeWeeklyBook.id) || null
              }
              isManualOverride={isManualWeeklyBookActive}
              recommendationNotice={recommendationNotice}
              onRotateRecommendation={handleRotateRecommendation}
              onUseAutomaticWeeklyBook={handleUseAutomaticWeeklyBook}
              onOpenSaveModal={() => openSaveModalById(activeWeeklyBook.id)}
              onMoveFolder={upsertSavedEntry}
              onAddToLibrary={
                onAddToLibrary
                  ? () =>
                      handleAddToLibrary(
                        weeklyBookToExploreItem(activeWeeklyBook),
                      )
                  : undefined
              }
              onOpenLibraryNote={onOpenLibraryNote}
              onSelectTheme={(themeId) => setActiveThemeId(themeId)}
              onOpenForm={() => setShowBookForm(true)}
              onOpenHistory={() => setShowBookHistory(true)}
            />
          )}

          <ExploreThemes
            themes={EXPLORE_THEMES}
            activeThemeId={activeThemeId}
            itemCounts={themeCounts}
            onSelectTheme={setActiveThemeId}
          />

          <section
            className="ex-section"
            aria-labelledby="ex-selection-heading"
          >
            <div className="ex-sec-head">
              <div>
                <h2 id="ex-selection-heading">
                  {activeTheme
                    ? `Conteúdos cadastrados por você · ${activeTheme.name}`
                    : 'Conteúdos cadastrados por você'}
                </h2>
                <p className="ex-sec-sub">
                  Referências reais adicionadas manualmente por você, com link
                  direto para o material original.
                </p>
              </div>
              <div className="ex-sec-actions">
                {hasFilters && (
                  <button
                    type="button"
                    className="btn ghost sm"
                    onClick={clearFilters}
                  >
                    Limpar filtros
                  </button>
                )}
                <span className="ex-count-lbl">
                  {filteredManualItems.length}{' '}
                  {filteredManualItems.length === 1 ? 'cadastrado' : 'cadastrados'}
                </span>
              </div>
            </div>

            <div
              className="ex-theme-filter-strip"
              aria-label="Filtrar por tipo de conteúdo"
            >
              <button
                type="button"
                className={
                  'ex-filter-tab' + (activeTypeFilter === null ? ' on' : '')
                }
                onClick={() => setActiveTypeFilter(null)}
              >
                Todos os tipos
              </button>
              {CONTENT_TYPE_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  className={
                    'ex-filter-tab' +
                    (activeTypeFilter === opt.value ? ' on' : '')
                  }
                  onClick={() =>
                    setActiveTypeFilter(
                      activeTypeFilter === opt.value ? null : opt.value,
                    )
                  }
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {filteredManualItems.length > 0 ? (
              <div className="ex-grid">
                {filteredManualItems.map((item) => (
                  <ExploreCard
                    key={item.id}
                    item={item}
                    saved={entryByItemId.has(item.id)}
                    folderLabel={getFolderLabel(item.id)}
                    libraryNoteId={
                      libraryNoteIdByExploreId.get(item.id) || null
                    }
                    onOpen={setDetailItem}
                    onToggleSave={openSaveModalById}
                    onAddToLibrary={
                      onAddToLibrary ? handleAddToLibrary : undefined
                    }
                    onOpenLibraryNote={onOpenLibraryNote}
                    onSelectTheme={(themeId) => setActiveThemeId(themeId)}
                  />
                ))}
              </div>
            ) : manualItemsInScope.length === 0 ? (
              <div className="ex-empty">
                <h3>Nenhum conteúdo cadastrado por você ainda</h3>
                <p>
                  {activeTypeFilter
                    ? 'Ainda não há referências manuais neste tipo. Adicione uma referência com URL original para mantê-la separada da curadoria sincronizada.'
                    : 'Adicione notícias, artigos, podcasts, documentários ou livros com URLs próprias para compor seu acervo manual.'}
                </p>
                <div className="ex-empty-actions">
                  <button
                    type="button"
                    className="btn sm"
                    onClick={() => setShowAddForm(true)}
                  >
                    <Ic n="plus" s={14} />
                    <span>Adicionar conteúdo</span>
                  </button>
                  {activeTypeFilter && (
                    <button
                      type="button"
                      className="btn ghost sm"
                      onClick={() => setActiveTypeFilter(null)}
                    >
                      Ver todos os tipos
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <div className="ex-empty">
                <h3>Nenhum conteúdo manual corresponde ao filtro</h3>
                <p>
                  Ajuste a pesquisa ou remova os filtros de tema e tipo para
                  visualizar suas referências cadastradas.
                </p>
                <button
                  type="button"
                  className="btn ghost sm"
                  onClick={clearFilters}
                >
                  Limpar filtros
                </button>
              </div>
            )}
          </section>

          <section
            className="ex-section ex-synced-section"
            aria-labelledby="ex-synced-heading"
          >
            <div className="ex-sec-head">
              <div>
                <h2 id="ex-synced-heading">
                  {activeTheme
                    ? `Curadoria sincronizada · ${activeTheme.name}`
                    : 'Curadoria sincronizada'}
                </h2>
                <p className="ex-sec-sub">
                  Conteúdos reais descobertos sob demanda em fontes públicas e
                  organizados automaticamente por tema e qualidade.
                </p>
              </div>
              <div className="ex-sec-actions">
                {syncCache.updatedAt && (
                  <span className="ex-sec-meta">
                    Atualizado em {formatSyncTimestamp(syncCache.updatedAt)}
                  </span>
                )}
                <span className="ex-count-lbl">
                  {filteredSyncedItems.length}{' '}
                  {filteredSyncedItems.length === 1
                    ? 'sincronizado'
                    : 'sincronizados'}
                </span>
              </div>
            </div>

            {filteredSyncedItems.length > 0 ? (
              <div className="ex-grid">
                {filteredSyncedItems.map((item) => (
                  <ExploreCard
                    key={item.id}
                    item={item}
                    saved={entryByItemId.has(item.id)}
                    folderLabel={getFolderLabel(item.id)}
                    libraryNoteId={
                      libraryNoteIdByExploreId.get(item.id) || null
                    }
                    onOpen={setDetailItem}
                    onToggleSave={openSaveModalById}
                    onAddToLibrary={
                      onAddToLibrary ? handleAddToLibrary : undefined
                    }
                    onOpenLibraryNote={onOpenLibraryNote}
                    onSelectTheme={(themeId) => setActiveThemeId(themeId)}
                  />
                ))}
              </div>
            ) : syncedItemsInScope.length === 0 ? (
              <div className="ex-empty">
                <h3>Nenhuma recomendação sincronizada neste recorte</h3>
                <p>
                  Use <strong>Atualizar conteúdos</strong> logo abaixo quando
                  quiser buscar referências reais em fontes públicas abertas.
                </p>
              </div>
            ) : (
              <div className="ex-empty">
                <h3>Nenhuma recomendação sincronizada corresponde ao filtro</h3>
                <p>
                  Limpe os filtros atuais para visualizar os demais itens
                  sincronizados no cache local.
                </p>
                <button
                  type="button"
                  className="btn ghost sm"
                  onClick={clearFilters}
                >
                  Limpar filtros
                </button>
              </div>
            )}

            <div className="ex-synced-footer" aria-live="polite">
              <div className="ex-synced-footer-status">
                {isSyncing ? (
                  <div className="ex-sync-strip-main">
                    <span className="ex-sync-dot is-active" aria-hidden="true" />
                    <span>
                      {syncProgress?.activeLabel ||
                        'Consultando fontes públicas…'}
                    </span>
                  </div>
                ) : syncFeedback ? (
                  <div className="ex-sync-feedback">
                    <div className="ex-sync-feedback-copy">
                      {syncFeedback.status === 'error' ? (
                        <span>
                          Não foi possível atualizar as fontes externas no
                          momento. Os conteúdos em cache anterior foram
                          preservados.
                        </span>
                      ) : (
                        <span>
                          <strong>{syncFeedback.rawFoundCount}</strong>{' '}
                          encontrados ·{' '}
                          <strong>{syncFeedback.curatedSelectedCount}</strong>{' '}
                          selecionados após curadoria ·{' '}
                          <strong>
                            {syncFeedback.respondedSources.length} de{' '}
                            {syncFeedback.totalSources}
                          </strong>{' '}
                          fontes responderam
                          {syncFeedback.updatedAt && (
                            <>
                              {' '}
                              · Atualizado em{' '}
                              {formatSyncTimestamp(syncFeedback.updatedAt)}
                            </>
                          )}
                        </span>
                      )}
                      {syncFeedback.status === 'partial' &&
                        syncFeedback.failedSources.length > 0 && (
                          <small className="ex-sync-partial-note">
                            Sem resposta de:{' '}
                            {syncFeedback.failedSources
                              .map((s) => s.sourceName)
                              .join(', ')}
                            . Resultados anteriores dessas fontes foram
                            preservados.
                          </small>
                        )}
                    </div>
                    <button
                      type="button"
                      className="ibtn"
                      aria-label="Fechar resumo da atualização"
                      onClick={() => setSyncFeedback(null)}
                    >
                      <Ic n="x" s={14} />
                    </button>
                  </div>
                ) : (
                  <div className="ex-sync-strip-idle">
                    <span>
                      {syncCache.updatedAt
                        ? `Última atualização da curadoria sincronizada: ${formatSyncTimestamp(syncCache.updatedAt)}`
                        : 'Curadoria sincronizada sob demanda · clique em Atualizar conteúdos para consultar todas as fontes públicas'}
                    </span>
                  </div>
                )}
              </div>

              <div className="ex-synced-footer-actions">
                {cooldownSeconds > 0 && (
                  <span className="ex-sec-meta">
                    Nova atualização disponível em {cooldownSeconds}s
                  </span>
                )}
                <button
                  type="button"
                  className="btn ex-sync-btn"
                  disabled={isSyncing || cooldownSeconds > 0}
                  aria-busy={isSyncing}
                  title={
                    isSyncing
                      ? 'Sincronização em andamento…'
                      : cooldownSeconds > 0
                        ? `Aguarde ${cooldownSeconds}s para atualizar novamente`
                        : 'Atualizar conteúdos reais de todas as fontes públicas'
                  }
                  onClick={handleSyncContents}
                >
                  <Ic n="refresh" s={15} />
                  <span>
                    {isSyncing ? 'Atualizando…' : 'Atualizar conteúdos'}
                  </span>
                </button>
              </div>
            </div>
          </section>

          {renderDemoShowcase()}
        </>
      )}

      {activeSection !== 'overview' && activeSection !== 'collection' && (
        <>
          <section className="ex-section" aria-labelledby="ex-area-heading">
            <div className="ex-sec-head">
              <div>
                <h2 id="ex-area-heading">
                  {currentSectionTab.label} · Cadastrados por você
                </h2>
                <p className="ex-sec-sub">{currentSectionTab.description}</p>
              </div>
              <div className="ex-sec-actions">
                {hasFilters && (
                  <button
                    type="button"
                    className="btn ghost sm"
                    onClick={clearFilters}
                  >
                    Limpar filtros
                  </button>
                )}
                <span className="ex-count-lbl">
                  {filteredManualItems.length}{' '}
                  {filteredManualItems.length === 1
                    ? 'cadastrado'
                    : 'cadastrados'}
                </span>
              </div>
            </div>

            <div className="ex-theme-filter-strip" aria-label="Filtrar por tema">
              <button
                type="button"
                className={
                  'ex-filter-tab' + (activeThemeId === null ? ' on' : '')
                }
                onClick={() => setActiveThemeId(null)}
              >
                Todos os temas
              </button>
              {EXPLORE_THEMES.map((theme) => (
                <button
                  key={theme.id}
                  type="button"
                  className={
                    'ex-filter-tab' + (activeThemeId === theme.id ? ' on' : '')
                  }
                  onClick={() =>
                    setActiveThemeId(
                      activeThemeId === theme.id ? null : theme.id,
                    )
                  }
                >
                  {theme.name}
                </button>
              ))}
            </div>

            {filteredManualItems.length > 0 ? (
              <div className="ex-grid">
                {filteredManualItems.map((item) => (
                  <ExploreCard
                    key={item.id}
                    item={item}
                    saved={entryByItemId.has(item.id)}
                    folderLabel={getFolderLabel(item.id)}
                    libraryNoteId={
                      libraryNoteIdByExploreId.get(item.id) || null
                    }
                    onOpen={setDetailItem}
                    onToggleSave={openSaveModalById}
                    onAddToLibrary={
                      onAddToLibrary ? handleAddToLibrary : undefined
                    }
                    onOpenLibraryNote={onOpenLibraryNote}
                    onSelectTheme={(themeId) => setActiveThemeId(themeId)}
                  />
                ))}
              </div>
            ) : manualItemsInScope.length === 0 ? (
              <div className="ex-empty">
                <h3>
                  Nenhum conteúdo manual cadastrado em {currentSectionTab.label}
                </h3>
                <p>
                  Esta categoria ainda não possui referências adicionadas
                  manualmente por você.
                </p>
                <button
                  type="button"
                  className="btn sm"
                  onClick={() => setShowAddForm(true)}
                >
                  <Ic n="plus" s={14} />
                  <span>Adicionar conteúdo</span>
                </button>
              </div>
            ) : (
              <div className="ex-empty">
                <h3>Nenhum conteúdo manual nesta combinação</h3>
                <p>
                  Não há referências manuais para este filtro em{' '}
                  {currentSectionTab.label}.
                </p>
                <button
                  type="button"
                  className="btn ghost sm"
                  onClick={clearFilters}
                >
                  Limpar filtros
                </button>
              </div>
            )}
          </section>

          <section
            className="ex-section ex-synced-section"
            aria-labelledby="ex-area-synced-heading"
          >
            <div className="ex-sec-head">
              <div>
                <h2 id="ex-area-synced-heading">
                  {currentSectionTab.label} · Curadoria sincronizada
                </h2>
                <p className="ex-sec-sub">
                  Sugestões selecionadas sob demanda em fontes públicas para{' '}
                  {currentSectionTab.label.toLowerCase()}.
                </p>
              </div>
              <div className="ex-sec-actions">
                {syncCache.updatedAt && (
                  <span className="ex-sec-meta">
                    Atualizado em {formatSyncTimestamp(syncCache.updatedAt)}
                  </span>
                )}
                <span className="ex-count-lbl">
                  {filteredSyncedItems.length}{' '}
                  {filteredSyncedItems.length === 1
                    ? 'sincronizado'
                    : 'sincronizados'}
                </span>
              </div>
            </div>

            {filteredSyncedItems.length > 0 ? (
              <div className="ex-grid">
                {filteredSyncedItems.map((item) => (
                  <ExploreCard
                    key={item.id}
                    item={item}
                    saved={entryByItemId.has(item.id)}
                    folderLabel={getFolderLabel(item.id)}
                    libraryNoteId={
                      libraryNoteIdByExploreId.get(item.id) || null
                    }
                    onOpen={setDetailItem}
                    onToggleSave={openSaveModalById}
                    onAddToLibrary={
                      onAddToLibrary ? handleAddToLibrary : undefined
                    }
                    onOpenLibraryNote={onOpenLibraryNote}
                    onSelectTheme={(themeId) => setActiveThemeId(themeId)}
                  />
                ))}
              </div>
            ) : syncedItemsInScope.length === 0 ? (
              <div className="ex-empty">
                <h3>
                  Nenhuma curadoria sincronizada em {currentSectionTab.label}
                </h3>
                <p>
                  Use <strong>Atualizar conteúdos</strong> logo abaixo para
                  consultar fontes públicas desta categoria.
                </p>
              </div>
            ) : (
              <div className="ex-empty">
                <h3>Nenhum item sincronizado nesta combinação</h3>
                <p>
                  Não há recomendações sincronizadas para este filtro em{' '}
                  {currentSectionTab.label}.
                </p>
                <button
                  type="button"
                  className="btn ghost sm"
                  onClick={clearFilters}
                >
                  Limpar filtros
                </button>
              </div>
            )}

            <div className="ex-synced-footer" aria-live="polite">
              <div className="ex-synced-footer-status">
                {isSyncing ? (
                  <div className="ex-sync-strip-main">
                    <span className="ex-sync-dot is-active" aria-hidden="true" />
                    <span>
                      {syncProgress?.activeLabel ||
                        'Consultando fontes públicas…'}
                    </span>
                  </div>
                ) : syncFeedback ? (
                  <div className="ex-sync-feedback">
                    <div className="ex-sync-feedback-copy">
                      {syncFeedback.status === 'error' ? (
                        <span>
                          Não foi possível atualizar as fontes externas no
                          momento. Os conteúdos em cache anterior foram
                          preservados.
                        </span>
                      ) : (
                        <span>
                          <strong>{syncFeedback.rawFoundCount}</strong>{' '}
                          encontrados ·{' '}
                          <strong>{syncFeedback.curatedSelectedCount}</strong>{' '}
                          selecionados após curadoria ·{' '}
                          <strong>
                            {syncFeedback.respondedSources.length} de{' '}
                            {syncFeedback.totalSources}
                          </strong>{' '}
                          fontes responderam
                          {syncFeedback.updatedAt && (
                            <>
                              {' '}
                              · Atualizado em{' '}
                              {formatSyncTimestamp(syncFeedback.updatedAt)}
                            </>
                          )}
                        </span>
                      )}
                      {syncFeedback.status === 'partial' &&
                        syncFeedback.failedSources.length > 0 && (
                          <small className="ex-sync-partial-note">
                            Sem resposta de:{' '}
                            {syncFeedback.failedSources
                              .map((s) => s.sourceName)
                              .join(', ')}
                            . Resultados anteriores dessas fontes foram
                            preservados.
                          </small>
                        )}
                    </div>
                    <button
                      type="button"
                      className="ibtn"
                      aria-label="Fechar resumo da atualização"
                      onClick={() => setSyncFeedback(null)}
                    >
                      <Ic n="x" s={14} />
                    </button>
                  </div>
                ) : (
                  <div className="ex-sync-strip-idle">
                    <span>
                      {syncCache.updatedAt
                        ? `Última atualização da curadoria sincronizada: ${formatSyncTimestamp(syncCache.updatedAt)}`
                        : 'Curadoria sincronizada sob demanda · clique em Atualizar conteúdos para consultar todas as fontes públicas'}
                    </span>
                  </div>
                )}
              </div>

              <div className="ex-synced-footer-actions">
                {cooldownSeconds > 0 && (
                  <span className="ex-sec-meta">
                    Nova atualização disponível em {cooldownSeconds}s
                  </span>
                )}
                <button
                  type="button"
                  className="btn ex-sync-btn"
                  disabled={isSyncing || cooldownSeconds > 0}
                  aria-busy={isSyncing}
                  title={
                    isSyncing
                      ? 'Sincronização em andamento…'
                      : cooldownSeconds > 0
                        ? `Aguarde ${cooldownSeconds}s para atualizar novamente`
                        : 'Atualizar conteúdos reais de todas as fontes públicas'
                  }
                  onClick={handleSyncContents}
                >
                  <Ic n="refresh" s={15} />
                  <span>
                    {isSyncing ? 'Atualizando…' : 'Atualizar conteúdos'}
                  </span>
                </button>
              </div>
            </div>
          </section>

          {renderDemoShowcase()}
        </>
      )}

      {activeSection === 'collection' && (
        <CollectionView
          items={collectionItems}
          folders={store.folders}
          savedEntries={store.savedEntries}
          activeThemeId={activeThemeId}
          activeTypeFilter={collectionTypeFilter}
          query={query}
          onSelectTheme={setActiveThemeId}
          onSelectType={setCollectionTypeFilter}
          onClearFilters={clearFilters}
          onExploreOverview={() => setActiveSection('overview')}
          onOpenItem={setDetailItem}
          onRemoveFromCollection={removeFromCollection}
          onMoveItemToFolder={upsertSavedEntry}
          onCreateFolder={createFolder}
          onRenameFolder={renameFolder}
          onDeleteFolder={deleteFolder}
          libraryNoteIdByExploreId={libraryNoteIdByExploreId}
          onAddToLibrary={onAddToLibrary ? handleAddToLibrary : undefined}
          onOpenLibraryNote={onOpenLibraryNote}
        />
      )}

      {showAddForm && (
        <ExploreFormModal
          initialType={formInitialType}
          onClose={() => setShowAddForm(false)}
          onSave={handleAddContent}
        />
      )}

      {editingItem && (
        <ExploreFormModal
          initialItem={editingItem}
          onClose={() => setEditingItem(null)}
          onSave={handleUpdateContent}
        />
      )}

      {detailItem && (
        <ExploreDetailModal
          item={detailItem}
          saved={entryByItemId.has(detailItem.id)}
          folders={store.folders}
          currentFolderId={entryByItemId.get(detailItem.id)?.folderId ?? null}
          libraryNoteId={libraryNoteIdByExploreId.get(detailItem.id) || null}
          onOpenSaveModal={(item) =>
            setSaveTarget({
              id: item.id,
              title: item.title,
              type: item.type,
              status: item.status,
            })
          }
          onMoveFolder={upsertSavedEntry}
          onRemoveFromCollection={removeFromCollection}
          onAddToLibrary={onAddToLibrary ? handleAddToLibrary : undefined}
          onOpenLibraryNote={onOpenLibraryNote}
          onEditContent={
            isManualExploreItem(detailItem) &&
            store.items.some((i) => i.id === detailItem.id)
              ? (item) => setEditingItem(item)
              : undefined
          }
          onDeleteContent={
            isManualExploreItem(detailItem) ? deleteExploreContent : undefined
          }
          onClose={() => setDetailItem(null)}
        />
      )}

      {saveTarget && (
        <SaveToCollectionModal
          item={saveTarget}
          folders={store.folders}
          folderCounts={saveModalCounts.folderCounts}
          unassignedCount={saveModalCounts.unassignedCount}
          isSaved={entryByItemId.has(saveTarget.id)}
          currentFolderId={entryByItemId.get(saveTarget.id)?.folderId ?? null}
          onCreateFolder={createFolder}
          onConfirm={(folderId) => {
            upsertSavedEntry(saveTarget.id, folderId);
            setSaveTarget(null);
          }}
          onRemoveFromCollection={() => {
            removeFromCollection(saveTarget.id);
            setSaveTarget(null);
          }}
          onClose={() => setSaveTarget(null)}
        />
      )}

      {showBookForm && (
        <WeeklyBookFormModal
          onClose={() => setShowBookForm(false)}
          onSave={handleAddWeeklyBook}
        />
      )}

      {showBookHistory && (
        <WeeklyBookHistoryModal
          books={store.weeklyBooks}
          onClose={() => setShowBookHistory(false)}
        />
      )}
    </div>
  );
}
