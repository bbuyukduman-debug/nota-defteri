// Çok partili eserler: portelerin zaman çizgileri, ölçü eşitleme, tekrarlar, ölçü denetimi ve numaraları.
import { newDoc, buildEvents, expandRepeats, scoreEvents, staffView } from '../js/model.js';
import { addPart } from '../js/parts.js';
import { checkMeasures, courtesyAccs } from '../js/measures.js';
import { measureNumbers } from '../js/layout.js';

let pass = 0, fail = 0;
const check = (n, g, w) => { if (JSON.stringify(g) === JSON.stringify(w)) pass++; else { fail++; console.log(`✗ ${n}\n   beklenen: ${JSON.stringify(w)}\n   gelen:    ${JSON.stringify(g)}`); } };

let id = 0;
const N = (staff, x, p, dur = 'q', extra = {}) => ({ id: 'n' + id++, type: 'note', staff, x, dur, heads: [{ p, ...(extra.acc ? { acc: extra.acc } : {}) }], ...(extra.tie ? { tie: true } : {}) });
const R = (staff, x, dur = 'q') => ({ id: 'r' + id++, type: 'rest', staff, x, dur });
const B = (x, kind = 'single') => ({ id: 'b' + id++, type: 'bar', staff: 0, x, kind });

// keman (sol) + viyola (alto), 4/4; viyolanın ilk ölçüsü henüz yazılmamış
function quartet() {
  const d = newDoc('scroll');
  d.system = 'west';
  d.parts[0] = { id: 'p1', instr: 'violin', name: 'Keman', abbr: 'Kmn.' };
  addPart(d, 'viola');
  d.symbols = [
    { id: 'ts', type: 'timesig', staff: 0, x: 6, num: 4, den: 4 },
    N(0, 10, 0), N(0, 13, 1), N(0, 16, 2), N(0, 19, 3), B(22), // Mi4 Fa4 Sol4 La4
    N(0, 24, 0, 'h'), N(0, 28, 0, 'h'), B(32),
    N(1, 24, 4, 'h'), N(1, 28, 2, 'h'), // viyola 2. ölçü: Do4 (orta çizgi), La3
  ];
  return d;
}

{
  const d = quartet();
  const { measures } = scoreEvents(d);
  check('ölçüler ortak: başlangıç ve süre', measures.map(m => [m.start, m.beats]), [[0, 4], [4, 4], [8, 0]]);
  const ev = buildEvents(d);
  const notes = ev.filter(e => e.kind === 'note').map(e => [e.staff, e.time, e.pitches[0].midi]);
  check('boş ölçüye rağmen viyola zamanında girer (alto anahtarı)', notes, [[0, 0, 64], [0, 1, 65], [0, 2, 67], [0, 3, 69], [0, 4, 64], [1, 4, 60], [0, 6, 64], [1, 6, 57]]);
  check('ölçü çizgisi birleşik sırada bir kez', ev.filter(e => e.kind === 'bar').length, 2);
  check('ölçü işareti birleşik sırada bir kez', ev.filter(e => e.kind === 'timesig').length, 1);
  check('birleşik sırada semboller asılları', ev.find(e => e.kind === 'note' && e.staff === 1).syms[0] === d.symbols[9], true);
  check('boş ölçü sessiz dolgu', ev.filter(e => e.pad).map(e => [e.staff, e.time, e.beats]), [[1, 0, 4]]);
  check('aynı zamanda ölçü çizgisi notadan önce', ev.slice(ev.findIndex(e => e.kind === 'bar'), ev.findIndex(e => e.kind === 'bar') + 2).map(e => e.kind), ['bar', 'note']);
  check('görünüm: viyolanın kendi notaları ve ortak çizgiler', staffView(d, 1).symbols.map(s => s.type), ['timesig', 'bar', 'bar', 'note', 'note']);
  check('görünüm asıl belgeyi değiştirmez', d.symbols[9].staff, 1);

  // tek portedeki eksik ölçü dolgu ile tamamlanır, öteki porte kaymaz
  const e = quartet();
  e.symbols.splice(e.symbols.findIndex(s => s.x === 28 && s.staff === 1), 1); // viyola 2. ölçü yarım kaldı
  e.symbols.push(N(1, 34, 9), N(0, 34, 9));
  const ne = buildEvents(e).filter(x => x.kind === 'note' && x.x !== 0 && x.time >= 8).map(x => [x.staff, x.time]);
  check('eksik ölçüden sonra porteler birlikte', ne, [[0, 8], [1, 8]]);
}

// porte başına arıza ve donanım
{
  const d = quartet();
  d.symbols.push({ id: 'k0', type: 'keysig', staff: 0, x: 4, accs: [{ p: 8, acc: 'sharp' }] }); // kemanda Fa#
  // viyola 2. ölçüde Fa4 (p 7) arızasız; kemanda ilk ölçüde Fa# zaten donanımdan
  d.symbols = d.symbols.filter(s => !(s.staff === 1 && s.x === 28));
  d.symbols.push(N(1, 28, 7, 'h'));
  const ev = buildEvents(d).filter(e => e.kind === 'note');
  check('kemanın donanımı viyolaya geçmez (donanım kopyası adım 5)', ev.filter(e => e.staff === 1).map(e => e.pitches[0].midi), [60, 65]);
  check('kemanın donanımı kendisinde', ev.find(e => e.staff === 0 && e.time === 1).pitches[0].midi, 66);
  // ölçü içi arıza başka porteye geçmez
  const a = quartet();
  a.symbols = a.symbols.filter(s => !(s.staff === 1 && s.x === 24));
  a.symbols.push({ ...N(0, 24, 1, 'h'), id: 'acc', heads: [{ p: 1, acc: 'sharp' }] }); // kemanda Fa#4
  a.symbols = a.symbols.filter(s => !(s.staff === 0 && s.x === 24 && s.id !== 'acc'));
  a.symbols.push(N(1, 24, 7, 'h')); // viyola Fa4 = p 7
  const ae = buildEvents(a).filter(e => e.kind === 'note' && e.time === 4);
  check('kemandaki diyez viyolanın aynı harfine geçmez', ae.map(e => [e.staff, e.pitches[0].midi]), [[0, 66], [1, 65]]);
}

// tekrarlar bütün portelerde
{
  const d = quartet();
  d.symbols.find(s => s.x === 32).kind = 'repEnd';
  const ev = expandRepeats(d).filter(e => e.kind === 'note');
  check('tekrar: iki porte birlikte iki kez', ev.filter(e => e.staff === 1).map(e => e.time), [4, 6, 12, 14]);
  check('tekrar: keman da iki kez', ev.filter(e => e.staff === 0).length, 12);
  check('tekrarda zaman sırası korunur', ev.every((e, i) => i === 0 || e.time >= ev[i - 1].time), true);
}

// ölçü denetimi ve numaraları
{
  const d = quartet();
  const ms = checkMeasures(d);
  check('ölçü denetimi her porte için', ms.map(m => [m.staff, m.status, m.segs[0].staff]), [[0, 'ok', 0], [0, 'ok', 0], [1, 'ok', 1]]);
  const u = quartet();
  u.symbols = u.symbols.filter(s => !(s.staff === 1 && s.x === 28));
  check('boş ilk ölçüden sonraki eksik ölçü anacrusis sayılmaz', checkMeasures(u).filter(m => m.staff === 1).map(m => m.status), ['under']);
  check('ölçü numaraları ortak', measureNumbers(d).map(m => [m.n, m.x, m.first]), [[1, 10, true], [2, 22, false]]);
  const p = quartet(); // bütün portelerde eksik ilk ölçü
  p.symbols = p.symbols.filter(s => !(s.staff === 0 && s.x >= 10 && s.x < 20));
  p.symbols.push(N(0, 19, 3));
  check('eksik ilk ölçü 0 sayılır', measureNumbers(p).map(m => m.n), [1]);
  const c = quartet(); c.courtesy = true;
  check('hatırlatma arızası çok partili eserde çalışır', courtesyAccs(c).size, 0);
}

console.log(`Çok partili zaman: ${pass} geçti, ${fail} kaldı`);
if (fail) process.exit(1);
