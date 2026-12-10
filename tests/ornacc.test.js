// Süsleme arızası: mordan / ters mordan / tril / grupettonun yardımcı sesine arıza (tanıma, çizim, çalınış, MusicXML, MuseScore).
import { recognizeGroup, createPDollar, yFromPos } from '../js/recognizer.js';
import { buildEvents, newDoc } from '../js/model.js';
import { pitchMidi, ORN_ACC_K } from '../js/accidentals.js';
import { layoutStaff, renderSheet } from '../js/render.js';
import { toMusicXML } from '../js/musicxml.js';
import { importMusicXML } from '../js/importxml.js';
import { importMuseScore } from '../js/importmscx.js';

let seed = +(process.env.SEED || 11);
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const j = (a = 0.03) => (rnd() - 0.5) * 2 * a;
function poly(points, step = 0.06) {
  const out = [];
  for (let i = 0; i < points.length - 1; i++) {
    const [x1, y1] = points[i], [x2, y2] = points[i + 1];
    const n = Math.max(1, Math.ceil(Math.hypot(x2 - x1, y2 - y1) / step));
    for (let k = 0; k < n; k++) out.push({ x: x1 + (x2 - x1) * k / n + j(), y: y1 + (y2 - y1) * k / n + j() });
  }
  out.push({ x: points.at(-1)[0], y: points.at(-1)[1] });
  return out;
}
const line = (x1, y1, x2, y2) => poly([[x1, y1], [x2, y2]]);
const bb = st => { const p = st.flat(); const xs = p.map(q => q.x), ys = p.map(q => q.y); return { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) }; };
/** strokes'u ölçekle ve (cx, üst/alt kenar) konumuna taşı */
function place(st, s, cx, { top, bottom }) {
  const sc = st.map(a => a.map(p => ({ x: p.x * s, y: p.y * s })));
  const b = bb(sc), dx = cx - (b.minX + b.maxX) / 2, dy = top != null ? top - b.minY : bottom - b.maxY;
  return sc.map(a => a.map(p => ({ x: p.x + dx, y: p.y + dy })));
}

// el yazısı arızalar (aeu.test.js ile aynı biçimler)
const flatBody = (side = 1) => poly([[0, -2.1], [0, 0.75], [0.2 * side, 0.2], [0.5 * side, 0.0], [0.78 * side, 0.12], [0.75 * side, 0.4], [0.45 * side, 0.65], [0, 0.8]]);
const HAND = {
  flat: () => [flatBody(1)],
  b1: () => [flatBody(-1)],
  b4: () => [flatBody(1), line(-0.4, -1.0, 0.45, -1.15)],
  b8: () => [flatBody(1), line(-0.4, -1.45, 0.45, -1.55), line(-0.4, -0.85, 0.45, -0.95)],
  d1: () => [line(0.4, -1.4, 0.4, 1.4), line(0.05, -0.3, 0.75, -0.5), line(0.05, 0.5, 0.75, 0.3)],
  d5: () => [line(0.45, -1.5, 0.45, 1.5), line(0.05, -0.6, 0.85, -0.85), line(0.05, 0.1, 0.85, -0.15), line(0.05, 0.8, 0.85, 0.55)],
  sharp: () => [line(0.35, -1.4, 0.32, 1.5), line(0.95, -1.6, 0.92, 1.35), line(0, -0.3, 1.3, -0.62), line(0, 0.6, 1.3, 0.28)],
  d8: () => [line(0.35, -1.6, 0.33, 1.6), line(0.95, -1.7, 0.93, 1.5), line(-0.1, -0.7, 1.4, -1.0), line(-0.1, 0.1, 1.4, -0.2), line(-0.1, 0.85, 1.4, 0.55)],
  natural: () => [poly([[0, -1.6], [0, 0.6], [0.8, 0.35]]), poly([[0.8, 1.6], [0.8, -0.6], [0, -0.35]])],
};
const ORN = {
  mordent: () => [poly([[0, 0.5], [0.32, 0.1], [0.57, 0.55], [0.86, 0.12], [1.12, 0.55], [1.42, 0.18]])],
  turn: () => [poly([[0.15, 0.55], [0.0, 0.35], [0.15, 0.1], [0.42, 0.15], [0.62, 0.36], [0.82, 0.56], [1.07, 0.5], [1.16, 0.25], [1.0, 0.05]])],
};

const pd = createPDollar();
let pass = 0, fail = 0;
function check(name, got, want) {
  if (JSON.stringify(got) === JSON.stringify(want)) pass++;
  else { fail++; console.log(`✗ ${name}\n   beklenen: ${JSON.stringify(want)}\n   gelen:    ${JSON.stringify(got)}`); }
}
const sum = r => r.ops.map(o => o.op === 'addSymbol' ? 'add:' + o.symbol.type + ':' + (o.symbol.kind || o.symbol.text || o.symbol.dur || '') : o.op === 'modify' ? [o.changes.orn ? 'orn:' + o.changes.orn : '', o.changes.ornAcc ? 'acc:' + JSON.stringify(o.changes.ornAcc) : ''].filter(Boolean).join(' ') : o.op).join(',') || `(${r.label})`;

/** Gerçek yerleşimden tanıyıcı bağlamı (app.js contextFor ile aynı alanlar) */
function ctxOf(doc) {
  const lay = layoutStaff(doc, 0);
  const notes = [];
  for (const [id, g] of lay.geoms) if (g.type === 'note') notes.push({
    id, x: g.sym.x, dur: g.sym.dur, heads: g.heads.map(h => ({ x: h.x, y: h.y, p: h.p, acc: h.acc })), hasStem: g.hasStem, stemDir: g.dir,
    tip: g.hasStem ? { x: g.stemX, y: g.tip } : null, artic: [],
    ...(g.sym.orn && g.ornBox ? { orn: g.sym.orn, ornAcc: g.sym.ornAcc || {}, ornBox: g.ornBox } : {}),
  });
  return { ctx: { notes, symbols: [], pd, system: doc.system || 'aeu', headerEnd: -10, bars: [], barsInfo: [], voltas: [] }, lay };
}
function docWith(orn, p = 5, extra = {}) {
  const d = newDoc();
  d.symbols = [{ id: 'n', type: 'note', staff: 0, x: 14, heads: [{ p, acc: null }], dur: 'q', dots: 0, orn, ...extra }];
  return d;
}

// 1) var olan süslemenin üstüne yazılan arıza (bütün AEU arızaları, iki boyda)
for (const orn of ['mordent', 'turn', 'trill']) {
  for (const sc of [0.45, 0.6, 0.8]) for (const [acc, f] of Object.entries(HAND)) {
    const { ctx, lay } = ctxOf(docWith(orn));
    const ob = lay.geoms.get('n').ornBox;
    const st = place(f(), sc, 14 + j(0.2), { bottom: ob.minY - 0.25 });
    check(`${orn} üstüne ${acc} (${sc})`, sum(recognizeGroup(st, ctx)), `acc:${JSON.stringify({ up: acc })}`);
  }
}
// 2) grupettonun altına yazılan arıza alt komşuya; ters mordanda üste yazılsa da alt komşuya
for (const acc of ['flat', 'sharp', 'b1', 'd1', 'natural']) {
  const { ctx, lay } = ctxOf(docWith('turn', 5, { ornAcc: { up: 'b4' } }));
  const ob = lay.geoms.get('n').ornBox;
  const st = place(HAND[acc](), 0.5, 14, { top: ob.maxY + 0.15 });
  check(`grupetto altına ${acc}`, sum(recognizeGroup(st, ctx)), `acc:${JSON.stringify({ up: 'b4', down: acc })}`);
}
{
  const { ctx, lay } = ctxOf(docWith('mordentLower'));
  const ob = lay.geoms.get('n').ornBox;
  check('ters mordan üstüne diyez → alt komşu', sum(recognizeGroup(place(HAND.sharp(), 0.6, 14, { bottom: ob.minY - 0.3 }), ctx)), `acc:${JSON.stringify({ down: 'sharp' })}`);
}
// 3) süsleme ile arıza aynı grupta
{
  const { ctx } = ctxOf(docWith(undefined, 5));
  const top = -2.2;
  const m = place(ORN.mordent(), 1, 14, { top });
  const fl = place(HAND.flat(), 0.6, 14, { bottom: top - 0.3 });
  check('mordan + üstünde bemol birlikte', sum(recognizeGroup([...fl, ...m], ctx)), `orn:mordent acc:${JSON.stringify({ up: 'flat' })}`);
  const t = place(ORN.turn(), 1.1, 14, { top: -3.6 });
  const sh = place(HAND.d1(), 0.5, 14, { top: bb(t).maxY + 0.25 });
  check('grupetto + altında koma diyezi birlikte', sum(recognizeGroup([...t, ...sh], ctx)), `orn:turn acc:${JSON.stringify({ down: 'd1' })}`);
  check('arızasız mordan yine mordan', sum(recognizeGroup(m, ctx)), 'orn:mordent');
}
// 4) süslemesiz notanın üstündeki arıza süsleme arızası olmaz
{
  const { ctx } = ctxOf(docWith(undefined, 5));
  check('süslemesiz notada süsleme arızası yok', sum(recognizeGroup(place(HAND.flat(), 0.6, 14, { bottom: -1.2 }), ctx)).includes('acc:'), false);
}

// 5) çizim: küçük arıza işaretin üstünde/altında; alt arıza varsa işaret yukarı çıkar
{
  const plain = layoutStaff(docWith('turn', 3), 0).geoms.get('n');
  const d = docWith('turn', 3, { ornAcc: { up: 'flat', down: 'sharp' } });
  const g = layoutStaff(d, 0).geoms.get('n');
  check('alt arıza için işaret yukarıda', g.ornBox.maxY < plain.ornBox.minY, true);
  const [up, dn] = g.ornAccPos;
  check('üst arıza işaretin üstünde', [up.slot, up.acc, up.y + 0.8 * ORN_ACC_K <= g.ornBox.minY], ['up', 'flat', true]);
  check('alt arıza işaretle nota arasında', [dn.slot, dn.acc, dn.y - 1.45 * ORN_ACC_K >= g.ornBox.maxY, dn.y + 1.4 * ORN_ACC_K < Math.min(...g.heads.map(h => h.y))], ['down', 'sharp', true, true]);
  const svg = String(renderSheet(d, 40).svg ?? renderSheet(d, 40));
  check('svg: küçük arızalar', (svg.match(new RegExp(`scale\\(${ORN_ACC_K}\\)`, 'g')) || []).length, 2);
  // kutu üst arızayı kapsar
  check('kutu üst arızayı kapsar', g.box.minY <= up.y - 1.95 * ORN_ACC_K, true);
  // tek yardımcılı süslemede öbür yuvadaki arıza yok sayılır
  check('mordanda alt arıza çizilmez', layoutStaff(docWith('mordent', 3, { ornAcc: { down: 'flat' } }), 0).geoms.get('n').ornAccPos.length, 0);
}

// 6) çalınış: yardımcı ses arızalı perdeden; arıza ölçüye yayılmaz
{
  const d = docWith('turn', 5, { ornAcc: { up: 'b1', down: 'd5' } }); // Do5: üst Re5, alt Si4
  d.symbols.push({ id: 'm', type: 'note', staff: 0, x: 17, heads: [{ p: 6, acc: null }], dur: 'q', dots: 0 }); // Re5 arızasız
  const evs = buildEvents(d).filter(e => e.kind === 'note');
  const p = evs[0].pitches[0];
  const r = v => Math.round(v * 1000) / 1000;
  check('grupetto üst komşu Re koma bemol', r(p.up), r(pitchMidi(1, 5, 'b1', 'aeu')));
  check('grupetto alt komşu Si küçük mücenneb diyezi', r(p.down), r(pitchMidi(6, 4, 'd5', 'aeu')));
  check('arıza sonraki Re notasına geçmez', r(evs[1].pitches[0].midi), r(pitchMidi(1, 5, null, 'aeu')));
  const w = docWith('mordent', 5, { ornAcc: { up: 'flat' } }); w.system = 'west';
  check('Batı: mordan üst komşu Re♭', r(buildEvents(w).find(e => e.kind === 'note').pitches[0].up), 73);
}

// 7) MusicXML gidiş-dönüş
{
  const d = docWith('turn', 5, { ornAcc: { up: 'b1', down: 'sharp' } });
  d.symbols.push({ id: 'm', type: 'note', staff: 0, x: 17, heads: [{ p: 4, acc: null }], dur: 'q', dots: 0, orn: 'mordentLower', ornAcc: { down: 'b4' } });
  const xml = toMusicXML(d);
  check('xml: üst accidental-mark (koma bemolü)', /<turn\/><accidental-mark placement="above" smufl="accidentalKomaFlat">other<\/accidental-mark><accidental-mark placement="below" smufl="accidentalBakiyeSharp">other<\/accidental-mark>/.test(xml), true);
  check('xml: ters mordan alt arıza', /<mordent\/><accidental-mark placement="below" smufl="accidentalBakiyeFlat">other<\/accidental-mark>/.test(xml), true);
  const back = importMusicXML(xml, 60).doc.symbols.filter(s => s.type === 'note').map(s => [s.orn, s.ornAcc]);
  check('xml içe aktarma', back, [['turn', { up: 'b1', down: 'sharp' }], ['mordentLower', { down: 'b4' }]]);
  const west = docWith('mordent', 5, { ornAcc: { up: 'flat' } }); west.system = 'west';
  check('xml Batı: düz bemol', /<inverted-mordent\/><accidental-mark placement="above">flat<\/accidental-mark>/.test(toMusicXML(west)), true);
  // dış dosya: yerleşimsiz tek arıza, standart ad
  const ext = xml.replace(/<turn\/>.*?<\/ornaments>/, '<turn/><accidental-mark>natural</accidental-mark></ornaments>');
  check('xml dış: yerleşimsiz arıza üst komşuya', importMusicXML(ext, 60).doc.symbols.find(s => s.orn === 'turn').ornAcc, { up: 'natural' });
}

// 8) MuseScore 4.2+ (.mscx): <Ornament> içinde <accidentalAbove>/<accidentalBelow>
{
  const mscx = `<?xml version="1.0" encoding="UTF-8"?>
<museScore version="4.60"><Score><Division>480</Division><Part id="1"><trackName>Piano</trackName></Part>
<Staff id="1"><Measure><voice><TimeSig><sigN>2</sigN><sigD>4</sigD></TimeSig>
<Chord><Ornament><subtype>ornamentTurn</subtype><accidentalAbove><Accidental><subtype>accidentalKomaFlat</subtype></Accidental></accidentalAbove><accidentalBelow><Accidental><subtype>accidentalSharp</subtype></Accidental></accidentalBelow></Ornament><durationType>quarter</durationType><Note><pitch>72</pitch><tpc>14</tpc></Note></Chord>
<Chord><Ornament><subtype>ornamentMordent</subtype><Accidental><subtype>accidentalFlat</subtype></Accidental></Ornament><durationType>quarter</durationType><Note><pitch>72</pitch><tpc>14</tpc></Note></Chord>
</voice></Measure></Staff></Score></museScore>`;
  const { doc } = await importMuseScore('s.mscx', mscx, 60);
  check('mscx: süsleme arızaları', doc.symbols.filter(s => s.type === 'note').map(s => [s.orn, s.ornAcc]), [['turn', { up: 'b1', down: 'sharp' }], ['mordentLower', { down: 'flat' }]]);
}

console.log(`\nSüsleme arızası: ${pass} geçti, ${fail} kaldı`);
process.exit(fail ? 1 : 0);
