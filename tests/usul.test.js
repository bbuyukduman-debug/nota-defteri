// Usûl testleri: tablo toplamları ve darp sırası.
import { USULS, candidatesFor, usulOf, usulSchedule } from '../js/usul.js';
import { expandRepeats, newDoc } from '../js/model.js';
let pass = 0, fail = 0;
const check = (n, g, w) => { if (JSON.stringify(g) === JSON.stringify(w)) pass++; else { fail++; console.log(`✗ ${n}\n   beklenen: ${JSON.stringify(w)}\n   gelen:    ${JSON.stringify(g)}`); } };
for (const u of USULS) check(`${u.name} ${u.num}/${u.den} toplamı`, Math.round(u.darps.reduce((a, d) => a + d.beats, 0) * 1000) / 1000, u.beats);
check('9/8 varsayılanı Aksak', candidatesFor(9, 8)[0].name, 'Aksak');
check('usûlsüz', usulOf({ num: 9, den: 8, usul: 'none' }), null);
check('seçilmiş usûl', usulOf({ num: 9, den: 8, usul: 'Oynak' }).name, 'Oynak');
const d = newDoc();
const q = (id, x, dur = '8') => ({ id, type: 'note', staff: 0, x, heads: [{ p: 3, acc: null }], dur, dots: 0 });
d.symbols = [{ id: 't', type: 'timesig', staff: 0, x: 5, num: 9, den: 8 },
  ...[0, 1, 2, 3, 4, 5, 6, 7, 8].map(i => q('n' + i, 8 + i * 2)), { id: 'b', type: 'bar', staff: 0, x: 27, kind: 'single' }, q('m', 29, 'h')];
const sch = usulSchedule(expandRepeats(d));
check('Aksak darp sırası (1. ölçü)', sch.filter(s => s.time < 4.5).map(s => s.name).join(' '), 'düm te ke düm tek tek');
check('2. ölçü baştan başlar', sch.find(s => Math.abs(s.time - 4.5) < 1e-6).name, 'düm');
console.log(`\nUsûl: ${pass} geçti, ${fail} kaldı`);
process.exit(fail ? 1 : 0);
