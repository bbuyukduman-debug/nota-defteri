// AEU arızaları, el yazısı donanım ve ölçü testleri.
import { recognizeGroup, createPDollar, yFromPos, joinPenSkips } from '../js/recognizer.js';
import { buildEvents, newDoc } from '../js/model.js';
import { pitchMidi } from '../js/accidentals.js';

let seed = 3;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const j = (a = 0.04) => (rnd() - 0.5) * 2 * a;
function poly(points, step = 0.08) {
  const out = [];
  for (let i = 0; i < points.length - 1; i++) {
    const [x1, y1] = points[i], [x2, y2] = points[i + 1];
    const n = Math.max(1, Math.ceil(Math.hypot(x2 - x1, y2 - y1) / step));
    for (let k = 0; k < n; k++) out.push({ x: x1 + (x2 - x1) * k / n + j(), y: y1 + (y2 - y1) * k / n + j() });
  }
  out.push({ x: points[points.length - 1][0], y: points[points.length - 1][1] });
  return out;
}
const T = (strokes, dx, dy, s = 1) => strokes.map(st => st.map(p => ({ x: p.x * s + dx, y: p.y * s + dy })));
const scribble = (cx, cy) => Array.from({ length: 61 }, (_, i) => ({ x: cx - 0.55 + 1.1 * ((i % 10) < 5 ? (i % 5) / 5 : 1 - (i % 5) / 5) + j(0.05), y: cy - 0.4 + 0.8 * i / 60 + j(0.05) }));
const ellipse = (cx, cy, rx = 0.62, ry = 0.46) => Array.from({ length: 41 }, (_, i) => { const a = 2.1 * Math.PI * i / 40; return { x: cx + rx * Math.cos(a) + j(), y: cy + ry * Math.sin(a) + j() }; });
const line = (x1, y1, x2, y2) => poly([[x1, y1], [x2, y2]]);

// El yazısı arızalar (orijin: perde çizgisi y=0, x=0 sol kenar), ~1 aralık birim
const flatBody = (side = 1) => poly([[0, -2.1], [0, 0.75], [0.2 * side, 0.2], [0.5 * side, 0.0], [0.78 * side, 0.12], [0.75 * side, 0.4], [0.45 * side, 0.65], [0, 0.8]]);
const HAND = {
  flat: () => [flatBody(1)],
  b1: () => [T([flatBody(-1)], 0.8, 0)[0]],
  b4: () => [flatBody(1), line(-0.4, -1.0, 0.45, -1.15)],
  b8: () => [flatBody(1), line(-0.4, -1.45, 0.45, -1.55), line(-0.4, -0.85, 0.45, -0.95)],
  d1: () => [line(0.4, -1.4, 0.4, 1.4), line(0.05, -0.3, 0.75, -0.5), line(0.05, 0.5, 0.75, 0.3)],
  d5: () => [line(0.45, -1.5, 0.45, 1.5), line(0.05, -0.6, 0.85, -0.85), line(0.05, 0.1, 0.85, -0.15), line(0.05, 0.8, 0.85, 0.55)],
  sharp: () => [line(0.35, -1.4, 0.32, 1.5), line(0.95, -1.6, 0.92, 1.35), line(0, -0.3, 1.3, -0.62), line(0, 0.6, 1.3, 0.28)],
  d8: () => [line(0.35, -1.6, 0.33, 1.6), line(0.95, -1.7, 0.93, 1.5), line(-0.1, -0.7, 1.4, -1.0), line(-0.1, 0.1, 1.4, -0.2), line(-0.1, 0.85, 1.4, 0.55)],
  natural: () => [poly([[0, -1.6], [0, 0.6], [0.8, 0.35]]), poly([[0.8, 1.6], [0.8, -0.6], [0, -0.35]])],
};
const DIG = {
  3: () => [poly([[0.1, 0.25], [0.55, 0], [0.9, 0.35], [0.5, 0.95], [0.95, 1.4], [0.6, 2.0], [0.05, 1.75]])],
  4: () => [poly([[0.7, 0], [0, 1.3], [1.0, 1.3]]), poly([[0.75, 0.5], [0.75, 2.0]])],
  8: () => [poly([[0.85, 0.3], [0.5, 0], [0.15, 0.35], [0.5, 0.9], [0.9, 1.4], [0.5, 2], [0.1, 1.45], [0.5, 0.9], [0.85, 0.3]])],
  9: () => [poly([[0.85, 0.5], [0.5, 0.05], [0.1, 0.45], [0.45, 0.9], [0.85, 0.55], [0.85, 1.2], [0.6, 2.0]])],
  2: () => [poly([[0.05, 0.5], [0.4, 0.05], [0.85, 0.15], [0.9, 0.65], [0.1, 1.95], [1.0, 1.95]])],
};

const pd = createPDollar();
let pass = 0, fail = 0;
function check(name, got, want) {
  if (JSON.stringify(got) === JSON.stringify(want)) pass++;
  else { fail++; console.log(`✗ ${name}\n   beklenen: ${JSON.stringify(want)}\n   gelen:    ${JSON.stringify(got)}`); }
}
const summary = r => r.ops.map(o => o.op === 'addNotes' ? 'notes:' + o.notes.map(n => n.dur + ':' + n.heads.map(h => h.p + (h.acc ? '/' + h.acc : '')).join('+')).join(' ')
  : o.op === 'addSymbol' ? o.symbol.type + (o.symbol.type === 'timesig' ? `:${o.symbol.num}/${o.symbol.den}` : '')
  : o.op === 'keysig' ? `keysig:${o.p}/${o.acc}` : o.op === 'setAcc' || o.op === 'pendingAcc' ? `${o.op}:${o.acc}` : o.op).join(',');

for (let trial = 0; trial < 8; trial++) {
  const aeu = { notes: [], symbols: [], pd, system: 'aeu', headerEnd: -10 };
  const y = yFromPos(3);
  for (const acc of Object.keys(HAND)) {
    check(`yalnız ${acc}`, summary(recognizeGroup(T(HAND[acc](), 8, y), aeu)), `pendingAcc:${acc}`);
    // nota ile aynı grupta
    check(`${acc} + dörtlük`, summary(recognizeGroup([...T(HAND[acc](), 7.6 - (acc === 'd5' || acc === 'd8' ? 0.5 : 0), y), scribble(10, y), line(10.6, y, 10.6, y - 3.4)], aeu)), `notes:q:3/${acc}`);
  }
  // koma bemolü ile ikilik nota karışmamalı
  check('ikilik nota (ters bemol değil)', summary(recognizeGroup([ellipse(10, y, 0.68, 0.48), line(10.66, y, 10.66, y - 3.5)], aeu)), 'notes:h:3');
  // Batı sisteminde yalnız ♭ ♯ ♮
  const west = { ...aeu, system: 'west' };
  check('batı: bemol', summary(recognizeGroup(T(HAND.flat(), 8, y), west)), 'pendingAcc:flat');

  // donanım: anahtarın hemen sağında, nota yokken
  const head = { notes: [], symbols: [], pd, system: 'aeu', headerEnd: 3.4, firstMusicX: Infinity, keysigs: [], timesigs: [], bars: [] };
  check('donanım: si koma bemolü', summary(recognizeGroup(T(HAND.b1(), 3.8, yFromPos(4)), head)), 'keysig:4/b1');
  check('donanım: fa bakiye diyezi (2.)', summary(recognizeGroup(T(HAND.sharp(), 5.0, yFromPos(8)), { ...head, keysigs: [{ id: 'k', box: { minX: 3.8, maxX: 4.8, minY: 0, maxY: 4 } }] })), 'keysig:8/sharp');

  // ölçü: 4/4, 9/8, 3/4 (pay ve payda ayrı ayrı da yazılabilir)
  const tz = { ...head, keysigs: [] };
  for (const [a, b] of [[4, 4], [9, 8], [3, 4], [2, 4]]) {
    const strokes = [...T(DIG[a](), 4.2, 0), ...T(DIG[b](), 4.2, 2)];
    check(`ölçü ${a}/${b}`, summary(recognizeGroup(strokes, tz)), `timesig:${a}/${b}`);
  }
  check('ölçü yalnız pay', summary(recognizeGroup(T(DIG[9](), 4.2, 0), tz)), 'timesig:9/null');
}
// kalem kayması: kopup aynı noktadan süren çizgi tek çizgi olur
{
  const a = { pts: [{ x: 0, y: 0 }, { x: 0.2, y: 0 }], t0: 0, t1: 10 }, b = { pts: [{ x: 0.22, y: 0.01 }, { x: 0.5, y: 0.4 }], t0: 25, t1: 90 };
  const c = { pts: [{ x: 0.5, y: 0.4 }, { x: 1, y: 1 }], t0: 400, t1: 500 };
  check('kalem kayması birleşir', joinPenSkips([a, b, c]).map(s => s.pts.length), [4, 2]);
  // hızlı çekilen çizgide kopukluk boyunca kalem yol alır: 0,4 aralık boşluk da birleşir; yavaş çizgide birleşmez
  const f1 = { pts: [{ x: 0, y: 0 }, { x: 0, y: 2 }], t0: 0, t1: 70 }, f2 = { pts: [{ x: 0, y: 2.4 }, { x: 0, y: 4 }], t0: 83, t1: 140 };
  const s1 = { pts: [{ x: 0, y: 0 }, { x: 0, y: 2 }], t0: 0, t1: 700 }, s2 = { pts: [{ x: 0, y: 2.4 }, { x: 0, y: 4 }], t0: 713, t1: 900 };
  check('hızlı çizgide kalem kayması', [joinPenSkips([f1, f2]).length, joinPenSkips([s1, s2]).length], [1, 2]);
}

// ---- sonradan çizgi: ♭ → bakiye → büyük mücenneb, ♯ → büyük mücenneb ----
for (let trial = 0; trial < 8; trial++) {
  const y = yFromPos(3);
  const marks = [
    { target: { kind: 'note', id: 'n', p: 3 }, acc: 'flat', left: 8.0, y },
    { target: { kind: 'pending', index: 0 }, acc: 'b4', left: 14.0, y },
    { target: { kind: 'keysig', id: 'k', p: 8 }, acc: 'sharp', left: 4.0, y: yFromPos(8) },
  ];
  const ctx = { notes: [], symbols: [], pd, system: 'aeu', headerEnd: -10, accMarks: marks };
  const up = r => r.ops.map(o => o.op === 'upgradeAcc' ? `${o.target.kind}:${o.acc}` : o.op).join(',');
  check('♭ + çizgi = bakiye', up(recognizeGroup([line(7.65, y - 1.1, 8.5, y - 1.25)], ctx)), 'note:b4');
  check('bakiye + çizgi = büyük mücenneb', up(recognizeGroup([line(13.6, y - 1.6, 14.5, y - 1.7)], ctx)), 'pending:b8');
  check('koma diyezi + üçüncü çizgi = küçük mücenneb', up(recognizeGroup([line(8.05, y + 0.9, 8.85, y + 0.7)], { ...ctx, accMarks: [{ target: { kind: 'note', id: 'n', p: 3 }, acc: 'd1', left: 8.0, y }] })), 'note:d5');
  check('♯ + üçüncü çizgi = büyük mücenneb', up(recognizeGroup([line(3.85, yFromPos(8) + 0.9, 5.15, yFromPos(8) + 0.6)], ctx)), 'keysig:d8');
  check('Batı sisteminde yükseltme yok', up(recognizeGroup([line(7.65, y - 1.1, 8.5, y - 1.25)], { ...ctx, system: 'west' })) !== 'note:b4', true);
}

// ---- donanım alanında küçük yakınlaştırma: ♭ (si, mi) + uzun çizgi = bakiye ----
for (let trial = 0; trial < 6; trial++) {
  const zones = { keyStart: 3, keyEnd: 7, timeEnd: 9, musicStart: 9 };
  const marks = [
    { target: { kind: 'keysig', id: 'k', p: 4 }, acc: 'flat', left: 3.8, y: yFromPos(4) },
    { target: { kind: 'keysig', id: 'k', p: 7 }, acc: 'flat', left: 4.8, y: yFromPos(7) },
  ];
  const kctx = { notes: [], symbols: [], pd, system: 'aeu', zones, accMarks: marks };
  const up = r => r.ops.map(o => o.op === 'upgradeAcc' ? `${o.target.p}:${o.acc}` : o.op).join(',');
  check('donanımda si ♭ + uzun çizgi = bakiye', up(recognizeGroup([line(3.1, yFromPos(4) - 1.0, 5.9, yFromPos(4) - 1.3)], kctx)), '4:b4');
  check('donanımda mi ♭ + uzun çizgi = bakiye', up(recognizeGroup([line(4.0, yFromPos(7) - 1.1, 6.6, yFromPos(7) - 1.4)], kctx)), '7:b4');
}

// ---- perde hesabı ----
const close = (a, b) => Math.abs(a - b) < 0.01;
check('AEU La4 = 69', close(pitchMidi(5, 4, null, 'aeu'), 69), true);
check('AEU Si4 = La + 203.91 sent', close(pitchMidi(6, 4, null, 'aeu'), 71.0391), true);
check('AEU Si koma bemolü (segâh)', close(pitchMidi(6, 4, 'b1', 'aeu'), 71.0391 - 0.2346), true);
check('AEU Fa bakiye diyezi', close(pitchMidi(3, 4, 'sharp', 'aeu') - pitchMidi(3, 4, null, 'aeu'), 0.9022), true);
check('Batı Si♭ = 70', close(pitchMidi(6, 4, 'flat', 'west'), 70), true);

// donanım satırdan satıra geçer, ölçü içi arıza ölçü çizgisine kadar
const d = newDoc();
d.symbols = [
  { id: 'k', type: 'keysig', staff: 0, x: 3.8, accs: [{ p: 4, acc: 'b1' }] },
  { id: 'a', type: 'note', staff: 0, x: 8, heads: [{ p: 4, acc: null }], dur: 'q', dots: 0 },
  { id: 'b', type: 'note', staff: 0, x: 10, heads: [{ p: 4, acc: 'natural' }], dur: 'q', dots: 0 },
  { id: 'c', type: 'note', staff: 0, x: 12, heads: [{ p: 4, acc: null }], dur: 'q', dots: 0 },
  { id: 'bar', type: 'bar', staff: 0, x: 14, kind: 'single' },
  { id: 'e', type: 'note', staff: 0, x: 16, heads: [{ p: 4, acc: null }], dur: 'q', dots: 0 },
  { id: 'f', type: 'note', staff: 1, x: 8, heads: [{ p: -3, acc: null }], dur: 'q', dots: 0 },
];
const evs = buildEvents(d).filter(e => e.kind === 'note').map(e => e.pitches[0].acc);
check('donanım + ölçü içi natürel', evs, ['b1', 'natural', 'natural', 'b1', 'b1']);

// payda "8" iki ayrı halka (kardan adam): halkalar kesişmese de 8'dir (rastgele sırayı bozmamak için en sonda)
for (let trial = 0; trial < 5; trial++) {
  const tz = { notes: [], symbols: [], pd, system: 'aeu', headerEnd: 3.4, firstMusicX: Infinity, keysigs: [], timesigs: [], bars: [] };
  check('ölçü 9/8 (iki halkalı 8)', summary(recognizeGroup([...T(DIG[9](), 4.2, 0), ellipse(4.7, 2.45, 0.32, 0.36), ellipse(4.7, 3.3, 0.45, 0.48)], tz)), 'timesig:9/8');
}

console.log(`\nAEU: ${pass} geçti, ${fail} kaldı`);
process.exit(fail ? 1 : 0);
