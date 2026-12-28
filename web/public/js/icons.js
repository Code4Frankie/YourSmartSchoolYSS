/** Small line drawings for the menu and the first pages. Words always stand beside them. */
const SHAPES = {
  home: 'M3 11l9-8 9 8M5 9.5V21h14V9.5M10 21v-6h4v6',
  students: 'M12 4L2 9l10 5 10-5-10-5zM6 11.5V17c0 1.5 3 3 6 3s6-1.5 6-3v-5.5M22 9v6',
  teachers: 'M9 11a4 4 0 100-8 4 4 0 000 8zM2 21v-2a5 5 0 015-5h4a5 5 0 015 5v2M16 4h6v7h-5',
  parents: 'M8 11a3.5 3.5 0 100-7 3.5 3.5 0 000 7zM17 12a2.5 2.5 0 100-5 2.5 2.5 0 000 5zM2 20v-1a5 5 0 015-5h2a5 5 0 015 5v1M16 15h1a5 5 0 015 5',
  classes: 'M3 4h18v12H3zM8 21h8M12 16v5M7 8h6M7 12h9',
  subjects: 'M12 6c-2-2-5-2-9-2v14c4 0 7 0 9 2 2-2 5-2 9-2V4c-4 0-7 0-9 2zM12 6v14',
  attendance: 'M4 5h16v16H4zM4 9h16M8 3v4M16 3v4M8.5 15l2.5 2.5 4.5-5',
  results: 'M6 3h9l4 4v14H6zM14 3v5h5M9 13h7M9 17h5',
  fees: 'M3 6h18v12H3zM12 15a3 3 0 100-6 3 3 0 000 6zM6 9v0M18 15v0',
  announcements: 'M3 10v4h4l8 5V5l-8 5zM18 9a4 4 0 010 6',
  years: 'M4 5h16v16H4zM4 10h16M8 3v4M16 3v4M8 14h2M14 14h2M8 17.5h2',
  data: 'M12 3v11M8 10l4 4 4-4M4 16v5h16v-5',
  alerts: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6zM12 8v5M12 16v.5',
  audit: 'M8 6h12M8 12h12M8 18h12M4 6v0M4 12v0M4 18v0',
  schools: 'M3 21h18M5 21V10l7-5 7 5v11M10 21v-5h4v5M12 5V2h4M9 12v0M15 12v0',
  join: 'M3 21h11M5 21V10l6-5 6 5v1M9 21v-5h3v5M18 14v7M14.5 17.5h7',
  chat: 'M21 11.5a8.5 8.5 0 01-12.6 7.4L3 21l2.1-5.2A8.5 8.5 0 1121 11.5zM8.5 11.5v0M12.5 11.5v0M16.5 11.5v0',
  eye: 'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12zM12 15a3 3 0 100-6 3 3 0 000 6z',
  hide: 'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12zM12 15a3 3 0 100-6 3 3 0 000 6zM4 20L20 4',
  lock: 'M5 11h14v10H5zM8 11V7a4 4 0 018 0v4M12 15v2',
  account: 'M12 12a4 4 0 100-8 4 4 0 000 8zM4 21a8 8 0 0116 0',
};

const SVG = 'http://www.w3.org/2000/svg';
export function icon(name) {
  const svg = document.createElementNS(SVG, 'svg');
  for (const [key, value] of [['viewBox', '0 0 24 24'], ['class', 'icon'], ['aria-hidden', 'true'], ['focusable', 'false']]) svg.setAttribute(key, value);
  const path = document.createElementNS(SVG, 'path');
  path.setAttribute('d', SHAPES[name]);
  svg.append(path);
  return svg;
}
