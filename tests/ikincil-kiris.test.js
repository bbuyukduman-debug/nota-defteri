// İkincil kirişi kır: birinci kiriş bütün grupta sürer, 2. ve 3. kirişler seçili notadan sonra kesilir (sym.bk)
import assert from 'node:assert';
import { newDoc } from '../js/model.js';
import { renderSheet } from '../js/render.js';
import { applyBeam } from '../js/edit.js';
import { toMusicXML } from '../js/musicxml.js';
import { importMusicXML } from '../js/importxml.js';

const mk = (durs, bk = []) => {
  const d = newDoc();
  d.symbols = durs.map((dur, i) => ({ id: 'n' + i, type: 'note', staff: 0, x: 8 + i * 1.6, dur, beam: 'B', heads: [{ p: 9 - (i % 3) }], ...(bk.includes(i) ? { bk: true } : {}) }));
  return d;
};
// kiriş parçalarını say: her parça bir <polygon>
const polys = d => (renderSheet(d, 40, {}).svg.match(/<g class="sym beam[^>]*>(.*?)<\/g>/s) || ['', ''])[1].match(/<polygon/g)?.length || 0;

// 6 onaltılık: kırıksız 2 kiriş çizgisi (2 parça); 3. notadan sonra kırılırsa 1 + 2 + ...
assert.strictEqual(polys(mk(Array(6).fill('16'))), 2, 'kırıksız');
assert.strictEqual(polys(mk(Array(6).fill('16'), [2])), 3, 'kırık: birinci uzun, ikinci iki parça');
// 32'lik: 3 düzey, kırık: 1 + 2 + 2
assert.strictEqual(polys(mk(Array(6).fill('32'), [2])), 7, '32\'lik: elle kırık + kendiliğinden 4\'lü sınır');
// sondaki notada kırık etkisizdir
assert.strictEqual(polys(mk(Array(6).fill('16'), [5])), 2, 'son nota');

// MusicXML: birinci kiriş sürer, ikincisi biter ve yeniden başlar
const xml = toMusicXML(mk(Array(6).fill('16'), [2]));
const nth = (n, k) => { const notes = xml.split('<note>').slice(1); return (notes[n].match(new RegExp(`<beam number="${k}">([^<]*)</beam>`)) || [])[1]; };
assert.deepStrictEqual([0, 1, 2, 3, 4, 5].map(i => nth(i, 1)), ['begin', 'continue', 'continue', 'continue', 'continue', 'end'], '1. kiriş');
assert.deepStrictEqual([0, 1, 2, 3, 4, 5].map(i => nth(i, 2)), ['begin', 'continue', 'end', 'begin', 'continue', 'end'], '2. kiriş');

// içe aktarma: aynı kırık geri gelir
const back = importMusicXML(xml);
const notes = (back.doc || back).symbols.filter(s => s.type === 'note');
assert.deepStrictEqual(notes.map(s => !!s.bk), [false, false, true, false, false, false], 'içe aktarma');

// uzun kiriş çizilince: iki tam vuruşluk grubun altına tek çizgi → birinci kiriş bütün gruba, ikincil kiriş eski gruplarda
const two = (durs, split) => {
  const d = newDoc();
  d.symbols = durs.map((dur, i) => ({ id: 'n' + i, type: 'note', staff: 0, x: 8 + i * 1.6, dur, beam: i < split ? 'A' : 'B', heads: [{ p: 9 }] }));
  applyBeam(d, d.symbols.map(x => x.id), {}, () => 'b' + d.nextId++);
  return d;
};
{
  const d = two(Array(8).fill('16'), 4);
  assert.deepStrictEqual(d.symbols.map(x => x.dur), Array(8).fill('32'), '4+4 onaltılık → otuzikilik');
  assert.deepStrictEqual(d.symbols.map(x => !!x.bk), [false, false, false, true, false, false, false, false], '4+4: bk grup sonunda');
  assert.strictEqual(new Set(d.symbols.map(x => x.beam)).size, 1, 'tek grup');
  assert.strictEqual(polys(d), 5, 'çizim: 1 uzun + 2 + 2');
}
{
  // üçleme sekizlikleri + iki sekizlik: onaltılığa çıkar, birinci kiriş 5 notada sürer
  const d = two(Array(5).fill('8'), 3);
  assert.deepStrictEqual(d.symbols.map(x => x.dur), Array(5).fill('16'), '3+2 sekizlik');
  assert.deepStrictEqual(d.symbols.map(x => !!x.bk), [false, false, true, false, false], '3+2: bk üçlemenin sonunda');
  assert.strictEqual(polys(d), 3, 'çizim: 1 uzun + 2 parça');
}
{
  // iki notaya köprü çizgisi (tam grubu kapsamayan) kırık koymaz
  const d = newDoc();
  d.symbols = Array.from({ length: 4 }, (_, i) => ({ id: 'n' + i, type: 'note', staff: 0, x: 8 + i * 1.6, dur: '16', beam: i < 2 ? 'A' : 'B', heads: [{ p: 9 }] }));
  applyBeam(d, ['n1', 'n2'], {}, () => 'b' + d.nextId++);
  assert.ok(d.symbols.every(x => !x.bk), 'köprü çizgisi');
}
{
  // çizgi ilk üçlemenin kenar notasına değmedi (3'ten 2'si): grup yine tam sayılır (Samsung kaydı 18.12 (3))
  const d = newDoc();
  d.symbols = Array.from({ length: 6 }, (_, i) => ({ id: 'n' + i, type: 'note', staff: 0, x: 8 + i * 1.6, dur: '8', beam: i < 3 ? 'A' : 'B', heads: [{ p: 9 }] }));
  applyBeam(d, ['n1', 'n2', 'n3', 'n4', 'n5'], {}, () => 'b' + d.nextId++);
  assert.deepStrictEqual(d.symbols.map(x => x.dur), Array(6).fill('16'), '2/3 + 3/3 → onaltılık');
  assert.deepStrictEqual(d.symbols.map(x => !!x.bk), [false, false, true, false, false, false], 'üçleme sınırı');
  assert.strictEqual(new Set(d.symbols.map(x => x.beam)).size, 1);
}
{
  // tek kirişli altı notanın iki yarısına ayrı ayrı çizgi: ikincil kirişler ayrı kalır
  const d = newDoc();
  d.symbols = Array.from({ length: 6 }, (_, i) => ({ id: 'n' + i, type: 'note', staff: 0, x: 8 + i * 1.6, dur: '8', beam: 'A', heads: [{ p: 9 }] }));
  applyBeam(d, ['n0', 'n1', 'n2'], {}, () => 'x');
  assert.ok(d.symbols.every(x => !x.bk), 'ilk çizgi: kırık gerekmez');
  applyBeam(d, ['n3', 'n4', 'n5'], {}, () => 'x');
  assert.deepStrictEqual(d.symbols.map(x => x.dur), Array(6).fill('16'), 'iki yarı onaltılık');
  assert.deepStrictEqual(d.symbols.map(x => !!x.bk), [false, false, true, false, false, false], 'ikinci çizgi sınırı kırar');
  assert.strictEqual(polys(d), 3, 'çizim: 1 uzun + 2 parça');
}
{
  // 8 otuzikilik kiriş grubu kendiliğinden 4+4 olur (kullanıcı 18.12): birinci kiriş sürer, 2. ve 3. kesilir
  const d = mk(Array(8).fill('32'));
  assert.strictEqual(polys(d), 5, '8 otuzikilik: 1 uzun + 2 + 2');
  assert.strictEqual(polys(mk(Array(4).fill('32'))), 3, '4 otuzikilik tek grup');
  assert.strictEqual(polys(mk(Array(6).fill('32'))), 5, '6 otuzikilik: 4 + 2');
  const x = toMusicXML(d), n2 = i => (x.split('<note>').slice(1)[i].match(/<beam number="3">([^<]*)<\/beam>/) || [])[1];
  assert.deepStrictEqual([0, 1, 2, 3, 4, 5, 6, 7].map(n2), ['begin', 'continue', 'continue', 'end', 'begin', 'continue', 'continue', 'end'], 'MusicXML 3. kiriş 4+4');
  // onaltılıklar kendiliğinden bölünmez
  assert.strictEqual(polys(mk(Array(8).fill('16'))), 2, '16\'lıklar eskisi gibi');
}
{
  // 16'lık üçleme + iki nota ve iki üçleme: birinci kiriş sürer, ikincisi üçlemelerde kalır (kullanıcı resimleri 18.12)
  const t3 = (durs, tup) => { const d = mk(durs); d.symbols.forEach((x, i) => { if (tup[i]) x.tuplet = tup[i]; }); return d; };
  assert.strictEqual(polys(t3(Array(5).fill('16'), ['t', 't', 't', 0, 0])), 3, '3 + 2: 1 uzun + 2 parça');
  assert.strictEqual(polys(t3(Array(6).fill('16'), ['t', 't', 't', 'u', 'u', 'u'])), 3, '3 + 3: 1 uzun + 2 parça');
  assert.strictEqual(polys(t3(Array(3).fill('16'), ['t', 't', 't'])), 2, 'tek üçleme');
  assert.strictEqual(polys(t3(Array(5).fill('8'), ['t', 't', 't', 0, 0])), 1, '8\'likler bölünmez');
}
console.log('ikincil-kiris testleri geçti');
