// Bağ, legato, üçleme, tekrar ve 1./2. son testleri.
import { recognizeGroup, createPDollar, yFromPos } from '../js/recognizer.js';
import { buildEvents, expandRepeats, newDoc } from '../js/model.js';
import { toMusicXML } from '../js/musicxml.js';

let seed = 11;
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
const arc = (x1, x2, y, depth) => Array.from({ length: 31 }, (_, i) => { const t = i / 30; return { x: x1 + (x2 - x1) * t + j(0.03), y: y + depth * 4 * t * (1 - t) + j(0.03) }; });
const T = (strokes, dx, dy) => strokes.map(s => s.map(p => ({ x: p.x + dx, y: p.y + dy })));
const DIG = {
  1: () => [poly([[0.2, 0.3], [0.55, 0], [0.55, 2]])],
  2: () => [poly([[0.05, 0.5], [0.4, 0.05], [0.85, 0.15], [0.9, 0.65], [0.1, 1.95], [1.0, 1.95]])],
  3: () => [poly([[0.1, 0.25], [0.55, 0], [0.9, 0.35], [0.5, 0.95], [0.95, 1.4], [0.6, 2.0], [0.05, 1.75]])],
  5: () => [poly([[0.2, 0.05], [0.12, 0.9], [0.6, 0.75], [0.95, 1.25], [0.75, 1.9], [0.05, 1.8]]), poly([[0.2, 0.05], [0.9, 0.05]])],
  6: () => [poly([[0.8, 0.05], [0.3, 0.6], [0.1, 1.4], [0.4, 1.95], [0.85, 1.6], [0.7, 1.05], [0.15, 1.3]])],
};
const S = 0.7; // porte üstündeki rakamlar daha küçük yazılır
const small = st => st.map(s => s.map(p => ({ x: p.x * S, y: p.y * S })));

const pd = createPDollar();
let pass = 0, fail = 0;
function check(name, got, want) {
  if (JSON.stringify(got) === JSON.stringify(want)) pass++;
  else { fail++; console.log(`✗ ${name}\n   beklenen: ${JSON.stringify(want)}\n   gelen:    ${JSON.stringify(got)}`); }
}
const sum = r => r.ops.map(o => o.op === 'modify' ? `mod:${JSON.stringify(o.changes)}` : o.op === 'addSymbol' ? `${o.symbol.type}${o.symbol.kind ? ':' + o.symbol.kind : ''}${o.symbol.n ? ':' + o.symbol.n : ''}` : o.op === 'tuplet' ? `tuplet:${o.ids.join('')}` : o.op).join(',') || `(${r.label})`;

const note = (id, x, p, dir = 'up') => ({ id, x, dur: 'q', dots: 0, heads: [{ x, y: yFromPos(p), p }], hasStem: true, stemDir: dir, tip: { x: x + (dir === 'up' ? 0.56 : -0.56), y: yFromPos(p) + (dir === 'up' ? -3.5 : 3.5) } });

for (let trial = 0; trial < 8; trial++) {
  const notes = [note('a', 8, 3), note('b', 11, 3), note('c', 14, 5), note('d', 17, 2)];
  const ctx = { notes, symbols: [], pd, system: 'aeu', headerEnd: 3.4, firstMusicX: 8, keysigs: [], timesigs: [], bars: [16], barsInfo: [{ id: 'bar', x: 16, kind: 'single' }], voltas: [] };
  const y3 = yFromPos(3);
  // bağ: aynı perdedeki komşu iki nota (sap yukarı → kavis aşağıda)
  check('bağ', sum(recognizeGroup([arc(8.4, 10.6, y3 + 0.6, 0.7)], ctx)), 'mod:{"tie":true}');
  // legato: farklı perdeler, araya nota giren
  check('legato (2 nota farklı perde)', sum(recognizeGroup([arc(11.3, 13.7, y3 + 0.7, 0.8)], ctx)), 'slur');
  check('legato (3 nota)', sum(recognizeGroup([arc(8.3, 13.8, y3 + 0.8, 1.0)], ctx)), 'slur');
  // düz çizgi bağ sayılmamalı (kiriş olabilir)
  check('düz çizgi bağ değil', sum(recognizeGroup([poly([[8.3, y3 + 0.6], [10.7, y3 + 0.6]])], ctx)) !== 'mod:{"tie":true}', true);
  // üçleme: notaların üstüne 3
  check('üçleme', sum(recognizeGroup(T(small(DIG[3]()), 10.7, -3.0), ctx)), 'tuplet:abc');
  // tekrar: çizgi + noktalar birlikte
  const bar = poly([[20, -0.1], [20.02, 4.1]]);
  const dot = (x, y) => poly([[x, y], [x + 0.05, y + 0.03]]);
  check('tekrar sonu (:|)', sum(recognizeGroup([bar, dot(19.4, 1.5), dot(19.4, 2.5)], ctx)), 'bar:repEnd');
  check('tekrar başı (|:)', sum(recognizeGroup([bar, dot(20.6, 1.5), dot(20.6, 2.5)], ctx)), 'bar:repStart');
  // sonradan nokta: mevcut ölçü çizgisinin solunda
  check('sonradan tekrar noktası', sum(recognizeGroup([dot(15.45, 1.5)], ctx)), 'mod:{"kind":"repEnd"}');
  // 1./2. son
  check('1. son', sum(recognizeGroup(T(small(DIG[1]()), 16.6, -3.2), ctx)), 'volta:1');
  check('2. son', sum(recognizeGroup(T(small(DIG[2]()), 16.6, -3.2), ctx)), 'volta:2');
  check('2. son + parantez', sum(recognizeGroup([...T(small(DIG[2]()), 16.6, -2.6), poly([[16.3, -1.2], [16.3, -2.9], [21, -2.9]])], ctx)), 'volta:2');
  // önce parantez, sonra altına porte üst çizgisine değen rakam ve nokta ("2.")
  for (const k of [1, 2]) {
    const dig = T(small(DIG[k]()), 16.6, -1.5); // rakamın alt ucu üst çizgiye değer
    const g = [poly([[16.3, -1.0], [16.3, -2.4], [22, -2.4]]), ...dig, poly([[17.5, -0.05], [17.53, -0.03]])];
    check(`parantez + üst çizgiye değen ${k}.`, sum(recognizeGroup(g, ctx)), 'volta:' + k);
  }
}

// ---- akor: sonradan eklenen baş mevcut notaya eklenir ----
{
  const scr = (cx, cy) => Array.from({ length: 61 }, (_, i) => ({ x: cx - 0.55 + 1.1 * ((i % 10) < 5 ? (i % 5) / 5 : 1 - (i % 5) / 5) + j(0.04), y: cy - 0.4 + 0.8 * i / 60 + j(0.04) }));
  const host = note('h', 10, 2);
  const cctx = { notes: [host], symbols: [], pd, system: 'aeu', headerEnd: -10 };
  const res = r => r.ops.map(o => o.op + (o.heads ? ':' + o.heads.map(h => h.p).join('+') : '') + (o.notes ? ':' + o.notes.map(n => n.heads.map(h => h.p).join('+')).join(' ') : '')).join(',');
  for (let t = 0; t < 6; t++) {
    check('akora üçlü ekle', res(recognizeGroup([scr(10, yFromPos(4))], cctx)), 'addHeads:4');
    check('akora sapıyla ekle', res(recognizeGroup([scr(10.1, yFromPos(6)), poly([[10.7, yFromPos(6)], [10.7, yFromPos(6) - 3.4]])], cctx)), 'addHeads:6');
    check('ikili aralık yana kaydırılmış', res(recognizeGroup([scr(11.2, yFromPos(3))], cctx)), 'addHeads:3');
    check('uzaktaki nota ayrı kalır', res(recognizeGroup([scr(13, yFromPos(4))], cctx)), 'addNotes:4');
    check('aynı ses tekrar eklenmez', res(recognizeGroup([scr(10, yFromPos(2))], cctx)), '');
  }
}

// ---- model: bağ ve üçleme süreleri ----
const d = newDoc();
const n = (id, x, p, extra = {}) => ({ id, type: 'note', staff: 0, x, heads: [{ p, acc: null }], dur: 'q', dots: 0, ...extra });
d.symbols = [n('a', 8, 3, { tie: true }), n('b', 11, 3), n('c', 14, 5, { tuplet: 't1', dur: '8' }), n('e', 15, 4, { tuplet: 't1', dur: '8' }), n('f', 16, 3, { tuplet: 't1', dur: '8' })];
const ev = buildEvents(d).filter(e => e.kind === 'note');
check('bağ: ilk nota 2 vuruş sürer', ev[0].pitches[0].soundBeats, 2);
check('bağ: devam notası basılmaz', ev[1].pitches[0].tieCont, true);
check('üçleme: 3 sekizlik = 1 vuruş', Math.round(ev.slice(2).reduce((a, e) => a + e.beats, 0) * 1000) / 1000, 1);

// ---- tekrar ve 1./2. son açma ----
const r = newDoc();
const q = (id, x) => ({ id, type: 'note', staff: 0, x, heads: [{ p: 3, acc: null }], dur: 'q', dots: 0 });
r.symbols = [
  { id: 'rs', type: 'bar', staff: 0, x: 6, kind: 'repStart' }, q('A', 8), { id: 'b1', type: 'bar', staff: 0, x: 10, kind: 'single' },
  { id: 'v1', type: 'volta', staff: 0, x: 10.6, endX: null, n: 1 }, q('B', 12), { id: 're', type: 'bar', staff: 0, x: 14, kind: 'repEnd' },
  { id: 'v2', type: 'volta', staff: 0, x: 14.6, endX: null, n: 2 }, q('C', 16), { id: 'b3', type: 'bar', staff: 0, x: 18, kind: 'single' }, q('D', 20),
];
check('tekrar + 1./2. son sırası', expandRepeats(r).filter(e => e.kind === 'note').map(e => e.syms[0].id).join(''), 'ABACD');
const r2 = newDoc();
r2.symbols = [q('A', 8), q('B', 10), { id: 're', type: 'bar', staff: 0, x: 12, kind: 'repEnd' }, q('C', 14)];
check('başsız tekrar', expandRepeats(r2).filter(e => e.kind === 'note').map(e => e.syms[0].id).join(''), 'ABABC');

// ---- MusicXML ----
const xd = newDoc();
xd.symbols = [...r.symbols, { id: 'sl', type: 'slur', staff: 0, x: 8, from: 'A', to: 'B' }];
xd.symbols.find(s => s.id === 'A').tie = true;
const xml = toMusicXML(xd);
check('xml: tekrar ileri/geri', /repeat direction="forward"/.test(xml) && /repeat direction="backward"/.test(xml), true);
check('xml: 1. ve 2. son', /ending number="1" type="start"/.test(xml) && /ending number="2" type="start"/.test(xml), true);
check('xml: legato', /<slur type="start"/.test(xml) && /<slur type="stop"/.test(xml), true);
const tx = toMusicXML(d);
check('xml: üçleme', /<actual-notes>3<\/actual-notes>/.test(tx) && /<tuplet type="start"/.test(tx) && /<tuplet type="stop"/.test(tx), true);
check('xml: bağ', /<tie type="start"\/>/.test(tx) && /<tied type="stop"\/>/.test(tx), true);
check('xml: süreler tam sayı', [...tx.matchAll(/<duration>([^<]+)<\/duration>/g)].every(m => Number.isInteger(+m[1])), true);

// n'leme: notaların üstüne 5 ya da 6 → o kadar ardışık nota, rakam grubun ortasında
{
  let ok5 = 0, ok6 = 0;
  for (let trial = 0; trial < 6; trial++) {
    const notes = ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((id, i) => note(id, 8 + i * 1.6, 3 + (i % 3)));
    const ctx = { notes, symbols: [], pd, system: 'aeu', headerEnd: 3.4, firstMusicX: 8, keysigs: [], timesigs: [], bars: [20], barsInfo: [{ id: 'bar', x: 20, kind: 'single' }], voltas: [] };
    const r5 = recognizeGroup(T(small(DIG[5]()), 8 + 3 * 1.6 - 0.3, -3.2), ctx);
    if (r5 && sum(r5) === 'tuplet:bcdef' && r5.ops[0].n === 5) ok5++;
    const r6 = recognizeGroup(T(small(DIG[6]()), 8 + 2.5 * 1.6 - 0.3, -3.2), ctx);
    if (r6 && sum(r6) === 'tuplet:abcdef' && r6.ops[0].n === 6) ok6++;
  }
  check("5'leme (6 denemenin en az 5'i)", ok5 >= 5, true);
  check("6'lama (6 denemenin en az 5'i)", ok6 >= 5, true);
}
// --- çatal (crescendo / decrescendo) ---
{
  const hctx = { pd: createPDollar(), notes: [], symbols: [], system: 'west' };
  const op = r => r.ops[0] && r.ops[0].op === 'addSymbol' && r.ops[0].symbol.type === 'hairpin' ? r.ops[0].symbol : null;
  const c2 = op(recognizeGroup([poly([[10, 6.2], [16, 5.5]]), poly([[10, 6.2], [16, 6.9]])], hctx));
  check('iki hamle < crescendo', c2 && [c2.kind, c2.place, Math.round(c2.x), Math.round(c2.endX)], ['cresc', 'below', 10, 16]);
  const c1 = op(recognizeGroup([poly([[16, 5.5], [10, 6.2], [16, 6.9]])], hctx));
  check('tek hamle < crescendo', c1 && c1.kind, 'cresc');
  const d1 = op(recognizeGroup([poly([[10, 5.4], [15, 6.0], [10, 6.6]])], hctx));
  check('tek hamle > decrescendo', d1 && d1.kind, 'dim');
  const d2 = op(recognizeGroup([poly([[10, -2.6], [14, -2.0]]), poly([[10, -1.4], [14, -2.0]])], hctx));
  check('üstte > decrescendo', d2 && [d2.kind, d2.place], ['dim', 'above']);
  check('alttaki yay çatal değil', op(recognizeGroup([arc(10, 16, 5.6, 0.9)], hctx)), null);
  check('düz çizgi çatal değil', op(recognizeGroup([poly([[10, 6], [16, 6.1]])], hctx)), null);
  check('volta parantezi çatal değil', op(recognizeGroup([poly([[10, -1.2], [10, -2.6], [16, -2.6]])], hctx)), null);
  // kollar farklı uzunlukta: üst kol kısa ve eğik, alt kol uzun ve yataya yakın (tek hamle, sağ üstten başlar)
  const u1 = op(recognizeGroup([poly([[13.0, 5.0], [10, 5.9], [15, 6.0]])], hctx));
  check('kısa kollu < crescendo', u1 && [u1.kind, Math.round(u1.x), Math.round(u1.endX)], ['cresc', 10, 15]);
  const u2 = op(recognizeGroup([poly([[13.2, 4.85], [12.5, 5.05]]), poly([[12.3, 5.1], [9.6, 5.9], [15, 6.2]])], hctx));
  check('üst kolu iki parça < crescendo', u2 && u2.kind, 'cresc');
  const u3 = op(recognizeGroup([poly([[10, 5.0], [15, 5.9], [12, 6.9]])], hctx));
  check('kısa kollu > decrescendo', u3 && u3.kind, 'dim');
  check('dalgalı uzun çizgi çatal değil', op(recognizeGroup([poly([[13, 5.0], [10, 5.9], [11.5, 6.4], [13, 5.8], [15, 6.2]])], hctx)), null);
  check('dar < aksan gibi küçük işaret çatal değil', op(recognizeGroup([poly([[11.4, 5.6], [10, 6], [11.4, 6.4]])], hctx)), null);
}
// --- kalemle nüans (portenin altına) ---
{
  const dctx = { pd: createPDollar(), notes: [{ id: 'nn', x: 14, heads: [{ p: 4, y: 2 }], stemDir: 'up' }], symbols: [], system: 'west', bars: [20] };
  const sc = (st, k, dx, dy) => st.map(s => s.map(p => ({ x: p.x * k + dx, y: p.y * k + dy })));
  const P = x => [poly([[x + 0.18, 0], [x, 1.6], [x + 0.06, 0.5], [x + 0.2, 0.12], [x + 0.45, 0], [x + 0.7, 0.25], [x + 0.6, 0.72], [x + 0.28, 0.86], [x + 0.06, 0.62]])];
  const F = x => [poly([[x + 0.8, -0.5], [x + 0.5, -0.75], [x + 0.32, -0.4], [x + 0.15, 0.6], [x, 1.6], [x - 0.3, 1.7]]), poly([[x - 0.15, 0.12], [x + 0.6, 0.08]])];
  const M = x => [poly([[x, 1], [x, 0.1], [x + 0.06, 0.35], [x + 0.22, 0.05], [x + 0.4, 0.08], [x + 0.43, 0.4], [x + 0.43, 1], [x + 0.45, 0.35], [x + 0.62, 0.05], [x + 0.8, 0.08], [x + 0.85, 0.4], [x + 0.87, 1]])];
  const txt = r => { const o = r.ops[0]; return o && o.op === 'addSymbol' && o.symbol.type === 'text' ? `${o.symbol.place}:${o.symbol.text}@${Math.round(o.symbol.x)}` : r.label; };
  check('kalemle p', txt(recognizeGroup(sc(P(0), 0.9, 13.7, 5.4), dctx)), 'below:p@14');
  check('kalemle f', txt(recognizeGroup(sc(F(0), 0.9, 13.8, 5.6), dctx)), 'below:f@14');
  check('kalemle mf', txt(recognizeGroup(sc([...M(0), ...F(1.3)], 0.9, 13.2, 5.4), dctx)), 'below:mf@14');
  check('kalemle pp', txt(recognizeGroup(sc([...P(0), ...P(0.95)], 0.9, 13.2, 5.4), dctx)), 'below:pp@14');
  check('kalemle mp', txt(recognizeGroup(sc([...M(0), ...P(1.1)], 0.9, 13.0, 5.4), dctx)), 'below:mp@14');
  check('kalemle ff', txt(recognizeGroup(sc([...F(0), ...F(0.9)], 0.9, 13.4, 5.6), dctx)), 'below:ff@14');
  // alçak birlik nota (ek çizgileriyle) nüans değil
  const ell = (cx, cy, rx, ry) => Array.from({ length: 25 }, (_, i) => { const t = i / 24 * 2 * Math.PI; return { x: cx + rx * Math.cos(t), y: cy + ry * Math.sin(t) }; });
  const low = recognizeGroup([poly([[13, 5], [15, 5]]), poly([[13, 6], [15, 6]]), ell(14, 6.5, 0.6, 0.42)], dctx);
  check('alçak birlik nota nüans değil', /Nüans/.test(low.label || ''), false);
  // öğretilmiş sözcük: kullanıcının "cresc." örneği şablon olur
  const word = [poly([[0.6, 0.2], [0.2, 0.1], [0, 0.6], [0.3, 1], [0.6, 0.9]]), poly([[0.8, 1], [0.85, 0.2], [1.1, 0.1]]), poly([[1.3, 0.6], [1.7, 0.5], [1.5, 0.1], [1.25, 0.5], [1.5, 1], [1.8, 0.9]]), poly([[2.3, 0.2], [2.0, 0.2], [2.1, 0.5], [2.3, 0.8], [2.0, 1]]), poly([[2.9, 0.2], [2.6, 0.1], [2.45, 0.6], [2.7, 1], [2.95, 0.85]]), poly([[3.1, 0.95], [3.12, 1.0]])];
  const tctx = { ...dctx, pd: createPDollar([{ name: 'w_cresc', strokes: word }]) };
  check('öğretilmiş cresc.', txt(recognizeGroup(sc(word, 1, 12, 5.5), tctx)), 'below:cresc.@12');
  // öğretilmiş "rit." portenin üstüne; alt ucu üst çizgiye değecek kadar alçak yazılmış olabilir
  const rit = [poly([[0, 1], [0.05, 0.3], [0.2, 0.1], [0.5, 0.15]]), poly([[0.8, 0.4], [0.82, 1]]), poly([[0.8, 0.05], [0.81, 0.08]]),
    poly([[1.3, -0.3], [1.25, 0.95], [1.45, 1]]), poly([[1.0, 0.3], [1.6, 0.3]]), poly([[1.85, 0.95], [1.87, 1.0]])];
  const rctx = { ...dctx, pd: createPDollar([{ name: 'w_rit', strokes: rit }]) };
  check('öğretilmiş rit. (üstte)', txt(recognizeGroup(sc(rit, 1, 12, -2.6), rctx)), 'above:rit.@12');
  check('üst çizgiye değen rit.', txt(recognizeGroup(sc(rit, 1, 12, -1.15), rctx)), 'above:rit.@12');
  // a tempo ve rit. üste yazılır: alttaki sözcük (aynı biçimde olsa da) onlar sayılmaz
  const actx = { ...dctx, pd: createPDollar([{ name: 'w_atempo', strokes: rit }, { name: 'w_cresc', strokes: word }]) };
  check('üstte öğretilmiş a tempo', txt(recognizeGroup(sc(rit, 1, 12, -2.6), actx)), 'above:a tempo@12');
  check('altta a tempo aranmaz', /a tempo/.test(txt(recognizeGroup(sc(rit, 1, 12, 5.5), actx)) || ''), false);
  // üst çizginin hemen üstündeki tek nota başı sözcük değil
  const hi = recognizeGroup([ell(14, -0.5, 0.6, 0.42)], rctx);
  check('üst çizgi üstündeki nota başı rit. değil', /rit/.test(txt(hi) || ''), false);
}
// --- n'leme rakamı baş tarafına (sap yukarıysa altına, aşağıysa üstüne), porte içinde de ---
for (let trial = 0; trial < 6; trial++) {
  const e8 = (id, x, p, dir) => ({ ...note(id, x, p, dir), dur: '8', beam: 'B' });
  const upCtx = { notes: [e8('a', 10, 3, 'up'), e8('b', 12, 2, 'up'), e8('c', 14, 1, 'up'), note('z', 18, 6, 'down')], symbols: [], pd, system: 'aeu', bars: [] };
  check('sap yukarı: altına yazılan 3', sum(recognizeGroup(T(small(DIG[3]()), 11.7, 4.15), upCtx)), 'tuplet:abc');
  check('sap yukarı: yay + altına 3', sum(recognizeGroup([arc(9.8, 14.3, 4.3, 0.6), ...T(small(DIG[3]()), 11.7, 4.6)], upCtx)), 'tuplet:abc');
  check('sap yukarı: kiriş tarafına (başların üstüne) yazılan 3 üçleme sayılmaz', sum(recognizeGroup(T(small(DIG[3]()), 11.7, 0.3), upCtx)) === 'tuplet:abc', false);
  const dnCtx = { notes: [e8('a', 10, 5, 'down'), e8('b', 12, 4, 'down'), e8('c', 14, 3, 'down'), note('z', 7, 2, 'up')], symbols: [], pd, system: 'aeu', bars: [] };
  check('sap aşağı: porte içinde üstüne yazılan 3 (do-si-la)', sum(recognizeGroup(T(small(DIG[3]()), 11.7, -0.4), dnCtx)), 'tuplet:abc');
}

console.log(`\nİşaretler: ${pass} geçti, ${fail} kaldı`);
process.exit(fail ? 1 : 0);
