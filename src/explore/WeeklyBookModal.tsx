import { useEffect, useState } from 'react';
import { Ic } from '../components/Icons';
import { fmt, nowIso, uid } from '../storage';
import { EXPLORE_THEMES, THEME_NAME_BY_ID } from './data';
import {
  formatPublishedDate,
  safeExploreUrl,
  validateExploreUrl,
} from './storage';
import type { ExploreThemeId, WeeklyBookEntry } from './types';

export function WeeklyBookFormModal({
  onClose,
  onSave,
}: {
  onClose: () => void;
  onSave: (entry: WeeklyBookEntry) => void;
}) {
  const [title, setTitle] = useState('');
  const [author, setAuthor] = useState('');
  const [themeIds, setThemeIds] = useState<ExploreThemeId[]>([
    'filosofia-pensamento',
  ]);
  const [summary, setSummary] = useState('');
  const [editorialNote, setEditorialNote] = useState('');
  const [source, setSource] = useState('');
  const [url, setUrl] = useState('');
  const [publishedAt, setPublishedAt] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const toggleTheme = (id: ExploreThemeId) => {
    setThemeIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setError('Informe o título do livro.');
      return;
    }
    if (!author.trim()) {
      setError('Informe o nome da autora ou do autor.');
      return;
    }
    if (themeIds.length === 0) {
      setError('Selecione pelo menos um tema.');
      return;
    }
    if (!summary.trim()) {
      setError('Escreva uma breve apresentação do livro.');
      return;
    }
    if (!editorialNote.trim()) {
      setError('Informe a justificativa editorial da recomendação.');
      return;
    }
    if (!source.trim()) {
      setError('Informe a editora ou fonte de referência.');
      return;
    }
    const urlCheck = validateExploreUrl(url, false);
    if (!urlCheck.valid) {
      setError(urlCheck.error || 'URL inválida.');
      return;
    }

    const cleanDate = publishedAt.trim() || undefined;
    onSave({
      id: 'wb-' + uid(),
      title: title.trim(),
      author: author.trim(),
      themeIds,
      summary: summary.trim(),
      editorialNote: editorialNote.trim(),
      source: source.trim(),
      url: urlCheck.normalized || undefined,
      publishedAt: cleanDate,
      createdAt: nowIso(),
      status: 'real',
      origin: 'manual',
      coverKicker: 'Livro da Semana',
      coverEdition: cleanDate
        ? `Edição · ${formatPublishedDate(cleanDate)}`
        : 'Curadoria Atlas',
    });
  };

  return (
    <div
      className="modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ex-wb-form-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="sheet">
        <div className="ex-modal-head">
          <h2 id="ex-wb-form-title">Atualizar Livro da Semana</h2>
          <button
            type="button"
            className="ibtn"
            aria-label="Fechar formulário"
            onClick={onClose}
          >
            <Ic n="x" s={18} />
          </button>
        </div>

        <p className="ex-modal-sub">
          A recomendação anterior permanece preservada no histórico semanal.
        </p>

        <form onSubmit={handleSubmit} noValidate>
          <div className="two">
            <div className="fld">
              <label htmlFor="wb-title">Título *</label>
              <input
                id="wb-title"
                className="f"
                placeholder="Título do livro"
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value);
                  if (error) setError('');
                }}
                autoFocus
              />
            </div>

            <div className="fld">
              <label htmlFor="wb-author">Autor / Autora *</label>
              <input
                id="wb-author"
                className="f"
                placeholder="Nome completo"
                value={author}
                onChange={(e) => {
                  setAuthor(e.target.value);
                  if (error) setError('');
                }}
              />
            </div>
          </div>

          <div className="fld">
            <label>Tema ou temas *</label>
            <div className="ex-theme-picker" role="group" aria-label="Temas">
              {EXPLORE_THEMES.map((theme) => {
                const selected = themeIds.includes(theme.id);
                return (
                  <button
                    key={theme.id}
                    type="button"
                    className={'ex-filter-tab' + (selected ? ' on' : '')}
                    aria-pressed={selected}
                    onClick={() => {
                      toggleTheme(theme.id);
                      if (error) setError('');
                    }}
                  >
                    {theme.name}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="fld">
            <label htmlFor="wb-summary">Breve apresentação *</label>
            <textarea
              id="wb-summary"
              placeholder="Do que trata a obra e qual é sua ideia central?"
              value={summary}
              onChange={(e) => {
                setSummary(e.target.value);
                if (error) setError('');
              }}
            />
          </div>

          <div className="fld">
            <label htmlFor="wb-note">Justificativa editorial *</label>
            <textarea
              id="wb-note"
              placeholder="Por que este livro merece destaque nesta semana?"
              value={editorialNote}
              onChange={(e) => {
                setEditorialNote(e.target.value);
                if (error) setError('');
              }}
            />
          </div>

          <div className="two">
            <div className="fld">
              <label htmlFor="wb-source">Editora ou fonte *</label>
              <input
                id="wb-source"
                className="f"
                placeholder="Ex.: Companhia das Letras"
                value={source}
                onChange={(e) => {
                  setSource(e.target.value);
                  if (error) setError('');
                }}
              />
            </div>

            <div className="fld">
              <label htmlFor="wb-date">Data de publicação (opcional)</label>
              <input
                id="wb-date"
                className="f"
                type="date"
                value={publishedAt}
                onChange={(e) => setPublishedAt(e.target.value)}
              />
            </div>
          </div>

          <div className="fld">
            <label htmlFor="wb-url">URL de referência (opcional)</label>
            <input
              id="wb-url"
              className="f"
              type="url"
              placeholder="https://…"
              value={url}
              onChange={(e) => {
                setUrl(e.target.value);
                if (error) setError('');
              }}
            />
          </div>

          {error && (
            <p className="err" role="alert">
              {error}
            </p>
          )}

          <div className="ex-modal-actions">
            <button type="button" className="btn ghost" onClick={onClose}>
              Cancelar
            </button>
            <button type="submit" className="btn">
              Publicar destaque
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function WeeklyBookHistoryModal({
  books,
  onClose,
}: {
  books: ReadonlyArray<WeeklyBookEntry>;
  onClose: () => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div
      className="modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ex-wb-hist-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="sheet">
        <div className="ex-modal-head">
          <h2 id="ex-wb-hist-title">Histórico — Livro da Semana</h2>
          <button
            type="button"
            className="ibtn"
            aria-label="Fechar histórico"
            onClick={onClose}
          >
            <Ic n="x" s={18} />
          </button>
        </div>

        {books.length === 0 ? (
          <p className="ex-modal-sub">
            Nenhum livro semanal cadastrado manualmente no histórico. Quando
            sincronizado, o destaque semanal é selecionado automaticamente pela
            curadoria do Atlas.
          </p>
        ) : (
          <div className="ex-hist-list">
            {books.map((book, idx) => {
              const safeHref = safeExploreUrl(book.url);
              const themes = book.themeIds
                .map((id) => THEME_NAME_BY_ID[id])
                .filter(Boolean)
                .join(', ');
              return (
                <article key={book.id} className="ex-hist-item">
                  <div className="ex-kicker-row">
                    <span className="ex-card-type">
                      {idx === 0 ? 'Destaque atual' : 'Anterior'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{themes}</span>
                    <span aria-hidden="true">·</span>
                    <span>Registrado em {fmt(book.createdAt)}</span>
                  </div>
                  <h3>{book.title}</h3>
                  <p className="ex-spotlight-author">{book.author}</p>
                  <p className="ex-card-desc">{book.editorialNote}</p>
                  <div className="ex-card-meta">
                    <span className="ex-source">{book.source}</span>
                    {book.publishedAt && (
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
                          className="ex-inline-link"
                        >
                          Abrir referência
                        </a>
                      </>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}

        <div className="ex-modal-actions">
          <button type="button" className="btn ghost" onClick={onClose}>
            Fechar
          </button>
        </div>
      </div>
    </div>
  );
}
