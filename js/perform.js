// Çalınış hesabı: buildEvents/expandRepeats olaylarından "hangi ses, ne zaman, ne kadar, hangi gürlükte" listesi.
// Uygulamanın sesi (audio.js) ve MIDI dışa aktarımı (midi.js) aynı listeyi kullanır; duyulan ile dosya aynı olur.
import { parseChord, chordMidis } from './chords.js';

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

/**
 * Çalınacak sesler. fromTime (vuruş) öncesindeki olaylar atlanır; saniyeler fromTime'daki olaydan başlar.
 * Döndürür: { notes: [{ midi, start, dur, vel, glide, ei, part }], timeline: [{ start, end, ids }], tm, fromSec }
 * glide: { to, from } — süresinin from kesrinden sonra hedef perdeye (to) kayar.
 */
export function performNotes(events, tempo, fromTime = 0, opts = {}) {
  const tm = timeMap(events, tempo);
  const i0 = events.findIndex(ev => ev.time >= fromTime - 1e-6);
  const fromSec = i0 >= 0 ? tm.sec[i0] : 0;
  const notes = [], timeline = [];
  // timbre: notaya özgü tını (pizz. → 'pizz'); rep: tremolo tekrarı (legato çizgisine katılmaz, yeniden basılır)
  const add = (ei, midi, start, dur, vel, glide = null, rep = false) => {
    const n = { midi, start, dur, vel, glide, ei, part: events[ei].part };
    if (events[ei].pizz) n.timbre = 'pizz';
    if (events[ei].drum) n.drum = true; // perdesiz vurmalı: midi GM vurmalı tuşudur (10. kanal)
    if (rep) n.rep = true;
    notes.push(n);
  };
  events.forEach((ev, ei) => {
    if (ev.time < fromTime - 1e-6) return;
    const spb = tm.spb[ei], vel0 = ev.vel != null ? ev.vel : 0.8;
    const start = tm.sec[ei] - fromSec;
    if (ev.kind === 'note') {
      // çarpma: vuruşun üstünde, asıl notadan kısa bir süre çalar
      let lead = 0;
      if (ev.graces) {
        const gd = Math.min(0.09, ev.beats * spb / (ev.graces.length + 2));
        lead = ev.graces.length * gd;
        ev.graces.forEach((g, i) => {
          if (!g.tie) { add(ei, g.midi, start + i * gd, gd * 1.1, 0.75 * vel0); return; }
          // asıl notaya bağlı çarpma: çarpmanın vuruşunda basılır, asıl notanın sonuna kadar sürer
          const p = ev.pitches.find(q => q.midi === g.midi && !q.tieCont);
          const len = p ? ((p.soundBeats ?? p.beats) + (ev.hold || 0)) * spb * (p.len ?? 0.95) - i * gd : gd * 1.1;
          add(ei, g.midi, start + i * gd, Math.max(gd, len), 0.75 * vel0);
        });
      }
      const graceTied = new Set((ev.graces || []).filter(g => g.tie).map(g => g.midi));
      ev.pitches.forEach((p, pi) => {
        if (p.tieCont) return; // bağlı devam: yeniden basılmaz
        if (graceTied.has(p.midi)) return; // çarpmadan bağlı: çarpma sesi sürer
        // fermata (ev.hold) sesi uzatır; staccato yarı boy, tenuto tam boy (p.len), aksan daha güçlü (p.velAdd)
        // arpej: akorun sesleri alttan üste kısa aralıkla
        const arp = p.arpIdx ? p.arpIdx * Math.min(0.06, ev.beats * spb / (ev.pitches.length + 1)) : 0;
        const dur = Math.max(0.08, ((p.soundBeats ?? p.beats) + (ev.hold || 0)) * spb * (p.len ?? 0.95) - lead - arp);
        const st = start + lead + arp;
        const vel = Math.min(1.2, vel0 + (p.velAdd || 0));
        // süsleme yalnız akorun en üst sesinde
        const top = pi === ev.pitches.length - 1;
        const glide = p.glideTo != null ? { to: p.glideTo, from: p.gliss === 'port' ? 0.7 : 0.1 } : null;
        if (p.trem) { // tremolo: 1 çizgi sekizlik, 2 onaltılık, 3 otuzikilik tekrar (en az iki vuruş)
          const full = ((p.soundBeats ?? p.beats) + (ev.hold || 0)) * spb - lead - arp;
          const q = Math.max(0.04, (0.5 / Math.pow(2, p.trem - 1)) * spb);
          const k = Math.max(2, Math.round(full / q)), step = full / k;
          for (let i = 0; i < k; i++) add(ei, p.midi, st + i * step, step * 0.9, vel * (i ? 0.9 : 1), null, true);
          return;
        }
        if (!p.orn || !top) { add(ei, p.midi, st, dur, vel, glide); return; }
        const q = Math.min(0.075, dur / 4);
        const seq = [];
        if (p.orn === 'trill') { for (let t = 0, k = 0; t < dur - q * 0.5; t += q, k++) seq.push([k % 2 ? p.up : p.midi, q]); }
        else if (p.orn === 'mordent') seq.push([p.midi, q], [p.up, q], [p.midi, dur - 2 * q]);
        else if (p.orn === 'mordentLower') seq.push([p.midi, q], [p.down, q], [p.midi, dur - 2 * q]);
        else if (p.orn === 'turn') { const t4 = Math.min(dur, spb) / 4; seq.push([p.up, t4], [p.midi, t4], [p.down, t4], [p.midi, dur - 3 * t4]); }
        let t = st;
        for (const [m, d] of seq) { if (d > 0.02) add(ei, m, t, d * 1.02, 0.94 * vel); t += d; }
      });
    }
    if (ev.kind !== 'bar') timeline.push({ start, end: start + (ev.beats + (ev.hold || 0)) * spb, ids: ev.syms.map(s => s.id) });
  });
  if (opts.chords) chordNotes(events, tm, fromTime, fromSec, notes);
  return { notes, timeline, tm, fromSec };
}

/**
 * Akor sembollerinin sesleri (opts.chords): her akor, aynı partideki bir sonraki akor sembolüne (ya da esere son)
 * kadar piyanoyla, ezgiden hafif çalar. Ortadan başlanırsa o an süren akor baştan duyulur.
 */
function chordNotes(events, tm, fromTime, fromSec, notes) {
  const harms = [];
  events.forEach((ev, ei) => { if (ev.harm) harms.push({ ev, ei, c: parseChord(ev.harm) }); });
  harms.forEach((h, i) => {
    const next = harms.slice(i + 1).find(o => o.ev.part === h.ev.part);
    const t0 = tm.sec[h.ei], t1 = next ? tm.sec[next.ei] : tm.end;
    if (t1 <= fromSec + 1e-6 || !h.c) return;
    const start = Math.max(t0, fromSec) - fromSec, dur = t1 - Math.max(t0, fromSec);
    const vel = 0.5 * (h.ev.vel != null ? h.ev.vel : 0.8);
    for (const m of chordMidis(h.c, h.ev.harmShift || 0)) notes.push({ midi: m, start, dur: Math.max(0.1, dur * 0.97), vel, glide: null, ei: h.ei, part: h.ev.part, timbre: 'piano', harm: true });
  });
}

// ---------- metronom ----------
/**
 * Bir vuruşun süresi (♩ cinsinden) ölçü işaretine göre: 6/8 ve 12/8'de noktalı dörtlük (Batı'da 9/8 de);
 * Türk mûsikîsindeki aksak 9/8 ve öteki ölçülerde paydanın birimi.
 */
export function beatUnit(num, den, system = 'aeu') {
  const unit = 4 / (den || 4);
  if (den >= 8 && (num === 6 || num === 12 || (num === 9 && system === 'west'))) return unit * 3;
  return unit;
}

/**
 * Metronom tıkları: [{ start (sn), strong }]. Ölçü çizgileri vuruşları sıfırlar (eksik ölçü sonuna hizalanır);
 * ölçünün ilk vuruşu güçlü. fromTime'dan önceki tıklar atlanır, saniyeler performNotes ile aynı başlangıçtan sayılır.
 */
export function clickTimes(events, tempo, fromTime = 0, opts = {}) {
  const system = opts.system || 'aeu';
  const tm = timeMap(events, tempo);
  if (!events.length) return [];
  const i0 = events.findIndex(ev => ev.time >= fromTime - 1e-6);
  const fromSec = i0 >= 0 ? tm.sec[i0] : 0;
  const last = events[events.length - 1];
  const endBeat = last.time + last.beats;
  // vuruş → saniye (o andaki olayın temposuyla)
  let ptr = 0; // vuruşlar artan sırada sorulur
  const secAt = b => {
    while (ptr + 1 < events.length && events[ptr + 1].time <= b + 1e-9) ptr++;
    return tm.sec[ptr] + (b - events[ptr].time) * tm.spb[ptr];
  };
  const sigs = events.filter(e => e.kind === 'timesig').map(e => ({ time: e.time, num: e.num, den: e.den })).sort((a, b) => a.time - b.time);
  const sigAt = b => { let s = { num: 4, den: 4 }; for (const x of sigs) if (x.time <= b + 1e-6) s = x; return s; };
  const bars = [...new Set(events.filter(e => e.kind === 'bar').map(e => +e.time.toFixed(6)))].filter(t => t > 1e-6 && t < endBeat - 1e-6).sort((a, b) => a - b);
  const edges = [0, ...bars, endBeat];
  const out = [];
  for (let k = 0; k + 1 < edges.length; k++) {
    const a = edges[k], b = edges[k + 1];
    if (b - a < 1e-6) continue;
    const sig = sigAt(a), unit = beatUnit(sig.num, sig.den, system);
    const full = sig.num * 4 / (sig.den || 4);
    const beats = [];
    if (k === 0 && bars.length && b - a < full - 1e-6) {
      // eksik ilk ölçü (anacrusis): vuruşlar ölçü sonuna göre sayılır
      for (let t = b - unit; t >= a - 1e-6; t -= unit) beats.unshift({ t, strong: false });
    } else {
      for (let t = a, n = 0; t < b - 1e-6; t += unit, n++) beats.push({ t, strong: n === 0 });
    }
    for (const x of beats) if (x.t >= fromTime - 1e-6) out.push({ start: secAt(x.t) - fromSec, strong: x.strong });
  }
  return out;
}

/** Giriş sayımı: fromTime'daki ölçü işaretiyle bir ölçü. Döndürür: { sec, clicks: [{ start, strong }] } (start sayımın başından) */
export function countInClicks(events, tempo, fromTime = 0, opts = {}) {
  const system = opts.system || 'aeu';
  let sig = { num: 4, den: 4 };
  for (const e of events) if (e.kind === 'timesig' && e.time <= fromTime + 1e-6) sig = e;
  const ev = events.find(e => e.time >= fromTime - 1e-6) || events[0];
  const spb = 60 / ((ev && ev.tempo) || tempo);
  const unit = beatUnit(sig.num, sig.den, system), full = sig.num * 4 / (sig.den || 4);
  const clicks = [];
  for (let t = 0, n = 0; t < full - 1e-6; t += unit, n++) clicks.push({ start: t * spb, strong: n === 0 });
  return { sec: full * spb, clicks };
}
