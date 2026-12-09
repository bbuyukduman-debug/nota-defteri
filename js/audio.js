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
/**
 * Olayların saniye cinsinden başlangıçları: her olay kendi temposuyla (ev.tempo, yazılardan; yoksa eserin temposu)
 * sürer. Döndürür: { sec: [...], spb: [...], end } (end: son olayın bitişi)
 */
export function timeMap(events, tempo) {
  const sec = [], spb = [];
  let t = 0, prev = null;
  events.forEach((ev, i) => {
    if (prev) t += ((ev.time - prev.time) + (prev.hold || 0)) * spb[i - 1];
    sec.push(t);
    spb.push(60 / (ev.tempo || tempo));
    prev = ev;
  });
  const n = events.length;
  return { sec, spb, end: n ? sec[n - 1] + (events[n - 1].beats + (events[n - 1].hold || 0)) * spb[n - 1] : 0 };
}

export function playEvents(events, tempo, onTick, onEnd, fromTime = 0, opts = {}) {
  ensureAudio();
  const tm = timeMap(events, tempo);
  const i0 = events.findIndex(ev => ev.time >= fromTime - 1e-6);
  const fromSec = i0 >= 0 ? tm.sec[i0] : 0;
  const t0 = ctx.currentTime + 0.1;
  let timeline = [];
  // bir geçişi (offset saniye sonra) zamanla
  const schedule = offset => {
    events.forEach((ev, ei) => {
      if (ev.time < fromTime - 1e-6) return;
      const spb = tm.spb[ei], vel0 = ev.vel != null ? ev.vel : 0.8;
      const start = t0 + offset + tm.sec[ei] - fromSec;
      if (ev.kind === 'note') {
        // çarpma: vuruşun üstünde, asıl notadan kısa bir süre çalar
        let lead = 0;
        if (ev.graces) {
          const gd = Math.min(0.09, ev.beats * spb / (ev.graces.length + 2));
          ev.graces.forEach((g, i) => voice(g.midi, start + i * gd, gd * 1.1, 0.75 * vel0));
          lead = ev.graces.length * gd;
        }
        ev.pitches.forEach((p, pi) => {
          if (p.tieCont) return; // bağlı devam: yeniden basılmaz
          // fermata (ev.hold) sesi uzatır; staccato yarı boy, tenuto tam boy (p.len), aksan daha güçlü (p.velAdd)
          // arpej: akorun sesleri alttan üste kısa aralıkla
          const arp = p.arpIdx ? p.arpIdx * Math.min(0.06, ev.beats * spb / (ev.pitches.length + 1)) : 0;
          const dur = Math.max(0.08, ((p.soundBeats ?? p.beats) + (ev.hold || 0)) * spb * (p.len ?? 0.95) - lead - arp);
          const st = start + lead + arp;
          const vel = Math.min(1.2, vel0 + (p.velAdd || 0));
          // süsleme yalnız akorun en üst sesinde
          const top = pi === ev.pitches.length - 1;
          const glide = p.glideTo != null ? { to: p.glideTo, from: p.gliss === 'port' ? 0.7 : 0.1 } : null;
          if (!p.orn || !top) { voice(p.midi, st, dur, vel, glide); return; }
          const q = Math.min(0.075, dur / 4);
          const seq = [];
          if (p.orn === 'trill') { for (let t = 0, k = 0; t < dur - q * 0.5; t += q, k++) seq.push([k % 2 ? p.up : p.midi, q]); }
          else if (p.orn === 'mordent') seq.push([p.midi, q], [p.up, q], [p.midi, dur - 2 * q]);
          else if (p.orn === 'mordentLower') seq.push([p.midi, q], [p.down, q], [p.midi, dur - 2 * q]);
          else if (p.orn === 'turn') { const t4 = Math.min(dur, spb) / 4; seq.push([p.up, t4], [p.midi, t4], [p.down, t4], [p.midi, dur - 3 * t4]); }
          let t = st;
          for (const [m, d] of seq) { if (d > 0.02) voice(m, t, d * 1.02, 0.94 * vel); t += d; }
        });
      }
      if (ev.kind !== 'bar') timeline.push({ start, end: start + (ev.beats + (ev.hold || 0)) * spb, ids: ev.syms.map(s => s.id) });
    });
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
    const cur = timeline.find(t => now >= t.start && now < t.end);
    const key = cur ? cur.ids.join(',') : '';
    if (key !== current) { current = key; onTick(cur ? cur.ids : []); }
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
