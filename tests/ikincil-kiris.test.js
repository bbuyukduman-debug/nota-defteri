// İkincil kirişi kır: birinci kiriş bütün grupta sürer, 2. ve 3. kirişler seçili notadan sonra kesilir (sym.bk)
import assert from 'node:assert';
import { newDoc } from '../js/model.js';
import { renderSheet } from '../js/render.js';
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
assert.strictEqual(polys(mk(Array(6).fill('32'), [2])), 5, '32\'lik');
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
console.log('ikincil-kiris testleri geçti');
