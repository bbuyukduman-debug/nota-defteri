// Tanıma kaydı 18.12 (3): aralıklı yazılmış üçleme "3"ü, sağa yatık altıncı sap
import fs from 'node:fs';
import assert from 'node:assert';
import { recognizeGroup, createPDollar, setProfile } from '../js/recognizer.js';

const ink = JSON.parse(fs.readFileSync(new URL('./data/kayit-20261218d.json', import.meta.url), 'utf8'));
const pts = k => ink[k].map(s => s.map(([x, y]) => ({ x, y })));
const ctxOf = (o = {}) => ({ notes: [], pd: createPDollar([]), system: 'aeu', symbols: [], headerEnd: 10.8, timesigs: [], keysigs: [], bars: [], barsInfo: [], voltas: [], accMarks: [], ...o });
const notesOf = r => r.ops.filter(o => o.op === 'addNotes').flatMap(o => o.notes.map(n => n.dur + n.heads.map(h => h.p).join('+'))).join(' ');

for (const prof of [null, { fill: 1.05, stemMin: 1.57, dotMax: 0.61 }]) {
  setProfile(prof);
  const tag = prof ? ' (kişisel ayar)' : '';
  // "3" üç notanın üstünde, solundaki nota 3,6 aralık uzakta: "2. son" sanılıyordu (alt kıvrımı baş sayılıp yol değişiyordu)
  const notes = [562.1, 565.5, 568.5].map((x, i) => ({ id: 'n' + i, x, dur: '16', beam: 'b', heads: [{ x, y: 1, p: 8 }], tip: { x, y: 4 } }));
  const r = recognizeGroup(pts(3286), ctxOf({ notes }));
  assert.strictEqual(r.ops[0] && r.ops[0].op, 'tuplet', '3286' + tag);
  assert.strictEqual(r.ops[0].n, 3, '3286 n' + tag);
  // altı nota: sağa yatık altıncı sapın başı sapın sol üst ucunda; beşe düşüyordu
  assert.strictEqual(notesOf(recognizeGroup(pts(3300), ctxOf())), '1610 169 168 167 167 166', '3300' + tag);
  assert.strictEqual(notesOf(recognizeGroup(pts(3307), ctxOf())), '1610 169 168 167 167 166', '3307' + tag);
}
setProfile(null);
console.log('kayit1218d testleri geçti');
