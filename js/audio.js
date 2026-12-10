// Web Audio ile çevrimdışı basit piyano benzeri ses.
import { timeMap, performNotes } from './perform.js';
export { timeMap };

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

function voice(midi, start, dur, vel = 0.8, glide = null) {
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
    if (glide) { // glissando: süresinin glide.from kesrinden sonra hedef perdeye kayar
      o.frequency.setValueAtTime(f0 * m, start + dur * glide.from);
      o.frequency.linearRampToValueAtTime(freq(glide.to) * m, start + dur);
    }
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
export function playEvents(events, tempo, onTick, onEnd, fromTime = 0, opts = {}) {
  ensureAudio();
  const perf = performNotes(events, tempo, fromTime);
  const tm = perf.tm;
  const t0 = ctx.currentTime + 0.1;
  let timeline = [];
  // bir geçişi (offset saniye sonra) zamanla
  const schedule = offset => {
    const base = t0 + offset;
    for (const n of perf.notes) voice(n.midi, base + n.start, n.dur, n.vel, n.glide);
    for (const t of perf.timeline) timeline.push({ start: base + t.start, end: base + t.end, ids: t.ids });
  };
  // döngü: geçiş bitmeden bir sonrakini kesintisiz zamanla
  const loopBeats = opts.loopBeats || 0;
  const loopSec = loopBeats ? tm.end : 0; // döngü: bir geçişin süresi (olaylar döngünün başından başlar)
  let passes = 0;
  schedule(0); passes = 1;
  if (loopBeats) { schedule(loopSec); passes = 2; }
  let last = timeline.length ? timeline[timeline.length - 1].end : t0;
  let raf = null, stopped = false, current = null;
  const tick = () => {
    if (stopped) return;
    const now = ctx.currentTime;
    if (loopBeats && now > t0 + (passes - 1) * loopSec) {
      schedule(passes * loopSec); passes++;
      timeline = timeline.filter(t => t.end > now - 1);
    }
    // çok partili eserde aynı anda çalan bütün partilerin notaları (tek partide olaylar art arda, örtüşmez)
    const ids = timeline.filter(t => now >= t.start && now < t.end).flatMap(t => t.ids);
    const key = ids.join(',');
    if (key !== current) { current = key; onTick(ids); }
    last = timeline.length ? timeline[timeline.length - 1].end : t0;
    if (!loopBeats && now > last + 0.2) { stop(); onEnd && onEnd(); return; }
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
