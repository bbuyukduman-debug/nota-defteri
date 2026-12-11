// Sabit nota aralığı: yazım ekranında notalar elin yazdığı aralıkla değil, sürelerine göre dizilir
// (yazdırmadaki dizgiyle aynı kural: 2,2 + 1,7·√vuruş aralık). Sıra, notaların yazıldığı yere göre korunur.
// Yazılar, nüanslar, çatallar, volta ve dönüş işaretleri komşu notaların arasındaki yerleriyle birlikte kayar.

import { isHeaderKeysig, beatsOf, isMultiDoc, isGlobal, scoreEvents, tsExtra } from './model.js';
import { ACCS } from './accidentals.js';
import { lyricChars } from './lyrics.js';

const SLOT = new Set(['note', 'rest', 'bar', 'clef', 'keysig', 'timesig']);
const LEAD = 1.3; // satırın nota alanı başından ilk notaya pay
export const EMPTY_MEASURE = 5; // boş ölçünün (iki çizgi arası, içinde nota/sus yok) en az genişliği: içine yazılabilsin
// çok partili eserde yazım payı: bir portede eksik kalan ölçüye, eksik vuruş başına bu kadar yer (en az / en çok)
export const SLACK_PER_BEAT = 3.5, SLACK_MIN = 4, SLACK_MAX = 14;
/** Eksik süre (vuruş) için yazım payı genişliği */
export const slackWidth = beats => (beats > 1e-9 ? Math.min(SLACK_MAX, Math.max(SLACK_MIN, beats * SLACK_PER_BEAT)) : 0);

/** Notanın (ya da susun) kendinden sonraki yer payı */
export function noteAdvance(s) {
  const lc = s.type === 'note' ? lyricChars(s) : 0, lyric = lc ? lc * 0.75 + 0.9 : 0;
  return Math.max(2.2 + 1.7 * Math.sqrt(beatsOf(s)), lyric);
}
/** Notanın solunda arıza / çarpma payı */
function preOf(s, courtesy) {
  if (s.type !== 'note') return 0;
  return (courtesy.has(s.id) ? 2.1 : s.heads && s.heads.some(h => h.acc) ? 1.3 : 0) + (s.graces && s.graces.length ? s.graces.length * 1.35 + 0.6 : 0);
}

/** Satırın dizilecek sembolleri (satır başındaki donanım/ölçü işareti hariç) */
function rowSyms(doc, si, start) {
  return doc.symbols.filter(s => s.staff === si && typeof s.x === 'number' && s.type !== 'slur' && !isHeaderKeysig(s)
    && !(s.type === 'timesig' && si === 0 && s.x < start));
}

/** Değişip değişmediğini anlamak için satırın kısa imzası */
export function rowSignature(doc, si, start, courtesy = new Map()) {
  return JSON.stringify(rowSyms(doc, si, start).filter(s => SLOT.has(s.type)).sort((a, b) => a.x - b.x)
    .map(({ ink, ...s }) => [s, courtesy.has(s.id)]));
}

/**
 * Satırı sabit aralıkla yeniden diz (belgeyi değiştirir). start: satırın nota alanının başı.
 * Döndürür: bir şey kaydıysa true.
 */
export function respaceRow(doc, si, start, courtesy = new Map()) {
  const syms = rowSyms(doc, si, start);
  const slots = syms.filter(s => SLOT.has(s.type)).sort((a, b) => a.x - b.x);
  if (!slots.length) return false;
  const oldX = new Map(slots.map(s => [s, s.x]));
  const newX = new Map();
  let cursor = start + LEAD, prev = null; // prev: { sym, x } son nota (akor için)
  let afterBar = null; // son çizgiden sonra nota/sus gelmediyse çizginin ardındaki yer
  for (const s of slots) {
    if (s.type === 'note' && prev && Math.abs(oldX.get(s) - oldX.get(prev.sym)) < 0.8 && !(s.beam && s.beam === prev.sym.beam)) {
      newX.set(s, prev.x); continue; // akor: aynı sütun
    }
    if (s.type === 'note' || s.type === 'rest') {
      afterBar = null;
      cursor += preOf(s, courtesy);
      newX.set(s, cursor);
      prev = s.type === 'note' ? { sym: s, x: cursor } : null;
      cursor += noteAdvance(s);
      continue;
    }
    prev = null;
    if (s.type === 'bar') {
      if (afterBar != null) cursor = Math.max(cursor, afterBar + EMPTY_MEASURE);
      cursor += 0.2; newX.set(s, cursor);
      afterBar = cursor;
      cursor += (s.kind === 'repStart' || s.kind === 'repBoth' ? 1.6 : 0.8) + 0.6;
    } else if (s.type === 'timesig') { const e = tsExtra(s); newX.set(s, cursor + 1.0 + e / 2); cursor += 2.8 + e; }
    else if (s.type === 'clef') { newX.set(s, cursor + 0.2); cursor += 2.2; }
    else { // satır ortasında donanım değişikliği
      const w = (s.accs || []).reduce((a, k) => a + (ACCS[k.acc] || { w: 1 }).w + 0.15, 0) + 0.7;
      newX.set(s, cursor + 0.1); cursor += w;
    }
  }
  // yüzen işaretler: komşu iki sütunun arasındaki oranıyla (dışarıdaysa en yakın sütuna göre uzaklığıyla)
  const anchors = [];
  for (const s of slots) { const o = oldX.get(s); if (!anchors.length || o > anchors[anchors.length - 1][0] + 1e-6) anchors.push([o, newX.get(s)]); }
  const map = x => {
    if (x <= anchors[0][0]) return anchors[0][1] + (x - anchors[0][0]);
    const last = anchors[anchors.length - 1];
    if (x >= last[0]) return last[1] + (x - last[0]);
    let i = 1; while (anchors[i][0] < x) i++;
    const [o0, n0] = anchors[i - 1], [o1, n1] = anchors[i];
    return n0 + (x - o0) / (o1 - o0) * (n1 - n0);
  };
  let moved = false;
  const shiftInk = (s, d) => { if (s.ink && Math.abs(d) > 1e-9) s.ink = s.ink.map(st => st.map(([px, py]) => [px + d, py])); };
  for (const s of syms) {
    const nx = SLOT.has(s.type) ? newX.get(s) : Math.max(start, map(s.x));
    if (s.endX != null) s.endX = Math.max(nx + 1, map(s.endX));
    const d = nx - s.x;
    if (Math.abs(d) > 1e-6) moved = true;
    shiftInk(s, d);
    s.x = nx;
  }
  return moved;
}

// ---------- çok partili eserde ortak dizgi ----------
// Bütün porteler birlikte dizilir: aynı vuruştaki notalar (ve ölçü çizgileri, ölçü/donanım/anahtar değişiklikleri)
// porteler arasında aynı sütuna gelir. Sütunun yeri: o sütuna katılan portelerin hazır olduğu en sağ yer
// (notanın arıza payı dahil). Ölçü çizgisi ve ölçü başı işaretleri bütün porteleri bekler.
const RANK = { bar: 0, clef: 1, keysig: 2, timesig: 3, note: 4, rest: 4 };
const tkey = t => Math.round(t * 1e6);

/** Portelerdeki dizilecek sembollere zaman ver: symId → zaman (anahtar değişikliğinin olayı yok: sonraki sembolün zamanı) */
function slotTimes(doc, start) {
  // şeritler: her portenin 1. sesi, ikinci sesi olan portelerde ayrıca 2. ses (bkz. model.js scoreLanes)
  const { lanes, lstreams: streams, lviews: views, measures } = scoreEvents(doc);
  // missing[m][i]: i. şeritte m. ölçünün eksik süresi (ölçü işaretinin ya da en uzun portenin süresine göre);
  // 2. seste yalnız notası olan ölçüler sayılır (2. ses her ölçüde olmak zorunda değil)
  const missing = [];
  streams.forEach((evs, k) => {
    let m = 0, filled = 0, any = false;
    for (const e of evs) {
      if ((e.kind === 'note' || e.kind === 'rest') && !e.pad) { filled += e.beats; any = true; }
      else if (e.kind === 'bar') {
        const ms = measures[m] || { beats: 0 };
        (missing[m] = missing[m] || [])[k] = lanes[k].voice === 2 && !any ? 0 : Math.max(ms.beats, ms.expected || 0) - filled;
        m++; filled = 0; any = false;
      }
    }
  });
  const time = new Map();
  streams.forEach(evs => { for (const e of evs) if (!e.pad) for (const s of e.syms) if (!time.has(s.id)) time.set(s.id, e.time); });
  const rows = lanes.map((_, k) => rowSyms(views[k], 0, start).filter(s => SLOT.has(s.type)).sort((a, b) => a.x - b.x || RANK[a.type] - RANK[b.type]));
  rows.forEach(row => {
    let next = null;
    for (let i = row.length - 1; i >= 0; i--) {
      const s = row[i];
      if (time.has(s.id)) next = time.get(s.id);
      else time.set(s.id, next != null ? next : Infinity);
    }
  });
  return { time, rows, missing, lanes };
}

/**
 * Çok partili eseri sabit aralıkla yeniden diz (belgeyi değiştirir). start: nota alanının başı (bütün portelerde aynı).
 * slack: görünen bir portede eksik kalan ölçüye yazım payı (ekranda; baskıda false: ölçüler sıkı dizilir).
 * Döndürür: bir şey kaydıysa true.
 */
export function respaceSystem(doc, start, courtesy = new Map(), { slack = true } = {}) {
  const { time, rows, missing, lanes } = slotTimes(doc, start);
  const hiddenParts = new Set((doc.parts || []).filter(p => p.hidden).map(p => p.id));
  let mi = 0; // sıradaki ölçü çizgisinin kapattığı ölçü
  const byId = new Map(doc.symbols.map(s => [s.id, s]));
  // sütunlar: (zaman, tür sırası); ortak işaretler en üst portenin satırında bir kez
  const cols = new Map();
  rows.forEach((row, k) => {
    for (const v of row) {
      if (k > 0 && isGlobal(v)) continue;
      const s = byId.get(v.id);
      if (!s) continue;
      const t = time.get(v.id);
      const key = (t === Infinity ? 9e15 : tkey(t)) * 10 + RANK[s.type];
      if (!cols.has(key)) cols.set(key, { key, rank: RANK[s.type], t, members: [] });
      cols.get(key).members.push({ k, s });
    }
  });
  const order = [...cols.values()].sort((a, b) => a.key - b.key);
  if (!order.length) return false;
  const K = lanes.length;
  const ready = new Array(K).fill(start + LEAD); // portede sonraki sütunun en erken yeri
  const newX = new Map();
  let afterBar = null, notesSinceBar = false;
  for (const c of order) {
    if (c.rank === 4) { // nota / sus sütunu
      let x = -Infinity;
      for (const { k, s } of c.members) x = Math.max(x, ready[k] + preOf(s, courtesy));
      // porte başına iki ses: 2. sesin notası 1. sesinkine ikili ya da yakınsa çizimde sağa kayar (render.js), yer aç
      const shifted = c.members.filter(({ k, s }) => s.voice === 2 && s.type === 'note' && c.members.some(o => lanes[o.k].staff === lanes[k].staff && o.s.voice !== 2 && o.s.type === 'note' && o.s.heads.some(h => s.heads.some(q => Math.abs(q.p - h.p) <= 1))));
      for (const { k, s } of c.members) {
        newX.set(s, x);
        ready[k] = Math.max(ready[k], x + noteAdvance(s) + (shifted.length && lanes[k].staff === lanes[shifted[0].k].staff ? 1.2 : 0));
      }
      notesSinceBar = true;
      continue;
    }
    if (c.rank === 0 && slack) { // yazım payı: eksik portenin son notasından sonra boş yer
      const miss = missing[mi] || [];
      for (let k = 0; k < K; k++) if (!hiddenParts.has((doc.staves[lanes[k].staff] || {}).part)) ready[k] += slackWidth(miss[k] || 0);
    }
    if (c.rank === 0) mi++;
    let cursor = Math.max(...ready);
    if (c.rank === 0) { // ölçü çizgisi: bütün porteler
      if (afterBar != null && !notesSinceBar) cursor = Math.max(cursor, afterBar + EMPTY_MEASURE);
      cursor += 0.2;
      const bar = c.members[0].s;
      newX.set(bar, cursor);
      afterBar = cursor; notesSinceBar = false;
      ready.fill(cursor + (bar.kind === 'repStart' || bar.kind === 'repBoth' ? 1.6 : 0.8) + 0.6);
      continue;
    }
    // ölçü işareti, anahtar ya da donanım değişikliği: bütün portelerde aynı sütun, en genişi kadar yer
    let w = 0, off = 0;
    for (const { s } of c.members) {
      if (s.type === 'timesig') { off = Math.max(off, 1.0); w = Math.max(w, 2.8 + tsExtra(s)); }
      else if (s.type === 'clef') { off = Math.max(off, 0.2); w = Math.max(w, 2.2); }
      else w = Math.max(w, (s.accs || []).reduce((a, k) => a + (ACCS[k.acc] || { w: 1 }).w + 0.15, 0) + 0.7);
    }
    for (const { s } of c.members) newX.set(s, cursor + (s.type === 'timesig' ? 1.0 + tsExtra(s) / 2 : s.type === 'clef' ? 0.2 : 0.1));
    ready.fill(cursor + w);
  }
  // yüzen işaretler: portenin (ve ortak) sütunlarının eski → yeni yerlerine göre
  const anchorsOf = k => {
    const pts = [];
    for (const v of rows.filter((_, i) => lanes[i].staff === k).flat()) { const s = byId.get(v.id); if (s && newX.has(s)) pts.push([v.x, newX.get(s)]); }
    pts.sort((a, b) => a[0] - b[0]);
    const out = [];
    for (const p of pts) if (!out.length || p[0] > out[out.length - 1][0] + 1e-6) out.push(p);
    return out;
  };
  const anchors = doc.staves.map((_, k) => anchorsOf(k));
  const mapX = (k, x) => {
    const a = anchors[k];
    if (!a.length) return x;
    if (x <= a[0][0]) return a[0][1] + (x - a[0][0]);
    const last = a[a.length - 1];
    if (x >= last[0]) return last[1] + (x - last[0]);
    let i = 1; while (a[i][0] < x) i++;
    const [o0, n0] = a[i - 1], [o1, n1] = a[i];
    return n0 + (x - o0) / (o1 - o0) * (n1 - n0);
  };
  let moved = false;
  for (const s of doc.symbols) {
    if (typeof s.x !== 'number' || s.type === 'slur' || isHeaderKeysig(s)) continue;
    if (s.type === 'timesig' && s.x < start && !newX.has(s)) continue;
    const k = Math.min(doc.staves.length - 1, Math.max(0, s.staff || 0));
    const nx = newX.has(s) ? newX.get(s) : Math.max(start, mapX(k, s.x));
    if (s.endX != null) s.endX = Math.max(nx + 1, mapX(k, s.endX));
    const d = nx - s.x;
    if (Math.abs(d) > 1e-6) {
      moved = true;
      if (s.ink) s.ink = s.ink.map(st => st.map(([px, py]) => [px + d, py]));
      s.x = nx;
    }
  }
  return moved;
}
