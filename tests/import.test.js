// MusicXML içe aktarma: kendi çıktımızla gidiş-dönüş ve dış (MuseScore tarzı) dosya.
import { importMusicXML, parseXML } from '../js/importxml.js';
import { toMusicXML } from '../js/musicxml.js';
import { buildEvents, expandRepeats, newDoc } from '../js/model.js';
import { addPart } from '../js/parts.js';
import { guessInstrument } from '../js/importxml.js';
let pass = 0, fail = 0;
const check = (n, g, w) => { if (JSON.stringify(g) === JSON.stringify(w)) pass++; else { fail++; console.log(`✗ ${n}\n   beklenen: ${JSON.stringify(w)}\n   gelen:    ${JSON.stringify(g)}`); } };

// --- gidiş-dönüş: AEU eser ---
const d = newDoc(); d.title = 'Deneme Şarkı'; d.tempo = 72;
const S = d.symbols;
S.push({ id: 'k', type: 'keysig', staff: 0, x: 3.8, accs: [{ p: 4, acc: 'b1' }, { p: 8, acc: 'sharp' }] });
S.push({ id: 't', type: 'timesig', staff: 0, x: 1, num: 9, den: 8 });
let x = 12;
const q = (id, p, dur, extra = {}) => { const s = { id, type: 'note', staff: 0, x, heads: [{ p, acc: null }], dur, dots: 0, ...extra }; x += 2.6; S.push(s); return s; };
S.push({ id: 'rs', type: 'bar', staff: 0, x: 11, kind: 'repStart' });
q('a', 3, '8', { beam: 'B1', lyric: { text: 'Gön', hyphen: true }, verses: { 2: { text: 'Ey', hyphen: false } } });
q('b', 4, '8', { beam: 'B1', lyric: { text: 'lüm', hyphen: false }, verses: { 2: { cont: true } } });
q('c', 5, 'q', { heads: [{ p: 5, acc: 'd1' }], tie: true, lyric: { text: 'şen' }, verses: { 3: { text: 'üç' } } });
q('c2', 5, 'q');
S.push({ id: 'b1', type: 'bar', staff: 0, x, kind: 'single' }); x += 1;
q('e', 2, '8', { tuplet: 'T', orn: 'mordent', graces: [{ p: 4, acc: null }] });
q('f', 3, '8', { tuplet: 'T' });
q('g', 4, '8', { tuplet: 'T', heads: [{ p: 4, acc: 'b4' }, { p: 6, acc: null }] });
q('h', 3, 'h', { dots: 1 });
S.push({ id: 'sl', type: 'slur', staff: 0, x: 0, from: 'e', to: 'h' });
S.push({ id: 're', type: 'bar', staff: 0, x, kind: 'repEnd' });
const xml = toMusicXML(d);
const { doc: r, warnings } = importMusicXML(xml, 60);
const notes = r.symbols.filter(s => s.type === 'note').sort((a, b) => a.staff - b.staff || a.x - b.x);
check('başlık / tempo / sistem', [r.title, r.tempo, r.system], ['Deneme Şarkı', 72, 'aeu']);
check('donanım', r.symbols.find(s => s.type === 'keysig').accs.map(a => a.acc).sort(), ['b1', 'sharp']);
check('ölçü', r.symbols.filter(s => s.type === 'timesig').map(s => `${s.num}/${s.den}`), ['9/8']);
check('notalar (perde)', notes.map(n => n.heads.map(h => h.p).join('+')), ['3', '4', '5', '5', '2', '3', '4+6', '3']);
check('süreler', notes.map(n => n.dur + '.'.repeat(n.dots)), ['8', '8', 'q', 'q', '8', '8', '8', 'h.']);
check('yazılı arızalar', notes.map(n => n.heads.map(h => h.acc || '-').join('+')), ['-', '-', 'd1', '-', '-', '-', 'b4+-', '-']);
check('bağ', notes.map(n => !!n.tie), [false, false, true, false, false, false, false, false]);
check('kiriş', !!notes[0].beam && notes[0].beam === notes[1].beam, true);
check('üçleme', notes.slice(4, 7).every(n => n.tuplet && n.tuplet === notes[4].tuplet), true);
check('çarpma ve mordan', [notes[4].graces && notes[4].graces.map(g => g.p), notes[4].orn], [[4], 'mordent']);
check('legato', r.symbols.filter(s => s.type === 'slur').length, 1);
check('güfte', notes.slice(0, 3).map(n => n.lyric && n.lyric.text + (n.lyric.hyphen ? '-' : '')), ['Gön-', 'lüm', 'şen']);
check('güfte kıtaları dışa', [(xml.match(/<lyric number="2">/g) || []).length, (xml.match(/<lyric number="3">/g) || []).length, xml.includes('<text>Ey</text><extend/>')], [1, 1, true]);
check('güfte kıtaları geri', notes.slice(0, 3).map(n => n.verses || null), [{ 2: { text: 'Ey', hyphen: false } }, { 2: { cont: true } }, { 3: { text: 'üç', hyphen: false } }]);
check('tekrar', r.symbols.filter(s => s.type === 'bar').map(b => b.kind).filter(k => k.startsWith('rep')), ['repStart', 'repEnd']);
const sounding = doc => buildEvents(doc).filter(e => e.kind === 'note').map(e => e.pitches.map(p => p.midi.toFixed(2)).join('+'));
check('çalınan perdeler aynı', sounding(r), sounding(d));
check('tekrar açılımı aynı', expandRepeats(r).filter(e => e.kind === 'note').length, expandRepeats(d).filter(e => e.kind === 'note').length);
check('uyarı yok', warnings, []);
{
  const narrow = importMusicXML(xml, 30).doc;
  check('dar satırda hiçbir sembol taşmıyor', narrow.symbols.filter(s => s.type !== 'keysig' && s.type !== 'slur').every(s => s.x < 30.5), true);
  check('dar satırda birden çok satır', narrow.staves.length > 2, true);
}

// --- dış dosya: iki bölüm, 2 ses, fifths, 1./2. son ---
const ext = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 4.0 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">
<score-partwise version="4.0"><movement-title>Dış &amp; Eser</movement-title>
<part-list><score-part id="P1"><part-name>Keman</part-name></score-part><score-part id="P2"><part-name>Ud</part-name></score-part></part-list>
<part id="P1">
 <measure number="1"><attributes><divisions>2</divisions><key><fifths>-1</fifths></key><time><beats>3</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes>
  <note><pitch><step>B</step><alter>-1</alter><octave>4</octave></pitch><duration>2</duration><voice>1</voice><type>quarter</type></note>
  <note><pitch><step>C</step><octave>5</octave></pitch><duration>2</duration><voice>1</voice><type>quarter</type></note>
  <backup><duration>4</duration></backup>
  <note><pitch><step>G</step><octave>3</octave></pitch><duration>4</duration><voice>2</voice><type>half</type></note>
  <note><rest/><duration>2</duration><voice>1</voice><type>quarter</type></note>
 </measure>
 <measure number="2"><barline location="left"><ending number="1" type="start"/></barline>
  <note><pitch><step>D</step><octave>5</octave></pitch><duration>6</duration><voice>1</voice><type>half</type><dot/></note>
  <barline location="right"><bar-style>light-heavy</bar-style><ending number="1" type="stop"/><repeat direction="backward"/></barline></measure>
 <measure number="3"><barline location="left"><ending number="2" type="start"/></barline>
  <note><pitch><step>F</step><octave>5</octave></pitch><duration>6</duration><voice>1</voice><type>half</type><dot/></note>
  <barline location="right"><ending number="2" type="discontinue"/></barline></measure>
</part>
<part id="P2"><measure number="1"><note><rest/><duration>6</duration></note></measure></part>
</score-partwise>`;
const e = importMusicXML(ext, 60);
check('dış: başlık, sistem', [e.doc.title, e.doc.system], ['Dış & Eser', 'west']);
check('dış: donanım (1 bemol)', e.doc.symbols.find(s => s.type === 'keysig').accs, [{ p: 4, acc: 'flat' }]);
check('dış: yalnız 1. ses', e.doc.symbols.filter(s => s.type === 'note').length, 4);
check('dış: 1./2. son', e.doc.symbols.filter(s => s.type === 'volta').map(v => v.n), [1, 2]);
check('dış: uyarılar (ikinci ses)', e.warnings.length, 1);
check('dış: iki bölüm iki parti olur', [e.doc.layout, e.doc.parts.map(p => [p.name, p.instr]), e.doc.staves.length], ['scroll', [['Keman', 'violin'], ['Ud', 'ud']], 2]);
check('dış: çalınış (tekrar + sonlar)', expandRepeats(e.doc).filter(v => v.kind === 'note').map(v => v.pitches[0].d), [34, 35, 36, 34, 35, 38]);
check('xml okuyucu: varlıklar', parseXML('<a b="x&amp;y">1 &lt; 2</a>').children[0].text, '1 < 2');
// n'leme gidiş-dönüş: 5'leme ve 6'lama MusicXML'de doğru oranla, geri okununca aynı
{
  const d = newDoc();
  d.symbols.push({ id: 'ts', type: 'timesig', staff: 0, x: 9, num: 2, den: 4 });
  let x = 12;
  for (let k = 0; k < 5; k++) { d.symbols.push({ id: 'f' + k, type: 'note', staff: 0, x, dur: '16', dots: 0, heads: [{ p: 4, acc: null }], tuplet: 'T5', tupletN: 5, beam: 'B5' }); x += 1.2; }
  for (let k = 0; k < 6; k++) { d.symbols.push({ id: 's' + k, type: 'note', staff: 0, x, dur: '16', dots: 0, heads: [{ p: 5, acc: null }], tuplet: 'T6', tupletN: 6, beam: 'B6' }); x += 1.2; }
  d.symbols.push({ id: 'bb', type: 'bar', staff: 0, x, kind: 'single' });
  const xml = toMusicXML(d);
  check("xml: 5'leme 5:4", /<actual-notes>5<\/actual-notes><normal-notes>4<\/normal-notes>/.test(xml), true);
  check("xml: 6'lama 6:4", /<actual-notes>6<\/actual-notes><normal-notes>4<\/normal-notes>/.test(xml), true);
  const back = importMusicXML(xml, 60).doc.symbols.filter(s => s.tuplet);
  const groups = [...new Set(back.map(s => s.tuplet))].map(t => back.filter(s => s.tuplet === t).map(s => s.tupletN || 3));
  check("geri okuma: 5'leme ve 6'lama", groups.map(g => g.length + 'x' + g[0]), ['5x5', '6x6']);
}
// --- sap yönü: yalnız elle çevrilen yazılır ve geri okunur ---
{
  const d = newDoc();
  d.symbols.push({ id: 'ts', type: 'timesig', staff: 0, x: 9, num: 2, den: 4 });
  d.symbols.push({ id: 'n1', type: 'note', staff: 0, x: 12, dur: 'q', dots: 0, heads: [{ p: 2, acc: null }], stem: 'down' });
  d.symbols.push({ id: 'n2', type: 'note', staff: 0, x: 14, dur: 'q', dots: 0, heads: [{ p: 2, acc: null }] });
  d.symbols.push({ id: 'bb', type: 'bar', staff: 0, x: 16, kind: 'single' });
  const xml = toMusicXML(d);
  check('xml: yalnız çevrilen notada <stem>', (xml.match(/<stem>/g) || []).length, 1);
  const back = importMusicXML(xml, 60).doc.symbols.filter(s => s.type === 'note').map(s => s.stem || null);
  check('geri okuma: sap yönü', back, ['down', null]);
  const parts = xml.split('</type>'); // ikinci notaya (kendiliğinden de yukarı) <stem>up</stem> ekle
  const withUp = parts.slice(0, 2).join('</type>') + '</type><stem>up</stem>' + parts.slice(2).join('</type>');
  const auto = importMusicXML(withUp, 60).doc;
  check('kendiliğinden yönle aynı <stem> saklanmaz', auto.symbols.filter(s => s.type === 'note' && s.stem === 'up').length, 0);
}
// --- yazılar, nüanslar, çatallar: gidiş-dönüş ---
{
  const t = newDoc('scroll'); t.system = 'west'; t.tempo = 80;
  t.symbols.push({ id: 'ts', type: 'timesig', staff: 0, x: 1, num: 4, den: 4 });
  for (let i = 0; i < 8; i++) t.symbols.push({ id: 'n' + i, type: 'note', staff: 0, x: 12 + i * 3, dur: 'q', dots: 0, heads: [{ p: 4, acc: null }] });
  t.symbols.push({ id: 'b0', type: 'bar', staff: 0, x: 23.5, kind: 'single' }, { id: 'b1', type: 'bar', staff: 0, x: 35.5, kind: 'final' });
  t.symbols.push({ id: 'y1', type: 'text', staff: 0, x: 12, place: 'above', text: 'Zemin', box: true });
  t.symbols.push({ id: 'y2', type: 'text', staff: 0, x: 24, place: 'above', text: '♩ = 120' });
  t.symbols.push({ id: 'y3', type: 'text', staff: 0, x: 12, place: 'below', text: 'p' });
  t.symbols.push({ id: 'y4', type: 'hairpin', staff: 0, x: 13, endX: 21, kind: 'cresc' });
  t.symbols.push({ id: 'y5', type: 'text', staff: 0, x: 21, place: 'below', text: 'f' });
  t.symbols.push({ id: 'y6', type: 'text', staff: 0, x: 30, place: 'above', text: 'rit.', italic: true });
  const x = toMusicXML(t);
  check('xml: nüans', /<dynamics><p\/><\/dynamics>/.test(x) && /<dynamics><f\/><\/dynamics>/.test(x), true);
  check('xml: metronom ve tempo', /<per-minute>120<\/per-minute><\/metronome><\/direction-type><sound tempo="120"\/>/.test(x), true);
  check('xml: kutulu yazı', /<words enclosure="rectangle">Zemin<\/words>/.test(x), true);
  check('xml: çatal başı ve sonu', /<wedge type="crescendo" number="1"\/>/.test(x) && /<wedge type="stop" number="1"\/>/.test(x), true);
  const back = importMusicXML(x).doc;
  const T = back.symbols.filter(s => s.type === 'text').map(s => `${s.place}:${s.text}${s.box ? '[]' : ''}${s.italic ? '/i' : ''}`).sort();
  check('geri: yazılar', T, ['above:rit./i', 'above:Zemin[]', 'above:♩ = 120', 'below:f', 'below:p'].sort());
  const hp = back.symbols.find(s => s.type === 'hairpin');
  const bn = back.symbols.filter(s => s.type === 'note');
  check('geri: çatal 2. notadan 4. notaya', hp && hp.kind === 'cresc' && Math.abs(hp.x - bn[0].x) < 0.01 && Math.abs(hp.endX - bn[3].x) < 0.01, true);
  check('geri: eserin temposu', back.tempo, 80);
  check('geri: tempo yazısı çalmayı değiştirir', buildEvents(back).filter(e => e.kind === 'note')[5].tempo, 120);
}
// --- çok partili: dışa aktarma (parti listesi, gruplar, göçürme, çok porteli parti) ve geri okuma ---
{
  const d = newDoc('scroll'); d.system = 'aeu'; d.title = 'Partisyon';
  d.parts[0] = { id: 'p1', instr: 'violin', name: 'Keman', abbr: 'Kmn.' };
  addPart(d, 'clarinet-bb'); addPart(d, 'piano'); addPart(d, 'viola'); addPart(d, 'tenor-voice');
  d.groups = [{ kind: 'bracket', first: 'p1', last: 'p2', bar: true }, { kind: 'line', first: 'p4', last: 'p5', bar: false }];
  const N = (id, staff, x, p, dur = 'h', acc = null) => ({ id, type: 'note', staff, x, dur, dots: 0, heads: [{ p, acc }] });
  d.symbols = [{ id: 'ts', type: 'timesig', staff: 0, x: 9, num: 2, den: 4 }, N('a', 0, 14, 4, 'h', 'b1'), N('b', 1, 14, 2, 'q'), N('b2', 1, 16, 3, 'q'),
    N('c', 3, 14, 6), N('v', 5, 14, 4, 'q'), { id: 't', type: 'text', staff: 0, x: 14, text: 'Allegro' }, { id: 'bar1', type: 'bar', staff: 0, x: 19, kind: 'single' },
    N('e', 2, 21, 3), { id: 'bar2', type: 'bar', staff: 0, x: 26, kind: 'single' }];
  const xml = toMusicXML(d);
  check('xml: beş bölüm', (xml.match(/<part id=/g) || []).length, 5);
  check('xml: köşeli ayraç ve çizgi grubu', [/<part-group type="start" number="1"><group-symbol>bracket<\/group-symbol><group-barline>yes/.test(xml), /<group-symbol>line<\/group-symbol><group-barline>no/.test(xml)], [true, true]);
  check('xml: parti adı, kısa adı, çalgı sesi', /<part-name>Keman<\/part-name><part-abbreviation>Kmn\.<\/part-abbreviation>[\s\S]*?<midi-program>41<\/midi-program>/.test(xml), true);
  check('xml: klarnet göçürmesi', xml.includes('<transpose><diatonic>-1</diatonic><chromatic>-2</chromatic></transpose>'), true);
  check('xml: tenor sesi bir oktav', xml.includes('<transpose><diatonic>0</diatonic><chromatic>0</chromatic><octave-change>-1</octave-change></transpose>'), true);
  check('xml: piyano iki porte, numaralı anahtarlar, geri sarma', [xml.includes('<staves>2</staves><clef number="1"><sign>G</sign><line>2</line></clef><clef number="2"><sign>F</sign>'), xml.includes('<backup><duration>192</duration></backup>'), xml.includes('<staff>2</staff>')], [true, true, true]);
  check('xml: alto anahtarı', xml.includes('<clef><sign>C</sign><line>3</line></clef>'), true);
  check('xml: tempo ve partisyon yazısı bir kez', [(xml.match(/<metronome>/g) || []).length, (xml.match(/Allegro/g) || []).length], [1, 1]);
  check('xml: kısa ölçü görünmez susla dolar', xml.includes('<note print-object="no"><rest/><duration>96</duration>'), true);
  const r = importMusicXML(xml, 60), e = r.doc;
  check('geri: uyarısız, tek porte düzeni', [r.warnings, e.layout], [[], 'scroll']);
  check('geri: partiler', e.parts.map(p => [p.instr, p.name, p.abbr, p.transpose ? p.transpose.chromatic : 0, p.program]),
    [['violin', 'Keman', 'Kmn.', 0, 40], ['clarinet-bb', 'Si♭ Klarnet', 'Kl.', -2, 71], ['piano', 'Piyano', 'Pya.', 0, 0], ['viola', 'Viyola', 'Vla.', 0, 41], ['tenor-voice', 'Tenor', 'T.', -12, 52]]);
  check('geri: porteler ve anahtarlar', e.staves.map(s => s.clef + '/' + s.part), ['treble/p1', 'treble/p2', 'treble/p3', 'bass/p3', 'alto/p4', 'treble/p5']);
  check('geri: gruplar', e.groups, d.groups);
  const notes = k => e.symbols.filter(s => s.type === 'note' && s.staff === k).map(s => s.heads.map(h => h.p + (h.acc || '')).join());
  check('geri: her portenin notaları', [0, 1, 2, 3, 4, 5].map(notes), [['4b1'], ['2', '3'], ['3'], ['6'], [], ['4']]);
  check('geri: ölçü çizgileri yalnız en üst portede', [...new Set(e.symbols.filter(s => s.type === 'bar').map(s => s.staff))], [0]);
  const firstX = k => e.symbols.filter(s => (s.type === 'note' || s.type === 'rest') && s.staff === k).sort((a, b) => a.x - b.x)[0].x.toFixed(2);
  check('geri: aynı vuruş aynı sütunda', new Set([0, 1, 3, 5].map(firstX)).size, 1);
  check('geri: ikinci ölçüdeki nota ölçü çizgisinin ardında', e.symbols.find(s => s.type === 'note' && s.staff === 2).x > e.symbols.find(s => s.type === 'bar').x, true);
  check('tek partili dışa aktarma eskisi gibi tek bölüm', (toMusicXML(newDoc('scroll')).match(/<part id=/g) || []).length, 1);
}
check('çalgı tanıma', [guessInstrument({ sound: 'wind.reed.clarinet.bflat' }), guessInstrument({ name: 'Violoncello' }), guessInstrument({ name: 'Contrabasses' }),
  guessInstrument({ name: 'Viyola' }), guessInstrument({ name: 'Horns in F' }), guessInstrument({ name: 'English Horn' }), guessInstrument({ name: 'Kemençe' }), guessInstrument({ name: 'Bilinmez', staves: 2 })],
  ['clarinet-bb', 'cello', 'contrabasses', 'viola', 'horn-f', 'english-horn', 'kemence', 'piano']);
console.log(`\nİçe aktarma: ${pass} geçti, ${fail} kaldı`);
process.exit(fail ? 1 : 0);
