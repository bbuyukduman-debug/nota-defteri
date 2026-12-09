// Sabit nota aralığı: yazım ekranında notalar elin yazdığı aralıkla değil, sürelerine göre dizilir
// (yazdırmadaki dizgiyle aynı kural: 2,2 + 1,7·√vuruş aralık). Sıra, notaların yazıldığı yere göre korunur.
// Yazılar, nüanslar, çatallar, volta ve dönüş işaretleri komşu notaların arasındaki yerleriyle birlikte kayar.

import { isHeaderKeysig, beatsOf } from './model.js';
import { ACCS } from './accidentals.js';
import { lyricChars } from './lyrics.js';

const SLOT = new Set(['note', 'rest', 'bar', 'clef', 'keysig', 'timesig']);
const LEAD = 1.3; // satırın nota alanı başından ilk notaya pay
export const EMPTY_MEASURE = 5; // boş ölçünün (iki çizgi arası, içinde nota/sus yok) en az genişliği: içine yazılabilsin

/** Notanın (ya da susun) kendinden sonraki yer payı */
export function noteAdvance(s) {
  const lc = s.type === 'note' ? lyricChars(s) : 0, lyric = lc ? lc * 0.75 + 0.9 : 0;
  return Math.max(2.2 + 1.7 * Math.sqrt(beatsOf(s)), lyric);
}
/** Notanın solunda arıza / çarpma payı */
function preOf(s, courtesy) {
  if (s.type !== 'note') return 0;
  return (courtesy.has(s.id) ? 2.1 : s.heads && s.heads.some(h => h.acc) ? 1.3 : 0) + (s.graces && s.graces.length ? s.graces.length * 1.35 + 0.6 : 0);
}

/** Satırın dizilecek sembolleri (satır başındaki donanım/ölçü işareti hariç) */
function rowSyms(doc, si, start) {
  return doc.symbols.filter(s => s.staff === si && typeof s.x === 'number' && s.type !== 'slur' && !isHeaderKeysig(s)
    && !(s.type === 'timesig' && si === 0 && s.x < start));
}

/** Değişip değişmediğini anlamak için satırın kısa imzası */
export function rowSignature(doc, si, start, courtesy = new Map()) {
  return JSON.stringify(rowSyms(doc, si, start).filter(s => SLOT.has(s.type)).sort((a, b) => a.x - b.x)
    .map(({ ink, ...s }) => [s, courtesy.has(s.id)]));
}

/**
 * Satırı sabit aralıkla yeniden diz (belgeyi değiştirir). start: satırın nota alanının başı.
 * Döndürür: bir şey kaydıysa true.
 */
export function respaceRow(doc, si, start, courtesy = new Map()) {
  const syms = rowSyms(doc, si, start);
  const slots = syms.filter(s => SLOT.has(s.type)).sort((a, b) => a.x - b.x);
  if (!slots.length) return false;
  const oldX = new Map(slots.map(s => [s, s.x]));
  const newX = new Map();
  let cursor = start + LEAD, prev = null; // prev: { sym, x } son nota (akor için)
  let afterBar = null; // son çizgiden sonra nota/sus gelmediyse çizginin ardındaki yer
  for (const s of slots) {
    if (s.type === 'note' && prev && Math.abs(oldX.get(s) - oldX.get(prev.sym)) < 0.8 && !(s.beam && s.beam === prev.sym.beam)) {
      newX.set(s, prev.x); continue; // akor: aynı sütun
    }
    if (s.type === 'note' || s.type === 'rest') {
      afterBar = null;
      cursor += preOf(s, courtesy);
      newX.set(s, cursor);
      prev = s.type === 'note' ? { sym: s, x: cursor } : null;
      cursor += noteAdvance(s);
      continue;
    }
    prev = null;
    if (s.type === 'bar') {
      if (afterBar != null) cursor = Math.max(cursor, afterBar + EMPTY_MEASURE);
      cursor += 0.2; newX.set(s, cursor);
      afterBar = cursor;
      cursor += (s.kind === 'repStart' || s.kind === 'repBoth' ? 1.6 : 0.8) + 0.6;
    } else if (s.type === 'timesig') { newX.set(s, cursor + 1.0); cursor += 2.8; }
    else if (s.type === 'clef') { newX.set(s, cursor + 0.2); cursor += 2.2; }
    else { // satır ortasında donanım değişikliği
      const w = (s.accs || []).reduce((a, k) => a + (ACCS[k.acc] || { w: 1 }).w + 0.15, 0) + 0.7;
      newX.set(s, cursor + 0.1); cursor += w;
    }
  }
  // yüzen işaretler: komşu iki sütunun arasındaki oranıyla (dışarıdaysa en yakın sütuna göre uzaklığıyla)
  const anchors = [];
  for (const s of slots) { const o = oldX.get(s); if (!anchors.length || o > anchors[anchors.length - 1][0] + 1e-6) anchors.push([o, newX.get(s)]); }
  const map = x => {
    if (x <= anchors[0][0]) return anchors[0][1] + (x - anchors[0][0]);
    const last = anchors[anchors.length - 1];
    if (x >= last[0]) return last[1] + (x - last[0]);
    let i = 1; while (anchors[i][0] < x) i++;
    const [o0, n0] = anchors[i - 1], [o1, n1] = anchors[i];
    return n0 + (x - o0) / (o1 - o0) * (n1 - n0);
  };
  let moved = false;
  const shiftInk = (s, d) => { if (s.ink && Math.abs(d) > 1e-9) s.ink = s.ink.map(st => st.map(([px, py]) => [px + d, py])); };
  for (const s of syms) {
    const nx = SLOT.has(s.type) ? newX.get(s) : Math.max(start, map(s.x));
    if (s.endX != null) s.endX = Math.max(nx + 1, map(s.endX));
    const d = nx - s.x;
    if (Math.abs(d) > 1e-6) moved = true;
    shiftInk(s, d);
    s.x = nx;
  }
  return moved;
}
