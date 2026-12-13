// Apple kaydındaki (veri toplama K-V7F5 13.12) biçimler, yapay şekillerle: ölçü başındaki ikilik (boş baş + sağından
// çıkan sap) "1/8", "1/2" ölçü rakamı sanılmasın; ek çizgi + üstüne yazılmış baş (sap sonra) "1. son" sanılmasın;
// gerçek ölçü rakamları ve 1./2. son yine tanınsın.
import { recognizeGroup, createPDollar } from '../js/recognizer.js';

let pass = 0, fail = 0;
const check = (n, g, w) => { if (JSON.stringify(g) === JSON.stringify(w)) pass++; else { fail++; console.log(`✗ ${n}\n   beklenen: ${JSON.stringify(w)}\n   gelen:    ${JSON.stringify(g)}`); } };
const line = (a, b, step = 0.06) => { const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step)); return Array.from({ length: n + 1 }, (_, k) => ({ x: a[0] + (b[0] - a[0]) * k / n, y: a[1] + (b[1] - a[1]) * k / n })); };
const ring = (cx, cy, rx, ry, turns, a0 = 0) => Array.from({ length: Math.round(60 * turns) + 1 }, (_, k) => { const a = a0 + k / 60 * 2 * Math.PI; return { x: cx + rx * Math.cos(a), y: cy + ry * Math.sin(a) }; });

// kayıttaki mürekkepten (her ikinci nokta, x 50'ye kaydırılmış): ölçü başındaki iki ikilik ve ek çizgili iki baş
const INK = {"630":[[[50.41,2.12],[50.28,2.05],[50.15,2.13],[50.08,2.27],[50.04,2.42],[50.0,2.57],[50.0,2.73],[50.0,2.89],[50.06,3.04],[50.21,3.08],[50.33,2.98],[50.44,2.86],[50.55,2.75],[50.65,2.63],[50.75,2.5],[50.84,2.37],[50.89,2.23],[50.87,2.07],[50.75,1.97],[50.6,1.92],[50.45,1.95],[50.32,2.04],[50.23,2.17],[50.17,2.31],[50.14,2.44]],[[50.88,2.36],[50.88,2.2],[50.87,2.04],[50.85,1.88],[50.83,1.72],[50.81,1.56],[50.79,1.41],[50.79,1.25],[50.79,1.09],[50.79,0.93],[50.79,0.77],[50.79,0.61],[50.79,0.45],[50.8,0.29],[50.81,0.13],[50.83,-0.03],[50.85,-0.19]]],"693":[[[50.64,2.01],[50.52,1.95],[50.39,2.04],[50.29,2.16],[50.19,2.29],[50.11,2.42],[50.04,2.56],[50.01,2.72],[50,2.88],[50.03,3.04],[50.14,3.15],[50.29,3.19],[50.44,3.16],[50.56,3.06],[50.66,2.93],[50.73,2.78],[50.8,2.64],[50.84,2.48],[50.83,2.33],[50.74,2.2],[50.63,2.08],[50.48,2.03],[50.4,2.16],[50.39,2.32]],[[50.77,2.41],[50.75,2.25],[50.77,2.09],[50.8,1.93],[50.81,1.77],[50.81,1.61],[50.81,1.45],[50.81,1.29],[50.81,1.13],[50.79,0.98],[50.77,0.82],[50.75,0.66],[50.73,0.5],[50.73,0.34],[50.72,0.18],[50.72,0.02]]],"1298":[[[50.1,-1.22],[50.0,-1.29],[50.16,-1.29],[50.32,-1.27],[50.47,-1.24],[50.62,-1.19],[50.78,-1.17],[50.93,-1.12],[51.09,-1.1],[51.24,-1.07],[51.39,-1.04],[51.55,-1],[51.67,-0.97]],[[50.75,-0.61],[50.68,-0.7],[50.68,-0.86],[50.71,-1.01],[50.78,-1.15],[50.82,-1.3],[50.82,-1.33],[50.8,-1.17],[50.75,-1.02],[50.71,-0.87],[50.68,-0.73],[50.66,-0.63],[50.71,-0.77],[50.8,-0.9],[50.85,-1.05],[50.9,-1.2],[50.96,-1.35],[51.0,-1.5],[50.94,-1.5],[50.87,-1.36],[50.82,-1.21],[50.76,-1.06],[50.7,-0.91],[50.68,-0.76],[50.75,-0.68]]],"1583":[[[50.0,-1.04],[50.08,-1.12],[50.23,-1.15],[50.39,-1.15],[50.55,-1.15],[50.71,-1.15],[50.87,-1.15],[51.03,-1.17],[51.19,-1.19],[51.34,-1.22],[51.49,-1.25],[51.65,-1.25]],[[50.89,-0.82],[50.88,-0.98],[50.86,-1.13],[50.82,-1.27],[50.81,-1.29],[50.79,-1.13],[50.75,-0.98],[50.75,-0.82],[50.76,-0.7],[50.8,-0.85],[50.86,-1],[50.89,-1.15],[50.92,-1.31],[50.93,-1.47],[50.89,-1.39],[50.84,-1.25],[50.81,-1.1],[50.79,-1.05],[50.79,-1.21],[50.82,-1.31],[50.79,-1.15]]]};
const fromInk = k => INK[k].map(st => st.map(([x, y]) => ({ x, y })));

const pd = createPDollar();
const afterBar = st => { const minX = Math.min(...st.flat().map(p => p.x)); return { notes: [], symbols: [], pd, system: 'aeu', headerEnd: 3.4, firstMusicX: 10, bars: [minX - 1.2], keysigs: [], timesigs: [] }; };
const what = (st, ctx) => { const r = recognizeGroup(st, ctx); if (!r) return null; const o = r.ops[0]; if (!o) return r.label || '-'; return o.op === 'addNotes' ? o.notes.map(n => n.dur + ':' + n.heads.map(h => h.p).join('+')).join(' ') : o.op === 'addSymbol' ? o.symbol.type + (o.symbol.num ? ` ${o.symbol.num}/${o.symbol.den}` : '') : o.op; };

// ölçü başında ikilik: baş (halka, alt aralıkta) + başın sağından yukarı sap — kayıtta sekiz kez ölçü rakamı sanılmıştı
for (const [hy, p] of [[3, 2], [2.5, 3], [2, 4]]) {
  const st = [ring(50, hy, 0.45, 0.35, 1.05, Math.PI / 2), line([50.45, hy], [50.5, hy - 3])];
  check(`ölçü başında ikilik (perde ${p})`, what(st, afterBar(st)), `h:${p}`);
}
for (const k of ['630', '693']) { const st = fromInk(k); check(`kayıttaki ölçü başı ikilik (${k})`, what(st, afterBar(st)), 'h:3'); }
for (const k of ['1298', '1583']) {
  const st = fromInk(k);
  check(`kayıttaki ek çizgili baş (${k})`, what(st, { notes: [], symbols: [], pd, system: 'aeu', headerEnd: 3.4, firstMusicX: 10, bars: [46], keysigs: [], timesigs: [] }), 'q:10');
}
// "d" biçimi tek çizgide de (sap başın sağ kenarından)
{
  const st = [[...line([50.45, -0.2], [50.45, 2.5]), ...ring(50, 2.5, 0.45, 0.35, 1.05, 0)]];
  const g = what(st, afterBar(st));
  check('ölçü başında tek çizgili ikilik ölçü rakamı değil', g === 'timesig 1/8' || g === 'timesig 1/2', false);
}
// ölçü çizgisinden sonra gerçekten yazılan 3/4 yine ölçü rakamı
{
  const three = [...line([50, 0.2], [50.7, 0.3]), ...line([50.7, 0.3], [50.2, 0.9]), ...line([50.2, 0.9], [50.8, 1.3]), ...line([50.8, 1.3], [50, 1.8])];
  const four = [...line([50.5, 2.1], [50, 3.1]), ...line([50, 3.1], [50.8, 3.1])];
  const st = [three, four, line([50.6, 2.5], [50.6, 3.9])];
  check('ölçü çizgisinden sonra 3/4', what(st, afterBar(st)), 'timesig 3/4');
}

// portenin üstünde tek başına "1": yine 1. son
{
  const st = [line([50, -2.2], [50, -1.1])];
  const ctx = { notes: [], symbols: [], pd, system: 'aeu', headerEnd: 3.4, firstMusicX: 10, bars: [46], keysigs: [], timesigs: [] };
  check('portenin üstünde "1" yine 1. son', what(st, ctx), 'volta');
}

console.log(`veriv7f5: ${pass} geçti, ${fail} kaldı`);
if (fail) process.exit(1);
