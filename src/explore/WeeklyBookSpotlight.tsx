import { useEffect, useRef, useState } from 'react';
import { Ic } from '../components/Icons';
import { THEME_NAME_BY_ID } from './data';
import {
  formatPublishedDate,
  resolveItemOrigin,
  safeExploreUrl,
} from './storage';
import type { ExploreFolder, ExploreThemeId, WeeklyBookEntry } from './types';

const LANGUAGE_LABELS: Record<'pt' | 'en' | 'multi', string> = {
  pt: 'Português',
  en: 'Inglês',
  multi: 'Multilíngue',
};

export function WeeklyBookSpotlight({
  book,
  historyCount,
  saved,
  folders,
  currentFolderId,
  libraryNoteId = null,
  isManualOverride = false,
  recommendationNotice = null,
  onRotateRecommendation,
  onUseAutomaticWeeklyBook,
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
  isManualOverride?: boolean;
  recommendationNotice?: string | null;
  onRotateRecommendation?: () => void;
  onUseAutomaticWeeklyBook?: () => void;
  onOpenSaveModal: () => void;
  onMoveFolder: (itemId: string, folderId: string | null) => void;
  onAddToLibrary?: () => void;
  onOpenLibraryNote?: (noteId: string) => void;
  onSelectTheme: (themeId: ExploreThemeId) => void;
  onOpenForm: () => void;
  onOpenHistory: () => void;
}) {
  const safeHref = safeExploreUrl(book.url);
  const safeCoverUrl = safeExploreUrl(book.coverUrl);
  const [coverFailed, setCoverFailed] = useState(false);
  const menuRef = useRef<HTMLDetailsElement | null>(null);

  useEffect(() => {
    setCoverFailed(false);
  }, [book.id, safeCoverUrl]);

  useEffect(() => {
    const closeOnOutsideOrEsc = (e: Event) => {
      const details = menuRef.current;
      if (!details || !details.open) return;
      if (e instanceof KeyboardEvent) {
        if (e.key === 'Escape') details.open = false;
        return;
      }
      if (e.target instanceof Node && !details.contains(e.target)) {
        details.open = false;
      }
    };
    window.addEventListener('pointerdown', closeOnOutsideOrEsc);
    window.addEventListener('keydown', closeOnOutsideOrEsc);
    return () => {
      window.removeEventListener('pointerdown', closeOnOutsideOrEsc);
      window.removeEventListener('keydown', closeOnOutsideOrEsc);
    };
  }, []);

  const closeMenu = () => {
    if (menuRef.current) menuRef.current.open = false;
  };

  const origin = resolveItemOrigin(book);
  const isDemo = origin === 'demo';
  const isSynced = origin === 'synced';
  const spotlightMetaLabel = isDemo
    ? 'Livro da Semana · Exemplo demonstrativo · atualize os conteúdos abaixo para recomendar automaticamente'
    : isSynced
      ? 'Livro da Semana · Curadoria sincronizada'
      : isManualOverride
        ? 'Livro da Semana · Curadoria manual (modo automático pausado)'
        : 'Livro da Semana · Curadoria registrada';

  const showCoverImage = Boolean(safeCoverUrl) && !coverFailed;
  const languageLabel = book.language ? LANGUAGE_LABELS[book.language] : '';
  const showPublisher = Boolean(
    book.publisher &&
      book.publisher.trim() &&
      !book.source.includes(book.publisher.trim()),
  );

  return (
    <section className="ex-section" aria-labelledby="ex-weekly-heading">
      <div className="ex-sec-head">
        <div>
          <h2 id="ex-weekly-heading">Destaque da semana</h2>
          <span className="ex-sec-meta">{spotlightMetaLabel}</span>
        </div>

        <div className="ex-sec-actions">
          {isManualOverride && onUseAutomaticWeeklyBook ? (
            <button
              type="button"
              className="btn ghost sm"
              onClick={onUseAutomaticWeeklyBook}
            >
              Voltar ao modo automático
            </button>
          ) : (
            onRotateRecommendation && (
              <button
                type="button"
                className="btn ghost sm ex-rec-btn"
                onClick={onRotateRecommendation}
              >
                <Ic n="refresh" s={14} />
                <span>Atualizar recomendação</span>
              </button>
            )
          )}
          <details ref={menuRef} className="ex-spotlight-more">
            <summary
              className="btn ghost sm ex-spotlight-more-btn"
              aria-label="Mais opções do Destaque da semana"
            >
              Opções
            </summary>
            <div className="ex-spotlight-menu" role="menu">
              {isManualOverride && onUseAutomaticWeeklyBook && (
                <button
                  type="button"
                  role="menuitem"
                  className="ex-spotlight-menu-item"
                  onClick={() => {
                    closeMenu();
                    onUseAutomaticWeeklyBook();
                  }}
                >
                  Voltar ao modo automático
                </button>
              )}
              <button
                type="button"
                role="menuitem"
                className="ex-spotlight-menu-item"
                onClick={() => {
                  closeMenu();
                  onOpenForm();
                }}
              >
                Definir livro manualmente
              </button>
              {historyCount > 0 && (
                <button
                  type="button"
                  role="menuitem"
                  className="ex-spotlight-menu-item"
                  onClick={() => {
                    closeMenu();
                    onOpenHistory();
                  }}
                >
                  Histórico manual ({historyCount})
                </button>
              )}
            </div>
          </details>
        </div>
      </div>

      {recommendationNotice && (
        <p className="ex-spotlight-notice" role="status">
          {recommendationNotice}
        </p>
      )}

      <article className="ex-spotlight">
        <div
          className="ex-book-cover"
          aria-label={
            showCoverImage
              ? `Capa de ${book.title}`
              : `Capa ilustrativa de ${book.title}`
          }
        >
          <div className="ex-book-spine" aria-hidden="true" />
          {showCoverImage ? (
            <img
              src={safeCoverUrl}
              alt={`Capa de ${book.title}`}
              className="ex-book-cover-img"
              loading="lazy"
              onError={() => setCoverFailed(true)}
            />
          ) : (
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
          )}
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
            <span aria-hidden="true">·</span>
            <span className={isDemo ? 'ex-status-demo' : 'ex-status-real'}>
              {isDemo
                ? 'Demonstração (fictício)'
                : isSynced
                  ? 'Curadoria sincronizada'
                  : 'Curadoria manual'}
            </span>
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
              {showPublisher && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{book.publisher}</span>
                </>
              )}
              {book.publishedAt && book.status === 'real' && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{formatPublishedDate(book.publishedAt)}</span>
                </>
              )}
              {languageLabel && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{languageLabel}</span>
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
