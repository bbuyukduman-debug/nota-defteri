// Sayfa düzeni: elle satır sonu, sayfa sonu, satırda tut; nota boyutu; MusicXML/MuseScore'a yansıması.
import { buildPrintDoc, buildScore, partDoc, printDoc } from '../js/print.js';
import { toMusicXML } from '../js/musicxml.js';
import { importMusicXML } from '../js/importxml.js';
import { mscxToMusicXML } from '../js/importmscx.js';
import { addPart } from '../js/parts.js';
import { newDoc } from '../js/model.js';
import { setBreak, breakBefore, breakEvery, clearBreaks, measureBars } from '../js/pagelayout.js';
let pass = 0, fail = 0;
const check = (n, g, w) => { if (JSON.stringify(g) === JSON.stringify(w)) pass++; else { fail++; console.log(`✗ ${n}\n   beklenen: ${JSON.stringify(w)}\n   gelen:    ${JSON.stringify(g)}`); } };

const single = (M = 24) => {
  const d = newDoc();
  d.title = 'Düzen';
  d.symbols.push({ id: 't', type: 'timesig', staff: 0, x: 9, num: 4, den: 4 });
  let x = 12, n = 0;
  for (let m = 0; m < M; m++) {
    for (let k = 0; k < 4; k++) { d.symbols.push({ id: 'n' + (n++), type: 'note', staff: 0, x, heads: [{ p: 3, acc: null }], dur: 'q', dots: 0 }); x += 2.5; }
    d.symbols.push({ id: 'b' + m, type: 'bar', staff: 0, x: x - 0.6, kind: m === M - 1 ? 'final' : 'single' }); x += 1;
  }
  return d;
};
const barsPerLine = p => p.staves.map((_, i) => p.symbols.filter(s => s.staff === i && s.type === 'bar').length);
const pagesOf = c => (c.innerHTML.match(/class="page"/g) || []).length;

// --- tek partili ---
{
  const d = single();
  const auto = barsPerLine(buildPrintDoc(d));
  check('kendiliğinden kırılmada her satırda birden çok ölçü', auto[0] > 3, true);
  setBreak(d, 'b2', 'line');
  let p = buildPrintDoc(d);
  check('satır sonu: ilk satır 3. ölçüde biter', barsPerLine(p)[0], 3);
  check('ölçü ve nota sayısı korunur', [p.symbols.filter(s => s.type === 'bar').length, p.symbols.filter(s => s.type === 'note').length], [24, 96]);
  check('yazdırma çizgisi özgün çizgiyi bilir', p.symbols.filter(s => s.type === 'bar').map(s => s.srcId).slice(0, 3), ['b0', 'b1', 'b2']);
  check('yazdırma kopyaları özgün simgeyi bilir (işaret kaydırma)', p.symbols.filter(s => s.type === 'note').slice(0, 2).map(s => s.srcId), ['n0', 'n1']);
  // ölçüyü alt satıra al: 2. ölçü yeni satıra
  clearBreaks(d);
  breakBefore(d, 'b0');
  check('ölçüyü alt satıra al = önceki ölçüden sonra satır sonu', [d.symbols.find(s => s.id === 'b0').brk, barsPerLine(buildPrintDoc(d))[0]], ['line', 1]);
  // aynı ölçüye yeniden: kaldırılır
  setBreak(d, 'b0', 'line');
  check('aynı kırılma yeniden seçilince kalkar', d.symbols.find(s => s.id === 'b0').brk, undefined);
  // satırda tut: kendiliğinden kırılmanın olduğu yerde kırılmaz
  const lastOf0 = auto[0] - 1;
  setBreak(d, 'b' + lastOf0, 'keep');
  const kept = barsPerLine(buildPrintDoc(d));
  check('satırda tut: ilk satırın son ölçüsünden sonra kırılmaz', kept[0] !== auto[0], true);
  clearBreaks(d);
  check('kırılmalar temizlenir', d.symbols.some(s => s.brk), false);
  // her satırda 4 ölçü
  breakEvery(d, 4);
  p = buildPrintDoc(d);
  check('her satırda 4 ölçü', barsPerLine(p), [4, 4, 4, 4, 4, 4]);
  // sayfa sonu
  clearBreaks(d);
  setBreak(d, 'b1', 'page');
  const c = {};
  printDoc(d, c);
  check('sayfa sonu: ikinci sayfa başlar', pagesOf(c), 2);
  p = buildPrintDoc(d);
  check('sayfa sonu aynı zamanda satır sonu', [barsPerLine(p)[0], p.pageBreaks[0]], [2, true]);
  // düzen görünümü: her ölçüye bir dokunma alanı, kırılma işareti
  const cl = {};
  printDoc(d, cl, { layout: true });
  check('düzen görünümünde her ölçü dokunulabilir', (cl.innerHTML.match(/class="lmeas"/g) || []).length, 24);
  check('düzen görünümünde sayfa sonu işareti', /class="lbrk page"/.test(cl.innerHTML), true);
  check('baskıda düzen işaretleri yok', /lmeas|lbrk/.test(c.innerHTML), false);
  // nota boyutu: küçük notada satıra daha çok ölçü sığar
  clearBreaks(d);
  d.printScale = 0.8;
  const small = barsPerLine(buildPrintDoc(d));
  check('küçük nota boyutunda daha az satır', small.length < auto.length, true);
  delete d.printScale;
  // yatay sayfa: satır daha geniş, sayfa yatay
  d.printOrient = 'landscape';
  const land = barsPerLine(buildPrintDoc(d));
  const cland = {};
  printDoc(d, cland);
  check('yatay sayfada satıra daha çok ölçü', land[0] > auto[0], true);
  check('yatay sayfa işaretli, yazı alanı 267 mm', [/class="page land"/.test(cland.innerHTML), /width="267mm"/.test(cland.innerHTML)], [true, true]);
  delete d.printOrient;
  check('ölçü listesi sırayla', measureBars(d).slice(0, 3).map(b => b.id), ['b0', 'b1', 'b2']);
}

// --- MusicXML ---
{
  const d = single(8);
  setBreak(d, 'b1', 'line');
  setBreak(d, 'b3', 'page');
  setBreak(d, 'b5', 'keep');
  const xml = toMusicXML(d);
  check('MusicXML: satır sonu 3. ölçünün başında', /<measure number="3">\s*<print new-system="yes"\/>/.test(xml), true);
  check('MusicXML: sayfa sonu 5. ölçünün başında', /<measure number="5">\s*<print new-page="yes"\/>/.test(xml), true);
  check('MusicXML: satırda tut', /<measure number="7">\s*<print new-system="no"\/>/.test(xml), true);
  const back = importMusicXML(xml).doc;
  const brks = back.symbols.filter(s => s.type === 'bar').sort((a, b) => a.staff - b.staff || a.x - b.x).map(s => s.brk || '');
  check('MusicXML içe aktarma kırılmaları geri alır', brks, ['', 'line', '', 'page', '', 'keep', '', '']);
}

// --- MuseScore ---
{
  const meas = br => `<Measure>${br ? `<LayoutBreak><subtype>${br}</subtype></LayoutBreak>` : ''}<voice><TimeSig><sigN>4</sigN><sigD>4</sigD></TimeSig><Chord><durationType>whole</durationType><Note><pitch>72</pitch><tpc>14</tpc></Note></Chord></voice></Measure>`;
  const mscx = `<?xml version="1.0"?><museScore version="4.20"><Score><Part><Staff id="1"/><trackName>Keman</trackName></Part><Staff id="1">${meas('')}${meas('line')}${meas('page')}${meas('noBreak')}${meas('')}</Staff></Score></museScore>`;
  const r = mscxToMusicXML(mscx);
  const x = typeof r === 'string' ? r : r.xml;
  check('MuseScore: satır sonu MusicXML print olur', /<measure number="3"><print new-system="yes"\/>/.test(x), true);
  check('MuseScore: sayfa sonu', /<measure number="4"><print new-page="yes"\/>/.test(x), true);
  check('MuseScore: satırda tut', /<measure number="5"><print new-system="no"\/>/.test(x), true);
}

// --- çok partili ---
{
  const d = newDoc('scroll'); d.title = 'Partisyon';
  d.parts[0] = { id: 'p1', instr: 'violin', name: 'Keman', abbr: 'Kmn.' };
  addPart(d, 'viola');
  const syms = [{ id: 'ts', type: 'timesig', staff: 0, x: 9, num: 4, den: 4 }];
  let x = 13, id = 0;
  for (let m = 0; m < 16; m++) {
    for (let b = 0; b < 4; b++) { for (let k = 0; k < 2; k++) syms.push({ id: 'n' + (id++), type: 'note', staff: k, x, dur: 'q', dots: 0, heads: [{ p: 3 }] }); x += 2.5; }
    syms.push({ id: 'b' + m, type: 'bar', staff: 0, x: x - 0.6, kind: m === 15 ? 'final' : 'single' }); x += 1;
  }
  d.symbols = syms;
  const per = sys => sys.map(sy => sy.doc.symbols.filter(s => s.type === 'bar' && s.staff === 0).length);
  setBreak(d, 'b1', 'line');
  check('partisyon: satır sonu ilk sistemi bitirir', per(buildScore(d))[0], 2);
  breakEvery(d, 5);
  check('partisyon: her sistemde 5 ölçü', per(buildScore(d)), [5, 5, 5, 1]);
  clearBreaks(d);
  setBreak(d, 'b7', 'page');
  const c = {};
  printDoc(d, c);
  check('partisyon: sayfa sonu', pagesOf(c), 2);
  const cl = {};
  printDoc(d, cl, { layout: true });
  check('partisyon düzen görünümü: her ölçü dokunulabilir', (cl.innerHTML.match(/class="lmeas"/g) || []).length, 16);
  check('parti nüshası kırılmayı taşır', partDoc(d, 'p2').symbols.find(s => s.id === 'b7').brk, 'page');
  const xml = toMusicXML(d);
  check('çok partili MusicXML: her partide sayfa sonu', (xml.match(/<measure number="9">\s*<print new-page="yes"\/>/g) || []).length, 2);
}

console.log(`\nSayfa düzeni: ${pass} geçti, ${fail} kaldı`);
process.exit(fail ? 1 : 0);
