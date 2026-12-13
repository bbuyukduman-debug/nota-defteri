// Ölçü sonunda topluca tanıma (Ayarlar → Yazma → Tanıma: Ölçü bitince): bekleyen çizgilerin gruplara ayrılması, dokunuş
import { replayGroups, isTap, farFromInk } from '../js/barink.js';

let pass = 0, fail = 0;
const check = (n, g, w) => { if (JSON.stringify(g) === JSON.stringify(w)) pass++; else { fail++; console.log(`✗ ${n}\n   beklenen: ${JSON.stringify(w)}\n   gelen:    ${JSON.stringify(g)}`); } };
const line = (x0, y0, x1, y1) => Array.from({ length: 6 }, (_, i) => ({ x: x0 + (x1 - x0) * i / 5, y: y0 + (y1 - y0) * i / 5 }));
const head = x => line(x - 0.5, 2.5, x + 0.5, 2.6);
const stem = x => line(x + 0.55, 2.4, x + 0.55, -1);
const at = (pts, t0, staff = 0) => ({ pts, t0, t1: t0 + 150, staff });
// başlar yazılmışsa saplar beklenir (uygulamadaki awaitingStems yerine: grupta sap yoksa)
const awaiting = list => list.every(p => Math.abs(p[0].y - p[p.length - 1].y) < 1);

// önce bütün başlar, 5 sn sonra saplar (sağdan sola): tek grup
{
  const s = [at(head(0), 0), at(head(3), 300), at(head(6), 600), at(stem(6), 5600), at(stem(3), 5900), at(stem(0), 6200)];
  check('başlar önce, saplar uzun aradan sonra: tek grup', replayGroups(s, { delay: 600, awaiting }), [[0, 1, 2, 3, 4, 5]]);
  check('süre sınırıyla (awaiting yok) başlar ve saplar ayrılır', replayGroups(s, { delay: 600 }).length > 1, true);
}
// nota nota yazım: her nota başı + sapı, notalar arası duraklama → ayrı gruplar (şimdiki tanımadaki gibi)
{
  const s = [at(head(0), 0), at(stem(0), 300), at(head(3), 1500), at(stem(3), 1800)];
  check('nota nota, aralarda duraklama: iki grup', replayGroups(s, { delay: 600, awaiting }), [[0, 1], [2, 3]]);
}
// uzak çizgi (2,5 aralıktan uzak) hemen ardından gelse de ayrı grup
{
  const s = [at(head(0), 0), at(stem(0), 200), at(head(8), 400), at(stem(8), 600)];
  check('uzaktaki nota ayrı grup', replayGroups(s, { delay: 600, awaiting }), [[0, 1], [2, 3]]);
}
// önce iki öbek baş (arası > 2,5 aralık), sonra geri dönüp ilk öbeğin sapları ve kirişi, sonra ikinci öbeğin sapları:
// saplar ve kiriş kendi başlarının öbeğine katılır (kullanıcı kaydı 13.12)
{
  const s = [at(head(0), 0), at(head(1.5), 300), at(head(5.2), 600), at(head(6.7), 900),
    at(stem(0), 1500), at(stem(1.5), 1800), at(line(0.5, -1, 2.1, -1), 2100), at(stem(5.2), 2400), at(stem(6.7), 2700)];
  check('başlar önce, saplar sonra geri dönülerek: öbeklerine', replayGroups(s, { delay: 600, awaiting }), [[0, 1, 4, 5, 6], [2, 3, 7, 8]]);
}
// başka porte ayrı grup
check('başka porte ayrı grup', replayGroups([at(head(0), 0), at(head(0.5), 100, 1)], { delay: 600, awaiting }), [[0], [1]]);
check('boş', replayGroups([], {}), []);

// dokunuş
check('kısa dokunuş', isTap([{ x: 1, y: 1 }, { x: 1.05, y: 1.02 }], 120), true);
check('uzun basış dokunuş değil', isTap([{ x: 1, y: 1 }, { x: 1.05, y: 1.02 }], 900), false);
check('çizgi dokunuş değil', isTap(line(0, 0, 0, 1), 100), false);
const ink = [at(head(5), 0), at(stem(5), 200)];
check('notanın yanındaki nokta boş yer değil', farFromInk({ x: 6.2, y: 2.5 }, ink), false);
check('uzaktaki dokunuş boş yer', farFromInk({ x: 12, y: 2.5 }, ink), true);
check('portenin epey altı boş yer', farFromInk({ x: 5, y: 6 }, ink), true);

console.log(`barink: ${pass} geçti, ${fail} kaldı`);
if (fail) process.exit(1);
