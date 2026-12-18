// Tanıma kaydı 18.12 (1): Sultânîyegâh Zencir beste (Hammamizâde İsmail Dede, "Misâlini ne zemîn-ü zemân görmüşdür")
// kopyalanırken geri alınan tanımalar. Kişisel şablon/ayar yokken (yerel sunucuda deneme) yerleşik tanıyıcıyla.
import fs from 'node:fs';
import assert from 'node:assert';
import { recognizeGroup, createPDollar, setProfile } from '../js/recognizer.js';
import { newDoc, mergeUsulTimesig } from '../js/model.js';

const ink = JSON.parse(fs.readFileSync(new URL('./data/kayit-20261218b.json', import.meta.url), 'utf8'));
const pts = k => ink[k].map(s => s.map(([x, y]) => ({ x, y })));
const ZONES = { keyStart: 3.4, keyEnd: 7.4, timeStart: 7.4, timeEnd: 10.8, musicStart: 10.8 };
const ctxOf = (o = {}) => ({ notes: [], pd: createPDollar([]), system: 'aeu', symbols: [], headerEnd: 10.8, timesigs: [], keysigs: [], bars: [], barsInfo: [], voltas: [], accMarks: [], ...o });
const notesOf = r => r.ops.filter(o => o.op === 'addNotes').flatMap(o => o.notes.map(n => n.dur + (n.dots ? '.' : '') + n.heads.map(h => h.p + (h.acc || '')).join('+'))).join(' ');
const sym = r => r.ops.map(o => o.op === 'addSymbol' ? `${o.symbol.type}:${o.symbol.dur || o.symbol.kind || (o.symbol.num + '/' + o.symbol.den)}` : o.op).join(' ');

const wantNotes = {
  628: 'q3 q6', // önce iki baş, sonra saplar: yukarı saplı sol'ün tire başı koma bemolü sanılıyordu
  646: 'q6 87 q6 q5', // aşağı saplı sekizliğin dipteki kanca bayrağı atılıyordu
  651: 'q6 87', // kanca ikinci baş sanılıyordu (akor)
  676: 'q.6 85', // noktalı dörtlük + "L" sekizlik
  682: 'q.6 85',
  679: '85', 685: '85', 688: '85', // tek başına "L" sekizlik: dörtlük / bemol / diyez sanılıyordu
  703: '8.3 162 81 83 q2', // ~35° dik kiriş (mi'den sol'e) kiriş sayılmıyordu
};
for (const prof of [null, { fill: 1.05, stemMin: 1.57, dotMax: 0.61 }]) {
  setProfile(prof);
  const tag = prof ? ' (kişisel ayar)' : '';
  for (const [k, w] of Object.entries(wantNotes)) assert.strictEqual(notesOf(recognizeGroup(pts(k), ctxOf())), w, k + tag);
  // "ζ" biçimli dörtlük sus (tepede sağa düz çizgi + zikzak): onaltılık/sekizlik sus sanılıyordu
  for (const k of [697, 716, 717, 721]) assert.strictEqual(sym(recognizeGroup(pts(k), ctxOf())), 'rest:q', k + tag);
  // 0,26–0,29 aralık boyunda kısa çentikli kesik ölçü çizgisi: koma diyezi / dörtlük sus sanılıyordu
  for (const k of [669, 672, 674, 709]) assert.strictEqual(sym(recognizeGroup(pts(k), ctxOf())), 'bar:dashed', k + tag);
  // sağ üstten başlayan dar "8": 88/4 → 50/4, 80/4
  assert.strictEqual(sym(recognizeGroup(pts(620), ctxOf({ zones: ZONES }))), 'timesig:88/4', '620' + tag);
  assert.strictEqual(sym(recognizeGroup(pts(616), ctxOf({ zones: ZONES }))), 'timesig:88/null', '616' + tag);
}
setProfile(null);

// Zencir: (88/4) toplamının hemen sağına kalemle yazılan bölüm ölçüsü 16/4 (birlik + natürel sanılıyordu)
const T = { id: 's2', x: 9.1, num: 88, den: 4, box: { minX: 8.3, maxX: 10.43, minY: 0.2, maxY: 3.9, cx: 9.4 } };
const c1 = ctxOf({ zones: ZONES, timesigs: [T], symbols: [{ id: 's2', box: T.box }] });
const r622 = recognizeGroup(pts(622), c1);
assert.strictEqual(sym(r622), 'timesig:16/null', '622 "16"');
const nb = { minX: 12.02, maxX: 13.39, minY: 0.19, maxY: 1.58, cx: 12.7 };
const r623 = recognizeGroup(pts(623), ctxOf({ zones: ZONES, timesigs: [T, { id: 'n', x: r622.ops[0].symbol.x, num: 16, den: null, box: nb }] }));
assert.ok(r623.ops[0].op === 'modify' && r623.ops[0].id === 'n' && r623.ops[0].changes.den === 4, '623 payda 4');
assert.strictEqual(sym(recognizeGroup([...pts(622), ...pts(623)], c1)), 'timesig:16/4', '622+623');
// satır içinde 20/4'ün sağına (bitişik "16")
const T2 = { id: 's3', x: 10.5, num: 20, den: 4, box: { minX: 9.9, maxX: 11.4, minY: 0.4, maxY: 3.6, cx: 10.6 } };
assert.strictEqual(sym(recognizeGroup(pts(664), ctxOf({ zones: ZONES, timesigs: [T2], symbols: [{ id: 's3', box: T2.box }] }))), 'timesig:16/4', '664');
// toplamın sağındaki ilk nota rakam sanılmaz
assert.strictEqual(notesOf(recognizeGroup(pts(628), c1)), 'q3 q6', '628 ölçü işaretinin yanında');

// uygulamada iki işaret birleşir: soldaki parantezli toplam olur
{
  const d = newDoc('scroll');
  const a = { id: 'a', type: 'timesig', staff: 0, x: 9.1, num: 88, den: 4 }, b = { id: 'b', type: 'timesig', staff: 0, x: 12.7, num: 16, den: 4 };
  d.symbols.push(a, b);
  const u = mergeUsulTimesig(d, b);
  assert.ok(u === a && a.num === 16 && a.den === 4 && a.total.num === 88 && a.total.den === 4 && !d.symbols.includes(b), 'birleşme');
  // arada nota varsa ölçü değişimidir
  const d2 = newDoc('scroll');
  d2.symbols.push({ id: 'a', type: 'timesig', staff: 0, x: 9.1, num: 88, den: 4 }, { id: 'n', type: 'note', staff: 0, x: 11, dur: 'q', heads: [{ p: 4 }] }, { id: 'b', type: 'timesig', staff: 0, x: 12.7, num: 16, den: 4 });
  assert.strictEqual(mergeUsulTimesig(d2, d2.symbols[2]), null, 'arada nota');
  // paydası henüz yazılmamışsa beklenir
  const d3 = newDoc('scroll');
  d3.symbols.push({ id: 'a', type: 'timesig', staff: 0, x: 9.1, num: 88, den: 4 }, { id: 'b', type: 'timesig', staff: 0, x: 12.7, num: 16, den: null });
  assert.strictEqual(mergeUsulTimesig(d3, d3.symbols[1]), null, 'payda bekleniyor');
}
console.log('kayit1218b testleri geçti');
