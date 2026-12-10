// Çok partili eserler: parti modeli, migrate, çalgı kataloğu, parti ekleme/silme/taşıma.
import { newDoc, migrate, keyPos, diatonic, CLEFS } from '../js/model.js';
import { toSingleStaff } from '../js/layout.js';
import { INSTRUMENTS, instrument, FAMILIES } from '../js/instruments.js';
import { isMulti, isGlobal, partOf, partStaves, partName, partTranspose, addPart, removePart, movePart, copyKeysig, fifthsOf, mapOfFifths, rehomeGlobals, staffRows, setHidden, focusPart, addGroup, updateGroup, removeGroup } from '../js/parts.js';
import { keyMapOf, keyAccsFromMap, clefAt } from '../js/model.js';

let pass = 0, fail = 0;
const check = (n, g, w) => { if (JSON.stringify(g) === JSON.stringify(w)) pass++; else { fail++; console.log(`✗ ${n}\n   beklenen: ${JSON.stringify(w)}\n   gelen:    ${JSON.stringify(g)}`); } };

// --- yeni ve eski belgeler ---
const d0 = newDoc('scroll');
check('yeni kaydırmalı eser tek partili', [d0.parts.length, d0.staves[0].part, d0.parts[0].instr], [1, 'p1', 'melodi']);
check('tek partili eser çok partili değil', isMulti(d0), false);
check('satırlı eserde parti yok', newDoc().parts, undefined);
const old = migrate({ version: 2, layout: 'scroll', staves: [{ clef: 'bass' }], symbols: [], nextId: 1 });
check('eski kaydırmalı eser migrate ile tek parti alır', [old.parts.map(p => p.id), old.staves[0].part, old.staves[0].clef, old.groups], [['p1'], 'p1', 'bass', []]);
const oldLines = migrate({ version: 2, layout: 'lines', staves: [{ clef: 'treble' }, { clef: 'treble' }], symbols: [], nextId: 1 });
check('eski satırlı eser değişmez', [oldLines.parts, oldLines.staves.length], [undefined, 2]);
check('migrate iki kez çalışınca bozulmaz', migrate(JSON.parse(JSON.stringify(old))).parts.length, 1);
const conv = newDoc(); conv.staves = [{ clef: 'treble' }, { clef: 'treble' }];
let cid = 0; toSingleStaff(conv, () => 'c' + cid++);
check('satırlıdan tek porteye geçen eser parti alır', [conv.parts.length, conv.staves[0].part], [1, 'p1']);

// --- alto / tenor anahtarı ---
check('alto anahtarında orta çizgi Do4', diatonic('alto', 4), 4 * 7);
check('tenor anahtarında dördüncü çizgi Do4', diatonic('tenor', 6), 4 * 7);
check('alto donanım yerleri (Fa#, Si♭)', [keyPos(3, 'sharp', 'alto'), keyPos(6, 'flat', 'alto')], [7, 3]);
check('tenor diyez sırası', [3, 0, 4, 1, 5, 2, 6].map(l => keyPos(l, 'sharp', 'tenor')), [2, 6, 3, 7, 4, 8, 5]);
check('tenor bemol sırası', [6, 2, 5, 1, 4, 0, 3].map(l => keyPos(l, 'flat', 'tenor')), [5, 8, 4, 7, 3, 6, 2]);
check('sol ve fa anahtarı yerleri değişmedi', [keyPos(3, 'sharp', 'treble'), keyPos(3, 'sharp', 'bass'), keyPos(6, 'flat', 'bass')], [8, 6, 2]);

// --- katalog ---
check('katalog kimlikleri tekil', new Set(INSTRUMENTS.map(i => i.id)).size, INSTRUMENTS.length);
check('her çalgının ailesi ve anahtarları geçerli', INSTRUMENTS.filter(i => !FAMILIES.some(f => f.id === i.family) || !i.clefs.length || i.clefs.some(c => !CLEFS[c])).map(i => i.id), []);
check('bilinmeyen çalgı melodi sayılır', instrument('yok').id, 'melodi');
check('Si♭ klarnet göçürmesi', partTranspose({ instr: 'clarinet-bb' }), { chromatic: -2, diatonic: -1 });
check('kemanın göçürmesi yok', partTranspose({ instr: 'violin' }), { chromatic: 0, diatonic: 0 });

// --- parti ekleme ---
const q = newDoc('scroll');
q.parts[0] = { id: 'p1', instr: 'violin', name: 'Keman I', abbr: 'Kmn. I' };
q.symbols = [
  { id: 'n1', type: 'note', staff: 0, x: 10, dur: 'q', heads: [{ p: 4 }] },
  { id: 'b1', type: 'bar', staff: 0, x: 14, kind: 'single' },
];
q.nextId = 3;
const vla = addPart(q, 'viola');
const pno = addPart(q, 'piano');
check('parti eklenince porteler açılır', q.staves.map(s => [s.clef, s.part]), [['treble', 'p1'], ['alto', vla.id], ['treble', pno.id], ['bass', pno.id]]);
check('çok partili eser', isMulti(q), true);
check('piyanonun iki portesi', partStaves(q, pno.id), [2, 3]);
check('partinin adı ve kısa adı', [partName(partOf(q, 1)), partName(partOf(q, 1), true), partName(partOf(q, 3))], ['Viyola', 'Vla.', 'Piyano']);
check('adsız melodi partisi', partName(d0.parts[0]), '');
const cl = addPart(q, 'clarinet-bb', { at: 0 });
check('başa eklenen parti: porteler kayar', q.staves.map(s => s.part), [cl.id, 'p1', vla.id, pno.id, pno.id]);
check('başa eklenince nota kendi portesinde kalır', q.symbols.find(s => s.id === 'n1').staff, 1);
check('ölçü çizgisi partisyon işareti olarak en üstte kalır', q.symbols.find(s => s.id === 'b1').staff, 0);
check('göçürme partiye kopyalanır', [q.parts[0].transpose, q.parts[0].program], [{ chromatic: -2, diatonic: -1 }, 71]);

// --- partisyon işaretleri ---
check('partisyon işaretleri', [
  { type: 'bar' }, { type: 'timesig' }, { type: 'volta' }, { type: 'nav' }, { type: 'text', text: 'X', reh: true }, { type: 'text', text: '♩ = 80' },
  { type: 'text', text: 'rit.' }, { type: 'text', text: 'p' }, { type: 'text', text: 'dolce' }, { type: 'note' }, { type: 'keysig' }, { type: 'clef' }, { type: 'hairpin' },
].map(isGlobal), [true, true, true, true, true, true, true, false, false, false, false, false, false]);

// --- taşıma ve silme ---
q.groups = [{ kind: 'bracket', first: cl.id, last: vla.id, bar: true }];
q.symbols.push({ id: 'n2', type: 'note', staff: 2, x: 10, dur: 'q', heads: [{ p: 4 }] }); // viyola
movePart(q, cl.id, 3); // klarnet sona
check('taşınınca parti ve porte sırası', [q.parts.map(p => p.id), q.staves.map(s => s.part)], [['p1', vla.id, pno.id, cl.id], ['p1', vla.id, pno.id, pno.id, cl.id]]);
check('taşınınca notalar partileriyle gider', [q.symbols.find(s => s.id === 'n1').staff, q.symbols.find(s => s.id === 'n2').staff], [0, 1]);
check('ölçü çizgisi yine en üstte', q.symbols.find(s => s.id === 'b1').staff, 0);
check('taşınınca grup sırası düzelir (viyoladan klarnete)', [q.groups[0].first, q.groups[0].last], [vla.id, cl.id]);
removePart(q, 'p1');
check('silinen partinin notaları gider, ölçü çizgisi kalır', q.symbols.map(s => [s.id, s.staff]).sort(), [['b1', 0], ['n2', 0]]);
check('grup dışındaki parti silinince grup değişmez', [q.groups[0].first, q.groups[0].last], [vla.id, cl.id]);
removePart(q, vla.id);
check('grubun ilk partisi silinince sonraki parti ilk olur', [q.groups[0].first, q.groups[0].last], [pno.id, cl.id]);
check('son kalan parti silinmez', (() => { const r = newDoc('scroll'); return [removePart(r, 'p1'), r.parts.length]; })(), [false, 1]);
removePart(q, pno.id);
check('tek parti kalınca grup kalır mı', [q.parts.length, q.groups.length], [1, 1]);

// --- donanımın bütün partilere kopyalanması (kalemle yazılınca) ---
check('beşli sayısı: Re majör, Fa majör, boş, koma', [fifthsOf({ 3: 'sharp', 0: 'sharp' }), fifthsOf({ 6: 'flat' }), fifthsOf({}), fifthsOf({ 6: 'b1' })], [2, -1, 0, null]);
check('sıra dışı diyezler olağan donanım değil', fifthsOf({ 0: 'sharp' }), null);
check('beşli sayısından harita', [mapOfFifths(3), mapOfFifths(-2)], [{ 3: 'sharp', 0: 'sharp', 4: 'sharp' }, { 6: 'flat', 2: 'flat' }]);
{
  const d = newDoc('scroll');
  d.parts[0] = { id: 'p1', instr: 'violin', name: 'Keman', abbr: 'Kmn.' };
  for (const i of ['viola', 'clarinet-bb', 'horn-f', 'cello', 'ney']) addPart(d, i);
  let n = 0; const nid = () => 'k' + n++;
  const fifths = k => { const ks = d.symbols.find(s => s.staff === k && s.type === 'keysig' && s.x < 7); return ks ? fifthsOf(keyMapOf(ks, clefAt(d, k, ks.x))) : 0; };
  const ks = { id: 'src', type: 'keysig', staff: 0, x: 4, accs: keyAccsFromMap({ 3: 'sharp', 0: 'sharp' }, 'treble') };
  d.symbols.push(ks);
  const made = copyKeysig(d, ks, nid);
  check('Re majör bütün partilere: viyola, Si♭ klarnet Mi, Fa korno La, viyolonsel, ney', d.staves.map((_, k) => fifths(k)), [2, 2, 4, 3, 2, 2]);
  check('beş porteye kopya', made.length, 5);
  const vla = d.symbols.find(s => s.staff === 1 && s.type === 'keysig');
  check('viyolada alto anahtarının yerleri', vla.accs, keyAccsFromMap({ 3: 'sharp', 0: 'sharp' }, 'alto'));
  // viyolada yeniden yazılan donanım (Sol majör) ötekilerin yerine geçer, kimlikleri aynı kalır
  const before = d.symbols.find(s => s.staff === 4 && s.type === 'keysig').id;
  vla.accs = keyAccsFromMap({ 3: 'sharp' }, 'alto');
  copyKeysig(d, vla, nid);
  check('viyoladan Sol majör', d.staves.map((_, k) => fifths(k)), [1, 1, 3, 2, 1, 1]);
  check('donanım yenilenir, yenisi eklenmez', [d.symbols.filter(s => s.type === 'keysig').length, d.symbols.find(s => s.staff === 4 && s.type === 'keysig').id], [6, before]);
  // Si♭ majör: klarnette donanımsız (satır başı donanımı kalkar)
  ks.accs = keyAccsFromMap({ 6: 'flat', 2: 'flat' }, 'treble');
  copyKeysig(d, ks, nid);
  check('Si♭ majör: klarnet donanımsız, korno Fa majör', [fifths(2), fifths(3), d.symbols.some(s => s.staff === 2 && s.type === 'keysig')], [0, -1, false]);
  // satır ortasında Do majöre dönüş: klarnette Re majör (yeni donanım), kemanda yok
  const mid = { id: 'mid', type: 'keysig', staff: 0, x: 30, accs: keyAccsFromMap({ 6: 'flat', 2: 'flat' }, 'treble').map(a => ({ ...a, acc: 'natural' })) };
  d.symbols.push(mid);
  copyKeysig(d, mid, nid);
  const midOf = k => d.symbols.find(s => s.staff === k && s.type === 'keysig' && s.x === 30);
  check('satır ortası: klarnet Re majör, viyolada natürel', [fifthsOf(keyMapOf(midOf(2), 'treble')), midOf(1).accs.map(a => a.acc)], [2, ['natural', 'natural']]);
  check('korno satır ortasında Do majör yerine Sol majör', fifthsOf(keyMapOf(midOf(3), 'treble')), 1);
  // gösterilemeyen: Do diyez majör (7 diyez) klarnette 9 diyez olurdu → klarnet değişmez
  ks.accs = keyAccsFromMap(mapOfFifths(7), 'treble');
  copyKeysig(d, ks, nid);
  check('yediden çok arızalı göçürme yapılmaz', [fifths(1), fifths(2)], [7, 0]);
  // AEU koma arızası: göçürmesiz partilere olduğu gibi, göçürenlere hiç
  ks.accs = [{ p: 4, acc: 'b1' }];
  copyKeysig(d, ks, nid);
  check('koma arızalı donanım: viyola ve neyde var, klarnette yok', [keyMapOf(d.symbols.find(s => s.staff === 1 && s.x < 7 && s.type === 'keysig'), 'alto'), keyMapOf(d.symbols.find(s => s.staff === 5 && s.x < 7 && s.type === 'keysig'), 'treble'), fifths(2)], [{ 6: 'b1' }, { 6: 'b1' }, 0]);
  check('tek partili eserde kopya yok', copyKeysig(newDoc('scroll'), { type: 'keysig', staff: 0, x: 4, accs: [] }, nid), []);
  // alt portede yazılan ölçü çizgisi en üst porteye taşınır
  d.symbols.push({ id: 'bb', type: 'bar', staff: 3, x: 20, kind: 'single' }, { id: 'nn', type: 'note', staff: 3, x: 18, dur: 'q', heads: [{ p: 4 }] });
  rehomeGlobals(d);
  check('ölçü çizgisi partisyona: en üst portede, nota yerinde', [d.symbols.find(s => s.id === 'bb').staff, d.symbols.find(s => s.id === 'nn').staff], [0, 3]);
}

// --- görünürlük (gizle / odakla) ve gruplar ---
{
  const d = newDoc('scroll');
  check('tek partili eserde satır = porte', staffRows(d), { row: [0], staffAt: [0] });
  check('tek kalan parti gizlenmez', setHidden(d, 'p1', true), false);
  addPart(d, 'piano'); addPart(d, 'cello'); // porteler: p1 | p2 p2 | p3
  check('gizli yoksa satırlar porteler', staffRows(d).staffAt, [0, 1, 2, 3]);
  check('piyano gizlenir', setHidden(d, 'p2', true), true);
  check('gizli partinin porteleri satırsız, alttaki yukarı kayar', staffRows(d), { row: [0, -1, -1, 1], staffAt: [0, 3] });
  check('aynı durumu yeniden yazmak değişiklik değil', setHidden(d, 'p2', true), false);
  check('odakla: yalnız o parti görünür', [focusPart(d, 'p3'), d.parts.map(p => !!p.hidden)], ['focus', [true, true, false]]);
  check('odaklanmış partiyi gizlemek olmaz', setHidden(d, 'p3', true), false);
  check('yeniden odakla: hepsi görünür', [focusPart(d, 'p3'), d.parts.map(p => !!p.hidden)], ['all', [false, false, false]]);
  focusPart(d, 'p1');
  removePart(d, 'p1');
  check('görünen tek parti silinince hepsi görünür', d.parts.map(p => !!p.hidden), [false, false]);
  const g = addGroup(d, { kind: 'brace', first: 'p3', last: 'p2' });
  check('grup ters sırada verilse de düzelir', [g.first, g.last, g.bar, d.groups.length], ['p2', 'p3', true, 1]);
  check('grup güncellenir', [updateGroup(d, 0, { kind: 'line', bar: false }), d.groups[0].kind, d.groups[0].bar], [true, 'line', false]);
  check('bilinmeyen partiyle grup kurulmaz', [addGroup(d, { first: 'yok', last: 'p2' }), d.groups.length], [null, 1]);
  check('grup silinir', [removeGroup(d, 0), d.groups.length, removeGroup(d, 3)], [true, 0, false]);
  const m = migrate(JSON.parse(JSON.stringify({ ...d, parts: d.parts.map((p, i) => (i ? { ...p, hidden: true } : p)) })));
  check('gizli bilgisi kaydedilip açılınca korunur', m.parts.map(p => !!p.hidden), [false, true]);
}

console.log(`parts: ${pass} geçti, ${fail} kaldı`);
if (fail) process.exit(1);
