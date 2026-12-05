import { useMemo, useState } from 'react';
import type { ActivityEvent } from '../activity/storage';
import { NoteRelatedExploreSection } from '../explore/NoteRelatedExploreSection';
import type { ExploreItem, WeeklyBookEntry } from '../explore/types';
import { fmt } from '../storage';
import type { AtlasData, LibraryLayout, Note, Settings as SettingsType, SortOrder } from '../types';
import { ActivitySection } from './ActivitySection';
import { Src } from './Editor';
import { Ic } from './Icons';
import { KnowledgeGraph } from './KnowledgeGraph';
import { Card, Empty, Row } from './NoteCards';

export function Home({
  notes,
  cats,
  s,
  exploreItems,
  weeklyBooks,
  activityEvents,
  open,
  goCat,
}: {
  notes: Note[];
  cats: string[];
  s: SettingsType;
  exploreItems: ReadonlyArray<ExploreItem>;
  weeklyBooks: ReadonlyArray<WeeklyBookEntry>;
  activityEvents: ReadonlyArray<ActivityEvent>;
  open: (id: string) => void;
  goCat: (c: string) => void;
}) {
  const h = new Date().getHours();
  const hi =
    h < 5
      ? 'Good night'
      : h < 12
        ? 'Good morning'
        : h < 18
          ? 'Good afternoon'
          : 'Good evening';
  const upd = [...notes]
    .sort((a, b) => b.updated.localeCompare(a.updated))
    .slice(0, 3);

  return (
    <div className="page">
      <div className="head">
        <div>
          <h1>
            {hi}
            {s.name ? ', ' + s.name : ''}
          </h1>
          <p>
            Your library holds what you have learned so far. Add something new,
            or revisit an old idea.
          </p>
        </div>
      </div>
      <div className="stats">
        <div className="stat">
          <b>{notes.length}</b>
          <span>Notes</span>
        </div>
        <div className="stat">
          <b>{cats.length}</b>
          <span>Categories</span>
        </div>
        <div className="stat">
          <b>{notes.filter((n) => n.fav).length}</b>
          <span>Favorites</span>
        </div>
      </div>
      <section className="sec home-recent">
        <h2>Recently updated</h2>
        <p>The notes you touched last.</p>
        {upd.length ? (
          upd.map((n) => (
            <button className="row" key={n.id} onClick={() => open(n.id)}>
              <span className="t">{n.title}</span>
              <span className="m">{fmt(n.updated)}</span>
            </button>
          ))
        ) : (
          <Empty
            title="Nothing here yet"
            text="Your latest edits will appear here."
          />
        )}
      </section>
      <ActivitySection
        notes={notes}
        cats={cats}
        exploreItems={exploreItems}
        weeklyBooks={weeklyBooks}
        activityEvents={activityEvents}
        goCat={goCat}
      />
    </div>
  );
}

export function Library({
  notes,
  cats,
  q,
  setQ,
  cat,
  setCat,
  tagsSel,
  setTagsSel,
  favOnly,
  setFavOnly,
  sort,
  setSort,
  layout,
  setLayout,
  open,
  onEdit,
  fav,
  newNote,
  title,
  sub,
}: {
  notes: Note[];
  cats: string[];
  q: string;
  setQ: (v: string) => void;
  cat: string;
  setCat: (v: string) => void;
  tagsSel: string[];
  setTagsSel: (v: string[]) => void;
  favOnly: boolean;
  setFavOnly: (v: boolean) => void;
  sort: SortOrder;
  setSort: (v: SortOrder) => void;
  layout: LibraryLayout;
  setLayout: (v: LibraryLayout) => void;
  open: (id: string) => void;
  onEdit: (n: Note) => void;
  fav: (id: string) => void;
  newNote: () => void;
  title: string;
  sub: string;
}) {
  const [more, setMore] = useState(false);
  const t = q.trim().toLowerCase();

  const base = useMemo(
    () =>
      notes.filter(
        (n) =>
          (!favOnly || n.fav) &&
          (!cat || n.cat === cat) &&
          (!t ||
            [
              n.title,
              n.content,
              n.cat,
              n.tags.join(' '),
              n.desc,
              n.reflection,
              (n.refs || []).map((r) => r.name + ' ' + r.url).join(' '),
            ]
              .join(' ')
              .toLowerCase()
              .includes(t)),
      ),
    [notes, favOnly, cat, t],
  );

  const tagList = useMemo(() => {
    const m: Record<string, number> = {};
    notes.forEach((n) =>
      n.tags.forEach((x) => {
        m[x] = 0;
      }),
    );
    base.forEach((n) =>
      n.tags.forEach((x) => {
        m[x]++;
      }),
    );
    return Object.entries(m).sort(
      (a, b) => b[1] - a[1] || a[0].localeCompare(b[0]),
    );
  }, [notes, base]);

  const sel = tagsSel.filter((x) => tagList.some((e) => e[0] === x));
  const selKey = sel.join('|');

  const list = useMemo(() => {
    const F: Record<SortOrder, (a: Note, b: Note) => number> = {
      updated: (a, b) => b.updated.localeCompare(a.updated),
      oldest: (a, b) => a.updated.localeCompare(b.updated),
      created: (a, b) => b.created.localeCompare(a.created),
      title: (a, b) =>
        a.title.localeCompare(b.title, undefined, { sensitivity: 'base' }),
    };
    return base
      .filter((n) => sel.every((x) => n.tags.includes(x)))
      .sort(F[sort] || F.updated);
  }, [base, selKey, sort]);

  const toggle = (x: string) =>
    setTagsSel(sel.includes(x) ? sel.filter((y) => y !== x) : [...sel, x]);
  const active = !!(q || cat || sel.length || favOnly);
  const clear = () => {
    setQ('');
    setCat('');
    setTagsSel([]);
    setFavOnly(false);
  };
  const total = notes.length;
  const vis = more
    ? tagList
    : tagList.filter((e, i) => i < 12 || sel.includes(e[0]));

  return (
    <div className="page">
      <div className="head">
        <div>
          <h1>{title}</h1>
          <p>{sub}</p>
        </div>
      </div>
      <div className="tools">
        <select
          aria-label="Filter by category"
          value={cat}
          onChange={(e) => setCat(e.target.value)}
        >
          <option value="">All categories</option>
          {cats.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        <select
          aria-label="Sort notes"
          value={sort}
          onChange={(e) => setSort(e.target.value as SortOrder)}
        >
          <option value="updated">Recently updated</option>
          <option value="oldest">Oldest updated</option>
          <option value="title">Alphabetical (A to Z)</option>
          <option value="created">Recently added</option>
        </select>
        <button
          className={'pill fav-pill' + (favOnly ? ' on' : '')}
          aria-pressed={favOnly}
          onClick={() => setFavOnly(!favOnly)}
        >
          <Ic n="heart" fill={favOnly} s={15} />
          Favorites
        </button>
        {q && (
          <span className="qchip">
            Search: “{q}”
            <button aria-label="Clear search" onClick={() => setQ('')}>
              ×
            </button>
          </span>
        )}
        {active && (
          <button className="btn ghost sm" onClick={clear}>
            Clear filters
          </button>
        )}
        <span className="n" role="status">
          {list.length} of {total} {total === 1 ? 'note' : 'notes'}
        </span>
        <div className="seg" role="group" aria-label="Layout">
          <button
            className={layout === 'list' ? 'on' : ''}
            aria-pressed={layout === 'list'}
            aria-label="List view"
            title="List view"
            onClick={() => setLayout('list')}
          >
            <Ic n="list" s={16} />
          </button>
          <button
            className={layout !== 'list' ? 'on' : ''}
            aria-pressed={layout !== 'list'}
            aria-label="Grid view"
            title="Grid view"
            onClick={() => setLayout('grid')}
          >
            <Ic n="cat" s={16} />
          </button>
        </div>
      </div>
      {tagList.length > 0 && (
        <div className="ftags">
          <span className="lbl">Tags</span>
          {vis.map(([k, c]) => (
            <button
              key={k}
              className={'fchip' + (sel.includes(k) ? ' on' : '')}
              aria-pressed={sel.includes(k)}
              disabled={!sel.includes(k) && c === 0}
              onClick={() => toggle(k)}
            >
              #{k}
              <i>{c}</i>
            </button>
          ))}
          {tagList.length > vis.length || more ? (
            <button
              className="fchip more"
              onClick={() => setMore(!more)}
            >
              {more ? 'Show fewer' : 'Show all ' + tagList.length}
            </button>
          ) : null}
        </div>
      )}
      {list.length ? (
        layout === 'list' ? (
          <div className="llist">
            {list.map((n) => (
              <Row
                key={n.id}
                n={n}
                onOpen={open}
                onFav={fav}
                onEdit={onEdit}
              />
            ))}
          </div>
        ) : (
          <div className="grid">
            {list.map((n) => (
              <Card
                key={n.id}
                n={n}
                onOpen={open}
                onFav={fav}
                onEdit={onEdit}
              />
            ))}
          </div>
        )
      ) : total === 0 ? (
        <Empty
          title="Your library is empty"
          text="Write down the first thing you learned."
          onNew={newNote}
        />
      ) : favOnly && !q && !cat && sel.length === 0 ? (
        <div className="empty">
          <h3>No favorites yet</h3>
          <div>Tap the heart on any note to keep it close.</div>
          <button className="btn ghost empty-clear-btn" onClick={clear}>
            Show all notes
          </button>
        </div>
      ) : (
        <div className="empty">
          <h3>No notes match</h3>
          <div>Try different words, or remove a filter.</div>
          {active && (
            <button className="btn ghost empty-clear-btn" onClick={clear}>
              Clear filters
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export function Detail({
  n,
  notes,
  exploreItems,
  back,
  backLabel = 'Back to library',
  edit,
  del,
  fav,
  open,
  setQ,
  onUpdateExploreRefs,
  onOpenExploreItem,
  onGoToExplore,
}: {
  n: Note;
  notes: Note[];
  exploreItems: ReadonlyArray<ExploreItem>;
  back: () => void;
  backLabel?: string;
  edit: (n: Note) => void;
  del: (id: string) => void;
  fav: (id: string) => void;
  open: (id: string) => void;
  setQ: (tag: string) => void;
  onUpdateExploreRefs: (noteId: string, nextIds: string[]) => void;
  onOpenExploreItem: (itemId: string) => void;
  onGoToExplore: () => void;
}) {
  const [sure, setSure] = useState(false);
  const rel = n.related
    .map((id) => notes.find((x) => x.id === id))
    .filter((x): x is Note => Boolean(x));
  const src = n.refs || [];

  return (
    <div className="page">
      <div className="note">
        <div className="note-topbar">
          <button className="btn ghost sm back" onClick={back}>
            <Ic n="back" s={15} />
            {backLabel}
          </button>
        </div>
        <div className="cat">{n.cat}</div>
        <h1>{n.title}</h1>
        {n.desc && <p className="lead">{n.desc}</p>}
        <div className="actions">
          <button className="btn sm" onClick={() => edit(n)}>
            Edit
          </button>
          <button
            className={'btn ghost sm fav-toggle' + (n.fav ? ' on' : '')}
            aria-pressed={n.fav}
            onClick={() => fav(n.id)}
          >
            <Ic n="heart" fill={n.fav} s={15} />
            {n.fav ? 'Favorited' : 'Add to favorites'}
          </button>
          {sure ? (
            <>
              <button className="btn danger sm" onClick={() => del(n.id)}>
                Confirm delete
              </button>
              <button
                className="btn ghost sm"
                onClick={() => setSure(false)}
              >
                Keep
              </button>
            </>
          ) : (
            <button className="btn ghost sm" onClick={() => setSure(true)}>
              Delete
            </button>
          )}
        </div>
        <div className="meta">
          <span>Created {fmt(n.created)}</span>
          <span>Updated {fmt(n.updated)}</span>
        </div>
        <div className="body">
          {(n.content || '')
            .split(/\n{2,}/)
            .filter(Boolean)
            .map((p, i) => (
              <p key={i}>{p}</p>
            ))}
        </div>
        {n.reflection && (
          <div className="refl">
            <h2>Personal reflection</h2>
            <p>{n.reflection}</p>
          </div>
        )}
        {n.tags.length > 0 && (
          <div className="tags">
            {n.tags.map((t) => (
              <button className="tag" key={t} onClick={() => setQ(t)}>
                #{t}
              </button>
            ))}
          </div>
        )}
        {src.length > 0 && (
          <div className="nsec">
            <h2>Sources & references</h2>
            <div className="srcs">
              {src.map((r) => (
                <Src key={r.id} r={r} />
              ))}
            </div>
          </div>
        )}
        <div className="nsec">
          <h2>Related notes</h2>
          {rel.length ? (
            rel.map((r) => (
              <button className="row" key={r.id} onClick={() => open(r.id)}>
                <span className="t">{r.title}</span>
                <span className="m">{r.cat}</span>
              </button>
            ))
          ) : (
            <p className="detail-rel-empty">
              No related notes yet. Edit this note to link some, or visit
              Connections.
            </p>
          )}
        </div>
        <div className="nsec">
          <NoteRelatedExploreSection
            exploreIds={n.exploreRefs || []}
            exploreItems={exploreItems}
            onUpdateIds={(nextIds) => onUpdateExploreRefs(n.id, nextIds)}
            onOpenInExplore={onOpenExploreItem}
            onGoToExplore={onGoToExplore}
          />
        </div>
      </div>
    </div>
  );
}

export function Categories({
  notes,
  cats,
  setCats,
  moveNotes,
  goCat,
}: {
  notes: Note[];
  cats: string[];
  setCats: (c: string[]) => void;
  moveNotes: (from: string, to: string) => void;
  goCat: (c: string) => void;
}) {
  const [nv, setNv] = useState('');
  const [ed, setEd] = useState<string | null>(null);
  const [ev, setEv] = useState('');
  const [msg, setMsg] = useState('');

  const add = () => {
    const v = nv.trim();
    if (!v) return;
    if (cats.some((c) => c.toLowerCase() === v.toLowerCase())) {
      setMsg('That category already exists.');
      return;
    }
    setCats([...cats, v]);
    setNv('');
    setMsg('');
  };

  const rename = (c: string) => {
    const v = ev.trim();
    if (v && v !== c) {
      if (cats.some((x) => x.toLowerCase() === v.toLowerCase())) {
        setMsg('That name is taken.');
        return;
      }
      setCats(cats.map((x) => (x === c ? v : x)));
      moveNotes(c, v);
    }
    setEd(null);
    setMsg('');
  };

  const remove = (c: string) => {
    if (cats.length < 2) {
      setMsg('Keep at least one category.');
      return;
    }
    const fb = cats.find((x) => x !== c)!;
    setCats(cats.filter((x) => x !== c));
    moveNotes(c, fb);
    setMsg(`Deleted “${c}”. Its notes moved to ${fb}.`);
  };

  return (
    <div className="page">
      <div className="head">
        <div>
          <h1>Categories</h1>
          <p>
            Shelves for your knowledge. Rename them, add your own, or remove
            the ones you do not need.
          </p>
        </div>
      </div>
      <div className="addcat">
        <input
          className="f"
          placeholder="New category name"
          aria-label="New category name"
          value={nv}
          onChange={(e) => setNv(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') add();
          }}
        />
        <button className="btn" onClick={add}>
          Add category
        </button>
      </div>
      {msg && (
        <p className="lbl" role="status">
          {msg}
        </p>
      )}
      <div className="grid">
        {cats.map((c) => {
          const k = notes.filter((n) => n.cat === c).length;
          return (
            <div className="catcard" key={c}>
              {ed === c ? (
                <input
                  className="f"
                  value={ev}
                  aria-label="Category name"
                  onChange={(e) => setEv(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') rename(c);
                    if (e.key === 'Escape') setEd(null);
                  }}
                  autoFocus
                />
              ) : (
                <h3>{c}</h3>
              )}
              <span className="n">
                {k} {k === 1 ? 'note' : 'notes'}
              </span>
              <div className="actions">
                <button className="btn sm" onClick={() => goCat(c)}>
                  Open
                </button>
                {ed === c ? (
                  <button
                    className="btn ghost sm"
                    onClick={() => rename(c)}
                  >
                    Save name
                  </button>
                ) : (
                  <button
                    className="btn ghost sm"
                    onClick={() => {
                      setEd(c);
                      setEv(c);
                    }}
                  >
                    Rename
                  </button>
                )}
                <button
                  className="btn ghost sm"
                  onClick={() => remove(c)}
                >
                  Delete
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function Connections({
  notes,
  cats,
  mode,
  setMode,
  link,
  unlink,
  open,
}: {
  notes: Note[];
  cats: string[];
  mode: 'list' | 'graph';
  setMode: (mode: 'list' | 'graph') => void;
  link: (a: string, b: string) => void;
  unlink: (a: string, b: string) => void;
  open: (id: string) => void;
}) {

  const rows = notes
    .map((n) => {
      const rel = n.related
        .map((id) => notes.find((x) => x.id === id))
        .filter((x): x is Note => Boolean(x));
      const sug = notes
        .filter(
          (o) =>
            o.id !== n.id &&
            !n.related.includes(o.id) &&
            o.tags.some((t) => n.tags.includes(t)),
        )
        .slice(0, 3);
      return { n, rel, sug };
    })
    .sort((a, b) => b.rel.length - a.rel.length);

  const total = Math.round(
    notes.reduce((a, n) => a + n.related.length, 0) / 2,
  );

  return (
    <div className="page">
      <div className="head">
        <div>
          <h1>Connections</h1>
          <p>
            Ideas gain meaning next to one another. Dashed suggestions share a
            tag; select one to link it both ways.
          </p>
        </div>
        <div className="conn-head-right">
          <span className="lbl">
            {total} {total === 1 ? 'link' : 'links'}
          </span>
          <div
            className="seg conn-seg"
            role="group"
            aria-label="Connections view"
          >
            <button
              type="button"
              className={mode === 'list' ? 'on' : ''}
              aria-pressed={mode === 'list'}
              onClick={() => setMode('list')}
            >
              <Ic n="list" s={15} />
              <span>List</span>
            </button>
            <button
              type="button"
              className={mode === 'graph' ? 'on' : ''}
              aria-pressed={mode === 'graph'}
              onClick={() => setMode('graph')}
            >
              <Ic n="con" s={15} />
              <span>Graph</span>
            </button>
          </div>
        </div>
      </div>
      {!rows.length ? (
        <Empty
          title="Nothing to connect"
          text="Add a few notes and they will appear here."
        />
      ) : mode === 'graph' ? (
        <KnowledgeGraph notes={notes} cats={cats} onOpen={open} />
      ) : (
        rows.map(({ n, rel, sug }) => (
          <div className="conn" key={n.id}>
            <h3 onClick={() => open(n.id)}>{n.title}</h3>
            <div className="chips">
              {rel.length ? (
                <span className="lbl">Linked</span>
              ) : (
                <span className="lbl">Not linked to anything yet</span>
              )}
              {rel.map((r) => (
                <button
                  className="chip"
                  key={r.id}
                  title="Select to remove this link"
                  onClick={() => unlink(n.id, r.id)}
                >
                  {r.title} ×
                </button>
              ))}
            </div>
            {sug.length > 0 && (
              <div className="chips">
                <span className="lbl">Suggested</span>
                {sug.map((r) => (
                  <button
                    className="chip sug"
                    key={r.id}
                    onClick={() => link(n.id, r.id)}
                  >
                    + {r.title}
                  </button>
                ))}
              </div>
            )}
          </div>
        ))
      )}
    </div>
  );
}

export function Settings({
  d,
  setD,
  reset,
  clear,
}: {
  d: AtlasData;
  setD: (fn: AtlasData | ((prev: AtlasData) => AtlasData)) => boolean;
  reset: () => void;
  clear: () => void;
}) {
  const [c, setC] = useState('');
  const s = d.settings;
  const up = (p: Partial<SettingsType>) =>
    setD((x) => ({ ...x, settings: { ...x.settings, ...p } }));

  return (
    <div className="page">
      <div className="head">
        <div>
          <h1>Settings</h1>
          <p>
            Everything is stored in this browser. Nothing leaves your device.
          </p>
        </div>
      </div>
      <div className="setrow">
        <div>
          <b>Your name</b>
          <p>Used in the greeting on Home.</p>
        </div>
        <input
          className="f"
          aria-label="Your name"
          value={s.name}
          onChange={(e) => up({ name: e.target.value })}
        />
      </div>
      <div className="setrow">
        <div>
          <b>Default sort order</b>
          <p>How the library orders notes.</p>
        </div>
        <select
          aria-label="Default sort order"
          value={s.sort}
          onChange={(e) => up({ sort: e.target.value as SortOrder })}
        >
          <option value="updated">Recently updated</option>
          <option value="oldest">Oldest updated</option>
          <option value="title">Alphabetical (A to Z)</option>
          <option value="created">Recently added</option>
        </select>
      </div>
      <div className="setrow">
        <div>
          <b>Library layout</b>
          <p>How notes are shown in the library.</p>
        </div>
        <select
          aria-label="Library layout"
          value={s.view || 'grid'}
          onChange={(e) => up({ view: e.target.value as LibraryLayout })}
        >
          <option value="grid">Grid</option>
          <option value="list">List</option>
        </select>
      </div>
      <div className="setrow">
        <div>
          <b>Restore sample library</b>
          <p>
            Replaces everything with the original sample notes and categories.
          </p>
        </div>
        {c === 'r' ? (
          <span className="actions">
            <button
              className="btn danger sm"
              onClick={() => {
                reset();
                setC('');
              }}
            >
              Confirm restore
            </button>
            <button className="btn ghost sm" onClick={() => setC('')}>
              Cancel
            </button>
          </span>
        ) : (
          <button className="btn ghost" onClick={() => setC('r')}>
            Restore samples
          </button>
        )}
      </div>
      <div className="setrow">
        <div>
          <b>Clear all notes</b>
          <p>Deletes every note. Categories are kept.</p>
        </div>
        {c === 'c' ? (
          <span className="actions">
            <button
              className="btn danger sm"
              onClick={() => {
                clear();
                setC('');
              }}
            >
              Confirm delete all
            </button>
            <button className="btn ghost sm" onClick={() => setC('')}>
              Cancel
            </button>
          </span>
        ) : (
          <button className="btn danger" onClick={() => setC('c')}>
            Clear notes
          </button>
        )}
      </div>
    </div>
  );
}
