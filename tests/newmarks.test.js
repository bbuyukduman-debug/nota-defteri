// Paletten konan yeni işaretler: glissando/portamento, arpej, 8va, ölçü tekrarı, prova ve yay işaretleri, pedal.
// Her biri için çizim, çalma ve MusicXML gidiş-dönüşü.
import { newDoc, migrate, buildEvents } from '../js/model.js';
import { toMusicXML } from '../js/musicxml.js';
import { importMusicXML } from '../js/importxml.js';
import { layoutStaff, renderSheet } from '../js/render.js';
import { checkMeasures } from '../js/measures.js';
import { buildPrintDoc } from '../js/print.js';
import { PALETTE_TABS, applyMark, relabelRehearsals } from '../js/palette.js';
import { articMarks } from '../js/render.js';

let pass = 0, fail = 0;
const check = (n, g, w) => { if (JSON.stringify(g) === JSON.stringify(w)) pass++; else { fail++; console.log(`✗ ${n}\n   beklenen: ${JSON.stringify(w)}\n   gelen:    ${JSON.stringify(g)}`); } };

function doc(notes, extra = []) {
  const d = newDoc();
  d.system = 'west'; d.layout = 'scroll'; d.staves = [{ clef: 'treble' }];
  notes.forEach((n, i) => d.symbols.push({ id: 'n' + i, type: 'note', staff: 0, x: 14 + i * 3, dur: n.dur || 'q', dots: 0, heads: n.ps.map(p => ({ p, acc: null })), ...(n.f || {}) }));
  d.symbols.push(...extra);
  return d;
}
const pitchesOf = d => buildEvents(d).filter(e => e.kind === 'note').map(e => e.pitches);
const reimport = d => importMusicXML(toMusicXML(d)).doc;
const notesOf = d => d.symbols.filter(s => s.type === 'note').sort((a, b) => a.x - b.x);

// --- glissando / portamento ---
{
  const d = doc([{ ps: [2], f: { gliss: 'gliss' } }, { ps: [6] }, { ps: [4], f: { gliss: 'port' } }, { ps: [3] }]);
  const ps = pitchesOf(d);
  check('glissando hedefi sonraki nota', [ps[0][0].glideTo, ps[1][0].midi], [ps[1][0].midi, ps[1][0].midi]);
  check('glissando tam boy', ps[0][0].len, 1);
  check('portamento türü', [ps[2][0].gliss, ps[2][0].glideTo === ps[3][0].midi], ['port', true]);
  check('işaretsiz nota kaymaz', ps[1][0].glideTo, undefined);
  const last = doc([{ ps: [2], f: { gliss: 'gliss' } }]);
  check('sonraki nota yoksa kaymaz', pitchesOf(last)[0][0].glideTo, undefined);
  const chord = doc([{ ps: [2, 6], f: { gliss: 'gliss' } }, { ps: [4] }]);
  check('akor tek sese kayar', pitchesOf(chord)[0].map(p => p.glideTo === pitchesOf(chord)[1][0].midi), [true, true]);
  const lay = layoutStaff(d, 0);
  const g = lay.geoms.get('n0').gliss;
  check('çizgi iki başın arasında', !!g && g.x1 > 14 && g.x2 < 17 && g.y1 > g.y2, true);
  check('son notada çizgi yok', lay.geoms.get('n3').gliss, undefined);
  const svg = renderSheet(d, 60).svg;
  check('glissando dalgalı, portamento düz çizilir', [/<path d="M[^"]+" fill="none" stroke="currentColor" stroke-width="0.11"\/>/.test(svg), svg.includes('stroke-width="0.12"/>')], [true, true]);
  const xml = toMusicXML(d);
  check('MusicXML glissando', [xml.includes('<glissando type="start" line-type="wavy" number="1"/>'), xml.includes('<glissando type="stop" line-type="wavy" number="1"/>')], [true, true]);
  check('MusicXML portamento (slide)', [xml.includes('<slide type="start" line-type="solid" number="1"/>'), xml.includes('<slide type="stop" line-type="solid" number="1"/>')], [true, true]);
  check('geri okuma', notesOf(reimport(d)).map(n => n.gliss || null), ['gliss', null, 'port', null]);
  const old = migrate(JSON.parse(JSON.stringify(doc([{ ps: [4] }]))));
  check('eski belge glissandosuz', 'gliss' in old.symbols[0], false);
}

// --- arpej ---
{
  const d = doc([{ ps: [6, 2, 4], f: { arp: true } }, { ps: [2, 4] }]);
  const ps = pitchesOf(d);
  check('arpej alttan üste', ps[0].slice().sort((a, b) => a.midi - b.midi).map(p => p.arpIdx), [0, 1, 2]);
  check('arpejsiz akor birlikte', ps[1].map(p => p.arpIdx), [undefined, undefined]);
  const lay = layoutStaff(d, 0), g = lay.geoms.get('n0');
  check('çizgi akorun solunda, boyunca', !!g.arp && g.arp.x < 14 - 0.6 && g.arp.y1 < g.top && g.arp.y2 > g.bot && g.box.minX < g.arp.x, true);
  check('tek seste çizgi yok', layoutStaff(doc([{ ps: [4], f: { arp: true } }]), 0).geoms.get('n0').arp, undefined);
  const xml = toMusicXML(d);
  check('MusicXML her seste arpeggiate', (xml.match(/<arpeggiate\/>/g) || []).length, 3);
  check('geri okuma', notesOf(reimport(d)).map(n => !!n.arp), [true, false]);
}

// --- 8va / 8vb / 15ma ---
{
  const ot = (x, endX, shift) => ({ id: 'o' + shift, type: 'ottava', staff: 0, x, endX, shift });
  const base = doc([{ ps: [4] }, { ps: [4] }, { ps: [4] }, { ps: [4] }]);
  const m0 = pitchesOf(base).map(p => p[0].midi);
  const d = doc([{ ps: [4] }, { ps: [4] }, { ps: [4] }, { ps: [4] }], [ot(16.5, 21, 1)]);
  check('8va yalnız kapsadığı notalar', pitchesOf(d).map((p, i) => p[0].midi - m0[i]), [0, 12, 12, 0]);
  check('8vb ve 15ma', [pitchesOf(doc([{ ps: [4] }], [ot(13.5, 18, -1)]))[0][0].midi - m0[0], pitchesOf(doc([{ ps: [4] }], [ot(13.5, 18, 2)]))[0][0].midi - m0[0]], [-12, 24]);
  check('yazılı perde değişmez', d.symbols[1].heads[0].p, 4);
  const lay = layoutStaff(d, 0), g = lay.geoms.get('o1');
  check('8va portenin üstünde', !!g && g.type === 'ottava' && g.box.maxY < 0 && g.x2 === 21, true);
  check('8vb portenin altında', layoutStaff(doc([{ ps: [4] }], [ot(13.5, 18, -1)]), 0).geoms.get('o-1').box.minY > 4, true);
  const svg = renderSheet(d, 60).svg;
  check('8va yazısı ve kesik çizgi', svg.includes('>8va</text>') && svg.includes('stroke-dasharray'), true);
  const xml = toMusicXML(d);
  check('MusicXML octave-shift', [xml.includes('<octave-shift type="down" size="8" number="1"/>'), xml.includes('<octave-shift type="stop" size="8" number="1"/>')], [true, true]);
  check('bitiş son notanın ardında', xml.slice(0, xml.indexOf('type="stop" size="8"')).split('<note>').length - 1, 3);
  const back = reimport(d), o = back.symbols.find(s => s.type === 'ottava');
  const bn = notesOf(back);
  check('geri okuma: kapsam aynı notalar', bn.map(n => n.x >= o.x - 0.3 && n.x <= o.endX + 0.3), [false, true, true, false]);
  check('geri okuma: tür', o.shift, 1);
  check('geri okumada çalma aynı', pitchesOf(back).map(p => p[0].midi), pitchesOf(d).map(p => p[0].midi));
  const x15 = toMusicXML(doc([{ ps: [4] }], [ot(13.5, 18, 2)])), x8b = toMusicXML(doc([{ ps: [4] }], [ot(13.5, 18, -1)]));
  check('15ma ve 8vb MusicXML', [x15.includes('type="down" size="15"'), x8b.includes('type="up" size="8"')], [true, true]);
  check('15ma geri okuma', reimport(doc([{ ps: [4] }], [ot(13.5, 18, 2)])).symbols.find(s => s.type === 'ottava').shift, 2);
}

// --- ölçü tekrarı ---
{
  const bar = (id, x) => ({ id, type: 'bar', staff: 0, x, kind: 'single' });
  const ts = { id: 'ts', type: 'timesig', staff: 0, x: 1, num: 2, den: 4 };
  const d = doc([{ ps: [2] }, { ps: [4], dur: '8' }, { ps: [5], dur: '8' }], [ts, bar('b1', 22), { id: 'r1', type: 'mrepeat', staff: 0, x: 25 }, bar('b2', 28), { id: 'r2', type: 'mrepeat', staff: 0, x: 31 }, bar('b3', 34)]);
  const ev = buildEvents(d).filter(e => e.kind === 'note');
  check('iki tekrar: notalar üç kez çalar', ev.map(e => e.pitches[0].midi), [0, 1, 2, 0, 1, 2, 0, 1, 2].map(i => ev[i].pitches[0].midi));
  check('zamanlar ardışık', ev.map(e => e.time), [0, 1, 1.5, 2, 3, 3.5, 4, 5, 5.5]);
  check('çalan sembol tekrar işareti', ev.slice(3).map(e => e.syms[0].id), ['r1', 'r1', 'r1', 'r2', 'r2', 'r2']);
  check('ölçü denetimi tekrar ölçüsünü tam sayar', checkMeasures(d).filter(m => m.closed).map(m => m.beats), [2, 2, 2]);
  check('çizilir', renderSheet(d, 60).svg.includes('<polygon points="24,3'), true);
  const xml = toMusicXML(d);
  check('MusicXML measure-repeat', [xml.includes('<measure-repeat type="start">1</measure-repeat>'), xml.includes('<rest measure="yes"/><duration>'), (xml.match(/<measure-repeat type="start">/g) || []).length], [true, true, 1]);
  const back = reimport(d);
  check('geri okuma: iki tekrar, üç nota', [back.symbols.filter(s => s.type === 'mrepeat').length, notesOf(back).length], [2, 3]);
  check('geri okumada çalma aynı', buildEvents(back).filter(e => e.kind === 'note').map(e => e.pitches[0].midi), ev.map(e => e.pitches[0].midi));
  // palet: boş ölçüye, ilk ölçüye değil, dolu ölçüye değil
  const item = PALETTE_TABS.find(t => t.id === 'more').items.find(i => i.kind === 'mrepeat');
  const e = doc([{ ps: [2] }, { ps: [4] }], [bar('b1', 20), bar('b2', 30)]);
  let n = 100; const nid = () => 's' + n++;
  check('ilk ölçüye konmaz', applyMark(e, item, { staff: 0, x: 15, start: 10 }, nid).ok, false);
  const r = applyMark(e, item, { staff: 0, x: 23, start: 10 }, nid);
  check('boş ölçünün ortasına', [r.ok, e.symbols.at(-1).type, e.symbols.at(-1).x], [true, 'mrepeat', 25]);
  check('dolu ölçüye konmaz', applyMark(e, item, { staff: 0, x: 26, start: 10 }, nid).msg, 'Ölçü tekrarını boş bir ölçüye koyun');
}

// --- prova işareti ---
{
  const item = PALETTE_TABS.find(t => t.id === 'part').items.find(i => i.kind === 'reh');
  const d = doc([{ ps: [2] }, { ps: [4] }, { ps: [5] }]);
  let n = 100; const nid = () => 's' + n++;
  applyMark(d, item, { staff: 0, x: 20 }, nid);
  applyMark(d, item, { staff: 0, x: 14 }, nid);
  const rehs = () => d.symbols.filter(s => s.reh).sort((a, b) => a.x - b.x).map(s => s.text);
  check('sırayla harflenir (araya giren yeniden adlanır)', rehs(), ['A', 'B']);
  check('kutulu, kalın, üstte', [d.symbols.at(-1).box, d.symbols.at(-1).bold, d.symbols.at(-1).place], [true, true, 'above']);
  d.symbols.find(s => s.reh && s.x === 20).text = 'Meyan 1';
  applyMark(d, item, { staff: 0, x: 17 }, nid);
  check('elle verilen ad korunur', rehs(), ['A', 'B', 'Meyan 1']);
  const many = { symbols: Array.from({ length: 28 }, (_, i) => ({ id: 'r' + i, type: 'text', staff: 0, x: i, text: 'A', reh: true })) };
  relabelRehearsals(many);
  check('Z’den sonra AA', many.symbols.slice(24).map(s => s.text), ['Y', 'Z', 'AA', 'BB']);
  const xml = toMusicXML(d);
  check('MusicXML rehearsal', [xml.includes('<rehearsal enclosure="square">A</rehearsal>'), xml.includes('<rehearsal enclosure="square">Meyan 1</rehearsal>')], [true, true]);
  check('geri okuma', reimport(d).symbols.filter(s => s.reh).map(s => [s.text, s.box, s.bold]), [['A', true, true], ['B', true, true], ['Meyan 1', true, true]]);
}

// --- yay işaretleri ---
{
  const d = doc([{ ps: [4], f: { artic: ['downbow'] } }, { ps: [4], f: { artic: ['staccato', 'fermata', 'upbow'] } }]);
  const lay = layoutStaff(d, 0);
  const m0 = articMarks(lay.geoms.get('n0')), m1 = articMarks(lay.geoms.get('n1'));
  check('aşağı yay üstte, portenin dışında', [m0[0].kind, m0[0].above, m0[0].y < 0], ['downbow', true, true]);
  const bow = m1.find(m => m.kind === 'upbow'), fer = m1.find(m => m.kind === 'fermata');
  check('fermata yay işaretinin üstünde', fer.y <= bow.y1, true);
  const xml = toMusicXML(d);
  check('MusicXML technical', [xml.includes('<technical><down-bow/></technical>'), xml.includes('<technical><up-bow/></technical>'), xml.includes('<articulations><staccato/></articulations>')], [true, true, true]);
  check('geri okuma', notesOf(reimport(d)).map(n => n.artic), [['downbow'], ['staccato', 'fermata', 'upbow']]);
  check('paletin Artikülasyon sekmesinde', PALETTE_TABS.find(t => t.id === 'artic').items.map(i => i.artic).slice(4, 6), ['downbow', 'upbow']);
}

// --- pedal ---
{
  const ped = { id: 'p1', type: 'pedal', staff: 0, x: 13.5, endX: 21 };
  const d = doc([{ ps: [2] }, { ps: [4], dur: '8' }, { ps: [6] }, { ps: [5] }], [ped]);
  const ps = pitchesOf(d);
  check('pedal altındaki sesler pedalın sonuna kadar uzar', ps.map(p => p[0].soundBeats), [2.5, 1.5, 1, undefined]);
  check('pedalsız eser değişmez', pitchesOf(doc([{ ps: [2] }])).map(p => p[0].soundBeats), [undefined]);
  const lay = layoutStaff(d, 0), g = lay.geoms.get('p1');
  check('portenin altında', !!g && g.type === 'pedal' && g.box.minY > 4, true);
  check('Ped. yazısı', renderSheet(d, 60).svg.includes('>Ped.</text>'), true);
  const xml = toMusicXML(d);
  check('MusicXML pedal', [xml.includes('<pedal type="start" line="yes" sign="yes"/>'), xml.includes('<pedal type="stop" line="yes" sign="no"/>')], [true, true]);
  check('bitiş üçüncü notanın ardında', xml.slice(0, xml.indexOf('<pedal type="stop"')).split('<note>').length - 1, 3);
  const back = reimport(d);
  check('geri okumada çalma aynı', pitchesOf(back).map(p => p[0].soundBeats), [2.5, 1.5, 1, undefined]);
  check('paletin Diğer sekmesinde', PALETTE_TABS.find(t => t.id === 'more').items.some(i => i.type === 'pedal'), true);
}

// --- yazdırma ---
{
  const bar = (id, x) => ({ id, type: 'bar', staff: 0, x, kind: 'single' });
  const d = doc([{ ps: [2] }, { ps: [4] }, { ps: [5] }], [bar('b1', 22), { id: 'r1', type: 'mrepeat', staff: 0, x: 25 }, bar('b2', 28),
    { id: 'o1', type: 'ottava', staff: 0, x: 13.5, endX: 17.5, shift: 1 }, { id: 'p1', type: 'pedal', staff: 0, x: 13.5, endX: 20.5 }]);
  const pd = buildPrintDoc(d);
  const by = t => pd.symbols.find(s => s.type === t);
  const ns = pd.symbols.filter(s => s.type === 'note').sort((a, b) => a.x - b.x);
  const bs = pd.symbols.filter(s => s.type === 'bar').sort((a, b) => a.x - b.x);
  check('yazdırmada ölçü tekrarı iki çizginin arasında, yer kaplar', by('mrepeat').x > bs[0].x + 1.5 && by('mrepeat').x < bs[1].x - 1.5, true);
  check('yazdırmada 8va ikinci notada biter', by('ottava').x < ns[0].x && by('ottava').endX >= ns[1].x && by('ottava').endX < ns[2].x, true);
  check('yazdırmada pedal üçüncü notaya uzanır', by('pedal').endX >= ns[2].x, true);
}

console.log(`Yeni işaretler: ${pass} geçti, ${fail} kaldı`);
if (fail) process.exit(1);
