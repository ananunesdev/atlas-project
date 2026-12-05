import { useEffect, useMemo, useState } from 'react';
import { Ic } from '../components/Icons';
import { norm } from '../storage';
import {
  CONTENT_TYPE_OPTIONS,
  THEME_NAME_BY_ID,
  TYPE_LABEL_BY_KEY,
} from './data';
import { formatPublishedDate } from './storage';
import type { ExploreContentType, ExploreItem } from './types';

export function NoteExploreModal({
  exploreItems,
  linkedIds,
  onConfirm,
  onGoToExplore,
  onClose,
}: {
  exploreItems: ReadonlyArray<ExploreItem>;
  linkedIds: ReadonlyArray<string>;
  onConfirm: (newIds: string[]) => void;
  onGoToExplore?: () => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<ExploreContentType | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const linkedSet = useMemo(() => new Set(linkedIds), [linkedIds]);
  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const normalizedQuery = norm(query.trim());

  const filteredItems = useMemo(() => {
    return exploreItems.filter((item) => {
      if (typeFilter && item.type !== typeFilter) return false;
      if (!normalizedQuery) return true;
      return norm(item.title).includes(normalizedQuery);
    });
  }, [exploreItems, typeFilter, normalizedQuery]);

  const toggleSelect = (id: string) => {
    if (linkedSet.has(id)) return;
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const handleConfirm = (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedIds.length === 0) return;
    onConfirm(selectedIds);
  };

  return (
    <div
      className="modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ex-link-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="sheet ex-link-sheet">
        <div className="ex-modal-head">
          <div>
            <h2 id="ex-link-modal-title">Vincular conteúdo do Explore</h2>
            <p className="ex-link-sub">
              Selecione uma ou mais referências cadastradas no Explore para
              associar a esta nota.
            </p>
          </div>
          <button
            type="button"
            className="ibtn"
            aria-label="Fechar seletor de conteúdos"
            onClick={onClose}
          >
            <Ic n="x" s={18} />
          </button>
        </div>

        <form onSubmit={handleConfirm} className="ex-link-form">
          <div className="ex-link-controls">
            <label className="ex-search ex-link-search">
              <Ic n="search" s={16} />
              <input
                type="search"
                aria-label="Pesquisar conteúdos do Explore pelo título"
                placeholder="Pesquisar pelo título…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                autoFocus
              />
              {query && (
                <button
                  type="button"
                  className="ex-search-clear"
                  aria-label="Limpar pesquisa"
                  onClick={() => setQuery('')}
                >
                  <Ic n="x" s={14} />
                </button>
              )}
            </label>

            <div
              className="ex-theme-filter-strip"
              aria-label="Filtrar por tipo de conteúdo"
            >
              <button
                type="button"
                className={
                  'ex-filter-tab' + (typeFilter === null ? ' on' : '')
                }
                onClick={() => setTypeFilter(null)}
              >
                Todos os tipos
              </button>
              {CONTENT_TYPE_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  className={
                    'ex-filter-tab' + (typeFilter === opt.value ? ' on' : '')
                  }
                  onClick={() =>
                    setTypeFilter(typeFilter === opt.value ? null : opt.value)
                  }
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {exploreItems.length === 0 ? (
            <div className="ex-empty">
              <h3>Nenhum conteúdo cadastrado no Explore</h3>
              <p>
                Cadastre notícias, artigos, podcasts, vídeos ou livros no
                Explore para vinculá-los às suas notas.
              </p>
              {onGoToExplore && (
                <button
                  type="button"
                  className="btn ghost sm"
                  onClick={() => {
                    onClose();
                    onGoToExplore();
                  }}
                >
                  Ir para o Explore
                </button>
              )}
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="ex-empty">
              <h3>Nenhum conteúdo encontrado</h3>
              <p>
                Tente buscar outro título ou remover o filtro de tipo
                selecionado.
              </p>
              {(query || typeFilter) && (
                <button
                  type="button"
                  className="btn ghost sm"
                  onClick={() => {
                    setQuery('');
                    setTypeFilter(null);
                  }}
                >
                  Limpar filtros
                </button>
              )}
            </div>
          ) : (
            <div
              className="ex-link-list"
              role="group"
              aria-label="Conteúdos disponíveis para vincular"
            >
              {filteredItems.map((item) => {
                const alreadyLinked = linkedSet.has(item.id);
                const checked = alreadyLinked || selectedSet.has(item.id);
                const themeNames = item.themeIds
                  .map((id) => THEME_NAME_BY_ID[id])
                  .filter(Boolean)
                  .join(', ');

                return (
                  <label
                    key={item.id}
                    className={
                      'ex-link-opt' +
                      (alreadyLinked ? ' is-linked' : '') +
                      (!alreadyLinked && checked ? ' on' : '')
                    }
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={alreadyLinked}
                      onChange={() => toggleSelect(item.id)}
                    />
                    <span className="ex-link-opt-body">
                      <span className="ex-link-opt-top">
                        <span className="ex-card-type">
                          {TYPE_LABEL_BY_KEY[item.type]}
                        </span>
                        {themeNames && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{themeNames}</span>
                          </>
                        )}
                        {alreadyLinked && (
                          <span className="ex-link-badge">Já vinculado</span>
                        )}
                      </span>
                      <strong className="ex-link-opt-title">{item.title}</strong>
                      <span className="ex-link-opt-meta">
                        <span>{item.source}</span>
                        {item.publishedAt && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{formatPublishedDate(item.publishedAt)}</span>
                          </>
                        )}
                      </span>
                    </span>
                  </label>
                );
              })}
            </div>
          )}

          <div className="ex-modal-actions">
            <span className="ex-sec-meta ex-link-sel-count">
              {selectedIds.length > 0
                ? `${selectedIds.length} ${selectedIds.length === 1 ? 'selecionado' : 'selecionados'}`
                : 'Selecione conteúdos para vincular'}
            </span>
            <button type="button" className="btn ghost" onClick={onClose}>
              Cancelar
            </button>
            <button
              type="submit"
              className="btn"
              disabled={selectedIds.length === 0}
            >
              {selectedIds.length > 1
                ? `Vincular (${selectedIds.length})`
                : 'Vincular conteúdo'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
