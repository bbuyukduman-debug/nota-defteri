// Yazdırma / PDF: notayı A4 sayfa genişliğine göre ölçü ölçü yeniden dizer (satırlar ekrandan uzun olabildiği için).
// Tarayıcının yazdırma penceresinden "PDF olarak kaydet" seçilir; tamamen çevrimdışı.

import { renderSheet, zonesFor, SYS_H, CLEF_END } from './render.js';

const PAGE_W_MM = 180;   // A4 (210 mm) − 2 × 15 mm kenar
export const SPACE_MM = 1.75; // porte aralığı (porte yüksekliği 7 mm)
const W = Math.floor(PAGE_W_MM / SPACE_MM); // satır genişliği (aralık)
const MARKS = new Set(['slur', 'volta']);

/** Bir satırın notalarını ölçülere böl (ölçü çizgisi ölçünün sonundadır) */
function measuresOf(doc, si) {
  const z = zonesFor(doc, si);
  const syms = doc.symbols
    .filter(s => s.staff === si && s.type !== 'keysig' && !(s.type === 'timesig' && si === 0 && s.x < z.musicStart))
    .sort((a, b) => a.x - b.x);
  const out = [];
  let cur = { syms: [], start: z.musicStart };
  for (const s of syms) {
    cur.syms.push(s);
    if (s.type === 'bar') {
      cur.end = s.x + 0.6;
      out.push(cur);
      cur = { syms: [], start: s.x + 0.6 };
    }
  }
  if (cur.syms.some(s => !MARKS.has(s.type))) {
    cur.end = Math.max(...cur.syms.map(s => s.x)) + 2;
    out.push(cur);
  }
  return out;
}

/** Sayfaya sığmayan (ölçü çizgisiz) uzun parçaları nota sınırlarından böl */
function splitWide(m, maxW) {
  if (m.end - m.start <= maxW) return [m];
  const parts = [];
  let part = { syms: [], start: m.start };
  for (const s of m.syms) {
    if (s.x - part.start > maxW - 1.5 && part.syms.length) {
      part.end = s.x - 1.2;
      parts.push(part);
      part = { syms: [], start: s.x - 1.2 };
    }
    part.syms.push(s);
  }
  part.end = m.end;
  parts.push(part);
  return parts;
}

/** Yazdırma belgesi: her satır sayfa genişliğinde */
export function buildPrintDoc(doc) {
  const out = { ...doc, staves: [], symbols: [] };
  let nextId = 1;
  const id = () => 'p' + (nextId++);
  const idMap = new Map();
  let line = -1, cursor = 0, lineEnd = W - 1;

  const startLine = (si) => {
    line++;
    out.staves.push({ clef: (doc.staves[si] || {}).clef || 'treble' });
    const own = doc.symbols.find(s => s.type === 'keysig' && s.staff === si);
    // yeni satır: orijinal satırın kendi donanımı varsa onu taşı (yoksa üstten miras kalır)
    if (own && !out.symbols.some(s => s.type === 'keysig' && s.srcStaff === si)) {
      out.symbols.push({ id: id(), type: 'keysig', staff: line, x: CLEF_END + 0.4, accs: own.accs.map(a => ({ ...a })), srcStaff: si });
    }
    if (line === 0) {
      const ts = doc.symbols.find(s => s.type === 'timesig' && s.staff === 0 && s.x < zonesFor(doc, 0).musicStart);
      if (ts) out.symbols.push({ ...ts, id: id(), staff: 0, x: 1 });
    }
    cursor = zonesFor(out, line).musicStart + 0.8;
  };

  doc.staves.forEach((st, si) => {
    const ownKey = doc.symbols.some(s => s.type === 'keysig' && s.staff === si);
    const clefChange = line >= 0 && out.staves[line].clef !== (st.clef || 'treble');
    // donanım ya da anahtar değişen satır yeni yazdırma satırında başlar
    if (line < 0 || (ownKey && si > 0) || clefChange) startLine(si);
    const maxW = W - zonesFor(out, line).musicStart - 1.5;
    for (const m0 of measuresOf(doc, si)) {
      for (const m of splitWide(m0, maxW)) {
        const w = m.end - m.start;
        if (cursor + w > lineEnd && cursor > zonesFor(out, line).musicStart + 1) startLine(si);
        const dx = cursor - m.start;
        for (const s of m.syms) {
          const c = JSON.parse(JSON.stringify(s));
          delete c.ink;
          c.id = id();
          idMap.set(s.id, c.id);
          c.staff = line;
          c.x = s.x + dx;
          if (c.endX != null) c.endX = s.endX <= m.end + 0.01 ? s.endX + dx : null;
          out.symbols.push(c);
        }
        cursor += w;
      }
    }
  });
  if (line < 0) startLine(0);
  // legato yayları ve kirişler yeni kimliklerle
  for (const s of out.symbols) {
    if (s.type === 'slur') { s.from = idMap.get(s.from); s.to = idMap.get(s.to); }
  }
  out.symbols = out.symbols.filter(s => s.type !== 'slur' || (s.from && s.to));
  return out;
}

/** Yazdırma görünümünü hazırla (#print) ve yazdırma penceresini aç */
export function printDoc(doc, container) {
  const pdoc = buildPrintDoc(doc);
  const res = renderSheet(pdoc, W, { showInk: false });
  const h = (SYS_H * SPACE_MM).toFixed(2);
  let html = `<h1 class="printtitle">${escapeHtml(doc.title || 'Adsız')}</h1>`;
  pdoc.staves.forEach((_, i) => {
    html += `<svg class="printsvg printline" xmlns="http://www.w3.org/2000/svg" viewBox="0 ${i * SYS_H} ${W} ${SYS_H}" width="${PAGE_W_MM}mm" height="${h}mm">${res.staffSvgs[i]}${res.staffHeads[i]}</svg>`;
  });
  container.innerHTML = html;
  return pdoc;
}

function escapeHtml(s) { return String(s).replace(/[<>&"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c])); }
