// Dönüş işaretleri: senyö, coda, D.C., Fin/Son — tanıma, çalma sırası, MusicXML ve MuseScore.
import { recognizeGroup, createPDollar } from '../js/recognizer.js';
import { DEFAULT_TEMPLATES } from '../js/templates.js';
import { buildEvents, expandRepeats, newDoc } from '../js/model.js';
import { toMusicXML } from '../js/musicxml.js';
import { importMusicXML } from '../js/importxml.js';
import { mscxToMusicXML } from '../js/importmscx.js';
import { layoutStaff } from '../js/render.js';

let pass = 0, fail = 0;
const check = (n, g, w) => { if (JSON.stringify(g) === JSON.stringify(w)) pass++; else { fail++; console.log(`✗ ${n}\n   beklenen: ${JSON.stringify(w)}\n   gelen:    ${JSON.stringify(g)}`); } };
let seed = 7;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const j = (a = 0.04) => (rnd() - 0.5) * 2 * a;

// ---- tanıma (şablon çizimlerinin titrek, ölçekli kopyaları) ----
const pd = createPDollar();
const tpl = name => DEFAULT_TEMPLATES.filter(t => t[0] === name).map(t => t[1]);
const place = (strokes, k, dx, dy) => strokes.map(s => s.map(p => ({ x: p.x * k + dx + j(), y: p.y * k + dy + j() })));
const notes = [8, 10.6, 13.2].map((x, i) => ({ id: 'n' + i, x, y: 2, heads: [{ p: 4 }] }));
const ctx = { notes, symbols: [], pd, system: 'aeu', headerEnd: 3.4, firstMusicX: 8, keysigs: [], timesigs: [], bars: [16], barsInfo: [{ id: 'bar', x: 16, kind: 'single' }], voltas: [] };
const navOf = r => { const op = r && r.ops && r.ops.find(o => o.op === 'addSymbol' && o.symbol.type === 'nav'); return op ? op.symbol : null; };
for (const [name, kind] of [['segno', 'segno'], ['coda', 'coda']]) {
  let ok = 0, n = 0, xs = true;
  for (const t of tpl(name)) for (const k of [0.9, 1.1]) {
    n++;
    const s = navOf(recognizeGroup(place(t, k, 10.2, -4.2), ctx));
    if (s && s.kind === kind) { ok++; if (s.x !== 10.6) xs = false; }
  }
  check(`tanıma: ${name}`, ok, n);
  check(`tanıma: ${name} notanın hizasında`, xs, true);
}
for (const [name, kind, text] of [['navDC', 'dc'], ['navFin', 'fine', 'Fin'], ['navSon', 'fine', 'Son']]) {
  let ok = 0, n = 0, xs = true;
  for (const t of tpl(name)) for (const k of [0.8, 1.0]) {
    n++;
    const s = navOf(recognizeGroup(place(t, k, 13.4, 5.6), ctx));
    if (s && s.kind === kind && (s.text || undefined) === text) { ok++; if (Math.abs(s.x - 15.7) > 1e-9) xs = false; }
  }
  check(`tanıma: ${name}`, ok, n);
  check(`tanıma: ${name} ölçü sonunda`, xs, true);
}

// yanıltıcı kişisel şablon: Fin ve D.C. çizimleri "Son" diye öğrenilmiş olsa da yapı (hamle sayısı, noktaların yeri) kazanır
{
  const fin = place(tpl('navFin')[0], 1.0, 13.4, 5.6), dc = place(tpl('navDC')[0], 1.0, 13.4, 5.6);
  const pdBad = createPDollar([{ name: 'navSon', strokes: fin, lib: 1 }, { name: 'navSon', strokes: dc, lib: 1 }]);
  const c2 = { ...ctx, pd: pdBad };
  const f = navOf(recognizeGroup(fin, c2));
  check('çok hamleli, üstü noktalı yazı Son değil Fin', f && f.text, 'Fin');
  const d = navOf(recognizeGroup(dc, c2));
  check('altında iki nokta olan yazı D.C.', d && d.kind, 'dc');
  const s = navOf(recognizeGroup(place(tpl('navSon')[0], 1.0, 13.4, 5.6), c2));
  check('Son yine Son', s && s.text, 'Son');
}

// ---- çalma sırası ----
// ölçüler: her ölçü bir dörtlük nota (perde = ölçü numarası), ölçü çizgileriyle
function song(nMeasures, marks = [], bars = {}) {
  const d = newDoc();
  let x = 4;
  for (let m = 1; m <= nMeasures; m++) {
    d.symbols.push({ id: 'm' + m, type: 'note', staff: 0, x: x + 1, heads: [{ p: m % 9, acc: null }], dur: 'q', dots: 0 });
    d.symbols.push({ id: 'b' + m, type: 'bar', staff: 0, x: x + 2.4, kind: bars[m] || (m === nMeasures ? 'final' : 'single') });
    x += 3;
  }
  // işaret: [tür, ölçü, 'start'|'end', yazı]
  for (const [kind, m, at, text] of marks) d.symbols.push({ id: kind + m + at, type: 'nav', staff: 0, kind, x: at === 'start' ? 4 + (m - 1) * 3 + 1 : 4 + (m - 1) * 3 + 2.1, ...(text ? { text } : {}) });
  return d;
}
const order = d => expandRepeats(d, buildEvents(d)).filter(e => e.kind === 'note').map(e => +e.syms[0].id.slice(1));
check('D.C.', order(song(4, [['dc', 4, 'end']])), [1, 2, 3, 4, 1, 2, 3, 4]);
check('D.C. al Son', order(song(4, [['fine', 2, 'end', 'Son'], ['dc', 4, 'end']])), [1, 2, 3, 4, 1, 2]);
check('Son dönüşten önce geçerli değil', order(song(3, [['fine', 1, 'end', 'Fin']])), [1, 2, 3]);
check('D.S. (senyöye dön)', order(song(5, [['segno', 2, 'start'], ['segno', 5, 'end']])), [1, 2, 3, 4, 5, 2, 3, 4, 5]);
check('D.S. al Son', order(song(5, [['segno', 2, 'start'], ['fine', 3, 'end', 'Son'], ['segno', 5, 'end']])), [1, 2, 3, 4, 5, 2, 3]);
check('D.S. al Coda', order(song(6, [['segno', 2, 'start'], ['coda', 3, 'end'], ['segno', 4, 'end'], ['coda', 6, 'start']])), [1, 2, 3, 4, 2, 3, 6]);
check('tekrar sonundaki D.C.: önce tekrar', order(song(3, [['dc', 3, 'end']], { 3: 'repEnd' })), [1, 2, 3, 1, 2, 3, 1, 2, 3]);
// saz semaisi: 1. hane + teslim (2-3, tekrarlı), 2. hane (4) teslime döner, 3. hane (5) teslime döner
check('saz semaisi: her hane teslime döner',
  order(song(5, [['segno', 2, 'start'], ['segno', 4, 'end'], ['segno', 5, 'end']], { 1: 'repStart', 3: 'repEnd' })),
  [1, 2, 3, 2, 3, 4, 2, 3, 5, 2, 3]);

// ---- MusicXML gidiş-dönüş ----
const ds = song(6, [['segno', 2, 'start'], ['coda', 3, 'end'], ['segno', 4, 'end'], ['coda', 6, 'start'], ['fine', 5, 'end', 'Son']]);
const xml = toMusicXML(ds);
check('xml: senyö', /<segno\/><\/direction-type><sound segno="segno"/.test(xml), true);
check('xml: senyöye dön', /<sound dalsegno="segno"/.test(xml), true);
check('xml: coda / coda\'ya atla', /<sound coda="coda"/.test(xml) && /<sound tocoda="coda"/.test(xml), true);
check('xml: Son', /<words>Son<\/words><\/direction-type><sound fine="yes"/.test(xml), true);
const back = importMusicXML(xml, 60).doc;
const navs = back.symbols.filter(s => s.type === 'nav').sort((a, b) => a.x - b.x).map(s => s.kind + (s.text ? ':' + s.text : ''));
check('xml geri: işaretler', navs, ['segno', 'coda', 'segno', 'fine:Son', 'coda']);
check('xml geri: çalma sırası aynı', expandRepeats(back).filter(e => e.kind === 'note').length, order(ds).length);
const dcx = toMusicXML(song(3, [['dc', 3, 'end']]));
check('xml: D.C.', /<words>D\.C\.<\/words><\/direction-type><sound dacapo="yes"/.test(dcx), true);
check('xml geri: D.C.', importMusicXML(dcx, 60).doc.symbols.filter(s => s.type === 'nav').map(s => s.kind), ['dc']);

// ---- MuseScore: Marker / Jump ----
const ch = p => `<Chord><durationType>quarter</durationType><Note><pitch>${p}</pitch><tpc>14</tpc></Note></Chord>`;
const meas = (inner, p) => `<Measure>${inner}<voice>${ch(p)}</voice></Measure>`;
const marker = (label, text = '') => `<Marker><style>repeat_left</style><text>${text}</text><label>${label}</label></Marker>`;
const ms = `<?xml version="1.0" encoding="UTF-8"?><museScore version="4.60"><Score><Part id="1"><trackName>P</trackName></Part><Staff id="1">` +
  meas('<voice><TimeSig><sigN>1</sigN><sigD>4</sigD></TimeSig></voice>', 60) +
  meas(marker('segno', '<sym>segno</sym>'), 62) +
  meas(marker('fine', 'SON'), 64) +
  meas(marker('segno', '<sym>segno</sym>'), 65) +
  meas('<Jump><text>D.C.</text><jumpTo>start</jumpTo><playUntil>end</playUntil></Jump>', 67) +
  '</Staff></Score></museScore>';
const mx = mscxToMusicXML(ms).xml;
check('mscx: senyö başta, ikinci senyö sonda', [/<sound segno="segno"/.test(mx), /<sound dalsegno="segno"/.test(mx)], [true, true]);
check('mscx: SON → Son', /<words>Son<\/words>/.test(mx), true);
check('mscx: D.C.', /<sound dacapo="yes"/.test(mx), true);
const md = importMusicXML(mx, 60).doc;
check('mscx geri: işaretler', md.symbols.filter(s => s.type === 'nav').sort((a, b) => a.x - b.x).map(s => s.kind), ['segno', 'fine', 'segno', 'dc']);

// ---- yerleşim: volta yüksek notanın üstüne çıkar, senyö voltanın üstünde ----
{
  const d = newDoc('scroll');
  d.system = 'west';
  const note = (id, x, p) => ({ id, type: 'note', staff: 0, x, dur: 'q', dots: 0, heads: [{ p, acc: null }] });
  d.symbols.push(note('a', 14, 13), note('b', 17, 6), { id: 'bar', type: 'bar', staff: 0, x: 19.5, kind: 'repStart' }, note('c', 21, 12));
  d.symbols.push({ id: 'v', type: 'volta', staff: 0, x: 13.4, n: 2, endX: 19.2 });
  d.symbols.push({ id: 'sg', type: 'nav', staff: 0, x: 21, kind: 'segno' });
  const { geoms } = layoutStaff(d, 0);
  const v = geoms.get('v'), a = geoms.get('a'), sg = geoms.get('sg'), c = geoms.get('c');
  check('volta yüksek notanın üstünde', v.box.maxY < a.top - 0.4, true);
  check('senyö voltanın üstünde', sg.box.maxY <= v.y, true);
  check('senyö notanın üstünde', sg.box.maxY < c.top - 0.4, true);
  const low = newDoc('scroll'); low.system = 'west';
  low.symbols.push(note('x', 14, 4), { id: 'w', type: 'volta', staff: 0, x: 13.4, n: 1, endX: 18 });
  check('alçak notada volta yerinde', layoutStaff(low, 0).geoms.get('w').y, -2.6);
  // art arda 1. ve 2. son aynı yükseklikte (Uşşak 11.12: 2. sonun altındaki la yüksek, 1. son alçakta kalıyordu)
  const two = newDoc('scroll'); two.system = 'west';
  two.symbols.push(note('p', 14, 6), { id: 'b1', type: 'bar', staff: 0, x: 18, kind: 'repEnd' }, note('q', 20, 12),
    { id: 'v1', type: 'volta', staff: 0, x: 13.4, n: 1, endX: 17.8 }, { id: 'v2', type: 'volta', staff: 0, x: 18.3, n: 2, endX: 23 });
  const g2 = layoutStaff(two, 0).geoms;
  check('1. ve 2. son aynı yükseklikte', g2.get('v1').y, g2.get('v2').y);
  check('ikisi de yüksek notanın üstünde', g2.get('v1').y < -2.6, true);
}
// --- eserin son çizgisi kendiliğinden kalın bitiş çizgisi ---
{
  const { autoFinalBar } = await import('../js/model.js');
  const { renderSheet } = await import('../js/render.js');
  const d = newDoc('scroll'); d.system = 'west';
  d.symbols.push({ id: 'n1', type: 'note', staff: 0, x: 14, dur: 'w', dots: 0, heads: [{ p: 4, acc: null }] }, { id: 'b1', type: 'bar', staff: 0, x: 18, kind: 'single' });
  check('son çizgi bitiş çizgisi sayılır', autoFinalBar(d), 'b1');
  check('belgede çizgi değişmez', d.symbols.find(s => s.id === 'b1').kind, 'single');
  check('bitiş çizgisi kalın çizilir', /stroke-width="0\.45"/.test(renderSheet(d, 60).svg || renderSheet(d, 60)), true);
  d.symbols.push({ id: 'n2', type: 'note', staff: 0, x: 20, dur: 'q', dots: 0, heads: [{ p: 4, acc: null }] });
  check('ardında nota varsa olmaz', autoFinalBar(d), null);
  d.symbols.push({ id: 'b2', type: 'bar', staff: 0, x: 24, kind: 'repEnd' });
  check('tekrar çizgisi olduğu gibi kalır', autoFinalBar(d), null);
}
console.log(`\nDönüş işaretleri: ${pass} geçti, ${fail} kaldı`);
process.exit(fail ? 1 : 0);
