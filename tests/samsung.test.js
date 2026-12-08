// Samsung kaydındaki (08.12) biçimler, yapay şekillerle: kalemin değdiği nokta ve eğik sap arıza sanılmaz, ucu kancalı
// eğik sap sap sayılır, başka başın üstündeki nokta uzatma noktası değildir, sonradan çizgiyle karalanan baş doludur,
// eğik saplar çizilirken sapsız baş kaldıysa beklenir.
import { recognizeGroup, createPDollar, awaitingStems } from '../js/recognizer.js';

let pass = 0, fail = 0;
const check = (n, g, w) => { if (JSON.stringify(g) === JSON.stringify(w)) pass++; else { fail++; console.log(`✗ ${n}\n   beklenen: ${JSON.stringify(w)}\n   gelen:    ${JSON.stringify(g)}`); } };
const line = (a, b, step = 0.06) => { const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step)); return Array.from({ length: n + 1 }, (_, k) => ({ x: a[0] + (b[0] - a[0]) * k / n, y: a[1] + (b[1] - a[1]) * k / n })); };
const path = pts => pts.slice(1).flatMap((p, i) => line(pts[i], p).slice(i ? 1 : 0));
const ring = (cx, cy, rx, ry, turns) => Array.from({ length: Math.round(60 * turns) + 1 }, (_, k) => { const a = k / 60 * 2 * Math.PI; return { x: cx + rx * Math.cos(a), y: cy + ry * Math.sin(a) }; });
const blob = (cx, cy) => ring(cx, cy, 0.3, 0.25, 2.6);
const tap = (x, y) => [{ x, y }, { x: x + 0.03, y: y + 0.02 }];

// öğretilmiş şablonlar: tek çizgili koma diyezi ve diyez (şablon eşleşmesi küçük ya da düz şekli bunlara benzetebilir)
const pd = createPDollar([
  { name: 'd1', strokes: [path([[1.02, 0], [0, 2.1], [-0.15, 2.5], [0.2, 2.25]])] },
  { name: 'sharp', strokes: [line([0, 0], [0.05, 0.1])] },
]);
const ctx = () => ({ notes: [], symbols: [], pd, system: 'aeu', headerEnd: -10 });
const notes = st => { const r = recognizeGroup(st, ctx()); const o = r.ops.find(x => x.op === 'addNotes'); return o ? o.notes.map(n => n.dur + (n.dots ? '.' : '') + ':' + n.heads.map(h => h.p + (h.acc || '')).join('+')) : r.ops.map(x => x.op); };

// aşağı saplı iki sekizlik: ilk sap ~26° yatık, birinin ucunda kalem kalkarken kalan kanca; kiriş altta
{
  const st = [blob(10.6, 1.0), blob(13.2, 0.3), path([[10.32, 1.1], [9.3, 3.2], [9.15, 3.6], [9.5, 3.35]]), line([12.9, 0.45], [12.25, 2.7]), line([9.15, 3.5], [12.25, 2.75])];
  check('kancalı eğik sap: arıza değil, iki sekizlik', notes(st), ['8:6', '8:7']);
}
// başın solundaki kalem dokunuşu arıza değil
check('soldaki nokta arıza değil', notes([tap(9.2, 2.5), blob(10, 2.5), line([10.3, 2.4], [10.3, -1])]), ['q:3']);
// ikinci başın üstüne düşen dokunuş birincinin uzatma noktası değil
{
  const st = [blob(10, 2.5), tap(11.85, 2.45), blob(11.9, 2.5), line([10.3, 2.4], [10.3, 0]), line([12.2, 2.4], [12.2, 0]), line([10.3, 0], [12.2, 0])];
  check('başın üstündeki nokta: noktasız sekizlikler', notes(st), ['8:3', '8:3']);
}
// gerçek uzatma noktası yerinde kalır
check('başın sağındaki nokta: noktalı dörtlük', notes([blob(10, 2.5), line([10.3, 2.4], [10.3, -1]), tap(10.9, 2.3)]), ['q.:3']);
// boş halka sonra çapraz çizgiyle karalanmış: dörtlük; halkadan önce değen nokta ise başı doldurmaz
{
  const r = ring(10, 1.0, 0.33, 0.25, 1.05);
  check('halka + üstüne çizgi: dörtlük', notes([r, line([9.75, 1.2], [10.3, 0.8]), line([9.7, 1.1], [9.7, 3.4])]), ['q:6']);
  check('önce nokta sonra halka: ikilik', notes([tap(10, 1.0), r, line([9.7, 1.1], [9.7, 3.4])]), ['h:6']);
}
// kalem kayıp ikinci sap 10 aralık aşağı uzamış; iki kiriş sapları olağan boyda kesiyor: iki onaltılık
{
  const st = [blob(10, 0.45), blob(11, 0.85), line([9.7, 0.85], [9.6, 2.9]), path([[11.3, 1.2], [10.9, 3.1], [10.9, 10.2], [10.9, 9.5]]),
    line([9.5, 3.0], [10.95, 3.05]), line([9.6, 2.5], [10.95, 2.55])];
  check('olağandışı uzun sap: kirişler sapın ucu', notes(st), ['16:7', '16:6']);
}
// yatık saplar: dört baş, iki sap çizilmiş → beklenir
{
  const hs = [10, 11.5, 13, 14.5].map(x => blob(x, 2.5));
  check('yatık iki sap, dört baş: bekle', awaitingStems([...hs, line([10.3, 2.4], [11.1, -0.3]), line([11.8, 2.4], [12.6, -0.3])]), true);
}

console.log(`\nSamsung biçimleri: ${pass} geçti, ${fail} kaldı`);
if (fail) process.exit(1);
