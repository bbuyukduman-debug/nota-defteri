// Yeni eser → Şablondan: katalog tutarlılığı ve şablondan açılan eserin yapısı.
import { SCORE_TEMPLATES, TEMPLATE_CATS, applyTemplate } from '../js/scoretemplates.js';
import { newDoc, migrate, isMultiDoc, isHeaderKeysig } from '../js/model.js';
import { INSTRUMENTS, drumKey } from '../js/instruments.js';
import { renderSheet, layoutStaff } from '../js/render.js';
let pass = 0, fail = 0;
const check = (n, g, w) => { if (JSON.stringify(g) === JSON.stringify(w)) pass++; else { fail++; console.log(`✗ ${n}\n   beklenen: ${JSON.stringify(w)}\n   gelen:    ${JSON.stringify(g)}`); } };

check('15 şablon', SCORE_TEMPLATES.length, 15);
check('kategoriler', TEMPLATE_CATS, ['Genel', 'Oda Müziği', 'Koral', 'Orkestral', 'Türk Müziği']);
const ids = new Set(INSTRUMENTS.map(i => i.id).concat('melodi'));
for (const t of SCORE_TEMPLATES) {
  const pids = t.parts.map(p => p.id);
  check(t.name + ': çalgılar katalogda', t.parts.every(p => ids.has(p.instr)), true);
  check(t.name + ': her portenin partisi var', t.staves.every(s => pids.includes(s.part)), true);
  check(t.name + ': her partinin portesi var', pids.every(id => t.staves.some(s => s.part === id)), true);
  check(t.name + ': gruplar geçerli', t.groups.every(g => pids.includes(g.first) && pids.includes(g.last)), true);
  check(t.name + ': donanımlar porte başında', t.keysigs.every(k => k.staff < t.staves.length), true);
  const d = migrate(applyTemplate(newDoc('scroll'), t));
  check(t.name + ': çok partili', isMultiDoc(d), t.staves.length > 1);
  check(t.name + ': donanım başlıkta', d.symbols.every(s => s.type === 'keysig' && isHeaderKeysig(s)), true);
  check(t.name + ': kimlikler eşsiz', new Set(d.symbols.map(s => s.id)).size, d.symbols.length);
  let ok = true; try { renderSheet(d, 60, {}); } catch (e) { ok = e.message; }
  check(t.name + ': çizilir', ok, true);
}
// şablon kopyalanır: eser değişince katalog değişmez
const sq = SCORE_TEMPLATES.find(t => t.name === 'Yaylı Dörtlüsü');
const d1 = applyTemplate(newDoc('scroll'), sq);
d1.parts[0].name = 'x'; d1.staves[0].clef = 'bass';
check('katalog değişmez', [sq.parts[0].name, sq.staves[0].clef], ['Keman I', 'treble']);
check('yaylı dörtlüsü anahtarları', sq.staves.map(s => s.clef), ['treble', 'treble', 'alto', 'bass']);
check('yaylı dörtlüsü ayracı', sq.groups, [{ kind: 'bracket', first: 'p1', last: 'p4', bar: true }]);
const fa = SCORE_TEMPLATES.find(t => t.name === 'Fa Anahtarı');
check('fa anahtarı tek porte', applyTemplate(newDoc('scroll'), fa).staves, [{ clef: 'bass', part: 'p1' }]);
const ww = SCORE_TEMPLATES.find(t => t.name === 'Nefesli Beşlisi');
check('nefesli beşlisi: klarnet Re majör, korno Sol majör', ww.keysigs.map(k => [k.staff, k.accs.length]), [[2, 2], [3, 1]]);
const satb = SCORE_TEMPLATES.find(t => t.name === 'SATB');
check('SATB adları', satb.parts.map(p => p.name), ['Soprano', 'Alto', 'Tenor', 'Bas']);
const kapali = SCORE_TEMPLATES.find(t => t.name === 'SATB Kapalı Partisyon');
check('kapalı partisyon: iki parti, porte başına iki ses', kapali.parts.map(p => [p.instr, p.name, p.abbr]), [['women', 'Soprano, Alto', 'S. A.'], ['men', 'Tenor, Bas', 'T. B.']]);
check('kapalı partisyon: sol ve fa anahtarı', kapali.staves.map(s => s.clef), ['treble', 'bass']);
check('kapalı partisyon SATB ile SATB+Piyano arasında', SCORE_TEMPLATES.filter(t => t.cat === 'Koral').map(t => t.name), ['SATB', 'SATB Kapalı Partisyon', 'SATB+Piyano']);

// Usûl yazımı: vurmalı anahtarı, iki çizgi; üst çizgi (düm) sapı yukarı, alt çizgi (tek) sapı aşağı
{
  const t = SCORE_TEMPLATES.find(q => q.name === 'Usûl Yazımı');
  check('usûl şablonu: perc anahtarı, 2 çizgi', [t.staves.length, t.staves[0].clef, t.staves[0].lines], [1, 'perc', 2]);
  const d = applyTemplate(newDoc('scroll'), t);
  const mk = (id, p, x) => ({ id, type: 'note', staff: 0, x, dur: 'q', heads: [{ p, d: 38 - p }] });
  d.symbols.push(mk('a', 6, 6), mk('b', 2, 8));
  const svg = renderSheet(d, 60).svg;
  const g = layoutStaff(d, 0).geoms;
  check('usûl: sap yönleri (üst yukarı, alt aşağı)', [g.get('a').dir, g.get('b').dir], ['up', 'down']);
  check('usûl: iki porte çizgisi', (svg.match(/class="staffline"/g) || []).length, 2);
  check('usûl: düm yüksek tuş değil, tek farklı ses', drumKey('usul', 36) !== drumKey('usul', 32), true);
  check('usûl: üst çizgi düm (alçak tom)', drumKey('usul', 36) < drumKey('usul', 32), true);
}

console.log(`${pass} geçti, ${fail} kaldı`);
if (fail) process.exit(1);
