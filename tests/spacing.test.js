// Sabit nota aralığı: yazım ekranında notalar süreye göre dizilir.
import { newDoc } from '../js/model.js';
import { respaceRow, rowSignature, noteAdvance } from '../js/spacing.js';

let pass = 0, fail = 0;
const check = (n, g, w) => { if (JSON.stringify(g) === JSON.stringify(w)) pass++; else { fail++; console.log(`✗ ${n}\n   beklenen: ${JSON.stringify(w)}\n   gelen:    ${JSON.stringify(g)}`); } };
const near = (n, g, w, e = 0.01) => { check(n, Math.abs(g - w) < e, true); if (Math.abs(g - w) >= e) console.log(`   ${g} ≠ ${w}`); };
const START = 12;

function row(items) {
  const d = newDoc();
  let id = 0;
  for (const it of items) d.symbols.push({ id: 's' + id++, staff: 0, ...it });
  return d;
}
const note = (x, dur = 'q', extra = {}) => ({ type: 'note', x, dur, dots: 0, heads: [{ p: 4, acc: null }], ...extra });
const xs = d => d.symbols.filter(s => s.type !== 'text' && s.type !== 'hairpin').map(s => +s.x.toFixed(2));

// aynı notalar dar da yazılsa geniş de yazılsa aynı yere oturur
{
  const a = row([note(20), note(22), note(24), note(26)]);
  const b = row([note(20), note(30), note(41), note(55)]);
  respaceRow(a, 0, START); respaceRow(b, 0, START);
  check('dar ve geniş yazım aynı', xs(a), xs(b));
  near('dörtlük payı 3,9', a.symbols[1].x - a.symbols[0].x, 3.9);
  near('ilk nota satır başından', a.symbols[0].x, START + 1.3);
}
// süreye göre pay: uzun nota daha geniş
{
  check('16 < 8 < 4 < 2 < 1', ['16', '8', 'q', 'h', 'w'].map(dur => noteAdvance({ type: 'note', dur, dots: 0 })).every((v, i, arr) => i === 0 || v > arr[i - 1]), true);
  const d = row([note(20, 'h'), note(21, '8'), note(22, '8')]);
  respaceRow(d, 0, START);
  near('ikilik sonrası pay', d.symbols[1].x - d.symbols[0].x, 2.2 + 1.7 * Math.sqrt(2));
  near('sekizlik sonrası pay', d.symbols[2].x - d.symbols[1].x, 2.2 + 1.7 * Math.sqrt(0.5));
}
// sıra yazılan yere göre korunur
{
  const d = row([note(30, 'q', { heads: [{ p: 2, acc: null }] }), note(20, 'q', { heads: [{ p: 6, acc: null }] })]);
  respaceRow(d, 0, START);
  check('soldaki önce', d.symbols[1].x < d.symbols[0].x, true);
}
// akor tek sütun, aynı kirişteki sıkışık notalar ayrı
{
  const d = row([note(20), note(20.4, 'q', { heads: [{ p: 7, acc: null }] }), note(25, '16', { beam: 'B' }), note(25.5, '16', { beam: 'B' })]);
  respaceRow(d, 0, START);
  check('akor aynı x', d.symbols[0].x === d.symbols[1].x, true);
  check('kirişteki iki nota ayrı', d.symbols[3].x - d.symbols[2].x > 2, true);
}
// arızalı notaya solda yer, ölçü çizgisi notadan sonra
{
  const d = row([note(20), note(22, 'q', { heads: [{ p: 4, acc: 'flat' }] }), { type: 'bar', x: 23, kind: 'single' }, note(24)]);
  respaceRow(d, 0, START);
  near('arıza payı', d.symbols[1].x - d.symbols[0].x, 3.9 + 1.3);
  near('çizgi', d.symbols[2].x, d.symbols[1].x + 3.9 + 0.2);
  near('çizgiden sonraki nota', d.symbols[3].x, d.symbols[2].x + 1.4);
}
// yazılar ve çatal komşu notalarla birlikte kayar; çatalın ucu yazıldığı notada kalır
{
  const d = row([note(20), note(30), note(40), { type: 'text', x: 30.5, text: 'p' }, { type: 'hairpin', x: 20, endX: 40, kind: 'cresc' }]);
  respaceRow(d, 0, START);
  const [n0, n1, n2, t, h] = d.symbols;
  near('yazı notayla', t.x - n1.x, 0.5 * 3.9 / 10);
  near('çatal başı', h.x, n0.x);
  near('çatal ucu', h.endX, n2.x);
}
// mürekkep notayla birlikte kayar
{
  const d = row([note(30, 'q', { ink: [[[30, 1], [31, 2]]] })]);
  respaceRow(d, 0, START);
  near('mürekkep kayması', d.symbols[0].ink[0][0][0], d.symbols[0].x);
}
// başka satırlar ve satır başı donanımı yerinde
{
  const d = row([{ type: 'keysig', x: 4, accs: [{ p: 8, acc: 'flat' }] }, note(40), { type: 'note', staff: 1, x: 50, dur: 'q', dots: 0, heads: [{ p: 4, acc: null }] }]);
  d.staves.push({ clef: 'treble' });
  respaceRow(d, 0, START);
  check('satır başı donanım', d.symbols[0].x, 4);
  check('öbür satır', d.symbols[2].x, 50);
}
// ikinci kez dizmek bir şey değiştirmez; imza konumu da içerir
{
  const d = row([note(20), note(31, '8'), { type: 'bar', x: 35, kind: 'single' }, note(44, 'h')]);
  respaceRow(d, 0, START);
  const sig = rowSignature(d, 0, START);
  check('ikinci dizme', respaceRow(d, 0, START), false);
  check('imza aynı', rowSignature(d, 0, START), sig);
  d.symbols[1].x += 2;
  check('kayınca imza değişir', rowSignature(d, 0, START) !== sig, true);
}

console.log(`\nSabit aralık: ${pass} geçti, ${fail} kaldı`);
if (fail) process.exit(1);
