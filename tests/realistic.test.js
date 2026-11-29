// Gerçekçi el yazısı varyantlarıyla arıza doğruluğu (eğri halka, eğik çizgiler, tek hamle, farklı boyutlar).
import { recognizeGroup, createPDollar } from '../js/recognizer.js';
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647; const j = (a = 0.05) => (rnd() - 0.5) * 2 * a;
function poly(points, step = 0.08) { const out = []; for (let i = 0; i < points.length - 1; i++) { const [x1, y1] = points[i], [x2, y2] = points[i + 1]; const n = Math.max(1, Math.ceil(Math.hypot(x2 - x1, y2 - y1) / step)); for (let k = 0; k < n; k++) out.push({ x: x1 + (x2 - x1) * k / n + j(), y: y1 + (y2 - y1) * k / n + j() }); } out.push({ x: points.at(-1)[0], y: points.at(-1)[1] }); return out; }
const curve = (pts, n = 20) => { const out = []; for (let i = 0; i < pts.length - 1; i++) { const p0 = pts[i - 1] || pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] || p2;
  for (let k = 0; k < n; k++) { const t = k / n, t2 = t * t, t3 = t2 * t; const f = (a, b, c, d) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
    out.push({ x: f(p0[0], p1[0], p2[0], p3[0]) + j(0.03), y: f(p0[1], p1[1], p2[1], p3[1]) + j(0.03) }); } } out.push({ x: pts.at(-1)[0], y: pts.at(-1)[1] }); return out; };
const sl = () => j(0.15); // eğim oynaması
const flatB = (side = 1) => [poly([[0, -2.1], [0, 0.75]]), curve([[0, 0.1], [0.45 * side, -0.1], [0.75 * side, 0.2], [0.45 * side, 0.6], [0.02 * side, 0.75]])];
const V = {
  flat: () => flatB(1),
  b1: () => flatB(-1).map(s => s.map(p => ({ x: p.x + 0.8, y: p.y }))),
  b4: () => [...flatB(1), poly([[-0.4, -1.0 + sl()], [0.45, -1.2 + sl()]])],
  b8: () => [...flatB(1), poly([[-0.4, -1.5 + sl()], [0.45, -1.65 + sl()]]), poly([[-0.4, -0.85 + sl()], [0.45, -1.0 + sl()]])],
  d1: () => [curve([[0.4, -1.4], [0.43, 0], [0.4, 1.4]]), poly([[0.05, -0.3 + sl()], [0.75, -0.5 + sl()]]), poly([[0.05, 0.5 + sl()], [0.75, 0.3 + sl()]])],
  d5: () => [curve([[0.45, -1.5], [0.48, 0], [0.45, 1.5]]), poly([[0.05, -0.6 + sl()], [0.85, -0.85]]), poly([[0.05, 0.1 + sl()], [0.85, -0.15]]), poly([[0.05, 0.8 + sl()], [0.85, 0.55]])],
  sharp: () => [poly([[0.35, -1.4], [0.32, 1.5]]), poly([[0.95, -1.6], [0.92, 1.35]]), poly([[0, -0.3 + sl()], [1.3, -0.62]]), poly([[0, 0.6 + sl()], [1.3, 0.28]])],
  'sharp (= tek hamle)': () => [poly([[0.35, -1.4], [0.32, 1.5]]), poly([[0.95, -1.6], [0.92, 1.35]]), poly([[0, -0.3], [1.3, -0.62], [0, 0.6], [1.3, 0.28]])],
  d8: () => [poly([[0.35, -1.6], [0.33, 1.6]]), poly([[0.95, -1.7], [0.93, 1.5]]), poly([[-0.1, -0.7], [1.4, -1.0]]), poly([[-0.1, 0.1], [1.4, -0.2]]), poly([[-0.1, 0.85], [1.4, 0.55]])],
  natural: () => [poly([[0, -1.6], [0, 0.6], [0.8, 0.35]]), poly([[0.8, 1.6], [0.8, -0.6], [0, -0.35]])],
};
const pd = createPDollar();
const ctx = { notes: [], symbols: [], pd, system: 'aeu', headerEnd: -10 };
let total = 0, ok = 0;
for (const SC of [0.7, 1.0, 1.4, 1.9]) {
  const row = [];
  for (const [name, f] of Object.entries(V)) {
    const want = name.split(' ')[0]; const c = {};
    for (let t = 0; t < 25; t++) {
      const st = f().map(s => s.map(p => ({ x: p.x * SC + 8, y: p.y * SC + 2.5 })));
      const r = recognizeGroup(st, ctx); const k = r.ops.map(o => o.acc || o.op).join(',') || 'yok';
      c[k] = (c[k] || 0) + 1; total++; if (k === want) ok++;
    }
    const bad = Object.entries(c).filter(([k]) => k !== want);
    if (bad.length) row.push(`${name}: ${bad.map(([k, v]) => k + '×' + v).join(' ')}`);
  }
  console.log('ölçek', SC, row.length ? row.join(' | ') : 'hepsi doğru');
}
const acc = 100 * ok / total;
console.log(`
Gerçekçi arızalar: doğruluk ${acc.toFixed(1)}% (${ok}/${total})`);

// kullanıcının düzeltmesi (öğretilen şablon) yapısal kuralın önüne geçer
const pd2 = createPDollar([{ name: 'd1', strokes: V.flat() }]);
const r = recognizeGroup(V.flat().map(s => s.map(p => ({ x: p.x + 8, y: p.y + 2.5 }))), { ...ctx, pd: pd2 });
const learned = r.ops[0] && r.ops[0].acc === 'd1';
console.log(learned ? 'öğretilen yazım öncelikli: geçti' : '✗ öğretilen yazım öncelikli değil');
process.exit(acc >= 98 && learned ? 0 : 1);
