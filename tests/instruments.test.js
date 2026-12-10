// Çalgı kataloğu (MuseScore listesi), perdesiz vurmalılar (anahtar, çizgi, davul sesi, MIDI, MusicXML) ve Özel partisyon.
import { INSTRUMENTS, FAMILIES, instrument, drumKey, rangeLabel, scoreRank } from '../js/instruments.js';
import { customTemplate, scoreOrder, searchInstruments, writtenKeyAccs } from '../js/customscore.js';
import { newDoc, CLEFS, expandRepeats } from '../js/model.js';
import { applyTemplate } from '../js/scoretemplates.js';
import { addPart, soundEvents, soundingMidi } from '../js/parts.js';
import { timbreOf, TIMBRES } from '../js/timbres.js';
import { toMidi } from '../js/midi.js';
import { toMusicXML } from '../js/musicxml.js';
import { importMusicXML, guessInstrument } from '../js/importxml.js';
import { renderSheet } from '../js/render.js';
import { templatePreview } from '../js/tplpreview.js';
import { instrumentInfo, NEW_CATS } from '../js/newscreen.js';

let pass = 0, fail = 0;
const check = (n, g, w) => { if (JSON.stringify(g) === JSON.stringify(w)) pass++; else { fail++; console.log(`✗ ${n}\n   beklenen: ${JSON.stringify(w)}\n   gelen:    ${JSON.stringify(g)}`); } };

// --- MuseScore listesindeki bütün çalgılar, grubuyla ---
const WANT = {
  woodwind: ['Do Pikolo', 'Flüt', 'Obua', 'Si♭ Klarnet', 'Si♭ Bas Klarnet', 'Soprano Saksafon', 'Alto Saksafon', 'Tenor Saksafon', 'Bariton Saksafon', 'Fagot'],
  brass: ['Fa Korno', 'Si♭ Kornet', 'Si♭ Trompet', 'Trombon', 'Tuba'],
  perc: ['Timpani', 'Glockenspiel', 'Ksilofon', 'Vibrafon', 'Marimba (büyük dizek)', 'Marimba (tek dizek)', 'Chimes', 'El zilleri (krotal)', 'El çanları'],
  drums: ['Bas Davul', 'Trampet', 'Davul seti (büyük)', 'Davul seti (minimal)', 'Davul seti (yaygın)', 'Askıda zil', 'El zilleri', 'Üçgen', 'Tahta Çubuklar', 'Ahşap bloklar', 'Tef'],
  voice: ['Soprano', 'Mezzo-soprano', 'Alto', 'Tenor', 'Bariton', 'Vokal', 'Bas', 'Kadın', 'Erkek', 'Kazoo'],
  keys: ['Harpsichord', 'Piyano', 'Org', 'Borulu Org'],
  plucked: ['Arp', 'Elektro Gitar', 'Akustik Gitar', 'Klasik Gitar', 'Bas Gitar', 'Banjo', 'Ukulele'],
  strings: ['Keman', 'Kemanlar', 'Viyola', 'Viyolalar', 'Viyolonsel', 'Viyolonseller', 'Kontrbas', 'Kontrbaslar'],
  turkish: ['Ney', 'Kemençe', 'Tanbur', 'Ud', 'Kanun'],
};
for (const [fam, names] of Object.entries(WANT)) {
  const have = INSTRUMENTS.filter(i => i.family === fam).map(i => i.name);
  check(`${fam}: hepsi var`, names.filter(n => !have.includes(n)), []);
}
check('kimlikler tekil', INSTRUMENTS.length, new Set(INSTRUMENTS.map(i => i.id)).size);
check('her çalgının ailesi ve anahtarları geçerli', INSTRUMENTS.filter(i => !FAMILIES.some(f => f.id === i.family) || !i.clefs.length || i.clefs.some(c => !CLEFS[c])).map(i => i.id), []);
check('perdeli her çalgının ses aralığı ve MIDI sesi var', INSTRUMENTS.filter(i => i.id !== 'melodi' && !i.unpitched && (!i.range || i.program == null || i.range[0] >= i.range[1])).map(i => i.id), []);
check('perdesizlerin davul sesi var', INSTRUMENTS.filter(i => i.unpitched && !i.kit && !i.drum).map(i => i.id), []);
check('perdesizler vurmalı anahtarında', INSTRUMENTS.filter(i => i.unpitched && i.clefs.some(c => c !== 'perc')).map(i => i.id), []);
check('göçürmeler (MuseScore)', ['piccolo', 'bass-clarinet', 'soprano-sax', 'alto-sax', 'tenor-sax', 'baritone-sax', 'cornet-bb', 'horn-f', 'glockenspiel', 'xylophone', 'guitar', 'bass-guitar', 'contrabass'].map(id => instrument(id).transpose.chromatic),
  [12, -14, -2, -9, -14, -21, -2, -7, 24, 12, -12, -12, -12]);
check('aralık yazısı', [rangeLabel('flute'), rangeLabel('piano')], ['Do4–Do7', 'La0–Do8']);
check('borulu org üç porte (pedal)', instrument('pipe-organ').clefs, ['treble', 'bass', 'bass']);
check('büyük dizek marimba iki porte', instrument('marimba-grand').clefs.length, 2);
check('bölüm yaylıları topluluk sesiyle', ['violins', 'violas', 'cellos', 'contrabasses'].map(id => timbreOf({ instr: id, program: instrument(id).program })), ['violin-ens', 'viola', 'cello', 'contrabass']);
check('yeni tınılar tanımlı', ['banjo', 'ukulele', 'harpsichord', 'kazoo', 'bass-guitar', 'drums'].every(t => TIMBRES[t]), true);
check('banjo, harpsichord, kazoo kendi tınısıyla (programı olsa da)', ['banjo', 'harpsichord', 'kazoo'].map(id => timbreOf({ instr: id, program: instrument(id).program })), ['banjo', 'harpsichord', 'kazoo']);
check('ney artık flüt değil ney tınısıyla', timbreOf({ instr: 'ney', program: 73 }), 'ney');
check('perdesiz vurmalı tınısı', timbreOf({ instr: 'snare' }), 'drums');

// --- davul sesleri ---
check('tek sesli vurmalılar', ['bass-drum', 'snare', 'susp-cymbal', 'cymbals', 'triangle', 'claves', 'tambourine'].map(id => drumKey(id, 34)), [36, 38, 49, 57, 81, 75, 54]);
check('ahşap bloklar: çizginin üstü tiz', [drumKey('wood-blocks', 34), drumKey('wood-blocks', 36)], [77, 76]);
check('davul seti: bas davul, trampet, kapalı hi-hat, ride', [31, 35, 39, 38].map(d => drumKey('drumset', d)), [36, 38, 42, 51]);
check('perdeli çalgıda davul sesi yok', drumKey('flute', 34), null);

// --- Özel partisyon ---
const ids = scoreOrder(['violin', 'flute', 'snare', 'piano', 'violin', 'clarinet-bb', 'soprano', 'horn-f', 'timpani', 'guitar']);
check('partisyon sırası (MuseScore)', ids, ['flute', 'clarinet-bb', 'horn-f', 'timpani', 'snare', 'piano', 'guitar', 'soprano', 'violin', 'violin']);
const t = customTemplate(ids);
check('aynı çalgı numaralanır', t.parts.filter(p => p.instr === 'violin').map(p => [p.name, p.abbr]), [['Keman 1', 'Kmn. 1'], ['Keman 2', 'Kmn. 2']]);
check('piyano iki porte, tek çizgili trampet', [t.staves.filter(s => s.part === t.parts[5].id).map(s => s.clef), t.staves.find(s => s.part === t.parts[4].id)], [['treble', 'bass'], { clef: 'perc', part: 'p5', lines: 1 }]);
check('göçüren çalgılar Do\'daki partisyonda donanımlı', t.keysigs.map(k => [k.staff, k.accs.map(a => a.acc).join()]), [[1, 'sharp,sharp'], [2, 'sharp']]);
check('ayraçlar: nefesliler, vurmalılar, yaylılar (tek partili aile ayraçsız)', t.groups.map(g => [g.first, g.last, g.bar]), [['p1', 'p2', true], ['p4', 'p5', true], ['p9', 'p10', true]]);
check('La klarnet donanımı üç bemol', writtenKeyAccs(instrument('clarinet-a'), 'treble').map(a => a.acc), ['flat', 'flat', 'flat']);
check('Mi♭ alto saksafon donanımı üç diyez', writtenKeyAccs(instrument('alto-sax'), 'treble').length, 3);
check('oktav göçürmesinde donanım yok', writtenKeyAccs(instrument('piccolo'), 'treble'), []);
const d = applyTemplate(newDoc('scroll'), t);
check('şablonla açılan eserde 10 parti, 11 porte', [d.parts.length, d.staves.length], [10, 11]);
const pv = templatePreview(t, 1.4);
check('Özel önizleme çizilir', pv.systems >= 1 && pv.svg.includes('Keman 1'), true);
check('arama: Türkçe harfler ve aile adı', [searchInstruments('ucgen').map(i => i.id), searchInstruments('saksafon').length, searchInstruments('akortsuz').length], [['triangle'], 4, 11]);
check('arama boşsa hepsi', searchInstruments('').length, INSTRUMENTS.length - 1);
check('çalgı bilgisi', [instrumentInfo(instrument('clarinet-bb')), instrumentInfo(instrument('snare'))], ['Sol anahtarı · Si♭ göçürmeli · Re3–Sol6', 'Vurmalı anahtarı · perdesiz, tek çizgi']);
check('kategoriler: Genel, Özel, …', NEW_CATS.slice(0, 2), ['Genel', 'Özel']);
check('aile sırası: nefesliler önce, yaylılar sonda', scoreRank('piccolo') < scoreRank('tuba') && scoreRank('tuba') < scoreRank('timpani') && scoreRank('ney') < scoreRank('violin'), true);

// --- perdesiz vurmalı: çizim, çalma, MIDI, MusicXML ---
{
  const e = newDoc('scroll');
  e.system = 'west';
  e.parts[0] = { id: 'p1', instr: 'flute', name: 'Flüt', abbr: 'Fl.' };
  addPart(e, 'snare');
  addPart(e, 'drumset');
  const nt = (id, staff, x, p) => ({ id, type: 'note', staff, x, dur: 'q', dots: 0, heads: [{ p, acc: null }] });
  e.symbols.push(nt('f', 0, 14, 4), nt('s', 1, 14, 4), nt('k', 2, 14, 1), nt('h', 2, 18, 9));
  check('trampet portesi tek çizgili, vurmalı anahtarı', e.staves[1], { clef: 'perc', part: 'p2', lines: 1 });
  check('davul seti beş çizgi', e.staves[2], { clef: 'perc', part: 'p3' });
  const svg = renderSheet(e, 60).svg;
  const staffG = k => svg.split(`data-staff="${k}"`)[1].split('</g>')[0];
  check('tek çizgili porte tek çizgi çizer', (staffG(1).match(/class="staffline"/g) || []).length, 1);
  const ev = soundEvents(e, expandRepeats(e)).filter(x => x.kind === 'note');
  check('çalarken davul sesleri', ev.map(x => [x.drum || false, x.pitches.map(p => p.midi)]), [[false, [71]], [true, [38]], [true, [36]], [true, [42]]]);
  check('yazarken duyulan davul sesi', soundingMidi(e, 1, { d: 34, midi: 71 }), 38);
  const mid = toMidi(e);
  let on9 = 0, prog9 = 0;
  for (let i = 0; i < mid.length - 2; i++) { if (mid[i] === 0x99 && mid[i + 2] > 0) on9++; if (mid[i] === 0xc9) prog9++; }
  check('MIDI: vurmalılar 10. kanalda, ses değişikliği yok', [on9 >= 3, prog9], [true, 0]);
  const xml = toMusicXML(e);
  check('MusicXML: vurmalı anahtarı ve tek çizgi', [xml.includes('<sign>percussion</sign>'), xml.includes('<staff-lines>1</staff-lines>')], [true, true]);
  check('MusicXML: perdesiz notalar', [(xml.match(/<unpitched>/g) || []).length, xml.includes('<midi-unpitched>39</midi-unpitched>')], [3, true]);
  const back = importMusicXML(xml).doc;
  check('geri: partiler', back.parts.map(p => p.instr), ['flute', 'snare', 'drumset']);
  check('geri: anahtar ve çizgi', back.staves.map(s => [s.clef, s.lines || 5]), [['treble', 5], ['perc', 1], ['perc', 5]]);
  check('geri: perdesiz notaların yeri', back.symbols.filter(s => s.type === 'note' && s.staff > 0).map(s => s.heads[0].p), [4, 1, 9]);
}

// --- DEMANS.xml'deki çalgılar tanınır ---
check('DEMANS çalgıları', [
  guessInstrument({ sound: 'wind.flutes.flute.piccolo' }), guessInstrument({ sound: 'wind.reed.english-horn' }), guessInstrument({ sound: 'wind.reed.clarinet.bass' }),
  guessInstrument({ sound: 'brass.trumpet', name: 'Trumpet in C' }), guessInstrument({ sound: 'brass.trombone.bass' }), guessInstrument({ name: 'Cymbals Cymbals' }),
  guessInstrument({ sound: 'pitched-percussion.glockenspiel' }), guessInstrument({ sound: 'keyboard.piano.grand', staves: 2 }), guessInstrument({ name: 'Violin II Violin II' }),
  guessInstrument({ name: 'Contrabass 1 (I-II)', sound: 'strings.contrabass' })],
['piccolo', 'english-horn', 'bass-clarinet', 'trumpet-c', 'bass-trombone', 'cymbals', 'glockenspiel', 'piano', 'violin', 'contrabass']);

console.log(`\nÇalgılar: ${pass} geçti, ${fail} kaldı`);
if (fail) process.exit(1);
