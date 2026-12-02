// $P nokta bulutu tanıyıcı (Vatavu, Anthony, Wobbrock 2012).
// Çok çizgili, çizim sırasından bağımsız sembol tanıma. Tamamen çevrimdışı.

const N = 32;

function pathLength(pts) {
  let d = 0;
  for (let i = 1; i < pts.length; i++) {
    if (pts[i].id === pts[i - 1].id) d += dist(pts[i - 1], pts[i]);
  }
  return d;
}

function dist(a, b) {
  const dx = a.x - b.x, dy = a.y - b.y;
  return Math.sqrt(dx * dx + dy * dy);
}

function resample(points, n) {
  const I = pathLength(points) / (n - 1);
  if (I === 0) return Array.from({ length: n }, () => ({ ...points[0] }));
  let D = 0;
  const pts = points.map(p => ({ ...p }));
  const out = [{ ...pts[0] }];
  for (let i = 1; i < pts.length; i++) {
    if (pts[i].id === pts[i - 1].id) {
      const d = dist(pts[i - 1], pts[i]);
      if (D + d >= I && d > 0) {
        const t = (I - D) / d;
        const q = {
          x: pts[i - 1].x + t * (pts[i].x - pts[i - 1].x),
          y: pts[i - 1].y + t * (pts[i].y - pts[i - 1].y),
          id: pts[i].id,
        };
        out.push(q);
        pts.splice(i, 0, q);
        D = 0;
      } else D += d;
    }
  }
  while (out.length < n) out.push({ ...pts[pts.length - 1] });
  return out.slice(0, n);
}

function scale(pts) {
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const p of pts) {
    minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
  }
  const size = Math.max(maxX - minX, maxY - minY) || 1;
  return pts.map(p => ({ x: (p.x - minX) / size, y: (p.y - minY) / size, id: p.id }));
}

function translateToOrigin(pts) {
  let cx = 0, cy = 0;
  for (const p of pts) { cx += p.x; cy += p.y; }
  cx /= pts.length; cy /= pts.length;
  return pts.map(p => ({ x: p.x - cx, y: p.y - cy, id: p.id }));
}

/** strokes: [[{x,y},...], ...] → normalize edilmiş nokta bulutu */
export function normalize(strokes) {
  const pts = [];
  strokes.forEach((s, id) => s.forEach(p => pts.push({ x: p.x, y: p.y, id })));
  if (pts.length === 0) return null;
  return translateToOrigin(scale(resample(pts, N)));
}

function cloudDistance(pts, tmpl, start) {
  const matched = new Array(N).fill(false);
  let sum = 0;
  let i = start;
  do {
    let min = Infinity, index = -1;
    for (let j = 0; j < N; j++) {
      if (!matched[j]) {
        const d = dist(pts[i], tmpl[j]);
        if (d < min) { min = d; index = j; }
      }
    }
    matched[index] = true;
    const weight = 1 - ((i - start + N) % N) / N;
    sum += weight * min;
    i = (i + 1) % N;
  } while (i !== start);
  return sum;
}

function greedyCloudMatch(pts, tmpl) {
  const step = Math.floor(Math.pow(N, 0.5));
  let min = Infinity;
  for (let i = 0; i < N; i += step) {
    min = Math.min(min, cloudDistance(pts, tmpl, i), cloudDistance(tmpl, pts, i));
  }
  return min;
}

export class PDollar {
  constructor() { this.templates = []; }
  add(name, strokes, custom = false, taught = custom) {
    const cloud = normalize(strokes);
    if (cloud) this.templates.push({ name, cloud, custom, taught });
  }
  /** En iyi eşleşme ve sınıf başına en iyi skorlar */
  recognize(strokes, allowed = null) {
    const cloud = normalize(strokes);
    if (!cloud) return null;
    let best = null;
    const perClass = {};
    for (const t of this.templates) {
      if (allowed && !allowed.includes(t.name)) continue;
      const d = greedyCloudMatch(cloud, t.cloud);
      if (perClass[t.name] === undefined || d < perClass[t.name]) perClass[t.name] = d;
      if (!best || d < best.score) best = { name: t.name, score: d };
    }
    return best ? { ...best, perClass } : null;
  }
}
