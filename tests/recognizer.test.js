// Tanıyıcı testi: gürültülü sentetik "el yazısı" çizgileriyle.
import { recognizeGroup, createPDollar, yFromPos, awaitingStems } from '../js/recognizer.js';
import { DEFAULT_TEMPLATES } from '../js/templates.js';

let seed = 7;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const jitter = (a = 0.06) => (rnd() - 0.5) * 2 * a;

function line(x1, y1, x2, y2, n = 20) {
  return Array.from({ length: n + 1 }, (_, i) => ({ x: x1 + (x2 - x1) * i / n + jitter(0.03), y: y1 + (y2 - y1) * i / n + jitter(0.03) }));
}
function ellipse(cx, cy, rx = 0.6, ry = 0.45, turns = 1.05, start = null) {
  const n = 40, a0 = start ?? rnd() * 6;
  return Array.from({ length: n + 1 }, (_, i) => {
    const a = a0 + turns * 2 * Math.PI * i / n;
    return { x: cx + rx * Math.cos(a) + jitter(0.04), y: cy + ry * Math.sin(a) + jitter(0.04) };
  });
}
function scribble(cx, cy) { // içi dolu baş
  const pts = [];
  for (let i = 0; i <= 60; i++) {
    const t = i / 60;
    pts.push({ x: cx - 0.55 + 1.1 * ((i % 10) < 5 ? (i % 5) / 5 : 1 - (i % 5) / 5) + jitter(0.05), y: cy - 0.4 + 0.8 * t + jitter(0.05) });
  }
  return pts;
}
function poly(points, step = 0.08) {
  const out = [];
  for (let i = 0; i < points.length - 1; i++) {
    const [x1, y1] = points[i], [x2, y2] = points[i + 1];
    const n = Math.max(1, Math.ceil(Math.hypot(x2 - x1, y2 - y1) / step));
    for (let k = 0; k < n; k++) out.push({ x: x1 + (x2 - x1) * k / n + jitter(0.04), y: y1 + (y2 - y1) * k / n + jitter(0.04) });
  }
  return out;
}
const T = (pts, dx, dy, s = 1) => pts.map(p => ({ x: p.x * s + dx, y: p.y * s + dy }));

const pd = createPDollar();
const ctxEmpty = { notes: [], symbols: [], pd, headerEnd: -10 };
let pass = 0, fail = 0;
function check(name, got, want) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) pass++; else { fail++; console.log(`✗ ${name} [${globalThis.__lastLabel}]\n   beklenen: ${JSON.stringify(want)}\n   gelen:    ${JSON.stringify(got)}`); }
}
const sum = r => (globalThis.__lastLabel = r.label, r.ops).map(o => o.op === 'addNotes'
  ? o.notes.map(n => `${n.dur}${'.'.repeat(n.dots)}:${n.heads.map(h => h.p + (h.acc ? h.acc[0] : '')).join('+')}`).join(' ') + (o.beams.length ? ` beam${o.beams.length}` : '')
  : o.op === 'addSymbol' ? `${o.symbol.type}:${o.symbol.dur || o.symbol.kind}` : o.op === 'modify' ? `mod:${JSON.stringify(o.changes)}` : o.op === 'setAcc' || o.op === 'pendingAcc' ? `${o.op}:${o.acc}` : o.op).join(',');

for (let trial = 0; trial < 5; trial++) {
  const y3 = yFromPos(3); // A4 (2. aralık)
  const y6 = yFromPos(6);
  check('boş baş = birlik', sum(recognizeGroup([ellipse(5, y3)], ctxEmpty)), 'w:3');
  check('boş baş+sap = ikilik', sum(recognizeGroup([ellipse(5, y3), line(5.6, y3, 5.6, y3 - 3.4)], ctxEmpty)), 'h:3');
  check('dolu baş+sap = dörtlük', sum(recognizeGroup([scribble(5, y3), line(5.6, y3, 5.6, y3 - 3.4)], ctxEmpty)), 'q:3');
  check('dolu baş+aşağı sap', sum(recognizeGroup([scribble(5, y6), line(4.42, y6, 4.42, y6 + 3.4)], ctxEmpty)), 'q:6');
  check('sekizlik (bayrak)', sum(recognizeGroup([scribble(5, y3), line(5.6, y3, 5.6, y3 - 3.4),
    poly([[5.6, y3 - 3.4], [5.9, y3 - 2.8], [6.5, y3 - 2.3], [6.3, y3 - 1.5]])], ctxEmpty)), '8:3');
  check('onaltılık (2 bayrak)', sum(recognizeGroup([scribble(5, y3), line(5.6, y3, 5.6, y3 - 3.4),
    poly([[5.6, y3 - 3.4], [6.1, y3 - 2.9], [6.4, y3 - 2.3]]), poly([[5.6, y3 - 2.6], [6.1, y3 - 2.1], [6.4, y3 - 1.5]])], ctxEmpty)), '16:3');
  // tek hamlede baş + sap
  const headStem = ellipse(5, y3, 0.6, 0.45, 1.0, 0).concat(line(5.6, y3, 5.6, y3 - 3.4).slice(1));
  check('tek hamle baş+sap', sum(recognizeGroup([headStem], ctxEmpty)), 'h:3');
  check('noktalı ikilik', sum(recognizeGroup([ellipse(5, y3), line(5.6, y3, 5.6, y3 - 3.4), line(6.3, y3 - 0.4, 6.35, y3 - 0.38, 2)], ctxEmpty)), 'h.:3');
  check('akor', sum(recognizeGroup([scribble(5, yFromPos(2)), scribble(5, yFromPos(4)), line(5.6, yFromPos(2), 5.6, yFromPos(4) - 3.3)], ctxEmpty)), 'q:2+4');
  // diyez + nota birlikte
  const sharp = [line(3.4, y3 - 1.4, 3.35, y3 + 1.5), line(3.95, y3 - 1.6, 3.9, y3 + 1.4), line(3.0, y3 - 0.3, 4.3, y3 - 0.65), line(3.0, y3 + 0.6, 4.3, y3 + 0.25)];
  check('diyezli dörtlük', sum(recognizeGroup([...sharp, scribble(5.2, y3), line(5.8, y3, 5.8, y3 - 3.4)], ctxEmpty)), 'q:3s');
  const flat = [poly([[3.6, y3 - 2.2], [3.6, y3 + 0.4], [3.8, y3 - 0.1], [4.1, y3 - 0.3], [4.35, y3 - 0.15], [4.3, y3 + 0.15], [3.6, y3 + 0.45]])];
  check('bemollü dörtlük', sum(recognizeGroup([...flat, scribble(5.2, y3), line(5.8, y3, 5.8, y3 - 3.4)], ctxEmpty)), 'q:3f');
  // yalnız arıza → bekleyen
  check('yalnız diyez', sum(recognizeGroup(sharp, ctxEmpty)), 'pendingAcc:sharp');
  check('yalnız bemol', sum(recognizeGroup(flat, ctxEmpty)), 'pendingAcc:flat');
  const nat = [poly([[3.5, y3 - 1.6], [3.5, y3 + 0.6], [4.3, y3 + 0.35]]), poly([[4.3, y3 + 1.6], [4.3, y3 - 0.6], [3.5, y3 - 0.35]])];
  check('yalnız natürel', sum(recognizeGroup(nat, ctxEmpty)), 'pendingAcc:natural');
  // ölçü çizgisi
  check('ölçü çizgisi', sum(recognizeGroup([line(10, -0.1, 10.05, 4.1)], ctxEmpty)), 'bar:single');
  // suslar
  check('dörtlük sus', sum(recognizeGroup([poly([[8.1, 0.5], [8.75, 1.3], [8.2, 2.0], [8.8, 2.7], [8.25, 2.75], [8.55, 3.4]])], ctxEmpty)), 'rest:q');
  check('sekizlik sus', sum(recognizeGroup([poly([[8.15, 1.45], [8.0, 1.25], [8.2, 1.1], [8.35, 1.3], [8.2, 1.55], [8.55, 1.5], [8.9, 1.25], [8.4, 3.0]])], ctxEmpty)), 'rest:8');
  {
    // onaltılık sus: tepede kancalı gövde + ayrı ikinci kanca; kalemin dokunup kalkmasıyla oluşan noktacık kanca sayılmaz
    const body = poly([[8.15, 1.45], [8.0, 1.25], [8.2, 1.1], [8.35, 1.3], [8.2, 1.55], [8.55, 1.5], [8.9, 1.25], [8.4, 3.4]]);
    const hook2 = poly([[7.95, 2.1], [8.1, 1.95], [8.25, 2.05], [8.15, 2.25], [8.4, 2.25], [8.75, 2.0]]);
    const tap = [{ x: 8.05, y: 1.05 }, { x: 8.06, y: 1.07 }];
    check("noktacık kanca sayılmaz (onaltılık sus)", sum(recognizeGroup([tap, body, hook2], ctxEmpty)), sum(recognizeGroup([body, hook2], ctxEmpty)));
  }
  check('birlik sus', sum(recognizeGroup([scribbleBar(8, 1.25)], ctxEmpty)), 'rest:w');
  check('ikilik sus', sum(recognizeGroup([scribbleBar(8, 1.75)], ctxEmpty)), 'rest:h');

  // mevcut notaya ekleme
  const existing = { id: 'n1', x: 5, heads: [{ x: 5, y: y3, p: 3 }], hasStem: true, stemDir: 'up', tip: { x: 5.6, y: y3 - 3.5 }, dur: 'q', dots: 0 };
  const ctx1 = { notes: [existing], symbols: [{ id: 'n1', box: { minX: 4.3, maxX: 5.7, minY: y3 - 3.5, maxY: y3 + 0.5 } }], pd, headerEnd: -10, firstMusicX: 5 };
  check('sonradan bayrak', sum(recognizeGroup([poly([[5.65, y3 - 3.4], [6.0, y3 - 2.8], [6.5, y3 - 2.3], [6.3, y3 - 1.6]])], ctx1)), 'mod:{"dur":"8"}');
  check('sonradan nokta', sum(recognizeGroup([line(6.1, y3 - 0.35, 6.15, y3 - 0.33, 2)], ctx1)), 'mod:{"dots":1}');
  check('sonradan diyez', sum(recognizeGroup(sharp, ctx1)), 'setAcc:sharp');
  check('karalama silme', sum(recognizeGroup([poly([[4, y3 - 1], [6, y3 - 0.6], [4, y3 - 0.2], [6, y3 + 0.2], [4, y3 + 0.5], [6, y3 + 0.8]])], ctx1)), 'erase');
  const n2 = { ...existing, id: 'n2', x: 8, heads: [{ x: 8, y: y3, p: 3 }], tip: { x: 8.6, y: y3 - 3.5 } };
  check('kiriş', sum(recognizeGroup([line(5.6, y3 - 3.4, 8.6, y3 - 3.45)], { ...ctx1, notes: [existing, n2] })), 'beam');
  const stemless = { ...existing, id: 'n3', hasStem: false, tip: null, dur: 'w' };
  check('sonradan sap', sum(recognizeGroup([line(5.6, y3 + 0.1, 5.6, y3 - 3.3)], { ...ctx1, notes: [stemless] })), 'mod:{"hasStem":true,"dur":"h"}');
}

function scribbleBar(x, cy) {
  const pts = [];
  for (let i = 0; i <= 8; i++) pts.push({ x: x - 0.6 + (i % 2) * 1.2 + jitter(0.04), y: cy - 0.22 + 0.055 * i + jitter(0.02) });
  return pts;
}

// HOMUS ölçümünden: yassı/nokta gibi yazılmış dolu baş ve tek hamlede açık "4"
{
  const y3 = yFromPos(3);
  const flatHead = poly([[4.5, y3 + 0.1], [5.5, y3 - 0.1], [4.6, y3 + 0.15], [5.5, y3 - 0.05]]);
  check('yassı dolu baş + sap = dörtlük', sum(recognizeGroup([line(5.6, y3 - 3.4, 5.6, y3), flatHead], ctxEmpty)), 'q:3');
  const dotHead = poly([[5.2, y3], [5.35, y3 + 0.1], [5.25, y3 + 0.2]]);
  check('nokta gibi baş + sap = dörtlük', sum(recognizeGroup([line(5.6, y3 - 3.4, 5.6, y3), dotHead], ctxEmpty)), 'q:3');
  check('kuyruklu ölçü çizgisi nota değil', sum(recognizeGroup([poly([[8, 0], [8, 4], [7.7, 4.15]])], ctxEmpty)).startsWith('q'), false);
  const four = (dy) => poly([[6.1, dy], [6.05, dy + 1.0], [6.45, dy + 1.15], [6.9, dy + 1.0], [6.85, dy + 0.1], [6.8, dy + 1.9]]);
  const zctx = { ...ctxEmpty, zones: { keyStart: 2, keyEnd: 3, timeEnd: 10 } };
  const r = recognizeGroup([four(0.05), four(2.05)], zctx);
  check('açık 4/4 ölçü', r.ops[0] && r.ops[0].symbol ? `${r.ops[0].symbol.num}/${r.ops[0].symbol.den}` : 'yok', '4/4');
  // bitişik "12" / "8" ve geniş yazılmış "2"
  const one = poly([[5.6, 0.1], [5.6, 1.9]]);
  const two = (x, y, w = 1) => poly([[x, y + 0.45], [x + 0.45 * w, y], [x + 0.9 * w, y + 0.4], [x + 0.05, y + 1.9], [x + 1.0 * w, y + 1.9]]);
  const eight = (x, y) => poly([[x + 0.85, y + 0.3], [x + 0.5, y], [x + 0.15, y + 0.35], [x + 0.5, y + 0.9], [x + 0.9, y + 1.4], [x + 0.5, y + 2], [x + 0.1, y + 1.45], [x + 0.5, y + 0.9], [x + 0.85, y + 0.3]]);
  const r12 = recognizeGroup([one, two(5.75, 0.05), eight(5.8, 2.1)], zctx);
  check('bitişik 12/8', r12.ops[0] && r12.ops[0].symbol ? `${r12.ops[0].symbol.num}/${r12.ops[0].symbol.den}` : 'yok', '12/8');
  const r22 = recognizeGroup([two(5.5, 0.05, 1.8), two(5.5, 2.05, 1.8)], zctx);
  check('geniş 2/2', r22.ops[0] && r22.ops[0].symbol ? `${r22.ops[0].symbol.num}/${r22.ops[0].symbol.den}` : 'yok', '2/2');
  // aksak ölçüler (HOMUS'ta 5 ve 7 yok; HOMUS ayarları bunları bozmamalı)
  const D = (pts, x, y) => poly(pts.map(([a, b]) => [x + a, y + b]));
  const five = (x, y) => D([[0.9, 0], [0.2, 0], [0.1, 0.9], [0.6, 0.75], [0.95, 1.25], [0.8, 1.85], [0.1, 1.9]], x, y);
  const seven = (x, y) => D([[0, 0.05], [1, 0.05], [0.35, 2]], x, y);
  for (const [nm, f, want] of [['5/8', five, '5/8'], ['7/8', seven, '7/8']]) {
    const rr = recognizeGroup([f(5.5, 0.05), eight(5.5, 2.05)], zctx);
    check('aksak ' + nm, rr.ops[0] && rr.ops[0].symbol ? `${rr.ops[0].symbol.num}/${rr.ops[0].symbol.den}` : 'yok', want);
  }
  const r108 = recognizeGroup([one, D([[0.5, 0], [0.1, 0.5], [0.1, 1.5], [0.5, 2], [0.9, 1.5], [0.9, 0.5], [0.5, 0]], 6.0, 0.05), eight(5.8, 2.1)], zctx);
  check('aksak 10/8', r108.ops[0] && r108.ops[0].symbol ? `${r108.ops[0].symbol.num}/${r108.ops[0].symbol.den}` : 'yok', '10/8');
  // ucunda kuyruk olan ölçü çizgisi; "Z" gibi tek hamlede çizilmiş diyez çizgileri
  check('kuyruklu ölçü çizgisi', sum(recognizeGroup([poly([[20, 0], [20, 3.95], [20.25, 3.75]])], ctxEmpty)), 'bar:single');
  const zSharp = [poly([[8.35, 0.6], [8.32, 3.5]]), poly([[8.95, 0.4], [8.92, 3.35]]), poly([[8.0, 1.7], [9.3, 1.38], [8.0, 2.6], [9.3, 2.28]])];
  check('Z biçimli diyez', sum(recognizeGroup(zSharp, { ...ctxEmpty, system: 'aeu' })), 'pendingAcc:sharp');
  // kullanıcı örneklerinden çıkan yazım biçimleri (sentetik kopyalar)
  {
    const aeu = { ...ctxEmpty, system: 'aeu' };
    const smallFlat = (x, y) => poly([[x, y], [x, y + 1.2], [x + 0.02, y + 1.9], [x + 0.4, y + 1.45], [x + 0.55, y + 1.75], [x + 0.3, y + 2.1], [x + 0.03, y + 2.15]]);
    check('küçük tek hamle ♭', sum(recognizeGroup([smallFlat(8, 0.6)], aeu)), 'pendingAcc:flat');
    check('küçük ♭ + dik çizgi = bakiye', sum(recognizeGroup([smallFlat(8, 0.6), poly([[7.7, 1.75], [8.45, 1.0]])], aeu)), 'pendingAcc:b4');
    const komaFlat = poly([[8.5, 0.6], [8.5, 1.9], [8.48, 2.7], [8.1, 2.4], [7.95, 2.0], [8.2, 1.75], [8.47, 1.9]]);
    check('tek hamle koma bemolü', sum(recognizeGroup([komaFlat], aeu)), 'pendingAcc:b1');
    const smallHead = poly([[5.95, 3.0], [6.3, 2.75], [6.55, 3.0], [6.25, 3.3], [5.95, 3.0]]);
    check('küçük boş baş + ayrı sap = ikilik', sum(recognizeGroup([smallHead, line(6.6, 3.0, 6.6, 0.7)], aeu)), 'h:2');
    const fh = (x, y) => scribble(x, y).map(p => ({ x: x + (p.x - x) * 0.55, y: y + (p.y - y) * 0.6 }));
    const pair = recognizeGroup([fh(4.6, 3.0), fh(6.8, 2.6), line(4.95, 3.0, 4.95, 0.9), line(7.15, 2.6, 7.15, 0.8), line(4.95, 0.9, 7.15, 0.8)], aeu);
    check('küçük başlı kirişli iki sekizlik', pair.ops[0] && pair.ops[0].op === 'addNotes' ? pair.ops[0].notes.map(n => n.dur).join('/') + ' kiriş' + pair.ops[0].beams.length : 'yok', '8/8 kiriş1');
    const five = [poly([[5.6, 0.3], [5.55, 0.9], [5.95, 0.8], [6.25, 1.2], [6.15, 1.7], [5.6, 1.8]]), poly([[5.6, 0.3], [6.3, 0.2]])];
    const r5 = recognizeGroup([...five, eight(5.5, 2.1)], zctx);
    check('üst çizgisi ayrı "5" → 5/8', r5.ops[0] && r5.ops[0].symbol ? `${r5.ops[0].symbol.num}/${r5.ops[0].symbol.den}` : 'yok', '5/8');
  }
  // kullanıcı bildirimi: noktalı 8'lik/16'lık, birlikte çekilen iki kiriş, 8'lik + iki 16'lık
  {
    const big = (cx, cy, r) => Array.from({ length: 13 }, (_, i) => ({ x: cx + r * Math.cos(i / 12 * 6.28), y: cy + r * Math.sin(i / 12 * 6.28) }));
    const n8 = [scribble(10, 3), line(10.6, 3, 10.6, -0.2), poly([[10.6, -0.2], [11.0, 0.5], [11.4, 1.1], [11.2, 1.7]])];
    check('noktalı 8\'lik (iri nokta)', sum(recognizeGroup([...n8, big(11.3, 2.9, 0.28)], ctxEmpty)), '8.:2');
    const mk = (i, dur = 'q') => ({ id: 'n' + i, x: 10 + i * 2, heads: [{ x: 10 + i * 2, y: 3 }], hasStem: true, stemDir: 'up', tip: { x: 10.6 + i * 2, y: 0 }, dur });
    const four = [0, 1, 2, 3].map(i => mk(i));
    const r4 = recognizeGroup([line(10.6, 0, 16.6, 0), line(10.6, 0.6, 16.6, 0.6)], { ...ctxEmpty, notes: four });
    check('iki kiriş birlikte → 4×16', r4.ops[0] && r4.ops[0].op === 'beam' ? Object.values(r4.ops[0].levels).join(',') : 'yok', '2,2,2,2');
    const r3 = recognizeGroup([line(10.6, 0, 14.6, 0), line(12.6, 0.6, 14.6, 0.6)], { ...ctxEmpty, notes: four.slice(0, 3) });
    check('8\'lik + iki 16\'lık kirişi', r3.ops[0] && r3.ops[0].op === 'beam' ? r3.ops[0].ids.map(id => r3.ops[0].levels[id]).join(',') : 'yok', '1,2,2');
    const one = sum(recognizeGroup([big(10.95, 2.9, 0.25)], { ...ctxEmpty, notes: [{ ...mk(0), x: 10, dur: '8' }] }));
    check('sonradan iri nokta', one, 'mod:{"dots":1}');
  }
  // tanıma kaydından: hızlı karalanmış küçük dolu baş (≈1,3 tur) dörtlüktür, ikilik değil
  {
    const quick = Array.from({ length: 34 }, (_, i) => { const a = i / 33 * Math.PI * 2 * 1.3; return { x: 8 + 0.3 * Math.cos(a), y: 3 + 0.22 * Math.sin(a) }; });
    check('hızlı küçük dolu baş + sap = dörtlük', sum(recognizeGroup([quick, line(8.32, 3, 8.32, 0.9)], ctxEmpty)), 'q:2');
    const hollowSmall = Array.from({ length: 30 }, (_, i) => { const a = i / 29 * Math.PI * 2 * 1.02; return { x: 8 + 0.32 * Math.cos(a), y: 3 + 0.24 * Math.sin(a) }; });
    check('küçük boş baş + sap = ikilik', sum(recognizeGroup([hollowSmall, line(8.33, 3, 8.33, 0.9)], ctxEmpty)), 'h:2');
  }
  // kullanıcı ölçüsü: dizgide saplar yukarı dönmüş notalara, el yazısındaki gibi alttan çekilen kiriş;
  // kirişli notanın sapına sonradan eklenen 32'lik kancası
  {
    const up = [0, 1, 2, 3].map(i => ({ id: 'u' + i, x: 10 + i * 2.2, heads: [{ x: 10 + i * 2.2, y: 1.5 }], hasStem: true, stemDir: 'up', tip: { x: 10.56 + i * 2.2, y: -2 }, dur: 'q' }));
    const rb = recognizeGroup([line(9.5, 4.5, 16.1, 4.5)], { ...ctxEmpty, notes: up });
    check('ters yöndeki sap ucuna kiriş', rb.ops[0] && rb.ops[0].op === 'beam' ? rb.ops[0].ids.length : 'yok', 4);
    const beamed = up.map(n => ({ ...n, beam: 'b1', dur: '16', stemDir: 'down', tip: { x: n.x - 0.56, y: 5 } }));
    const rh = recognizeGroup([line(11.64, 3.2, 10.9, 3.2)], { ...ctxEmpty, notes: beamed });
    check('sapın ortasına çekilen kanca', rh.ops[0] && rh.ops[0].op === 'beam' ? JSON.stringify(rh.ops[0].levels) : 'yok', '{"u1":1}');
  }
  // kullanıcı ölçüsü (tek grupta): önce dört baş, sonra her başın ~0,9 solunda ve ~1 altında başlayan saplar,
  // içeride kalan ikinci kiriş, kısa kalmış ana kiriş, 32'lik kancası ve nokta → noktalı 16 + 32 + 16 + 16
  {
    const hx = [21.6, 23.3, 24.4, 25.6], hy = [0.6, 0.0, 0.6, 1.0];
    const st = hx.map((x, i) => Array.from({ length: 30 }, (_, k) => { const a = k / 29 * Math.PI * 2 * 1.6; return { x: x + 0.27 * Math.cos(a), y: hy[i] + 0.24 * Math.sin(a) }; }));
    const sx = [20.9, 22.25, 23.35, 24.5];
    sx.forEach((x, i) => st.push(line(x, hy[i] + 1.1, x, hy[i] + 3.4)));
    st.push(line(20.8, 3.75, 23.3, 3.7));          // ana kiriş (kısa kalmış)
    st.push(line(20.8, 2.85, 24.7, 2.85));         // ikinci kiriş (içeride)
    st.push(line(21.75, 2.35, 22.25, 2.35));       // 32'lik kancası
    st.push(Array.from({ length: 6 }, (_, k) => ({ x: 22.05 + 0.05 * Math.cos(k), y: 0.5 + 0.05 * Math.sin(k) }))); // nokta
    const r = recognizeGroup(st, { ...ctxEmpty, system: 'aeu' });
    const o = r.ops.find(o => o.op === 'addNotes');
    check('başlar önce, saplar kayık: 16. 32 16 16', o ? o.notes.map(n => n.dur + '.'.repeat(n.dots)).join(' ') + ' k' + o.beams.length : 'yok', '16. 32 16 16 k1');
  }
  // yazım kütüphanesi örneklerinden: sık 32'likler (sap uçlarında kalem kuyruğu), parça parça çekilmiş kiriş, uzun kanca
  {
    const hd = (x, y) => Array.from({ length: 30 }, (_, k) => { const a = k / 29 * Math.PI * 2 * 1.6; return { x: x + 0.27 * Math.cos(a), y: y + 0.24 * Math.sin(a) }; });
    const grp = (xs, extra) => { const st = []; xs.forEach(x => { st.push(hd(x, 3)); }); xs.forEach(x => { st.push([...line(x + 0.35, 2.9, x + 0.35, 0), { x: x + 0.3, y: 2.95 }, { x: x + 0.22, y: 3.05 }]); }); return st.concat(extra); };
    const durs = r => { const o = r.ops.find(o => o.op === 'addNotes'); return o ? o.notes.map(n => n.dur + '.'.repeat(n.dots)).join(' ') : 'yok'; };
    const x8 = [10, 11.1, 12.2, 13.3, 14.4, 15.5, 16.6, 17.7];
    const r32 = recognizeGroup(grp(x8, [line(10.35, 0, 18.05, 0), line(10.35, 0.55, 18.05, 0.5), line(10.35, 1.05, 18.05, 0.95)]), ctxEmpty);
    check('sekiz 32\'lik (sık, kuyruklu saplar)', durs(r32), '32 32 32 32 32 32 32 32');
    const x6 = [10, 11.4, 12.8, 14.2, 15.6, 17.0];
    const r6 = recognizeGroup(grp(x6, [line(10.35, 0, 17.35, 0), line(10.35, 0.6, 16.3, 0.6), line(15.6, 0.6, 17.35, 0.6), line(10.35, 1.2, 14.55, 1.2)]), ctxEmpty);
    check('dört 32\'lik + iki 16\'lık (ikinci kiriş iki parça)', durs(r6), '32 32 32 32 16 16');
    const r816 = recognizeGroup(grp([10, 12], [line(10.35, 0, 12.35, 0), line(12.35, 0.6, 11.15, 0.6)]), ctxEmpty);
    check('8\'lik + 16\'lık (uzun kanca)', durs(r816), '8 16');
    // bir notanın sapı unutulmuş: kirişin altındaki baş yine o kirişin notası
    const st7 = grp(x8, [line(10.35, 0, 18.05, 0), line(10.35, 0.55, 18.05, 0.5), line(10.35, 1.05, 18.05, 0.95)]);
    st7.splice(8 + 6, 1);
    st7[6] = Array.from({ length: 40 }, (_, k) => { const a = k / 39 * Math.PI * 2 * 1.8; return { x: 16.6 + 0.3 * Math.cos(a) * (1 - k / 60), y: 3 + 0.26 * Math.sin(a) * (1 - k / 60) }; });
    check('sekiz 32\'lik, bir sap eksik', durs(recognizeGroup(st7, ctxEmpty)), '32 32 32 32 32 32 32 32');
  }
  // hızlı yazımda sağa yatık sap (~28°), tepeden geri inip sağa açılan bayrak; ikinci bayrak ayrı hamlede
  {
    const hd = Array.from({ length: 30 }, (_, k) => { const a = k / 29 * Math.PI * 2 * 1.6; return { x: 10 + 0.3 * Math.cos(a), y: 3 + 0.25 * Math.sin(a) }; });
    const stemFlag = [...line(10.3, 2.8, 11.68, 0.2), ...line(11.68, 0.2, 11.62, 0.6, 5).slice(1), ...line(11.62, 0.6, 12.3, 1.6, 10).slice(1)];
    const durs = r => { const o = r.ops.find(o => o.op === 'addNotes'); return o ? o.notes.map(n => n.dur).join(' ') : 'yok'; };
    check("yatık saplı 8'lik", durs(recognizeGroup([hd, stemFlag], ctxEmpty)), '8');
    check("yatık saplı 16'lık", durs(recognizeGroup([hd, stemFlag, line(11.25, 1.2, 11.95, 2.0)], ctxEmpty)), '16');
    // ikinci bayrak sapın sağında küçük kapalı kıvrım (baş sanılmamalı)
    const curl = Array.from({ length: 30 }, (_, k) => { const t = k / 29 * Math.PI * 2; return { x: 11.75 + 0.4 * Math.cos(t), y: 1.55 + 0.3 * Math.sin(t) }; });
    check("kıvrık ikinci bayrak: 16'lık", durs(recognizeGroup([hd, stemFlag, curl], ctxEmpty)), '16');
  }
  // yazım kütüphanesi (arızalar): tek hamle natürel, uzun orta çizgili küçük mücenneb diyezi, tek hamle bemol + çizgi = bakiye
  {
    const acc = strokes => { const r = recognizeGroup(strokes, { ...ctxEmpty, system: 'aeu' }); const o = r.ops.find(o => o.op === 'pendingAcc'); return o ? o.acc : r.label; };
    const path = pts => pts.slice(1).flatMap((q, i) => line(pts[i][0], pts[i][1], q[0], q[1], 8).slice(i ? 1 : 0));
    const nat = path([[10, -0.4], [10, 2.0], [10, 1.3], [11, 1.2], [11, 2.1], [10, 2.3], [11.1, 1.9], [11.05, 3.9]]);
    check('tek hamle natürel', acc([nat]), 'natural');
    check('küçük mücenneb diyezi (uzun orta çizgi, alt çizgi sap dibinde)',
      acc([line(10, 0.6, 10, 3.8), line(9.4, 1.9, 10.7, 1.4), line(8.6, 3.5, 11.4, 2.1), line(9.4, 3.9, 10.7, 3.4)]), 'd5');
    const flat1 = path([[10.4, 0], [10.1, 3.3], [10.1, 2.5], [10.6, 2.1], [11, 2.5], [10.7, 3.1], [10.0, 3.3]]);
    check('tek hamle bemol + çizgi = bakiye bemolü', acc([flat1, line(9.4, 2.2, 10.9, 1.3)]), 'b4');
    // benzer bir diyezin kişisel şablonu (çizgi sayısı farklı) yapı kuralını ezmemeli
    const d5ink = [line(10, 0.3, 10, 4.0), line(9.4, 1.4, 10.6, 1.1), line(9.4, 2.3, 10.6, 2.0), line(9.4, 3.2, 10.6, 2.9)];
    const pdSharp = createPDollar([{ name: 'd1', lib: 1, strokes: [line(10, 0.3, 10, 4.0), line(9.4, 1.4, 10.6, 1.1), line(9.4, 2.3, 10.6, 2.0), line(9.4, 3.2, 10.6, 2.9)] }]);
    const rr = recognizeGroup(d5ink, { ...ctxEmpty, system: 'aeu', pd: pdSharp }).ops.find(o => o.op === 'pendingAcc');
    check('kişisel şablon yapıyı ezmez (3 çizgi = küçük mücenneb)', rr ? rr.acc : 'yok', 'd5');
  }
  // tek hamle zikzak = dörtlük sus (arıza değil)
  const zz = poly([[10.1, 0.6], [10.7, 1.3], [10.15, 1.9], [10.75, 2.6], [10.2, 2.9], [10.5, 3.5]]);
  check('zikzak dörtlük sus', sum(recognizeGroup([zz], { ...ctxEmpty, system: 'aeu' })), 'rest:q');
  // iki yarım yaydan birlik nota
  const arcA = ellipse(14, y3, 0.6, 0.45, 0.55, Math.PI * 0.95), arcB = ellipse(14, y3, 0.6, 0.45, 0.55, Math.PI * 1.95);
  check('iki yaydan birlik nota', sum(recognizeGroup([arcA, arcB], ctxEmpty)), 'w:3');
  // yassı içi boş halka + sap (aynı hamlede) = ikilik
  const halfOne = ellipse(5, y3, 0.6, 0.42, 1.0, 0).concat(line(5.6, y3, 5.6, y3 - 3.4).slice(1));
  check('aynı hamlede boş baş + sap = ikilik', sum(recognizeGroup([halfOne], ctxEmpty)), 'h:3');
}

// ek çizgili notalar (porte dışı): alttaki ek çizgiler bayrak/kiriş/arıza sayılmaz, perde ek çizgilerden bulunur
for (let trial = 0; trial < 4; trial++) {
  const led = (x, y) => line(x - 0.75, y, x + 0.75, y);
  const downStem = (x, y, len = 3.3) => line(x - 0.58, y, x - 0.58, y + len);
  // la: ek çizgi başın ortasından
  check('la (bir ek çizgi, baş çizginin üstünde)', sum(recognizeGroup([led(5, -1), scribble(5, -1), downStem(5, -1)], ctxEmpty)), 'q:10');
  // si: ek çizgi başın alt kenarında
  check('si (bir ek çizgi, baş çizginin üstünde oturuyor)', sum(recognizeGroup([led(5, -0.95), scribble(5, -1.45), downStem(5, -1.45)], ctxEmpty)), 'q:11');
  // do: sıkışık iki ek çizgi, baş üsttekinin üstüne oturtulmuş; ikilik (ek çizgiler bayrak değil)
  check('do (iki sıkışık ek çizgi) ikilik', sum(recognizeGroup([led(5, -0.95), led(5, -1.7), ellipse(5, -2.1), downStem(5, -2.1)], ctxEmpty)), 'h:12');
  // kirişli iki sekizlik: sol, la (ek çizgili); eğik kiriş kısa kalan ilk sapın ucunu aşıyor
  check('kirişli sol–la, ek çizgi ve taşan kiriş', sum(recognizeGroup([scribble(10, -0.5), led(12, -1.05), scribble(12, -1),
    line(9.42, -0.3, 9.42, 1.6), line(11.42, -0.8, 11.42, 2.0), line(9.1, 2.8, 11.6, 1.9)], ctxEmpty)), '8:9 8:10 beam1');
  // üstünden geri dönülmüş sap (aşağı inip yukarı çıkan) yine sap
  const retraced = poly([[4.42, 2.0], [4.47, 4.0], [4.36, 2.6]]);
  check('iki kez çekilmiş sap', sum(recognizeGroup([scribble(5, 2.0), retraced], ctxEmpty)), 'q:4');
  // portenin altı: do (p = -2) bir ek çizgiyle
  check('alt do (bir ek çizgi)', sum(recognizeGroup([led(5, 5), scribble(5, 5), line(5.58, 5, 5.58, 1.7)], ctxEmpty)), 'q:-2');
}

// aşağı saplı dört 16'lık: biri küçük (nokta gibi) yazılmış başın sapı iki kez çekilmiş — yine dört nota
for (let trial = 0; trial < 4; trial++) {
  const y = yFromPos(5), xs = [10, 11.4, 12.8, 14.2];
  const small = (cx, cy) => ellipse(cx, cy, 0.18, 0.16, 1.6);
  const st = [scribble(xs[0], y), small(xs[1], y), scribble(xs[2], y), scribble(xs[3], y),
    line(xs[0] - 0.58, y, xs[0] - 0.58, y + 3.2), poly([[xs[1] - 0.2, y + 0.2], [xs[1] - 0.17, y + 3.2], [xs[1] - 0.25, y + 1.6]]),
    line(xs[2] - 0.58, y, xs[2] - 0.58, y + 3.2), line(xs[3] - 0.58, y, xs[3] - 0.58, y + 3.2),
    line(xs[0] - 0.58, y + 3.2, xs[3] - 0.58, y + 3.2), line(xs[0] - 0.58, y + 2.5, xs[3] - 0.58, y + 2.5)];
  const r = recognizeGroup(st, ctxEmpty), o = r.ops[0];
  check('dört 16\'lık (küçük baş, iki kez çekilmiş sap)', o && o.op === 'addNotes' ? o.notes.map(n => n.dur).join(' ') : r.label, '16 16 16 16');
}

// önce başlar, sonra saplar: yalnız başlar (ve ek çizgileri) yazılmışken tanıma daha uzun bekler
{
  const y5 = yFromPos(5);
  check('yalnız başlar: sap bekleniyor', awaitingStems([scribble(5, y5), scribble(6.5, y5 + 0.5), scribble(8, y5 + 0.5)]), true);
  check('ek çizgili başlar: sap bekleniyor', awaitingStems([line(4.3, -1, 5.7, -1), scribble(5, -1), scribble(6.8, -0.5)]), true);
  // (iPad kaydı: saplar sonradan tek tek çizilirken arada duraklanıyor; sapsız baş kaldıkça beklenir)
  check('sapı henüz çizilmemiş ikinci baş: bekler', awaitingStems([scribble(5, y5), line(5.6, y5, 5.6, y5 - 3.4), scribble(7, y5)]), true);
  check('her başın sapı var: beklemez', awaitingStems([scribble(5, y5), line(5.6, y5, 5.6, y5 - 3.4), scribble(7, y5), line(7.6, y5, 7.6, y5 - 3.4)]), false);
  check('tek baş (birlik): beklemez', awaitingStems([ellipse(5, y5)]), false);
}

// ölçü çizgisinin hemen sağı: ilk notanın natüreli ve aşağı saplı sekizlik ölçü rakamı sanılmaz; üst üste pay/payda yine ölçü
{
  const tplOf = n => DEFAULT_TEMPLATES.filter(t => t[0] === n).map(t => t[1]);
  const place = (st, k, dx, dy) => st.map(a => a.map(p => ({ x: p.x * k + dx + jitter(0.03), y: p.y * k + dy + jitter(0.03) })));
  const bctx = { notes: [], symbols: [], pd, system: 'aeu', headerEnd: 3.4, firstMusicX: 8, keysigs: [], timesigs: [], bars: [20], barsInfo: [{ id: 'bar', x: 20, kind: 'single' }], voltas: [] };
  for (const t of tplOf('natural')) {
    // si'nin natüreli (portenin üstüne taşar) ve sol'ün natüreli (portenin içinde)
    for (const cy of [-0.6, 1.5]) {
      const st = place(t, 1.0, 20.8, cy);
      // ölçü çizgisi olmadan natürel okunan çizim, çizginin hemen sağında da natürel kalmalı
      if (recognizeGroup(st, { ...bctx, bars: [], barsInfo: [] }).ops.map(o => o.acc).join() !== 'natural') continue;
      const r = recognizeGroup(st, bctx);
      check(`çizgiden sonra natürel (y ${cy})`, r.ops.map(o => o.op + ':' + (o.acc || (o.symbol && o.symbol.type))).join(), 'pendingAcc:natural');
    }
  }
  // aşağı saplı sekizlik (baş üstte, sap aşağı, bayrak sapın dibinde)
  const e8 = [scribble(21.6, -0.5), poly([[21.02, -0.4], [21.0, 2.4], [21.5, 1.9], [21.9, 1.4]])];
  check('çizgiden sonra aşağı saplı sekizlik', sum(recognizeGroup(e8, bctx)), '8:9');
  // pay ve payda birlikte: ölçü
  const ts = [...place(tplOf('n3')[0], 1.0, 20.8, 0.05), ...place(tplOf('n4')[0], 1.0, 20.8, 2.0)];
  check('çizgiden sonra 3/4', sum(recognizeGroup(ts, bctx)), 'timesig:undefined');
}
// kullanıcı 16'lık grubu (la-sol-fa-mi, saplar aşağı): sapın tepesine değmeyen küçük baş kendi yüksekliğinde okunur
const ln = (x1, y1, x2, y2, n = 20) => Array.from({ length: n + 1 }, (_, i) => ({ x: x1 + (x2 - x1) * i / n, y: y1 + (y2 - y1) * i / n }));
const spiral = (x, y, rx = 0.27, ry = 0.24) => Array.from({ length: 30 }, (_, k) => { const a = k / 29 * Math.PI * 2 * 1.6; return { x: x + rx * Math.cos(a), y: y + ry * Math.sin(a) }; });
check('sapla arasında boşluk kalan küçük baş', sum(recognizeGroup([spiral(10, -0.33, 0.17, 0.32), ln(9.75, 0.45, 9.75, 2.95)], ctxEmpty)), 'q:9');
// aynı grupta fa'ya natürel: sol dikey, sağa gidip aşağı inen kanca, altta yatay (üç hamlede küçük natürel)
{
  const hx = [10, 11.5, 14, 15.3], hy = [-1, -0.5, 0, 0.5];
  const hook = [[12.6, -0.3], [12.9, -0.32], [13.25, -0.38], [13.25, 0.1], [13.2, 0.7]].flatMap(([x, y], i, a) => i ? ln(a[i - 1][0], a[i - 1][1], x, y, 8).slice(1) : [{ x, y }]);
  const st = [spiral(hx[0], hy[0]), spiral(hx[1], hy[1]), ln(12.6, -0.95, 12.62, 0.4), hook, ln(12.4, 0.36, 13.45, 0.3), spiral(hx[2], hy[2]), spiral(hx[3], hy[3])];
  hx.forEach((x, i) => st.push(ln(x - 0.25, hy[i] + 0.1, x - 0.25, 3.2)));
  st.push(ln(9.75, 3.2, 15.05, 3.2), ln(9.75, 2.6, 15.05, 2.6));
  check('16\'lık grubun içinde natürel', sum(recognizeGroup(st, ctxEmpty)), '16:10 16:9 16:8n 16:7 beam1');
}

// kullanıcının eserinden (tanıma kaydı 05.12): eğik ek çizgide la, sap bekleyen ek çizgili baş, eğik çift ölçü çizgisi,
// alt yatayı sol dikeyin dibinden başlayan küçük natürel
{
  check('eğik ek çizgide la (çizgi başın hizasında ölçülür)', sum(recognizeGroup([ln(9.0, -0.55, 10.7, -0.95), spiral(10.3, -0.925, 0.27, 0.375), ln(10.05, -0.6, 10.05, 2.2)], ctxEmpty)), 'q:10');
  check('ek çizgi + tek baş: sap bekleniyor', awaitingStems([ln(9.4, -1, 10.8, -1), spiral(10, -1.4, 0.3, 0.3)]), true);
  const pl = pts => pts.slice(1).flatMap((q, i) => ln(pts[i][0], pts[i][1], q[0], q[1], 10).slice(i ? 1 : 0));
  const bar1 = pl([[10.4, 0], [10.5, 1.5], [10.4, 2.8], [10.0, 4.0], [9.9, 4.05], [10.05, 3.85]]), bar2 = pl([[11.5, 0.4], [11.4, 2.0], [11.0, 4.5], [11.05, 4.3]]);
  check('eğik çekilmiş çift ölçü çizgisi', sum(recognizeGroup([bar1, bar2], ctxEmpty)), 'bar:double');
  const hx = [10, 11.5, 14, 15.3], hy = [-1, -0.5, 0, 0.5];
  const hook = pl([[12.65, -0.15], [13.0, -0.35], [13.4, -0.4], [13.45, 0.0], [13.3, 0.75]]);
  const st = [spiral(hx[0], hy[0]), spiral(hx[1], hy[1]), ln(12.7, -0.9, 12.6, 0.3), hook, ln(12.58, 0.35, 13.85, 0.0), spiral(hx[2], hy[2]), spiral(hx[3], hy[3])];
  hx.forEach((x, i) => st.push(ln(x - 0.25, hy[i] + 0.1, x - 0.25, 3.2)));
  st.push(ln(9.75, 3.2, 15.05, 3.2), ln(9.75, 2.6, 15.05, 2.6));
  check('16\'lık grupta eğik alt çizgili natürel', sum(recognizeGroup(st, ctxEmpty)), '16:10 16:9 16:8n 16:7 beam1');
}

// hızlı karalanmış dolu baş: dar, eğik, ileri geri giden halka (~1,1–1,3 tur; kullanıcının küçük yakınlaştırmadaki
// dörtlükleri). Yuvarlak halka aynı tur sayısında boş kalır.
{
  const y3 = yFromPos(3);
  const thin = (cx, cy, turns) => Array.from({ length: 61 }, (_, i) => {
    const a = turns * 2 * Math.PI * i / 60, u = 0.55 * Math.cos(a), v = 0.09 * Math.sin(a);
    return { x: cx + (u - v) * 0.707, y: cy - (u + v) * 0.707 };
  });
  for (const turns of [1.1, 1.25]) {
    check(`dar eğik karalama (${turns} tur) + sap = dörtlük`, sum(recognizeGroup([thin(5, y3, turns), line(5.6, y3, 5.6, y3 - 3.4)], ctxEmpty)), 'q:3');
    check(`yuvarlak halka (${turns} tur) + sap = ikilik`, sum(recognizeGroup([ellipse(5, y3, 0.55, 0.42, turns), line(5.6, y3, 5.6, y3 - 3.4)], ctxEmpty)), 'h:3');
  }
}

console.log(`\n${pass} geçti, ${fail} kaldı`);
process.exit(fail ? 1 : 0);
