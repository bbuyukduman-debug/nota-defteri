// Toplu düzenleme: kement, kopyala/yapıştır, toplu silme, diyatonik ve kromatik (AEU koma / Batı yarım ses) transpoze.
import { newDoc, buildEvents, migrate } from '../js/model.js';
import { lassoTest, pointInPolygon, copySymbols, pasteSymbols, pasteSpot, deleteSymbols, expandSelection, transposeDiatonic, transposeChromatic, spell, pitchUnits, pitchDragStart, pitchDragApply, dragSteps, measureIndexAt, measureBounds, measureCount, measureRangeIds, measureRangeCut, insertMeasures, removeMeasures, moveMeasures, measureGapAt, repeatMeasures, setStems, moveSymbols, excerptDoc, transposeWithKey, shiftKeyMap, shiftPitch, intervalOf, widenAt } from '../js/edit.js';
import { respaceRow, EMPTY_MEASURE } from '../js/spacing.js';
import { layoutStaff, dropRedundantStems } from '../js/render.js';

let pass = 0, fail = 0;
const check = (n, g, w) => { if (JSON.stringify(g) === JSON.stringify(w)) pass++; else { fail++; console.log(`✗ ${n}\n   beklenen: ${JSON.stringify(w)}\n   gelen:    ${JSON.stringify(g)}`); } };

// ---- kement ----
const sq = [{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 4 }, { x: 0, y: 4 }];
check('çokgen içi', [pointInPolygon({ x: 2, y: 2 }, sq), pointInPolygon({ x: 5, y: 2 }, sq)], [true, false]);
const closed = lassoTest([{ x: 0, y: 0 }, { x: 6, y: 0 }, { x: 6, y: 6 }, { x: 3, y: 3 }, { x: 0, y: 6 }, { x: 0.3, y: 0.4 }]);
check('kapalı kement: çentik dışarıda', [closed({ x: 1, y: 2 }), closed({ x: 3, y: 5 })], [true, false]);
const drag = lassoTest([{ x: 0, y: 0 }, { x: 2, y: 1 }, { x: 8, y: 5 }]);
check('açık çizgi: dikdörtgen', [drag({ x: 7, y: 1 }), drag({ x: 9, y: 1 })], [true, false]);

// ---- örnek belge: kirişli iki sekizlik, üçleme, legato, bağ ----
function sample() {
  const d = newDoc(); d.system = 'aeu';
  const S = d.symbols;
  S.push({ id: 'a', type: 'note', staff: 0, x: 10, dur: '8', dots: 0, beam: 'b1', heads: [{ p: 2, acc: null }] });
  S.push({ id: 'b', type: 'note', staff: 0, x: 12, dur: '8', dots: 0, beam: 'b1', heads: [{ p: 3, acc: 'b1' }], tie: true });
  S.push({ id: 'c', type: 'note', staff: 0, x: 14.5, dur: 'q', dots: 0, heads: [{ p: 3, acc: null }] });
  S.push({ id: 'bar', type: 'bar', staff: 0, x: 16.5, kind: 'single' });
  S.push({ id: 'd', type: 'note', staff: 0, x: 18, dur: '8', dots: 0, tuplet: 't1', heads: [{ p: 4, acc: null }] });
  S.push({ id: 'e', type: 'note', staff: 0, x: 20, dur: '8', dots: 0, tuplet: 't1', heads: [{ p: 5, acc: null }] });
  S.push({ id: 'f', type: 'note', staff: 0, x: 22, dur: '8', dots: 0, tuplet: 't1', heads: [{ p: 6, acc: null }] });
  S.push({ id: 'sl', type: 'slur', staff: 0, x: 0, from: 'a', to: 'c' });
  d.nextId = 100;
  return d;
}
const byId = (d, id) => d.symbols.find(s => s.id === id);

// ---- kopyala / yapıştır ----
{
  const d = sample();
  check('seçim legatoyu kapsar', [...expandSelection(d, ['a', 'b', 'c'])].sort(), ['a', 'b', 'c', 'sl']);
  check('yalnız bir ucu seçiliyse legato eklenmez', [...expandSelection(d, ['a', 'b'])].sort(), ['a', 'b']);
  const clip = copySymbols(d, ['a', 'b', 'c']);
  check('pano: 3 nota + legato', clip.syms.map(s => s.type).sort(), ['note', 'note', 'note', 'slur']);
  check('pano: göreli x', clip.syms.filter(s => s.type === 'note').every(s => s.x >= 0) && clip.width > 4, true);
  const json = JSON.stringify(clip); // depolamaya yazılıp okunabilir
  const before = d.symbols.length;
  const ids = pasteSymbols(d, JSON.parse(json), 0, 17);
  check('yapıştırılan sayısı', [ids.length, d.symbols.length - before], [4, 4]);
  const added = d.symbols.filter(s => ids.includes(s.id));
  check('yeni kimlikler', added.every(s => !['a', 'b', 'c', 'sl'].includes(s.id)), true);
  const an = added.filter(s => s.type === 'note').sort((p, q) => p.x - q.x);
  check('kiriş grubu yenilendi', [an[0].beam === an[1].beam, an[0].beam !== 'b1', !!an[0].beam], [true, true, true]);
  const sl = added.find(s => s.type === 'slur');
  check('legato yeni notalara bağlı', [sl.from, sl.to], [an[0].id, an[2].id]);
  check('bağ korunur', an[1].tie, true);
  check('yapıştırma yeri', an[0].x > 17 && an[0].x < 19, true);
  check('sağdakiler kaydı', byId(d, 'd').x > an[2].x + 0.5 && byId(d, 'bar').x === 16.5, true);
  check('sıra: çizgi, yapıştırılanlar, üçleme', d.symbols.filter(s => s.type !== 'slur').sort((p, q) => p.x - q.x).map(s => ids.includes(s.id) ? '*' : s.id).join(''), 'abcbar***def');
  // iki kez yapıştırınca gruplar ayrı
  const ids2 = pasteSymbols(d, clip, 0, 40);
  const b2 = d.symbols.filter(s => ids2.includes(s.id) && s.beam).map(s => s.beam);
  check('ikinci yapıştırma ayrı kiriş', b2[0] !== an[0].beam && b2[0] === b2[1], true);
}
{
  const d = sample();
  const clip = copySymbols(d, ['d', 'e', 'f']);
  const ids = pasteSymbols(d, clip, 1, 12);
  const t = d.symbols.filter(s => ids.includes(s.id));
  check('başka satıra yapıştır', [d.staves.length >= 2, t.every(s => s.staff === 1)], [true, true]);
  const ids3 = pasteSymbols(d, clip, d.staves.length, 12);
  check('son satırın altına yapıştır: satır açılır', d.symbols.find(s => s.id === ids3[0]).staff < d.staves.length, true);
  check('üçleme grubu yenilendi', new Set(t.map(s => s.tuplet)).size === 1 && t[0].tuplet !== 't1', true);
  check('başka satırdakiler kaymadı', byId(d, 'd').x, 18);
  check('donanım kopyalanmaz', copySymbols({ ...d, symbols: [{ id: 'k', type: 'keysig', staff: 0, x: 4, accs: [] }] }, ['k']), null);
}


// ---- yapıştırma yeri: ölçünün düzeni bozulmaz ----
function bars2() {
  const d = newDoc(); d.system = 'aeu';
  let x = 10, n = 0;
  const N = (p, dur = 'q', extra = {}) => { d.symbols.push({ id: 'q' + n++, type: 'note', staff: 0, x, dur, dots: 0, heads: [{ p, acc: null }], ...extra }); x += dur === '8' ? 2 : 2.8; };
  const B = () => { d.symbols.push({ id: 'q' + n++, type: 'bar', staff: 0, x, kind: 'single' }); x += 1.4; };
  N(2); N(3); N(4); N(5); B();
  N(6, '8', { beam: 'bA' }); N(5, '8', { beam: 'bA' }); N(4, '8', { beam: 'bA' }); N(3, '8', { beam: 'bA' }); N(2, 'h'); B();
  N(4, 'w'); B();
  d.nextId = 500;
  return d;
}
const seq = d => d.symbols.filter(s => s.staff === 0 && s.type !== 'slur').sort((a, b) => a.x - b.x).map(s => s.type === 'bar' ? '|' : s.beam ? 'b' : 'n').join('');
{
  // bütün ölçü (çizgisiyle) kopyalanıp 2. ölçünün ortasına (kirişin içine) dokunuldu
  const d = bars2();
  const clip = copySymbols(d, ['q0', 'q1', 'q2', 'q3', 'q4']);
  const x = pasteSpot(d, clip, 0, 28.2, 9); // ölçünün sağ yarısı → ölçünün arkasına
  pasteSymbols(d, clip, 0, x);
  check('bütün ölçü: ölçüler bölünmez', seq(d), 'nnnn|bbbbn|nnnn|n|');
  // sol yarıya dokunulursa ölçünün önüne
  const d2 = bars2();
  pasteSymbols(d2, clip, 0, pasteSpot(d2, clip, 0, 25.5, 9));
  check('bütün ölçü: ölçünün önüne', seq(d2), 'nnnn|nnnn|bbbbn|n|');
  const d3 = bars2();
  pasteSymbols(d3, clip, 0, pasteSpot(d3, clip, 0, 9.5, 9));
  check('bütün ölçü: satırın başına', seq(d3), 'nnnn|nnnn|bbbbn|n|');
  const d4 = bars2();
  pasteSymbols(d4, clip, 0, pasteSpot(d4, clip, 0, 34.5, 9));
  check('bütün ölçü: son ölçünün önüne', seq(d4), 'nnnn|bbbbn|nnnn|n|');
  const d5 = copySymbols(d, ['q4', 'q5', 'q6']); // çizgiyle başlayan pano
  const d6 = bars2();
  pasteSymbols(d6, d5, 0, pasteSpot(d6, d5, 0, 32.5, 9));
  check('çizgiyle başlayan pano: çizginin önüne', seq(d6), 'nnnn|bbbbn|bb|n|');
}
{
  // çizgisiz notalar kirişin içine: kiriş ikiye ayrılır, yapıştırılanların üstünden geçmez
  const d = bars2();
  const clip = copySymbols(d, ['q0', 'q1']);
  const x = pasteSpot(d, clip, 0, 25.4, 9);
  const ids = pasteSymbols(d, clip, 0, x);
  const beamed = d.symbols.filter(s => s.beam).sort((a, b) => a.x - b.x);
  const pasted = d.symbols.filter(s => ids.includes(s.id));
  check('notalar iki nota arasına', seq(d), 'nnnn|bbnnbbn|n|');
  check('kiriş ikiye ayrıldı', [beamed[0].beam === beamed[1].beam, beamed[1].beam !== beamed[2].beam, beamed[2].beam === beamed[3].beam], [true, true, true]);
  check('kiriş yapıştırılanları aşmıyor', beamed.filter(s => s.beam === beamed[0].beam).every(s => s.x < Math.min(...pasted.map(p => p.x))), true);
}
{
  // akorun ve üçlemenin içine girilmez
  const d = sample();
  const clip = copySymbols(d, ['c']);
  const x = pasteSpot(d, clip, 0, 20.4, 9); // üçlemenin ortası
  check('üçlemenin içine girilmez', x < 18 || x > 22, true);
  d.symbols.push({ id: 'ch', type: 'note', staff: 0, x: 12.3, dur: '8', dots: 0, heads: [{ p: 6, acc: null }] });
  const x2 = pasteSpot(d, clip, 0, 12.15, 9);
  check('akorun içine girilmez', x2 < 12 || x2 > 12.3, true);
}

// ---- silme ----
{
  const d = sample();
  deleteSymbols(d, ['a', 'e']);
  check('toplu sil + yarım kalan legato gider', d.symbols.map(s => s.id), ['b', 'c', 'bar', 'd', 'f']);
}

// ---- diyatonik ----
{
  const d = sample();
  byId(d, 'c').graces = [{ p: 5, acc: 'd1' }];
  transposeDiatonic(d, ['b', 'c'], 2);
  check('diyatonik: başlar ve çarpmalar', [byId(d, 'b').heads[0], byId(d, 'c').heads[0].p, byId(d, 'c').graces[0]], [{ p: 5, acc: 'b1' }, 5, { p: 7, acc: 'd1' }]);
  check('diyatonik: seçilmeyen değişmez', byId(d, 'a').heads[0].p, 2);
}

// ---- yazım (spell) ----
check('AEU yazım: Re+0', spell(pitchUnits(29, null, 'aeu'), 'aeu'), { d: 29, acc: 'natural' });
check('AEU: Mi koma bemolü konumu', pitchUnits(30, 'b1', 'aeu'), 4 * 53 + 17);
check('AEU: Si + 4 koma = Do (bakiye)', spell(4 * 53 + 49 + 4, 'aeu', 1), { d: 35, acc: 'natural' });
check('AEU: Fa + 5 koma = Sol bakiye bemolü (en küçük arıza)', spell(4 * 53 + 22 + 5, 'aeu', 1), { d: 32, acc: 'b4' });
check('AEU: Fa + 8 koma = Sol koma bemolü', spell(4 * 53 + 22 + 8, 'aeu', 1), { d: 32, acc: 'b1' });
check('Batı: Do + 1 (çıkış) = Do diyez', spell(4 * 12 + 1, 'west', 1), { d: 28, acc: 'sharp' });
check('Batı: Re - 1 (iniş) = Re bemol', spell(4 * 12 + 1, 'west', -1), { d: 29, acc: 'flat' });

// ---- kromatik transpoze (AEU) ----
// sol anahtarı: p = d - 30 (p 0 = Mi4, p 4 = Si4)
const sounding = d => buildEvents(d).filter(e => e.kind === 'note').map(e => e.pitches.map(p => Math.round(p.midi * 100) / 100));
{
  // Rast dizisinden: Sol La Si(koma bemolü) Do  → +9 koma (tanini) → La Si(koma♭→?) ...
  const d = newDoc(); d.system = 'aeu';
  d.symbols.push({ id: 'k', type: 'keysig', staff: 0, x: 3.8, accs: [{ p: 4, acc: 'b1' }, { p: 8, acc: 'b1' }] }); // si ve mi koma bemolü (Segâh/Hüzzam tipi)
  [[-1], [0], [2], [3], [4]].forEach(([p], i) => d.symbols.push({ id: 'n' + i, type: 'note', staff: 0, x: 10 + i * 2.5, dur: 'q', dots: 0, heads: [{ p, acc: null }] }));
  const before = sounding(d);
  transposeChromatic(d, ['n0', 'n1', 'n2', 'n3', 'n4'], 9);
  const after = sounding(d);
  check('AEU +9 koma: her ses bir tanini yukarı', after.map((m, i) => Math.round((m[0] - before[i][0]) * 100)), before.map(() => 204));
  // Si koma bemolü (p 4, donanımda) + 9 → Do diyez değil: Do koma diyezi? Si(49)-1=48 +9 = 57 = Do(53)+4 → Do bakiye diyezi
  check('AEU +9: Si♭1 → Do bakiye diyezi (yazılı)', d.symbols.find(s => s.id === 'n4').heads[0], { p: 5, acc: 'sharp' });
  check('AEU +9: Re → Mi koma bemolü: donanımda, arıza yazılmaz', d.symbols.find(s => s.id === 'n0').heads[0], { p: 0, acc: null });
}
{
  // ölçü içi arıza: seçilmeyen sonraki notanın sesi korunur
  const d = newDoc(); d.system = 'aeu';
  d.symbols.push({ id: 'x', type: 'note', staff: 0, x: 10, dur: 'q', dots: 0, heads: [{ p: 3, acc: 'sharp' }] }); // Re bakiye diyezi
  d.symbols.push({ id: 'y', type: 'note', staff: 0, x: 13, dur: 'q', dots: 0, heads: [{ p: 3, acc: null }] });    // ölçü içinde diyezli Re
  const before = sounding(d);
  transposeChromatic(d, ['x'], -4);
  check('AEU -4: Re♯ → Re (natürel, ölçüde gerekmez)', d.symbols[0].heads[0], { p: 3, acc: null });
  check('seçilmeyen notanın sesi korunur', sounding(d)[1], before[1]);
  check('seçilmeyen notaya arıza eklendi', d.symbols[1].heads[0].acc, 'sharp');
}
{
  // çarpmalar ve akor
  const d = newDoc(); d.system = 'aeu';
  d.symbols.push({ id: 'c', type: 'note', staff: 0, x: 12, dur: 'q', dots: 0, graces: [{ p: 2, acc: null }], heads: [{ p: 0, acc: null }, { p: 4, acc: null }] });
  const before = sounding(d);
  transposeChromatic(d, ['c'], 22); // dörtlü (22 koma)
  check('AEU dörtlü: akor', sounding(d)[0].map((m, i) => Math.round((m - before[0][i]) * 100)), [498, 498]);
  check('AEU dörtlü: çarpma da kayar', d.symbols[0].graces[0].p, 5);
}
{
  // Batı yarım ses
  const d = newDoc(); d.system = 'west';
  [0, 1, 2].forEach(i => d.symbols.push({ id: 'w' + i, type: 'note', staff: 0, x: 10 + i * 3, dur: 'q', dots: 0, heads: [{ p: i, acc: null }] }));
  const before = sounding(d);
  transposeChromatic(d, ['w0', 'w1', 'w2'], 1);
  check('Batı +1 yarım ses', sounding(d).map((m, i) => Math.round((m[0] - before[i][0]) * 100)), [100, 100, 100]);
  check('Batı +1: Mi → Fa, Fa → Fa♯', [d.symbols[0].heads[0], d.symbols[1].heads[0]], [{ p: 1, acc: null }, { p: 1, acc: 'sharp' }]);
  transposeChromatic(d, ['w0', 'w1', 'w2'], -1);
  check('Batı geri: sesler eski hali', sounding(d), before);
}
{
  // tersine çevrilebilirlik ve belge biçimi (migrate) korunur
  const d = sample();
  const s0 = sounding(d);
  transposeChromatic(d, ['a', 'b', 'c', 'd', 'e', 'f'], 13);
  transposeChromatic(d, ['a', 'b', 'c', 'd', 'e', 'f'], -13);
  check('AEU +13 / -13 sesleri geri getirir', sounding(d), s0);
  check('belge biçimi değişmedi', migrate(JSON.parse(JSON.stringify(d))).version, 2);
}


// ---- kalemle sürükleyerek perde ----
{
  const d = newDoc('scroll');
  d.symbols.push({ id: 'a', type: 'note', staff: 0, x: 5, dur: 'q', heads: [{ p: 2, acc: 'b4' }, { p: 4 }] });
  d.symbols.push({ id: 'b', type: 'note', staff: 0, x: 7, dur: 'q', heads: [{ p: 6 }], graces: [{ p: 7 }] });
  check('basamak: yarım aralık = 1, yukarı artı', [dragSteps(-0.5), dragSteps(0.74), dragSteps(0.1), dragSteps(-1.3)], [1, -1, 0, 3]);
  const s1 = pitchDragStart(d, ['a'], 4);
  pitchDragApply(d, s1, 2);
  check('akorda yalnız tutulan baş oynar, arıza korunur', d.symbols[0].heads, [{ p: 2, acc: 'b4' }, { p: 6 }]);
  pitchDragApply(d, s1, -1);
  check('ilk perdeye göre uygulanır', d.symbols[0].heads.map(h => h.p), [2, 3]);
  pitchDragApply(d, s1, 0);
  const s2 = pitchDragStart(d, ['a', 'b']);
  pitchDragApply(d, s2, -2);
  check('seçili notaların hepsi (çarpmalarıyla) oynar', [d.symbols[0].heads.map(h => h.p), d.symbols[1].heads[0].p, d.symbols[1].graces[0].p], [[0, 2], 4, 5]);
}


// ---- ölçü seçimi, ekleme, kaldırma ----
{
  const mk = () => {
    const d = newDoc('scroll');
    let id = 0;
    const n = (x, p) => d.symbols.push({ id: 'n' + (++id), type: 'note', staff: 0, x, dur: 'h', heads: [{ p }] });
    d.symbols.push({ id: 'ts', type: 'timesig', staff: 0, x: 4, num: 2, den: 2 });
    n(6, 4); d.symbols.push({ id: 'b1', type: 'bar', staff: 0, x: 8, kind: 'single', auto: true });
    n(10, 5); d.symbols.push({ id: 'b2', type: 'bar', staff: 0, x: 12, kind: 'single' });
    n(14, 6); d.symbols.push({ id: 'tx', type: 'text', staff: 0, x: 14.2, place: 'above', text: 'Meyan' });
    d.symbols.push({ id: 'b3', type: 'bar', staff: 0, x: 16, kind: 'final' });
    d.symbols.push({ id: 'sl', type: 'slur', staff: 0, from: 'n2', to: 'n3' });
    d.nextId = 100;
    return d;
  };
  const START = 5, newId = (d => () => 'x' + (d.k = (d.k || 0) + 1))({});
  let d = mk();
  check('ölçü sırası', [measureIndexAt(d, 0, 6), measureIndexAt(d, 0, 9), measureIndexAt(d, 0, 12), measureIndexAt(d, 0, 15), measureIndexAt(d, 0, 20)], [0, 1, 1, 2, 3]);
  check('ölçü sınırları', [measureBounds(d, 0, 0, START), measureBounds(d, 0, 2, START), measureBounds(d, 0, 3, START)], [{ x0: 5, x1: 8 }, { x0: 12, x1: 16 }, { x0: 16, x1: null }].map(o => ({ ...o, x1: o.x1 == null ? Infinity : o.x1 })));
  check('ölçü sayısı (son çizgiden sonra bir şey yok)', measureCount(d, 0), 3);
  check('ölçü aralığı: içerik + kapanış çizgisi, iki ucu seçili yay', [...measureRangeIds(d, 0, 1, 2, START)].sort(), ['b2', 'b3', 'n2', 'n3', 'sl', 'tx']);
  check('ilk ölçü: ölçü işareti alınmaz', [...measureRangeIds(d, 0, 0, 0, START)].sort(), ['b1', 'n1']);
  // kısmi seçim: dokunulan unsura kadar (ya da ondan başlayarak); yayın bir ucu dışarıda kalırsa yay alınmaz
  check('kısmi: 1. ölçüden 3. ölçüdeki notaya kadar', [...measureRangeCut(d, 0, 0, 2, START, { x: 14, side: 'end' })].sort(), ['b1', 'b2', 'n1', 'n2', 'n3', 'sl', 'tx']);
  check('kısmi: 2. ölçüdeki notaya kadar, kapanış çizgisi yok', [...measureRangeCut(d, 0, 0, 1, START, { x: 10, side: 'end' })].sort(), ['b1', 'n1', 'n2']);
  check('kısmi: geriye, 2. ölçüdeki notadan 3. ölçünün sonuna', [...measureRangeCut(d, 0, 2, 1, START, { x: 10, side: 'start' })].sort(), ['b2', 'b3', 'n2', 'n3', 'sl', 'tx']);
  check('kısmi değilse aralığın tamamı', [...measureRangeCut(d, 0, 1, 2, START, null)].sort(), [...measureRangeIds(d, 0, 1, 2, START)].sort());
  check('kısmi: yayın ucu dışarıda', [...measureRangeCut(d, 0, 2, 1, START, { x: 13, side: 'start' })].includes('sl'), false);

  const ins = insertMeasures(d, 0, 1, 2, 4, START, newId);
  const x = id => d.symbols.find(s => s.id === id).x;
  check('ekleme: iki yeni çizgi, sonrası 8 kayar', [ins.length, x('n1'), x('b1'), x('n2'), x('b2'), x('tx'), x('b3')], [2, 6, 8, 18, 20, 22.2, 24]);
  check('ekleme: yeni çizgiler elle çizilmiş sayılır, baştaki otomatik çizgi sabitlenir', [d.symbols.filter(s => ins.includes(s.id)).map(s => [s.x, s.kind, !!s.auto]), !!d.symbols.find(s => s.id === 'b1').auto], [[[12, 'single', false], [16, 'single', false]], false]);
  check('ekleme sonrası ölçü sayısı', measureCount(d, 0), 5);

  const gone = removeMeasures(d, 0, 1, 2, START);
  check('kaldırma: boş iki ölçü gider, sonrası geri kayar', [gone, x('n2'), x('b2'), x('b3'), measureCount(d, 0)], [2, 10, 12, 16, 3]);

  d = mk();
  removeMeasures(d, 0, 1, 1, START);
  check('dolu ölçü kaldırma: nota, çizgi ve yayı gider', [d.symbols.map(s => s.id).sort(), x('n3'), x('b3')], [['b1', 'b3', 'n1', 'n3', 'ts', 'tx'], 10, 12]);
  d = mk();
  removeMeasures(d, 0, 0, 0, START);
  check('ilk ölçüyü kaldırma: ölçü işareti kalır', [d.symbols.some(s => s.id === 'ts'), x('n2'), x('b2')], [true, 7, 9]);

  // ölçü taşıma
  d = mk();
  check('bırakma sınırı: en yakın çizgi', [measureGapAt(d, 0, 5.4, START), measureGapAt(d, 0, 11, START), measureGapAt(d, 0, 30, START)], [0, 2, 3]);
  check('yerinde bırakma: değişiklik yok', [moveMeasures(d, 0, 1, 1, 1, START), moveMeasures(d, 0, 1, 1, 2, START), x('n2')], [null, null, 10]);
  const r1 = moveMeasures(d, 0, 0, 0, 2, START);
  check('ilk ölçü sağa: yer değiştirir, ölçü işareti kalır', [r1, x('n1'), x('b1'), x('n2'), x('b2'), x('ts'), !!d.symbols.find(s => s.id === 'b1').auto], [{ a: 1, b: 1 }, 10, 12, 7, 9, 4, false]);
  d = mk();
  const r2 = moveMeasures(d, 0, 2, 2, 0, START);
  check('son ölçü başa: yazı ve yay onunla gider, bitiş çizgisi sonda kalır', [r2, x('n3'), x('tx'), x('b3'), x('n1'), x('n2'), x('b2'), d.symbols.find(s => s.id === 'b3').kind, d.symbols.find(s => s.id === 'b2').kind, d.symbols.some(s => s.id === 'sl')], [{ a: 0, b: 0 }, 7, 7.2, 9, 10, 14, 16, 'single', 'final', true]);
  d = mk();
  check('iki ölçü birlikte başa', [moveMeasures(d, 0, 1, 2, 0, START), x('n2'), x('n3'), x('n1'), x('b1')], [{ a: 0, b: 1 }, 7, 11, 14, 16]);

  // resim için alıntı belgesi: ortadaki ölçü, anahtar/donanım/ölçü başta, künyesiz
  d = mk();
  d.staves[0].clef = 'bass';
  d.symbols.push({ id: 'ks', type: 'keysig', staff: 0, x: 3.8, accs: [{ p: 4, acc: 'b1' }] });
  const ex = excerptDoc(d, [...measureRangeIds(d, 0, 1, 1, START)], () => START);
  check('alıntı: fa anahtarı, donanım, ölçü, nota ve kapanış çizgisi; künyesiz',
    [ex.excerpt, ex.title, ex.layout, ex.staves[0].clef, ex.symbols.map(s => s.type).sort(), ex.symbols.find(s => s.type === 'keysig').accs[0].acc, ex.symbols.find(s => s.type === 'note').heads[0].p],
    [true, '', 'scroll', 'bass', ['bar', 'keysig', 'note', 'timesig'], 'b1', 5]);
  check('boş seçim: alıntı yok', excerptDoc(d, [], () => START), null);

  // ölçü tekrarlama
  d = mk();
  d.symbols.find(s => s.id === 'n2').beam = 'bm';
  const rep = repeatMeasures(d, 0, 1, 2, 2, START);
  const copies = d.symbols.filter(s => rep.includes(s.id));
  check('iki ölçü iki kez: 2×(2 nota, 2 çizgi, yazı, yay)', [rep.length, copies.filter(s => s.type === 'note').map(s => s.x), copies.filter(s => s.type === 'bar').map(s => [s.x, s.kind])],
    [12, [18, 22, 26, 30], [[20, 'single'], [24, 'single'], [28, 'single'], [32, 'final']]]);
  check('özgün kapanış tek çizgi olur; kopya yayları kendi notalarına bağlı; kiriş grubu yenilenir',
    [d.symbols.find(s => s.id === 'b3').kind, copies.filter(s => s.type === 'slur').every(sl => rep.includes(sl.from) && rep.includes(sl.to)), new Set(d.symbols.filter(s => s.beam).map(s => s.beam)).size, measureCount(d, 0)],
    ['single', true, 3, 7]);

  // sabit aralık: boş ölçü içine yazılabilecek kadar geniş kalır
  d = newDoc('scroll');
  d.symbols.push({ id: 'a', type: 'note', staff: 0, x: 6, dur: 'h', heads: [{ p: 4 }] }, { id: 'b', type: 'bar', staff: 0, x: 8, kind: 'single' },
    { id: 'c', type: 'bar', staff: 0, x: 8.5, kind: 'single' }, { id: 'e', type: 'note', staff: 0, x: 9, dur: 'h', heads: [{ p: 4 }] });
  respaceRow(d, 0, 5);
  const bx = id => d.symbols.find(s => s.id === id).x;
  check('boş ölçü en az EMPTY_MEASURE genişliğinde', bx('c') - bx('b') >= EMPTY_MEASURE, true);
}

// ---- eseri donanımıyla göçürme ----
{
  // AEU: La'da Hicaz donanımı (Si b4, Do# bakiye) Re'ye: dörtlü = 3 basamak, 22 koma
  const iv = intervalOf({ d: 33, acc: null }, { d: 36, acc: null }, 'aeu');
  check('La→Re aralığı', iv, { k: 3, n: 22 });
  check('Hicaz donanımı Re’ye: Mi b4, Fa# bakiye, Si b5', shiftKeyMap({ 6: 'b4', 0: 'sharp' }, 3, 22, 'aeu'), { map: { 2: 'b4', 3: 'sharp', 6: 'flat' }, lost: 0 });
  check('yazılamayan aralık en sade yazıma düşer', shiftPitch({ d: 30, acc: null }, 0, 3, 'aeu').exact, false);
  // Batı: Do majör → Re majör; Do Fa Si Mi♭ → Re Sol Do# Fa♮ (donanımda Fa# var)
  const d = newDoc('scroll'); d.system = 'west';
  d.symbols.push({ id: 'k', type: 'keysig', staff: 0, x: 3.8, accs: [] });
  [-2, 1, 4].forEach((p, i) => d.symbols.push({ id: 'n' + i, type: 'note', staff: 0, x: 8 + 2 * i, dur: 'q', heads: [{ p }] }));
  d.symbols.push({ id: 'n3', type: 'note', staff: 0, x: 14, dur: 'q', heads: [{ p: 0, acc: 'flat' }] });
  const ms = (x, si) => 7 + x.symbols.filter(s => s.type === 'keysig' && s.staff === si).reduce((a, s) => a + s.accs.length, 0);
  const r = transposeWithKey(d, 1, 2, ms);
  const heads = d.symbols.filter(s => s.type === 'note').map(s => [s.heads[0].p, s.heads[0].acc || null]);
  check('Batı Do→Re: notalar ve donanım', [r.inexact, d.symbols.find(s => s.id === 'k').accs.map(a => a.acc), heads],
    [0, ['sharp', 'sharp'], [[-1, null], [2, null], [5, null], [1, 'natural']]]);
  check('donanım genişleyince notalar kayar', d.symbols.find(s => s.id === 'n0').x, 10);
  const ev = buildEvents(d).filter(e => e.kind === 'note').map(e => e.pitches[0].midi);
  check('duyulan sesler iki yarım ses yukarı', ev, [62, 67, 73, 65]);
}

// ---- sap yönü: kendiliğinden, istenirse elle ----
{
  const d = sample();
  const dirs = () => { const g = layoutStaff(d, 0).geoms; return ['a', 'b', 'c', 'd'].map(id => g.get(id).dir); };
  check('saplar kendiliğinden (alçak notalar yukarı, orta çizgi aşağı)', dirs(), ['up', 'up', 'up', 'down']);
  const dirOf = id => layoutStaff(d, 0).geoms.get(id).dir;
  check('çevir: kirişli grup birlikte', setStems(d, ['a', 'c'], 'flip', dirOf), 3);
  check('çevrilen saplar aşağı', dirs(), ['down', 'down', 'down', 'down']);
  check('sap alanı yazıldı', d.symbols.filter(s => s.stem).map(s => s.id + s.stem), ['adown', 'bdown', 'cdown']);
  const g = layoutStaff(d, 0).geoms.get('c');
  check('aşağı sap baştan aşağı uzanır', [g.stemX < 14.5, g.tip > g.bot], [true, true]);
  setStems(d, ['c'], 'flip', dirOf);
  check('ikinci çevirme geri döndürür', dirs(), ['down', 'down', 'up', 'down']);
  setStems(d, ['a', 'b', 'c'], 'auto');
  check('otomatik: alan kalkar', [d.symbols.some(s => s.stem), dirs()], [false, ['up', 'up', 'up', 'down']]);
  d.symbols.push({ id: 'w', type: 'note', staff: 0, x: 24, dur: 'w', dots: 0, heads: [{ p: 4, acc: null }] });
  check('birlik (sapsız) notaya dokunulmaz', setStems(d, ['w'], 'down'), 0);
  setStems(d, ['c'], 'down');
  const ids = pasteSymbols(d, copySymbols(d, ['c']), 0, 30);
  check('kopyalanan nota sap yönünü korur', d.symbols.find(s => s.id === ids[0]).stem, 'down');
  // içe aktarmada kendiliğinden yönle aynı olanlar silinir
  const e = sample();
  e.symbols.find(s => s.id === 'a').stem = 'up'; e.symbols.find(s => s.id === 'b').stem = 'up';
  e.symbols.find(s => s.id === 'c').stem = 'down'; e.symbols.find(s => s.id === 'd').stem = 'down';
  dropRedundantStems(e);
  check('gereksiz sap yönleri silinir', e.symbols.filter(s => s.stem).map(s => s.id + s.stem), ['cdown']);
}

// ---- seçimi sürükleyerek taşıma ----
{
  const order = d => d.symbols.filter(s => s.staff === 0 && ['note', 'bar'].includes(s.type)).sort((a, b) => a.x - b.x).map(s => s.type === 'bar' ? '|' : s.heads[0].p);
  const d = sample();
  check('başlangıç sırası', order(d), [2, 3, 3, '|', 4, 5, 6]);
  const ids = moveSymbols(d, ['c'], 0, 23, 8); // dörtlüğü üçlemenin arkasına
  check('taşınan tek nota', ids && ids.length, 1);
  check('nota üçlemenin arkasında', order(d), [2, 3, '|', 4, 5, 6, 3]);
  check('eskisi silindi, yenisi seçilecek kimlik', [d.symbols.some(s => s.id === 'c'), d.symbols.some(s => s.id === ids[0])], [false, true]);
  check('ucu taşınan legato yayı silindi', d.symbols.some(s => s.type === 'slur'), false);
  const e = sample(), before = JSON.stringify(e.symbols);
  check('kendi yerine bırakılınca bir şey olmaz', moveSymbols(e, ['a', 'b'], 0, 10.5, 8), null);
  check('belge değişmedi', JSON.stringify(e.symbols), before);
  // kirişli çift yayıyla birlikte üçlemenin ortasına bırakılırsa üçleme bölünmez
  const f = sample();
  moveSymbols(f, ['a', 'b', 'c'], 0, 20.5, 8);
  check('üçleme bölünmez', order(f), ['|', 4, 5, 6, 2, 3, 3]);
  check('kiriş ve yay birlikte taşındı', [new Set(f.symbols.filter(s => s.beam).map(s => s.beam)).size, f.symbols.filter(s => s.beam).length, f.symbols.filter(s => s.type === 'slur').length], [1, 2, 1]);
  // başka satıra taşıma
  const h = sample();
  h.staves.push({ clef: 'treble' });
  moveSymbols(h, ['d', 'e', 'f'], 1, 9, 8);
  check('başka satıra taşındı', [h.symbols.filter(s => s.tuplet && s.staff === 1).length, h.symbols.filter(s => s.tuplet && s.staff === 0).length], [3, 0]);
}

// Ölçü bitince: yazılan ölçüye yer açılır (kapanış çizgisi ve sonrası kayar, öncesi yerinde kalır)
{
  const d = newDoc();
  d.symbols.push({ id: 'n1', type: 'note', staff: 0, x: 20, dur: 'q', heads: [{ p: 4 }] }, { id: 'b1', type: 'bar', staff: 0, x: 24, kind: 'single' },
    { id: 'n2', type: 'note', staff: 0, x: 26, dur: 'q', heads: [{ p: 4 }], ink: [[[26, 1]]] });
  widenAt(d, [0], 23.98, 4);
  check('ölçüye yer açıldı', d.symbols.map(s => s.x), [20, 28, 30]);
  check('mürekkep de kaydı', d.symbols[2].ink[0][0][0], 30);
}

console.log(`\nToplu düzenleme: ${pass} geçti, ${fail} kaldı`);
process.exit(fail ? 1 : 0);
