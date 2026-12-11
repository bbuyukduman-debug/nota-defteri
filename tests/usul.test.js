// Büyük usûller (120/4, 88/4): kalemle yazma, rakam ekleme, klavyeyle yazma, satır başı genişliği, dışa aktarım
import { recognizeGroup, createPDollar } from '../js/recognizer.js';
import { newDoc, parseTimeSig, tsExtra, TS_MAX_NUM } from '../js/model.js';
import { zonesFor } from '../js/render.js';
import { toMusicXML } from '../js/musicxml.js';
import { toMidi } from '../js/midi.js';
import { checkMeasures, autoBarlines } from '../js/measures.js';

let seed = 11;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const jitter = (a = 0.04) => (rnd() - 0.5) * 2 * a;
function poly(points, step = 0.08) {
  const out = [];
  for (let i = 0; i < points.length - 1; i++) {
    const [x1, y1] = points[i], [x2, y2] = points[i + 1];
    const n = Math.max(1, Math.ceil(Math.hypot(x2 - x1, y2 - y1) / step));
    for (let k = 0; k < n; k++) out.push({ x: x1 + (x2 - x1) * k / n + jitter(), y: y1 + (y2 - y1) * k / n + jitter() });
  }
  return out;
}
function oval(cx, cy, rx, ry) {
  const n = 44;
  return Array.from({ length: n + 1 }, (_, i) => { const a = -Math.PI / 2 - 2 * Math.PI * i / n * 1.03; return { x: cx + rx * Math.cos(a) + jitter(0.03), y: cy + ry * Math.sin(a) + jitter(0.03) }; });
}
const one = (x, y) => poly([[x, y + 0.05], [x, y + 1.9]]);
const two = (x, y) => poly([[x, y + 0.45], [x + 0.45, y], [x + 0.9, y + 0.4], [x + 0.05, y + 1.9], [x + 1.0, y + 1.9]]);
const zero = (x, y) => oval(x + 0.45, y + 0.95, 0.45, 0.92);
const four = (x, y) => poly([[x + 0.1, y], [x + 0.05, y + 1.0], [x + 0.45, y + 1.15], [x + 0.9, y + 1.0], [x + 0.85, y + 0.1], [x + 0.8, y + 1.9]]);

let pass = 0, fail = 0;
function check(name, got, want) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  ok ? pass++ : fail++;
  if (!ok) console.log('BAŞARISIZ', name, 'beklenen', JSON.stringify(want), 'gelen', JSON.stringify(got));
}
const pd = createPDollar();
const ts = r => r && r.ops[0] && r.ops[0].symbol ? `${r.ops[0].symbol.num}/${r.ops[0].symbol.den}` : r && r.ops[0] && r.ops[0].op === 'modify' ? JSON.stringify(r.ops[0].changes) : 'yok';

// 1) satır başı ölçü alanında tek seferde 120/4
{
  const zctx = { notes: [], symbols: [], pd, headerEnd: -10, zones: { keyStart: 2, keyEnd: 3, timeEnd: 10 } };
  const r = recognizeGroup([one(4.2, 0), two(4.6, 0.05), zero(5.8, 0.05), four(5.2, 2.05)], zctx);
  check('kalemle 120/4', ts(r), '120/4');
  const r88 = recognizeGroup([...[4.4, 5.6].map(x => poly([[x + 0.85, 0.3], [x + 0.5, 0], [x + 0.15, 0.35], [x + 0.5, 0.9], [x + 0.9, 1.4], [x + 0.5, 2], [x + 0.1, 1.45], [x + 0.5, 0.9], [x + 0.85, 0.3]])), four(5.0, 2.05)], zctx);
  check('kalemle 88/4', ts(r88), '88/4');
}
// 2) var olan 12/4'ün payının sağına "0" eklenir → 120/4 (ölçü alanının dışına taşsa da)
{
  const t = { id: 't1', x: 6, num: 12, den: 4, box: { minX: 4.55, maxX: 7.45, minY: -0.1, maxY: 4.1 } };
  const zctx = { notes: [], symbols: [], pd, headerEnd: -10, zones: { keyStart: 2, keyEnd: 4.3, timeEnd: 7.7 }, timesigs: [t] };
  const r = recognizeGroup([zero(7.3, 0.05)], zctx);
  check('12 + 0 → 120', r.ops[0] && r.ops[0].op === 'modify' ? [r.ops[0].id, r.ops[0].changes] : 'yok', ['t1', { num: 120 }]);
  // aynı yere çizilen nota başı rakam sayılmaz (payın yüksekliğinde değil)
  const head = oval(8, 2.5, 0.55, 0.42);
  const rh = recognizeGroup([head], zctx);
  check('alt yarıdaki boş baş eklenmez', !!(rh.ops[0] && rh.ops[0].op === 'modify'), false);
  // payın üstüne yazılan rakam eklenmez
  const ro = recognizeGroup([one(6, 0)], { ...zctx, zones: { keyStart: 2, keyEnd: 4.3, timeEnd: 7.7 } });
  check('üstüne yazılan rakam eklenmez', !!(ro.ops[0] && ro.ops[0].op === 'modify'), false);
}
// 3) klavyeyle
check('parse 120/4', parseTimeSig('120/4'), [120, 4]);
check('parse 88 / 4', parseTimeSig(' 88 / 4 '), [88, 4]);
check('parse sınır', parseTimeSig(`${TS_MAX_NUM + 1}/4`), null);
check('parse payda', parseTimeSig('5/3'), null);
// 4) satır başı genişliği ve satır ortası yer
{
  const d = newDoc('scroll');
  const base = zonesFor(d, 0);
  d.symbols.push({ id: 's1', type: 'timesig', staff: 0, x: (base.timeStart + base.timeEnd) / 2, num: 12, den: 8 });
  check('iki basamak eski genişlik', +(zonesFor(d, 0).timeEnd - base.timeStart).toFixed(2), 3.4);
  d.symbols[0].num = 120; d.symbols[0].den = 4;
  check('üç basamak geniş', zonesFor(d, 0).timeEnd - zonesFor(d, 0).timeStart >= 4.6, true);
  check('tsExtra', [tsExtra({ num: 4, den: 4 }), tsExtra({ num: 12, den: 8 }), tsExtra({ num: 120, den: 4 })], [0, 0, 1.25]);
  const p = zonesFor({ ...d, print: true, symbols: [{ id: 's1', type: 'timesig', staff: 0, x: 1, num: 120, den: 4 }] }, 0);
  check('basılı üç basamak', p.timeEnd - p.timeStart >= 4.7, true);
}
// 5) ölçü denetimi, otomatik çizgi, MusicXML, MIDI
{
  const d = newDoc('scroll');
  let n = 1; const nid = () => 's' + (n++);
  d.symbols.push({ id: nid(), type: 'timesig', staff: 0, x: 6, num: 120, den: 4 });
  for (let i = 0; i < 31; i++) d.symbols.push({ id: nid(), type: 'note', staff: 0, x: 9 + i * 2, dur: 'w', dots: 0, hasStem: false, heads: [{ p: 4 }] });
  autoBarlines(d, nid);
  const bars = d.symbols.filter(s => s.type === 'bar');
  check('120/4: 30 birlikten sonra tek çizgi', bars.length, 1);
  const xml = toMusicXML(d);
  check('MusicXML beats 120', /<beats>120<\/beats><beat-type>4<\/beat-type>/.test(xml), true);
  const mid = toMidi(d);
  let found = false;
  for (let i = 0; i < mid.length - 4; i++) if (mid[i] === 0xff && mid[i + 1] === 0x58 && mid[i + 2] === 4) { found = mid[i + 3] === 120 && mid[i + 4] === 2; break; }
  check('MIDI ölçü 120/4', found, true);
  const ms = checkMeasures(d);
  check('ilk ölçü 120 vuruş', ms && ms[0] ? ms[0].expected : null, 120);
}

console.log(`usûl: ${pass} geçti, ${fail} kaldı`);
if (fail) process.exit(1);
