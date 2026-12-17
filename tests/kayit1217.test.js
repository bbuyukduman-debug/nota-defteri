// Tanıma kaydı 17.12 (Samsung, ölçü bitince tanıma, 10/8 eser): kullanıcının defalarca geri aldığı kirişli gruplar
// Kişisel ayar (Kendini tanıt 14.12) "sap en az" 1,57 aralık: kirişli grupta kısa kalan saplar reddediliyordu.
import fs from 'node:fs';
import assert from 'node:assert';
import { recognizeGroup, createPDollar, setProfile } from '../js/recognizer.js';

const ink = JSON.parse(fs.readFileSync(new URL('./data/kayit-20261217.json', import.meta.url), 'utf8'));
const pd = createPDollar([]);
const base = { pd, system: 'aeu', symbols: [], headerEnd: 10.8, timesigs: [], keysigs: [], bars: [], barsInfo: [], voltas: [], accMarks: [] };
const rec = (k, notes = []) => recognizeGroup(ink[k].map(s => s.map(([x, y]) => ({ x, y }))), { ...base, notes });
const str = k => rec(k).ops.filter(o => o.op === 'addNotes').flatMap(o => o.notes.map(n => n.dur + n.heads.map(h => h.p).join('+'))).join(' ');

for (const prof of [null, { fill: 1.05, stemMin: 1.57, dotMax: 0.61 }]) {
  setProfile(prof);
  const tag = prof ? ' (kişisel ayar)' : '';
  // do-si-si-la 16'lıkları (2 kiriş, tire baş, kısa saplar): 32'lik sus / 3 nota / tek 16'lık çıkıyordu
  for (const k of ['2799', '2805', '2817', '2823']) assert.strictEqual(str(k), '165 164 164 163', k + tag + ': ' + str(k));
  // son notanın sapı kirişe varmamış ilk deneme: en azından ilk üç 16'lık
  assert.ok(str('2782').startsWith('165 164 164'), '2782' + tag + ': ' + str('2782'));
  // sıkışık yazılmış iki 8'lik (sapları 0,7 aralık, kirişi 1 aralık): "16'lık sus" çıkıyordu
  assert.strictEqual(str('2860'), '87 86', '2860' + tag + ': ' + str('2860'));
  assert.strictEqual(str('2898'), '85 84', '2898' + tag + ': ' + str('2898'));
  // sol-fa-sol: ortadaki sap kirişten sonra çizilmiş
  assert.strictEqual(str('2881'), '89 88 89', '2881' + tag + ': ' + str('2881'));
  // dar iki 16'lık (do-si): 32'lik sus / arıza çıkıyordu
  for (const k of ['2923', '2925']) assert.strictEqual(str(k), '165 164', k + tag + ': ' + str(k));
}
setProfile(null);

// ölçü ortasında üç notanın üstüne yazılan, "2"ye benzeyen "3": üçleme ("2. son" sanılıyordu)
const three = [246.0, 246.8, 247.6].map((x, i) => ({ id: 'n' + i, x, dur: '8', heads: [{ x, y: 0, p: 8 }], hasStem: true, stemDir: 'down', tip: { x, y: 2.2 }, artic: [] }));
const r = rec('2892', three);
assert.ok(r.ops.some(o => o.op === 'tuplet' && o.n === 3), '2892: ' + r.label);
// ölçü başında (ölçü çizgisinin hemen sağında) ise 2. son kalır
const rb = recognizeGroup(ink['2892'].map(s => s.map(([x, y]) => ({ x, y }))), { ...base, notes: three, bars: [245.8] });
assert.ok(!rb.ops.some(o => o.op === 'tuplet'), '2892 ölçü başı: ' + rb.label);
console.log('kayit1217 testleri geçti');
