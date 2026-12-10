// Çalınış hesabı: buildEvents/expandRepeats olaylarından "hangi ses, ne zaman, ne kadar, hangi gürlükte" listesi.
// Uygulamanın sesi (audio.js) ve MIDI dışa aktarımı (midi.js) aynı listeyi kullanır; duyulan ile dosya aynı olur.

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
export function performNotes(events, tempo, fromTime = 0) {
  const tm = timeMap(events, tempo);
  const i0 = events.findIndex(ev => ev.time >= fromTime - 1e-6);
  const fromSec = i0 >= 0 ? tm.sec[i0] : 0;
  const notes = [], timeline = [];
  const add = (ei, midi, start, dur, vel, glide = null) => notes.push({ midi, start, dur, vel, glide, ei, part: events[ei].part });
  events.forEach((ev, ei) => {
    if (ev.time < fromTime - 1e-6) return;
    const spb = tm.spb[ei], vel0 = ev.vel != null ? ev.vel : 0.8;
    const start = tm.sec[ei] - fromSec;
    if (ev.kind === 'note') {
      // çarpma: vuruşun üstünde, asıl notadan kısa bir süre çalar
      let lead = 0;
      if (ev.graces) {
        const gd = Math.min(0.09, ev.beats * spb / (ev.graces.length + 2));
        ev.graces.forEach((g, i) => add(ei, g.midi, start + i * gd, gd * 1.1, 0.75 * vel0));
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
  return { notes, timeline, tm, fromSec };
}
