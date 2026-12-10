// Çok partili eserler: partiler, porteler ve partisyona ait (bütün portelerde geçerli) işaretler.
// Belge biçimi model.js ensureParts açıklamasındadır. Saf fonksiyonlar: belgeyi yerinde değiştirir; geri alma çağıranın işidir.

import { ensureParts, isMultiDoc, isGlobal, isHeaderKeysig, clefAt, keyMapOf, keyAccsFromMap, keyPos, moveKeyAccs } from './model.js';
import { instrument, drumKey } from './instruments.js';

/** Birden çok portesi olan kaydırmalı eser (satırlı düzende porteler satırdır, çok partililik yoktur) */
export const isMulti = isMultiDoc;
/** Partisyona ait işaretler (ölçü çizgisi, ölçü işareti, volta, dönüş, prova harfi, tempo): en üst portede saklanır */
export { isGlobal };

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

/** Çalgının bir portesi: anahtar, parti; 5 çizgiden az çizgili vurmalılarda çizgi sayısı (lines) */
export function staffOf(ins, clef, partId) {
  const st = { clef, part: partId };
  if (ins.lines && ins.lines !== 5) st.lines = ins.lines;
  return st;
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
  doc.staves.splice(k0, 0, ...ins.clefs.map(clef => staffOf(ins, clef, part.id)));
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
  if (doc.parts.every(p => p.hidden)) for (const p of doc.parts) delete p.hidden; // görünen parti kalmadı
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

// ---------- donanımın bütün partilere kopyalanması ----------
// bemol ailesi Si Mi La Re Sol Do Fa, diyez ailesi Fa Do Sol Re La Mi Si (harf: Do = 0)
const FLAT_L = [6, 2, 5, 1, 4, 0, 3], SHARP_L = [3, 0, 4, 1, 5, 2, 6];
/** Harf → arıza haritası olağan bir Batı donanımıysa beşli sayısı (diyez +, bemol −); değilse (koma arızaları vb.) null */
export function fifthsOf(map) {
  const ls = Object.keys(map).map(Number);
  if (!ls.length) return 0;
  for (const [acc, order, sign] of [['sharp', SHARP_L, 1], ['flat', FLAT_L, -1]]) {
    if (ls.every(l => map[l] === acc) && order.slice(0, ls.length).every(l => map[l] === acc)) return sign * ls.length;
  }
  return null;
}
/** Beşli sayısından harf → arıza haritası */
export function mapOfFifths(n) {
  const map = {};
  for (const l of (n > 0 ? SHARP_L : FLAT_L).slice(0, Math.abs(n))) map[l] = n > 0 ? 'sharp' : 'flat';
  return map;
}

/**
 * Bir portede yazılan donanımı bütün öteki portelere kopyala (çok partili eser). Göçürmesi aynı partilere arızalar
 * olduğu gibi (anahtara göre yerleri taşınarak); göçüren çalgılara beşli sayısı göçürülerek (yalnız olağan diyez/bemol
 * donanımında ve en çok yedi arızaya kadar; gösterilemiyorsa o porte değişmez). Satır başı donanımı satır başı
 * donanımının, satır ortasındaki donanım aynı yerdeki (±1.5 aralık) donanımın yerine geçer; yoksa yenisi eklenir.
 * Döndürür: değişen ya da eklenen donanımlar.
 */
export function copyKeysig(doc, ks, newId) {
  if (!isMulti(doc) || !ks || ks.type !== 'keysig') return [];
  const src = ks.staff, header = isHeaderKeysig(ks);
  const fromClef = clefAt(doc, src, ks.x);
  const tSrc = partTranspose(partOf(doc, src));
  const out = [];
  doc.staves.forEach((_, k) => {
    if (k === src) return;
    const toClef = clefAt(doc, k, ks.x);
    const tDst = partTranspose(partOf(doc, k));
    const existing = header ? doc.symbols.find(s => s.staff === k && isHeaderKeysig(s))
      : doc.symbols.find(s => s.staff === k && s.type === 'keysig' && !isHeaderKeysig(s) && Math.abs(s.x - ks.x) < 1.5);
    const dc = tSrc.chromatic - tDst.chromatic, dd = tSrc.diatonic - tDst.diatonic;
    let accs;
    if (!dc && !dd) accs = moveKeyAccs(ks.accs, fromClef, toClef);
    else {
      const f = fifthsOf(keyMapOf(ks, fromClef));
      if (f == null) return;
      const nf = f + 7 * dc - 12 * dd; // yazılan aralığın beşli sayısı
      if (Math.abs(nf) > 7) return;
      accs = keyAccsFromMap(mapOfFifths(nf), toClef);
      if (!accs.length && !header) {
        // arızasız donanıma dönüş: o portenin önceki donanımının arızaları natürelle kalkar
        const prev = doc.symbols.filter(s => s.staff === k && s.type === 'keysig' && s !== existing && s.x < ks.x).sort((a, b) => b.x - a.x)[0];
        const pm = prev ? keyMapOf(prev, clefAt(doc, k, prev.x)) : {};
        accs = Object.keys(pm).map(Number).map(l => ({ p: keyPos(l, pm[l], toClef), acc: 'natural' }));
      }
    }
    if (existing) {
      if (!accs.length && header) { doc.symbols = doc.symbols.filter(s => s !== existing); return; }
      existing.accs = accs;
      out.push(existing);
    } else if (accs.length) {
      const sym = { id: newId(), type: 'keysig', staff: k, x: ks.x, accs };
      doc.symbols.push(sym);
      out.push(sym);
    }
  });
  return out;
}

// ---------- görünürlük: gizli partiler ekranda çizilmez (çalınır; susturmak çalmanın işidir) ----------
/**
 * Portelerin ekrandaki satırları: row[k] = k. portenin satırı (gizliyse -1), staffAt[r] = r. satırdaki porte.
 * Gizli parti yoksa (ya da tek partili eserse) satır = porte.
 */
export function staffRows(doc) {
  const hid = new Set(isMulti(doc) ? (doc.parts || []).filter(p => p.hidden).map(p => p.id) : []);
  const row = [], staffAt = [];
  (doc.staves || []).forEach((st, k) => { if (hid.has(st.part)) row.push(-1); else { row.push(staffAt.length); staffAt.push(k); } });
  if (!staffAt.length) return { row: (doc.staves || []).map((_, k) => k), staffAt: (doc.staves || []).map((_, k) => k) };
  return { row, staffAt };
}
/** Partiyi gizle/göster. Son görünen parti gizlenmez. Döndürür: değiştiyse true */
export function setHidden(doc, partId, on) {
  const p = (doc.parts || []).find(q => q.id === partId);
  if (!p || !!p.hidden === !!on) return false;
  if (on && doc.parts.filter(q => !q.hidden && q !== p).length === 0) return false;
  if (on) p.hidden = true; else delete p.hidden;
  return true;
}
/** Yalnız bu parti görünsün (bütün partiler zaten görünürken); yalnız o görünüyorsa hepsi geri gelir. Döndürür: yeni durum ('focus' | 'all') */
export function focusPart(doc, partId) {
  const only = doc.parts.every(q => (q.id === partId) !== !!q.hidden);
  for (const q of doc.parts) { if (!only && q.id !== partId) q.hidden = true; else delete q.hidden; }
  return only ? 'all' : 'focus';
}

// ---------- gruplar ----------
export const GROUP_KINDS = [
  { id: 'bracket', name: 'Köşeli ayraç' },
  { id: 'brace', name: 'Kıvrık ayraç' },
  { id: 'line', name: 'Yalnız ölçü çizgisi' },
];
/** Grup ekle: { kind, first, last, bar }; sıra ters verilmişse düzeltilir. Döndürür: grup ya da (geçersizse) null */
export function addGroup(doc, g) {
  ensureParts(doc);
  const grp = { kind: g.kind || 'bracket', first: g.first, last: g.last || g.first, bar: g.bar !== false };
  doc.groups = (doc.groups || []).concat([grp]);
  fixGroups(doc);
  return doc.groups.includes(grp) ? grp : null;
}
/** Grubu güncelle (alanlar) ve kimlikleri/sırayı düzelt */
export function updateGroup(doc, i, fields) {
  const g = (doc.groups || [])[i];
  if (!g) return false;
  Object.assign(g, fields);
  fixGroups(doc);
  return true;
}
export function removeGroup(doc, i) {
  if (!(doc.groups || [])[i]) return false;
  doc.groups.splice(i, 1);
  return true;
}

// ---------- çalma: parti başına ses ----------
const hasParts = doc => !!doc && Array.isArray(doc.parts) && doc.parts.length > 0 && doc.layout === 'scroll' && !doc.print;
/** Eser partileriyle mi çalınır (kaydırmalı, partili): göçürme, sessiz/tek, çalgı tınısı */
export const playsParts = hasParts;
/** Portenin duyulan sese göçürmesi (yarım ses): göçüren çalgılarda yazılan + bu = duyulan; partisiz eserde 0 */
export function soundShift(doc, staff) {
  return hasParts(doc) ? partTranspose(partOf(doc, staff || 0)).chromatic : 0;
}
/** Notanın duyulan perdesi (yazarken geri bildirim): göçürme; perdesiz vurmalıda porte yerinin davul tuşu */
export function soundingMidi(doc, staff, p) {
  if (!hasParts(doc)) return p.midi;
  const part = partOf(doc, staff || 0);
  if (part && instrument(part.instr).unpitched) return drumKey(part.instr, p.d);
  return p.midi + partTranspose(part).chromatic;
}
/** Partinin çalgı sesi (General MIDI program numarası, 0'dan) */
export function partProgram(part) {
  if (!part) return 0;
  if (part.program != null) return part.program;
  const p = instrument(part.instr).program;
  return p != null ? p : 0;
}
/** Partinin çalarken susup susmadığı: sessize alınmışsa ya da başka bir parti tek çalınıyorsa */
export function partSilent(doc, part) {
  if (!part || !hasParts(doc)) return false;
  return !!part.mute || (doc.parts.some(p => p.solo) && !part.solo);
}
/**
 * Çalınacak olaylar (expandRepeats/buildEvents çıktısından kopya): her olaya partisi (ev.part) eklenir, göçüren
 * çalgıların perdeleri duyulan sese çevrilir (notalar belgede yazıldığı gibi kalır). opts.mix: sessize alınan ya da
 * tek çalınmayan partilerin notaları susar (sus olur; çalan notanın işaretlenmesi sürer). Partisiz eserde olduğu gibi.
 */
export function soundEvents(doc, events, opts = {}) {
  if (!hasParts(doc)) return events;
  return events.map(ev => {
    const part = partOf(doc, ev.staff || 0);
    if (!part) return ev;
    const out = { ...ev, part: part.id };
    const c = partTranspose(part).chromatic;
    if (ev.harm && c) out.harmShift = c; // akor sembolü yazılı seste: duyulan sese kaydırılır
    if (ev.harm && opts.mix && partSilent(doc, part)) delete out.harm; // sessiz partinin akorları da çalmaz
    if (ev.kind !== 'note') return out;
    if (opts.mix && partSilent(doc, part)) { out.kind = 'rest'; out.pitches = []; delete out.graces; out.muted = true; return out; }
    if (instrument(part.instr).unpitched) { // perdesiz vurmalı: porte yerinin davul sesi (10. MIDI kanalı)
      out.drum = true;
      out.pitches = ev.pitches.map(p => { const q = { ...p, midi: drumKey(part.instr, p.d) }; delete q.orn; delete q.gliss; return q; });
      delete out.graces;
      return out;
    }
    if (!c) return out;
    out.pitches = ev.pitches.map(p => {
      const q = { ...p, midi: p.midi + c };
      for (const f of ['up', 'down', 'glideTo']) if (p[f] != null) q[f] = p[f] + c;
      return q;
    });
    if (ev.graces) out.graces = ev.graces.map(g => ({ ...g, midi: g.midi + c }));
    return out;
  });
}
