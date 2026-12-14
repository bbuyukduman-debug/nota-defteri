// Ölçü sonunda topluca tanıma (isteğe bağlı yazım biçimi, StaffPad'deki gibi):
// ölçüye yazılan mürekkep bekler; boş bir yere dokununca ya da başka ölçüye yazmaya başlayınca
// ölçünün bütün mürekkebi, yazıldığı sırayla, şimdiki tanımadaki gibi gruplara ayrılıp tanınır.

export const TAP_LEN = 0.3;   // dokunuş sayılan en uzun çizgi (porte aralığı)
export const TAP_MS = 350;    // dokunuş sayılan en uzun süre
export const FAR_TAP = 3.5;   // bekleyen mürekkebe bundan uzak dokunuş: "tanı" (yakınındaki nokta / staccato olabilir)
export const OPEN_GAP = 5;    // açık son ölçüde mürekkebin bu kadar sağından başlayan çizgi: yeni ölçü sayılır
export const GROUP_GAP = 2.5; // şimdiki tanımadaki grup aralığı (app.js addStrokeToGroup)

export function pathLen(pts) {
  let l = 0;
  for (let i = 1; i < pts.length; i++) l += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
  return l;
}
export function isTap(pts, ms) { return pathLen(pts) < TAP_LEN && ms < TAP_MS; }

export function boxOf(pts) {
  const xs = pts.map(p => p.x), ys = pts.map(p => p.y);
  return { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) };
}
export function unionBox(boxes) {
  return {
    minX: Math.min(...boxes.map(b => b.minX)), maxX: Math.max(...boxes.map(b => b.maxX)),
    minY: Math.min(...boxes.map(b => b.minY)), maxY: Math.max(...boxes.map(b => b.maxY)),
  };
}
export function distToBox(p, b) {
  const dx = Math.max(b.minX - p.x, 0, p.x - b.maxX), dy = Math.max(b.minY - p.y, 0, p.y - b.maxY);
  return Math.hypot(dx, dy);
}
/** Nokta bekleyen çizgilerin hepsinden uzak mı (boş yere dokunuş) */
export function farFromInk(p, strokes, d = FAR_TAP) {
  return strokes.every(s => distToBox(p, boxOf(s.pts)) > d);
}

export const NEAR_X = 0.6;   // birbirine bu kadar yakın (ya da üst üste binen) çizgiler aynı sembolün parçası sayılır
export const NEAR_Y = 0.8;
export const WIDE = 3;       // tek başına (öncesinde ve sonrasında duraklanarak) yazılmış bu kadar geniş çizgi: bağ, çatal, sonradan çekilen kiriş

/**
 * Bekleyen ölçünün çizgilerini gruplara ayırır. Yazılış zamanına değil yerine bakılır: üst üste binen ya da
 * çok yakın çizgiler (baş, sapı, arızası, noktası, kirişi) aynı gruptadır; önce bütün başları sonra sapları
 * yazanların, bir notaya sonradan dönüp sap ekleyenlerin mürekkebi de böylece birleşir (Samsung kaydı 13.12).
 * Ayrıca şimdiki tanımadaki gibi peş peşe (bekleme süresinden kısa arayla) ve 2,5 aralıktan yakın yazılanlar
 * birleşir. Tek başına yazılmış geniş çizgi (bağ, çatal) notalara katılmaz: en sonda kendi başına tanınır.
 * strokes: [{pts, t0, t1, staff}] yazılış sırasıyla; dönen: çizgi sıra numaralarından gruplar, tanınma sırasıyla
 * (soldan sağa; tek başına geniş çizgiler en sonda). Grup içinde yazılış sırası korunur.
 */
export function barGroups(strokes, { delay = 600 } = {}) {
  const n = strokes.length;
  if (!n) return [];
  const boxes = strokes.map(s => boxOf(s.pts));
  const t0 = i => strokes[i].t0 ?? 0, t1 = i => strokes[i].t1 ?? t0(i);
  const lone = i => (i === 0 || t0(i) - t1(i - 1) > delay) && (i === n - 1 || t0(i + 1) - t1(i) > delay);
  const addOn = boxes.map((b, i) => b.maxX - b.minX > WIDE && lone(i));
  const parent = strokes.map((_, i) => i);
  const find = i => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  const join = (a, b) => { parent[find(a)] = find(b); };
  const gapX = (a, b) => Math.max(a.minX - b.maxX, b.minX - a.maxX, 0);
  const gapY = (a, b) => Math.max(a.minY - b.maxY, b.minY - a.maxY, 0);
  for (let i = 0; i < n; i++) {
    if (addOn[i]) continue;
    for (let j = i + 1; j < n; j++) {
      if (addOn[j] || strokes[i].staff !== strokes[j].staff) continue;
      const a = boxes[i], b = boxes[j];
      if ((gapX(a, b) <= NEAR_X && gapY(a, b) <= NEAR_Y) ||
        (j === i + 1 && t0(j) - t1(i) <= delay && gapX(a, b) <= GROUP_GAP)) join(i, j);
    }
  }
  const byRoot = new Map();
  for (let i = 0; i < n; i++) if (!addOn[i]) { const r = find(i); if (!byRoot.has(r)) byRoot.set(r, []); byRoot.get(r).push(i); }
  const left = g => Math.min(...g.map(i => boxes[i].minX));
  const groups = [...byRoot.values()].sort((a, b) => left(a) - left(b));
  for (let i = 0; i < n; i++) if (addOn[i]) groups.push([i]);
  return groups;
}

/**
 * S Pen değerken çoğu kez asıl çizgiden hemen önce (ya da hemen sonra) 1–20 ms'lik, bir iki noktalık bir değme
 * bırakıyor. Ölçünün içinde kalınca nokta (uzatma noktası, staccato) sanılıp notaları bozuyordu (kayıt 14.12 (2):
 * üç dörtlük "dörtlük noktalı" oldu). Asıl çizgiye çok yakın ve ondan en çok 60 ms ayrı minik çizgiler atılır;
 * kasıtlı nokta ayrı bir hamledir, ondan önce ve sonra kalem kalkar.
 * Dönen: atılacak çizgilerin sıra numaraları.
 */
export function skipDots(strokes, { gapMs = 60, near = 0.8, tiny = 0.15 } = {}) {
  const out = [];
  const t0 = s => s.t0 ?? 0, t1 = s => s.t1 ?? t0(s);
  const dist = (p, q) => Math.hypot(p.x - q.x, p.y - q.y);
  strokes.forEach((s, i) => {
    if (pathLen(s.pts) >= tiny) return;
    const p = s.pts[0], next = strokes[i + 1], prev = strokes[i - 1];
    const before = next && pathLen(next.pts) >= tiny && t0(next) - t1(s) <= gapMs && dist(p, next.pts[0]) <= near;
    const after = prev && pathLen(prev.pts) >= tiny && t0(s) - t1(prev) <= gapMs && dist(p, prev.pts[prev.pts.length - 1]) <= near;
    if (before || after) out.push(i);
  });
  return out;
}
