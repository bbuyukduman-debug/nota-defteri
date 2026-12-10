// Büyük partisyon (DEMANS.xml gibi: ~25 parti, yüzlerce ölçü): hızlandırmalar sonucu değiştirmemeli, çizim makul sürede.
import { newDoc, staffView, staffViews, scoreLanes, scoreEvents, buildEvents, keysigAt } from '../js/model.js';
import { addPart } from '../js/parts.js';
import { renderSheet, zonesFor, layoutStaff } from '../js/render.js';
import { checkMeasures, courtesyAccs, autoBarlines } from '../js/measures.js';
import { measureNumbers } from '../js/layout.js';
import { importMusicXML } from '../js/importxml.js';
import { toMusicXML } from '../js/musicxml.js';

let pass = 0, fail = 0;
const check = (n, g, w) => { if (JSON.stringify(g) === JSON.stringify(w)) pass++; else { fail++; console.log(`✗ ${n}\n   beklenen: ${JSON.stringify(w)}\n   gelen:    ${JSON.stringify(g)}`); } };
const ok = (n, c) => check(n, !!c, true);

let id = 0;
function big(parts = 24, measures = 120) {
  const d = newDoc('scroll');
  d.system = 'west';
  d.parts[0] = { id: 'p1', instr: 'violin', name: 'Keman', abbr: 'Kmn.' };
  for (let i = 1; i < parts; i++) addPart(d, i % 3 ? 'viola' : 'flute');
  const x0 = zonesFor(d, 0).musicStart + 1;
  d.symbols.push({ id: 'ts', type: 'timesig', staff: 0, x: 9, num: 4, den: 4 });
  for (let k = 0; k < d.staves.length; k++) d.symbols.push({ id: 'ks' + k, type: 'keysig', staff: k, x: 4, accs: k % 2 ? [{ p: 8, acc: 'sharp' }] : [] });
  for (let m = 0; m < measures; m++) {
    const bx = x0 + m * 13;
    for (let k = 0; k < d.staves.length; k++) {
      for (let q = 0; q < 4; q++) d.symbols.push({ id: 'n' + id++, type: 'note', staff: k, x: bx + q * 3, dur: 'q', heads: [{ p: (m + q + k) % 9 }], ...(q === 3 && m % 5 === 0 ? { tie: true } : {}) });
      if (m % 7 === 0) d.symbols.push({ id: 't' + id++, type: 'text', staff: k, x: bx, text: m % 2 ? 'mf' : 'dolce' });
    }
    d.symbols.push({ id: 'b' + id++, type: 'bar', staff: 0, x: bx + 12, kind: 'single' });
  }
  d.symbols.push({ id: 'tmp', type: 'text', staff: 3, x: x0, text: '♩ = 96' }); // partisyon yazısı alt portede
  d.symbols.push({ id: 'cl', type: 'clef', staff: 2, x: x0 + 13 * 40 - 1, clef: 'bass' });
  return d;
}

{ // tek geçişli görünümler staffView ile aynı
  const d = big(8, 20);
  d.symbols.push({ id: 'v2', type: 'note', staff: 1, x: 30, dur: 'h', voice: 2, heads: [{ p: 1 }] });
  const lanes = scoreLanes(d);
  const a = staffViews(d, lanes), b = lanes.map(l => staffView(d, l.staff, l.voice));
  check('staffViews = staffView', a.map(v => v.symbols), b.map(v => v.symbols));
  check('görünümün portesi', a.map(v => v.staves), b.map(v => v.staves));
}

{ // zonesFor: donanım en genişe göre; tek geçişte aynı sonuç
  const d = big(6, 4);
  const z = d.staves.map((_, k) => zonesFor(d, k));
  check('nota alanı bütün portelerde aynı', new Set(z.map(q => q.musicStart)).size, 1);
  check('kendi donanımı', z.map(q => q.keysigId), d.staves.map((_, k) => 'ks' + k));
  // satırlı (tek partili) düzende üst satırın son donanımı kalıtılır
  const L = newDoc();
  L.staves.push({ clef: 'treble' }, { clef: 'treble' });
  L.symbols.push({ id: 'a', type: 'keysig', staff: 0, x: 4, accs: [{ p: 8, acc: 'sharp' }] }, { id: 'b', type: 'keysig', staff: 0, x: 30, accs: [{ p: 8, acc: 'sharp' }, { p: 5, acc: 'sharp' }] });
  const z2 = zonesFor(L, 2);
  check('satırlı: üst satırın son donanımı', [z2.inherited, z2.items.length], [true, 2]);
}

{ // dikey pencere: dışındaki porteler çizilmez, geometrisi istenince aynı
  const d = big(20, 30);
  const full = renderSheet(d, 500, { view: { x0: 0, x1: 200 } });
  const part = renderSheet(d, 500, { view: { x0: 0, x1: 200, r0: 2, r1: 5 } });
  check('pencere içi porteler aynı çizilir', [2, 3, 4, 5].map(k => part.staffSvgs[k] === full.staffSvgs[k]), [true, true, true, true]);
  check('pencere dışı porteler boş', [0, 1, 6, 19].map(k => part.staffSvgs[k]), ['', '', '', '']);
  ok('pencere dışı çizim daha küçük', part.svg.length < full.svg.length / 3);
  check('pencere dışı yerleşim istenince hesaplanır', [...part.layouts[12].geoms.keys()], [...full.layouts[12].geoms.keys()]);
  check('pencere dışı satır başı alanı', part.layouts[15].zones, full.layouts[15].zones);
  check('forEach bütün porteleri görür', (() => { let n = 0; part.layouts.forEach(() => n++); return n; })(), 20);
  // kaydırma: önceki çizimin hesapları yeniden kullanılır, sonuç aynı
  const cache = {};
  renderSheet(d, 500, { view: { x0: 0, x1: 200, r0: 0, r1: 3 }, cache, checkMeasures: true });
  const again = renderSheet(d, 500, { view: { x0: 100, x1: 300, r0: 4, r1: 8 }, cache, reuse: true, checkMeasures: true });
  const fresh = renderSheet(d, 500, { view: { x0: 100, x1: 300, r0: 4, r1: 8 }, checkMeasures: true });
  check('önbellekli çizim aynı', again.svg, fresh.svg);
}

{ // çok partili olaylar: birleşik sıra istenince
  const d = big(6, 10);
  const se = scoreEvents(d);
  ok('merged dizisi', Array.isArray(se.merged) && se.merged === se.merged);
  check('buildEvents notaları', buildEvents(d).filter(e => e.kind === 'note').length, d.symbols.filter(s => s.type === 'note').length);
}

{ // süre: 24 parti × 120 ölçü (≈12 bin sembol) eskiden ~3 sn sürüyordu
  const d = big(24, 120);
  const t0 = performance.now();
  renderSheet(d, 2000, { view: { x0: 0, x1: 120, r0: 0, r1: 4 }, checkMeasures: true, guide: true, measureNos: measureNumbers(d), headerAt: d.staves.map(() => 10) });
  const t1 = performance.now();
  autoBarlines(d, () => 'x' + id++);
  const t2 = performance.now();
  ok(`çizim hızlı (${Math.round(t1 - t0)} ms)`, t1 - t0 < 1500);
  ok(`otomatik ölçü çizgisi hızlı (${Math.round(t2 - t1)} ms)`, t2 - t1 < 1500);
  ok('keysigAt', keysigAt(d, 3, 100).id === 'ks3');
}

{ // Sibelius: 3/4'te bütün ölçülük sus <type>whole</type> + 3 vuruşluk süre; iki nota arası tremolo 2:1 n'lemeli tam notalar
  const xml = `<?xml version="1.0"?><score-partwise version="3.0"><part-list><score-part id="P1"><part-name>Harp</part-name></score-part></part-list>
<part id="P1">
<measure number="1"><attributes><divisions>256</divisions><time><beats>3</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes>
<note><rest /><duration>768</duration><voice>1</voice><type>whole</type></note></measure>
<measure number="2"><attributes><time><beats>4</beats><beat-type>4</beat-type></time></attributes>
<note><pitch><step>F</step><octave>5</octave></pitch><duration>512</duration><voice>1</voice><type>whole</type><time-modification><actual-notes>2</actual-notes><normal-notes>1</normal-notes></time-modification><notations><ornaments><tremolo type="start">4</tremolo></ornaments></notations></note>
<note><pitch><step>B</step><octave>5</octave></pitch><duration>512</duration><voice>1</voice><type>whole</type><time-modification><actual-notes>2</actual-notes><normal-notes>1</normal-notes></time-modification><notations><ornaments><tremolo type="stop">4</tremolo></ornaments></notations></note></measure>
<measure number="3"><note><rest /><duration>1024</duration><voice>1</voice><type>whole</type></note></measure>
</part></score-partwise>`;
  const { doc: d } = importMusicXML(xml, 60);
  const rests = d.symbols.filter(s => s.type === 'rest');
  check('3/4 tam sus bütün ölçülük', rests.map(r => [r.dur, !!r.measure]), [['w', true], ['w', false]]);
  const ms = checkMeasures(d);
  check('ölçüler taşmaz', ms.map(m => [m.beats, m.status]), [[3, 'ok'], [4, 'ok'], [4, 'ok']]);
  check('tremolo notaları yarımlık, n\'leme değil', d.symbols.filter(s => s.type === 'note').map(n => [n.dur, !!n.tuplet]), [['h', false], ['h', false]]);
  ok('MusicXML: bütün ölçülük sus', /<rest measure="yes"\/><duration>3/.test(toMusicXML(d)) || /<rest measure="yes"\/>/.test(toMusicXML(d)));
  check('otomatik çizgi eklenmez', autoBarlines(d, () => 'q' + id++), false);
}

console.log(`Büyük partisyon: ${pass} geçti, ${fail} kaldı`);
if (fail) process.exit(1);
