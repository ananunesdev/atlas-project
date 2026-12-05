import type { ExploreItem, WeeklyBookEntry } from '../explore/types';
import type { Note } from '../types';

export const ACTIVITY_KEY = 'atlas.activity.v1';

export type ActivityKind = 'note_create' | 'note_update' | 'explore_create';

export interface ActivityEvent {
  id: string;
  kind: ActivityKind;
  targetId: string;
  date: string; // local YYYY-MM-DD
  timestamp: string;
}

export interface DayActivity {
  date: string; // YYYY-MM-DD
  label: string;
  total: number;
  noteCreated: number;
  noteUpdated: number;
  exploreCreated: number;
  level: 0 | 1 | 2 | 3 | 4;
  isToday: boolean;
  inRange: boolean;
}

export interface HeatmapMonthLabel {
  label: string;
  weekIndex: number;
}

export interface WeeklyBarDay {
  date: string;
  weekday: string;
  label: string;
  total: number;
  isToday: boolean;
}

export interface ActivitySummary {
  weeks: DayActivity[][];
  monthLabels: HeatmapMonthLabel[];
  last7Days: WeeklyBarDay[];
  totalLast12Months: number;
  activeDaysLast12Months: number;
  totalLast7Days: number;
  maxLast7Days: number;
}

const VALID_KINDS = new Set<ActivityKind>([
  'note_create',
  'note_update',
  'explore_create',
]);

const PT_MONTHS = [
  'jan',
  'fev',
  'mar',
  'abr',
  'mai',
  'jun',
  'jul',
  'ago',
  'set',
  'out',
  'nov',
  'dez',
];

const PT_WEEKDAYS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];

export function dateToLocalKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function toLocalDayKey(raw?: string): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (dateOnly) {
    const y = Number(dateOnly[1]);
    const m = Number(dateOnly[2]);
    const day = Number(dateOnly[3]);
    const check = new Date(y, m - 1, day);
    if (
      check.getFullYear() === y &&
      check.getMonth() === m - 1 &&
      check.getDate() === day
    ) {
      return trimmed;
    }
    return null;
  }
  const d = new Date(trimmed);
  if (Number.isNaN(d.getTime())) return null;
  return dateToLocalKey(d);
}

export function formatDayShort(dayKey: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dayKey);
  if (!m) return dayKey;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const monthName = PT_MONTHS[month - 1] || m[2];
  return `${day} ${monthName} ${year}`;
}

function makeEventId(
  kind: ActivityKind,
  targetId: string,
  date: string,
): string {
  return `${kind}:${targetId}:${date}`;
}

function sanitizeEvent(raw: unknown): ActivityEvent | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const o = raw as Record<string, unknown>;
  if (typeof o.kind !== 'string' || !VALID_KINDS.has(o.kind as ActivityKind)) {
    return null;
  }
  if (typeof o.targetId !== 'string' || !o.targetId.trim()) return null;
  const date = toLocalDayKey(typeof o.date === 'string' ? o.date : '');
  if (!date) return null;
  const kind = o.kind as ActivityKind;
  const targetId = o.targetId.trim();
  const timestamp =
    typeof o.timestamp === 'string' && o.timestamp.trim()
      ? o.timestamp.trim()
      : `${date}T12:00:00.000Z`;

  return {
    id: makeEventId(kind, targetId, date),
    kind,
    targetId,
    date,
    timestamp,
  };
}

export function loadActivityLog(): ActivityEvent[] {
  try {
    const raw = localStorage.getItem(ACTIVITY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    const list = Array.isArray(parsed)
      ? parsed
      : parsed &&
          typeof parsed === 'object' &&
          Array.isArray((parsed as Record<string, unknown>).events)
        ? ((parsed as Record<string, unknown>).events as unknown[])
        : [];
    const seen = new Set<string>();
    const out: ActivityEvent[] = [];
    for (const item of list) {
      const ev = sanitizeEvent(item);
      if (ev && !seen.has(ev.id)) {
        seen.add(ev.id);
        out.push(ev);
      }
    }
    return out;
  } catch {
    return [];
  }
}

export function saveActivityLog(events: ReadonlyArray<ActivityEvent>): boolean {
  try {
    localStorage.setItem(
      ACTIVITY_KEY,
      JSON.stringify({ version: 1, events }),
    );
    return true;
  } catch {
    return false;
  }
}

export function recordActivity(
  kind: ActivityKind,
  targetId: string,
  timestampIso?: string,
): ActivityEvent[] {
  const cleanId = targetId.trim();
  if (!cleanId) return loadActivityLog();
  const ts = timestampIso || new Date().toISOString();
  const date = toLocalDayKey(ts) || dateToLocalKey(new Date());
  const eventId = makeEventId(kind, cleanId, date);
  const current = loadActivityLog();
  if (current.some((e) => e.id === eventId)) {
    return current;
  }
  const next: ActivityEvent[] = [
    ...current,
    { id: eventId, kind, targetId: cleanId, date, timestamp: ts },
  ];
  saveActivityLog(next);
  return next;
}

export function pruneActivityForTarget(
  scope: 'note' | 'explore',
  targetId: string,
): ActivityEvent[] {
  const current = loadActivityLog();
  const next = current.filter((ev) => {
    if (ev.targetId !== targetId) return true;
    if (scope === 'note') {
      return ev.kind !== 'note_create' && ev.kind !== 'note_update';
    }
    return ev.kind !== 'explore_create';
  });
  if (next.length !== current.length) {
    saveActivityLog(next);
  }
  return next;
}

export function clearNoteActivities(): ActivityEvent[] {
  const current = loadActivityLog();
  const next = current.filter((ev) => ev.kind === 'explore_create');
  if (next.length !== current.length) {
    saveActivityLog(next);
  }
  return next;
}

function intensityLevel(count: number): 0 | 1 | 2 | 3 | 4 {
  if (count <= 0) return 0;
  if (count === 1) return 1;
  if (count === 2) return 2;
  if (count <= 4) return 3;
  return 4;
}

export function buildActivitySummary({
  notes,
  exploreItems,
  weeklyBooks = [],
  events = [],
  today = new Date(),
}: {
  notes: ReadonlyArray<Note>;
  exploreItems: ReadonlyArray<ExploreItem>;
  weeklyBooks?: ReadonlyArray<WeeklyBookEntry>;
  events?: ReadonlyArray<ActivityEvent>;
  today?: Date;
}): ActivitySummary {
  const todayLocal = new Date(
    today.getFullYear(),
    today.getMonth(),
    today.getDate(),
  );
  const todayKey = dateToLocalKey(todayLocal);

  const syncedTargetIds = new Set<string>();
  for (const item of exploreItems) {
    if (item.origin === 'synced') {
      syncedTargetIds.add(item.id);
    }
  }
  for (const book of weeklyBooks) {
    if (book.origin === 'synced') {
      syncedTargetIds.add(book.id);
    }
  }

  // Deduplicate all real events by deterministic key `${kind}:${targetId}:${date}`
  const merged = new Map<string, { kind: ActivityKind; date: string }>();

  const addEvent = (kind: ActivityKind, targetId: string, date: string | null) => {
    if (!date || !targetId) return;
    if (date > todayKey) return;
    const key = makeEventId(kind, targetId, date);
    if (!merged.has(key)) {
      merged.set(key, { kind, date });
    }
  };

  for (const ev of events) {
    if (ev.kind === 'explore_create' && syncedTargetIds.has(ev.targetId)) {
      continue;
    }
    addEvent(ev.kind, ev.targetId, toLocalDayKey(ev.date));
  }

  for (const note of notes) {
    const cDay = toLocalDayKey(note.created);
    const uDay = toLocalDayKey(note.updated);
    addEvent('note_create', note.id, cDay);
    if (uDay && uDay !== cDay) {
      addEvent('note_update', note.id, uDay);
    }
  }

  for (const item of exploreItems) {
    if (item.status === 'real' && (item.origin ?? 'manual') === 'manual') {
      addEvent('explore_create', item.id, toLocalDayKey(item.createdAt));
    }
  }

  for (const book of weeklyBooks) {
    if (book.status === 'real' && (book.origin ?? 'manual') === 'manual') {
      addEvent('explore_create', book.id, toLocalDayKey(book.createdAt));
    }
  }

  // Aggregate counts per day
  const countsByDay = new Map<
    string,
    { total: number; noteCreated: number; noteUpdated: number; exploreCreated: number }
  >();

  for (const { kind, date } of merged.values()) {
    let bucket = countsByDay.get(date);
    if (!bucket) {
      bucket = { total: 0, noteCreated: 0, noteUpdated: 0, exploreCreated: 0 };
      countsByDay.set(date, bucket);
    }
    bucket.total += 1;
    if (kind === 'note_create') bucket.noteCreated += 1;
    else if (kind === 'note_update') bucket.noteUpdated += 1;
    else bucket.exploreCreated += 1;
  }

  // 12-month window: start 364 days back, aligned to Sunday of that week
  const windowStart = new Date(
    todayLocal.getFullYear(),
    todayLocal.getMonth(),
    todayLocal.getDate() - 364,
  );
  const windowStartKey = dateToLocalKey(windowStart);
  const gridStart = new Date(
    windowStart.getFullYear(),
    windowStart.getMonth(),
    windowStart.getDate() - windowStart.getDay(),
  );

  const weeks: DayActivity[][] = [];
  const monthLabels: HeatmapMonthLabel[] = [];
  let lastLabeledMonth = -1;
  let totalLast12Months = 0;
  let activeDaysLast12Months = 0;

  let cursor = new Date(gridStart);
  let weekIdx = 0;
  while (cursor <= todayLocal) {
    const week: DayActivity[] = [];
    for (let dow = 0; dow < 7; dow++) {
      const cellDate = new Date(
        cursor.getFullYear(),
        cursor.getMonth(),
        cursor.getDate() + dow,
      );
      const cellKey = dateToLocalKey(cellDate);
      const inRange = cellDate >= windowStart && cellDate <= todayLocal;
      const bucket = inRange ? countsByDay.get(cellKey) : undefined;
      const total = bucket ? bucket.total : 0;

      if (inRange) {
        totalLast12Months += total;
        if (total > 0) activeDaysLast12Months += 1;
      }

      // Label month at the first week containing the 1st of a month (or very first in-range week)
      if (
        inRange &&
        (cellDate.getDate() === 1 || (weekIdx === 0 && dow === windowStart.getDay()))
      ) {
        const m = cellDate.getMonth();
        if (m !== lastLabeledMonth) {
          const prevLabel = monthLabels[monthLabels.length - 1];
          if (!prevLabel || weekIdx - prevLabel.weekIndex >= 3) {
            monthLabels.push({
              label: PT_MONTHS[m],
              weekIndex: weekIdx,
            });
            lastLabeledMonth = m;
          }
        }
      }

      week.push({
        date: cellKey,
        label: formatDayShort(cellKey),
        total,
        noteCreated: bucket ? bucket.noteCreated : 0,
        noteUpdated: bucket ? bucket.noteUpdated : 0,
        exploreCreated: bucket ? bucket.exploreCreated : 0,
        level: intensityLevel(total),
        isToday: cellKey === todayKey,
        inRange,
      });
    }
    weeks.push(week);
    cursor = new Date(
      cursor.getFullYear(),
      cursor.getMonth(),
      cursor.getDate() + 7,
    );
    weekIdx += 1;
  }

  // Last 7 days bar chart data
  const last7Days: WeeklyBarDay[] = [];
  let totalLast7Days = 0;
  let maxLast7Days = 0;
  for (let offset = 6; offset >= 0; offset--) {
    const d = new Date(
      todayLocal.getFullYear(),
      todayLocal.getMonth(),
      todayLocal.getDate() - offset,
    );
    const key = dateToLocalKey(d);
    const total = countsByDay.get(key)?.total || 0;
    totalLast7Days += total;
    if (total > maxLast7Days) maxLast7Days = total;
    last7Days.push({
      date: key,
      weekday: PT_WEEKDAYS[d.getDay()],
      label: formatDayShort(key),
      total,
      isToday: key === todayKey,
    });
  }

  return {
    weeks,
    monthLabels,
    last7Days,
    totalLast12Months,
    activeDaysLast12Months,
    totalLast7Days,
    maxLast7Days,
  };
}
