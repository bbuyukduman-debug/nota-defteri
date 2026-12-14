// Ölçü sonunda topluca tanıma (Ayarlar → Yazma → Tanıma: Ölçü bitince): bekleyen çizgilerin gruplara ayrılması, dokunuş
import { barGroups, isTap, farFromInk, skipDots } from '../js/barink.js';

let pass = 0, fail = 0;
const check = (n, g, w) => { if (JSON.stringify(g) === JSON.stringify(w)) pass++; else { fail++; console.log(`✗ ${n}\n   beklenen: ${JSON.stringify(w)}\n   gelen:    ${JSON.stringify(g)}`); } };
const line = (x0, y0, x1, y1) => Array.from({ length: 6 }, (_, i) => ({ x: x0 + (x1 - x0) * i / 5, y: y0 + (y1 - y0) * i / 5 }));
const head = x => line(x - 0.5, 2.5, x + 0.5, 2.6);
const stem = x => line(x + 0.55, 2.4, x + 0.55, -1);
const at = (pts, t0, staff = 0) => ({ pts, t0, t1: t0 + 150, staff });
// Samsung kaydı 13.12 gibi: tek çizgi başlar (eğik kısa çizgi) önce, 4 sn sonra saplar (aşağı, solda), en son kiriş
const dash = x => line(x - 0.35, 2.7, x + 0.35, 2.3);
const down = x => line(x - 0.3, 2.6, x - 0.3, 5.8);
{
  const s = [at(dash(0), 0), at(dash(1.6), 900), at(dash(4.5), 1900), at(dash(6.1), 2900),
    at(down(0), 7000), at(down(1.6), 8000), at(line(-0.4, 5.8, 1.4, 5.9), 9000), at(down(4.5), 10500), at(down(6.1), 11500)];
  check('başlar önce, saplar sonra (uzun aralarla): kirişli çift bir grup, kirişsiz notalar ayrı', barGroups(s, { delay: 700 }), [[0, 1, 4, 5, 6], [2, 7], [3, 8]]);
}
// PR 36'dan: önce iki öbek baş (arası > 2,5 aralık), sonra geri dönüp ilk öbeğin sapları ve kirişi, sonra ikinci öbeğin sapları
{
  const s = [at(head(0), 0), at(head(1.5), 300), at(head(5.2), 600), at(head(6.7), 900),
    at(stem(0), 1500), at(stem(1.5), 1800), at(line(0.5, -1, 2.1, -1), 2100), at(stem(5.2), 2400), at(stem(6.7), 2700)];
  check('başlar önce, saplar sonra geri dönülerek: öbeklerine', barGroups(s, { delay: 600 }), [[0, 1, 4, 5, 6], [2, 3, 7, 8]]);
}
// nota nota yazım, notalar arası duraklama: ayrı gruplar
{
  const s = [at(head(0), 0), at(stem(0), 300), at(head(3), 1500), at(stem(3), 1800)];
  check('nota nota: iki grup', barGroups(s, { delay: 600 }), [[0, 1], [2, 3]]);
}
// sonradan dönülüp sap eklenen nota: sap kendi başına (ölçü çizgisi sanılmasın) değil, başıyla
{
  const s = [at(head(0), 0), at(head(3), 2000), at(stem(3), 2300), at(stem(0), 6000)];
  check('geri dönüp eklenen sap başıyla', barGroups(s, { delay: 600 }), [[0, 3], [1, 2]]);
}
// tek başına çekilen bağ notalara katılmaz, en sonda tanınır
{
  const s = [at(head(0), 0), at(stem(0), 200), at(head(4), 1500), at(stem(4), 1700), at(line(0, 3.4, 4, 3.4), 5000)];
  check('tek başına bağ en sonda', barGroups(s, { delay: 600 }), [[0, 1], [2, 3], [4]]);
}
// peş peşe hızlı yazılan yakın notalar (şimdiki tanımadaki gibi) birleşir
check('hızlı peş peşe yakın notalar birleşir', barGroups([at(head(0), 0), at(stem(0), 200), at(head(2.5), 400), at(stem(2.5), 600)], { delay: 600 }), [[0, 1, 2, 3]]);
// başka porte ayrı grup
check('başka porte ayrı grup', barGroups([at(head(0), 0), at(head(0.5), 100, 1)], { delay: 600 }), [[0], [1]]);
check('boş', barGroups([], {}), []);
// üçleme (kullanıcı 14.12): kirişin hemen üstüne, kirişten sonra beklemeden yazılan "3" notalara katılmaz, en sonda
{
  const three = x => line(x - 0.3, -2.6, x + 0.3, -1.5);
  const s = [at(head(0), 0), at(stem(0), 200), at(head(1.5), 400), at(stem(1.5), 600), at(head(3), 800), at(stem(3), 1000),
    at(line(0.5, -1, 3.6, -1), 1200), at(three(2), 1400)];
  check('kirişli üçlemenin rakamı en sonda', barGroups(s, { delay: 600 }), [[0, 1, 2, 3, 4, 5, 6], [7]]);
}
{
  // kirişsiz dörtlük üçleme: rakam ortadaki notanın üstünde, son nota yazılmadan önce yazılmış
  const s = [at(head(0), 0), at(stem(0), 200), at(head(2.8), 1500), at(stem(2.8), 1700), at(line(3.2, -2.8, 3.6, -1.6), 2600),
    at(head(5.6), 3800), at(stem(5.6), 4000)];
  check('kirişsiz üçleme rakamı son notadan sonra', barGroups(s, { delay: 600 }), [[0, 1], [2, 3], [5, 6], [4]]);
}
{
  // akor: üstteki baş sapla aynı yükseklikte, ayrılmaz; kirişin altındaki arıza da ayrılmaz
  const s = [at(head(0), 0), at(line(-0.5, 1.5, 0.5, 1.6), 200), at(stem(0), 400)];
  check('akorun başları ayrılmaz', barGroups(s, { delay: 600 }), [[0, 1, 2]]);
  const acc = [at(head(0), 0), at(stem(0), 200), at(line(1.6, 1.6, 1.6, 3.2), 400), at(head(2.5), 600), at(stem(2.5), 800), at(line(0.5, -1, 3.1, -1), 1000)];
  check('kirişin altındaki arıza notasıyla', barGroups(acc, { delay: 600 }), [[0, 1, 2, 3, 4, 5]]);
}

// dokunuş
check('kısa dokunuş', isTap([{ x: 1, y: 1 }, { x: 1.05, y: 1.02 }], 120), true);
check('uzun basış dokunuş değil', isTap([{ x: 1, y: 1 }, { x: 1.05, y: 1.02 }], 900), false);
check('çizgi dokunuş değil', isTap(line(0, 0, 0, 1), 100), false);
const ink = [at(head(5), 0), at(stem(5), 200)];
check('notanın yanındaki nokta boş yer değil', farFromInk({ x: 6.2, y: 2.5 }, ink), false);
check('uzaktaki dokunuş boş yer', farFromInk({ x: 12, y: 2.5 }, ink), true);
check('portenin epey altı boş yer', farFromInk({ x: 5, y: 7.5 }, ink), true);

// kalem değme noktası (kayıt 14.12 (2)): asıl çizgiden 10 ms önce, başlangıcına yakın tek nokta atılır; kasıtlı nokta kalır
{
  const dot = (x, y, t) => ({ pts: [{ x, y }], t0: t, t1: t + 5, staff: 0 });
  const s = [dot(-0.3, 2.45, 0), at(head(0), 15), at(stem(0), 400), dot(1.4, 2.5, 900), at(head(3), 2000), at(stem(3), 2300), dot(3.6, -0.9, 2470)];
  check('değme noktaları atılır, kasıtlı nokta kalır', skipDots(s), [0, 6]);
}
// kullanıcının kısa saplı notaları (kayıt 14.12 (2): sap ~1.4–1.7), başlar sapların üstünde; kısa sap da rakamı ayırır
{
  const h = (x, y) => line(x - 0.25, y, x + 0.25, y + 0.1), st = (x, y) => line(x, y + 0.3, x, y + 2.0);
  const s = [at(h(0, 0), 0), at(st(0, 0), 200), at(h(2, 0), 400), at(st(2, 0), 600), at(h(4, 0), 800), at(st(4, 0), 1000), at(line(1.8, -2.6, 2.3, -1.5), 1200)];
  check('kısa saplı notalarda rakam ayrı, başlar ayrılmaz', barGroups(s, { delay: 600 }), [[0, 1, 2, 3, 4, 5], [6]]);
}
console.log(`barink: ${pass} geçti, ${fail} kaldı`);
if (fail) process.exit(1);
