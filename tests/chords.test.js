// Akor sembolleri: çözümleme, görünüm, çalma, MusicXML ve MuseScore aktarımı.
import { parseChord, chordDisplay, chordMidis, isChordText, chordTextFrom, harmonyXml } from '../js/chords.js';
import { newDoc, buildEvents } from '../js/model.js';
import { performNotes } from '../js/perform.js';
import { toMusicXML } from '../js/musicxml.js';
import { importMusicXML } from '../js/importxml.js';
import { importMuseScore } from '../js/importmscx.js';
import { renderSheet, textLook } from '../js/render.js';
import { buildPrintDoc } from '../js/print.js';
import { PALETTE_TABS, applyMark } from '../js/palette.js';

let pass = 0, fail = 0;
const check = (n, g, w) => { if (JSON.stringify(g) === JSON.stringify(w)) pass++; else { fail++; console.log(`✗ ${n}\n   beklenen: ${JSON.stringify(w)}\n   gelen:    ${JSON.stringify(g)}`); } };
const r3 = v => Math.round(v * 1000) / 1000;

// --- çözümleme ---
const K = t => { const c = parseChord(t); return c && c.kind; };
check('türler', ['C', 'Am', 'A-', 'F#m7b5', 'Bbmaj7', 'G7', 'Cdim', 'C°7', 'Eaug', 'D7sus4', 'Esus4', 'C6', 'Am6', 'G9', 'C5', 'Cadd9', 'Cmaj9', 'Gm(maj7)', 'N.C.'].map(K),
  ['major', 'minor', 'minor', 'half-diminished', 'major-seventh', 'dominant', 'diminished', 'diminished-seventh', 'augmented', 'dominant', 'suspended-fourth', 'major-sixth', 'minor-sixth', 'dominant-ninth', 'power', 'major', 'major-ninth', 'major-minor', 'none']);
check('akor olmayan yazılar', ['Fin', 'Son', 'Coda', 'Meyan', 'Zemin', 'Ağır', 'D.C.', 'cresc.', 'H', 'Cx', ''].map(isChordText), Array(11).fill(false));
check('bas sesi', parseChord('Bb/D').bass, { step: 'D', alter: 0 });
check('değişiklikler', parseChord('C7#9b13').alts, ['#9', 'b13']);
check('değişik beşli', parseChord('C7b5').iv, [0, 4, 6, 10]);
check('görünüm', ['F#m7b5', 'Bb/D', 'C7#11', 'Ebmaj7', 'nc'].map(chordDisplay), ['F♯m7b5', 'B♭/D', 'C7♯11', 'E♭maj7', 'N.C.']);
check('sesler: C', chordMidis(parseChord('C')), [36, 60, 64, 67]);
check('sesler: Am7', chordMidis(parseChord('Am7')), [45, 57, 60, 64, 67]);
check('sesler: G/B basta si', chordMidis(parseChord('G/B'))[0], 47);
check('göçürme kayması', chordMidis(parseChord('C'), -2), [46, 58, 62, 65]);
check('N.C. sessiz', chordMidis(parseChord('N.C.')), []);

// --- MusicXML <harmony> gidiş-dönüş (kind/degree/bass) ---
for (const t of ['C', 'Am7', 'F#m7b5', 'Bb/D', 'G7sus4', 'Ebmaj7', 'Cdim7', 'D7b9', 'Cadd9', 'E7#9', 'N.C.']) {
  const x = harmonyXml(t);
  const m = (re, s = x) => { const r = s.match(re); return r ? r[1] : null; };
  const degrees = [...x.matchAll(/<degree><degree-value>(\d+)<\/degree-value><degree-alter>(-?\d+)<\/degree-alter><degree-type>(\w+)<\/degree-type><\/degree>/g)].map(d => ({ value: +d[1], alter: +d[2], type: d[3] }));
  const back = chordTextFrom({ step: m(/<root-step>(\w)/), alter: +(m(/<root-alter>(-?\d)/) || 0), kind: m(/>([\w-]+)<\/kind>/), kindText: m(/<kind text="([^"]*)"/),
    bassStep: m(/<bass-step>(\w)/), bassAlter: +(m(/<bass-alter>(-?\d)/) || 0), degrees });
  check(`harmony ${t}`, chordDisplay(back), chordDisplay(t));
}
check('başka programın kind yazısız akoru', chordTextFrom({ step: 'D', alter: 0, kind: 'minor-seventh', kindText: null, degrees: [] }), 'Dm7');

// --- belge: akor yazısı çizilir, çalınır, aktarılır ---
function doc() {
  const d = newDoc();
  d.system = 'west'; d.layout = 'scroll'; d.staves = [{ clef: 'treble' }]; d.tempo = 60;
  [14, 17, 20, 23].forEach((x, i) => d.symbols.push({ id: 'n' + i, type: 'note', staff: 0, x, dur: 'q', dots: 0, heads: [{ p: 4, acc: null }] }));
  d.symbols.push({ id: 'h1', type: 'text', staff: 0, x: 14, text: 'C', place: 'above', chord: true });
  d.symbols.push({ id: 'h2', type: 'text', staff: 0, x: 20.2, text: 'F#m7b5', place: 'above', chord: true });
  return d;
}
{
  const d = doc();
  const ev = buildEvents(d).filter(e => e.kind === 'note');
  check('akorlar olaylara bağlanır', ev.map(e => e.harm || null), ['C', null, 'F#m7b5', null]);
  const plain = performNotes(buildEvents(d), 60).notes;
  check('chords kapalıyken çalınmaz', plain.some(n => n.harm), false);
  const notes = performNotes(buildEvents(d), 60, 0, { chords: true }).notes.filter(n => n.harm);
  check('C iki vuruş, F#m7b5 sona kadar', notes.map(n => [n.midi, r3(n.start), r3(n.dur)]).slice(0, 2), [[36, 0, 1.94], [60, 0, 1.94]]);
  check('ikinci akor', notes.filter(n => n.start > 1).map(n => n.midi), [42, 54, 57, 60, 64]);
  check('piyanoyla, ezgiden hafif', notes.every(n => n.timbre === 'piano' && n.vel < 0.5), true);
  const mid = performNotes(buildEvents(d), 60, 1, { chords: true }).notes.filter(n => n.harm);
  check('ortadan başlayınca süren akor duyulur', mid.filter(n => n.start === 0).length, 4);
  const look = textLook(d.symbols.find(s => s.id === 'h2'));
  check('akor görünümü', [look.cls.includes('chordsym'), look.shown], [true, 'F♯m7b5']);
  const svg = renderSheet(d, 60).svg;
  check('çizilir', svg.includes('F♯m7b5') && svg.includes('chordsym'), true);
  const ps = renderSheet(buildPrintDoc(d), 120).svg;
  check('baskıda da', ps.includes('F♯m7b5'), true);
  const xml = toMusicXML(d);
  check('MusicXML harmony', [xml.includes('<root-step>F</root-step><root-alter>1</root-alter>'), xml.includes('half-diminished'), xml.includes('<words>C</words>')], [true, true, false]);
  const back = importMusicXML(xml).doc;
  const ch = back.symbols.filter(s => s.type === 'text' && s.chord).sort((a, b) => a.x - b.x);
  check('MusicXML geri okuma', ch.map(s => s.text), ['C', 'F#m7b5']);
  const notesB = back.symbols.filter(s => s.type === 'note').sort((a, b) => a.x - b.x);
  check('doğru notanın üstünde', ch.map(s => notesB.findIndex(n => Math.abs(n.x - s.x) < 0.5)), [0, 2]);
}
// --- akor olarak işaretlenmemiş yazı akor sayılmaz ---
{
  const d = doc();
  d.symbols.find(s => s.id === 'h1').chord = undefined;
  check('işaretsiz "C" yazısı çalınmaz', buildEvents(d).some(e => e.harm === 'C'), false);
}
// --- palet ---
{
  const tab = PALETTE_TABS.find(t => t.id === 'chord');
  check('Akor sekmesi', !!tab && tab.items.every(i => i.chord && isChordText(i.text)), true);
  const d = doc();
  const r = applyMark(d, tab.items.find(i => i.text === 'G7'), { staff: 0, x: 23 }, () => 'new');
  check('paletten konan akor', [r.ok, d.symbols.find(s => s.id === 'new').chord], [true, true]);
}
// --- MuseScore Harmony ---
{
  const m = `<?xml version="1.0" encoding="UTF-8"?>
<museScore version="4.60"><Score><Division>480</Division><Part id="1"><trackName>Gitar</trackName></Part>
<Staff id="1"><Measure><voice>
  <TimeSig><sigN>2</sigN><sigD>4</sigD></TimeSig>
  <Harmony><root>17</root><name>m7</name></Harmony>
  <Chord><durationType>quarter</durationType><Note><pitch>69</pitch><tpc>17</tpc></Note></Chord>
  <Harmony><harmonyInfo><name></name><root>12</root><base>16</base></harmonyInfo></Harmony>
  <Chord><durationType>quarter</durationType><Note><pitch>67</pitch><tpc>15</tpc></Note></Chord>
</voice></Measure></Staff></Score></museScore>`;
  const r = await importMuseScore('h.mscx', m, 60);
  const ch = (r.doc || r).symbols.filter(s => s.type === 'text' && s.chord).sort((a, b) => a.x - b.x).map(s => s.text);
  check('MuseScore akorları', ch, ['Am7', 'Bb/D']);
}

console.log(`Akor sembolleri: ${pass} geçti, ${fail} kaldı`);
if (fail) process.exit(1);
