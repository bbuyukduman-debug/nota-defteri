// İşaret paleti: nüans, artikülasyon, tempo ve bölüm işaretleri dokunarak ya da sürüklenerek porteye konur.
// Notalar, suslar ve arızalar kalemle yazılır; palet yalnızca işaretler içindir. Belge biçimi değişmez:
// paletten konanlar mevcut 'text', 'hairpin' sembolleri ve notanın artic dizisidir.
import { toggleArtic, DYNAMICS } from './model.js';
import { measureIndexAt, measureBounds } from './edit.js';
import { ORN_AUX } from './accidentals.js';

/** Sık kullanılan akor sembolleri (palet ve yazı kutusundaki öneriler); ötekiler yazı kutusuna yazılır */
export const CHORD_TILES = ['C', 'Dm', 'Em', 'F', 'G', 'Am', 'G7', 'C7', 'D7', 'E7', 'A7', 'Dm7', 'Am7', 'Cmaj7', 'Bb', 'Eb', 'D', 'E', 'A', 'Bm7b5', 'N.C.'];
const T = (text, place, extra = {}) => ({ kind: 'text', text, place, label: text, ...extra });

export const PALETTE_TABS = [
  { id: 'dyn', label: 'Nüans', items: [
    // MuseScore Dinamikler paletinin tamamı: nüanslar, sonra cresc./dim. çizgileri ve çatallar
    ...DYNAMICS.map(v => T(v, 'below', { dyn: true })),
    { kind: 'hairpin', hair: 'cresc', line: true, place: 'below', label: 'cresc. - - -' },
    { kind: 'hairpin', hair: 'dim', line: true, place: 'below', label: 'dim. - - -' },
    { kind: 'hairpin', hair: 'cresc', place: 'below', label: '< çatal' },
    { kind: 'hairpin', hair: 'dim', place: 'below', label: 'çatal >' },
    T('cresc.', 'below'), T('dim.', 'below'), T('espressivo', 'below'),
  ] },
  { id: 'artic', label: 'Artikülasyon', items: [
    { kind: 'artic', artic: 'staccato', label: '· Staccato' },
    { kind: 'artic', artic: 'tenuto', label: '– Tenuto' },
    { kind: 'artic', artic: 'accent', label: '> Aksan' },
    { kind: 'artic', artic: 'fermata', label: '⌒ Fermata' },
    { kind: 'artic', artic: 'downbow', label: '⊓ Aşağı yay' },
    { kind: 'artic', artic: 'upbow', label: '∨ Yukarı yay' },
    { kind: 'artic', artic: 'breath', label: '’ Nefes işareti' },
    { kind: 'artic', artic: 'trem1', label: '⁄ Tremolo (1 çizgi)' },
    { kind: 'artic', artic: 'trem2', label: '⫽ Tremolo (2 çizgi)' },
    { kind: 'artic', artic: 'trem3', label: '⫻ Tremolo (3 çizgi)' },
    T('pizz.', 'above'), T('arco', 'above'),
  ] },
  { id: 'orn', label: 'Süsleme', items: [
    // ORN_CLASSES (templates.js) ile aynı sıra; düğmede çizgisi app.js'te ORN_GLYPHS'ten çizilir
    { kind: 'orn', orn: 'trill', label: 'Tril' },
    { kind: 'orn', orn: 'mordent', label: 'Mordan' },
    { kind: 'orn', orn: 'mordentLower', label: 'Ters mordan' },
    { kind: 'orn', orn: 'turn', label: 'Grupetto' },
  ] },
  { id: 'chord', label: 'Akor', items: [
    ...CHORD_TILES.map(v => T(v, 'above', { chord: true })),
  ] },
  { id: 'tempo', label: 'Tempo', items: [
    ...['♩ = 60', '♩ = 72', '♩ = 88', '♩ = 100', '♩ = 120', 'Ağır', 'Ağırca', 'Orta', 'Yürükçe', 'Yürük', 'rit.', 'a tempo'].map(v => T(v, 'above')),
  ] },
  { id: 'part', label: 'Bölüm', items: [
    ...['Zemin', 'Nakarat', 'Meyan', 'Aranağme'].map(v => T(v, 'above', { box: true })),
    T('( Saz…… )', 'above'),
    { kind: 'reh', label: '[A] Prova işareti', name: 'Prova işareti' },
  ] },
  { id: 'more', label: 'Diğer', items: [
    { kind: 'flag', field: 'gliss', value: 'gliss', label: '〰 Glissando' },
    { kind: 'flag', field: 'gliss', value: 'port', label: '╱ Portamento' },
    { kind: 'flag', field: 'arp', value: true, label: '⌇ Arpej' },
    { kind: 'span', type: 'ottava', shift: 1, label: '8va', name: '8va (bir oktav tiz)' },
    { kind: 'span', type: 'ottava', shift: -1, label: '8vb', name: '8vb (bir oktav pes)' },
    { kind: 'span', type: 'ottava', shift: 2, label: '15ma', name: '15ma (iki oktav tiz)' },
    { kind: 'mrepeat', label: '𝄎 Ölçü tekrarı', name: 'Ölçü tekrarı' },
    { kind: 'span', type: 'pedal', label: 'Ped. Pedal', name: 'Pedal' },
  ] },
];
// key: öğe kimliği; name: bildirimlerde görünen ad (etiketin baştaki simgesi olmadan)
PALETTE_TABS.forEach(t => t.items.forEach((it, i) => { it.key = t.id + i; it.name = it.name || it.label.replace(/^[^\p{L}\d♩(<]+ /u, ''); }));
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
  if (item.kind === 'artic' || item.kind === 'flag' || item.kind === 'orn') {
    // notaya iliştirilir; notada zaten varsa kaldırılır
    const n = at.note && at.note.type === 'note' ? at.note : noteNear(doc, at.staff, at.x);
    if (!n) return { ok: false, msg: 'Bu işareti bir notanın üstüne bırakın' };
    if (item.kind === 'artic') {
      const had = (n.artic || []).includes(item.artic);
      toggleArtic(n, item.artic, !had);
      return { ok: true, id: n.id, removed: had };
    }
    if (item.kind === 'orn') { // notada tek süsleme olur: başkası varsa yerini alır, aynısı kaldırılır
      const had = n.orn === item.orn;
      setOrn(n, had ? null : item.orn);
      return { ok: true, id: n.id, removed: had };
    }
    const had = n[item.field] === item.value;
    if (had) delete n[item.field]; else n[item.field] = item.value;
    return { ok: true, id: n.id, removed: had };
  }
  if (item.kind === 'mrepeat') { // boş ölçünün ortasına; önceki ölçü yinelenir
    const start = at.start != null ? at.start : 0;
    const i = measureIndexAt(doc, at.staff, at.x);
    if (i === 0 && at.staff === 0) return { ok: false, msg: 'İlk ölçü tekrar edilemez: önce tekrarlanacak ölçüyü yazın' };
    const { x0, x1 } = measureBounds(doc, at.staff, i, start);
    const busy = doc.symbols.some(q => q.staff === at.staff && (q.type === 'note' || q.type === 'rest' || q.type === 'mrepeat') && q.x > x0 + 1e-6 && q.x < x1 - 1e-6);
    if (busy) return { ok: false, msg: 'Ölçü tekrarını boş bir ölçüye koyun' };
    const s = { id: newId(), type: 'mrepeat', staff: at.staff, x: Math.round((x1 < Infinity ? (x0 + x1) / 2 : x0 + 2.5) * 10) / 10 };
    doc.symbols.push(s);
    return { ok: true, id: s.id };
  }
  const x = snapX(doc, at.staff, at.x);
  if (item.kind === 'span') { // 8va/8vb/15ma, pedal: notanın hemen solundan başlar
    const s = { id: newId(), type: item.type, staff: at.staff, x: Math.round((x - 0.5) * 10) / 10, endX: Math.round((x + 6) * 10) / 10 };
    if (item.type === 'ottava') s.shift = item.shift;
    doc.symbols.push(s);
    return { ok: true, id: s.id };
  }
  if (item.kind === 'hairpin') {
    const s = { id: newId(), type: 'hairpin', staff: at.staff, x, endX: x + (item.line ? 8 : 6), kind: item.hair, place: item.place };
    if (item.line) s.line = true;
    doc.symbols.push(s);
    return { ok: true, id: s.id };
  }
  if (item.kind === 'reh') { // kutulu harf; bütün prova işaretleri eserdeki sırayla A, B, C… olur
    const s = { id: newId(), type: 'text', staff: at.staff, x, text: 'A', place: 'above', box: true, bold: true, reh: true };
    doc.symbols.push(s);
    relabelRehearsals(doc);
    return { ok: true, id: s.id };
  }
  const s = { id: newId(), type: 'text', staff: at.staff, x, text: item.text, place: item.place };
  if (item.box) s.box = true;
  if (item.chord) s.chord = true;
  doc.symbols.push(s);
  return { ok: true, id: s.id };
}

/** Prova işaretlerini eserdeki sırayla A, B, C… (Z'den sonra AA, BB…) adlandırır; elle değiştirilmiş adlara dokunmaz */
export function relabelRehearsals(doc) {
  const marks = doc.symbols.filter(s => s.type === 'text' && s.reh).sort((a, b) => a.staff - b.staff || a.x - b.x);
  marks.forEach((s, i) => {
    if (!/^([A-Z])\1*$/.test(s.text)) return;
    s.text = String.fromCharCode(65 + (i % 26)).repeat(Math.floor(i / 26) + 1);
  });
}

/** Notanın süslemesini koyar (null: kaldırır). Yardımcı ses arızaları yeni süslemede yeri olanlarla kalır. */
function setOrn(n, orn) {
  if (!orn) {
    delete n.orn; delete n.ornAcc;
    if (n.markOff) { delete n.markOff.orn; if (!Object.keys(n.markOff).length) delete n.markOff; }
    return;
  }
  n.orn = orn;
  if (n.ornAcc) {
    const oa = {};
    for (const k of ORN_AUX[orn] || []) if (n.ornAcc[k]) oa[k] = n.ornAcc[k];
    if (Object.keys(oa).length) n.ornAcc = oa; else delete n.ornAcc;
  }
}

/** Süslemeyi verilen notaların hepsine koyar; hepsinde varsa kaldırır. Değişen nota sayısını döndürür. */
export function ornToNotes(doc, ids, orn) {
  const notes = doc.symbols.filter(s => ids.includes(s.id) && s.type === 'note');
  if (!notes.length) return 0;
  const all = notes.every(n => n.orn === orn);
  notes.forEach(n => setOrn(n, all ? null : orn));
  return notes.length;
}

/** Artikülasyonu verilen notaların hepsine ekler; hepsinde varsa kaldırır. Değişen nota sayısını döndürür. */
export function articToNotes(doc, ids, kind) {
  const notes = doc.symbols.filter(s => ids.includes(s.id) && s.type === 'note');
  if (!notes.length) return 0;
  const all = notes.every(n => (n.artic || []).includes(kind));
  notes.forEach(n => toggleArtic(n, kind, !all));
  return notes.length;
}
