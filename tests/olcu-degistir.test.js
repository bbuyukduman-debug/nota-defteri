// Ölçü çizgisinden sonra ölçü işareti değiştirme (Seç → çizgi → Ölçü değiştir…)
import { newDoc } from '../js/model.js';
import { setTimeAfterBar } from '../js/edit.js';
let id = 100; const nid = () => 's' + id++;
let fails = 0; const ok = (c, m) => { if (!c) { fails++; console.log('FAIL', m); } };
const d = newDoc();
d.symbols.push({ id: 'b1', type: 'bar', staff: 0, x: 10, kind: 'single' }, { id: 'n1', type: 'note', staff: 0, x: 11, heads: [{ p: 0 }], dur: 'q' });
const bar = d.symbols.find(s => s.id === 'b1');
const t = setTimeAfterBar(d, bar, { num: 7, den: 8, total: null }, nid);
ok(t.type === 'timesig' && t.x > 10 && t.x < 11.5, 'konum');
const n = d.symbols.find(s => s.id === 'n1');
ok(n.x > t.x, 'nota kaydı');
const x1 = n.x;
const t2 = setTimeAfterBar(d, bar, { num: 120, den: 4, total: null }, nid);
ok(t2 === t && t.num === 120 && d.symbols.filter(s => s.type === 'timesig' && s.x > 10).length === 1, 'güncelleme');
ok(n.x > x1, 'geniş sayı yer açar');
if (fails) process.exit(1); console.log('olcu-degistir tamam');
