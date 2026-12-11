// Kalem sesi (Görünüm → Kalem sesi): kâğıda göre kalem türü, hız/basınç → şiddet.
import { PENS, PAPER_PEN, penFor, scratchLevel } from '../js/penscratch.js';
import { PAPER_THEMES } from '../js/themes.js';
let pass = 0, fail = 0;
const check = (n, g, w) => { if (JSON.stringify(g) === JSON.stringify(w)) pass++; else { fail++; console.log(`✗ ${n}\n   beklenen: ${JSON.stringify(w)}\n   gelen:    ${JSON.stringify(g)}`); } };

for (const t of PAPER_THEMES) check(`${t.id}: kalemi var`, !!PENS[penFor(t.id)], true);
for (const id of Object.keys(PAPER_PEN)) check(`${id}: kalem tanımlı`, !!PENS[PAPER_PEN[id]], true);
check('dönemler', ['ronesans', 'barok', 'klasik', 'romantik', 'cagdas', 'defter'].map(penFor), ['kaz', 'kaz', 'celik', 'celik', 'dolma', 'kursun']);
check('bilinmeyen kâğıt → kurşun kalem', penFor('yok'), 'kursun');
check('papirüs kalemi yok', 'kamis' in PENS || 'papirus' in PAPER_PEN, false);
check('durağan kalem sessiz', scratchLevel(0, 0.8), 0);
check('çok yavaş neredeyse sessiz', scratchLevel(0.02, 0.5), 0);
check('hız arttıkça yükselir', scratchLevel(0.2) < scratchLevel(0.6) && scratchLevel(0.6) < scratchLevel(1.2), true);
check('basınç arttıkça yükselir', scratchLevel(0.5, 0.2) < scratchLevel(0.5, 0.9), true);
check('basınç 0 (bilinmiyor) = orta', scratchLevel(0.5, 0), scratchLevel(0.5, 0.5));
check('üst sınır 1', scratchLevel(50, 1), 1);
for (const [id, p] of Object.entries(PENS)) check(`${id}: değerler`, [p.f, p.q, p.hp, p.lp, p.gain].every(v => v > 0) && p.hp < p.f && p.f < p.lp, true);

console.log(`kalem sesi: ${pass} geçti, ${fail} kaldı`);
if (fail) process.exit(1);
