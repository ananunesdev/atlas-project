import { Ic } from '../components/Icons';
import { THEME_NAME_BY_ID } from './data';
import { formatPublishedDate, safeExploreUrl } from './storage';
import type { ExploreFolder, ExploreThemeId, WeeklyBookEntry } from './types';

export function WeeklyBookSpotlight({
  book,
  historyCount,
  saved,
  folders,
  currentFolderId,
  libraryNoteId = null,
  onOpenSaveModal,
  onMoveFolder,
  onAddToLibrary,
  onOpenLibraryNote,
  onSelectTheme,
  onOpenForm,
  onOpenHistory,
}: {
  book: WeeklyBookEntry;
  historyCount: number;
  saved: boolean;
  folders: ReadonlyArray<ExploreFolder>;
  currentFolderId: string | null;
  libraryNoteId?: string | null;
  onOpenSaveModal: () => void;
  onMoveFolder: (itemId: string, folderId: string | null) => void;
  onAddToLibrary?: () => void;
  onOpenLibraryNote?: (noteId: string) => void;
  onSelectTheme: (themeId: ExploreThemeId) => void;
  onOpenForm: () => void;
  onOpenHistory: () => void;
}) {
  const safeHref = safeExploreUrl(book.url);

  return (
    <section className="ex-section" aria-labelledby="ex-weekly-heading">
      <div className="ex-sec-head">
        <div>
          <h2 id="ex-weekly-heading">Destaque da semana</h2>
          <span className="ex-sec-meta">
            {book.status === 'demo'
              ? 'Livro da Semana · Exemplo demonstrativo'
              : 'Livro da Semana · Curadoria registrada'}
          </span>
        </div>

        <div className="ex-sec-actions">
          {historyCount > 0 && (
            <button
              type="button"
              className="btn ghost sm"
              onClick={onOpenHistory}
            >
              Histórico ({historyCount})
            </button>
          )}
          <button type="button" className="btn ghost sm" onClick={onOpenForm}>
            Atualizar destaque
          </button>
        </div>
      </div>

      <article className="ex-spotlight">
        <div
          className="ex-book-cover"
          aria-label={`Capa ilustrativa de ${book.title}`}
        >
          <div className="ex-book-spine" aria-hidden="true" />
          <div className="ex-book-cover-inner">
            <span className="ex-book-kicker">
              {book.coverKicker || 'Livro da Semana'}
            </span>
            <strong className="ex-book-cover-title">{book.title}</strong>
            <span className="ex-book-cover-author">{book.author}</span>
            <span className="ex-book-cover-foot">
              {book.coverEdition ||
                (book.publishedAt
                  ? `Edição · ${formatPublishedDate(book.publishedAt)}`
                  : 'Curadoria Atlas')}
            </span>
          </div>
        </div>

        <div className="ex-spotlight-body">
          <div className="ex-kicker-row">
            <span>Livro da Semana</span>
            {book.themeIds.map((themeId) => {
              const name = THEME_NAME_BY_ID[themeId];
              if (!name) return null;
              return (
                <span key={themeId} className="ex-kicker-theme">
                  <span aria-hidden="true">·</span>
                  <button
                    type="button"
                    className="ex-inline-link"
                    onClick={() => onSelectTheme(themeId)}
                  >
                    {name}
                  </button>
                </span>
              );
            })}
            {book.status === 'demo' && (
              <>
                <span aria-hidden="true">·</span>
                <span>Exemplo</span>
              </>
            )}
          </div>

          <h3 className="ex-spotlight-title">{book.title}</h3>
          <p className="ex-spotlight-author">{book.author}</p>
          <p className="ex-spotlight-summary">{book.summary}</p>

          <div className="ex-editorial-note">
            <div className="ex-editorial-note-label">Justificativa editorial</div>
            <p>{book.editorialNote}</p>
          </div>

          <div className="ex-spotlight-foot">
            <div className="ex-card-meta">
              <span className="ex-source">{book.source}</span>
              {book.publishedAt && book.status === 'real' && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{formatPublishedDate(book.publishedAt)}</span>
                </>
              )}
              {safeHref && (
                <>
                  <span aria-hidden="true">·</span>
                  <a
                    href={safeHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="ex-inline-link ex-open-link"
                  >
                    Abrir referência
                  </a>
                </>
              )}
            </div>

            <div className="ex-spotlight-actions">
              {saved && (
                <select
                  className="ex-folder-select"
                  aria-label="Pasta do Livro da Semana"
                  value={currentFolderId || ''}
                  onChange={(e) =>
                    onMoveFolder(book.id, e.target.value ? e.target.value : null)
                  }
                >
                  <option value="">Sem pasta</option>
                  {folders.map((folder) => (
                    <option key={folder.id} value={folder.id}>
                      {folder.name}
                    </option>
                  ))}
                </select>
              )}
              {libraryNoteId && onOpenLibraryNote ? (
                <button
                  type="button"
                  className="ex-lib-btn on"
                  onClick={() => onOpenLibraryNote(libraryNoteId)}
                >
                  <Ic n="lib" s={15} />
                  <span>Na Biblioteca · Abrir nota</span>
                </button>
              ) : (
                onAddToLibrary && (
                  <button
                    type="button"
                    className="ex-lib-btn"
                    onClick={onAddToLibrary}
                  >
                    <Ic n="lib" s={15} />
                    <span>Adicionar à Biblioteca</span>
                  </button>
                )
              )}
              <button
                type="button"
                className={'ex-save-btn' + (saved ? ' on' : '')}
                aria-pressed={saved}
                onClick={onOpenSaveModal}
              >
                <Ic n="bookmark" fill={saved} s={15} />
                <span>{saved ? 'Salvo na coleção' : 'Salvar'}</span>
              </button>
            </div>
          </div>
        </div>
      </article>
    </section>
  );
}
