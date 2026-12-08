// iPad'de yazılan notalardaki biçimler (yapay şekillerle): iki kez dolanılmış boş baş, ileri geri çekilmiş kısa çizgi
// biçiminde dolu baş, sapı başa inmeyen kirişli nota, ileri geri çekilmiş (dolgu gibi) kiriş.
import { recognizeGroup, createPDollar, awaitingStems } from '../js/recognizer.js';

let pass = 0, fail = 0;
const check = (n, g, w) => { if (JSON.stringify(g) === JSON.stringify(w)) pass++; else { fail++; console.log(`✗ ${n}\n   beklenen: ${JSON.stringify(w)}\n   gelen:    ${JSON.stringify(g)}`); } };
const line = (a, b, step = 0.06) => { const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step)); return Array.from({ length: n + 1 }, (_, k) => ({ x: a[0] + (b[0] - a[0]) * k / n, y: a[1] + (b[1] - a[1]) * k / n })); };
const path = pts => pts.slice(1).flatMap((p, i) => line(pts[i], p).slice(i ? 1 : 0));
/** turns kez dolanılan elips (boş baş) */
const ring = (cx, cy, rx, ry, turns) => Array.from({ length: Math.round(60 * turns) + 1 }, (_, k) => { const a = k / 60 * 2 * Math.PI; return { x: cx + rx * Math.cos(a), y: cy + ry * Math.sin(a) }; });
/** ileri geri çekilmiş kısa eğik çizgi (sol alttan sağ üste ve geri, kapanmadan) */
const dash = (cx, cy) => path([[cx - 0.3, cy + 0.25], [cx + 0.3, cy - 0.25], [cx - 0.28, cy + 0.2], [cx + 0.28, cy - 0.2], [cx - 0.22, cy + 0.27]]);
const pd = createPDollar();
const ctx = () => ({ notes: [], symbols: [], pd, system: 'aeu', headerEnd: -10 });
const notes = strokes => { const r = recognizeGroup(strokes, ctx()); const o = r.ops.find(x => x.op === 'addNotes'); return o ? o.notes.map(n => n.dur + ':' + n.heads.map(h => h.p).join('+')) : r.ops.map(x => x.op + (x.symbol ? ':' + x.symbol.type : '')); };

// iki ve iki buçuk kez dolanılmış halka yine boş baştır (ikilik)
for (const t of [1.6, 2.3]) {
  check(`${t} tur halka + sap: ikilik`, notes([ring(10, 2.5, 0.42, 0.33, t), line([10.4, 2.4], [10.4, -0.9])]), ['h:3']);
}
// karalanmış dolu baş dörtlük kalır
{
  const sc = []; for (let k = 0; k <= 200; k++) { const a = k / 30 * 2 * Math.PI, s = 1 - k / 230; sc.push({ x: 10 + 0.4 * s * Math.cos(a), y: 2.5 + 0.32 * s * Math.sin(a) }); }
  check('karalanmış baş: dörtlük', notes([sc, line([10.4, 2.4], [10.4, -0.9])]), ['q:3']);
}
// ileri geri kısa çizgi + sap: dörtlük
check('çizik baş + sap: dörtlük', notes([dash(10, 2.5), line([10.32, 2.3], [10.32, -0.9])]), ['q:3']);
// sap eğri çekilmiş (sap sayılmıyor): çizik yine baştır, sus değil
check('çizik baş + eğri sap: dörtlük', notes([dash(10, 2.5), path([[10.3, 2.3], [10.05, 1.2], [10.1, 0.2], [10.6, -0.9]])]), ['q:3']);
// kirişli üç onaltılık: ilk notanın sapı başa inmemiş (aradaki boşluk ~0,6); kirişin üst çizgisi iki parçada
{
  const st = [
    dash(12.2, 2.55), ring(13.15, 2.55, 0.34, 0.27, 2.6), ring(14.3, 2.55, 0.34, 0.27, 2.6).map(p => ({ x: p.x + (p.y - 2.55) * 0.3, y: p.y })),
    line([12.55, 1.7], [12.55, 0.5]), line([13.48, 2.4], [13.48, 0.3]), line([14.62, 2.4], [14.62, 0.3]),
    line([12.55, 0.35], [13.6, 0.3]), line([13.55, 0.27], [14.65, 0.27]), line([12.5, 1.0], [14.65, 1.0]),
  ];
  // (ring 2,6 tur ama sıkı karalanmış gibi değil: küçük başlar zaten dolu sayılır)
  const got = notes(st);
  check('sapı inmemiş çizik baş: aynı yükseklik, kiriş baş sayılmaz', got.map(s => s.split(':')[1]), ['3', '3', '3']);
  check('üç onaltılık', got.map(s => s.split(':')[0]), ['16', '16', '16']);
}
// kiriş kalem ileri geri götürülerek çekilmiş (düz değil ama ince bant)
{
  const heads = [10, 11.5, 13, 14.5].map(x => ring(x, 2.5, 0.3, 0.24, 2.6));
  const stems = [10, 11.5, 13, 14.5].map(x => line([x + 0.3, 2.4], [x + 0.3, 0]));
  const band = y => path([[10.3, y], [14.8, y - 0.05], [10.35, y + 0.08], [14.75, y + 0.02], [10.3, y + 0.1]]);
  check('ileri geri çekilmiş iki kiriş: onaltılıklar', notes([...heads, ...stems, band(0), band(0.6)]).map(s => s.split(':')[0]), ['16', '16', '16', '16']);
}

// tek hamlede üstte karalanmış küçük baş, ondan inen kısa sap (≈1,5 aralık): dörtlük, sus değil
{
  const sc = []; for (let k = 0; k <= 90; k++) { const a = k / 18 * 2 * Math.PI, r = 1 - k / 110; sc.push({ x: 12.25 + 0.26 * r * Math.cos(a), y: -0.3 + 0.24 * r * Math.sin(a) }); }
  check('tek hamle baş + kısa aşağı sap: dörtlük', notes([[...sc, ...path([[12.05, -0.2], [12.08, 1.4]])]]), ['q:9']);
}
// donanımda tek hamle ♭: halkası yüksekten başlar, altta sola kuyruk
{
  const st = path([[5.0, 1.0], [5.08, 1.9], [5.12, 2.3], [5.2, 1.95], [5.4, 1.6], [5.62, 1.62], [5.6, 2.0], [5.38, 2.35], [5.06, 2.62]]);
  const r = recognizeGroup([st], { ...ctx(), headerEnd: 8, zones: { keyStart: 3, keyEnd: 8, timeEnd: 10 } });
  check('kuyruklu ♭ donanımda natürel değil', r.ops.map(o => o.op + ':' + o.acc), ['keysig:flat']);
}
// başlar yazıldı, iki sap çizildi, üçüncü sap henüz yok: grup bitmiş sayılmaz (daha uzun beklenir)
{
  const hs = [109.4, 110.7, 111.6].map(x => ring(x, 2.5, 0.28, 0.28, 2.6));
  const s1 = line([109.8, 2.4], [109.8, 0.6]), s3 = line([112.0, 2.4], [112.0, 0.6]), s2 = line([111.0, 2.4], [111.0, 0.6]);
  check('üç baş iki sap: bekle', awaitingStems([...hs, s1, s3]), true);
  check('üç baş üç sap: bekleme', awaitingStems([...hs, s1, s2, s3]), false);
  check('akor (alt alta iki baş) tek sap: bekleme', awaitingStems([ring(10, 2.5, 0.3, 0.25, 2.6), ring(10, 1.5, 0.3, 0.25, 2.6), line([10.3, 2.4], [10.3, -1])]), false);
}

console.log(`\niPad biçimleri: ${pass} geçti, ${fail} kaldı`);
if (fail) process.exit(1);
