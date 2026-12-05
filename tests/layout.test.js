// Tek porte (kaydırmalı) düzen.
import { newDoc, migrate, buildEvents, isHeaderKeysig } from '../js/model.js';
import { toSingleStaff, measureNumbers, isScroll } from '../js/layout.js';
import { renderSheet, layoutStaff } from '../js/render.js';
import { buildPrintDoc } from '../js/print.js';
import { toMusicXML } from '../js/musicxml.js';
import { importMusicXML } from '../js/importxml.js';
import { checkMeasures } from '../js/measures.js';

let pass = 0, fail = 0;
const check = (n, g, w) => { if (JSON.stringify(g) === JSON.stringify(w)) pass++; else { fail++; console.log(`✗ ${n}\n   beklenen: ${JSON.stringify(w)}\n   gelen:    ${JSON.stringify(g)}`); } };
let nid = 0;
const newId = () => 'x' + nid++;
const midis = d => buildEvents(d).filter(e => e.kind === 'note').map(e => e.pitches.map(p => p.midi));

// satırlı belge: her satırda 4/4 bir ölçü
function linesDoc(clefs, keys = []) {
  const d = newDoc();
  d.system = 'west';
  d.staves = clefs.map(clef => ({ clef }));
  let id = 0;
  d.symbols.push({ id: 't', type: 'timesig', staff: 0, x: 9, num: 4, den: 4 });
  clefs.forEach((clef, k) => {
    if (keys[k]) d.symbols.push({ id: 'k' + k, type: 'keysig', staff: k, x: 3.8, accs: keys[k] });
    let x = 13;
    for (let i = 0; i < 4; i++) { d.symbols.push({ id: 'n' + id++, type: 'note', staff: k, x, dur: 'q', dots: 0, heads: [{ p: 2 + i, acc: null }] }); x += 2.5; }
    d.symbols.push({ id: 'b' + k, type: 'bar', staff: k, x, kind: 'single' });
  });
  return d;
}

// --- yeni belge ve eski belgeler ---
{
  const s = newDoc('scroll');
  check('yeni eser tek porte', [s.layout, s.staves.length], ['scroll', 1]);
  check('varsayılan satırlı', [newDoc().layout, newDoc().staves.length], ['lines', 3]);
  const old = migrate({ version: 2, staves: [{ clef: 'treble' }], symbols: [] });
  check('düzeni olmayan eski eser satırlı kalır', old.layout, 'lines');
  const old1 = migrate({ version: 1, staves: [{ clef: 'treble' }], symbols: [], nextId: 1 });
  check('v1 eser de satırlı', old1.layout, 'lines');
  check('isScroll', [isScroll(s), isScroll(old)], [true, false]);
  // uygulamanın yükleme biçimi: Object.assign(newDoc(), migrate(d)) düzeni korur
  check('yüklerken düzen korunur', Object.assign(newDoc('scroll'), migrate({ version: 2, staves: [{ clef: 'treble' }], symbols: [] })).layout, 'lines');
}

// --- tek porteye çevirme ---
{
  const d = linesDoc(['treble', 'treble', 'treble']);
  const before = midis(d);
  toSingleStaff(d, newId);
  check('tek porte', [d.layout, d.staves.length], ['scroll', 1]);
  check('bütün semboller ilk portede', d.symbols.every(s => s.staff === 0), true);
  check('sesler aynı', midis(d), before);
  check('anahtar değişikliği eklenmedi', d.symbols.some(s => s.type === 'clef'), false);
  const xs = d.symbols.filter(s => s.type === 'note').map(s => s.x);
  check('notalar soldan sağa sıralı', xs.every((x, i) => i === 0 || x > xs[i - 1]), true);
  check('ölçüler hâlâ doğru', checkMeasures(d).map(m => m.status), ['ok', 'ok', 'ok']);
  check('ikinci satır ilk satırın arkasında', d.symbols.find(s => s.id === 'n4').x > d.symbols.find(s => s.id === 'b0').x, true);
}
{
  // satırların anahtarı farklı: Fa anahtarı satır ortasına
  const d = linesDoc(['treble', 'bass', 'bass', 'treble']);
  const before = midis(d);
  toSingleStaff(d, newId);
  const clefs = d.symbols.filter(s => s.type === 'clef').sort((a, b) => a.x - b.x).map(s => s.clef);
  check('anahtar değişiklikleri', clefs, ['bass', 'treble']);
  check('anahtarlı çevirmede sesler aynı', midis(d), before);
  // boş son satırın anahtarı taşınmaz
  const e = linesDoc(['treble', 'bass']);
  e.staves.push({ clef: 'treble' });
  toSingleStaff(e, newId);
  check('boş satır anahtar eklemez', e.symbols.filter(s => s.type === 'clef').map(s => s.clef), ['bass']);
}
{
  // donanım: ilk satırda Fa diyez, ikinci satır aynı (başlık tekrarı), üçüncüde Si bemol
  const fis = [{ p: 8, acc: 'sharp' }], b = [{ p: 4, acc: 'flat' }];
  const d = linesDoc(['treble', 'treble', 'treble'], [fis, fis, b]);
  const before = midis(d);
  toSingleStaff(d, newId);
  const inline = d.symbols.filter(s => s.type === 'keysig' && !isHeaderKeysig(s));
  check('yalnız değişen donanım satır ortasına', inline.map(s => s.accs), [b]);
  check('baştaki donanım kalır', d.symbols.filter(isHeaderKeysig).map(s => s.accs), [fis]);
  check('donanımlı çevirmede sesler aynı', midis(d), before);
}
{
  // tek satır: yalnız düzen değişir
  const d = linesDoc(['treble']);
  const snap = JSON.stringify(d.symbols);
  toSingleStaff(d, newId);
  check('tek satırlı belge aynı kalır', [d.layout, JSON.stringify(d.symbols) === snap], ['scroll', true]);
}

// --- ölçü numaraları ---
{
  const d = linesDoc(['treble', 'treble', 'treble']);
  toSingleStaff(d, newId);
  const nos = measureNumbers(d);
  check('ölçü numaraları', nos.map(m => m.n), [1, 2, 3]);
  check('2. ölçü numarası 1. çizginin ardında', nos[1].x, d.symbols.find(s => s.id === 'b0').x);
  // anacrusis: 0 sayılır, numarası yazılmaz
  const p = newDoc('scroll');
  p.symbols.push({ id: 't', type: 'timesig', staff: 0, x: 9, num: 4, den: 4 });
  p.symbols.push({ id: 'a', type: 'note', staff: 0, x: 13, dur: 'q', dots: 0, heads: [{ p: 4, acc: null }] });
  p.symbols.push({ id: 'b', type: 'bar', staff: 0, x: 15, kind: 'single' });
  for (let i = 0; i < 4; i++) p.symbols.push({ id: 'c' + i, type: 'note', staff: 0, x: 17 + 2.5 * i, dur: 'q', dots: 0, heads: [{ p: 4, acc: null }] });
  p.symbols.push({ id: 'b2', type: 'bar', staff: 0, x: 27, kind: 'single' });
  check('anacrusis sonrası ilk tam ölçü 1', measureNumbers(p).map(m => m.n), [1]);
  // çizim
  const r = renderSheet(d, 120, { measureNos: nos });
  check('numaralar çizildi (ilk ölçü hariç)', (r.svg.match(/class="mno"/g) || []).length, 2);
}

// --- satır başı görünen yere göre ---
{
  const d = linesDoc(['treble', 'bass'], [[{ p: 8, acc: 'sharp' }]]);
  toSingleStaff(d, newId);
  const clef = d.symbols.find(s => s.type === 'clef');
  const atStart = renderSheet(d, 120, { headerAt: [10] });
  const afterClef = renderSheet(d, 120, { headerAt: [clef.x + 5] });
  check('başta satır başı değişmez', atStart.heads === renderSheet(d, 120, {}).heads, true);
  check('Fa anahtarından sonra satır başı değişir', afterClef.heads !== atStart.heads, true);
  check('değişen satır başında donanım soluk', afterClef.heads.includes('sym inherited'), true);
}

// --- içe aktarma tek porteye ---
{
  const d = linesDoc(['treble', 'bass', 'treble'], [[{ p: 4, acc: 'flat' }]]);
  const xml = toMusicXML(d);
  const { doc: imp } = importMusicXML(xml, 30);
  const before = midis(imp);
  check('içe aktarma önce satırlı', imp.staves.length > 1, true);
  toSingleStaff(imp, () => 's' + (imp.nextId++));
  check('içe aktarılan tek porte', imp.staves.length, 1);
  check('içe aktarılan sesler aynı', midis(imp), before);
  check('kimlikler benzersiz', new Set(imp.symbols.map(s => s.id)).size, imp.symbols.length);
}

// --- yazdırma tek porteyi satırlara dizer ---
{
  const d = linesDoc(['treble', 'treble', 'treble', 'treble', 'treble', 'treble', 'treble', 'treble']);
  toSingleStaff(d, newId);
  const p = buildPrintDoc(d);
  check('yazdırmada birden çok satır', p.staves.length > 1, true);
  check('yazdırma sesleri aynı', midis(p), midis(d));
}

// --- yalnız görünen kısım çizilir ---
{
  const d = newDoc('scroll');
  d.symbols.push({ id: 't', type: 'timesig', staff: 0, x: 9, num: 4, den: 4 });
  let x = 12, id = 0;
  for (let m = 0; m < 100; m++) {
    for (let k = 0; k < 4; k++) { d.symbols.push({ id: 'v' + id++, type: 'note', staff: 0, x, dur: k < 2 ? '8' : 'q', beam: k < 2 ? 'B' + m : undefined, dots: 0, heads: [{ p: 4, acc: null }], lyric: { text: 'la' } }); x += 2.6; }
    d.symbols.push({ id: 'vb' + m, type: 'bar', staff: 0, x: x - 0.8, kind: 'single' }); x += 1.5;
  }
  const full = renderSheet(d, x + 20, { measureNos: measureNumbers(d) });
  const part = renderSheet(d, x + 20, { measureNos: measureNumbers(d), view: { x0: 100, x1: 160 } });
  const ids = svg => [...svg.matchAll(/data-id="(v\d+)"/g)].map(m => m[1]);
  const inView = d.symbols.filter(s => s.type === 'note' && s.x >= 101 && s.x <= 159).map(s => s.id);
  check('görünen notaların hepsi çizildi', inView.length > 10 && inView.every(i => ids(part.svg).includes(i)), true);
  check('uzaktaki notalar çizilmedi', ids(part.svg).includes('v0') || ids(part.svg).includes('v399'), false);
  check('çizim çok küçüldü', part.svg.length < full.svg.length / 5, true);
  check('geometri yine bütün eser için', part.layouts[0].geoms.size, full.layouts[0].geoms.size);
  const sel = renderSheet(d, x + 20, { view: { x0: 100, x1: 160 }, selected: 'v0' });
  check('seçili sembol pencere dışında da çizilir', ids(sel.svg).includes('v0'), true);
  check('pencere yoksa her şey çizilir', ids(full.svg).length, 400);
}

// --- legato yayı: aradaki notaların üstünden geçer, aynı perde komşu yay basık ---
{
  const note = (id, x, p, dur = 'q', beam) => ({ id, type: 'note', staff: 0, x, dur, dots: 0, heads: [{ p, acc: null }], ...(beam ? { beam } : {}) });
  const d = newDoc('scroll');
  d.system = 'west';
  d.symbols.push(note('a', 14, 6), note('b', 17, 11), note('c', 20, 6), note('e', 23, 7), note('g', 26, 7));
  d.symbols.push({ id: 's1', type: 'slur', staff: 0, x: 14, from: 'a', to: 'c' });
  d.symbols.push({ id: 's2', type: 'slur', staff: 0, x: 23, from: 'e', to: 'g' });
  const { geoms } = layoutStaff(d, 0);
  const s1 = geoms.get('s1').arc, mid = geoms.get('b');
  check('yay üstte (saplar aşağı)', s1.s, -1);
  check('yay aradaki yüksek notanın başını aşıyor', s1.minY < mid.top - 0.4, true);
  check('yay ucu başa yakın', Math.abs(s1.x1 - geoms.get('a').heads[0].x) < 0.6, true);
  const s2 = geoms.get('s2').arc;
  check('aynı perde komşu yay basık', Math.abs(s2.c1y - s2.y1) <= 0.9, true);
  // yukarı saplı kirişli grup: yay altta, başların altından geçer
  const u = newDoc('scroll');
  u.system = 'west';
  u.symbols.push(note('p', 14, 2, 'e', 'g1'), note('q', 16, 4, 'e', 'g1'), note('r', 18, 3, 'e', 'g1'), note('t', 20, 1, 'e', 'g1'));
  u.symbols.push({ id: 'sl', type: 'slur', staff: 0, x: 14, from: 'p', to: 't' });
  const ug = layoutStaff(u, 0).geoms;
  const ua = ug.get('sl').arc;
  check('yukarı saplı grupta yay altta', ua.s, 1);
  check('yay aradaki başların altında', ua.maxY > Math.max(ug.get('q').bot, ug.get('r').bot) + 0.4, true);
}

// --- kiriş eğimi: toplamda en çok ~1 aralık; iç bükey grupta yatay ---
{
  const note = (id, x, p, beam) => ({ id, type: 'note', staff: 0, x, dur: 's', dots: 0, heads: [{ p, acc: null }], beam });
  const d = newDoc('scroll');
  d.system = 'west';
  [0, 1, 2, 3, 4, 5, 6, 7].forEach(i => d.symbols.push(note('r' + i, 14 + i * 1.6, 1 + i, 'up')));
  d.symbols.push(note('c0', 30, 3, 'cv'), note('c1', 31.6, 6, 'cv'), note('c2', 33.2, 2, 'cv'));
  const { beams } = layoutStaff(d, 0);
  const rise = b => Math.abs(b.slope * (b.gs[b.gs.length - 1].stemX - b.x0));
  check('uzun yükselen grupta kiriş en çok 1 aralık eğik', rise(beams.find(b => b.id === 'up')) <= 1.0001, true);
  check('iç bükey grupta kiriş yatay', beams.find(b => b.id === 'cv').slope, 0);
}
// --- üçleme rakamı yerleşimde (satır yüksekliğine katılır; PDF'te kırpılmaz) ---
{
  const d = newDoc('scroll');
  d.system = 'west';
  [0, 1, 2].forEach(i => d.symbols.push({ id: 't' + i, type: 'note', staff: 0, x: 14 + i * 2, dur: 'e', dots: 0, heads: [{ p: 9, acc: null }], beam: 'b', tuplet: 'tp' }));
  const { tuplets, geoms } = layoutStaff(d, 0);
  check('üçleme yerleşimi var', tuplets.length, 1);
  check('rakam ve parantez nota başlarının üstünde', tuplets[0].box.maxY < Math.min(...[0, 1, 2].map(i => geoms.get('t' + i).top)), true);
  check('parantez portenin içine inmez', tuplets[0].line <= -1.0, true);
  // yukarı saplı grupta kirişin üstünde; yay parantezin üstünden geçer
  const u = newDoc('scroll');
  u.system = 'west';
  [0, 1, 2].forEach(i => u.symbols.push({ id: 'u' + i, type: 'note', staff: 0, x: 14 + i * 2, dur: 'e', dots: 0, heads: [{ p: 1, acc: null }], beam: 'b', tuplet: 'tq' }));
  u.symbols.push({ id: 'z0', type: 'note', staff: 0, x: 11, dur: 'q', dots: 0, heads: [{ p: 9, acc: null }] }, { id: 'z1', type: 'note', staff: 0, x: 21, dur: 'q', dots: 0, heads: [{ p: 9, acc: null }] });
  u.symbols.push({ id: 'sl', type: 'slur', staff: 0, x: 11, from: 'z0', to: 'z1' });
  const ul = layoutStaff(u, 0);
  check('yukarı saplı grupta parantez kirişin üstünde', ul.tuplets[0].box.maxY < Math.min(...[0, 1, 2].map(i => ul.geoms.get('u' + i).tip)), true);
  check('yay parantezin üstünden geçer', ul.geoms.get('sl').arc.minY < ul.tuplets[0].box.minY, true);
}
// --- n'leme parantezi notaların yerine göre eğik ---
{
  const mk = (ps, id) => {
    const d = newDoc('scroll');
    d.system = 'west';
    ps.forEach((p, i) => d.symbols.push({ id: id + i, type: 'note', staff: 0, x: 14 + i * 2, dur: 'e', dots: 0, heads: [{ p, acc: null }], beam: 'b', tuplet: 'g' + id }));
    return layoutStaff(d, 0);
  };
  const up = mk([9, 11, 13], 'a');
  const t = up.tuplets[0];
  check('çıkan grupta parantez sağa doğru yükselir', t.y2 < t.y1 - 0.3, true);
  check('eğik parantez her notanın üstünde', [0, 1, 2].every(i => { const g = up.geoms.get('a' + i); return t.y1 + t.slope * (g.heads[0].x - t.x1) < g.top - 0.4; }), true);
  const dn = mk([13, 11, 9], 'b').tuplets[0];
  check('inen grupta parantez sağa doğru alçalır', dn.y2 > dn.y1 + 0.3, true);
  check('eğik parantez portenin içine inmez', Math.max(dn.y1, dn.y2) <= -1.0, true);
  check('içbükey grupta parantez düz', mk([9, 14, 9], 'c').tuplets[0].slope, 0);
  check('aynı yükseklikte düz', mk([10, 10, 10], 'e').tuplets[0].slope, 0);
}
console.log(`\nTek porte: ${pass} geçti, ${fail} kaldı`);
process.exit(fail ? 1 : 0);
