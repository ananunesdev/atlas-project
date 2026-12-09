import { useEffect, useMemo, useRef, useState } from 'react';
import {
  clearNoteActivities,
  loadActivityLog,
  pruneActivityForTarget,
  recordActivity,
  type ActivityEvent,
} from './activity/storage';
import { Editor } from './components/Editor';
import { Compass, Ic, type IconName } from './components/Icons';
import {
  Categories,
  Connections,
  Detail,
  Home,
  Library,
  Settings,
} from './components/Views';
import { ExplorePage } from './explore/ExplorePage';
import { exploreItemToNote } from './explore/libraryBridge';
import {
  buildAllKnownExploreItems,
  loadExploreStore,
  loadExploreSyncCache,
  preserveExploreSnapshots,
} from './explore/storage';
import type { ExploreItem, WeeklyBookEntry } from './explore/types';
import { pruneGraphPositions } from './graph/storage';
import {
  DEFAULT,
  NAVK,
  load,
  nowIso,
  parseRoute,
  readNav,
  routeHash,
  save,
} from './storage';
import type {
  AtlasData,
  EditorState,
  Note,
  NoteDraft,
  SortOrder,
  ViewName,
} from './types';

const NAV: ReadonlyArray<[ViewName, string, IconName]> = [
  ['home', 'Home', 'home'],
  ['library', 'Library', 'lib'],
  ['categories', 'Categories', 'cat'],
  ['connections', 'Connections', 'con'],
  ['explore', 'Explore', 'explore'],
  ['settings', 'Settings', 'set'],
];

export default function App() {
  const [d, setDS] = useState<AtlasData>(load);
  const dRef = useRef<AtlasData>(d);
  const setD = (fn: AtlasData | ((prev: AtlasData) => AtlasData)): boolean => {
    const nx = typeof fn === 'function' ? fn(dRef.current) : fn;
    dRef.current = nx;
    setDS(nx);
    return save(nx);
  };

  const init = useMemo(
    () =>
      parseRoute(window.location.hash, d.notes) ||
      parseRoute(readNav(), d.notes) || { view: 'home' as ViewName },
    [],
  );

  const [view, setView] = useState<ViewName>(init.view);
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('');
  const [sort, setSort] = useState<SortOrder>(d.settings.sort);
  const [cur, setCur] = useState<string | null>(
    init.view === 'note' ? init.id || null : null,
  );
  const [ed, setEd] = useState<EditorState | null>(
    init.view === 'edit'
      ? {
          note: init.id ? d.notes.find((n) => n.id === init.id) || null : null,
          key: init.id || 'new' + Date.now(),
        }
      : null,
  );
  const [drawer, setDrawer] = useState(false);
  const [tagsSel, setTagsSel] = useState<string[]>([]);
  const [favOnly, setFavOnly] = useState(false);
  const [connMode, setConnMode] = useState<'list' | 'graph'>('list');
  const [noteBackView, setNoteBackView] = useState<'library' | 'connections'>(
    'library',
  );
  const [exploreItems, setExploreItems] = useState<ExploreItem[]>(() =>
    buildAllKnownExploreItems(loadExploreStore(), loadExploreSyncCache()),
  );
  const [weeklyBooks, setWeeklyBooks] = useState<WeeklyBookEntry[]>(
    () => loadExploreStore().weeklyBooks,
  );
  const [activityEvents, setActivityEvents] = useState<ActivityEvent[]>(
    loadActivityLog,
  );
  const [exploreFocusItemId, setExploreFocusItemId] = useState<string | null>(
    null,
  );

  useEffect(() => setSort(d.settings.sort), [d.settings.sort]);
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [view, cur, ed?.key]);

  const routeH = routeHash(view, cur, ed);
  const first = useRef(true);
  useEffect(() => {
    try {
      localStorage.setItem(NAVK, routeH);
    } catch {
      // ignore storage errors
    }
    const now = window.location.hash.replace(/^#/, '');
    if (now !== routeH) {
      try {
        if (
          first.current ||
          (now === 'new' && routeH.startsWith('edit-'))
        ) {
          window.history.replaceState(null, '', '#' + routeH);
        } else {
          window.location.hash = routeH;
        }
      } catch {
        // ignore history errors
      }
    }
    first.current = false;
  }, [routeH]);

  useEffect(() => {
    const f = () => {
      const r = parseRoute(window.location.hash, dRef.current.notes);
      setDrawer(false);
      if (!r) {
        try {
          window.history.replaceState(null, '', '#home');
        } catch {
          // ignore
        }
        setView('home');
        setCur(null);
        setEd(null);
        return;
      }
      if (r.view === 'note') {
        setCur(r.id || null);
        setEd(null);
        setView('note');
      } else if (r.view === 'edit') {
        setCur(null);
        setEd((e) =>
          r.id
            ? e && e.note && e.note.id === r.id
              ? e
              : {
                  note: dRef.current.notes.find((n) => n.id === r.id) || null,
                  key: r.id,
                }
            : e && !e.note
              ? e
              : { note: null, key: 'new' + Date.now() },
        );
        setView('edit');
      } else {
        setView(r.view);
        setCur(null);
        setEd(null);
      }
    };
    window.addEventListener('hashchange', f);
    return () => window.removeEventListener('hashchange', f);
  }, []);

  const { notes, cats } = d;

  useEffect(() => {
    pruneGraphPositions(new Set(notes.map((n) => n.id)));
  }, [notes]);

  useEffect(() => {
    if (view !== 'explore') {
      const exp = loadExploreStore();
      setExploreItems(buildAllKnownExploreItems(exp, loadExploreSyncCache()));
      setWeeklyBooks(exp.weeklyBooks);
    }
  }, [view]);

  const go = (v: ViewName) => {
    setView(v);
    setCur(null);
    setEd(null);
    setDrawer(false);
    setQ('');
    setCat('');
    setTagsSel([]);
    setFavOnly(false);
  };

  const backLib = () => {
    setView('library');
    setCur(null);
    setEd(null);
    setDrawer(false);
  };

  const backFromNote = () => {
    setView(noteBackView);
    setCur(null);
    setEd(null);
    setDrawer(false);
  };

  const open = (id: string) => {
    if (view === 'connections') setNoteBackView('connections');
    else if (view !== 'note' && view !== 'edit') setNoteBackView('library');
    setCur(id);
    setEd(null);
    setView('note');
    setDrawer(false);
  };

  const edit = (n: Note) => {
    setEd({ note: n, key: n.id });
    setView('edit');
    setDrawer(false);
  };

  const newNote = () => {
    setEd({ note: null, key: 'new' + Date.now() });
    setView('edit');
    setDrawer(false);
  };

  const fav = (id: string) =>
    setD((x) => ({
      ...x,
      notes: x.notes.map((n) => (n.id === id ? { ...n, fav: !n.fav } : n)),
    }));

  const commit = (
    f: NoteDraft,
    opts?: { isEditSession?: boolean },
  ): { ok: boolean; note: Note | null } => {
    const t = nowIso();
    let saved = null as Note | null;
    let wasExisting = false;
    const ok = setD((x) => {
      const ex = x.notes.find((n) => n.id === f.id);
      wasExisting = Boolean(ex);
      const nextNote: Note = {
        ...f,
        title: (f.title || '').trim() || 'Untitled',
        related: [...new Set(f.related)].filter(
          (id) => id !== f.id && x.notes.some((n) => n.id === id),
        ),
        exploreRefs: [...new Set((f.exploreRefs || []).filter(Boolean))],
        created: ex ? ex.created : t,
        updated: t,
      };
      saved = nextNote;
      const o = x.notes.map((n) => {
        if (n.id === f.id) return nextNote;
        const has = n.related.includes(f.id);
        const want = nextNote.related.includes(n.id);
        return has === want
          ? n
          : {
              ...n,
              related: want
                ? [...n.related, f.id]
                : n.related.filter((r) => r !== f.id),
            };
      });
      return { ...x, notes: ex ? o : [nextNote, ...o] };
    });
    if (ok && saved) {
      const committed = saved;
      setEd((e) => (e && !e.note ? { ...e, note: committed } : e));
      if (committed.exploreRefs && committed.exploreRefs.length > 0) {
        preserveExploreSnapshots(committed.exploreRefs, exploreItems);
      }
      if (!wasExisting) {
        setActivityEvents(recordActivity('note_create', committed.id, t));
      } else if (opts?.isEditSession) {
        setActivityEvents(recordActivity('note_update', committed.id, t));
      }
    }
    return { ok, note: saved };
  };

  const delNote = (id: string) => {
    setD((x) => ({
      ...x,
      notes: x.notes
        .filter((n) => n.id !== id)
        .map((n) => ({ ...n, related: n.related.filter((r) => r !== id) })),
    }));
    setActivityEvents(pruneActivityForTarget('note', id));
    backLib();
  };

  const addExploreItemToLibrary = (
    item: ExploreItem,
  ): { note: Note; created: boolean } => {
    const existing = dRef.current.notes.find(
      (n) => n.exploreOriginId === item.id,
    );
    if (existing) {
      return { note: existing, created: false };
    }
    const createdNote = exploreItemToNote(item, dRef.current.cats);
    let inserted = false;
    setD((x) => {
      const dup = x.notes.find((n) => n.exploreOriginId === item.id);
      if (dup) return x;
      inserted = true;
      return {
        ...x,
        notes: [createdNote, ...x.notes],
      };
    });
    if (inserted) {
      if (item.origin === 'synced') {
        const exp = preserveExploreSnapshots([item.id], [item]);
        setExploreItems(buildAllKnownExploreItems(exp, loadExploreSyncCache()));
      }
      setActivityEvents(
        recordActivity('note_create', createdNote.id, createdNote.created),
      );
    }
    return { note: createdNote, created: true };
  };

  const updateNoteExploreRefs = (noteId: string, nextIds: string[]) => {
    const cleanIds = [...new Set(nextIds.filter(Boolean))];
    const t = nowIso();
    if (cleanIds.length > 0) {
      const exp = preserveExploreSnapshots(cleanIds, exploreItems);
      setExploreItems(buildAllKnownExploreItems(exp, loadExploreSyncCache()));
    }
    setD((x) => ({
      ...x,
      notes: x.notes.map((n) =>
        n.id === noteId ? { ...n, exploreRefs: cleanIds, updated: t } : n,
      ),
    }));
    setActivityEvents(recordActivity('note_update', noteId, t));
  };

  const pruneExploreRefFromNotes = (itemId: string) => {
    const exp = loadExploreStore();
    setExploreItems(buildAllKnownExploreItems(exp, loadExploreSyncCache()));
    setWeeklyBooks(exp.weeklyBooks);
    setD((x) => {
      const affected = x.notes.some((n) =>
        (n.exploreRefs || []).includes(itemId),
      );
      if (!affected) return x;
      return {
        ...x,
        notes: x.notes.map((n) =>
          (n.exploreRefs || []).includes(itemId)
            ? {
                ...n,
                exploreRefs: (n.exploreRefs || []).filter((id) => id !== itemId),
              }
            : n,
        ),
      };
    });
  };

  const openExploreItem = (itemId: string) => {
    setExploreFocusItemId(itemId);
    setView('explore');
    setCur(null);
    setEd(null);
    setDrawer(false);
  };

  const link = (a: string, b: string) =>
    setD((x) =>
      a === b
        ? x
        : {
            ...x,
            notes: x.notes.map((n) =>
              n.id === a && !n.related.includes(b)
                ? { ...n, related: [...n.related, b] }
                : n.id === b && !n.related.includes(a)
                  ? { ...n, related: [...n.related, a] }
                  : n,
            ),
          },
    );

  const unlink = (a: string, b: string) =>
    setD((x) => ({
      ...x,
      notes: x.notes.map((n) =>
        n.id === a
          ? { ...n, related: n.related.filter((r) => r !== b) }
          : n.id === b
            ? { ...n, related: n.related.filter((r) => r !== a) }
            : n,
      ),
    }));

  const setCats = (c: string[]) => setD((x) => ({ ...x, cats: c }));

  const moveNotes = (from: string, to: string) =>
    setD((x) => ({
      ...x,
      notes: x.notes.map((n) => (n.cat === from ? { ...n, cat: to } : n)),
    }));

  const goCat = (c: string) => {
    setCat(c);
    setQ('');
    setTagsSel([]);
    setFavOnly(false);
    setView('library');
    setCur(null);
    setEd(null);
    setDrawer(false);
  };

  const onSearch = (v: string) => {
    setQ(v);
    if (v && view !== 'library') {
      setView('library');
      setCur(null);
      setEd(null);
      setCat('');
    }
  };

  const note = notes.find((n) => n.id === cur);
  const s = d.settings;
  const allTags = [...new Set(notes.flatMap((n) => n.tags))].sort();

  let body: React.ReactNode;
  if (view === 'edit' && ed) {
    body = (
      <Editor
        key={ed.key}
        note={ed.note}
        cats={cats}
        notes={notes}
        all={allTags}
        exploreItems={exploreItems}
        onCommit={commit}
        onDelete={(id, saved) => (saved ? delNote(id) : backLib())}
        onDone={(id) =>
          dRef.current.notes.some((n) => n.id === id) ? open(id) : backLib()
        }
        onBack={backLib}
        onOpenNote={open}
        onOpenExploreItem={openExploreItem}
        onGoToExplore={() => go('explore')}
      />
    );
  } else if (view === 'note' && note) {
    body = (
      <Detail
        n={note}
        notes={notes}
        exploreItems={exploreItems}
        back={backFromNote}
        backLabel={
          noteBackView === 'connections'
            ? 'Back to connections'
            : 'Back to library'
        }
        edit={edit}
        del={delNote}
        fav={fav}
        open={open}
        setQ={(v) => {
          setTagsSel([v]);
          setQ('');
          setCat('');
          setFavOnly(false);
          setView('library');
          setCur(null);
        }}
        onUpdateExploreRefs={updateNoteExploreRefs}
        onOpenExploreItem={openExploreItem}
        onGoToExplore={() => go('explore')}
      />
    );
  } else if (view === 'library') {
    body = (
      <Library
        notes={notes}
        cats={cats}
        q={q}
        setQ={setQ}
        cat={cat}
        setCat={setCat}
        tagsSel={tagsSel}
        setTagsSel={setTagsSel}
        favOnly={favOnly}
        setFavOnly={setFavOnly}
        sort={sort}
        setSort={setSort}
        layout={s.view || 'grid'}
        setLayout={(v) =>
          setD((x) => ({ ...x, settings: { ...x.settings, view: v } }))
        }
        open={open}
        fav={fav}
        onEdit={edit}
        newNote={newNote}
        title="Library"
        sub="Every note you have written. Search, filter by category, favorites or tags, and sort."
      />
    );
  } else if (view === 'categories') {
    body = (
      <Categories
        notes={notes}
        cats={cats}
        setCats={setCats}
        moveNotes={moveNotes}
        goCat={goCat}
      />
    );
  } else if (view === 'connections') {
    body = (
      <Connections
        notes={notes}
        cats={cats}
        mode={connMode}
        setMode={setConnMode}
        link={link}
        unlink={unlink}
        open={open}
      />
    );
  } else if (view === 'explore') {
    body = (
      <ExplorePage
        notes={notes}
        initialItemId={exploreFocusItemId}
        onClearInitialItem={() => setExploreFocusItemId(null)}
        onAddToLibrary={addExploreItemToLibrary}
        onOpenLibraryNote={open}
        onExploreContentDeleted={pruneExploreRefFromNotes}
        onExploreCatalogChange={() => {
          const exp = loadExploreStore();
          setExploreItems(
            buildAllKnownExploreItems(exp, loadExploreSyncCache()),
          );
          setWeeklyBooks(exp.weeklyBooks);
        }}
        onExploreActivityChange={() => {
          const exp = loadExploreStore();
          setExploreItems(
            buildAllKnownExploreItems(exp, loadExploreSyncCache()),
          );
          setWeeklyBooks(exp.weeklyBooks);
          setActivityEvents(loadActivityLog());
        }}
      />
    );
  } else if (view === 'settings') {
    body = (
      <Settings
        d={d}
        setD={setD}
        reset={() => {
          setD(JSON.parse(JSON.stringify(DEFAULT)) as AtlasData);
          setActivityEvents(clearNoteActivities());
          setSort('updated');
        }}
        clear={() => {
          setD((x) => ({ ...x, notes: [] }));
          setActivityEvents(clearNoteActivities());
        }}
      />
    );
  } else {
    body = (
      <Home
        notes={notes}
        cats={cats}
        s={s}
        exploreItems={exploreItems}
        weeklyBooks={weeklyBooks}
        activityEvents={activityEvents}
        open={open}
        goCat={goCat}
      />
    );
  }

  const active = view === 'note' || view === 'edit' ? 'library' : view;
  const counts: Partial<Record<ViewName, number>> = {
    library: notes.length,
    categories: cats.length,
  };

  return (
    <div className="app">
      <aside className={'side' + (drawer ? ' open' : '')} aria-label="Primary">
        <div className="brand">
          <Compass />
          <b>Atlas</b>
        </div>
        <nav className="nav">
          {NAV.map(([k, l, i]) => (
            <button
              key={k}
              className={active === k ? 'on' : ''}
              aria-current={active === k ? 'page' : undefined}
              onClick={() => go(k)}
            >
              <Ic n={i} />
              {l}
              {counts[k] !== undefined && (
                <span className="ct">{counts[k]}</span>
              )}
            </button>
          ))}
        </nav>
        <small>A personal library of everything worth remembering.</small>
      </aside>
      <div
        className={'scrim' + (drawer ? ' show' : '')}
        onClick={() => setDrawer(false)}
      ></div>
      <div className="main">
        <header className="top">
          <button
            className="ibtn menu"
            aria-label="Open navigation"
            onClick={() => setDrawer(true)}
          >
            <Ic n="menu" s={22} />
          </button>
          <label className="search">
            <Ic n="search" s={16} />
            <input
              type="search"
              placeholder="Search notes, tags and sources"
              aria-label="Search notes"
              value={q}
              onChange={(e) => onSearch(e.target.value)}
            />
          </label>
          {view !== 'explore' && (
            <button className="btn top-new-btn" onClick={newNote}>
              <Ic n="plus" />
              <span>New note</span>
            </button>
          )}
        </header>
        {body}
      </div>
    </div>
  );
}
