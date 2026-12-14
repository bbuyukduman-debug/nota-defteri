// Tanıma kaydı 14.12 (Samsung, tire başlar, zamanlı tanıma)
import fs from 'node:fs';
import assert from 'node:assert';
import { recognizeGroup, createPDollar } from '../js/recognizer.js';

const ink = JSON.parse(fs.readFileSync(new URL('./data/kayit-20261214.json', import.meta.url), 'utf8'));
const rec = (k, header) => recognizeGroup(ink[k].map(s => s.map(([x, y]) => ({ x, y }))), { notes: [], pd: createPDollar([]), system: 'aeu', symbols: [], headerEnd: 10.8, zones: header ? { keyStart: 3.4, keyEnd: 7.4, timeStart: 7.4, timeEnd: 10.8, musicStart: 10.8 } : undefined, timesigs: [], keysigs: [], bars: [], barsInfo: [], voltas: [], accMarks: [] });
const str = r => r.ops.filter(o => o.op === 'addNotes').flatMap(o => o.notes.map(n => n.dur + n.heads.map(h => h.p).join('+'))).join(' ');

// yukarı saplı notada ileri geri karalanmış tire baş, sapın ucuna yakın okunur (kullanıcı 84 olarak bıraktı; 83 çıkıyordu)
assert.strictEqual(str(rec('1736')).split(' ').slice(0, 2).join(' '), '83 84', str(rec('1736')));
// sapı başın 1,1 altında kalan 16'lık baş, komşu notanın akoru sayılmaz (163 165+4 166 çıkıyordu)
const r = str(rec('1763')).split(' ');
assert.strictEqual(r.length, 6, r.join(' '));
assert.ok(!r.some(n => n.includes('+')), r.join(' '));
// sapa değmeyen titrek tire baş ve ek çizgili tire baş doludur (ikilik sanılıyordu)
assert.strictEqual(str(rec('1695')), 'q7 q6 q5');
assert.strictEqual(str(rec('1783')), 'q9 q10 q11');
// donanımda tek hamle bemol (sap ucunda kıvrım) büyük mücenneb değil
assert.deepStrictEqual(rec('1777', true).ops.map(o => o.acc), ['flat']);
console.log('kayit1214 testleri geçti');
