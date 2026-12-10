// Nefes işareti, tremolo, pizz./arco, nota başı biçimleri ve parti nüshasında çok ölçülük sus.
import { newDoc, buildEvents, toggleArtic, tremOf, textRole } from '../js/model.js';
import { performNotes } from '../js/perform.js';
import { legatoLines } from '../js/timbres.js';
import { toMusicXML } from '../js/musicxml.js';
import { importMusicXML } from '../js/importxml.js';
import { importMuseScore } from '../js/importmscx.js';
import { layoutStaff, renderSheet, articMarks } from '../js/render.js';
import { buildPrintDoc, collapseRests, partDoc } from '../js/print.js';
import { PALETTE_TABS } from '../js/palette.js';

let pass = 0, fail = 0;
const check = (n, g, w) => { if (JSON.stringify(g) === JSON.stringify(w)) pass++; else { fail++; console.log(`✗ ${n}\n   beklenen: ${JSON.stringify(w)}\n   gelen:    ${JSON.stringify(g)}`); } };
const r3 = v => Math.round(v * 1000) / 1000;

function doc(notes, extra = []) {
  const d = newDoc();
  d.system = 'west'; d.layout = 'scroll'; d.staves = [{ clef: 'treble' }]; d.tempo = 60;
  notes.forEach((n, i) => d.symbols.push({ id: 'n' + i, type: 'note', staff: 0, x: 14 + i * 3, dur: n.dur || 'q', dots: 0, heads: (n.ps || [4]).map(p => ({ p, acc: null })), ...(n.f || {}) }));
  d.symbols.push(...extra);
  return d;
}
const reimport = d => importMusicXML(toMusicXML(d)).doc;
const notesOf = d => d.symbols.filter(s => s.type === 'note').sort((a, b) => a.x - b.x);

// --- tremolo: tek seçim, çalma, çizim ---
{
  const n = { artic: ['staccato'] };
  toggleArtic(n, 'trem1'); toggleArtic(n, 'trem3');
  check('tek tremolo kalır', n.artic, ['staccato', 'trem3']);
  check('tremOf', [tremOf(n), tremOf({})], [3, 0]);
  const d = doc([{ f: { artic: ['trem1'] } }, { f: { artic: ['trem2'] } }, { dur: 'h', f: { artic: ['trem3'] } }]);
  const notes = performNotes(buildEvents(d), 60).notes;
  const byEv = k => notes.filter(x => x.ei === buildEvents(d).findIndex(e => e.syms[0].id === 'n' + k));
  check('dörtlükte 1 çizgi: iki sekizlik', byEv(0).length, 2);
  check('dörtlükte 2 çizgi: dört onaltılık', byEv(1).length, 4);
  check('ikilikte 3 çizgi: on altı otuzikilik', byEv(2).length, 16);
  check('tekrarlar art arda, aynı perde', byEv(1).map(x => r3(x.start)), [1, 1.25, 1.5, 1.75]);
  check('tekrarlar yeniden basılır (legato çizgisine katılmaz)', legatoLines(byEv(1), { undefined: 'violin' }).length, 4);
  const lay = layoutStaff(d, 0);
  const m = articMarks(lay.geoms.get('n1')).find(x => x.kind === 'trem2');
  check('tremolo sapın üstünde', !!m && m.n === 2 && Math.abs(m.x - lay.geoms.get('n1').stemX) < 1e-6, true);
  const svg = renderSheet(d, 60).svg || renderSheet(d, 60);
  check('tremolo çizgileri çizilir', (String(svg.svg || svg).match(/<polygon/g) || []).length >= 6, true);
}

// --- nefes işareti ---
{
  const d = doc([{ f: { artic: ['breath'] } }, {}]);
  const notes = performNotes(buildEvents(d), 60).notes;
  check('nefes: ses erken kesilir', r3(notes[0].dur), 0.75);
  const g = layoutStaff(d, 0).geoms.get('n0');
  const m = articMarks(g).find(x => x.kind === 'breath');
  check('nefes başın sağında, portenin üstünde', !!m && m.x > 14.5 && m.y < 0, true);
  const back = notesOf(reimport(d));
  check('MusicXML breath-mark gidiş-dönüş', back[0].artic, ['breath']);
}

// --- MusicXML: tremolo ve nota başı ---
{
  const d = doc([{ f: { artic: ['trem2'], head: 'x' } }, { f: { head: 'diamond', orn: 'trill' } }, { f: { artic: ['trem1'], orn: 'trill' } }]);
  const xml = toMusicXML(d);
  check('tremolo ve nota başı yazılır', [xml.includes('<tremolo type="single">2</tremolo>'), xml.includes('<notehead>x</notehead>'), xml.includes('<notehead>diamond</notehead>')], [true, true, true]);
  check('süslemeyle tek ornaments', (xml.match(/<ornaments>/g) || []).length, 3);
  const back = notesOf(reimport(d));
  check('geri okuma', back.map(n => [n.head || null, tremOf(n)]), [['x', 2], ['diamond', 0], [null, 1]]);
}

// --- nota başı çizimi ---
{
  const plain = String((renderSheet(doc([{}]), 60) || {}).svg || renderSheet(doc([{}]), 60));
  for (const h of ['x', 'diamond', 'triangle', 'slash']) {
    const s = String((renderSheet(doc([{ f: { head: h } }]), 60) || {}).svg || renderSheet(doc([{ f: { head: h } }]), 60));
    check(`${h} baş oval değil`, s !== plain && !/<ellipse[^>]*rotate\(-20/.test(s), true);
  }
  const hollow = String((renderSheet(doc([{ dur: 'h', f: { head: 'diamond' } }]), 60) || {}).svg);
  check('ikilik baklava içi boş', /polygon[^>]*fill="none"/.test(hollow), true);
}

// --- pizz. / arco ---
{
  check('textRole', ['pizz.', 'Pizzicato', 'arco', 'pizza'].map(t => textRole(t).kind), ['pizz', 'pizz', 'arco', 'words']);
  const d = doc([{}, {}, {}, {}], [
    { id: 't1', type: 'text', staff: 0, x: 17, text: 'pizz.', place: 'above' },
    { id: 't2', type: 'text', staff: 0, x: 23, text: 'arco', place: 'above' },
  ]);
  const ev = buildEvents(d).filter(e => e.kind === 'note');
  check('pizz. ile arco arası', ev.map(e => !!e.pizz), [false, true, true, false]);
  const notes = performNotes(buildEvents(d), 60).notes;
  check('pizz. notaları parmak tınısıyla', notes.map(n => n.timbre || null), [null, 'pizz', 'pizz', null]);
  const lines = legatoLines(notes.map(n => ({ ...n, part: 'p' })), { p: 'violin' });
  check('pizz. notaları legato çizgisine katılmaz', lines.filter(l => l.notes.some(n => n.timbre)).every(l => l.notes.length === 1), true);
  check('MusicXML pizzicato sesi', toMusicXML(d).includes('<sound pizzicato="yes"/>') && toMusicXML(d).includes('<sound pizzicato="no"/>'), true);
}

// --- palet ---
{
  const art = PALETTE_TABS.find(t => t.id === 'artic').items;
  check('palette yeni işaretler', ['breath', 'trem1', 'trem2', 'trem3'].every(k => art.some(i => i.artic === k)), true);
  check('palette pizz./arco', ['pizz.', 'arco'].every(k => art.some(i => i.text === k)), true);
}

// --- MuseScore: nefes, tremolo, çarpı baş ---
{
  const note = (pitch, tpc, extra = '') => `<Note><pitch>${pitch}</pitch><tpc>${tpc}</tpc>${extra}</Note>`;
  const m = `<?xml version="1.0" encoding="UTF-8"?>
<museScore version="4.60"><Score><Division>480</Division><Part id="1"><trackName>Keman</trackName></Part>
<Staff id="1"><Measure><voice>
  <TimeSig><sigN>2</sigN><sigD>4</sigD></TimeSig>
  <Chord><durationType>quarter</durationType>${note(67, 15)}</Chord>
  <Breath><symbol>breathMarkComma</symbol></Breath>
  <Chord><Tremolo><subtype>r16</subtype></Tremolo><durationType>quarter</durationType>${note(69, 17, '<head>cross</head>')}</Chord>
</voice></Measure></Staff></Score></museScore>`;
  const r = await importMuseScore('t.mscx', m, 60);
  const ns = notesOf(r.doc || r);
  check('MuseScore nefes / tremolo / çarpı baş', ns.map(n => [n.artic || null, n.head || null]), [[['breath'], null], [['trem2'], 'x']]);
}

// --- çok ölçülük sus ---
{
  const d = newDoc();
  d.system = 'west'; d.layout = 'scroll'; d.staves = [{ clef: 'treble' }];
  const syms = [];
  let x = 12, k = 0;
  const bar = (kind = 'single') => { syms.push({ id: 'b' + k++, type: 'bar', staff: 0, x, kind }); x += 1; };
  const rest = () => { syms.push({ id: 'r' + k++, type: 'rest', staff: 0, x: x + 2, dur: 'w', dots: 0, mrest: true }); x += 5; };
  const note = () => { syms.push({ id: 'n' + k++, type: 'note', staff: 0, x: x + 2, dur: 'w', dots: 0, heads: [{ p: 4, acc: null }] }); x += 5; };
  note(); bar(); rest(); bar(); rest(); bar(); rest(); bar(); note(); bar(); rest(); bar(); note(); bar('double'); rest(); bar('repEnd'); rest(); bar();
  syms.push({ id: 'tx', type: 'text', staff: 0, x: syms.filter(s => s.type === 'rest').pop().x, text: 'Meyan', place: 'above' });
  d.symbols = syms;
  collapseRests(d, 12);
  const mm = d.symbols.filter(s => s.mmrest).map(s => s.mmrest);
  check('üç boş ölçü toplanır, tek boş ölçü kalır', mm, [3]);
  check('aradaki ölçü çizgileri kalkar', d.symbols.filter(s => s.type === 'bar').length, 7);
  check('yazılı ölçü ve tekrar çizgisi toplamayı böler', d.symbols.filter(s => s.type === 'rest' && !s.mmrest).length, 3);
  const pd = buildPrintDoc(d);
  const svg = String((renderSheet(pd, 120) || {}).svg || '');
  check('çizimde ölçü sayısı', /<text class="timesig"[^>]*>3<\/text>/.test(svg), true);
}

// --- partDoc: çok partili eserde parti nüshası ---
{
  const d = newDoc();
  d.system = 'west'; d.layout = 'scroll';
  d.staves = [{ clef: 'treble', part: 'a' }, { clef: 'treble', part: 'b' }];
  d.parts = [{ id: 'a', instr: 'violin' }, { id: 'b', instr: 'viola' }];
  let x = 14;
  for (let i = 0; i < 4; i++) {
    d.symbols.push({ id: 'a' + i, type: 'note', staff: 0, x, dur: 'w', dots: 0, heads: [{ p: 4, acc: null }] });
    if (i === 0) d.symbols.push({ id: 'bn', type: 'note', staff: 1, x, dur: 'w', dots: 0, heads: [{ p: 4, acc: null }] });
    x += 6; d.symbols.push({ id: 'bar' + i, type: 'bar', staff: 0, x, kind: 'single' }); x += 1;
  }
  const pb = partDoc(d, 'b');
  check('ikinci partide üç ölçülük sus', pb.symbols.filter(s => s.mmrest).map(s => s.mmrest), [3]);
  const pa = partDoc(d, 'a');
  check('dolu partide toplanmaz', pa.symbols.some(s => s.mmrest), false);
}

console.log(`Ek işaretler: ${pass} geçti, ${fail} kaldı`);
if (fail) process.exit(1);
