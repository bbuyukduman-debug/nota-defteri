// Toplu düzenleme: kement, kopyala/yapıştır, toplu silme, diyatonik ve kromatik (AEU koma / Batı yarım ses) transpoze.
import { newDoc, buildEvents, migrate } from '../js/model.js';
import { lassoTest, pointInPolygon, copySymbols, pasteSymbols, deleteSymbols, expandSelection, transposeDiatonic, transposeChromatic, spell, pitchUnits } from '../js/edit.js';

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

console.log(`\nToplu düzenleme: ${pass} geçti, ${fail} kaldı`);
process.exit(fail ? 1 : 0);
