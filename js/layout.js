// Tek porte (kaydırmalı) düzen: satırlı belgeyi tek porteye çevirme, ölçü numaraları.
// Saf fonksiyonlar: belgeyi yerinde değiştirir; geri alma (undo) çağıranın işidir.
import { isHeaderKeysig, clefAt, keyMapOf, ensureParts, isMultiDoc, scoreEvents, tsExtra } from './model.js';
import { zonesFor } from './render.js';
import { ACCS } from './accidentals.js';
import { checkMeasures } from './measures.js';

export const isScroll = doc => doc.layout === 'scroll';

/** Sembolün sağ ucu (yaklaşık) */
function rightOf(s) {
  if (s.type === 'note') return s.x + 0.9 + (s.dots ? 0.5 * s.dots : 0) + (!s.beam && ['8', '16', '32'].includes(s.dur) ? 0.7 : 0);
  if (s.type === 'rest') return s.x + 0.9;
  if (s.type === 'keysig') return s.x + s.accs.reduce((a, k) => a + (ACCS[k.acc] || { w: 1 }).w + 0.15, 0);
  if (s.type === 'clef') return s.x + 1.8;
  if (s.type === 'timesig') return s.x + 1.2 + tsExtra(s) / 2;
  if (s.type === 'volta' && s.endX != null) return s.endX;
  return s.x + 0.4;
}
/** Sembolün sol ucu (yaklaşık) */
function leftOf(s) {
  if (s.type === 'note') return s.x - 0.7 - (s.heads.some(h => h.acc) ? 1.5 : 0) - (s.graces ? s.graces.length * 1.35 + 0.6 : 0);
  if (s.type === 'timesig') return s.x - 1.2 - tsExtra(s) / 2;
  if (s.type === 'clef' || s.type === 'keysig') return s.x - 0.3;
  return s.x - 0.7;
}
const sameMap = (a, b) => {
  const ka = Object.keys(a), kb = Object.keys(b);
  return ka.length === kb.length && ka.every(k => a[k] === b[k]);
};

/**
 * Satırlı belgeyi tek porteye çevir: satırlar art arda eklenir. Satır başındaki anahtar ya da donanım
 * öncekinden farklıysa satır ortasında anahtar/donanım değişikliği olur. Notaların sesi değişmez.
 */
export function toSingleStaff(doc, newId) {
  if (doc.layout === 'scroll' && Array.isArray(doc.parts)) return ensureParts(doc); // zaten tek porte düzeninde (çok partili içe aktarma)
  doc.layout = 'scroll';
  if (doc.staves.length <= 1) { if (!doc.staves.length) doc.staves = [{ clef: 'treble' }]; return ensureParts(doc); }
  const zone0 = zonesFor(doc, 0);
  const byStaff = doc.staves.map((_, k) => doc.symbols.filter(s => s.staff === k));
  // geçerli donanım (harf haritası) ve anahtar, satır sonlarında
  const headerKey = k => byStaff[k].find(isHeaderKeysig);
  const out = byStaff[0].slice();
  let curClef = clefAt(doc, 0, Infinity);
  const lastKeyOf = k => byStaff[k].filter(s => s.type === 'keysig').sort((a, b) => b.x - a.x)[0];
  let curKey = (() => { const ks = lastKeyOf(0); return ks ? keyMapOf(ks, clefAt(doc, 0, ks.x)) : {}; })();
  let end = Math.max(zone0.musicStart, ...out.filter(s => !isHeaderKeysig(s) && s.type !== 'slur').map(rightOf));
  for (let k = 1; k < doc.staves.length; k++) {
    const syms = byStaff[k];
    const music = syms.filter(s => !isHeaderKeysig(s));
    if (!music.length) continue; // boş satır: anahtarı/donanımı taşınmaz
    const clef = (doc.staves[k] || {}).clef || 'treble';
    let at = end + 1.2;
    const inserted = [];
    if (clef !== curClef) { inserted.push({ id: newId(), type: 'clef', staff: 0, x: at + 0.3, clef }); at += 2.4; }
    const hk = headerKey(k);
    if (hk) {
      const map = keyMapOf(hk, clef);
      if (!sameMap(map, curKey)) {
        const ks = { id: newId(), type: 'keysig', staff: 0, x: at + 0.3, accs: hk.accs.map(a => ({ ...a })) };
        inserted.push(ks);
        at = rightOf(ks) + 0.6;
      }
    }
    const lefts = music.filter(s => s.type !== 'slur').map(leftOf);
    const d = lefts.length ? at + 0.8 - Math.min(...lefts) : 0;
    for (const s of music) {
      s.staff = 0;
      s.x += d;
      if (s.endX != null) s.endX += d;
      if (s.ink) s.ink = s.ink.map(st => st.map(([px, py]) => [px + d, py]));
    }
    out.push(...inserted, ...music);
    if (music.length || inserted.length) end = Math.max(at, ...music.filter(s => s.type !== 'slur').map(rightOf), ...inserted.map(rightOf));
    // satırın sonunda geçerli anahtar ve donanım
    const clefAtX = x => { const c = syms.filter(s => s.type === 'clef' && s.x <= x).sort((p, q) => q.x - p.x)[0]; return c ? c.clef : clef; };
    curClef = clefAtX(Infinity);
    const lk = lastKeyOf(k);
    if (lk) curKey = keyMapOf(lk, clefAtX(lk.x));
  }
  // başka satırların satır başı donanımları atılır (değişiklikse yukarıda satır ortasına taşındı)
  doc.symbols = out;
  doc.staves = [doc.staves[0]];
  return ensureParts(doc);
}

/**
 * Ölçü numaraları: her ölçünün başında { staff, x, n }. Eksik ilk ölçü (anacrusis) 0 sayılır ve numarası yazılmaz.
 */
export function measureNumbers(doc) {
  if (isMultiDoc(doc)) return scoreMeasureNumbers(doc);
  const ms = checkMeasures(doc);
  const out = [];
  let n = ms.length && ms[0].status === 'pickup' ? 0 : 1;
  ms.forEach((m, i) => {
    const sg = m.segs[0];
    if (sg && n > 0) out.push({ staff: sg.staff, x: sg.fromBar != null ? sg.fromBar : sg.x0, n, first: sg.fromBar == null });
    n++;
  });
  return out;
}

/**
 * Çok partili eserde ölçü numaraları partisyon ölçülerinden (ölçü çizgileri ortak; boş ölçüler de sayılır).
 * İlk ölçü bütün portelerde ölçü işaretinden kısaysa eksik ölçü (anacrusis) sayılır.
 */
function scoreMeasureNumbers(doc) {
  const { measures, streams } = scoreEvents(doc);
  const bars = streams[0].filter(e => e.kind === 'bar').map(e => e.syms[0].x);
  const firstX = Math.min(Infinity, ...streams.map(evs => { const e = evs.find(e => (e.kind === 'note' || e.kind === 'rest') && !e.pad); return e ? e.syms[0].x : Infinity; }));
  const out = [];
  const m0 = measures[0];
  let n = m0 && measures.length > 1 && m0.expected != null && m0.beats < m0.expected - 1e-6 ? 0 : 1;
  measures.forEach((m, i) => {
    const from = i > 0 ? bars[i - 1] : null;
    const empty = m.beats < 1e-9 && i >= bars.length; // son çizgiden sonra yazılmamış kısım
    if (n > 0 && !empty) out.push({ staff: 0, x: from != null ? from : (firstX < Infinity ? firstX : 0), n, first: from == null });
    n++;
  });
  return out;
}
