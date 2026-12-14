// Besteci anahtarları: eserin "Anahtar stili" seçimi, ekranda ve baskıda (PDF) kullanılması.
import { renderSheet, customClef, CLEF_STYLES } from '../js/render.js';
import { COMPOSER_CLEFS } from '../js/composerclefs.js';
import { USER_CLEFS } from '../js/userclefs.js';
import { buildPrintDoc } from '../js/print.js';
import { newDoc } from '../js/model.js';
import { MAX_W } from '../js/clefdraw.js';
import { PRINTED_CLEFS } from '../js/printedclefs.js';

let pass = 0, fail = 0;
const check = (n, g, w) => { if (JSON.stringify(g) === JSON.stringify(w)) pass++; else { fail++; console.log(`✗ ${n}\n   beklenen: ${JSON.stringify(w)}\n   gelen:    ${JSON.stringify(g)}`); } };
const full = r => r.svg + r.heads;
const doc = style => { const d = newDoc(); d.system = 'west'; d.staves = [{ clef: 'treble' }, { clef: 'bass' }]; if (style) d.clefStyle = style; return d; };

check('on besteci', COMPOSER_CLEFS.map(c => c.id), ['bach', 'haydn', 'mozart', 'beethoven', 'schubert', 'mendelssohn', 'schumann', 'brahms', 'debussy', 'ravel']);
for (const c of COMPOSER_CLEFS) {
  check(`${c.id}: şekil`, typeof c.d === 'string' && c.d.startsWith('M') && c.d.length > 500, true);
  check(`${c.id}: anahtar alanına sığar`, c.box.minX === 0.1 && c.box.maxX - c.box.minX <= MAX_W + 0.01, true);
  check(`${c.id}: sol çizgisini kapsar`, c.box.minY < 3 && c.box.maxY > 3, true);
  check(`${c.id}: kaynak`, /^https:\/\/commons\.wikimedia\.org\/wiki\/File:/.test(c.source) && !!c.license && !!c.work, true);
}
check('stiller: varsayılan, basılı, besteciler', CLEF_STYLES.map(s => s.id), ['', 'printed', ...COMPOSER_CLEFS.map(c => c.id)]);

const base = full(renderSheet(doc(), 300));
check('varsayılan: el çizimi sol anahtarı', base.includes(USER_CLEFS.treble.d), true);
const bee = COMPOSER_CLEFS.find(c => c.id === 'beethoven');
const sb = full(renderSheet(doc('beethoven'), 300));
check('Beethoven seçilince onun sol anahtarı', sb.includes(bee.d) && !sb.includes(USER_CLEFS.treble.d), true);
check('delikli şekil evenodd ile', sb.includes(`d="${bee.d}" fill="currentColor" fill-rule="evenodd"`), true);
check('fa anahtarı el çizimi kalır', sb.includes(USER_CLEFS.bass.d), true);
const pr = full(renderSheet(doc('printed'), 300));
check('basılı: el çizimleri yok', !pr.includes(USER_CLEFS.treble.d) && !pr.includes(USER_CLEFS.bass.d), true);
check('basılı: yerleşik çizim', pr !== base, true);
// basılı: bütün anahtarlar bilgisayar yazı tipiyle (Leland): sol, fa, alto/tenor (do), vurmalı
check('basılı: dört tür', Object.keys(PRINTED_CLEFS), ['treble', 'bass', 'c', 'perc']);
for (const k of Object.keys(PRINTED_CLEFS)) check(`basılı ${k}: alanına sığar`, PRINTED_CLEFS[k].box.maxX - PRINTED_CLEFS[k].box.minX <= MAX_W + 0.01, true);
check('basılı: sol ve fa Leland çizimi', pr.includes(PRINTED_CLEFS.treble.d) && pr.includes(PRINTED_CLEFS.bass.d), true);
{
  const d = doc('printed'); d.staves = [{ clef: 'alto' }, { clef: 'tenor' }, { clef: 'perc' }];
  const o = full(renderSheet(d, 300));
  check('basılı: do ve vurmalı anahtarı', o.includes(PRINTED_CLEFS.c.d) && o.includes(PRINTED_CLEFS.perc.d), true);
}
check('bilinmeyen stil: varsayılan', full(renderSheet(doc('yok'), 300)), base);
// baskı (PDF) belgesi stili taşır
const pd = buildPrintDoc(doc('debussy'));
check('baskı belgesinde stil', pd.clefStyle, 'debussy');
check('baskıda Debussy anahtarı', full(renderSheet(pd, 300)).includes(COMPOSER_CLEFS.find(c => c.id === 'debussy').d), true);
// stil eserden esere geçmez
renderSheet(doc('ravel'), 300);
check('sonraki eser kendi stilinde', full(renderSheet(doc(), 300)), base);
check('customClef stil sıfırlandı', customClef('treble').d, USER_CLEFS.treble.d);
// satır ortası anahtar değişikliği de stili kullanır
{
  const d = doc('mozart'); d.staves = [{ clef: 'bass' }]; d.symbols.push({ id: 'c1', type: 'clef', staff: 0, x: 20, clef: 'treble' });
  check('satır ortasında besteci anahtarı', full(renderSheet(d, 300)).includes(COMPOSER_CLEFS.find(c => c.id === 'mozart').d), true);
}

console.log(`composerclefs: ${pass} geçti, ${fail} başarısız`);
if (fail) process.exit(1);
