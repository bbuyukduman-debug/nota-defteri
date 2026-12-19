// Çarpmadan asıl notaya (ya da sonraki notaya) bağ / legato yayı.
import { newDoc, buildEvents } from '../js/model.js';
import { toMusicXML } from '../js/musicxml.js';
import { layoutStaff, renderSheet } from '../js/render.js';
import { recognizeGroup, createPDollar } from '../js/recognizer.js';
import { performNotes } from '../js/perform.js';

let pass = 0, fail = 0;
const check = (n, g, w) => { if (JSON.stringify(g) === JSON.stringify(w)) pass++; else { fail++; console.log(`✗ ${n}\n   beklenen: ${JSON.stringify(w)}\n   gelen:    ${JSON.stringify(g)}`); } };
const pd = createPDollar();

function mkDoc(graceP) {
  const d = newDoc(); d.system = 'west';
  d.symbols.push({ id: 'a', type: 'note', staff: 0, x: 14, dur: 'q', dots: 0, heads: [{ p: 4, acc: null }], graces: [{ p: graceP, acc: null }] });
  d.symbols.push({ id: 'b', type: 'note', staff: 0, x: 18, dur: 'q', dots: 0, heads: [{ p: 2, acc: null }] });
  return d;
}
function ctxOf(d) {
  const lay = layoutStaff(d, 0), notes = [];
  for (const [id, g] of lay.geoms) if (g.type === 'note') notes.push({
    id, x: g.sym.x, dur: g.sym.dur, dots: 0, heads: g.heads.map(h => ({ x: h.x, y: h.y, p: h.p })),
    ...(g.graceHeads ? { graces: g.graceHeads.map(h => ({ x: h.x, y: h.y, p: h.p })) } : {}),
    hasStem: g.hasStem, stemDir: g.dir, tip: { x: g.stemX, y: g.tip }, artic: [],
  });
  return { lay, ctx: { notes, symbols: [], pd, system: 'west', headerEnd: 3.4, firstMusicX: 10, keysigs: [], timesigs: [], bars: [], barsInfo: [], voltas: [] } };
}
const arc = (x1, y1, x2, y2, depth) => Array.from({ length: 25 }, (_, i) => { const t = i / 24; return { x: x1 + (x2 - x1) * t, y: y1 + (y2 - y1) * t + depth * 4 * t * (1 - t) }; });

for (const [gp, kind] of [[6, 'legato'], [4, 'bağ']]) {
  const d = mkDoc(gp);
  const { lay, ctx } = ctxOf(d);
  const gh = lay.geoms.get('a').graceHeads[0], h = lay.geoms.get('a').heads[0];
  check(`${kind}: çarpma başı asıl notanın solunda`, gh.x < h.x - 1, true);
  const r = recognizeGroup([arc(gh.x + 0.1, gh.y + 0.4, h.x - 0.3, h.y + 0.5, 0.45)], ctx);
  const op = r.ops[0] || {};
  check(`${kind}: çarpmadan asıl notaya yay tanınır`, op.symbol && { type: op.symbol.type, from: op.symbol.from, fromGrace: op.symbol.fromGrace, to: op.symbol.to }, { type: 'slur', from: 'a', fromGrace: 0, to: 'a' });
  check(`${kind}: etiket`, r.label, gp === 4 ? 'Çarpmadan bağ' : 'Çarpmadan legato bağı');
  d.symbols.push({ id: 's', ...op.symbol, staff: 0 });
  const lay2 = layoutStaff(d, 0), sg = lay2.geoms.get('s');
  check(`${kind}: yay çizilir (çarpmadan asıl notaya)`, !!sg && sg.arc.x1 < h.x && sg.arc.x2 <= h.x, true);
  check(`${kind}: SVG'de yay var`, /<path d="M[^"]*C/.test(renderSheet(d, 80, {}).svg), true);
  const xml = toMusicXML(d);
  const graceNote = xml.match(/<note><grace[^]*?<\/note>/)[0];
  if (gp === 4) {
    check('bağ: MusicXML çarpmada tie start', /<tie type="start"\/>/.test(graceNote) && /<tied type="start"\/>/.test(graceNote), true);
    check('bağ: asıl notada tie stop', /<tie type="stop"\/>/.test(xml.replace(graceNote, '')), true);
    const ev = buildEvents(d).find(e => e.kind === 'note');
    check('bağ: olayda çarpma bağlı', ev.graces[0].tie, true);
    const ns = performNotes(buildEvents(d), 60).notes.filter(n => n.midi === ev.pitches[0].midi);
    check('bağ: asıl nota yeniden basılmaz (tek ses, uzun)', ns.length === 1 && ns[0].dur > 0.5, true);
  } else {
    check('legato: MusicXML çarpmada slur start', /<slur type="start"/.test(graceNote), true);
    check('legato: asıl notada slur stop', /<slur type="stop"/.test(xml.replace(graceNote, '')), true);
  }
}

// çarpmadan sonraki notaya legato
{
  const d = mkDoc(6);
  const { lay, ctx } = ctxOf(d);
  const gh = lay.geoms.get('a').graceHeads[0], hb = lay.geoms.get('b').heads[0];
  const r = recognizeGroup([arc(gh.x + 0.1, gh.y + 0.4, hb.x - 0.3, hb.y + 0.5, 0.9)], ctx);
  const op = r.ops[0] || {};
  check('çarpmadan sonraki notaya', op.symbol && [op.symbol.from, op.symbol.fromGrace, op.symbol.to], ['a', 0, 'b']);
}

// çarpmasız iki nota arası bağ eskisi gibi
{
  const d = newDoc(); d.system = 'west';
  d.symbols.push({ id: 'a', type: 'note', staff: 0, x: 14, dur: 'q', dots: 0, heads: [{ p: 4, acc: null }] });
  d.symbols.push({ id: 'b', type: 'note', staff: 0, x: 17, dur: 'q', dots: 0, heads: [{ p: 4, acc: null }] });
  const { lay, ctx } = ctxOf(d);
  const ha = lay.geoms.get('a').heads[0], hb = lay.geoms.get('b').heads[0];
  const r = recognizeGroup([arc(ha.x + 0.4, ha.y + 0.6, hb.x - 0.4, hb.y + 0.6, 0.6)], ctx);
  check('normal bağ bozulmadı', r.ops[0] && r.ops[0].op === 'modify' && r.ops[0].changes.tie, true);
}

console.log(`Çarpma bağı: ${pass} geçti, ${fail} kaldı`);
if (fail) process.exit(1);
