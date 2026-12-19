// HOMUS ölçümünden (19.12; başka yazarların el yazısı): uzun bayrak, sola kıvrılan bayrak, tek hamle zikzak dörtlük sus.
// Veri depoda yok (lisansı belirsiz); şekiller elle, aynı biçimde çizildi. Ölçüm: node tools/homus-eval.mjs <HOMUS> aeu --writer
import assert from 'node:assert';
import { recognizeGroup, createPDollar } from '../js/recognizer.js';

const line = (pts, step = 0.05) => {
  const out = [];
  for (let i = 0; i + 1 < pts.length; i++) {
    const [a, b] = [pts[i], pts[i + 1]], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step));
    for (let k = 0; k < n; k++) out.push({ x: a[0] + (b[0] - a[0]) * k / n, y: a[1] + (b[1] - a[1]) * k / n });
  }
  const z = pts[pts.length - 1]; out.push({ x: z[0], y: z[1] });
  return out;
};
// karalanmış dolu baş: küçük elipsin üstünden birkaç kez geçilir
const blob = (cx, cy, rx = 0.32, ry = 0.24) => { const p = []; for (let t = 0; t <= Math.PI * 2 * 2.6; t += 0.2) p.push({ x: cx + rx * Math.cos(t) * (1 - t / 40), y: cy + ry * Math.sin(t) * (1 - t / 40) }); return p; };
const ctx = () => ({ notes: [], symbols: [], pd: createPDollar(), system: 'aeu', headerEnd: -10 });
const sum = r => { const o = r.ops[0]; if (!o) return 'yok'; if (o.op === 'addNotes') return o.notes.map(n => 'note:' + n.dur).join(' ');
  if (o.op === 'addSymbol') return o.symbol.type + ':' + (o.symbol.dur || ''); return o.op + ':' + (o.acc || ''); };

// 1) yukarı saplı sekizlik: bayrak ayrı hamlede sap ucundan sağa açılarak neredeyse sap boyunca iner
{
  const strokes = [blob(11.3, 3.7), line([[11.95, 3.6], [12.0, 0.1]]), line([[12.0, 0.0], [12.35, 0.9], [12.75, 1.9], [13.05, 3.0]])];
  assert.strictEqual(sum(recognizeGroup(strokes, ctx())), 'note:8', 'uzun bayrak');
}
// 2) aşağı saplı sekizlik: sap ile bayrak tek hamle, bayrak sap dibinden sola yukarı kıvrılır
{
  const strokes = [blob(12.7, 0.6), line([[12.2, 0.8], [12.2, 3.6], [11.7, 3.5], [11.2, 3.0], [10.9, 2.2]])];
  assert.strictEqual(sum(recognizeGroup(strokes, ctx())), 'note:8', 'sola kıvrık bayrak');
}
// 3) tek hamlede yukarıdan aşağı zikzak dörtlük sus koma bemolü değildir
{
  const strokes = [line([[12.7, 0.0], [12.3, 0.7], [12.1, 1.3], [12.6, 1.9], [12.95, 2.4], [12.4, 3.0], [12.2, 3.5], [12.55, 4.1], [12.5, 4.6]])];
  assert.strictEqual(sum(recognizeGroup(strokes, ctx())), 'rest:q', 'zikzak sus');
}
// 4) "7" biçimli sekizlik sus: sol üstte top, ayrı hamlede sağ üstten sola aşağı inen gövde
{
  const strokes = [blob(11.6, 1.0, 0.26, 0.22), line([[11.9, 0.95], [12.2, 0.85], [12.7, 0.5], [12.4, 1.6], [11.9, 2.8], [11.6, 3.5]])];
  assert.strictEqual(sum(recognizeGroup(strokes, ctx())), 'rest:8', 'sekizlik sus (7)');
}
// 5) eğik gövdeli otuzikilik sus: üç ayrı kanca gövdenin solunda (üstteki kanca grubun ortasının sağında kalır)
{
  const body = line([[13.4, 0.0], [12.6, 1.6], [11.8, 3.2], [11.3, 4.2]]);
  const hook = (y, x) => line([[x - 1.1, y + 0.2], [x - 0.6, y + 0.45], [x - 0.1, y + 0.1]]);
  const strokes = [body, hook(0.2, 13.3), hook(1.3, 12.75), hook(2.4, 12.2)];
  const r = recognizeGroup(strokes, ctx());
  assert.strictEqual(r.ops[0] && r.ops[0].symbol && r.ops[0].symbol.dur, '32', 'otuzikilik sus: ' + r.label);
}
// 6) iri yazılmış boş başlı ikilik (baş ~2,5 aralık enli): aşağı saplı "p" iki sistemde, yukarı saplı "d" Batı'da nota
//    (AEU'da iri "d" koma bemolüyle aynı biçim: bağlamsız ayrılmaz, dokunulmaz)
{
  const ring = (cx, cy, rx, ry) => { const p = []; for (let t = 0; t <= Math.PI * 2 + 0.1; t += 0.12) p.push({ x: cx + rx * Math.cos(t), y: cy + ry * Math.sin(t) }); return p; };
  const pDown = [ring(13.3, 0.75, 1.25, 0.65), line([[12.05, 0.8], [12.05, 4.0]])];
  for (const system of ['aeu', 'west']) assert.strictEqual(sum(recognizeGroup(pDown, { ...ctx(), system })), 'note:h', 'iri ikilik aşağı ' + system);
  const dUp = [ring(10.8, 3.3, 1.25, 0.65), line([[12.05, 3.25], [12.05, 0.0]])];
  assert.strictEqual(sum(recognizeGroup(dUp, { ...ctx(), system: 'west' })), 'note:h', 'iri ikilik yukarı west');
}
console.log('homus testleri geçti');
