// Güfte testleri: Türkçe heceleme, yazım kuralları, notalara dağıtma.
import { syllabify, tokenize, detokenize, lyricTargets, applyLyrics, existingUnits, applyPlacements, keyStep } from '../js/lyrics.js';
import { newDoc } from '../js/model.js';
let pass = 0, fail = 0;
const check = (n, g, w) => { if (JSON.stringify(g) === JSON.stringify(w)) pass++; else { fail++; console.log(`✗ ${n}\n   beklenen: ${JSON.stringify(w)}\n   gelen:    ${JSON.stringify(g)}`); } };
const H = w => syllabify(w).join('-');
for (const [w, e] of [['gönlüm', 'gön-lüm'], ['saat', 'sa-at'], ['Türkçe', 'Türk-çe'], ['ağlarım', 'ağ-la-rım'], ['Ankara', 'An-ka-ra'],
  ['sevgilim', 'sev-gi-lim'], ['İstanbul', 'İs-tan-bul'], ['şarkı', 'şar-kı'], ['bir', 'bir'], ['kalbimi', 'kal-bi-mi'], ['aşkın', 'aş-kın'],
  ['ömrüm', 'öm-rüm'], ['âşık', 'â-şık'], ['geldi', 'gel-di'], ['ayrılık', 'ay-rı-lık'], ['yâr', 'yâr'], ['Ey', 'Ey'], ['kırk', 'kırk']]) check(`heceleme ${w}`, H(w), e);
const T = s => tokenize(s).map(u => u.cont ? '_' : u.text + (u.hyphen ? '-' : '')).join(' ');
check('kelimeler', T('gönlüm şen olsun'), 'gön- lüm şen ol- sun');
check('elle bölme', T('gö-nül'), 'gö- nül');
check('melisma', T('ey_ gön_lüm'), 'ey _ gön- _ lüm');
check('tek başına alt çizgi', T('ah _ _ yâr'), 'ah _ _ yâr');
check('geri metne', detokenize(tokenize('gönlüm şen ey_ gö-nül')), 'gönlüm şen ey_ gönül');
check('geri metne (otomatikten farklı bölme korunur)', detokenize(tokenize('gönlü-m')), 'gönlü-m');
// dağıtma: sus, bağ devamı ve akor atlanır
const d = newDoc();
const q = (id, x, p, extra = {}) => ({ id, type: 'note', staff: 0, x, heads: [{ p, acc: null }], dur: 'q', dots: 0, ...extra });
d.symbols = [q('a', 10, 3), { id: 'r', type: 'rest', staff: 0, x: 12, dur: 'q' }, q('b', 14, 4, { tie: true }), q('b2', 16, 4), q('c', 18, 5), q('c2', 18.3, 7), q('d', 20, 3), q('e', 10, 2, { staff: 1 })];
d.symbols.find(s => s.id === 'e').staff = 1;
const tg = lyricTargets(d, 'a');
check('hedef notalar', tg.map(n => n.id), ['a', 'b', 'c', 'd', 'e']);
const r = applyLyrics(tg, tokenize('gön-lüm şen ol-sun ey'));
check('yerleşti', [r.placed, r.overflow], [5, 1]);
check('notadaki heceler', tg.map(n => n.lyric.text + (n.lyric.hyphen ? '-' : '')), ['gön-', 'lüm', 'şen', 'ol-', 'sun']);
applyLyrics(lyricTargets(d, 'a'), tokenize('ah'));
check('kısalan söz eskisini temizler', lyricTargets(d, 'a').map(n => n.lyric ? n.lyric.text : null), ['ah', null, null, null, null]);
check('mevcut söz', existingUnits(lyricTargets(d, 'a')).length, 1);
// --- melismalı yazım: dokunarak yerleştirme ve klavyeyle nota nota ---
{
  const m = newDoc();
  const ids = 'abcdefghij'.split('');
  ids.forEach((id, k) => m.symbols.push({ id, type: 'note', staff: 0, x: 10 + k * 3, dur: 'e', dots: 0, heads: [{ p: 4, acc: null }] }));
  m.symbols.push({ id: 'r', type: 'rest', staff: 0, x: 10 + 6 * 3 + 1.5, dur: 'q', dots: 0 }); // g ile h arasında sus
  const L = () => ids.map(id => { const l = m.symbols.find(s => s.id === id).lyric; return !l ? '.' : l.cont ? '_' : l.text; }).join(' ');
  const syl = t => ({ text: t, hyphen: false });
  applyPlacements(m, [{ id: 'a', syl: syl('SA') }, { id: 'b', syl: syl('NA') }, { id: 'c', syl: syl('GON') }, { id: 'f', syl: syl('CA') }]);
  check('yerleştirme: aradaki notalar uzatma, son heceden sonrası dokunulmaz', L(), 'SA NA GON _ _ CA . . . .');
  applyPlacements(m, [{ id: 'f', syl: syl('CA') }, { id: 'i', syl: syl('BA') }]);
  check('yerleştirme: araya sus girince uzatma biter', L(), 'SA NA GON _ _ CA _ . BA .');
  applyPlacements(m, [{ id: 'c', syl: syl('LAR') }, { id: 'd', gap: true }, { id: 'i', syl: syl('BA') }]);
  check('yerleştirme: saz (ara) sonrası sözsüz', L(), 'SA NA LAR . . . . . BA .');
  // klavye: boşluk sonraki nota, tire uzatma
  ids.forEach(id => { delete m.symbols.find(s => s.id === id).lyric; });
  let cur = 'a';
  for (const [t, sep] of [['sa', ' '], ['na', ' '], ['gon', '-'], ['', '-'], ['ca', ' '], ['', ' '], ['yor', ' ']]) cur = keyStep(m, cur, t, sep);
  check('klavye: tire bir sonraki notaya uzatır, boş boşluk notayı sözsüz bırakır', L(), 'sa na gon _ _ ca . yor . .');
  check('klavye: imleç sonraki notada', cur, 'i');
  check('klavye: sonda null', keyStep(m, 'j', 'son', ' '), null);
  // saz düğmesi: nota sözsüz (uzatma da biter), sonraki notaya geçilir
  check('klavye saz: sonraki nota', keyStep(m, 'd', '', 'saz'), 'e');
  check('klavye saz: art arda', keyStep(m, 'e', 'xx', 'saz'), 'f');
  check('klavye saz: notalar sözsüz', L(), 'sa na gon . . ca . yor . son');
}
console.log(`\nGüfte: ${pass} geçti, ${fail} kaldı`);
process.exit(fail ? 1 : 0);
