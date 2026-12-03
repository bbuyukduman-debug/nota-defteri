// Ölçü süresi denetimi ve hatırlatma (courtesy) arızaları. Yalnız okur; belgeyi değiştirmez.
import { buildEvents } from './model.js';

const EPS = 1e-6;

/**
 * Ölçüleri olay sırasından çıkarır ve sürelerini ölçü işaretine göre denetler.
 * Ölçüler ölçü çizgileriyle ayrılır; satır sonunda çizgi yoksa ölçü sonraki satırda sürer.
 * Döndürür: [{ beats, expected, status, closed, segs: [{ staff, x0, x1, fromBar, toBar }], ids }]
 *   status: 'ok' | 'over' | 'under' | 'pickup' (ilk ölçü eksik: anacrusis) | 'open' (son ölçü yazılıyor) | 'free' (ölçü işareti yok)
 */
export function checkMeasures(doc, events = buildEvents(doc)) {
  const measures = [];
  let expected = null;
  let cur = null;
  let lastBar = null; // { staff, x } — bir sonraki ölçünün sol sınırı
  const open = () => { cur = { beats: 0, expected, segs: [], ids: [], closed: false }; };
  const seg = (staff, x) => {
    let s = cur.segs[cur.segs.length - 1];
    if (!s || s.staff !== staff) {
      const fromBar = lastBar && lastBar.staff === staff && !cur.segs.length ? lastBar.x : null;
      s = { staff, x0: x, x1: x, fromBar, toBar: null };
      cur.segs.push(s);
    }
    s.x0 = Math.min(s.x0, x); s.x1 = Math.max(s.x1, x);
    return s;
  };
  open();
  for (const ev of events) {
    const sym = ev.syms[0];
    if (ev.kind === 'timesig') {
      if (ev.num && ev.den) {
        expected = ev.num * 4 / ev.den;
        if (cur.beats < EPS) cur.expected = expected; // ölçü başındaki işaret bu ölçüden geçerli
      }
      continue;
    }
    if (ev.kind === 'keysig') continue;
    if (ev.kind === 'bar') {
      if (cur.ids.length) {
        const s = cur.segs[cur.segs.length - 1];
        if (s && s.staff === sym.staff) s.toBar = sym.x;
        else cur.segs.push({ staff: sym.staff, x0: sym.x, x1: sym.x, fromBar: null, toBar: sym.x });
        cur.closed = true;
        measures.push(cur);
      }
      lastBar = { staff: sym.staff, x: sym.x };
      open();
      continue;
    }
    // nota / sus (çarpmalar asıl notanın içinde: süreye girmez)
    cur.beats += ev.beats;
    for (const s of ev.syms) { cur.ids.push(s.id); seg(s.staff, s.x); }
  }
  if (cur.ids.length) measures.push(cur);

  measures.forEach((m, i) => {
    if (m.expected == null) { m.status = 'free'; return; }
    const d = m.beats - m.expected;
    if (d > EPS) m.status = 'over';
    else if (d < -EPS) m.status = i === 0 && measures.length > 1 ? 'pickup' : !m.closed ? 'open' : 'under';
    else m.status = 'ok';
  });
  // eksik ilk ölçü + eksik son ölçü = bir tam ölçü ise son ölçü de doğru
  const first = measures[0], last = measures[measures.length - 1];
  if (first && last && first !== last && first.status === 'pickup' && (last.status === 'under' || last.status === 'open') &&
      Math.abs(first.beats + last.beats - last.expected) < EPS) last.status = 'ok';
  return measures;
}

/** Bir ölçünün durumunu kısa Türkçe açıklama olarak ver */
export function describeMeasure(m) {
  const fmt = b => {
    const w = Math.floor(b + EPS), r = b - w;
    const fr = Math.abs(r - 0.5) < EPS ? '½' : Math.abs(r - 0.25) < EPS ? '¼' : Math.abs(r - 0.75) < EPS ? '¾' : r > EPS ? '+' + (Math.round(r * 1000) / 1000).toString().replace(/^0/, '') : '';
    return (w || !fr ? String(w) : '') + fr;
  };
  if (m.expected == null) return `Ölçü: ${fmt(m.beats)} vuruş (ölçü işareti yok)`;
  const base = `Ölçü: ${fmt(m.beats)} / ${fmt(m.expected)} vuruş`;
  const d = m.beats - m.expected;
  if (m.status === 'over') return `${base} — ${fmt(d)} vuruş fazla`;
  if (m.status === 'under') return `${base} — ${fmt(-d)} vuruş eksik`;
  if (m.status === 'pickup') return `${base} — eksik ölçü (anacrusis)`;
  if (m.status === 'open') return `${base} — ölçü sürüyor`;
  return base;
}

/**
 * Hatırlatma arızaları: önceki ölçüde arıza almış bir perde bu ölçüde arızasız yazılmışsa
 * (ve sesi önceki ölçüdekinden farklıysa) donanımdaki ya da natürel arıza parantez içinde gösterilir.
 * Ölçü içi arıza belleği gibi satır değişince de sıfırlanır. Bağ devamı notalarda gösterilmez.
 * Döndürür: Map(symId → [{ p, acc }])
 */
export function courtesyAccs(doc, events = buildEvents(doc)) {
  const out = new Map();
  let prev = new Map(), cur = new Map(), seen = new Set(), staff = -1;
  const roll = () => { prev = cur; cur = new Map(); seen = new Set(); };
  for (const ev of events) {
    if (ev.staff !== staff) { if (staff >= 0) roll(); staff = ev.staff; }
    if (ev.kind === 'bar') { roll(); continue; }
    if (ev.kind === 'keysig') { prev = new Map(); cur = new Map(); seen = new Set(); continue; }
    if (ev.kind !== 'note') continue;
    let k = 0;
    for (const sym of ev.syms) {
      for (const h of sym.heads) {
        const pe = ev.pitches[k++];
        if (!pe) continue;
        const d = pe.d;
        if (pe.tieCont) { seen.add(d); continue; }
        if (h.acc) { cur.set(d, h.acc); seen.add(d); continue; }
        if (!seen.has(d) && prev.has(d)) {
          const now = pe.acc || 'natural';
          if (prev.get(d) !== now) {
            if (!out.has(sym.id)) out.set(sym.id, []);
            out.get(sym.id).push({ p: h.p, acc: now });
          }
        }
        seen.add(d);
      }
    }
  }
  return out;
}
