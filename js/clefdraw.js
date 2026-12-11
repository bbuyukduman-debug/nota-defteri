// Kullanıcının elle çizdiği anahtarlar: kalem vuruşlarından (x, y, basınç) mürekkep gibi dolu bir SVG şekli üretir.
// Tüm ölçüler porte aralığı birimindedir: üst çizgi y=0, alt çizgi y=4; anahtarın sol kenarı x=0'a çekilir.
// Çizimler önce cihazda önizlenir (localStorage), dışa aktarılan dosya userclefs.js'e gömülünce herkesin anahtarı olur.

/** Çizilecek anahtar türleri; alto/tenor aynı do anahtarı çiziminden kaydırılarak çizilir */
export const CLEF_KINDS = [
  { id: 'treble', name: 'Sol anahtarı', anchor: 3, hint: 'Sarmalı 2. çizgiye (Sol çizgisi) oturtun' },
  { id: 'bass', name: 'Fa anahtarı', anchor: 1, hint: 'Baş noktayı ve iki noktanın arasını 4. çizgiye (Fa çizgisi) oturtun' },
  { id: 'c', name: 'Do anahtarı', anchor: 2, hint: 'Ortasını orta çizgiye (Do çizgisi, alto) oturtun; tenor bir çizgi yukarı kaydırılır' },
  { id: 'perc', name: 'Vurmalı anahtarı', anchor: 2, hint: 'Orta çizginin çevresine çizin' },
];
/** render.js'teki anahtar türünden çizim türüne */
export function drawKind(clef) { return clef === 'alto' || clef === 'tenor' ? 'c' : clef; }

export const MAX_W = 2.4;     // anahtar alanına (CLEF_END) sığan en büyük genişlik
const STEP = 0.04;            // yeniden örnekleme aralığı
const r3 = v => Math.round(v * 1000) / 1000;

/** Basınçtan kalınlık (porte aralığı); fare/dokunmatik 0.5 basınç verir */
export function widthOf(p, base = 0.24) { return base * (0.45 + 1.1 * Math.min(1, Math.max(0, p))); }

/** Noktaları eşit aralıkla yeniden örnekler ve hafifçe yumuşatır (konum ve basınç) */
export function resample(pts, step = STEP) {
  if (pts.length < 2) return pts.map(p => [p[0], p[1], p[2] ?? 0.5]);
  const out = [[pts[0][0], pts[0][1], pts[0][2] ?? 0.5]];
  let carry = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (!len) continue;
    let t = step - carry;
    while (t <= len) {
      const u = t / len, pa = a[2] ?? 0.5, pb = b[2] ?? 0.5;
      out.push([a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, pa + (pb - pa) * u]);
      t += step;
    }
    carry = len - (t - step);
  }
  const last = pts[pts.length - 1];
  out.push([last[0], last[1], last[2] ?? 0.5]);
  // üç noktalı kayan ortalama, uçlar sabit
  for (let pass = 0; pass < 2; pass++) {
    const c = out.map(p => p.slice());
    for (let i = 1; i < out.length - 1; i++) for (let k = 0; k < 3; k++) out[i][k] = (c[i - 1][k] + 2 * c[i][k] + c[i + 1][k]) / 4;
  }
  return out;
}

const circle = (x, y, r) => `M${r3(x - r)} ${r3(y)}A${r3(r)} ${r3(r)} 0 1 0 ${r3(x + r)} ${r3(y)}A${r3(r)} ${r3(r)} 0 1 0 ${r3(x - r)} ${r3(y)}Z`;

/**
 * Bir vuruşun dolu dış çizgisi: sol kenar ileri, yuvarlak uç, sağ kenar geri, yuvarlak baş.
 * Kendini kesen yerler (sol anahtarının halkası) nonzero kuralıyla doğru dolar.
 */
export function strokeOutline(raw, base) {
  const pts = resample(raw);
  if (!pts.length) return '';
  const len = pts.reduce((a, p, i) => i ? a + Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) : 0, 0);
  // dokunuş ya da çok kısa vuruş: nokta (anahtar noktaları)
  if (pts.length < 3 || len < 0.12) {
    const cx = pts.reduce((a, p) => a + p[0], 0) / pts.length, cy = pts.reduce((a, p) => a + p[1], 0) / pts.length;
    const p = Math.max(...pts.map(q => q[2]));
    return circle(cx, cy, Math.max(0.12, widthOf(p, base) * 0.8) + len / 2);
  }
  const L = [], R = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
    let dx = b[0] - a[0], dy = b[1] - a[1];
    const n = Math.hypot(dx, dy) || 1; dx /= n; dy /= n;
    const w = widthOf(pts[i][2], base) / 2;
    L.push([pts[i][0] - dy * w, pts[i][1] + dx * w]);
    R.push([pts[i][0] + dy * w, pts[i][1] - dx * w]);
  }
  const wEnd = widthOf(pts[pts.length - 1][2], base) / 2, wStart = widthOf(pts[0][2], base) / 2;
  let d = `M${r3(L[0][0])} ${r3(L[0][1])}`;
  for (let i = 1; i < L.length; i++) d += `L${r3(L[i][0])} ${r3(L[i][1])}`;
  d += `A${r3(wEnd)} ${r3(wEnd)} 0 0 0 ${r3(R[R.length - 1][0])} ${r3(R[R.length - 1][1])}`;
  for (let i = R.length - 2; i >= 0; i--) d += `L${r3(R[i][0])} ${r3(R[i][1])}`;
  d += `A${r3(wStart)} ${r3(wStart)} 0 0 0 ${r3(L[0][0])} ${r3(L[0][1])}Z`;
  return d;
}

/** Vuruşların sınırları (kalınlık payıyla) */
export function strokesBox(strokes, base) {
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const s of strokes) for (const p of s) {
    const w = widthOf(p[2] ?? 0.5, base) / 2 + 0.05;
    minX = Math.min(minX, p[0] - w); maxX = Math.max(maxX, p[0] + w);
    minY = Math.min(minY, p[1] - w); maxY = Math.max(maxY, p[1] + w);
  }
  return { minX, maxX, minY, maxY };
}

/**
 * Çizimi anahtar şekline çevirir: sol kenar x=0'a çekilir, MAX_W'den genişse çizgisinin çevresinde küçültülür.
 * @param {string} kind CLEF_KINDS id'si
 * @param {Array<Array<[number,number,number]>>} strokes porte birimli vuruşlar
 * @returns {{ d: string, box: {minX,maxX,minY,maxY}, w: number, strokes, base: number } | null}
 */
export function buildClef(kind, strokes, base = 0.24) {
  strokes = strokes.filter(s => s && s.length);
  if (!strokes.length) return null;
  const anchor = (CLEF_KINDS.find(k => k.id === kind) || { anchor: 2 }).anchor;
  const b0 = strokesBox(strokes, base);
  // ölçek: kalınlık payıyla birlikte MAX_W'ye sığsın (birkaç adımda yakınsar)
  let k = Math.min(1, MAX_W / (b0.maxX - b0.minX)), norm, bw, b;
  for (let it = 0; it < 4; it++) {
    bw = base * k;
    norm = strokes.map(s => s.map(([x, y, p]) => [(x - b0.minX) * k, anchor + (y - anchor) * k, p ?? 0.5]));
    b = strokesBox(norm, bw);
    const w = b.maxX - b.minX;
    if (w <= MAX_W + 1e-3) break;
    k *= MAX_W / w;
  }
  norm = norm.map(s => s.map(([x, y, p]) => [r3(x - b.minX + 0.1), r3(y), r3(p)])); // yerleşik anahtarlar gibi biraz içeriden başlar
  const d = norm.map(s => strokeOutline(s, bw)).join('');
  b = strokesBox(norm, bw);
  const box = { minX: r3(b.minX), maxX: r3(b.maxX), minY: r3(b.minY), maxY: r3(b.maxY) };
  return { d, box, w: box.maxX, strokes: norm, base: r3(bw) };
}

/** Dışa aktarılan / gömülen biçim: { treble: {d, box}, ... } (vuruşlar sonradan yeniden işlemek için saklanır) */
export function clefsFile(clefs) {
  return { app: 'Nota Defteri', kind: 'clefs', version: 1, clefs };
}
