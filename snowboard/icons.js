const paths={
  morning:'<path d="M2 17h20M4 20h16M6 17a6 6 0 1 1 12 0M12 3v4M3 9l2.4 2.4M21 9l-2.4 2.4"/>',
  bulb:'<path d="M9 18h6m-5 3h4M9 15c0-3-4-3-4-7a7 6 0 0 1 14 0c0 4-4 4-4 7z"/>',
  compass:'<path fill="currentColor" d="M12 2 4.5 21 12 17l7.5 4Z"/>',
  signpost:'<path d="M12 2v3M5 5h14l3 3-3 3H5zM12 11v3m7 0H5l-3 3 3 3h14zM12 20v2"/>',
  explore:'<circle cx="12" cy="12" r="9.4"/><path d="m16.5 7.5-2.8 6.2-6.2 2.8 2.8-6.2z"/>',
  route:'<circle cx="6" cy="6" r="2.6"/><circle cx="18" cy="18" r="2.6"/><path d="M8.6 6h8.2a3 3 0 1 1 0 6H7.2a3 3 0 0 0 0 6h8.2"/>',
  ride:'<circle cx="15" cy="4.3" r="1.9" fill="currentColor"/><path d="m4 8.5 5.3-1.6 4.3 1.4 3.2 3.5 4.2-.3M13 8l-4.9 5.1 5.6 2.6-1.2 3.5M8.1 13.1l-2.7 4.3M2.3 16.9q.3 1.5 2.1 1.7l12.9 2.5q2.5.4 3.3-.9"/>',
  book:'<path d="M12 6q-4.5-3.1-9.5-1.2v14Q7.5 17 12 20q4.5-3 9.5-1.2v-14Q16.5 3 12 6v14"/>',
  guide:'<circle cx="12" cy="12" r="9.5"/><path d="M12 11v5m0-9v.3"/>',
  close:'<path d="m6 6 12 12M6 18 18 6"/>',
  search:'<circle cx="10.5" cy="10.5" r="7"/><path d="m16 16 5 5"/>',
  down:'<path d="m5 9 7 7 7-7"/>',
  left:'<path d="m15 5-7 7 7 7"/>',
  right:'<path d="m9 5 7 7-7 7"/>',
  next:'<path d="M4 12h16m-7-7 7 7-7 7"/>',
  plus:'<path d="M5 12h14M12 5v14"/>',
  minus:'<path d="M5 12h14"/>',
  map:'<path d="m2 5 6-2 8 3 6-2v15l-6 2-8-3-6 2zM8 3v15m8-12v15"/>',
  globe:'<circle cx="12" cy="12" r="9.5"/><path d="M2.5 12h19M12 2.5c-6 5-6 14 0 19 6-5 6-14 0-19Z"/>',
  pin:'<path d="M19.5 10c0 5.5-7.5 12-7.5 12S4.5 15.5 4.5 10a7.5 7.5 0 1 1 15 0Z"/><circle cx="12" cy="10" r="2.5"/>',
  mountain:'<path d="m2 19 8-15 4 7 2.5-4L23 19H2Zm5-9 3.5 2 2-2m1.5 1-2.5 4.5"/>',
  lift:'<path d="m2 6 20-4M12 4v5m-6 6h12m-6-6v6"/><rect x="4" y="9" width="16" height="12" rx="4"/>',
  swap:'<path d="M8 4v16m-4-4 4 4 4-4m4 4V4m-4 4 4-4 4 4"/>',
  eye:'<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  play:'<path d="M6 3.5v17L20 12z" fill="currentColor" stroke="none"/>',
  pause:'<path d="M8 5v14m8-14v14" stroke-width="4"/>',
  fly:'<path d="M3 11 21 3l-8 18-2-8zM11 13 21 3"/>',
  check:'<path d="m4 12 5 5L20 6"/>',
  reset:'<path d="M3.3 10a9 9 0 1 1 1.1 7M3.3 4v6H9"/>',
  start:'<path d="M6 22V3q3-2.3 7 0t7 0v10q-3 2-7 0t-7 0"/>',
  clock:'<circle cx="12" cy="12" r="9.5"/><path d="M12 6.5V12l4 2.5"/>',
  walk:'<circle cx="13" cy="4" r="1.7"/><path d="m6 13 1-4 5-2 3 4 4 1m-7-5-2 7 5 3 1 5m-6-8-3 8"/>',
  tilt:'<rect x="6" y="3" width="12" height="18" rx="3" transform="rotate(22 12 12)"/><path d="m9 17 2 .8M3 6q.4-3 3-4m15 16q-.3 2.7-3 4"/>',
  camera:'<rect x="2" y="6" width="20" height="15" rx="3"/><circle cx="12" cy="13" r="4"/><path d="m7 6 2-3h6l2 3"/>',
  expand:'<path d="M4 10V4h6m4 0h6v6m0 4v6h-6m-4 0H4v-6"/>',
  layers:'<path d="m12 3 10 5-10 5L2 8zm-10 9 10 5 10-5M2 16l10 5 10-5"/>',
  label:'<path d="M5 8V5h14v3M12 5v14m-4 0h8"/>',
  home:'<path d="m2 11 10-8 10 8M5 9v12h14V9M10 21v-7h4v7"/>',
  info:'<circle cx="12" cy="12" r="9.5"/><path d="M12 11v5m0-9v.3"/>',
};
export function icon(name,size=20) {
  return `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round">${paths[name]||''}</svg>`;
}
export const crest=`<svg aria-hidden="true" viewBox="0 0 57 40" width="50" height="38" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M2 34 21 5l8 13 6-9 20 25H2Z"/><path d="m14 16 7 5 5-8M19 34l10-16 8 12m-1-12 5 6"/><circle cx="45" cy="6" r="4.4" fill="var(--wada-sienna)" stroke="none"/></svg>`;
export const escape=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const fmt=n=>Math.round(n).toLocaleString('en-GB');
export const metres=n=>fmt(n)+' m';
export const lengthText=n=>n>=1000?(n/1000).toFixed(n<10000?2:1)+' km':metres(n);
export const timeText=s=>Math.floor(s/60)+':'+String(Math.floor(s%60)).padStart(2,'0');
