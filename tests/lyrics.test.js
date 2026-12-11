// Güfte testleri: Türkçe heceleme, yazım kuralları, notalara dağıtma.
import { syllabify, tokenize, detokenize, lyricTargets, applyLyrics, existingUnits, applyPlacements, keyStep, getLyric, setLyric, versesOf, verseCount, verseStarts, lyricChars } from '../js/lyrics.js';
import { renderSheet } from '../js/render.js';
import { newDoc } from '../js/model.js';
import { toMusicXML } from '../js/musicxml.js';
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
  check('yerleştirme: saz (ara) SAZ yazar, sus dahil uzatma çizgisiyle sürer', L(), 'SA NA LAR SAZ _ _ _ _ BA .');
  applyPlacements(m, [{ id: 'c', syl: syl('LAR') }, { id: 'd', gap: true }]);
  check('yerleştirme: son öğe saz ise yalnız o nota', L(), 'SA NA LAR SAZ _ _ _ _ BA .');
  // klavye: boşluk sonraki nota, tire uzatma
  ids.forEach(id => { delete m.symbols.find(s => s.id === id).lyric; });
  let cur = 'a';
  for (const [t, sep] of [['sa', ' '], ['na', ' '], ['gon', '-'], ['', '-'], ['ca', ' '], ['', ' '], ['yor', ' ']]) cur = keyStep(m, cur, t, sep);
  check('klavye: tire bir sonraki notaya uzatır, boş boşluk notayı sözsüz bırakır', L(), 'sa na gon _ _ ca . yor . .');
  check('klavye: imleç sonraki notada', cur, 'i');
  check('klavye: sonda null', keyStep(m, 'j', 'son', ' '), null);
  // saz düğmesi: ilk basışta SAZ, art arda basıldıkça uzatma (_); sonraki notaya geçilir
  check('klavye saz: sonraki nota', keyStep(m, 'd', '', 'saz'), 'e');
  check('klavye saz: art arda', keyStep(m, 'e', 'xx', 'saz'), 'f');
  check('klavye saz: SAZ ve uzatma çizgisi', L(), 'sa na gon SAZ _ ca . yor . son');
  check('klavye saz: hecenin uzatmasından sonra yeni SAZ', (keyStep(m, 'g', '', '-'), keyStep(m, 'h', '', 'saz'), L()), 'sa na gon SAZ _ ca _ SAZ . son');
  check('klavye saz: sözsüz notadan sonra yeniden SAZ', (keyStep(m, 'j', '', 'saz'), L()), 'sa na gon SAZ _ ca _ SAZ . SAZ');
  check('klavye saz: ekranda SAZ ve çizgi', (s => /class="lyric"[^>]*>SAZ</.test(s) && /lyricline/.test(s))(renderSheet(m, 80, {}).staffSvgs[0]), true);
  {
    const xml = toMusicXML(m);
    check('klavye saz: MusicXML SAZ + extend', /<text>SAZ<\/text><extend\/>/.test(xml), true);
  }
}
// --- birden çok kıta ---
{
  const m = newDoc('scroll');
  const ids = 'abcdef'.split('');
  ids.forEach((id, k) => m.symbols.push({ id, type: 'note', staff: 0, x: 10 + k * 3, dur: 'q', dots: 0, heads: [{ p: 4, acc: null }] }));
  const V = v => ids.map(id => { const l = getLyric(m.symbols.find(s => s.id === id), v); return !l ? '.' : l.cont ? '_' : l.text; }).join(' ');
  applyLyrics(lyricTargets(m, 'a'), tokenize('gön-lüm şen ol-sun'));
  check('tek kıta: sayı 1', verseCount(m), 1);
  applyLyrics(lyricTargets(m, 'a'), tokenize('ey yâr_ gel'), 2);
  check('2. kıta yazıldı', V(2), 'ey yâr _ gel . .');
  check('1. kıta değişmedi', V(1), 'gön lüm şen ol sun .');
  check('2. kıta notada verses içinde', m.symbols[0].verses, { 2: { text: 'ey', hyphen: false } });
  check('kıta sayısı 2', verseCount(m), 2);
  check('notanın kıtaları', versesOf(m.symbols[1]), [1, 2]);
  check('2. kıta mevcut birimler', detokenize(existingUnits(lyricTargets(m, 'a'), 2)), 'ey yâr_ gel');
  applyPlacements(m, [{ id: 'b', syl: { text: 'SA', hyphen: false } }, { id: 'e', syl: { text: 'NA', hyphen: false } }], 3);
  check('3. kıta dokunarak', V(3), '. SA _ _ NA .');
  check('3. kıta: diğerleri değişmedi', [V(1), V(2)], ['gön lüm şen ol sun .', 'ey yâr _ gel . .']);
  let cur = 'a';
  for (const [t, sep] of [['bir', ' '], ['iki', '-']]) cur = keyStep(m, cur, t, sep, 3);
  check('3. kıta klavyeyle', V(3), 'bir iki _ _ NA .');
  check('kıta başları', [...verseStarts(m)], [[1, 'a'], [2, 'a'], [3, 'a']]);
  check('en uzun hece (aralık)', lyricChars(m.symbols[1]), 3);
  applyLyrics(lyricTargets(m, 'a'), [], 2);
  check('2. kıta silindi', V(2), '. . . . . .');
  check('verses yalnız kalan kıtayı tutar', m.symbols[3].verses, { 3: { cont: true } });
  setLyric(m.symbols[3], 3, null);
  check('boşalan verses alanı silinir', 'verses' in m.symbols[3], false);
  // çizim: her kıta ayrı satırda; numaralar yalnız seçenek açıkken
  applyLyrics(lyricTargets(m, 'a'), tokenize('ey yâr'), 2);
  const svgOf = () => renderSheet(m, 80, {}).staffSvgs[0];
  let svg = svgOf();
  check('çizim: üç kıta grubu', (svg.match(/data-verse="/g) || []).length, 3);
  check('çizim: numara yok (varsayılan kapalı)', svg.includes('versenum'), false);
  const yOf = v => +svg.split(`data-verse="${v}">`)[1].match(/y="([\d.]+)"/)[1];
  check('çizim: 2. kıta 1. kıtanın altında', yOf(2) > yOf(1) && yOf(3) > yOf(2), true);
  m.verseNums = true;
  const nums = t => (t.match(/versenum[^>]*>\d\./g) || []).length;
  let r2 = renderSheet(m, 80, {});
  check('ekran: numaralar satır başında', [nums(r2.staffHeads[0]), nums(r2.staffSvgs[0])], [3, 0]);
  check('ekran: satır başı arka planı kıtaları örter', +r2.staffHeads[0].match(/headbg[^>]*height="([\d.]+)"/)[1] > 13, true);
  m.print = true;
  r2 = renderSheet(m, 80, {});
  check('baskı: numaralar ilk hecenin önünde', [nums(r2.staffSvgs[0]), nums(r2.staffHeads[0])], [3, 0]);
  delete m.print;
  const one = newDoc('scroll'); one.verseNums = true; one.print = true;
  one.symbols.push({ id: 'x', type: 'note', staff: 0, x: 10, dur: 'q', dots: 0, heads: [{ p: 4, acc: null }], lyric: { text: 'ah' } });
  check('tek kıtada numara yok', renderSheet(one, 40, {}).staffSvgs[0].includes('versenum'), false);
}
console.log(`\nGüfte: ${pass} geçti, ${fail} kaldı`);
process.exit(fail ? 1 : 0);
