// Tanıma kaydı 18.12 (2): Samsung'da "Ölçü bitince" ile yazılan eserde geri alınan tanımalar.
import fs from 'node:fs';
import assert from 'node:assert';
import { recognizeGroup, createPDollar, setProfile } from '../js/recognizer.js';
import { newDoc } from '../js/model.js';
import { applyBeam } from '../js/edit.js';

const ink = JSON.parse(fs.readFileSync(new URL('./data/kayit-20261218c.json', import.meta.url), 'utf8'));
const pts = k => ink[k].map(s => s.map(([x, y]) => ({ x, y })));
const ctxOf = (o = {}) => ({ notes: [], pd: createPDollar([]), system: 'aeu', symbols: [], headerEnd: 10.8, timesigs: [], keysigs: [], bars: [], barsInfo: [], voltas: [], accMarks: [], ...o });
const notesOf = r => r.ops.filter(o => o.op === 'addNotes').flatMap(o => o.notes.map(n => n.dur + (n.dots ? '.' : '') + n.heads.map(h => h.p + (h.acc || '')).join('+'))).join(' ');

// küçük üst kancalı, dibi sola uzun düz giden üçleme "3"ü: "2" okunup "2. son" (volta) sanılıyordu
const pd = createPDollar([]);
const digits = ['n0', 'n1', 'n2', 'n3', 'n4', 'n5', 'n6', 'n7', 'n8', 'n9'];
for (const k of [3028, 3102, 3114, 3126, 3161]) assert.strictEqual(pd.recognize(pts(k), digits).name, 'n3', k + ' rakam 3');

const want = {
  3085: 'h9', 3089: 'h9', 3142: 'h9', 3144: 'h9', // küçük, temiz yuvarlak boş baş: kişisel dolgu ayarıyla dörtlük sanılıyordu
  3122: '1610 1610 169', 3125: '1610 1610 169', // ilk notanın tire başı sap tepesinde: natürel sanılıyordu
  2986: '3211 3210 329 168', // kirişli notada sapın 0,75 üstündeki tire baş (ilki ek çizginin üstünde: si)
  3044: '1611 1610 169 1612',
  // tiz bölge: ek çizgi + onu kesen / üstüne oturan eğik tire baş; çizgi baş sanılıp perde kayıyordu
  3008: '1610 169 168', // la: eğik baş ek çizgiyi ortasından keser (kullanıcı karalayarak düzeltmişti)
  3033: '169 1610 1611 1612', // si: baş çizginin üstünde; do: iki ek çizgi, baş üsttekinde
  2968: '1611 1610 169 1612',
  3113: '1613 1611 1610',
};
for (const prof of [null, { fill: 1.05, stemMin: 1.57, dotMax: 0.61 }]) {
  setProfile(prof);
  for (const [k, w] of Object.entries(want)) assert.strictEqual(notesOf(recognizeGroup(pts(k), ctxOf())), w, k + (prof ? ' (kişisel ayar)' : ''));
}
setProfile(null);

// iki ayrı 4'lü 16'lık grubunun altına tek uzun çizgi: hepsi 32'lik olur ve tek grupta birleşir
{
  const d = newDoc();
  d.symbols = Array.from({ length: 8 }, (_, i) => ({ id: 'n' + i, type: 'note', staff: 0, x: 8 + i * 1.5, dur: '16', beam: i < 4 ? 'A' : 'B', heads: [{ p: 4 }] }));
  applyBeam(d, d.symbols.map(s => s.id), {}, () => 'b' + d.nextId++);
  assert.deepStrictEqual(d.symbols.map(s => s.dur), Array(8).fill('32'), '16 → 32');
  assert.strictEqual(new Set(d.symbols.map(s => s.beam)).size, 1, 'tek grup');
  // grubun yalnız bir kısmına çekilen çizgi eskisi gibi birleştirir, süreyi değiştirmez
  const e = newDoc();
  e.symbols = Array.from({ length: 4 }, (_, i) => ({ id: 'n' + i, type: 'note', staff: 0, x: 8 + i * 2, dur: '8', beam: i < 2 ? 'A' : 'B', heads: [{ p: 4 }] }));
  applyBeam(e, ['n1', 'n2'], {}, () => 'b' + e.nextId++);
  assert.deepStrictEqual(e.symbols.map(s => s.dur), ['8', '8', '8', '8'], 'kısmi çizgi');
}
console.log('kayit1218c testleri geçti');
