// Apple kaydındaki (K-BHZ3 10.12) biçimler, yapay şekillerle: saplar kısa, kirişler sap uçlarına değmeden onların
// dışından çekilir (ikinci kiriş daha da dışta), kısa kiriş son sapa varmadan kalabilir, ucu kıvrık kısa sap,
// başın sağından aşağı inen ya da solundan yukarı çıkan sap.
import { recognizeGroup, createPDollar } from '../js/recognizer.js';

let pass = 0, fail = 0;
const check = (n, g, w) => { if (JSON.stringify(g) === JSON.stringify(w)) pass++; else { fail++; console.log(`✗ ${n}\n   beklenen: ${JSON.stringify(w)}\n   gelen:    ${JSON.stringify(g)}`); } };
const line = (a, b, step = 0.06) => { const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step)); return Array.from({ length: n + 1 }, (_, k) => ({ x: a[0] + (b[0] - a[0]) * k / n, y: a[1] + (b[1] - a[1]) * k / n })); };
const path = pts => pts.slice(1).flatMap((p, i) => line(pts[i], p).slice(i ? 1 : 0));
const ring = (cx, cy, rx, ry, turns) => Array.from({ length: Math.round(60 * turns) + 1 }, (_, k) => { const a = k / 60 * 2 * Math.PI; return { x: cx + rx * Math.cos(a), y: cy + ry * Math.sin(a) }; });
const blob = (cx, cy) => ring(cx, cy, 0.3, 0.25, 2.6);

const pd = createPDollar();
const durs = st => { const r = recognizeGroup(st, { notes: [], symbols: [], pd, system: 'aeu', headerEnd: -10 }); const o = r.ops.find(x => x.op === 'addNotes'); return o ? o.notes.map(n => n.dur + (n.dots ? '.' : '')) : r.ops.map(x => x.op); };

// dört aşağı saplı onaltılık: başlar üstte, saplar kısa; iki eğik kiriş sap uçlarının ~0,5–1,5 aralık altından geçer
{
  const xs = [10, 12, 14, 16], hy = [-0.6, -0.2, 0.1, -0.4];
  const st = [...xs.map((x, i) => blob(x + 0.2, hy[i])), ...xs.map((x, i) => line([x, hy[i] + 0.5], [x + 0.3, 2.7]))];
  st.push(line([10.6, 4.4], [16.4, 2.6]), line([10.8, 3.7], [16.2, 1.8]));
  check('kirişler sap uçlarının dışında: dört onaltılık', durs(st), ['16', '16', '16', '16']);
}
// ikinci kiriş son sapa varmadan bırakılmış (aralığın yarısını geçmiş): yine dört onaltılık
{
  const xs = [10, 12.4, 15.9, 18.5];
  const st = [...xs.map(x => blob(x + 0.2, -0.8)), ...xs.map(x => line([x, -0.2], [x, 3.2]))];
  st.push(line([9.8, 3.3], [18.8, 3.3]), line([9.7, 4.3], [17.3, 4.0]));
  check('kısa kalan ikinci kiriş: dört onaltılık', durs(st), ['16', '16', '16', '16']);
}
// sekizlik + iki onaltılık, yukarı saplı: ikinci kiriş sağa kaymış (son sapı aşıyor), soldaki sekizliğe değmez
{
  const xs = [12.8, 14.1, 15.5];
  const st = [...xs.map(x => blob(x - 0.4, 3.0)), ...xs.map(x => line([x, 2.7], [x, 0.4]))];
  st.push(line([12.3, 0.2], [15.9, -0.8]), line([13.7, 1.0], [16.4, 0.1]));
  check('kaymış ikinci kiriş: sekizlik + iki onaltılık', durs(st), ['8', '16', '16']);
}
// aşağı saplı iki sekizlik: ilk sap kısa ve tepesi kıvrık, başın sağından iner; kiriş saplara değmeden altta
{
  const st = [blob(50.8, 2.0), blob(52.9, 1.6), path([[50.5, 2.8], [50.6, 2.7], [50.7, 2.9], [50.8, 3.9]]), line([52.0, 2.2], [52.6, 4.1]), line([50.5, 5.1], [52.9, 3.9])];
  check('kısa kıvrık sap ve değmeyen kiriş: iki sekizlik', durs(st), ['8', '8']);
}
// yukarı saplı iki sekizlik: saplar başların solundan çıkar, kiriş saplara değmeden üstte
{
  const st = [blob(13.0, 3.0), blob(14.8, 2.95), line([12.85, 2.8], [12.85, 1.3]), line([14.45, 2.6], [14.45, 0.85]), line([12.5, 0.4], [14.6, 0.0])];
  check('başın solundan çıkan sap: iki sekizlik', durs(st), ['8', '8']);
}

// dört aşağı saplı onaltılık: ikinci sap ~38° yatık ve tepesinde geri dönülmüş kanca var, son başın sapı ~1 aralık solda
{
  const st = [blob(10.3, 2.1), blob(12.6, 1.6), blob(14.4, 2.2), blob(16.7, 2.5),
    line([10.1, 2.7], [10.5, 4.7]), path([[11.9, 3.0], [11.95, 2.3], [12.1, 2.7], [12.9, 3.6], [13.6, 4.6]]), line([14.0, 2.9], [14.4, 5.0]), line([15.35, 3.3], [15.45, 5.0]),
    line([10.0, 5.3], [15.4, 4.3]), line([10.4, 6.0], [15.5, 5.0])];
  check('yatık ve kancalı sap: dört onaltılık', durs(st), ['16', '16', '16', '16']);
}
// iki aşağı saplı sekizlik: ikinci başı nokta kadar küçük, sapının tepesinin sağ üstünde
{
  const st = [blob(101.5, 2.0), line([101.0, 2.6], [101.0, 4.7]), ring(103.55, 1.5, 0.18, 0.12, 2.5), line([102.5, 2.3], [102.6, 4.3]), line([100.8, 5.0], [103.3, 4.1])];
  check('nokta kadar küçük baş: iki sekizlik', durs(st), ['8', '8']);
}
// başı olan notanın sağındaki nokta yine uzatma noktası (küçük baş sayılmaz)
check('uzatma noktası korunur', durs([blob(10, 2.5), line([10.3, 2.4], [10.3, 0]), ring(10.9, 2.5, 0.08, 0.08, 2)]), ['q.']);

console.log(`Apple kaydı: ${pass} geçti, ${fail} kaldı`);
if (fail) process.exit(1);
