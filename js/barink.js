// Ölçü sonunda topluca tanıma (isteğe bağlı yazım biçimi, StaffPad'deki gibi):
// ölçüye yazılan mürekkep bekler; boş bir yere dokununca ya da başka ölçüye yazmaya başlayınca
// ölçünün bütün mürekkebi, yazıldığı sırayla, şimdiki tanımadaki gibi gruplara ayrılıp tanınır.

export const TAP_LEN = 0.3;   // dokunuş sayılan en uzun çizgi (porte aralığı)
export const TAP_MS = 350;    // dokunuş sayılan en uzun süre
export const FAR_TAP = 2.5;   // bekleyen mürekkebe bundan uzak dokunuş: "tanı" (yakınındaki nokta / staccato olabilir)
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

/**
 * Bekleyen çizgileri şimdiki (süreli) tanımanın kuralıyla gruplara ayırır: aynı porte, önceki gruba yatay
 * aralık ≤ 2,5 ve kalem kalkışıyla sonraki değme arası ≤ bekleme süresi. Yalnız başlar yazılmışsa (saplar
 * sonra gelecek) süre sınırı yoktur: önce bütün başları sonra sapları yazanlar için.
 * strokes: [{pts, t0, t1, staff}] yazılış sırasıyla; dönen: çizgi sıra numaralarından gruplar.
 */
export function replayGroups(strokes, { delay = 600, awaiting = () => false } = {}) {
  const groups = [];
  let cur = null, box = null, lastT1 = -Infinity;
  for (let i = 0; i < strokes.length; i++) {
    const s = strokes[i], b = boxOf(s.pts);
    if (cur) {
      const gap = Math.max(b.minX - box.maxX, box.minX - b.maxX, 0);
      const wait = awaiting(cur.map(j => strokes[j].pts)) ? Infinity : delay;
      if (s.staff !== strokes[cur[0]].staff || gap > GROUP_GAP || (s.t0 ?? 0) - lastT1 > wait) { groups.push(cur); cur = null; }
    }
    if (!cur) { cur = []; box = { ...b }; }
    cur.push(i);
    box = unionBox([box, b]);
    lastT1 = s.t1 ?? s.t0 ?? 0;
  }
  if (cur) groups.push(cur);
  return groups;
}
