import { fmt, prev } from '../storage';
import type { Note } from '../types';
import { Ic } from './Icons';

export function Card({
  n,
  onOpen,
  onFav,
  onEdit,
  big,
}: {
  n: Note;
  onOpen: (id: string) => void;
  onFav: (id: string) => void;
  onEdit?: (n: Note) => void;
  big?: boolean;
}) {
  return (
    <article
      className={'card' + (big ? ' big' : '')}
      tabIndex={0}
      onClick={() => onOpen(n.id)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && e.target === e.currentTarget) onOpen(n.id);
      }}
    >
      <span className="cat">{n.cat}</span>
      <h3>{n.title}</h3>
      <p>{prev(n)}</p>
      {n.tags.length > 0 && (
        <div className="tags">
          {n.tags.slice(0, 3).map((t) => (
            <span className="tag" key={t}>
              #{t}
            </span>
          ))}
          {n.tags.length > 3 && <span className="tag">+{n.tags.length - 3}</span>}
        </div>
      )}
      <div className="foot">
        <span>Updated {fmt(n.updated)}</span>
        <span className="acts">
          {onEdit && (
            <button
              className="ibtn"
              aria-label="Edit note"
              title="Edit"
              onClick={(e) => {
                e.stopPropagation();
                onEdit(n);
              }}
            >
              <Ic n="edit" s={16} />
            </button>
          )}
          <button
            className={'ibtn fav-btn' + (n.fav ? ' on' : '')}
            aria-label={n.fav ? 'Remove from favorites' : 'Add to favorites'}
            aria-pressed={n.fav}
            onClick={(e) => {
              e.stopPropagation();
              onFav(n.id);
            }}
          >
            <Ic n="heart" fill={n.fav} />
          </button>
        </span>
      </div>
    </article>
  );
}

export function Row({
  n,
  onOpen,
  onFav,
  onEdit,
}: {
  n: Note;
  onOpen: (id: string) => void;
  onFav: (id: string) => void;
  onEdit: (n: Note) => void;
}) {
  return (
    <div
      className="lrow"
      role="button"
      tabIndex={0}
      onClick={() => onOpen(n.id)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && e.target === e.currentTarget) onOpen(n.id);
      }}
    >
      <div className="lmain">
        <div className="ltitle">{n.title}</div>
        <div className="lprev">{prev(n)}</div>
      </div>
      <div className="lmeta">
        <span className="cat">{n.cat}</span>
        {n.tags.length > 0 && (
          <span className="ltags">
            {n.tags
              .slice(0, 3)
              .map((t) => '#' + t)
              .join('  ')}
            {n.tags.length > 3 ? '  +' + (n.tags.length - 3) : ''}
          </span>
        )}
      </div>
      <span className="ldate">{fmt(n.updated)}</span>
      <span className="acts">
        <button
          className="ibtn"
          aria-label="Edit note"
          title="Edit"
          onClick={(e) => {
            e.stopPropagation();
            onEdit(n);
          }}
        >
          <Ic n="edit" s={16} />
        </button>
        <button
          className={'ibtn fav-btn' + (n.fav ? ' on' : '')}
          aria-label={n.fav ? 'Remove from favorites' : 'Add to favorites'}
          aria-pressed={n.fav}
          onClick={(e) => {
            e.stopPropagation();
            onFav(n.id);
          }}
        >
          <Ic n="heart" fill={n.fav} />
        </button>
      </span>
    </div>
  );
}

export function Empty({
  title,
  text,
  onNew,
}: {
  title: string;
  text: string;
  onNew?: (() => void) | null;
}) {
  return (
    <div className="empty">
      <h3>{title}</h3>
      <div>{text}</div>
      {onNew && (
        <button className="btn" onClick={onNew}>
          New note
        </button>
      )}
    </div>
  );
}
