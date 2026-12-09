import { useEffect, useState } from 'react';
import { Ic } from '../components/Icons';
import { fmt } from '../storage';
import { THEME_NAME_BY_ID, TYPE_LABEL_BY_KEY } from './data';
import {
  formatPublishedDate,
  resolveItemOrigin,
  safeExploreUrl,
} from './storage';
import type { ExploreFolder, ExploreItem } from './types';

export function ExploreDetailModal({
  item,
  saved,
  folders,
  currentFolderId,
  libraryNoteId = null,
  onOpenSaveModal,
  onMoveFolder,
  onRemoveFromCollection,
  onAddToLibrary,
  onOpenLibraryNote,
  onEditContent,
  onDeleteContent,
  onClose,
}: {
  item: ExploreItem;
  saved: boolean;
  folders: ReadonlyArray<ExploreFolder>;
  currentFolderId: string | null;
  libraryNoteId?: string | null;
  onOpenSaveModal: (item: ExploreItem) => void;
  onMoveFolder: (itemId: string, folderId: string | null) => void;
  onRemoveFromCollection: (itemId: string) => void;
  onAddToLibrary?: (item: ExploreItem) => void;
  onOpenLibraryNote?: (noteId: string) => void;
  onEditContent?: (item: ExploreItem) => void;
  onDeleteContent?: (itemId: string) => void;
  onClose: () => void;
}) {
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  useEffect(() => {
    setConfirmingDelete(false);
  }, [item.id]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const themeNames = item.themeIds
    .map((id) => THEME_NAME_BY_ID[id])
    .filter(Boolean)
    .join(', ');
  const origin = resolveItemOrigin(item);
  const isDemo = origin === 'demo';
  const isManual = origin === 'manual';
  const isSynced = origin === 'synced';
  const isUnavailable =
    isSynced && item.syncMeta?.availability === 'unavailable_upstream';
  const safeHref = isDemo ? '' : safeExploreUrl(item.url);
  const statusLabel = isDemo
    ? 'Demonstração (fictício)'
    : isUnavailable
      ? 'Salvo · Fonte indisponível'
      : isSynced
        ? 'Curadoria sincronizada'
        : 'Conteúdo cadastrado';

  return (
    <div
      className="modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ex-detail-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="sheet ex-detail-sheet">
        <div className="ex-modal-head">
          <div className="ex-kicker-row">
            <span className="ex-card-type">{TYPE_LABEL_BY_KEY[item.type]}</span>
            <span aria-hidden="true">·</span>
            <span>{themeNames}</span>
            <span aria-hidden="true">·</span>
            <span className={isDemo ? 'ex-status-demo' : 'ex-status-real'}>
              {statusLabel}
            </span>
          </div>
          <button
            type="button"
            className="ibtn"
            aria-label="Fechar detalhes"
            onClick={onClose}
          >
            <Ic n="x" s={18} />
          </button>
        </div>

        <h2 id="ex-detail-title" className="ex-detail-title">
          {item.title}
        </h2>

        <p className="ex-detail-desc">{item.description}</p>

        {item.editorialNote && (
          <div className="ex-editorial-note">
            <div className="ex-editorial-note-label">Justificativa editorial</div>
            <p>{item.editorialNote}</p>
          </div>
        )}

        <dl className="ex-detail-meta">
          <div>
            <dt>Fonte</dt>
            <dd>{item.source}</dd>
          </div>
          {item.author && (
            <div>
              <dt>Autoria</dt>
              <dd>{item.author}</dd>
            </div>
          )}
          {item.publisher && (
            <div>
              <dt>Editora / Publicação</dt>
              <dd>{item.publisher}</dd>
            </div>
          )}
          {item.editionInfo && (
            <div>
              <dt>Edição</dt>
              <dd>{item.editionInfo}</dd>
            </div>
          )}
          {item.language && (
            <div>
              <dt>Idioma</dt>
              <dd>
                {item.language === 'pt'
                  ? 'Português'
                  : item.language === 'en'
                    ? 'Inglês'
                    : 'Multilíngue'}
              </dd>
            </div>
          )}
          {item.publishedAt && (
            <div>
              <dt>Data de publicação</dt>
              <dd>{formatPublishedDate(item.publishedAt)}</dd>
            </div>
          )}
          {!isDemo && (
            <div>
              <dt>{isSynced ? 'Sincronizado em' : 'Cadastrado em'}</dt>
              <dd>
                {fmt(
                  isSynced && item.syncMeta?.lastSyncedAt
                    ? item.syncMeta.lastSyncedAt
                    : item.createdAt,
                )}
              </dd>
            </div>
          )}
        </dl>

        {saved && (
          <div className="ex-detail-collection-bar">
            <div className="ex-card-folder-row">
              <span className="ex-card-folder-lbl">
                <Ic n="folder" fill={Boolean(currentFolderId)} s={14} />
                <span>Pasta na coleção</span>
              </span>
              <select
                className="ex-folder-select"
                aria-label="Pasta na coleção"
                value={currentFolderId || ''}
                onChange={(e) =>
                  onMoveFolder(item.id, e.target.value ? e.target.value : null)
                }
              >
                <option value="">Sem pasta</option>
                {folders.map((folder) => (
                  <option key={folder.id} value={folder.id}>
                    {folder.name}
                  </option>
                ))}
              </select>
            </div>
            <span className="ex-sec-meta">
              Remover da coleção mantém o conteúdo disponível no Explore.
            </span>
          </div>
        )}

        {isManual && confirmingDelete && onDeleteContent && (
          <div className="ex-confirm-box" role="alert">
            <p>
              <strong>Excluir definitivamente este conteúdo cadastrado?</strong>{' '}
              Esta ação remove a referência do catálogo do Explore e de qualquer
              pasta da sua coleção. Não pode ser desfeita.
            </p>
            <div className="ex-confirm-actions">
              <button
                type="button"
                className="btn ghost sm"
                onClick={() => setConfirmingDelete(false)}
              >
                Cancelar
              </button>
              <button
                type="button"
                className="btn danger sm"
                onClick={() => onDeleteContent(item.id)}
              >
                Confirmar exclusão
              </button>
            </div>
          </div>
        )}

        <div className="ex-detail-foot">
          <div className="ex-detail-foot-left">
            {safeHref ? (
              <a
                href={safeHref}
                target="_blank"
                rel="noopener noreferrer"
                className="btn sm"
              >
                Abrir conteúdo original
              </a>
            ) : (
              <span className="ex-sec-meta">
                Exemplo demonstrativo · Sem link externo
              </span>
            )}

            {isManual && onEditContent && (
              <button
                type="button"
                className="btn ghost sm"
                onClick={() => onEditContent(item)}
              >
                <Ic n="edit" s={14} />
                <span>Editar</span>
              </button>
            )}

            {isManual && onDeleteContent && !confirmingDelete && (
              <button
                type="button"
                className="btn danger sm"
                onClick={() => setConfirmingDelete(true)}
              >
                <Ic n="trash" s={14} />
                <span>Excluir conteúdo</span>
              </button>
            )}
          </div>

          <div className="ex-detail-foot-right">
            {libraryNoteId && onOpenLibraryNote ? (
              <button
                type="button"
                className="ex-lib-btn on"
                onClick={() => {
                  onClose();
                  onOpenLibraryNote(libraryNoteId);
                }}
              >
                <Ic n="lib" s={15} />
                <span>Na Biblioteca · Abrir nota</span>
              </button>
            ) : (
              onAddToLibrary && (
                <button
                  type="button"
                  className="ex-lib-btn"
                  onClick={() => onAddToLibrary(item)}
                >
                  <Ic n="lib" s={15} />
                  <span>Adicionar à Biblioteca</span>
                </button>
              )
            )}
            {saved ? (
              <button
                type="button"
                className="ex-save-btn on"
                aria-pressed={true}
                onClick={() => onRemoveFromCollection(item.id)}
              >
                <Ic n="bookmark" fill={true} s={15} />
                <span>Remover da coleção</span>
              </button>
            ) : (
              <button
                type="button"
                className="ex-save-btn"
                aria-pressed={false}
                onClick={() => onOpenSaveModal(item)}
              >
                <Ic n="bookmark" fill={false} s={15} />
                <span>Salvar na coleção</span>
              </button>
            )}
            <button type="button" className="btn ghost sm" onClick={onClose}>
              Fechar
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
