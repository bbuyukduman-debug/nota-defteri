// Tanıma kaydı 19.12 (Sultânîyegâh murabba beste): satır ortasında usûl değişikliği (20/4, 28/4), notanın üstüne yazılan
// çarpma, dönüşü dik çekilmiş tire baş, "16/4"ün "6"sı
import fs from 'node:fs';
import assert from 'node:assert';
import { recognizeGroup, createPDollar, setProfile } from '../js/recognizer.js';

const ink = JSON.parse(fs.readFileSync(new URL('./data/kayit-20261219.json', import.meta.url), 'utf8'));
const pts = k => ink[k].map(s => s.map(([x, y]) => ({ x, y })));
// uygulamada her portenin satır başı alanları vardır; satır ortası onların sağıdır
const ZONES = { keyStart: 3.4, keyEnd: 7.4, timeStart: 7.4, timeEnd: 10.8, musicStart: 10.8 };
const ctxOf = (o = {}) => ({ zones: ZONES, notes: [], pd: createPDollar([]), system: 'aeu', symbols: [], headerEnd: 10.8, timesigs: [], keysigs: [], bars: [], barsInfo: [], voltas: [], accMarks: [], ...o });
const notesOf = r => r.ops.filter(o => o.op === 'addNotes').flatMap(o => o.notes.map(n => n.dur + n.heads.map(h => h.p).join('+'))).join(' ');
const tsOf = r => { const o = r.ops[0]; return o && o.op === 'addSymbol' && o.symbol.type === 'timesig' ? `${o.symbol.num}/${o.symbol.den}` : r.label; };

for (const prof of [null, { fill: 1.05, stemMin: 1.57, dotMax: 0.61 }]) {
  setProfile(prof);
  const tag = prof ? ' (kişisel ayar)' : '';
  // ölçü çizgisinden önce, notaların arasına yazılan "20/4" birlik + bakiye diyezi sanılıyordu
  for (const k of [3474, 3476, 3620]) assert.strictEqual(tsOf(recognizeGroup(pts(k), ctxOf())), '20/4', k + tag);
  // önce pay ("20", "28"), sonra payda: pay bekleyen ölçü işareti olur, "4" ona eklenir
  for (const [k, d] of [[3607, 3608], [3690, 3691]]) {
    const r = recognizeGroup(pts(k), ctxOf());
    assert.strictEqual(r.ops[0] && r.ops[0].op, 'addSymbol', k + tag);
    const s = r.ops[0].symbol;
    assert.strictEqual(s.den, null, k + ' payda' + tag);
    const all = pts(k).flat(), xs = all.map(q => q.x), ys = all.map(q => q.y);
    const box = { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) };
    const rd = recognizeGroup(pts(d), ctxOf({ timesigs: [{ id: 't', x: s.x, num: s.num, den: null, box }] }));
    assert.deepStrictEqual(rd.ops[0] && rd.ops[0].changes, { den: 4 }, d + tag);
  }
  assert.strictEqual(recognizeGroup(pts(3607), ctxOf()).ops[0].symbol.num, 20, '3607 pay' + tag);
  assert.strictEqual(recognizeGroup(pts(3690), ctxOf()).ops[0].symbol.num, 28, '3690 pay' + tag);
  // satır başında "16/4": "6" "9" sanılıyordu
  assert.strictEqual(tsOf(recognizeGroup(pts(3405), ctxOf({ zones: { keyStart: 3.4, keyEnd: 7.4, timeStart: 7.4, timeEnd: 12, musicStart: 12 } }))), '16/4', '3405' + tag);
  // kesik çizgili çarpma var olan notanın üstüne yazıldı: akora eklenen baş değil, o notanın çarpması
  for (const k of [3443, 3445, 3450]) {
    const gx = Math.min(...pts(k).flat().map(q => q.x)) + 0.3;
    const notes = [gx - 1.8, gx - 0.2, gx + 1.6].map((x, i) => ({ id: 'n' + i, x, dur: '16', beam: 'b', stemDir: 'up', hasStem: true, heads: [{ x, y: 1, p: 6 }], tip: { x: x + 0.56, y: -2.5 } }));
    const r = recognizeGroup(pts(k), ctxOf({ notes }));
    assert.strictEqual(r.ops[0] && r.ops[0].op, 'addGrace', k + tag);
    assert.strictEqual(r.ops[0].id, 'n1', k + ' asıl nota' + tag);
    assert.deepStrictEqual(r.ops[0].graces.map(g => g.p), [7], k + ' perde' + tag);
  }
  // dördüncü notanın başı gidip dönerken açılan ince "V": dörtlük (ikilik sanılıyordu)
  assert.strictEqual(notesOf(recognizeGroup(pts(3418), ctxOf())), 'q6 87 q6 q5', '3418' + tag);
}
setProfile(null);
console.log('kayit1219 testleri geçti');
