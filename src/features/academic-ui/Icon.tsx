const strokes = {
  flask: 'M9 3h6M10 3v7l-6 9q-1 2 2 2h12q3 0 2-2l-6-9V3M8 14h8',
  leaf: 'M4 20 16 8M7 17C0 7 12 5 21 3c-1 10-2 19-14 14Z',
  heart:'M12 21 4 13C-3 6 6 0 12 7c6-7 15-1 8 6Z M4 12h5l2-3 2 6 2-3h5',
  globe:'M21.5 12a9.5 9.5 0 1 1-19 0 9.5 9.5 0 1 1 19 0M3 12h18M12 2.5c-6 4-6 15 0 19 6-4 6-15 0-19',
  music:'M9 18V6l11-3v12m-11 3a3 3 0 1 1-6 0 3 3 0 1 1 6 0m11-3a3 3 0 1 1-6 0 3 3 0 1 1 6 0M9 10l11-3',
  palette:'M12 3a9 9 0 1 0 0 18c5 0-1-6 4-6C26 15 21 3 12 3ZM6.8 12h.3m1-4h.3m4-1h.3m3.6 2h.3',
  scale:'M12 3v18m-5 0h10M4 6h16M6 6l-4 9q4 4 8 0L6 6Zm12 0-4 9q4 4 8 0l-4-9ZM2 15h8m4 0h8',
  languages:'M2 6h12M8 3v3m3 0C10 12 6 15 3 17m2-8 6 6m1 6 5-12 5 12m-8-4h6',
  today: 'M3 10 12 3l9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z',
  calendar:
    'M5 5h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V7q0-2 2-2M7 3v4m10-4v4M3 10h18M8 14h1m3 0h1m3 0h1M8 17h1m3 0h1',
  courses: 'M12 6Q8 3 2 5v15q6-2 10 1 4-3 10-1V5q-6-2-10 1v15',
  progress: 'M4 20v-6m7 6V9m7 11V4',
  settings:
    'm10 2-.8 2.5-2.1 1.2-2.6-.5-2 3.5 1.8 2v2.6l-1.8 2 2 3.5 2.6-.5 2.1 1.2L10 22h4l.8-2.5 2.1-1.2 2.6.5 2-3.5-1.8-2v-2.6l1.8-2-2-3.5-2.6.5-2.1-1.2L14 2z M15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0',
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0m-2 5 6 6',
  check: 'm4 12 5 5L20 6',
  checkin: 'M16 5h2q2 0 2 2v13q0 2-2 2H6q-2 0-2-2V7q0-2 2-2h2m0-3h8v5H8zM8 14l3 3 5-6',
  plus: 'M5 12h14M12 5v14',
  close: 'm6 6 12 12M6 18 18 6',
  left: 'm14 6-6 6 6 6',
  right: 'm10 6 6 6-6 6',
  down: 'm6 9 6 6 6-6',
  arrow: 'M4 12h16m-6-6 6 6-6 6',
  spark: 'M10 3C9 10 8 11 2 12c6 1 7 2 8 9 1-7 2-8 8-9-6-1-7-2-8-9Zm9-1v5m-2.5-2.5h5M19 16v5m-2.5-2.5h5',
  clock: 'M21.5 12a9.5 9.5 0 1 1-19 0 9.5 9.5 0 1 1 19 0M12 6.5V12l4 2',
  target: 'M21.5 12a9.5 9.5 0 1 1-19 0 9.5 9.5 0 1 1 19 0M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0M12 12h.01',
  flag: 'M5 22V4c5-4 9 4 15 0v10c-6 4-10-4-15 0',
  upload: 'M3 15v4q0 2 2 2h14q2 0 2-2v-4M12 16V3m-6 6 6-6 6 6',
  file: 'M5 3h10l5 5v13H5zM14 3v6h6M9 13h7m-7 4h4',
  edit: 'm5 15 12-12 4 4-12 12-6 2zM14 6l4 4',
  cap: 'M2 9 12 4l10 5-10 5zM6 11v6q6 5 12 0v-6M22 9v8',
  link: 'M8 10 6 12a5 5 0 1 0 7 7l2-2m1-3 2-2a5 5 0 1 0-7-7L9 7m0 8 6-6',
  play: 'M6 4v16l14-8z',
  bolt: 'M14 2 4 14h7l-1 8 10-13h-7z',
  mic: 'M9 5a3 3 0 0 1 6 0v7a3 3 0 0 1-6 0zM5 11v1a7 7 0 0 0 14 0v-1m-7 8v3',
  send: 'M3 4l18 8-18 8 3-8zM6 12h14',
  book: 'M6 3h13v18H6a2 2 0 0 1 0-4h13M4 19V5a2 2 0 0 1 2-2m3 0v9l2-2 2 2V3',
  code: 'm7 7-5 5 5 5m10-10 5 5-5 5M14 4l-4 16',
  math: 'M18 7V4H5l7 8-7 8h13v-3',
  atom: 'M12 12h.1M3 3C8-2 26 16 21 21S-2 8 3 3Zm18 0C16-2-2 16 3 21S26 8 21 3Z',
  idea: 'M9 18c0-4-4-4-4-9A7 7 0 0 1 19 9c0 5-4 5-4 9Zm1 3h4',
  briefcase: 'M3 7h18v13H3zM9 7V4h6v3M3 11q9 6 18 0M12 13v3',
};
export type IconName = keyof typeof strokes;
export function Icon({ name, size = 18 }: { name: IconName; size?: number }) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={name === 'play' ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={strokes[name]} />
    </svg>
  );
}
