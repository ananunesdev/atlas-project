import { useMemo, useState } from 'react';
import { Ic } from '../components/Icons';
import { NoteExploreModal } from './NoteExploreModal';
import { THEME_NAME_BY_ID, TYPE_LABEL_BY_KEY } from './data';
import { formatPublishedDate, safeExploreUrl } from './storage';
import type { ExploreItem } from './types';

export function NoteRelatedExploreSection({
  exploreIds,
  exploreItems,
  onUpdateIds,
  onOpenInExplore,
  onGoToExplore,
}: {
  exploreIds: ReadonlyArray<string>;
  exploreItems: ReadonlyArray<ExploreItem>;
  onUpdateIds: (nextIds: string[]) => void;
  onOpenInExplore: (itemId: string) => void;
  onGoToExplore?: () => void;
}) {
  const [pickerOpen, setPickerOpen] = useState(false);

  const itemsById = useMemo(() => {
    const map = new Map<string, ExploreItem>();
    for (const item of exploreItems) {
      map.set(item.id, item);
    }
    return map;
  }, [exploreItems]);

  const linkedItems = useMemo(() => {
    const seen = new Set<string>();
    const list: ExploreItem[] = [];
    for (const id of exploreIds) {
      if (seen.has(id)) continue;
      seen.add(id);
      const item = itemsById.get(id);
      if (item) list.push(item);
    }
    return list;
  }, [exploreIds, itemsById]);

  const activeLinkedIds = useMemo(
    () => linkedItems.map((item) => item.id),
    [linkedItems],
  );

  const handleConfirmAdd = (newIds: string[]) => {
    const merged = [...new Set([...activeLinkedIds, ...newIds])];
    onUpdateIds(merged);
    setPickerOpen(false);
  };

  const handleRemoveLink = (itemId: string) => {
    onUpdateIds(activeLinkedIds.filter((id) => id !== itemId));
  };

  return (
    <>
      <div className="ex-note-sec-head">
        <h2>Conteúdos relacionados</h2>
        <button
          type="button"
          className="btn ghost sm"
          onClick={() => setPickerOpen(true)}
        >
          <Ic n="plus" s={14} />
          <span>Vincular conteúdo</span>
        </button>
      </div>

      {linkedItems.length > 0 ? (
        <div className="ex-note-refs-grid">
          {linkedItems.map((item) => {
            const safeHref = safeExploreUrl(item.url);
            const themes = item.themeIds
              .map((id) => THEME_NAME_BY_ID[id])
              .filter(Boolean);
            return (
              <article key={item.id} className="ex-card ex-note-ref-card">
                <div className="ex-card-kicker">
                  <span className="ex-card-type">
                    {TYPE_LABEL_BY_KEY[item.type]}
                  </span>
                  {themes.map((name) => (
                    <span key={name} className="ex-kicker-theme">
                      <span aria-hidden="true">·</span>
                      <span>{name}</span>
                    </span>
                  ))}
                </div>

                <h3 className="ex-card-title">{item.title}</h3>

                <div className="ex-card-foot ex-note-ref-foot">
                  <div className="ex-card-meta">
                    <span className="ex-source">{item.source}</span>
                    {item.publishedAt && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{formatPublishedDate(item.publishedAt)}</span>
                      </>
                    )}
                  </div>

                  <div className="ex-card-actions">
                    <button
                      type="button"
                      className="ex-card-link-btn"
                      onClick={() => onOpenInExplore(item.id)}
                    >
                      Abrir no Explore
                    </button>
                    {safeHref && (
                      <a
                        href={safeHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="ex-save-btn"
                      >
                        Original
                      </a>
                    )}
                    <button
                      type="button"
                      className="ibtn"
                      aria-label={`Remover vínculo com ${item.title}`}
                      title="Remover vínculo"
                      onClick={() => handleRemoveLink(item.id)}
                    >
                      <Ic n="x" s={16} />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="ex-note-ref-empty">
          <p>
            Nenhum conteúdo do Explore vinculado a esta nota ainda. Use{' '}
            <strong>Vincular conteúdo</strong> para associar artigos, notícias,
            podcasts, vídeos ou livros cadastrados.
          </p>
        </div>
      )}

      {pickerOpen && (
        <NoteExploreModal
          exploreItems={exploreItems}
          linkedIds={activeLinkedIds}
          onConfirm={handleConfirmAdd}
          onGoToExplore={onGoToExplore}
          onClose={() => setPickerOpen(false)}
        />
      )}
    </>
  );
}
