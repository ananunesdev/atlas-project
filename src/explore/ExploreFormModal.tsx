import { useEffect, useState } from 'react';
import { Ic } from '../components/Icons';
import { nowIso, uid } from '../storage';
import { CONTENT_TYPE_OPTIONS, EXPLORE_THEMES } from './data';
import { isIsoDateString, resolveItemOrigin, validateExploreUrl } from './storage';
import type {
  ExploreContentType,
  ExploreItem,
  ExploreThemeId,
} from './types';

export function ExploreFormModal({
  initialType = 'artigo',
  initialItem,
  onClose,
  onSave,
}: {
  initialType?: ExploreContentType;
  initialItem?: ExploreItem;
  onClose: () => void;
  onSave: (item: ExploreItem) => void;
}) {
  const isEditing = Boolean(initialItem);
  const initialIsoDate =
    initialItem?.publishedAt && isIsoDateString(initialItem.publishedAt)
      ? initialItem.publishedAt.trim()
      : '';
  const initialLegacyDate =
    initialItem?.publishedAt && !isIsoDateString(initialItem.publishedAt)
      ? initialItem.publishedAt.trim()
      : '';

  const [title, setTitle] = useState(initialItem?.title || '');
  const [type, setType] = useState<ExploreContentType>(
    initialItem?.type || initialType,
  );
  const [themeIds, setThemeIds] = useState<ExploreThemeId[]>(
    initialItem?.themeIds.length
      ? [...initialItem.themeIds]
      : ['filosofia-pensamento'],
  );
  const [description, setDescription] = useState(initialItem?.description || '');
  const [source, setSource] = useState(initialItem?.source || '');
  const [url, setUrl] = useState(initialItem?.url || '');
  const [publishedAt, setPublishedAt] = useState(initialIsoDate);
  const [legacyDate, setLegacyDate] = useState(initialLegacyDate);
  const [editorialNote, setEditorialNote] = useState(
    initialItem?.editorialNote || '',
  );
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
    const cleanTitle = title.trim();
    const cleanDesc = description.trim();
    const cleanSource = source.trim();

    if (!cleanTitle) {
      setError('Informe o título do conteúdo.');
      return;
    }
    if (themeIds.length === 0) {
      setError('Selecione pelo menos um tema.');
      return;
    }
    if (!cleanDesc) {
      setError('Informe uma descrição para o conteúdo.');
      return;
    }
    if (!cleanSource) {
      setError('Informe o nome da fonte.');
      return;
    }
    const urlCheck = validateExploreUrl(url, true);
    if (!urlCheck.valid) {
      setError(urlCheck.error || 'URL inválida.');
      return;
    }

    const cleanPublishedAt = publishedAt.trim() || legacyDate.trim() || undefined;

    onSave({
      id: initialItem ? initialItem.id : 'ex-' + uid(),
      type,
      themeIds,
      title: cleanTitle,
      description: cleanDesc,
      editorialNote: editorialNote.trim(),
      source: cleanSource,
      url: urlCheck.normalized,
      publishedAt: cleanPublishedAt,
      createdAt: initialItem ? initialItem.createdAt : nowIso(),
      status: initialItem ? initialItem.status : 'real',
      origin: initialItem ? resolveItemOrigin(initialItem) : 'manual',
    });
  };

  return (
    <div
      className="modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ex-form-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="sheet">
        <div className="ex-modal-head">
          <h2 id="ex-form-title">
            {isEditing ? 'Editar referência' : 'Adicionar referência'}
          </h2>
          <button
            type="button"
            className="ibtn"
            aria-label="Fechar formulário"
            onClick={onClose}
          >
            <Ic n="x" s={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} noValidate>
          <div className="fld">
            <label htmlFor="ex-f-title">Título *</label>
            <input
              id="ex-f-title"
              className="f"
              placeholder="Ex.: Ensaio sobre arquitetura cívica e bibliotecas"
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                if (error) setError('');
              }}
              autoFocus
            />
          </div>

          <div className="two">
            <div className="fld">
              <label htmlFor="ex-f-type">Tipo de conteúdo *</label>
              <select
                id="ex-f-type"
                value={type}
                onChange={(e) => setType(e.target.value as ExploreContentType)}
              >
                {CONTENT_TYPE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="fld">
              <label htmlFor="ex-f-date">Data de publicação (opcional)</label>
              <input
                id="ex-f-date"
                className="f"
                type="date"
                value={publishedAt}
                onChange={(e) => {
                  setPublishedAt(e.target.value);
                  if (e.target.value && legacyDate) setLegacyDate('');
                }}
              />
              {!publishedAt && legacyDate && (
                <div className="ex-date-legacy-hint">
                  <span>Data anterior mantida: {legacyDate}</span>
                  <button
                    type="button"
                    className="ex-inline-link"
                    onClick={() => setLegacyDate('')}
                  >
                    Remover data
                  </button>
                </div>
              )}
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
            <label htmlFor="ex-f-desc">Descrição *</label>
            <textarea
              id="ex-f-desc"
              placeholder="Resumo breve da ideia principal, tema ou argumento do material…"
              value={description}
              onChange={(e) => {
                setDescription(e.target.value);
                if (error) setError('');
              }}
            />
          </div>

          <div className="two">
            <div className="fld">
              <label htmlFor="ex-f-source">Nome da fonte *</label>
              <input
                id="ex-f-source"
                className="f"
                placeholder="Ex.: Revista Piauí, Nexo, Editora..."
                value={source}
                onChange={(e) => {
                  setSource(e.target.value);
                  if (error) setError('');
                }}
              />
            </div>

            <div className="fld">
              <label htmlFor="ex-f-url">URL original *</label>
              <input
                id="ex-f-url"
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
          </div>

          <div className="fld">
            <label htmlFor="ex-f-note">Justificativa editorial (opcional)</label>
            <textarea
              id="ex-f-note"
              placeholder="Por que vale a pena ler, ouvir ou assistir este material?"
              value={editorialNote}
              onChange={(e) => setEditorialNote(e.target.value)}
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
              {isEditing ? 'Salvar alterações' : 'Salvar conteúdo'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
