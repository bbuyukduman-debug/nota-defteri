// Tanıma kaydı 14.12 (3): ek çizgili tiz notalar (do ve üstü), ölçü bitince tanıma, uzaklaştırılmış porte
import fs from 'node:fs';
import assert from 'node:assert';
import { recognizeGroup, createPDollar } from '../js/recognizer.js';

const ink = JSON.parse(fs.readFileSync(new URL('./data/kayit-20261214-3.json', import.meta.url), 'utf8'));
const rec = k => recognizeGroup(ink[k].map(s => s.map(([x, y]) => ({ x, y }))), { notes: [], pd: createPDollar([]), system: 'aeu', symbols: [], headerEnd: 10.8, timesigs: [], keysigs: [], bars: [], barsInfo: [], voltas: [], accMarks: [] });
const str = k => rec(k).ops.filter(o => o.op === 'addNotes').flatMap(o => o.notes.map(n => n.dur + n.heads.map(h => h.p).join('+'))).join(' ');
const pitches = k => str(k).split(' ').map(n => n.replace(/^[whq]|^\d+/, '').replace(/^d\d?/, ''));

// ikinci ek çizginin üstüne değerek oturtulan baş re (do çıkıyordu, kullanıcı defalarca geri aldı)
for (const k of ['98', '117', '133']) assert.strictEqual(str(k).replace(/d.*/, '').slice(1), '13', k + ': ' + str(k));
// kullanıcının bıraktıkları değişmez
assert.strictEqual(str('122').slice(1), '13', str('122'));
assert.strictEqual(str('137').slice(1), '13', str('137'));
assert.strictEqual(str('103').slice(1), '14', str('103'));
assert.strictEqual(str('89').slice(1), '12', str('89'));
console.log('kayit1214c:', ['79', '89', '91', '96', '98', '103', '105', '117', '122', '133', '137', '139', '140'].map(k => `${k}=${str(k)}`).join('  '));
console.log('kayit1214c testleri geçti');
