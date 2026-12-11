// Elle çizilmiş anahtarlar: kalem vuruşundan dolu şekil, normalleştirme, ekranda/PDF'te kullanılması.
import { buildClef, strokeOutline, resample, MAX_W, drawKind } from '../js/clefdraw.js';
import { renderSheet, setCustomClefs, customClef } from '../js/render.js';
import { newDoc } from '../js/model.js';
import { USER_CLEFS } from '../js/userclefs.js';
const NONE = { treble: null, bass: null, c: null, perc: null };

let pass = 0, fail = 0;
const check = (n, g, w) => { if (JSON.stringify(g) === JSON.stringify(w)) pass++; else { fail++; console.log(`✗ ${n}\n   beklenen: ${JSON.stringify(w)}\n   gelen:    ${JSON.stringify(g)}`); } };

// sol anahtarına benzer bir vuruş (x 5..6.5 arasında, sola çekilecek) + bir nokta
const spiral = [];
for (let i = 0; i <= 60; i++) { const t = i / 60 * Math.PI * 3; spiral.push([5.8 + Math.cos(t) * (0.2 + i / 120), 3 + Math.sin(t) * (0.2 + i / 120), 0.3 + i / 120]); }
for (let i = 0; i <= 30; i++) spiral.push([5.9, 3 - i * 0.15, 0.6]);
const dot = [[5.3, 4.8, 0.5]];

{
  const c = buildClef('treble', [spiral, dot]);
  check('şekil üretildi', typeof c.d === 'string' && c.d.length > 100, true);
  check('sol kenar x=0.1', Math.abs(c.box.minX - 0.1) < 0.02, true);
  check('genişlik sınırda', c.box.maxX - c.box.minX <= MAX_W + 0.01, true);
  check('nokta daire olarak', (c.d.match(/A/g) || []).length >= 4, true);
  check('y değişmedi (genişlik sığıyor)', Math.abs(c.box.minY - Math.min(...spiral.map(p => p[1])) + 0.2) < 0.3, true);
}
{
  // çok geniş çizim: çizgisinin (Fa: y=1) çevresinde küçültülür
  const wide = [[[0, 1, 0.5], [2, 0, 0.5], [5, 1, 0.5]]];
  const c = buildClef('bass', wide);
  check('geniş çizim sığdırıldı', c.box.maxX - c.box.minX <= MAX_W + 0.01 && c.box.maxX - c.box.minX > MAX_W - 0.2, true);
  check('Fa çizgisindeki nokta yerinde', c.strokes[0][0][1], 1);
}
check('boş çizim', buildClef('treble', []), null);
check('yeniden örnekleme uçları korur', (() => { const r = resample([[0, 0, 0.5], [1, 0, 0.5]]); return [r[0][0], r[r.length - 1][0], r.length > 10]; })(), [0, 1, true]);
check('dokunuş daire', strokeOutline([[1, 1, 0.5]]).startsWith('M'), true);
check('do anahtarı türü', [drawKind('alto'), drawKind('tenor'), drawKind('treble')], ['c', 'c', 'treble']);

// --- çizimde kullanılması ---
const doc = () => { const d = newDoc(); d.system = 'west'; d.staves = [{ clef: 'treble' }]; d.symbols.push({ id: 'c1', type: 'clef', staff: 0, x: 20, clef: 'bass' }); return d; };
{
  // uygulamaya gömülü el çizimleri varsayılandır
  for (const k of Object.keys(USER_CLEFS)) check(`gömülü ${k} anahtarı varsayılan`, customClef(k === 'c' ? 'alto' : k).d, USER_CLEFS[k].d);
  setCustomClefs(NONE);
  const before = (r => r.svg + r.heads)(renderSheet(doc(), 600));
  check('yerleşik anahtar (özel yok)', customClef('treble'), null);
  const t = buildClef('treble', [spiral, dot]), b = buildClef('bass', [[[0, 1, 0.5], [1, 0.3, 0.5], [1.6, 1.5, 0.5], [0.2, 3.3, 0.5]], [[2, 0.5, 0.5]], [[2, 1.5, 0.5]]]);
  const c = buildClef('c', [[[0, 0, 0.5], [0, 4, 0.5]], [[0.6, 0, 0.5], [1.6, 1, 0.5], [0.6, 2, 0.5], [1.6, 3, 0.5], [0.6, 4, 0.5]]]);
  setCustomClefs({ ...NONE, treble: t, bass: b, c });
  const full = r => r.svg + r.heads;
  const svg = full(renderSheet(doc(), 600));
  check('satır başında elle çizilmiş sol anahtarı', svg.includes(t.d), true);
  check('satır ortasında elle çizilmiş fa anahtarı', svg.includes(b.d), true);
  check('çizim değişti', svg !== before, true);
  check('tenor bir çizgi yukarı', customClef('tenor').dy, -1);
  check('alto kaymasız', customClef('alto').dy, 0);
  const d2 = doc(); d2.print = true;
  check('baskı (PDF) çiziminde de', full(renderSheet(d2, 600)).includes(t.d), true);
  const lay = renderSheet(doc(), 600);
  const geo = JSON.stringify(lay.layouts || '');
  check('çizim katmanı üretildi', geo.length > 0, true);
  setCustomClefs(NONE);
  check('yerleşiğe dönüş', full(renderSheet(doc(), 600)), before);
}

setCustomClefs({});
check('cihaz çizimi yoksa gömülü çizim', customClef('treble').d, USER_CLEFS.treble.d);
console.log(`clefdraw: ${pass} geçti, ${fail} başarısız`);
if (fail) process.exit(1);
