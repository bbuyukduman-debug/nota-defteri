// Ölçü süresi denetimi, hatırlatma arızaları ve sap yönü.
import { newDoc } from '../js/model.js';
import { checkMeasures, describeMeasure, courtesyAccs, autoBarlines } from '../js/measures.js';
import { layoutStaff, renderSheet } from '../js/render.js';
import { toMusicXML } from '../js/musicxml.js';
import { importMusicXML } from '../js/importxml.js';

let pass = 0, fail = 0;
const check = (n, g, w) => { if (JSON.stringify(g) === JSON.stringify(w)) pass++; else { fail++; console.log(`✗ ${n}\n   beklenen: ${JSON.stringify(w)}\n   gelen:    ${JSON.stringify(g)}`); } };

// Küçük yazım dili: '4/4' ölçü işareti, '|' ölçü çizgisi, '/' yeni satır,
// nota: süre (w h q 8 16 32) + '.' nokta + 'r' sus + '3' üçleme + 'g' çarpmalı; ör. 'q.', '8r', '83'
function doc(src, opts = {}) {
  const d = newDoc();
  d.system = opts.system || 'aeu';
  let staff = 0, x = 10, id = 0, tup = 0, tupN = 0;
  for (const tok of src.trim().split(/\s+/)) {
    if (/^\d+\/\d+$/.test(tok)) { const [num, den] = tok.split('/').map(Number); d.symbols.push({ id: 't' + id++, type: 'timesig', staff, x, num, den }); x += 2.6; continue; }
    if (tok === '|') { d.symbols.push({ id: 'b' + id++, type: 'bar', staff, x, kind: 'single' }); x += 1.2; continue; }
    if (tok === '/') { staff++; while (d.staves.length <= staff) d.staves.push({ clef: 'treble' }); x = 10; continue; }
    const m = tok.match(/^(w|h|q|8|16|32)(\.*)(r?)(3?)(g?)$/);
    if (!m) throw new Error('bilinmeyen: ' + tok);
    const s = { id: 'n' + id++, type: m[3] ? 'rest' : 'note', staff, x, dur: m[1], dots: m[2].length };
    if (!m[3]) s.heads = [{ p: 4, acc: null }];
    if (m[4]) { if (tupN === 0) tup++; s.tuplet = 'T' + tup; tupN = (tupN + 1) % 3; }
    if (m[5]) s.graces = [{ p: 6, acc: null }, { p: 5, acc: null }];
    d.symbols.push(s); x += 2.4;
  }
  while (d.staves.length <= staff) d.staves.push({ clef: 'treble' });
  return d;
}
const st = src => checkMeasures(doc(src)).map(m => m.status);

// ---- süre ----
check('4/4 tam', st('4/4 q q q q | h h |'), ['ok', 'ok']);
check('4/4 fazla', st('4/4 q q q q q | h h |'), ['over', 'ok']);
check('4/4 eksik (kapalı)', st('4/4 q q | q q q q | q q q |'), ['pickup', 'ok', 'under']);
check('ortadaki eksik ölçü', st('4/4 q q q q | q q | q q q q |'), ['ok', 'under', 'ok']);
check('noktalı', st('4/4 h. q | q. 8 h |'), ['ok', 'ok']);
check('çift nokta', st('4/4 h.. 8 | w |'), ['ok', 'ok']);
check('sus', st('3/4 qr q q | hr q |'), ['ok', 'ok']);
check('üçleme', st('2/4 83 83 83 q | q q |'), ['ok', 'ok']);
check('yarım üçleme eksik', st('2/4 q q | 83 83 q | q q |'), ['ok', 'under', 'ok']);
check('çarpmalar süreye girmez', st('4/4 qg q qg q | w |'), ['ok', 'ok']);
check('9/8 (AEU usûl)', st('9/8 q q 8 q q | q. q. q. |'), ['ok', 'ok']);
check('ölçü değişimi', st('4/4 w | 3/4 h q | q q q |'), ['ok', 'ok', 'ok']);
check('anacrusis', st('4/4 q | q q q q | q q q |'), ['pickup', 'ok', 'ok']);
check('anacrusis tamamlanmazsa son eksik', st('4/4 q | q q q q | q q |'), ['pickup', 'ok', 'under']);
check('yazılmakta olan son ölçü', st('4/4 q q q q | q q'), ['ok', 'open']);
check('yazılmakta olan son ölçü fazla', st('4/4 q q q q | w q'), ['ok', 'over']);
check('ölçü işareti yok', st('q q q | q'), ['free', 'free']);
check('satır sonunda çizgi yoksa ölçü sürer', st('4/4 q q / q q | w |'), ['ok', 'ok']);
const segs = checkMeasures(doc('4/4 q q / q q |'))[0].segs.map(s => [s.staff, s.toBar != null]);
check('satırlara bölünen ölçü iki parça', segs, [[0, false], [1, true]]);
check('açıklama fazla', describeMeasure(checkMeasures(doc('4/4 q q q q 8 |'))[0]), 'Ölçü: 4½ / 4 vuruş — ½ vuruş fazla');
check('açıklama eksik', describeMeasure(checkMeasures(doc('4/4 w | q q q |'))[1]), 'Ölçü: 3 / 4 vuruş — 1 vuruş eksik');
check('açıklama 9/8', describeMeasure(checkMeasures(doc('9/8 q q 8 q q |'))[0]), 'Ölçü: 4½ / 4½ vuruş');

// ---- çizim: bant yalnız denetim açıkken ve yalnız hatalı ölçüde ----
const bad = doc('4/4 q q q q q | h h | q q q |');
const svgOn = renderSheet(bad, 60, { checkMeasures: true }).staffSvgs.join('');
check('fazla ölçü bandı', (svgOn.match(/class="mcheck over"/g) || []).length, 1);
check('eksik ölçü bandı', (svgOn.match(/class="mcheck under"/g) || []).length, 1);
check('denetim kapalıyken bant yok', /mcheck/.test(renderSheet(bad, 60, {}).staffSvgs.join('')), false);

// ---- hatırlatma arızası ----
function accDoc(heads, key) {
  const d = newDoc(); d.system = 'aeu'; d.courtesy = true;
  if (key) d.symbols.push({ id: 'k', type: 'keysig', staff: 0, x: 3.8, accs: key });
  let x = 10;
  heads.forEach((h, i) => {
    if (h === '|') { d.symbols.push({ id: 'b' + i, type: 'bar', staff: 0, x, kind: 'single' }); x += 1.2; return; }
    d.symbols.push({ id: 'n' + i, type: 'note', staff: 0, x, dur: 'q', dots: 0, heads: [{ p: h[0], acc: h[1] || null }], ...(h[2] ? { tie: true } : {}) });
    x += 2.6;
  });
  return d;
}
const cmap = d => [...courtesyAccs(d)].map(([id, l]) => id + ':' + l.map(c => c.p + c.acc).join(','));
check('önceki ölçüde diyez → natürel hatırlatma', cmap(accDoc([[6, 'sharp'], '|', [6]])), ['n2:6natural']);
{ const off = accDoc([[6, 'sharp'], '|', [6]]); delete off.courtesy; check('hatırlatma arızaları kapalıyken yok', cmap(off), []); }
check('aynı ölçüde hatırlatma yok', cmap(accDoc([[6, 'sharp'], [6]])), []);
check('bir sonraki ölçüde yalnız ilk nota', cmap(accDoc([[6, 'sharp'], '|', [6], [6]])), ['n2:6natural']);
check('iki ölçü sonra yok', cmap(accDoc([[6, 'sharp'], '|', [5], '|', [6]])), []);
check('başka oktav etkilenmez', cmap(accDoc([[6, 'sharp'], '|', [13]])), []);
check('yazılıysa hatırlatma yok', cmap(accDoc([[6, 'sharp'], '|', [6, 'natural']])), []);
// donanım: si koma bemolü (p 4); önceki ölçüde natürel yazıldıysa → koma bemolü hatırlatması
check('donanıma dönüş (AEU koma)', cmap(accDoc([[4, 'natural'], '|', [4]], [{ p: 4, acc: 'b1' }])), ['n2:4b1']);
check('donanımla aynı arıza yazılmışsa yok', cmap(accDoc([[4, 'b1'], '|', [4]], [{ p: 4, acc: 'b1' }])), []);
check('bağ devamında yok', cmap(accDoc([[6, 'd5', true], '|', [6]])), []);
const cd = accDoc([[6, 'b4'], '|', [6]]);
const g = layoutStaff(cd, 0, courtesyAccs(cd)).geoms.get('n2');
check('çizimde parantezli arıza', g.accPos.map(a => [a.acc, a.paren]), [['natural', true]]);
check('çizimde parantez', /<path d="M[^"]+Q[^"]+" fill="none" stroke="currentColor" stroke-width="0.09"/.test(renderSheet(cd, 60, {}).staffSvgs.join('')), true);
const cx = toMusicXML(cd);
check('MusicXML: parantezli arıza', /<accidental cautionary="yes" parentheses="yes">natural<\/accidental>/.test(cx), true);
const back = importMusicXML(cx, 60).doc.symbols.filter(s => s.type === 'note').map(s => s.heads[0].acc);
check('MusicXML geri: hatırlatma yazılı arızaya dönmez', back, ['b4', null]);

// ---- sap yönü ----
const stem = ps => {
  const d = newDoc();
  d.symbols.push({ id: 'a', type: 'note', staff: 0, x: 10, dur: 'q', dots: 0, heads: ps.map(p => ({ p, acc: null })) });
  return layoutStaff(d, 0).geoms.get('a').dir;
};
check('sap: orta çizginin altı yukarı', stem([2]), 'up');
check('sap: orta çizgi aşağı', stem([4]), 'down');
check('sap: orta çizginin üstü aşağı', stem([7]), 'down');
check('sap: ek çizgi altı yukarı', stem([-3]), 'up');
check('sap: akorda en uzak nota (aşağı)', stem([3, 9]), 'down');
check('sap: akorda en uzak nota (yukarı)', stem([-1, 5]), 'up');
const bd = newDoc();
[[2, 'a'], [8, 'b'], [9, 'c']].forEach(([p, id], i) => bd.symbols.push({ id, type: 'note', staff: 0, x: 10 + i * 2.4, dur: '8', dots: 0, beam: 'B', heads: [{ p, acc: null }] }));
const bl = layoutStaff(bd, 0);
check('kirişli grupta ortak yön', ['a', 'b', 'c'].map(id => bl.geoms.get(id).dir), ['down', 'down', 'down']);

// ---- otomatik ölçü çizgisi ----
{
  let k = 0;
  const nid = () => 'a' + (k++);
  const bars = d => d.symbols.filter(s => s.staff === 0 && s.type !== 'timesig').sort((a, b) => a.x - b.x).map(s => s.type === 'bar' ? (s.auto ? '¦' : '|') : 'n').join('');
  const d = doc('4/4 q q q q q q');
  autoBarlines(d, nid);
  check('ölçü dolunca çizgi', bars(d), 'nnnn¦nn');
  d.symbols.push(...doc('q q').symbols.map((s, i) => ({ ...s, id: 'x' + i, x: 30 + i * 2.4 })));
  autoBarlines(d, nid);
  check('ikinci ölçü dolunca ikinci çizgi', bars(d), 'nnnn¦nnnn¦');
  const first = d.symbols.find(s => s.auto).id;
  autoBarlines(d, nid);
  check('yeniden hesaplamada kimlik korunur', d.symbols.find(s => s.auto).id, first);
  check('sonraki notayla çakışmaz', (() => { const r = d.symbols.filter(s => s.staff === 0 && s.type !== 'timesig').sort((a, b) => a.x - b.x); return r.every((s, i) => i === 0 || s.x - r[i - 1].x > 0.9); })(), true);
  d.symbols.push({ id: 'ins', type: 'note', staff: 0, x: 11.2, dur: 'q', dots: 0, heads: [{ p: 4, acc: null }] });
  autoBarlines(d, nid);
  check('araya nota: çizgiler kayar', bars(d), 'nnnn¦nnnn¦n');
  check('ölçü denetimi temiz', checkMeasures(d).map(m => m.status), ['ok', 'ok', 'open']);
}
{
  const nid = (() => { let k = 0; return () => 'b' + (k++); })();
  const bars = d => d.symbols.filter(s => s.staff === 0 && s.type !== 'timesig').sort((a, b) => a.x - b.x).map(s => s.type === 'bar' ? (s.auto ? '¦' : '|') : 'n').join('');
  const p = doc('4/4 q | q q q q q q q q');
  autoBarlines(p, nid);
  check('anacrusis: elle çizgiden sonra sayım', bars(p), 'n|nnnn¦nnnn¦');
  const o = doc('4/4 q q q q q | q q q q');
  autoBarlines(o, nid);
  check('fazla vuruşlu ölçü bölünmez (kırmızı kalır)', [bars(o), checkMeasures(o)[0].status], ['nnnnn|nnnn¦', 'over']);
  const r = doc('4/4 q q q q q');
  autoBarlines(r, nid);
  const auto = r.symbols.find(s => s.auto);
  r.symbols.push({ id: 'hand', type: 'bar', staff: 0, x: auto.x + 0.1, kind: 'double' });
  autoBarlines(r, nid);
  check('elle çizgi otomatik çizginin yerini alır', bars(r), 'nnnn|n');
  const t = doc('4/4 q q q q q');
  autoBarlines(t, nid);
  t.symbols.find(s => s.auto).kind = 'repEnd';
  autoBarlines(t, nid);
  check('türü değişen çizgi sabit', t.symbols.filter(s => s.type === 'bar').map(s => [s.kind, !!s.auto]), [['repEnd', false]]);
  const f = doc('q q q q q q');
  check('ölçü işareti yoksa yok', autoBarlines(f, nid), false);
  const u = doc('9/8 q q 8 q q q. q. q.');
  autoBarlines(u, nid);
  check('9/8', bars(u), 'nnnnn¦nnn¦');
  const l = doc('4/4 q q / q q q');
  autoBarlines(l, nid);
  check('satır geçişi', l.symbols.filter(s => s.auto).map(s => s.staff), [1]);
}

// ---- n'leme oranları: 5'leme (5 onaltılık = 1 vuruş), 6'lama, 7'leme, eski üçleme ----
{
  const nlet = (n, dur, count) => {
    const d = doc('4/4 q q q |');
    for (let k = 0; k < count; k++) d.symbols.push({ id: 'x' + k, type: 'note', staff: 0, x: 20 + k * 1.2, dur, dots: 0, heads: [{ p: 4, acc: null }], tuplet: 'N', ...(n !== 3 ? { tupletN: n } : {}) });
    d.symbols.find(s => s.type === 'bar').x = 31;
    return checkMeasures(d)[0].status;
  };
  check("5'leme onaltılık: ölçü tam", nlet(5, '16', 5), 'ok');
  check("6'lama onaltılık: ölçü tam", nlet(6, '16', 6), 'ok');
  check("7'leme onaltılık: ölçü tam", nlet(7, '16', 7), 'ok');
  check('tupletN yok = üçleme', nlet(3, '8', 3), 'ok');
  check("4'leme sekizlik (3 sekizlik süresinde) ölçüyü doldurmaz", nlet(4, '8', 4), checkMeasures(doc('4/4 q q q 8 8 8 |'))[0].status);
}
// otomatik ölçü çizgisi sonraki notaları kaydırınca içinden geçilen çatal uzar, ucu yazıldığı notada kalır
{
  const nid = (() => { let k = 0; return () => 'h' + (k++); })();
  const d = doc('4/4 q q q q q q');
  const n5 = d.symbols.filter(s => s.type === 'note')[4];
  const gap = 23.0 - n5.x;
  d.symbols.push({ id: 'hp', type: 'hairpin', staff: 0, x: 15, endX: 23.0, kind: 'cresc', place: 'below' },
    { id: 'hq', type: 'hairpin', staff: 0, x: 12, endX: 16, kind: 'dim', place: 'below' },
    { id: 'hr', type: 'hairpin', staff: 0, x: 24.6, endX: 27, kind: 'dim', place: 'below' });
  const r0 = d.symbols.find(s => s.id === 'hr').x;
  autoBarlines(d, nid);
  const hp = d.symbols.find(s => s.id === 'hp'), hq = d.symbols.find(s => s.id === 'hq'), hr = d.symbols.find(s => s.id === 'hr');
  check('içinden geçilen çatal uzar (ucu notada kalır)', [hp.x, Math.round((hp.endX - n5.x) * 100) / 100], [15, Math.round(gap * 100) / 100]);
  check('önceki çatal değişmez', [hq.x, hq.endX], [12, 16]);
  check('sonraki çatal kayar, boyu korunur', [hr.x > r0, Math.round((hr.endX - hr.x) * 100) / 100], [true, 2.4]);
}
// sıkışık yazılmış kirişli onaltılıklar (0,8'den yakın) akor değildir: ölçüde ikisi de sayılır
{
  const d = newDoc();
  d.symbols.push({ id: 't', type: 'timesig', staff: 0, x: 9, num: 1, den: 4 },
    { id: 'a', type: 'note', staff: 0, x: 12, dur: '8', dots: 0, beam: 'B', heads: [{ p: 6, acc: null }] },
    { id: 'b', type: 'note', staff: 0, x: 13.0, dur: '16', dots: 0, beam: 'B', heads: [{ p: 5, acc: null }] },
    { id: 'c', type: 'note', staff: 0, x: 13.7, dur: '16', dots: 0, beam: 'B', heads: [{ p: 4, acc: null }] },
    { id: 'bar', type: 'bar', staff: 0, x: 14.8, kind: 'single' },
    { id: 'k1', type: 'note', staff: 0, x: 16, dur: 'q', dots: 0, heads: [{ p: 2, acc: null }] },
    { id: 'k2', type: 'note', staff: 0, x: 16.3, dur: 'q', dots: 0, heads: [{ p: 4, acc: null }] });
  check('kirişte sıkışık onaltılıklar akor sayılmaz; kirişsiz yakın notalar akordur', checkMeasures(d).map(m => m.beats), [1, 1]);
}

console.log(`\nÖlçü denetimi: ${pass} geçti, ${fail} kaldı`);
process.exit(fail ? 1 : 0);
