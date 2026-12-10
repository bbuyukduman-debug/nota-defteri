// Çok partili eserler: partiler, porteler ve partisyona ait (bütün portelerde geçerli) işaretler.
// Belge biçimi model.js ensureParts açıklamasındadır. Saf fonksiyonlar: belgeyi yerinde değiştirir; geri alma çağıranın işidir.

import { textRole, ensureParts } from './model.js';
import { instrument } from './instruments.js';

/** Birden çok portesi olan kaydırmalı eser (satırlı düzende porteler satırdır, çok partililik yoktur) */
export const isMulti = doc => !!doc && doc.layout === 'scroll' && (doc.staves || []).length > 1;

// Partisyona ait işaretler: en üst portede saklanır, bütün portelerde geçerlidir
const GLOBAL_TYPES = new Set(['bar', 'timesig', 'volta', 'nav']);
const GLOBAL_TEXT = new Set(['tempo', 'rit', 'atempo']);
/** Sembol partisyona mı ait (ölçü çizgisi, ölçü işareti, volta, dönüş, prova harfi, tempo yazısı)? */
export function isGlobal(s) {
  if (GLOBAL_TYPES.has(s.type)) return true;
  if (s.type === 'text') return !!s.reh || GLOBAL_TEXT.has(textRole(s.text).kind);
  return false;
}

/** Portenin partisi */
export function partOf(doc, k) {
  const st = doc.staves[k];
  return (st && doc.parts && doc.parts.find(p => p.id === st.part)) || (doc.parts || [])[0] || null;
}
/** Partinin porteleri (sıra numaraları, yukarıdan aşağı) */
export function partStaves(doc, partId) {
  const out = [];
  doc.staves.forEach((st, k) => { if (st.part === partId) out.push(k); });
  return out;
}
/** Partinin görünen adı (ad yazılmamışsa çalgının adı; tek partili 'melodi' adsızdır) */
export function partName(part, short = false) {
  if (!part) return '';
  const ins = instrument(part.instr);
  if (short) return part.abbr != null && part.abbr !== '' ? part.abbr : (part.name ? part.name : ins.abbr);
  return part.name || (part.instr === 'melodi' ? '' : ins.name);
}
/** Partinin göçürmesi (yazılan → duyulan); göçürmesizse { chromatic: 0, diatonic: 0 } */
export function partTranspose(part) {
  const t = (part && (part.transpose || instrument(part.instr).transpose)) || null;
  return { chromatic: (t && t.chromatic) || 0, diatonic: (t && t.diatonic) || 0 };
}

function newPartId(doc) {
  const ids = new Set((doc.parts || []).map(p => p.id));
  let n = ids.size + 1;
  while (ids.has('p' + n)) n++;
  return 'p' + n;
}

/** Partisyon işaretleri en üst portede dursun (porteler yeniden sıralanınca) */
export function rehomeGlobals(doc) {
  for (const s of doc.symbols) if (s.staff !== 0 && isGlobal(s)) s.staff = 0;
  return doc;
}

/**
 * Porteleri yeniden sırala: order[i] = yeni i. portenin eski sırası. Listede olmayan portelerin sembolleri silinir
 * (partisyon işaretleri hariç: yeni en üst porteye geçer).
 */
export function reorderStaves(doc, order) {
  const map = new Map(order.map((old, i) => [old, i]));
  doc.symbols = doc.symbols.filter(s => map.has(s.staff) || isGlobal(s));
  for (const s of doc.symbols) s.staff = map.has(s.staff) ? map.get(s.staff) : 0;
  doc.staves = order.map(k => doc.staves[k]);
  return rehomeGlobals(doc);
}

/** Partileri partisyon sırasına göre diz: doc.parts sırasıyla doc.staves aynı sırada olsun */
function syncPartOrder(doc) {
  const order = [];
  for (const p of doc.parts) order.push(...partStaves(doc, p.id));
  if (order.some((k, i) => k !== i)) reorderStaves(doc, order);
}

/** Gruplardaki parti kimlikleri geçerli kalsın (silinen parti → gruptaki komşusu; boşalan grup kalkar) */
function fixGroups(doc, removedId) {
  const idx = id => doc.parts.findIndex(p => p.id === id);
  doc.groups = (doc.groups || []).filter(g => {
    if (removedId) {
      // silinmeden önceki sıraya göre: ilk silindiyse bir sonraki, son silindiyse bir önceki parti
      if (g.first === removedId && g.last === removedId) return false;
      if (g.first === removedId) g.first = g._next;
      if (g.last === removedId) g.last = g._prev;
    }
    delete g._next; delete g._prev;
    let a = idx(g.first), b = idx(g.last);
    if (a < 0 || b < 0) return false;
    if (a > b) { [g.first, g.last] = [g.last, g.first]; [a, b] = [b, a]; }
    return true;
  });
}

/**
 * Çalgı ekle. at: yeni partinin partiler arasındaki sırası (yoksa sona). Çalgının her anahtarı için bir porte açılır.
 * opts: { name, abbr, at }. Döndürür: yeni parti.
 */
export function addPart(doc, instrId, opts = {}) {
  ensureParts(doc);
  const ins = instrument(instrId);
  const part = { id: newPartId(doc), instr: ins.id, name: opts.name != null ? opts.name : ins.name, abbr: opts.abbr != null ? opts.abbr : ins.abbr };
  if (ins.transpose) part.transpose = { ...ins.transpose };
  if (ins.program != null) part.program = ins.program;
  const at = opts.at == null ? doc.parts.length : Math.max(0, Math.min(doc.parts.length, opts.at));
  const after = doc.parts[at];
  const k0 = after ? partStaves(doc, after.id)[0] : doc.staves.length;
  const n = ins.clefs.length;
  for (const s of doc.symbols) if (s.staff >= k0) s.staff += n;
  doc.staves.splice(k0, 0, ...ins.clefs.map(clef => ({ clef, part: part.id })));
  doc.parts.splice(at, 0, part);
  rehomeGlobals(doc);
  return part;
}

/** Partiyi sil (son kalan parti silinmez). Döndürür: silindiyse true. */
export function removePart(doc, partId) {
  const i = doc.parts.findIndex(p => p.id === partId);
  if (i < 0 || doc.parts.length < 2) return false;
  for (const g of doc.groups || []) { g._next = (doc.parts[i + 1] || {}).id; g._prev = (doc.parts[i - 1] || {}).id; }
  const gone = new Set(partStaves(doc, partId));
  reorderStaves(doc, doc.staves.map((_, k) => k).filter(k => !gone.has(k)));
  doc.parts.splice(i, 1);
  fixGroups(doc, partId);
  return true;
}

/** Partiyi partiler arasında to sırasına taşı */
export function movePart(doc, partId, to) {
  const i = doc.parts.findIndex(p => p.id === partId);
  if (i < 0) return false;
  to = Math.max(0, Math.min(doc.parts.length - 1, to));
  if (to === i) return false;
  const [p] = doc.parts.splice(i, 1);
  doc.parts.splice(to, 0, p);
  syncPartOrder(doc);
  fixGroups(doc);
  return true;
}
