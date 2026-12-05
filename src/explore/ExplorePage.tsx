import { useEffect, useMemo, useState } from 'react';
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
  createExploreSnapshot,
  isManualExploreItem,
  loadExploreStore,
  loadExploreSyncCache,
  mergeDisplayExploreItems,
  saveExploreStore,
  weeklyBookToExploreItem,
} from './storage';
import type {
  ExploreContentStatus,
  ExploreContentType,
  ExploreFolder,
  ExploreItem,
  ExploreSavedEntry,
  ExploreSectionId,
  ExploreStore,
  ExploreThemeId,
  WeeklyBookEntry,
} from './types';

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
  onExploreActivityChange,
}: {
  notes?: ReadonlyArray<Note>;
  initialItemId?: string | null;
  onClearInitialItem?: () => void;
  onAddToLibrary?: (item: ExploreItem) => { note: Note; created: boolean };
  onOpenLibraryNote?: (noteId: string) => void;
  onExploreContentDeleted?: (itemId: string) => void;
  onExploreActivityChange?: () => void;
}) {
  const [store, setStore] = useState<ExploreStore>(loadExploreStore);
  const [syncCache] = useState(loadExploreSyncCache);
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
    }));
    recordActivity('explore_create', entry.id, entry.createdAt);
    onExploreActivityChange?.();
    setShowBookForm(false);
  };

  const activeWeeklyBook =
    store.weeklyBooks.length > 0
      ? store.weeklyBooks[0]
      : syncCache.weeklyBook || DEMO_WEEKLY_BOOK;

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

  const realItemsInScope = useMemo(
    () =>
      sectionType
        ? catalogRealItems.filter((item) => item.type === sectionType)
        : catalogRealItems,
    [catalogRealItems, sectionType],
  );

  const filteredRealItems = useMemo(
    () =>
      realItemsInScope.filter((item) =>
        matchesItemFilters(item, activeThemeId, normalizedQuery),
      ),
    [realItemsInScope, activeThemeId, normalizedQuery],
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
        <button
          type="button"
          className="btn ex-add-btn"
          onClick={() => setShowAddForm(true)}
        >
          <Ic n="plus" s={15} />
          <span>Adicionar conteúdo</span>
        </button>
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
                    ? `Conteúdos cadastrados · ${activeTheme.name}`
                    : 'Conteúdos cadastrados'}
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
                  {filteredRealItems.length}{' '}
                  {filteredRealItems.length === 1 ? 'cadastrado' : 'cadastrados'}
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

            {filteredRealItems.length > 0 ? (
              <div className="ex-grid">
                {filteredRealItems.map((item) => (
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
            ) : realItemsInScope.length === 0 ? (
              <div className="ex-empty">
                <h3>Nenhum conteúdo real cadastrado ainda</h3>
                <p>
                  {activeTypeFilter
                    ? 'Ainda não há conteúdos cadastrados neste tipo. Adicione uma referência com URL original para exibi-la aqui.'
                    : 'Adicione notícias, artigos, podcasts, documentários ou livros com URLs reais para montar sua curadoria.'}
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
                <h3>Nenhum conteúdo cadastrado corresponde ao filtro</h3>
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

          {renderDemoShowcase()}
        </>
      )}

      {activeSection !== 'overview' && activeSection !== 'collection' && (
        <>
          <section className="ex-section" aria-labelledby="ex-area-heading">
            <div className="ex-sec-head">
              <div>
                <h2 id="ex-area-heading">{currentSectionTab.label}</h2>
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
                  {filteredRealItems.length}{' '}
                  {filteredRealItems.length === 1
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

            {filteredRealItems.length > 0 ? (
              <div className="ex-grid">
                {filteredRealItems.map((item) => (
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
            ) : realItemsInScope.length === 0 ? (
              <div className="ex-empty">
                <h3>
                  Nenhum conteúdo cadastrado em {currentSectionTab.label}
                </h3>
                <p>
                  Esta categoria ainda não possui referências reais salvas por
                  você. Clique em Adicionar conteúdo para cadastrar a primeira.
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
                <h3>Nenhum conteúdo cadastrado nesta combinação</h3>
                <p>
                  Não há referências cadastradas para este filtro em{' '}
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
