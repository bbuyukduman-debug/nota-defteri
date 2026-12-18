// Porte başına iki ses (kapalı partisyon): zaman çizgileri, çalma, ölçü çizgisi, dizgi, çizim, MusicXML ve ses değiştirme.
import { newDoc, buildEvents, scoreEvents, scoreLanes, voiceOf, isMultiDoc } from '../js/model.js';
import { SCORE_TEMPLATES, applyTemplate } from '../js/scoretemplates.js';
import { autoBarlines, checkMeasures } from '../js/measures.js';
import { respaceSystem } from '../js/spacing.js';
import { renderSheet, layoutStaff, dropRedundantStems } from '../js/render.js';
import { toMusicXML } from '../js/musicxml.js';
import { setVoice, alignVoice2 } from '../js/edit.js';

let pass = 0, fail = 0;
const check = (n, g, w) => { if (JSON.stringify(g) === JSON.stringify(w)) pass++; else { fail++; console.log(`✗ ${n}\n   beklenen: ${JSON.stringify(w)}\n   gelen:    ${JSON.stringify(g)}`); } };

let id = 0;
const N = (staff, x, p, dur = 'q', voice = 1, extra = {}) => ({ id: 'n' + id++, type: 'note', staff, x, dur, heads: [{ p }], ...(voice === 2 ? { voice: 2 } : {}), ...extra });
const R = (staff, x, dur = 'q', voice = 1) => ({ id: 'r' + id++, type: 'rest', staff, x, dur, ...(voice === 2 ? { voice: 2 } : {}) });
const B = x => ({ id: 'b' + id++, type: 'bar', staff: 0, x, kind: 'single' });

/** Kapalı partisyon şablonundan boş eser (Batı perdeleriyle) */
function closed() {
  const d = applyTemplate(newDoc('scroll'), SCORE_TEMPLATES.find(t => t.name === 'SATB Kapalı Partisyon'));
  d.system = 'west';
  d.symbols.push({ id: 'ts', type: 'timesig', staff: 0, x: 6, num: 4, den: 4 });
  return d;
}

{ // soprano iki yarımlık, alto dört dörtlük; aynı x'teki iki ses akor sayılmaz
  const d = closed();
  d.symbols.push(
    N(0, 10, 6, 'h'), N(0, 10, 3, 'q', 2), N(0, 13, 2, 'q', 2), N(0, 16, 5, 'h'), N(0, 16, 4, 'q', 2), N(0, 19, 3, 'q', 2), B(22),
    N(1, 10, 4, 'w'), // bas tam nota (Fa anahtarı orta çizgi: Re3)
  );
  check('şeritler: üst portede iki ses, alt portede bir', scoreLanes(d), [{ staff: 0, voice: 1 }, { staff: 0, voice: 2 }, { staff: 1, voice: 1 }]);
  const { measures, lstreams } = scoreEvents(d);
  check('ölçü 4 vuruş (iki ses üst üste sayılmaz)', measures.map(m => m.beats), [4, 0]);
  check('2. ses kendi zamanında', lstreams[1].filter(e => e.kind === 'note').map(e => e.time), [0, 1, 2, 3]);
  const ev = buildEvents(d).filter(e => e.kind === 'note').map(e => [e.staff, e.voice || 1, e.time, e.pitches.map(p => p.midi)]);
  check('çalma: iki ses ayrı olaylar, doğru zaman ve perde', ev, [[0, 1, 0, [74]], [0, 2, 0, [69]], [1, 1, 0, [50]], [0, 2, 1, [67]], [0, 1, 2, [72]], [0, 2, 2, [71]], [0, 2, 3, [69]]]);
  check('ölçü denetimi: dolu', checkMeasures(d).filter(m => m.staff === 0).map(m => m.status)[0], 'ok');

  // çizim: 1. ses sap yukarı, 2. ses sap aşağı (perde kuralına rağmen)
  const lay = layoutStaff(d, 0);
  check('sap yönleri sese göre', d.symbols.filter(s => s.type === 'note' && s.staff === 0).map(s => [voiceOf(s), lay.geoms.get(s.id).dir]),
    [[1, 'up'], [2, 'down'], [2, 'down'], [1, 'up'], [2, 'down'], [2, 'down']]);
  dropRedundantStems(d);
  let ok = true; try { renderSheet(d, 80, {}); } catch (e) { ok = e.message; }
  check('çizilir', ok, true);

  // MusicXML: iki parti; üst partide 2. ses <backup> sonrası voice 2
  const xml = toMusicXML(d);
  check('MusicXML: iki parti', (xml.match(/<score-part /g) || []).length, 2);
  const p1 = xml.slice(xml.indexOf('<part id="P1">'), xml.indexOf('<part id="P2">'));
  const m1 = p1.slice(p1.indexOf('<measure number="1">'), p1.indexOf('</measure>'));
  check('MusicXML: 1. ses, geri dönüş, 2. ses', [(m1.match(/<voice>1<\/voice>/g) || []).length, /<backup><duration>\d+<\/duration><\/backup>/.test(m1), (m1.match(/<voice>2<\/voice>/g) || []).length], [2, true, 4]);
  const p2 = xml.slice(xml.indexOf('<part id="P2">'));
  check('MusicXML: tek sesli partide 2. ses yok', /<voice>2<\/voice>|<backup>/.test(p2), false);
}

{ // 2. ses yalnız bir ölçüde: öbür ölçüde saplar perde kuralıyla, MusicXML'de görünmez ilerleme
  const d = closed();
  d.symbols.push(N(0, 10, 7, 'w'), B(16), N(0, 18, 7, 'h'), N(0, 22, 2, 'h', 2), N(0, 22, 8, 'h'), N(0, 18, 3, 'h', 2), B(26));
  const lay = layoutStaff(d, 0);
  check('tek sesli ölçüde sap kuralı, iki seslide ses yönü', d.symbols.filter(s => s.type === 'note' && s.dur !== 'w').map(s => lay.geoms.get(s.id).dir), ['up', 'down', 'up', 'down']);
  const xml = toMusicXML(d);
  const p1 = xml.slice(xml.indexOf('<part id="P1">'), xml.indexOf('<part id="P2">'));
  const m1 = p1.slice(p1.indexOf('<measure number="1">'), p1.indexOf('<measure number="2">'));
  check('2. sesi olmayan ölçüde görünmez ilerleme', /<forward><duration>\d+<\/duration><voice>2<\/voice><\/forward>/.test(m1), true);
  check('2. ses ölçü susu yazılmaz', (m1.match(/<rest/g) || []).length, 0);
}

{ // otomatik ölçü çizgisi: 2. ses ölçüyü iki kez doldurmaz
  const d = closed();
  d.symbols.push(N(0, 10, 4), N(0, 13, 4), N(0, 16, 4), N(0, 19, 4), N(0, 10, 1, 'q', 2), N(0, 13, 1, 'q', 2), N(0, 16, 1, 'q', 2), N(0, 19, 1, 'q', 2), N(0, 22, 4));
  let n = 0;
  autoBarlines(d, () => 'ab' + n++);
  const bars = d.symbols.filter(s => s.type === 'bar');
  check('bir otomatik çizgi, 4. vuruştan sonra', [bars.length, bars[0] && bars[0].x > 19 && bars[0].x < 22], [1, true]);
}

{ // ortak dizgi: aynı vuruştaki iki ses aynı sütunda; 2. sesin kısa notaları araya girer
  const d = closed();
  d.symbols.push(N(0, 10, 6, 'h'), N(0, 10.3, 3, 'q', 2), N(0, 14, 2, 'q', 2), N(0, 15, 5, 'h'), N(0, 16, 4, 'h', 2), B(22));
  respaceSystem(d, 8, new Map(), { slack: false });
  const x = i => d.symbols.find(s => s.id === i).x;
  const ns = d.symbols.filter(s => s.type === 'note');
  check('aynı vuruş aynı sütun', [x(ns[0].id) === x(ns[1].id), x(ns[3].id) === x(ns[4].id)], [true, true]);
  check('sıra: 1. vuruş < 2. vuruş < 3. vuruş', x(ns[1].id) < x(ns[2].id) && x(ns[2].id) < x(ns[3].id), true);
}

{ // ses değiştirme: kiriş grubu birlikte, elle sap yönü kalkar
  const d = closed();
  d.symbols.push(N(0, 10, 4, '8', 1, { beam: 'k1', stem: 'down' }), N(0, 12, 5, '8', 1, { beam: 'k1' }), R(0, 14), N(0, 16, 2));
  const [a, b, r, c] = d.symbols.slice(-4);
  check('kirişli nota: grup birlikte 2. sese', [setVoice(d, [a.id], 2), voiceOf(a), voiceOf(b), a.stem, voiceOf(c)], [2, 2, 2, undefined, 1]);
  check('sus da sese geçer', [setVoice(d, [r.id], 2), voiceOf(r)], [1, 2]);
  check('1. sese geri: alan silinir', [setVoice(d, [a.id, r.id], 1), 'voice' in a, 'voice' in r], [3, false, false]);
}

{ // 2. ses ölçü ortasına yazılınca başa kaymaz: önüne 2. seste sus eklenir
  const d = closed();
  d.symbols.push(N(0, 10, 6), N(0, 13, 6), N(0, 16, 6), N(0, 19, 6), B(22));
  let k = 0; const nid = () => 'a' + k++;
  const v = N(0, 16, 2, 'q', 2); d.symbols.push(v);
  const r = alignVoice2(d, [v.id], nid);
  check('3. vuruşun altına: yarımlık sus', r.map(s => [s.type, s.dur, s.voice]), [['rest', 'h', 2]]);
  const t2 = scoreEvents(d).lstreams[1].filter(e => e.kind === 'note').map(e => e.time);
  check('nota 3. vuruşta', t2, [2]);
  const w = N(0, 19, 2, 'q', 2); d.symbols.push(w);
  check('ardından gelen nota: sus gerekmez', alignVoice2(d, [w.id], nid).length, 0);
  const d2 = closed();
  d2.symbols.push(N(0, 10, 6), N(0, 12, 6, '8'), N(0, 14, 6, '8'), N(0, 17, 6, 'h'), B(22));
  const u = N(0, 14.2, 2, '8', 2); d2.symbols.push(u);
  check('1,5 vuruş boşluk: dörtlük + sekizlik sus', alignVoice2(d2, [u.id], nid).map(s => s.dur), ['q', '8']);
  const d3 = closed();
  d3.symbols.push(N(0, 10, 6), N(0, 13, 6), B(16), N(0, 18, 6), N(0, 21, 6));
  const z = N(0, 18, 2, 'q', 2); d3.symbols.push(z);
  const r3 = alignVoice2(d3, [z.id], nid);
  check('2. ölçünün başına: 1. ölçü dolgu sayılır, sus yok', r3.length, 0);
}

{ // tek partili eserde de 2. ses: şeritler, zaman, çalma, MusicXML
  const d = newDoc('scroll'); d.system = 'west';
  d.symbols.push({ id: 'ts1', type: 'timesig', staff: 0, x: 6, num: 4, den: 4 }, N(0, 10, 6), N(0, 13, 6), N(0, 16, 6), N(0, 19, 6), B(22));
  check('2. ses yokken tek porte yolu', isMultiDoc(d), false);
  const v = N(0, 16, 2, 'h', 2); d.symbols.push(v);
  check('2. ses yazılınca şeritli yol', isMultiDoc(d), true);
  alignVoice2(d, [v.id], () => 'tr' + id++);
  check('tek porte: iki şerit', scoreLanes(d), [{ staff: 0, voice: 1 }, { staff: 0, voice: 2 }]);
  check('tek porte: 2. ses 3. vuruşta', scoreEvents(d).lstreams[1].filter(e => e.kind === 'note').map(e => e.time), [2]);
  check('tek porte: çalmada iki ses', buildEvents(d).filter(e => e.kind === 'note').map(e => [e.voice || 1, e.time]), [[1, 0], [1, 1], [1, 2], [2, 2], [1, 3]]);
  const xml = toMusicXML(d);
  check('tek porte MusicXML: tek parti, iki ses', [(xml.match(/<score-part /g) || []).length, /<voice>2<\/voice>/.test(xml), /<backup>/.test(xml)], [1, true, true]);
  let ok = true; try { renderSheet(d, 80, {}); } catch (e) { ok = e.message; }
  check('tek porte: çizilir', ok, true);
  setVoice(d, d.symbols.filter(s => s.voice === 2).map(s => s.id), 1);
  check('2. ses kalkınca tek porte yolu', isMultiDoc(d), false);
}

console.log(`İki ses: ${pass} geçti, ${fail} kaldı`);
if (fail) process.exit(1);
