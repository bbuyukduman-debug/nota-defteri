// Metronom ve giriş sayımı (perform.js): tıkların yeri, ölçü başı vurgusu, vuruş birimi.
import { newDoc, buildEvents, expandRepeats } from '../js/model.js';
import { clickTimes, countInClicks, beatUnit } from '../js/perform.js';

let pass = 0, fail = 0;
const check = (n, g, w) => { if (JSON.stringify(g) === JSON.stringify(w)) pass++; else { fail++; console.log(`✗ ${n}\n   beklenen: ${JSON.stringify(w)}\n   gelen:    ${JSON.stringify(g)}`); } };
const r3 = v => Math.round(v * 1000) / 1000;

// items: 'q','8','h' nota; '|' ölçü çizgisi; [num, den] ölçü işareti; { text } tempo yazısı yok
function doc(items, system = 'west', tempo = 60) {
  const d = newDoc();
  d.system = system;
  d.tempo = tempo;
  let x = 12, k = 0;
  for (const it of items) {
    const id = 's' + k++;
    if (it === '|') d.symbols.push({ id, type: 'bar', kind: 'single', staff: 0, x });
    else if (Array.isArray(it)) d.symbols.push({ id, type: 'timesig', num: it[0], den: it[1], staff: 0, x });
    else d.symbols.push({ id, type: 'note', staff: 0, x, dur: it, dots: 0, heads: [{ p: 4, acc: null }] });
    x += 3;
  }
  return d;
}
const ev = d => buildEvents(d);
const fmt = cs => cs.map(c => (c.strong ? 'S' : 'w') + r3(c.start));

check('4/4 dörtlük', beatUnit(4, 4), 1);
check('3/8 sekizlik', beatUnit(3, 8), 0.5);
check('6/8 noktalı dörtlük', beatUnit(6, 8), 1.5);
check('12/8 noktalı dörtlük', beatUnit(12, 8, 'west'), 1.5);
check('9/8 AEU aksak: sekizlik', beatUnit(9, 8, 'aeu'), 0.5);
check('9/8 Batı: noktalı dörtlük', beatUnit(9, 8, 'west'), 1.5);
check('ölçüsüz 4/4 sayılır', beatUnit(undefined, undefined), 1);

{ // 2/4, iki ölçü, tempo 60
  const d = doc([[2, 4], 'q', 'q', '|', 'h']);
  const d2 = doc([[2, 4], 'q', 'q', '|', 'h'], 'west', 120);
  check('2/4 iki ölçü: ölçü başları güçlü', fmt(clickTimes(ev(d), 60)), ['S0', 'w1', 'S2', 'w3']);
  check('ortadan başlama: saniyeler oradan sayılır', fmt(clickTimes(ev(d), 60, 2)), ['S0', 'w1']);
  check('tempo 120 yarı süre', fmt(clickTimes(ev(d2), 120)), ['S0', 'w0.5', 'S1', 'w1.5']);
}
{ // eksik ilk ölçü (anacrusis) ölçü sonuna hizalanır
  const d = doc([[3, 4], 'q', '|', 'q', 'q', 'q']);
  check('anacrusis: tek zayıf tık, sonra güçlü', fmt(clickTimes(ev(d), 60)), ['w0', 'S1', 'w2', 'w3']);
}
{ // 6/8: iki vuruş
  const d = doc([[6, 8], '8', '8', '8', '8', '8', '8']);
  check('6/8 iki tık', fmt(clickTimes(ev(d), 60)), ['S0', 'w1.5']);
}
{ // 9/8 AEU: dokuz sekizlik tık
  const d = doc([[9, 8], '8', '8', '8', '8', '8', '8', '8', '8', '8'], 'aeu');
  check('9/8 AEU dokuz tık', clickTimes(ev(d), 60, 0, { system: 'aeu' }).length, 9);
}
{ // ölçü işareti değişince vuruş birimi değişir
  const d = doc([[2, 4], 'q', 'q', '|', [3, 8], '8', '8', '8']);
  check('2/4 → 3/8', fmt(clickTimes(ev(d), 60)), ['S0', 'w1', 'S2', 'w2.5', 'w3']);
}
{ // tekrar açılınca tıklar da tekrarlanır
  const d = doc([[2, 4], 'q', 'q', '|']);
  d.symbols[d.symbols.length - 1].kind = 'repEnd';
  const e = expandRepeats(d);
  check('tekrarda dört tık', fmt(clickTimes(e, 60)), ['S0', 'w1', 'S2', 'w3']);
}
{ // giriş sayımı
  const d = doc([[3, 4], 'q', 'q', 'q']);
  const c = countInClicks(ev(d), 60);
  check('3/4 sayım üç tık, üç saniye', [r3(c.sec), fmt(c.clicks)], [3, ['S0', 'w1', 'w2']]);
  const c2 = countInClicks(ev(doc(['q', 'q'], 'west', 120)), 120);
  check('ölçü işaretsiz 4/4, tempo 120', [r3(c2.sec), c2.clicks.length], [2, 4]);
}
check('boş eser tık yok', clickTimes([], 60), []);

console.log(`metronom: ${pass} geçti, ${fail} kaldı`);
if (fail) process.exit(1);
