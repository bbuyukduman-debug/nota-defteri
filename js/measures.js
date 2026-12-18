// Ölçü süresi denetimi ve hatırlatma (courtesy) arızaları. Yalnız okur; belgeyi değiştirmez.
import { buildEvents, isHeaderKeysig, SPANS, isMultiDoc, staffViews, scoreEvents, DUR_BEATS } from './model.js';

const EPS = 1e-6;

/**
 * Ölçüleri olay sırasından çıkarır ve sürelerini ölçü işaretine göre denetler.
 * Ölçüler ölçü çizgileriyle ayrılır; satır sonunda çizgi yoksa ölçü sonraki satırda sürer.
 * Döndürür: [{ beats, expected, status, closed, segs: [{ staff, x0, x1, fromBar, toBar }], ids }]
 *   status: 'ok' | 'over' | 'under' | 'pickup' (ilk ölçü eksik: anacrusis) | 'open' (son ölçü yazılıyor) | 'free' (ölçü işareti yok)
 */
export function checkMeasures(doc, events) {
  // çok partili eserde her porte ayrı denetlenir (ölçüler porte sırasıyla art arda)
  if (!events && isMultiDoc(doc)) {
    // şeritlerin olayları partisyon olaylarından (dolgusuz): aynı çizimde ölçü numaraları da bunları kullanır
    const se = scoreEvents(doc);
    const lane = doc.staves.map((_, k) => se.lanes.findIndex(l => l.staff === k && l.voice === 1));
    return eachStaff(doc, (v, k) => checkMeasures(v, se.lstreams[lane[k]].filter(e => !e.pad)), lane.map(i => se.lviews[i]));
  }
  events = events || buildEvents(doc);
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
    // kesik ölçü çizgisi (Zencir'in iç usûlleri) ölçüyü bitirmez: süre bir sonraki tam çizgiye kadar sayılır
    if (ev.kind === 'bar' && sym.kind === 'dashed') continue;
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

/** Çok partili eserde işlevi her portenin görünümünde çalıştırıp ölçü kayıtlarını gerçek portelere taşır */
function eachStaff(doc, fn, views = staffViews(doc, doc.staves.map((_, k) => ({ staff: k, voice: 1 })))) {
  const out = [];
  doc.staves.forEach((_, k) => {
    for (const m of fn(views[k], k)) {
      // portenin ilk ölçüsü boş geçildiyse sonraki eksik ölçü anacrusis değildir
      if (m.status === 'pickup' && m.segs[0] && m.segs[0].fromBar != null) m.status = 'under';
      m.staff = k;
      for (const sg of m.segs) sg.staff = k;
      out.push(m);
    }
  });
  return out;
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
 * Yalnız eserde açılmışsa (doc.courtesy) gösterilir; varsayılan kapalı (makam notalarında düzeni bozar).
 * Döndürür: Map(symId → [{ p, acc }])
 */
export function courtesyAccs(doc, events) {
  const out = new Map();
  if (!doc.courtesy) return out;
  if (!events && isMultiDoc(doc)) { // her porte kendi ölçü belleğiyle
    const views = staffViews(doc, doc.staves.map((_, k) => ({ staff: k, voice: 1 })));
    doc.staves.forEach((_, k) => { for (const [id, a] of courtesyAccs(views[k])) out.set(id, a); });
    return out;
  }
  events = events || buildEvents(doc);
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

// ---------- otomatik ölçü çizgisi ----------
// Ölçü işareti yazılmışsa ölçü dolunca çizgi kendiliğinden konur (MuseScore gibi). Otomatik çizgiler
// `auto: true` taşır ve her değişiklikte yeniden hesaplanır; elle çizilen çizgiler sabittir ve sayımı sıfırlar
// (ölçünün ortasına çizilen elle çizgi eksik ölçü olarak işaretlenir). Elle çizilen çizgi otomatik çizginin
// yerine geçer (aynı iki nota arasındaysa otomatik olan kalkar).
const isSlot = s => ['note', 'rest', 'bar', 'timesig', 'clef'].includes(s.type) || (s.type === 'keysig' && s.x >= 7);
function rightOf(s) {
  if (s.type === 'note') return s.x + 0.75 + (s.dots ? 0.4 + 0.5 * s.dots : 0) + (!s.beam && ['8', '16', '32'].includes(s.dur) ? 0.7 : 0);
  if (s.type === 'rest') return s.x + 0.8 + (s.dots ? 0.5 * s.dots : 0);
  if (s.type === 'timesig') return s.x + 1.0;
  return s.x + 0.3;
}
function leftOf(s) {
  if (s.type === 'note') return s.x - 0.62 - (s.heads.some(h => h.acc) ? 1.5 : 0.2) - (s.graces ? s.graces.length * 1.35 + 0.6 : 0);
  if (s.type === 'timesig') return s.x - 1.0;
  if (s.type === 'clef' || s.type === 'keysig') return s.x - 0.3;
  return s.x - 0.6;
}

/**
 * Otomatik ölçü çizgilerini belgeye uygula (belgeyi değiştirir).
 * newId: yeni sembol kimliği üretir. start(staff): satırın nota alanının başı (çizgi bunun soluna konmaz).
 * Döndürür: değişiklik olduysa true.
 */
export function autoBarlines(doc, newId) {
  // türü değiştirilmiş (çift, tekrar, bitiş) otomatik çizgi artık elle çizilmiş sayılır: yeri sabitlenir
  for (const s of doc.symbols) if (s.type === 'bar' && s.auto && s.kind !== 'single') delete s.auto;
  if (isMultiDoc(doc)) return autoBarlinesMulti(doc, newId);
  const events = buildEvents(doc);
  // her olaydan sonraki ilk elle çizilmiş çizgiye kadar kalan vuruş
  const restToBar = new Array(events.length).fill(Infinity);
  let acc = Infinity;
  for (let i = events.length - 1; i >= 0; i--) {
    restToBar[i] = acc;
    const e = events[i];
    if (e.kind === 'bar' && !e.syms[0].auto && e.syms[0].kind !== 'dashed') acc = 0;
    else if (acc !== Infinity && (e.kind === 'note' || e.kind === 'rest')) acc += e.beats;
  }
  let expected = null, beats = 0;
  const after = []; // ölçüyü dolduran (son) semboller
  events.forEach((ev, i) => {
    const sym = ev.syms[0];
    if (ev.kind === 'timesig') { if (ev.num && ev.den) expected = ev.num * 4 / ev.den; return; }
    if (ev.kind === 'keysig') return;
    if (ev.kind === 'bar') { if (!sym.auto && sym.kind !== 'dashed') beats = 0; return; }
    beats += ev.beats;
    if (expected != null && beats >= expected - EPS) {
      // elle çizilmiş çizgiye bir ölçüden az kaldıysa bölme: ölçü fazla vuruşlu (kırmızı) kalır
      if (restToBar[i] >= expected - EPS) after.push(ev.syms.reduce((a, b) => (rightOf(b) > rightOf(a) ? b : a)));
      beats = 0;
    }
  });
  let changed = false;
  const keep = new Set();
  // satırlar bir kez sıralanır (uzun eserlerde hızlı); kaydırmalar sırayı bozmaz
  const rows = new Map(), pos = new Map();
  const rowOf = st => {
    if (!rows.has(st)) {
      const r = doc.symbols.filter(s => s.staff === st && isSlot(s)).sort((p, q) => p.x - q.x);
      r.forEach((s, i) => pos.set(s, i));
      rows.set(st, r);
    }
    return rows.get(st);
  };
  for (const a of after) {
    const row = rowOf(a.staff);
    let next = null, bar = null, closed = false;
    const cands = [];
    for (let j = pos.get(a) + 1; j < row.length; j++) {
      const s = row[j];
      if (s.x <= a.x) continue;
      if (s.x > a.x + 0.05 && !(s.type === 'bar' && s.auto) && !(s.type === 'note' && Math.abs(s.x - a.x) < 0.8)) { next = s; break; }
      cands.push(s);
    }
    const lim = next ? next.x : Infinity;
    // arada elle çizilmiş çizgi varsa ölçü zaten kapalı
    const hard = s => s.type === 'bar' && !s.auto && s.kind !== 'dashed';
    if ((next && hard(next)) || cands.some(hard)) closed = true;
    if (closed) continue;
    bar = cands.find(s => s.type === 'bar' && s.auto && !keep.has(s) && s.x < lim) || null;
    const r = rightOf(a);
    let want = next ? Math.max(r + 0.5, (r + leftOf(next)) / 2) : r + 0.6;
    // sonraki sembol çok yakınsa satırın kalanını sağa kaydır
    if (next && leftOf(next) < want + 0.9) {
      const d = want + 0.9 - leftOf(next);
      for (const s of doc.symbols) {
        // içinden geçilen çatal uzar (ucu yazıldığı notada kalır)
        if (SPANS.has(s.type) && s.staff === a.staff && s.x < next.x - 0.01 && (s.endX != null ? s.endX : s.x + 6) >= next.x - 0.01) { s.endX = (s.endX != null ? s.endX : s.x + 6) + d; continue; }
        if (s.staff !== a.staff || isHeaderKeysig(s) || s.type === 'slur' || s.x < next.x - 0.01 || s === bar) continue;
        s.x += d;
        if (s.endX != null) s.endX += d;
        if (s.ink) s.ink = s.ink.map(st => st.map(([px, py]) => [px + d, py]));
      }
      changed = true;
    }
    if (!bar) {
      bar = { id: newId(), type: 'bar', staff: a.staff, x: want, kind: 'single', auto: true };
      doc.symbols.push(bar);
      changed = true;
    } else if (Math.abs(bar.x - want) > 0.01) { bar.x = want; changed = true; }
    keep.add(bar);
  }
  const before = doc.symbols.length;
  doc.symbols = doc.symbols.filter(s => !(s.type === 'bar' && s.auto && !keep.has(s)));
  return changed || doc.symbols.length !== before;
}

/**
 * Çok partili eserde otomatik ölçü çizgileri: ölçü portelerden herhangi birinde dolunca (ölçüler ortak, elle çizilen
 * çizgiler sayımı sıfırlar) çizgi konur. Elle çizilmiş çizgiye bir ölçüden az kalmışsa bölünmez (ölçü fazla kalır).
 * Çizgi önceki bütün sembollerin sağına, sonrakilerin soluna düşer; yer yoksa her portede sonraki semboller kayar.
 */
function autoBarlinesMulti(doc, newId) {
  const autos = doc.symbols.filter(s => s.type === 'bar' && s.auto).sort((a, b) => a.x - b.x);
  const base = { ...doc, symbols: doc.symbols.filter(s => !(s.type === 'bar' && s.auto)).concat(holdRests(doc)) };
  const { lstreams: streams, lanes, measures } = scoreEvents(base);
  const top = streams[0];
  // elle çizilmiş çizgilerle ayrılan bölümler (ölçüler) içinde ölçü işaretinin süresi doldukça çizgi zamanı
  const bounds = []; // otomatik çizgi zamanları
  let expected = null;
  const tsAt = top.filter(e => e.kind === 'timesig' && e.num && e.den).map(e => [e.time, e.num * 4 / e.den]);
  const expAt = t => { let x = null; for (const [tt, v] of tsAt) if (tt <= t + EPS) x = v; return x; };
  measures.forEach((m, i) => {
    const s0 = m.start, closed = i < measures.length - 1; // son bölümün ardında elle çizgi yok
    let t = s0;
    for (let guard = 0; guard < 1000; guard++) {
      expected = expAt(t);
      if (expected == null || expected < EPS) break;
      const nt = t + expected;
      if (closed ? nt > s0 + m.beats - expected + EPS : nt > s0 + m.beats + EPS) break;
      bounds.push(nt); t = nt;
    }
  });
  const want = [];
  if (bounds.length) {
    // portelerin dizilen sembolleri zamanlarıyla (anahtar değişikliği sonraki sembolün zamanını alır)
    const byId = new Map(doc.symbols.map(s => [s.id, s]));
    // şerit başına (2. ses ayrı şerittir); kaydırma portenin bütün sembollerini kapsar
    const clefsOf = new Map(); // porte → anahtar değişiklikleri (her şerit için bütün semboller taranmasın)
    for (const s of doc.symbols) if (s.type === 'clef') { if (!clefsOf.has(s.staff)) clefsOf.set(s.staff, []); clefsOf.get(s.staff).push(s); }
    const lrows = streams.map((evs, i) => {
      const k = lanes[i].staff;
      const out = [];
      for (const e of evs) if (!e.pad && e.kind !== 'bar' && !(i > 0 && e.kind === 'timesig')) for (const v of e.syms) { const s = byId.get(v.id); if (s) out.push({ s, t: e.time }); }
      if (lanes[i].voice === 1) for (const s of clefsOf.get(k) || []) { const n = out.filter(o => o.s.x > s.x).sort((a, b) => a.s.x - b.s.x)[0]; out.push({ s, t: n ? n.t : Infinity }); }
      return out;
    });
    const rows = doc.staves.map((_, k) => lrows.filter((_, i) => lanes[i].staff === k).flat());
    for (const T of bounds) {
      let before = -Infinity;
      const firstAfter = [];
      rows.forEach((row, k) => {
        let fa = null;
        for (const { s, t } of row) {
          if (t < T - EPS) before = Math.max(before, rightOf(s));
          else if (!fa || s.x < fa.x) fa = s;
        }
        firstAfter[k] = fa;
      });
      if (before === -Infinity) continue;
      const lefts = firstAfter.filter(Boolean).map(leftOf);
      const minLeft = lefts.length ? Math.min(...lefts) : Infinity;
      let x = minLeft < Infinity ? Math.max(before + 0.5, (before + minLeft) / 2) : before + 0.6;
      const prev = autos[want.length]; // yeri hâlâ uygunsa otomatik çizgi yerinde kalır
      if (prev && prev.x >= before + 0.5 - EPS && prev.x <= minLeft - 0.9 + EPS) x = prev.x;
      if (minLeft < x + 0.9) { // yer aç: her portede ölçünün ilk sembolünden başlayarak kaydır
        const d = x + 0.9 - minLeft;
        firstAfter.forEach((fa, k) => {
          if (!fa) return;
          const c = fa.x - 0.01;
          for (const s of doc.symbols) {
            if ((s.staff || 0) !== k || isHeaderKeysig(s) || s.type === 'slur' || (s.type === 'bar' && s.auto)) continue;
            if (SPANS.has(s.type) && s.x < c && spanEndOf(s) >= c) { s.endX = spanEndOf(s) + d; continue; }
            if (s.x < c) continue;
            s.x += d;
            if (s.endX != null) s.endX += d;
            if (s.ink) s.ink = s.ink.map(st => st.map(([px, py]) => [px + d, py]));
          }
        });
      }
      want.push(x);
    }
  }
  let changed = false;
  const keep = new Set();
  want.forEach((x, i) => {
    let bar = autos[i];
    if (!bar) { bar = { id: newId(), type: 'bar', staff: 0, x, kind: 'single', auto: true }; doc.symbols.push(bar); changed = true; }
    else if (Math.abs(bar.x - x) > 0.01 || bar.staff !== 0) { bar.x = x; bar.staff = 0; changed = true; }
    keep.add(bar);
  });
  const before = doc.symbols.length;
  doc.symbols = doc.symbols.filter(s => !(s.type === 'bar' && s.auto && !keep.has(s)));
  return changed || doc.symbols.length !== before;
}
const spanEndOf = s => (s.endX != null ? s.endX : s.x + 6);

// tutucu sus süreleri (büyükten küçüğe; noktalılar dahil)
const HOLD_DURS = [['w', 1], ['w', 0], ['h', 1], ['h', 0], ['q', 1], ['q', 0], ['8', 1], ['8', 0], ['16', 1], ['16', 0], ['32', 0]]
  .map(([dur, dots]) => ({ dur, dots, beats: (DUR_BEATS[dur]) * (dots ? 1.5 : 1) }));
/**
 * Yer tutucu suslar: bir portede, var olan çizgilere göre eksik ya da boş kalan ve ardında o portenin notası olan
 * ölçülerin boşluğu kadar (belgeye girmez, yalnız otomatik çizgi hesabında). Böylece alt partide sonraki bir ölçüye
 * yazılan nota, önceki ölçüler henüz yazılmamış diye öne kaymaz.
 */
function holdRests(doc) {
  const out = [];
  const { lstreams, lanes } = scoreEvents(doc);
  lstreams.forEach((evs, li) => {
    const k = lanes[li].staff, v2 = lanes[li].voice === 2;
    let last = -1;
    evs.forEach((e, i) => { if ((e.kind === 'note' || e.kind === 'rest') && !e.pad) last = i; });
    evs.forEach((e, i) => {
      if (!e.pad || i > last) return;
      let rest = e.beats, n = 0;
      const x = e.syms[0].x;
      for (const h of HOLD_DURS) while (rest >= h.beats - 1e-9) {
        out.push({ id: `hold${k}${v2 ? 'v2' : ''}.${i}.${n}`, type: 'rest', staff: k, x: x - 0.002 * (40 - n), dur: h.dur, dots: h.dots, hold: true, ...(v2 ? { voice: 2 } : {}) });
        rest -= h.beats; n++;
      }
    });
  });
  return out;
}
