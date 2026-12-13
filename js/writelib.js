// Yazım kütüphanesi: kullanıcının eserlerinde geçen işaret ve ritimlerin (72 MuseScore dosyasının taramasından)
// her biri gerçek portede, birçok kez yazdırılır. Örnekler cihazda (IndexedDB) saklanır, dışa aktarılır;
// şablonla tanınan sınıflarda (arıza, sus, rakam, donanım işaretleri) kişisel şablon olarak da kullanılır.
import { glyphSvg, ACCS } from './accidentals.js';
import { restSvg, navSvg, articSvg } from './render.js';
import { ORN_GLYPHS, ORN_W } from './glyphs.js';
import { refSvg } from './collect.js';
import { templatesFromAttempt } from './calibrate.js';

export const CATEGORIES = [
  ['grup', 'Kirişli gruplar'], ['nota', 'Tek notalar'], ['sus', 'Suslar'], ['ariza', 'Arızalar'],
  ['donanim', 'Donanımlar'], ['olcu', 'Ölçüler'], ['cizgi', 'Ölçü çizgileri'], ['susleme', 'Süslemeler'],
  ['diger', 'Legato, bağ, üçleme, 1./2. son'], ['donus', 'Senyö, Coda, D.C., Fin, Son'], ['nuans', 'Nüanslar, çatallar, cresc., rit.'],
  ['artik', 'Artikülasyonlar'], ['tekcizgi', 'Tek çizgi boncuk'],
];
// nüans/yazı sınıfı → yazı (Öğret şablonu adı)
// sözcüklerin hazır şablonu yoktur: ilk örnek tanınmaz, Kaydet'le kişisel şablon olur
const WORD_FIRST = 'İlk seferde tanınmaz: yanlış tanınsa da silmeden Kaydet’e basın, sonrakileri sizin yazınızdan tanır.';
const DYN_CLASS = { pp: 'dyn_pp', p: 'dyn_p', mp: 'dyn_mp', mf: 'dyn_mf', f: 'dyn_f', ff: 'dyn_ff', 'cresc.': 'w_cresc', 'dim.': 'w_dim', 'rit.': 'w_rit', 'a tempo': 'w_atempo' };

const N = (d, extra = {}) => ({ d, ...extra });
const g = (id, name, notes, extra = {}) => ({ id, cat: 'grup', name, notes, beam: true, ...extra });
const ACC_NAMES = { sharp: 'Bakiye diyezi (♯)', natural: 'Natürel', b4: 'Bakiye bemolü', b1: 'Koma bemolü', flat: 'Küçük mücenneb bemolü (♭)', d1: 'Koma diyezi', d5: 'Küçük mücenneb diyezi', d8: 'Büyük mücenneb diyezi', b8: 'Büyük mücenneb bemolü' };
const PITCH = { 0: 'mi', 1: 'fa', 2: 'sol', 3: 'la', 4: 'si', 5: 'do', 6: 're', 7: 'mi', 8: 'fa', 9: 'sol' };

export const LIB_ITEMS = [
  // --- kirişli gruplar (eserlerdeki sıklık sırasıyla) ---
  g('g_8_8', 'İki sekizlik', [N('8'), N('8')]),
  g('g_16x4', 'Dört onaltılık', [N('16'), N('16'), N('16'), N('16')]),
  g('g_8d_16', 'Noktalı sekizlik + onaltılık', [N('8', { dot: 1 }), N('16')]),
  g('g_16_16', 'İki onaltılık', [N('16'), N('16')]),
  g('g_8_16_16', 'Sekizlik + iki onaltılık', [N('8'), N('16'), N('16')]),
  g('g_8x3', 'Üç sekizlik', [N('8'), N('8'), N('8')]),
  g('g_16_16_8', 'İki onaltılık + sekizlik', [N('16'), N('16'), N('8')]),
  g('g_8t3', 'Sekizlik üçleme', [N('8', { tup: 1 }), N('8', { tup: 1 }), N('8', { tup: 1 })], { hint: 'Kirişin üstüne (ya da altına) "3" yazın' }),
  g('g_16d_32_16_16', 'Noktalı 16 + 32 + 16 + 16', [N('16', { dot: 1 }), N('32'), N('16'), N('16')]),
  g('g_16x3', 'Üç onaltılık', [N('16'), N('16'), N('16')]),
  g('g_16_8_16', 'Onaltılık + sekizlik + onaltılık', [N('16'), N('8'), N('16')]),
  g('g_16d_32_8', 'Noktalı 16 + 32 + 8', [N('16', { dot: 1 }), N('32'), N('8')]),
  g('g_8d_16_8', 'Noktalı 8 + 16 + 8', [N('8', { dot: 1 }), N('16'), N('8')]),
  g('g_8_16', 'Sekizlik + onaltılık', [N('8'), N('16')]),
  g('g_32x4_16_16', 'Dört otuzikilik + iki onaltılık', [N('32'), N('32'), N('32'), N('32'), N('16'), N('16')]),
  g('g_8x4', 'Dört sekizlik', [N('8'), N('8'), N('8'), N('8')]),
  g('g_16t3', 'Onaltılık üçleme', [N('16', { tup: 1 }), N('16', { tup: 1 }), N('16', { tup: 1 })], { hint: 'Kirişin üstüne (ya da altına) "3" yazın' }),
  g('g_16d_32_16', 'Noktalı 16 + 32 + 16', [N('16', { dot: 1 }), N('32'), N('16')]),
  g('g_8_8d', 'Sekizlik + noktalı sekizlik', [N('8'), N('8', { dot: 1 })]),
  g('g_16_16_8_8', 'İki onaltılık + iki sekizlik', [N('16'), N('16'), N('8'), N('8')]),
  g('g_16_8', 'Onaltılık + sekizlik', [N('16'), N('8')]),
  g('g_16_8d', 'Onaltılık + noktalı sekizlik', [N('16'), N('8', { dot: 1 })]),
  g('g_32x8', 'Sekiz otuzikilik', [N('32'), N('32'), N('32'), N('32'), N('32'), N('32'), N('32'), N('32')]),
  g('g_8d_16x3', 'Noktalı 8 + üç onaltılık', [N('8', { dot: 1 }), N('16'), N('16'), N('16')]),
  // --- tek notalar ---
  ...[['w', 'Birlik nota'], ['h', 'İkilik nota'], ['h', 'Noktalı ikilik', 1], ['q', 'Dörtlük nota'], ['q', 'Noktalı dörtlük', 1],
    ['8', 'Sekizlik (bayraklı)'], ['8', 'Noktalı sekizlik (bayraklı)', 1], ['16', 'Onaltılık (bayraklı)'], ['16', 'Noktalı onaltılık (bayraklı)', 1], ['32', 'Otuzikilik (bayraklı)']]
    .flatMap(([d, name, dot]) => {
      const base = { cat: 'nota', notes: [N(d, dot ? { dot: 1 } : {})], beam: false };
      if (d === 'w' || dot || d === '32') return [{ ...base, id: `n_${d}${dot ? 'd' : ''}`, name }];
      return [{ ...base, id: `n_${d}_up`, name: name + ' — sap yukarı', dir: 'up' }, { ...base, id: `n_${d}_down`, name: name + ' — sap aşağı', dir: 'down' }];
    }),
  // --- suslar ---
  ...[['8', 'Sekizlik sus'], ['q', 'Dörtlük sus'], ['h', 'İkilik sus'], ['w', 'Birlik sus'], ['16', 'Onaltılık sus'], ['32', 'Otuzikilik sus']]
    .map(([d, name]) => ({ id: 'r_' + d, cat: 'sus', name, rest: d, hint: d === 'w' ? '4. çizgiden (üstten 2.) sarkan dolu dikdörtgen' : d === 'h' ? '3. çizginin üstüne oturan dolu dikdörtgen' : '' })),
  // --- arızalar (notayla) ---
  ...Object.entries(ACC_NAMES).map(([acc, name]) => ({ id: 'a_' + acc, cat: 'ariza', name: name + ' + nota', acc, hint: 'Arızayı VE hemen sağına bir dörtlük nota yazın (yalnız arıza yetmez)' })),
  // --- donanımlar (eserlerdeki sıklık sırasıyla) ---
  ...[[[4, 'b1'], [8, 'sharp']], [[4, 'b1']], [[4, 'b4'], [5, 'sharp']], [[4, 'b4'], [8, 'sharp'], [5, 'sharp']], [[4, 'flat']], [[4, 'flat'], [7, 'flat']],
    [[4, 'b1'], [6, 'b4']], [[4, 'b1'], [7, 'b1']], [[9, 'sharp'], [6, 'sharp']], [[8, 'sharp']]]
    .map(accs => ({ id: 'k_' + accs.map(([p, a]) => p + a).join('_'), cat: 'donanim', key: accs.map(([p, acc]) => ({ p, acc })),
      name: 'Donanım: ' + accs.map(([p, a]) => `${PITCH[p]} ${ACC_NAMES[a].split(' (')[0].toLowerCase()}`).join(', '), hint: 'Satır başındaki "donanım" alanına, soldan sağa' })),
  // --- ölçüler ---
  ...[[4, 4], [6, 4], [8, 8], [10, 8], [9, 8], [7, 4], [5, 8], [10, 4], [2, 4], [9, 4], [7, 8], [3, 4], [8, 4], [6, 8], [4, 2]]
    .map(([a, b]) => ({ id: `t_${a}_${b}`, cat: 'olcu', name: `Ölçü ${a}/${b}`, time: [a, b], hint: 'Satır başındaki "ölçü" alanına, iki rakam alt alta' })),
  // --- ölçü çizgileri ---
  { id: 'b_single', cat: 'cizgi', name: 'Ölçü çizgisi', bar: ['single'] },
  { id: 'b_repEnd', cat: 'cizgi', name: 'Tekrar sonu (:|)', bar: ['repEnd'] },
  { id: 'b_repStart', cat: 'cizgi', name: 'Tekrar başı (|:)', bar: ['repStart'] },
  { id: 'b_final', cat: 'cizgi', name: 'Bitiş çizgisi', bar: ['final', 'double'], hint: 'İnce + kalın çizgi' },
  { id: 'b_repBoth', cat: 'cizgi', name: 'Tekrar sonu ve başı (:||:)', bar: ['repBoth'] },
  // --- diğer ---
  { id: 'o_slur', cat: 'diger', name: 'Legato (iki nota + kavis)', slur: true, hint: 'İki dörtlük nota yazın, sonra başlarını birleştiren kavisi çekin' },
  { id: 'o_volta1', cat: 'diger', name: '1. son', volta: 1, hint: 'Bir ölçü çizgisi ve nota yazın; ölçünün üstüne "1" ve parantez çizgisi' },
  { id: 'o_volta2', cat: 'diger', name: '2. son', volta: 2, hint: 'Bir ölçü çizgisi ve nota yazın; ölçünün üstüne "2" ve parantez çizgisi' },
  { id: 'o_tie', cat: 'diger', name: 'Bağ (aynı ses, iki nota + kavis)', tie: true, hint: 'Aynı perdede iki dörtlük nota yazın, sonra başlarını birleştiren kavisi çekin' },
  { id: 'o_qt3', cat: 'diger', name: 'Dörtlük üçleme', notes: [N('q', { tup: 1 }), N('q', { tup: 1 }), N('q', { tup: 1 })], beam: false, hint: 'Üç dörtlük nota yazın, sonra üstüne (ya da altına) "3"' },
  // --- süslemeler (notanın üstüne) ---
  ...[['trill', 'Tril (tr)'], ['mordent', 'Mordan'], ['mordentLower', 'Ters mordan (çizgili)'], ['turn', 'Grupetto (∽)']]
    .map(([orn, name]) => ({ id: 'm_' + orn, cat: 'susleme', name: name + ' + nota', orn, hint: 'Bir dörtlük nota yazın, sonra notanın üstüne süslemeyi' })),
  // --- dönüş işaretleri ---
  { id: 'v_segno', cat: 'donus', name: 'Senyö (𝄋)', nav: 'segno', hint: 'Bir nota yazın, sonra notanın hizasında portenin üstüne senyö' },
  { id: 'v_coda', cat: 'donus', name: 'Coda (𝄌)', nav: 'coda', hint: 'Bir nota yazın, sonra notanın hizasında portenin üstüne coda' },
  { id: 'v_dc', cat: 'donus', name: 'D.C. (başa dön)', nav: 'dc', hint: 'Bir ölçü çizgisi yazın, sonra çizginin soluna, portenin altına D.C.' },
  { id: 'v_fin', cat: 'donus', name: 'Fin', nav: 'fine', text: 'Fin', hint: 'Bir ölçü çizgisi yazın, sonra çizginin soluna, portenin altına Fin' },
  { id: 'v_son', cat: 'donus', name: 'Son', nav: 'fine', text: 'Son', hint: 'Bir ölçü çizgisi yazın, sonra çizginin soluna, portenin altına Son' },
  // --- nüanslar ve çatallar (portenin altına) ---
  ...['p', 'mf', 'f', 'mp', 'pp', 'ff'].map(d => ({ id: 'y_' + d, cat: 'nuans', name: 'Nüans ' + d, dyn: d, hint: `Bir nota yazın, sonra notanın altına, portenin altına ${d}` })),
  { id: 'y_hcresc', cat: 'nuans', name: 'Crescendo çatalı (<)', hair: 'cresc', hint: 'Portenin altına, soldan sağa açılan < çatalı' },
  { id: 'y_hdim', cat: 'nuans', name: 'Decrescendo çatalı (>)', hair: 'dim', hint: 'Portenin altına, sağa doğru kapanan > çatalı' },
  ...['cresc.', 'dim.'].map(w => ({ id: 'y_' + DYN_CLASS[w], cat: 'nuans', name: w, dyn: w, hint: `Bir nota yazın, sonra portenin altına ${w}. ${WORD_FIRST}` })),
  ...['rit.', 'a tempo'].map(w => ({ id: 'y_' + DYN_CLASS[w], cat: 'nuans', name: w, dyn: w, above: true, hint: `Bir nota yazın, sonra portenin üstüne ${w}. ${WORD_FIRST}` })),
  // --- artikülasyonlar (sapın karşı yanına; fermata üste) ---
  { id: 'a_staccato', cat: 'artik', name: 'Staccato (nokta)', art: 'staccato', hint: 'Bir dörtlük nota yazın, sonra başın sapsız yanına (sap yukarıysa altına) küçük nokta' },
  { id: 'a_tenuto', cat: 'artik', name: 'Tenuto (çizgi)', art: 'tenuto', hint: 'Bir dörtlük nota yazın, sonra başın sapsız yanına kısa yatay çizgi' },
  { id: 'a_accent', cat: 'artik', name: 'Aksan (>)', art: 'accent', hint: 'Bir dörtlük nota yazın, sonra başın sapsız yanına küçük >' },
  { id: 'a_fermata', cat: 'artik', name: 'Fermata', art: 'fermata', hint: 'Bir dörtlük nota yazın, sonra notanın üstüne yay ve altına nokta' },
  // --- tek çizgi boncuk: dolu baş karalanmaz, tek kısa (eğik) çizgiyle yazılır; örnekteki perdelere ---
  ...TEK_CIZGI(),
];

// tek çizgi boncuk biçimleri. ps: perdeler (0 = alt çizgi mi … 8 = üst çizgi fa); bg: kiriş grubu (null = kirişsiz)
function TEK_CIZGI() {
  const L = (id, name, notes, ps, extra = {}) => ({ id: 'l_' + id, cat: 'tekcizgi', name, notes, ps, line: true, beam: false,
    hint: 'Boncukları karalamadan, tek kısa çizgiyle yazın; örnekteki perdelere', ...extra });
  const q = N('q'), e = N('8'), s = N('16');
  return [
    L('q_up_cizgi', 'Dörtlük, çizgide — sap yukarı', [q], [2], { dir: 'up' }),
    L('q_up_aralik', 'Dörtlük, aralıkta — sap yukarı', [q], [3], { dir: 'up' }),
    L('q_down_cizgi', 'Dörtlük, çizgide — sap aşağı', [q], [6], { dir: 'down' }),
    L('q_down_aralik', 'Dörtlük, aralıkta — sap aşağı', [q], [7], { dir: 'down' }),
    L('q_ek_alt', 'Dörtlük, ek çizgide (alt do)', [q], [-2], { dir: 'up' }),
    L('q_ek_ust', 'Dörtlük, ek çizgide (üst la)', [q], [10], { dir: 'down' }),
    L('qd', 'Noktalı dörtlük', [N('q', { dot: 1 })], [3], { dir: 'up' }),
    L('8_up', 'Sekizlik (bayraklı) — sap yukarı', [e], [1], { dir: 'up' }),
    L('8_down', 'Sekizlik (bayraklı) — sap aşağı', [e], [7], { dir: 'down' }),
    L('16_up', 'Onaltılık (bayraklı)', [s], [2], { dir: 'up' }),
    L('g_8_8', 'İki sekizlik, kirişli', [e, e], [2, 3], { bg: [0, 0], dir: 'up' }),
    L('g_8_8_down', 'İki sekizlik, kirişli — sap aşağı', [e, e], [7, 6], { bg: [0, 0], dir: 'down' }),
    L('g_16x4', 'Dört onaltılık', [s, s, s, s], [1, 2, 3, 2], { bg: [0, 0, 0, 0], dir: 'up' }),
    L('g_16x4_down', 'Dört onaltılık — sap aşağı', [s, s, s, s], [8, 7, 6, 5], { bg: [0, 0, 0, 0], dir: 'down' }),
    L('g_8d_16', 'Noktalı sekizlik + onaltılık', [N('8', { dot: 1 }), s], [3, 2], { bg: [0, 0], dir: 'up' }),
    L('g_8_16_16', 'Sekizlik + iki onaltılık', [e, s, s], [2, 3, 4], { bg: [0, 0, 0], dir: 'up' }),
    L('g_16_16_8', 'İki onaltılık + sekizlik', [s, s, e], [6, 5, 4], { bg: [0, 0, 0], dir: 'down' }),
    L('g_8x3_seq', 'Üç sekizlik, adım adım', [e, e, e], [1, 2, 3], { bg: [0, 0, 0], dir: 'up' }),
    L('a_sharp', 'Bakiye diyezi + nota', [q], [5], { acc: 'sharp', dir: 'down' }),
    L('a_b4', 'Bakiye bemolü + nota', [q], [4], { acc: 'b4', dir: 'down' }),
    L('a_b1', 'Koma bemolü + nota', [q], [3], { acc: 'b1', dir: 'up' }),
    L('a_natural', 'Natürel + nota', [q], [2], { acc: 'natural', dir: 'up' }),
    L('o_dortluk4', 'Bir ölçü: dört dörtlük', [q, q, q, q], [1, 3, 5, 7], { dir: 'auto' }),
    L('o_karisik', 'Bir ölçü: dörtlük, iki sekizlik, dört onaltılık, dörtlük', [q, e, e, s, s, s, s, q], [5, 6, 7, 8, 7, 6, 5, 4],
      { bg: [null, 0, 0, 1, 1, 1, 1, null], dir: 'down' }),
    L('o_inis', 'Bir ölçü: iki sekizlik, iki sekizlik, dörtlük, dörtlük', [e, e, e, e, q, q], [4, 3, 2, 1, 0, 2],
      { bg: [0, 0, 1, 1, null, null], dir: 'up' }),
  ];
}

// ---------- örnek resimler ----------
const LEVEL = d => ({ '8': 1, '16': 2, '32': 3 })[d] || 0;
/** Nota/grup resmi: süreler, noktalar, kirişler (alt kirişler ve kancalar), üçleme işareti */
export function notesRefSvg(item) {
  const ns = item.notes, n = ns.length, down = item.dir === 'down', gap = n > 4 ? 1.7 : 2.2;
  const w = Math.max(6, n * gap + 1.4);
  const staff = [0, 1, 2, 3, 4].map(y => `<line x1="-0.5" x2="${w}" y1="${y}" y2="${y}" class="st"/>`).join('');
  const xs = ns.map((_, i) => 1 + i * gap), y = down ? 1 : 3;
  const sx = x => down ? x - 0.56 : x + 0.56, tipY = down ? y + 3.3 : y - 3.3, sg = down ? -1 : 1;
  let body = '';
  ns.forEach((nn, i) => {
    const x = xs[i], filled = !['w', 'h'].includes(nn.d);
    body += `<ellipse cx="${x}" cy="${y}" rx="0.6" ry="0.43" transform="rotate(-22 ${x} ${y})" ${filled ? 'fill="currentColor"' : 'fill="none" stroke="currentColor" stroke-width="0.16"'}/>`;
    if (nn.d !== 'w') body += `<line x1="${sx(x)}" x2="${sx(x)}" y1="${y}" y2="${tipY}" stroke="currentColor" stroke-width="0.12"/>`;
    if (nn.dot) body += `<circle cx="${x + 0.95}" cy="${y - 0.25}" r="0.17" fill="currentColor"/>`;
  });
  if (item.beam && n > 1) {
    for (let lv = 1; lv <= 3; lv++) {
      const by = tipY + sg * (lv - 1) * 0.75;
      for (let i = 0; i < n; i++) {
        if (LEVEL(ns[i].d) < lv) continue;
        let k = i; while (k + 1 < n && LEVEL(ns[k + 1].d) >= lv) k++;
        if (lv === 1) k = n - 1;
        if (k > i) body += `<line x1="${sx(xs[i])}" x2="${sx(xs[k])}" y1="${by}" y2="${by}" stroke="currentColor" stroke-width="0.45"/>`;
        else {
          // kanca kiriş: noktalı notadan sonra ya da grubun sonunda sola, öbür durumda sağa
          const toLeft = i === n - 1 || (i > 0 && !!ns[i - 1].dot);
          const x2 = sx(xs[i]) + (toLeft ? -0.9 : 0.9);
          body += `<line x1="${sx(xs[i])}" x2="${x2}" y1="${by}" y2="${by}" stroke="currentColor" stroke-width="0.45"/>`;
        }
        i = k;
      }
    }
    if (ns.some(nn => nn.tup)) body += `<text x="${(xs[0] + xs[n - 1]) / 2}" y="${down ? tipY + 1.6 : tipY - 0.6}" font-size="1.5" text-anchor="middle" font-style="italic" fill="currentColor">3</text>`;
  } else {
    if (n > 1 && ns.some(nn => nn.tup)) body += `<text x="${(xs[0] + xs[n - 1]) / 2 + 0.56}" y="${down ? tipY + 1.6 : tipY - 0.6}" font-size="1.5" text-anchor="middle" font-style="italic" fill="currentColor">3</text>`;
    ns.forEach((nn, i) => { for (let k = 0; k < LEVEL(nn.d); k++) { const y0 = tipY + sg * k * 0.8; body += `<path d="M${sx(xs[i])} ${y0} c 0.3 ${sg * 0.7} 1.2 ${sg * 1.1} 0.8 ${sg * 2.2}" fill="none" stroke="currentColor" stroke-width="0.16"/>`; } });
  }
  return `<svg viewBox="-0.8 -2.5 ${w + 0.6} 9" class="ref wide">${staff}${body}</svg>`;
}
function keyRefSvg(item) {
  const staff = [0, 1, 2, 3, 4].map(y => `<line x1="-0.5" x2="6.5" y1="${y}" y2="${y}" class="st"/>`).join('');
  let x = 0.8, body = '';
  for (const { p, acc } of item.key) { body += glyphSvg(acc, x, (8 - p) / 2); x += (ACCS[acc] ? ACCS[acc].w : 1) + 0.35; }
  return `<svg viewBox="-0.5 -2.5 7 9" class="ref">${staff}${body}</svg>`;
}
function simpleRef(body, w = 6) {
  const staff = [0, 1, 2, 3, 4].map(y => `<line x1="-0.5" x2="${w}" y1="${y}" y2="${y}" class="st"/>`).join('');
  return `<svg viewBox="-0.5 -2.5 ${w + 1} 9" class="ref">${staff}${body}</svg>`;
}
const BL = (x, wd = 0.14) => `<line x1="${x}" x2="${x}" y1="0" y2="4" stroke="currentColor" stroke-width="${wd}"/>`;
const DOT2 = x => `<circle cx="${x}" cy="1.5" r="0.2" fill="currentColor"/><circle cx="${x}" cy="2.5" r="0.2" fill="currentColor"/>`;
const HEAD = (x, y, s = 1) => `<ellipse cx="${x}" cy="${y}" rx="${0.6 * s}" ry="${0.43 * s}" transform="rotate(-22 ${x} ${y})" fill="currentColor"/>`;
/** Tek çizgi boncuklu örnek: başlar kısa eğik çizgi, gerçek perdelerinde; ek çizgiler, kiriş grupları */
export function lineRefSvg(item) {
  const ns = item.notes, n = ns.length, gap = n > 4 ? 1.6 : 2.1;
  const accW = item.acc ? (ACCS[item.acc] ? ACCS[item.acc].w : 1) + 1.6 : 0;
  const w = Math.max(6, n * gap + 1.4 + accW);
  const staff = [0, 1, 2, 3, 4].map(y => `<line x1="-0.5" x2="${w}" y1="${y}" y2="${y}" class="st"/>`).join('');
  const ys = item.ps.map(p => (8 - p) / 2), xs = ns.map((_, i) => 1 + accW + i * gap);
  const dirOf = i => item.dir === 'auto' || !item.dir ? (item.ps[i] >= 4 ? 'down' : 'up') : item.dir;
  const bg = item.bg || ns.map(() => null);
  // kiriş grubunun ortak sap ucu (düz kiriş)
  const tip = i => {
    const d = dirOf(i), mates = bg[i] == null ? [i] : bg.map((g, k) => g === bg[i] ? k : -1).filter(k => k >= 0);
    return d === 'up' ? Math.min(...mates.map(k => ys[k])) - 3.3 : Math.max(...mates.map(k => ys[k])) + 3.3;
  };
  const sx = i => dirOf(i) === 'up' ? xs[i] + 0.5 : xs[i] - 0.5;
  let body = '';
  if (item.acc) body += glyphSvg(item.acc, xs[0] - accW + 0.1, ys[0]);
  ns.forEach((nn, i) => {
    const x = xs[i], y = ys[i];
    // ek çizgiler
    for (let ly = 5; ly <= y + 0.01; ly++) body += `<line x1="${x - 0.9}" x2="${x + 0.9}" y1="${ly}" y2="${ly}" class="st"/>`;
    for (let ly = -1; ly >= y - 0.01; ly--) body += `<line x1="${x - 0.9}" x2="${x + 0.9}" y1="${ly}" y2="${ly}" class="st"/>`;
    body += `<line x1="${x - 0.55}" x2="${x + 0.55}" y1="${y + 0.22}" y2="${y - 0.22}" stroke="currentColor" stroke-width="0.26" stroke-linecap="round"/>`;
    body += `<line x1="${sx(i)}" x2="${sx(i)}" y1="${y}" y2="${tip(i)}" stroke="currentColor" stroke-width="0.12"/>`;
    if (nn.dot) body += `<circle cx="${x + 0.95}" cy="${y - (item.ps[i] % 2 ? 0 : 0.5)}" r="0.17" fill="currentColor"/>`;
  });
  const done = new Set();
  ns.forEach((nn, i) => {
    const sg = dirOf(i) === 'up' ? 1 : -1, ty = tip(i);
    if (bg[i] == null) {
      for (let k = 0; k < LEVEL(nn.d); k++) { const y0 = ty + sg * k * 0.8; body += `<path d="M${sx(i)} ${y0} c 0.3 ${sg * 0.7} 1.2 ${sg * 1.1} 0.8 ${sg * 2.2}" fill="none" stroke="currentColor" stroke-width="0.16"/>`; }
      return;
    }
    if (done.has(bg[i])) return;
    done.add(bg[i]);
    const idx = bg.map((g, k) => g === bg[i] ? k : -1).filter(k => k >= 0), m = idx.length;
    for (let lv = 1; lv <= 3; lv++) {
      const by = ty + sg * (lv - 1) * 0.75;
      for (let a = 0; a < m; a++) {
        if (LEVEL(ns[idx[a]].d) < lv) continue;
        let b = a; while (b + 1 < m && LEVEL(ns[idx[b + 1]].d) >= lv) b++;
        if (lv === 1) b = m - 1;
        if (b > a) body += `<line x1="${sx(idx[a])}" x2="${sx(idx[b])}" y1="${by}" y2="${by}" stroke="currentColor" stroke-width="0.45"/>`;
        else {
          const toLeft = a === m - 1 || (a > 0 && !!ns[idx[a - 1]].dot);
          body += `<line x1="${sx(idx[a])}" x2="${sx(idx[a]) + (toLeft ? -0.9 : 0.9)}" y1="${by}" y2="${by}" stroke="currentColor" stroke-width="0.45"/>`;
        }
        a = b;
      }
    }
  });
  const top = Math.min(-2.5, ...ys.map(y => y - 4)), bot = Math.max(6.5, ...ys.map(y => y + 4));
  return `<svg viewBox="-0.8 ${top} ${w + 0.6} ${bot - top}" class="ref wide">${staff}${body}</svg>`;
}
export function libRef(item) {
  if (item.line) return lineRefSvg(item);
  if (item.notes) return notesRefSvg(item);
  if (item.rest) return simpleRef(restSvg(item.rest, 3));
  if (item.acc) return refSvg('acc_' + item.acc);
  if (item.key) return keyRefSvg(item);
  if (item.time) return refSvg(`ts_${item.time[0]}_${item.time[1]}`);
  if (item.bar) {
    const k = item.bar[0];
    return simpleRef(k === 'single' ? BL(3) : k === 'repEnd' ? DOT2(2.4) + BL(3) + BL(3.4, 0.4) : k === 'repStart' ? BL(2.6, 0.4) + BL(3) + DOT2(3.6) :
      k === 'final' ? BL(2.8) + BL(3.3, 0.4) : DOT2(1.9) + BL(2.5) + BL(2.9, 0.4) + BL(3.3) + DOT2(3.9));
  }
  if (item.slur) return simpleRef(HEAD(1.5, 3) + `<line x1="2.06" x2="2.06" y1="3" y2="-0.3" stroke="currentColor" stroke-width="0.12"/>` + HEAD(4.5, 2.5) + `<line x1="5.06" x2="5.06" y1="2.5" y2="-0.8" stroke="currentColor" stroke-width="0.12"/><path d="M1.4 3.7 Q3 5 4.6 3.2" fill="none" stroke="currentColor" stroke-width="0.14"/>`);
  if (item.volta) return simpleRef(BL(0.5) + HEAD(2.5, 3) + `<line x1="3.06" x2="3.06" y1="3" y2="-0.3" stroke="currentColor" stroke-width="0.12"/><path d="M1 -1.2 L1 -2.3 L5.5 -2.3" fill="none" stroke="currentColor" stroke-width="0.12"/><text x="1.4" y="-1.2" font-size="1.1" fill="currentColor">${item.volta}.</text>`);
  const STEM_DOWN = (x, y) => `<line x1="${x - 0.56}" x2="${x - 0.56}" y1="${y}" y2="${y + 3.3}" stroke="currentColor" stroke-width="0.12"/>`;
  if (item.tie) return simpleRef(HEAD(1.5, 2) + STEM_DOWN(1.5, 2) + HEAD(4.5, 2) + STEM_DOWN(4.5, 2) + `<path d="M1.9 1.3 Q3 0.3 4.1 1.3" fill="none" stroke="currentColor" stroke-width="0.16"/>`);
  if (item.orn) { const w = ORN_W[item.orn]; return simpleRef(HEAD(3, 1) + STEM_DOWN(3, 1) + `<path transform="translate(${3 - w / 2} -0.9) scale(0.004 -0.004)" d="${ORN_GLYPHS[item.orn]}" fill="currentColor"/>`); }
  if (item.nav === 'segno' || item.nav === 'coda') return simpleRef(HEAD(3, 1) + STEM_DOWN(3, 1) + navSvg(item.nav, 3, -1.4));
  if (item.hair) return simpleRef(HEAD(1.5, 2) + STEM_DOWN(1.5, 2) + `<path d="${item.hair === 'cresc' ? 'M5.5 5.2 L1.2 5.8 L5.5 6.4' : 'M1.2 5.2 L5.5 5.8 L1.2 6.4'}" fill="none" stroke="currentColor" stroke-width="0.12"/>`);
  if (item.art) return simpleRef(HEAD(3, 2) + STEM_DOWN(3, 2) + articSvg({ kind: item.art, x: 3, y: item.art === 'fermata' ? -0.8 : item.art === 'accent' ? -0.9 : 0.5 }));
  if (item.dyn) return simpleRef(HEAD(3, 2) + STEM_DOWN(3, 2) + `<text x="${item.above ? 2.4 : 3}" y="${item.above ? -1.6 : 6.6}" font-size="${item.dyn.length > 2 ? 1.3 : 1.8}" font-style="italic" font-weight="700" text-anchor="${item.above ? 'start' : 'middle'}" font-family="Georgia, serif" fill="currentColor">${item.dyn}</text>`);
  if (item.nav) return simpleRef(HEAD(2, 3) + `<line x1="2.56" x2="2.56" y1="3" y2="-0.3" stroke="currentColor" stroke-width="0.12"/>` + BL(4.8) + `<text x="4.6" y="5.9" font-size="1.3" font-style="italic" font-weight="700" text-anchor="end" fill="currentColor">${item.nav === 'dc' ? 'D.C.' : item.text}</text>`);
  return '';
}

// ---------- hedef kontrolü ----------
export function libMatches(item, syms) {
  const notes = syms.filter(s => s.type === 'note').sort((a, b) => a.x - b.x);
  const rests = syms.filter(s => s.type === 'rest'), other = syms.filter(s => !['note', 'rest'].includes(s.type));
  if (item.notes) {
    if (notes.length !== item.notes.length || rests.length) return false;
    const ok = item.notes.every((w, i) => notes[i].dur === w.d && (notes[i].dots || 0) === (w.dot || 0) && !!notes[i].tuplet === !!w.tup);
    if (!ok) return false;
    // perdesi verilmiş örnekler (tek çizgi boncuk): tek baş, doğru perde; arıza istenmişse o arıza
    if (item.ps && !notes.every((nn, i) => nn.heads && nn.heads.length === 1 && nn.heads[0].p === item.ps[i])) return false;
    if (item.ps && item.acc && notes[0].heads[0].acc !== item.acc) return false;
    if (item.bg) {
      return notes.every((nn, i) => {
        if (item.bg[i] == null) return !nn.beam;
        if (!nn.beam) return false;
        return notes.every((mm, k) => item.bg[k] == null || (item.bg[k] === item.bg[i]) === (mm.beam === nn.beam));
      });
    }
    if (item.beam && notes.length > 1) return notes.every(n => n.beam && n.beam === notes[0].beam);
    return notes.every(n => !n.beam);
  }
  if (item.rest) return rests.length === 1 && !notes.length && rests[0].dur === item.rest;
  if (item.acc) return notes.length === 1 && notes[0].heads.some(h => h.acc === item.acc);
  if (item.key) {
    const k = other.find(s => s.type === 'keysig');
    if (!k) return false;
    const a = k.accs.map(x => x.p + x.acc).sort().join(','), b = item.key.map(x => x.p + x.acc).sort().join(',');
    return a === b;
  }
  if (item.time) return other.some(s => s.type === 'timesig' && s.num === item.time[0] && s.den === item.time[1]);
  if (item.bar) return !notes.length && other.some(s => s.type === 'bar' && item.bar.includes(s.kind));
  if (item.slur) return notes.length === 2 && other.some(s => s.type === 'slur');
  if (item.volta) return other.some(s => s.type === 'volta' && s.n === item.volta);
  if (item.tie) return notes.length === 2 && !!notes[0].tie;
  if (item.orn) return notes.length === 1 && notes[0].orn === item.orn;
  if (item.nav) return other.some(s => s.type === 'nav' && s.kind === item.nav && (!item.text || (s.text || 'Son') === item.text));
  if (item.dyn) return other.some(s => s.type === 'text' && s.text === item.dyn);
  if (item.hair) return other.some(s => s.type === 'hairpin' && s.kind === item.hair);
  if (item.art) return notes.length === 1 && (notes[0].artic || []).includes(item.art);
  return false;
}

// ---------- kişisel şablon ----------
/** Bu örnekten çıkarılabilecek şablonlar (yalnız şablonla tanınan sınıflar). zones: satır başı alanları */
export function libTemplates(item, strokes, syms, zones) {
  if (item.line) return []; // tek çizgi boncuk örnekleri yalnız ölçüm/ayar verisi
  if (item.rest) return templatesFromAttempt({ type: 'rest', dur: item.rest }, strokes, syms, zones);
  if (item.acc) return templatesFromAttempt({ type: 'acc', acc: item.acc }, strokes, syms, zones);
  if (item.time) return templatesFromAttempt({ type: 'timesig', num: item.time[0], den: item.time[1] }, strokes, syms, zones);
  if (item.dyn) {
    // nüans portenin altında, rit./a tempo üstünde: yalnız o bölgedeki çizgiler
    const S = strokes.map(st => st.pts.map(([x, y]) => ({ x, y }))).filter(st => st.length);
    const bx = st => { const ys = st.map(p => p.y); return { minY: Math.min(...ys), maxY: Math.max(...ys) }; };
    const pick = item.above ? S.filter(st => bx(st).maxY < 0.15) : S.filter(st => bx(st).minY > 4.5);
    return pick.length && pick.length <= 10 ? [{ name: DYN_CLASS[item.dyn], strokes: pick }] : [];
  }
  if (item.art) {
    // işaretin çizgileri: nota başının yüksekliğinden belirgin uzakta, sap boyunda olmayan kısa çizgiler
    const n = syms.find(x => x.type === 'note');
    if (!n) return [];
    const S = strokes.map(st => st.pts.map(([x, y]) => ({ x, y }))).filter(st => st.length);
    const ys = n.heads.map(h => (8 - h.p) / 2), top = Math.min(...ys) - 0.55, bot = Math.max(...ys) + 0.55;
    const pick = S.filter(st => { const yy = st.map(p => p.y), lo = Math.min(...yy), hi = Math.max(...yy); return hi - lo < 1.9 && (hi < top || lo > bot); });
    return pick.length && pick.length <= 3 ? [{ name: 'art_' + item.art, strokes: pick }] : [];
  }
  if (item.orn || item.nav) {
    // işaretin çizgileri: süsleme notanın üstünde, senyö/coda portenin üstünde, D.C./Fin/Son portenin altında
    const S = strokes.map(st => st.pts.map(([x, y]) => ({ x, y }))).filter(st => st.length);
    const bx = st => { const ys = st.map(p => p.y); return { minY: Math.min(...ys), maxY: Math.max(...ys) }; };
    let pick;
    if (item.orn) {
      const n = syms.find(x => x.type === 'note');
      if (!n) return [];
      const top = Math.min(...n.heads.map(h => (8 - h.p) / 2));
      pick = S.filter(st => bx(st).maxY < top - 1.0 && bx(st).maxY < 0.5);
    } else if (item.nav === 'segno' || item.nav === 'coda') pick = S.filter(st => bx(st).maxY < -0.3);
    else pick = S.filter(st => bx(st).minY > 4.3);
    if (!pick.length || pick.length > 6) return [];
    const name = item.orn || (item.nav === 'dc' ? 'navDC' : item.nav === 'fine' ? (item.text === 'Fin' ? 'navFin' : 'navSon') : item.nav);
    return [{ name, strokes: pick }];
  }
  if (item.key && zones) {
    // donanım alanındaki çizgileri x'e göre işaretlere ayır; işaret sayısı tutarsa her biri kendi arızasının şablonu
    const S = strokes.map(s => s.pts.map(([x, y]) => ({ x, y }))).filter(st => st.length);
    const box = st => { const xs = st.map(p => p.x); return { minX: Math.min(...xs), maxX: Math.max(...xs) }; };
    if (S.some(st => box(st).maxX > zones.keyEnd + 0.4)) return [];
    const items = S.map(st => ({ st, b: box(st) })).sort((a, b) => a.b.minX - b.b.minX);
    const clusters = [];
    for (const it of items) { const c = clusters[clusters.length - 1]; if (c && it.b.minX < c.maxX + 0.2) { c.strokes.push(it.st); c.maxX = Math.max(c.maxX, it.b.maxX); } else clusters.push({ strokes: [it.st], maxX: it.b.maxX }); }
    if (clusters.length !== item.key.length) return [];
    return clusters.map((c, i) => ({ name: item.key[i].acc, strokes: c.strokes }));
  }
  return [];
}
