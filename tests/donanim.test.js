// Donanım alanına arka arkaya (beklemeden) yazılan birkaç arıza tek grupta gelir: her biri ayrı tanınmalı.
// Mürekkep tests/data/donanim-20261211.json'da: r* Samsung tanıma kayıtlarından (bir kısmı iki arızanın birlikte
// yazılıp tek arıza sanıldığı ya da tanınmadığı gruplar), k* yazım kütüphanesindeki donanım örnekleri (bütün çizgiler
// tek grup sayılarak: hiç duraklamadan yazılmış gibi).
import fs from 'node:fs';
import { recognizeGroup, createPDollar } from '../js/recognizer.js';

let pass = 0, fail = 0;
const check = (n, g, w) => { if (JSON.stringify(g) === JSON.stringify(w)) pass++; else { fail++; console.log(`✗ ${n}\n   beklenen: ${JSON.stringify(w)}\n   gelen:    ${JSON.stringify(g)}`); } };
const fx = JSON.parse(fs.readFileSync(new URL('./data/donanim-20261211.json', import.meta.url), 'utf8'));
const pd = createPDollar();
const Z = { keyStart: 3.4, keyEnd: 7.4, timeStart: 7.4, timeEnd: 10.8, musicStart: 10.8 };
const toPts = ink => ink.map(s => s.map(([x, y]) => ({ x, y })));
const rec = strokes => recognizeGroup(strokes, { notes: [], symbols: [], timesigs: [], keysigs: [], pd, system: 'aeu', headerEnd: 10.8, zones: Z });
const ink = k => toPts(fx[k].ink || fx[k]);
const keyOps = r => r.ops.filter(o => o.op === 'keysig');

// birlikte yazılmış iki arıza (kayıtta tek arıza sanılmış ya da tanınmamış): iki arıza, soldaki ♭ ailesinden, sağdaki ♯
for (const k of ['r2', 'r46', 'r248', 'r249', 'r257', 'r259']) {
  const o = keyOps(rec(ink(k)));
  check(`iki arıza (${k})`, o.length, 2);
  check(`sağdaki diyez (${k})`, o[1] && o[1].acc, 'sharp');
}
check('koma bemolü + bakiye diyezi (r249)', keyOps(rec(ink('r249'))).map(o => o.acc + '@' + o.p), ['b1@4', 'sharp@8']);
check('bakiye bemolü + bakiye diyezi (r257)', keyOps(rec(ink('r257'))).map(o => o.acc + '@' + o.p), ['b4@4', 'sharp@5']);

// tek arıza bölünmez (r230/r231: sapı halkasından kopuk yazılmış bemol)
for (const k of ['r230', 'r231', 'r0', 'r1', 'r5', 'r18', 'r22', 'r60']) check(`tek arıza bölünmez (${k})`, keyOps(rec(ink(k))).length, 1);
// donanım alanına taşan ölçü rakamları (10/4, 10/8) arızalara bölünmez
for (const k of ['r182', 'r192']) check(`ölçü rakamı arıza değil (${k})`, keyOps(rec(ink(k))).length, 0);

// kütüphane örnekleri, duraklamasız: arıza sayısı ve porte yerleri
for (const k of Object.keys(fx).filter(k => k[0] === 'k')) {
  const want = fx[k].label.slice(2).split('_').map(s => parseInt(s));
  check(`duraklamasız donanım ${fx[k].label} (${k})`, keyOps(rec(ink(k))).map(o => o.p), want);
}
check('3 arıza tek seferde (k637)', keyOps(rec(ink('k637'))).map(o => o.acc + '@' + o.p), ['b4@4', 'sharp@8', 'sharp@5']);

// aynı diyez dört kez yan yana (aralıklı): dört ayrı diyez, sırayla; ölçü alanına taşsa da donanım
{
  const one = ink('r60'), xs = one.flat().map(p => p.x), mn = Math.min(...xs), w = Math.max(...xs) - mn;
  const single = keyOps(rec(one))[0].acc;
  for (const gap of [0.6, 0.3]) {
    const four = [0, 1, 2, 3].flatMap(i => one.map(s => s.map(p => ({ x: p.x - mn + 3.6 + i * (w + gap), y: p.y + (i % 2 ? 1.5 : 0) }))));
    const o = keyOps(rec(four));
    check(`dört diyez, boşluk ${gap}`, o.map(x => x.acc), [single, single, single, single]);
    check(`dört diyez soldan sağa (${gap})`, o.every((x, i) => i === 0 || x.x > o[i - 1].x), true);
  }
}

console.log(`donanım: ${pass} geçti, ${fail} kaldı`);
if (fail) process.exit(1);
