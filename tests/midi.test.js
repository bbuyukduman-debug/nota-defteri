// MIDI dışa aktarımı: üretilen dosya küçük bir okuyucuyla geri okunup denetlenir.
import { newDoc } from '../js/model.js';
import { toMidi, PPQ } from '../js/midi.js';

let pass = 0, fail = 0;
const check = (n, g, w) => { if (JSON.stringify(g) === JSON.stringify(w)) pass++; else { fail++; console.log(`✗ ${n}\n   beklenen: ${JSON.stringify(w)}\n   gelen:    ${JSON.stringify(g)}`); } };

/** Küçük MIDI okuyucu: { format, ntracks, ppq, tracks: [[{ tick, type, ... }]] } */
function readMidi(u8) {
  let p = 0;
  const str = n => { const s = String.fromCharCode(...u8.slice(p, p + n)); p += n; return s; };
  const u32 = () => { const v = (u8[p] << 24 | u8[p + 1] << 16 | u8[p + 2] << 8 | u8[p + 3]) >>> 0; p += 4; return v; };
  const u16 = () => { const v = u8[p] << 8 | u8[p + 1]; p += 2; return v; };
  const vlq = () => { let v = 0, b; do { b = u8[p++]; v = (v << 7) | (b & 0x7f); } while (b & 0x80); return v; };
  if (str(4) !== 'MThd') throw new Error('MThd yok');
  u32();
  const format = u16(), ntracks = u16(), ppq = u16();
  const tracks = [];
  for (let k = 0; k < ntracks; k++) {
    if (str(4) !== 'MTrk') throw new Error('MTrk yok');
    const end = u32() + p;
    const evs = [];
    let tick = 0, status = 0;
    while (p < end) {
      tick += vlq();
      let b = u8[p];
      if (b & 0x80) { status = b; p++; }
      if (status === 0xff) {
        const type = u8[p++], len = vlq();
        const data = Array.from(u8.slice(p, p + len)); p += len;
        evs.push({ tick, type: 'meta', meta: type, data });
      } else {
        const kind = status & 0xf0, ch = status & 15;
        const a = u8[p++], b2 = (kind === 0xc0 || kind === 0xd0) ? null : u8[p++];
        const type = { 0x80: 'off', 0x90: b2 ? 'on' : 'off', 0xb0: 'cc', 0xc0: 'prog', 0xe0: 'bend' }[kind];
        evs.push({ tick, type, ch, a, b: b2, bend: kind === 0xe0 ? (b2 << 7 | a) : undefined });
      }
    }
    tracks.push(evs);
  }
  return { format, ntracks, ppq, tracks };
}
const cents = (bend, range = 2) => Math.round((bend - 8192) / 8192 * range * 100 * 10) / 10;

function doc(notes, system = 'west', extra = []) {
  const d = newDoc();
  d.system = system;
  d.tempo = 60;
  d.title = 'Deneme Şarkı';
  d.symbols.push(...extra);
  notes.forEach((n, i) => d.symbols.push({ id: 'n' + i, type: 'note', staff: 0, x: 14 + i * 3, dur: n.dur || 'q', dots: 0, heads: n.heads || n.ps.map(p => ({ p, acc: n.acc || null })), ...(n.artic ? { artic: n.artic } : {}) }));
  return d;
}
const notesOf = m => m.tracks[1].filter(e => e.type === 'on');

// --- başlık, biçim, tempo ---
{
  const m = readMidi(toMidi(doc([{ ps: [4] }, { ps: [5] }], 'west', [{ id: 't', type: 'timesig', staff: 0, x: 9, num: 3, den: 4 }])));
  check('Type 1, iki parça, 480 tick', [m.format, m.ntracks, m.ppq], [1, 2, PPQ]);
  const name = m.tracks[0].find(e => e.meta === 3);
  check('eserin adı UTF-8', new TextDecoder().decode(new Uint8Array(name.data)), 'Deneme Şarkı');
  const t = m.tracks[0].find(e => e.meta === 0x51);
  check('tempo ♩=60 → 1 000 000 µs', (t.data[0] << 16) | (t.data[1] << 8) | t.data[2], 1000000);
  check('ölçü 3/4', m.tracks[0].find(e => e.meta === 0x58).data.slice(0, 2), [3, 2]);
  const on = notesOf(m);
  check('notalar vuruşlarda', on.map(e => e.tick), [0, PPQ]);
  check('Batı: tek kanal, bükme ortada', [...new Set(on.map(e => e.ch))].concat(m.tracks[1].filter(e => e.type === 'bend').map(e => e.bend)), [0, 8192]);
  const rpn = m.tracks[1].filter(e => e.type === 'cc' && e.a === 6);
  check('bükme aralığı ±2 bildirilir', rpn.map(e => e.b), [2]);
  // kapanış: her basılan tuş susturulur
  const offs = m.tracks[1].filter(e => e.type === 'off');
  check('her nota susturulur', offs.map(e => e.a), on.map(e => e.a));
}

// --- AEU: koma bemolü perde bükmeyle ---
{
  // sol anahtarı: p=4 si (B4). Koma bemollü si = B4 - 23,46 sent, Pisagor si'nin kendi sapmasıyla
  const plain = readMidi(toMidi(doc([{ ps: [4] }], 'aeu')));
  const koma = readMidi(toMidi(doc([{ ps: [4], acc: 'b1' }], 'aeu')));
  const b0 = plain.tracks[1].find(e => e.type === 'bend').bend;
  const b1 = koma.tracks[1].find(e => e.type === 'bend').bend;
  check('koma bemolü ≈ 23,46 sent pes', Math.abs(cents(b0) - cents(b1) - 23.46) < 0.2, true);
  check('tuş en yakın yarım ses', notesOf(koma)[0].a, notesOf(plain)[0].a);
  check('bükme sapması yarım sesin içinde', Math.abs(cents(b1)) <= 50, true);
  // aynı anda farklı sapmalı iki ses ayrı kanalda
  const chord = readMidi(toMidi(doc([{ heads: [{ p: 2, acc: null }, { p: 4, acc: 'b1' }] }], 'aeu')));
  const chs = notesOf(chord).map(e => e.ch);
  check('akorda farklı sapma → iki kanal', new Set(chs).size, 2);
  check('10. kanal (vurmalı) kullanılmaz', chs.includes(9), false);
  // ezgi tek kanalda kalır
  const mel = readMidi(toMidi(doc([{ ps: [4], acc: 'b1' }, { ps: [3] }, { ps: [5] }, { ps: [4] }], 'aeu')));
  check('ezgi tek kanal', [...new Set(notesOf(mel).map(e => e.ch))], [0]);
  const bendsBeforeOn = notesOf(mel).every(on => mel.tracks[1].some(e => e.type === 'bend' && e.ch === on.ch && e.tick <= on.tick));
  check('her basıştan önce bükme yerinde', bendsBeforeOn, true);
}

// --- tekrar açılır, fermata tempo olur, bağlı devam basılmaz ---
{
  const d = doc([{ ps: [4] }, { ps: [5] }], 'west', [{ id: 'b0', type: 'bar', staff: 0, x: 12, kind: 'repStart' }]);
  d.symbols.push({ id: 'b1', type: 'bar', staff: 0, x: 30, kind: 'repEnd' });
  const m = readMidi(toMidi(d));
  check('tekrar: dört basış', notesOf(m).map(e => e.tick / PPQ), [0, 1, 2, 3]);

  const f = readMidi(toMidi(doc([{ ps: [4] }, { ps: [4], artic: ['fermata'] }, { ps: [4] }])));
  check('fermata: notalar yazılı vuruşta', notesOf(f).map(e => e.tick / PPQ), [0, 1, 2]);
  const us = f.tracks[0].filter(e => e.meta === 0x51).map(e => ((e.data[0] << 16) | (e.data[1] << 8) | e.data[2]) / 1e6);
  check('fermata: tempo yavaşlar sonra döner', us, [1, 2, 1]);
}

// --- glissando bükme rampası ---
{
  const ev = [
    { kind: 'note', time: 0, beats: 1, syms: [{ id: 'a' }], pitches: [{ midi: 60, beats: 1, glideTo: 65, gliss: 'gliss' }] },
    { kind: 'note', time: 1, beats: 1, syms: [{ id: 'b' }], pitches: [{ midi: 65, beats: 1 }] },
  ];
  const d = newDoc(); d.tempo = 60; d.title = '';
  const m = readMidi(toMidi(d, ev));
  const range = m.tracks[1].find(e => e.type === 'cc' && e.a === 6).b;
  check('beş yarım ses kayma → aralık genişler', range, 6);
  const bends = m.tracks[1].filter(e => e.type === 'bend' && e.tick < PPQ).map(e => e.bend);
  check('rampa artarak yükselir', bends.every((b, i) => !i || b >= bends[i - 1]) && bends.length > 3, true);
  check('rampa hedefe varır', Math.round(cents(bends[bends.length - 1], range)), 500);
  check('başlıksız eserde ad yazılmaz', m.tracks[0].some(e => e.meta === 3), false);
}

console.log(`MIDI: ${pass} geçti, ${fail} kaldı`);
if (fail) process.exit(1);
