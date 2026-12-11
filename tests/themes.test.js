// Dönem temaları (Görünüm → Dönem kâğıdı): kâğıt/mürekkep renkleri, kod içinde üretilen dokular, :root'a uygulama.
import { PAPER_THEMES, DEFAULT_PAPER, themeById, themeColors, textureSvg, textureUrl, edgeShadow, applyPaperTheme } from '../js/themes.js';
let pass = 0, fail = 0;
const check = (n, g, w) => { if (JSON.stringify(g) === JSON.stringify(w)) pass++; else { fail++; console.log(`✗ ${n}\n   beklenen: ${JSON.stringify(w)}\n   gelen:    ${JSON.stringify(g)}`); } };
const HEX = /^#[0-9a-f]{6}$/i;

check('temalar', PAPER_THEMES.map(t => t.id), ['defter', 'ronesans', 'barok', 'klasik', 'romantik', 'cagdas', 'papirus']);
check('varsayılan: şimdiki görünüm', DEFAULT_PAPER, 'defter');
check('bilinmeyen tema → defter', themeById('yok').id, 'defter');
for (const t of PAPER_THEMES) {
  for (const dark of [false, true]) {
    const c = themeColors(t, dark);
    check(`${t.id}${dark ? ' gece' : ''}: renkler`, [c.paper, c.ink, c.staff].every(x => HEX.test(x)), true);
  }
  // gece eşi koyu kâğıt, açık mürekkep
  const d = themeColors(t, true), lum = h => parseInt(h.slice(1, 3), 16) + parseInt(h.slice(3, 5), 16) + parseInt(h.slice(5, 7), 16);
  check(`${t.id}: gece kâğıdı koyu`, lum(d.paper) < lum(d.ink), true);
  check(`${t.id}: gündüz kâğıdı açık`, lum(t.paper) > lum(t.ink), true);
  // anahtarlara dokunulmaz: temada anahtar alanı yok
  check(`${t.id}: anahtar değiştirmez`, ['clef', 'clefs', 'clefStyle'].some(k => k in t), false);
  const svg = textureSvg(t);
  if (!t.tex.length) { check(`${t.id}: dokusuz`, [svg, textureUrl(t)], [null, 'none']); continue; }
  check(`${t.id}: doku SVG`, /^<svg xmlns="http:\/\/www.w3.org\/2000\/svg"[^>]*viewBox="0 0 512 512">.*<\/svg>$/.test(svg), true);
  check(`${t.id}: dış görsel yok`, /href=|https?:\/\/(?!www.w3.org)/.test(svg), false);
  check(`${t.id}: gürültü dikişsiz`, !svg.includes('feTurbulence') || svg.includes('stitchTiles="stitch"'), true);
  check(`${t.id}: aynı doku her seferinde`, textureSvg(t) === svg, true);
  check(`${t.id}: gece dokusu ayrı`, textureSvg(t, true) !== svg, true);
  check(`${t.id}: PDF için büyütülür`, textureSvg(t, false, 1600).includes('width="1600"'), true);
  check(`${t.id}: CSS url`, textureUrl(t).startsWith('url("data:image/svg+xml,'), true);
}
check('Rönesans: kırmızı ilk harf', themeById('ronesans').rubric, '#a3302a');
check('Romantik: kenar kararması', edgeShadow(themeById('romantik')).startsWith('inset 0 0 150px'), true);
check('Çağdaş: kenar yok', edgeShadow(themeById('cagdas')), 'none');

// :root'a uygulama
const fakeRoot = () => { const props = {}; return { dataset: {}, props, style: { setProperty: (k, v) => { props[k] = v; }, removeProperty: k => { delete props[k]; } } }; };
const r = fakeRoot();
applyPaperTheme(r, 'barok', false);
check('barok: değişkenler', [r.dataset.paper, r.dataset.tex, r.props['--paper'], r.props['--ink']], ['barok', '1', '#f3e9d0', '#4a301c']);
check('barok: doku ve kenar', [r.props['--paper-tex'].startsWith('url('), r.props['--paper-edge'].startsWith('inset')], [true, true]);
check('barok: kırmızı harf yok', '--rubric' in r.props, false);
applyPaperTheme(r, 'ronesans', true);
check('Rönesans gece', [r.props['--paper'], r.props['--rubric']], ['#231c14', '#e0705f']);
applyPaperTheme(r, 'cagdas', false);
check('çağdaş: doku yok', [r.dataset.tex, r.props['--paper-tex'], r.props['--paper']], [undefined, 'none', '#ffffff']);
applyPaperTheme(r, 'defter', true);
check('defter: satır içi değerler kalkar (style.css gündüz/gece geçerli)', [r.dataset.paper, Object.keys(r.props)], ['defter', []]);

console.log(`\nDönem temaları: ${pass} geçti, ${fail} kaldı`);
if (fail) process.exit(1);
