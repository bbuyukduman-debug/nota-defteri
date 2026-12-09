// Paletten konan yeni işaretler: glissando/portamento, arpej, 8va, ölçü tekrarı, prova ve yay işaretleri, pedal.
// Her biri için çizim, çalma ve MusicXML gidiş-dönüşü.
import { newDoc, migrate, buildEvents } from '../js/model.js';
import { toMusicXML } from '../js/musicxml.js';
import { importMusicXML } from '../js/importxml.js';
import { layoutStaff, renderSheet } from '../js/render.js';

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

console.log(`Yeni işaretler: ${pass} geçti, ${fail} kaldı`);
if (fail) process.exit(1);
