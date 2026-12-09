import { Ic } from '../components/Icons';
import { THEME_NAME_BY_ID, TYPE_LABEL_BY_KEY } from './data';
import {
  formatPublishedDate,
  resolveItemOrigin,
  safeExploreUrl,
} from './storage';
import type { ExploreFolder, ExploreItem, ExploreThemeId } from './types';

export function ExploreCard({
  item,
  saved,
  inCollection = false,
  folders,
  currentFolderId = null,
  folderLabel,
  libraryNoteId = null,
  onOpen,
  onToggleSave,
  onMoveFolder,
  onAddToLibrary,
  onOpenLibraryNote,
  onSelectTheme,
}: {
  item: ExploreItem;
  saved: boolean;
  inCollection?: boolean;
  folders?: ReadonlyArray<ExploreFolder>;
  currentFolderId?: string | null;
  folderLabel?: string;
  libraryNoteId?: string | null;
  onOpen: (item: ExploreItem) => void;
  onToggleSave: (id: string) => void;
  onMoveFolder?: (id: string, folderId: string | null) => void;
  onAddToLibrary?: (item: ExploreItem) => void;
  onOpenLibraryNote?: (noteId: string) => void;
  onSelectTheme?: (themeId: ExploreThemeId) => void;
}) {
  const origin = resolveItemOrigin(item);
  const isDemo = origin === 'demo';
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
    <article
      className={'ex-card is-clickable' + (isDemo ? ' is-demo' : ' is-real')}
      tabIndex={0}
      role="button"
      aria-label={`Abrir detalhes de ${item.title}`}
      onClick={() => onOpen(item)}
      onKeyDown={(e) => {
        if (e.target !== e.currentTarget) return;
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onOpen(item);
        }
      }}
    >
      <div className="ex-card-kicker">
        <span className="ex-card-type">{TYPE_LABEL_BY_KEY[item.type]}</span>
        {item.themeIds.map((themeId) => {
          const name = THEME_NAME_BY_ID[themeId];
          if (!name) return null;
          return (
            <span key={themeId} className="ex-kicker-theme">
              <span aria-hidden="true">·</span>
              {onSelectTheme ? (
                <button
                  type="button"
                  className="ex-inline-link"
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelectTheme(themeId);
                  }}
                >
                  {name}
                </button>
              ) : (
                <span>{name}</span>
              )}
            </span>
          );
        })}
        <span aria-hidden="true">·</span>
        <span className={isDemo ? 'ex-status-demo' : 'ex-status-real'}>
          {statusLabel}
        </span>
      </div>

      <h3 className="ex-card-title">{item.title}</h3>
      <p className="ex-card-desc">{item.description}</p>

      {inCollection && folders && onMoveFolder && (
        <div
          className="ex-card-folder-row"
          onClick={(e) => e.stopPropagation()}
          onKeyDown={(e) => e.stopPropagation()}
        >
          <span className="ex-card-folder-lbl">
            <Ic n="folder" fill={Boolean(currentFolderId)} s={13} />
            <span>Pasta</span>
          </span>
          <select
            className="ex-folder-select"
            aria-label={`Pasta de ${item.title}`}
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
      )}

      <div className="ex-card-foot">
        <div className="ex-card-meta">
          <span className="ex-source">{item.source}</span>
          {item.type === 'livro' &&
            item.publisher &&
            !item.source.includes(item.publisher) && (
              <>
                <span aria-hidden="true">·</span>
                <span>{item.publisher}</span>
              </>
            )}
          {item.publishedAt && (
            <>
              <span aria-hidden="true">·</span>
              <span>{formatPublishedDate(item.publishedAt)}</span>
            </>
          )}
          {item.type === 'livro' && item.language && (
            <>
              <span aria-hidden="true">·</span>
              <span>
                {item.language === 'pt'
                  ? 'Português'
                  : item.language === 'en'
                    ? 'Inglês'
                    : 'Multilíngue'}
              </span>
            </>
          )}
          {isDemo && (
            <>
              <span aria-hidden="true">·</span>
              <span>Sem link externo</span>
            </>
          )}
          {!inCollection && saved && folderLabel && (
            <>
              <span aria-hidden="true">·</span>
              <span className="ex-status-real">{folderLabel}</span>
            </>
          )}
        </div>

        <div className="ex-card-actions">
          {safeHref && (
            <a
              href={safeHref}
              target="_blank"
              rel="noopener noreferrer"
              className="ex-card-link-btn"
              onClick={(e) => e.stopPropagation()}
            >
              Abrir original
            </a>
          )}
          {libraryNoteId && onOpenLibraryNote ? (
            <button
              type="button"
              className="ex-lib-btn on"
              title="Já convertido em nota da Biblioteca — clique para abrir"
              onClick={(e) => {
                e.stopPropagation();
                onOpenLibraryNote(libraryNoteId);
              }}
            >
              <Ic n="lib" s={14} />
              <span>Na Biblioteca · Abrir</span>
            </button>
          ) : (
            onAddToLibrary && (
              <button
                type="button"
                className="ex-lib-btn"
                onClick={(e) => {
                  e.stopPropagation();
                  onAddToLibrary(item);
                }}
              >
                <Ic n="lib" s={14} />
                <span>Adicionar à Biblioteca</span>
              </button>
            )
          )}
          <button
            type="button"
            className={'ex-save-btn' + (saved ? ' on' : '')}
            aria-pressed={saved}
            title={
              inCollection
                ? 'Remover apenas da Minha coleção'
                : saved && folderLabel
                  ? `Salvo em: ${folderLabel}`
                  : undefined
            }
            onClick={(e) => {
              e.stopPropagation();
              onToggleSave(item.id);
            }}
          >
            <Ic n="bookmark" fill={saved} s={14} />
            <span>{inCollection ? 'Remover' : saved ? 'Salvo' : 'Salvar'}</span>
          </button>
        </div>
      </div>
    </article>
  );
}
