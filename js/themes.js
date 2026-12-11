// Dönem temaları: kâğıt dokusu ve mürekkep rengi (Menü → Görünüm → Dönem kâğıdı).
// Dokular burada küçük, kendini tekrar eden SVG desenleri olarak üretilir (feTurbulence gürültüsü, vergé
// çizgileri, lekeler): dış görsel ya da lisans gerekmez. Tema yalnız kâğıdı ve mürekkebi değiştirir;
// anahtarlar ve notalar aynı kalır. Gece modu temadan bağımsızdır: her temanın koyu bir eşi vardır.

export const TILE = 512; // desen karesi (px)

/** Temalar: paper/ink/staff gündüz, dark: gece eşi; tex: doku katmanları; edge: kenar kararması; rubric: kırmızı ilk harf */
export const PAPER_THEMES = [
  {
    id: 'defter', name: 'Defter', era: 'Şimdiki görünüm', desc: 'Sıcak beyaz kâğıt, siyah mürekkep',
    paper: '#fffdf7', ink: '#1b1b1b', staff: '#6b6b6b', tex: [],
    dark: { paper: '#1a1917', ink: '#ece8dc', staff: '#7e7a72' }, // style.css'teki gece renkleri
  },
  {
    id: 'ronesans', name: 'Rönesans', era: '1400–1600', desc: 'Parşömen, demir-safra mürekkebi, kırmızı ilk harf',
    paper: '#efe0bf', ink: '#3a2414', staff: '#7c5b3c', rubric: '#a3302a',
    dark: { paper: '#231c14', ink: '#ecdcbc', staff: '#8f7a5c', rubric: '#e0705f' },
    edge: [90, 'rgba(120,78,30,.30)'],
    tex: [
      { t: 'noise', f: '0.006', o: 4, seed: 3, c: '#7a5526', k: 0.75, b: -0.29 },
      { t: 'noise', f: '0.03', o: 3, seed: 8, c: '#8a6a3a', k: 0.5, b: -0.18 },
      { t: 'noise', f: '0.9', o: 2, seed: 1, c: '#5a3d1c', k: 0.35, b: -0.12 },
    ],
  },
  {
    id: 'barok', name: 'Barok', era: '1600–1750', desc: 'Fildişi paçavra kâğıdı, hafif lekeler, sepya mürekkep',
    paper: '#f3e9d0', ink: '#4a301c', staff: '#8b7052',
    dark: { paper: '#211b15', ink: '#eadcc2', staff: '#8d7b62' },
    edge: [70, 'rgba(110,80,40,.16)'],
    tex: [
      { t: 'lines', dir: 'h', gap: 4, c: '#7a5a30', a: 0.05 },
      { t: 'lines', dir: 'v', gap: 100, w: 1.4, c: '#7a5a30', a: 0.07 },
      { t: 'noise', f: '0.012', o: 3, seed: 5, c: '#8a6a3a', k: 0.6, b: -0.24 },
      { t: 'noise', f: '0.8', o: 2, seed: 2, c: '#6a4a24', k: 0.3, b: -0.1 },
      { t: 'spots', n: 4, seed: 11, c: '#a06a2e', r: [3, 12], a: 0.12 },
    ],
  },
  {
    id: 'klasik', name: 'Klasik', era: '1750–1820', desc: 'Krem rengi, ince damarlı kâğıt, koyu kahve mürekkep',
    paper: '#f8f1e0', ink: '#2e2016', staff: '#7b6956',
    dark: { paper: '#1f1b16', ink: '#ece3d2', staff: '#857867' },
    tex: [
      { t: 'noise', f: '0.003 0.05', o: 3, seed: 7, c: '#9a7a4a', k: 0.55, b: -0.24 },
      { t: 'lines', dir: 'h', gap: 5, c: '#8a6a40', a: 0.025 },
      { t: 'noise', f: '0.85', o: 2, seed: 4, c: '#6a5030', k: 0.22, b: -0.07 },
    ],
  },
  {
    id: 'romantik', name: 'Romantik', era: '1820–1900', desc: 'Sararmış, kenarları kararmış kâğıt, siyah mürekkep',
    paper: '#ecdcb2', ink: '#15120e', staff: '#5c5244',
    dark: { paper: '#241d12', ink: '#efe2c6', staff: '#8a7b60' },
    edge: [150, 'rgba(105,62,14,.50)'],
    tex: [
      { t: 'noise', f: '0.008', o: 4, seed: 9, c: '#8a5a1e', k: 0.75, b: -0.3 },
      { t: 'noise', f: '0.7', o: 2, seed: 6, c: '#5a3a14', k: 0.3, b: -0.1 },
      { t: 'spots', n: 3, seed: 21, c: '#8a5a20', r: [5, 18], a: 0.10 },
    ],
  },
  {
    id: 'cagdas', name: 'Çağdaş', era: '1900–bugün', desc: 'Saf beyaz kâğıt, keskin siyah mürekkep',
    paper: '#ffffff', ink: '#000000', staff: '#2e2e2e',
    dark: { paper: '#0f0f0f', ink: '#f4f4f4', staff: '#8a8a8a' },
    tex: [],
  },
  {
    id: 'papirus', name: 'Papirüs', era: 'Eğlencelik', desc: 'Çapraz örülmüş papirüs lifleri',
    paper: '#ddc38c', ink: '#2a1b0c', staff: '#6a4f2e',
    dark: { paper: '#2a2114', ink: '#eedcb4', staff: '#9a8460' },
    edge: [80, 'rgba(100,66,20,.28)'],
    tex: [
      { t: 'noise', f: '0.002 0.12', o: 3, seed: 2, c: '#6a4a1a', k: 0.7, b: -0.28 },
      { t: 'noise', f: '0.12 0.002', o: 3, seed: 12, c: '#6a4a1a', k: 0.4, b: -0.18 },
      { t: 'noise', f: '0.02', o: 3, seed: 14, c: '#7a5520', k: 0.5, b: -0.2 },
    ],
  },
];

export const DEFAULT_PAPER = 'defter';
export const themeById = id => PAPER_THEMES.find(t => t.id === id) || PAPER_THEMES[0];

/** Temanın renkleri (gece eşiyle): { paper, ink, staff, rubric } */
export function themeColors(t, dark = false) {
  const base = { paper: t.paper, ink: t.ink, staff: t.staff, rubric: t.rubric || null };
  return dark && t.dark ? { ...base, ...t.dark } : base;
}

// küçük, tohumlu rastgele sayı (aynı tema her seferinde aynı lekeleri alır)
function rng(seed) { let s = seed >>> 0 || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
const hex = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16) / 255);
const r3 = n => Math.round(n * 1000) / 1000;

/**
 * Temanın doku karesi (SVG metni) ya da doku yoksa null. dark: gece modunda açık renkli, daha soluk doku.
 * px: çizim boyu (PDF'te yüksek çözünürlük için büyütülür); desen her zaman TILE birimindedir.
 */
export function textureSvg(t, dark = false, px = TILE) {
  if (!t.tex || !t.tex.length) return null;
  const W = TILE, defs = [], body = [];
  t.tex.forEach((L, i) => {
    const col = dark ? '#fff4dc' : L.c, op = dark ? 0.55 : 1;
    if (L.t === 'noise') {
      const [r, g, b] = hex(col);
      defs.push(`<filter id="n${i}" x="0" y="0" width="100%" height="100%" filterUnits="userSpaceOnUse" color-interpolation-filters="sRGB">` +
        `<feTurbulence type="fractalNoise" baseFrequency="${L.f}" numOctaves="${L.o}" seed="${L.seed}" stitchTiles="stitch"/>` +
        `<feColorMatrix type="matrix" values="0 0 0 0 ${r3(r)} 0 0 0 0 ${r3(g)} 0 0 0 0 ${r3(b)} ${L.k} 0 0 0 ${L.b}"/></filter>`);
      body.push(`<rect width="${W}" height="${W}" filter="url(#n${i})" opacity="${op}"/>`);
    } else if (L.t === 'lines') {
      const w = L.w || 0.8;
      let d = '';
      for (let p = L.gap / 2; p < W; p += L.gap) d += L.dir === 'h' ? `M0 ${r3(p)}H${W}` : `M${r3(p)} 0V${W}`;
      body.push(`<path d="${d}" stroke="${col}" stroke-width="${w}" stroke-opacity="${r3(L.a * op)}" fill="none"/>`);
    } else if (L.t === 'spots') {
      const rand = rng(L.seed);
      defs.push(`<filter id="s${i}" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="3"/></filter>`);
      let g = '';
      for (let k = 0; k < L.n; k++) {
        const x = rand() * W, y = rand() * W, rr = L.r[0] + rand() * (L.r[1] - L.r[0]);
        // kenara taşan leke karşı kenardan devam eder (desen dikişsiz)
        for (const dx of [-W, 0, W]) for (const dy of [-W, 0, W]) {
          if (x + dx + rr * 2 < 0 || x + dx - rr * 2 > W || y + dy + rr * 2 < 0 || y + dy - rr * 2 > W) continue;
          g += `<circle cx="${r3(x + dx)}" cy="${r3(y + dy)}" r="${r3(rr)}"/><circle cx="${r3(x + dx + rr * 0.3)}" cy="${r3(y + dy - rr * 0.2)}" r="${r3(rr * 0.45)}"/>`;
        }
      }
      body.push(`<g fill="${col}" fill-opacity="${r3(L.a * op)}" filter="url(#s${i})">${g}</g>`);
    }
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${px}" height="${px}" viewBox="0 0 ${W} ${W}"><defs>${defs.join('')}</defs>${body.join('')}</svg>`;
}

/** Doku karesinin data: adresi ya da null */
export function textureData(t, dark = false) {
  const s = textureSvg(t, dark);
  return s ? `data:image/svg+xml,${encodeURIComponent(s)}` : null;
}

/** CSS için url("data:…") ya da 'none' */
export function textureUrl(t, dark = false) {
  const d = textureData(t, dark);
  return d ? `url("${d}")` : 'none';
}

/** Kenar kararması (CSS inset gölgesi) ya da 'none' */
export function edgeShadow(t, dark = false) {
  if (!t.edge) return 'none';
  const [blur, col] = t.edge;
  return `inset 0 0 ${blur}px ${dark ? 'rgba(0,0,0,.55)' : col}`;
}

/**
 * Belgeye temayı uygular: :root üzerinde --paper, --ink, --staff, --paper-tex, --paper-edge, --rubric.
 * Defter temasında satır içi değerler kaldırılır; style.css'teki gündüz/gece renkleri geçerli olur.
 */
export function applyPaperTheme(root, id, dark) {
  const t = themeById(id), st = root.style;
  root.dataset.paper = t.id;
  if (t.tex && t.tex.length) root.dataset.tex = '1'; else delete root.dataset.tex;
  const props = ['--paper', '--ink', '--staff', '--paper-tex', '--paper-edge', '--rubric'];
  if (t.id === DEFAULT_PAPER) { for (const p of props) st.removeProperty(p); return t; }
  const c = themeColors(t, dark);
  st.setProperty('--paper', c.paper);
  st.setProperty('--ink', c.ink);
  st.setProperty('--staff', c.staff);
  st.setProperty('--paper-tex', textureUrl(t, dark));
  st.setProperty('--paper-edge', edgeShadow(t, dark));
  if (c.rubric) st.setProperty('--rubric', c.rubric); else st.removeProperty('--rubric');
  return t;
}
