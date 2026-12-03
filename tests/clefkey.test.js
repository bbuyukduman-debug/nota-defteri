// Satır ortasında anahtar ve donanım değişikliği.
import { newDoc, buildEvents, clefAt, keysigAt, keyMapOf, keyAccsFromMap, moveKeyAccs, isHeaderKeysig } from '../js/model.js';
import { toggleClefAfterBar, setKeyAfterBar, removeClef, changesAfter, keyMapBefore, transposeDiatonic } from '../js/edit.js';
import { renderSheet, zonesFor } from '../js/render.js';
import { buildPrintDoc } from '../js/print.js';
import { toMusicXML } from '../js/musicxml.js';
import { importMusicXML } from '../js/importxml.js';
import { checkMeasures, autoBarlines } from '../js/measures.js';

let pass = 0, fail = 0;
const check = (n, g, w) => { if (JSON.stringify(g) === JSON.stringify(w)) pass++; else { fail++; console.log(`✗ ${n}\n   beklenen: ${JSON.stringify(w)}\n   gelen:    ${JSON.stringify(g)}`); } };

let nid = 0;
const newId = () => 'x' + nid++;
// iki ölçülük örnek: 4/4, Sol4 dörtlükler | Sol4 dörtlükler
function sample() {
  const d = newDoc();
  d.system = 'west';
  d.staves = [{ clef: 'treble' }];
  let x = 10, id = 0;
  d.symbols.push({ id: 't', type: 'timesig', staff: 0, x: 5, num: 4, den: 4 });
  for (let m = 0; m < 2; m++) {
    for (let k = 0; k < 4; k++) { d.symbols.push({ id: 'n' + id++, type: 'note', staff: 0, x, dur: 'q', dots: 0, heads: [{ p: 2, acc: null }] }); x += 2.4; }
    d.symbols.push({ id: 'b' + m, type: 'bar', staff: 0, x, kind: 'single' }); x += 1.2;
  }
  return d;
}
const midis = d => buildEvents(d).filter(e => e.kind === 'note').map(e => e.pitches[0].midi);

// --- anahtar değişikliği: sesler korunur ---
{
  const d = sample();
  const before = midis(d);
  const bar = d.symbols.find(s => s.id === 'b0');
  const c = toggleClefAfterBar(d, bar, newId);
  check('Fa anahtarı eklendi', c && c.clef, 'bass');
  check('anahtar çizginin ardında', c.x > bar.x, true);
  check('sesler korunur', midis(d), before);
  check('ikinci ölçü notaları Fa anahtarına göre yazıldı', d.symbols.find(s => s.id === 'n4').heads[0].p, 14);
  check('birinci ölçü değişmedi', d.symbols.find(s => s.id === 'n0').heads[0].p, 2);
  check('clefAt', [clefAt(d, 0, 12), clefAt(d, 0, 40)], ['treble', 'bass']);
  check('olaylar anahtarı taşır', buildEvents(d).filter(e => e.kind === 'note').map(e => e.clef), ['treble', 'treble', 'treble', 'treble', 'bass', 'bass', 'bass', 'bass']);
  check('changesAfter bulur', changesAfter(d, bar).clef === c, true);
  check('notalar sağa kaydı', d.symbols.find(s => s.id === 'n4').x > c.x + 1.5, true);
  // kaldır
  const c2 = toggleClefAfterBar(d, bar, newId);
  check('ikinci basış kaldırır', c2, null);
  check('kaldırınca eski yer', d.symbols.find(s => s.id === 'n4').heads[0].p, 2);
  check('kaldırınca ses aynı', midis(d), before);
  check('anahtar sembolü yok', d.symbols.some(s => s.type === 'clef'), false);
  // removeClef doğrudan
  const c3 = toggleClefAfterBar(d, bar, newId);
  removeClef(d, c3);
  check('removeClef ses korur', midis(d), before);
}

// --- donanım değişikliği ---
{
  const d = sample();
  const bar = d.symbols.find(s => s.id === 'b0');
  // ikinci ölçüden itibaren Sol yerine Sol diyez (Fa diyez + Do diyez + Sol diyez: La majör)
  const k = setKeyAfterBar(d, bar, { 3: 'sharp', 0: 'sharp', 4: 'sharp' }, newId);
  check('donanım eklendi', k && k.accs.map(a => a.acc), ['sharp', 'sharp', 'sharp']);
  check('satır ortası donanımı başlık değil', isHeaderKeysig(k), false);
  check('diyez yerleri (sol anahtarı)', k.accs.map(a => a.p), [8, 5, 9]);
  const m = midis(d);
  check('donanım ikinci ölçüden geçerli', [m[0], m[4]], [67, 68]);
  check('keysigAt', keysigAt(d, 0, 40) === k, true);
  check('keyMapBefore', keyMapBefore(d, 0, 40), { 0: 'sharp', 3: 'sharp', 4: 'sharp' });
  // düzenle: yalnız Fa diyez kalsın → Do ve Sol için natürel
  const k2 = setKeyAfterBar(d, bar, { 3: 'sharp' }, newId);
  check('aynı sembol düzenlendi', k2 === k, true);
  check('aynı yerde tek donanım', d.symbols.filter(s => s.type === 'keysig').length, 1);
  // önceki donanım boştu: natürel gerekmez
  check('yalnız Fa diyez', k.accs, [{ p: 8, acc: 'sharp' }]);
  check('Sol arızasız', midis(d)[4], 67);
  // ikinci çizgide donanım kaldır → natürel yazılır
  const bar2 = d.symbols.find(s => s.id === 'b1');
  d.symbols.push({ id: 'n9', type: 'note', staff: 0, x: bar2.x + 1.5, dur: 'q', dots: 0, heads: [{ p: 1, acc: null }] }); // Fa4
  const k3 = setKeyAfterBar(d, bar2, {}, newId);
  check('natürel ile iptal', k3 && k3.accs, [{ p: 8, acc: 'natural' }]);
  check('iptalden sonra Fa natürel', midis(d).pop(), 65);
  check('keyMapOf natürelleri atar', keyMapOf(k3, 'treble'), {});
  // önceki donanımla aynı → kaldırılır
  const k4 = setKeyAfterBar(d, bar2, { 3: 'sharp' }, newId);
  check('aynı donanım: değişiklik kalkar', [k4, d.symbols.includes(k3)], [null, false]);
}

// --- anahtar + donanım birlikte, AEU ---
{
  const d = sample();
  d.system = 'aeu';
  const bar = d.symbols.find(s => s.id === 'b0');
  const c = toggleClefAfterBar(d, bar, newId);
  const k = setKeyAfterBar(d, bar, { 6: 'b1', 2: 'b1' }, newId);
  check('donanım anahtarın ardında', k.x > c.x, true);
  check('Fa anahtarında koma bemol yerleri', k.accs.map(a => a.p), [2, 5]);
  check('changesAfter ikisini de bulur', [changesAfter(d, bar).clef === c, changesAfter(d, bar).keysig === k], [true, true]);
  // anahtar kaldırılınca donanım arızaları da Sol anahtarı yerlerine taşınır
  removeClef(d, c);
  check('donanım yerleri taşındı', k.accs.map(a => a.p), [4, 7]);
  check('moveKeyAccs', moveKeyAccs([{ p: 4, acc: 'flat' }, { p: 8, acc: 'sharp' }], 'treble', 'bass'), [{ p: 2, acc: 'flat' }, { p: 6, acc: 'sharp' }]);
  check('keyAccsFromMap', keyAccsFromMap({ 6: 'b1', 2: 'b1' }, 'treble'), [{ p: 4, acc: 'b1' }, { p: 7, acc: 'b1' }]);
}

// --- transpoze anahtar değişikliğinden sonra doğru anahtarla ---
{
  const d = sample();
  const bar = d.symbols.find(s => s.id === 'b0');
  toggleClefAfterBar(d, bar, newId);
  const before = midis(d);
  transposeDiatonic(d, ['n4'], 1);
  const after = midis(d);
  check('Fa anahtarında bir basamak (Sol→La)', after[4] - before[4], 2);
}

// --- çizim ---
{
  const d = sample();
  const bar = d.symbols.find(s => s.id === 'b0');
  const c = toggleClefAfterBar(d, bar, newId);
  const k = setKeyAfterBar(d, bar, { 3: 'sharp' }, newId);
  const { svg, layouts } = renderSheet(d, 80, {});
  check('anahtar çizildi', svg.includes(`data-id="${c.id}"`), true);
  check('donanım satır içinde çizildi', svg.includes(`data-id="${k.id}"`), true);
  check('anahtar geometrisi', layouts[0].geoms.get(c.id).type, 'clef');
  check('donanım geometrisi yerinde', Math.abs(layouts[0].geoms.get(k.id).items[0].x - k.x) < 0.01, true);
  // ikinci satır, üst satırın son (satır ortası) donanımını miras alır
  d.staves.push({ clef: 'treble' });
  const z = zonesFor(d, 1);
  check('sonraki satır yeni donanımı gösterir', [z.inherited, z.items.map(a => a.acc)], [true, ['sharp']]);
}

// --- ölçü denetimi ve otomatik çizgi anahtarı sayar ---
{
  const d = sample();
  const bar = d.symbols.find(s => s.id === 'b0');
  toggleClefAfterBar(d, bar, newId);
  check('ölçüler hâlâ doğru', checkMeasures(d).map(m => m.status), ['ok', 'ok']);
  // otomatik çizgi anahtarın soluna konur
  const d2 = sample();
  d2.symbols = d2.symbols.filter(s => s.type !== 'bar');
  d2.symbols.push({ id: 'c', type: 'clef', staff: 0, x: d2.symbols.find(s => s.id === 'n4').x - 1.2, clef: 'bass' });
  autoBarlines(d2, newId);
  const ab = d2.symbols.find(s => s.type === 'bar' && s.auto);
  check('otomatik çizgi anahtardan önce', ab && ab.x < d2.symbols.find(s => s.id === 'c').x, true);
}

// --- yazdırma ---
{
  const d = sample();
  const bar = d.symbols.find(s => s.id === 'b0');
  toggleClefAfterBar(d, bar, newId);
  setKeyAfterBar(d, bar, { 3: 'sharp' }, newId);
  const p = buildPrintDoc(d);
  check('yazdırmada anahtar satır içinde', p.symbols.filter(s => s.type === 'clef').length, 1);
  check('yazdırmada satır içi donanım', p.symbols.filter(s => s.type === 'keysig' && !isHeaderKeysig(s)).length, 1);
  check('yazdırma sesleri aynı', midis(p), midis(d));
  // ölçü anahtar değişikliğiyle başlayan satır: değişiklik satır başına alınır
  const d3 = sample();
  const b = d3.symbols.find(s => s.id === 'b0');
  toggleClefAfterBar(d3, b, newId);
  // ikinci ölçüyü yeni satıra taşı (elle yazılmış ikinci satır gibi)
  d3.staves.push({ clef: 'treble' });
  for (const s of d3.symbols) if (s.x > b.x) { s.staff = 1; s.x -= b.x - 8; }
  check('kaynakta sesler', midis(d3).length, 8);
  const p3 = buildPrintDoc(d3);
  check('yazdırma sesleri aynı (satır başı)', midis(p3), midis(d3));
}

// --- MusicXML ---
{
  const d = sample();
  const bar = d.symbols.find(s => s.id === 'b0');
  toggleClefAfterBar(d, bar, newId);
  setKeyAfterBar(d, bar, { 3: 'sharp' }, newId);
  const xml = toMusicXML(d);
  check('Fa anahtarı yazıldı', /<clef><sign>F<\/sign><line>4<\/line><\/clef>/.test(xml), true);
  check('donanım değişikliği yazıldı', /<fifths>1<\/fifths>/.test(xml), true);
  const back = importMusicXML(xml).doc;
  check('geri okununca sesler aynı', midis(back), midis(d));
  // natürel iptal: donanımsıza dönüş fifths 0
  setKeyAfterBar(d, d.symbols.find(s => s.id === 'b1'), {}, newId);
  d.symbols.push({ id: 'z', type: 'note', staff: 0, x: d.symbols.find(s => s.id === 'b1').x + 3, dur: 'q', dots: 0, heads: [{ p: 1, acc: null }] });
  const xml2 = toMusicXML(d);
  check('donanımsıza dönüş', /<fifths>0<\/fifths>/.test(xml2), true);
}

console.log(`\nAnahtar/donanım değişikliği: ${pass} geçti, ${fail} kaldı`);
process.exit(fail ? 1 : 0);
