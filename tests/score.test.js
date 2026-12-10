// Çok partili eserler: portelerin zaman çizgileri, ölçü eşitleme, tekrarlar, ölçü denetimi ve numaraları.
import { newDoc, buildEvents, expandRepeats, scoreEvents, staffView } from '../js/model.js';
import { addPart } from '../js/parts.js';
import { checkMeasures, courtesyAccs, autoBarlines } from '../js/measures.js';
import { respaceSystem, EMPTY_MEASURE, slackWidth, SLACK_MAX } from '../js/spacing.js';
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

// --- ortak dizgi ---
const xOf = (d, idOrPred) => d.symbols.find(typeof idOrPred === 'function' ? idOrPred : s => s.id === idOrPred).x;
const timesX = d => { // [porte, zaman, x] notalar ve suslar için
  const out = [];
  for (const e of buildEvents(d)) if ((e.kind === 'note' || e.kind === 'rest') && !e.pad) out.push([e.staff, e.time, e.syms[0].x]);
  return out;
};
{
  const d = quartet();
  // viyolanın notaları özensiz yerlerde (aynı ölçüde, sırası doğru)
  d.symbols.find(s => s.staff === 1 && s.x === 24).x = 23.1;
  d.symbols.find(s => s.staff === 1 && s.x === 28).x = 25.4;
  respaceSystem(d, 8);
  const tx = timesX(d);
  const at = (st, t) => tx.find(r => r[0] === st && Math.abs(r[1] - t) < 1e-9)[2];
  check('aynı vuruş aynı sütunda (4. vuruş)', at(1, 4), at(0, 4));
  check('aynı vuruş aynı sütunda (6. vuruş)', at(1, 6), at(0, 6));
  check('ilk ölçü sırası korunur', [0, 1, 2, 3].map(t => at(0, t)).every((x, i, a) => i === 0 || x > a[i - 1]), true);
  const bars = d.symbols.filter(s => s.type === 'bar').map(s => s.x);
  check('ölçü çizgisi notaların arasında', [at(0, 3) < bars[0], bars[0] < at(0, 4), at(0, 6) < bars[1]], [true, true, true]);
  check('ikinci dizgide kayma yok', respaceSystem(d, 8), false);

  // farklı ritim: kemanda dörtlükler, viyolada ikilikler
  const r = quartet();
  r.symbols = r.symbols.filter(s => !(s.staff === 0 && s.x >= 24 && s.x < 32));
  r.symbols.push(N(0, 24, 0), N(0, 25, 1), N(0, 26, 2), N(0, 27, 3));
  respaceSystem(r, 8);
  const rx = timesX(r), rat = (st, t) => rx.find(q => q[0] === st && Math.abs(q[1] - t) < 1e-9)[2];
  check('viyolanın ikinci ikiliği kemanın üçüncü dörtlüğüyle', rat(1, 6), rat(0, 6));
  check('ikilik sütunlar arasında yer kaplar', rat(0, 5) > rat(1, 4) && rat(0, 5) < rat(1, 6), true);

  // arızalı nota sütunu bütün porteler için sağa iter
  const a = quartet();
  const va = a.symbols.find(s => s.staff === 1 && s.x === 24);
  respaceSystem(a, 8);
  const plain = xOf(a, va.id);
  va.heads[0].acc = 'sharp';
  respaceSystem(a, 8);
  const ax = timesX(a), aat = (st, t) => ax.find(q => q[0] === st && Math.abs(q[1] - t) < 1e-9)[2];
  check('arıza payı sütunu iter, keman da hizalı kalır', [xOf(a, va.id) > plain, aat(0, 4) === aat(1, 4)], [true, true]);

  // bütün portelerde boş ölçü yazılabilecek genişlikte
  const e = quartet();
  e.symbols.push(B(40));
  respaceSystem(e, 8);
  const eb = e.symbols.filter(s => s.type === 'bar').map(s => s.x).sort((p, q) => p - q);
  check('boş ölçü en az EMPTY_MEASURE', eb[2] - eb[1] >= EMPTY_MEASURE - 1e-9, true);

  // porteye ait yüzen işaret kendi portesinin notalarıyla kayar
  const f = quartet();
  f.symbols.push({ id: 'dyn', type: 'text', staff: 1, x: 24, place: 'below', text: 'p' });
  respaceSystem(f, 8);
  check('viyolanın nüansı viyolanın notasıyla', xOf(f, 'dyn'), xOf(f, s => s.staff === 1 && s.type === 'note'));
}

// --- yazım payı: eksik ölçüde alt partiye yazılacak yer ---
{
  // keman 1. ölçüde birlik nota, viyola boş: ölçü viyolaya yazılabilecek kadar geniş
  const mk = () => {
    const d = quartet();
    d.symbols = [d.symbols[0], N(0, 10, 0, 'w'), B(14), N(0, 16, 0, 'w'), B(20), N(1, 16, 4, 'w')];
    return d;
  };
  const tight = mk(), wide = mk();
  respaceSystem(tight, 8, new Map(), { slack: false });
  respaceSystem(wide, 8);
  const bars = d => d.symbols.filter(s => s.type === 'bar').map(s => s.x).sort((p, q) => p - q);
  const [t1, t2] = bars(tight), [w1, w2] = bars(wide);
  check('eksik ölçüde boş portenin başından çizgiye yazım payı', [w1 > t1, Math.abs(w1 - 0.2 - (8 + 1.3 + slackWidth(4))) < 1e-9], [true, true]);
  check('dolu ölçüye pay yok', Math.abs((w2 - w1) - (t2 - t1)) < 1e-9, true);
  check('yazım payı sınırlı', slackWidth(12), SLACK_MAX);
  check('dolu portede pay yok', slackWidth(0), 0);
  // viyola yazdıkça pay azalır: iki dörtlük yazılınca kalan iki vuruşun payı
  const half = mk();
  half.symbols.push(N(1, 10, 4), N(1, 11, 4));
  respaceSystem(half, 8);
  const vNotes = half.symbols.filter(s => s.staff === 1 && s.type === 'note' && s.dur === 'q').map(s => s.x).sort((p, q) => p - q);
  check('kalan süreye göre pay (son notadan sonra)', Math.abs(bars(half)[0] - 0.2 - (vNotes[1] + 3.9 + slackWidth(2))) < 1e-9, true);
  // gizli partiye pay yok
  const hid = mk();
  hid.parts[1].hidden = true;
  respaceSystem(hid, 8);
  check('gizli partiye pay yok', Math.abs(bars(hid)[0] - t1) < 1e-9, true);
}

// --- otomatik ölçü çizgisi ---
{
  let nid = 0;
  const newId = () => 'auto' + nid++;
  const d = newDoc('scroll');
  d.system = 'west';
  addPart(d, 'viola');
  d.symbols = [{ id: 'ts', type: 'timesig', staff: 0, x: 6, num: 4, den: 4 }];
  for (let i = 0; i < 8; i++) d.symbols.push(N(0, 10 + i * 3, i % 4));
  // viyola sonradan, kemanın 5. dörtlüğünün altına özensizce yazılmış iki ikilik (zamanları 0 ve 2)
  d.symbols.push({ ...N(1, 12, 4, 'h'), id: 'v1' }, { ...N(1, 23, 4, 'h'), id: 'v2' });
  autoBarlines(d, newId);
  const bars = d.symbols.filter(s => s.type === 'bar').sort((a, b) => a.x - b.x);
  check('iki otomatik çizgi (4. ve 8. vuruştan sonra), en üst portede', bars.map(b => [b.auto, b.staff]), [[true, 0], [true, 0]]);
  const ok = buildEvents(d).filter(e => e.kind === 'note').every(e => (e.time < 4) === (e.syms[0].x < bars[0].x));
  check('çizgiden önce yalnız ilk ölçünün notaları (bütün portelerde)', ok, true);
  check('viyolanın ikinci ikiliği ilk ölçüde', d.symbols.find(s => s.id === 'v2').x < bars[0].x, true);
  check('kemanın 5. dörtlüğü çizgiden sonra', xOf(d, s => s.staff === 0 && s.type === 'note' && buildEvents(d).find(e => e.syms[0] === s).time === 4) > bars[0].x, true);
  check('yeniden hesaplamada değişiklik yok', autoBarlines(d, newId), false);
  check('ölçüler doğru', checkMeasures(d).map(m => [m.staff, m.status]), [[0, 'ok'], [0, 'ok'], [1, 'ok']]);
  // elle çizilen çizgi sayımı sıfırlar
  const m = newDoc('scroll'); m.system = 'west'; addPart(m, 'viola');
  m.symbols = [{ id: 'ts', type: 'timesig', staff: 0, x: 6, num: 2, den: 4 }, N(0, 10, 0), B(13), N(0, 15, 0), N(0, 18, 0), N(1, 15, 0, 'h')];
  autoBarlines(m, newId);
  check('elle çizgiden sonra sayım yeniden', m.symbols.filter(s => s.type === 'bar' && s.auto).length, 1);
  respaceSystem(m, 8);
  check('dizgiden sonra viyola ikiliği kemanın ilk dörtlüğüyle', xOf(m, s => s.staff === 1 && s.type === 'note'), xOf(m, s => s.staff === 0 && s.type === 'note' && s.x > xOf(m, s2 => s2.type === 'bar' && !s2.auto)));
}

// alt partide önceki ölçüler boşken sonraki ölçüye yazılan nota yerinde kalır
{
  let nid = 0;
  const newId = () => 'hb' + nid++;
  const d = newDoc('scroll'); d.system = 'west'; addPart(d, 'viola');
  d.symbols = [{ id: 'ts', type: 'timesig', staff: 0, x: 6, num: 4, den: 4 }];
  for (let i = 0; i < 4; i++) d.symbols.push(N(0, 10 + i * 6, 0, 'w')); // keman: 4 ölçü birlik
  autoBarlines(d, newId); respaceSystem(d, 8);
  const bars = () => d.symbols.filter(s => s.type === 'bar').sort((a, b) => a.x - b.x).map(s => s.x);
  const b0 = bars();
  check('dört dolu ölçü, dört otomatik çizgi', b0.length, 4);
  // viyola 3. ölçüye bir dörtlük
  const v = { ...N(1, (b0[1] + b0[2]) / 2, 4), id: 'v3' };
  d.symbols.push(v);
  autoBarlines(d, newId); respaceSystem(d, 8);
  const b1 = bars();
  const inM = x => b1.filter(b => b < x).length; // kaçıncı ölçüde (0'dan)
  check('viyolanın notası 3. ölçüde kalır', inM(xOf(d, 'v3')), 2);
  check('viyolanın notası 3. ölçünün kemanıyla aynı vuruşta', buildEvents(d).find(e => e.syms[0] && e.syms[0].id === 'v3').time, 8);
  check('çizgi sayısı değişmez', b1.length, 4);
  // sonra 1. ölçüye yazılan nota 1. ölçüde, 3. ölçüdeki yerinde kalır
  d.symbols.push({ ...N(1, (8 + b1[0]) / 2, 4), id: 'v1' });
  autoBarlines(d, newId); respaceSystem(d, 8);
  const b2 = bars(), inM2 = x => b2.filter(b => b < x).length;
  check('1. ölçüye sonradan yazılan nota', [inM2(xOf(d, 'v1')), inM2(xOf(d, 'v3'))], [0, 2]);
  const snap = () => JSON.stringify(d.symbols.map(s => [s.id, s.x]));
  const before = snap(); autoBarlines(d, newId); respaceSystem(d, 8);
  check('çizgi ve dizgi yeniden uygulanınca yerler aynı', snap(), before);
  check('yer tutucular belgeye girmez', d.symbols.some(s => s.hold), false);
}

console.log(`Çok partili zaman: ${pass} geçti, ${fail} kaldı`);
if (fail) process.exit(1);
