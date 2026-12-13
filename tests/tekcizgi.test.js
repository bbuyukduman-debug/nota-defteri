// Tek çizgi boncuk örnekleri (Yazım kütüphanesi → "Tek çizgi boncuk"): örnek resimleri ve hedef kontrolü
import { LIB_ITEMS, libMatches, libRef, libTemplates, CATEGORIES } from '../js/writelib.js';

let pass = 0, fail = 0;
const check = (n, g, w) => { if (JSON.stringify(g) === JSON.stringify(w)) pass++; else { fail++; console.log(`✗ ${n}\n   beklenen: ${JSON.stringify(w)}\n   gelen:    ${JSON.stringify(g)}`); } };

const items = LIB_ITEMS.filter(i => i.cat === 'tekcizgi');
check('başlık var', CATEGORIES.some(([k]) => k === 'tekcizgi'), true);
check('en az 20 biçim', items.length >= 20, true);
check('kimlikler eşsiz', new Set(LIB_ITEMS.map(i => i.id)).size, LIB_ITEMS.length);
for (const it of items) {
  check(it.id + ': perde sayısı', it.ps.length, it.notes.length);
  if (it.bg) check(it.id + ': kiriş grubu sayısı', it.bg.length, it.notes.length);
  const svg = libRef(it);
  check(it.id + ': resim', svg.startsWith('<svg') && !svg.includes('NaN') && !svg.includes('undefined'), true);
  check(it.id + ': kişisel şablon üretmez', libTemplates(it, [], [], null), []);
}
const note = (x, dur, p, extra = {}) => ({ type: 'note', x, dur, dots: 0, heads: [{ p, ...(extra.acc ? { acc: extra.acc } : {}) }], ...extra });
const get = id => items.find(i => i.id === id);
check('dörtlük doğru perde', libMatches(get('l_q_up_cizgi'), [note(10, 'q', 2)]), true);
check('dörtlük yanlış perde', libMatches(get('l_q_up_cizgi'), [note(10, 'q', 3)]), false);
check('arızalı nota', libMatches(get('l_a_sharp'), [note(10, 'q', 5, { acc: 'sharp' })]), true);
check('arızasız nota', libMatches(get('l_a_sharp'), [note(10, 'q', 5)]), false);
{
  const it = get('l_o_karisik'), ps = it.ps, ds = it.notes.map(n => n.d);
  const ok = ds.map((d, i) => note(i, d, ps[i], it.bg[i] == null ? {} : { beam: 'b' + it.bg[i] }));
  check('karışık ölçü: iki ayrı kiriş', libMatches(it, ok), true);
  const one = ds.map((d, i) => note(i, d, ps[i], it.bg[i] == null ? {} : { beam: 'b0' }));
  check('karışık ölçü: tek kiriş yanlış', libMatches(it, one), false);
}
console.log(`tek çizgi boncuk: ${pass} geçti, ${fail} kaldı`);
if (fail) process.exit(1);
