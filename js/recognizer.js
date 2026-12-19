// Kalem çizgilerini müzik sembollerine çeviren tanıma motoru.
// Tüm ölçüler porte aralığı (space) birimindedir. Porte-yerel koordinat:
// y = 0 üst çizgi, y = 4 alt çizgi. Porte konumu p = 8 - 2y (0 = alt çizgi, 8 = üst çizgi).

import { PDollar } from './pdollar.js';
import { DEFAULT_TEMPLATES, DIGIT_CLASSES, ORN_CLASSES, ORN_LABELS, NAV_ABOVE, NAV_BELOW, DYN_CLASSES, DYN_TEXT, ARTIC_CLASSES } from './templates.js';
import { accsFor, accLabel, ORN_AUX } from './accidentals.js';
import { TS_MAX_NUM } from './model.js';

export const HEAD_RX = 0.62;
const REST_CLASSES = ['qrest', 'erest', 'srest', 'trest'];
const FLAT_FAMILY = new Set(['flat', 'b1', 'b4', 'b8']);
const accClasses = ctx => accsFor(ctx.system || 'west');
export const PD_THRESHOLD = 2.6; // $P skor eşiği (küçük = daha iyi)

// Kişisel profil ("Kendini tanıt" ile ölçülür): dolu baş karalaması, en kısa sap, en iri nokta.
// Yoksa genel değerler kullanılır.
let PROFILE = null;
export function setProfile(p) { PROFILE = p && typeof p === 'object' ? p : null; }
const fillSmall = () => (PROFILE && PROFILE.fill) || 1.2;
const fillLarge = () => (PROFILE && PROFILE.fill) ? Math.max(1.2, Math.min(1.6, PROFILE.fill + 0.2)) : 1.4;

export const DURS = ['w', 'h', 'q', '8', '16', '32'];

export function createPDollar(customTemplates = []) {
  const pd = new PDollar();
  for (const [name, strokes] of DEFAULT_TEMPLATES) pd.add(name, strokes);
  // taught: kullanıcının Öğret ile açıkça tanıttığı yazım (kütüphane/kendini tanıt örneklerinden otomatik öğrenilen değil)
  for (const t of customTemplates) pd.add(t.name, t.strokes, true, !(t.lib || t.calib));
  return pd;
}

// ---------- geometri yardımcıları ----------
function bbox(pts) {
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const p of pts) {
    if (p.x < minX) minX = p.x; if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y; if (p.y > maxY) maxY = p.y;
  }
  return { minX, maxX, minY, maxY, w: maxX - minX, h: maxY - minY, cx: (minX + maxX) / 2, cy: (minY + maxY) / 2 };
}
function unionBox(boxes) {
  return bbox(boxes.flatMap(b => [{ x: b.minX, y: b.minY }, { x: b.maxX, y: b.maxY }]));
}
function len(pts) {
  let d = 0;
  for (let i = 1; i < pts.length; i++) d += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
  return d;
}
function resample(pts, step = 0.1) {
  if (pts.length < 2) return pts.slice();
  const out = [{ x: pts[0].x, y: pts[0].y }];
  let acc = 0;
  for (let i = 1; i < pts.length; i++) {
    let a = { x: pts[i - 1].x, y: pts[i - 1].y };
    const b = pts[i];
    let d = Math.hypot(b.x - a.x, b.y - a.y);
    while (acc + d >= step && d > 0) {
      const t = (step - acc) / d;
      const q = { x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) };
      out.push(q);
      a = q;
      d = Math.hypot(b.x - a.x, b.y - a.y);
      acc = 0;
    }
    acc += d;
  }
  const last = pts[pts.length - 1];
  if (Math.hypot(last.x - out[out.length - 1].x, last.y - out[out.length - 1].y) > 0.02) out.push({ x: last.x, y: last.y });
  return out;
}
function boxDist(b, p) {
  const dx = Math.max(b.minX - p.x, 0, p.x - b.maxX);
  const dy = Math.max(b.minY - p.y, 0, p.y - b.maxY);
  return Math.hypot(dx, dy);
}
/** x yönündeki dönüş noktaları: { n: sayı, span: dönüşlerin kapladığı yükseklik } */
function zigzagTurns(pts, hyst = 0.15) {
  let dir = 0, ext = pts[0], ys = [];
  for (const p of pts) {
    if (dir >= 0 && p.x < ext.x - hyst) { if (dir > 0) ys.push(ext.y); dir = -1; ext = p; }
    else if (dir <= 0 && p.x > ext.x + hyst) { if (dir < 0) ys.push(ext.y); dir = 1; ext = p; }
    else if ((dir > 0 && p.x > ext.x) || (dir < 0 && p.x < ext.x)) ext = p;
  }
  return { n: ys.length, span: ys.length ? Math.max(...ys) - Math.min(...ys) : 0, ys };
}

function reversals(pts, axis, hyst = 0.3) {
  let count = 0, dir = 0, ext = pts[0][axis];
  for (const p of pts) {
    const v = p[axis];
    if (dir >= 0 && v < ext - hyst) { if (dir > 0) count++; dir = -1; ext = v; }
    else if (dir <= 0 && v > ext + hyst) { if (dir < 0) count++; dir = 1; ext = v; }
    else if ((dir > 0 && v > ext) || (dir < 0 && v < ext)) ext = v;
  }
  return count;
}

export function strokeFeatures(pts) {
  const b = bbox(pts);
  const L = len(pts);
  const chord = Math.hypot(pts[pts.length - 1].x - pts[0].x, pts[pts.length - 1].y - pts[0].y);
  return { ...b, L, chord, straight: L > 0 ? chord / L : 1, maxDim: Math.max(b.w, b.h), minDim: Math.min(b.w, b.h) };
}

/** Karalanmış (dolu) baş mı: tur sayısı eşiğin altında kalsa da (hızlı karalama) biçimden anlaşılır.
 *  Kullanıcı örnekleri: boş baş yuvarlak bir halkadır (kendi eğik ekseninde en/boy ≥ 0,5, ortası boş); dolu baş
 *  ileri geri giden dar bir karalamadır (en/boy çoğunlukla < 0,3) ya da ortası da taranmıştır. */
function headShape(pts) {
  const q = resample(pts, 0.03), n = q.length;
  const mx = q.reduce((a, p) => a + p.x, 0) / n, my = q.reduce((a, p) => a + p.y, 0) / n;
  let sxx = 0, syy = 0, sxy = 0;
  for (const p of q) { sxx += (p.x - mx) ** 2; syy += (p.y - my) ** 2; sxy += (p.x - mx) * (p.y - my); }
  const th = 0.5 * Math.atan2(2 * sxy, sxx - syy), c = Math.cos(th), s = Math.sin(th);
  const U = q.map(p => (p.x - mx) * c + (p.y - my) * s), V = q.map(p => -(p.x - mx) * s + (p.y - my) * c);
  const asp = (Math.max(...V) - Math.min(...V)) / (Math.max(...U) - Math.min(...U) || 1);
  const b = bbox(pts), rx = b.w / 2 || 1, ry = b.h / 2 || 1;
  const inner = q.filter(p => Math.hypot((p.x - b.cx) / rx, (p.y - b.cy) / ry) < 0.5).length / Math.max(1, n);
  return { asp, inner };
}
const hollowRing = pts => { const h = headShape(pts); return h.asp >= 0.55 && h.inner < 0.08; };
// ortası bomboş, yuvarlak tek-bir buçuk turluk halka: küçük de olsa boş baştır (Samsung kaydı 18.12 (2): 0,8–0,95 aralık
// halkalı ikilikler kişisel ayarla (dolu eşiği 1,05) dörtlük sanılıyordu; bu yazarın dolu başı tire/karalamadır)
const cleanRing = (pts, maxDim, r) => maxDim >= 0.6 && r < 1.6 && (() => { const h = headShape(pts); return h.asp >= 0.6 && h.inner < 0.03; })();
const scribbled = (pts, r) => { if (r < 0.95) return false; const h = headShape(pts); return h.asp < 0.3 || (h.asp < 0.45 && h.inner >= 0.22); };

// ---------- temel parça (primitive) sınıflandırma ----------
function classifyPart(pts, strokeIndex) {
  const f = strokeFeatures(pts);
  const base = { pts, strokeIndex, box: f, f };
  if (f.maxDim < 0.45) return { ...base, kind: 'dot' };
  if (f.straight > 0.88 && f.L >= 0.6) {
    const ang = Math.atan2(f.h, f.w) * 180 / Math.PI;
    if (ang > 62) return { ...base, kind: f.h >= 1.4 ? 'vline' : 'short' };
    if (ang < 35) return { ...base, kind: 'hline' };
    return { ...base, kind: 'diag' };
  }
  const perim = Math.PI * (f.w + f.h) / 2 || 1;
  const r = f.L / perim;
  // kalın kısa yatay leke → tam/yarım sus
  if (f.h <= 0.8 && f.w >= 0.7 && f.w <= 2.6 && f.w / Math.max(f.h, 0.05) >= 1.8) {
    return { ...base, kind: 'restbar' };
  }
  const aspect = f.w / Math.max(f.h, 0.01);
  const closed = f.chord < 0.6 * f.maxDim;
  if (f.maxDim <= 2.2 && f.minDim >= 0.35 && aspect >= 0.45 && aspect <= 2.5 && (closed || r >= (f.maxDim <= 0.8 ? Math.min(1.15, fillSmall() - 0.05) : 1.45)) && r >= 0.7) {
    // dolu baş: karalama ≥ ~1,2–1,4 tur. Küçük yazılmış başta kalem izi başı zaten doldurur, eşik düşük.
    // (kullanıcı örnekleri: boş baş ≤ 1,1 tur; hızlı karalanmış küçük dolu baş 1,2–1,6 tur)
    // iki üç kez dolanılmış halka (iPad örnekleri: tur 1,3–2,3) yine boş baştır: yuvarlak (en/boy ≥ 0,55) ve ortası boş
    // (dolu başlarda ortadaki iz payı ≥ 0,2; halkada ≤ 0,05)
    const ring = (f.maxDim > 0.8 && hollowRing(pts)) || cleanRing(pts, f.maxDim, r);
    // ileri geri çekilmiş tire (tek çizgi boncuk) doludur (kullanıcı kaydı 13.12: ikilik sanılıyordu)
    // gidip dönerken açılan dar "V" (Sultânîyegâh kaydı 19.12: dönüşü daha dik çekilmiş tire ikilik sanılıyordu): boş baş
    // halkası hiçbir zaman bu kadar ince değildir
    const thinV = closed && f.maxDim <= 1.5 && headShape(pts).asp < 0.22;
    return { ...base, kind: 'head', filled: !ring && (r >= (f.maxDim <= 0.8 ? fillSmall() : fillLarge()) || scribbled(pts, r) || !!retracedDash(pts) || thinV) };
  }
  // ileri geri çekilmiş kısa eğik çizgi (iPad örnekleri: kapalı değil, tur < 1,45): sapa yakınsa baş olarak alınır,
  // yoksa grubun sonunda (bkz. dashHeads) dolu baş sayılır
  return { ...base, kind: 'curve', dash: f.maxDim <= 1.3 && f.maxDim >= 0.5 && f.straight < 0.5 && scribbled(pts, r) };
}

/** Uçlarındaki kısa kancalar (her uçta en çok 0,7 aralık ve yolun dörtte biri) atılınca düz, dikeye en çok 30° yatık
 *  ve en az 1,4 aralık boyunda kalan gövde; yoksa null */
function hookedLine(pts, maxDeg = 30) {
  const L = len(pts), cap = Math.min(0.7, 0.25 * L), cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y));
  let best = null;
  for (let i = 0; i < pts.length && cum[i] <= cap; i++) {
    for (let j = pts.length - 1; j > i && L - cum[j] <= cap; j--) {
      const a = pts[i], b = pts[j], segL = cum[j] - cum[i];
      const dx = Math.abs(b.x - a.x), dy = Math.abs(b.y - a.y);
      if (segL <= 0 || dy < 1.4 || dx > Math.tan(maxDeg * Math.PI / 180) * dy) continue;
      if (Math.hypot(dx, dy) / segL < 0.95) continue;
      if (!best || segL > best.segL) best = { i, j, segL };
    }
  }
  return best && (best.i > 0 || best.j < pts.length - 1) ? pts.slice(best.i, best.j + 1) : null;
}

/** Tek hamle aşağı saplı sekizlik: { stem, tail } ya da null (bkz. decompose) */
function footFlag(pts) {
  if (pts.length < 12) return null;
  let b = 0;
  for (let i = 1; i < pts.length; i++) if (pts[i].y > pts[b].y) b = i;
  // sap: hamlenin başından (kalemin değdiği yerdeki kısa geri çekilme atlanır) aşağı, dike yakın (≤ ~22°) ve düz
  let a = 0;
  for (let i = 1; i <= Math.min(4, b); i++) if (pts[i].y < pts[a].y) a = i;
  const stem = pts.slice(a, b + 1), tail = pts.slice(b);
  if (stem.length < 8 || tail.length < 5) return null;
  const top = pts[a], bot = pts[b], dy = bot.y - top.y;
  if (dy < 1.4 || dy > 3.6 || Math.abs(bot.x - top.x) > 0.4 * dy || stem.some(q => q.y < top.y - 0.15)) return null;
  const sf = strokeFeatures(stem);
  if (sf.straight < 0.9) return null;
  const tf = strokeFeatures(tail), z = pts[pts.length - 1];
  const sx = Math.min(top.x, bot.x);
  // kanca: dipten sağa ≥0,6, yukarı ≥0,45 açılır; ucu sağda kalır (sapa dönmez), sapın yarısından yukarı çıkmaz
  if (tf.L < 0.8 || tf.maxDim > 1.9) return null;
  const minTy = Math.min(...tail.map(q => q.y)), maxTx = Math.max(...tail.map(q => q.x));
  if (maxTx - bot.x < 0.6 || bot.y - minTy < 0.45 || minTy < top.y + 0.15 * dy) return null;
  if (z.x - sx < 0.6 || tail.some(q => q.x < sx - 0.25)) return null;
  return { stem, tail };
}

/** Bir çizgiyi parçalara ayır: uzun dikey bölüm (sap) varsa onu ayırır. */
export function decompose(stroke, strokeIndex = 0, depth = 0, minRun = 1.8) {
  const pts = resample(stroke, 0.1);
  if (pts.length < 2) return [classifyPart(stroke.length ? stroke : [{ x: 0, y: 0 }], strokeIndex)];
  const f = strokeFeatures(pts);
  if (f.maxDim < 0.45 || (f.straight > 0.88 && f.L >= 0.6)) return [classifyPart(pts, strokeIndex)];

  // aşağı saplı sekizlik tek hamlede: sap aşağı iner, dipten sağa ve yukarı kıvrılan bayrakla biter ("L"/"Ŀ" biçimi).
  // Uç sapa geri dönmez (tek hamle bemolün halkası sapa kapanır). Samsung kaydı 18.12 (Sultânîyegâh): 1,6–2 aralık
  // sap + ~1 aralık kanca; sap kısa sayılıp kanca atılıyor (dörtlük) ya da hamle bemol/diyez sanılıyordu
  if (depth === 0) {
    const ff = footFlag(pts);
    if (ff) return [{ ...classifyPart(ff.stem, strokeIndex), kind: 'vline' }, { ...classifyPart(ff.tail, strokeIndex), kind: 'curve', fromStemEnd: true }];
  }

  // eğik çekilmiş, ucunda kalem kalkarken kısa kanca kalan sap (Samsung kaydı 08.12: 20–30° yatık, kanca yüzünden
  // düz sayılmıyor, şablonla koma diyezi sanılıyordu): kancalar atılır, gövde sap olur
  if (depth === 0 && f.h >= 1.5 && f.w <= 0.65 * f.h) {
    const seg = hookedLine(pts);
    if (seg) return [{ ...classifyPart(seg, strokeIndex), kind: 'vline' }];
  }

  // dikey bölümleri bul
  const n = pts.length - 1;
  const vert = new Array(n).fill(0);
  const tan = Math.tan(22 * Math.PI / 180);
  for (let i = 0; i < n; i++) {
    let dx = 0, dy = 0;
    for (let k = Math.max(0, i - 2); k <= Math.min(n - 1, i + 2); k++) {
      dx += pts[k + 1].x - pts[k].x; dy += pts[k + 1].y - pts[k].y;
    }
    if (Math.abs(dx) <= tan * Math.abs(dy)) vert[i] = Math.sign(dy);
  }
  const runs = vv => {
    let best = null, start = -1;
    for (let i = 0; i <= n; i++) {
      const v = i < n ? vv[i] : 0;
      if (start >= 0 && (v === 0 || v !== vv[start])) {
        const runLen = len(pts.slice(start, i + 1));
        if (!best || runLen > best.len) best = { s: start, e: i, len: runLen };
        start = -1;
      }
      if (start < 0 && v !== 0) start = i;
    }
    return best;
  };
  let best = runs(vert);
  // hızlı yazılan yukarı saplı bayraklı notada sap, bayrağa hazırlanırken sağa yatar (20–35°):
  // hamlenin başından yukarı çıkan, sonra (çoğu kez sapın üstünden geri inerek) sağa açılan yatık bölüm de sap sayılır
  if (depth === 0 && (!best || best.len < minRun)) {
    const tan2 = Math.tan(38 * Math.PI / 180), vert2 = new Array(n).fill(0);
    for (let i = 0; i < n; i++) {
      let dx = 0, dy = 0;
      for (let k = Math.max(0, i - 2); k <= Math.min(n - 1, i + 2); k++) { dx += pts[k + 1].x - pts[k].x; dy += pts[k + 1].y - pts[k].y; }
      if (dy < 0 && dx >= -0.1 * Math.abs(dy) && Math.abs(dx) <= tan2 * Math.abs(dy)) vert2[i] = -1;
    }
    const b2 = runs(vert2);
    if (b2 && b2.len >= Math.min(minRun, 1.5) && b2.s <= 5) {
      const rest = pts.slice(b2.e), top = pts[b2.e];
      if (len(rest) >= 0.8 && Math.max(...rest.map(q => q.x)) > top.x + 0.15 && Math.max(...rest.map(q => q.y)) > top.y + 0.4) best = { ...b2, slant: true };
      // yatık sap + tepesinden sağa düz kiriş (K-RWM8: Γ biçiminde kısa, eğik sap)
      else if (b2.len >= 1.1 && len(rest) >= 1.6) {
        const k = Math.round(rest.length * 0.15), mid = rest.slice(k, rest.length - k);
        const of = mid.length >= 3 ? strokeFeatures(mid) : null;
        if (of && of.straight >= 0.85 && of.w >= 1.2 && of.h <= 0.4 * of.w && mid[mid.length - 1].x > mid[0].x) best = { ...b2, slant: true };
      }
    }
  }
  // tek hamlede karalanmış baş + kısa sap (iPad örneği: baş üstte, sap ondan ~1,4 aralık aşağı iner)
  if (depth === 0 && best && !best.slant && best.len >= 1.2 && best.len < minRun && len(pts.slice(best.e)) < 0.4) {
    const hp = pts.slice(0, best.s + 1), c = len(hp) >= 1.0 ? classifyPart(hp, strokeIndex) : null;
    if (c && c.f.maxDim <= 1.1 && ((c.kind === 'head' && c.filled) || c.dash)) best.headStem = true;
  }
  // sap + kiriş tek hamlede (Γ / ⅃ köşesi): kısa sapın ucundan dönüp düz yatay giden kiriş. Kısa saplı yazan
  // (veri toplama K-RWM8 13.12: 1,2–1,7 aralık saplar) sap kiriş köşesini ayırmıyordu, sekizlikler dörtlük sanılıyordu
  if (best && best.len >= 1.1 && best.len < minRun && !best.slant && !best.headStem && (best.s <= 5 || best.e >= n - 5)) {
    const other = best.s <= 5 ? pts.slice(best.e) : pts.slice(0, best.s + 1);
    // köşenin yuvarlağı ve öbür ucun kancası (karşı sap başlangıcı) sayılmasın: ortadaki %70
    const k = Math.round(other.length * 0.15), mid = other.slice(k, other.length - k);
    const of = len(other) >= 1.6 && mid.length >= 3 ? strokeFeatures(mid) : null;
    if (of && of.straight >= 0.85 && of.w >= 1.2 && of.h <= 0.4 * of.w) best.corner = true;
  }
  // kısa sap + dibinde kalem kalkarken kalan kıvrım (kayıt 18.12: 1,7 aralık sap, dipte ~1 aralık kıvrım; sap
  // sayılmayınca hamle arıza sanılıyordu)
  if (depth === 0 && best && best.len >= 1.5 && best.len < minRun && best.s <= 3 && !best.slant && !best.headStem && !best.corner) {
    const tf = strokeFeatures(pts.slice(best.e));
    // (kapanan halka değil: ucu başlangıcından uzakta, dikey bölüm hamlenin bütün boyunu kaplar)
    const a = pts[0], z = pts[pts.length - 1];
    if (tf.maxDim <= 1.1 && len(pts.slice(best.e)) >= 0.3 && Math.hypot(z.x - a.x, z.y - a.y) >= 1.0 && best.len >= 0.85 * f.h) best.kink = true;
  }
  if (best && (best.len >= minRun || best.slant || best.headStem || best.corner || best.kink)) {
    const parts = [];
    const before = pts.slice(0, best.s + 1);
    const run = pts.slice(best.s, best.e + 1);
    const after = pts.slice(best.e);
    // kalan parçalarda da ikinci bir dikey bölüm olabilir (ör. tek hamlede natürel: iki sap)
    const sub = (pts2, extra) => depth < 2 && len(pts2) >= 2.2
      ? decompose(pts2, strokeIndex, depth + 1, minRun).map(q => ({ ...q, ...(q.kind === 'vline' ? {} : extra) }))
      : [{ ...classifyPart(pts2, strokeIndex), ...extra }];
    // tek hamlede baş + sap: başın sonundaki, sapa giden düz bağlantı çizgisi başın parçası değil
    // (baş olduğundan geniş ve karalanmış görünür, boş baş dolu sanılır)
    if (depth === 0 && len(before) >= 1.2) {
      let k = before.length - 1;
      while (k > 1 && strokeFeatures(before.slice(k - 1)).straight > 0.93) k--;
      const tail = before.slice(k), loopPart = before.slice(0, k + 1);
      if (len(tail) >= 0.3 && len(loopPart) >= 1.2) {
        const c = classifyPart(loopPart, strokeIndex);
        if (c.kind === 'head') { parts.push(c); before.length = 0; }
      }
    }
    if (len(before) >= 0.3) parts.push(...sub(before, {}));
    parts.push({ ...classifyPart(run, strokeIndex), kind: 'vline' });
    // dipteki küçük kıvrım bayrak değildir (bu yazar bayrağı ayrı ve ≥1,2 aralık çiziyor): atılır
    if (len(after) >= 0.3 && !best.kink) {
      const ap = sub(after, { fromStemEnd: true });
      // sap baştan yukarı çekilmişse (hamle sapın dibinden başlar) tepeden sarkan kıvrık halka bayraktır, baş değil
      const top = pts[best.e];
      if (len(before) < 0.3 && top.y < pts[best.s].y) for (const q of ap) if (q.kind === 'head' && q.box.cx > top.x) q.kind = 'curve';
      parts.push(...ap);
    }
    return parts;
  }
  return [classifyPart(pts, strokeIndex)];
}

/**
 * Kalem kayması: çizgi birkaç milisaniyeliğine kopup aynı noktadan sürerse iki çizgi gibi gelir
 * (ör. rakamın tepesinde kopan parça "5"in çizgisi, susun ucundaki noktacık kanca sanılır). Tek çizgi yap.
 * strokes: [{ pts: [{x,y}], t0, t1 }] (yazılış sırasıyla) — porte-yerel koordinat; aynı biçimde döner.
 */
export function joinPenSkips(strokes, maxGap = 50, maxDist = 0.3) {
  const out = [];
  for (const s of strokes) {
    const prev = out[out.length - 1];
    if (prev && s.pts.length && prev.pts.length && s.t0 - prev.t1 <= Math.max(maxGap, 80) && s.t0 >= prev.t0) {
      const a = prev.pts[prev.pts.length - 1], b = s.pts[0];
      // hızlı çekilen çizgide kalem kopukluk süresince yol almıştır: izin verilen boşluk hızla büyür
      const v = len(prev.pts) / Math.max(1, prev.t1 - (prev.vt0 || prev.t0)), lim = Math.min(0.8, Math.max(maxDist, 1.5 * v * Math.max(0, s.t0 - prev.t1)));
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      // kalem havada aynı yönde sürüp gitmişse (çizginin sonu, sıçrama ve yeni çizginin başı aynı doğrultuda) daha uzun
      // kopukluk da birleşir (veri toplama K-3RJY 11.12: Android'de sapın ortası 1,5 aralık kopuyor, sap "nokta" sanılıyordu)
      const along = () => {
        if (prev.pts.length < 3 || s.pts.length < 3 || d < 1e-6) return false;
        const p0 = prev.pts[prev.pts.length - 3], s2 = s.pts[2];
        const u = { x: a.x - p0.x, y: a.y - p0.y }, j = { x: b.x - a.x, y: b.y - a.y }, w = { x: s2.x - b.x, y: s2.y - b.y };
        const cos = (m, n) => (m.x * n.x + m.y * n.y) / (Math.hypot(m.x, m.y) * Math.hypot(n.x, n.y) || 1);
        return s.t0 - prev.t1 <= 60 && d <= Math.min(1.8, 1.5 * v * Math.max(0, s.t0 - prev.t1)) && cos(u, j) >= 0.8 && cos(j, w) >= 0.8;
      };
      // kalemin değip kalktığı noktacık, hemen aynı yerden başlayan çizginin başıdır (biraz daha uzun ara da olsa)
      const landing = len(prev.pts) < 0.15 && d <= 0.2 && s.t0 - prev.t1 <= 80;
      // (başlangıç zamanı noktacığınki kalır; hız çizginin kendi süresinden ölçülür)
      if (landing) { out[out.length - 1] = { ...s, t0: prev.t0, vt0: s.t0, pts: prev.pts.concat(s.pts) }; continue; }
      if ((d <= lim || along()) && s.t0 - prev.t1 <= maxGap) { out[out.length - 1] = { ...prev, pts: prev.pts.concat(s.pts), t1: s.t1 }; continue; }
    }
    out.push(s);
  }
  return out;
}

export function posFromY(y) { return Math.round(8 - 2 * y); }
export function yFromPos(p) { return (8 - p) / 2; }

export function durFromFlags(filled, hasStem, flags) {
  if (!filled && flags === 0) return hasStem ? 'h' : 'w';
  return ['q', '8', '16', '32'][Math.min(flags, 3)];
}

function isScribbleErase(strokes) {
  if (strokes.length !== 1) return false;
  const pts = resample(strokes[0], 0.1);
  const f = strokeFeatures(pts);
  if (f.maxDim < 1.8) return false;
  const rx = reversals(pts, 'x'), ry = reversals(pts, 'y');
  return (rx >= 4 || ry >= 4) && f.L >= 3 * f.maxDim;
}

function accRefY(cls, box) {
  // bemolün perdesi halkasının ortası: halka ≈ yüksekliğin alt üçte biri. Küçük yazılan bemolde sabit 0,7 aralık
  // halkanın üstüne düşüyordu (Samsung kaydı 11.12, Uşşak donanımı: si'ye yazılan koma bemolü do'ya gidiyordu)
  return FLAT_FAMILY.has(cls) ? box.maxY - Math.min(0.7, 0.35 * (box.maxY - box.minY)) : box.cy;
}

// ---------- grup tanıma ----------
/**
 * strokes: porte-yerel koordinatlarda çizgiler
 * ctx: { notes: [{id, x, heads:[{x,y,acc}], hasStem, stemDir, tip:{x,y}|null, dur, beam}], symbols: [{id, box}], pd }
 * Döndürür: { ops: [...], label }
 */
/**
 * Grup yalnız sapsız başlardan (ve ek çizgilerden) mı oluşuyor? Kirişli notaları önce baş baş, sonra sap sap yazan
 * kişi araya duraklama koyar; bu durumda tanıma biraz daha beklemeli (yoksa saplar gelmeden dörtlük/birlik sanılır).
 * strokes: aralık biriminde noktalar.
 */
export function awaitingStems(strokes) {
  const fs = strokes.map(s => strokeFeatures(s));
  const tall = fs.filter(f => f.h > 1.4);
  if (tall.length) {
    // yalnız arıza boyunda (≤ 1,8 aralık) uzun çizgiler: başlar arızalarıyla birlikte yazılmış, saplar ve kiriş
    // sonra gelecek (Samsung kaydı 11.12: ♯ ve ♭'li dört baş, saplar çizilmeden dörtlük/birlik sanılıyordu)
    if (tall.every(f => f.h <= 1.8)) {
      const hf = fs.filter(f => f.h <= 1.4 && f.maxDim >= 0.35 && f.maxDim <= 1.3 && f.h >= 0.3 && f.w / Math.max(0.05, f.h) <= 2.5);
      // kısa sap da olabilir: ucu bir başa değen (aşağı sap başın tepesinden, yukarı sap başın sağ yanından) uzun çizgi saptır
      const attached = tall.some(t => {
        const st = strokes[fs.indexOf(t)], top = st.reduce((a, q) => (q.y < a.y ? q : a)), bot = st.reduce((a, q) => (q.y > a.y ? q : a));
        // çizginin kutusunun içinde kalan "baş" aynı işaretin parçasıdır (♭ halkası, koma çizgisi)
        return hf.some(h => {
          if (Math.abs(h.cx - t.cx) < t.w / 2 && Math.abs(h.cy - t.cy) < t.h / 2) return false;
          const x0 = h.cx - h.w / 2 - 0.3, x1 = h.cx + h.w / 2 + 0.3, y0 = h.cy - h.h / 2 - 0.4, y1 = h.cy + h.h / 2 + 0.4;
          const inBox = q => q.x >= x0 && q.x <= x1 && q.y >= y0 && q.y <= y1;
          return inBox(top) || (inBox(bot) && bot.x >= h.cx - 0.15);
        });
      });
      const hs = hf.map(f => f.cx).sort((a, b) => a - b);
      const cols = hs.filter((x, i) => i === 0 || x - hs[i - 1] >= 0.8);
      if (!attached && cols.length >= 2 && cols[cols.length - 1] - cols[0] >= 1.5) return true;
    }
    // saplar yazılmaya başlanmış ama bazı başlar hâlâ sapsız (iPad kaydı: üç baş, iki sap çizilip duraklanınca
    // grup dörtlük olarak bitiyordu): yalnız dar dikeyler varken sapsız baş sütunu kaldıysa bekle
    if (tall.some(f => f.w > Math.max(0.6, 0.45 * f.h))) return false; // (eğik çekilmiş sap da olur)
    const stemLike = f => f.h >= 0.9 && f.h >= 2 * f.w;
    const stems = fs.filter(stemLike);
    const hs = fs.filter(f => !stemLike(f) && f.maxDim >= 0.35 && f.maxDim <= 1.3 && f.h >= 0.3 && f.w / Math.max(0.05, f.h) <= 2.5)
      .map(f => f.cx).sort((a, b) => a - b);
    const cols = hs.filter((x, i) => i === 0 || x - hs[i - 1] >= 0.8);
    return cols.length >= 2 && stems.length >= 1 && stems.length < cols.length;
  }
  const heads = fs.filter(f => f.maxDim >= 0.35 && f.maxDim <= 1.3 && f.h >= 0.3 && f.w / Math.max(0.05, f.h) <= 2.5);
  const others = fs.filter(f => !heads.includes(f));
  // diğerleri yalnız ek çizgi olabilir (kısa yatay)
  if (others.some(f => !(f.h <= 0.4 && f.w <= 2.6))) return false;
  // tek baş + ek çizgi(ler): porte dışındaki nota, sapı birazdan çizilecek (senyö/koda sanılmasın)
  if (heads.length === 1 && others.length >= 1 && (heads[0].cy < -0.3 || heads[0].cy > 4.3)) return true;
  if (heads.length < 2) return false;
  const xs = heads.map(f => f.cx);
  return Math.max(...xs) - Math.min(...xs) >= 1.0;
}

/** Porteyi boydan geçen 1–2 düz uzun çizgi (eğik çekilmiş olsa da): ölçü çizgisi ya da çift ölçü çizgisi */
function slantedBars(strokes) {
  if (strokes.length > 2) return null;
  const ls = strokes.map(st => {
    const b = bbox(st);
    // uçtaki kuyruk (kalem kalkarken geri dönüş) hariç: en üst ile en alt nokta arası
    let i0 = 0, i1 = 0;
    st.forEach((q, i) => { if (q.y < st[i0].y) i0 = i; if (q.y > st[i1].y) i1 = i; });
    const seg = st.slice(Math.min(i0, i1), Math.max(i0, i1) + 1);
    let L = 0;
    for (let i = 1; i < seg.length; i++) L += Math.hypot(seg[i].x - seg[i - 1].x, seg[i].y - seg[i - 1].y);
    let T = 0;
    for (let i = 1; i < st.length; i++) T += Math.hypot(st[i].x - st[i - 1].x, st[i].y - st[i - 1].y);
    const chord = Math.hypot(seg[seg.length - 1].x - seg[0].x, seg[seg.length - 1].y - seg[0].y);
    // kuyruk kısa olmalı (uçta nota başı çizilmişse ölçü çizgisi değil)
    return { b, straight: T - L > 1.0 ? 0 : chord / Math.max(0.01, L) };
  });
  if (!ls.every(l => l.b.h >= 3.0 && l.b.w <= 0.3 * l.b.h && l.straight >= 0.95 && Math.min(l.b.maxY, 4) - Math.max(l.b.minY, 0) >= 2.8)) return null;
  // dik çizgileri her zamanki yol tanır; burası yalnız eğik olanlar için
  if (!ls.some(l => l.b.w > 0.35)) return null;
  if (ls.length === 2) {
    const dx = Math.abs(ls[1].b.cx - ls[0].b.cx);
    if (dx < 0.25 || dx > 1.8) return null;
  }
  const x = ls.reduce((a, l) => a + l.b.cx, 0) / ls.length;
  const kind = ls.length === 2 ? 'double' : 'single';
  return { ops: [{ op: 'addSymbol', symbol: { type: 'bar', x, kind } }], label: kind === 'double' ? 'Çift ölçü çizgisi' : 'Ölçü çizgisi' };
}

/**
 * Kesik ölçü çizgisi: 2+ kısa, düz, dik parça; aynı sütunda (x farkı küçük), üst üste binmeden sıralı ve porteyi
 * boydan geçiyor. Tek hamlede kopan çizgi (kalem kayması) önceden birleştirildiği için burada kopukluk sayılmaz.
 */
function dashedBarOf(strokes, ctx) {
  if (strokes.length < 2 || strokes.length > 8) return null;
  const ps = strokes.map(st => {
    const b = bbox(st);
    let L = 0;
    for (let i = 1; i < st.length; i++) L += Math.hypot(st[i].x - st[i - 1].x, st[i].y - st[i - 1].y);
    return { b, straight: b.h / Math.max(0.01, L) };
  }).sort((a, b) => a.b.minY - b.b.minY);
  // üç ve daha çok parçada kısa çentikler de olur (Samsung kaydı 18.12: 0,26–0,29 aralık boyunda parçalar diyez/sus sanılıyordu)
  const minH = ps.length >= 3 ? 0.2 : 0.3;
  if (!ps.every(p => p.b.h >= minH && p.b.h <= 1.9 && p.b.w <= Math.max(0.3, 0.35 * p.b.h) && p.straight >= 0.8)) return null;
  const xs = ps.map(p => p.b.cx), x = xs.reduce((a, v) => a + v, 0) / xs.length;
  if (Math.max(...xs) - Math.min(...xs) > 0.45) return null;
  // aralar açık olmalı; iki parçalıda ara belirgin
  for (let i = 1; i < ps.length; i++) if (ps[i].b.minY - ps[i - 1].b.maxY < (ps.length === 2 ? 0.4 : 0.12)) return null;
  const top = ps[0].b.minY, bot = ps[ps.length - 1].b.maxY;
  if (Math.min(bot, 4) - Math.max(top, 0) < 2.6 || top < -1.2 || bot > 5.2) return null;
  // var olan bir notanın sapı üstüne ya da sapsız başının yanına (sonradan çekilen sap) çizilmişse kesik çizgi değil
  if ((ctx.notes || []).some(n => (n.tip && Math.abs(n.tip.x - x) < 0.3) || (!n.tip && Math.abs(n.x - x) < 0.9))) return null;
  return { ops: [{ op: 'addSymbol', symbol: { type: 'bar', x, kind: 'dashed' } }], label: 'Kesik ölçü çizgisi' };
}

export function recognizeGroup(strokes, ctx) {
  // satır ortasındaki ölçü işaretinin "4"ü (çaprazı sapı kesen eğik çizgi) çarpma sanılmasın
  const all = strokes.flat();
  if (all.length && !(ctx.zones && bbox(all).cx < ctx.zones.timeEnd)) { const mt = midLineTimeSig(strokes, bbox(all), ctx); if (mt) return mt; }
  const g = slashedGrace(strokes, ctx);
  if (g) return g;
  const r = recognizeGroupCore(strokes, ctx);
  return tupletWithNotes(strokes, ctx, r) || accThenNote(strokes, ctx, r) || r;
}

/**
 * Elle çarpma (kullanıcı kararı 18.12): sapı soldan-alttan sağa-üste (/) tek düz çizgiyle kesilen nota, süresi ne olursa
 * olsun çarpmadır. Çizgi ayrılıp kalan çizgiler nota olarak tanınır; kesilen sapın notası (ve onunla aynı kirişteki
 * notalar) çarpma olur, sağındaki ilk notaya ya da sağdaki mevcut notaya bağlanır; sağda nota yoksa asıl notayı bekler.
 * Çizgisiz küçük/kısa saplı nota yine çarpma sayılmaz (14.12 kararı).
 */
function slashedGrace(strokes, ctx) {
  if (strokes.length < 2 || strokes.length > 16) return null;
  const segX = (a, b, c, d) => {
    const den = (b.x - a.x) * (d.y - c.y) - (b.y - a.y) * (d.x - c.x);
    if (Math.abs(den) < 1e-9) return null;
    const t = ((c.x - a.x) * (d.y - c.y) - (c.y - a.y) * (d.x - c.x)) / den;
    const u = ((c.x - a.x) * (b.y - a.y) - (c.y - a.y) * (b.x - a.x)) / den;
    return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? { x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) } : null;
  };
  for (let i = 0; i < strokes.length; i++) {
    const s = strokes[i];
    if (s.length < 2) continue;
    let a = s[0], b = s[s.length - 1];
    if (a.x > b.x) [a, b] = [b, a];
    const dx = b.x - a.x, rise = a.y - b.y, chord = Math.hypot(dx, rise);
    if (chord < 0.8 || chord > 4.5) continue;
    // düz çizgi: hiçbir noktası kirişten (uçları birleştiren doğrudan) belirgin sapmaz (yazılış yönü fark etmez)
    if (s.some(q => Math.abs((q.x - a.x) * rise + (q.y - a.y) * dx) / chord > Math.max(0.2, 0.12 * chord))) continue;
    const ang = Math.atan2(rise, dx) * 180 / Math.PI;
    if (ang < 22 || ang > 72) continue;
    // çizgi, başka bir çizginin dike yakın (sap) kısmını kesmeli
    let cross = null;
    const crosses = [];
    for (let k = 0; k < strokes.length; k++) {
      cross = null;
      const o = strokes[k];
      const ob = bbox(o);
      if (k === i || ob.h < 1.4) continue;
      for (let m = 0; m + 1 < o.length && !cross; m++) {
        const c = o[Math.max(0, m - 3)], d = o[Math.min(o.length - 1, m + 4)];
        if (Math.abs(d.y - c.y) < 1.5 * Math.abs(d.x - c.x)) continue;
        const x = segX(a, b, o[m], o[m + 1]);
        // sapın ucundan geçen çizgi kiriştir; çarpma çizgisi sapı gövdesinden keser ve iki yanına taşar
        if (x && x.y - ob.minY >= 0.45 && ob.maxY - x.y >= 0.45 && x.x - a.x >= 0.3 && b.x - x.x >= 0.3) cross = { ...x, k, ob };
      }
      if (cross) crosses.push(cross);
    }
    if (!crosses.length) continue;
    cross = crosses[0];
    // aynı çizgiyi kesen ikinci bir eğik düz çizgi diyez/bakiye diyezidir
    const parallel = strokes.some((o, k) => {
      if (k === i || k === cross.k || o.length < 2) return false;
      const ob = bbox(o), ch = Math.hypot(ob.w, ob.h);
      return ch >= 0.6 && len(o) <= 1.25 * ch && ob.w >= 0.5 && ob.h <= 1.5 * ob.w &&
        ob.minX < cross.ob.maxX && ob.maxX > cross.ob.minX && ob.minY < cross.ob.maxY && ob.maxY > cross.ob.minY;
    });
    if (parallel) continue;
    const rest = strokes.filter((_, k) => k !== i);
    let r = recognizeGroupCore(rest, { ...ctx, graceMode: false });
    // var olan notanın üstüne yazılan çarpma akora eklenen baş sanılmasın (Sultânîyegâh kaydı 19.12: dört kez "Akora
    // eklendi"): kesilmiş nota mevcut notalar olmadan tanınır
    if (r.ops.length === 1 && r.ops[0].op === 'addHeads') r = recognizeGroupCore(rest, { ...ctx, notes: [], graceMode: false });
    if (r.ops.length !== 1 || r.ops[0].op !== 'addNotes') continue;
    const add = r.ops[0], notes = add.notes.slice().sort((p, q) => p.x - q.x);
    if (!notes.every(n => n.hasStem !== false)) continue;
    // kesilen çizgi notanın sapıdır: başın yanında, baştan sap boyu kadar uzanır
    const isStemOf = (n, c) => n.heads.some(h => {
      const hy = yFromPos(h.p);
      return Math.abs(c.ob.cx - n.x) < 1.1 && Math.max(hy - c.ob.minY, c.ob.maxY - hy) >= 1.6 &&
        Math.min(Math.abs(hy - c.ob.minY), Math.abs(c.ob.maxY - hy)) <= 1.0;
    });
    // çarpma çizgisi tek bir sapı keser; iki sapı kesen eğik çizgi kiriştir
    const stemX = crosses.filter(c => notes.some(n => isStemOf(n, c)));
    if (stemX.length !== 1) continue;
    cross = stemX[0];
    // başka bir sapa değen (ucuna varan ya da yanından geçen) eğik çizgi kiriştir
    const segD = q => {
      const t = Math.max(0, Math.min(1, ((q.x - a.x) * dx - (q.y - a.y) * rise) / (chord * chord)));
      return Math.hypot(q.x - (a.x + t * dx), q.y - (a.y - t * rise));
    };
    // (sapın ucundan çıkan bayrak sayılmaz: çarpma çizgisi bayrağı da keser)
    const stemPts = strokes[cross.k];
    const attached = o => o.some(q => stemPts.some(r => Math.hypot(q.x - r.x, q.y - r.y) < 0.3));
    if (strokes.some((o, k) => k !== i && k !== cross.k && bbox(o).h >= 1.4 && o.some(q => segD(q) < 0.35) && !attached(o))) continue;
    const hit = notes.filter(n => Math.abs(n.x - cross.x) < 1.6 && isStemOf(n, cross)).sort((p, q) => Math.abs(p.x - cross.x) - Math.abs(q.x - cross.x))[0];
    if (!hit) continue;
    // baş sapın doğru yanında olmalı (yukarı sapta solda, aşağı sapta sağda): sağında göbeği olan eğik çizgili sap
    // bakiye bemolüdür
    {
      const o = strokes[cross.k], hy = yFromPos(hit.heads[0].p);
      const up = Math.abs(hy - cross.ob.maxY) < Math.abs(hy - cross.ob.minY);
      const tip = o.reduce((m, q) => (up ? q.y < m.y : q.y > m.y) ? q : m);
      if (up ? hit.x > tip.x - 0.1 : hit.x < tip.x + 0.1) continue;
    }
    const beam = (add.beams || []).find(g => g.includes(hit));
    const gn = beam ? beam.slice() : [hit];
    const others = notes.filter(n => !gn.includes(n));
    const graces = gn.sort((p, q) => p.x - q.x).flatMap(n => n.heads.map(h => ({ p: h.p, acc: h.acc || null })));
    const lastX = Math.max(...gn.map(n => n.x)), firstX = Math.min(...gn.map(n => n.x));
    const main = others.find(n => n.x > lastX + 0.3);
    if (main) {
      const kept = others.map(n => n === main ? { ...n, graces: graces.concat(n.graces || []) } : n);
      const beams = (add.beams || []).filter(g => !g.some(n => gn.includes(n))).map(g => g.map(n => kept[others.indexOf(n)]));
      return { ops: [{ ...add, notes: kept, beams }], label: describeNote(main) + ' + çarpma' };
    }
    const ops = [];
    if (others.length) ops.push({ ...add, notes: others, beams: (add.beams || []).filter(g => g.every(n => others.includes(n))) });
    // çarpmanın hemen altındaki (üstüne yazıldığı) nota, yoksa sağındaki ilk nota
    const under = (ctx.notes || []).filter(m => m.x > firstX - 0.6 && m.x <= lastX + 0.3).sort((p, q) => q.x - p.x)[0];
    const cand = under || (ctx.notes || []).filter(m => m.x > lastX + 0.3 && m.x - lastX < 3.8).sort((p, q) => p.x - q.x)[0];
    ops.push(cand ? { op: 'addGrace', id: cand.id, graces } : { op: 'pendingGrace', x: firstX, xEnd: lastX, graces });
    return { ops, label: cand ? 'Çarpma' : 'Çarpma — sağına asıl notayı yazın' };
  }
  return null;
}

/**
 * N'leme rakamı notalarla aynı grupta yazılmış (tanıma kaydı 18.12: üçlemenin "3"ü notalarla birlikte yazılınca son
 * notanın arızası sanılıyordu). Notaların baş tarafında, altındaki/üstündeki mürekkepten ayrı duran rakam boyunda
 * bir-iki çizgi ayrılır; kalan çizgiler en az n nota veriyorsa rakamın ortasındaki n nota n'leme olur.
 */
function tupletWithNotes(strokes, ctx, whole) {
  if (strokes.length < 4 || !whole.ops.some(o => o.op === 'addNotes')) return null;
  const items = strokes.map((s, i) => ({ s, i, b: bbox(s) }));
  const digitSize = b => b.h >= 0.5 && b.h <= 1.9 && b.w >= 0.25 && b.w <= 1.5;
  let best = null;
  for (const side of [-1, 1]) {
    // rakam çizgileri: en üstteki (ya da en alttaki) bir-iki çizgi, altlarındaki mürekkepten en az 0,25 aralık ayrı
    const order = items.slice().sort((a, b) => side < 0 ? a.b.minY - b.b.minY : b.b.maxY - a.b.maxY);
    for (const k of [1, 2]) {
      const dig = order.slice(0, k), rest = order.slice(k);
      if (rest.length < 3 || dig.some(d => Math.max(d.b.w, d.b.h) < 0.3)) continue;
      const db = unionBox(dig.map(d => d.b));
      if (!digitSize(db)) continue;
      const nearInk = rest.flatMap(r => r.s).filter(q => q.x > db.minX - 0.4 && q.x < db.maxX + 0.4);
      if (!nearInk.length) continue;
      const gap = side < 0 ? Math.min(...nearInk.map(q => q.y)) - db.maxY : db.minY - Math.max(...nearInk.map(q => q.y));
      if (gap < 0.25) continue;
      const restStrokes = rest.sort((a, b) => a.i - b.i).map(r => r.s);
      const rn = recognizeGroupCore(restStrokes, ctx);
      const add = rn.ops.length === 1 && rn.ops[0].op === 'addNotes' ? rn.ops[0] : null;
      if (!add || add.notes.length < 3) continue;
      const ds = dig.map(d => d.s);
      let n = recognizeDigitParts(ds, ctx);
      if (n === 2 && add.notes.length === 3) {
        const res = ctx.pd && ctx.pd.recognize(ds, ['n2', 'n3']);
        if (res && res.perClass && res.perClass.n3 <= 1.15 * res.perClass.n2) n = 3;
      }
      if (!(n >= 3 && n <= 9) || add.notes.length < n) continue;
      // rakam notaların baş tarafında: sap aşağıysa üstte, yukarıysa altta
      const notes = add.notes.map((nt, j) => ({ nt, j })).sort((a, b) => a.nt.x - b.nt.x);
      let pick = null;
      for (let i = 0; i + n <= notes.length; i++) {
        const w = notes.slice(i, i + n), d = Math.abs((w[0].nt.x + w[n - 1].nt.x) / 2 - db.cx);
        if (db.cx >= w[0].nt.x - 0.5 && db.cx <= w[n - 1].nt.x + 0.5 && (!pick || d < pick.d)) pick = { w, d };
      }
      if (!pick || pick.d > 1.6) continue;
      const headY = pick.w.flatMap(x => x.nt.heads.map(h => (8 - h.p) / 2));
      if (side < 0 ? db.maxY > Math.min(...headY) : db.minY < Math.max(...headY)) continue;
      const cand = { ops: [{ ...add, tuplet: { n, notes: pick.w.map(x => add.notes[x.j]) } }], label: `${rn.label} (${n === 3 ? 'üçleme' : `${n}'${[6, 9].includes(n) ? 'lama' : 'leme'}`})` };
      if (!best) best = cand;
    }
  }
  return best;
}

/**
 * Arızayı yazıp tanınmasını beklemeden hemen notayı yazan: arıza ile nota aynı gruba düşer ve arıza notanın
 * parçası sanılır (dörtlük, sus, iki nota...). Grup yazılış sırasıyla ikiye bölünüp denenir: önce yazılan çizgiler
 * tek başına arıza (notayı bekleyen), sonrakiler sağında nota veriyorsa arıza o notaya yazılır
 * (Kendini tanıt T-U4F285 14.12: hızlı yazılan bakiye/büyük mücenneb bemolü ve natürel kayboluyordu).
 */
function accThenNote(strokes, ctx, whole) {
  const n = strokes.length;
  if (n < 2 || n > 14) return null;
  // bütün grup zaten arızalı nota ya da (notası olan grupta) arıza verdiyse dokunma; yalnız arıza verdiyse
  // notası arızanın içinde kaybolmuş olabilir: denenir
  // tanınmış ölçü işaretini (satır ortasındaki "20/4") arıza + nota diye bölme
  if (whole.ops.some(o => o.op === 'addSymbol' && o.symbol && o.symbol.type === 'timesig')) return null;
  const onlyAcc = whole.ops.length === 1 && whole.ops[0].op === 'pendingAcc';
  if (!onlyAcc && whole.ops.some(o => ['pendingAcc', 'setAcc', 'keysig', 'upgradeAcc', 'erase'].includes(o.op) ||
    (o.op === 'addNotes' && o.notes.some(nt => nt.heads.some(h => h.acc))))) return null;
  const gbox = bbox(strokes.flat());
  if (ctx.zones && gbox.cx < ctx.zones.musicStart) return null;
  let best = null;
  for (let k = 1; k <= Math.min(6, n - 1); k++) {
    const pre = strokes.slice(0, k), post = strokes.slice(k);
    const pb = bbox(pre.flat()), qb = bbox(post.flat());
    // arıza notanın solundadır
    if (pb.cx > qb.minX + 0.3 || pb.maxX > qb.maxX) continue;
    // bütün grup arıza diyorsa nota arızanın sağında, ondan ayrı olmalı (natürelin bir parçası birlik nota sanılmasın)
    if (onlyAcc && qb.minX < pb.maxX - 0.1) continue;
    const ra = recognizeGroupCore(pre, ctx);
    if (ra.ops.length !== 1 || ra.ops[0].op !== 'pendingAcc') continue;
    const rn = recognizeGroupCore(post, ctx);
    const add = rn.ops.find(o => o.op === 'addNotes');
    if (!add || rn.ops.some(o => o.op === 'pendingAcc' || o.op === 'erase')) continue;
    const a = ra.ops[0], pending = [{ x: a.x, y: a.y, acc: a.acc, ink: inkOf(pre) }];
    const notes = add.notes.map(nt => ({ ...nt, heads: nt.heads.map(h => ({ ...h })) }));
    applyPending(notes, pending);
    if (pending.length) continue; // arıza hiçbir başa yazılamadı
    // en çok çizgiyi arızaya veren bölme (arızanın bütün çizgileri)
    best = { ops: rn.ops.map(o => o === add ? { ...add, notes, beams: (add.beams || []).map(g => g.map(x => notes[add.notes.indexOf(x)])) } : o), label: `${rn.label} (${ra.label.replace(/ \(.*\)$/, '')})` };
  }
  return best;
}

function recognizeGroupCore(strokes, ctx) {
  const pd = ctx.pd;
  const all = strokes.flat();
  if (all.length === 0) return { ops: [], label: '' };
  const gbox = bbox(all);

  // 1) karalama → silme
  if (isScribbleErase(strokes)) {
    const ids = ctx.symbols.filter(s => overlap(s.box, gbox) > 0.25).map(s => s.id);
    if (ids.length) return { ops: [{ op: 'erase', ids }], label: 'Silindi' };
  }

  // 1b) satır başı alanları: yazılan yer neyin yazıldığını belirler
  if (ctx.zones) {
    const z = ctx.zones, cx = gbox.cx;
    if (cx < z.keyStart) return { ops: [], label: 'Anahtar alanı — anahtarı değiştirmek için Seç modunda dokunun' };
    if (cx < z.keyEnd) return recognizeKeyZone(strokes, gbox, ctx);
    if (cx < z.timeEnd) {
      const ts = recognizeTimeSig(strokes, gbox, ctx);
      if (ts) return ts;
      // donanım alanında başlayıp ölçü alanına taşan grup: arka arkaya yazılmış birkaç arıza (ör. 4 diyez alanı aşar)
      if (gbox.minX < z.keyEnd - 0.5 && strokes.length > 1) {
        const k = recognizeKeyZone(strokes, gbox, ctx);
        if (k.ops.length > 1) return k;
      }
      return { ops: [], label: null };
    }
    // satır başındaki sayının sağına eklenen rakam (12 yazıldıktan sonra "0" → 120): ölçü alanından taşabilir
    const app = appendTimeDigits(strokes, gbox, ctx);
    if (app) return app;
  }

  // 1c) satır ortasında usûl değişikliği (Sultânîyegâh kaydı 19.12: bölüm başındaki "20/4", "28/4" ölçü çizgisinden önce
  //     yazılınca birlik + arıza sanılıyordu)
  {
    const mt = midLineTimeSig(strokes, gbox, ctx);
    if (mt) return mt;
  }

  // 2) daha önce yazılmış bir arızaya eklenen çizgi (♭ + çizgi = bakiye, + ikinci çizgi = büyük mücenneb; ♯ + çizgi = büyük mücenneb)
  const up = recognizeAccUpgrade(strokes, gbox, ctx);
  if (up) return up;

  // 2a) süslemenin üstüne/altına yazılan arıza: yardımcı sesin perdesi
  {
    const oa = recognizeOrnAccidental(strokes, gbox, ctx);
    if (oa) return oa;
  }

  // 2b) çatal (crescendo <, decrescendo >): portenin altında ya da üstünde, bir ucu kapalı iki uzun düz çizgi
  if (gbox.minY > 3.9 || gbox.maxY < 0.1) {
    const hp = recognizeHairpin(strokes, gbox);
    if (hp) return hp;
  }

  // 2c) artikülasyon: notanın sapsız yanına küçük nokta (staccato), kısa yatay çizgi (tenuto), küçük ">" (aksan);
  //     üstüne altında noktası olan yay (fermata)
  {
    const ar = recognizeArticulation(strokes, gbox, ctx);
    if (ar) return ar;
  }

  // 2c') 1./2. son: parantez çizgisi portenin üstünde; altına yazılan rakam ve noktası üst çizgiye değebilir.
  //      Parantez + rakam n'leme rakamı, yalnız parantez kiriş/akor sanılmasın diye n'lemeden önce (Samsung kaydı 11.12)
  {
    const v = !ledgerHeadOnly(strokes) && recognizeVolta(strokes, gbox, ctx);
    if (v) return v;
  }

  // 2d) n'leme rakamı notaların baş tarafına (sap yukarıysa altına, aşağıysa üstüne) yazılır; porte içinde de olabilir.
  //     Yanında yay ya da köşeli parantez çizilmiş olabilir.
  {
    const tp = recognizeTupletDigit(strokes, gbox, ctx);
    if (tp) return tp;
  }


  // 3) portenin üstünde/altında: üçleme rakamı "3", 1./2. son ("1", "2" ve parantez çizgisi)
  // üste yazılan sözcük (rit., a tempo) üst çizgiye değecek kadar alçak olabilir
  if (gbox.maxY >= -0.3 && wordJustAbove(strokes, gbox)) {
    const dyn = recognizeDynamic(strokes, gbox, ctx);
    if (dyn) return dyn;
  }
  if (gbox.maxY < -0.3 || gbox.minY > 4.3) {
    // ters mordanın dikey çizgisi coda'nın ya da "1. son"un çizgisi sanılmasın
    if (lowerMordentLine(strokes)) { const orn = recognizeOrnament(strokes, gbox, ctx); if (orn) return orn; }
    // süsleme + arızası tek grupta (bemol + mordan coda sanılmasın)
    if (strokes.length >= 2) { const both = recognizeOrnamentWithAcc(strokes, ctx); if (both) return both; }
    const dyn = recognizeDynamic(strokes, gbox, ctx);
    if (dyn) return dyn;
    const nav = recognizeNav(strokes, gbox, ctx);
    if (nav) return nav;
    const ab = recognizeAboveBelow(strokes, gbox, ctx);
    if (ab) return ab;
    // portenin belirgin üstünde tek başına "1"/"2" (ve noktası): 1./2. son. Rakam tanıması arızaya kaydığında
    // (tepesi bayraklı "1" koma diyezi, "2" bakiye diyezi sanılıyordu; Samsung kaydı 11.12) arıza değildir
    if (gbox.maxY < -0.6 && strokes.length <= 3 && !ledgerHeadOnly(strokes)) {
      const ds = strokes.filter(st => { const b = bbox(st); return Math.max(b.w, b.h) >= 0.3; });
      const db = ds.length ? bbox(ds.flat()) : null;
      if (db && ds.length <= 2 && db.h >= 0.6 && db.h <= 2.6 && db.w <= 2.2) {
        const n = recognizeVoltaDigit(ds, ctx, false);
        // alt kıvrımı baş sanılıp üst/alt işaret yolundan düşen, "2"ye benzeyen üçleme "3"ü (Samsung kaydı 18.12 (3))
        if (n === 2 && gbox.maxY < -0.3 && tripletDigit(ds, ctx)) { const t = tupletFromDigit(ds, 3, ctx); if (t) return t; }
        if (n) return { ops: [{ op: 'addSymbol', symbol: { type: 'volta', x: db.minX - 0.4, endX: null, n } }], label: `${n}. son` };
      }
    }
  }

  // 4) ölçü rakamları (satır başında ya da ölçü çizgisinden hemen sonra)
  {
    const tz = inTimeZone(gbox, ctx);
    // ölçü çizgisinin hemen sağı çoğu zaman ölçünün ilk notası ya da arızasıdır (otomatik çizgiden sonra da):
    // orada tek rakam, nota ya da arıza gibi görünüyorsa rakam sayılmaz (natürel "4", aşağı saplı sekizlik "5" olmasın)
    // bölüm ölçüsü rakamları portenin üst ya da alt yarısında (ya da ikisi birden üst üste) durur; porteyi boydan
    // geçen ya da dışına taşan çizim notadır
    const usulBand = g => g.minY >= -0.4 && g.maxY <= 4.4 &&
      strokes.every(st => { const b = bbox(st); return b.maxY <= 2.3 || b.minY >= 1.7; });
    if (tz && !(tz === 'bar' && notDigitAfterBar(strokes, gbox, ctx)) && !(tz === 'usul' && (!usulBand(gbox) || dashedBarOf(strokes, ctx)))) {
      const ts = recognizeTimeSig(strokes, gbox, ctx);
      // ölçü içinde x/1 olmaz: ölçü çizgisinden sonra yazılan, tepesinde çizgi başı olan dörtlük "7/1" sanılıyordu (Samsung kaydı 11.12)
      const ts1 = ts && ts.ops[0] && ts.ops[0].symbol && ts.ops[0].symbol.den === 1;
      if (ts && !(tz === 'bar' && ts1)) return ts;
    }
  }

  // eğik çekilmiş ölçü çizgisi / çift çizgi: porteyi boydan geçen bir ya da iki düz uzun çizgi (nota başı ya da natürel sanılmasın)
  {
    const bl = slantedBars(strokes);
    if (bl) return bl;
  }
  // kesik ölçü çizgisi: aynı dikey doğrultuda, arası açık üç ya da daha çok kısa düz çizgi (Zencir'in iç usûlleri)
  {
    const db = dashedBarOf(strokes, ctx);
    if (db) return db;
  }

  const prims = strokes.flatMap((s, i) => decompose(s, i));
  markFlatBowls(prims, ctx.system === 'aeu');
  // AEU: tek hamlede yazılmış küçük ♭ / koma bemolü (sap + altta yana açılan halka). İkilik nota baş ve sap
  // olarak genellikle iki hamlede yazılır; tek hamle ve kısa boy arızayı gösterir.
  if (ctx.system === 'aeu' && strokes.length === 1 && gbox.h <= 3.6) {
    // "d" biçimi tek hamle ikilik de olabilir: sapı önce çekilen küçük bemol yalnız yanında (arızasını bekleyen) bir nota varken
    // (bu yazar arızayı notanın sağına da yazdı; uygulama onu soldaki notaya bağlar)
    const noteNear = (ctx.notes || []).some(n => n.heads.some(h => Math.abs(h.x - gbox.cx) < 3.5 && Math.abs(h.x - gbox.cx) > 0.6 && h.y > gbox.minY - 0.3 && h.y < gbox.maxY + 0.3));
    const side = singleStrokeFlat(strokes[0]) || (gbox.h <= 2.4 && noteNear ? stemFirstFlat(strokes[0]) : null);
    if (side) { prims.forEach(p => { if (p.kind === 'head') p.kind = 'accpart'; }); ctx._forceAcc = side; }
  }
  // tek hamlede natürel: sol sap aşağı, kutunun iki çizgisi (gidip gelerek), sağ sap aşağı
  if (strokes.length === 1 && !ctx._forceAcc && singleStrokeNatural(strokes[0])) {
    prims.forEach(p => { if (p.kind === 'head') p.kind = 'accpart'; }); ctx._forceAcc = 'natural';
  }
  // grubun içinde art arda üç (üstünden geçilmişse dört) hamlede yazılmış küçük natürel: kancası nota başı sanılmasın
  if (strokes.length >= 5 && !ctx._forceAcc) {
    for (let i = 0; i + 3 <= strokes.length; i++) {
      for (const k of [3, 4]) {
        const part = strokes.slice(i, i + k), b = bbox(part.flat());
        if (part.length !== k || b.w > 1.9 || b.h > 2.0 || !hookNatural(part)) continue;
        prims.forEach(p => { if (p.strokeIndex >= i && p.strokeIndex < i + k && (p.kind === 'head' || p.kind === 'curve')) p.kind = 'accpart'; });
        i += k - 1;
        break;
      }
    }
  }
  markDotBlobs(prims, ctx);
  promoteStemBlobs(prims);
  compositeHead(prims, strokes);
  dashHeads(prims);
  fillHollowHeads(prims);
  bigHollowHead(prims, ctx);
  let heads = prims.filter(p => p.kind === 'head');

  // üst üste binen başları birleştir (önce boş çizip sonra içini doldurma)
  heads = mergeHeads(heads);

  if (heads.length) {
    const hr = hookedRest(prims, heads, gbox) || knobEighthRest(prims, heads, gbox);
    if (hr) return hr;
    return interpretWithHeads(prims, heads, strokes, ctx);
  }
  return interpretWithoutHeads(prims, strokes, gbox, ctx);
}

// Bemol: küçük halkanın SOL kenarından YUKARI çıkan çizgi. Notada sol kenardaki sap aşağı iner.
// AEU koma bemolü (ters bemol): küçük BOŞ halkanın SAĞ kenarından yukarı çıkan KISA çizgi.
// İkilik notadan farkı: halka küçük (≤ ~1 aralık) ve çizgi kısa (≤ ~3 aralık).
/** Ayrı hamlede, yukarı saplı notanın sap ucundan başlayıp sağa açılarak aşağı inen uzun kol: bayrak (sap kadar uzun olabilir).
 *  Başa inmez, sapa paralel değildir (sapın ikinci kez çekilmesi değil). */
function longFlagArm(p, s, heads) {
  if (p.kind !== 'vline' || s.dir !== 'up' || p.strokeIndex === s.prim.strokeIndex || p.box.h > 1.3 * s.prim.box.h) return false;
  const pts = p.pts || [];
  if (pts.length < 2) return false;
  const top = pts.reduce((a, q) => (q.y < a.y ? q : a)), bot = pts.reduce((a, q) => (q.y > a.y ? q : a));
  if (Math.abs(top.y - s.tip.y) > 0.9 || Math.abs(top.x - s.sx) > 0.6) return false;
  if (bot.x - xAtY(s.prim, Math.min(bot.y, s.prim.box.maxY)) < 0.6) return false; // sapa paralel inen çizgi değil
  return !heads.some(h => bot.y > h.box.minY - 0.2 && bot.x > h.box.minX - 0.3 && bot.x < h.box.maxX + 0.3);
}

/** İri yazılmış boş baş (ikilik): halka bir aralıktan belirgin büyük olunca 'head' sınıfına girmez, sapıyla birlikte
 *  koma bemolü / bemol sanılır (HOMUS ölçümü 19.12: başı iri yazan yazarlarda ikiliklerin %6'sı). Arızanın halkası
 *  küçüktür (≤ ~1 aralık); en az 1,4 aralık enli, kapalıya yakın, uzun bir sapın ucuna oturan halka nota başıdır. */
function bigHollowHead(prims, ctx) {
  if (prims.some(p => p.kind === 'head' || p.bowl || p.kind === 'accpart') || ctx._forceAcc) return;
  const stems = prims.filter(p => p.kind === 'vline');
  if (stems.length !== 1) return;
  const v = stems[0];
  for (const c of prims) {
    if (c.kind !== 'curve' || c.dash) continue;
    const f = c.f, perim = Math.PI * (f.w + f.h) / 2 || 1;
    if (f.w < 1.4 || f.w > 3.2 || f.h < 0.75 || f.h > 2.3 || f.w / f.h < 0.8 || f.w / f.h > 2.7) continue;
    if (!(f.chord < 0.6 * f.maxDim || f.L / perim >= 0.8)) continue;
    if (v.box.h < Math.max(2.6, 1.6 * f.h)) continue;
    const dir = stemFitsLoose(v, c);
    // AEU'da "d" biçimi (baş sapın solunda altta) iri yazılmış koma bemolüyle aynıdır; yalnız bağlamla ayrılır: dokunma.
    // Batı'da bu biçimde arıza yok; "p" biçimi (aşağı saplı) iki sistemde de notadır.
    if (ctx.system === 'aeu' && dir === 'up') continue;
    // yukarı saplıda baş sapın solunda altta, aşağı saplıda sağında üstte (bemolün halkası sapın sağında altta durur)
    if (dir === 'up' ? !(c.box.cx < v.box.cx && c.box.maxX < v.box.cx + 0.4 && c.box.cy > v.box.maxY - 0.35 * v.box.h) :
      dir === 'down' ? !(c.box.cx > v.box.cx && c.box.minX > v.box.cx - 0.4 && c.box.cy < v.box.minY + 0.35 * v.box.h) : true) continue;
    // sapı kesen çizgi arıza işaretidir (bakiye/mücenneb bemolü)
    if (prims.some(q => q !== v && q !== c && ['diag', 'hline', 'short', 'curve'].includes(q.kind) && q.box.w >= 0.4 &&
      q.box.minX < xAtY(v, q.box.cy) - 0.08 && q.box.maxX > xAtY(v, q.box.cy) + 0.08 && q.box.cy > v.box.minY && q.box.cy < v.box.maxY)) return;
    c.kind = 'head'; c.filled = false;
    return;
  }
}

/** Sapa bağlanamamış, ileri geri çekilmiş kısa eğik çizgi dolu baştır (başka bir başın üstüne binmiyorsa:
 *  boş başın içindeki küçük çizik başı doldurmaz). */
function dashHeads(prims) {
  const heads = prims.filter(p => p.kind === 'head');
  for (const p of prims) {
    if (p.kind !== 'curve' || !p.dash || heads.some(h => overlap(h.box, p.box) > 0.3)) continue;
    p.kind = 'head'; p.filled = true;
  }
}
/** Boş başın üstüne SONRADAN atılan çizgi (başı çapraz kesen kısa düz çizgi) ya da içini kaplayan iri nokta başı
 *  doldurur (Samsung kaydı 08.12: baş önce halka, sonra tek çizgiyle karalanıyor; ikilik sanılıyordu). Halkadan
 *  önce kalemin değdiği yer (nokta) başı doldurmaz: o birlik/ikiliktir. */
function fillHollowHeads(prims) {
  for (const h of prims) {
    if (h.kind !== 'head' || h.filled) continue;
    const cx = h.box.cx, cy = h.box.cy;
    const filler = prims.find(p => p !== h && !p.stem && p.strokeIndex > h.strokeIndex && p.f.maxDim <= 1.1 && overlap(h.box, p.box) > 0.5 &&
      ((p.kind === 'dot' && p.f.maxDim >= 0.35) ||
       (p.f.straight >= 0.7 && p.f.L >= 0.5 && p.box.minX < cx && p.box.maxX > cx && p.box.minY < cy && p.box.maxY > cy)));
    if (filler) { h.filled = true; prims.splice(prims.indexOf(filler), 1); }
  }
}
function markFlatBowls(prims, aeu) {
  // 1) bemol halkası (boyuttan bağımsız): sapın ALT bölümünde, SAĞINDA, sapa değen parça(lar).
  //    Nota olamaz: yukarı saplı notada baş sapın solunda, aşağı saplı notada sapın üst ucundadır.
  //    Bir nota başının sapı olabilecek dikey çizgi atlanır (aşağı saplı sekizliğin bayrağı halka sanılmasın).
  const heads = prims.filter(p => p.kind === 'head');
  for (const v of prims) {
    if (v.kind !== 'vline' || v.box.h < 0.8 || v.stem) continue;
    // sapa oturan baş varsa nota; ama merkezi sapın sağında kalan "baş" bemol halkasıdır (yukarı saplı notada baş soldadır)
    const rightish = b => b.maxX - v.box.cx > 1.5 * Math.max(0, v.box.cx - b.minX); // sapın daha çok sağına uzanan
    // tek hamlede yukarıdan aşağı çekilen sapın dibinden SAĞA açılan halka bemoldür (nota başı sapın solunda olurdu)
    // (halka sapın soluna biraz taşabilir; eğik sapta sapın dibine göre bakılır)
    const downBowl = h => {
      if (h.strokeIndex !== v.strokeIndex || !(v.pts[0].y < v.pts[v.pts.length - 1].y) || h.box.cy < v.box.cy || !h.pts) return false;
      const xb = v.pts[v.pts.length - 1].x; // eğik sapın dibi
      return h.box.maxX - xb > 0.4 && h.box.maxX - xb > 1.5 * Math.max(0, xb - h.box.minX);
    };
    if (heads.some(h => stemFits(v, h) && !downBowl(h) && !(rightish(h.box) && h.box.cy > v.box.maxY - 1.2))) continue;
    const H = v.box.h, cx = v.box.cx;
    // sapın dibinin solunda (biraz boşlukla) dolu baş: yukarı saplı nota, sağdaki çizgiler bayrak
    if (heads.some(h => h.filled && stemFitsLoose(v, h) === 'up' && h.box.cx < cx - 0.1)) continue;
    // küçük, tek hamle ♭: sapın dikey bölümü erken biter, sapın alt ucu ile halka tek parça kalır ("asılı" halka)
    const hanging = p => p.strokeIndex === v.strokeIndex && p.kind !== 'vline' && Math.abs(p.box.minY - v.box.maxY) < 0.4 &&
      p.box.maxX > cx + 0.25 && p.box.minX > cx - 0.45 && p.box.h <= 1.4 * H && p.box.h >= 0.3;
    const hang = prims.filter(p => p !== v && !p.bowl && hanging(p));
    const dbowl = heads.filter(h => !h.bowl && downBowl(h));
    const parts = hang.length ? hang : dbowl.length ? dbowl : prims.filter(p => p !== v && !p.bowl && !(p.kind === 'vline' && p.box.h > 0.6 * H) &&
      // halka sapın sağında; el yazısında kuyruğu sapın biraz soluna/altına taşabilir
      p.box.minX >= cx - (rightish(p.box) ? 0.7 : 0.3) && p.box.minX - cx < 0.35 && p.box.maxX <= cx + Math.max(2.2, H) &&
      p.box.minY > v.box.minY + 0.3 * H && p.box.cy > v.box.minY + 0.5 * H && p.box.maxY < v.box.maxY + (rightish(p.box) ? 1.0 : 0.6) &&
      !(p.f.straight > 0.88 && p.box.minX < cx - 0.08)); // sapı kesen düz çizgi halka değil
    if (!parts.length) continue;
    // sapın tepesinde sağda (aşağı saplı) ya da dibinde solda (yukarı saplı) ayrı hamlede küçük leke: nota başıdır,
    // alttaki kıvrım bayraktır — bemol değil
    if (prims.some(q => q !== v && !parts.includes(q) && q.strokeIndex !== v.strokeIndex && q.f.maxDim <= 1.3 &&
      ((Math.abs(q.box.cy - v.box.minY) < 0.7 && q.box.minX > cx - 0.15) ||
       (Math.abs(q.box.cy - v.box.maxY) < 0.8 && q.box.cx < cx - 0.1 && q.box.maxX < cx + 0.3)))) continue;
    // natürel/diyez değil: sağda ikinci bir sap yok ve halka kıvrımlı (düz kol değil)
    if (prims.some(q => q !== v && q.kind === 'vline' && q.box.h >= 0.6 * H && q.box.cx > cx + 0.2 && q.box.cx < cx + 1.8)) continue;
    if (parts.every(p => p.f.straight > 0.85)) continue;
    // natürelin sağ sapı ("7"nin inen kolu) sol sapın dibinden belirgin aşağı iner; bemolde sapın altına bir şey inmez
    if (prims.some(q => q !== v && !parts.includes(q) && q.box.cx > cx + 0.2 && q.box.maxY > v.box.maxY + 0.6 && q.box.h > 0.4 * H)) continue;
    const box = unionBox(parts.map(p => p.box));
    if ((!hang.length && box.h > 0.75 * H) || box.w < 0.4 || box.h < 0.15 * H) continue; // sap ucundaki küçük kuyruk halka değil
    parts.forEach(p => { p.kind = 'accpart'; });
    parts[0].bowl = 'right'; parts[0].box = box;
    v.kind = 'accpart'; v.stem = true;
  }
  // 2) AEU koma bemolü (ters bemol): küçük boş halkanın sağ kenarından yukarı çıkan kısa çizgi
  for (const h of prims) {
    if (h.kind !== 'head' || h.f.maxDim > 1.2) continue;
    if (!aeu || h.filled || h.f.maxDim > 1.05) continue;
    if (h.box.w > 1.3 * h.box.h) continue; // yatık, enli elips nota başıdır; koma bemolü halkası yuvarlak/dik
    const r = prims.find(v => v.kind === 'vline' &&
      v.box.cx >= h.box.maxX - 0.35 && v.box.cx <= h.box.maxX + 0.35 &&
      Math.abs(v.box.maxY - h.box.maxY) < 0.55 && v.box.minY < h.box.minY - 1.2 && v.box.h <= 3.1 &&
      // ayrı hamlelerde çizilmiş baş + sap ikilik notadır; koma bemolü tek hamlede yazılır (kullanıcı örnekleri)
      v.strokeIndex === h.strokeIndex);
    if (r) { h.kind = 'accpart'; h.bowl = 'left'; r.kind = 'accpart'; r.stem = true; }
  }
}

// İçi dolu baş çoğu zaman yassı bir çentik, nokta ya da kısa karalama olarak yazılır (HOMUS ölçümü).
// Başı olmayan grupta sapın ucundaki küçük leke baş sayılır:
//  sapın ALT ucunda ve SOLUNDA → yukarı saplı nota; ÜST ucunda ve SAĞINDA, aşağı inmeyen → aşağı saplı nota.
function promoteStemBlobs(prims) {
  // kısa saplı el yazısı da olur (≈ 1,5 aralık). Her sap ayrı ele alınır (kirişli notalar).
  const stemMin = (PROFILE && PROFILE.stemMin) || 1.4;
  // kirişe inen sap: kirişli grupta saplar tek notadakinden kısa yazılır (son notanın sapı ≈ 1 aralık); kişisel
  // "sap en az" eşiği (Kendini tanıt'ta uzun saplı tek notalardan ölçülür, ör. 1,57) onları reddediyordu
  // (tanıma kaydı 17.12: dörtlü 16'lık grubu "32'lik sus", "3 nota", "tek 16'lık" çıkıyordu)
  const beams = prims.filter(b => ['hline', 'diag', 'curve', 'restbar'].includes(b.kind) && b.box.w >= 1.5 && b.box.h < 0.5 * b.box.w);
  // iki dikeyin uçlarını birleştiren düz çizgi (sıkışık yazılmış iki sekizliğin kısa kirişi)
  const joins = prims.filter(b => ['hline', 'diag'].includes(b.kind) && b.box.w >= 0.8 && b.box.h < 0.5 * b.box.w);
  const touches = (b, p) => b !== p && p.box.cx >= b.box.minX - 0.3 && p.box.cx <= b.box.maxX + 0.3 &&
    (Math.abs(p.box.maxY - b.box.cy) < 0.45 || Math.abs(p.box.minY - b.box.cy) < 0.45);
  const onBeam = p => beams.some(b => touches(b, p));
  const minFor = p => beams.length && onBeam(p) ? Math.min(stemMin, 0.85) : stemMin;
  const stems = prims.filter(p => (p.kind === 'vline' && p.box.h >= minFor(p) || (p.kind === 'short' && p.box.h >= Math.min(1.0, minFor(p)) && p.box.h > 2 * p.box.w) ||
    (p.kind === 'curve' && p.box.h >= Math.max(1.4, stemMin) && p.box.w <= 0.45 && p.box.w <= 0.28 * p.box.h)) && !p.stem);
  if (stems.length > 12) return; // (sekiz 32'lik gibi gruplar)
  // çok sıkışık yazılmış 16'lık çifti (tanıma kaydı 18.12: saplar 0,6 aralık, kirişler 0,75, tire başlar < 0,8):
  // iki kısa paralel kiriş ikisi de iki sapın aynı ucunda (son ~0,85 aralıkta). Diyezin çizgileri sapların ortasındadır.
  const shortBars = prims.filter(b => ['hline', 'diag'].includes(b.kind) && b.box.w >= 0.55 && b.box.w < 1.5 && b.box.h <= 0.35 && b.f.straight > 0.85);
  const endBand = (st, b) => b.box.minX - 0.3 <= st.box.cx && b.box.maxX + 0.3 >= st.box.cx &&
    ((b.box.cy > st.box.maxY - 0.85 && b.box.cy < st.box.maxY + 0.45) || (b.box.cy < st.box.minY + 0.85 && b.box.cy > st.box.minY - 0.45));
  for (const v of stems) for (const q of stems) {
    if (q === v || Math.abs(q.box.cx - v.box.cx) > 1.1 || v.box.h < 1.2 || q.box.h < 1.2) continue;
    const both = shortBars.filter(b => endBand(v, b) && endBand(q, b));
    if (both.length >= 2 && Math.max(...both.map(b => b.box.cy)) - Math.min(...both.map(b => b.box.cy)) >= 0.3) { v.compact = true; q.compact = true; both.forEach(b => { b.compactBeam = true; }); }
  }
  for (const v of stems) {
    // zaten başı olan sap atlanır
    if (prims.some(h => h.kind === 'head' && stemFits(v, h))) continue;
    // yakında ikinci uzun dikey: diyez/natürel ya da çift ölçü çizgisi
    // (sık kirişli gruplarda — ör. 32'likler — saplar 1 aralıktan yakın olabilir)
    const near = stems.length >= 3 ? 0.6 : 1.1;
    // ama uçları aynı kısa kirişe değen iki sap arızanın değil iki notanındır (tanıma kaydı 17.12: sıkışık iki 8'lik "16'lık sus" çıkıyordu)
    if (!v.compact && prims.some(q => q !== v && q.kind === 'vline' && q.box.h >= 0.6 * v.box.h && Math.abs(q.box.cx - v.box.cx) < near &&
      !joins.some(b => touches(b, v) && touches(b, q) && Math.abs(Math.abs(q.box.maxY - b.box.cy) - Math.abs(v.box.maxY - b.box.cy)) < 0.45 &&
        Math.abs(q.box.minY - v.box.minY) > 0.4))) continue;
    promoteFor(prims, v);
  }
}
/** İleri geri (üstünden dönülerek) çekilmiş düz tire: en uzak iki nokta arasındaki doğrudan sapma çok az. { len, ends } ya da null */
function retracedDash(pts, tol = 0.12) {
  if (pts.length < 4) return null;
  let a = pts[0], z = pts[0], best = 0;
  for (const p of pts) for (const q of pts) { const d = Math.hypot(p.x - q.x, p.y - q.y); if (d > best) { best = d; a = p; z = q; } }
  if (best < 0.3) return null;
  let dev = 0;
  for (const q of pts) dev = Math.max(dev, Math.abs((z.x - a.x) * (a.y - q.y) - (a.x - q.x) * (z.y - a.y)) / best);
  return dev <= Math.max(0.12, tol * best) ? { len: best, ends: [a, z] } : null;
}
/** Elle titrek çekilmiş, ileri geri gidip gelen tire (yol uzunluğu boyunun ≥ 1,7 katı, sapması ≤ 0,2 boy): dolu baş
 *  (tanıma kaydı 14.12: sapa değmeyen böyle baş ikilik sanılıyordu) */
function shakyDash(p) {
  const d = retracedDash(p.pts, 0.2);
  return !!d && d.len >= 0.6 && d.len <= 1.5 && p.f.L >= 1.7 * d.len;
}
function promoteFor(prims, v) {
  const sx = v.box.cx;
  const ratio = p => p.f.L / (Math.PI * (p.f.w + p.f.h) / 2 || 1); // 1 ≈ tek tur, büyük = karalanmış
  // kendi üstüne kapanan halka (boş baş); koma bemolü halkası sap tarafında açıktır, bu yüzden halka sayılmaz
  const loop = p => p.box.h >= 0.4 && (() => { const c = ellipseCoverage(p.pts); return c.bins === 8 && c.ring >= 0.65; })();
  // hızlı çizilmiş, tam kapanmamış küçük halka (en az 6 yönü dolaşan)
  const quickLoop = p => p.kind === 'curve' && p.f.maxDim <= 1.0 && p.box.h >= 0.4 && (() => { const c = ellipseCoverage(p.pts); return c.bins >= 6 && c.ring >= 0.6; })();
  // tek çizgi baş: karalanmadan tek kısa düz çizgiyle yazılmış dolu baş (elyazması ölçümü: orta çizgi 0,8–1,5 aralık,
  // çoğu sağa yükselen "/" ~50°, bir kısmı yataya yakın). Sağa inen "\" çizgi sayılmaz: düz çekilmiş bayrak öyledir.
  // sapın bir ucuna uzun yatık kiriş değiyor: kirişli grupta tiz notanın sapı kısa kalabilir
  const vEnds = [v.pts.reduce((m, k) => (k.y < m.y ? k : m)), v.pts.reduce((m, k) => (k.y > m.y ? k : m))];
  // eğik kirişte sapın hizasındaki çizgi yüksekliği esas alınır (tanıma kaydı 18.12: eğik kirişe inen orta sap)
  const beamY = (q, x) => { const a = q.pts[0], z = q.pts[q.pts.length - 1]; return q.f.straight > 0.85 && Math.abs(z.x - a.x) > 0.3 ? a.y + (z.y - a.y) * (Math.max(Math.min(x, Math.max(a.x, z.x)), Math.min(a.x, z.x)) - a.x) / (z.x - a.x) : q.box.cy; };
  // uzun kirişe varmadan biten sap (≈0,7 aralık kısa; tanıma kaydı 18.12) de kirişe değer sayılır: kiriş çizgisinin hizası bilindiğinde
  const atBeam = (q, e) => Math.abs(e.y - (e.x != null ? beamY(q, e.x) : q.box.cy)) <= (e.x != null ? (q.box.w >= 1.5 ? 0.75 : 0.6) : Math.max(0.5, q.box.h / 2 + 0.3));
  // ortadaki sap da: kiriş çizgisinin içinde kalan ucu kirişe değen, aynı kirişe değen başka dikeyler de olan sap
  // (tanıma kaydı 17.12: dört 16'lıkta ikinci notanın tire başı, sap 1,4 aralık kaldığı için baş sayılmıyordu)
  const vertTouch = (q, w) => w !== v && (w.kind === 'vline' || w.kind === 'short') && w.box.h >= 0.8 && w.box.cx >= q.box.minX - 0.6 && w.box.cx <= q.box.maxX + 0.6 &&
    (atBeam(q, { x: w.box.cx, y: w.box.minY }) || atBeam(q, { x: w.box.cx, y: w.box.maxY }));
  // yakın yazılmış iki sekizliğin kirişi kısadır (≈1 aralık): öbür ucuna da bir dikey değiyorsa yine kiriştir
  const beamed = !!v.compact || prims.some(q => q !== v && q.f.straight > 0.85 && q.box.w >= 0.8 && q.box.h < 0.6 * q.box.w &&
    vEnds.some(e => atBeam(q, { x: e.x, y: e.y }) && (q.box.w >= 1.5 && (Math.abs(e.x - q.box.minX) <= 0.6 || Math.abs(e.x - q.box.maxX) <= 0.6) ||
      (e.x > q.box.minX - 0.4 && e.x < q.box.maxX + 0.4 && prims.filter(w => vertTouch(q, w)).length >= (q.box.w >= 1.5 ? 2 : 1)))));
  const lineHead = p => {
    // kısa dikey (≈1,2–1,7) çoğu zaman diyez/natürel sapıdır, onun çizgileri baş sayılmaz (tanıma kaydı 11.12)
    if (p.kind === 'vline' || accSlashes) return false;
    if (v.box.h < (beamed ? 1.3 : 1.9)) {
      // ileri geri çekilmiş tire, ucundan sap çıkıyorsa kısa sapta da baştır (Samsung kaydı 18.12: 1,8 aralık sap, başı
      // solda dibinde → koma bemolü sanılıyordu). Diyez/natürel çizgileri sapı keser, ucuna değmez.
      const d = v.box.h >= 1.5 && p.kind !== 'short' ? retracedDash(p.pts) : null;
      if (!(d && d.len >= 0.5 && d.len <= 1.2 && d.ends.some(e => vEnds.some(t => Math.hypot(e.x - t.x, e.y - t.y) <= 0.2)))) return false;
    }
    let a = p.pts[0], z = p.pts[p.pts.length - 1], kind = 'line';
    if (!(p.f.straight > 0.85 && p.f.L > (v.compact ? 0.55 : 0.9) && p.f.L <= 1.75)) {
      // üstünden geri dönülerek (ileri geri) çekilmiş tire de tek çizgi baştır (kullanıcı kaydı 13.12)
      const d = retracedDash(p.pts);
      if (!d || d.len < 0.5 || d.len > 1.75) return false;
      [a, z] = d.ends; kind = 'retraced';
    }
    const l = a.x <= z.x ? a : z, r = a.x <= z.x ? z : a;
    const ang = Math.atan2(l.y - r.y, r.x - l.x) * 180 / Math.PI; // + = sağa yükselen
    return ang >= -12 && ang <= 75 ? kind : false;
  };
  // sap çizginin ucuna yakın kesiyor (ortasından kesen çizgi arıza çizgisidir)
  const crossT = p => { const a = p.pts[0], z = p.pts[p.pts.length - 1]; return Math.abs(z.x - a.x) > 1e-6 ? (sx - a.x) / (z.x - a.x) : 0.5; };
  const endTouch = p => { const t = crossT(p); return t <= 0.3 || t >= 0.7; };
  const lineAt = (q, x) => { const a = q.pts[0], z = q.pts[q.pts.length - 1]; return Math.abs(z.x - a.x) > 1e-6 ? a.y + (z.y - a.y) * (x - a.x) / (z.x - a.x) : q.box.cy; };
  // sapı ortasından kesen başka bir düz çizgi varsa çizgiler arızanındır (koma diyezi, küçük mücenneb diyezi)
  const accSlashes = !beamed && prims.some(q => q !== v && q.f.straight > 0.85 && q.f.L >= 0.5 && q.f.L <= 2.2 && q.box.h < 1.4 &&
    q.box.minX < sx - 0.08 && q.box.maxX > sx + 0.08 && q.box.minY > v.box.minY - 0.3 && q.box.maxY < v.box.maxY + 0.3 && crossT(q) > 0.25 && crossT(q) < 0.75 &&
    // sapın ucundan geçen uzun çizgi kiriştir (sağdaki sap kirişe tam varmamış olabilir; tanıma kaydı 17.12)
    !(q.box.w >= 1.5 && vEnds.some(e => Math.abs(e.y - lineAt(q, sx)) <= 0.3)));
  const blob = p => {
    if (p === v || p.bowl || p.compactBeam || p.kind === 'accpart' || !['restbar', 'dot', 'curve', 'short', 'diag', 'hline'].includes(p.kind)) return false;
    const isLoop = loop(p), lh = lineHead(p);
    if (p.f.maxDim > (isLoop ? 1.9 : p.kind === 'restbar' ? 2.2 : 1.7) || p.box.h > (isLoop ? 1.6 : lh ? 1.35 : 1.1)) return false;
    if (p.f.straight > 0.85 && p.f.L > 0.9 && !lh) return false;
    // açık tek kavis değil; halka ise sap halkanın dibine kadar inmemeli (koma bemolünde sap halkanın dibinde biter)
    const bowlLike = isLoop && p.box.cx < sx && v.box.maxY > p.box.maxY - 0.2 * p.box.h;
    // koma bemolü halkası: sap halkanın dibine kadar iner (nota başında sap başın ortasına/üstüne değer)
    const reachesBottom = p.box.cx < sx && v.box.maxY > p.box.maxY - 0.2 * p.box.h;
    if (p.kind === 'curve' && !lh && !(p.box.h <= 0.55 || ratio(p) >= 1.1 || (isLoop && !bowlLike) || (quickLoop(p) && !reachesBottom && p.strokeIndex !== v.strokeIndex))) return false;
    // sapı kesen düz çizgi (sapın tepesinin üstünde/dibinin altında kalan tire sapı kesmez: tanıma kaydı 18.12)
    if (p.f.straight > 0.8 && p.box.minX < sx - 0.08 && p.box.maxX > sx + 0.08 && !(lh && endTouch(p)) &&
      !(lh && (p.box.maxY <= v.box.minY + 0.15 || p.box.minY >= v.box.maxY - 0.15))) return false;
    // sapla aynı hamledeki küçük kuyruk (ölçü çizgisinin ucu) baş değil
    if (p.strokeIndex === v.strokeIndex && !(p.kind === 'restbar' || ratio(p) >= 1.3 || isLoop)) return false;
    return true;
  };
  // iki sapın ucunu birleştiren yatay leke kiriştir (iPad örneği: sap başa değmeyince kiriş baş sanılıyordu)
  const bridges = p => p.box.w >= 1.2 && prims.some(q => q !== v && q !== p && (q.kind === 'vline' || q.kind === 'short') && q.box.h >= 1.0 &&
    Math.abs(q.box.cx - sx) > 0.6 && q.box.cx > p.box.minX - 0.15 && q.box.cx < p.box.maxX + 0.15 &&
    (Math.abs(q.box.minY - p.box.cy) <= 0.8 || Math.abs(q.box.maxY - p.box.cy) <= 0.8));
  // tek çizgi baş adayının öbür ucu başka bir sapın ucuna varıyorsa kiriş parçasıdır (iPad örneği: iki parçada çekilen kiriş)
  const otherStemEnd = p => p.f.straight > 0.85 && p.f.L > 0.9 && [p.pts[0], p.pts[p.pts.length - 1]].some(e => prims.some(q => q !== v && q !== p &&
    (q.kind === 'vline' || q.kind === 'short' || q.stem) && q.box.h >= 1.0 && Math.abs(q.box.cx - sx) > 0.6 &&
    [q.pts.reduce((m, k) => (k.y < m.y ? k : m)), q.pts.reduce((m, k) => (k.y > m.y ? k : m))].some(t => Math.hypot(e.x - t.x, e.y - t.y) <= 0.55)));
  // kirişin ucunu uzatan kısa çizgi (kirişle aynı hizada, ona bitişik) baş değil (tanıma kaydı 18.12)
  const beamPiece = p => p.f.straight > 0.85 && p.box.h < 0.5 && prims.some(q => q !== p && q !== v && q.f.straight > 0.85 && q.box.w >= 1.5 && q.box.h < 0.6 * q.box.w &&
    p.box.minX <= q.box.maxX + 0.4 && p.box.maxX >= q.box.minX - 0.4 && Math.abs(beamY(q, p.box.cx) - p.box.cy) <= 0.35);
  const low = prims.find(p => blob(p) && !bridges(p) && !otherStemEnd(p) && !beamPiece(p) && p.box.cy - v.box.maxY <= 1.0 && v.box.maxY - p.box.cy <= 0.6 &&
    p.box.cx < sx && p.box.minX < sx - 0.15 && p.box.maxX > sx - 0.9 && p.box.maxX < sx + (p.box.cx < sx - 0.1 ? 0.8 : 0.35));
  // sapın sağ üstünde (aşağı saplı nota) bemol halkasıyla karışma yok: açık halka da baş sayılır
  // yukarı çekilen sapın tepesinden devam eden kıvrım bayraktır (baş değil)
  const flagTail = p => p.fromStemEnd && p.strokeIndex === v.strokeIndex && v.pts[0].y > v.pts[v.pts.length - 1].y;
  const highBlob = p => !flagTail(p) && !bridges(p) && !otherStemEnd(p) && (blob(p) || (p !== v && p.kind === 'curve' && ratio(p) >= 0.85 && p.f.maxDim <= 2.5 && p.box.h <= 2.0 && p.box.h >= 0.5));
  // eğik aşağı sapta başa değen uç sapın tepesidir
  const vTop = v.pts.reduce((m, q) => (q.y < m.y ? q : m)), sxTop = v.box.w > 0.3 ? Math.max(sx, vTop.x) : sx;
  // sağa yatık aşağı sapta başa değen üst uç belirleyicidir (Samsung kaydı 18.12 (3): başı sapın sol üst ucunda, altıncı nota kayboluyordu)
  const sxh = v.box.w > 0.5 && vTop.x < sx ? vTop.x : sx;
  // (küçük yazılmış başla tam boy sapın tepesi arasında ~0,5 aralık boşluk kalabilir)
  // birden çok aday varsa en iri leke (başın üstüne kalem değdirme noktası değil)
  // kirişli kısa sapta da tire başın alt ucu sapın tepesinden ~0,5 aralık yukarıda kalabilir (tanıma kaydı 18.12: üçlemenin ortası arıza sanılıyordu)
  const high = !low && prims.filter(p => highBlob(p) && (Math.abs(p.box.cy - v.box.minY) <= 0.7 || ((v.box.h >= 2.2 || (beamed && lineHead(p))) && p.box.maxY > v.box.minY - (beamed && lineHead(p) ? 0.9 : 0.6) && p.box.maxY < v.box.minY + 0.3)) &&
    // (tire başın alt ucu sapın tepesine değip başı sapın tam üstünde kalabilir: Samsung kaydı 18.12 (2), arıza sanılıyordu)
    (p.box.cx > sxh || (p.box.cx > sxh - 0.15 && lineHead(p) && [p.pts[0], p.pts[p.pts.length - 1]].some(e => Math.hypot(e.x - vTop.x, e.y - vTop.y) <= 0.5))) &&
    p.box.maxX > sxh + 0.15 && p.box.minX < sxTop + (lineHead(p) ? 0.65 : 0.5) && p.box.minX > sxh - 0.35 && p.box.maxY < v.box.minY + (lineHead(p) ? 1.3 : 0.9))
    .sort((a, b) => b.f.maxDim - a.f.maxDim)[0];
  const b = low || high;
  if (!b) return;
  const gapHead = (high && v.box.h >= 1.9 && b.box.maxY < v.box.minY - 0.25 && b.box.w <= 0.6 && b.box.h >= 0.3) || // sapa değmeyen küçük baş: kendi yüksekliği
    (low && b.dash && b.box.minY > v.box.maxY + 0.4 && b.box.h >= 0.3); // (yukarı saplıda ileri geri çizik baş, sap ona inmemiş)
  // tek çizgi başın ortası sapın ucundan daha uzakta kalır (sap çizginin ucundan çıkar): ortası esas alınır
  // (kısa düz çizgi baş da: sapa değmeden ~1 aralık aşağıda kalabilir, tek çizgi boncuk örnekleri 13.12)
  // İleri geri karalanmış tire ise karalama gibi sapın ucuna yakın okunur (tanıma kaydı 14.12: ortasından okununca
  // bir perde pes çıkıyordu; kullanıcı başın üst ucunu perdeye koyuyor)
  const m = (high ? lineHead(b) : lineHead(b) === 'line') || (b.f.straight > 0.85 && b.f.L >= 0.5 && b.kind !== 'dot') ? 0.8 : 0.3;
  let cy = gapHead ? b.box.cy : Math.max(v.box.minY - m, Math.min(v.box.maxY + m, b.box.cy));
  // yukarı saplı notada tek çizgi baş, ortasından ~0,2 aralık yukarıda okunur: alt ucu aralığa, üst ucu sapa uzanır
  // (tek çizgi boncuk örnekleri 13.12: ortadan okununca %58, 0,2 yukarıdan %85 doğru perde)
  if (low && m > 0.3) cy -= 0.2;
  // sıkışık grupta baş kutusu küçük: yandaki sapa taşıp onun başı sanılmasın
  const hw = v.compact ? 0.7 : 1.2;
  const minX = low ? sx - hw + 0.05 : sx - 0.05;
  // dolu mu: nokta/çentik ya da karalanmış leke dolu; tek turluk halka boş
  const fillR = b.f.maxDim <= 0.8 ? fillSmall() : fillLarge(); // küçük başta daha az karalama yeter (bkz. classifyPart)
  // ileri geri çekilmiş tire doludur (tanıma kaydı 14.12: ek çizgili başta ikilik sanılıyordu)
  b.filled = b.kind === 'dot' || (ratio(b) >= fillR && !cleanRing(b.pts, b.f.maxDim, ratio(b))) || scribbled(b.pts, ratio(b)) || !!retracedDash(b.pts) || shakyDash(b) || (!loop(b) && !(high && b.kind === 'curve' && ratio(b) < fillR));
  b.lineKind = b.kind; b.pbox = b.box; // ilk biçim ve kutu (ek çizgi denetimi için)
  b.kind = 'head'; b.promoted = true; b.promotedFor = v;
  b.box = bbox([{ x: minX, y: cy - 0.42 }, { x: minX + hw, y: cy + 0.42 }]);
}

// Elips gibi dolaşan ama 'baş' sayılmamış çizim (açık uçlu, taşmalı ya da iki-üç yaydan): mürekkep elipsin her yönünü dolaşıyorsa baştır.
/** Mürekkebin elipsi ne kadar dolaştığı: { bins: 8 yönden kaçında mürekkep var, ring: elips halkasındaki nokta oranı } */
function ellipseCoverage(pts) {
  const b = bbox(pts), rx = b.w / 2 || 1, ry = b.h / 2 || 1, bins = new Set();
  let onRing = 0;
  for (const p of pts) {
    const dx = (p.x - b.cx) / rx, dy = (p.y - b.cy) / ry, r = Math.hypot(dx, dy);
    if (r > 0.6 && r < 1.35) onRing++;
    bins.add(Math.floor(((Math.atan2(dy, dx) + Math.PI) / (2 * Math.PI)) * 8) % 8);
  }
  return { bins: bins.size, ring: onRing / Math.max(1, pts.length) };
}

function compositeHead(prims, strokes) {
  if (strokes.length > 3 || prims.some(p => p.kind === 'head' || p.kind === 'vline' || p.kind === 'accpart' || p.kind === 'dot')) return;
  const pts = strokes.flatMap(s => resample(s, 0.08));
  const b = bbox(pts);
  if (b.w > 2.2 || b.h > 1.8 || Math.min(b.w, b.h) < 0.45 || b.w / b.h < 0.6 || b.w / b.h > 2.6) return;
  const cov = ellipseCoverage(pts);
  if (cov.bins < 8 || cov.ring < 0.75) return;
  const L = strokes.reduce((a, s) => a + len(s), 0), perim = Math.PI * (b.w + b.h) / 2;
  const f = strokeFeatures(pts);
  for (const p of prims) p.kind = 'merged';
  prims.push({ pts, strokeIndex: 0, box: b, f, kind: 'head', filled: L >= 1.55 * perim });
}

// ---------- arıza sınıflandırma: yapı + şekil ----------
// Yapısal kurallar (Bravura/SMuFL AEU gliflerine göre):
//  halkalı: halka sapın solunda → koma bemolü (b1); sağında → sapı kesen yatay sayısı 0/1/2 → ♭ / bakiye (b4) / büyük mücenneb (b8)
//  halkasız: 1 dikey + 2 yatay → koma diyezi (d1); 1 dikey + 3 yatay → küçük mücenneb diyezi (d5)
//            2 dikey + 2 yatay → ♯ (ya da natürel); 2 dikey + 3 yatay → büyük mücenneb diyezi (d8)
/** Tek hamle bemol biçimi: üstten başlayan dar sap, altta yana açılıp sapa dönen halka. 'flat' (halka sağda), 'b1' (solda) ya da null */
/**
 * Küçük yazılmış tek hamle bemol / koma bemolü, sap baştan sona (yatık da olabilir) çizilip halka sapın dibinden
 * yana açılır, sapı keserek öbür yana kısa bir kuyrukla biter (veri toplama K-RWM8 13.12: "d" biçimli koma bemolü
 * birlik, natürel ya da dörtlük sus sanılıyordu). Sap çizgisi ilk inişten (baştan en alt noktaya) ölçülür.
 */
function stemFirstFlat(stroke) {
  const pts = resample(stroke, 0.06);
  if (pts.length < 12) return null;
  const b = bbox(pts);
  if (b.h < 1.3 || b.w > 1.0 * b.h || b.w < 0.4) return null;
  if (pts[0].y > b.minY + 0.2 * b.h) return null;
  let i = 0;
  for (let k = 1; k < pts.length; k++) { if (pts[k].y > pts[i].y) i = k; else if (pts[k].y < pts[i].y - 0.15) break; }
  if (pts[i].y < b.minY + 0.8 * b.h) return null; // sap dibe iner
  const a = pts[0], z = pts[i];
  const stemX = y => a.x + (z.x - a.x) * (y - a.y) / Math.max(0.01, z.y - a.y);
  if (Math.abs(z.x - a.x) > 0.6 * (z.y - a.y)) return null;
  // sap düz iner: inişin orta bölümü uçları birleştiren doğrudan az sapar (boş başın / birliğin kenarı kıvrıktır)
  {
    const d = pts.slice(Math.round(i * 0.15), Math.max(Math.round(i * 0.85), Math.round(i * 0.15) + 1));
    const dev = Math.max(0, ...d.map(q => Math.abs(q.x - stemX(q.y))));
    if (dev > 0.2) return null;
  }
  const rest = pts.slice(i);
  if (rest.length < 10) return null;
  const rb = bbox(rest);
  if (rb.minY > b.minY + 0.7 * b.h || rb.minY < b.minY + 0.1 * b.h) return null; // halka alt yarıda kalır
  const body = rest.slice(0, Math.max(3, Math.round(rest.length * 0.75)));
  let lExt = 0, rExt = 0;
  for (const q of body) { const d = q.x - stemX(q.y); lExt = Math.max(lExt, -d); rExt = Math.max(rExt, d); }
  const end = pts[pts.length - 1], ed = end.x - stemX(end.y);
  if (end.y < b.minY + 0.25 * b.h || end.y > b.maxY - 0.1 * b.h) return null;
  if (Math.max(lExt, rExt) > 0.95) return null;
  if (lExt >= 0.25 && lExt > 1.5 * rExt && ed >= -0.45 && ed <= 0.8) return 'b1';
  if (rExt >= 0.25 && rExt > 1.5 * lExt && ed <= 0.45 && ed >= -0.8) return 'flat';
  return null;
}

function singleStrokeFlat(stroke, topFrac = 0.4) {
  const pts = resample(stroke, 0.06);
  if (pts.length < 8) return null;
  const b = bbox(pts);
  if (b.h < 1.3 || b.w > 1.0 * b.h) return null;
  if (pts[0].y > b.minY + 0.3 * b.h) return null; // sap tepeden başlar
  const top = pts.filter(q => q.y < b.minY + topFrac * b.h), low = pts.filter(q => q.y > b.minY + 0.55 * b.h);
  if (top.length < 3 || low.length < 5) return null;
  const tb = bbox(top);
  if (tb.w > Math.max(0.4, 0.25 * b.h)) return null; // üst bölüm dar (yalnız sap)
  const xs = top.map(q => q.x).sort((a, c) => a - c), sx = xs[xs.length >> 1];
  const lb = bbox(low), left = sx - lb.minX, right = lb.maxX - sx;
  const end = pts[pts.length - 1];
  if (Math.abs(end.x - sx) > 0.45 || end.y < b.minY + 0.35 * b.h) return null; // halka sapa geri döner
  // boydan boya zikzak (tek hamle dörtlük sus) bemol değildir: bemolde sağa-sola dönüşler yalnız alttaki halkadadır
  // (HOMUS ölçümü 19.12: yukarıdan inen zikzak sus koma bemolü sanılıyordu)
  { const z = zigzagTurns(resample(stroke, 0.1), 0.15); if (z.n >= 3 && z.span >= 0.3 * b.h && z.ys.some(y => y < b.minY + 0.4 * b.h)) return null; }
  if (left > 0.3 && left > 2 * Math.max(0.05, right)) return 'b1';
  if (right > 0.3 && right > 2 * Math.max(0.05, left)) return 'flat';
  return null;
}

/**
 * Tek hamle natürel: hamle tepeden (sol sap) başlar, aşağı iner; ortada kutunun çizgileri (yatay gidip gelme);
 * en sonda sağ sap aşağı iner ve dipte biter. Sol sap yukarıda, sağ sap aşağıda; sağ sap solun sağında.
 */
function singleStrokeNatural(stroke) {
  const pts = resample(stroke, 0.08);
  if (pts.length < 20) return false;
  const b = bbox(pts);
  if (b.h < 1.8 || b.w > 0.7 * b.h || b.w < 0.35) return false;
  const first = pts[0], last = pts[pts.length - 1];
  if (last.y < b.maxY - 0.2 * b.h) return false;
  // baştan: aşağı inen ilk bölüm (sol sap)
  // (kalem değerken ufak geri kıpırdamalar yok sayılır: 0,25 aralıktan az geri dönüş bölümü bitirmez)
  // hamle başında yukarı küçük bir giriş kancası olabilir: sol sap, ilk bölümün en tepe noktasından başlar
  let s0 = 0;
  for (let k = 1; k < Math.max(2, pts.length * 0.15); k++) if (pts[k].y < pts[s0].y) s0 = k;
  let i = s0;
  for (let k = s0 + 1; k < pts.length; k++) { if (pts[k].y > pts[i].y) i = k; else if (pts[k].y < pts[i].y - 0.25) break; }
  const L = pts.slice(s0, i + 1), Lb = bbox(L);
  // sondan: aşağı inen son bölüm (sağ sap)
  let j = pts.length - 1;
  for (let k = pts.length - 2; k >= 0; k--) { if (pts[k].y < pts[j].y) j = k; else if (pts[k].y > pts[j].y + 0.25) break; }
  const R = pts.slice(j), Rb = bbox(R);
  if (L[0].y > b.minY + 0.2 * b.h) return false; // sol sap tepeden başlar
  if (Lb.h < 0.3 * b.h || Rb.h < 0.3 * b.h || j <= i) return false;
  // sağ sap sol sabın sağında (orta bölgede karşılaştır), sol sap yukarıda başlar, sağ sap aşağıda biter
  const lowL = L[L.length - 1], topR = R[0];
  if (topR.x - lowL.x < 0.25) return false;
  if (!(Lb.minY < Rb.minY - 0.3 && Rb.maxY > Lb.maxY + 0.3)) return false;
  // ortada kutu: yatayda en az iki kez sola-sağa gidip gelme ve kutunun genişliği kadar yol
  const mid = pts.slice(i, j + 1);
  if (mid.length < 4) return false;
  let hx = 0; for (let k = 1; k < mid.length; k++) hx += Math.abs(mid[k].x - mid[k - 1].x);
  return hx >= 1.8 * Math.max(0.3, topR.x - lowL.x) && reversals(mid, 'x', 0.15) >= 2;
}

/** Sap çizgisinin verilen yükseklikteki x'i (eğik saplar için) */
function xAtY(st, y) {
  const pts = st.pts || [];
  if (!pts.length) return st.box.cx;
  let best = pts[0];
  for (const p of pts) if (Math.abs(p.y - y) < Math.abs(best.y - y)) best = p;
  return y < st.box.minY || y > st.box.maxY ? st.box.cx : best.x;
}

function structuralAccidental(prims) {
  const bowl = prims.find(p => p.bowl);
  // dalgalı çizilmiş sap da sap sayılır (uzun, dar kıvrım)
  // küçük yazılmış işarette (ör. donanım, ~1,4 aralık) saplar 'short' kalır: ölçü en uzun dikey parçadır
  const tallest = Math.max(0, ...prims.filter(p => p.kind === 'vline' || (p.kind === 'short' && p.box.h >= 0.6 && p.box.h > 2 * p.box.w)).map(p => p.box.h));
  const stems = prims.filter(p => p.stem || p.kind === 'vline' || (p.kind === 'short' && p.box.h >= Math.min(0.9, Math.max(0.6, 0.6 * tallest))) ||
    (p.kind === 'curve' && tallest > 0 && p.box.h >= Math.max(Math.min(1.4, 0.9 * tallest), 0.6 * tallest) && p.box.w <= 0.4 * p.box.h));
  // diyez/bemol çizgisi: sapı (sapların birini) kesmek ZORUNDA; kesmeyen kıvrım çizgi sayılmaz
  // eğik sapta kesişme, sapın o yükseklikteki x'ine göre (sus kancaları eğik sapa soldan değer, kesmez)
  const crosses = b => stems.some(st => { const sx = xAtY(st, b.box.cy); return b.box.minX < sx - 0.08 && b.box.maxX > sx + 0.08 &&
    b.box.cy > st.box.minY - 0.3 && b.box.cy < st.box.maxY + 0.3; });
  const barLike = p => !p.stem && !p.bowl && p.kind !== 'accpart' && ['hline', 'diag', 'short', 'curve', 'restbar'].includes(p.kind) &&
    p.box.w >= 0.35 && p.box.h < Math.max(0.9, p.box.w * 1.2) && !stems.includes(p);
  let bars = prims.filter(p => barLike(p) && crosses(p));
  // tek hamlede "Z" gibi çizilen iki çizgi: aradaki dik dönüş kolu çizgi sayılmaz
  if (bars.length === 3) {
    const sorted = bars.slice().sort((a, b) => a.box.cy - b.box.cy), mid = sorted[1];
    const slope = b => b.box.h / Math.max(0.05, b.box.w);
    if (mid.strokeIndex === sorted[0].strokeIndex && mid.strokeIndex === sorted[2].strokeIndex &&
      slope(mid) > 1.6 * Math.max(slope(sorted[0]), slope(sorted[2])) && slope(mid) > 0.45) bars = [sorted[0], sorted[2]];
  }
  const stray = prims.filter(p => barLike(p) && !crosses(p) && p.f.maxDim > 0.45);
  if (globalThis.__dbgS) console.log('  S stems', stems.map(x => x.kind + '[' + [x.box.minX, x.box.maxX, x.box.minY, x.box.maxY].map(v => v.toFixed(2)) + ']').join(' '), '| bars', bars.map(x => x.kind + '[' + [x.box.minX, x.box.maxX, x.box.minY, x.box.maxY].map(v => v.toFixed(2)) + ']').join(' '), '| stray', stray.map(x => x.kind + '[' + [x.box.minX, x.box.maxX, x.box.minY, x.box.maxY].map(v => v.toFixed(2)) + ']').join(' '), '| all', prims.map(p => p.kind).join(','));
  if (!bowl && stray.length) return null; // yapı belirsiz → şablonlara bırak
  if (bowl) {
    if (bowl.bowl === 'left') return 'b1';
    const stem = stems[0];
    // bemol çizgileri el yazısında dik çekilebilir (~55°'ye kadar): halkalı işarette sapı kesen her kısa çizgi sayılır
    const steep = prims.filter(p => !p.stem && !p.bowl && p.kind !== 'accpart' && ['hline', 'diag', 'short', 'curve'].includes(p.kind) &&
      p.box.w >= 0.35 && p.box.h < p.box.w * 1.9 && !bars.includes(p) && stem &&
      p.box.minX < xAtY(stem, p.box.cy) - 0.08 && p.box.maxX > xAtY(stem, p.box.cy) + 0.08);
    bars = bars.concat(steep);
    const crossing = stem ? bars.filter(b => b.box.minX < stem.box.cx + 0.15 && b.box.maxX > stem.box.cx - 0.15 && b.box.cy < bowl.box.minY + 0.2).length : 0;
    return crossing === 0 ? 'flat' : crossing === 1 ? 'b4' : 'b8';
  }
  if (stems.length === 1 && (bars.length === 2 || bars.length === 3)) {
    // tek saplı diyezlerde çizgiler sapı ortadan keser: sap en üst çizginin üstüne ve en alt çizginin altına uzanır,
    // her çizgi sapın iki yanına taşar. (Tek hamlede eğik yazılmış natürelin "L" ve "7" parçaları bunu sağlamaz.)
    const st = stems[0], sx = st.box.cx;
    const through = bars.every(b => { const x = xAtY(st, b.box.cy); return b.box.minX < x - 0.12 && b.box.maxX > x + 0.12; });
    const top = Math.min(...bars.map(b => b.box.minY)), bot = Math.max(...bars.map(b => b.box.maxY));
    const m = Math.min(0.25, 0.08 * st.box.h + 0.03); // küçük yazılmış işarette pay da küçük
    if (!through) return null;
    // üç çizgide yapı yeterince belirgin: üst/alt çizgi sapın ucuna değebilir (sap çizgilerin dışına taşmayabilir)
    // iki çizgide: sap en az bir uçta çizgilerin dışına taşmalı, öbür uçta en alt/üst çizgiye kadar inmeli
    const outTop = st.box.minY <= top - m, outBot = st.box.maxY >= bot + m;
    if (bars.length === 3 ? (st.box.minY > top + 0.3 || st.box.maxY < bot - 0.3)
      : !((outTop && st.box.maxY >= bot - 0.3) || (outBot && st.box.minY <= top + 0.3))) return null;
    return bars.length === 2 ? 'd1' : 'd5';
  }
  if (stems.length === 2 && bars.length === 3) return 'd8';
  if (stems.length === 2 && bars.length === 2) {
    const [l, r] = stems.slice().sort((a, b) => a.box.cx - b.box.cx);
    // natürelde sağ sap aşağı kaymıştır (sol sap yukarıda başlar, sağ sap aşağıda biter)
    const off = Math.max(0.35, 0.18 * (l.box.h + r.box.h) / 2);
    const natural = r.box.minY - l.box.minY > off && r.box.maxY - l.box.maxY > off;
    return natural ? 'natural' : 'sharp';
  }
  return null;
}

/** Arıza tanı: yapı kuralları + $P şablonları. Kullanıcının öğrettiği çok iyi eşleşme her zaman önceliklidir. */
function classifyAccidental(strokeList, prims, ctx) {
  const allowed = accClasses(ctx);
  if (ctx._forceAcc && allowed.includes(ctx._forceAcc)) { const f = ctx._forceAcc; ctx._forceAcc = null; return { name: f, score: PD_THRESHOLD * 0.5, structural: true }; }
  const res = ctx.pd.recognize(strokeList, allowed);
  const custom = res && ctx.pd.templates.some(t => t.custom && t.name === res.name) && res.score < PD_THRESHOLD * 0.6;
  const taught = res && ctx.pd.templates.some(t => t.taught && t.name === res.name) && res.score < PD_THRESHOLD * 0.6;
  if (taught) return { name: res.name, score: res.score, taught: true };
  if (allowed.includes('natural') && hookNatural(strokeList)) return { name: 'natural', score: PD_THRESHOLD * 0.5, structural: true };
  // Öğret ile açıkça tanıtılan yazım her zaman önce gelir (yukarıda). Kütüphane/kendini tanıt örneklerinden
  // otomatik öğrenilen şablonlar ise yapı kuralını ezmez: yapı çizgi/halka SAYISINA bakar, şablon eşleşmesi (şekil
  // benzerliği) sayıyı ayırt edemez; benzer diyezlerin (♯, koma, küçük/büyük mücenneb) şablonları birbirini ezmesin. Yapının kesin olduğu
  // durumda yapı kazanır; yalnız iki saplı ♯/natürel ayrımında (sapların kayması belirsiz) kişisel şablon karar verir.
  const st0 = structuralAccidental(prims);
  if (st0 && allowed.includes(st0) && (!['sharp', 'natural'].includes(st0) || !(custom && ['sharp', 'natural'].includes(res.name))))
    return { name: st0, score: Math.min(res ? res.score : PD_THRESHOLD, PD_THRESHOLD * 0.9), structural: true };
  if (custom) return { name: res.name, score: res.score };
  let st = st0;
  // küçük yazılmış arıza (ör. 2 aralık boyunda tek hamle ♭): sap 1,8 aralıktan kısa olduğu için ayrılmamış olabilir;
  // çizgileri işaretin kendi boyuna göre yeniden parçala
  if (!st) {
    const b = bbox(strokeList.flat());
    const run = Math.max(0.9, Math.min(1.8, 0.45 * b.h));
    if (run < 1.8) {
      const fine = strokeList.flatMap((s, i) => decompose(s, i, 0, run));
      markFlatBowls(fine, ctx.system === 'aeu');
      st = structuralAccidental(fine);
    }
  }
  if (st && allowed.includes(st)) return { name: st, score: Math.min(res ? res.score : PD_THRESHOLD, PD_THRESHOLD * 0.9), structural: true };
  // Batı sisteminde AEU'ya özgü bir arıza çizildi: düz ♭/♯ sanmak yerine kullanıcıyı uyar
  if (st && !allowed.includes(st)) { ctx.aeuHint = st; return null; }
  if (strokeList.length === 1) {
    const side = singleStrokeFlat(strokeList[0]);
    if (side && allowed.includes(side)) return { name: side, score: Math.min(res ? res.score : PD_THRESHOLD, PD_THRESHOLD * 0.9), structural: true };
  }
  // natürel: sol sap yukarıda, sağ sap aşağıda → mürekkep sol-üst ve sağ-alt köşede var, sağ-üst ve sol-alt köşede yok
  if (res && res.name !== 'natural' && allowed.includes('natural') && strokeList.length <= 3) {
    const c = cornerInk(strokeList);
    if (c.TL && c.BR && !c.TR && !c.BL) { const n = ctx.pd.recognize(strokeList, ['natural']); if (n && n.score < PD_THRESHOLD * 1.3) return { name: 'natural', score: n.score }; }
  }
  if (res && res.score < PD_THRESHOLD) return { name: res.name, score: res.score };
  return null;
}

/** Üç hamlede küçük natürel: sol dikey, ortadan sağa gidip aşağı inen "⌐|" kanca, altta yatay çizgi.
 *  ♭ kapalı karnından ayrımı: yatay sol dikeyin soluna taşar ya da sağ dikey yatayın belirgin altına iner. */
function hookNatural(strokeList) {
  if (strokeList.length < 3 || strokeList.length > 4) return false;
  let info = strokeList.map(st => { const b = bbox(st); return { st, b, dx: st[st.length - 1].x - st[0].x, dy: st[st.length - 1].y - st[0].y }; });
  const isV = o => Math.abs(o.dy) >= 0.6 && Math.abs(o.dy) > 2 * Math.abs(o.dx);
  // sol dikey iki kez çizilmiş olabilir (üstünden geçme): kısa olanı at
  if (info.length === 4) {
    const vs = info.filter(isV);
    if (vs.length !== 2 || Math.abs(vs[0].b.cx - vs[1].b.cx) > 0.2) return false;
    info = info.filter(o => o !== (vs[0].b.h < vs[1].b.h ? vs[0] : vs[1]));
  }
  const V = info.find(isV);
  const H = info.find(o => o !== V && o.b.w >= 0.6 && o.b.h <= 0.4 * o.b.w);
  const K = info.find(o => o !== V && o !== H);
  if (!V || !H || !K) return false;
  // kanca: önce sağa (en az 0,35), sonra aşağı (en az 0,4)
  const k = K.st, i = k.reduce((m, q, j) => (q.x > k[m].x ? j : m), 0);
  if (k[i].x - k[0].x < 0.35 || Math.abs(k[i].y - k[0].y) > 0.3 || bbox(k.slice(i)).maxY - k[i].y < 0.4) return false;
  const hy = H.b.minY + H.b.h / 2, vx = (V.b.minX + V.b.maxX) / 2;
  return V.b.minY < K.b.minY - 0.2 && Math.abs(k[0].x - vx) < 0.35 && K.b.maxY - hy > 0.1 &&
    (H.b.minX < V.b.minX - 0.05 || (H.b.minX < vx - 0.1 && K.b.maxY - hy > 0.3)) &&
    hy > K.b.minY + 0.25 && V.b.maxY > hy - 0.3;
}

/** Sınır kutusunun dört köşesindeki (üst/alt %22, sol/sağ %30) mürekkep */
function cornerInk(strokeList) {
  const pts = strokeList.flatMap(st => resample(st, 0.06)), b = bbox(pts);
  const has = (fx, fy) => pts.filter(q => fx(q.x) && fy(q.y)).length >= 2;
  const L = x => x < b.minX + 0.3 * b.w, R = x => x > b.maxX - 0.3 * b.w;
  const T = y => y < b.minY + 0.22 * b.h, B = y => y > b.maxY - 0.22 * b.h;
  return { TL: has(L, T), TR: has(R, T), BL: has(L, B), BR: has(R, B) };
}

// ---------- arıza yükseltme ----------
// Elle yazımda bakiye bemolü önce düz bemol yazılıp sonra sapına çizgi çekilerek yazılır.
// ctx.accMarks: sayfadaki arızalar [{target, acc, left, y}] (left = glifin sol kenarı, y = perde çizgisi)
const UPGRADE = { flat: 'b4', b4: 'b8', sharp: 'd8', d1: 'd5' };
/** loose: donanım alanı. Orada başka bir şey yazılmaz; küçük yakınlaştırmada (porte aralığı az piksel) aynı el hareketi
 *  aralık cinsinden uzun bir çizgi olur, bu yüzden uzun ve biraz eğik çizgi de kabul edilir. Çizgi birden çok
 *  arızanın sapını kesiyorsa yüksekliği belirler (si ♭ ile mi ♭ yan yana). */
export function recognizeAccUpgrade(strokes, gbox, ctx, loose = false) {
  if (ctx.system !== 'aeu' || !ctx.accMarks || !ctx.accMarks.length || strokes.length !== 1) return null;
  if (gbox.w < 0.3 || gbox.h > gbox.w * 1.1) return null;
  if (loose ? gbox.w > 3.6 || gbox.h > Math.max(0.9, 0.4 * gbox.w) : gbox.h > 0.9 || gbox.w > 1.9) return null;
  let best = null, bd = Infinity;
  for (const m of ctx.accMarks) {
    const next = UPGRADE[m.acc];
    if (!next) continue;
    let ok, d;
    if (m.acc === 'd1') {
      // koma diyezine üçüncü çizgi: tek sap glifin ortasında
      const cx = m.left + 0.46;
      ok = gbox.minX < cx + 0.1 && gbox.maxX > cx - 0.1 && gbox.cy > m.y - 1.6 && gbox.cy < m.y + 1.6;
      d = Math.abs(gbox.cx - cx) + 0.3 * Math.abs(gbox.cy - m.y);
    } else if (m.acc === 'sharp') {
      // üçüncü çizgi iki sapı da kesmeli
      ok = gbox.minX < m.left + 0.4 && gbox.maxX > m.left + 0.6 && gbox.cy > m.y - 1.6 && gbox.cy < m.y + 1.6;
      d = Math.abs(gbox.cx - (m.left + 0.5)) + 0.3 * Math.abs(gbox.cy - m.y);
    } else {
      // bemol ailesi: sap glifin sol kenarında; çizgi sapın üst bölümünü (halkanın üstünü) kesmeli
      ok = gbox.minX < m.left + 0.4 && gbox.maxX > m.left - 0.05 && gbox.cy > m.y - 2.6 && gbox.cy < m.y - 0.2;
      d = loose ? Math.abs(gbox.cy - (m.y - 1.2)) + 0.3 * Math.abs(gbox.cx - (m.left + 0.15))
        : Math.abs(gbox.cx - (m.left + 0.15)) + 0.3 * Math.abs(gbox.cy - (m.y - 1.2));
    }
    if (ok && d < bd) { bd = d; best = { m, next }; }
  }
  if (!best) return null;
  return { ops: [{ op: 'upgradeAcc', target: best.m.target, acc: best.next }], label: accLabel(best.next, 'aeu') };
}

// ---------- dönüş işaretleri ----------
// Senyö (𝄋) ve coda (𝄌) portenin üstüne, yazıldığı notanın hizasına; D.C. ve Fin/Son portenin altına, ölçü sonuna yazılır.
const NAV_NAMES = { segno: 'Senyö', coda: 'Coda', navDC: 'D.C.', navFin: 'Fin', navSon: 'Son' };
function recognizeNav(strokes, gbox, ctx) {
  const above = gbox.maxY < -0.3;
  if (above) {
    if (gbox.h < 0.9 || gbox.h > 4.2 || gbox.w < 0.5 || gbox.w > 3.2 || strokes.length > 6) return null;
    const res = ctx.pd.recognize(strokes, [...NAV_ABOVE, ...ORN_CLASSES, ...DIGIT_CLASSES.slice(0, 3)]);
    if (!res || !NAV_ABOVE.includes(res.name) || res.score > PD_THRESHOLD * 0.95) return null;
    // senyö de coda da en az iki hamledir (S + eğik çizgi; halka + artı)
    if (strokes.length < 2) return null;
    if (res.name === 'coda') {
      // halkanın dışına taşan dikey ve yatay çizgi
      // (dik ya da yatık düz çizgi: geniş kıvrımlı "2" coda sanılmasın; Samsung kaydı 11.12)
      const lines = strokes.map(st => bbox(st)).filter(b => (b.h >= 0.75 * gbox.h && b.w <= 0.4 * b.h) || (b.w >= 0.75 * gbox.w && b.h <= 0.4 * b.w));
      if (!lines.length) return null;
    }
    const near = (ctx.notes || []).slice().sort((a, b) => Math.abs(a.x - gbox.cx) - Math.abs(b.x - gbox.cx))[0];
    const x = near && Math.abs(near.x - gbox.cx) < 1.5 ? near.x : gbox.cx;
    return { ops: [{ op: 'addSymbol', symbol: { type: 'nav', kind: res.name, x } }], label: NAV_NAMES[res.name] };
  }
  // portenin altında yazı: D.C., Fin, Son (alçak nota değil: geniş, kısa)
  if (gbox.w < 1.0 || gbox.h < 0.4 || gbox.h > 2.6 || gbox.w > 6 || gbox.w < 0.8 * gbox.h) return null;
  // Yapı: D.C.'nin iki noktası yazının alt kısmında; Fin'in i noktası üstte ve Fin çok hamlelidir (F, ı, nokta, n),
  // Son ise 3-4 hamle. Nokta bulutu eşleşmesi hamle sayısını ve noktaların yerini ayırt edemez.
  const dotYs = strokes.map(st => bbox(st)).filter(b => b.w < 0.35 && b.h < 0.35).map(b => (b.cy - gbox.minY) / gbox.h);
  const low = dotYs.filter(y => y >= 0.65).length, high = dotYs.filter(y => y < 0.35).length;
  const isDC = low >= 2 && low > high;
  const classes = isDC ? ['navDC'] : strokes.length < 5 ? NAV_BELOW : high ? ['navFin'] : ['navFin', 'navDC'];
  const res = ctx.pd.recognize(strokes, [...classes, 'n3']);
  if (!res || !NAV_BELOW.includes(res.name) || res.score > PD_THRESHOLD * (isDC ? 1.15 : 0.95)) return null;
  // ölçü sonuna: yazının sağ ucuna en yakın ölçü çizgisi
  const bar = (ctx.bars || []).slice().sort((a, b) => Math.abs(a - gbox.maxX) - Math.abs(b - gbox.maxX))[0];
  const x = bar != null && Math.abs(bar - gbox.maxX) < 3 ? bar - 0.3 : gbox.maxX;
  const symbol = res.name === 'navDC' ? { type: 'nav', kind: 'dc', x } : { type: 'nav', kind: 'fine', text: res.name === 'navFin' ? 'Fin' : 'Son', x };
  return { ops: [{ op: 'addSymbol', symbol }], label: NAV_NAMES[res.name] };
}

/** n'leme rakamı: rakamın ortasına en yakın ardışık n nota (rakam grubun ortasında) */
function tupletFromDigit(digitStrokes, n, ctx) {
  const notes = (ctx.notes || []).slice().sort((a, b) => a.x - b.x);
  if (notes.length < n) return null;
  const db = bbox(digitStrokes.flat());
  let k = -1, bd = Infinity;
  notes.forEach((nt, i) => { const d = Math.abs(nt.x - db.cx); if (d < bd) { bd = d; k = i; } });
  if (bd > 3.5) return null;
  // ortası rakama en yakın n notalık pencere
  let s0 = 0, sd = Infinity;
  for (let i = 0; i + n <= notes.length; i++) { const d = Math.abs((notes[i].x + notes[i + n - 1].x) / 2 - db.cx); if (d < sd - 1e-9) { sd = d; s0 = i; } }
  const ids = notes.slice(s0, s0 + n).map(nt => nt.id);
  return { ops: [{ op: 'tuplet', ids, n }], label: n === 3 ? 'Üçleme' : `${n}'${[6, 9].includes(n) ? 'lama' : 'leme'}` };
}

// ---------- porte üstü / altı işaretler ----------
function recognizeAboveBelow(strokes, gbox, ctx) {
  if (ledgerHeadOnly(strokes)) return null;
  const prims = strokes.flatMap((s, i) => decompose(s, i));
  if (prims.some(p => p.kind === 'head')) return null; // yüksek/alçak nota olabilir
  const above = gbox.maxY < -0.3;
  // uzun yatay (ya da kancalı) çizgiler parantez, kalanlar rakam
  const isBracket = s => { const b = bbox(s); return b.w >= 1.4 && b.h <= Math.max(1.6, b.w * 0.5); };
  const bracket = strokes.filter(isBracket);
  // rakamın ardındaki nokta ("1.") rakam değildir
  const digitStrokes = strokes.filter(s => !isBracket(s)).filter((s, _, all) => { const b = bbox(s); return all.length === 1 || Math.max(b.w, b.h) >= 0.3; });
  const bb = bracket.length ? bbox(bracket.flat()) : null;
  const orn = recognizeOrnament(strokes, gbox, ctx);
  if (orn) return orn;
  let n = null;
  if (digitStrokes.length) {
    n = recognizeDigitParts(digitStrokes, ctx);
    if (!(n >= 1 && n <= 9)) return null;
  }
  // ölçünün ortasında, üç notanın üstüne yazılmış "2"ye benzeyen "3" üçlemedir: 1./2. son ölçü başında olur
  // (tanıma kaydı 17.12: üçleme rakamı "2. son" sanılmıştı)
  if (above && n === 2 && tripletDigit(digitStrokes, ctx)) n = 3;
  if (n >= 3) return tupletFromDigit(digitStrokes, n, ctx);
  if (above && (n === 1 || n === 2)) {
    const x = bb ? bb.minX : bbox(digitStrokes.flat()).minX - 0.4;
    return { ops: [{ op: 'addSymbol', symbol: { type: 'volta', x, endX: bb ? bb.maxX : null, n } }], label: `${n}. son` };
  }
  if (above && !n && bb) {
    // sonradan çizilen parantez: yakındaki 1./2. sona uzunluk ver
    const v = (ctx.voltas || []).find(v => Math.abs(v.x - bb.minX) < 2.5);
    if (v) return { ops: [{ op: 'modify', id: v.id, changes: { endX: bb.maxX } }], label: `${v.n}. son` };
  }
  return null;
}

/** "2" okunan rakam aslında üçleme "3"ü mü: şablona uzaklığı "2"ninkine yakın, altında en az üç nota var, ölçü başında değil */
function tripletDigit(digitStrokes, ctx) {
  const db = bbox(digitStrokes.flat());
  // rakam ardışık üç notanın ortasında ya da üç notanın içinde (aralıklı yazılmış üçlemede kenar nota 3'ten uzak kalabilir)
  const xs = (ctx.notes || []).map(nt => nt.x).sort((a, b) => a - b);
  let ok = xs.filter(x => Math.abs(x - db.cx) < 3.0).length >= 3;
  for (let i = 0; !ok && i + 2 < xs.length; i++) if (xs[i + 2] - xs[i] < 9 && Math.abs((xs[i] + xs[i + 2]) / 2 - db.cx) < 1.2) ok = true;
  if (!ok) return false;
  if ((ctx.bars || []).some(b => b <= db.minX + 0.5 && db.minX - b < 2.5)) return false;
  const res = ctx.pd && ctx.pd.recognize(digitStrokes, ['n2', 'n3']);
  return !!res && res.perClass && res.perClass.n3 <= 1.15 * res.perClass.n2;
}

// ---------- n'leme rakamı (baş tarafı) ----------
/** Rakam (3–9) ardışık n notanın ortasına, başlarının sapsız tarafına (sap aşağıysa üstüne, yukarıysa altına)
 *  yazılır. Başlara değmez, onlardan en çok ~3 aralık uzaktadır. Uzun yay/parantez çizgileri rakamdan ayrılır. */
function recognizeTupletDigit(strokes, gbox, ctx) {
  const notes = (ctx.notes || []).slice().sort((a, b) => a.x - b.x);
  if (notes.length < 3 || strokes.length > 5 || gbox.w > 9) return null;
  const items = strokes.map(s => ({ s, b: bbox(s) }));
  const isBracket = it => it.b.w >= 1.4 && it.b.h <= Math.max(1.6, 0.5 * it.b.w);
  const digits = items.filter(it => !isBracket(it) && Math.max(it.b.w, it.b.h) >= 0.3);
  if (!digits.length || digits.length > 2) return null;
  const db = unionBox(digits.map(d => d.b));
  if (db.h < 0.5 || db.h > 1.9 || db.w < 0.25 || db.w > 1.5) return null;
  // rakamın altındaki/üstündeki notalar: ortası rakama en yakın n notalık pencere
  let best = null;
  for (let n = 3; n <= 9; n++) {
    for (let i = 0; i + n <= notes.length; i++) {
      const w = notes.slice(i, i + n), mid = (w[0].x + w[n - 1].x) / 2;
      if (db.cx < w[0].x - 0.3 || db.cx > w[n - 1].x + 0.3 || Math.abs(mid - db.cx) > 1.6) continue;
      if (!best || Math.abs(mid - db.cx) < best.d) best = { w, d: Math.abs(mid - db.cx) };
    }
  }
  if (!best) return null;
  // baş tarafı: grubun çoğunluk sap yönünün tersi
  const near = notes.filter(nt => nt.x > db.minX - 2 && nt.x < db.maxX + 2);
  const ups = near.filter(nt => nt.hasStem && nt.stemDir === 'up').length, downs = near.filter(nt => nt.hasStem && nt.stemDir === 'down').length;
  if (!ups && !downs) return null;
  const top = Math.min(...near.flatMap(nt => nt.heads.map(h => h.y))) - 0.4, bot = Math.max(...near.flatMap(nt => nt.heads.map(h => h.y))) + 0.4;
  const ok = ups > downs ? db.minY > bot - 0.25 && db.minY < bot + 3.0 : db.maxY < top + 0.25 && db.maxY > top - 3.0;
  if (!ok) return null;
  const n = recognizeDigitParts(digits.map(d => d.s), ctx);
  if (!(n >= 3 && n <= 9)) return null;
  // pencereyi bulunan rakama göre yeniden seç
  const cands = [];
  for (let i = 0; i + n <= notes.length; i++) { const w = notes.slice(i, i + n); cands.push({ w, d: Math.abs((w[0].x + w[n - 1].x) / 2 - db.cx) }); }
  const pick = cands.filter(c => db.cx >= c.w[0].x - 0.3 && db.cx <= c.w[n - 1].x + 0.3).sort((a, b) => a.d - b.d)[0];
  if (!pick || pick.d > 1.6) return null;
  const ids = pick.w.map(nt => nt.id);
  return { ops: [{ op: 'tuplet', ids, n }], label: n === 3 ? 'Üçleme' : `${n}'${[6, 9].includes(n) ? 'lama' : 'leme'}` };
}

// ---------- çatal (crescendo / decrescendo) ----------
// Geniş ve basık; bir ucunda çizgiler birleşir (dar), öbür ucunda açılır. Tüm mürekkep tepe noktasından açık uca
// giden iki düz çizginin üstündedir (yay, parantez ya da yazı değildir). Bir ya da iki hamlede çizilir.
export function recognizeHairpin(strokes, gbox) {
  if (strokes.length > 3 || gbox.w < 2.0 || gbox.h < 0.35 || gbox.h > 2.6 || gbox.w < 1.8 * gbox.h) return null;
  const pts = strokes.flatMap(st => resample(st, 0.08));
  const slice = (x0, x1) => { const ys = pts.filter(p => p.x >= x0 && p.x <= x1).map(p => p.y); return ys.length ? { min: Math.min(...ys), max: Math.max(...ys), n: ys.length } : null; };
  const k = Math.max(0.3, 0.12 * gbox.w);
  const L = slice(gbox.minX, gbox.minX + k), R = slice(gbox.maxX - k, gbox.maxX);
  if (!L || !R) return null;
  const sL = L.max - L.min, sR = R.max - R.min;
  let kind = null;
  if (sR >= 0.45 && sL < 0.35 * sR) kind = 'cresc';
  else if (sL >= 0.45 && sR < 0.35 * sL) kind = 'dim';
  // kollar farklı uzunlukta olabilir (biri öbüründen kısa biter): açık uç kısa kolun ucunda ölçülür
  if (!kind) kind = hairpinArms(strokes, gbox, 1) ? 'cresc' : hairpinArms(strokes, gbox, -1) ? 'dim' : null;
  if (!kind) return null;
  if (!(sR >= 0.45 && sL < 0.35 * sR) && !(sL >= 0.45 && sR < 0.35 * sL)) return hairpinOp(kind, gbox);
  const apex = kind === 'cresc' ? { x: gbox.minX, y: (L.min + L.max) / 2 } : { x: gbox.maxX, y: (R.min + R.max) / 2 };
  const open = kind === 'cresc' ? R : L, ox = kind === 'cresc' ? gbox.maxX : gbox.minX;
  const lines = [{ x: ox, y: open.min }, { x: ox, y: open.max }].map(e => {
    const dx = e.x - apex.x, dy = e.y - apex.y, l = Math.hypot(dx, dy);
    return p => Math.abs((p.x - apex.x) * dy - (p.y - apex.y) * dx) / l;
  });
  let n0 = 0, n1 = 0;
  for (const p of pts) {
    const d0 = lines[0](p), d1 = lines[1](p);
    if (Math.min(d0, d1) > 0.28) return null; // çizgilerin dışında mürekkep: çatal değil
    if (d0 < d1) n0++; else n1++;
  }
  if (Math.min(n0, n1) < 0.25 * pts.length) return null;
  return hairpinOp(kind, gbox);
}
function hairpinOp(kind, gbox) {
  return { ops: [{ op: 'addSymbol', symbol: { type: 'hairpin', x: gbox.minX, endX: gbox.maxX, kind, place: gbox.cy < 2 ? 'above' : 'below' } }], label: kind === 'cresc' ? 'Crescendo (<)' : 'Decrescendo (>)' };
}
/** Tepeden açılan iki düz kol (sx = 1: tepe solda "<", sx = -1: tepe sağda ">"). Hamleler tepede bölünür; kollar
 *  farklı uzunlukta olabilir, ayrı hamlelerse tepede birleşmeyebilir. Kısa parçalar (kanca, uç titremesi) sayılmaz. */
function hairpinArms(strokes, gbox, sx) {
  const S = strokes.map(st => resample(st, 0.06).map(p => ({ x: sx * p.x, y: p.y })));
  const all = S.flat();
  const apex = all.reduce((m, p) => (p.x < m.x ? p : m), all[0]);
  const segs = [];
  for (const st of S) {
    let i = 0;
    st.forEach((p, j) => { if (p.x < st[i].x) i = j; });
    if (st[i].x - apex.x < 0.5 && i > 0 && i < st.length - 1) segs.push(st.slice(0, i + 1), st.slice(i));
    else segs.push(st);
  }
  const plen = sg => sg.reduce((a, p, j) => a + (j ? Math.hypot(p.x - sg[j - 1].x, p.y - sg[j - 1].y) : 0), 0);
  const arms = segs.filter(sg => plen(sg) >= 0.25 * gbox.w);
  if (arms.length !== 2) return false;
  const lines = [];
  for (const arm of arms) {
    const near = arm.reduce((m, p) => (p.x < m.x ? p : m), arm[0]), far = arm.reduce((m, p) => (p.x > m.x ? p : m), arm[0]);
    if (Math.hypot(near.x - apex.x, near.y - apex.y) > 0.6 || far.x - apex.x < 0.45 * gbox.w) return false;
    const dx = far.x - apex.x, dy = far.y - apex.y, l = Math.hypot(dx, dy);
    const tol = Math.max(0.2, 0.06 * l);
    if (arm.some(p => Math.abs((p.x - apex.x) * dy - (p.y - apex.y) * dx) / l > tol)) return false; // kol düz
    lines.push({ far, k: dy / dx });
  }
  // açıklık: kısa kolun ucunda öbür kolun yüksekliğiyle arası
  const [a, b] = lines[0].far.x < lines[1].far.x ? lines : [lines[1], lines[0]];
  const xs = a.far.x - apex.x, sep = Math.abs(a.far.y - (apex.y + b.k * xs));
  return sep >= Math.max(0.4, 0.12 * xs);
}

// ---------- artikülasyon ----------
// Staccato, tenuto ve aksan notanın sapsız yanına (sap yukarıysa başın altına, sapsız notada iki yana da),
// başın hizasına yazılır. Nokta, uzatma noktasından yeriyle ayrılır (o başın sağında, aynı yükseklikte durur);
// akora eklenen baştan boyuyla (nokta kişisel nokta boyundan küçüktür). Kısa yatay çizgi, nota hizasında
// olduğu için sus sayılmaz. Fermata (altında noktası olan ∩ yayı) notanın ya da sap ucunun üstüne yazılır.
const ARTIC_NAMES = { staccato: 'Staccato', tenuto: 'Tenuto', accent: 'Aksan', fermata: 'Fermata' };
/** Küçük ">" (aksan): en sağdaki tepeden sola açılan iki düz kol (biri yukarı, biri aşağı). Kollar farklı uzunlukta
 *  olabilir, tepede birleşmeyebilir (iki hamle). */
function accentShape(strokes, gbox) {
  if (strokes.length > 2 || gbox.w < 0.4 || gbox.w > 1.9 || gbox.h < 0.25 || gbox.h > 1.3 || gbox.w < 0.55 * gbox.h) return false;
  const pts = strokes.flatMap(st => resample(st, 0.04));
  const apex = pts.reduce((m, p) => (p.x > m.x ? p : m), pts[0]);
  const arms = [pts.filter(p => p.y < apex.y - 0.04), pts.filter(p => p.y > apex.y + 0.04)];
  if (arms.some(a => a.length < 4)) return false;
  const ang = [];
  for (const arm of arms) {
    const e = arm.reduce((m, p) => (Math.hypot(p.x - apex.x, p.y - apex.y) > Math.hypot(m.x - apex.x, m.y - apex.y) ? p : m), arm[0]);
    const dx = e.x - apex.x, dy = e.y - apex.y, l = Math.hypot(dx, dy);
    if (apex.x - e.x < Math.max(0.3, 0.45 * gbox.w) || l < 0.35) return false; // kol sola açılır
    const tol = Math.max(0.1, 0.15 * l);
    if (arm.some(p => Math.abs((p.x - apex.x) * dy - (p.y - apex.y) * dx) / l > tol)) return false; // kol düz
    ang.push(Math.atan2(dy, apex.x - e.x));
  }
  const open = ang[1] - ang[0];
  return ang[0] < -0.12 && ang[1] > 0.12 && open > 0.35 && open < 2.0;
}
/** Fermata: ∩ biçimli tek yay ve yayın altında, iki ucunun arasında küçük nokta */
function fermataShape(strokes, gbox) {
  if (strokes.length < 2 || strokes.length > 3 || gbox.w < 0.8 || gbox.w > 3.4 || gbox.h > 2.0) return false;
  const items = strokes.map(st => ({ st, b: bbox(st) })).sort((a, b) => b.b.w - a.b.w);
  const arc = items[0], dots = items.slice(1);
  const A = arc.b;
  if (A.w < 0.8 || A.h < 0.3 || A.h > 0.85 * A.w + 0.3 || dots.some(d => Math.max(d.b.w, d.b.h) > 0.6)) return false;
  const pts = resample(arc.st, 0.05);
  const a = pts[0], z = pts[pts.length - 1];
  if (Math.abs(a.x - z.x) < 0.65 * A.w || reversals(pts, 'y', 0.12) > 1) return false;
  const top = pts.reduce((m, p) => (p.y < m.y ? p : m), pts[0]);
  // iki uç da tepenin belirgin altında; tepe ortalarda
  if (Math.min(a.y, z.y) - top.y < 0.3 || top.x < A.minX + 0.2 * A.w || top.x > A.maxX - 0.2 * A.w) return false;
  return dots.every(d => d.b.cx > A.minX + 0.15 * A.w && d.b.cx < A.maxX - 0.15 * A.w && d.b.cy > top.y + 0.05 && d.b.cy < Math.max(a.y, z.y) + 0.4);
}
function recognizeArticulation(strokes, gbox, ctx) {
  const notes = ctx.notes || [];
  if (!notes.length || strokes.length > 3 || gbox.w > 3.4 || gbox.h > 2.0) return null;
  const dotMax = Math.min(0.6, (PROFILE && PROFILE.dotMax) || 0.6);
  let kind = null;
  if (Math.max(gbox.w, gbox.h) <= dotMax && strokes.length <= 2) kind = 'staccato';
  else if (strokes.length === 1 && gbox.w >= 0.45 && gbox.w <= 1.9 && gbox.h <= Math.min(0.4, 0.3 * gbox.w) &&
    len(strokes[0]) <= 1.4 * gbox.w + 0.15 && reversals(resample(strokes[0], 0.05), 'y', 0.1) <= 1) kind = 'tenuto';
  else if (accentShape(strokes, gbox)) kind = 'accent';
  else if (fermataShape(strokes, gbox)) kind = 'fermata';
  // Öğret ile eklenmiş kişisel biçim (yalnız öğretilmiş sınıflar; süsleme, rakam, sus ve arızayla yarışır)
  if (!kind && gbox.w <= 2.8 && gbox.h <= 1.8) {
    const taught = ARTIC_CLASSES.filter(c => (ctx.pd.templates || []).some(t => t.name === c));
    if (taught.length) {
      const res = ctx.pd.recognize(strokes, [...taught, ...ORN_CLASSES, ...DIGIT_CLASSES, 'qrest', 'erest', ...accClasses(ctx)]);
      if (res && taught.includes(res.name) && res.score < PD_THRESHOLD * 0.9) kind = res.name.slice(4);
    }
  }
  if (!kind) return null;
  let best = null, bd = Infinity;
  for (const n of notes) {
    const dx = Math.abs(gbox.cx - n.x);
    if (dx > (kind === 'fermata' ? 1.3 : 0.85)) continue;
    const top = Math.min(...n.heads.map(h => h.y)) - 0.45, bot = Math.max(...n.heads.map(h => h.y)) + 0.45;
    const sides = [];
    if (kind === 'fermata') sides.push({ gap: Math.min(top, n.stemDir === 'up' && n.tip ? n.tip.y : Infinity) - gbox.maxY });
    else {
      if (!n.hasStem || n.stemDir === 'down') sides.push({ gap: top - gbox.maxY });
      if (!n.hasStem || n.stemDir === 'up') sides.push({ gap: gbox.minY - bot });
    }
    for (const sd of sides) {
      if (sd.gap < -0.15 || sd.gap > (kind === 'fermata' ? 3.5 : 2.2)) continue;
      const d = dx + 0.4 * Math.max(0, sd.gap);
      if (d < bd) { bd = d; best = n; }
    }
  }
  if (!best) return null;
  const cur = best.artic || [];
  if (cur.includes(kind)) return { ops: [], label: ARTIC_NAMES[kind] + ' zaten var' };
  const artic = ['staccato', 'tenuto', 'accent', 'fermata', 'downbow', 'upbow'].filter(k => k === kind || cur.includes(k));
  return { ops: [{ op: 'modify', id: best.id, changes: { artic } }], label: ARTIC_NAMES[kind] };
}

// ---------- nüans ve yazı (pp, p, mp, mf, f, ff; öğretilmişse cresc., dim., rit., a tempo) ----------
// Nüans harfleri portenin altına yazılır. D.C./Fin/Son ile yarışır (onlar kazanırsa dönüş işareti tanınır).
// Sözcükler hazır şablonla değil, Öğret ile kullanıcının el yazısından tanınır; rit. ve a tempo üste, cresc. ve dim. alta.
/** Portenin üstüne yazılmış, alt ucu üst çizgiye değen sözcük: çok hamleli, geniş, gövdesi çizginin belirgin üstünde
 *  (tek bir yüksek nota başı değil) */
function wordJustAbove(strokes, gbox) {
  return strokes.length >= 3 && gbox.w >= 1.2 && gbox.maxY < 0.15 && gbox.minY < -0.8 && gbox.cy < -0.5;
}
function recognizeDynamic(strokes, gbox, ctx) {
  const below = gbox.minY > 4.5, above = gbox.maxY < -0.3 || wordJustAbove(strokes, gbox);
  if (!below && !above) return null;
  if (strokes.length > 10 || gbox.h < 0.6 || gbox.h > 3.6 || gbox.w < 0.35 || gbox.w > 9) return null;
  // alçak nota sapı porteye uzanır (grup portenin dışında kalmaz); sapsız alçak/yüksek nota: başın içinden ya da
  // üstünden/altından geçen ek çizgisi (yatay çizgi) olur
  {
    const prims = strokes.flatMap((st, i) => decompose(st, i));
    const heads = prims.filter(p => p.kind === 'head'), lines = prims.filter(p => p.kind === 'hline' && p.box.w >= 0.9);
    if (heads.some(h => lines.some(l => l.box.minX < h.box.cx && l.box.maxX > h.box.cx && Math.abs(l.box.cy - h.box.cy) < 1.3 && l.strokeIndex !== h.strokeIndex))) return null;
  }
  // rit. ve a tempo üste, cresc. ve dim. alta yazılır (alttaki sözcük üsttekilerle karışmasın)
  const words = above ? ['w_rit', 'w_atempo'] : ['w_cresc', 'w_dim'];
  const rivals = above ? [...NAV_ABOVE, ...ORN_CLASSES, ...DIGIT_CLASSES] : NAV_BELOW;
  const res = ctx.pd.recognize(strokes, [...(above ? [] : DYN_CLASSES), ...words, ...rivals]);
  if (!res || !DYN_TEXT[res.name] || res.score > PD_THRESHOLD * 0.95) return null;
  const text = DYN_TEXT[res.name];
  const isDyn = DYN_CLASSES.includes(res.name);
  let x = isDyn ? gbox.cx : gbox.minX;
  if (isDyn) {
    const near = (ctx.notes || []).slice().sort((a, b) => Math.abs(a.x - gbox.cx) - Math.abs(b.x - gbox.cx))[0];
    if (near && Math.abs(near.x - gbox.cx) < 1.5) x = near.x;
  }
  return { ops: [{ op: 'addSymbol', symbol: { type: 'text', x, place: above ? 'above' : 'below', text } }], label: isDyn ? `Nüans ${text}` : text };
}

// ---------- 1./2. son ----------
// Parantez (uzun yatay çizgi, solunda aşağı kanca) + altında "1"/"2" ve çoğu zaman nokta. Rakam ve nokta porte üst
// çizgisine değebilir. Kancası ayrı çizilmiş olabilir; noktalar sayılmaz.
/**
 * 1./2. son parantezi: portenin üstünde uzun yatay çizgi, sol (çoğu zaman sağ) ucunda aşağı inen kanca.
 * Kiriş değildir (kirişin ucunda aşağı uzun kanca olmaz). Döndürür: parantez çizgisinin kutusu ya da null.
 */
export function voltaBracket(st) {
  const b = bbox(st);
  if (b.w < 2.5 || b.maxY > 0.3) return null;
  const mid = st.filter(q => q.x > b.minX + 0.2 * b.w && q.x < b.maxX - 0.2 * b.w);
  if (mid.length < 3) return null;
  const ys = mid.map(q => q.y).sort((a, c) => a - c), lineY = ys[Math.floor(ys.length / 2)];
  if (lineY > -0.8 || ys[ys.length - 1] - ys[0] > Math.max(0.8, 0.12 * b.w)) return null;
  // kanca, ucun hemen yanındaki çizgi parçasından birden aşağı iner (yayın ucu yavaşça kıvrılır)
  const yNear = (x0, x1) => { const v = st.filter(q => q.x >= x0 && q.x <= x1).map(q => q.y).sort((a, c) => a - c); return v.length ? v[Math.floor(v.length / 2)] : lineY; };
  const leftDrop = Math.max(...st.filter(q => q.x < b.minX + 0.4).map(q => q.y)) - yNear(b.minX + 0.6, b.minX + 1.6);
  const rightDrop = Math.max(...st.filter(q => q.x > b.maxX - 0.4).map(q => q.y)) - yNear(b.maxX - 1.6, b.maxX - 0.6);
  if (leftDrop < 0.6) return null;
  return { ...b, lineY, rightHook: rightDrop >= 0.6 };
}
function recognizeVolta(strokes, gbox, ctx) {
  if (gbox.minY > -0.8 || gbox.maxY > 0.5 || strokes.length > 8) return null;
  const items = strokes.map(s => ({ s, b: bbox(s) }));
  // (kancası uzun çekilmiş parantez yassı olmayabilir)
  const br = items.filter(it => it.b.w >= 2.5 && it.b.minY < -0.8 && (it.b.h <= Math.max(1.6, 0.5 * it.b.w) || voltaBracket(it.s))).sort((a, b) => b.b.w - a.b.w)[0];
  if (!br) return null;
  const B = br.b;
  const rest = items.filter(it => it !== br);
  const isDot = it => Math.max(it.b.w, it.b.h) < 0.3;
  // kanca: parantezin sol ucundan aşağı inen kısa dikey; kalem kayınca çizgiden kopuk kalabilir (Samsung kaydı 11.12)
  const isHook = it => it.b.w < 0.4 && it.b.h < 1.8 && Math.abs(it.b.cx - B.minX) < 0.5 && it.b.minY < B.maxY + 1.6 && it.b.maxY > B.minY + 0.3;
  const digits = rest.filter(it => !isDot(it) && !isHook(it));
  const hooked = voltaBracket(br.s);
  if (!digits.length) {
    // yalnız parantez (rakamı sonra yazılacak ya da var olan sona uzunluk veriyor): kiriş, akor ya da süsleme sayılmasın
    if (!hooked) return null;
    const v = (ctx.voltas || []).find(v => Math.abs(v.x - B.minX) < 2.5);
    if (v) return { ops: [{ op: 'modify', id: v.id, changes: { endX: B.maxX } }], label: `${v.n}. son` };
    return { ops: [], label: '1./2. son parantezi: altına rakamını yazın', bracket: { minX: B.minX, maxX: B.maxX, minY: B.minY, maxY: B.maxY } };
  }
  if (strokes.length < 2) return null;
  const db = unionBox(digits.map(d => d.b));
  // rakam parantezin altında, sol yanında (n'leme rakamı parantezin ortasındadır)
  if (db.minY < B.minY - 0.3 || db.cx > B.minX + Math.min(0.5 * B.w, Math.max(2.2, 0.4 * B.w)) || db.h < 0.5 || db.h > 2.4) return null;
  const n = recognizeVoltaDigit(digits.map(d => d.s), ctx);
  if (n !== 1 && n !== 2) return hooked ? { ops: [], label: null } : null;
  return { ops: [{ op: 'addSymbol', symbol: { type: 'volta', x: B.minX, endX: B.maxX, n } }], label: `${n}. son` };
}
/** 1./2. son rakamı: yalnız "1" ya da "2" olabilir. Tepesi bayraklı "1" tek başına rakam tanımasında "4"/"7" sanılabiliyor. */
function recognizeVoltaDigit(digitStrokes, ctx, loose = true) {
  const n = recognizeDigitParts(digitStrokes, ctx);
  if (n === 1 || n === 2) return n;
  if (n && !loose) return null;
  const res = ctx.pd.recognize(digitStrokes, ['n1', 'n2']);
  if (res && res.score < PD_THRESHOLD * (loose ? 1 : 0.9)) return res.name === 'n1' ? 1 : 2;
  if (!loose) return null;
  // "1": tek, dik, dar çizim (tepesinde kısa bayrak olabilir)
  const b = bbox(digitStrokes.flat());
  if (digitStrokes.length <= 2 && b.h >= 0.8 && b.w <= 0.6 * b.h) return 1;
  return null;
}

// ---------- süsleme işaretleri (tril, mordan, ters mordan, grupetto) ----------
// Bir notanın üstüne (sap yukarıysa sap ucunun üstüne) yazılır.
/** Ters mordan yapısı: bir zikzak (en geniş hamle, y yönünde en az 3 dönüş) ve onu ortasından boydan boya kesen dikey çizgi */
function lowerMordentLine(strokes) {
  if (strokes.length < 2 || strokes.length > 5) return false;
  const bs = strokes.map(st => bbox(st));
  const zi = bs.reduce((a, b, i) => b.w > bs[a].w ? i : a, 0), z = bs[zi];
  if (z.w < 1.0 || z.h < 0.3 || reversals(resample(strokes[zi], 0.05), 'y', 0.12) < 3) return false;
  return bs.some((b, i) => i !== zi && b.h >= 0.7 && b.w <= 0.45 * b.h && b.h >= 1.3 * z.h &&
    b.cx > z.minX + 0.05 * z.w && b.cx < z.maxX - 0.05 * z.w && b.minY < z.minY + 0.15 && b.maxY > z.maxY - 0.15);
}
function recognizeOrnament(strokes, gbox, ctx) {
  // işaretle birlikte yazılmış arıza (üstünde ya da altında): önce ayırmayı dene
  if (strokes.length >= 2) { const both = recognizeOrnamentWithAcc(strokes, ctx); if (both) return both; }
  return recognizeOrnamentOnly(strokes, gbox, ctx);
}
function recognizeOrnamentOnly(strokes, gbox, ctx) {
  const lower = lowerMordentLine(strokes);
  if (gbox.w > 3.4 || gbox.h > (lower ? 3.2 : 2.2) || gbox.w < 0.6) return null;
  let best = null, bd = Infinity;
  for (const n of ctx.notes || []) {
    const top = Math.min(...n.heads.map(h => h.y), n.stemDir === 'up' && n.tip ? n.tip.y : Infinity);
    const dx = Math.abs(n.x - gbox.cx);
    if (dx < 1.6 && gbox.maxY < top - 0.15 && gbox.minY > top - 6.5 && dx < bd) { bd = dx; best = n; }
  }
  if (!best) return null;
  if (lower) return { ops: [{ op: 'modify', id: best.id, changes: { orn: 'mordentLower' } }], label: ORN_LABELS.mordentLower };
  // tek düzgün kavis (y yönünde en çok bir dönüş) süsleme değildir: mordan zikzağı ve grupetto daha çok döner (bağ / legato yayı)
  const main = strokes.filter(s => { const b = bbox(s); return Math.max(b.w, b.h) > 0.25; });
  if (main.length === 1 && gbox.w >= 1.0 && reversals(resample(main[0], 0.05), 'y', 0.12) <= 1) return null;
  // tek hamlelik zikzak (çizgisiz) ters mordan olamaz (kişisel ters mordan şablonu mordanı ezmesin)
  const orns = strokes.length === 1 && reversals(resample(strokes[0], 0.05), 'y', 0.12) >= 3 ? ORN_CLASSES.filter(c => c !== 'mordentLower') : ORN_CLASSES;
  const res = ctx.pd.recognize(strokes, [...orns, ...DIGIT_CLASSES.slice(0, 3), 'qrest', 'erest', ...accClasses(ctx)]);
  if (!res || !ORN_CLASSES.includes(res.name) || res.score > PD_THRESHOLD * 0.95) return null;
  return { ops: [{ op: 'modify', id: best.id, changes: { orn: res.name } }], label: ORN_LABELS[res.name] };
}

// ---------- süsleme arızası ----------
// Yardımcı sesin perdesi: işaretin üstüne yazılan arıza üst komşuya, altına yazılan alt komşuya gider. Tek yardımcı
// sesli süslemede (tril, mordan → üst; ters mordan → alt) arıza nereye yazılırsa yazılsın o sese gider.
const AUX_NAMES = { up: 'üst', down: 'alt' };
function ornAccSlot(orn, place) {
  const aux = ORN_AUX[orn] || ['up'];
  return aux.length === 1 ? aux[0] : place === 'above' ? 'up' : 'down';
}
/** Arıza olarak yeterince açık mı (yapısal, öğretilmiş ya da iyi şablon eşleşmesi) */
function confidentAccidental(strokes, ctx) {
  const b = bbox(strokes.flat());
  if (strokes.length > 6 || b.h < 0.5 || b.h > 3.2 || b.w > 2.0 || b.h < 0.8 * b.w) return null;
  const hint = ctx.aeuHint;
  // süsleme arızası küçük yazılır: normal arıza boyuna (≈2,8 aralık) büyütülerek tanınır (kısa çizgiler nokta sanılmasın)
  const k = Math.max(1, 2.8 / b.h);
  strokes = strokes.map(st => st.map(p => ({ x: b.cx + (p.x - b.cx) * k, y: b.cy + (p.y - b.cy) * k })));
  const prims = strokes.flatMap((s, i) => decompose(s, i));
  markFlatBowls(prims, ctx.system === 'aeu');
  const acc = classifyAccidental(strokes, prims, ctx);
  ctx.aeuHint = hint;
  return acc && (acc.structural || acc.taught || acc.score < PD_THRESHOLD * 0.8) ? acc : null;
}
function ornAccResult(n, orn, slot, acc, ctx, withOrn) {
  const changes = { ornAcc: { ...(withOrn ? {} : n.ornAcc || {}), [slot]: acc } };
  if (withOrn) changes.orn = orn;
  return { ops: [{ op: 'modify', id: n.id, changes }], label: `${ORN_LABELS[orn]}: ${AUX_NAMES[slot]} ses ${accLabel(acc, ctx.system)}` };
}
/** Var olan süslemenin üstüne/altına sonradan yazılan arıza */
function recognizeOrnAccidental(strokes, gbox, ctx) {
  const cands = (ctx.notes || []).filter(n => n.orn && n.ornBox);
  if (!cands.length || strokes.length > 6 || gbox.h < 0.5 || gbox.h > 3.2 || gbox.w > 2.0) return null;
  let best = null, bd = Infinity;
  for (const n of cands) {
    const b = n.ornBox, dx = Math.abs(gbox.cx - (b.minX + b.maxX) / 2);
    if (dx > Math.max(1.2, (b.maxX - b.minX) / 2)) continue;
    const top = Math.min(...n.heads.map(h => h.y)) - 0.3; // başların üstü (sap yukarıysa arıza sapın yanına düşer)
    let place = null, gap = 0;
    if (gbox.maxY <= b.minY + 0.35 && gbox.maxY >= b.minY - 2.0) { place = 'above'; gap = b.minY - gbox.maxY; }
    else if (gbox.minY >= b.maxY - 0.35 && gbox.minY <= b.maxY + 1.2 && gbox.maxY < top) { place = 'below'; gap = gbox.minY - b.maxY; }
    if (!place) continue;
    const d = dx + 0.5 * Math.max(0, gap);
    if (d < bd) { bd = d; best = { n, place }; }
  }
  if (!best) return null;
  const acc = confidentAccidental(strokes, ctx);
  if (!acc) return null;
  return ornAccResult(best.n, best.n.orn, ornAccSlot(best.n.orn, best.place), acc.name, ctx, false);
}
/** Süsleme ve arızası tek grupta: hamleleri dikeyde ayrılan iki kümeye böl (üstte arıza + altta işaret ya da tersi) */
function recognizeOrnamentWithAcc(strokes, ctx) {
  if (strokes.length > 7) return null;
  const items = strokes.map(st => ({ st, b: bbox(st) })).sort((a, b) => a.b.cy - b.b.cy);
  for (let k = 1; k < items.length; k++) {
    const hi = items.slice(0, k).map(i => i.st), lo = items.slice(k).map(i => i.st);
    const hb = bbox(hi.flat()), lb = bbox(lo.flat());
    if (hb.maxY > lb.minY + 0.1) continue; // dikeyde ayrık değil
    for (const [ornSt, accSt, place] of [[lo, hi, 'above'], [hi, lo, 'below']]) {
      const ob = bbox(ornSt.flat()), ab = bbox(accSt.flat());
      if (Math.abs(ab.cx - ob.cx) > Math.max(1.2, ob.w / 2)) continue;
      const orn = recognizeOrnamentOnly(ornSt, ob, ctx);
      const op = orn && orn.ops[0];
      if (!op || op.op !== 'modify' || !op.changes.orn) continue;
      const acc = confidentAccidental(accSt, ctx);
      if (!acc) continue;
      const n = (ctx.notes || []).find(x => x.id === op.id);
      return ornAccResult(n || { id: op.id }, op.changes.orn, ornAccSlot(op.changes.orn, place), acc.name, ctx, true);
    }
  }
  return null;
}

// ---------- bağ ve legato yayı ----------
// İki notayı birleştiren kavis: aynı perdedeki komşu iki nota → bağ; değilse legato yayı.
/** Biri uzun yay, öbürü onun ucuna yakın kısa parça olan iki hamleyi tek hamle olarak birleştir (yoksa null) */
function joinArcPieces([a, b]) {
  const ba = bbox(a), bb = bbox(b);
  const [big, small] = ba.w >= bb.w ? [a, b] : [b, a], sb = bbox(small), gb = bbox(big);
  if (gb.w < 2.5 || Math.max(sb.w, sb.h) > Math.min(1.6, 0.3 * gb.w)) return null;
  const d = (p, q) => Math.hypot(p.x - q.x, p.y - q.y), rev = s => s.slice().reverse();
  const opts = [[small, big], [rev(small), big], [big, small], [big, rev(small)]]
    .map(([x, y]) => ({ pts: x.concat(y), gap: d(x[x.length - 1], y[0]) })).sort((p, q) => p.gap - q.gap);
  return opts[0].gap < 0.8 ? opts[0].pts : null;
}

function recognizeArc(stroke, gbox, ctx) {
  const pts = resample(stroke, 0.1);
  if (pts.length < 4 || gbox.w < 1.0 || gbox.h > Math.max(1.4, gbox.w * 0.55)) return null;
  const a = pts[0], b = pts[pts.length - 1];
  const chord = Math.hypot(b.x - a.x, b.y - a.y);
  if (chord < 0.9 || Math.abs(b.y - a.y) > 0.5 * Math.abs(b.x - a.x) + 0.6) return null;
  // sehim: kirişe en uzak nokta
  let sag = 0, side = 0;
  for (const p of pts) {
    const d = ((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x)) / chord;
    if (Math.abs(d) > Math.abs(sag)) sag = d;
  }
  if (Math.abs(sag) < Math.max(0.15, Math.min(chord * 0.06, 0.6))) return null; // düz çizgi (kiriş vb.); uzun yay yassı olabilir
  const [l, r] = a.x < b.x ? [a, b] : [b, a];
  const near = (pt, exclude) => {
    let best = null, bd = Infinity;
    for (const n of ctx.notes || []) {
      if (exclude && n.id === exclude.id) continue;
      for (const h of n.heads) {
        const dx = Math.abs(h.x - pt.x), dy = Math.abs(h.y - pt.y);
        if (dx < 1.7 && dy < 2.4 && dx + 0.5 * dy < bd) { bd = dx + 0.5 * dy; best = n; }
      }
    }
    return best;
  };
  // çarpmadan çıkan yay: sol uç bir çarpma başında, sağ uç çarpmanın asıl notasında ya da sağındaki bir notada.
  // Çarpma başı küçük ve asıl notaya çok yakın: asıl notanın başından daha yakınsa çarpma seçilir.
  const nearGrace = pt => {
    let best = null, bd = Infinity;
    for (const n of ctx.notes || []) (n.graces || []).forEach((h, i) => {
      const dx = Math.abs(h.x - pt.x), dy = Math.abs(h.y - pt.y);
      if (dx < 1.0 && dy < 1.6 && dx + 0.5 * dy < bd) { bd = dx + 0.5 * dy; best = { n, i, d: bd }; }
    });
    return best;
  };
  const headDist = (n, pt) => n ? Math.min(...n.heads.map(h => Math.abs(h.x - pt.x) + 0.5 * Math.abs(h.y - pt.y))) : Infinity;
  const g = nearGrace(l);
  if (g && g.d < headDist(near(l), l)) {
    const own = g.n, ghead = own.graces[g.i];
    // hedef: sağ uca en yakın nota (asıl nota dahil); yoksa asıl nota
    const target = near(r) || own;
    if (target.x < own.x - 0.01 || r.x < ghead.x + 0.4) return null;
    const tied = target === own && target.heads.some(h => h.p === ghead.p);
    return { ops: [{ op: 'addSymbol', symbol: { type: 'slur', x: own.x, from: own.id, fromGrace: g.i, to: target.id } }], label: tied ? 'Çarpmadan bağ' : 'Çarpmadan legato bağı' };
  }
  const left = near(l), right = left && near(r, left);
  if (!left || !right || right.x <= left.x) return null;
  const between = (ctx.notes || []).filter(n => n.x > left.x + 0.3 && n.x < right.x - 0.3);
  const shared = left.heads.some(h => right.heads.some(k => k.p === h.p));
  if (!between.length && shared) return { ops: [{ op: 'modify', id: left.id, changes: { tie: true } }], label: 'Bağ' };
  return { ops: [{ op: 'addSymbol', symbol: { type: 'slur', x: left.x, from: left.id, to: right.id } }], label: 'Legato bağı' };
}

// tekrar noktası: ölçü çizgisinin hemen solunda (:|) ya da sağında (|:)
function repeatKind(kind, side) {
  const st = kind === 'repStart' || kind === 'repBoth', en = kind === 'repEnd' || kind === 'repBoth';
  const s2 = st || side === 'start', e2 = en || side === 'end';
  return s2 && e2 ? 'repBoth' : s2 ? 'repStart' : 'repEnd';
}

// ---------- donanım alanı ----------
// Bu alana yazılan her şey arıza olarak okunur ve satırın donanımına eklenir.
// Arka arkaya hızlı yazılan birkaç arıza (ör. 4 diyez) tek grupta gelir: her biri ayrı tanınır.
function recognizeKeyZone(strokes, gbox, ctx) {
  const up = recognizeAccUpgrade(strokes, gbox, ctx, true); // ♭ + çizgi = bakiye vb.
  if (up) return up;
  // donanım alanına taşan ölçü rakamları (ör. 10/8) arızalara bölünmesin
  const ts = strokes.length > 1 && recognizeTimeSig(strokes, gbox, ctx);
  const segs = ts && ts.ops && ts.ops.some(o => o.symbol && o.symbol.num && o.symbol.den) ? null : splitKeyAccidentals(strokes, ctx);
  if (segs && segs.length > 1) {
    const ops = segs.map(sg => ({ op: 'keysig', x: sg.box.minX, p: posFromY(accRefY(sg.acc.name, sg.box)), acc: sg.acc.name }));
    return { ops, label: 'Donanım: ' + segs.map(sg => accLabel(sg.acc.name, ctx.system)).join(', ') };
  }
  const acc = keyAccidental(strokes, ctx);
  if (acc) return { ops: [{ op: 'keysig', x: gbox.minX, p: posFromY(accRefY(acc.name, gbox)), acc: acc.name }], label: 'Donanım: ' + accLabel(acc.name, ctx.system) };
  return { ops: [], label: null };
}

/** Donanım alanında tek bir arızanın tanınması (yoksa null) */
function keyAccidental(strokes, ctx) {
  const prims = strokes.flatMap((s, i) => decompose(s, i));
  markFlatBowls(prims, ctx.system === 'aeu');
  let acc = classifyAccidental(strokes, prims, ctx);
  // tek hamle ♭: halkası yüksekten başlamış, altta sola kuyruklu (iPad örneği) şekil benzerliğiyle natürel sanılıyordu
  if (strokes.length === 1 && !(acc && (acc.structural || acc.taught))) {
    const side = singleStrokeFlat(strokes[0]) || singleStrokeFlat(strokes[0], 0.3);
    if (side && accClasses(ctx).includes(side)) acc = { name: side, structural: true };
  }
  // bakiye/mücenneb bemolü, diyezler: sapı kesen çizgileri ayrı hamledir; tek hamle bunlar olamaz. Sap ucunda kıvrım
  // bırakılmış ya da sapı sonra çekilecek halka bemoldür (tanıma kaydı 14.12: b8, b4, diyez sanılıyordu)
  if (strokes.length === 1 && acc && !acc.structural && !acc.taught && ['b4', 'b8', 'sharp', 'd1', 'd5', 'd8'].includes(acc.name)) {
    const side = singleStrokeFlat(strokes[0]) || singleStrokeFlat(strokes[0], 0.3);
    acc = { name: side && accClasses(ctx).includes(side) ? side : 'flat', structural: true };
  }
  return acc || null;
}

// tek arızanın en geniş hâli (uzun yatay çizgili ♯ kayıtlarda 2 aralığa varıyor)
const KEY_ACC_MAXW = 2.3;
// türüne göre en geniş tek arıza (Samsung kayıtları: ♭/koma ♭ ≤ 0,95, bakiye ♭ ≤ 1,35, diyezler ≤ 2,05 aralık)
const keyAccMaxW = name => ['flat', 'b1'].includes(name) ? 1.1 : ['b4', 'b8', 'b5', 'natural'].includes(name) ? 1.5 : 2.1;
/**
 * Donanım alanındaki grubu arızalara böl. Bir arızanın bütün çizgileri sapını keser (x'te üst üste biner);
 * yan yana yazılan arızalar arasında boşluk kalır. Önce x'te birbirinden ayrık kümeler bulunur; her küme
 * (gerekirse tanınmayan komşusuyla birleşerek) bir arıza olur. Hızlı yazımda iki arıza birbirine değmişse ve grup
 * tek arıza için fazla genişse, çizgiler yazılış sırasına göre bölünür.
 * Döndürür: [{ strokes, box, acc }] (soldan sağa) ya da bölünemiyorsa null.
 */
export function splitKeyAccidentals(strokes, ctx) {
  if (strokes.length < 2) return null;
  const items = strokes.map((s, i) => ({ s, i, b: bbox(s) }));
  const tiny = it => Math.max(it.b.w, it.b.h) < 0.25; // kalemin değip kalkmasından kalan nokta
  const main = items.filter(it => !tiny(it)).sort((a, b) => a.b.minX - b.b.minX);
  if (main.length < 2) return null;
  // birbirine değen (kesişen ya da çok yakın) çizgiler aynı işarettir: bir arızanın çizgileri sapını keser.
  // Yalnız x'e bakılmaz: farklı yükseklikteki komşu arızalar (ör. ♭ ile üstündeki ♯) x'te üst üste binebilir.
  const rs = main.map(it => resample(it.s, 0.1));
  const near = (a, b) => {
    const A = main[a].b, B = main[b].b, m = 0.2;
    if (A.minX > B.maxX + m || B.minX > A.maxX + m || A.minY > B.maxY + m || B.minY > A.maxY + m) return false;
    for (const p of rs[a]) for (const q of rs[b]) if (Math.abs(p.x - q.x) < m && Math.abs(p.y - q.y) < m) return true;
    return false;
  };
  const root = main.map((_, k) => k), find = k => root[k] === k ? k : (root[k] = find(root[k]));
  for (let a = 0; a < main.length; a++) for (let b = a + 1; b < main.length; b++) if (find(a) !== find(b) && near(a, b)) root[find(a)] = find(b);
  const cmap = new Map();
  main.forEach((it, k) => { const r = find(k); if (!cmap.has(r)) cmap.set(r, { items: [] }); cmap.get(r).items.push(it); });
  const clusters = [...cmap.values()].map(c => {
    const b = bbox(c.items.flatMap(it => it.s));
    return { ...c, minX: b.minX, maxX: b.maxX, cx: b.cx };
  }).sort((a, b) => a.cx - b.cx);
  const seg = its => {
    const st = its.slice().sort((a, b) => a.i - b.i).map(it => it.s);
    const box = bbox(st.flat());
    const acc = keyAccidental(st, { ...ctx });
    return acc ? { strokes: st, box, acc } : null;
  };
  if (clusters.length >= 2) {
    // ardışık kümeleri birleştirerek bölme: tanınmayan parça olamaz; her birleştirme ve şekil benzerliğiyle tanıma bedel
    const n = clusters.length, best = [{ cost: 0, segs: [] }];
    for (let i = 1; i <= n; i++) {
      best[i] = null;
      for (let j = Math.max(0, i - 4); j < i; j++) {
        if (!best[j]) continue;
        if (Math.max(...clusters.slice(j, i).map(c => c.maxX)) - Math.min(...clusters.slice(j, i).map(c => c.minX)) > KEY_ACC_MAXW + 0.4) continue;
        const its = clusters.slice(j, i).flatMap(c => c.items);
        const sg = seg(its);
        if (!sg || sg.box.w > KEY_ACC_MAXW + 0.4) continue;
        // donanımda arızalar yan yana dizilir: ortaları aynı hizada iki parça (kopuk yazılmış sap ile halka,
        // natürelin iki "L"si) iki ayrı arıza olamaz
        const prev = best[j].segs[best[j].segs.length - 1];
        if (prev && Math.abs(sg.box.cx - prev.box.cx) < 0.55) continue;
        const cost = best[j].cost + (i - j - 1) + (sg.acc.structural || sg.acc.taught ? 0 : 0.3);
        if (!best[i] || cost < best[i].cost) best[i] = { cost, segs: best[j].segs.concat([sg]) };
      }
    }
    if (best[n] && best[n].segs.length > 1) return best[n].segs;
    if (best[n]) return null;
  }
  // birbirine değen arızalar: yazılış sırasıyla böl. Her parça tanınmalı; türünün genişliğini aşan parça
  // (iki arızanın birleşmişi) ve komşusuyla x'te binen parça bedel öder.
  // Bütünü tek arıza olarak tanınan ve o arıza için fazla geniş olmayan grup bölünmez (hız: bölme denemesi pahalı).
  const whole = keyAccidental(strokes, { ...ctx }), wb = bbox(strokes.flat());
  if (whole && wb.w <= keyAccMaxW(whole.name)) return null;
  const order = items.slice().sort((a, b) => a.i - b.i), n = order.length, best = [{ cost: 0, segs: [] }];
  for (let i = 1; i <= n; i++) {
    best[i] = null;
    for (let j = Math.max(0, i - 6); j < i; j++) {
      if (!best[j]) continue;
      const its = order.slice(j, i);
      if (its.every(tiny)) continue;
      // tek arıza için çok geniş parça tanınmaya hiç sokulmaz
      if (Math.max(...its.map(it => it.b.maxX)) - Math.min(...its.map(it => it.b.minX)) > KEY_ACC_MAXW + 0.1) continue;
      const sg = seg(its);
      if (!sg) continue;
      const prev = best[j].segs[best[j].segs.length - 1];
      // komşu arızalar soldan sağa, sapları ayrı: x'te ancak az binebilirler (binme ne kadar azsa o kadar iyi)
      let ov = 0;
      if (prev) {
        ov = Math.max(0, Math.min(prev.box.maxX, sg.box.maxX) - Math.max(prev.box.minX, sg.box.minX));
        if (sg.box.cx < prev.box.cx + 0.6 || ov > 0.5 * Math.max(0.3, Math.min(prev.box.w, sg.box.w))) continue;
      }
      const cost = best[j].cost + 0.3 + (sg.acc.structural || sg.acc.taught ? 0 : 0.5) + 3 * Math.max(0, sg.box.w - keyAccMaxW(sg.acc.name)) + 3 * ov;
      if (!best[i] || cost < best[i].cost) best[i] = { cost, segs: best[j].segs.concat([sg]) };
    }
  }
  return best[n] && best[n].segs.length > 1 ? best[n].segs : null;
}

// ---------- donanım ve ölçü bölgeleri (alan bilgisi yoksa: eski tahmine dayalı yöntem) ----------
function firstMusicX(ctx) { return ctx.firstMusicX ?? Infinity; }
export function inKeyZone(g, ctx) {
  if (ctx.zones) return false; // alanlar varsa donanım yalnız donanım alanına yazılır
  if (!(g.maxX < firstMusicX(ctx) - 0.2)) return false;
  if ((ctx.timesigs || []).some(t => t.box.maxX < g.minX)) return false;
  const nearKey = (ctx.keysigs || []).some(k => g.minX > k.box.minX && g.minX - k.box.maxX < 1.6);
  return g.minX < (ctx.headerEnd ?? 3.4) + 1.6 || nearKey;
}
export function inTimeZone(g, ctx) {
  if (!ctx.zones && g.maxX < firstMusicX(ctx) - 0.2) {
    // anahtarın hemen sağında ya da donanımın hemen sağında
    if (g.minX < (ctx.headerEnd ?? 3.4) + 3) return 'header';
    if ((ctx.keysigs || []).some(k => g.minX > k.box.minX && g.minX - k.box.maxX < 2.5)) return 'header';
  }
  const notesX = (ctx.notes || []).map(n => n.x);
  if ((ctx.bars || []).some(bx => g.minX > bx && g.minX - bx < 3.5 && !notesX.some(nx => nx > bx && nx < g.minX))) return 'bar';
  // tam bir ölçü işaretinin hemen sağı (arada nota yok): büyük usûlün içindeki bölümün ölçüsü, ör. Zencir'de (88/4) 16/4.
  // Önce toplam yazılır, sonra bölümün ölçüsü (Samsung kaydı 18.12: "16/4" birlik + natürel sanılıyordu). Yarım kalmış
  // (paydası bekleyen) bölüm ölçüsünün altı da öyle.
  const syms = (ctx.symbols || []).filter(x => x.box && x.box.maxX > 0).map(x => x.box.cx);
  for (const t of ctx.timesigs || []) {
    if (!t.box) continue;
    if (t.num && t.den && g.minX >= t.box.maxX - 0.3 && g.minX - t.box.maxX < 3 &&
      !notesX.some(nx => nx > t.box.maxX && nx < g.minX) && !syms.some(cx => cx > t.box.maxX + 0.1 && cx < g.minX - 0.1)) return 'usul';
    if (t.num && !t.den && t.box.minX > (ctx.headerEnd ?? 3.4) && Math.abs(t.x - g.cx) < 1.8) return 'usul';
  }
  return false;
}

/**
 * Ölçü çizgisinden sonra yazılan çizim rakam değil mi? Pay ile payda birlikte (üst üste) yazılmışsa ya da yarım kalmış
 * bir ölçü rakamını tamamlıyorsa rakamdır. Tek rakam ise: dolu baş + sapı varsa nota, arıza biçimindeyse arıza.
 */
function notDigitAfterBar(strokes, gbox, ctx) {
  if ((ctx.timesigs || []).some(t => Math.abs(t.x - gbox.cx) < 1.8 && (!t.num || !t.den))) return false;
  const prims = strokes.flatMap((s, i) => decompose(s, i));
  // ölçü başındaki ikilik (boş baş + yanından çıkan sap) üst üste "1/8", "1/2" gibi görünür: sap başın kenarına değiyorsa notadır
  // (veri toplama K-V7F5 13.12: ölçü başındaki ikilikler sekiz kez ölçü rakamı sanıldı)
  if (halfNoteShape(prims)) return true;
  // ölçü başındaki birlik (tek hamlede boş halka) payda "8" ya da "0" sanılmasın; rakam iki aralık boyunda yazılır
  // (veri toplama K-RWM8 13.12: son ölçünün birliği yedi kez "ölçü (diğer rakamı bekliyor)" oldu)
  if (strokes.length === 1 && prims.length === 1 && prims[0].kind === 'head' && !prims[0].filled && gbox.h <= 1.4 && gbox.w >= 0.6 && gbox.w <= 1.8) return true;
  const bs = strokes.map(s => bbox(s));
  if (bs.some(b => b.cy < 2) && bs.some(b => b.cy >= 2) && gbox.h >= 2.8) return false;
  // portenin dışına taşan tek rakam yazılmaz
  if (gbox.minY < -0.6 || gbox.maxY > 4.6) return true;
  const heads = prims.filter(p => p.kind === 'head' && p.filled);
  const tall = prims.filter(p => (p.kind === 'vline' || p.kind === 'curve' || p.kind === 'short') && p.box.h >= 1.4);
  if (heads.some(h => tall.some(v => v.strokeIndex !== h.strokeIndex && (stemFits(v, h) || stemFitsLoose(v, h))))) return true;
  markFlatBowls(prims, ctx.system === 'aeu');
  return !!classifyAccidental(strokes, prims, { ...ctx, _forceAcc: null });
}

/**
 * Portenin üstünde/altında ek çizgi + üstüne yazılmış dolu baş (sapı sonra çekilecek): "1. son" değildir.
 * Yatay kısa çizgi ek çizgi hizasında (tam sayı aralık), küçük baş çizginin ortasına yakın onu keser
 * (veri toplama K-V7F5 13.12: önce başları yazan katılımcının ek çizgili la'sı iki kez "1. son" sanıldı)
 */
function ledgerHeadOnly(strokes) {
  if (strokes.length !== 2) return false;
  const [a, b] = strokes.map(st => ({ st, b: bbox(st) }));
  for (const [L, H] of [[a, b], [b, a]]) {
    const lb = L.b, hb = H.b;
    if (lb.w < 1.1 || lb.w > 3 || lb.h > 0.45) continue;
    const ly = (lb.minY + lb.maxY) / 2;
    if (!(ly < -0.6 || ly > 4.6) || Math.abs(ly - Math.round(ly)) > 0.3) continue;
    if (hb.w > 1.0 || hb.h > 1.0 || Math.max(hb.w, hb.h) < 0.25) continue;
    const hx = (hb.minX + hb.maxX) / 2, hy = (hb.minY + hb.maxY) / 2;
    if (Math.abs(hx - (lb.minX + lb.maxX) / 2) <= 0.3 * lb.w && Math.abs(hy - ly) < 0.55) return true;
  }
  return false;
}

/** İki çizgilik ikilik: kapalı, yuvarlak (boş) bir baş ve onun yan kenarından çıkan, başla dikeyde birleşen bir sap */
function halfNoteShape(prims) {
  if (prims.length < 2 || prims.length > 3) return false;
  const heads = prims.filter(p => p.kind === 'head' && !p.filled && p.box.w >= 0.5 && p.box.w <= 1.7 && p.box.h >= 0.4 && p.box.h <= 1.4);
  const tall = prims.filter(p => (p.kind === 'vline' || p.kind === 'short' || (p.kind === 'curve' && p.f && p.f.straight > 0.8)) && p.box.h >= 1.8 && p.box.w < 0.7);
  return heads.some(h => tall.some(v => v !== h && stemFits(v, h, 0.35)));
}

/** Çizgilerin kendileriyle ve birbirleriyle kesişme sayısı (komşu parçalar sayılmaz) */
function crossings(strokes) {
  const segs = [];
  strokes.forEach((st, si) => { const pts = resample(st, 0.12); for (let i = 1; i < pts.length; i++) segs.push({ a: pts[i - 1], b: pts[i], si, i }); });
  const cross = (p, q, r, t) => {
    const d = (u, v, w) => (v.x - u.x) * (w.y - u.y) - (v.y - u.y) * (w.x - u.x);
    return d(p, q, r) * d(p, q, t) < 0 && d(r, t, p) * d(r, t, q) < 0;
  };
  let n = 0;
  for (let i = 0; i < segs.length; i++) for (let j = i + 1; j < segs.length; j++) {
    const A = segs[i], B = segs[j];
    if (A.si === B.si && Math.abs(A.i - B.i) < 3) continue;
    if (cross(A.a, A.b, B.a, B.b)) n++;
  }
  return n;
}

function recognizeDigitParts(strokeList, ctx, denominator = false) {
  // x'e göre sırala; aralarında boşluk olan çizgiler ayrı rakamdır (ör. 12)
  const items = strokeList.map(s => ({ s, b: bbox(s) })).sort((a, b) => a.b.minX - b.b.minX);
  const parts = [];
  const allH = Math.max(...items.map(it => it.b.h));
  // birbirine değecek kadar bitişik yazılmış iki rakam (ör. "20"; Sultânîyegâh kaydı 19.12): ikisi de rakam boyunda ve
  // genişliğinde, üst üste binmiyorsa ayrıdır
  const sideBySide = (last, b) => last.strokes.length === 1 && b.minX >= last.box.maxX - 0.1 &&
    Math.min(last.box.h, b.h) >= 0.6 * allH && Math.min(last.box.w, b.w) >= 0.8;
  for (const it of items) {
    const last = parts[parts.length - 1];
    if (last && it.b.minX < last.box.maxX + 0.25 && !sideBySide(last, it.b)) { last.strokes.push(it.s); last.box = unionBox([last.box, it.b]); }
    else parts.push({ strokes: [it.s], box: it.b });
  }
  // yassı parça (ör. "5"in üst çizgisi, "7"nin orta çizgisi) ayrı rakam değildir: en yakın rakama katılır
  for (let i = parts.length - 1; i >= 0 && parts.length > 1; i--) {
    const pt = parts[i], maxH = Math.max(...parts.map(q => q.box.h));
    if (pt.box.h >= 0.45 * maxH) continue;
    let best = null, bd = Infinity;
    parts.forEach((q, j) => { if (j === i) return; const d = Math.max(0, q.box.minX - pt.box.maxX, pt.box.minX - q.box.maxX); if (d < bd) { bd = d; best = q; } });
    if (best && bd < 0.8) { best.strokes.push(...pt.strokes); best.box = unionBox([best.box, pt.box]); parts.splice(i, 1); }
  }
  // bitişik yazılmış "1x" (ör. 12): en soldaki ince dikey çizgi ayrı rakam (sağındaki de rakam boyundaysa: dar yazılmış
  // "5"in gövdesi ile tepe çizgisi "1" + çizgi sanılmasın; Samsung kaydı 11.12, 5/8)
  for (let i = 0; i < parts.length; i++) {
    const pt = parts[i];
    if (pt.strokes.length < 2) continue;
    const sorted = pt.strokes.map(st => ({ st, b: bbox(st) })).sort((a, b) => a.b.minX - b.b.minX);
    const one = sorted[0].b, rest = sorted.slice(1);
    const restBox = unionBox(rest.map(r => r.b));
    if (one.h >= 0.7 * pt.box.h && one.w <= 0.5 * one.h && restBox.minX > one.minX + 0.3 * one.w && restBox.w >= (restBox.h >= 0.7 * pt.box.h ? 0.28 : 0.5) && restBox.h >= 0.5 * pt.box.h) {
      parts.splice(i, 1, { strokes: [sorted[0].st], box: one }, { strokes: rest.map(r => r.st), box: restBox });
      i++;
    }
  }
  let num = '';
  for (const part of parts) {
    if (part.box.h < 0.8) return null;
    // satır başının ölçü alanında yalnız rakam yazılır; ölçü içinde arıza/sus ile karışabilir
    // payda tek rakamsa yalnız 1, 2, 4, 8 olabilir (16 ve 32 iki parçadır)
    const digits = denominator && parts.length === 1 ? ['n1', 'n2', 'n4', 'n8'] : DIGIT_CLASSES;
    let res = ctx.pd.recognize(part.strokes, ctx.zones ? digits : [...digits, ...accClasses(ctx), ...REST_CLASSES]);
    // "8" kendini keser (ya da iki halka birbirine değer); kesişmesiz çizim 8 olamaz
    // iki ayrı halka üst üste (kardan adam) de "8"dir: halkalar kesişmez
    const loops = part.strokes.length === 2 && part.strokes.every(st => { const b = bbox(st), a = st[0], z = st[st.length - 1]; return Math.hypot(a.x - z.x, a.y - z.y) < 0.6 * Math.max(b.w, b.h) && b.h > 0.25 * part.box.h && len(st) > 2.6 * Math.max(b.w, b.h); });
    const snowman = loops && (() => { const [b1, b2] = part.strokes.map(st => bbox(st)).sort((a, c) => a.cy - c.cy); return b1.cy < b2.minY + 0.15 && Math.min(b1.maxX, b2.maxX) - Math.max(b1.minX, b2.minX) > 0.4 * Math.min(b1.w, b2.w); })();
    if (snowman && digits.includes('n8') && (!res || res.name !== 'n8')) { const alt = ctx.pd.recognize(part.strokes, ['n8']); if (alt && alt.score < PD_THRESHOLD * 1.3) res = alt; }
    if (res && res.name === 'n8' && !snowman && crossings(part.strokes) === 0) {
      const alt = ctx.pd.recognize(part.strokes, digits.filter(d => d !== 'n8'));
      if (alt) res = alt;
    }
    // ayrı hamlede çekilmiş yatay çizgi: tepede ise "5", ortada ise "7" ya da "4"
    if (res && part.strokes.length >= 2) {
      const pb = part.box;
      const flat = part.strokes.map(st => bbox(st)).filter(b => b.h < 0.3 * pb.h && b.w >= 0.45 * pb.w);
      const top = flat.some(b => b.cy < pb.minY + 0.28 * pb.h), mid = flat.some(b => b.cy > pb.minY + 0.3 * pb.h && b.cy < pb.minY + 0.7 * pb.h);
      const want = top && !mid ? ['n5'] : mid && !top ? ['n7', 'n4'] : null;
      if (want && !want.includes(res.name) && want.some(w => digits.includes(w))) {
        const alt = ctx.pd.recognize(part.strokes, want.filter(w => digits.includes(w)));
        if (alt && alt.score < PD_THRESHOLD) res = alt;
      }
    }
    // tek hamlede "5" ya dikey koldan aşağı başlar ya da tepe çizgisinden sola; sağa doğru başlayan çizim "3"tür
    // (küçük, tepesi düz yazılmış üçleme rakamı "5" sanılıyordu; Samsung kaydı 11.12)
    if (res && res.name === 'n5' && part.strokes.length === 1 && digits.includes('n3')) {
      const st = resample(part.strokes[0], 0.05), a = st[0], k = st[Math.max(1, Math.round(0.15 * (st.length - 1)))];
      if (k.x - a.x > 0.12 * part.box.w && k.x - a.x > Math.abs(k.y - a.y) && a.x < part.box.minX + 0.6 * part.box.w) {
        const alt = ctx.pd.recognize(part.strokes, ['n3']);
        if (alt && alt.score < Math.max(PD_THRESHOLD * 0.9, res.score * 1.3)) res = alt;
      }
    }
    // tersi: sağ üstten sola düz giden tepe çizgisiyle başlayan tek hamle "5"tir (dikey kolu yazılmamış; 14.12 kaydı)
    if (res && res.name === 'n3' && part.strokes.length === 1 && digits.includes('n5')) {
      const st = resample(part.strokes[0], 0.05), a = st[0], k = st[Math.max(1, Math.round(0.2 * (st.length - 1)))];
      if (a.x - k.x > 0.3 * part.box.w && a.x - k.x > 2 * Math.abs(k.y - a.y) && a.x > part.box.minX + 0.7 * part.box.w && a.y < part.box.minY + 0.2 * part.box.h) {
        const alt = ctx.pd.recognize(part.strokes, ['n5']);
        if (alt && alt.score < Math.max(PD_THRESHOLD * 0.9, res.score * 1.4)) res = alt;
      }
    }
    // "9"un tepesi kapalı halkadır; "4"ün tepesi iki açık koldur
    if (res && (res.name === 'n4' || res.name === 'n9') && digits.includes('n9')) {
      const pts = part.strokes.flatMap(st => resample(st, 0.06)), b = bbox(pts);
      const top = pts.filter(q => q.y < b.minY + 0.5 * b.h);
      const cov = top.length > 6 ? ellipseCoverage(top) : { bins: 0, ring: 0 };
      const want = cov.bins === 8 && cov.ring >= 0.7 ? 'n9' : cov.bins <= 6 ? 'n4' : null;
      if (want && want !== res.name) { const alt = ctx.pd.recognize(part.strokes, [want]); if (alt && alt.score < PD_THRESHOLD) res = alt; }
    }
    // tepesi kapalı halka olmayan çizim "9" değildir (ör. kuyruğu kıvrık "3")
    if (res && res.name === 'n9') {
      const pts = part.strokes.flatMap(st => resample(st, 0.06)), b = bbox(pts);
      const top = pts.filter(q => q.y < b.minY + 0.5 * b.h);
      const cov = top.length > 6 ? ellipseCoverage(top) : { bins: 0 };
      if (cov.bins <= 6 || cov.ring < 0.6) { const alt = ctx.pd.recognize(part.strokes, digits.filter(d => d !== 'n9')); if (alt && alt.score < PD_THRESHOLD) res = alt; }
    }
    // "9"un altında yalnız kuyruğu vardır; altı da geniş halka olan çizim "0"dır (Sultânîyegâh kaydı 19.12: "20"nin
    // ucu içeri kıvrılan "0"ı "9" sanılıyordu)
    if (res && res.name === 'n9' && digits.includes('n0')) {
      const pts = part.strokes.flatMap(st => resample(st, 0.06)), b = bbox(pts);
      const low = pts.filter(q => q.y > b.maxY - 0.25 * b.h), lw = low.length ? bbox(low).w : 0;
      const mid = pts.filter(q => Math.abs(q.y - b.cy) < 0.12 * b.h), mw = mid.length ? bbox(mid).w : 0;
      // bütün kutunun merkezine göre sekiz yönün hepsinde dış halkada iz (9'un sol altı boştur)
      const dirs = new Set(pts.filter(q => Math.hypot((q.x - b.cx) / (b.w / 2 || 1), (q.y - b.cy) / (b.h / 2 || 1)) > 0.55)
        .map(q => Math.floor(((Math.atan2(q.y - b.cy, q.x - b.cx) + Math.PI) / (2 * Math.PI)) * 8) % 8));
      if (lw >= 0.55 * b.w && mw >= 0.75 * b.w && dirs.size === 8) { const alt = ctx.pd.recognize(part.strokes, ['n0', 'n6']); if (alt && alt.score < PD_THRESHOLD) res = alt; }
    }
    // "2" alttan yatay çizgiyle biter; "4"ün altında yalnız dikey kolun ucu vardır
    if (res && (res.name === 'n4' || res.name === 'n2')) {
      const pts = part.strokes.flatMap(st => resample(st, 0.08)), b = bbox(pts);
      const low = pts.filter(q => q.y > b.maxY - 0.18 * b.h), lb = low.length ? bbox(low) : null;
      const span = lb ? lb.w / Math.max(0.01, b.w) : 0;
      // "2"nin tepesi geniş bir yaydır; tepesi yalnız ince dikey kol olan çizim "4"tür (kolu uzun, çaprazı alçak yazılmış)
      const tp = pts.filter(q => q.y < b.minY + 0.4 * b.h), tw = tp.length ? bbox(tp).w : b.w;
      const want = res.name === 'n4' && span >= 0.55 && tw >= 0.35 * b.w ? 'n2' : res.name === 'n2' && (span < 0.25 || (tw < 0.3 * b.w && part.strokes.length >= 2)) ? 'n4' : null;
      if (want && digits.includes(want)) { const alt = ctx.pd.recognize(part.strokes, [want]); if (alt && alt.score < PD_THRESHOLD) res = alt; }
    }
    if (!res || !DIGIT_CLASSES.includes(res.name) || res.score > PD_THRESHOLD * 1.1) return null;
    num += res.name.slice(1); // 'n4' → '4'
  }
  return num ? parseInt(num, 10) : null;
}

function recognizeTimeSig(strokes, gbox, ctx) {
  if (gbox.minY < -1.2 || gbox.maxY > 5.2) return null;
  const upper = [], lower = [];
  for (const s of strokes) { const b = bbox(s); (b.cy < 2 ? upper : lower).push(s); }
  const ub = upper.length ? bbox(upper.flat()) : null, lb = lower.length ? bbox(lower.flat()) : null;
  // el yazısında pay/payda kendi yarısından biraz taşabilir
  if (ub && (ub.maxY > (lb ? 2.8 : 3.3) || ub.h > 3.3)) return null;
  if (lb && (lb.minY < (ub ? 1.2 : 0.7) || lb.h > 3.3)) return null;
  const num = upper.length ? recognizeDigitParts(upper, ctx) : null;
  const den = lower.length ? recognizeDigitParts(lower, ctx, true) : null;
  // sonradan eklenen rakam: var olan sayının hemen sağına yazılmışsa sayıya eklenir (1 → 12 → 120; payda 1 → 16)
  // (tek başına "0" da eklenebilir: num/den 0 olabilir)
  const app = (upper.length ? num != null : den != null) && appendTarget(upper.length ? 'num' : null, lower.length ? 'den' : null, gbox, ctx);
  if (app) {
    const v = parseInt(`${app.t[app.part]}${app.part === 'num' ? num : den}`, 10);
    if (app.part === 'num' ? v <= TS_MAX_NUM : [16, 32].includes(v)) return { ops: [{ op: 'modify', id: app.t.id, changes: { [app.part]: v } }], label: `Ölçü ${app.part === 'num' ? v : app.t.num || '?'}/${app.part === 'den' ? v : app.t.den || '?'}` };
  }
  if ((upper.length && !num) || (lower.length && !den)) return null;
  if (num && (num < 1 || num > TS_MAX_NUM)) return null;
  if (den && ![1, 2, 4, 8, 16, 32].includes(den)) return null;
  // yarım kalmış (yalnız pay ya da payda yazılmış) ölçüyü tamamla
  const partial = (ctx.timesigs || []).find(t => Math.abs(t.x - gbox.cx) < 1.8 && ((num && !t.num) || (den && !t.den)));
  if (partial) {
    const changes = {}; if (num) changes.num = num; if (den) changes.den = den;
    return { ops: [{ op: 'modify', id: partial.id, changes }], label: 'Ölçü' };
  }
  const label = num && den ? `Ölçü ${num}/${den}` : 'Ölçü (diğer rakamı bekliyor)';
  return { ops: [{ op: 'addSymbol', symbol: { type: 'timesig', x: gbox.cx, num: num || null, den: den || null } }], label };
}

/**
 * Satır ortasında, ölçü çizgisi beklemeden yazılan ölçü işareti (bölüm başında usûl değişikliği, ör. Fahte 20/4,
 * Devr-i Kebir 28/4). Nota ya da arıza sanılmasın diye sıkı: rakamlar portenin üst (pay) ve alt (payda) yarısında,
 * rakam boyunda (birlik başından uzun); pay ile payda birlikte yazılmış ya da pay iki basamaklı (yalnız pay yazılıp
 * payda sonra gelecekse). Yakınında nota olmamalı.
 */
function midLineTimeSig(strokes, gbox, ctx) {
  if (strokes.length < 2 || strokes.length > 8) return null;
  if (gbox.minY < -0.7 || gbox.maxY > 5.2 || gbox.w > 4.5) return null;
  if ((ctx.notes || []).some(n => n.x > gbox.minX - 0.5 && n.x < gbox.maxX + 0.5)) return null;
  const big = strokes.filter(s => { const b = bbox(s); return Math.max(b.w, b.h) >= 0.3; });
  const upper = big.filter(s => bbox(s).cy < 2), lower = big.filter(s => bbox(s).cy >= 2);
  if (!upper.length) return null;
  const ub = bbox(upper.flat()), lb = lower.length ? bbox(lower.flat()) : null;
  if (ub.maxY > 2.4 || ub.minY < -0.7 || ub.h < 1.15) return null;
  // pay iki rakam: yan yana iki ayrı parça
  const parts = upper.map(s => bbox(s)).sort((a, b) => a.minX - b.minX);
  const twoDigits = parts.length >= 2 && parts.some((p, i) => i > 0 && p.cx - parts[0].cx >= 0.9);
  if (lb) {
    if (lb.minY < 1.9 || lb.h < 1.0 || Math.abs(lb.cx - ub.cx) > 0.5 * ub.w + 0.4) return null;
  } else if (!twoDigits) return null;
  const num = recognizeDigitParts(upper, ctx);
  const den = lower.length ? recognizeDigitParts(lower, ctx, true) : null;
  if (!num || num < 2 || num > TS_MAX_NUM || (lb ? ![2, 4, 8, 16].includes(den) : num < 10)) return null;
  if (twoDigits && num < 10) return null;
  const ts = recognizeTimeSig(big, bbox(big.flat()), ctx);
  return ts && ts.ops.length === 1 && ts.ops[0].op === 'addSymbol' ? ts : null;
}

/**
 * Yalnız pay (ya da yalnız payda) yazıldıysa ve var olan bir ölçü işaretinin o sayısının hemen sağına düşüyorsa:
 * rakam o sayıya eklenir. Üstüne yazılan sayı (sayının kutusunun içinden başlayan) eskisinin yerini alır.
 */
function appendTarget(numPart, denPart, gbox, ctx) {
  const part = numPart && !denPart ? 'num' : denPart && !numPart ? 'den' : null;
  if (!part) return null;
  const t = (ctx.timesigs || []).find(t => t[part] && t.box && gbox.minX > t.box.maxX - 0.45 && gbox.minX - t.box.maxX < 1.2 && Math.abs(t.x - gbox.cx) < 4);
  return t ? { t, part } : null;
}

/** Ölçü alanının sağına taşan, satır başındaki paya eklenen rakam (nota sanılmasın diye sıkı: payın yüksekliğinde, rakam boyunda) */
function appendTimeDigits(strokes, gbox, ctx) {
  if (!(gbox.minY > -1.0 && gbox.maxY < 2.6 && gbox.h >= 1.3)) return null;
  if (!appendTarget('num', null, gbox, ctx)) return null;
  const ts = recognizeTimeSig(strokes, gbox, ctx);
  return ts && ts.ops[0] && ts.ops[0].op === 'modify' ? ts : null;
}

function overlap(a, b) {
  const w = Math.min(a.maxX, b.maxX) - Math.max(a.minX, b.minX);
  const h = Math.min(a.maxY, b.maxY) - Math.max(a.minY, b.minY);
  if (w <= 0 || h <= 0) return 0;
  const area = Math.max(0.01, Math.min((a.maxX - a.minX) * (a.maxY - a.minY), (b.maxX - b.minX) * (b.maxY - b.minY)));
  return (w * h) / area;
}

function mergeHeads(heads) {
  const out = [];
  for (const h of heads) {
    const m = out.find(o => Math.hypot(o.box.cx - h.box.cx, o.box.cy - h.box.cy) < 0.55);
    if (m) {
      m.filled = true;
      m.box = unionBox([m.box, h.box]);
      m.merged = (m.merged || []).concat([h]);
    } else out.push({ ...h });
  }
  return out;
}

/** Kalın kiriş: kalem ileri geri götürülerek (dolgu gibi) çekilmiş ince uzun bant. Düz sayılmaz (yol uzun) ama kiriştir. */
const thinBand = p => p.box.w >= 1.2 && p.box.h <= Math.max(0.45, 0.12 * p.box.w);
/** Ucunda kanca kalmış ya da ucundan geri dönülmüş uzun düz çizgi (Apple kaydı K-BHZ3 10.12: kiriş böyle çekilmiş):
 *  en sol ile en sağ nokta arasındaki gövde düz ve yay gibi sehimsiz */
function hookedBeam(p) {
  if (p.kind !== 'curve' || p.box.w < 1.5 || p.pts.length < 10) return false;
  let i = 0, j = 0;
  p.pts.forEach((q, k) => { if (q.x < p.pts[i].x) i = k; if (q.x > p.pts[j].x) j = k; });
  const mid = p.pts.slice(Math.min(i, j), Math.max(i, j) + 1);
  if (mid.length < 5) return false;
  const a = mid[0], b = mid[mid.length - 1], chord = Math.hypot(b.x - a.x, b.y - a.y);
  let len = 0, sag = 0;
  for (let i = 1; i < mid.length; i++) len += Math.hypot(mid[i].x - mid[i - 1].x, mid[i].y - mid[i - 1].y);
  for (const q of mid) sag = Math.max(sag, Math.abs((b.x - a.x) * (a.y - q.y) - (a.x - q.x) * (b.y - a.y)) / chord);
  return chord / len >= 0.95 && sag <= Math.max(0.15, 0.05 * chord);
}
/** Çizginin sol ve sağ ucu: ileri geri çekilmiş çizgide başlangıç/bitiş değil en soldaki ve en sağdaki nokta */
function lineEnds(p) {
  const a = p.pts[0], b = p.pts[p.pts.length - 1];
  if (p.f.straight >= 0.75) return a.x < b.x ? [a, b] : [b, a];
  let l = a, r = a;
  for (const q of p.pts) { if (q.x < l.x) l = q; if (q.x > r.x) r = q; }
  return [l, r];
}
function stemFits(stem, head, tol = 0.6) {
  const sx = (stem.box.minX + stem.box.maxX) / 2;
  const hb = head.box;
  // sağa yatık çekilmiş yukarı sapta başa değen alt uç belirleyicidir (veri toplama K-3RJY 11.12: ikilik birlik sanılıyordu)
  const bot = stem.box.w > 0.5 && stem.pts && stem.pts.length ? stem.pts.reduce((m, q) => (q.y > m.y ? q : m)) : null;
  const ux = bot && bot.x < sx ? bot.x : sx;
  const up = stem.box.maxY >= hb.minY - 0.5 && stem.box.maxY <= hb.maxY + tol && stem.box.minY < hb.minY - 1.2 &&
    ux >= hb.cx - 0.15 && ux <= hb.maxX + tol;
  if (up) return 'up';
  const down = stem.box.minY <= hb.maxY + 0.5 && stem.box.minY >= hb.minY - tol && stem.box.maxY > hb.maxY + 1.2 &&
    sx >= hb.minX - tol && sx <= hb.cx + 0.15;
  if (down) return 'down';
  return null;
}

/**
 * Mevcut notaların sap uçlarına çekilen kiriş çizgileri. Her çizgi kapsadığı notalara bir kiriş düzeyi ekler:
 * uzun çizgi (≥ 2 sap) ana kiriş; kısa çizgi tek sapa da değebilir (noktalı ritimlerdeki kanca kiriş).
 * Döndürür: { op: 'beam', ids, levels: {id: kiriş sayısı} } ya da null
 */
function recognizeBeamLines(prims, notes) {
  if (!prims.length || prims.length > 3) return null;
  const lineLike = p => (['hline', 'diag', 'restbar'].includes(p.kind) || (p.kind === 'curve' && (p.f.straight > 0.75 || thinBand(p)))) && p.box.w >= 0.6 && p.box.h < Math.max(1.0, 0.6 * p.box.w);
  if (!prims.every(lineLike)) return null;
  const stems = notes.filter(n => n.tip && n.dur !== 'w');
  if (stems.length < 1) return null;
  // Sap yönünü dizgi perdeye göre seçer; el yazısında sap öbür yöndeyse kullanıcı kirişi o tarafa çeker.
  // Bu yüzden her notanın iki olası sap ucu denenir: dizgideki ve ters yöndeki.
  const tipsOf = n => {
    const ys = (n.heads || []).map(h => h.y), hx = n.heads && n.heads.length ? n.heads[0].x : n.x;
    if (!ys.length) return [n.tip];
    const flipped = n.stemDir === 'up' ? { x: hx - HEAD_RX + 0.06, y: Math.max(...ys) + 3.5 } : { x: hx + HEAD_RX - 0.06, y: Math.min(...ys) - 3.5 };
    return [n.tip, flipped];
  };
  const lines = prims.map(p => {
    const [l, r] = lineEnds(p);
    const lineY = x => l.y + (r.y - l.y) * (x - l.x) / Math.max(0.01, r.x - l.x);
    // ana kiriş sap ucuna yakın; alt kirişler ucun ~0,5–1 aralık içeri yanında
    const near = t => t.x >= l.x - 0.6 && t.x <= r.x + 0.6 && Math.abs(lineY(t.x) - t.y) < 1.6;
    const hit = stems.filter(n => tipsOf(n).some(near));
    return { p, l, r, hit };
  });

  const full = lines.filter(L => L.hit.length >= 2);
  if (!full.length) {
    // yalnız kısa çizgi(ler): zaten kirişli bir notaya ek kiriş (ör. noktalı sekizlik + onaltılık)
    // kanca kiriş, kirişli notanın sapının herhangi bir yerine değebilir (ekrandaki dizgiye göre ya da el yazısına göre çekilmiş)
    for (const L of lines) if (!L.hit.length && L.p.box.w <= 1.6) {
      const onStem = stems.filter(n => n.beam && (() => {
        const ys = n.heads.map(h => h.y), y0 = Math.min(...ys, n.tip.y) - 0.4, y1 = Math.max(...ys, n.tip.y) + 0.4;
        return L.p.box.cy > y0 && L.p.box.cy < y1 && L.l.x - 0.3 <= n.tip.x + 0.9 && L.r.x + 0.3 >= n.tip.x - 0.9 &&
          Math.min(Math.abs(L.l.x - n.tip.x), Math.abs(L.r.x - n.tip.x)) < 0.5;
      })());
      if (onStem.length === 1) L.hit = onStem;
    }
    const stub = lines.filter(L => L.hit.length === 1 && L.hit[0].beam && L.p.box.w <= 1.6);
    if (!stub.length || stub.length !== lines.length) return null;
    const levels = {};
    for (const L of stub) levels[L.hit[0].id] = (levels[L.hit[0].id] || 0) + 1;
    return { ops: [{ op: 'beam', ids: Object.keys(levels), levels }], label: 'Kiriş' };
  }
  // ana kiriş: en uzun çizgi; uçları arasındaki bütün notalar gruba girer
  const main = full.slice().sort((a, b) => (b.r.x - b.l.x) - (a.r.x - a.l.x))[0];
  const x0 = Math.min(...main.hit.map(n => n.x)), x1 = Math.max(...main.hit.map(n => n.x));
  const ids = notes.filter(n => n.dur !== 'w' && n.x >= x0 - 0.01 && n.x <= x1 + 0.01).map(n => n.id);
  const levels = {};
  for (const id of ids) levels[id] = 0;
  for (const L of lines) {
    const cover = L === main ? ids : L.hit.map(n => n.id).filter(id => id in levels);
    for (const id of cover) levels[id]++;
  }
  for (const id of ids) if (!levels[id]) levels[id] = 1;
  return { ops: [{ op: 'beam', ids, levels }], label: lines.length > 1 ? `Kiriş ×${lines.length}` : 'Kiriş' };
}

// Uzatma noktası el yazısında küçük bir leke olarak da yazılır (≈ 0,3–0,6 aralık): bir nota başının hemen sağındaki,
// o baştan belirgin küçük leke noktadır, ikinci baş (akor) ya da birlik nota değil.
function markDotBlobs(prims, ctx) {
  const dotMax = (PROFILE && PROFILE.dotMax) || 0.65;
  const blobs = prims.filter(p => ['head', 'curve', 'short', 'diag', 'restbar'].includes(p.kind) && p.f.maxDim <= dotMax && p.f.minDim >= 0.08);
  if (!blobs.length) return;
  const heads = prims.filter(p => p.kind === 'head' && !blobs.includes(p));
  const stemLike = prims.filter(p => p.kind === 'vline' || (p.kind === 'short' && p.box.h >= 1.0));
  for (const b of blobs) {
    // sapı olan küçük baş (küçük yazılmış nota) nokta değildir
    if (stemLike.some(v => stemFits(v, b) || stemFitsLoose(v, b) || boxDist(b.box, { x: v.box.cx, y: Math.max(v.box.minY, Math.min(v.box.maxY, b.box.cy)) }) < 0.35)) continue;
    // grupta baştan çok sap varsa küçük leke, sapı olmayan bir notanın başıdır (kirişli grupta küçük yazılmış baş)
    const freeStems = stemLike.filter(v => v.box.h >= 1.4 && !heads.some(h => stemFits(v, h) || stemFitsLoose(v, h)));
    if (freeStems.some(v => Math.abs(v.box.cx - b.box.cx) < 1.2)) continue;
    const nearHead = heads.some(h => b.box.cx - h.box.maxX > -0.1 && b.box.cx - h.box.maxX < 2.0 && Math.abs(b.box.cy - h.box.cy) < 0.75 &&
      b.f.maxDim <= 0.7 * h.f.maxDim);
    // ayrı yazılmış nokta: mevcut bir notanın başının hemen sağında, tek başına
    const nearNote = prims.length === 1 && (ctx.notes || []).some(n => n.heads.some(h => {
      const dx = b.box.cx - (h.x + HEAD_RX);
      return dx > -0.2 && dx < 2.0 && Math.abs(b.box.cy - h.y) < 1.0;
    }));
    if (nearHead || nearNote) b.kind = 'dot';
  }
}

// Kollu sus (sekizlik/onaltılık/otuzikilik): uzun eğik çizginin ÜST bölümüne SOLDAN değen küçük kancalar.
// Notada böyle bir düzen olmaz: yukarı saplı notanın başı sapın dibinde, aşağı saplınınki sapın sağında olur.
function hookedRest(prims, heads, gbox) {
  const lines = prims.filter(p => p.kind === 'vline' && p.box.h >= 2.2);
  if (lines.length !== 1 || heads.length > 3) return null;
  const v = lines[0];
  // susun gövdesi sağa yatıktır (üst ucu sağda); nota sapı dik durur
  const pts = v.pts || [], topPt = pts.reduce((a, q) => (q.y < a.y ? q : a), pts[0] || { x: 0, y: 0 }), botPt = pts.reduce((a, q) => (q.y > a.y ? q : a), pts[0] || { x: 0, y: 0 });
  if (topPt.x - botPt.x < 0.25 * v.box.h * 0.25 + 0.2) return null;
  // kancanın ucundaki top çizgiden uzakta durabilir: arada onu çizgiye bağlayan kanca varsa (HOMUS ölçümü 19.12)
  const hookTo = h => prims.some(p => p !== v && !heads.includes(p) && ['curve', 'hline', 'diag', 'short', 'restbar'].includes(p.kind) &&
    Math.abs(p.box.cy - h.box.cy) < 0.55 && p.box.minX < h.box.maxX + 0.4 && p.box.maxX > xAtY(v, p.box.cy) - 0.3 && p.box.h < 1.0);
  const ok = heads.every(h => h.f.maxDim <= 0.95 && (h.filled || heads.length > 1) && h.box.cx < xAtY(v, h.box.cy) - 0.1 &&
    h.box.maxX > xAtY(v, h.box.cy) - (hookTo(h) ? 1.5 : 0.5) &&
    h.box.cy < v.box.minY + 0.7 * v.box.h);
  if (!ok) return null;
  const top = Math.min(...heads.map(h => h.box.minY));
  if (top - v.box.minY > 1.0) return null; // çizgi en üst kancanın çok üstüne çıkıyorsa sap
  // ayrı çizilmiş diğer küçük kancalar da kol sayılır
  const extra = prims.filter(p => !heads.includes(p) && p !== v && ['curve', 'dot', 'diag', 'hline', 'short'].includes(p.kind) &&
    p.f.maxDim <= 1.0 && p.box.cx < xAtY(v, p.box.cy) && p.box.cy < v.box.minY + 0.7 * v.box.h &&
    !heads.some(h => Math.abs(h.box.cy - p.box.cy) < 0.45));
  const n = Math.min(3, heads.length + extra.length);
  const dur = ['8', '8', '16', '32'][n];
  return { ops: [{ op: 'addSymbol', symbol: { type: 'rest', x: gbox.cx, dur } }], label: { '8': 'Sekizlik', '16': 'Onaltılık', '32': 'Otuzikilik' }[dur] + ' sus' };
}

/** "7" biçiminde sekizlik sus: sol üstte top (karalanmış küçük baş), oradan sağa kanca ve sağ üstten sola aşağı inen gövde.
 *  Nota olamaz: baş üstte ve gövde başın SAĞINDAN başlayıp başın altına, sola doğru iner (aşağı saplı notada sap başın
 *  solundan dik iner). HOMUS ölçümü 19.12: birçok yazarda dörtlük sus ya da dörtlük nota sanılıyordu. */
function knobEighthRest(prims, heads, gbox) {
  if (heads.length !== 1) return null;
  const h = heads[0];
  if (h.f.maxDim > 1.1 || !(h.filled || h.f.maxDim <= 0.7)) return null;
  const others = prims.filter(p => p !== h && p.pts !== h.pts && !(h.merged || []).includes(p) && p.kind !== 'dot');
  if (!others.length || others.some(p => p.kind === 'head')) return null;
  const body = others.slice().sort((a, b) => b.box.h - a.box.h)[0];
  if (body.box.h < 1.4 || body.box.h < 1.6 * h.box.h) return null;
  const pts = body.pts || [];
  if (pts.length < 2) return null;
  const top = pts.reduce((a, q) => (q.y < a.y ? q : a)), bot = pts.reduce((a, q) => (q.y > a.y ? q : a));
  if (top.x < h.box.maxX + 0.15 || top.y > h.box.maxY + 0.3) return null; // gövde başın sağından başlar
  // kanca başa bağlı: ayrı hamledeki uzak çizgi (ör. ölçü çizgisi) gövde değil
  if ((top.x - h.box.maxX > 1.6 || boxDist(h.box, top) > 1.2) && body.strokeIndex !== h.strokeIndex) return null;
  // gövde tepeden bir kez iner; tepeye varmadan önceki bölüm yalnız kısa kancadır (aşağıdan çıkıp inen "n" kıvrımı değil)
  { const i = pts.indexOf(top), pre = pts.slice(0, i + 1), tail = pts.slice(i);
    const first = pts[0], last = pts[pts.length - 1];
    const [hook, down] = first.y < last.y ? [pre, tail] : [tail.slice().reverse(), pre.slice().reverse()];
    if (Math.max(...hook.map(q => q.y)) - top.y > 0.7 || (down.length > 2 && reversals(down, 'y', 0.3) > 0)) return null; }
  if (top.x - bot.x < 0.3 || bot.y < h.box.maxY + 1.0) return null; // sola aşağı iner, başın altına uzanır
  if (h.box.cy > gbox.minY + 0.4 * gbox.h) return null; // top üstte
  // başka uzun dikey parça (ikinci sap) varsa sus değil
  if (others.some(p => p !== body && p.box.h > 0.6 * body.box.h)) return null;
  return { ops: [{ op: 'addSymbol', symbol: { type: 'rest', x: gbox.cx, dur: '8' } }], label: 'Sekizlik sus' };
}

/** stemFits'in gevşek hâli: baş ile sap arasında ~1 aralığa kadar boşluk */
function stemFitsLoose(stem, head) {
  const sx = (stem.box.minX + stem.box.maxX) / 2, hb = head.box;
  if (stem.box.maxY >= hb.minY - 1.0 && stem.box.maxY <= hb.maxY + 0.6 && stem.box.minY < hb.minY - 1.0 &&
    sx >= hb.cx - 0.15 && sx <= hb.maxX + 1.0) return 'up';
  // eğik çizilmiş aşağı sapta başa değen uç (en üst nokta) belirleyicidir
  const top = stem.pts && stem.pts.length ? stem.pts.reduce((m, q) => (q.y < m.y ? q : m)) : null;
  const tx = top && stem.box.w > 0.5 ? Math.max(sx, top.x) : sx;
  if (stem.box.minY >= hb.minY - 0.6 && stem.box.minY <= hb.maxY + 1.0 && stem.box.maxY > hb.maxY + 1.0 &&
    tx >= hb.minX - 1.0 && sx <= hb.cx + 0.3) return 'down';
  // başın sağ yanından aşağı inen sap (yukarı saplı nota gibi sağda ama aşağı çekilmiş; Apple kaydı K-BHZ3 10.12):
  // sapın tepesi başın hizasında ya da hemen altında olmalı
  if (stem.box.minY >= hb.minY - 0.3 && stem.box.minY <= hb.maxY + 0.4 && stem.box.maxY > hb.maxY + 1.2 &&
    sx > hb.cx && sx <= hb.maxX + 0.25) return 'down';
  // dolu başın sol yanından yukarı çıkan sap (aynı kayıt); bemol karışmasın diye yalnız dolu (karalanmış) başta
  if (head.filled && stem.box.maxY >= hb.minY - 0.4 && stem.box.maxY <= hb.cy + 0.2 && stem.box.minY < hb.minY - 1.2 &&
    sx >= hb.minX - 0.3 && sx < hb.cx - 0.15) return 'up';
  return null;
}

// ---------- ek çizgiler ----------
// Portenin üstünde (y < 0) ya da altında (y > 4) yazılan başın ek çizgileri: başın ortasından (yatayda) geçen,
// baş ile porte arasındaki kısa yatay çizgiler. Bulunanlar kullanıldı sayılır (bayrak/kiriş/arıza olmaz).
const LEDGER_KINDS = ['hline', 'restbar', 'diag'];
function ledgersOf(h, prims, used) {
  const above = h.box.cy < -0.3, below = h.box.cy > 4.3;
  if (!above && !below) return [];
  const out = [];
  for (const p of prims) {
    // küçük ölçekte (uzaklaştırılmış porte) el yazısı ek çizgiler 3 aralığı aşar (kayıt 14.12 (3): 2,6–3,3)
    if (!LEDGER_KINDS.includes(p.kind) || p.box.w < 0.5 || p.box.w > 2.7 || p.box.h > Math.max(0.35, 0.25 * p.box.w)) continue;
    if (used.has(p) && !(Math.abs(h.box.cy - p.box.cy) < 0.6)) continue; // başka iş için kullanılmış
    if (!(p.box.minX < h.box.cx + 0.3 && p.box.maxX > h.box.cx - 0.3) || Math.abs(p.box.cx - h.box.cx) > Math.max(1.1, 0.5 * p.box.w)) continue;
    const ok = above ? p.box.cy > h.box.minY - 0.2 && p.box.cy < 0.3 : p.box.cy < h.box.maxY + 0.2 && p.box.cy > 3.7;
    if (!ok) continue;
    out.push(p); used.add(p);
  }
  // aynı yerden iki kez geçilmiş çizgi tek çizgidir
  out.sort((a, b) => a.box.cy - b.box.cy);
  return out.filter((p, i) => i === 0 || p.box.cy - out[i - 1].box.cy > 0.15);
}
/** Yatay çizginin x'teki yüksekliği (eğik çizilmiş ek çizgi için); noktası yoksa kutu ortası */
function lineYAt(p, x) {
  const pts = p.pts || [];
  if (pts.length < 2) return p.box.cy;
  const xc = Math.max(p.box.minX, Math.min(p.box.maxX, x));
  const near = pts.filter(q => Math.abs(q.x - xc) < 0.25);
  return near.length ? near.reduce((a, q) => a + q.y, 0) / near.length : p.box.cy;
}
/** Başın perdesi: ek çizgisi varsa sayısından (el yazısında ek çizgi aralıkları sıkışık olur), yoksa yüksekliğinden */
function headPos(h) {
  const L = h.ledgers || [];
  if (!L.length) return posFromY(h.box.cy);
  const n = L.length, above = h.box.cy < 2;
  const outer = above ? L[0] : L[L.length - 1];
  const onP = above ? 8 + 2 * n : -2 * n, beyondP = above ? onP + 1 : onP - 1;
  // El yazısı ölçümleri: tek ek çizgide la'nın çizgisi başın ortasından, si'ninki başın alt kenarından geçer
  // (frac: çizginin baş içindeki yeri, 0 = dış kenar, 1 = porteye bakan kenar). İki ve daha çok ek çizgide baş
  // en dıştaki çizginin üstüne oturtulur (do: iki çizgi, baş üstte) — ancak belirgin boşluk varsa bir sonraki perde.
  // eğik çizilmiş ek çizgide başın hizasındaki yükseklik
  const y = n === 1 ? lineYAt(outer, h.box.cx) : outer.box.cy, hh = Math.max(0.3, h.box.h);
  const frac = above ? (y - h.box.minY) / hh : (h.box.maxY - y) / hh;
  if (n === 1) return frac < 0.7 ? onP : beyondP;
  // İki ve daha çok ek çizgide sayı perdeyi iki adaya indirir (çizgide / çizginin ötesinde); seçim başın yüksekliğinden
  // (kayıt 14.12 (3): ikinci çizginin üstüne değerek, ortası ~-2,45'te oturtulan re, do sanılıp defalarca geri alındı;
  // sıkışık çizgilerin üstüne ortası ~-2,1'de oturtulan baş ise do)
  const p = posFromY(h.box.cy);
  return above ? (p >= onP + 0.5 ? beyondP : onP) : (p <= onP - 0.5 ? beyondP : onP);
}

/** Başa değmeyen, ~1,5 aralığa kadar boşluk bırakılarak çekilmiş kendi sapı: aşağı sap başın sol ucundan, yukarı sap
 *  sağ ucundan çıkar (tanıma kaydı 14.12: kirişli 16'lıkta sapı başın 1,1 altında kalan baş komşu notanın akoru sanılıyordu) */
function gapStem(stem, head) {
  const sx = (stem.box.minX + stem.box.maxX) / 2, hb = head.box;
  if (stem.box.h < 1.2 || stem.box.w > 0.5) return false;
  const down = stem.box.minY > hb.maxY && stem.box.minY - hb.maxY <= 1.5 && Math.abs(sx - hb.minX) <= 0.45;
  const up = stem.box.maxY < hb.minY && hb.minY - stem.box.maxY <= 1.5 && Math.abs(sx - hb.maxX) <= 0.45;
  return down || up;
}
function interpretWithHeads(prims, heads, strokes, ctx) {
  const pd = ctx.pd;
  const used = new Set(heads.flatMap(h => [h, ...(h.merged || [])]));
  for (const h of heads) {
    const orig = prims.find(p => p.kind === 'head' && p.pts === h.pts);
    if (orig) used.add(orig);
  }
  // kısa sap (≈ 1–1,4 aralık) da sap olabilir: ancak bir başın sağında/üstünde duruyorsa (aşağıda stemFits)
  // üstünden geri dönülmüş (iki kez çekilmiş) ince dik çizgi de sap: düz sayılmadığı için "kıvrım" diye ayrılır
  const vlines = prims.filter(p => p.kind === 'vline' || (p.kind === 'short' && p.box.h >= 1.0 && p.box.h > 2 * p.box.w) ||
    (p.kind === 'curve' && p.box.h >= 1.4 && p.box.w <= 0.45 && p.box.w <= 0.3 * p.box.h) ||
    // kısa ama çok ince (kıl gibi) kıvrım da sap (Samsung kaydı 11.12: kirişli iki sekizlikten ilkinin kısa sapı; akor sanılıyordu)
    (p.kind === 'curve' && p.box.h >= 1.2 && p.box.w <= 0.2 && p.box.w <= 0.15 * p.box.h));
  // kısa, ucu kıvrık sap (≈ 1–1,4 aralık): yalnız ikinci geçişte, boşta kalan başa gevşek eşleşirse sap olur (Apple kaydı K-BHZ3 10.12)
  const shortCurves = prims.filter(p => p.kind === 'curve' && p.box.h >= 1.0 && p.box.h < 1.4 && p.box.w <= 0.5 && p.box.w <= 0.4 * p.box.h && p.f.straight >= 0.55);
  const stems = [];
  const headStem = new Map();

  // Kirişli grubu önce başlar, sonra saplar diye yazınca saplar başlara göre hep aynı yana kayık olabilir
  // (ör. her sap başının ~0,9 aralık solunda). Baş ve sap sayısı eşitse ve başlar yan yana diziliyse,
  // soldan sağa sırayla eşleştir (en yakın başa bağlamak sapları bir nota kaydırır).
  {
    const hs = heads.slice().sort((a, b) => a.box.cx - b.box.cx);
    const vs = vlines.filter(v => v.box.h >= 1.2).sort((a, b) => a.box.cx - b.box.cx);
    const spread = hs.every((h, i) => i === 0 || h.box.cx - hs[i - 1].box.cx > 0.9);
    if (hs.length >= 2 && hs.length === vs.length && spread) {
      const pairs = hs.map((h, i) => ({ h, v: vs[i] }));
      const offs = pairs.map(({ h, v }) => v.box.cx - h.box.cx);
      // saplar hep aynı yana kayık ya da hepsi başlarına çok yakın (ortadan çekilmiş)
      const sameSide = offs.every(o => o < 0.3) || offs.every(o => o > -0.3) || offs.every(o => Math.abs(o) <= 0.6);
      const plausible = pairs.every(({ h, v }) => Math.abs(v.box.cx - h.box.cx) <= 1.6 &&
        (v.box.minY >= h.box.minY - 0.6 && v.box.minY <= h.box.maxY + 1.8 || v.box.maxY <= h.box.maxY + 0.6 && v.box.maxY >= h.box.minY - 1.8));
      // en yakın-baş eşleşmesi zaten doğruysa dokunma
      const greedyOk = pairs.every(({ h, v }) => stemFits(v, h));
      if (sameSide && plausible && !greedyOk) {
        for (const { h, v } of pairs) {
          const dir = v.box.cy > h.box.cy ? 'down' : 'up';
          const sx = (v.box.minX + v.box.maxX) / 2;
          const stem = { prim: v, dir, heads: [h], sx, tip: { x: sx, y: dir === 'up' ? v.box.minY : v.box.maxY }, flags: 0, dots: 0 };
          headStem.set(h, stem); stems.push(stem); used.add(v);
        }
      }
    }
  }

  for (const v of vlines) {
    if (used.has(v)) continue;
    let dir = null;
    const attached = [];
    for (const h of heads) {
      if (headStem.has(h)) continue;
      // başka bir sap için baş sayılmış leke o sapındır (yanındaki sap almasın)
      if (h.promotedFor && h.promotedFor !== v && vlines.includes(h.promotedFor)) continue;
      const d = stemFits(v, h);
      if (d && (!dir || d === dir)) { dir = d; attached.push(h); }
    }
    if (!dir) continue;
    // aynı sapın geçtiği diğer başlar (akor)
    const sx = (v.box.minX + v.box.maxX) / 2;
    for (const h of heads) {
      if (headStem.has(h) || attached.includes(h)) continue;
      // kendi sapı olan baş (kirişli komşu nota) akora katılmaz
      if (vlines.some(o => o !== v && (stemFits(o, h) || stemFitsLoose(o, h) || gapStem(o, h)))) continue;
      // kirişli dizide sapın öbür yanındaki aynı perdeden baş, akor değil sapı unutulmuş komşu notadır
      if (vlines.length >= 3 && attached.some(a => Math.abs(a.box.cy - h.box.cy) < 0.3)) continue;
      if (h.box.cy >= v.box.minY - 0.3 && h.box.cy <= v.box.maxY + 0.3 && Math.abs(h.box.cx - sx) < 1.3) attached.push(h);
    }
    const stem = { prim: v, dir, heads: attached, sx, tip: { x: sx, y: dir === 'up' ? v.box.minY : v.box.maxY }, flags: 0, dots: 0 };
    attached.forEach(h => headStem.set(h, stem));
    stems.push(stem);
    used.add(v);
  }

  // ikinci geçiş: başla sapı arasında küçük boşluk bırakılmış (ayrı hamlelerde) — boşta kalan baş ve sap eşleşir
  for (const v of vlines.concat(stems.length ? shortCurves : [])) {
    if (used.has(v) || v.box.h > 3.9 || (v.box.minY < 0.2 && v.box.maxY > 3.8)) continue; // porteyi boydan geçen: ölçü çizgisi
    const free = heads.filter(h => !headStem.has(h));
    let pick = null, dir = null;
    for (const h of free) { const d = stemFitsLoose(v, h); if (d) { pick = h; dir = d; break; } }
    if (!pick) continue;
    const sx = (v.box.minX + v.box.maxX) / 2;
    const stem = { prim: v, dir, heads: [pick], sx, tip: { x: sx, y: dir === 'up' ? v.box.minY : v.box.maxY }, flags: 0, dots: 0 };
    headStem.set(pick, stem); stems.push(stem); used.add(v);
  }

  // üçüncü geçiş: kirişli grupta (en az iki sap eşleşmiş, hepsi aynı yönde) boşta kalan başlar ve sap adayları sayıca eşitse
  // soldan sağa eşleşir. Sap adayı dikeyden 42°'ye kadar yatık da olabilir (ucunda kanca kalmışsa gövdesi alınır);
  // baş sapın ucundan ~1,6 aralığa kadar kayık durabilir (Apple kaydı K-BHZ3 10.12: başlar sapların sağına kayıyor)
  // Tek sap eşleşmişse de olur: bir kiriş çizgisi hem o sapın hem boştaki sap adayının ucundan geçiyorsa.
  // Nokta kadar küçük yazılmış baş (nokta ya da minik kıvrım) da burada baş olur: boştaki sapın baş tarafındaki ucunda durmalı
  // (yanında başı olan notanın uzatma noktası, başın üstü/altındaki staccato bu eşleşmeye girmez: onların sapı boşta değil)
  const longLines = prims.filter(q => !used.has(q) && ['hline', 'diag', 'curve'].includes(q.kind) && q.box.w >= 1.2 && q.box.h < 0.7 * q.box.w);
  if (stems.length >= 1 && stems.every(t => t.dir === stems[0].dir)) {
    const dir = stems[0].dir;
    const freeH = heads.filter(h => !headStem.has(h) && h.filled);
    const body = p => {
      if (used.has(p) || p.box.h < 1.2 || p.box.h > 3.9) return null;
      if (vlines.includes(p) || shortCurves.includes(p)) return p.pts;
      if (p.kind === 'diag' && p.box.h >= 1.4 && p.box.w <= Math.tan(42 * Math.PI / 180) * p.box.h) return p.pts;
      if (p.kind === 'curve' && p.box.w <= p.box.h) {
        // en üst ile en alt nokta arasındaki gövde (uçta geri dönülmüş kanca atılır)
        let i = 0, j = 0;
        p.pts.forEach((q, k) => { if (q.y < p.pts[i].y) i = k; if (q.y > p.pts[j].y) j = k; });
        const b = p.pts.slice(Math.min(i, j), Math.max(i, j) + 1);
        if (b.length < 5) return null;
        const dx = Math.abs(b[b.length - 1].x - b[0].x), dy = Math.abs(b[b.length - 1].y - b[0].y);
        return dy >= 1.2 && dx <= Math.tan(42 * Math.PI / 180) * dy && Math.hypot(dx, dy) / len(b) >= 0.93 ? b : null;
      }
      return null;
    };
    const freeV = prims.map(p => ({ p, b: body(p) })).filter(x => x.b).sort((a, b) => a.p.box.cx - b.p.box.cx);
    const ends = b => { const top = b.reduce((m, q) => (q.y < m.y ? q : m)), bot = b.reduce((m, q) => (q.y > m.y ? q : m)); return dir === 'down' ? [top, bot] : [bot, top]; };
    // tek sap varken: kiriş çizgisi o sapın ve her boştaki sap adayının uzak ucundan geçmeli
    const beamed = x => longLines.some(q => q.box.minX - 0.6 <= Math.min(x, stems[0].tip.x) && q.box.maxX + 0.6 >= Math.max(x, stems[0].tip.x));
    const okV = stems.length >= 2 || (freeV.length && freeV.every(v => beamed(ends(v.b)[1].x)));
    // boştaki sap adayının baş tarafındaki ucunda duran minik leke
    const tiny = okV ? prims.filter(q => !used.has(q) && !heads.includes(q) && (q.kind === 'dot' || (q.kind === 'curve' && q.f.maxDim <= 0.6)) &&
      q.f.maxDim >= 0.25 && freeV.some(v => {
        const [near] = ends(v.b);
        return Math.abs(q.box.cx - near.x) <= 1.3 && (dir === 'down' ? q.box.maxY <= near.y + 0.2 && q.box.maxY >= near.y - 1.2 : q.box.minY >= near.y - 0.2 && q.box.minY <= near.y + 1.2);
      })) : [];
    const freeHs = freeH.concat(tiny).sort((a, b) => a.box.cx - b.box.cx);
    if (okV && freeHs.length && freeHs.length === freeV.length) {
      const pairs = freeHs.map((h, i) => {
        const [near, far] = ends(freeV[i].b);
        const ok = Math.abs(near.x - h.box.cx) <= 1.6 && (dir === 'down'
          ? near.y >= h.box.minY - 0.6 && near.y <= h.box.maxY + 1.6 && far.y > h.box.maxY + 1.2
          : near.y <= h.box.maxY + 0.6 && near.y >= h.box.minY - 1.6 && far.y < h.box.minY - 1.2);
        return ok && { h, v: freeV[i].p, far };
      });
      if (pairs.every(Boolean)) for (const { h: h0, v, far } of pairs) {
        let h = h0;
        if (tiny.includes(h0)) { h = { ...h0, kind: 'head', filled: true }; heads.push(h); used.add(h0); }
        const stem = { prim: v, dir, heads: [h], sx: far.x, tip: { x: far.x, y: far.y }, flags: 0, dots: 0 };
        headStem.set(h, stem); stems.push(stem); used.add(v);
      }
    }
  }

  // dördüncü geçiş: kirişli grubun ortasında başı hiç yazılmamış sap (tanıma kaydı 18.12: mi-sol-mi'de ortadaki notanın
  // yalnız sapı çekilmiş, nota kayboluyordu). Sap iki eşleşmiş sapın arasında, uzak ucu onların uçları ve kirişle aynı
  // hizada, baş tarafında başka mürekkep yok: başı sapın ucunda varsayılır (bu yazar sapı başın alt/üst ucundan çeker,
  // başın ortası sap ucundan ~0,5 aralık ötededir). Perde yanlışsa kullanıcı düzeltir, ritim bozulmaz.
  if (stems.length >= 2 && stems.every(t => t.dir === stems[0].dir)) {
    const dir = stems[0].dir, xs = stems.map(t => t.sx);
    const tipY = stems.reduce((a, t) => a + t.tip.y, 0) / stems.length;
    for (const v of vlines) {
      if (used.has(v) || v.box.h < 1.8 || v.box.h > 3.9) continue;
      const sx = (v.box.minX + v.box.maxX) / 2;
      if (!(sx > Math.min(...xs) + 0.5 && sx < Math.max(...xs) - 0.5) || stems.some(t => Math.abs(t.sx - sx) < 0.5)) continue;
      const far = dir === 'down' ? v.box.maxY : v.box.minY, near = dir === 'down' ? v.box.minY : v.box.maxY;
      if (Math.abs(far - tipY) > 0.8) continue;
      if (!longLines.some(q => q.box.minX - 0.3 <= sx && q.box.maxX + 0.3 >= sx && Math.abs(lineYAt(q, sx) - far) <= 0.7)) continue;
      // baş tarafında (sap ucunun ötesinde) mürekkep varsa başı başka biçimde yazılmıştır: dokunma
      if (prims.some(q => q !== v && !used.has(q) && q.box.maxX > sx - 1.2 && q.box.minX < sx + 1.2 &&
        (dir === 'down' ? q.box.maxY < near + 0.3 && q.box.maxY > near - 1.5 : q.box.minY > near - 0.3 && q.box.minY < near + 1.5))) continue;
      const cy = dir === 'down' ? near - 0.47 : near + 0.47, x0 = dir === 'down' ? sx - 0.05 : sx - 1.15;
      const pts = [{ x: x0, y: cy + 0.2 }, { x: x0 + 1.2, y: cy - 0.2 }];
      const h = { ...classifyPart(pts, v.strokeIndex), kind: 'head', filled: true, phantom: true, box: bbox([{ x: x0, y: cy - 0.42 }, { x: x0 + 1.2, y: cy + 0.42 }]) };
      heads.push(h);
      const stem = { prim: v, dir, heads: [h], sx, tip: { x: sx, y: far }, flags: 0, dots: 0 };
      headStem.set(h, stem); stems.push(stem); used.add(v);
    }
  }

  // yukarı saplı notada sapın SAĞINDA, başın yukarısında kalan küçük kapalı kıvrım baş değil bayraktır
  // (sağdaki akor başı yalnız ikili aralıkta, öbür başın hemen yanında olur)
  const flagHeads = new Set();
  for (const st of stems) {
    if (st.dir !== 'up') continue;
    const left = st.heads.filter(h => h.box.cx <= st.sx + 0.2);
    if (!left.length) continue;
    const top = Math.min(...left.map(h => h.box.minY));
    for (const h of heads) {
      if (h === left[0] || left.includes(h) || h.f.maxDim > 1.3) continue;
      const sxf = xAtY(st.prim, Math.min(Math.max(h.box.cy, st.prim.box.minY), st.prim.box.maxY));
      if (h.box.cx > sxf + 0.1 && h.box.minX < sxf + 0.5 && h.box.cy > st.tip.y && h.box.maxY < top - 0.3 &&
        !left.some(l => Math.abs(l.box.cy - h.box.cy) < 0.7) && (!headStem.has(h) || headStem.get(h) === st)) {
        flagHeads.add(h); st.flags++;
        if (headStem.get(h) === st) { st.heads = st.heads.filter(x => x !== h); headStem.delete(h); }
      }
    }
  }
  // sapsız başlar: aynı x'tekiler akor
  const groups = stems.map(s => ({ heads: s.heads, stem: s }));
  for (const h of heads) {
    if (headStem.has(h) || flagHeads.has(h)) continue;
    const g = groups.find(g => !g.stem && Math.abs(g.heads[0].box.cx - h.box.cx) < 0.8);
    if (g) g.heads.push(h); else groups.push({ heads: [h], stem: null });
  }

  // çizgi üzerindeki ek (ledger) çizgileri yut
  for (const p of prims) {
    if (used.has(p) || p.kind !== 'hline' || p.box.w > 3) continue;
    if (heads.some(h => Math.abs(h.box.cy - p.box.cy) < 0.6 && p.box.minX < h.box.maxX && p.box.maxX > h.box.minX)) used.add(p);
  }
  // portenin dışındaki başın ek çizgileri: baş ile porte arasında kalan, başın hizasından geçen kısa yatay çizgiler
  // (yalnız başın içinden geçeni değil, alttakileri de; yoksa bayrak, kiriş ya da arıza sanılır). Perde onlardan bulunur.
  for (const h of heads) h.ledgers = ledgersOf(h, prims, used);
  // Portenin dışında baş sanılan kısa yatay çizgi aslında ek çizgidir, eğer dış ucunda (ötesindeki ek çizgilerle birlikte)
  // küçük eğik bir çizgi onu kesiyor ya da hemen ötesinde duruyorsa: asıl baş o eğik çizgidir (Samsung kaydı 18.12 (2):
  // ek çizgi + eğik tire baş yazımında çizgi baş sanılıp la si, iki ek çizgili do la okunuyordu)
  const isLedgerLine = p => ['hline', 'restbar'].includes(p.kind) && p.box.w >= 0.5 && p.box.w <= 2.7 && p.box.h <= 0.35;
  for (const h of heads) {
    if (!h.promoted || h.ledgers.length || !h.pbox || !['hline', 'restbar'].includes(h.lineKind) || h.pbox.h > 0.35 || h.pbox.w < 0.6) continue;
    // (portenin hemen üstündeki/altındaki çizgi sol/re tire başı olabilir: ek çizgi en az ~0,7 aralık dışarıda)
    const lb = h.pbox, above = lb.cy < -0.7;
    if (!above && !(lb.cy > 4.7)) continue;
    const own = { kind: h.lineKind, box: lb, pts: h.pts };
    const stack = [own, ...prims.filter(p => p !== h && !used.has(p) && isLedgerLine(p) && Math.abs(p.box.cx - lb.cx) < 0.8 &&
      (above ? p.box.cy < lb.cy - 0.3 && p.box.cy > lb.cy - 2.2 : p.box.cy > lb.cy + 0.3 && p.box.cy < lb.cy + 2.2))];
    stack.sort((x, y) => x.box.cy - y.box.cy);
    const outer = above ? stack[0] : stack[stack.length - 1], oy = outer.box.cy;
    const q = prims.find(q => q !== h && !used.has(q) && !stack.includes(q) && ['curve', 'diag', 'short', 'vline', 'dot', 'head'].includes(q.kind) &&
      q.box.w <= 1.0 && q.box.h <= 1.1 && q.box.h >= 0.3 && q.box.cx > outer.box.minX - 0.2 && q.box.cx < outer.box.maxX + 0.2 &&
      ((q.box.minY < oy && q.box.maxY > oy) || (above ? q.box.maxY <= oy + 0.1 && q.box.maxY > oy - 0.5 : q.box.minY >= oy - 0.1 && q.box.minY < oy + 0.5)));
    if (!q) continue;
    used.add(q); stack.forEach(p => used.add(p));
    h.ledgers = stack;
    h.box = bbox([{ x: h.box.minX, y: q.box.minY }, { x: h.box.maxX, y: q.box.maxY }]);
  }

  // kirişler (grup içinde)
  // Kiriş çizgisi sapın ucunda olmayabilir: el yazısında ikinci/üçüncü kiriş sap ucundan ~0,5–1,5 aralık içeride çekilir.
  // Bu yüzden çizgi, sapın uç bölgesinden (uçtan başa doğru ~1,7 aralık) geçiyorsa o sapa değer sayılır.
  // Yakın yazılmış notalarda kiriş kısadır: uzunluk sınırı yok, en az iki sapa değmesi yeterli.
  const beams = [], stubs = [];
  // kiriş bölgesi: sap ucundan başa doğru en çok 2,6 aralık, ama nota başına değmeyecek kadar uzakta
  // out: kirişin sap ucunun dışında kalabileceği en büyük uzaklık
  const inBeamZone = (s, y, out = 0.8) => {
    const ht = Math.min(...s.heads.map(h => h.box.minY)), hb = Math.max(...s.heads.map(h => h.box.maxY));
    return s.dir === 'up' ? y > s.tip.y - out && y < Math.min(s.tip.y + 2.6, ht - 0.25) : y < s.tip.y + out && y > Math.max(s.tip.y - 2.6, hb + 0.25);
  };
  const lineOf = p => {
    const [l, r] = lineEnds(p);
    return { l, r, y: x => l.y + (r.y - l.y) * (x - l.x) / Math.max(0.01, r.x - l.x) };
  };
  const beamShape = p => ['hline', 'diag', 'curve', 'restbar'].includes(p.kind) && p.box.w >= 0.45 &&
    !(p.kind === 'curve' && p.f.straight < 0.75 && !thinBand(p) && !hookedBeam(p)) &&
    // çok düz çizgide biraz daha dik kiriş (Samsung kaydı 18.12: mi'den sol'e ~35° kiriş)
    p.box.h < Math.max(0.9, (p.f.straight > 0.95 ? 0.78 : 0.7) * p.box.w);
  const beamLines = prims.filter(q => !used.has(q) && beamShape(q));
  const beamCand = p => !used.has(p) && beamShape(p);
  // kalem kayıp sap olağandışı uzamışsa (başından ~5 aralıktan çok) ve kiriş çizgileri sapı olağan boyda kesiyorsa,
  // sapın ucu en dıştaki kirişin hizasıdır (Samsung kaydı 08.12: sap 10 aralık aşağı kaymış, kirişler ortada kalmıştı)
  for (const s of stems) {
    const edge = s.dir === 'up' ? Math.min(...s.heads.map(h => h.box.minY)) : Math.max(...s.heads.map(h => h.box.maxY));
    if (Math.abs(s.tip.y - edge) <= 5) continue;
    const ys = [];
    for (const p of prims) {
      if (!beamCand(p)) continue;
      const L = lineOf(p);
      const x = xAtY(s.prim, Math.min(Math.max(L.y(s.sx), s.prim.box.minY), s.prim.box.maxY));
      if (x < L.l.x - 0.6 || x > L.r.x + 0.6) continue;
      const y = L.y(Math.max(L.l.x, Math.min(L.r.x, x))), d = s.dir === 'up' ? edge - y : y - edge;
      if (d >= 1 && d <= 4.5) ys.push(y);
    }
    if (ys.length) {
      const y = s.dir === 'up' ? Math.min(...ys) : Math.max(...ys);
      s.tip = { x: xAtY(s.prim, y), y };
    }
  }
  const full = [];
  for (const p of prims) {
    if (!beamCand(p)) continue;
    const L = lineOf(p);
    const m = p.box.w < 1.6 ? 0.6 : 1.0; // uç payı: kısa çizgide dar (komşu sapa taşmasın)
    // yana kaymış kısa kiriş (öbür ucu son sapı belirgin aşıyor): bu uçta dışarıda kalan sap, çizginin ucu içerideki
    // komşu sapa ondan daha yakınsa değmez (ör. sekizlik + iki onaltılık: ikinci kiriş sekizliğe taşmasın)
    const lx = Math.min(L.l.x, p.box.minX), rx = Math.max(L.r.x, p.box.maxX);
    const beyondOk = s => {
      const ins = t => t.tip.x >= lx - 0.3 && t.tip.x <= rx + 0.3;
      if (ins(s)) return true;
      const inner = stems.filter(ins).map(t => t.tip.x);
      if (!inner.length) return true;
      const left = s.tip.x < lx;
      // o sapa varan başka bir kiriş çizgisine göre bu çizginin ucu ne kadar içeride (yalnız bir ucu kısa çizilmiş ana kiriş değil)
      const reach = beamLines.filter(q => q !== p && q.box.w >= 1.2 && (left ? q.box.minX <= s.tip.x + 0.4 : q.box.maxX >= s.tip.x - 0.4));
      if (!reach.length) return true;
      const shift = left ? lx - Math.min(...reach.map(q => q.box.minX)) : Math.max(...reach.map(q => q.box.maxX)) - rx;
      const near = left ? Math.min(...inner) : Math.max(...inner), far = left ? Math.max(...inner) : Math.min(...inner);
      const overshoot = left ? rx - far : far - lx;
      return !(shift >= 0.5 * Math.abs(near - s.tip.x) && overshoot >= 0.5);
    };
    const hitAt = out => stems.filter(s => s.tip.x >= L.l.x - m && s.tip.x <= L.r.x + m && beyondOk(s) && inBeamZone(s, L.y(Math.max(L.l.x, Math.min(L.r.x, s.tip.x))), out));
    let hit = hitAt(0.8);
    // kısa saplarla yazan el: kiriş sap uçlarının ~1–2 aralık dışından, saplara hiç değmeden çekilir; ikinci kiriş daha da dışta
    // (Apple kaydı K-BHZ3 10.12). Uzun çizgi aynı yöndeki en az iki sapın ucunun dışından geçiyorsa yine kiriştir.
    if (p.box.w >= 1.2) {
      const loose = hitAt(2.2);
      if (loose.length >= 2 && loose.length > hit.length && loose.every(s => s.dir === loose[0].dir)) hit = loose;
    }
    // kısa çizgi tek sapa değiyorsa: komşu sapa olan aralığın en az %75'ini kaplıyorsa iki notanın kirişidir
    // (komşu sapa varmadan bırakılmış), daha kısaysa tek notanın kanca kirişi
    if (hit.length === 1) {
      const h = hit[0], toRight = p.box.cx > h.tip.x;
      const nb = stems.filter(t => t !== h && (toRight ? t.tip.x > h.tip.x : t.tip.x < h.tip.x) && t.dir === h.dir)
        .sort((a, b) => Math.abs(a.tip.x - h.tip.x) - Math.abs(b.tip.x - h.tip.x))[0];
      if (nb && p.box.w >= 0.75 * Math.abs(nb.tip.x - h.tip.x) && inBeamZone(nb, L.y(nb.tip.x))) hit.push(nb);
    }
    // eğik çekilen kiriş ucunda kısa kalmış sapın ucunu ~1,4 aralığa kadar aşabilir (sap kirişe varmamış)
    // ikinci kiriş son sapa varmadan bırakılmış: son sapı aşıp sonraki sapa olan aralığın yarısına yakınını kaplıyorsa o sapa da değer
    if (hit.length >= 2 && p.box.w >= 1.2) {
      const last = hit.reduce((a, s) => (s.tip.x > a.tip.x ? s : a)), first = hit.reduce((a, s) => (s.tip.x < a.tip.x ? s : a));
      const side = (from, dx) => stems.filter(t => !hit.includes(t) && t.dir === from.dir && Math.sign(t.tip.x - from.tip.x) === dx)
        .sort((a, b) => Math.abs(a.tip.x - from.tip.x) - Math.abs(b.tip.x - from.tip.x))[0];
      const nr = side(last, 1), nl = side(first, -1);
      if (nr && L.r.x - last.tip.x >= 0.45 * (nr.tip.x - last.tip.x) && inBeamZone(nr, L.r.y, 2.2)) hit.push(nr);
      if (nl && first.tip.x - L.l.x >= 0.45 * (first.tip.x - nl.tip.x) && inBeamZone(nl, L.l.y, 2.2)) hit.push(nl);
      // çizginin tam altından/üstünden geçtiği sap: kısa saplı alçak notada ikinci kiriş başa çok yakın düşer
      // (başın ucundan 0,25 içeride kalma şartı yerine başa değmemesi yeter; tanıma kaydı 17.12: son 16'lık 8'lik çıkıyordu)
      for (const s of stems) {
        if (hit.includes(s) || s.dir !== hit[0].dir || s.tip.x < L.l.x - 0.1 || s.tip.x > L.r.x + 0.1) continue;
        const y = L.y(s.tip.x), ht = Math.min(...s.heads.map(h => h.box.minY)), hb = Math.max(...s.heads.map(h => h.box.maxY));
        if (s.dir === 'up' ? y > s.tip.y - 0.8 && y < ht - 0.05 : y < s.tip.y + 0.8 && y > hb + 0.05 && y > s.tip.y - 2.6) hit.push(s);
      }
    }
    if (hit.length >= 1) {
      for (const s of stems) {
        if (hit.includes(s) || s.dir !== hit[0].dir) continue;
        if (Math.abs(s.tip.x - L.l.x) > 0.6 && Math.abs(s.tip.x - L.r.x) > 0.6) continue;
        const over = s.dir === 'up' ? s.tip.y - L.y(Math.max(L.l.x, Math.min(L.r.x, s.tip.x))) : L.y(Math.max(L.l.x, Math.min(L.r.x, s.tip.x))) - s.tip.y;
        if (over >= 0.8 && over <= 1.4) hit.push(s);
      }
    }
    if (hit.length >= 2) { full.push({ p, L, hit }); used.add(p); }
    else if (hit.length === 1 && p.box.w <= 1.6) stubs.push({ p, s: hit[0] });
  }
  // ana kiriş (sap uçlarına en yakın, en dıştaki çizgi) grubun tamamını kapsar; el yazısında kısa kalmış olabilir
  // Yalnız birbirine bağlı kirişler (ortak sapa değen ya da yatayda üst üste binen) aynı gruptur: yan yana ayrı ayrı
  // çekilmiş kirişler ayrı gruplardır (kullanıcı kaydı 13.12: üç ayrı 8'lik çifti tek grupta 16'lık sanılıyordu)
  const clusters = [];
  for (const b of full) {
    const linked = clusters.filter(c => c.some(o => o.hit.some(s => b.hit.includes(s)) ||
      Math.min(o.L.r.x, b.L.r.x) - Math.max(o.L.l.x, b.L.l.x) >= 0.3));
    const merged = [b, ...linked.flat()];
    for (const c of linked) clusters.splice(clusters.indexOf(c), 1);
    clusters.push(merged);
  }
  for (const cl of clusters) if (cl.length >= 2) {
    const group = [...new Set(cl.flatMap(b => b.hit))];
    // en dıştaki: başlardan en uzak (yönlü uzaklık; kirişler sap uçlarının dışına çekilmiş olabilir, Apple kaydı K-BHZ3 10.12)
    const outer = b => b.hit.reduce((a, s) => a + (s.dir === 'up' ? b.L.y(s.tip.x) - s.tip.y : s.tip.y - b.L.y(s.tip.x)), 0) / b.hit.length;
    const main = cl.slice().sort((a, b) => outer(a) - outer(b))[0];
    const sameDir = group.every(s => s.dir === group[0].dir);
    if (sameDir) main.hit = group;
  }
  for (const b of full) beams.push(b.hit);
  // her sapa değen kiriş düzeyleri (sap ucuna uzaklık): aynı düzeyde üst üste binen iki parça tek kiriş sayılır
  const beamLevels = new Map();
  // aynı düzey = yakın uzaklık VE yatayda çoğunlukla farklı aralıkları kapsayan parçalar (aynı aralıktaki paralel çizgiler ayrı kiriştir)
  const overlapFrac = (a, b) => { const o = Math.min(a.r.x, b.r.x) - Math.max(a.l.x, b.l.x); return o / Math.max(0.1, Math.min(a.r.x - a.l.x, b.r.x - b.l.x)); };
  const addLevel = (st, d, L) => {
    const a = beamLevels.get(st) || [];
    if (!a.some(x => Math.abs(x.d - d) < 0.35 && (!x.L || !L || overlapFrac(x.L, L) < 0.5))) a.push({ d, L });
    beamLevels.set(st, a);
  };
  // yönlü uzaklık: sap ucundan başa doğru artı (ucun dışında kalan kiriş eksi)
  const inward = (st, y) => st.dir === 'up' ? y - st.tip.y : st.tip.y - y;
  for (const b of full) for (const st of b.hit) addLevel(st, inward(st, b.L.y(st.tip.x)), b.L);
  // kanca kiriş (ör. 32'lik): yalnız tek sapa değen kısa çizgi, o sap bir kiriş grubundaysa bir düzey ekler
  for (const { p, s } of stubs) if (beams.some(b => b.includes(s))) { beams.push([s]); used.add(p); addLevel(s, inward(s, lineOf(p).y(s.tip.x)) + 0.001, null); }
  // sapı unutulmuş baş: kirişli iki sap arasında, kirişin altında duran dolu baş o kirişin notasıdır
  for (const g of groups) {
    if (g.stem || !g.heads.some(h => h.filled)) continue;
    const cx = g.heads[0].box.cx;
    const fb = full.find(b => b.hit.length >= 2 && b.hit.some(s => s.tip.x < cx - 0.3) && b.hit.some(s => s.tip.x > cx + 0.3) &&
      b.hit.every(s => s.dir === b.hit[0].dir) && (b.hit[0].dir === 'up' ? b.L.y(cx) < g.heads[0].box.minY - 1 : b.L.y(cx) > g.heads[0].box.maxY + 1));
    if (!fb) continue;
    const span = full.filter(b => b.hit.every(s => s.dir === fb.hit[0].dir) && b.L.l.x < cx && b.L.r.x > cx);
    g.virt = { stems: fb.hit, levels: Math.max(1, span.length) };
  }

  // bayraklar
  for (const p of prims) {
    if (used.has(p) || !['curve', 'diag', 'short', 'hline', 'vline', 'restbar'].includes(p.kind) || p.f.maxDim > 4.2) continue;
    // uzun dikey parça bayrak değildir; ancak ayrı hamlede sap ucundan sağa aşağı açılarak inen uzun bayrak
    // (bazı yazarlar bayrağı sap boyunca çeker; HOMUS ölçümü 19.12) sayılır
    if (p.kind === 'vline' && p.box.h > 2.6 && !stems.some(s => longFlagArm(p, s, heads))) continue;
    // sap ucundaki küçük kuyruk (sapla aynı hamle) bayrak değil; ayrı hamledeki kısa bayrak sayılır
    // sapın tepesinden sağa aşağı kıvrılan kısa bayrak (uzun ve iki yöne açılan) kuyruk değildir (Kendini tanıt T-U4F285
    // 14.12, yakın zum: 0,65 genişliğinde tek hamle bayrak dörtlük sanılıyordu)
    const tailFlag = p.fromStemEnd && p.f.L >= 0.8 && p.box.w >= 0.45 && p.box.h >= 0.35;
    if (p.f.maxDim < (stems.some(t => t.prim.strokeIndex === p.strokeIndex) && !tailFlag ? 0.8 : 0.4)) continue;
    const s = stems.find(s => {
      // sapın üstünden geri gelen kalem (sap iki kez çizilmiş) bayrak değil
      if (p.box.maxX < s.sx + 0.35 && p.box.minX > s.sx - 0.45 && p.box.h > 2 * p.box.w) return false;
      // bayrak sapın sağına gider; aşağı saplıda bazı yazarlar sap dibinden sola kıvırır
      // sapla aynı hamlede sap dibinden sola yukarı kıvrılan uzun kuyruk (≥ 0,8 aralık geniş) da bayraktır (HOMUS ölçümü 19.12)
      const leftOk = s.dir === 'down' && boxDist(p.box, s.tip) < 0.6 && (p.box.minY > s.tip.y - 1.2 ||
        (p.fromStemEnd && p.strokeIndex === s.prim.strokeIndex && p.box.w >= 0.8 && p.box.maxX <= s.sx + 0.3 && p.box.minY > s.tip.y - 2.0));
      if (longFlagArm(p, s, heads)) return true;
      if (!(p.box.cx > s.sx - 0.2) && !leftOk) return false;
      if (p.fromStemEnd && p.strokeIndex === s.prim.strokeIndex) return true;
      // ikinci/üçüncü bayrak sapın daha aşağısından (yukarı saplıda) başlar: sapa değen, sağdaki parça
      // yatık sapta bayrağın hizasındaki sap x'i kullanılır
      const sxf = xAtY(s.prim, Math.min(Math.max(p.box.minY, s.prim.box.minY), s.prim.box.maxY));
      const onStem = p.box.cx > sxf + 0.1 && p.box.minX <= sxf + 0.45 && p.box.minX >= sxf - (p.box.maxX > sxf + 0.6 ? 0.8 : 0.4) &&
        (s.dir === 'up' ? p.box.minY >= s.tip.y - 0.5 && p.box.minY <= s.tip.y + 2.8 : p.box.maxY <= s.tip.y + 0.5 && p.box.maxY >= s.tip.y - 2.8) &&
        // kısa sapta başın yanında kalan parça (ör. başın üstünden ikinci kez geçilmesi) bayrak değil
        (s.dir === 'up' ? p.box.minY < s.prim.box.maxY - 0.3 : p.box.maxY > s.prim.box.minY + 0.3);
      if (onStem) return true;
      // sapı çapraz kesen kısa çizgi (bazı yazarlar bayrağı böyle atar); sap ucuna yakın bölümde
      const sxy = xAtY(s.prim, p.box.cy);
      const slash = ['diag', 'hline', 'short', 'curve'].includes(p.kind) && p.f.maxDim >= 0.6 && p.f.maxDim <= 1.7 && p.box.h < 1.2 &&
        p.box.minX < sxy - 0.1 && p.box.maxX > sxy + 0.1 &&
        (s.dir === 'up' ? p.box.cy > s.tip.y - 0.3 && p.box.cy < s.tip.y + 2.6 : p.box.cy < s.tip.y + 0.3 && p.box.cy > s.tip.y - 2.6) &&
        // kısa sapta başın yanındaki çizgi (ör. diyezin alt çizgisi) sapın dışında kalır: bayrak değil
        (s.dir === 'up' ? p.box.cy < s.prim.box.maxY - 0.3 : p.box.cy > s.prim.box.minY + 0.3);
      if (slash) return true;
      // sağda aşağı inen bayrak kolu (dikey parça), üst ucu sap ucunun hizasında
      if (s.dir === 'up' && p.kind === 'vline' && p.box.cx > s.sx + 0.3 && p.box.cx < s.sx + 1.7 &&
        Math.abs(p.box.minY - s.tip.y) < 0.8 && p.box.h < 0.8 * s.prim.box.h) return true;
      const near = boxDist(p.box, s.tip) < 0.9;
      const along = s.dir === 'up' ? p.box.minY < s.tip.y + 1.5 : p.box.maxY > s.tip.y - 1.5;
      return near && along;
    });
    // aynı hamlenin parçaları (ör. kıvrılan bayrağın yatay ve dikey kolu) tek bayrak sayılır
    if (s) { s.flagStrokes ||= new Set(); if (!s.flagStrokes.has(p.strokeIndex)) { s.flags++; s.flagStrokes.add(p.strokeIndex); } used.add(p); }
  }

  // noktalar
  const dots = new Map(), dotSeen = new Map(); // grup → sayılmış noktaların kutuları
  for (const p of prims) {
    if (used.has(p) || p.kind !== 'dot') continue;
    // sapla aynı hamledeki uç kuyruğu (kalem kalkarken) uzatma noktası değildir; nokta ayrı hamlede yazılır
    if (prims.some(v => (v.kind === 'vline' || v.stem) && v.strokeIndex === p.strokeIndex)) { used.add(p); continue; }
    // başka bir başın üstündeki nokta (o başı yazmadan önce kalemin değdiği yer) uzatma noktası değildir
    // (sapa göre yerleştirilmiş başın kutusu varsayımsaldır: mürekkebin kendi kutusuna bakılır)
    if (heads.some(h => { const b = h.promoted && h.pts ? bbox(h.pts) : h.box; return p.box.cx > b.minX - 0.1 && p.box.cx < b.maxX + 0.1 && p.box.cy > b.minY - 0.1 && p.box.cy < b.maxY + 0.1; })) { used.add(p); continue; }
    const g = groups.find(g => g.heads.some(h => p.box.cx - h.box.maxX > -0.1 && p.box.cx - h.box.maxX < 2.0 && Math.abs(p.box.cy - h.box.cy) < 1.0));
    if (!g) continue;
    used.add(p);
    // aynı noktanın üst üste iki hamlesi (kalem kopması ya da üzerinden geçme) tek noktadır; çift nokta yan yanadır
    // (Kendini tanıt T-U4F285 14.12: noktalı sekizlik çift noktalı sanıldı)
    const seen = dotSeen.get(g) || [];
    if (seen.some(b => Math.hypot(b.cx - p.box.cx, b.cy - p.box.cy) < 0.3)) continue;
    seen.push(p.box); dotSeen.set(g, seen);
    dots.set(g, Math.min(2, (dots.get(g) || 0) + 1));
  }

  // arızalar: baştan solda kalan, tamamı kullanılmamış çizgiler
  const accs = [];
  const leftover = new Map();
  prims.forEach(p => { if (!used.has(p)) leftover.set(p.strokeIndex, (leftover.get(p.strokeIndex) || []).concat([p])); });
  const minHeadX = Math.min(...heads.map(h => h.box.minX));
  const accStrokeIdx = [...leftover.keys()].filter(i => {
    const fullyLeft = prims.filter(p => p.strokeIndex === i).every(p => !used.has(p));
    const b = bbox(strokes[i]);
    if (!fullyLeft) return false;
    if (b.cx < minHeadX + 0.2) return true;
    // grubun ortasındaki arıza (ör. kirişli 16'lıkların üçüncüsüne natürel): sağında, yakında bir baş var, başlara değmiyor
    return heads.some(h => h.box.minX > b.maxX - 0.3 && h.box.minX - b.maxX < 1.6 && Math.abs(h.box.cy - b.cy) < 1.6 &&
      b.maxY > h.box.minY - 0.2 && b.minY < h.box.maxY + 0.2) &&
      !heads.some(h => h.box.minX < b.maxX - 0.15 && h.box.maxX > b.minX + 0.15 && h.box.minY < b.maxY && h.box.maxY > b.minY);
  });
  if (accStrokeIdx.length) {
    // x'e göre kümelere ayır (birden çok arıza olabilir)
    const clusters = [];
    for (const i of accStrokeIdx.sort((a, b) => bbox(strokes[a]).cx - bbox(strokes[b]).cx)) {
      const b = bbox(strokes[i]);
      const c = clusters.find(c => b.minX < c.box.maxX + 0.3 && Math.abs(b.cy - c.box.cy) < 2.5);
      if (c) { c.idx.push(i); c.box = unionBox([c.box, b]); } else clusters.push({ idx: [i], box: b });
    }
    for (const c of clusters) {
      // kalemin değdiği nokta ya da kısa çentik arıza değildir (şablon eşleşmesi küçük şekli büyütüp her arızaya benzetir);
      // tek hamlede düz bir çizgi (eğik çekilmiş sap) da arıza olamaz
      const cp = prims.filter(p => c.idx.includes(p.strokeIndex));
      if (Math.max(c.box.w, c.box.h) < 0.8 || c.box.h < 0.6) continue;
      if (c.idx.length === 1 && cp.length === 1 && cp[0].f.straight >= 0.7 && reversals(cp[0].pts, 'x', 0.15) === 0) continue;
      const res = classifyAccidental(c.idx.map(i => strokes[i]), cp, ctx);
      if (res) {
        const ry = accRefY(res.name, c.box);
        let bestH = null, bd = Infinity;
        for (const h of heads) {
          if (h.box.cx <= c.box.cx) continue;
          const d = Math.abs(h.box.cy - ry) + 0.2 * (h.box.cx - c.box.maxX);
          if (d < bd) { bd = d; bestH = h; }
        }
        if (bestH && bd < 2) accs.push({ head: bestH, acc: res.name, ink: c.idx.map(i => strokes[i]) });
      }
    }
  }

  // notaları oluştur
  const notes = groups.map(g => {
    const filled = g.heads.some(h => h.filled);
    const hasStem = !!g.stem || !!g.virt;
    const flags = g.stem ? g.stem.flags : g.virt ? g.virt.levels : 0;
    const x = g.heads.reduce((a, h) => a + h.box.cx, 0) / g.heads.length;
    return {
      type: 'note',
      x,
      // çarpma adayı: küçük baş(lar) ve kısa sap
      // çarpma adayı: küçük baş + kısa sap; ama asıl notayla aynı kirişteki nota çarpma değildir
      _small: !!g.stem && g.stem.prim.box.h < 2.7 && g.heads.every(h => Math.max(h.box.w, h.box.h) < 0.85) &&
        !beams.some(b => b.length >= 2 && b.includes(g.stem)),
      _sl: g.stem ? g.stem.prim.box.h : 0,
      _hs: Math.max(...g.heads.map(h => (h.f ? h.f.maxDim : Math.max(h.box.w, h.box.h)))),
      heads: g.heads.map(h => {
        const a = accs.find(a => a.head === h);
        const p = headPos(h);
        return a ? { p, acc: a.acc, accInk: inkOf(a.ink) } : { p, acc: null };
      }),
      // aynı grupta çizilen her kiriş bir bayrak gibi süreyi yarıya indirir (1 kiriş = sekizlik, 2 = onaltılık)
      dur: durFromFlags(filled || !!(g.stem && beams.some(b => b.includes(g.stem))), hasStem, flags + (g.stem ? (beamLevels.get(g.stem) || []).length : 0)),
      dots: dots.get(g) || 0,
      hasStem,
      _stem: g.stem,
      _virt: g.virt,
    };
  }).sort((a, b) => a.x - b.x);

  // aynı notaları bağlayan birden çok kiriş tek kiriş grubudur
  // kirişler ortak notası olan tek bir gruptur (ana kiriş + alt kirişler)
  const beamOps = [];
  for (const hit of beams.filter(b => b.length >= 2)) {
    const grp = notes.filter(n => hit.includes(n._stem) || (n._virt && n._virt.stems.some(s => hit.includes(s))));
    const ov = beamOps.find(b => b.some(n => grp.includes(n)));
    if (ov) grp.forEach(n => { if (!ov.includes(n)) ov.push(n); }); else beamOps.push(grp);
  }
  beamOps.forEach(b => b.sort((a, c) => a.x - c.x));
  notes.forEach(n => { delete n._stem; delete n._virt; });

  // çarpma kipi (araç çubuğundaki düğme): yazılan bütün notalar çarpmadır; sağdaki mevcut notaya bağlanır,
  // sağda nota yoksa asıl notanın yazılmasını bekler
  if (ctx.graceMode && notes.length) {
    const xs = notes.map(n => n.x), lastX = Math.max(...xs);
    const graces = notes.flatMap(n => n.heads.map(h => ({ p: h.p, acc: h.acc || null })));
    const cand = (ctx.notes || []).filter(m => m.x > lastX + 0.3 && m.x - lastX < 3.8).sort((a, b) => a.x - b.x)[0];
    return cand ? { ops: [{ op: 'addGrace', id: cand.id, graces }], label: 'Çarpma' }
      : { ops: [{ op: 'pendingGrace', x: Math.min(...xs), xEnd: lastX, graces }], label: 'Çarpma — sağına asıl notayı yazın' };
  }
  // Kalemle çarpma yalnız Çarpma düğmesi açıkken yazılır (kullanıcı kararı 14.12): küçük ya da kısa saplı yazılmış nota
  // normal yazımda çarpma sayılmaz (kısa saplı ilk nota çarpma sanılıyordu). Bu yüzden boy karşılaştırması yapılmaz.
  const ops = [];
  notes.forEach(n => { delete n._small; delete n._sl; delete n._hs; });

  // akor: mevcut bir notanın hizasına (üstüne/altına) sonradan yazılan baş o notaya eklenir
  const merged = [];
  for (const n of notes) {
    // aynı hizada; ya da ikili aralıkta (komşu perde) yana kaydırılarak yazılmış
    const host = (ctx.notes || []).find(e => Math.abs(e.x - n.x) < 0.9 ||
      (Math.abs(e.x - n.x) < 1.6 && n.heads.some(h => e.heads.some(k => Math.abs(k.p - h.p) === 1))));
    if (!host) continue;
    const fresh = n.heads.filter(h => !host.heads.some(k => k.p === h.p));
    if (fresh.length) ops.push({ op: 'addHeads', id: host.id, heads: fresh });
    merged.push(n);
  }
  const rest = notes.filter(n => !merged.includes(n));
  if (rest.length) ops.unshift({ op: 'addNotes', notes: rest, beams: beamOps.map(b => b.filter(n => rest.includes(n))).filter(b => b.length >= 2) });
  if (!ops.length) return { ops: [], label: 'Bu ses akorda zaten var' };
  const label = ops.some(o => o.op === 'addGrace') && !rest.length && !merged.length ? 'Çarpma' :
    !rest.length ? 'Akora eklendi' : rest.length === 1 && !merged.length ? describeNote(rest[0]) + (rest[0].graces ? ' + çarpma' : '') : `${rest.length} nota`;
  return { ops, label };
}

const DUR_NAMES = { w: 'Birlik', h: 'İkilik', q: 'Dörtlük', '8': 'Sekizlik', '16': 'Onaltılık', '32': 'Otuzikilik' };
export function describeNote(n) {
  return `${DUR_NAMES[n.dur]}${n.dots ? ' noktalı' : ''}${n.heads.length > 1 ? ' akor' : ''}`;
}

/**
 * Sapsız (yalnız başı yazılmış) notalara sonradan çekilen saplar ve kirişleri. Her sap ayrı bir sapsız notanın başına
 * değmeli; kalan çizgiler sap uçlarını birleştiren kiriş(ler) olmalı. Döndürür: modify (+ beam) işlemleri ya da null
 */
function stemsOntoStemless(prims, notes) {
  const bare = (notes || []).filter(n => !n.hasStem && n.dur === 'q' && n.heads && n.heads.length); // birlik sapsızdır, arızası yanına yazılır
  if (!bare.length) return null;
  const parts = prims.filter(p => !(p.kind === 'dot' || p.f.maxDim < 0.45));
  const isStem = p => p.kind === 'vline' || ((p.kind === 'short' || (p.kind === 'curve' && p.f.straight > 0.8)) && p.box.h >= 0.9 && p.box.w <= 0.5 * p.box.h);
  const stems = parts.filter(isStem);
  if (!stems.length) return null;
  // porteyi boydan geçen çizgi ölçü çizgisidir
  if (stems.some(v => v.box.minY <= 0.3 && v.box.maxY >= 3.7)) return null;
  const used = new Map(); // sap -> {n, dir, tip}
  for (const v of stems) {
    let hit = null;
    for (const n of bare) {
      if ([...used.values()].some(u => u.n === n)) continue;
      for (const h of n.heads) {
        const hb = { minX: h.x - HEAD_RX, maxX: h.x + HEAD_RX, minY: h.y - 0.45, maxY: h.y + 0.45, cx: h.x, cy: h.y };
        // kısa sap (≥ 0,9 aralık) da olur; bu yazar aşağı sapı da başın sağından indirir: sapın bir ucu başa değmeli
        const inX = v.box.cx >= hb.minX - 0.5 && v.box.cx <= hb.maxX + 0.5;
        const dir = !inX ? null
          : v.box.maxY >= hb.minY - 0.3 && v.box.maxY <= hb.maxY + 0.5 && v.box.minY < hb.minY - 0.6 ? 'up'
            : v.box.minY <= hb.maxY + 0.3 && v.box.minY >= hb.minY - 0.5 && v.box.maxY > hb.maxY + 0.6 ? 'down' : null;
        if (dir) { hit = { n, dir, tip: { x: v.box.cx, y: dir === 'up' ? v.box.minY : v.box.maxY } }; break; }
      }
      if (hit) break;
    }
    if (!hit) return null;
    used.set(v, hit);
  }
  const lines = parts.filter(p => !stems.includes(p));
  const levels = {};
  // tek sap + bayrak(lar) (+ uzatma noktası): önce başı, sonra sapı bayrağıyla yazan (Kendini tanıt T-U4F285 14.12:
  // noktalı sekizliğin sonradan çekilen bayraklı sapı dörtlük sus sanılıyordu)
  if (stems.length === 1 && lines.length && lines.length <= 3) {
    const [v] = stems, u = used.get(v);
    const flag = p => ['curve', 'diag', 'hline', 'short'].includes(p.kind) && p.box.cx > u.tip.x &&
      ((p.fromStemEnd && p.strokeIndex === v.strokeIndex) || boxDist(p.box, u.tip) < 0.9) &&
      (u.dir === 'up' ? p.box.minY < u.tip.y + 1.5 : p.box.maxY > u.tip.y - 1.5);
    if (lines.every(flag)) {
      const n = Math.min(3, new Set(lines.map(p => p.strokeIndex === v.strokeIndex ? -1 : p.strokeIndex)).size);
      const h = u.n.heads[0], hx = h.x + HEAD_RX;
      const dots = prims.filter(p => p.kind === 'dot' && p.box.maxDim <= 0.45 && p.box.cx - hx > -0.1 && p.box.cx - hx < 2.0 && Math.abs(p.box.cy - h.y) < 1.0);
      const changes = { hasStem: true, dur: ['8', '16', '32'][n - 1] };
      if (dots.length) changes.dots = 1;
      return { ops: [{ op: 'modify', id: u.n.id, changes }], label: 'Bayraklı sap eklendi' };
    }
  }
  if (lines.length) {
    if (stems.length < 2 || lines.length > 3) return null;
    const tips = [...used.values()];
    for (const p of lines) {
      if (!(['hline', 'diag', 'restbar'].includes(p.kind) || (p.kind === 'curve' && p.f.straight > 0.75)) || p.box.w < 0.6 || p.box.h >= Math.max(1.0, 0.6 * p.box.w)) return null;
      const [l, r] = lineEnds(p);
      const lineY = x => l.y + (r.y - l.y) * (x - l.x) / Math.max(0.01, r.x - l.x);
      // diyez / natürel: çizgi sapları ortadan keser; kiriş sap ucundadır
      if (stems.some(v => { const y = lineY(v.box.cx); return v.box.cx > l.x + 0.1 && v.box.cx < r.x - 0.1 && y > v.box.minY + 0.25 * v.box.h && y < v.box.maxY - 0.25 * v.box.h; })) return null;
      const hit = tips.filter(u => u.tip.x >= l.x - 0.6 && u.tip.x <= r.x + 0.6 && Math.abs(lineY(u.tip.x) - u.tip.y) < 1.2);
      if (!hit.length) return null;
      for (const u of hit) levels[u.n.id] = (levels[u.n.id] || 0) + 1;
    }
    // kiriş bütün sapları birleştirmeli
    if (tips.some(u => !levels[u.n.id])) return null;
  }
  const ops = [...used.values()].map(u => ({ op: 'modify', id: u.n.id, changes: { hasStem: true, dur: 'q' } }));
  if (lines.length) ops.push({ op: 'beam', ids: [...used.values()].map(u => u.n.id), levels });
  return { ops, label: lines.length ? 'Sap ve kiriş eklendi' : 'Sap eklendi' };
}

/** Uzatma noktasının ait olduğu nota: başın sağında (2 aralık içinde), aynı yükseklikte en yakın baş */
function dotTarget(dot, notes, minDx = -0.2) {
  const d = dot.box;
  let best = null, bd = Infinity;
  for (const n of notes || []) {
    for (const h of n.heads) {
      const dx = d.cx - (h.x + HEAD_RX);
      if (dx > minDx && dx < 2.0 && Math.abs(d.cy - h.y) < 1.0 && dx < bd) { bd = dx; best = n; }
    }
  }
  return best;
}

function interpretWithoutHeads(prims, strokes, gbox, ctx) {
  const pd = ctx.pd;
  const notes = ctx.notes;

  // tek dikey çizgi: mevcut sapsız notaya sap
  const nonDot = prims.filter(p => p.kind !== 'dot');
  // sapın ucundaki kalem kalkış/iniş beneği sapın parçasıdır (Kendini tanıt T-U4F285 14.12: birlik notaya sonradan
  // çekilen sap, ucundaki benek yüzünden eklenmiyor, ikilik nota birlik kalıyordu)
  const tipDot = d => nonDot.length === 1 && d.box.maxDim < 0.2 && Math.abs(d.box.cx - nonDot[0].box.cx) < 0.4 &&
    (Math.abs(d.box.cy - nonDot[0].box.maxY) < 0.4 || Math.abs(d.box.cy - nonDot[0].box.minY) < 0.4);
  if (nonDot.length === 1 && nonDot[0].kind === 'vline' && prims.every(p => p === nonDot[0] || (p.kind === 'dot' && tipDot(p)))) {
    const v = nonDot[0];
    for (const n of notes) {
      if (n.hasStem) continue;
      for (const h of n.heads) {
        const hb = { minX: h.x - HEAD_RX, maxX: h.x + HEAD_RX, minY: h.y - 0.45, maxY: h.y + 0.45, cx: h.x, cy: h.y };
        if (stemFits(v, { box: hb }, 0.9)) {
          const dur = n.dur === 'w' ? 'h' : n.dur;
          return { ops: [{ op: 'modify', id: n.id, changes: { hasStem: true, dur } }], label: 'Sap eklendi' };
        }
      }
    }
  }

  // önce başları yazıp saplara geçmeden duraklayan yazar: başlar sapsız dörtlük olarak tanınmıştı; sonra çekilen
  // saplar (ve kirişleri) o notalara eklenir (veri toplama K-RWM8 13.12: tek sap "dörtlük sus", sap + kiriş yeni nota sanılıyordu)
  {
    const sb = stemsOntoStemless(prims, notes);
    if (sb) return sb;
  }

  // zaten sapı olan notanın üstünden çizilen sap → yok say (ölçü çizgisi sanılmasın)
  if (nonDot.length === 1 && nonDot[0].kind === 'vline') {
    const v = nonDot[0];
    const onStem = notes.some(n => n.tip && n.heads.some(h =>
      v.box.h >= 2.2 && Math.abs(v.box.cx - n.tip.x) < 0.6 && v.box.minY < Math.max(h.y, n.tip.y) && v.box.maxY > Math.min(h.y, n.tip.y)));
    if (onStem) return { ops: [], label: 'Sap zaten var' };
  }

  // ölçü çizgisi
  const vls = prims.filter(p => p.kind === 'vline');
  // çizginin ucundaki küçük kuyruk (kalem kalkarken) yok sayılır
  const tail = p => p.kind !== 'vline' && p.f.maxDim < 0.7 && vls.some(v => (p.strokeIndex === v.strokeIndex || p.kind === 'dot') &&
    Math.abs(p.box.cx - v.box.cx) < 0.6 && (Math.abs(p.box.cy - v.box.minY) < 0.6 || Math.abs(p.box.cy - v.box.maxY) < 0.6));
  const dotsP = prims.filter(p => p.kind === 'dot' && !tail(p));
  // aynı yerden birkaç kez geçilmiş (kalınlaştırılmış) çizgiler tek çizgidir
  const cols = [];
  for (const v of vls.slice().sort((a, b) => a.box.cx - b.box.cx)) {
    const c = cols[cols.length - 1];
    if (c && v.box.cx - c.cx < 0.3) { c.n++; c.cx = (c.cx * (c.n - 1) + v.box.cx) / c.n; } else cols.push({ cx: v.box.cx, n: 1 });
  }
  if (vls.length && vls.length + dotsP.length + prims.filter(tail).length === prims.length && cols.length <= 2) {
    const covers = vls.every(v => Math.min(v.box.maxY, 4) - Math.max(v.box.minY, 0) >= 2.5);
    if (covers) {
      const x = vls.reduce((a, v) => a + v.box.cx, 0) / vls.length;
      let kind = cols.length === 2 ? 'double' : 'single';
      for (const d of dotsP) if (d.box.cy > 0.6 && d.box.cy < 3.4) kind = repeatKind(kind === 'double' || kind === 'single' ? 'none' : kind, d.box.cx < x ? 'end' : 'start');
      const labels = { single: 'Ölçü çizgisi', double: 'Çift ölçü çizgisi', repStart: 'Tekrar başı', repEnd: 'Tekrar sonu', repBoth: 'Tekrar sonu ve başı' };
      return { ops: [{ op: 'addSymbol', symbol: { type: 'bar', x, kind } }], label: labels[kind] };
    }
  }

  // bağ / legato yayı süslemeden önce: tek kavis (y yönünde en çok bir dönüş; mordan zikzağı ve grupetto daha çok döner)
  // iki notayı birleştiriyorsa süsleme sanılmasın. Kalem kaymasından kalan minik noktalar sayılmaz.
  {
    let main = strokes.filter(s => { const b = bbox(s); return Math.max(b.w, b.h) > 0.25; });
    // kalem kalkıp yayın başı (ya da sonu) ayrı kısa bir hamle olmuşsa uç uca ekle
    if (main.length === 2) { const j = joinArcPieces(main); if (j) main = [j]; }
    if (main.length === 1 && reversals(resample(main[0], 0.05), 'y', 0.12) <= 1) {
      const arc = recognizeArc(main[0], bbox(main[0]), ctx);
      if (arc) return arc;
    }
  }

  // süsleme işareti (notanın üstünde)
  {
    const orn = recognizeOrnament(strokes, gbox, ctx);
    if (orn) return orn;
  }

  // bağ / legato yayı
  if (strokes.length === 1 && prims.every(p => ['curve', 'hline', 'diag', 'restbar', 'short'].includes(p.kind))) {
    const arc = recognizeArc(strokes[0], gbox, ctx);
    if (arc) return arc;
  }

  // arıza / sus ön değerlendirmesi
  let pres = null;
  // arıza ve sus dar ve uzundur: tek hamlelik geniş, yassı çizim (ör. uzun legato yayı) arıza sayılmaz
  if (gbox.h >= 1.0 && !(strokes.length === 1 && gbox.w > Math.max(2.6, 1.6 * gbox.h))) {
    const acc = classifyAccidental(strokes, prims, ctx);
    if (!acc && ctx.aeuHint) return { ops: [], label: null }; // AEU arızası, sistem Batı → uygulama uyarır
    let rest = pd.recognize(strokes, ['qrest', 'erest', 'srest']);
    // otuzikilik sus (üç kol) ancak açıkça daha iyi eşleşirse: diğer suslarla kolay karışır
    { const t = pd.recognize(strokes, ['trest']); if (t && (!rest || t.score < rest.score * 0.9)) rest = t; }
    // tek hamlede yazılmış onaltılık/otuzikilik susta kalem her kancada sola dönüp geri gelir; tek kanca → sekizlik
    if (strokes.length === 1 && rest && ['srest', 'trest'].includes(rest.name) && reversals(resample(strokes[0], 0.08), 'x', 0.15) <= 2) {
      const e = pd.recognize(strokes, ['erest']); if (e && e.score < PD_THRESHOLD * 1.3) rest = e;
    }
    // ayrı çizilmiş kanca sayısı: sekizlik/onaltılık/otuzikilik sus en az bu kadar kollu olmalı
    // (kalemin kâğıda değip kalkmasıyla oluşan noktacık kanca sayılmaz)
    // eğik gövdede üstteki kancalar grubun ortasının sağında kalır: kanca, gövdenin KENDİ hizasındaki x'inin solundadır (HOMUS ölçümü 19.12)
    const tallest = strokes.length >= 2 ? strokes.slice().sort((a, b) => bbox(b).h - bbox(a).h)[0] : null;
    const tb = tallest && bbox(tallest), tq = tallest && resample(tallest, 0.08);
    const bodyX = y => tq.reduce((a, q) => (Math.abs(q.y - y) < Math.abs(a.y - y) ? q : a)).x;
    let hooks = strokes.length >= 2 ? strokes.filter(st => { const b = bbox(st); return Math.max(b.w, b.h) >= 0.15 && b.h < 0.45 * gbox.h &&
      ((b.cx < gbox.cx + 0.1 * gbox.w && b.maxX < gbox.maxX - 0.12 * gbox.w) ||
       (st !== tallest && tb.h > 0.6 * gbox.h && tb.h >= 1.5 && !strokes.some(o => o !== tallest && bbox(o).h > 0.6 * tb.h) && b.cy >= tb.minY - 0.3 && b.cy <= tb.maxY && b.cx < bodyX(b.cy) + 0.1 && b.maxX < bodyX(b.cy) + 0.6)); }).length : 0;
    if (hooks >= 1) {
      // ana çizginin tepesinde de kanca olabilir (kalem sola kıvrılıp sağa döner)
      const main = strokes.slice().sort((a, b) => bbox(b).h - bbox(a).h)[0], mb = bbox(main);
      const top = resample(main, 0.08).filter(q => q.y < mb.minY + 0.3 * mb.h);
      if (mb.h > 0.6 * gbox.h && top.length > 3 && reversals(top, 'x', 0.15) >= 1) hooks++;
    }
    if (rest && ['erest', 'srest', 'trest'].includes(rest.name) && hooks >= 2) {
      const want = hooks >= 3 ? 'trest' : hooks === 2 ? 'srest' : null;
      if (want && want !== rest.name) { const r2 = pd.recognize(strokes, [want]); if (r2 && r2.score < PD_THRESHOLD * 1.3) rest = r2; }
    }
    // sapı olmayan (dikey çizgisiz) şekil arıza olamaz: bütün AEU/Batı arızalarında sap var
    const stemless = !prims.some(p => p.kind === 'vline' || p.stem || (p.kind === 'short' && p.box.h >= 0.9));
    // kalemin değip kalkmasından kalan noktacıklar sayılmaz: tek asıl hamle de zikzak sayılır
    const mainSt = strokes.filter(st => { const b = bbox(st); return Math.max(b.w, b.h) >= 0.2; });
    const zz = mainSt.length === 1 ? zigzagTurns(resample(mainSt[0], 0.1), 0.15) : { n: 0, span: 0 };
    const zigzag = mainSt.length === 1 && gbox.h >= 1.4 * gbox.w && zz.n >= 3;
    // tek hamle, boydan boya zikzak → dörtlük sus. Sekizlik susun dönüşleri yalnız tepedeki kancada toplanır.
    const tallZig = zz.n >= 3 && zz.span >= 0.5 * gbox.h && gbox.h >= 0.8 * gbox.w;
    if (((zigzag && gbox.h >= 1.8 * gbox.w) || tallZig) && rest && rest.name !== 'qrest') { const q = pd.recognize(strokes, ['qrest']); if (q && q.score < PD_THRESHOLD * 1.5 && q.score < rest.score * 1.6) rest = q; }
    // birden çok ayrı kanca + tek uzun çizgi: kollu sus (arızanın çizgileri sapı keser, yapısal tanınır)
    const hooked = hooks >= 2 && rest && rest.name !== 'qrest';
    // sapsız, boydan boya zikzaklı iri dörtlük sus arıza değildir (veri toplama K-3RJY 11.12 ve K-FV6E: büyük mücenneb bemolü/diyez sanılıyordu)
    const bigZigRest = stemless && tallZig && gbox.h >= 3 && rest && rest.name === 'qrest' && rest.score < PD_THRESHOLD * 1.08;
    if (acc && !acc.structural && rest && rest.score < PD_THRESHOLD * 1.3 && ((stemless && rest.score <= acc.score * 1.15) || zigzag || hooked || bigZigRest)) pres = { ...rest, kind: 'rest' };
    else if (zigzag && !acc && rest && rest.name === 'qrest') pres = { ...rest, kind: 'rest' };
    else if (acc && (acc.structural || !rest || acc.score <= rest.score)) pres = { ...acc, kind: 'acc' };
    else if (rest && rest.score < PD_THRESHOLD) pres = { ...rest, kind: 'rest' };
  }
  const keyZone = inKeyZone(gbox, ctx);
  const confidentAcc = pres && pres.kind === 'acc' && (pres.structural || pres.score < PD_THRESHOLD * 0.65) &&
    (keyZone || notes.some(n => n.heads.some(h => h.x > gbox.maxX && h.x - gbox.maxX < 3.5 && Math.abs(h.y - accRefY(pres.name, gbox)) < 1.2)));

  // kiriş(ler): mevcut sap uçlarını birleştiren 1–3 çizgi (birlikte çekilmiş ikinci/üçüncü kiriş, kısa kanca kiriş)
  {
    const beamOp = recognizeBeamLines(prims, notes);
    if (beamOp) return beamOp;
    // uzatma noktası + kanca kiriş birlikte yazılmış (noktalı sekizlik + onaltılık; veri toplama K-RWM8 13.12:
    // nokta ve kısa kiriş bir grupta "dörtlük sus" sanılıyordu)
    const dts = prims.filter(p => p.kind === 'dot'), lines = prims.filter(p => p.kind !== 'dot');
    if (dts.length === 1 && lines.length >= 1) {
      // yalnız tek kanca kiriş; nokta aynı kirişteki soldaki notaya (noktalı + onaltılık)
      const bo = lines.length === 1 ? recognizeBeamLines(lines, notes) : null, ids = bo ? bo.ops[0].ids : [];
      const sn = ids.length === 1 ? notes.find(n => n.id === ids[0]) : null;
      const dn = sn && sn.beam && dotTarget(dts[0], notes, -0.45); // nokta başın sağ üstüne, biraz içeri de yazılabilir
      if (dn && dn !== sn && dn.beam === sn.beam && dn.x < sn.x && dts[0].box.cx < sn.x) return { ops: [...bo.ops, { op: 'modify', id: dn.id, changes: { dots: Math.min(2, (dn.dots || 0) + 1) } }], label: bo.label + ' ve nokta' };
    }
  }

  // bayrak (mevcut sap ucuna)
  if (!confidentAcc && gbox.h <= 3.6 && gbox.w <= 2.5 && prims.every(p => p.kind !== 'head')) {
    let best = null, bd = Infinity;
    for (const n of notes) {
      if (!n.tip || n.beam) continue;
      const d = boxDist(gbox, n.tip);
      const rightOf = gbox.cx > n.tip.x - 0.2;
      const along = n.stemDir === 'up' ? gbox.minY < n.tip.y + 1.5 : gbox.maxY > n.tip.y - 1.5;
      if (d < 1.1 && rightOf && along && d < bd) { bd = d; best = n; }
    }
    if (best) {
      const strokesCount = prims.filter(p => p.kind !== 'dot').length || 1;
      const idx = Math.min(DURS.length - 1, Math.max(DURS.indexOf(best.dur), 2) + strokesCount);
      return { ops: [{ op: 'modify', id: best.id, changes: { dur: DURS[idx] } }], label: DUR_NAMES[DURS[idx]] + ' yapıldı' };
    }
  }

  // tekrar noktaları (ölçü çizgisinin hemen yanında, porte ortasında)
  if (prims.length && prims.length <= 2 && prims.every(p => p.kind === 'dot')) {
    const d = prims[0].box;
    // üst üste iki nokta (porte ortasının iki yanında) açıkça tekrar işaretidir: ölçü çizgisi biraz daha uzakta da olabilir
    // (Samsung kaydı 11.12: çizgiden ~1,5 aralık uzağa yazılan noktalar dörtlük sus sanılıyordu)
    const pair = prims.length === 2 && Math.abs(prims[0].box.cx - prims[1].box.cx) < 0.6 && Math.abs(prims[0].box.cy - prims[1].box.cy) > 0.5 &&
      Math.abs(prims[0].box.cy - prims[1].box.cy) < 1.8 && Math.min(prims[0].box.cy, prims[1].box.cy) > 0.4 && Math.max(prims[0].box.cy, prims[1].box.cy) < 3.6;
    const tol = pair ? 2.2 : 1.1;
    const between = b => (ctx.notes || []).some(n => (n.x - d.cx) * (n.x - b.x) < 0 && Math.abs(n.x - d.cx) > 0.3);
    const bar = (ctx.barsInfo || []).filter(b => Math.abs(d.cx - b.x) < tol && d.cy > 0.6 && d.cy < 3.4 && (Math.abs(d.cx - b.x) < 1.1 || !between(b)))
      .sort((a, b) => Math.abs(d.cx - a.x) - Math.abs(d.cx - b.x))[0];
    const headClose = notes.some(n => n.heads.some(h => { const dx = d.cx - (h.x + HEAD_RX); return dx > -0.2 && dx < Math.abs(d.cx - (bar ? bar.x : 1e9)) && Math.abs(d.cy - h.y) < 0.8; }));
    if (bar && !headClose) {
      const kind = repeatKind(bar.kind, d.cx < bar.x ? 'end' : 'start');
      return { ops: [{ op: 'modify', id: bar.id, changes: { kind } }], label: kind === 'repStart' ? 'Tekrar başı' : kind === 'repEnd' ? 'Tekrar sonu' : 'Tekrar sonu ve başı' };
    }
    // ölçü çizgisi yoksa iki nokta sus ya da nota değildir
    if (pair && !headClose) return { ops: [], label: 'Tekrar noktaları: ölçü çizgisinin hemen yanına yazın' };
  }

  // nokta (uzatma noktası)
  if (prims.length === 1 && prims[0].kind === 'dot') {
    const best = dotTarget(prims[0], notes);
    if (best) return { ops: [{ op: 'modify', id: best.id, changes: { dots: Math.min(2, (best.dots || 0) + 1) } }], label: 'Nokta eklendi' };
    return { ops: [], label: '' };
  }

  // tam / yarım sus (kısa kalın yatay)
  // tek parça ya da birkaç hamlede doldurulmuş yassı dikdörtgen
  const flatBlock = strokes.length <= 4 && gbox.h <= 0.9 && gbox.w >= 0.7 && gbox.w <= 2.6 && gbox.w >= 1.6 * gbox.h &&
    prims.every(p => !['vline', 'head'].includes(p.kind)) && strokes.reduce((a, s) => a + len(s), 0) >= 2.2 * gbox.w;
  const rb = flatBlock || (prims.length === 1 && (prims[0].kind === 'restbar' || (prims[0].kind === 'hline' && gbox.w <= 2.2 && gbox.w >= 0.7)));
  if (rb && gbox.cy > 0.4 && gbox.cy < 3.6) {
    // tam sus 4. çizgiden (y=1) aşağı sarkar, yarım sus 3. çizginin (y=2) üstüne oturur
    const dur = gbox.cy < 1.5 ? 'w' : 'h';
    return { ops: [{ op: 'addSymbol', symbol: { type: 'rest', x: gbox.cx, dur } }], label: dur === 'w' ? 'Birlik sus' : 'İkilik sus' };
  }

  // arıza ya da sus
  if (pres) {
    if (pres.kind === 'acc') {
      const ry = accRefY(pres.name, gbox);
      const name = accLabel(pres.name, ctx.system);
      let best = null, bh = null, bd = Infinity;
      for (const n of notes) {
        for (const h of n.heads) {
          const dx = h.x - gbox.maxX;
          if (dx < -0.3 || dx > 3.5) continue;
          const d = Math.abs(h.y - ry) + 0.2 * dx;
          if (Math.abs(h.y - ry) < 1.2 && d < bd) { bd = d; best = n; bh = h; }
        }
      }
      if (best) {
        return { ops: [{ op: 'setAcc', id: best.id, p: bh.p, acc: pres.name }], label: name };
      }
      // satır başında (anahtarın hemen sağında ya da mevcut donanımın yanında) → donanım
      if (keyZone) return { ops: [{ op: 'keysig', x: gbox.minX, p: posFromY(ry), acc: pres.name }], label: 'Donanım: ' + name };
      return { ops: [{ op: 'pendingAcc', acc: pres.name, x: gbox.maxX, y: ry }], label: name + ' (notayı bekliyor)' };
    }
    if (pres.kind === 'rest' && gbox.cy > -0.5 && gbox.cy < 4.5) {
      const dur = { qrest: 'q', erest: '8', srest: '16', trest: '32' }[pres.name];
      return { ops: [{ op: 'addSymbol', symbol: { type: 'rest', x: gbox.cx, dur } }], label: DUR_NAMES[dur] + ' sus' };
    }
  }

  return { ops: [], label: null };
}

/** Arıza çizgilerini kısaltılmış biçimde sakla (düzeltilince öğrenmek için) */
export function inkOf(strokes) {
  return strokes.map(s => resample(s, 0.08).map(p => [Math.round(p.x * 100) / 100, Math.round(p.y * 100) / 100]));
}

/** Bekleyen arızaları yeni notalara uygula. Uygulananları listeden çıkarır. */
export function applyPending(notes, pending) {
  for (let i = pending.length - 1; i >= 0; i--) {
    const pa = pending[i];
    for (const n of notes) {
      const h = n.heads.find(h => {
        const hy = yFromPos(h.p);
        return n.x > pa.x - 0.3 && n.x - pa.x < 3.5 && Math.abs(hy - pa.y) < 1.2;
      });
      if (h) { h.acc = pa.acc; if (pa.ink) h.accInk = pa.ink; pending.splice(i, 1); break; }
    }
  }
}

