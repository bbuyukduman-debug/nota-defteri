// Belge modeli, perde hesabı, çalma sırası.

export const CLEFS = {
  treble: { base: 30, label: 'Sol' }, // alt çizgi = E4 (4*7+2)
  bass: { base: 18, label: 'Fa' },    // alt çizgi = G2 (2*7+4)
};
const LETTERS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
const SEMIS = [0, 2, 4, 5, 7, 9, 11];
const SHARP_ORDER = [3, 0, 4, 1, 5, 2, 6]; // F C G D A E B
const FLAT_ORDER = [6, 2, 5, 1, 4, 0, 3];  // B E A D G C F
export const ACC_ALTER = { sharp: 1, flat: -1, natural: 0 };
export const DUR_BEATS = { w: 4, h: 2, q: 1, '8': 0.5, '16': 0.25, '32': 0.125 };

export function newDoc() {
  return {
    version: 1,
    title: 'Adsız',
    keySig: 0,
    time: [4, 4],
    tempo: 90,
    staves: [{ clef: 'treble' }, { clef: 'treble' }, { clef: 'treble' }],
    symbols: [],
    nextId: 1,
  };
}

export function diatonic(clef, p) { return CLEFS[clef].base + p; }
export function letterOf(d) { return ((d % 7) + 7) % 7; }
export function octaveOf(d) { return Math.floor(d / 7); }

export function keyAlter(keySig, letter) {
  if (keySig > 0) return SHARP_ORDER.slice(0, keySig).includes(letter) ? 1 : 0;
  if (keySig < 0) return FLAT_ORDER.slice(0, -keySig).includes(letter) ? -1 : 0;
  return 0;
}

export function midiOf(d, alter) {
  return 12 * (octaveOf(d) + 1) + SEMIS[letterOf(d)] + alter;
}
export function pitchName(d, alter) {
  const acc = alter === 1 ? '♯' : alter === -1 ? '♭' : '';
  return LETTERS[letterOf(d)] + acc + octaveOf(d);
}

export function beatsOf(sym) {
  const b = DUR_BEATS[sym.dur] || 1;
  return sym.dots === 2 ? b * 1.75 : sym.dots === 1 ? b * 1.5 : b;
}

/** Sembolleri satır ve x'e göre sırala */
export function ordered(doc) {
  return doc.symbols.slice().sort((a, b) => a.staff - b.staff || a.x - b.x);
}

/**
 * Çalma/dışa aktarma olayları: aynı x'teki notalar akor olarak birleşir.
 * Her olay: { kind: 'note'|'rest'|'bar', time, beats, syms, pitches:[{d, alter, midi, symId}] , staff }
 */
export function buildEvents(doc) {
  const syms = ordered(doc);
  const events = [];
  let time = 0;
  let measureAcc = {};
  let lastStaff = -1;
  let i = 0;
  while (i < syms.length) {
    const s = syms[i];
    if (s.staff !== lastStaff) { measureAcc = {}; lastStaff = s.staff; }
    if (s.type === 'bar') {
      measureAcc = {};
      events.push({ kind: 'bar', time, beats: 0, syms: [s], staff: s.staff, barKind: s.kind });
      i++; continue;
    }
    // akor kümesi
    const chord = [s];
    let j = i + 1;
    while (j < syms.length && syms[j].staff === s.staff && syms[j].type === s.type && s.type === 'note' && Math.abs(syms[j].x - s.x) < 0.8) {
      chord.push(syms[j]); j++;
    }
    const clef = (doc.staves[s.staff] || { clef: 'treble' }).clef;
    const ev = { kind: s.type, time, beats: beatsOf(s), syms: chord, staff: s.staff, pitches: [] };
    if (s.type === 'note') {
      for (const n of chord) {
        for (const h of n.heads) {
          const d = diatonic(clef, h.p);
          let alter;
          if (h.acc) { alter = ACC_ALTER[h.acc]; measureAcc[d] = alter; }
          else if (measureAcc[d] !== undefined) alter = measureAcc[d];
          else alter = keyAlter(doc.keySig, letterOf(d));
          ev.pitches.push({ d, alter, midi: midiOf(d, alter), symId: n.id, beats: beatsOf(n) });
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
