// Web Audio ile çevrimdışı ses: her parti çalgısının sentez tınısıyla çalar (timbres.js). İndirilen örnek yok.
// Perdeler kesirli MIDI sayısıdır (koma sesleri), osilatörlerde ve tel dalgalarında tam Hz'e çevrilir.
import { timeMap, performNotes, clickTimes, countInClicks } from './perform.js';
import { TIMBRES, PLUCK, pluckWave, pluckPeriod, legatoLines, SAMPLE_SETS } from './timbres.js';
export { timeMap };

let ctx = null;
let master = null;
let active = new Set(); // çalan sesler (bitince çıkar; büyük eserde dizi süzmek pahalıydı)

export function ensureAudio() {
  if (!ctx) {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain();
    master.gain.value = 0.5;
    const comp = ctx.createDynamicsCompressor();
    master.connect(comp).connect(ctx.destination);
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

const freq = midi => 440 * Math.pow(2, (midi - 69) / 12);

// ---------- ortak parçalar (bağlam başına önbellek) ----------
const cache = new WeakMap();
function store(c) {
  let s = cache.get(c);
  if (!s) { s = { waves: {}, plucks: new Map(), noise: null }; cache.set(c, s); }
  return s;
}

// harmonik genlikleri (1. harmonikten başlayarak)
const HARM = {
  bowed: Array.from({ length: 40 }, (_, i) => 1 / (i + 1)),
  voice: Array.from({ length: 40 }, (_, i) => 1 / Math.pow(i + 1, 1.25)),
  clarinet: Array.from({ length: 31 }, (_, i) => (i % 2 ? 0.04 / (i + 1) : 1 / (i + 1))),
  oboe: [0.55, 0.9, 1, 0.75, 0.55, 0.35, 0.25, 0.18, 0.12, 0.08, 0.06, 0.04, 0.03, 0.02],
  bassoon: [0.6, 1, 0.7, 0.55, 0.45, 0.3, 0.2, 0.12, 0.08, 0.05, 0.03],
  sax: [1, 0.7, 0.5, 0.42, 0.3, 0.25, 0.18, 0.14, 0.1, 0.08, 0.06, 0.04, 0.03, 0.02],
  flute: [1, 0.22, 0.09, 0.04, 0.015],
  ney: [1, 0.1, 0.06, 0.02],
  organ: [1, 0.8, 0.45, 0.5, 0, 0.3, 0, 0.25],
};
function wave(c, name) {
  const s = store(c);
  if (!s.waves[name]) {
    const h = HARM[name];
    const re = new Float32Array(h.length + 1), im = new Float32Array(h.length + 1);
    h.forEach((a, i) => { im[i + 1] = a; });
    s.waves[name] = c.createPeriodicWave(re, im);
  }
  return s.waves[name];
}
function noiseBuffer(c) {
  const s = store(c);
  if (!s.noise) {
    const n = Math.round(c.sampleRate * 2);
    s.noise = c.createBuffer(1, n, c.sampleRate);
    const d = s.noise.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
  }
  return s.noise;
}
function noiseSource(c, start) {
  const src = c.createBufferSource();
  src.buffer = noiseBuffer(c);
  src.loop = true;
  src.start(start, Math.random() * 1.5);
  return src;
}

/**
 * Osilatör: perde, glissando (glide: { to, from }) ve çarpan (harmonik).
 * path: legato cümlesinin sonraki notaları [{ t, midi, vel }]; perde her notada kısa bir geçişle (port sn) değişir,
 * ses yeniden basılmaz.
 */
function osc(c, type, midi, start, dur, glide, mul = 1, cents = 0, path = null, port = 0.04) {
  const o = c.createOscillator();
  if (typeof type === 'string') o.type = type; else o.setPeriodicWave(type);
  const f0 = freq(midi) * mul;
  o.frequency.setValueAtTime(f0, start);
  if (path) {
    let prev = midi, prevT = start;
    for (const s of path) {
      const pt = Math.min(port, (s.t - prevT) * 0.4);
      o.frequency.setValueAtTime(freq(prev) * mul, s.t - pt);
      o.frequency.exponentialRampToValueAtTime(freq(s.midi) * mul, s.t);
      prev = s.midi; prevT = s.t;
    }
  }
  if (glide) {
    o.frequency.setValueAtTime(f0, start + dur * glide.from);
    o.frequency.linearRampToValueAtTime(freq(glide.to) * mul, start + dur);
  }
  o.detune.value = cents;
  return o;
}

/** Vibrato: gecikmeli başlayan LFO, verilen osilatörlerin detune'una (sent) */
function vibrato(c, oscs, start, stop, rate, depth, delay) {
  if (!depth) return [];
  const lfo = c.createOscillator();
  lfo.frequency.value = rate * (0.96 + Math.random() * 0.08);
  const g = c.createGain();
  g.gain.setValueAtTime(0, start);
  g.gain.setValueAtTime(0, start + delay);
  g.gain.linearRampToValueAtTime(depth, start + delay + 0.35);
  lfo.connect(g);
  oscs.forEach(o => g.connect(o.detune));
  lfo.start(start); lfo.stop(stop);
  return [lfo];
}

/**
 * Gürlük zarfı: atak, isteğe bağlı düşüş (sus seviyesine), bitişte salıverme.
 * path (legato): her notada gürlük o notanın vuruş gücüne yumuşakça geçer (yeniden atak yok); vel: ilk notanın gücü
 */
function envelope(g, start, end, { a, peak, sus = 1, d = 0.3, r = 0.1, path = null, vel = 1 }) {
  const at = Math.min(a, Math.max(0.005, (end - start) * 0.5));
  g.setValueAtTime(0.0001, start);
  g.linearRampToValueAtTime(peak, start + at);
  if (sus < 1) g.setTargetAtTime(peak * sus, start + at, d);
  if (path) for (const s of path) if (s.t > start + at) g.setTargetAtTime(peak * sus * Math.min(1.5, s.vel / Math.max(0.1, vel)), s.t, 0.06);
  g.setTargetAtTime(0.0001, end, r);
  return end + r * 7;
}

// ---------- tınılar ----------
// her kurucu: (c, out, midi, start, dur, vel, glide, t) → { srcs, stop }; out: notanın gürlük düğümü

function piano(c, out, midi, start, dur, vel, glide) {
  const f0 = freq(midi);
  const lp = c.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.setValueAtTime(Math.min(9000, f0 * 8), start);
  lp.frequency.exponentialRampToValueAtTime(Math.max(400, f0 * 2), start + Math.min(1.5, dur + 0.3));
  lp.connect(out);
  const partials = [[1, 0.6, 'triangle'], [2, 0.22, 'sine'], [3, 0.08, 'sine'], [4, 0.04, 'sine']];
  const srcs = partials.map(([m, g, type]) => {
    const o = osc(c, type, midi, start, dur, glide, m, (Math.random() - 0.5) * 4);
    const gg = c.createGain(); gg.gain.value = g;
    o.connect(gg).connect(lp);
    return o;
  });
  const peak = 0.35 * vel, end = start + dur, g = out.gain;
  g.setValueAtTime(0.0001, start);
  g.exponentialRampToValueAtTime(peak, start + 0.008);
  g.exponentialRampToValueAtTime(peak * 0.45, start + 0.25);
  g.setTargetAtTime(peak * 0.15, start + 0.25, Math.max(0.3, dur));
  g.cancelScheduledValues(end);
  g.setTargetAtTime(0.0001, end, 0.08);
  return { srcs, stop: end + 0.6 };
}

function organ(c, out, midi, start, dur, vel, glide) {
  const o = osc(c, wave(c, 'organ'), midi, start, dur, glide);
  const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 6000;
  o.connect(lp).connect(out);
  return { srcs: [o], stop: envelope(out.gain, start, start + dur, { a: 0.015, peak: 0.16 * vel, r: 0.05 }) };
}

function mallet(c, out, midi, start, dur, vel, glide, t) {
  const tim = t === 'timpani';
  const parts = tim ? [[1, 1, 1.6], [1.5, 0.5, 1.1], [1.98, 0.35, 0.8], [2.44, 0.2, 0.5]]
    : midi >= 84 ? [[1, 1, 1.3], [2.76, 0.3, 0.25], [5.4, 0.12, 0.08]] // glockenspiel, çelesta
      : [[1, 1, 0.5], [3.93, 0.35, 0.12], [9.2, 0.1, 0.04]]; // ksilofon
  const end = start + Math.max(dur, tim ? 1.2 : 0.4);
  const srcs = parts.map(([m, a, dec]) => {
    const o = osc(c, 'sine', midi, start, dur, glide, m);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, start);
    g.gain.linearRampToValueAtTime(a, start + 0.003);
    g.gain.setTargetAtTime(0.0001, start + 0.003, dec / 3);
    o.connect(g).connect(out);
    return o;
  });
  if (tim) { // tokmak vuruşu
    const n = noiseSource(c, start);
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 260;
    const g = c.createGain();
    g.gain.setValueAtTime(0.6, start); g.gain.setTargetAtTime(0.0001, start, 0.015);
    n.connect(lp).connect(g).connect(out);
    srcs.push(n);
  }
  out.gain.setValueAtTime(0.3 * vel, start);
  out.gain.setTargetAtTime(0.0001, start + dur + 0.05, tim ? 0.25 : 0.1);
  return { srcs, stop: Math.max(end, start + dur + 1) };
}

/** Telli çalgılar: Karplus-Strong dalgası, playbackRate ile tam perdeye */
function pluck(c, out, midi, start, dur, vel, glide, t) {
  const p = PLUCK[t];
  const sr = c.sampleRate;
  const f = freq(midi);
  const N = pluckPeriod(sr, f);
  const s = store(c);
  const key = t + ':' + N;
  let item = s.plucks.get(key);
  if (!item) {
    if (s.plucks.size > 400) s.plucks.clear();
    const len = Math.round(sr * Math.min(6, Math.max(0.5, p.t60 * 1.2 * Math.pow(440 / f, 0.35))));
    const w = pluckWave(sr, N, len, p);
    const buf = c.createBuffer(1, len, sr);
    buf.getChannelData(0).set(w.data);
    item = { buf, freq: w.freq };
    s.plucks.set(key, item);
  }
  const rate = f / item.freq;
  const srcs = [];
  // gövde: rezonanslar ve üst sınır
  const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = p.lp; lp.Q.value = 0.5;
  let node = lp;
  for (const [fr, q, db] of p.body) {
    const pk = c.createBiquadFilter(); pk.type = 'peaking'; pk.frequency.value = fr; pk.Q.value = q; pk.gain.value = db;
    node.connect(pk); node = pk;
  }
  node.connect(out);
  if (p.pick) { // mızrap: kısa, tiz gürültü vuruşu
    const n = noiseSource(c, start);
    const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 2600; bp.Q.value = 0.9;
    const g = c.createGain();
    g.gain.setValueAtTime(p.pick, start); g.gain.setTargetAtTime(0.0001, start, 0.006);
    n.connect(bp).connect(g).connect(out);
    srcs.push(n);
  }
  const courses = p.course === 3 ? [-1.5, 0, 1.6] : p.course === 2 ? [-1.2, 1.2] : [0];
  courses.forEach((cents, i) => {
    const src = c.createBufferSource();
    src.buffer = item.buf;
    const r0 = rate * Math.pow(2, cents / 1200);
    src.playbackRate.setValueAtTime(r0, start);
    if (glide) {
      src.playbackRate.setValueAtTime(r0, start + dur * glide.from);
      src.playbackRate.linearRampToValueAtTime(r0 * freq(glide.to) / f, start + dur);
    }
    const g = c.createGain(); g.gain.value = 1 / Math.sqrt(courses.length);
    src.connect(g).connect(lp);
    src.start(start + i * 0.0015);
    srcs.push(src);
  });
  const end = start + dur;
  const r = t === 'harp' || t === 'kanun' || t === 'tanbur' ? 0.35 : 0.09; // açık teller tınlamayı sürdürür
  out.gain.setValueAtTime(0.55 * vel * p.gain, start);
  out.gain.setTargetAtTime(0.0001, end, r);
  return { srcs, stop: Math.min(start + item.buf.duration + 0.05, end + r * 7) };
}

// a: atak; lp: üst sınır (Hz); body: gövde rezonansları [Hz, Q, dB]; vib: [hız, sent, gecikme]; bow: yay sürtünmesi;
// port: legato geçiş süresi (sn)
const BOWED = {
  violin: { a: 0.08, lp: 9000, body: [[290, 1.5, 3], [1000, 1.2, 2], [2800, 2, 4]], vib: [5.6, 12, 0.18], bow: 0.025, port: 0.035, gain: 1 },
  viola: { a: 0.09, lp: 6500, body: [[230, 1.5, 3], [1800, 2, 4]], vib: [5.3, 11, 0.2], bow: 0.022, port: 0.04, gain: 1 },
  cello: { a: 0.1, lp: 4500, body: [[180, 1.5, 3], [900, 2, 4]], vib: [5, 10, 0.22], bow: 0.02, port: 0.045, gain: 1.1 },
  contrabass: { a: 0.13, lp: 2600, body: [[100, 1.5, 3], [400, 2, 4]], vib: [4.6, 7, 0.25], bow: 0.015, port: 0.05, gain: 1.3 },
  strings: { a: 0.16, lp: 6000, body: [[300, 1, 2], [1500, 1.5, 3]], vib: [5.4, 6, 0.15], bow: 0.012, port: 0.05, gain: 0.9, ens: true },
  // kemençe: kemana yakın, sürekli yay; daha dar gövde (genizden ses), Türk mûsikîsindeki kaydırmalı geçişler biraz daha uzun
  kemence: { a: 0.09, lp: 7500, body: [[450, 1.5, 3], [1350, 2, 5], [3000, 2, 3]], vib: [5.8, 13, 0.22], bow: 0.03, port: 0.06, gain: 0.95 },
};
function bowed(c, out, midi, start, dur, vel, glide, t, path) {
  const p = BOWED[t];
  const end = start + dur;
  const stop = end + 0.6;
  const det = p.ens ? [-8, 0, 7] : [0];
  const srcs = det.map(d => osc(c, wave(c, 'bowed'), midi, start, dur, glide, 1, d, path, p.port));
  const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = Math.min(p.lp, freq(midi) * 14); lp.Q.value = 0.5;
  let node = lp;
  for (const [f, q, db] of p.body) {
    const pk = c.createBiquadFilter(); pk.type = 'peaking'; pk.frequency.value = f; pk.Q.value = q; pk.gain.value = db;
    node.connect(pk); node = pk;
  }
  node.connect(out);
  const mix = c.createGain(); mix.gain.value = 1 / Math.sqrt(det.length);
  srcs.forEach(o => o.connect(mix));
  mix.connect(lp);
  // yay sürtünmesi: yüksek frekanslı hafif gürültü
  const n = noiseSource(c, start);
  const hp = c.createBiquadFilter(); hp.type = 'bandpass'; hp.frequency.value = 3500; hp.Q.value = 0.7;
  const ng = c.createGain(); ng.gain.value = p.bow;
  n.connect(hp).connect(ng).connect(out);
  srcs.push(n);
  srcs.push(...vibrato(c, srcs.slice(0, det.length), start, stop, ...p.vib));
  envelope(out.gain, start, end, { a: p.a, peak: 0.2 * vel * p.gain, sus: 0.85, d: 0.4, r: 0.12, path, vel });
  return { srcs, stop };
}

const WIND = {
  flute: { a: 0.05, breath: 0.05, air: 0.01, chiff: 0.25, vib: [5.2, 10, 0.25], scoop: 0, port: 0.03, gain: 0.75 },
  // ney: nefesli, hafif boğuk; ses pesten gelip oturur, notalar arasında kaydırarak geçer
  ney: { a: 0.12, breath: 0.2, air: 0.05, chiff: 0.35, vib: [4.6, 8, 0.4], scoop: -35, port: 0.055, gain: 0.8 },
};
function wind(c, out, midi, start, dur, vel, glide, t, path) {
  const p = WIND[t];
  const end = start + dur, stop = end + 0.6;
  const f0 = freq(midi);
  const o = osc(c, wave(c, t), midi, start, dur, glide, 1, 0, path, p.port);
  if (p.scoop) { // ney: ses biraz pesten gelip perdesine oturur
    o.detune.setValueAtTime(p.scoop, start);
    o.detune.linearRampToValueAtTime(0, start + 0.09);
  }
  o.connect(out);
  const srcs = [o];
  // nefes: perdenin çevresinde bant geçiren gürültü + üfleme başı (chiff)
  const n = noiseSource(c, start);
  const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = f0 * 1.5; bp.Q.value = 1.2;
  const ng = c.createGain();
  ng.gain.setValueAtTime(0.0001, start);
  ng.gain.linearRampToValueAtTime(p.chiff, start + 0.02);
  ng.gain.setTargetAtTime(p.breath, start + 0.02, 0.05);
  n.connect(bp).connect(ng).connect(out);
  // hava sesi: geniş bantlı, tiz üfleme hışırtısı
  const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 4000;
  const ag = c.createGain(); ag.gain.value = p.air;
  n.connect(hp).connect(ag).connect(out);
  srcs.push(n);
  srcs.push(...vibrato(c, [o], start, stop, ...p.vib));
  envelope(out.gain, start, end, { a: p.a, peak: 0.24 * vel * p.gain, sus: 0.9, d: 0.5, r: 0.08, path, vel });
  return { srcs, stop };
}

const REED = {
  oboe: { w: 'oboe', a: 0.03, lp: 7, vib: [5, 6, 0.25], gain: 0.75 },
  clarinet: { w: 'clarinet', a: 0.035, lp: 8, vib: [5, 0, 0], gain: 0.75 },
  bassoon: { w: 'bassoon', a: 0.04, lp: 6, vib: [4.6, 4, 0.3], gain: 0.9 },
  sax: { w: 'sax', a: 0.03, lp: 9, vib: [5.5, 12, 0.3], gain: 0.8 },
  kazoo: { w: 'sax', a: 0.02, lp: 14, vib: [6, 18, 0.08], gain: 0.7 },
};
function reed(c, out, midi, start, dur, vel, glide, t, path) {
  const p = REED[t];
  const end = start + dur, stop = end + 0.6;
  const o = osc(c, wave(c, p.w), midi, start, dur, glide, 1, 0, path, 0.025);
  const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = Math.min(8000, freq(midi) * p.lp);
  o.connect(lp).connect(out);
  const srcs = [o, ...vibrato(c, [o], start, stop, ...p.vib)];
  envelope(out.gain, start, end, { a: p.a, peak: 0.24 * vel * p.gain, sus: 0.9, d: 0.4, r: 0.06, path, vel });
  return { srcs, stop };
}

function brass(c, out, midi, start, dur, vel, glide, t, path) {
  const horn = t === 'horn';
  const end = start + dur, stop = end + 0.6;
  const f0 = freq(midi);
  const o = osc(c, 'sawtooth', midi, start, dur, glide, 1, 0, path, 0.03);
  const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = horn ? 0.4 : 1.2;
  // parlaklık nefesle açılır: süzgeç atakta yükselir, sonra oturur
  const open = Math.min(9000, f0 * (horn ? 3 : 4 + 4 * Math.min(1, vel)));
  const settle = Math.min(7000, f0 * (horn ? 2.2 : 3.2));
  lp.frequency.setValueAtTime(f0 * 1.1, start);
  lp.frequency.linearRampToValueAtTime(open, start + (horn ? 0.09 : 0.05));
  lp.frequency.setTargetAtTime(settle, start + 0.1, 0.2);
  o.connect(lp).connect(out);
  envelope(out.gain, start, end, { a: horn ? 0.07 : 0.035, peak: 0.2 * vel * (horn ? 1.2 : 1), sus: 0.85, d: 0.3, r: 0.07, path, vel });
  return { srcs: [o], stop };
}

function choir(c, out, midi, start, dur, vel, glide, t, path) {
  const end = start + dur, stop = end + 0.8;
  const male = midi < 57;
  // "aa" ünlüsünün formantları (Hz, göreli kazanç, Q)
  const F = male ? [[700, 1, 6], [1150, 0.5, 8], [2600, 0.22, 10]] : [[850, 1, 6], [1250, 0.45, 8], [2950, 0.2, 10]];
  const srcs = [-7, 6].map(d => osc(c, wave(c, 'voice'), midi, start, dur, glide, 1, d, path, 0.05));
  const mix = c.createGain(); mix.gain.value = 0.7;
  srcs.forEach(o => o.connect(mix));
  for (const [fr, g, q] of F) {
    const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = fr; bp.Q.value = q;
    const gg = c.createGain(); gg.gain.value = g * 4;
    mix.connect(bp).connect(gg).connect(out);
  }
  // temel ses formantların dışında kalmasın (pes notalarda gövde)
  const body = c.createBiquadFilter(); body.type = 'lowpass'; body.frequency.value = Math.min(1200, freq(midi) * 1.6);
  const bg = c.createGain(); bg.gain.value = 0.5;
  mix.connect(body).connect(bg).connect(out);
  srcs.push(...vibrato(c, srcs.slice(), start, stop, 5, 14, 0.3));
  envelope(out.gain, start, end, { a: 0.12, peak: 0.22 * vel, sus: 0.9, d: 0.5, r: 0.15, path, vel });
  return { srcs, stop };
}

// ---------- gerçek kayıtlar (örnek setleri) ----------
const banks = new Map(); // set adı → { notes: [{ midi (sent düzeltmeli), buf, loopStart, loopEnd }] } ya da yükleme sözü

/**
 * Örnek setini indirip çözer (sounds/<ad>/index.json + FLAC). Bir kez yüklenir; hata olursa sentez sürer.
 * base: uygulamanın kök adresi (testlerde değişebilir). Döndürür: Promise<bool>
 */
export function loadSet(name, c = null, base = '') {
  const have = banks.get(name);
  if (have) return have.ready;
  const bank = { notes: null };
  bank.ready = (async () => {
    try {
      const cx = c || ensureAudio();
      const dir = `${base}sounds/${name}/`;
      const idx = await (await fetch(dir + 'index.json')).json();
      bank.notes = await Promise.all(idx.notes.map(async n => {
        const ab = await (await fetch(dir + n.file)).arrayBuffer();
        const buf = await new Promise((ok, no) => cx.decodeAudioData(ab, ok, no));
        return { midi: n.midi + (n.cents || 0) / 100, buf, loopStart: n.loopStart, loopEnd: n.loopEnd && Math.min(n.loopEnd, buf.duration) };
      }));
      bank.oneshot = !!idx.oneshot;
      return true;
    } catch (e) {
      console.warn('Nota Defteri: örnek seti yüklenemedi', name, e);
      banks.delete(name); // sonra yeniden denenebilsin
      return false;
    }
  })();
  banks.set(name, bank);
  return bank.ready;
}
/** Set yüklendi mi */
export const setReady = name => !!(banks.get(name) && banks.get(name).notes);

/** Tınıların örnek setlerinden inmemiş olanlar (boş dizi: hepsi hazır) */
export function missingSets(timbres) {
  return [...new Set(Object.values(timbres || {}).map(t => SAMPLE_SETS[t]).filter(n => n && !setReady(n)))];
}

const nearest = (bank, midi) => bank.notes.reduce((a, b) => (Math.abs(b.midi - midi) < Math.abs(a.midi - midi) ? b : a));
const ATTACK_SKIP = 0.22; // legatoda sonraki notanın örneği yay atağından sonrasından başlar

// tek vuruşlu kayıtlar (piyano, arp, glockenspiel): nota bitince sönme süresi (sn)
const RING = { piano: 0.12, harp: 0.7, glock: 1.0, timpani: 1.2 };

/** Tek vuruşlu kayıt: döngü yok, kendi sönümüyle biter */
function oneshot(c, out, bank, midi, start, dur, vel, glide, t) {
  const s = nearest(bank, midi);
  const src = c.createBufferSource();
  src.buffer = s.buf;
  const rate = Math.pow(2, (midi - s.midi) / 12);
  src.playbackRate.setValueAtTime(rate, start);
  if (glide) {
    src.playbackRate.setValueAtTime(rate, start + dur * glide.from);
    src.playbackRate.linearRampToValueAtTime(rate * Math.pow(2, (glide.to - midi) / 12), start + dur);
  }
  src.connect(out);
  src.start(start);
  const r = RING[t] ?? 0.3;
  const end = start + dur;
  out.gain.setValueAtTime(0.7 * Math.min(1.3, vel / 0.8), start);
  out.gain.setTargetAtTime(0.0001, end, r);
  return { srcs: [src], stop: Math.min(start + s.buf.duration / rate + 0.05, end + r * 6) };
}

/** Gerçek kayıtla nota (ve legato cümlesi): örnek döngüyle uzar, perde playbackRate ile tam (koma) oturur */
function sampled(c, out, bank, midi, start, dur, vel, glide, t, path) {
  if (bank.oneshot) return oneshot(c, out, bank, midi, start, dur, vel, glide, t);
  const end = start + dur;
  // kemençe: keman kaydını daha dar, genizden gelen gövdeye benzet
  let input = out;
  if (t === 'kemence') {
    const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 300; hp.Q.value = 0.6;
    const pk = c.createBiquadFilter(); pk.type = 'peaking'; pk.frequency.value = 1400; pk.Q.value = 1.6; pk.gain.value = 7;
    const pk2 = c.createBiquadFilter(); pk2.type = 'peaking'; pk2.frequency.value = 650; pk2.Q.value = 1.2; pk2.gain.value = -4;
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 6500; lp.Q.value = 0.5;
    hp.connect(pk2).connect(pk).connect(lp).connect(out);
    input = hp;
  }
  const notes = [{ t: start, midi, vel }, ...(path || [])];
  const srcs = [];
  let prev = null;
  notes.forEach((n, i) => {
    const s = nearest(bank, n.midi);
    const src = c.createBufferSource();
    src.buffer = s.buf;
    src.loop = true; src.loopStart = s.loopStart; src.loopEnd = s.loopEnd;
    const rate = Math.pow(2, (n.midi - s.midi) / 12);
    src.playbackRate.setValueAtTime(rate, n.t);
    const g = c.createGain();
    const lvl = Math.min(1.3, n.vel / 0.8);
    if (i === 0) g.gain.setValueAtTime(lvl, n.t);
    else { // legato: önceki ses kısa bir kaydırmayla yeni perdeye kayarken söner, yenisi atağı olmadan girer
      g.gain.setValueAtTime(0.0001, n.t - 0.01);
      g.gain.linearRampToValueAtTime(lvl, n.t + 0.05);
      const pr = prev.src.playbackRate;
      pr.setValueAtTime(prev.rate, n.t - 0.035);
      pr.exponentialRampToValueAtTime(prev.rate * Math.pow(2, (n.midi - prev.midi) / 12), n.t + 0.03);
      prev.g.gain.setValueAtTime(prev.lvl, n.t - 0.01);
      prev.g.gain.linearRampToValueAtTime(0.0001, n.t + 0.06);
      try { prev.src.stop(n.t + 0.1); } catch (e) { /* */ }
    }
    src.connect(g).connect(input);
    src.start(i === 0 ? n.t : n.t - 0.01, i === 0 ? 0 : ATTACK_SKIP);
    srcs.push(src);
    prev = { src, g, rate, lvl, midi: n.midi };
  });
  if (glide && notes.length === 1) {
    const pr = srcs[0].playbackRate, r0 = prev.rate;
    pr.setValueAtTime(r0, start + dur * glide.from);
    pr.linearRampToValueAtTime(r0 * Math.pow(2, (glide.to - midi) / 12), end);
  }
  const peak = 0.55 * Math.min(1, vel / 0.8) * (t === 'kemence' ? 0.9 : 1);
  out.gain.setValueAtTime(0.0001, start);
  out.gain.linearRampToValueAtTime(peak, start + 0.012);
  out.gain.setTargetAtTime(0.0001, end, 0.1);
  return { srcs, stop: end + 0.8 };
}

// ---------- perdesiz vurmalılar ----------
// midi: GM vurmalı tuşu (35 bas davul … 81 açık üçgen). Gürültü + süzgeç + perdesi düşen sinüsle kurulur.
const DRUM_KIND = k => k === 35 || k === 36 ? 'kick' : k === 38 || k === 40 || k === 37 || k === 39 ? 'snare'
  : [41, 43, 45, 47, 48, 50].includes(k) ? 'tom' : k === 42 || k === 44 ? 'hatC' : k === 46 ? 'hatO'
    : [49, 51, 52, 53, 55, 57, 59].includes(k) ? 'cym' : k === 80 || k === 81 ? 'tri' : k === 54 ? 'tamb'
      : k === 75 || k === 76 || k === 77 ? 'wood' : 'tom';
function drum(c, out, key, start, dur, vel) {
  key = Math.round(key);
  const kind = DRUM_KIND(key), srcs = [];
  const tone = (f0, f1, dec, amp, type = 'sine') => {
    const o = c.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(f0, start); o.frequency.exponentialRampToValueAtTime(f1, start + dec);
    const g = c.createGain(); g.gain.setValueAtTime(amp, start); g.gain.setTargetAtTime(0.0001, start + 0.005, dec / 2.5);
    o.connect(g).connect(out); srcs.push(o);
  };
  const noise = (type, fr, q, dec, amp) => {
    const n = noiseSource(c, start);
    const fl = c.createBiquadFilter(); fl.type = type; fl.frequency.value = fr; fl.Q.value = q;
    const g = c.createGain(); g.gain.setValueAtTime(amp, start); g.gain.setTargetAtTime(0.0001, start + 0.002, dec / 2.5);
    n.connect(fl).connect(g).connect(out); srcs.push(n);
  };
  let len = 0.4;
  // ziller: kayıt indiyse kayıttan (asma zil tuşları 51/53/59: tokmakla asma zil; ötekiler çarpma zil), kendi sönümüyle
  const cb = kind === 'cym' && banks.get('cymbals');
  if (cb && cb.notes) {
    const s = cb.notes.reduce((a, b) => (Math.abs(b.midi - (key === 51 || key === 53 || key === 59 ? 51 : 49)) < Math.abs(a.midi - (key === 51 || key === 53 || key === 59 ? 51 : 49)) ? b : a));
    const src = c.createBufferSource();
    src.buffer = s.buf;
    src.connect(out);
    srcs.push(src);
    out.gain.setValueAtTime(0.8 * Math.min(1.3, vel / 0.8), start);
    return { srcs, stop: start + s.buf.duration + 0.05 };
  }
  if (kind === 'kick') { tone(150, 45, 0.35, 1.2); noise('lowpass', 900, 0.7, 0.02, 0.4); len = 0.5; }
  else if (kind === 'snare') { tone(240, 170, 0.08, 0.5, 'triangle'); noise('highpass', 1200, 0.6, key === 37 ? 0.04 : 0.18, 0.8); len = 0.3; }
  else if (kind === 'tom') { const f = 70 + (key - 41) * 14; tone(f * 1.5, f, 0.35, 1); noise('lowpass', 1500, 0.7, 0.03, 0.2); len = 0.6; }
  else if (kind === 'hatC') { noise('highpass', 7000, 0.8, 0.05, 0.5); len = 0.12; }
  else if (kind === 'hatO') { noise('highpass', 6500, 0.8, 0.5, 0.45); len = 0.7; }
  else if (kind === 'cym') { const d = key === 51 || key === 59 ? 1.2 : key === 53 ? 0.8 : 2.2; noise('highpass', key === 53 ? 3000 : 5000, 0.5, d, 0.5); if (key === 53) tone(2200, 2200, 0.8, 0.12); len = d + 0.2; }
  else if (kind === 'tri') { const d = key === 80 ? 0.12 : 2.5; [[4200, 0.25], [6100, 0.12], [8300, 0.08]].forEach(([f, a]) => tone(f, f, d, a)); len = d + 0.1; }
  else if (kind === 'tamb') { noise('bandpass', 9000, 1.5, 0.25, 0.7); tone(520, 400, 0.04, 0.15, 'triangle'); len = 0.35; }
  else if (kind === 'wood') { const f = key === 75 ? 2500 : key === 76 ? 1500 : 1000; tone(f, f * 0.95, 0.06, 0.7); noise('bandpass', f, 4, 0.02, 0.3); len = 0.12; }
  out.gain.setValueAtTime(0.5 * vel, start);
  return { srcs, stop: start + Math.max(len, 0.1) + 0.05 };
}

const BUILD = { piano, organ, mallet, timpani: mallet, pluck, bowed, wind, reed, brass, choir, drum };

/**
 * Bir nota: verilen bağlamda (canlı ya da OfflineAudioContext) dest'e bağlı ses kurar.
 * timbre: TIMBRES anahtarı (bilinmeyende piyano). path: legato cümlesinin sonraki notaları [{ t, midi, vel }]
 * (yalnız legato tınılarda; dur bütün cümlenin süresidir). Döndürür: { srcs, out }
 */
export function renderNote(c, dest, timbre, midi, start, dur, vel = 0.8, glide = null, path = null) {
  const t = TIMBRES[timbre] ? timbre : 'piano';
  const kind = t === 'timpani' ? 'timpani' : TIMBRES[t].kind;
  const out = c.createGain();
  out.gain.value = 0;
  out.connect(dest);
  const p = path && path.length ? path : null;
  const set = SAMPLE_SETS[t];
  // perdesiz vurmalılar her zaman kendi kurucusuyla (zil kaydını kendisi kullanır)
  const v = set && setReady(set) && kind !== 'drum' ? sampled(c, out, banks.get(set), midi, start, dur, vel, glide, t, p) : BUILD[kind](c, out, midi, start, dur, vel, glide, t, p);
  // kurucuların kendisi başlatmadığı kaynaklar burada başlar (başlamış olanlarda start hata verir, geçilir)
  for (const s of v.srcs) {
    try { s.start(start); } catch (e) { /* zaten başladı */ }
    try { s.stop(v.stop); } catch (e) { /* */ }
  }
  return { srcs: v.srcs, out };
}

function voice(midi, start, dur, vel = 0.8, glide = null, timbre = 'piano', dest = master, path = null) {
  const v = renderNote(ctx, dest, timbre, midi, start, dur, vel, glide, path);
  active.add(v);
  v.srcs[0].onended = () => { active.delete(v); };
  return v;
}

/** Metronom tıkı: kısa, tahta benzeri vuruş; ölçü başı daha tiz ve güçlü */
export function renderClick(c, dest, start, strong = false) {
  const o = c.createOscillator(), g = c.createGain();
  o.type = 'triangle';
  o.frequency.setValueAtTime(strong ? 1760 : 1320, start);
  o.frequency.exponentialRampToValueAtTime(strong ? 1200 : 900, start + 0.04);
  g.gain.setValueAtTime(0.0001, start);
  g.gain.exponentialRampToValueAtTime(strong ? 0.9 : 0.55, start + 0.002);
  g.gain.exponentialRampToValueAtTime(0.0001, start + 0.06);
  o.connect(g).connect(dest);
  o.start(start); o.stop(start + 0.08);
  return { srcs: [o], out: g };
}
function click(start, strong, dest) {
  const v = renderClick(ctx, dest, start, strong);
  active.add(v);
  v.srcs[0].onended = () => { active.delete(v); };
}

/** Tek nota/akor hemen çal (yazarken geri bildirim); timbre: partinin tınısı */
export function preview(midis, seconds = 0.5, timbre = 'piano') {
  ensureAudio();
  const set = SAMPLE_SETS[timbre];
  if (set && !setReady(set)) loadSet(set); // ilk notada sentez, set inince gerçek kayıt
  const t = ctx.currentTime + 0.01;
  midis.forEach(m => voice(m, t, seconds, 0.6, null, timbre));
}

/**
 * events: buildEvents çıktısı; onTick(symIds) çalan sembolleri bildirir.
 * opts.timbres: parti id → tını (timbres.js timbreMap); partisi olmayan notalar piyanoyla çalar.
 * opts.chords: akor sembolleri de çalınır (piyanoyla).
 * opts.metronome: vuruşlarda tık; opts.countIn: çalmadan önce bir ölçü sayım; opts.system: 'aeu' | 'west' (vuruş birimi).
 * Döndürür: stop()
 */
export function playEvents(events, tempo, onTick, onEnd, fromTime = 0, opts = {}) {
  ensureAudio();
  const perf = performNotes(events, tempo, fromTime, { chords: opts.chords });
  const tm = perf.tm;
  const sysOpt = { system: opts.system };
  const pre = opts.countIn ? countInClicks(events, tempo, fromTime, sysOpt) : null;
  const t00 = ctx.currentTime + 0.1;
  const t0 = t00 + (pre ? pre.sec : 0);
  const clicks = opts.metronome ? clickTimes(events, tempo, fromTime, sysOpt) : [];
  const timbres = opts.timbres || {};
  // çok partili eserde partiler toplamı taşmasın: parti sayısına göre kısılır
  const nParts = new Set(perf.notes.map(n => n.part)).size;
  const bus = ctx.createGain();
  bus.gain.value = Math.min(1, 1.6 / Math.sqrt(Math.max(1, nParts)));
  bus.connect(master);
  const clickBus = ctx.createGain();
  clickBus.gain.value = 0.35;
  clickBus.connect(master);
  if (pre) for (const k of pre.clicks) click(t00 + k.start, k.strong, clickBus);
  // Sesler önden yalnız birkaç saniyelik pencere için kurulur (çalarken sürekli): büyük partisyonda bütün eserin
  // binlerce sesini başta kurmak saniyelerce donduruyor, tablette ses kesiliyordu.
  const LOOKAHEAD = 2.5;
  const lines = legatoLines(perf.notes, timbres).sort((a, b) => a.notes[0].start - b.notes[0].start);
  const tl = perf.timeline.slice().sort((a, b) => a.start - b.start);
  // döngü: geçiş bitmeden bir sonrakini kesintisiz zamanla
  const loopBeats = opts.loopBeats || 0;
  const loopSec = loopBeats ? tm.end : 0; // döngü: bir geçişin süresi (olaylar döngünün başından başlar)
  const passes = []; // zamanlanan geçişler: { base, li, ci, ti }
  const addPass = offset => passes.push({ base: t0 + offset, li: 0, ci: 0, ti: 0 });
  let timeline = []; // görünür sırası gelmiş çalma aralıkları (başlangıç sırasıyla)
  const pump = () => {
    const horizon = ctx.currentTime + LOOKAHEAD;
    for (const ps of passes) {
      const base = ps.base;
      while (ps.li < lines.length && base + lines[ps.li].notes[0].start < horizon) {
        const ln = lines[ps.li++];
        const n = ln.notes[0], t = n.timbre || timbres[n.part] || 'piano';
        const path = ln.notes.slice(1).map(m => ({ t: base + m.start, midi: m.midi, vel: m.vel }));
        voice(n.midi, base + n.start, ln.end - n.start, n.vel, n.glide, t, bus, path);
      }
      while (ps.ci < clicks.length && base + clicks[ps.ci].start < horizon) {
        const k = clicks[ps.ci++];
        if (!loopBeats || k.start < loopSec - 1e-3) click(base + k.start, k.strong, clickBus);
      }
      while (ps.ti < tl.length && base + tl[ps.ti].start < horizon) { const t = tl[ps.ti++]; timeline.push({ start: base + t.start, end: base + t.end, ids: t.ids }); }
    }
  };
  addPass(0);
  let nPass = 0;
  if (loopBeats) addPass(++nPass * loopSec);
  pump();
  const endAt = t0 + (tl.length ? Math.max(...tl.map(t => t.end)) : 0);
  let raf = null, stopped = false, current = null;
  // sekme arkadayken rAF durur: zamanlama yine sürsün
  const iv = setInterval(() => { if (!stopped) pump(); }, 400);
  const tick = () => {
    if (stopped) return;
    const now = ctx.currentTime;
    if (loopBeats && now > passes[passes.length - 1].base) {
      addPass(++nPass * loopSec);
      if (passes.length > 3) passes.shift();
    }
    pump();
    // bitenleri at; çok partili eserde aynı anda çalan bütün partilerin notaları
    if (timeline.length && timeline[0].end <= now - 1) timeline = timeline.filter(t => t.end > now - 1);
    const ids = [];
    for (const t of timeline) { if (t.start > now) break; if (now < t.end) ids.push(...t.ids); }
    const key = ids.join(',');
    if (key !== current) { current = key; onTick(ids); }
    if (!loopBeats && now > endAt + 0.2) { stop(); onEnd && onEnd(); return; }
    raf = requestAnimationFrame(tick);
  };
  raf = requestAnimationFrame(tick);
  function stop() {
    stopped = true;
    clearInterval(iv);
    if (raf) cancelAnimationFrame(raf);
    const now = ctx.currentTime;
    for (const v of active) {
      try { v.out.gain.cancelScheduledValues(now); v.out.gain.setTargetAtTime(0.0001, now, 0.03); } catch (e) { /* */ }
      v.srcs.forEach(o => { try { o.stop(now + 0.15); } catch (e) { /* zaten durdu */ } });
    }
    active.clear();
    setTimeout(() => { try { bus.disconnect(); clickBus.disconnect(); } catch (e) { /* */ } }, 400);
    onTick([]);
  }
  return stop;
}
