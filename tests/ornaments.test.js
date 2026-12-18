// Süsleme ve çarpma testleri.
import { recognizeGroup, createPDollar, yFromPos } from '../js/recognizer.js';
import { buildEvents, newDoc } from '../js/model.js';
import { toMusicXML } from '../js/musicxml.js';

let seed = 5;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const j = (a = 0.04) => (rnd() - 0.5) * 2 * a;
function poly(points, step = 0.07) {
  const out = [];
  for (let i = 0; i < points.length - 1; i++) {
    const [x1, y1] = points[i], [x2, y2] = points[i + 1];
    const n = Math.max(1, Math.ceil(Math.hypot(x2 - x1, y2 - y1) / step));
    for (let k = 0; k < n; k++) out.push({ x: x1 + (x2 - x1) * k / n + j(), y: y1 + (y2 - y1) * k / n + j() });
  }
  out.push({ x: points.at(-1)[0], y: points.at(-1)[1] });
  return out;
}
const T = (st, dx, dy, s = 1) => st.map(a => a.map(p => ({ x: p.x * s + dx, y: p.y * s + dy })));
const scr = (cx, cy, r = 0.55) => Array.from({ length: 61 }, (_, i) => ({ x: cx - r + 2 * r * ((i % 10) < 5 ? (i % 5) / 5 : 1 - (i % 5) / 5) + j(0.03), y: cy - r * 0.75 + 1.5 * r * i / 60 + j(0.03) }));

// el yazısı süslemeler (taban ≈ 1 aralık genişlik)
const ORN = {
  trill: () => [poly([[0.25, -0.2], [0.23, 0.78], [0.45, 0.85]]), poly([[0.0, 0.15 + j(0.08)], [0.55, 0.1]]), poly([[0.76, 0.85], [0.75, 0.35], [0.97, 0.28], [1.2, 0.36]])],
  mordent: () => [poly([[0, 0.5], [0.32, 0.1 + j(0.08)], [0.57, 0.55], [0.86, 0.12 + j(0.08)], [1.12, 0.55], [1.42, 0.18]])],
  mordentLower: () => [poly([[0, 0.5], [0.32, 0.1], [0.57, 0.55], [0.86, 0.12], [1.12, 0.55], [1.42, 0.18]]), poly([[0.72 + j(0.08), -0.35], [0.7, 0.92]])],
  turn: () => [poly([[0.15, 0.55], [0.0, 0.35], [0.15, 0.1], [0.42, 0.15], [0.62, 0.36], [0.82, 0.56], [1.07, 0.5], [1.16, 0.25], [1.0, 0.05]])],
};

const pd = createPDollar();
let pass = 0, fail = 0;
function check(name, got, want) {
  if (JSON.stringify(got) === JSON.stringify(want)) pass++;
  else { fail++; console.log(`✗ ${name}\n   beklenen: ${JSON.stringify(want)}\n   gelen:    ${JSON.stringify(got)}`); }
}
const sum = r => r.ops.map(o => o.op === 'modify' ? 'orn:' + o.changes.orn : o.op === 'addGrace' ? 'grace:' + o.graces.map(g => g.p).join('+') :
  o.op === 'addNotes' ? 'notes:' + o.notes.map(n => n.dur + ':' + n.heads.map(h => h.p).join('+') + (n.graces ? '(g' + n.graces.map(g => g.p).join('+') + ')' : '')).join(' ') : o.op).join(',') || `(${r.label})`;

const note = (id, x, p, dir) => ({ id, x, dur: 'q', dots: 0, heads: [{ x, y: yFromPos(p), p }], hasStem: true, stemDir: dir, tip: { x: x + (dir === 'up' ? 0.56 : -0.56), y: yFromPos(p) + (dir === 'up' ? -3.5 : 3.5) } });

let total = 0, ok = 0;
for (const SC of [0.8, 1.0, 1.3]) {
  for (let t = 0; t < 10; t++) {
    // sap aşağı nota (p=6): süsleme başın üstünde; sap yukarı nota (p=1): sap ucunun üstünde
    const ctx = { notes: [note('d', 10, 6, 'down'), note('u', 16, 1, 'up')], symbols: [], pd, system: 'aeu', headerEnd: -10 };
    for (const [name, f] of Object.entries(ORN)) {
      for (const [n, topY] of [[ctx.notes[0], yFromPos(6) - 0.5], [ctx.notes[1], yFromPos(1) - 3.5]]) {
        const st = T(f(), n.x - 0.7 * SC, topY - 1.4 * SC, SC);
        const r = sum(recognizeGroup(st, ctx));
        total++; if (r === 'orn:' + name) ok++; else if (t === 0) console.log(`  ${name} @${n.id} ölçek ${SC}: ${r}`);
      }
    }
  }
}
const accPct = 100 * ok / total;
check(`süsleme doğruluğu ≥ %95 (${accPct.toFixed(1)}%)`, accPct >= 95, true);

// ters mordanın uzun dikey çizgisi: coda, "1. son" ya da mordan sanılmaz (kişisel şablonlar yanıltıcı olsa da)
{
  const zig = () => poly([[0, 0.9], [0.4, 0.2], [0.75, 0.9], [1.1, 0.2], [1.45, 0.9], [1.8, 0.3]]);
  const lineAt = fx => poly([[fx, -0.6], [fx + 0.05, 1.6]]);
  const ctx = { notes: [note('d', 10, 6, 'down')], symbols: [], pd, system: 'aeu', headerEnd: -10, voltas: [], bars: [], barsInfo: [] };
  for (const fx of [0.9, 0.25]) {
    const st = T([zig(), lineAt(fx)], 9.1, yFromPos(6) - 3.4);
    check(`uzun çizgili ters mordan (çizgi ${fx})`, sum(recognizeGroup(st, ctx)), 'orn:mordentLower');
  }
  // tek hamlelik zikzak: "ters mordan" diye öğrenilmiş şablon mordanı ezmez
  const m = T([zig()], 9.1, yFromPos(6) - 1.6);
  const bad = createPDollar([{ name: 'mordentLower', strokes: m, lib: 1 }]);
  check('tek hamle zikzak mordan', sum(recognizeGroup(m, { ...ctx, pd: bad })), 'orn:mordent');
}

// aynı perdedeki iki notanın üstündeki kavis bağdır, mordan değil ("mordan" diye öğrenilmiş benzer şablon olsa da)
{
  const y = yFromPos(5);
  const ctx = { notes: [note('a', 10, 5, 'down'), note('b', 13, 5, 'down')], symbols: [], pd, system: 'aeu', headerEnd: -10 };
  const arc = [poly([[10.4, y - 0.9], [11.0, y - 1.5], [11.8, y - 1.75], [12.6, y - 1.45], [13.1, y - 0.85]])];
  const bad = createPDollar([{ name: 'mordent', strokes: arc, lib: 1 }]);
  const tieOf = r => r.ops.length === 1 && r.ops[0].op === 'modify' && r.ops[0].changes.tie ? 'bağ:' + r.ops[0].id : sum(r);
  check('kavis bağ', tieOf(recognizeGroup(arc, { ...ctx, pd: bad })), 'bağ:a');
  check('kavis bağ (kalem kayması noktasıyla)', tieOf(recognizeGroup([poly([[10.5, y - 1.2], [10.52, y - 1.21]]), ...arc], { ...ctx, pd: bad })), 'bağ:a');
  // mordan tek notanın üstünde yine mordan
  const mz = [poly([[9.3, y - 1.6], [9.6, y - 2.1], [9.9, y - 1.6], [10.2, y - 2.1], [10.5, y - 1.6], [10.8, y - 2.0]])];
  check('notanın üstündeki zikzak mordan', sum(recognizeGroup(mz, ctx)), 'orn:mordent');
}

// legato yayı: farklı perdedeki notaların üstündeki kısa kavis mordan değil; uzun yassı yay natürel değil;
// kalem kalkıp ikiye bölünmüş yay da yay
{
  const ctx = { notes: [note('a', 10, 8, 'down'), note('b', 12, 9, 'down'), note('c', 14, 7, 'down'), note('d', 30, 6, 'down')], symbols: [], pd, system: 'aeu', headerEnd: -10, bars: [], barsInfo: [], voltas: [] };
  const slurOf = r => r.ops.length === 1 && r.ops[0].op === 'addSymbol' && r.ops[0].symbol.type === 'slur' ? 'yay:' + r.ops[0].symbol.from + '-' + r.ops[0].symbol.to : sum(r);
  const short = [poly([[10.0, -0.5], [10.6, -1.05], [11.3, -1.2], [11.9, -0.95], [12.3, -0.5]])];
  const bad = createPDollar([{ name: 'mordent', strokes: short, lib: 1 }]);
  check('kısa yay mordan değil', slurOf(recognizeGroup(short, { ...ctx, pd: bad })), 'yay:a-b');
  const long = [poly([[10.2, -0.6], [14, -1.3], [20, -1.55], [26, -1.3], [29.8, -0.5]], 0.2)];
  check('uzun yassı yay', slurOf(recognizeGroup(long, ctx)), 'yay:a-d');
  const head = poly([[9.6, -0.2], [10.0, -0.55], [10.4, -0.7]]), rest = poly([[10.7, -0.8], [14, -1.6], [20, -2.0], [26, -1.7], [29.8, -0.4]], 0.2);
  check('ikiye bölünmüş yay', slurOf(recognizeGroup([head, rest], ctx)), 'yay:a-d');
}

// Kalemle çarpma yalnız Çarpma düğmesi açıkken (14.12 kararı): düğme kapalıyken küçük yazılmış nota da normal notadır
for (let t = 0; t < 6; t++) {
  const main = note('m', 14, 3, 'up');
  const ctx = { notes: [main], symbols: [], pd, system: 'aeu', headerEnd: -10 };
  const gy = yFromPos(4);
  const grace = [scr(12, gy, 0.3), poly([[12.32, gy], [12.32, gy - 2.1]]), poly([[12.32, gy - 2.1], [12.7, gy - 1.6], [12.85, gy - 1.1]])];
  check('düğme kapalı: küçük nota çarpma değil', sum(recognizeGroup(grace, ctx)), 'notes:8:4');
  // aynı grupta çarpma + asıl nota
  check('düğme kapalı: küçük nota + nota iki nota', sum(recognizeGroup([...grace.map(s => s.map(p => ({ x: p.x + 8, y: p.y }))), scr(22, yFromPos(3)), poly([[22.6, yFromPos(3)], [22.6, yFromPos(3) - 3.4]])], { ...ctx, notes: [] })), 'notes:8:4 q:3');
  check('düğme açık: küçük nota çarpma', sum(recognizeGroup(grace, { ...ctx, graceMode: true })), 'grace:4');
  // normal boy nota çarpma sayılmaz
  check('normal nota çarpma değil', sum(recognizeGroup([scr(11.5, gy), poly([[12.1, gy], [12.1, gy - 3.4]])], ctx)).startsWith('notes:'), true);
}

// küçük yazan kişi: asıl nota da sabit sınırın altında kalır; çarpma sağdaki notaya göre belirgin küçüklüğüyle seçilir
for (let t = 0; t < 4; t++) {
  const gy = yFromPos(5), my = yFromPos(4);
  const g = [scr(12.6, gy, 0.27), poly([[12.88, gy - 0.1], [12.88, gy - 1.7]])], m = [scr(14, my, 0.3), poly([[14.36, my], [14.36, my - 2.5]])];
  check('kısa saplı ilk nota çarpma değil', sum(recognizeGroup([...g, ...m], { notes: [], symbols: [], pd, system: 'aeu', headerEnd: -10 })), 'notes:q:5 q:4');
}
// çarpma kipi (düğme): normal boyda yazılan nota da çarpmadır; sağda nota yoksa asıl notayı bekler
{
  const gy = yFromPos(5), n = [scr(12, gy), poly([[12.6, gy], [12.6, gy - 3.4]])];
  const main = note('m', 14, 4, 'up');
  check('çarpma kipi: mevcut notaya', sum(recognizeGroup(n, { notes: [main], symbols: [], pd, system: 'aeu', headerEnd: -10, graceMode: true })), 'grace:5');
  check('çarpma kipi: bekleyen', recognizeGroup(n, { notes: [], symbols: [], pd, system: 'aeu', headerEnd: -10, graceMode: true }).ops.map(o => o.op + ':' + o.graces.map(g => g.p)).join(), 'pendingGrace:5');
}

// elle çarpma (18.12): sapı / yönünde tek düz çizgiyle kesilen nota, süresi ne olursa olsun çarpmadır
for (let t = 0; t < 4; t++) {
  const gy = yFromPos(5), my = yFromPos(4), base = { symbols: [], pd, system: 'aeu', headerEnd: -10 };
  const stemUp = [scr(12, gy), poly([[12.6, gy], [12.6, gy - 3.4]])];
  const flag = poly([[12.6, gy - 3.4], [13.2, gy - 2.6], [13.4, gy - 1.6]]);
  const slash = poly([[11.7, gy - 1.3], [13.6, gy - 3.0]]);
  const main = note('m', 15, 4, 'up');
  check('çizgili sekizlik çarpma: mevcut notaya', sum(recognizeGroup([...stemUp, flag, slash], { ...base, notes: [main] })), 'grace:5');
  check('sağ-üstten sol-alta çekilen çizgi de çarpma', sum(recognizeGroup([...stemUp, flag, poly([[13.6, gy - 3.0], [11.7, gy - 1.3]])], { ...base, notes: [main] })), 'grace:5');
  check('çizgili dörtlük çarpma: bekleyen', recognizeGroup([...stemUp, slash], { ...base, notes: [] }).ops.map(o => o.op + ':' + o.graces.map(g => g.p)).join(), 'pendingGrace:5');
  const flag2 = poly([[12.6, gy - 2.7], [13.2, gy - 1.9], [13.4, gy - 1.1]]);
  check('çizgili onaltılık çarpma', sum(recognizeGroup([...stemUp, flag, flag2, slash], { ...base, notes: [main] })), 'grace:5');
  // aynı grupta çarpma + asıl nota
  const m = [scr(15, my), poly([[15.6, my], [15.6, my - 3.4]])];
  check('çizgili çarpma + asıl nota tek grupta', sum(recognizeGroup([...stemUp, flag, slash, ...m], { ...base, notes: [] })), 'notes:q:4(g5)');
  // aşağı saplı çarpma
  const dy = yFromPos(7), down = [scr(12, dy), poly([[11.4, dy], [11.4, dy + 3.4]])];
  check('aşağı saplı çizgili çarpma', sum(recognizeGroup([...down, poly([[10.6, dy + 2.9], [12.3, dy + 1.3]])], { ...base, notes: [note('m2', 14, 6, 'down')] })), 'grace:7');
  // ters yönde (\\) çizgi çarpma yapmaz
  check('ters yön çizgi çarpma değil', sum(recognizeGroup([...stemUp, poly([[11.7, gy - 3.0], [13.6, gy - 1.3]])], { ...base, notes: [main] })).includes('grace'), false);
}

// model: çarpma ve süsleme komşu sesleri
const d = newDoc();
d.symbols = [{ id: 'k', type: 'keysig', staff: 0, x: 3.8, accs: [{ p: 4, acc: 'b1' }] },
  { id: 'a', type: 'note', staff: 0, x: 12, heads: [{ p: 3, acc: null }], dur: 'q', dots: 0, orn: 'mordent', graces: [{ p: 5, acc: null }] }];
const ev = buildEvents(d).find(e => e.kind === 'note');
check('çarpma perdesi', ev.graces.map(g => g.d), [35]);
check('mordan üst komşusu donanımı izler (si koma bemol)', Math.round((ev.pitches[0].up - 71.0391 + 0.2346) * 1000), 0);
const xml = toMusicXML(d);
check('xml: çarpma', /<grace slash="yes"\/>/.test(xml), true);
check('xml: mordan', /<inverted-mordent\/>/.test(xml), true);

console.log(`\nSüsleme: ${pass} geçti, ${fail} kaldı`);
process.exit(fail ? 1 : 0);
