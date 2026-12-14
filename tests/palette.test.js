// İşaret paleti: öğeler mevcut sembol türlerine dönüşür; artikülasyon notaya iliştirilir.
import { PALETTE_TABS, paletteItem, applyMark, articToNotes, ornToNotes, snapX, noteNear } from '../js/palette.js';
import { DYNAMICS } from '../js/model.js';
let pass = 0, fail = 0;
const check = (n, g, w) => { if (JSON.stringify(g) === JSON.stringify(w)) pass++; else { fail++; console.log(`✗ ${n}\n   beklenen: ${JSON.stringify(w)}\n   gelen:    ${JSON.stringify(g)}`); } };
const mk = () => ({ nextId: 10, symbols: [
  { id: 'n1', type: 'note', staff: 0, x: 10, heads: [{ p: 4 }], dur: 'q', dots: 0 },
  { id: 'n2', type: 'note', staff: 0, x: 14, heads: [{ p: 6 }], dur: 'q', dots: 0, artic: ['staccato'] },
  { id: 'r1', type: 'rest', staff: 0, x: 18, dur: 'q' },
] });
const nid = d => () => 's' + (d.nextId++);
const find = (tab, pred) => PALETTE_TABS.find(t => t.id === tab).items.find(pred);

check('sekmeler', PALETTE_TABS.map(t => t.id), ['dyn', 'artic', 'orn', 'chord', 'tempo', 'part', 'more']);
const keys = PALETTE_TABS.flatMap(t => t.items.map(i => i.key));
check('anahtarlar tekil', keys.filter((k, i) => keys.indexOf(k) !== i), []);
check('anahtarla bulunur', paletteItem(keys[3]).key, keys[3]);
check('bilinmeyen anahtar', paletteItem('yok'), null);
check('nüanslar tanınan nüans', PALETTE_TABS[0].items.filter(i => i.dyn).every(i => DYNAMICS.includes(i.text)), true);

check('yakına oturur', snapX(mk(), 0, 10.9), 10);
check('uzaksa yerinde', snapX(mk(), 0, 12.04), 12);
check('sus da hiza', snapX(mk(), 0, 17), 18);
check('yakın nota (sus değil)', noteNear(mk(), 0, 17.5), null);

let d = mk();
let r = applyMark(d, find('dyn', i => i.text === 'mf'), { staff: 0, x: 13.5 }, nid(d));
check('nüans → alt yazı', d.symbols.at(-1), { id: 's10', type: 'text', staff: 0, x: 14, text: 'mf', place: 'below' });
check('sonuç', r, { ok: true, id: 's10' });
d = mk();
applyMark(d, find('dyn', i => i.hair === 'dim' && !i.line), { staff: 0, x: 10.2 }, nid(d));
check('çatal', d.symbols.at(-1), { id: 's10', type: 'hairpin', staff: 0, x: 10, endX: 16, kind: 'dim', place: 'below' });
d = mk();
applyMark(d, find('tempo', i => i.text === '♩ = 88'), { staff: 0, x: 10 }, nid(d));
check('tempo → üst yazı', d.symbols.at(-1), { id: 's10', type: 'text', staff: 0, x: 10, text: '♩ = 88', place: 'above' });
d = mk();
applyMark(d, find('part', i => i.text === 'Meyan'), { staff: 0, x: 10 }, nid(d));
check('bölüm kutulu', d.symbols.at(-1).box, true);

d = mk();
r = applyMark(d, find('artic', i => i.artic === 'accent'), { staff: 0, x: 10.5 }, nid(d));
check('artikülasyon en yakın notaya', [r.ok, d.symbols[0].artic, d.symbols.length], [true, ['accent'], 3]);
d = mk();
r = applyMark(d, find('artic', i => i.artic === 'fermata'), { staff: 0, x: 10, note: d.symbols[1] }, nid(d));
check('bırakılan notaya iliştir (sıra korunur)', d.symbols[1].artic, ['staccato', 'fermata']);
d = mk();
r = applyMark(d, find('artic', i => i.artic === 'tenuto'), { staff: 0, x: 30 }, nid(d));
check('nota yoksa değişmez', [r.ok, JSON.stringify(d) === JSON.stringify(mk())], [false, true]);
d = mk();
r = applyMark(d, find('artic', i => i.artic === 'staccato'), { staff: 0, x: 14 }, nid(d));
check('zaten varsa kaldırır', [r.ok, r.removed, d.symbols[1].artic], [true, true, undefined]);
d = mk();
r = applyMark(d, find('more', i => i.value === 'port'), { staff: 0, x: 10 }, nid(d));
check('portamento notaya', [r.ok, d.symbols[0].gliss], [true, 'port']);
r = applyMark(d, find('more', i => i.value === 'gliss'), { staff: 0, x: 10 }, nid(d));
check('glissando portamentonun yerine', d.symbols[0].gliss, 'gliss');
r = applyMark(d, find('more', i => i.value === 'gliss'), { staff: 0, x: 10 }, nid(d));
check('aynısı kaldırır', [r.removed, 'gliss' in d.symbols[0]], [true, false]);
check('adlar simgesiz', [find('artic', i => i.artic === 'accent').name, find('more', i => i.value === 'gliss').name], ['Aksan', 'Glissando']);

d = mk();
check('kemente ekle', [articToNotes(d, ['n1', 'n2', 'r1'], 'staccato'), d.symbols[0].artic, d.symbols[1].artic, d.symbols[2].artic], [2, ['staccato'], ['staccato'], undefined]);
check('hepsinde varsa kaldır', [articToNotes(d, ['n1', 'n2'], 'staccato'), d.symbols[0].artic, d.symbols[1].artic], [2, undefined, undefined]);
check('notasız seçim', articToNotes(mk(), ['r1'], 'accent'), 0);


// süsleme sekmesi: notaya iliştirilir; aynısı kaldırır, başkası yerini alır, yardımcı ses arızası yeri varsa kalır
check('süslemeler', PALETTE_TABS.find(t => t.id === 'orn').items.map(i => i.orn), ['trill', 'mordent', 'mordentLower', 'turn']);
d = mk();
r = applyMark(d, find('orn', i => i.orn === 'trill'), { staff: 0, x: 10.3 }, nid(d));
check('tril kondu', [r.ok, r.removed, d.symbols[0].orn], [true, false, 'trill']);
d.symbols[0].ornAcc = { up: 'sharp' };
applyMark(d, find('orn', i => i.orn === 'turn'), { staff: 0, x: 10 }, nid(d));
check('grupetto trilin yerine, üst arıza kalır', [d.symbols[0].orn, d.symbols[0].ornAcc], ['turn', { up: 'sharp' }]);
applyMark(d, find('orn', i => i.orn === 'mordentLower'), { staff: 0, x: 10 }, nid(d));
check('ters mordanda üst arıza düşer', [d.symbols[0].orn, d.symbols[0].ornAcc], ['mordentLower', undefined]);
r = applyMark(d, find('orn', i => i.orn === 'mordentLower'), { staff: 0, x: 10 }, nid(d));
check('aynısı kaldırır (süsleme)', [r.removed, 'orn' in d.symbols[0]], [true, false]);
check('notasız yere süsleme konmaz', applyMark(mk(), find('orn', i => i.orn === 'trill'), { staff: 0, x: 30 }, () => 'x').ok, false);
d = mk();
check('kemente süsleme', [ornToNotes(d, ['n1', 'n2', 'r1'], 'mordent'), d.symbols.map(s => s.orn)], [2, ['mordent', 'mordent', undefined]]);
check('hepsinde varsa süsleme kalkar', [ornToNotes(d, ['n1', 'n2'], 'mordent'), d.symbols.map(s => s.orn)], [2, [undefined, undefined, undefined]]);

console.log(`İşaret paleti: ${pass} geçti, ${fail} kaldı`);
if (fail) process.exit(1);
