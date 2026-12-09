const P = {
  home: 'M3 11l9-8 9 8M5 10v10h14V10',
  lib: 'M4 4v16M9 4v16M14 5l5 15',
  cat: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  con: 'M4 6a2 2 0 104 0 2 2 0 10-4 0M16 18a2 2 0 104 0 2 2 0 10-4 0M7.5 7.5l9 9',
  star: 'M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z',
  heart: 'M12 20.5l-1.35-1.23C5.3 14.4 2.5 11.7 2.5 8.3 2.5 5.4 4.8 3.2 7.7 3.2c1.7 0 3.3.8 4.3 2.1 1-1.3 2.6-2.1 4.3-2.1 2.9 0 5.2 2.2 5.2 5.1 0 3.4-2.8 6.1-8.15 10.97z',
  set: 'M4 7h10M18 7h2M4 17h2M10 17h10M16 5v4M8 15v4',
  search: 'M11 4a7 7 0 100 14 7 7 0 000-14M16 16l4 4',
  plus: 'M12 5v14M5 12h14',
  menu: 'M4 7h16M4 12h16M4 17h16',
  back: 'M15 5l-7 7 7 7',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13',
  x: 'M6 6l12 12M6 18L18 6',
  list: 'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01',
  edit: 'M4 20h4L19 9l-4-4L4 16zM13 7l4 4',
  explore: 'M12 3a9 9 0 100 18 9 9 0 000-18zM15.4 8.6l-1.9 4.9-4.9 1.9 1.9-4.9z',
  bookmark: 'M6 4h12a1 1 0 011 1v16l-7-4-7 4V5a1 1 0 011-1z',
  folder: 'M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2z',
  refresh: 'M20 11a8 8 0 00-14.9-4M4 4v4h4M4 13a8 8 0 0014.9 4M20 20v-4h-4',
} as const;

export type IconName = keyof typeof P;

export function Ic({
  n,
  fill,
  s = 18,
}: {
  n: IconName;
  fill?: boolean;
  s?: number;
}) {
  return (
    <svg
      width={s}
      height={s}
      viewBox="0 0 24 24"
      fill={fill ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={P[n]} />
    </svg>
  );
}

export function Compass() {
  return (
    <svg width="30" height="30" viewBox="0 0 32 32" aria-hidden="true">
      <rect width="32" height="32" rx="9" fill="#294638" />
      <circle
        cx="16"
        cy="16"
        r="9.5"
        fill="none"
        stroke="#F7F8F6"
        strokeOpacity=".8"
        strokeWidth="1.4"
      />
      <path d="M20.5 11.5L17.8 17.8 11.5 20.5 14.2 14.2z" fill="#F7F8F6" />
    </svg>
  );
}
