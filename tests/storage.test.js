// Kalıcı depo (IndexedDB yoksa localStorage'a düşüş) ve el yazısı izinin sadeleşmesi.
import { simplifyStroke, compactInk, INK_EPS, newDoc } from '../js/model.js';

let pass = 0, fail = 0;
const check = (n, g, w) => { if (JSON.stringify(g) === JSON.stringify(w)) pass++; else { fail++; console.log(`✗ ${n}\n   beklenen: ${JSON.stringify(w)}\n   gelen:    ${JSON.stringify(g)}`); } };

// --- iz sadeleştirme ---
const distToPoly = (p, poly) => {
  let best = Infinity;
  for (let i = 1; i < poly.length; i++) {
    const [ax, ay] = poly[i - 1], [bx, by] = poly[i], dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy;
    const t = L2 ? Math.max(0, Math.min(1, ((p[0] - ax) * dx + (p[1] - ay) * dy) / L2)) : 0;
    best = Math.min(best, Math.hypot(p[0] - ax - t * dx, p[1] - ay - t * dy));
  }
  return best;
};
{
  const line = Array.from({ length: 40 }, (_, i) => [10 + i * 0.05, 2 + i * 0.02]);
  const s = simplifyStroke(line);
  check('düz çizgi iki noktaya iner', s.length, 2);
  check('uçlar korunur', [s[0], s[1]], [[10, 2], [11.95, 2.78]]);
}
{
  // dolu nota başı karalaması: sarmal
  const sp = [];
  for (let a = 0; a < 18; a += 0.12) sp.push([20 + 0.55 * Math.cos(a) * (1 - a / 30), 3 + 0.42 * Math.sin(a) * (1 - a / 30)]);
  const s = simplifyStroke(sp);
  check('sarmal seyrekleşir', s.length < sp.length / 2, true);
  check('şekilden sapma en çok eps (+ yuvarlama)', sp.every(p => distToPoly(p, s) <= INK_EPS + 0.01), true);
}
{
  check('tek nokta', simplifyStroke([[1.234, 5.678]]), [[1.23, 5.68]]);
  const d = newDoc();
  const st = Array.from({ length: 30 }, (_, i) => [5 + i * 0.05, 1]);
  d.symbols.push({ id: 's1', type: 'note', staff: 0, x: 5, dur: 'q', dots: 0, heads: [{ p: 4, acc: null }], ink: [st, st.slice(0, 2)] });
  d.symbols.push({ id: 's2', type: 'bar', staff: 0, x: 9, kind: 'single' });
  check('belgedeki izler', compactInk(d), 28);
  check('iz sayısı aynı', d.symbols[0].ink.length, 2);
  check('izsiz sembol dokunulmaz', d.symbols[1].ink, undefined);
}

// --- depo: IndexedDB yoksa localStorage ---
{
  const mem = new Map();
  let full = false;
  globalThis.localStorage = {
    getItem: k => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => { if (full) throw new Error('QuotaExceededError'); mem.set(k, String(v)); },
    removeItem: k => mem.delete(k),
    key: i => [...mem.keys()][i] ?? null,
    get length() { return mem.size; },
  };
  const kv = await import('../js/kv.js');
  const info = await kv.initStore();
  check('IndexedDB yoksa localStorage', [info.idb, kv.usingIndexedDB()], [false, false]);
  check('yaz/oku', [kv.kvSet('nd.doc.a', { t: 1 }), kv.kvGet('nd.doc.a', null)], [true, { t: 1 }]);
  check('olmayan', kv.kvGet('nd.yok', 7), 7);
  let failed = null;
  kv.onStoreFail(keys => { failed = keys; });
  full = true;
  check('dolunca false', kv.kvSet('nd.doc.a', { t: 2 }), false);
  check('dolunca bildirilir', failed, ['nd.doc.a']);
  check('eski değer yerinde', kv.kvGet('nd.doc.a', null), { t: 1 });
  full = false;
  kv.kvDel('nd.doc.a');
  check('silindi', kv.kvGet('nd.doc.a', null), null);
  const Lib = await import('../js/library.js');
  const lib = [];
  const d = newDoc();
  check('eser kaydı', Lib.saveDoc(lib, 'x1', d, ['u'], []), true);
  check('eser okunur', [Lib.loadDoc('x1').version === d.version, Lib.loadUndo('x1').undo], [true, ['u']]);
}

console.log(`\nDepo ve iz: ${pass} geçti, ${fail} kaldı`);
if (fail) process.exit(1);
