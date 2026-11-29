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
  const dotted = sym.dots === 2 ? b * 1.75 : sym.dots === 1 ? b * 1.5 : b;
  return sym.tuplet ? dotted * 2 / 3 : dotted; // üçleme: 3 nota 2'nin süresinde
}

// Zamanı olmayan işaretler (bağ yayı, 1./2. son parantezi): çalma sırasına girmez
const MARK_TYPES = new Set(['slur', 'volta']);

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
  const syms = ordered(doc).filter(s => !MARK_TYPES.has(s.type));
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
    // perde: yazılı arıza > ölçü içi arıza > donanım
    const accFor = (d, written) => {
      if (written) { measureAcc[d] = written; return written; }
      if (measureAcc[d] !== undefined) return measureAcc[d];
      return keyMap[letterOf(d)] || null;
    };
    const midiFor = (d, acc) => pitchMidi(letterOf(d), octaveOf(d), acc, system);
    if (s.type === 'note') {
      // çarpmalar (süs notaları) asıl notadan önce
      if (s.graces && s.graces.length) {
        ev.graces = s.graces.map(g => { const d = diatonic(clef, g.p); const acc = accFor(d, g.acc); return { d, acc, midi: midiFor(d, acc) }; });
      }
      for (const n of chord) {
        for (const h of n.heads) {
          const d = diatonic(clef, h.p);
          const acc = accFor(d, h.acc);
          const pe = { d, acc, midi: midiFor(d, acc), symId: n.id, beats: beatsOf(n) };
          if (n.orn) {
            // süsleme komşu sesleri: dizideki (donanım/ölçü arızalı) üst ve alt perde
            pe.orn = n.orn;
            pe.up = midiFor(d + 1, accFor(d + 1, null));
            pe.down = midiFor(d - 1, accFor(d - 1, null));
          }
          ev.pitches.push(pe);
        }
      }
    }
    events.push(ev);
    time += ev.beats;
    i = j;
  }
  applyTies(events, doc);
  return events;
}

/**
 * Bağ: bağlı notanın aynı perdedeki devamı yeniden basılmaz (tieCont), ilk notanın sesi uzar (soundBeats).
 * Bağlı devam notası ilk notanın arızasını taşır (ölçü çizgisini geçse bile).
 */
function applyTies(events, doc) {
  const notes = events.filter(e => e.kind === 'note');
  const symOf = id => doc.symbols.find(s => s.id === id);
  const nextOf = (i, d) => {
    const ev = notes[i + 1];
    return ev ? ev.pitches.find(q => q.d === d) : null;
  };
  // ileri: devam notalarını işaretle, arızayı taşı
  notes.forEach((ev, i) => {
    for (const p of ev.pitches) {
      const sym = symOf(p.symId);
      if (!sym || !sym.tie) continue;
      const q = nextOf(i, p.d);
      if (q) { q.tieCont = true; q.acc = p.acc; q.midi = p.midi; p.tieStart = true; }
    }
  });
  // geri: zincir bağlarda toplam süre
  for (let i = notes.length - 1; i >= 0; i--) {
    for (const p of notes[i].pitches) {
      if (!p.tieStart) continue;
      const q = nextOf(i, p.d);
      if (q) p.soundBeats = p.beats + (q.soundBeats ?? q.beats);
    }
  }
}

/** Bir olayın satır ve x konumu */
const posOf = ev => ({ staff: ev.syms[0].staff, x: ev.syms[0].x });

/**
 * Tekrarları açarak çalma sırasını üret.
 * - |: … :| bölümü iki kez çalınır.
 * - 1. son yalnız ilk geçişte, 2. son yalnız ikinci geçişte çalınır.
 * Süre sırası (time) baştan hesaplanır; olaylar kopyalanır.
 */
export function expandRepeats(doc, events = buildEvents(doc)) {
  const voltas = doc.symbols.filter(s => s.type === 'volta').map(v => {
    let end = v.endX;
    if (end == null) {
      const bar = doc.symbols.filter(b => b.type === 'bar' && b.staff === v.staff && b.x > v.x + 0.5).sort((a, b) => a.x - b.x)[0];
      end = bar ? bar.x : Infinity;
    }
    return { staff: v.staff, x0: v.x - 0.5, x1: end + 0.01, n: v.n };
  });
  const voltaOf = ev => {
    const { staff, x } = posOf(ev);
    // parantezin başındaki ölçü çizgisi (ör. 1. sonu bitiren tekrar çizgisi) paranteze dahil değil
    const v = voltas.find(v => v.staff === staff && x > (ev.kind === 'bar' ? v.x0 + 0.5 + 0.05 : v.x0) && x <= v.x1);
    return v ? v.n : null;
  };
  const out = [];
  const jumped = new Set();
  let start = 0, pass = 1, time = 0, guard = 0;
  let tail = false; // tekrar ikinci kez geçildi: ardından gelen 2. son çalınsın, son bitince geçiş sıfırlansın
  let prevInVolta = false;
  for (let i = 0; i < events.length && guard < 100000; i++, guard++) {
    const ev = events[i];
    const vn = voltaOf(ev);
    if (tail && !vn && prevInVolta) { pass = 1; tail = false; } // 2. son bitti
    prevInVolta = !!vn;
    if (vn && vn !== pass) continue; // bu geçişte çalınmayan son
    out.push({ ...ev, time });
    time += ev.beats;
    if (ev.kind === 'bar') {
      const k = ev.barKind;
      if ((k === 'repEnd' || k === 'repBoth') && !jumped.has(i)) {
        jumped.add(i); pass = 2; tail = false; i = start - 1; continue;
      }
      if (k === 'repEnd' || k === 'repBoth') tail = true;
      if (k === 'repStart' || k === 'repBoth') { start = i + 1; pass = 1; tail = false; } // yeni tekrar bölümü
    }
  }
  return out;
}

/** Bir notanın tek başına perdesi (ses geri bildirimi için) */
export function pitchesForNote(doc, noteId) {
  const ev = buildEvents(doc).find(e => e.kind === 'note' && e.syms.some(s => s.id === noteId));
  return ev ? ev.pitches.filter(p => p.symId === noteId) : [];
}

export { ACCS };
