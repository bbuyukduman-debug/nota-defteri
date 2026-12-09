// MuseScore (.mscx) içe aktarma testi — küçük örnek dosya (MuseScore 4.6 yapısında).
import { mscxToMusicXML, importMuseScore } from '../js/importmscx.js';
import { buildEvents, expandRepeats } from '../js/model.js';
let pass = 0, fail = 0;
const check = (n, g, w) => { if (JSON.stringify(g) === JSON.stringify(w)) pass++; else { fail++; console.log(`✗ ${n}\n   beklenen: ${JSON.stringify(w)}\n   gelen:    ${JSON.stringify(g)}`); } };

const note = (pitch, tpc, extra = '') => `<Note><eid>x</eid><pitch>${pitch}</pitch><tpc>${tpc}</tpc>${extra}</Note>`;
const chord = (dur, notes, extra = '') => `<Chord><eid>x</eid>${extra}<durationType>${dur}</durationType>${notes}</Chord>`;
const lyr = (t, syl) => `<Lyrics><eid>x</eid>${syl ? `<syllabic>${syl}</syllabic>` : ''}<text><font face="Times New Roman"/>${t}</text></Lyrics>`;
const mscx = `<?xml version="1.0" encoding="UTF-8"?>
<museScore version="4.60"><programVersion>4.6.5</programVersion><Score><Division>480</Division>
<metaTag name="workTitle">RAST ŞARKI</metaTag><metaTag name="subtitle">Deneme</metaTag>
<Part id="1"><trackName>Piano</trackName></Part><Part id="2"><trackName>Bendir</trackName></Part>
<Staff id="1">
 <VBox><Text><style>title</style><text><font face="Times New Roman"/>RAST ŞARKI</text></Text></VBox>
 <Measure><startRepeat/><voice>
  <KeySig><concertKey>0</concertKey><custom>1</custom>
   <CustDef><sym>accidentalQuarterToneFlatStein</sym><def degree="6" xAlt="0" octAlt="0"/></CustDef>
   <CustDef><sym>accidentalSharp</sym><def degree="3" xAlt="0" octAlt="0"/></CustDef></KeySig>
  <TimeSig><sigN>3</sigN><sigD>4</sigD></TimeSig>
  <Tempo><tempo>1.5</tempo></Tempo>
  ${chord('quarter', note(67, 15), lyr('Yi', 'begin') + '<Spanner type="Slur"><Slur/><next><location><fractions>1/4</fractions></location></next></Spanner>')}
  ${chord('quarter', note(69, 17), lyr('ne', 'end') + '<Lyrics><no>1</no><text>yâr</text></Lyrics><Spanner type="Slur"><prev><location><fractions>-1/4</fractions></location></prev></Spanner>')}
  ${chord('quarter', note(71, 19, '<Spanner type="Tie"><Tie/><next><location><fractions>1/4</fractions></location></next></Spanner>'), lyr('bir'))}
 </voice></Measure>
 <Measure><voice>
  ${chord('half', note(71, 19, '<Spanner type="Tie"><prev><location><fractions>-1/4</fractions></location></prev></Spanner>'))}
  ${chord('eighth', note(74, 16), '<acciaccatura/>')}
  ${chord('quarter', note(72, 14) + note(76, 18))}
 </voice></Measure>
 <Measure><voice>
  <Spanner type="Volta"><Volta><beginText>1.</beginText><endings>1</endings></Volta><next><location><measures>1</measures></location></next></Spanner>
  <Tuplet><normalNotes>2</normalNotes><actualNotes>3</actualNotes><baseNote>eighth</baseNote></Tuplet>
  ${chord('eighth', note(71, 19, '<Accidental><subtype>accidentalBakiyeFlat</subtype></Accidental>'))}
  ${chord('eighth', note(69, 17))}
  ${chord('eighth', note(67, 15))}
  <endTuplet/>
  <Rest><durationType>half</durationType></Rest>
 </voice></Measure>
 <Measure><endRepeat>2</endRepeat><voice>
  <Rest><durationType>measure</durationType><duration>3/4</duration></Rest>
 </voice></Measure>
 <Measure><voice>
  <Spanner type="Volta"><Volta><beginText>2.</beginText><endings>2</endings></Volta><next><location><measures>1</measures></location></next></Spanner>
  ${chord('half', note(67, 15), '<dots>1</dots>')}
 </voice></Measure>
</Staff>
<Staff id="2"><Measure><voice><Rest><durationType>measure</durationType><duration>3/4</duration></Rest></voice></Measure></Staff>
</Score></museScore>`;

const conv = mscxToMusicXML(mscx);
check('AEU algılandı', conv.aeu, true);
check('uyarı: Bendir atlandı', conv.warnings.some(w => w.includes('Bendir')), true);
const { doc, warnings } = await importMuseScore('ornek.mscx', mscx, 60);
const notes = doc.symbols.filter(s => s.type === 'note').sort((a, b) => a.staff - b.staff || a.x - b.x);
check('başlık / alt başlık / tempo / sistem', [doc.title, doc.subtitle, doc.tempo, doc.system], ['RAST ŞARKI', 'Deneme', 90, 'aeu']);
check('donanım (si koma bemolü, fa diyez)', doc.symbols.find(s => s.type === 'keysig').accs.map(a => a.acc).sort(), ['b1', 'sharp']);
check('ölçü', doc.symbols.filter(s => s.type === 'timesig').map(s => s.num + '/' + s.den), ['3/4']);
check('notalar', notes.map(n => n.dur + '.'.repeat(n.dots) + ':' + n.heads.map(h => h.p + (h.acc ? '/' + h.acc : '')).join('+')),
  ['q:2', 'q:3', 'q:4', 'h:4', 'q:5+7', '8:4/b4', '8:3', '8:2', 'h.:2']);
check('çarpma', notes[4].graces && notes[4].graces.map(g => g.p), [6]);
check('bağ', notes[2].tie, true);
check('legato', doc.symbols.filter(s => s.type === 'slur').length, 1);
check('üçleme', notes.slice(5, 8).every(n => n.tuplet && n.tuplet === notes[5].tuplet), true);
check('güfte', notes.slice(0, 3).map(n => n.lyric && n.lyric.text + (n.lyric.hyphen ? '-' : '')), ['Yi-', 'ne', 'bir']);
check('güfte 2. kıta (<no>1</no>)', notes.slice(0, 3).map(n => n.verses ? n.verses[2].text : null), [null, 'yâr', null]);
check('tekrar ve sonlar', [doc.symbols.filter(s => s.type === 'bar').map(b => b.kind).filter(k => k.startsWith('rep')), doc.symbols.filter(s => s.type === 'volta').map(v => v.n)], [['repStart', 'repEnd'], [1, 2]]);
const played = expandRepeats(doc).filter(e => e.kind === 'note').map(e => e.syms[0].id);
check('çalınış sırası (tekrar + 1./2. son)', played.length, 5 + 3 + 5 + 1);
const ev = buildEvents(doc).filter(e => e.kind === 'note');
check('si koma bemolü donanımdan', ev[2].pitches[0].acc, 'b1');
check('uyarılar', warnings.length >= 1, true);
// 5'leme (5 onaltılık 4'ün süresinde)
{
  const m5 = mscx.replace('<Tuplet><normalNotes>2</normalNotes><actualNotes>3</actualNotes><baseNote>eighth</baseNote></Tuplet>', '<Tuplet><normalNotes>4</normalNotes><actualNotes>5</actualNotes><baseNote>16th</baseNote></Tuplet>')
    .replace(/(<Tuplet>[\s\S]*?<\/Tuplet>)([\s\S]*?)(<endTuplet\/>)/, (_, t) => t + Array.from({ length: 5 }, () => chord('16th', note(69, 17))).join('') + '<endTuplet/>');
  const r5 = await importMuseScore('bes.mscx', m5, 60);
  const t5 = r5.doc.symbols.filter(s => s.tuplet);
  check("MuseScore 5'leme", [t5.length, t5.every(s => s.tupletN === 5 && s.tuplet === t5[0].tuplet)], [5, true]);
}
// --- nüans, sahne yazısı, ifade, tempo, çatal ---
{
  const m2 = `<?xml version="1.0" encoding="UTF-8"?>
<museScore version="4.60"><Score><Division>480</Division><Part id="1"><trackName>Ney</trackName></Part>
<Staff id="1">
 <Measure><voice>
  <TimeSig><sigN>4</sigN><sigD>4</sigD></TimeSig>
  <Tempo><tempo>1.5</tempo><text><sym>metNoteQuarterUp</sym> = 90</text></Tempo>
  <Dynamic><subtype>p</subtype></Dynamic>
  <StaffText><text><b>Zemin</b></text></StaffText>
  <Spanner type="HairPin"><HairPin><subtype>0</subtype></HairPin><next><location><fractions>1/2</fractions></location></next></Spanner>
  ${chord('quarter', note(67, 15))}
  ${chord('quarter', note(69, 17))}
  <Spanner type="HairPin"><prev><location><fractions>-1/2</fractions></location></prev></Spanner>
  <Dynamic><subtype>f</subtype></Dynamic>
  ${chord('quarter', note(71, 19))}
  <Tempo><tempo>2</tempo><text>Yürük <sym>metNoteQuarterUp</sym> = 120</text></Tempo>
  <Expression><text>espressivo</text></Expression>
  ${chord('quarter', note(72, 14))}
 </voice></Measure>
</Staff></Score></museScore>`;
  const r2 = await importMuseScore('d.mscx', m2, 60);
  const doc2 = r2.doc || r2;
  const T = doc2.symbols.filter(s => s.type === 'text').map(s => `${s.place}:${s.text}`).sort();
  check('MuseScore yazıları', T, ['above:Yürük ♩ = 120', 'above:Zemin', 'below:espressivo', 'below:f', 'below:p'].sort());
  check('MuseScore çatalı', doc2.symbols.filter(s => s.type === 'hairpin').map(s => s.kind), ['cresc']);
  check('MuseScore temposu', doc2.tempo, 90);
  check('MuseScore tempo yazısı', buildEvents(doc2).filter(e => e.kind === 'note')[3].tempo, 120);
}
console.log(`\nMuseScore: ${pass} geçti, ${fail} kaldı`);
process.exit(fail ? 1 : 0);
