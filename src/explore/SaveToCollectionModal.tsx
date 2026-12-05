import { useEffect, useState } from 'react';
import { Ic } from '../components/Icons';
import { TYPE_LABEL_BY_KEY } from './data';
import type {
  ExploreContentStatus,
  ExploreContentType,
  ExploreFolder,
} from './types';

export function SaveToCollectionModal({
  item,
  folders,
  folderCounts,
  unassignedCount,
  isSaved,
  currentFolderId,
  onCreateFolder,
  onConfirm,
  onRemoveFromCollection,
  onClose,
}: {
  item: {
    id: string;
    title: string;
    type: ExploreContentType;
    status: ExploreContentStatus;
  };
  folders: ReadonlyArray<ExploreFolder>;
  folderCounts: Record<string, number>;
  unassignedCount: number;
  isSaved: boolean;
  currentFolderId: string | null;
  onCreateFolder: (name: string) => {
    ok: boolean;
    folder?: ExploreFolder;
    error?: string;
  };
  onConfirm: (folderId: string | null) => void;
  onRemoveFromCollection: () => void;
  onClose: () => void;
}) {
  const [selectedFolderId, setSelectedFolderId] = useState<string | null>(
    isSaved ? currentFolderId : null,
  );
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [folderError, setFolderError] = useState('');

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const handleCreateInlineFolder = (e: React.FormEvent) => {
    e.preventDefault();
    const res = onCreateFolder(newFolderName);
    if (!res.ok) {
      setFolderError(res.error || 'Não foi possível criar a pasta.');
      return;
    }
    if (res.folder) {
      setSelectedFolderId(res.folder.id);
    }
    setNewFolderName('');
    setFolderError('');
    setCreatingFolder(false);
  };

  return (
    <div
      className="modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ex-save-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="sheet ex-save-sheet">
        <div className="ex-modal-head">
          <div>
            <h2 id="ex-save-modal-title">
              {isSaved ? 'Organizar na coleção' : 'Salvar na coleção'}
            </h2>
            <p className="ex-save-item-meta">
              <span className="ex-card-type">
                {TYPE_LABEL_BY_KEY[item.type]}
              </span>
              <span aria-hidden="true">·</span>
              <span>{item.title}</span>
            </p>
          </div>
          <button
            type="button"
            className="ibtn"
            aria-label="Fechar seleção de pasta"
            onClick={onClose}
          >
            <Ic n="x" s={18} />
          </button>
        </div>

        <div
          className="ex-save-dest-list"
          role="radiogroup"
          aria-label="Escolher pasta de destino"
        >
          <button
            type="button"
            role="radio"
            aria-checked={selectedFolderId === null}
            className={
              'ex-save-dest-opt' + (selectedFolderId === null ? ' on' : '')
            }
            onClick={() => setSelectedFolderId(null)}
          >
            <span className="ex-save-dest-main">
              <Ic n="bookmark" fill={selectedFolderId === null} s={15} />
              <span>
                <strong>Sem pasta</strong>
                <small>Salvar na coleção sem vincular a uma pasta</small>
              </span>
            </span>
            <span className="ex-save-dest-count">{unassignedCount}</span>
          </button>

          {folders.map((folder) => {
            const active = selectedFolderId === folder.id;
            const count = folderCounts[folder.id] || 0;
            return (
              <button
                key={folder.id}
                type="button"
                role="radio"
                aria-checked={active}
                className={'ex-save-dest-opt' + (active ? ' on' : '')}
                onClick={() => setSelectedFolderId(folder.id)}
              >
                <span className="ex-save-dest-main">
                  <Ic n="folder" fill={active} s={15} />
                  <span>
                    <strong>{folder.name}</strong>
                    <small>Pasta personalizada</small>
                  </span>
                </span>
                <span className="ex-save-dest-count">{count}</span>
              </button>
            );
          })}
        </div>

        {creatingFolder ? (
          <form
            className="ex-save-new-folder"
            onSubmit={handleCreateInlineFolder}
            noValidate
          >
            <label htmlFor="ex-save-new-folder-in" className="ex-sr-lbl">
              Nome da nova pasta
            </label>
            <div className="ex-save-new-row">
              <input
                id="ex-save-new-folder-in"
                className="f"
                placeholder="Nome da nova pasta…"
                value={newFolderName}
                onChange={(e) => {
                  setNewFolderName(e.target.value);
                  if (folderError) setFolderError('');
                }}
                autoFocus
              />
              <button type="submit" className="btn sm">
                Criar
              </button>
              <button
                type="button"
                className="btn ghost sm"
                onClick={() => {
                  setCreatingFolder(false);
                  setNewFolderName('');
                  setFolderError('');
                }}
              >
                Cancelar
              </button>
            </div>
            {folderError && (
              <p className="err ex-inline-err" role="alert">
                {folderError}
              </p>
            )}
          </form>
        ) : (
          <button
            type="button"
            className="btn ghost sm ex-save-new-trigger"
            onClick={() => setCreatingFolder(true)}
          >
            <Ic n="plus" s={14} />
            <span>Nova pasta</span>
          </button>
        )}

        <div className="ex-detail-foot">
          {isSaved ? (
            <button
              type="button"
              className="btn ghost sm"
              onClick={onRemoveFromCollection}
            >
              Remover da coleção
            </button>
          ) : (
            <span className="ex-sec-meta">
              Você poderá mover entre pastas depois.
            </span>
          )}

          <div className="ex-detail-foot-right">
            <button type="button" className="btn ghost sm" onClick={onClose}>
              Cancelar
            </button>
            <button
              type="button"
              className="btn sm"
              onClick={() => onConfirm(selectedFolderId)}
            >
              {isSaved ? 'Confirmar pasta' : 'Salvar na coleção'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
