import type { AtlasData, EditorState, Note, ParsedRoute, SourceRef, SourceType, ViewName } from './types';

export const KEY = 'atlas.v1';
export const NAVK = 'atlas.nav';

export const DEFAULT_CATS: string[] = [
  'Art & Culture',
  'History & Society',
  'Psychology',
  'Philosophy',
  'Technology',
  'Languages',
  'Sciences',
  'General Knowledge',
];

interface RawSampleNote {
  id: string;
  title: string;
  desc: string;
  cat: string;
  tags: string[];
  content: string;
  reflection: string;
  sources?: string;
  refs?: SourceRef[];
  related: string[];
  created: string;
  updated: string;
  fav: boolean;
  exploreRefs?: unknown;
}

const SAMPLE: RawSampleNote[] = [
  {
    id: 'n1',
    title: 'Wabi-sabi and the beauty of impermanence',
    desc: 'A Japanese aesthetic that finds value in what is modest, worn and unfinished.',
    cat: 'Art & Culture',
    tags: ['aesthetics', 'japan', 'design'],
    content:
      'Wabi-sabi grew out of Zen Buddhism and the tea ceremony. Wabi points to a quiet, rustic simplicity; sabi to the beauty that arrives with age and weathering.\n\nA cracked bowl is not hidden but honoured. The practice of kintsugi, mending ceramics with gold lacquer, makes the repair part of the object\'s story.',
    reflection:
      'I keep chasing polish in my own work. Perhaps the rough draft deserves more patience than I give it.',
    sources:
      'Leonard Koren, Wabi-Sabi for Artists, Designers, Poets & Philosophers\nOkakura Kakuzo, The Book of Tea',
    related: ['n4'],
    created: '2026-09-14T10:00:00',
    updated: '2026-11-20T18:30:00',
    fav: true,
  },
  {
    id: 'n2',
    title: 'The printing press and the reorganisation of attention',
    desc: 'How movable type changed who could read, argue and remember.',
    cat: 'History & Society',
    tags: ['history', 'media', 'europe'],
    content:
      'Around 1450 Johannes Gutenberg combined a hand mould, oil-based ink and a screw press adapted from wine making. Books that took months to copy could now be produced in days.\n\nWithin a few decades pamphlets circulated across Europe. Ideas, including Luther\'s, moved faster than authorities could respond.',
    reflection:
      'Every new medium seems to arrive with a panic about attention. It is useful to ask what each one actually rewired.',
    sources: 'Elizabeth Eisenstein, The Printing Press as an Agent of Change',
    related: ['n5'],
    created: '2026-10-02T09:15:00',
    updated: '2026-11-02T08:00:00',
    fav: false,
  },
  {
    id: 'n3',
    title: 'Spaced repetition and the forgetting curve',
    desc: 'Memory fades predictably, and review at widening intervals counters it.',
    cat: 'Psychology',
    tags: ['memory', 'learning'],
    content:
      'Hermann Ebbinghaus measured his own memory in the 1880s and found that retention drops steeply within hours, then levels off. Each successful recall flattens the curve.\n\nReviewing just before forgetting is the efficient moment: one day, three days, a week, a month.',
    reflection:
      'Notes I never revisit are only storage. This library should bring things back to me.',
    sources: 'Ebbinghaus, Memory: A Contribution to Experimental Psychology (1885)',
    related: ['n8'],
    created: '2026-10-18T20:00:00',
    updated: '2026-11-28T21:10:00',
    fav: true,
  },
  {
    id: 'n4',
    title: 'The Stoic dichotomy of control',
    desc: 'Separate what is up to you from what is not, and spend effort on the first.',
    cat: 'Philosophy',
    tags: ['stoicism', 'ethics', 'practice'],
    content:
      'Epictetus opens the Enchiridion by dividing the world: some things are up to us, such as judgement and intention, and some are not, such as reputation, health and other people.\n\nPeace comes from aiming effort at the former and accepting the latter.',
    reflection:
      'Useful in traffic and in deadlines. Harder when the outcome is something I care about deeply.',
    sources: 'Epictetus, Enchiridion\nMarcus Aurelius, Meditations',
    related: ['n1'],
    created: '2026-08-30T07:45:00',
    updated: '2026-10-11T07:45:00',
    fav: false,
  },
  {
    id: 'n5',
    title: 'The Memex: Vannevar Bush\'s linked library',
    desc: 'A 1945 essay imagined a desk that stores books and joins them by trails of association.',
    cat: 'Technology',
    tags: ['history', 'knowledge', 'hypertext'],
    content:
      'In "As We May Think", Bush described the memex, a mechanised desk holding a person\'s books, records and letters. Its key feature was the associative trail: two items could be joined and later retraced.\n\nHe argued the mind works by association, not by alphabetical index, so tools should too.',
    reflection:
      'This is nearly the brief for Atlas. The connections matter as much as the notes.',
    sources: 'Vannevar Bush, As We May Think, The Atlantic (July 1945)',
    related: ['n2', 'n8'],
    created: '2026-11-05T11:20:00',
    updated: '2026-11-30T09:00:00',
    fav: true,
  },
  {
    id: 'n6',
    title: 'Portuguese false friends worth remembering',
    desc: 'Words that look like English but mean something else entirely.',
    cat: 'Languages',
    tags: ['portuguese', 'vocabulary'],
    content:
      'Pretender means to intend, not to pretend. Exquisito in Spanish and esquisito in Portuguese mean odd, not exquisite. Atualmente means currently, not actually.\n\nParente is a relative, not a parent. Pasta can mean a folder or a briefcase.',
    reflection:
      'Group them by sentence, not by list. I remember an embarrassing mistake far better than a table.',
    sources: 'Personal notes from conversation classes',
    related: [],
    created: '2026-11-12T16:00:00',
    updated: '2026-11-12T16:00:00',
    fav: false,
  },
  {
    id: 'n7',
    title: 'Why the sky is blue',
    desc: 'Rayleigh scattering sends short wavelengths across the whole sky.',
    cat: 'Sciences',
    tags: ['physics', 'light'],
    content:
      'Air molecules scatter sunlight, and scattering strength rises steeply as wavelength shortens. Blue light is scattered far more than red, so it reaches your eyes from every direction.\n\nViolet scatters even more, but the sun emits less of it and our eyes are less sensitive to it. At sunset the long path through air removes the blue and leaves red.',
    reflection:
      'A good example of an obvious question whose honest answer takes three ideas.',
    sources: 'Lord Rayleigh, On the Light from the Sky (1871)',
    related: [],
    created: '2026-09-03T13:30:00',
    updated: '2026-09-03T13:30:00',
    fav: false,
  },
  {
    id: 'n8',
    title: 'Zettelkasten: Luhmann\'s slip-box',
    desc: 'A note system built from small, linked cards that talks back to its owner.',
    cat: 'General Knowledge',
    tags: ['method', 'knowledge', 'learning'],
    content:
      'Sociologist Niklas Luhmann kept about 90,000 index cards, each holding one idea and a numbered address. New cards were placed beside related ones and cross-referenced.\n\nHe wrote some seventy books and hundreds of articles, crediting the box as a conversation partner.',
    reflection:
      'One idea per note, in my own words. The links do the thinking afterwards.',
    sources: 'Sönke Ahrens, How to Take Smart Notes',
    related: ['n3', 'n5'],
    created: '2026-11-22T19:00:00',
    updated: '2026-12-01T22:00:00',
    fav: false,
  },
];

const REFT = (n: string): SourceType =>
  /Personal|conversation/i.test(n)
    ? 'Other'
    : /Atlantic/.test(n)
      ? 'Article'
      : /\(1[89]\d\d\)/.test(n)
        ? 'Paper'
        : 'Book';

const mig = (n: RawSampleNote): Note => {
  const rawExploreRefs = Array.isArray(n.exploreRefs) ? n.exploreRefs : [];
  const exploreRefs = [
    ...new Set(
      rawExploreRefs
        .filter((x): x is string => typeof x === 'string' && Boolean(x.trim()))
        .map((x) => x.trim()),
    ),
  ];
  const o: RawSampleNote = {
    ...n,
    tags: n.tags || [],
    related: n.related || [],
    exploreRefs,
    desc: n.desc || '',
    content: n.content || '',
    reflection: n.reflection || '',
  };
  if (!Array.isArray(o.refs)) {
    o.refs = String(o.sources || '')
      .split('\n')
      .map((x) => x.trim())
      .filter(Boolean)
      .map((x, i) => ({ id: 'r' + i, name: x, url: '', type: REFT(x) }));
  }
  delete o.sources;
  return o as Note;
};

export const DEFAULT: AtlasData = {
  notes: SAMPLE.map(mig),
  cats: DEFAULT_CATS,
  settings: { name: '', sort: 'updated', view: 'grid' },
};

export const fixRel = (ns: Note[]): Note[] => {
  const ids = new Set(ns.map((n) => n.id));
  const m: Record<string, Set<string>> = {};
  ns.forEach((n) => {
    m[n.id] = new Set();
  });
  ns.forEach((n) =>
    n.related.forEach((r) => {
      if (r !== n.id && ids.has(r)) {
        m[n.id].add(r);
        m[r].add(n.id);
      }
    }),
  );
  return ns.map((n) => ({ ...n, related: [...m[n.id]] }));
};

export const load = (): AtlasData => {
  let r: string | null = null;
  try {
    r = localStorage.getItem(KEY);
    if (r) {
      const d = JSON.parse(r);
      if (d && Array.isArray(d.notes)) {
        return {
          ...DEFAULT,
          ...d,
          notes: fixRel(d.notes.map(mig)),
          cats: Array.isArray(d.cats) && d.cats.length ? d.cats : DEFAULT_CATS,
          settings: { ...DEFAULT.settings, ...d.settings },
        };
      }
    }
  } catch {
    try {
      if (r) localStorage.setItem(KEY + '.corrupt', r);
    } catch {
      // ignore storage quota errors on backup
    }
  }
  return JSON.parse(JSON.stringify(DEFAULT)) as AtlasData;
};

export const save = (d: AtlasData): boolean => {
  try {
    localStorage.setItem(KEY, JSON.stringify(d));
    return true;
  } catch {
    return false;
  }
};

export const fmt = (s: string): string =>
  new Date(s).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });

export const nowIso = (): string => new Date().toISOString();

export const TYPES: SourceType[] = [
  'Book',
  'Article',
  'Website',
  'Paper',
  'Video',
  'Podcast',
  'Course',
  'Other',
];

export const uid = (): string =>
  'x' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

export const safeUrl = (u?: string): string => {
  let s = (u || '').trim();
  if (!s) return '';
  if (!/^https?:\/\//i.test(s)) s = 'https://' + s;
  try {
    const x = new URL(s);
    return /^https?:$/.test(x.protocol) ? x.href : '';
  } catch {
    return '';
  }
};

export const host = (u: string): string => {
  try {
    return new URL(u).hostname.replace(/^www\./, '');
  } catch {
    return u;
  }
};

export const norm = (s?: string): string =>
  (s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

export const prev = (n: Note): string => {
  const c = (n.content || '').replace(/\s+/g, ' ').trim();
  return c ? (c.length > 170 ? c.slice(0, 170).trimEnd() + '…' : c) : n.desc || '';
};

/* ---------- Navigation persistence (URL hash + last location) ---------- */
export const HV: Partial<Record<ViewName, string>> = {
  home: 'home',
  library: 'library',
  categories: 'categories',
  connections: 'connections',
  explore: 'explore',
  settings: 'prefs',
};

export const VH: Record<string, ViewName> = Object.fromEntries(
  Object.entries(HV).map(([a, b]) => [b as string, a as ViewName]),
);

export const parseRoute = (raw: string | null, notes: Note[]): ParsedRoute | null => {
  const h = String(raw || '').replace(/^#/, '');
  if (h === 'favorites') return { view: 'library' };
  if (Object.prototype.hasOwnProperty.call(VH, h)) return { view: VH[h] };
  if (h === 'new') return { view: 'edit', id: null };
  const m = /^(note|edit)-([A-Za-z0-9]+)$/.exec(h);
  if (m && notes.some((n) => n.id === m[2])) {
    return { view: m[1] as 'note' | 'edit', id: m[2] };
  }
  return null;
};

export const readNav = (): string | null => {
  try {
    return localStorage.getItem(NAVK);
  } catch {
    return null;
  }
};

export const routeHash = (view: ViewName, cur: string | null, ed: EditorState | null): string =>
  view === 'note' && cur
    ? 'note-' + cur
    : view === 'edit' && ed
      ? ed.note
        ? 'edit-' + ed.note.id
        : 'new'
      : HV[view] || 'home';
