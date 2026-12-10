// Cihaz kusuru benzetimi: temiz el yazısı örneklerine başka tabletlerde görülebilecek giriş kusurları eklenir,
// tanımanın her kusurda ne kadar düştüğü ölçülür (yeniden deneme: tools/lib-eval.mjs --recheck).
// Kullanım: node tools/device-sim.mjs <yazim-kutuphanesi-*.json | veri-toplama-*.json>... [--only=<ad>] [--seed=N] [--detail]
//   --only=<ad>: yalnız adı bu metni içeren kusurlar (ör. --only=seyrek)
//   --detail: her kusur için biçim biçim düşüşü yazar
// Örnekler kişisel veridir: geçici dosyalar işletim sisteminin geçici klasörüne yazılır ve hemen silinir, depoya girmez.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { freshEvents, seenFrom } from '../js/input.js';

/** Tekrarlanabilir rastgele sayı (mulberry32) */
export function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const gauss = r => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());

/** Çizginin noktalarına zaman ver (kayıtta yalnız başlangıç ve bitiş var: eşit aralıklı sayılır) */
export function timed(st) {
  const n = st.pts.length, dt = n > 1 ? (st.t1 - st.t0) / (n - 1) : 0;
  return st.pts.map(([x, y], i) => ({ x, y, t: st.t0 + i * dt }));
}
const back = (st, P) => ({ ...st, t0: P.length ? P[0].t : st.t0, t1: P.length ? P[P.length - 1].t : st.t1, pts: P.map(p => [p.x, p.y]) });

/** Uygulamadaki gibi: önceki noktadan 0,03 aralıktan yakın nokta alınmaz */
export function minStep(P) {
  const out = [];
  for (const p of P) { const q = out[out.length - 1]; if (!q || Math.hypot(p.x - q.x, p.y - q.y) >= 0.03) out.push(p); }
  return out;
}

/** Seyrek nokta: saniyede hz nokta (zamana göre doğrusal ara değer) */
export function resample(P, hz) {
  if (P.length < 2) return P;
  const step = 1000 / hz, out = [P[0]];
  let j = 1;
  for (let t = P[0].t + step; t < P[P.length - 1].t; t += step) {
    while (j < P.length - 1 && P[j].t < t) j++;
    const a = P[j - 1], b = P[j], u = b.t > a.t ? (t - a.t) / (b.t - a.t) : 0;
    out.push({ x: a.x + u * (b.x - a.x), y: a.y + u * (b.y - a.y), t });
  }
  out.push(P[P.length - 1]);
  return out;
}

/** Kaba koordinat: px piksellik ızgaraya yuvarla (zoom = aralık başına piksel) */
export const quantize = (P, px, zoom) => P.map(p => ({ ...p, x: Math.round(p.x * zoom / px) * px / zoom, y: Math.round(p.y * zoom / px) * px / zoom }));

/** Titreme: her noktaya σ = px piksel gürültü */
export const jitter = (P, px, zoom, r) => P.map(p => ({ ...p, x: p.x + gauss(r) * px / zoom, y: p.y + gauss(r) * px / zoom }));

/** Geç algılanan değme: çizginin ilk ms milisaniyesi kaybolur */
export function lateStart(P, ms) {
  if (P.length < 3) return P;
  const t = P[0].t + ms, out = P.filter(p => p.t >= t);
  return out.length >= 2 ? out : P.slice(-2);
}

/** iPad Safari: her olay önceki olayın k noktasını yeniden gönderir (rate: tekrar olasılığı) */
export function duplicate(P, rate, r, k = 4) {
  const out = [];
  for (let i = 0; i < P.length; i += k) {
    if (i >= k && r() < rate) out.push(...P.slice(i - k, i));
    out.push(...P.slice(i, i + k));
  }
  return out;
}

/** Uygulamanın düzeltmesi (v116 freshEvents) bu kusurlu girişe uygulanır: olaylar k noktalık partiler halinde gelir */
export function appFilter(P, zoom, k = 4) {
  const out = [P[0]], seen = seenFrom({ clientX: P[0].x * zoom, clientY: P[0].y * zoom, timeStamp: P[0].t });
  // ilk nokta pointerdown'dur; ardından k'lık birleştirilmiş olay listeleri
  for (let i = 1; i < P.length; i += k) {
    const batch = P.slice(i, i + k).map(p => ({ clientX: p.x * zoom, clientY: p.y * zoom, timeStamp: p.t, p }));
    const last = batch[batch.length - 1];
    for (const ce of freshEvents({ ...last, getCoalescedEvents: () => batch }, seen)) out.push(ce.p);
  }
  return out;
}

/** Kalem kaldırmadan kopma: her çizgi prob olasılıkla ortasından gap ms boşlukla ikiye bölünür */
export function penBreak(st, prob, gap, r) {
  const P = timed(st);
  if (P.length < 8 || r() >= prob) return [st];
  const i = 3 + Math.floor(r() * (P.length - 6));
  const a = P.slice(0, i), b = P.slice(i).map(p => ({ ...p, t: p.t + gap }));
  return [back(st, a), back(st, b)];
}

/** Kusurlar: ad, düzey, çizgi dönüşümü (ctx: zoom, r) → çizgi listesi */
export const DEFECTS = [
  ['tekrarlı nokta (iPad Safari)', '%50', (st, c) => [back(st, minStep(duplicate(timed(st), 0.5, c.r)))]],
  ['tekrarlı nokta (iPad Safari)', '%100', (st, c) => [back(st, minStep(duplicate(timed(st), 1, c.r)))]],
  ['tekrarlı nokta + v116 düzeltmesi', '%100', (st, c) => [back(st, minStep(appFilter(duplicate(timed(st), 1, c.r), c.zoom)))]],
  ['seyrek nokta', '120/sn', (st) => [back(st, minStep(resample(timed(st), 120)))]],
  ['seyrek nokta', '60/sn', (st) => [back(st, minStep(resample(timed(st), 60)))]],
  ['seyrek nokta', '30/sn', (st) => [back(st, minStep(resample(timed(st), 30)))]],
  ['kaba koordinat', '1 px', (st, c) => [back(st, minStep(quantize(timed(st), 1, c.zoom)))]],
  ['kaba koordinat', '2 px', (st, c) => [back(st, minStep(quantize(timed(st), 2, c.zoom)))]],
  ['titreme', 'σ 0,5 px', (st, c) => [back(st, minStep(jitter(timed(st), 0.5, c.zoom, c.r)))]],
  ['titreme', 'σ 1 px', (st, c) => [back(st, minStep(jitter(timed(st), 1, c.zoom, c.r)))]],
  ['titreme', 'σ 2 px', (st, c) => [back(st, minStep(jitter(timed(st), 2, c.zoom, c.r)))]],
  ['geç algılanan değme', '15 ms', (st) => [back(st, lateStart(timed(st), 15))]],
  ['geç algılanan değme', '40 ms', (st) => [back(st, lateStart(timed(st), 40))]],
  ['kopan çizgi (birleşir)', '%30 · 30 ms', (st, c) => penBreak(st, 0.3, 30, c.r)],
  ['kopan çizgi (birleşmez)', '%30 · 80 ms', (st, c) => penBreak(st, 0.3, 80, c.r)],
];

/** Örnek kümesine bir kusur uygula (her örnek kendi tohumuyla: sonuç tekrarlanabilir) */
export function applyDefect(samples, fn, seed = 1) {
  return samples.map((s, i) => {
    const c = { zoom: s.zoom || 24, r: rng(seed * 100003 + i) };
    return { ...s, strokes: s.strokes.flatMap(st => fn(st, c)) };
  });
}

function loadSamples(files) {
  const out = [];
  for (const f of files) {
    const d = JSON.parse(fs.readFileSync(f, 'utf8'));
    const raw = d.kind === 'veri' ? d.guided : d.samples;
    if (!Array.isArray(raw)) { console.log(`${f}: örnek yok, atlandı`); continue; }
    for (const s of raw) if (s.kind === 'lib' && s.strokes && s.strokes.length) out.push({ ...s, zoom: s.zoom || d.zoom || 24 });
  }
  return out;
}

const LIB_EVAL = fileURLToPath(new URL('./lib-eval.mjs', import.meta.url));
/** lib-eval --recheck ile ölç: { toplam yüzde, biçim → [doğru, n] } */
function measure(samples) {
  const tmp = path.join(os.tmpdir(), `nd-device-sim-${process.pid}-${Date.now()}.json`);
  fs.writeFileSync(tmp, JSON.stringify({ kind: 'veri', guided: samples }));
  try {
    const out = execFileSync(process.execPath, [LIB_EVAL, tmp, '--recheck'], { encoding: 'utf8', maxBuffer: 64 << 20 });
    const all = +(out.match(/yeniden deneme: ([\d.]+)%/) || [])[1];
    const per = {};
    for (const m of out.matchAll(/^\s*\d+%\s+(.{34})\s+\d+\/\d+\s+yeniden: (\d+)\/(\d+)/gm)) per[m[1].trim()] = [+m[2], +m[3]];
    return { all, per };
  } finally { fs.rmSync(tmp, { force: true }); }
}

function main() {
  const args = process.argv.slice(2), files = args.filter(a => !a.startsWith('--'));
  if (!files.length) { console.error('Dosyaları verin (yazim-kutuphanesi-*.json, veri-toplama-*.json)'); process.exit(1); }
  const only = (args.find(a => a.startsWith('--only=')) || '').slice(7);
  const seed = +((args.find(a => a.startsWith('--seed=')) || '').slice(7) || 1);
  const detail = args.includes('--detail');
  const samples = loadSamples(files);
  console.log(`${samples.length} örnek, ${files.length} dosya\n`);
  const base = measure(samples);
  console.log(`${'temiz (kusursuz)'.padEnd(34)} ${''.padEnd(12)} %${base.all.toFixed(1)}`);
  for (const [name, level, fn] of DEFECTS) {
    if (only && !name.includes(only)) continue;
    const m = measure(applyDefect(samples, fn, seed)), d = m.all - base.all;
    console.log(`${name.padEnd(34)} ${level.padEnd(12)} %${m.all.toFixed(1).padStart(4)}  ${(d >= 0 ? '+' : '') + d.toFixed(1)}${d <= -5 ? '  ◀' : ''}`);
    if (detail) {
      const drops = Object.entries(m.per).map(([k, [ok, n]]) => [k, (base.per[k] ? base.per[k][0] : 0) - ok, n]).filter(x => x[1] > 0).sort((a, b) => b[1] - a[1]).slice(0, 6);
      for (const [k, dd, n] of drops) console.log(`      ${k.padEnd(34)} −${dd}/${n}`);
    }
  }
  console.log('\n◀: tanıma 5 puandan çok düştü');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
