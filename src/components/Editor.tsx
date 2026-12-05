import { useEffect, useRef, useState } from 'react';
import { NoteRelatedExploreSection } from '../explore/NoteRelatedExploreSection';
import type { ExploreItem } from '../explore/types';
import { TYPES, fmt, host, norm, safeUrl, uid } from '../storage';
import type { Note, NoteDraft, SourceRef } from '../types';
import { Ic } from './Icons';

export function Src({ r }: { r: SourceRef }) {
  const h = safeUrl(r.url);
  return (
    <div className="src">
      <span className="stype">{r.type}</span>
      {h ? (
        <a href={h} target="_blank" rel="noopener noreferrer">
          {r.name || host(h)}
        </a>
      ) : (
        <span>{r.name || r.url}</span>
      )}
      {h && <span className="shost">{host(h)}</span>}
    </div>
  );
}

function AutoText({
  value,
  onChange,
  cls,
  label,
  placeholder,
  min = 3,
}: {
  value: string;
  onChange: (v: string) => void;
  cls: string;
  label: string;
  placeholder: string;
  min?: number;
}) {
  const r = useRef<HTMLTextAreaElement | null>(null);
  useEffect(() => {
    const el = r.current;
    if (el) {
      el.style.height = 'auto';
      el.style.height = el.scrollHeight + 'px';
    }
  }, [value]);

  return (
    <textarea
      ref={r}
      className={cls}
      rows={min}
      aria-label={label}
      placeholder={placeholder}
      value={value}
      onChange={(e) => onChange(e.target.value)}
    />
  );
}

function TagInput({
  tags,
  onChange,
  all,
}: {
  tags: string[];
  onChange: (tags: string[]) => void;
  all: string[];
}) {
  const [v, setV] = useState('');
  const add = (raw: string) => {
    const t = raw.replace(/[,#]/g, '').trim().toLowerCase();
    if (t && !tags.includes(t)) onChange([...tags, t]);
    setV('');
  };
  const key = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      add(v);
    } else if (e.key === 'Backspace' && !v && tags.length) {
      onChange(tags.slice(0, -1));
    }
  };

  return (
    <div className="tagin">
      {tags.map((t) => (
        <span className="tchip" key={t}>
          #{t}
          <button
            aria-label={'Remove tag ' + t}
            onClick={() => onChange(tags.filter((x) => x !== t))}
          >
            ×
          </button>
        </span>
      ))}
      <input
        id="e-tag"
        list="taglist"
        value={v}
        placeholder={tags.length ? '' : 'Add a tag and press Enter'}
        aria-label="Add tag"
        onChange={(e) => {
          const x = e.target.value;
          if (x.endsWith(',')) add(x);
          else setV(x);
        }}
        onKeyDown={key}
        onBlur={() => add(v)}
      />
      <datalist id="taglist">
        {all
          .filter((t) => !tags.includes(t))
          .map((t) => (
            <option key={t} value={t} />
          ))}
      </datalist>
    </div>
  );
}

function Sources({
  refs,
  onChange,
}: {
  refs: SourceRef[];
  onChange: (refs: SourceRef[]) => void;
}) {
  const up = (id: string, p: Partial<SourceRef>) =>
    onChange(refs.map((r) => (r.id === id ? { ...r, ...p } : r)));

  return (
    <div>
      {refs.map((r) => (
        <div className="srow" key={r.id}>
          <input
            className="f"
            placeholder="Name"
            aria-label="Source name"
            value={r.name}
            onChange={(e) => up(r.id, { name: e.target.value })}
          />
          <select
            aria-label="Source type"
            value={r.type}
            onChange={(e) => up(r.id, { type: e.target.value })}
          >
            {TYPES.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
          <button
            className="ibtn"
            aria-label="Remove source"
            onClick={() => onChange(refs.filter((x) => x.id !== r.id))}
          >
            <Ic n="x" s={16} />
          </button>
          <input
            className="f surl"
            placeholder="URL (https://…)"
            aria-label="Source URL"
            value={r.url}
            onChange={(e) => up(r.id, { url: e.target.value })}
          />
        </div>
      ))}
      <button
        className="btn ghost sm"
        onClick={() =>
          onChange([...refs, { id: uid(), name: '', url: '', type: 'Article' }])
        }
      >
        <Ic n="plus" s={14} />
        Add source
      </button>
    </div>
  );
}

function RelatedNotes({
  selfId,
  related,
  notes,
  onChange,
  onOpen,
}: {
  selfId: string;
  related: string[];
  notes: Note[];
  onChange: (related: string[]) => void;
  onOpen: (id: string) => void;
}) {
  const [q, setQ] = useState('');
  const [on, setOn] = useState(false);
  const [i, setI] = useState(0);

  const items = related
    .map((id) => notes.find((n) => n.id === id))
    .filter((n): n is Note => Boolean(n));
  const t = norm(q.trim());
  const cand = notes
    .filter(
      (n) =>
        n.id !== selfId &&
        !related.includes(n.id) &&
        (!t || norm(n.title).includes(t)),
    )
    .sort((a, b) => b.updated.localeCompare(a.updated))
    .slice(0, 6);

  const add = (id: string) => {
    if (id === selfId || related.includes(id)) return;
    onChange([...related, id]);
    setQ('');
    setI(0);
  };

  const key = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setOn(true);
      setI(Math.min(i + 1, cand.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setI(Math.max(i - 1, 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (on && cand[i]) add(cand[i].id);
    } else if (e.key === 'Escape') {
      setOn(false);
    }
  };

  return (
    <div>
      <div className="rlist">
        {items.length ? (
          items.map((n) => (
            <div className="ritem" key={n.id}>
              <button
                className="ropen"
                title="Open note"
                onClick={() => onOpen(n.id)}
              >
                <span className="rt">{n.title}</span>
                <span className="cat">{n.cat}</span>
              </button>
              <button
                className="ibtn"
                aria-label={'Remove relation with ' + n.title}
                title="Remove relation"
                onClick={() => onChange(related.filter((x) => x !== n.id))}
              >
                <Ic n="x" s={16} />
              </button>
            </div>
          ))
        ) : (
          <div className="rempty">
            No related notes yet. Search below to link one.
          </div>
        )}
      </div>
      <div className="rsearch">
        <Ic n="search" s={16} />
        <input
          className="f"
          role="combobox"
          aria-expanded={on}
          aria-controls="rl-list"
          aria-label="Search notes to link"
          placeholder="Search notes by title to link…"
          autoComplete="off"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setOn(true);
            setI(0);
          }}
          onFocus={() => setOn(true)}
          onBlur={() => setOn(false)}
          onKeyDown={key}
        />
        {on && (
          <div className="rdrop" id="rl-list" role="listbox">
            {cand.length ? (
              cand.map((n, k) => (
                <button
                  key={n.id}
                  role="option"
                  aria-selected={k === i}
                  className={'ropt' + (k === i ? ' on' : '')}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    add(n.id);
                  }}
                  onMouseEnter={() => setI(k)}
                >
                  <span className="rt">{n.title}</span>
                  <span className="cat">{n.cat}</span>
                </button>
              ))
            ) : (
              <div className="rnone">
                {notes.length < 2
                  ? 'Create another note to link it here.'
                  : t
                    ? 'No notes match “' + q.trim() + '”.'
                    : 'Every other note is already linked.'}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export function Editor({
  note,
  cats,
  notes,
  all,
  exploreItems,
  onCommit,
  onDelete,
  onDone,
  onBack,
  onOpenNote,
  onOpenExploreItem,
  onGoToExplore,
}: {
  note: Note | null;
  cats: string[];
  notes: Note[];
  all: string[];
  exploreItems: ReadonlyArray<ExploreItem>;
  onCommit: (
    f: NoteDraft,
    opts?: { isEditSession?: boolean },
  ) => { ok: boolean; note: Note | null };
  onDelete: (id: string, saved: boolean) => void;
  onDone: (id: string) => void;
  onBack: () => void;
  onOpenNote: (id: string) => void;
  onOpenExploreItem: (itemId: string) => void;
  onGoToExplore: () => void;
}) {
  const init: NoteDraft = note
    ? {
        ...note,
        tags: [...note.tags],
        refs: (note.refs || []).map((r) => ({ ...r })),
        related: [...note.related],
        exploreRefs: [...(note.exploreRefs || [])],
      }
    : {
        id: uid(),
        title: '',
        desc: '',
        cat: cats[0] || 'General Knowledge',
        tags: [],
        content: '',
        reflection: '',
        refs: [],
        related: [],
        exploreRefs: [],
        fav: false,
      };

  const [dr, setDr] = useState<NoteDraft>(init);
  const [st, setSt] = useState<'saved' | 'saving' | 'unsaved' | 'idle'>(
    note ? 'saved' : 'idle',
  );
  const [meta, setMeta] = useState<{ c: string; u: string } | null>(
    note ? { c: note.created, u: note.updated } : null,
  );
  const [sure, setSure] = useState(false);

  const isEditSessionRef = useRef<boolean>(Boolean(note));

  const R = useRef<{
    dr: NoteDraft;
    dirty: boolean;
    gone: boolean;
    saved: boolean;
    timer: number;
    oc: (
      f: NoteDraft,
      opts?: { isEditSession?: boolean },
    ) => { ok: boolean; note: Note | null };
  }>({
    dr: init,
    dirty: false,
    gone: false,
    saved: !!note,
    timer: 0,
    oc: onCommit,
  });
  R.current.oc = onCommit;

  const flush = () => {
    const r = R.current;
    window.clearTimeout(r.timer);
    if (!r.dirty || r.gone) return;
    r.dirty = false;
    const x = r.dr;
    if (
      !r.saved &&
      !x.title.trim() &&
      !x.desc.trim() &&
      !x.content.trim() &&
      !x.reflection.trim() &&
      !x.refs.length &&
      !x.tags.length &&
      !x.related.length &&
      !(x.exploreRefs && x.exploreRefs.length)
    ) {
      setSt('idle');
      return;
    }
    setSt('saving');
    const res = r.oc(x, { isEditSession: isEditSessionRef.current });
    if (res.ok && res.note) {
      r.saved = true;
      setMeta({ c: res.note.created, u: res.note.updated });
      window.setTimeout(() => {
        if (!R.current.dirty) setSt('saved');
      }, 350);
    } else {
      r.dirty = true;
      setSt('unsaved');
    }
  };

  const ch = (p: Partial<NoteDraft>) => {
    const r = R.current;
    r.dr = { ...r.dr, ...p };
    setDr(r.dr);
    r.dirty = true;
    setSt('unsaved');
    window.clearTimeout(r.timer);
    r.timer = window.setTimeout(flush, 800);
  };

  const chNow = (p: Partial<NoteDraft>) => {
    ch(p);
    flush();
  };

  useEffect(() => {
    const f = () => flush();
    const v = () => {
      if (document.visibilityState === 'hidden') f();
    };
    window.addEventListener('beforeunload', f);
    window.addEventListener('pagehide', f);
    document.addEventListener('visibilitychange', v);
    return () => {
      window.removeEventListener('beforeunload', f);
      window.removeEventListener('pagehide', f);
      document.removeEventListener('visibilitychange', v);
      f();
    };
  }, []);

  const done = () => {
    flush();
    onDone(R.current.dr.id);
  };

  const del = () => {
    const r = R.current;
    r.gone = true;
    window.clearTimeout(r.timer);
    onDelete(dr.id, r.saved);
  };

  const opts = cats.includes(dr.cat) ? cats : [dr.cat, ...cats];
  const label = {
    saved: 'Saved',
    saving: 'Saving…',
    unsaved: 'Unsaved',
    idle: '',
  }[st];

  return (
    <div className="page epage">
      <div className="etool">
        <button className="btn ghost sm" onClick={onBack}>
          <Ic n="back" s={15} />
          Library
        </button>
        <span className="sp"></span>
        <span className={'ss ' + st} role="status" aria-live="polite">
          {label}
        </span>
        <button
          className="ibtn"
          aria-label={
            dr.fav ? 'Remove from favorites' : 'Add to favorites'
          }
          aria-pressed={dr.fav}
          onClick={() => ch({ fav: !dr.fav })}
        >
          <Ic n="star" fill={dr.fav} />
        </button>
        {sure ? (
          <>
            <button className="btn danger sm" onClick={del}>
              Delete note
            </button>
            <button className="btn ghost sm" onClick={() => setSure(false)}>
              Cancel
            </button>
          </>
        ) : (
          <button
            className="ibtn"
            aria-label="Delete note"
            onClick={() => setSure(true)}
          >
            <Ic n="trash" />
          </button>
        )}
        <button className="btn sm" onClick={done}>
          Done
        </button>
      </div>
      <div className="editor">
        <input
          className="etitle"
          placeholder="Title"
          aria-label="Title"
          value={dr.title}
          onChange={(e) => ch({ title: e.target.value })}
          autoFocus={!note}
        />
        <div className="emeta">
          {meta ? (
            <>
              <span>Created {fmt(meta.c)}</span>
              <span>Updated {fmt(meta.u)}</span>
            </>
          ) : (
            <span>New note</span>
          )}
        </div>
        <AutoText
          cls="esum"
          min={1}
          label="Short summary"
          placeholder="Add a short summary"
          value={dr.desc}
          onChange={(v) => ch({ desc: v })}
        />
        <section className="esec">
          <h2>Basic information</h2>
          <div className="group">
            <div className="prow">
              <label htmlFor="e-cat">Category</label>
              <select
                id="e-cat"
                value={dr.cat}
                onChange={(e) => ch({ cat: e.target.value })}
              >
                {opts.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div className="prow">
              <label htmlFor="e-tag">Tags</label>
              <TagInput
                tags={dr.tags}
                all={all}
                onChange={(t) => ch({ tags: t })}
              />
            </div>
          </div>
        </section>
        <section className="esec">
          <h2>Knowledge</h2>
          <div className="paper">
            <AutoText
              cls="ebody"
              min={10}
              label="Main content"
              placeholder="Write what you learned…"
              value={dr.content}
              onChange={(v) => ch({ content: v })}
            />
          </div>
        </section>
        <section className="esec">
          <h2>Personal reflection</h2>
          <div className="paper tint">
            <AutoText
              cls="ebody erefl"
              min={3}
              label="Personal reflection"
              placeholder="What do you think? Questions, doubts, how it connects to your life…"
              value={dr.reflection}
              onChange={(v) => ch({ reflection: v })}
            />
          </div>
        </section>
        <section className="esec">
          <h2>Sources & references</h2>
          <Sources refs={dr.refs} onChange={(v) => ch({ refs: v })} />
        </section>
        <section className="esec">
          <h2>Related notes</h2>
          <RelatedNotes
            selfId={dr.id}
            related={dr.related}
            notes={notes}
            onChange={(v) => chNow({ related: v })}
            onOpen={onOpenNote}
          />
        </section>
        <section className="esec">
          <NoteRelatedExploreSection
            exploreIds={dr.exploreRefs || []}
            exploreItems={exploreItems}
            onUpdateIds={(nextIds) => chNow({ exploreRefs: nextIds })}
            onOpenInExplore={(itemId) => {
              flush();
              onOpenExploreItem(itemId);
            }}
            onGoToExplore={() => {
              flush();
              onGoToExplore();
            }}
          />
        </section>
        <p className="efoot">Changes are saved automatically in this browser.</p>
      </div>
    </div>
  );
}
