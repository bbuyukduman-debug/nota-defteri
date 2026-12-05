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

/**
 * layout: 'lines' (satır satır, eski düzen) | 'scroll' (tek porte, yana kaydırarak; yeni eserler)
 */
export function newDoc(layout = 'lines') {
  return {
    version: 2,
    title: 'Adsız',
    system: 'aeu',
    tempo: 90,
    layout,
    staves: layout === 'scroll' ? [{ clef: 'treble' }] : [{ clef: 'treble' }, { clef: 'treble' }, { clef: 'treble' }],
    symbols: [],
    nextId: 1,
  };
}

/** Eski (v1) belgeleri yeni biçime çevir: menüden seçilen donanım/ölçü → porte sembolleri */
export function migrate(d) {
  // n'leme: notada tupletN yoksa üçlemedir (eski eserler değişmeden okunur)
  if (d && !d.layout) d.layout = 'lines'; // düzen bilgisi olmayan eski eserler satırlı kalır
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

// ---------- satır ortasında anahtar ve donanım değişikliği ----------
// Anahtar değişikliği: { type: 'clef', staff, x, clef: 'treble' | 'bass' } — x'ten sonraki notalar bu anahtarla okunur.
// Satır başı donanımı x < HEADER_KEY_X olan donanımdır; ötekiler satır ortasında donanım değişikliğidir.
export const HEADER_KEY_X = 7;
export const isHeaderKeysig = s => s.type === 'keysig' && s.x < HEADER_KEY_X;

/**
 * Eserin sonundaki ölçü çizgisi: ardında nota/sus yoksa ve düz ya da çift çizgiyse kimliği (kalın bitiş çizgisi
 * olarak çizilir; belgede değişmez). Yoksa null.
 */
export function autoFinalBar(doc) {
  const key = s => (s.staff || 0) * 1e6 + s.x;
  let last = null;
  for (const s of doc.symbols) if (s.type === 'bar' && (!last || key(s) > key(last))) last = s;
  if (!last || !['single', 'double'].includes(last.kind || 'single')) return null;
  if (doc.symbols.some(s => (s.type === 'note' || s.type === 'rest') && key(s) > key(last))) return null;
  return last.id;
}
/** Satırda x noktasında geçerli anahtar */
export function clefAt(doc, staff, x) {
  let c = (doc.staves[staff] || { clef: 'treble' }).clef || 'treble', bx = -Infinity;
  for (const s of doc.symbols) if (s.type === 'clef' && s.staff === staff && s.x <= x && s.x > bx) { bx = s.x; c = s.clef; }
  return c;
}
/** Satırda x noktasında geçerli donanım sembolü (yoksa üst satırlardan gelen son donanım) */
export function keysigAt(doc, staff, x) {
  let best = null;
  for (const s of doc.symbols) if (s.type === 'keysig' && (s.staff < staff || (s.staff === staff && s.x <= x))) {
    if (!best || s.staff > best.staff || (s.staff === best.staff && s.x > best.x)) best = s;
  }
  return best;
}
/** Harf → arıza haritasından donanım arızaları (geleneksel sıra ve porte yerleri) */
export function keyAccsFromMap(map, clef) {
  const out = [];
  FLAT_L.forEach(l => { const a = map[l]; if (a && isFlatAcc(a)) out.push({ p: keyPos(l, a, clef), acc: a }); });
  SHARP_L.forEach(l => { const a = map[l]; if (a && !isFlatAcc(a) && a !== 'natural') out.push({ p: keyPos(l, a, clef), acc: a }); });
  return out;
}
// bemol ailesi Si Mi La Re Sol Do Fa, diyez ailesi Fa Do Sol Re La Mi Si
const FLAT_L = [6, 2, 5, 1, 4, 0, 3], SHARP_L = [3, 0, 4, 1, 5, 2, 6];
export const isFlatAcc = a => ['flat', 'b1', 'b4', 'b8'].includes(a);
/** Donanımda bir harfin geleneksel porte yeri (natürel: bemolün ya da diyezin yeri, flatFamily'ye göre) */
export function keyPos(letter, acc, clef, flatFamily = isFlatAcc(acc)) {
  const shift = clef === 'bass' ? -2 : 0; // fa anahtarında aynı harfler iki basamak aşağıda
  return flatFamily ? FLAT_P[FLAT_L.indexOf(letter)] + shift : SHARP_P[SHARP_L.indexOf(letter)] + shift;
}
/** Anahtar değişince donanım arızalarını aynı harflerle yeni anahtarın yerlerine taşı */
export function moveKeyAccs(accs, from, to) {
  return accs.map(a => {
    const l = letterOf(diatonic(from, a.p));
    // natürel bemol yerinde yazılmışsa bemol yerinde kalır
    return { ...a, p: keyPos(l, a.acc, to, a.acc === 'natural' ? a.p === keyPos(l, 'flat', from) : undefined) };
  });
}
/** Anahtar değişince notaların sesi korunsun: perde yerleri arasındaki fark */
export function clefShift(from, to) { return CLEFS[from].base - CLEFS[to].base; }
export function letterOf(d) { return ((d % 7) + 7) % 7; }
export function octaveOf(d) { return Math.floor(d / 7); }

export function pitchName(d, acc, system) {
  return LETTERS[letterOf(d)] + octaveOf(d) + (acc && acc !== 'natural' ? ' ' + accShort(acc, system) : '');
}

/** n'leme: n nota, kaç notanın süresinde çalınır (tupletN yoksa üçleme) */
export const TUPLET_NORMAL = { 2: 3, 3: 2, 4: 3, 5: 4, 6: 4, 7: 4, 8: 6, 9: 8 };
export function tupletRatio(sym) {
  const n = sym.tupletN || 3;
  return { n, normal: TUPLET_NORMAL[n] || 2 };
}

export function beatsOf(sym) {
  const b = DUR_BEATS[sym.dur] || 1;
  const dotted = sym.dots === 2 ? b * 1.75 : sym.dots === 1 ? b * 1.5 : b;
  if (!sym.tuplet) return dotted;
  const { n, normal } = tupletRatio(sym); // ör. üçleme: 3 nota 2'nin süresinde
  return dotted * normal / n;
}

// Zamanı olmayan işaretler (bağ yayı, 1./2. son parantezi): çalma sırasına girmez
const MARK_TYPES = new Set(['slur', 'volta', 'nav']);

// ---------- dönüş işaretleri (senyö, coda, D.C., Fin/Son) ----------
// Görevleri sıradan çıkar (eserlerdeki MuseScore yazımı gibi):
// 1. senyö = dönülecek yer (ölçü başı), 2. senyö = senyöye dön (ölçü sonu);
// 1. coda = dönüşten sonra coda'ya atla (ölçü sonu), 2. coda = coda bölümü (ölçü başı);
// D.C. = başa dön (ölçü sonu); Fin/Son = dönüşten sonra burada bitir (ölçü sonu).
export const NAV_LABELS = { segno: 'Senyö', coda: 'Coda', dc: 'D.C.', fine: 'Son' };
export function navRoles(doc) {
  const navs = doc.symbols.filter(s => s.type === 'nav').sort((a, b) => a.staff - b.staff || a.x - b.x);
  const segnos = navs.filter(n => n.kind === 'segno'), codas = navs.filter(n => n.kind === 'coda');
  const out = [];
  if (segnos[0]) out.push({ sym: segnos[0], role: 'segno', at: 'start' });
  for (const sg of segnos.slice(1)) out.push({ sym: sg, role: 'dalsegno', at: 'end' }); // saz semaisi/peşrev: her hane teslime döner
  if (codas[0] && codas[1]) { out.push({ sym: codas[0], role: 'tocoda', at: 'end' }); out.push({ sym: codas[1], role: 'coda', at: 'start' }); }
  for (const n of navs) if (n.kind === 'dc') out.push({ sym: n, role: 'dacapo', at: 'end' });
  for (const n of navs) if (n.kind === 'fine') out.push({ sym: n, role: 'fine', at: 'end' });
  return out;
}
/**
 * İşaretin ölçüsü: 'start' → işaretin (ya da 0,8 içindeki) solundaki ölçü çizgisinden sonraki ilk olay;
 * 'end' → işaretin sağındaki (ya da 0,8 içindeki) ölçü çizgisi olayı (yoksa satırın son olayı). Olay sırası döner.
 */
export function navEventIndex(doc, events, nav) {
  const { sym, at } = nav, st = sym.staff;
  const bars = doc.symbols.filter(b => b.type === 'bar' && b.staff === st).sort((a, b) => a.x - b.x);
  const after = (s, x) => (e => e.syms[0].staff > s || (e.syms[0].staff === s && e.syms[0].x > x));
  if (at === 'start') {
    const bar = bars.filter(b => b.x <= sym.x + 0.8).pop();
    const i = events.findIndex(bar ? after(st, bar.x) : (e => e.syms[0].staff >= st));
    return i;
  }
  const bar = bars.find(b => b.x >= sym.x - 0.8);
  if (bar) { const i = events.findIndex(e => e.kind === 'bar' && e.syms[0].id === bar.id); if (i >= 0) return i; }
  let last = -1;
  events.forEach((e, i) => { if (e.syms[0].staff === st) last = i; });
  return last;
}

/** Sembolleri satır ve x'e göre sırala */
export function ordered(doc) {
  return doc.symbols.slice().sort((a, b) => a.staff - b.staff || a.x - b.x);
}

/** Donanım sembolünden harf → arıza haritası */
export function keyMapOf(keysig, clef) {
  const map = {};
  if (!keysig) return map;
  // natürel (donanım değişikliğinde kalkan arıza) harfi arızasız bırakır
  for (const a of keysig.accs) if (a.acc !== 'natural') map[letterOf(diatonic(clef, a.p))] = a.acc;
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
  let curClef = 'treble';
  let i = 0;
  while (i < syms.length) {
    const s = syms[i];
    if (s.staff !== lastStaff) {
      measureAcc = {};
      lastStaff = s.staff;
      curClef = (doc.staves[s.staff] || { clef: 'treble' }).clef || 'treble';
      if (keyRaw) keyMap = keyMapOf(keyRaw.sym, keyRaw.clef);
    }
    if (s.type === 'clef') { curClef = s.clef; i++; continue; } // satır ortasında anahtar değişikliği
    const clef = curClef;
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
    const ev = { kind: s.type, time, beats: beatsOf(s), syms: chord, staff: s.staff, pitches: [], clef };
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
  // dönüş işaretleri: olay sırasındaki yerleri
  const nav = {}, dsAt = new Set();
  const roles = navRoles(doc);
  for (const r of roles) {
    const i = navEventIndex(doc, events, r);
    if (i < 0) continue;
    if (r.role === 'dalsegno') dsAt.add(i);
    else if (!(r.role in nav)) nav[r.role] = i;
  }
  const fineAt = new Set(roles.filter(r => r.role === 'fine').map(r => navEventIndex(doc, events, r)).filter(i => i >= 0));
  // Birden çok "senyöye dön" varsa (saz semaisi, peşrev, longa) dönüş teslim gibidir: senyönün bölümü
  // (ilk tekrar sonu / çift çizgi / yeni tekrar başı) bitince dönülen yerin ardından devam edilir.
  // Tek dönüşte MuseScore gibi Son'a ya da eserin sonuna kadar çalınır.
  const teslimMode = dsAt.size >= 2 && !fineAt.size && nav.tocoda == null;
  // bölüm sonu: tekrar sonu, çift/bitiş çizgisi ya da yeni tekrar başı (1. son parantezi içindekiler sayılmaz; dönüşte 2. son çalınır)
  const sectionEndAfter = from => events.findIndex((e, k) => k >= from && e.kind === 'bar' && ['repEnd', 'repBoth', 'double', 'final', 'repStart'].includes(e.barKind) && (voltaOf(e) || 2) === 2);
  let returnTo = null, returnAt = -1;
  let afterJump = false; // D.C./senyöye dönüldü: tekrarlar yapılmaz, son ölçüler (2. son) çalınır, Fin/Son ve coda geçerli
  const usedNav = new Set();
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
    if (vn && vn !== (afterJump ? 2 : pass)) continue; // bu geçişte çalınmayan son (dönüşten sonra son parantez)
    out.push({ ...ev, time });
    time += ev.beats;
    // dönüş işaretleri (ölçü sonundaki olaydan sonra)
    // tekrar sonundaki işaret: önce tekrar yapılır, ikinci geçişte dönülür
    const repFirst = ev.kind === 'bar' && !afterJump && (ev.barKind === 'repEnd' || ev.barKind === 'repBoth') && !jumped.has(i);
    if (afterJump && fineAt.has(i)) break;
    if (afterJump && returnTo != null && i === returnAt) { i = returnTo - 1; returnTo = null; afterJump = false; pass = 1; tail = false; continue; }
    if (!repFirst) {
      if (afterJump && nav.tocoda === i && nav.coda != null && !usedNav.has('coda')) { usedNav.add('coda'); i = nav.coda - 1; continue; }
      if (dsAt.has(i) && nav.segno != null && !usedNav.has('ds' + i)) {
        usedNav.add('ds' + i); afterJump = true; pass = 1; tail = false;
        const end = teslimMode ? sectionEndAfter(nav.segno) : -1;
        if (end >= 0 && end < i) { returnTo = i + 1; returnAt = end; } else returnTo = null;
        i = nav.segno - 1; continue;
      }
      if (nav.dacapo === i && !usedNav.has('dc')) { usedNav.add('dc'); afterJump = true; pass = 1; tail = false; start = 0; i = -1; continue; }
    }
    if (ev.kind === 'bar') {
      const k = ev.barKind;
      if (afterJump) continue; // dönüşten sonra tekrarlar yapılmaz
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
