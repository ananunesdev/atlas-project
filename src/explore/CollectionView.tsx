import { useMemo, useState } from 'react';
import { Ic } from '../components/Icons';
import { fmt, norm } from '../storage';
import { ExploreCard } from './ExploreCard';
import {
  CONTENT_TYPE_OPTIONS,
  EXPLORE_THEMES,
  THEME_NAME_BY_ID,
  TYPE_LABEL_BY_KEY,
} from './data';
import type {
  ExploreContentType,
  ExploreFolder,
  ExploreItem,
  ExploreSavedEntry,
  ExploreThemeId,
} from './types';

export type CollectionFolderScope = 'all' | 'unassigned' | string;

export function CollectionView({
  items,
  folders,
  savedEntries,
  activeThemeId,
  activeTypeFilter,
  query,
  onSelectTheme,
  onSelectType,
  onClearFilters,
  onExploreOverview,
  onOpenItem,
  onRemoveFromCollection,
  onMoveItemToFolder,
  onCreateFolder,
  onRenameFolder,
  onDeleteFolder,
  libraryNoteIdByExploreId,
  onAddToLibrary,
  onOpenLibraryNote,
}: {
  items: ReadonlyArray<ExploreItem>;
  folders: ReadonlyArray<ExploreFolder>;
  savedEntries: ReadonlyArray<ExploreSavedEntry>;
  activeThemeId: ExploreThemeId | null;
  activeTypeFilter: ExploreContentType | null;
  query: string;
  onSelectTheme: (themeId: ExploreThemeId | null) => void;
  onSelectType: (type: ExploreContentType | null) => void;
  onClearFilters: () => void;
  onExploreOverview: () => void;
  onOpenItem: (item: ExploreItem) => void;
  onRemoveFromCollection: (itemId: string) => void;
  onMoveItemToFolder: (itemId: string, folderId: string | null) => void;
  onCreateFolder: (name: string) => {
    ok: boolean;
    folder?: ExploreFolder;
    error?: string;
  };
  onRenameFolder: (
    folderId: string,
    name: string,
  ) => { ok: boolean; error?: string };
  onDeleteFolder: (folderId: string) => void;
  libraryNoteIdByExploreId?: ReadonlyMap<string, string>;
  onAddToLibrary?: (item: ExploreItem) => void;
  onOpenLibraryNote?: (noteId: string) => void;
}) {
  const [folderScope, setFolderScope] = useState<CollectionFolderScope>('all');
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [createError, setCreateError] = useState('');

  const [renamingFolderId, setRenamingFolderId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [renameError, setRenameError] = useState('');

  const [confirmDeleteFolderId, setConfirmDeleteFolderId] = useState<
    string | null
  >(null);

  const entryByItemId = useMemo(() => {
    const map = new Map<string, ExploreSavedEntry>();
    for (const entry of savedEntries) {
      map.set(entry.itemId, entry);
    }
    return map;
  }, [savedEntries]);

  const folderCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    let unassigned = 0;
    for (const item of items) {
      const entry = entryByItemId.get(item.id);
      const fid = entry?.folderId ?? null;
      if (fid) {
        counts[fid] = (counts[fid] || 0) + 1;
      } else {
        unassigned += 1;
      }
    }
    return { byFolder: counts, unassigned };
  }, [items, entryByItemId]);

  const effectiveScope: CollectionFolderScope =
    folderScope !== 'all' &&
    folderScope !== 'unassigned' &&
    !folders.some((f) => f.id === folderScope)
      ? 'all'
      : folderScope;

  const activeFolder =
    effectiveScope !== 'all' && effectiveScope !== 'unassigned'
      ? folders.find((f) => f.id === effectiveScope) || null
      : null;

  const itemsInFolderScope = useMemo(() => {
    if (effectiveScope === 'all') return items;
    if (effectiveScope === 'unassigned') {
      return items.filter((item) => {
        const entry = entryByItemId.get(item.id);
        return !entry || entry.folderId === null;
      });
    }
    return items.filter(
      (item) => entryByItemId.get(item.id)?.folderId === effectiveScope,
    );
  }, [items, entryByItemId, effectiveScope]);

  const normalizedQuery = norm(query.trim());

  const filteredItems = useMemo(() => {
    return itemsInFolderScope.filter((item) => {
      if (activeTypeFilter && item.type !== activeTypeFilter) return false;
      if (activeThemeId && !item.themeIds.includes(activeThemeId)) return false;
      if (!normalizedQuery) return true;
      const themeNames = item.themeIds
        .map((id) => THEME_NAME_BY_ID[id] || '')
        .join(' ');
      const fid = entryByItemId.get(item.id)?.folderId;
      const fname = fid ? folders.find((f) => f.id === fid)?.name || '' : '';
      const haystack = norm(
        `${item.title} ${item.description} ${item.source} ${themeNames} ${TYPE_LABEL_BY_KEY[item.type]} ${fname}`,
      );
      return haystack.includes(normalizedQuery);
    });
  }, [
    itemsInFolderScope,
    activeTypeFilter,
    activeThemeId,
    normalizedQuery,
    entryByItemId,
    folders,
  ]);

  const hasFilters = Boolean(
    activeThemeId || activeTypeFilter || normalizedQuery,
  );

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const res = onCreateFolder(newFolderName);
    if (!res.ok) {
      setCreateError(res.error || 'Não foi possível criar a pasta.');
      return;
    }
    setNewFolderName('');
    setCreateError('');
    setCreatingFolder(false);
    if (res.folder) {
      setFolderScope(res.folder.id);
    }
  };

  const handleRenameSubmit = (e: React.FormEvent, folderId: string) => {
    e.preventDefault();
    const res = onRenameFolder(folderId, renameValue);
    if (!res.ok) {
      setRenameError(res.error || 'Não foi possível renomear a pasta.');
      return;
    }
    setRenamingFolderId(null);
    setRenameValue('');
    setRenameError('');
  };

  const handleConfirmDeleteFolder = (folderId: string) => {
    onDeleteFolder(folderId);
    setConfirmDeleteFolderId(null);
    setRenamingFolderId(null);
    setFolderScope('unassigned');
  };

  return (
    <section className="ex-section" aria-labelledby="ex-collection-heading">
      <div className="ex-sec-head">
        <div>
          <h2 id="ex-collection-heading">Minha coleção</h2>
          <p className="ex-sec-sub">
            Referências salvas e organizadas em pastas pessoais neste navegador.
          </p>
        </div>
        <div className="ex-sec-actions">
          {hasFilters && (
            <button
              type="button"
              className="btn ghost sm"
              onClick={onClearFilters}
            >
              Limpar filtros
            </button>
          )}
          <button
            type="button"
            className="btn ghost sm"
            onClick={() => {
              setCreatingFolder((v) => !v);
              setCreateError('');
            }}
          >
            <Ic n="plus" s={14} />
            <span>Nova pasta</span>
          </button>
          <span className="ex-count-lbl">
            {filteredItems.length}{' '}
            {filteredItems.length === 1 ? 'salvo' : 'salvos'}
          </span>
        </div>
      </div>

      {creatingFolder && (
        <form
          className="ex-folder-inline-form"
          onSubmit={handleCreateSubmit}
          noValidate
        >
          <div className="ex-folder-inline-row">
            <label htmlFor="ex-new-folder-name" className="ex-sr-lbl">
              Nome da nova pasta
            </label>
            <input
              id="ex-new-folder-name"
              className="f"
              placeholder="Nome da pasta (ex.: Psicologia, História e política…)"
              value={newFolderName}
              onChange={(e) => {
                setNewFolderName(e.target.value);
                if (createError) setCreateError('');
              }}
              autoFocus
            />
            <button type="submit" className="btn sm">
              Criar pasta
            </button>
            <button
              type="button"
              className="btn ghost sm"
              onClick={() => {
                setCreatingFolder(false);
                setNewFolderName('');
                setCreateError('');
              }}
            >
              Cancelar
            </button>
          </div>
          {createError && (
            <p className="err ex-inline-err" role="alert">
              {createError}
            </p>
          )}
        </form>
      )}

      <div
        className="ex-folders-strip"
        role="navigation"
        aria-label="Pastas da coleção"
      >
        <button
          type="button"
          className={
            'ex-folder-pill' + (effectiveScope === 'all' ? ' on' : '')
          }
          aria-current={effectiveScope === 'all' ? 'true' : undefined}
          onClick={() => {
            setFolderScope('all');
            setRenamingFolderId(null);
            setConfirmDeleteFolderId(null);
          }}
        >
          <span>Todos os salvos</span>
          <span className="ex-folder-pill-count">{items.length}</span>
        </button>

        <button
          type="button"
          className={
            'ex-folder-pill' + (effectiveScope === 'unassigned' ? ' on' : '')
          }
          aria-current={effectiveScope === 'unassigned' ? 'true' : undefined}
          onClick={() => {
            setFolderScope('unassigned');
            setRenamingFolderId(null);
            setConfirmDeleteFolderId(null);
          }}
        >
          <span>Sem pasta</span>
          <span className="ex-folder-pill-count">
            {folderCounts.unassigned}
          </span>
        </button>

        {folders.map((folder) => {
          const isActive = effectiveScope === folder.id;
          const count = folderCounts.byFolder[folder.id] || 0;
          return (
            <button
              key={folder.id}
              type="button"
              className={'ex-folder-pill' + (isActive ? ' on' : '')}
              aria-current={isActive ? 'true' : undefined}
              onClick={() => {
                setFolderScope(folder.id);
                setRenamingFolderId(null);
                setConfirmDeleteFolderId(null);
              }}
            >
              <Ic n="folder" fill={isActive} s={14} />
              <span>{folder.name}</span>
              <span className="ex-folder-pill-count">{count}</span>
            </button>
          );
        })}
      </div>

      {activeFolder && (
        <div className="ex-folder-panel">
          {renamingFolderId === activeFolder.id ? (
            <form
              className="ex-folder-rename-form"
              onSubmit={(e) => handleRenameSubmit(e, activeFolder.id)}
              noValidate
            >
              <div className="ex-folder-inline-row">
                <label htmlFor="ex-rename-folder-in" className="ex-sr-lbl">
                  Novo nome da pasta
                </label>
                <input
                  id="ex-rename-folder-in"
                  className="f"
                  value={renameValue}
                  onChange={(e) => {
                    setRenameValue(e.target.value);
                    if (renameError) setRenameError('');
                  }}
                  autoFocus
                />
                <button type="submit" className="btn sm">
                  Salvar nome
                </button>
                <button
                  type="button"
                  className="btn ghost sm"
                  onClick={() => {
                    setRenamingFolderId(null);
                    setRenameValue('');
                    setRenameError('');
                  }}
                >
                  Cancelar
                </button>
              </div>
              {renameError && (
                <p className="err ex-inline-err" role="alert">
                  {renameError}
                </p>
              )}
            </form>
          ) : (
            <div className="ex-folder-panel-head">
              <div className="ex-folder-panel-info">
                <span className="ex-folder-panel-title">
                  <Ic n="folder" fill s={16} />
                  <strong>{activeFolder.name}</strong>
                </span>
                <span className="ex-sec-meta">
                  {itemsInFolderScope.length}{' '}
                  {itemsInFolderScope.length === 1 ? 'item' : 'itens'} · Criada
                  em {fmt(activeFolder.createdAt)}
                </span>
              </div>

              <div className="ex-folder-panel-actions">
                <button
                  type="button"
                  className="btn ghost sm"
                  onClick={() => {
                    setRenamingFolderId(activeFolder.id);
                    setRenameValue(activeFolder.name);
                    setRenameError('');
                    setConfirmDeleteFolderId(null);
                  }}
                >
                  <Ic n="edit" s={14} />
                  <span>Renomear</span>
                </button>
                <button
                  type="button"
                  className="btn danger sm"
                  onClick={() => setConfirmDeleteFolderId(activeFolder.id)}
                >
                  <Ic n="trash" s={14} />
                  <span>Excluir pasta</span>
                </button>
              </div>
            </div>
          )}

          {confirmDeleteFolderId === activeFolder.id && (
            <div className="ex-confirm-box" role="alert">
              <p>
                Excluir a pasta <strong>{activeFolder.name}</strong>?{' '}
                {itemsInFolderScope.length > 0
                  ? `Os ${itemsInFolderScope.length} ${itemsInFolderScope.length === 1 ? 'conteúdo salvo nela não será apagado e voltará' : 'conteúdos salvos nela não serão apagados e voltarão'} para Sem pasta.`
                  : 'Nenhum conteúdo será excluído.'}
              </p>
              <div className="ex-confirm-actions">
                <button
                  type="button"
                  className="btn ghost sm"
                  onClick={() => setConfirmDeleteFolderId(null)}
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  className="btn danger sm"
                  onClick={() => handleConfirmDeleteFolder(activeFolder.id)}
                >
                  Confirmar exclusão da pasta
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {items.length > 0 && (
        <div className="ex-collection-controls">
          <div
            className="ex-theme-filter-strip"
            aria-label="Filtrar coleção por tipo de conteúdo"
          >
            <button
              type="button"
              className={
                'ex-filter-tab' + (activeTypeFilter === null ? ' on' : '')
              }
              onClick={() => onSelectType(null)}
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
                  onSelectType(
                    activeTypeFilter === opt.value ? null : opt.value,
                  )
                }
              >
                {opt.label}
              </button>
            ))}
          </div>

          <select
            className="ex-collection-theme-select"
            aria-label="Filtrar coleção por tema"
            value={activeThemeId || ''}
            onChange={(e) =>
              onSelectTheme(
                e.target.value ? (e.target.value as ExploreThemeId) : null,
              )
            }
          >
            <option value="">Todos os temas</option>
            {EXPLORE_THEMES.map((theme) => (
              <option key={theme.id} value={theme.id}>
                {theme.name}
              </option>
            ))}
          </select>
        </div>
      )}

      {items.length === 0 ? (
        <div className="ex-empty">
          <h3>Sua coleção ainda está vazia</h3>
          <p>
            Clique em <strong>Salvar</strong> em qualquer conteúdo cadastrado,
            exemplo ou no Livro da Semana para guardar e organizar referências em
            pastas aqui.
          </p>
          <button
            type="button"
            className="btn ghost sm"
            onClick={onExploreOverview}
          >
            Explorar conteúdos
          </button>
        </div>
      ) : itemsInFolderScope.length === 0 ? (
        <div className="ex-empty">
          <h3>
            {effectiveScope === 'unassigned'
              ? 'Nenhum conteúdo sem pasta'
              : `A pasta "${activeFolder?.name || ''}" ainda está vazia`}
          </h3>
          <p>
            {effectiveScope === 'unassigned'
              ? 'Todos os seus itens salvos estão organizados dentro de pastas.'
              : 'Salve conteúdos nesta pasta pelo botão Salvar ou mova itens existentes de outras pastas.'}
          </p>
          {effectiveScope !== 'all' && (
            <button
              type="button"
              className="btn ghost sm"
              onClick={() => setFolderScope('all')}
            >
              Ver todos os salvos
            </button>
          )}
        </div>
      ) : filteredItems.length > 0 ? (
        <div className="ex-grid">
          {filteredItems.map((item) => {
            const entry = entryByItemId.get(item.id);
            const currentFolderId = entry?.folderId ?? null;
            return (
              <ExploreCard
                key={item.id}
                item={item}
                saved={true}
                inCollection={true}
                folders={folders}
                currentFolderId={currentFolderId}
                libraryNoteId={libraryNoteIdByExploreId?.get(item.id) || null}
                onOpen={onOpenItem}
                onToggleSave={onRemoveFromCollection}
                onMoveFolder={onMoveItemToFolder}
                onAddToLibrary={onAddToLibrary}
                onOpenLibraryNote={onOpenLibraryNote}
                onSelectTheme={(themeId) => onSelectTheme(themeId)}
              />
            );
          })}
        </div>
      ) : (
        <div className="ex-empty">
          <h3>Nenhum item salvo corresponde ao filtro</h3>
          <p>
            Limpe a pesquisa ou os filtros de tipo e tema para visualizar os
            conteúdos desta seleção.
          </p>
          <button
            type="button"
            className="btn ghost sm"
            onClick={onClearFilters}
          >
            Limpar filtros
          </button>
        </div>
      )}
    </section>
  );
}
