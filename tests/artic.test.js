// Artikülasyon (staccato, tenuto, aksan, fermata) testleri.
import { newDoc, migrate, toggleArtic, ARTICS } from '../js/model.js';
import { layoutStaff, articMarks, renderSheet } from '../js/render.js';

let pass = 0, fail = 0;
const check = (n, g, w) => { if (JSON.stringify(g) === JSON.stringify(w)) pass++; else { fail++; console.log(`✗ ${n}\n   beklenen: ${JSON.stringify(w)}\n   gelen:    ${JSON.stringify(g)}`); } };
const r2 = v => Math.round(v * 100) / 100;

function doc(notes) {
  const d = newDoc();
  d.system = 'west';
  notes.forEach((n, i) => d.symbols.push({ id: 'n' + i, type: 'note', staff: 0, x: 14 + i * 3, dur: n.dur || 'q', dots: 0, heads: n.ps.map(p => ({ p, acc: null })), ...(n.artic ? { artic: n.artic } : {}) }));
  return d;
}

// --- model: aç/kapa, sıra ---
{
  const n = {};
  toggleArtic(n, 'fermata'); toggleArtic(n, 'staccato');
  check('sıra ARTICS düzeninde', n.artic, ['staccato', 'fermata']);
  toggleArtic(n, 'staccato');
  check('kapatma', n.artic, ['fermata']);
  toggleArtic(n, 'fermata', false);
  check('boşalınca alan silinir', 'artic' in n, false);
  toggleArtic(n, 'accent', true); toggleArtic(n, 'accent', true);
  check('açık olanı yeniden açmak çiftlemez', n.artic, ['accent']);
  check('dört tür', ARTICS, ['staccato', 'tenuto', 'accent', 'fermata']);
  const old = migrate(JSON.parse(JSON.stringify(doc([{ ps: [4] }]))));
  check('eski belge artikülasyonsuz', 'artic' in old.symbols[0], false);
}

// --- yerleşim ---
{
  // alçak nota (sap yukarı) → staccato altta; yüksek nota (sap aşağı) → üstte
  const d = doc([{ ps: [3], artic: ['staccato'] }, { ps: [6], artic: ['staccato'] }, { ps: [4], artic: ['tenuto', 'staccato'] }, { ps: [2], artic: ['accent'] }, { ps: [2], artic: ['fermata'] }, { ps: [9], artic: ['fermata', 'staccato'] }]);
  const lay = layoutStaff(d, 0);
  const m = i => articMarks(lay.geoms.get('n' + i));
  const g0 = lay.geoms.get('n4');
  check('sap yukarı → staccato altta', m(0)[0].above, false);
  check('staccato başın altındaki aralıkta', r2(m(0)[0].y), 3.5);
  check('sap aşağı → staccato üstte', m(1)[0].above, true);
  check('çizgideki başın staccatosu portenin dışında', r2(m(1)[0].y), -0.5);
  check('tenuto başa yakın, staccato dışında', m(2).map(k => k.kind), ['tenuto', 'staccato']);
  check('tenuto ile staccato üst üste binmez', Math.abs(m(2)[1].y - m(2)[0].y) >= 0.4, true);
  check('aksan portenin dışında', m(3)[0].y >= 4.8, true);
  check('fermata hep üstte', m(4)[0].above, true);
  check('fermata sap ucunun üstünde', m(4)[0].y2 < g0.tip, true);
  check('fermata staccatonun da üstünde', m(5)[1].y2 < m(5)[0].y1, true);
  check('kutu artikülasyonu kapsar', lay.geoms.get('n3').box.maxY >= m(3)[0].y2, true);
  check('kutu fermatayı kapsar', lay.geoms.get('n4').box.minY <= m(4)[0].y1, true);
  const svg = renderSheet(d, 80, {}).svg;
  check('SVG: fermata noktası ve yayı çizilir', /<circle[^>]*r="0\.2"/.test(svg), true);
  check('SVG: aksan çizilir', /stroke-linejoin="miter"/.test(svg), true);
  // artikülasyonsuz notada işaret yok
  check('işaretsiz nota', articMarks(layoutStaff(doc([{ ps: [4] }]), 0).geoms.get('n0')), []);
}

// --- yay ve güfte işaretin dışından geçer ---
{
  const d = doc([{ ps: [2], artic: ['accent'] }, { ps: [3] }]);
  const plain = layoutStaff(doc([{ ps: [2] }, { ps: [3] }]), 0).lyricY;
  check('aksanlı notada güfte aşağı iner', layoutStaff(d, 0).lyricY > plain, true);
}

console.log(`artic: ${pass} geçti, ${fail} kaldı`);
if (fail) process.exit(1);
