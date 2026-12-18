// Zencir usûlü yazımı: parantezli usûl toplamı "(120/4) 16/4" ve kesik ölçü çizgisi (iç usûlleri ayırır, ölçüyü bitirmez)
import { recognizeGroup, createPDollar } from '../js/recognizer.js';
import { newDoc, parseTimeSigFull, tsExtra, tsTotalW } from '../js/model.js';
import { zonesFor, renderSheet } from '../js/render.js';
import { toMusicXML } from '../js/musicxml.js';
import { importMusicXML } from '../js/importxml.js';
import { checkMeasures, autoBarlines } from '../js/measures.js';
import { measureNumbers } from '../js/layout.js';
import { buildPrintDoc } from '../js/print.js';

let pass = 0, fail = 0;
function check(name, got, want) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  ok ? pass++ : fail++;
  if (!ok) console.log('BAŞARISIZ', name, 'beklenen', JSON.stringify(want), 'gelen', JSON.stringify(got));
}

// 1) klavyeyle yazım
check('parantezli toplam', parseTimeSigFull('(120/4) 16/4'), { num: 16, den: 4, total: { num: 120, den: 4 } });
check('boşluklu', parseTimeSigFull(' ( 88 / 4 )16/4 '), { num: 16, den: 4, total: { num: 88, den: 4 } });
check('yalnız ölçü', parseTimeSigFull('20/4'), { num: 20, den: 4, total: null });
check('bozuk toplam', parseTimeSigFull('(120/3) 16/4'), null);
check('toplam genişliği', [tsTotalW({ num: 16, den: 4 }), tsTotalW({ num: 16, den: 4, total: { num: 120, den: 4 } })], [0, 5.75]);
check('tsExtra toplamı da sayar', tsExtra({ num: 16, den: 4, total: { num: 88, den: 4 } }), 4.5);

// Zencir'in ilk iki bölümü gibi: 16/4 (8 + 8, ortada kesik çizgi) | 20/4 (4 + 8 + 8)
function zencir() {
  const d = newDoc('scroll');
  let n = 1; const nid = () => 's' + (n++);
  let x = 7.5;
  d.symbols.push({ id: nid(), type: 'timesig', staff: 0, x: 6, num: 16, den: 4, total: { num: 120, den: 4 } });
  const notes = k => { for (let i = 0; i < k; i++) { d.symbols.push({ id: nid(), type: 'note', staff: 0, x: x += 2, dur: 'q', dots: 0, hasStem: true, heads: [{ p: 4 }] }); } };
  const bar = kind => d.symbols.push({ id: nid(), type: 'bar', staff: 0, x: x += 1.5, kind });
  x = zonesFor(d, 0).musicStart;
  notes(8); bar('dashed'); notes(8); bar('single');
  d.symbols.push({ id: nid(), type: 'timesig', staff: 0, x: x += 1.5, num: 20, den: 4 });
  notes(4); bar('dashed'); notes(8); bar('dashed'); notes(8); bar('final');
  return { d, nid };
}

// 2) satır başı genişler, çizimde parantez ve kesik çizgi var
{
  const { d } = zencir();
  const z = zonesFor(d, 0);
  check('satır başı ölçü alanı toplamla genişler', z.timeEnd - z.timeStart >= 3.4 + 5.75 - 0.01, true);
  const rs = renderSheet(d, 200, {}), svg = rs.svg + rs.heads;
  check('toplam rakamı çizilir', />120</.test(svg) && />16</.test(svg), true);
  check('parantezler çizilir', (svg.match(/stroke-width="0\.16" stroke-linecap="round"/g) || []).length >= 2, true);
  check('kesik çizgi çizilir', (svg.match(/stroke-dasharray="0\.55 0\.4"/g) || []).length, 3);
}

// 3) ölçü denetimi: kesik çizgi ölçüyü bitirmez
{
  const { d, nid } = zencir();
  const ms = checkMeasures(d);
  check('iki ölçü (16/4 ve 20/4)', ms.map(m => [m.beats, m.expected, m.status]), [[16, 16, 'ok'], [20, 20, 'ok']]);
  check('ölçü numaraları kesik çizgide artmaz', measureNumbers(d).map(m => m.n), [1, 2]);
  const before = d.symbols.length;
  autoBarlines(d, nid);
  check('otomatik çizgi eklenmez', d.symbols.length, before);
  // kesik çizgi tek başına: 16/4'te 8 vuruştan sonra ölçü sürüyor, otomatik çizgi 16'da gelir
  const e = newDoc('scroll');
  let k = 1; const eid = () => 'e' + (k++);
  e.symbols.push({ id: eid(), type: 'timesig', staff: 0, x: 6, num: 16, den: 4 });
  let x = zonesFor(e, 0).musicStart;
  for (let i = 0; i < 8; i++) e.symbols.push({ id: eid(), type: 'note', staff: 0, x: x += 2, dur: 'q', dots: 0, hasStem: true, heads: [{ p: 4 }] });
  e.symbols.push({ id: eid(), type: 'bar', staff: 0, x: x += 1.5, kind: 'dashed' });
  for (let i = 0; i < 9; i++) e.symbols.push({ id: eid(), type: 'note', staff: 0, x: x += 2, dur: 'q', dots: 0, hasStem: true, heads: [{ p: 4 }] });
  autoBarlines(e, eid);
  const autos = e.symbols.filter(s => s.type === 'bar' && s.auto);
  const sixteenth = e.symbols.filter(s => s.type === 'note')[15];
  check('otomatik çizgi 16. vuruştan sonra', autos.length === 1 && autos[0].x > sixteenth.x, true);
}

// 4) basılı sayfa: ölçü numarası kesik çizgide artmaz
{
  const { d } = zencir();
  const p = buildPrintDoc(d);
  check('basılı sayfada üç kesik çizgi', p.symbols.filter(s => s.type === 'bar' && s.kind === 'dashed').length, 3);
}

// 5) MusicXML: kesik çizgi "dashed", sonraki parça sayılmaz; toplam yazı olarak; geri okununca aynı
{
  const { d } = zencir();
  const xml = toMusicXML(d);
  check('dashed bar-style', (xml.match(/<bar-style>dashed<\/bar-style>/g) || []).length, 3);
  check('implicit ölçüler', (xml.match(/implicit="yes"/g) || []).length, 3);
  check('usûl toplamı yazısı', /<words>\(120\/4\)<\/words>/.test(xml), true);
  const back = importMusicXML(xml, 200).doc;
  check('geri okuma: kesik çizgiler', back.symbols.filter(s => s.type === 'bar' && s.kind === 'dashed').length, 3);
  const ts = back.symbols.filter(s => s.type === 'timesig');
  check('geri okuma: toplam', ts.map(t => [t.num, t.den, t.total || null]), [[16, 4, { num: 120, den: 4 }], [20, 4, null]]);
  check('geri okuma: toplam yazı olarak gelmez', back.symbols.some(s => s.type === 'text' && /120/.test(s.text)), false);
  check('geri okuma: ölçüler', checkMeasures(back).map(m => m.status), ['ok', 'ok']);
}

// 6) kalemle kesik çizgi: aynı doğrultuda kısa dik parçalar
{
  const pd = createPDollar();
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const j = (a = 0.03) => (rnd() - 0.5) * 2 * a;
  const seg = (x, y0, y1) => { const o = []; const n = Math.ceil((y1 - y0) / 0.08); for (let k = 0; k <= n; k++) o.push({ x: x + j(), y: y0 + (y1 - y0) * k / n + j() }); return o; };
  const ctx = { notes: [], symbols: [], pd, headerEnd: -10, zones: { keyStart: 2, keyEnd: 3, timeEnd: 5 } };
  const kind = r => (r && r.ops[0] && r.ops[0].symbol ? `${r.ops[0].symbol.type}:${r.ops[0].symbol.kind || r.ops[0].symbol.dur}` : 'yok');
  check('dört parça', kind(recognizeGroup([[0, 0.8], [1.2, 2], [2.4, 3.2], [3.5, 4]].map(([a, b]) => seg(20, a, b)), ctx)), 'bar:dashed');
  check('üç parça', kind(recognizeGroup([[-0.1, 0.9], [1.5, 2.5], [3.1, 4.1]].map(([a, b]) => seg(20, a, b)), ctx)), 'bar:dashed');
  check('iki uzun parça', kind(recognizeGroup([[0.1, 1.6], [2.4, 3.9]].map(([a, b]) => seg(20, a, b)), ctx)), 'bar:dashed');
  check('düz çizgi tek çizgi kalır', kind(recognizeGroup([seg(20, -0.1, 4.1)], ctx)), 'bar:single');
  check('porteyi geçmeyen parçalar değil', kind(recognizeGroup([[0.2, 0.8], [1.1, 1.7]].map(([a, b]) => seg(20, a, b)), ctx)) === 'bar:dashed', false);
  check('kaymış parçalar değil', kind(recognizeGroup([[0, 1], [1.5, 2.5], [3, 4]].map(([a, b], i) => seg(20 + i * 0.6, a, b)), ctx)) === 'bar:dashed', false);
  // sapsız başın yanında: sonradan çekilen sap olabilir
  const near = { ...ctx, notes: [{ id: 'n1', x: 20.4, dur: 'q', heads: [{ x: 20.4, y: 3, p: 2 }], hasStem: false, tip: null, artic: [] }] };
  check('sapsız başın yanında değil', kind(recognizeGroup([[0.1, 1.6], [2.4, 3.9]].map(([a, b]) => seg(20, a, b)), near)) === 'bar:dashed', false);
}

console.log(`zencir: ${pass} geçti, ${fail} kaldı`);
if (fail) process.exit(1);
