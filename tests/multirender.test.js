// Çok partili eserin çizimi: üst üste porteler, her portede ölçü çizgisi ve ölçü işareti, parti adları,
// ayraçlar, gruplu ölçü çizgileri, Do anahtarları; tek partili eserler değişmez.
import { newDoc, keysigAt } from '../js/model.js';
import { addPart, setHidden } from '../js/parts.js';
import { renderSheet, zonesFor, layoutStaff, joinedStaves, SYS_H, STAFF_TOP } from '../js/render.js';
import { USER_CLEFS } from '../js/userclefs.js';

let pass = 0, fail = 0;
const check = (n, g, w) => { if (JSON.stringify(g) === JSON.stringify(w)) pass++; else { fail++; console.log(`✗ ${n}\n   beklenen: ${JSON.stringify(w)}\n   gelen:    ${JSON.stringify(g)}`); } };
const count = (s, re) => (s.match(re) || []).length;

let id = 0;
const N = (staff, x, p, dur = 'q') => ({ id: 'n' + id++, type: 'note', staff, x, dur, heads: [{ p }] });

// keman, viyola, piyano (iki porte); keman ve viyola köşeli ayraçta
function score() {
  const d = newDoc('scroll');
  d.system = 'west';
  d.parts[0] = { id: 'p1', instr: 'violin', name: 'Keman', abbr: 'Kmn.' };
  addPart(d, 'viola');
  addPart(d, 'piano');
  d.groups = [{ kind: 'bracket', first: 'p1', last: 'p2', bar: true }];
  d.symbols = [
    { id: 'ts', type: 'timesig', staff: 0, x: 9, num: 4, den: 4 },
    { id: 'ks0', type: 'keysig', staff: 0, x: 4, accs: [{ p: 8, acc: 'sharp' }, { p: 5, acc: 'sharp' }, { p: 9, acc: 'sharp' }] },
    N(0, 14, 2, 'w'), N(1, 14, 4, 'w'), N(2, 14, 4, 'w'), N(3, 14, 6, 'w'),
    { id: 'bar1', type: 'bar', staff: 0, x: 19, kind: 'single' },
    N(0, 21, 2, 'w'), N(3, 21, 6, 'w'),
    { id: 'bar2', type: 'bar', staff: 0, x: 26, kind: 'single' },
  ];
  return d;
}

{
  const d = score();
  check('dört porte: keman, viyola, piyano ×2', d.staves.map(s => s.clef), ['treble', 'alto', 'treble', 'bass']);
  const zs = d.staves.map((_, k) => zonesFor(d, k));
  check('nota alanı bütün portelerde aynı yerden başlar (en geniş donanım)', new Set(zs.map(z => z.musicStart)).size, 1);
  check('ölçü alanı her portede', zs.map(z => z.hasTime), [true, true, true, true]);
  check('donanım üstteki porteden kalıtılmaz (başka parti)', zs.slice(1).map(z => [z.items.length, z.inherited]), [[0, false], [0, false], [0, false]]);
  check('kalıtım yok: keysigAt yalnız kendi portesi', [keysigAt(d, 0, 30) && keysigAt(d, 0, 30).id, keysigAt(d, 1, 30)], ['ks0', null]);

  const r = renderSheet(d, 60, {});
  check('ölçü çizgisi her portede çizilir', r.staffSvgs.map(g => count(g, /data-id="bar1"/g) > 0), [true, true, true, true]);
  check('alt portelerdeki ölçü çizgisi asıl sembol (seçilebilir)', [...r.layouts[2].geoms.values()].find(g => g.type === 'bar').sym === d.symbols.find(s => s.id === 'bar1'), true);
  check('ölçü işareti her portenin başında', r.staffHeads.map(h => count(h, /class="timesig"/g)), [2, 2, 2, 2]);
  check('başlıktaki ölçü işareti nota alanında tekrar çizilmez', r.staffSvgs.map(g => count(g, /class="timesig"/g)), [0, 0, 0, 0]);
  check('parti adları partinin ilk portesinde (piyano bir kez)', r.staffHeads.map(h => (h.match(/class="partname"[^>]*>([^<]*)</) || [])[1] || null), ['Keman', 'Viyola', 'Piyano', null]);
  check('ayraçlar: başlangıç çizgisi, köşeli ayraç, piyano kıvrık ayracı', [count(r.heads, /class="brackets"/g), count(r.heads, /<rect x="0.0"/g), count(r.heads, /<path d="M0.45 /g)], [1, 1, 1]);
  check('ölçü çizgisi grupta ve piyanoda alttaki porteye geçer', joinedStaves(d), [true, false, true, false]);
  const through = g => count(g, new RegExp(`y1="4" x2="19" y2="${SYS_H}"`, 'g'));
  check('porteler arası çizgi parçası: keman→viyola, piyano üst→alt', r.staffSvgs.map(through), [1, 0, 1, 0]);
  check('alto anahtarı Do anahtarı olarak çizilir', r.staffHeads[1].includes(USER_CLEFS.c ? USER_CLEFS.c.d : '<rect x="1.02" y="0" width="0.38" height="4"'), true);

  const rs = renderSheet(d, 60, { headerAt: d.staves.map(() => 40) });
  check('sağa kaydırınca kısa adlar', rs.staffHeads.map(h => (h.match(/class="partname"[^>]*>([^<]*)</) || [])[1] || null), ['Kmn.', 'Vla.', 'Pya.', null]);

  // bitiş çizgisi porteler arasında da kalın
  d.symbols.push({ id: 'bar3', type: 'bar', staff: 0, x: 30, kind: 'final' });
  const rf = renderSheet(d, 60, {});
  check('bitiş çizgisi porteler arasında kalın', count(rf.staffSvgs[0], new RegExp(`x1="30" y1="4" x2="30" y2="${SYS_H}" stroke="currentColor" stroke-width="0.45"`, 'g')), 1);
  // köşeli ayraç ölçü çizgisiz grupsa çizgi geçmez
  d.groups[0].bar = false;
  check('ölçü çizgisiz grup', joinedStaves(d), [false, false, true, false]);
}

{
  // satır ortasında küçük Do anahtarı
  const d = score();
  d.symbols.push({ id: 'c1', type: 'clef', staff: 1, x: 23, clef: 'tenor' });
  const lay = layoutStaff(d, 1);
  check('satır ortasında tenor anahtarı katmanda', lay.geoms.get('c1').type, 'clef');
  check('küçük tenor anahtarı çizilir', (USER_CLEFS.c ? /data-id="c1"[^]*?translate\(0 -1\)/ : /data-id="c1"[^]*?<rect/).test(renderSheet(d, 60, {}).staffSvgs[1]), true);
}

{
  // tek partili eser: eskisi gibi (üst satırdan donanım, ölçü alanı yalnız ilk satırda, ad ve ayraç yok)
  const d = newDoc('scroll');
  d.symbols = [{ id: 'ts', type: 'timesig', staff: 0, x: 8, num: 4, den: 4 }, N(0, 12, 4)];
  const r = renderSheet(d, 40, {});
  check('tek partili: ad ve ayraç yok', [count(r.heads, /partname/g), count(r.heads, /brackets/g)], [0, 0]);
  check('tek partili: ölçü alanı', zonesFor(d, 0).hasTime, true);
  const L = newDoc('lines');
  L.symbols = [{ id: 'k', type: 'keysig', staff: 0, x: 4, accs: [{ p: 8, acc: 'sharp' }] }];
  check('satırlı eser: alt satır donanımı kalıtır, ölçü alanı yok', [zonesFor(L, 1).inherited, zonesFor(L, 1).hasTime, keysigAt(L, 1, 10).id], [true, false, 'k']);
}

// gizli parti: porteleri çizilmez, alttakiler yukarı kayar; ölçü çizgileri ve ayraçlar görünen portelerde
{
  const d = score();
  setHidden(d, 'p1', true); // keman (partisyon işaretlerinin saklandığı en üst porte) gizli
  const r = renderSheet(d, 60, { measureNos: [{ staff: 0, x: 19, n: 2 }] });
  check('gizli portenin çizimi boş', [r.staffSvgs[0], r.staffHeads[0]], ['', '']);
  check('geometrisi yine hesaplanır', !!r.layouts[0], true);
  const oy = k => (r.staffSvgs[k].match(/translate\(0 ([\d.]+)\)/) || [])[1];
  check('viyola en üst satırda, piyano altında', [oy(1), oy(2), oy(3)], [String(STAFF_TOP), String(SYS_H + STAFF_TOP), String(2 * SYS_H + STAFF_TOP)]);
  check('ölçü çizgileri görünen en üst portede de', r.staffSvgs[1].includes('data-id="bar1"'), true);
  check('ölçü numarası görünen en üst portede', r.staffSvgs[1].includes('class="mno"'), true);
  check('viyola ile piyano arasından ölçü çizgisi geçmez (grup yalnız viyola)', joinedStaves(d).slice(1), [false, true, false]);
  check('başlangıç çizgisi görünen portelerde', r.heads.includes(`<line x1="0.5" y1="${STAFF_TOP}" x2="0.5" y2="${2 * SYS_H + STAFF_TOP + 4}"`), true);
}

console.log(`\nçok partili çizim: ${pass} geçti, ${fail} kaldı`);
if (fail) process.exit(1);
