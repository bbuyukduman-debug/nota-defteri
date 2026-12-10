// Cihaz kusuru benzetimi (tools/device-sim.mjs): dönüşümler sentetik çizgilerle denetlenir.
import { rng, timed, resample, quantize, jitter, lateStart, duplicate, appFilter, penBreak, applyDefect, DEFECTS } from '../tools/device-sim.mjs';

let pass = 0, fail = 0;
const check = (n, g, w) => { if (JSON.stringify(g) === JSON.stringify(w)) pass++; else { fail++; console.log(`✗ ${n}\n   beklenen: ${JSON.stringify(w)}\n   gelen:    ${JSON.stringify(g)}`); } };

const st = { t0: 1000, t1: 1200, staff: 0, pts: Array.from({ length: 51 }, (_, i) => [10 + i * 0.05, 2 + Math.sin(i / 5)]) };
const P = timed(st);
check('zaman eşit aralıklı', [P[0].t, P[25].t, P[50].t], [1000, 1100, 1200]);
check('60/sn: 200 ms → 13 nokta', resample(P, 60).length, 13);
check('seyrek nokta uçları korur', [resample(P, 30)[0].x, resample(P, 30).at(-1).x], [P[0].x, P[50].x]);
check('1 px ızgara (zoom 20): 0,05 katları', quantize([{ x: 10.03, y: 2.01, t: 0 }], 1, 20).map(p => [p.x, p.y]), [[10.05, 2]]);
check('titreme tekrarlanabilir', jitter(P, 1, 24, rng(5))[7].x === jitter(P, 1, 24, rng(5))[7].x, true);
check('titreme noktayı oynatır', jitter(P, 1, 24, rng(5))[7].x !== P[7].x, true);
check('geç değme: ilk 40 ms gider', lateStart(P, 40)[0].t, 1040);
check('tekrar %100: her parti öncekini yineler', duplicate(P.slice(0, 12), 1, rng(1)).map(p => (p.t - 1000) / 4), [0, 1, 2, 3, 0, 1, 2, 3, 4, 5, 6, 7, 4, 5, 6, 7, 8, 9, 10, 11]);
check('v116 süzgeci tekrarları tam ayıklar', appFilter(duplicate(P, 1, rng(1)), 24).map(p => p.t), P.map(p => p.t));
check('süzgeç temiz girişe dokunmaz', appFilter(P, 24).map(p => p.t), P.map(p => p.t));
const br = penBreak(st, 1, 80, rng(2));
check('kopan çizgi: iki parça, nokta sayısı aynı', [br.length, br[0].pts.length + br[1].pts.length], [2, 51]);
check('kopan çizgi: 80 ms boşluk', br[1].t0 - br[0].t1 > 80, true);
check('kusur listesi dolu, adları var', DEFECTS.every(d => d[0] && d[1] && typeof d[2] === 'function'), true);
const s2 = applyDefect([{ zoom: 24, strokes: [st] }], DEFECTS.find(d => d[0].startsWith('seyrek'))[2]);
check('applyDefect örneği kopyalar, aslını bozmaz', [st.pts.length, s2[0].strokes[0].pts.length < 51], [51, true]);

console.log(`device-sim: ${pass} geçti, ${fail} kaldı`);
if (fail) process.exit(1);
