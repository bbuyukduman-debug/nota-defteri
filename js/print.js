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

// ---------- düzenli aralık: notalar süreye göre, satırlar iki yana yaslı ----------
const BEATS = { w: 4, h: 2, q: 1, '8': 0.5, '16': 0.25, '32': 0.125 };
const beatsOf = s => (BEATS[s.dur] || 1) * (s.dots === 2 ? 1.75 : s.dots === 1 ? 1.5 : 1) * (s.tuplet ? 2 / 3 : 1);

/**
 * Bir ölçünün sembollerini süreye göre yeniden aralıkla (el yazısındaki konumlar değil).
 * Döndürür: { items: [{ sym, x }], width } — x ölçü başından itibaren.
 */
function spaceMeasure(m) {
  const syms = m.syms.filter(s => !MARKS.has(s.type)).sort((a, b) => a.x - b.x);
  const items = [];
  let cursor = 0.6, prevNote = null;
  for (const s of syms) {
    if (s.type === 'note' && prevNote && Math.abs(s.x - prevNote.sym.x) < 0.8) {
      items.push({ sym: s, x: prevNote.x }); // akorun diğer simgesi: aynı sütun
      continue;
    }
    if (s.type === 'note' || s.type === 'rest') {
      const pre = (s.heads && s.heads.some(h => h.acc) ? 1.3 : 0) + (s.graces ? s.graces.length * 1.35 + 0.3 : 0);
      const lyric = s.lyric && s.lyric.text ? [...s.lyric.text].length * 0.75 + 0.9 : 0;
      const adv = Math.max(2.2 + 1.7 * Math.sqrt(beatsOf(s)), lyric);
      cursor += pre;
      const it = { sym: s, x: cursor };
      items.push(it);
      if (s.type === 'note') prevNote = it; else prevNote = null;
      cursor += adv;
    } else if (s.type === 'timesig') {
      items.push({ sym: s, x: cursor + 1.0 });
      cursor += 2.8;
      prevNote = null;
    } else if (s.type === 'bar') {
      cursor += 0.2;
      items.push({ sym: s, x: cursor });
      cursor += s.kind === 'repStart' || s.kind === 'repBoth' ? 1.6 : 0.8;
      prevNote = null;
    } else items.push({ sym: s, x: cursor });
  }
  // işaretler (yay, son parantezi) ölçünün başına göre
  for (const s of m.syms.filter(s => MARKS.has(s.type))) items.push({ sym: s, x: 0.3, mark: true });
  return { items, width: cursor };
}

/** Çok uzun (ölçü çizgisiz) bölümü sayfaya sığacak parçalara böl */
function splitSpaced(sp, maxW) {
  if (sp.width <= maxW) return [sp];
  const parts = [];
  let cur = { items: [], width: 0 }, base = 0;
  for (const it of sp.items) {
    if (!it.mark && it.x - base > maxW - 3 && cur.items.length) {
      cur.width = it.x - base - 0.6;
      parts.push(cur);
      cur = { items: [], width: 0 };
      base = it.x - 0.6;
    }
    cur.items.push({ ...it, x: it.mark ? 0.3 : it.x - base });
  }
  cur.width = sp.width - base;
  parts.push(cur);
  return parts;
}

/** Yazdırma belgesi: her satır sayfa genişliğinde, notalar düzenli aralıklı, satırlar iki yana yaslı */
export function buildPrintDoc(doc) {
  const out = { ...doc, staves: [], symbols: [] };
  let nextId = 1;
  const id = () => 'p' + (nextId++);
  const idMap = new Map();

  // 1) satırlara dağıt (her satırın doğal genişliğiyle)
  const lines = [];
  let cur = null;
  const startLine = si => {
    cur = { si, clef: (doc.staves[si] || {}).clef || 'treble', measures: [], key: null, time: null };
    const own = doc.symbols.find(s => s.type === 'keysig' && s.staff === si);
    if (own && !lines.some(l => l.key && l.keySrc === si)) { cur.key = own.accs.map(a => ({ ...a })); cur.keySrc = si; }
    if (!lines.length) {
      const ts = doc.symbols.find(s => s.type === 'timesig' && s.staff === 0 && s.x < zonesFor(doc, 0).musicStart);
      if (ts) cur.time = ts;
    }
    lines.push(cur);
  };
  // satır başı genişliği: donanım (kendi ya da miras) ve ölçü alanı
  const headerOf = () => {
    const tmp = { ...doc, staves: lines.map(l => ({ clef: l.clef })), symbols: [] };
    lines.forEach((l, i) => { if (l.key) tmp.symbols.push({ id: 'k' + i, type: 'keysig', staff: i, x: CLEF_END + 0.4, accs: l.key }); });
    if (lines[0] && lines[0].time) tmp.symbols.push({ id: 't', type: 'timesig', staff: 0, x: 1, num: 4, den: 4 });
    return zonesFor(tmp, lines.length - 1).musicStart + 0.4;
  };
  let used = 0;
  doc.staves.forEach((st, si) => {
    const ownKey = doc.symbols.some(s => s.type === 'keysig' && s.staff === si);
    const clefChange = cur && cur.clef !== (st.clef || 'treble');
    if (!cur || (ownKey && si > 0) || clefChange) { startLine(si); used = headerOf(); }
    for (const m of measuresOf(doc, si)) {
      for (const sp of splitSpaced(spaceMeasure(m), W - headerOf() - 1)) {
        if (used + sp.width > W - 0.5 && cur.measures.length) { startLine(si); used = headerOf(); }
        sp.src = m;
        cur.measures.push(sp);
        used += sp.width;
      }
    }
  });
  if (!lines.length) startLine(0);

  // 2) yerleştir: son satır dışındakiler iki yana yaslanır
  lines.forEach((l, li) => {
    out.staves.push({ clef: l.clef });
    if (l.key) out.symbols.push({ id: id(), type: 'keysig', staff: li, x: CLEF_END + 0.4, accs: l.key });
    if (l.time) out.symbols.push({ ...l.time, id: id(), staff: li, x: 1 });
    const start = zonesFor(out, li).musicStart + 0.4;
    const natural = l.measures.reduce((a, m) => a + m.width, 0);
    const last = li === lines.length - 1;
    let k = (W - 0.6 - start) / Math.max(1, natural);
    if (last) k = Math.min(1, k); // son satır doğal genişlikte
    k = Math.max(0.6, Math.min(k, 1.8));
    let cursor = start;
    for (const m of l.measures) {
      for (const it of m.items) {
        const s = it.sym;
        const c = JSON.parse(JSON.stringify(s));
        delete c.ink;
        c.id = id();
        idMap.set(s.id, c.id);
        c.staff = li;
        c.x = cursor + it.x * k;
        if (c.type === 'volta') c.endX = s.endX != null && m.src && s.endX <= m.src.end + 0.01 ? cursor + m.width * k - 0.4 : null;
        out.symbols.push(c);
      }
      cursor += m.width * k;
    }
  });
  // legato yayları yeni kimliklerle
  for (const s of out.symbols) if (s.type === 'slur') { s.from = idMap.get(s.from); s.to = idMap.get(s.to); }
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
