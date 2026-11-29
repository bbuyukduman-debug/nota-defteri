// Yazdırma düzeni testleri: uzun satırlar A4 genişliğine ölçü ölçü bölünür.
import { buildPrintDoc } from '../js/print.js';
import { newDoc } from '../js/model.js';
import { zonesFor } from '../js/render.js';
let pass = 0, fail = 0;
const check = (n, g, w) => { if (JSON.stringify(g) === JSON.stringify(w)) pass++; else { fail++; console.log(`✗ ${n}\n   beklenen: ${JSON.stringify(w)}\n   gelen:    ${JSON.stringify(g)}`); } };
const d = newDoc();
d.symbols.push({ id: 'k', type: 'keysig', staff: 0, x: 3.8, accs: [{ p: 4, acc: 'b1' }] });
d.symbols.push({ id: 't', type: 'timesig', staff: 0, x: 9, num: 4, den: 4 });
let x = 12, n = 0;
for (let m = 0; m < 24; m++) {            // 24 ölçü, tek ekran satırında (çok uzun)
  for (let k = 0; k < 4; k++) { d.symbols.push({ id: 'n' + (n++), type: 'note', staff: 0, x, heads: [{ p: 3, acc: null }], dur: 'q', dots: 0 }); x += 2.5; }
  d.symbols.push({ id: 'b' + m, type: 'bar', staff: 0, x: x - 0.6, kind: 'single' }); x += 1;
}
d.symbols.push({ id: 's1', type: 'slur', staff: 0, x: 12, from: 'n0', to: 'n3' });
const p = buildPrintDoc(d);
check('birden çok satıra bölündü', p.staves.length > 2, true);
check('nota sayısı korundu', p.symbols.filter(s => s.type === 'note').length, 96);
check('ölçü çizgisi sayısı korundu', p.symbols.filter(s => s.type === 'bar').length, 24);
check('hiçbir satır sayfadan taşmıyor', p.staves.every((_, i) => p.symbols.filter(s => s.staff === i).every(s => s.x < 102)), true);
check('notalar satır başı alanından sonra', p.staves.every((_, i) => p.symbols.filter(s => s.staff === i && s.type === 'note').every(s => s.x > zonesFor(p, i).musicStart)), true);
check('satırlar ölçü çizgisiyle bitiyor', p.staves.slice(0, -1).every((_, i) => { const ss = p.symbols.filter(s => s.staff === i && s.type !== 'slur').sort((a, b) => b.x - a.x); return ss[0].type === 'bar'; }), true);
check('donanım ilk satırda, alt satırlar miras alır', [p.symbols.filter(s => s.type === 'keysig').length, zonesFor(p, 2).inherited], [1, true]);
check('ölçü işareti ilk satırın başında', p.symbols.filter(s => s.type === 'timesig').map(s => s.staff), [0]);
check('legato yeni kimliklerle', p.symbols.filter(s => s.type === 'slur').every(s => p.symbols.some(q => q.id === s.from) && p.symbols.some(q => q.id === s.to)), true);
check('el yazısı izi yazdırılmaz', p.symbols.some(s => s.ink), false);
console.log(`\nYazdırma: ${pass} geçti, ${fail} kaldı`);
process.exit(fail ? 1 : 0);
