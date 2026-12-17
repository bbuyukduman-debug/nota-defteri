// Tanıma kaydı 18.12 (aynı 10/8 eserin devamı): birbirine yakın yazılmış kirişli notalarda ortadaki nota kayboluyordu
// (tire baş sapın tepesinden ~0,5 aralık yukarıda, kısa sap kirişe ~0,7 aralık varmadan bitiyor, kiriş eğik)
import fs from 'node:fs';
import assert from 'node:assert';
import { recognizeGroup, createPDollar, setProfile } from '../js/recognizer.js';

const ink = JSON.parse(fs.readFileSync(new URL('./data/kayit-20261218.json', import.meta.url), 'utf8'));
const base = { notes: [], pd: createPDollar([]), system: 'aeu', symbols: [], headerEnd: 10.8, timesigs: [], keysigs: [], bars: [], barsInfo: [], voltas: [], accMarks: [] };
const str = k => recognizeGroup(ink[k].map(s => s.map(([x, y]) => ({ x, y }))), base).ops.filter(o => o.op === 'addNotes')
  .flatMap(o => o.notes.map(n => n.dur + n.heads.map(h => h.p + (h.acc || '')).join('+'))).join(' ');
const want = {
  263: '88 87 86', // fa-mi-re
  371: 'q8 88 88 87', // fa (dörtlük), fa-fa-mi
  374: '89 88 89', // sol-fa-sol (üçleme; ortadaki fa arıza sanılıyordu)
  406: '88sharp 87 86', // fa♯-mi-re (ortadaki mi kayboluyordu)
  421: '88sharp 87 86',
  464: '89 88 87', // sol-fa-mi (saplar eğik kirişe varmamış)
  496: '89 168 167 86',
  549: '89 88 89',
  568: '88 87 86', // fa-mi-re: ortadaki tire baş sapın tepesinin üstünde, sapın x'inden geçiyor (sapı kesen çizgi sanılıyordu)
};
for (const prof of [null, { fill: 1.05, stemMin: 1.57, dotMax: 0.61 }]) {
  setProfile(prof);
  for (const [k, w] of Object.entries(want)) {
    // üçleme rakamı aynı grupta: arızası bu testin konusu değil
    const got = k === '374' ? str(k).replace(/b\d$/, '') : str(k);
    assert.strictEqual(got, w, `${k}${prof ? ' (kişisel ayar)' : ''}: ${str(k)}`);
  }
}
setProfile(null);
console.log('kayit1218 testleri geçti');
