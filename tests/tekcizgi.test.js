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

// ---- tanıma: tek kısa düz çizgiyle yazılmış dolu baş (elyazması ölçümü: 0,8–1,5 aralık, çoğu "/" ~50°, bir kısmı yatay) ----
import { recognizeGroup, createPDollar } from '../js/recognizer.js';
{
  let p2 = 0, f2 = 0;
  const ck = (n, g, w) => { if (JSON.stringify(g) === JSON.stringify(w)) p2++; else { f2++; console.log(`✗ ${n}\n   beklenen: ${JSON.stringify(w)}\n   gelen:    ${JSON.stringify(g)}`); } };
  const line = (a, b, step = 0.05) => { const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step)); return Array.from({ length: n + 1 }, (_, k) => ({ x: a[0] + (b[0] - a[0]) * k / n, y: a[1] + (b[1] - a[1]) * k / n })); };
  const pd = createPDollar([]);
  const ctx = () => ({ notes: [], symbols: [], pd, system: 'aeu', headerEnd: -10, bars: [], barsInfo: [], voltas: [] });
  const out = st => { const r = recognizeGroup(st, ctx()); const o = r.ops.find(x => x.op === 'addNotes'); return o ? o.notes.map(n => n.dur + ':' + n.heads.map(h => h.p + (h.acc || '')).join('+')) : r.label; };
  const D = (cx, cy, L, a) => { const r = a * Math.PI / 180, dx = L / 2 * Math.cos(r), dy = L / 2 * Math.sin(r); return { s: line([cx - dx, cy + dy], [cx + dx, cy - dy]), R: [cx + dx, cy - dy], Lf: [cx - dx, cy + dy] }; };
  for (const [L, a] of [[1.0, 50], [1.3, 50], [1.5, 55], [1.2, 15], [1.2, 0]]) {
    const up = (cx, cy, top) => { const d = D(cx, cy, L, a); return [d.s, line(d.R, [d.R[0], top])]; };
    const dn = (cx, cy, bot) => { const d = D(cx, cy, L, a); return [d.s, line(d.Lf, [d.Lf[0], bot])]; };
    const tag = `çizgi baş ${L}/${a}°`;
    ck(tag + ': dörtlük sap yukarı', out(up(10, 2.5, -0.8)), ['q:3']);
    ck(tag + ': dörtlük sap aşağı', out(dn(10, 1, 4.3)), ['q:6']);
    const a1 = up(10, 2.5, -0.8), a2 = up(12, 2, -0.8);
    ck(tag + ': iki sekizlik', out([...a1, ...a2, line([a1[1][a1[1].length - 1].x, -0.8], [a2[1][a2[1].length - 1].x, -0.8])]), ['8:3', '8:4']);
    const ns = [0, 1, 2, 3].map(i => up(10 + 1.8 * i, 3 - 0.5 * i, -0.6)), xs = ns.map(n => n[1][n[1].length - 1].x);
    ck(tag + ': dört onaltılık', out([...ns.flat(), line([xs[0], -0.6], [xs[3], -0.6]), line([xs[0], -0.1], [xs[3], -0.1])]), ['16:2', '16:3', '16:4', '16:5']);
    // önce başlar, sonra saplar ve kiriş (aşağı saplı)
    const ds = [0, 1].map(i => D(10 + 2 * i, 1 + 0.5 * i, L, a));
    ck(tag + ': önce başlar', out([ds[0].s, ds[1].s, line(ds[0].Lf, [ds[0].Lf[0], 4.4]), line(ds[1].Lf, [ds[1].Lf[0], 4.4]), line([ds[0].Lf[0], 4.4], [ds[1].Lf[0], 4.4])]), ['8:6', '8:5']);
  }
  // aşağı saplı notada sap başın ortasından yukarı taşmış (Nota Mecmuası ölçümü: baş merkezi sap ucunun ~0,6 altında)
  {
    const d = D(10.6, 1.1, 1.1, 60);
    ck('sap tepesi baştan taşkın: dörtlük', out([d.s, line([10.25, 0.5], [10.25, 4])]), ['q:6']);
  }
  // Bedirhan'ın tablet örneği (13.12, noktalı sekizlik + onaltılık): başlar sapa değmiyor (~0,7 aralık boşluk),
  // kısa sapta onaltılığın kanca kirişi sapı ortasından kesiyor; arıza çizgisi sanılmamalı
  {
    const st = [line([54.24, 2.85], [54.69, 2.37]), line([55.65, 3.46], [56.41, 2.77]), line([54.85, -0.41], [54.6, 1.66]),
      line([56.9, -0.07], [56.42, 2.25]), line([55.45, -0.3], [57.24, 0.3]), line([56.1, 0.95], [57.19, 1.4]), line([55.37, 2.57], [55.41, 2.57])];
    ck('sapa değmeyen kısa çizgi başlar: noktalı sekizlik + onaltılık', out(st), ['8:3', '16:2']);
  }
  // arızalar baş sanılmaz: sapı iki/üç çizginin kestiği koma diyezi
  ck('koma diyezi baş değil', out([line([10, 0], [10, 3]), line([9.5, 1.3], [10.5, 0.9]), line([9.5, 2.3], [10.5, 1.9])]), 'Koma diyezi (notayı bekliyor)');
  console.log(`tek çizgi baş tanıma: ${p2} geçti, ${f2} kaldı`);
  if (f2) process.exit(1);
}
