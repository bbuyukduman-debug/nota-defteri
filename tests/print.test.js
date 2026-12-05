// Yazdırma düzeni testleri: uzun satırlar A4 genişliğine ölçü ölçü bölünür.
import { buildPrintDoc, balancePages } from '../js/print.js';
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
// düzenli aralık: el yazısında düzensiz konumlar → eşit süreli notalar eşit aralıklı
{
  const h = newDoc();
  const xs = [12, 13.1, 17.9, 19];          // düzensiz el yazısı konumları
  xs.forEach((x, i) => h.symbols.push({ id: 'q' + i, type: 'note', staff: 0, x, heads: [{ p: 3, acc: null }], dur: 'q', dots: 0 }));
  h.symbols.push({ id: 'bb', type: 'bar', staff: 0, x: 21, kind: 'single' });
  const pp = buildPrintDoc(h);
  const nx = pp.symbols.filter(s => s.type === 'note').map(s => s.x).sort((a, b) => a - b);
  const gaps = nx.slice(1).map((x, i) => +(x - nx[i]).toFixed(3));
  check('eşit süreli notalar eşit aralıklı', gaps.every(g => Math.abs(g - gaps[0]) < 0.01), true);
}
// iki yana yaslı: son satır dışındaki satırların son ölçü çizgisi sağ kenarda
{
  const lastBars = p.staves.slice(0, -1).map((_, i) => Math.max(...p.symbols.filter(s => s.staff === i && s.type === 'bar').map(s => s.x)));
  check('satırlar sağ kenara yaslı', lastBars.every(x => Math.abs(x - 101.4) < 0.05), true);
  check('porte son ölçü çizgisinde biter', p.staves.every((_, i) => !p.staffEnds[i] || Math.abs(p.staffEnds[i] - Math.max(...p.symbols.filter(s => s.staff === i && s.type === 'bar').map(s => s.x))) < 0.1), true);
}
// satır sonundaki tekrar başlangıcı (‖:) sonraki satırın başına geçer
{
  const r = JSON.parse(JSON.stringify(d));
  r.symbols.filter(s => s.type === 'bar').forEach(b => { b.kind = 'repStart'; });
  const q = buildPrintDoc(r);
  const barsOf = i => q.symbols.filter(s => s.staff === i && s.type === 'bar').sort((a, b) => a.x - b.x);
  const nl = q.staves.length;
  check('satır sonunda ‖: kalmıyor', q.staves.slice(0, -1).every((_, i) => barsOf(i).at(-1).kind === 'single'), true);
  check('sonraki satır ‖: ile başlıyor', q.staves.slice(1).every((_, i) => barsOf(i + 1)[0].kind === 'repStart'), true);
  check('‖: notalardan önce', q.staves.slice(1).every((_, i) => barsOf(i + 1)[0].x < Math.min(...q.symbols.filter(s => s.staff === i + 1 && s.type === 'note').map(s => s.x))), true);
  check('tekrar başı sayısı korunuyor', q.symbols.filter(s => s.type === 'bar' && s.kind === 'repStart').length, 24);
  check('birden çok satır', nl > 2, true);
}
// seyrek satır aşırı gerilmez, yine de sağ kenarda biter; sayfalar dengeli
{
  const s = newDoc();
  let x = 12, n = 0;
  const durs = [['h', 'h'], ['q', 'q', 'q', 'q'], ['w'], ['e', 'e', 'e', 'e', 'e', 'e', 'e', 'e']];
  for (let m = 0; m < 16; m++) {
    for (const dur of durs[m % 4]) { s.symbols.push({ id: 's' + (n++), type: 'note', staff: 0, x, heads: [{ p: 4, acc: null }], dur, dots: 0 }); x += 2.5; }
    s.symbols.push({ id: 'sb' + m, type: 'bar', staff: 0, x: x - 0.6, kind: 'single' }); x += 1;
  }
  const q = buildPrintDoc(s);
  check('gerilme en çok 1.45', q.stretch.every(r => r <= 1.45 + 1e-9), true);
  const ends = q.staves.slice(0, -1).map((_, i) => Math.max(...q.symbols.filter(t => t.staff === i && t.type === 'bar').map(t => t.x)));
  check('son satır dışındakiler sağ kenarda biter', ends.every(e => Math.abs(e - (102 - 0.6)) < 0.05), true);
  const pages = [{ lines: Array.from({ length: 12 }, () => ({ mm: 18 })), first: true }, { lines: [{ mm: 18 }, { mm: 18 }] }];
  balancePages(pages, 250, 20, 3);
  check('sayfalar dengeli (7+7)', pages.map(p => p.lines.length), [7, 7]);
}
// --- yazı ve çatal notalarla birlikte yerleşir ---
{
  const t = newDoc('scroll'); t.system = 'west';
  let x = 12, k = 0;
  for (let m = 0; m < 20; m++) {
    for (let j = 0; j < 4; j++) { t.symbols.push({ id: 'q' + (k++), type: 'note', staff: 0, x, heads: [{ p: 3, acc: null }], dur: 'q', dots: 0 }); x += 2.5; }
    t.symbols.push({ id: 'c' + m, type: 'bar', staff: 0, x: x - 0.6, kind: 'single' }); x += 1;
  }
  const q = id => t.symbols.find(s => s.id === id);
  t.symbols.push({ id: 'dy', type: 'text', staff: 0, x: q('q41').x, place: 'below', text: 'p' });
  t.symbols.push({ id: 'hp', type: 'hairpin', staff: 0, x: q('q41').x + 1.5, endX: q('q46').x, kind: 'cresc' });
  t.symbols.push({ id: 'tx', type: 'text', staff: 0, x: q('q44').x - 0.5, place: 'above', text: 'Nakarat' });
  const pd = buildPrintDoc(t);
  const P = type => pd.symbols.find(s => s.type === type && (type !== 'text' || s.text === (type === 'text' ? arguments[1] : '')));
  const dyn = pd.symbols.find(s => s.type === 'text' && s.text === 'p'), hp = pd.symbols.find(s => s.type === 'hairpin'), tx = pd.symbols.find(s => s.type === 'text' && s.text === 'Nakarat');
  const notes = pd.symbols.filter(s => s.type === 'note');
  const n41 = notes[41], n44 = notes[44], n46 = notes[46];
  check('nüans notasının altında', dyn.staff === n41.staff && Math.abs(dyn.x - n41.x) < 0.01, true);
  check('üst yazı notasına göre kayması korunur (satır gerilmesiyle)', tx.staff === n44.staff && tx.x < n44.x - 0.25 && tx.x > n44.x - 0.8, true);
  check('çatal bittiği notaya kadar', hp.staff === n46.staff && Math.abs(hp.endX - n46.x) < 0.01, true);
  void P;
}
console.log(`\nYazdırma: ${pass} geçti, ${fail} kaldı`);
process.exit(fail ? 1 : 0);
