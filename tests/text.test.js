// Yazılar (nüans, tempo, ifade) ve çatallar: anlam, yerleşim, çalma
import { newDoc, buildEvents, textRole } from '../js/model.js';
import { layoutStaff, renderSheet } from '../js/render.js';
import { timeMap } from '../js/audio.js';

let pass = 0, fail = 0;
const check = (n, g, w) => { if (JSON.stringify(g) === JSON.stringify(w)) pass++; else { fail++; console.log(`✗ ${n}\n   beklenen: ${JSON.stringify(w)}\n   gelen:    ${JSON.stringify(g)}`); } };
const near = (a, b, e = 1e-6) => Math.abs(a - b) < e;

// --- anlam ---
check('nüans', textRole('mf'), { kind: 'dyn', level: 'mf' });
check('tempo ♩=', textRole('♩ = 88'), { kind: 'tempo', bpm: 88 });
check('tempo sözcüğü', textRole('Yürük'), { kind: 'tempo', bpm: 120 });
check('tempo sözcüğü büyük İ/I', textRole('AĞIR'), { kind: 'tempo', bpm: 56 });
check('rit.', textRole('rit.').kind, 'rit');
check('a tempo', textRole('a tempo').kind, 'atempo');
check('cresc.', textRole('cresc.').kind, 'cresc');
check('dim.', textRole('dim.').kind, 'dim');
check('düz yazı', textRole('( Saz )').kind, 'words');

const mk = () => {
  const d = newDoc('scroll'); d.system = 'west';
  for (let i = 0; i < 8; i++) d.symbols.push({ id: 'n' + i, type: 'note', staff: 0, x: 12 + i * 3, dur: 'q', dots: 0, heads: [{ p: 4, acc: null }] });
  return d;
};

// --- çalma: zamanı yoktur, tempo ve güç değişir ---
{
  const d = mk();
  d.symbols.push({ id: 't1', type: 'text', staff: 0, x: 17.5, place: 'above', text: '♩ = 120' });
  d.symbols.push({ id: 't2', type: 'text', staff: 0, x: 12, place: 'below', text: 'p' });
  d.symbols.push({ id: 't3', type: 'text', staff: 0, x: 30, place: 'below', text: 'f' });
  const ev = buildEvents(d);
  check('yazı olay üretmez', ev.length, 8);
  check('tempo yazıdan önce eserin temposu', ev[1].tempo, 90);
  check('tempo yazıdan sonra değişir', ev[2].tempo, 120);
  check('p hafif', ev[0].vel, 0.52);
  check('f güçlü', ev[6].vel, 0.92);
}
{
  const d = mk();
  d.symbols.push({ id: 'a', type: 'text', staff: 0, x: 12, place: 'below', text: 'p' });
  d.symbols.push({ id: 'h', type: 'hairpin', staff: 0, x: 14, endX: 26, kind: 'cresc' });
  d.symbols.push({ id: 'b', type: 'text', staff: 0, x: 27, place: 'below', text: 'f' });
  const ev = buildEvents(d);
  check('çatal: güç artarak f\'ye varır', ev[1].vel > 0.52 && ev[3].vel > ev[2].vel && ev[4].vel < 0.92, true);
  check('çatal sonrası f', ev[5].vel, 0.92);
}
{
  const d = mk();
  d.symbols.push({ id: 'r', type: 'text', staff: 0, x: 14, place: 'above', text: 'rit.' });
  d.symbols.push({ id: 'a', type: 'text', staff: 0, x: 32, place: 'above', text: 'a tempo' });
  const ev = buildEvents(d);
  check('rit. yavaşlatır', ev[3].tempo < ev[1].tempo && ev[5].tempo < ev[3].tempo, true);
  check('a tempo eski tempoya döner', ev[7].tempo, 90);
}

// --- saniye haritası: her olay kendi temposuyla ---
{
  const d = mk();
  d.symbols.push({ id: 't', type: 'text', staff: 0, x: 17.5, place: 'above', text: '♩ = 120' });
  const tm = timeMap(buildEvents(d), d.tempo);
  check('tempo değişince saniyeler', [tm.sec[1], tm.sec[2], tm.sec[3]].map(v => Math.round(v * 1000) / 1000), [0.667, 1.333, 1.833]);
  check('toplam süre', Math.round(tm.end * 1000) / 1000, 1.333 + 6 * 0.5);
}

// --- yerleşim ---
{
  const d = mk();
  d.symbols[2].heads = [{ p: 12, acc: null }]; // çok yüksek nota
  d.symbols.push({ id: 'u', type: 'text', staff: 0, x: 17.5, place: 'above', text: 'Zemin' });
  d.symbols.push({ id: 'u2', type: 'text', staff: 0, x: 18, place: 'above', text: 'Yürük' });
  d.symbols.push({ id: 'p', type: 'text', staff: 0, x: 12, place: 'below', text: 'p' });
  d.symbols.push({ id: 'h', type: 'hairpin', staff: 0, x: 13.5, endX: 22, kind: 'cresc' });
  d.symbols.push({ id: 'f', type: 'text', staff: 0, x: 23, place: 'below', text: 'f' });
  d.symbols[0].lyric = { text: 'ey', hyphen: false };
  const lay = layoutStaff(d, 0);
  const G = id => lay.geoms.get(id);
  check('üstteki yazı yüksek notanın üstünde', G('u').box.maxY < G('n2').box.minY, true);
  check('çakışan üst yazılar üst üste dizilir', G('u2').box.maxY <= G('u').box.minY + 1e-9 || G('u').box.maxY <= G('u2').box.minY + 1e-9, true);
  check('nüans portenin altında', G('p').box.minY >= 5, true);
  check('nüans ve çatal aynı hizada', near(G('p').box.minY, G('h').box.minY) && near(G('h').box.minY, G('f').box.minY), true);
  check('güfte alttaki yazıların altında', lay.lyricY > G('p').box.maxY + 1, true);
  const svg = renderSheet(d, 80).svg;
  check('nüans çizilir', /class="dyn"[^>]*>p</.test(svg), true);
  check('çatal çizilir', /<path d="M2\d[.\d]* [\d.]+ L13.5 /.test(svg), true);
  check('çatal sağdaki nüansa değmez', G('h').x2 < G('f').box.minX, true);
}

console.log(`\nYazılar: ${pass} geçti, ${fail} kaldı`);
process.exit(fail ? 1 : 0);
