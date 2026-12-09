// İşaret paleti: nüans, artikülasyon, tempo ve bölüm işaretleri dokunarak ya da sürüklenerek porteye konur.
// Notalar, suslar ve arızalar kalemle yazılır; palet yalnızca işaretler içindir. Belge biçimi değişmez:
// paletten konanlar mevcut 'text', 'hairpin' sembolleri ve notanın artic dizisidir.
import { toggleArtic } from './model.js';

const T = (text, place, extra = {}) => ({ kind: 'text', text, place, label: text, ...extra });

export const PALETTE_TABS = [
  { id: 'dyn', label: 'Nüans', items: [
    ...['pp', 'p', 'mp', 'mf', 'f', 'ff'].map(v => T(v, 'below', { dyn: true })),
    { kind: 'hairpin', hair: 'cresc', place: 'below', label: '< çatal' },
    { kind: 'hairpin', hair: 'dim', place: 'below', label: 'çatal >' },
    T('cresc.', 'below'), T('dim.', 'below'), T('espressivo', 'below'),
  ] },
  { id: 'artic', label: 'Artikülasyon', items: [
    { kind: 'artic', artic: 'staccato', label: '· Staccato' },
    { kind: 'artic', artic: 'tenuto', label: '– Tenuto' },
    { kind: 'artic', artic: 'accent', label: '> Aksan' },
    { kind: 'artic', artic: 'fermata', label: '⌒ Fermata' },
  ] },
  { id: 'tempo', label: 'Tempo', items: [
    ...['♩ = 60', '♩ = 72', '♩ = 88', '♩ = 100', '♩ = 120', 'Ağır', 'Ağırca', 'Orta', 'Yürükçe', 'Yürük', 'rit.', 'a tempo'].map(v => T(v, 'above')),
  ] },
  { id: 'part', label: 'Bölüm', items: [
    ...['Zemin', 'Nakarat', 'Meyan', 'Aranağme'].map(v => T(v, 'above', { box: true })),
    T('( Saz…… )', 'above'),
  ] },
];
PALETTE_TABS.forEach(t => t.items.forEach((it, i) => { it.key = t.id + i; }));
export const paletteItem = key => PALETTE_TABS.flatMap(t => t.items).find(it => it.key === key) || null;

const isNoteLike = s => s.type === 'note' || s.type === 'rest';

/** Yazıyı en yakın notanın/susun hizasına oturt (1.6 aralıktan uzaksa olduğu yerde kalır) */
export function snapX(doc, staff, x) {
  const n = doc.symbols.filter(q => q.staff === staff && isNoteLike(q))
    .sort((a, b) => Math.abs(a.x - x) - Math.abs(b.x - x))[0];
  return n && Math.abs(n.x - x) < 1.6 ? n.x : Math.round(x * 10) / 10;
}

/** x'e en yakın nota (sus değil), en çok maxD uzakta */
export function noteNear(doc, staff, x, maxD = 1.6) {
  const n = doc.symbols.filter(q => q.staff === staff && q.type === 'note')
    .sort((a, b) => Math.abs(a.x - x) - Math.abs(b.x - x))[0];
  return n && Math.abs(n.x - x) <= maxD ? n : null;
}

/**
 * Palet öğesini belgeye uygular. at = { staff, x, note? } (note: bırakılan yerdeki nota, varsa).
 * Döner: { ok, id?, msg? }. Belgeyi yalnızca ok ise değiştirir.
 */
export function applyMark(doc, item, at, newId) {
  if (!item) return { ok: false };
  if (item.kind === 'artic') {
    const n = at.note && at.note.type === 'note' ? at.note : noteNear(doc, at.staff, at.x);
    if (!n) return { ok: false, msg: 'Artikülasyonu bir notanın üstüne bırakın' };
    if ((n.artic || []).includes(item.artic)) return { ok: false, msg: 'Bu notada zaten var' };
    toggleArtic(n, item.artic, true);
    return { ok: true, id: n.id };
  }
  const x = snapX(doc, at.staff, at.x);
  if (item.kind === 'hairpin') {
    const s = { id: newId(), type: 'hairpin', staff: at.staff, x, endX: x + 6, kind: item.hair, place: item.place };
    doc.symbols.push(s);
    return { ok: true, id: s.id };
  }
  const s = { id: newId(), type: 'text', staff: at.staff, x, text: item.text, place: item.place };
  if (item.box) s.box = true;
  doc.symbols.push(s);
  return { ok: true, id: s.id };
}

/** Artikülasyonu verilen notaların hepsine ekler; hepsinde varsa kaldırır. Değişen nota sayısını döndürür. */
export function articToNotes(doc, ids, kind) {
  const notes = doc.symbols.filter(s => ids.includes(s.id) && s.type === 'note');
  if (!notes.length) return 0;
  const all = notes.every(n => (n.artic || []).includes(kind));
  notes.forEach(n => toggleArtic(n, kind, !all));
  return notes.length;
}
