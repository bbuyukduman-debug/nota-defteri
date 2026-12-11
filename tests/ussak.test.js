// Samsung kaydı 11.12 (Uşşak Şarkı, 5/8): gerçek mürekkeple tanıma sorunları. Mürekkep tests/data/ussak-20261211.json'da
// (kayıttaki sıra numarasıyla). Yanlış tanınanlar: si'ye yazılan koma bemolü donanımı do'ya gidiyordu; birlikte yazılan 5/8
// hiç tanınmıyordu; küçük "3" 5'leme sanılıyordu; 1./2. son parantezi kiriş (notalar sekizliğe dönüyordu), akor, 4'leme,
// natürel, senyö sanılıyordu; tek "1"/"2" arıza ya da coda sanılıyordu; tekrar noktaları dörtlük sus oluyordu; ölçü
// çizgisinden sonraki dörtlük "7/1" ölçüsü oluyordu; kısa saplı iki kirişli sekizlik akor oluyordu; arızalarıyla önce
// yazılan başlar, saplar gelmeden dörtlük/birlik olarak tanınıyordu.
import fs from 'node:fs';
import { recognizeGroup, createPDollar, awaitingStems } from '../js/recognizer.js';

let pass = 0, fail = 0;
const check = (n, g, w) => { if (JSON.stringify(g) === JSON.stringify(w)) pass++; else { fail++; console.log(`✗ ${n}\n   beklenen: ${JSON.stringify(w)}\n   gelen:    ${JSON.stringify(g)}`); } };
const fx = JSON.parse(fs.readFileSync(new URL('./data/ussak-20261211.json', import.meta.url), 'utf8'));
const ink = i => fx[i].ink.map(s => s.map(([x, y]) => ({ x, y })));
const pd = createPDollar();
const ZONES = { keyStart: 3.4, keyEnd: 7.4, timeStart: 7.4, timeEnd: 10.8, musicStart: 10.8 };
const base = { symbols: [], pd, system: 'aeu', headerEnd: -10, bars: [], barsInfo: [], voltas: [] };
const rec = (i, ctx = {}) => recognizeGroup(ink(i), { notes: [], ...base, ...ctx });
const header = i => rec(i, { headerEnd: 10.8, zones: ZONES });
const ops = r => r.ops.map(o => o.op === 'addSymbol' ? o.symbol.type + (o.symbol.n ? ':' + o.symbol.n : '') + (o.symbol.num ? `:${o.symbol.num}/${o.symbol.den}` : '') + (o.symbol.kind ? ':' + o.symbol.kind : '')
  : o.op === 'addNotes' ? o.notes.map(n => n.dur + n.heads.map(h => h.p).join('+')).join(' ') : o.op + (o.n ? ':' + o.n : '') + (o.p != null ? '@' + o.p : '') + (o.acc ? ':' + o.acc : ''));

// donanım: küçük yazılmış koma bemolü halkası si çizgisinde (p=4). (Türü kişisel şablonlarla koma bemolü çıkar;
// yerleşik şablonlarla bazısı natürel: burada yalnız perdesi denetlenir)
for (const i of ['667', '669', '671', '673']) check(`küçük bemol donanımı si'de (${i})`, header(i).ops.map(o => o.op + '@' + o.p), ['keysig@4']);
// 5/8 tek seferde (5'in tepe çizgisi ayrı hamle, dar yazılmış: "1" + çizgi sanılmasın)
check('5/8 birlikte (674)', ops(header('674')), ['timesig:5/8']);
check('5/8 birlikte (675)', ops(header('675')), ['timesig:5/8']);
check('tek 5 (676)', ops(header('676')), ['timesig:5/null']);

// üçleme: iki kirişli grubun ikincisinin üstündeki küçük "3"
{
  const notes = [];
  for (const i of ['681', '682']) {
    for (const n of rec(i).ops.find(o => o.op === 'addNotes').notes) {
      notes.push({ id: 'n' + notes.length, x: n.x, dur: n.dur, beam: 'b' + i, hasStem: true, stemDir: 'down', tip: { x: n.x - 0.56, y: (8 - n.heads[0].p) / 2 + 3.5 }, artic: [],
        heads: n.heads.map(h => ({ x: n.x, y: (8 - h.p) / 2, p: h.p })) });
    }
  }
  check('küçük "3" üçleme (683)', ops(rec('683', { notes })), ['tuplet:3']);
}

// 1./2. son: parantez + rakam (kopuk kanca, uzun kanca, bayraklı "1") ve tek rakam
for (const i of ['721', '722', '723', '724']) check(`parantezli 1. son (${i})`, ops(rec(i)), ['volta:1']);
for (const i of ['727', '729']) check(`tek "1" (${i})`, ops(rec(i)), ['volta:1']);
for (const i of ['735', '737', '740', '741']) check(`tek "2" (${i})`, ops(rec(i)), ['volta:2']);
check('kıvrık "2" coda değil (738)', ops(rec('738')).some(o => o.startsWith('nav')), false);
// yalnız parantez: altındaki aşağı saplı notalar kirişlenmez (sap ucu ters yönde parantez hizasına düşse de)
{
  const notes = [178, 180, 182, 184, 190, 192, 194, 196, 204].map((x, k) => ({ id: 'p' + k, x, dur: '32', beam: 'b', hasStem: true, stemDir: 'down', tip: { x: x - 0.56, y: 1 + 3.5 }, artic: [], heads: [{ x, y: 1, p: 6 }] }));
  const r = rec('726', { notes });
  check('yalnız parantez kiriş değil (726)', [ops(r), !!r.bracket], [[], true]);
  check('yalnız parantez var olan sona uzunluk verir', ops(rec('726', { notes, voltas: [{ id: 'v', x: 177, endX: null, n: 1 }] })), ['modify']);
}

// tekrar noktaları: çizgiden ~1,5 aralık uzakta da tekrar; çizgi yoksa sus değil
{
  const d = ink('794').flat(), cx = d.reduce((a, q) => a + q.x, 0) / d.length;
  check('tekrar noktaları uzak çizgi (794)', ops(rec('794', { barsInfo: [{ id: 'b', x: cx + 1.6, kind: 'single' }] })), ['modify']);
  check('tekrar noktaları çizgisiz sus değil (794)', ops(rec('794')), []);
}

// ölçü çizgisinden sonra dörtlük (çizgi başlı): 7/1 ölçüsü değil
{
  const d = ink('846').flat(), minX = Math.min(...d.map(q => q.x));
  check('çizgiden sonra dörtlük (846)', ops(rec('846', { bars: [minX - 1], barsInfo: [{ id: 'b', x: minX - 1, kind: 'single' }] })), ['q6']);
}

// kısa (kıl gibi ince) saplı iki kirişli sekizlik akor değil
check('kısa saplı kirişli iki sekizlik (707)', ops(rec('707')), ['84 85']);

// arızalarıyla önce yazılan başlar: saplar gelene kadar bekle; saplar yazılınca bekleme
check('arızalı başlar sapsız: bekle (815)', awaitingStems(ink('815')), true);
check('arızalı başlar sapsız: bekle (818)', awaitingStems(ink('818')), true);
check('saplar ve kiriş yazılmış: bekleme (822)', awaitingStems(ink('822')), false);

console.log(`\nUşşak kaydı (11.12): ${pass} geçti, ${fail} kaldı`);
if (fail) process.exit(1);
