// Web Audio ile çevrimdışı basit piyano benzeri ses.

let ctx = null;
let master = null;
let active = [];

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

function voice(midi, start, dur, vel = 0.8) {
  const f0 = freq(midi);
  const out = ctx.createGain();
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.setValueAtTime(Math.min(9000, f0 * 8), start);
  lp.frequency.exponentialRampToValueAtTime(Math.max(400, f0 * 2), start + Math.min(1.5, dur + 0.3));
  out.connect(lp).connect(master);

  const partials = [[1, 0.6, 'triangle'], [2, 0.22, 'sine'], [3, 0.08, 'sine'], [4, 0.04, 'sine']];
  const oscs = partials.map(([m, g, type]) => {
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.value = f0 * m;
    o.detune.value = (Math.random() - 0.5) * 4;
    const gg = ctx.createGain();
    gg.gain.value = g;
    o.connect(gg).connect(out);
    return o;
  });
  const peak = 0.35 * vel;
  const end = start + dur;
  const g = out.gain;
  g.setValueAtTime(0.0001, start);
  g.exponentialRampToValueAtTime(peak, start + 0.008);
  g.exponentialRampToValueAtTime(peak * 0.45, start + 0.25);
  g.setTargetAtTime(peak * 0.15, start + 0.25, Math.max(0.3, dur));
  g.cancelScheduledValues(end);
  g.setTargetAtTime(0.0001, end, 0.08);
  oscs.forEach(o => { o.start(start); o.stop(end + 0.6); });
  const v = { oscs, out };
  active.push(v);
  oscs[0].onended = () => { active = active.filter(a => a !== v); };
  return v;
}

// ---------- kudüm (usûl darpları) ----------
// DÜM: sağ kudüm, pes ve dolgun; TEK ailesi: sol kudüm, tiz ve kısa. KÂ kuvvetli, TE-KE zayıf (Yarkın s. 8–11).
const DARP = {
  'düm': { f0: 95, f1: 62, dec: 0.42, vel: 1.0, noise: 0.25, low: true },
  'dü':  { f0: 95, f1: 65, dec: 0.25, vel: 0.8, noise: 0.2, low: true },
  'tek': { f0: 330, f1: 270, dec: 0.13, vel: 0.75, noise: 0.5 },
  'kâ':  { f0: 320, f1: 265, dec: 0.17, vel: 0.85, noise: 0.5 },
  'te':  { f0: 340, f1: 285, dec: 0.1, vel: 0.5, noise: 0.45 },
  'ke':  { f0: 345, f1: 290, dec: 0.09, vel: 0.42, noise: 0.45 },
  'me':  { f0: 340, f1: 285, dec: 0.1, vel: 0.5, noise: 0.45 },
  'hek': { f0: 300, f1: 250, dec: 0.15, vel: 0.8, noise: 0.6 },
  'ta':  { f0: 340, f1: 285, dec: 0.08, vel: 0.35, noise: 0.4 },
};
let noiseBuf = null;
function noiseBuffer() {
  if (noiseBuf) return noiseBuf;
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 0.5, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return noiseBuf;
}
let drumGain = 0.7;
export function setDrumVolume(v) { drumGain = v; }

function drum(name, start) {
  const k = DARP[name] || DARP.tek;
  const out = ctx.createGain();
  out.connect(master);
  const peak = 0.55 * k.vel * drumGain;
  out.gain.setValueAtTime(0.0001, start);
  out.gain.exponentialRampToValueAtTime(peak, start + 0.004);
  out.gain.exponentialRampToValueAtTime(0.0001, start + k.dec);
  // zar sesi: perdesi düşen sinüs
  const o = ctx.createOscillator();
  o.type = 'sine';
  o.frequency.setValueAtTime(k.f0, start);
  o.frequency.exponentialRampToValueAtTime(k.f1, start + k.dec * 0.8);
  o.connect(out);
  // vuruş sesi: süzülmüş gürültü
  const n = ctx.createBufferSource();
  n.buffer = noiseBuffer();
  const bp = ctx.createBiquadFilter();
  bp.type = k.low ? 'lowpass' : 'bandpass';
  bp.frequency.value = k.low ? 500 : 2200;
  bp.Q.value = k.low ? 0.7 : 1.2;
  const ng = ctx.createGain();
  ng.gain.setValueAtTime(k.noise, start);
  ng.gain.exponentialRampToValueAtTime(0.001, start + Math.min(0.06, k.dec));
  n.connect(bp).connect(ng).connect(out);
  o.start(start); o.stop(start + k.dec + 0.05);
  n.start(start); n.stop(start + k.dec + 0.05);
  const v = { oscs: [o, n], out };
  active.push(v);
  o.onended = () => { active = active.filter(a => a !== v); };
}

/** Bir usûl devrini çal (seçerken dinlemek için) */
export function previewUsul(darps, tempo) {
  ensureAudio();
  const spb = 60 / tempo;
  let t = ctx.currentTime + 0.05;
  for (const d of darps) { drum(d.name, t); t += d.beats * spb; }
}

/** Tek nota/akor hemen çal (yazarken geri bildirim) */
export function preview(midis, seconds = 0.5) {
  ensureAudio();
  const t = ctx.currentTime + 0.01;
  midis.forEach(m => voice(m, t, seconds, 0.6));
}

/**
 * events: buildEvents çıktısı; onTick(symIds) çalan sembolleri bildirir.
 * Döndürür: stop()
 */
export function playEvents(events, tempo, onTick, onEnd, fromTime = 0, drums = []) {
  ensureAudio();
  const spb = 60 / tempo;
  const t0 = ctx.currentTime + 0.1;
  const timeline = [];
  for (const ev of events) {
    if (ev.time < fromTime - 1e-6) continue;
    const start = t0 + (ev.time - fromTime) * spb;
    if (ev.kind === 'note') {
      for (const p of ev.pitches) {
        if (p.tieCont) continue; // bağlı devam: yeniden basılmaz
        voice(p.midi, start, Math.max(0.08, (p.soundBeats ?? p.beats) * spb * 0.95));
      }
    }
    if (ev.kind !== 'bar') timeline.push({ start, end: start + ev.beats * spb, ids: ev.syms.map(s => s.id) });
  }
  for (const d of drums) {
    if (d.time < fromTime - 1e-6) continue;
    drum(d.name, t0 + (d.time - fromTime) * spb);
  }
  const last = timeline.length ? timeline[timeline.length - 1].end : t0;
  let raf = null, stopped = false, current = null;
  const tick = () => {
    if (stopped) return;
    const now = ctx.currentTime;
    const cur = timeline.find(t => now >= t.start && now < t.end);
    const key = cur ? cur.ids.join(',') : '';
    if (key !== current) { current = key; onTick(cur ? cur.ids : []); }
    if (now > last + 0.2) { stop(); onEnd && onEnd(); return; }
    raf = requestAnimationFrame(tick);
  };
  raf = requestAnimationFrame(tick);
  function stop() {
    stopped = true;
    if (raf) cancelAnimationFrame(raf);
    const now = ctx.currentTime;
    for (const v of active) {
      try { v.out.gain.cancelScheduledValues(now); v.out.gain.setTargetAtTime(0.0001, now, 0.03); v.oscs.forEach(o => o.stop(now + 0.15)); } catch (e) { /* zaten durdu */ }
    }
    active = [];
    onTick([]);
  }
  return stop;
}
