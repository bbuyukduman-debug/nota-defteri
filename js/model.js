// Belge modeli, perde hesabı, çalma sırası.
// Donanım ve ölçü menüden seçilmez; porteye elle yazılır ve 'keysig' / 'timesig' sembolleri olarak saklanır.

import { pitchMidi, ACCS, accShort } from './accidentals.js';

export const CLEFS = {
  treble: { base: 30, label: 'Sol' }, // alt çizgi = Mi4 (4*7+2)
  bass: { base: 18, label: 'Fa' },    // alt çizgi = Sol2 (2*7+4)
};
const LETTERS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
export const DUR_BEATS = { w: 4, h: 2, q: 1, '8': 0.5, '16': 0.25, '32': 0.125 };
const SHARP_P = [8, 5, 9, 6, 3, 7, 4];
const FLAT_P = [4, 7, 3, 6, 2, 5, 1];

export function newDoc() {
  return {
    version: 2,
    title: 'Adsız',
    system: 'aeu',
    tempo: 90,
    staves: [{ clef: 'treble' }, { clef: 'treble' }, { clef: 'treble' }],
    symbols: [],
    nextId: 1,
  };
}

/** Eski (v1) belgeleri yeni biçime çevir: menüden seçilen donanım/ölçü → porte sembolleri */
export function migrate(d) {
  if (!d || d.version >= 2) return d;
  d.version = 2;
  d.system = d.system || 'aeu'; // uygulama Türk mûsikîsi (AEU) odaklı; gerekirse araç çubuğundan Batı'ya geçilir
  const clef = (d.staves[0] || {}).clef || 'treble';
  const shift = clef === 'bass' ? -2 : 0;
  const n = d.symbols.length;
  if (d.keySig) {
    const k = d.keySig;
    const accs = [];
    for (let i = 0; i < Math.abs(k); i++) accs.push({ p: (k > 0 ? SHARP_P[i] : FLAT_P[i]) + shift, acc: k > 0 ? 'sharp' : 'flat' });
    d.symbols.push({ id: 's' + (d.nextId++), type: 'keysig', staff: 0, x: 3.8, accs });
  }
  if (d.time && n) {
    d.symbols.push({ id: 's' + (d.nextId++), type: 'timesig', staff: 0, x: 4.4 + Math.abs(d.keySig || 0) * 1.0, num: d.time[0], den: d.time[1] });
  }
  delete d.keySig; delete d.time;
  return d;
}

export function diatonic(clef, p) { return CLEFS[clef].base + p; }
export function letterOf(d) { return ((d % 7) + 7) % 7; }
export function octaveOf(d) { return Math.floor(d / 7); }

export function pitchName(d, acc, system) {
  return LETTERS[letterOf(d)] + octaveOf(d) + (acc && acc !== 'natural' ? ' ' + accShort(acc, system) : '');
}

export function beatsOf(sym) {
  const b = DUR_BEATS[sym.dur] || 1;
  return sym.dots === 2 ? b * 1.75 : sym.dots === 1 ? b * 1.5 : b;
}

/** Sembolleri satır ve x'e göre sırala */
export function ordered(doc) {
  return doc.symbols.slice().sort((a, b) => a.staff - b.staff || a.x - b.x);
}

/** Donanım sembolünden harf → arıza haritası */
export function keyMapOf(keysig, clef) {
  const map = {};
  if (!keysig) return map;
  for (const a of keysig.accs) map[letterOf(diatonic(clef, a.p))] = a.acc;
  return map;
}

/**
 * Çalma/dışa aktarma olayları; aynı x'teki notalar akor olarak birleşir.
 * Her olay: { kind: 'note'|'rest'|'bar'|'keysig'|'timesig', time, beats, syms, staff, pitches:[{d, acc, midi, symId, beats}] }
 * Donanım satırdan satıra geçer; ölçü içi arıza ölçü çizgisine (ya da satır sonuna) kadar geçerlidir.
 */
export function buildEvents(doc) {
  const system = doc.system || 'aeu';
  const syms = ordered(doc);
  const events = [];
  let time = 0;
  let measureAcc = {};
  let keyMap = {};      // harf → arıza (donanım)
  let keyRaw = null;    // son donanım sembolü (satır değişince anahtara göre yeniden hesaplanır)
  let lastStaff = -1;
  let i = 0;
  while (i < syms.length) {
    const s = syms[i];
    const clef = (doc.staves[s.staff] || { clef: 'treble' }).clef;
    if (s.staff !== lastStaff) {
      measureAcc = {};
      lastStaff = s.staff;
      if (keyRaw) keyMap = keyMapOf(keyRaw.sym, keyRaw.clef);
    }
    if (s.type === 'bar') {
      measureAcc = {};
      events.push({ kind: 'bar', time, beats: 0, syms: [s], staff: s.staff, barKind: s.kind });
      i++; continue;
    }
    if (s.type === 'keysig') {
      keyRaw = { sym: s, clef };
      keyMap = keyMapOf(s, clef);
      measureAcc = {};
      events.push({ kind: 'keysig', time, beats: 0, syms: [s], staff: s.staff, keyMap: { ...keyMap } });
      i++; continue;
    }
    if (s.type === 'timesig') {
      events.push({ kind: 'timesig', time, beats: 0, syms: [s], staff: s.staff, num: s.num, den: s.den });
      i++; continue;
    }
    // akor kümesi
    const chord = [s];
    let j = i + 1;
    while (j < syms.length && syms[j].staff === s.staff && syms[j].type === 'note' && s.type === 'note' && Math.abs(syms[j].x - s.x) < 0.8) {
      chord.push(syms[j]); j++;
    }
    const ev = { kind: s.type, time, beats: beatsOf(s), syms: chord, staff: s.staff, pitches: [] };
    if (s.type === 'note') {
      for (const n of chord) {
        for (const h of n.heads) {
          const d = diatonic(clef, h.p);
          let acc;
          if (h.acc) { acc = h.acc; measureAcc[d] = acc; }
          else if (measureAcc[d] !== undefined) acc = measureAcc[d];
          else acc = keyMap[letterOf(d)] || null;
          ev.pitches.push({ d, acc, midi: pitchMidi(letterOf(d), octaveOf(d), acc, system), symId: n.id, beats: beatsOf(n) });
        }
      }
    }
    events.push(ev);
    time += ev.beats;
    i = j;
  }
  return events;
}

/** Bir notanın tek başına perdesi (ses geri bildirimi için) */
export function pitchesForNote(doc, noteId) {
  const ev = buildEvents(doc).find(e => e.kind === 'note' && e.syms.some(s => s.id === noteId));
  return ev ? ev.pitches.filter(p => p.symId === noteId) : [];
}

export { ACCS };
