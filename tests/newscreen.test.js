// Yeni eser ekranı: her şablonun kart önizlemesi gerçek dizgiyle çizilir (porteler, anahtarlar, parti adları).
import { SCORE_TEMPLATES } from '../js/scoretemplates.js';
import { templatePreview, templateMeta } from '../js/tplpreview.js';
import { NEW_ITEMS } from '../js/newscreen.js';
let pass = 0, fail = 0;
const check = (n, g, w) => { if (JSON.stringify(g) === JSON.stringify(w)) pass++; else { fail++; console.log(`✗ ${n}\n   beklenen: ${JSON.stringify(w)}\n   gelen:    ${JSON.stringify(g)}`); } };
const count = (s, re) => (s.match(re) || []).length;

check('kartlar: katalog sırasıyla, Genel\'in ardından Özel', NEW_ITEMS.map(it => it.name), [...SCORE_TEMPLATES.slice(0, 3).map(t => t.name), 'Özel', ...SCORE_TEMPLATES.slice(3).map(t => t.name)]);
for (const aspect of [0.6, 1.4, 2.4]) {
  for (const t of SCORE_TEMPLATES) {
    let p;
    try { p = templatePreview(t, aspect); } catch (e) { check(`${t.name} (${aspect}): çizilir`, e.message, true); continue; }
    check(`${t.name} (${aspect}): en az bir sistem`, p.systems >= 1, true);
    // ilk sistemde her porte beş çizgi
    check(`${t.name} (${aspect}): porte çizgileri`, count(p.svg, /class="staffline"/g) >= t.staves.length * 5, true);
    // çok partilide parti adları (ilk sistemde tam adla)
    const named = t.parts.filter(q => q.name);
    if (named.length) check(`${t.name} (${aspect}): parti adları`, named.every(q => p.svg.includes(`>${q.name.replace(/&/g, '&amp;')}<`)), true);
    check(`${t.name} (${aspect}): ölçü susları`, count(p.svg, /class="sym/g) > 0 || p.svg.includes('rest'), true);
    check(`${t.name} (${aspect}): viewBox`, /viewBox="[-\d. ]+"/.test(p.svg), true);
  }
}
// tek porteli şablon boş kalmasın: en az iki sistem
check('sol anahtarı: en az iki sistem', templatePreview(SCORE_TEMPLATES[0], 2.4).systems >= 2, true);
// büyük partisyon kartı doldurur (alt kısmı kesilir)
check('senfoni orkestrası: kesilerek sığar', templatePreview(SCORE_TEMPLATES.find(t => t.name === 'Senfoni Orkestrası'), 1.6).svg.includes('slice'), true);
check('meta: yaylı dörtlüsü', templateMeta(SCORE_TEMPLATES.find(t => t.name === 'Yaylı Dörtlüsü')), { count: '4 parti · 4 porte', list: 'Keman I · Keman II · Viyola · Viyolonsel' });
check('meta: birleşik dizek', templateMeta(SCORE_TEMPLATES.find(t => t.name === 'Birleşik Dizek')).count, '2 porte');
check('meta: fa anahtarı', templateMeta(SCORE_TEMPLATES.find(t => t.name === 'Fa Anahtarı')), { count: 'Tek porte', list: 'Fa anahtarlı boş porte' });

console.log(`\nYeni eser ekranı: ${pass} geçti, ${fail} kaldı`);
if (fail) process.exit(1);
