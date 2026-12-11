// MIDI dışa aktarımı: eser, uygulamanın çaldığı gibi (tekrarlar açılmış, nüans, süsleme, fermata) standart .mid olur.
// Koma perdeleri: her ses en yakın yarım sese yazılır, kalan sapma perde bükmeyle (pitch bend) eklenir. Bükme bir
// kanaldaki bütün sesleri etkilediğinden aynı anda farklı sapmayla çalan sesler ayrı kanallara dağıtılır.
// Zaman vuruş cinsindendir (çeyrek = 480 tick); ara tempolar ve fermata tempo olayı olur, ölçüler yazıldığı yerde kalır.
// Çok partili eserde her parti ayrı parça (track), kendi kanalları ve çalgı sesiyle (program) yazılır; bir kanal aynı
// anda yalnız bir partinindir, böylece koma bükmeleri partiler arasında çakışmaz. Göçüren çalgılar duyulan seste yazılır.
import { expandRepeats } from './model.js';
import { performNotes } from './perform.js';
import { soundEvents, partName, partProgram } from './parts.js';

export const PPQ = 480;
const CHANNELS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 10, 11, 12, 13, 14, 15]; // 10. kanal (9) vurmalılarındır

/** Saniye → tick dönüşümü ve tempo olayları: her olay aralığı yazılı vuruş uzunluğunda, çalındığı sürede geçer */
function tempoMap(events, tm) {
  const segs = [];
  events.forEach((ev, i) => {
    const t0 = ev.time, s0 = tm.sec[i];
    const last = i === events.length - 1;
    const t1 = last ? ev.time + ev.beats : events[i + 1].time;
    const s1 = last ? tm.end : tm.sec[i + 1];
    if (t1 - t0 > 1e-9 && s1 - s0 > 1e-9) segs.push({ s0, s1, t0: t0 * PPQ, t1: t1 * PPQ });
  });
  if (!segs.length) segs.push({ s0: 0, s1: tm.spb[0] || 0.5, t0: 0, t1: PPQ });
  const usPerQ = g => Math.round((g.s1 - g.s0) / ((g.t1 - g.t0) / PPQ) * 1e6);
  const tempos = [];
  for (const g of segs) {
    const us = usPerQ(g), tick = Math.round(g.t0);
    if (!tempos.length || tempos[tempos.length - 1].us !== us) tempos.push({ tick: tempos.length ? tick : 0, us });
  }
  const toTick = s => {
    let g = segs[0];
    for (const x of segs) { if (x.s0 <= s + 1e-9) g = x; else break; }
    return Math.max(0, Math.round(g.t0 + (s - g.s0) / (g.s1 - g.s0) * (g.t1 - g.t0)));
  };
  return { tempos, toTick };
}

const bendOf = (semis, range) => Math.max(0, Math.min(16383, Math.round(8192 + semis / range * 8192)));

/**
 * Notaları kanallara dağıt. Bir kanal ancak boşsa ya da üstündeki sesler aynı partinin ve aynı bükmedeyse (ve kimse
 * kaymıyorsa, aynı tuş basılı değilse) paylaşılır; ezgi böylece tek kanalda kalır. Kanal sırası: partinin kendi
 * kanalı, hiç kullanılmamış kanal, başka partinin boşta duran kanalı (sahibi değişir: n.take, program değişikliği).
 * Döndürür: notalar { key, bend, ch, on, off, vel, glide, part, take }
 */
function assignChannels(notes) {
  const st = new Map(CHANNELS.map(c => [c, { act: [], owner: undefined, used: false }]));
  for (const n of notes) {
    for (const s of st.values()) s.act = s.act.filter(m => m.off > n.on);
    const fits = s => !s.act.length || (!n.glide && s.act.every(m => !m.glide && m.bend === n.bend && m.key !== n.key));
    let pick = CHANNELS.find(c => { const s = st.get(c); return s.used && s.owner === n.part && fits(s); });
    if (pick == null) pick = CHANNELS.find(c => !st.get(c).used);
    if (pick == null) pick = CHANNELS.find(c => !st.get(c).act.length);
    if (pick == null) { // bütün kanallar dolu: partinin (yoksa herhangi bir) kanallarından bükmesi en yakını (çok seyrek)
      const own = CHANNELS.filter(c => st.get(c).owner === n.part);
      let best = Infinity;
      for (const c of own.length ? own : CHANNELS) {
        const d = Math.min(...st.get(c).act.map(m => Math.abs(m.bend - n.bend)));
        if (d < best) { best = d; pick = c; }
      }
    }
    const s = st.get(pick);
    if (!s.used) n.first = true;
    else if (s.owner !== n.part && !s.act.length) n.take = true;
    if (!s.act.length || !s.used) s.owner = n.part;
    s.used = true;
    s.act.push(n);
    n.ch = pick;
  }
  return notes;
}

/** Değişken uzunluklu sayı (MIDI VLQ) */
function vlq(v) {
  const out = [v & 0x7f];
  while ((v >>= 7)) out.unshift((v & 0x7f) | 0x80);
  return out;
}
const utf8 = s => Array.from(new TextEncoder().encode(s));
const u32 = v => [(v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255];

/** Olay listesi → MTrk parçası. Olaylar: { tick, ord, bytes } — aynı tickte ord sırasıyla */
function track(evs) {
  evs.sort((a, b) => a.tick - b.tick || a.ord - b.ord);
  const data = [];
  let last = 0;
  for (const e of evs) { data.push(...vlq(e.tick - last), ...e.bytes); last = e.tick; }
  data.push(0, 0xff, 0x2f, 0);
  return [0x4d, 0x54, 0x72, 0x6b, ...u32(data.length), ...data];
}
const meta = (type, bytes) => [0xff, type, ...vlq(bytes.length), ...bytes];

/** Eseri MIDI dosyasına çevir (Uint8Array). events verilmezse tekrarlar açılmış sıra kullanılır. */
export function toMidi(doc, events = expandRepeats(doc)) {
  const tempo = doc.tempo || 90;
  events = soundEvents(doc, events); // göçüren çalgılar duyulan seste; olaylara parti eklenir
  const perf = performNotes(events, tempo);
  const { tempos, toTick } = tempoMap(events, perf.tm);

  // parçalar: çok partili eserde parti başına bir parça (partisyon sırasıyla); değilse tek parça
  const parts = Array.isArray(doc.parts) && doc.parts.length > 1 && doc.layout === 'scroll' && !doc.print ? doc.parts : null;
  const tracks = parts ? parts.map(p => ({ id: p.id, part: p, evs: [] })) : [{ id: undefined, part: (doc.parts || [])[0] || null, evs: [] }];
  const trackOf = id => (parts && tracks.find(t => t.id === id)) || tracks[0];
  const progOf = id => partProgram(trackOf(id).part);

  // sesler: en yakın yarım ses + sapma; glissando kayması bükme aralığını belirler
  let range = 2;
  const notes = perf.notes.map(n => {
    const key = Math.max(0, Math.min(127, Math.round(n.midi)));
    const on = toTick(n.start);
    const off = Math.max(on + 1, toTick(n.start + n.dur));
    const vel = Math.max(1, Math.min(127, Math.round(n.vel * 100)));
    let glide = null;
    if (n.glide) {
      glide = { at: Math.max(on, toTick(n.start + n.dur * n.glide.from)), to: n.glide.to - key };
      range = Math.max(range, Math.min(24, Math.ceil(Math.abs(glide.to) + 0.01)));
    }
    const o = { midi: n.midi, key, on, off, vel, glide, part: parts ? n.part : undefined };
    if (n.drum) { o.drum = true; o.glide = null; o.midi = key; }
    return o;
  }).sort((a, b) => a.on - b.on || a.key - b.key);
  notes.forEach(n => { n.bend = bendOf(n.midi - n.key, range); });
  // perdesiz vurmalılar 10. kanalda (9), ses (program) ve bükme gönderilmeden
  assignChannels(notes.filter(n => !n.drum));
  for (const n of notes) if (n.drum) n.ch = 9;

  // eş zamanlı olayların sırası: susturma, ses (program) değişikliği, bükme, basma
  const OFF = 0, PROG = 0.5, BEND = 1, ON = 2;
  const name = (doc.title || '').trim();
  if (parts) tracks.forEach(t => { const nm = partName(t.part); if (nm) t.evs.push({ tick: 0, ord: -3, bytes: meta(0x03, utf8(nm)) }); });
  else if (name) tracks[0].evs.push({ tick: 0, ord: -3, bytes: meta(0x03, utf8(name)) });
  for (const n of notes) {
    if (n.drum || (!n.first && !n.take)) continue;
    const evs = trackOf(n.part).evs, c = n.ch;
    if (n.take) { evs.push({ tick: n.on, ord: PROG, bytes: [0xc0 | c, progOf(n.part)] }); continue; }
    // kanalın ilk sahibi: çalgı sesi; bükme aralığı (RPN 0) ± range yarım ses; RPN kapatılır
    evs.push({ tick: 0, ord: -2, bytes: [0xc0 | c, progOf(n.part)] });
    [[101, 0], [100, 0], [6, range], [38, 0], [101, 127], [100, 127]].forEach(([cc, v], k) =>
      evs.push({ tick: 0, ord: -2 + k / 10, bytes: [0xb0 | c, cc, v] }));
  }
  const bendNow = new Map();
  const bend = (evs, tick, c, v) => {
    if (bendNow.get(c) === v) return;
    bendNow.set(c, v);
    evs.push({ tick, ord: BEND, bytes: [0xe0 | c, v & 0x7f, (v >> 7) & 0x7f] });
  };
  // bükmeler zaman sırasıyla verilmeli: notalar başlangıç sırasında; kayan nota kanalı kendine ayırır
  for (const n of notes) {
    const evs = trackOf(n.part).evs;
    if (!n.drum) bend(evs, n.on, n.ch, n.bend);
    evs.push({ tick: n.on, ord: ON, bytes: [0x90 | n.ch, n.key, n.vel] });
    evs.push({ tick: n.off, ord: OFF, bytes: [0x80 | n.ch, n.key, 0] });
    if (n.glide) {
      const steps = Math.max(1, Math.min(32, Math.round((n.off - n.glide.at) / 15)));
      for (let k = 1; k <= steps; k++) {
        const t = Math.round(n.glide.at + (n.off - n.glide.at) * k / steps);
        const v = bendOf(n.midi - n.key + (n.glide.to - (n.midi - n.key)) * k / steps, range);
        bendNow.set(n.ch, v);
        evs.push({ tick: k === steps ? Math.max(n.glide.at, t - 1) : t, ord: BEND, bytes: [0xe0 | n.ch, v & 0x7f, (v >> 7) & 0x7f] });
      }
    }
  }

  // yönetim parçası: tempo ve ölçü
  const cond = tempos.map(t => ({ tick: t.tick, ord: 0, bytes: meta(0x51, [(t.us >> 16) & 255, (t.us >> 8) & 255, t.us & 255]) }));
  let lastSig = '';
  for (const ev of events) {
    if (ev.kind !== 'timesig' || !ev.num || !ev.den) continue;
    const key = ev.num + '/' + ev.den;
    if (key === lastSig) continue;
    lastSig = key;
    cond.push({ tick: Math.round(ev.time * PPQ), ord: 0, bytes: meta(0x58, [Math.min(255, ev.num), Math.round(Math.log2(ev.den)), 24, 8]) });
  }
  if (name) cond.push({ tick: 0, ord: -1, bytes: meta(0x03, utf8(name)) });

  const n = 1 + tracks.length;
  const head = [0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 1, (n >> 8) & 255, n & 255, (PPQ >> 8) & 255, PPQ & 255];
  return new Uint8Array([...head, ...track(cond), ...tracks.flatMap(t => track(t.evs))]);
}
