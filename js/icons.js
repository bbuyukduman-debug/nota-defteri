// Arayüz simgeleri: tek çizgi kalınlığında, 24×24, internetsiz (satır içi SVG). Renk yazı renginden gelir.
// Kullanım: icon('pen') → '<svg …>' ; HTML'de <i data-icon="pen"></i> öğeleri fillIcons() ile doldurulur.
const P = {
  defter: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 3v18M12.5 8h3M12.5 11.5h3"/>',
  pen: '<path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16z"/><path d="M13.5 6.5l4 4"/>',
  eraser: '<path d="M19 20H9l-4.6-4.6a1.6 1.6 0 0 1 0-2.2l9-9a1.6 1.6 0 0 1 2.2 0l4.4 4.4a1.6 1.6 0 0 1 0 2.2L12.5 20"/><path d="M17.5 13.5L10.5 6.5"/>',
  select: '<path d="M6 3.5l12 8.2-5.4 1.3 3 6-2.6 1.3-3-6L6 18.2z"/>',
  text: '<path d="M3 7.5V5h10v2.5M8 5v14M6 19h4M14.5 13v-1.5h7V13M18 11.5V19M16.5 19h3"/>',
  marks: '<path d="M3 8l8 3.5-8 3.5"/><path d="M13.5 20c1.2-5 2.2-10 5.5-13.5"/><path d="M14.5 12.5h5"/>',
  voice2: '<path d="M9 3.5v10"/><ellipse cx="6.8" cy="14.2" rx="2.6" ry="1.9" transform="rotate(-20 6.8 14.2)"/><path d="M15 10.5v10"/><ellipse cx="17.2" cy="9.8" rx="2.6" ry="1.9" transform="rotate(-20 17.2 9.8)"/>',
  grace: '<path d="M15 4v11.5"/><ellipse cx="12" cy="16.5" rx="3.2" ry="2.3" transform="rotate(-20 12 16.5)"/><path d="M15 4c2.2.8 4 2.5 3.4 5.2"/><path d="M8.5 12.5l9-5"/>',
  teach: '<path d="M11 3.5l1.8 5 5 1.8-5 1.8-1.8 5-1.8-5-5-1.8 5-1.8z"/><path d="M18.5 14.5l.8 2.1 2.1.8-2.1.8-.8 2.1-.8-2.1-2.1-.8 2.1-.8z"/>',
  undo: '<path d="M9 14L4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>',
  redo: '<path d="M15 14l5-5-5-5"/><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13"/>',
  play: '<path d="M7.5 4.5v15l12-7.5z"/>',
  stop: '<rect x="6" y="6" width="12" height="12" rx="2"/>',
  dots: '<circle cx="12" cy="5" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="12" cy="19" r="1.3"/>',
  lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7.5a4 4 0 0 1 8 0V11"/>',
  unlock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7.5a4 4 0 0 1 7.6-1.8"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/>',
  moon: '<path d="M12 3.5a6.5 6.5 0 0 0 8.5 8.5A8.5 8.5 0 1 1 12 3.5z"/>',
  maximize: '<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/>',
  minimize: '<path d="M9 4v5H4M20 9h-5V4M15 20v-5h5M4 15h5v5"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  trash: '<path d="M4 7h16"/><path d="M9 7V4.8c0-.4.4-.8.8-.8h4.4c.4 0 .8.4.8.8V7"/><path d="M6 7l1 12.2c.1.5.5.8 1 .8h8c.5 0 .9-.3 1-.8L18 7"/><path d="M10 11v5M14 11v5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  import: '<path d="M12 3v12M7.5 10.5L12 15l4.5-4.5"/><path d="M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4"/>',
  export: '<path d="M12 15V3M7.5 7.5L12 3l4.5 4.5"/><path d="M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4"/>',
  file: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/>',
  pdf: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h4"/>',
  layout: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 7.5h8M8 11h5M8 14.5h8"/><path d="M15 9.5l1.5 1.5-1.5 1.5"/>',
  paper: '<path d="M8 4h9.5a2 2 0 0 1 2 2v12.5a1.5 1.5 0 0 1-1.5 1.5H8"/><path d="M8 4a2 2 0 0 0-2 2v12.5A1.5 1.5 0 0 0 7.5 20H8M6 7.5H4.5V6a1.5 1.5 0 0 1 1.5-1.5"/><path d="M10.5 9h6M10.5 12.5h6M10.5 16h4"/>',
  print: '<path d="M7 9V3h10v6"/><rect x="3.5" y="9" width="17" height="8" rx="2"/><path d="M7 14h10v7H7z"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/>',
  settings: '<path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 .9-1 1.6v.6M12 17v.5"/>',
  wand: '<path d="M4 20L15 9M13 7l4 4"/><path d="M18 3v3M16.5 4.5h3M20 9v2M19 10h2"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>',
  chevron: '<path d="M9 6l6 6-6 6"/>',
  flask: '<path d="M9.5 3h5M10 3v6L4.8 18a2 2 0 0 0 1.7 3h11a2 2 0 0 0 1.7-3L14 9V3"/><path d="M7.5 15h9"/>',
};
export const ICON_NAMES = Object.keys(P);
export function icon(name, cls = '') {
  const p = P[name];
  if (!p) return '';
  return `<svg class="ico${cls ? ' ' + cls : ''}" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
}
/** <i data-icon="ad"> öğelerini doldurur (ad değişirse yeniden çizer) */
export function fillIcons(root = document) {
  for (const el of root.querySelectorAll('[data-icon]')) {
    if (el.dataset.drawn === el.dataset.icon) continue;
    el.innerHTML = icon(el.dataset.icon);
    el.dataset.drawn = el.dataset.icon;
  }
}
/** Düğmenin simgesini ve yazısını değiştirir: <button><i data-icon></i><span></span></button> */
export function setButton(btn, name, label) {
  if (!btn) return;
  let i = btn.querySelector('[data-icon]'), sp = btn.querySelector('span');
  if (!i) { i = document.createElement('i'); btn.prepend(i); }
  i.dataset.icon = name; i.innerHTML = icon(name); i.dataset.drawn = name;
  if (label != null) { if (!sp) { sp = document.createElement('span'); btn.append(sp); } sp.textContent = label; }
}
