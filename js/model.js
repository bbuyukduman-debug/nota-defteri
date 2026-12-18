// Belge modeli, perde hesabı, çalma sırası.
// Donanım ve ölçü menüden seçilmez; porteye elle yazılır ve 'keysig' / 'timesig' sembolleri olarak saklanır.

import { pitchMidi, ACCS, accShort, ornAccs } from './accidentals.js';

export const CLEFS = {
  treble: { base: 30, label: 'Sol' }, // alt çizgi = Mi4 (4*7+2)
  bass: { base: 18, label: 'Fa' },    // alt çizgi = Sol2 (2*7+4)
  alto: { base: 24, label: 'Do (alto)' },   // alt çizgi = Fa3 (3*7+3); orta çizgi Do4 (viyola)
  tenor: { base: 22, label: 'Do (tenor)' }, // alt çizgi = Re3 (3*7+1); dördüncü çizgi Do4
  perc: { base: 30, label: 'Vurmalı' },  // perdesiz vurmalılar: yerler Sol anahtarındaki gibi (MuseScore)
};
const LETTERS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
export const DUR_BEATS = { w: 4, h: 2, q: 1, '8': 0.5, '16': 0.25, '32': 0.125 };
/** Ölçü işaretinin pay üst sınırı: Türk mûsikîsinin büyük usûlleri (Zencir 120/4, Darb-ı Fetih 88/4, Hâvî 64/4…) */
export const TS_MAX_NUM = 200;
/** Üç basamaklı ölçü işaretinin (120/4) iki basamaklıdan fazla istediği genişlik (porte aralığı) */
/** "120/4", "120 / 4", "9-8" → [120, 4]; geçersizse null */
/**
 * Kirişli bir grupta (zaman sırasıyla) ikincil kirişlerin (2. düzey ve üstü) kesildiği notalar: elle kırılanlar (sym.bk)
 * ve kendiliğinden kırılanlar. Otuzikiliklerde kiriş dörtlü gruplanır: grubun başından ölçülen süre yarım vuruşun
 * (4 otuzikilik) katına geldiğinde, hem o hem sonraki nota otuzikilik ya da kısaysa (üçlemesiz) o notadan sonra kırılır.
 * Üçlemenin sınırında da (onaltılık ve kısa notalar) kırılır. Birinci kiriş bütün grupta sürer. Döndürür: Set(nota)
 */
const BRK_LEN = { '8': 0.5, '16': 0.25, '32': 0.125, '64': 0.0625 };
export function secondaryBreaks(grp) {
  const out = new Set();
  let t = 0;
  grp.forEach((n, i) => {
    if (n.bk) out.add(n);
    t += (BRK_LEN[n.dur] || 1) * (n.dots === 2 ? 1.75 : n.dots ? 1.5 : 1) * (n.tuplet ? 2 / 3 : 1);
    const m = grp[i + 1], fine = x => x && (x.dur === '32' || x.dur === '64') && !x.tuplet && !x.dots;
    if (fine(n) && fine(m) && Math.abs(t / 0.5 - Math.round(t / 0.5)) < 1e-6) out.add(n);
    // üçleme (n'leme) sınırı: onaltılık ve daha kısa notalarda ikincil kirişler üçlemenin sonunda / başında kesilir
    // (18.12: 16'lık üçleme + iki nota, iki üçleme yan yana: birinci kiriş sürer, ikincisi üçlemede kalır)
    if (m && n.tuplet !== m.tuplet && (n.tuplet || m.tuplet) && ['16', '32', '64'].includes(n.dur) && ['16', '32', '64'].includes(m.dur)) out.add(n);
  });
  return out;
}

export function parseTimeSig(text) {
  const m = String(text || '').trim().match(/^(\d{1,3})\s*[/\-:\s]\s*(\d{1,2})$/);
  if (!m) return null;
  const num = +m[1], den = +m[2];
  return num >= 1 && num <= TS_MAX_NUM && [1, 2, 4, 8, 16, 32].includes(den) ? [num, den] : null;
}
/**
 * Usûl toplamlı ölçü işareti: "(120/4) 16/4" → { num: 16, den: 4, total: { num: 120, den: 4 } }.
 * Zencir gibi içinde başka usûller barındıran büyük usûllerde toplam parantez içinde, ardından geçerli bölümün ölçüsü yazılır.
 * Yalnız "16/4" yazılırsa total null döner (parantezli toplam kaldırılır).
 */
export function parseTimeSigFull(text) {
  const t = String(text || '').trim();
  const m = t.match(/^\(\s*([^()]+?)\s*\)\s*(.+)$/);
  if (!m) { const r = parseTimeSig(t); return r ? { num: r[0], den: r[1], total: null } : null; }
  const tot = parseTimeSig(m[1]), main = parseTimeSig(m[2]);
  return tot && main ? { num: main[0], den: main[1], total: { num: tot[0], den: tot[1] } } : null;
}
/** Parantezli usûl toplamının kapladığı genişlik (yoksa 0): "(" + rakamlar + ")" + boşluk */
export const tsTotalW = s => (s && s.total ? Math.max(String(s.total.num || '?').length, String(s.total.den || '?').length) * 1.25 + 2.0 : 0);

/**
 * Kalemle büyük usûlün toplamından hemen sonra yazılan bölüm ölçüsü (ör. Zencir: önce 88/4, sağına 16/4): ikisi tek ölçü
 * işareti olur, soldaki parantezli toplam (Seç → Ölçüyü değiştir… ile "(88/4) 16/4" yazmakla aynı). Arada nota, sus ya da
 * ölçü çizgisi varsa ayrı ölçü değişimidir. Birleşince soldaki işaret döner (yoksa null).
 */
export function mergeUsulTimesig(doc, t) {
  if (!t || t.type !== 'timesig' || !t.num || !t.den || t.total) return null;
  const left = doc.symbols.filter(s => s !== t && s.staff === t.staff && s.type === 'timesig' && s.num && s.den && !s.total && s.x < t.x && t.x - s.x < 6)
    .sort((a, b) => b.x - a.x)[0];
  if (!left) return null;
  if (doc.symbols.some(s => s.staff === t.staff && ['note', 'rest', 'bar'].includes(s.type) && s.x > left.x && s.x < t.x)) return null;
  left.total = { num: left.num, den: left.den };
  left.num = t.num; left.den = t.den;
  left.ink = (left.ink || []).concat(t.ink || []);
  doc.symbols = doc.symbols.filter(s => s !== t);
  return left;
}
export const tsExtra = s => Math.max(0, Math.max(String(s.num || '?').length, String(s.den || '?').length) - 2) * 1.25 + tsTotalW(s);
const SHARP_P = [8, 5, 9, 6, 3, 7, 4];
const FLAT_P = [4, 7, 3, 6, 2, 5, 1];
// donanım arızalarının porte yerleri anahtara göre (Sol anahtarındaki yerlerden fark; tenor diyezleri ayrı dizilir)
const KEY_SHIFT = { treble: 0, bass: -2, alto: -1, tenor: 1, perc: 0 };
const TENOR_SHARP_P = [2, 6, 3, 7, 4, 8, 5];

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
    staves: layout === 'scroll' ? [{ clef: 'treble', part: 'p1' }] : [{ clef: 'treble' }, { clef: 'treble' }, { clef: 'treble' }],
    ...(layout === 'scroll' ? { parts: [{ id: 'p1', instr: 'melodi', name: '', abbr: '' }], groups: [] } : {}),
    symbols: [],
    nextId: 1,
  };
}

/**
 * Partiler (yalnızca kaydırmalı düzende; satırlı düzende doc.staves satırlardır, parti yoktur):
 * doc.parts = [{ id, instr, name, abbr, transpose?: {chromatic, diatonic}, program?, hidden? }] partisyon sırasıyla
 * (hidden: ekranda çizilmez, yine çalınır);
 * doc.staves = partisyonun porteleri yukarıdan aşağı, her biri { clef, part: partId } (piyano gibi çalgıların
 * partisi art arda birden çok porte); sembolün staff alanı bu listedeki sıradır.
 * doc.groups = [{ kind: 'bracket' | 'brace' | 'line', first: partId, last: partId, bar: true|false }]: köşeli ayraç,
 * kıvrık ayraç ve ölçü çizgisinin grup içinde porteler arasından kesintisiz geçmesi.
 * Partisyona ait işaretler (ölçü çizgisi, ölçü işareti, volta, dönüş, prova harfi, tempo) en üst portede saklanır
 * ve bütün portelerde geçerlidir (bkz. parts.js isGlobal).
 */
export function ensureParts(d) {
  if (!d || d.layout !== 'scroll') return d;
  if (!Array.isArray(d.staves) || !d.staves.length) d.staves = [{ clef: 'treble' }];
  if (!Array.isArray(d.parts) || !d.parts.length) d.parts = [{ id: 'p1', instr: 'melodi', name: '', abbr: '' }];
  const ids = new Set(d.parts.map(p => p.id));
  let last = d.parts[0].id;
  for (const st of d.staves) { if (!ids.has(st.part)) st.part = last; last = st.part; }
  if (!Array.isArray(d.groups)) d.groups = [];
  return d;
}

/** Eski (v1) belgeleri yeni biçime çevir: menüden seçilen donanım/ölçü → porte sembolleri */
export function migrate(d) {
  // n'leme: notada tupletN yoksa üçlemedir (eski eserler değişmeden okunur)
  // yazı ({type:'text', place:'above'|'below', text, bold, italic, box}) ve çatal ({type:'hairpin', kind:'cresc'|'dim',
  // endX, line?}) yeni sembol türleridir; eski eserlerde yoktur, dönüştürme gerekmez (line: true = "cresc. - - -" çizgisi)
  // artikülasyon: notada isteğe bağlı artic dizisi (ARTICS); yoksa artikülasyonsuzdur, dönüştürme gerekmez
  // glissando: notada isteğe bağlı gliss ('gliss' | 'port'), sonraki notaya kayar; yoksa yoktur
  // arpej: notada isteğe bağlı arp: true (akorun yanında dalgalı çizgi)
  // ölçü tekrarı ({type:'mrepeat', staff, x}) yeni sembol türüdür; eski eserlerde yoktur
  // prova işareti: yazının reh: true olanı (kutulu harf); yay işaretleri: artic içinde downbow / upbow
  if (d && !d.layout) d.layout = 'lines'; // düzen bilgisi olmayan eski eserler satırlı kalır
  // partiler: parti bilgisi olmayan kaydırmalı eserler tek partilidir ('melodi', adsız)
  ensureParts(d);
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

/** Nota artikülasyonları (note.artic dizisinde, bu sırayla tutulur) */
// breath: nefes işareti (notadan sonra, portenin üstünde); trem1..3: sapa çizilen tremolo çizgileri (biri seçilir)
export const ARTICS = ['staccato', 'tenuto', 'accent', 'fermata', 'downbow', 'upbow', 'breath', 'trem1', 'trem2', 'trem3'];
export const ARTIC_LABELS = { staccato: 'Staccato', tenuto: 'Tenuto', accent: 'Aksan', fermata: 'Fermata', downbow: 'Aşağı yay', upbow: 'Yukarı yay', breath: 'Nefes işareti', trem1: 'Tremolo (1 çizgi)', trem2: 'Tremolo (2 çizgi)', trem3: 'Tremolo (3 çizgi)' };
/** Tremolo çizgi sayısı (0: yok) */
export const tremOf = n => { const k = (n.artic || []).find(a => /^trem\d$/.test(a)); return k ? +k[4] : 0; };
/** Nota başı biçimleri (note.head; yoksa olağan oval baş) */
export const NOTEHEADS = ['x', 'diamond', 'triangle', 'slash'];
export const NOTEHEAD_LABELS = { normal: 'Olağan', x: 'Çarpı (x)', diamond: 'Baklava', triangle: 'Üçgen', slash: 'Eğik çizgi' };
/** Notaya artikülasyon ekler/çıkarır (açıp kapatır); dizi boşalırsa alan silinir */
export function toggleArtic(n, kind, on) {
  const cur = new Set(n.artic || []);
  if (on === undefined) on = !cur.has(kind);
  if (on && /^trem\d$/.test(kind)) for (const k of [...cur]) if (/^trem\d$/.test(k)) cur.delete(k); // tek tremolo
  if (on) cur.add(kind); else cur.delete(kind);
  const arr = ARTICS.filter(k => cur.has(k));
  if (arr.length) n.artic = arr; else delete n.artic;
  if (n.markOff) { for (const k of Object.keys(n.markOff)) if (k !== 'orn' && !arr.includes(k)) delete n.markOff[k]; if (!Object.keys(n.markOff).length) delete n.markOff; }
  return n;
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
/** Satırda x noktasında geçerli donanım sembolü (yoksa üst satırlardan gelen son donanım; çok partili eserde porteler ayrı partidir, yalnız kendisi) */
export function keysigAt(doc, staff, x) {
  let best = null;
  const multi = isMultiDoc(doc);
  for (const s of doc.symbols) if (s.type === 'keysig' && ((!multi && s.staff < staff) || (s.staff === staff && s.x <= x))) {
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
  const shift = KEY_SHIFT[clef] || 0; // ör. fa anahtarında aynı harfler iki basamak aşağıda
  if (!flatFamily && clef === 'tenor') return TENOR_SHARP_P[SHARP_L.indexOf(letter)];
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
const MARK_TYPES = new Set(['slur', 'volta', 'nav', 'text', 'hairpin', 'ottava', 'pedal']);
/** Yayılan işaretler (x'ten endX'e): çatal, 8va/8vb/15ma, pedal. endX yoksa x + 6 sayılır. */
export const SPANS = new Set(['hairpin', 'ottava', 'pedal']);
export const spanEnd = s => (s.endX != null ? s.endX : s.x + 6);
export const OTTAVA_LABELS = { 1: '8va', 2: '15ma', '-1': '8vb' };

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
  if (isMultiDoc(doc)) return scoreEvents(doc).merged;
  const system = doc.system || 'aeu';
  const syms = ordered(doc).filter(s => !MARK_TYPES.has(s.type));
  // asıl notasına bağlı (aynı perde, tie) çarpmalar: asıl nota yeniden basılmaz
  const graceTie = new Set(doc.symbols.filter(s => s.type === 'slur' && s.fromGrace != null && s.to === s.from).map(s => s.from + ':' + s.fromGrace));
  const events = [];
  let time = 0;
  let measureAcc = {};
  let keyMap = {};      // harf → arıza (donanım)
  let keyRaw = null;    // son donanım sembolü (satır değişince anahtara göre yeniden hesaplanır)
  let lastStaff = -1;
  let curClef = 'treble';
  let measBeats = null; // geçerli ölçü işaretinin süresi (bütün ölçülük sus bu kadar sürer)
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
    if (s.type === 'mrepeat') { // ölçü tekrarı: önceki ölçünün nota/sus olayları yinelenir (çalan sembol: tekrar işareti)
      let b1 = -1, b0 = -1;
      for (let k = events.length - 1; k >= 0; k--) if (events[k].kind === 'bar') { if (b1 < 0) b1 = k; else { b0 = k; break; } }
      if (b1 >= 0) for (const e of events.slice(b0 + 1, b1)) {
        if (e.kind !== 'note' && e.kind !== 'rest') continue;
        const c = { ...e, time, syms: [s], staff: s.staff, mrep: true, pitches: e.pitches.map(p => { const q = { ...p, symId: s.id }; delete q.tieStart; delete q.tieCont; delete q.soundBeats; return q; }) };
        if (e.graces) c.graces = e.graces.map(g => ({ ...g }));
        events.push(c);
        time += c.beats;
      }
      i++; continue;
    }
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
      if (s.num && s.den) measBeats = s.num * 4 / s.den;
      events.push({ kind: 'timesig', time, beats: 0, syms: [s], staff: s.staff, num: s.num, den: s.den });
      i++; continue;
    }
    // akor kümesi
    const chord = [s];
    let j = i + 1;
    // aynı kirişteki iki nota art arda çalınır, akor değildir (sıkışık yazılmış onaltılıklar)
    while (j < syms.length && syms[j].staff === s.staff && syms[j].type === 'note' && s.type === 'note' && Math.abs(syms[j].x - s.x) < 0.8 && !(s.beam && syms[j].beam === s.beam)) {
      chord.push(syms[j]); j++;
    }
    const ev = { kind: s.type, time, beats: s.type === 'rest' && s.measure && measBeats ? measBeats : beatsOf(s), syms: chord, staff: s.staff, pitches: [], clef };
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
        ev.graces = s.graces.map((g, i) => {
          const d = diatonic(clef, g.p); const acc = accFor(d, g.acc);
          return { d, acc, midi: midiFor(d, acc), ...(graceTie.has(s.id + ':' + i) && s.heads.some(h => h.p === g.p) ? { tie: true } : {}) };
        });
      }
      for (const n of chord) {
        for (const h of n.heads) {
          const d = diatonic(clef, h.p);
          const acc = accFor(d, h.acc);
          const pe = { d, acc, midi: midiFor(d, acc), symId: n.id, beats: beatsOf(n) };
          if (n.artic && n.artic.length) pe.artic = n.artic;
          if (n.gliss) pe.gliss = n.gliss;
          if (n.arp) pe.arp = true;
          if (n.orn) {
            // süsleme komşu sesleri: dizideki (donanım/ölçü arızalı) üst ve alt perde
            pe.orn = n.orn;
            // süslemeye yazılmış arıza (işaretin üstünde/altında) yalnız o yardımcı sesi değiştirir, ölçüye yayılmaz
            const oa = ornAccs(n);
            pe.up = midiFor(d + 1, oa.up || accFor(d + 1, null));
            pe.down = midiFor(d - 1, oa.down || accFor(d - 1, null));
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
  applyExpression(doc, events);
  applyHarmony(doc, events);
  applyArticulation(events);
  applyOttava(doc, events); // önce oktav: glissando kaydırılmış perdeye kayar
  applyGliss(events);
  applyArp(events);
  applyPedal(doc, events);
  return events;
}

/** Pedal ({type:'pedal', x, endX}): altında basılan sesler pedalın bittiği yere kadar uzar (pitch.soundBeats) */
export function applyPedal(doc, events) {
  const peds = doc.symbols.filter(s => s.type === 'pedal');
  if (!peds.length) return events;
  const key = (staff, x) => staff * 1e6 + x;
  const mus = events.filter(e => e.kind === 'note' || e.kind === 'rest');
  const last = mus[mus.length - 1], total = last ? last.time + last.beats : 0;
  for (const pd of peds) {
    const end = key(pd.staff, spanEnd(pd));
    const after = mus.find(e => key(e.syms[0].staff, e.syms[0].x) > end + 0.3);
    const endTime = after ? after.time : total;
    for (const ev of mus) {
      const s = ev.syms[0];
      if (ev.kind !== 'note' || s.staff !== pd.staff || s.x < pd.x - 0.3 || s.x > spanEnd(pd) + 0.3) continue;
      for (const p of ev.pitches) {
        if (p.tieCont) continue;
        p.soundBeats = Math.max(p.soundBeats ?? p.beats, endTime - ev.time);
        p.len = 1.0;
      }
    }
  }
  return events;
}

/** 8va / 8vb / 15ma ({type:'ottava', shift: 1 | -1 | 2}): kapsadığı notalar shift oktav kayık çalar (yazılı perde değişmez) */
export function applyOttava(doc, events) {
  const ots = doc.symbols.filter(s => s.type === 'ottava');
  if (!ots.length) return events;
  for (const ev of events) {
    if (ev.kind !== 'note') continue;
    const s = ev.syms[0];
    const o = ots.find(o => o.staff === s.staff && s.x >= o.x - 0.3 && s.x <= spanEnd(o) + 0.3);
    if (!o) continue;
    const d = 12 * (o.shift || 1);
    for (const p of ev.pitches) { p.midi += d; if (p.up != null) p.up += d; if (p.down != null) p.down += d; }
    for (const g of ev.graces || []) g.midi += d;
  }
  return events;
}

/** Arpej (note.arp): akorun sesleri alttan üste sırayla basılır (pitch.arpIdx: kaçıncı ses, 0'dan) */
export function applyArp(events) {
  for (const ev of events) {
    if (ev.kind !== 'note' || ev.pitches.length < 2 || !ev.pitches.some(p => p.arp)) continue;
    ev.pitches.slice().sort((a, b) => a.midi - b.midi).forEach((p, k) => { p.arpIdx = k; });
  }
  return events;
}

/**
 * Glissando / portamento (note.gliss = 'gliss' | 'port'): ses bir sonraki notanın perdesine kayar (pitch.glideTo).
 * Akorda alttan üste sırayla eşlenir. Ses kesintisiz bağlansın diye tam boy çalar.
 */
export function applyGliss(events) {
  const notes = events.filter(e => e.kind === 'note');
  notes.forEach((ev, i) => {
    const next = notes[i + 1];
    if (!next || !ev.pitches.some(p => p.gliss)) return;
    const mine = ev.pitches.slice().sort((a, b) => a.midi - b.midi), theirs = next.pitches.slice().sort((a, b) => a.midi - b.midi);
    mine.forEach((p, k) => {
      if (!p.gliss || !theirs.length) return;
      p.glideTo = theirs[Math.min(k, theirs.length - 1)].midi;
      p.len = 1.0;
    });
  });
  return events;
}

/**
 * Artikülasyonun çalmaya etkisi: staccato sesi yarı boyda keser, tenuto tam boyda tutar, aksan daha güçlü basar
 * (pitch.len, pitch.velAdd); nefes işareti sesi erken keser, tremolo sesi tekrarlatır (pitch.trem). Fermata olayı uzatır (ev.hold: eklenen vuruş, en çok 3); sonraki olaylar o kadar gecikir.
 */
export function applyArticulation(events) {
  for (const ev of events) {
    if (ev.kind !== 'note') continue;
    let ferm = false;
    for (const p of ev.pitches) {
      const a = p.artic || [];
      if (a.includes('staccato')) p.len = 0.5; else if (a.includes('tenuto')) p.len = 1.0;
      if (a.includes('breath') && !a.includes('staccato')) p.len = 0.75; // nefes: ses biraz erken kesilir
      if (a.includes('accent')) p.velAdd = 0.18;
      const tr = a.find(k => /^trem\d$/.test(k));
      if (tr) p.trem = +tr[4];
      if (a.includes('fermata')) ferm = true;
    }
    if (ferm) ev.hold = Math.min(3, Math.max(1, ev.beats));
  }
  return events;
}

/**
 * Bağ: bağlı notanın aynı perdedeki devamı yeniden basılmaz (tieCont), ilk notanın sesi uzar (soundBeats).
 * Bağlı devam notası ilk notanın arızasını taşır (ölçü çizgisini geçse bile).
 */
function applyTies(events, doc) {
  const notes = events.filter(e => e.kind === 'note');
  const byId = new Map(); // büyük eserde her perde için bütün semboller taranmasın (ilk bulunan, find gibi)
  for (const s of doc.symbols) if (!byId.has(s.id)) byId.set(s.id, s);
  const symOf = id => byId.get(id);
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
export function expandRepeats(doc, events) {
  if (!events && isMultiDoc(doc)) return expandScore(doc);
  events = events || buildEvents(doc);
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

// ---------- çok partili eserler: portelerin zaman çizgileri ----------
// Her porte kendi zaman çizgisinde okunur (donanım, ölçü içi arıza, bağ, nüans portenin kendisinde); partisyon
// işaretleri (ölçü çizgisi, ölçü işareti, volta, dönüş, tempo) bütün portelerde geçerlidir. Porteler ölçü ölçü
// eşitlenir: her ölçü, portelerdeki en uzun içerik kadar sürer (hepsi boşsa ölçü işaretinin süresi kadar);
// kısa kalan ya da henüz yazılmamış portelerin ölçüsü sessiz dolgu ile tamamlanır.

/** Birden çok portesi olan kaydırmalı eser (satırlı düzende ve yazdırma belgesinde porteler satırdır; tam partisyon yazdırması adım 9) */
/** Çok partili eser (tek porte düzeni, birden çok porte). Yazdırma belgeleri sayılmaz; yalnız partisyon dizgisinin
 * bir sistemi (doc.score) üst üste portelerle çizilir. */
// Tek porteli eser 2. ses yazılınca aynı yoldan (şeritler: porte + ses) çizilir, çalınır, dışa aktarılır.
// önbellek: sembol dizisi + uzunluk (ses değiştirme yerinde olur: setVoice forgetVoices çağırır)
const v2Cache = new WeakMap();
export function hasVoice2(doc) {
  const syms = doc.symbols || [], hit = v2Cache.get(syms);
  if (hit && hit.n === syms.length) return hit.v;
  const v = syms.some(s => s.voice === 2 && (s.type === 'note' || s.type === 'rest'));
  v2Cache.set(syms, { n: syms.length, v });
  return v;
}
export const forgetVoices = doc => { if (doc && doc.symbols) v2Cache.delete(doc.symbols); };
/** 2. ses yazılabilir mi: kaydırmalı eser (sayfa düzeni belgesi değil) */
export const voiceDoc = doc => !!doc && doc.layout === 'scroll' && (!doc.print || !!doc.score) && (doc.staves || []).length > 0;
export const isMultiDoc = doc => voiceDoc(doc) && (doc.staves.length > 1 || (!doc.lane && hasVoice2(doc)));
const GLOBAL_TYPES = new Set(['bar', 'timesig', 'volta', 'nav']);
const GLOBAL_TEXT = new Set(['tempo', 'rit', 'atempo']);
/** Sembol partisyona mı ait (ölçü çizgisi, ölçü işareti, volta, dönüş, prova harfi, tempo yazısı)? */
const roleKinds = new Map(); // yazı → anlam türü (büyük eserde her görünümde aynı yazılar yeniden çözülmesin)
function roleKind(text) {
  let k = roleKinds.get(text);
  if (k === undefined) { k = textRole(text).kind; if (roleKinds.size > 5000) roleKinds.clear(); roleKinds.set(text, k); }
  return k;
}
export function isGlobal(s) {
  if (GLOBAL_TYPES.has(s.type)) return true;
  if (s.type === 'text') return !!s.reh || GLOBAL_TEXT.has(roleKind(s.text));
  return false;
}
/**
 * Tek portelik görünüm: k. portenin kendi sembolleri ve partisyon işaretleri, porte 0'daymış gibi.
 * En üst portede (k = 0) semboller aynı nesnelerdir; ötekilerde kimliği aynı kopyalardır.
 */
export function staffView(doc, k, voice = 1) {
  const symbols = [];
  for (const s of doc.symbols) {
    const g = isGlobal(s);
    if (!g && (s.type === 'note' || s.type === 'rest') && voiceOf(s) !== voice) continue; // öbür sesin notaları
    if (g || s.staff === k) symbols.push(s.staff === 0 ? s : { ...s, staff: 0 });
  }
  return { ...doc, staves: [doc.staves[k]], symbols, lane: true };
}
/**
 * Birçok şeridin tek portelik görünümleri tek geçişte (staffView ile aynı sonuç): büyük partisyonda her şerit için
 * bütün sembolleri yeniden taramak kasıyordu. lanes: [{ staff, voice }]
 */
export function staffViews(doc, lanes) {
  const lists = lanes.map(() => []);
  const byStaff = new Map();
  lanes.forEach((l, i) => { if (!byStaff.has(l.staff)) byStaff.set(l.staff, []); byStaff.get(l.staff).push(i); });
  for (const s of doc.symbols) {
    if (isGlobal(s)) { lists.forEach(list => list.push(s.staff === 0 ? s : { ...s, staff: 0 })); continue; }
    const idx = byStaff.get(s.staff);
    if (!idx) continue;
    const mus = s.type === 'note' || s.type === 'rest';
    for (const i of idx) {
      if (mus && voiceOf(s) !== lanes[i].voice) continue;
      lists[i].push(s.staff === 0 ? s : { ...s, staff: 0 });
    }
  }
  return lanes.map((l, i) => ({ ...doc, staves: [doc.staves[l.staff]], symbols: lists[i], lane: true }));
}
/** Nota ya da susun sesi (porte başına iki ses: 1 üst ses, sap yukarı; 2 alt ses, sap aşağı) */
export const voiceOf = s => (s && s.voice === 2 ? 2 : 1);
/**
 * Çok partili eserin şeritleri: her porte için 1. ses, ikinci sesi olan porteler için ayrıca 2. ses.
 * Döndürür: [{ staff, voice }] partisyon sırasıyla (bir portenin sesleri art arda).
 */
export function scoreLanes(doc) {
  const two = new Set();
  for (const s of doc.symbols) if ((s.type === 'note' || s.type === 'rest') && s.voice === 2) two.add(s.staff || 0);
  const out = [];
  doc.staves.forEach((_, k) => { out.push({ staff: k, voice: 1 }); if (two.has(k)) out.push({ staff: k, voice: 2 }); });
  return out;
}
const isMus = e => e.kind === 'note' || e.kind === 'rest';
/**
 * Portelerin ölçü ölçü eşitlenmiş olayları.
 * Döndürür: { views, streams (porte başına, görünüm koordinatlarında, dolgulu), measures: [{ start, beats, expected }],
 *   merged (bütün porteler zaman sırasıyla; semboller belgedeki asılları, staff gerçek porte) }
 */
// Belge değişmeden art arda çağrılarda (bir çizimde ölçü denetimi + ölçü numaraları) partisyon olayları bir kez
// hesaplansın: eventsScope(fn) süresince belge nesnesine göre saklanır. fn belgeyi değiştirmemeli.
let seScope = null;
export function eventsScope(fn) {
  if (seScope) return fn();
  seScope = new WeakMap();
  try { return fn(); } finally { seScope = null; }
}
export function scoreEvents(doc) {
  if (seScope) {
    const hit = seScope.get(doc);
    if (hit && hit.symbols === doc.symbols && hit.n === doc.symbols.length) return hit.r;
    const r = scoreEventsRaw(doc);
    seScope.set(doc, { symbols: doc.symbols, n: doc.symbols.length, r });
    return r;
  }
  return scoreEventsRaw(doc);
}
function scoreEventsRaw(doc) {
  const all = scoreLanes(doc);
  const lviews = staffViews(doc, all);
  const raw = lviews.map(v => buildEvents(v));
  // ölçülere böl (ölçü çizgileri bütün portelerde aynı)
  const split = raw.map(evs => {
    const out = [{ evs: [], bar: null }];
    for (const e of evs) { if (e.kind === 'bar') { out[out.length - 1].bar = e; out.push({ evs: [], bar: null }); } else out[out.length - 1].evs.push(e); }
    return out;
  });
  const M = Math.max(...split.map(s => s.length));
  const measures = [];
  let expected = null, start = 0;
  for (let m = 0; m < M; m++) {
    for (const e of (split[0][m] || { evs: [] }).evs) if (e.kind === 'timesig' && e.num && e.den) expected = e.num * 4 / e.den;
    let len = 0;
    for (const sp of split) { const seg = sp[m]; if (seg) len = Math.max(len, seg.evs.reduce((a, e) => a + (isMus(e) ? e.beats : 0), 0)); }
    const hasBar = split.some(sp => sp[m] && sp[m].bar);
    if (len < 1e-9 && hasBar) len = expected || 0;
    measures.push({ start, beats: len, expected });
    start += len;
  }
  const lstreams = split.map((sp, i) => {
    const k = all[i].staff, vt = all[i].voice === 2 ? 'v2' : '';
    const out = [];
    let lastX = 0;
    sp.forEach((seg, m) => {
      let t = measures[m].start;
      for (const e of seg.evs) { e.time = t; t += isMus(e) ? e.beats : 0; out.push(e); lastX = e.syms[0].x; }
      const end = measures[m].start + measures[m].beats;
      if (seg.bar && end - t > 1e-9) { // sessiz dolgu: ölçü bu portede kısa ya da boş
        const x = seg.bar.syms[0].x - 0.01;
        out.push({ kind: 'rest', time: t, beats: end - t, syms: [{ id: `pad${k}${vt}.${m}`, type: 'rest', staff: 0, x, pad: true }], staff: 0, pitches: [], pad: true });
      }
      if (seg.bar) { seg.bar.time = end; out.push(seg.bar); lastX = seg.bar.syms[0].x; }
    });
    return out;
  });
  // birleşik sıra yalnız isteyene (buildEvents) hesaplanır: büyük eserde her çağrıda sıralamak pahalı
  let mergedCache = null;
  const mergeAll = () => {
    const byId = new Map(doc.symbols.map(s => [s.id, s]));
    const merged = [];
    lstreams.forEach((evs, i) => {
      const { staff: k, voice } = all[i];
      evs.forEach((e, j) => {
        if (i > 0 && (e.kind === 'bar' || e.kind === 'timesig')) return; // partisyon işareti bir kez
        if (voice === 2 && !isMus(e)) return; // 2. sesin donanım/anahtar olayları 1. seste var
        const m = { ...e, staff: k, syms: e.syms.map(s => byId.get(s.id) || { ...s, staff: k }), _o: i * 1e6 + j };
        if (voice === 2) m.voice = 2;
        merged.push(m);
      });
    });
    const rank = e => (e.kind === 'bar' ? 0 : isMus(e) ? 2 : 1);
    merged.sort((a, b) => a.time - b.time || rank(a) - rank(b) || a._o - b._o);
    for (const e of merged) delete e._o;
    return merged;
  };
  // views / streams: porte başına 1. ses (eski çağıranlar için); lanes / lviews / lstreams: bütün şeritler
  const first = all.map((l, i) => (l.voice === 1 ? i : -1)).filter(i => i >= 0);
  const voice2 = doc.staves.map((_, k) => { const i = all.findIndex(l => l.staff === k && l.voice === 2); return i < 0 ? null : lstreams[i]; });
  return { views: first.map(i => lviews[i]), streams: first.map(i => lstreams[i]), measures, get merged() { return mergedCache || (mergedCache = mergeAll()); }, lanes: all, lviews, lstreams, voice2 };
}
/** Çok partili eserin tekrarları açılmış çalma sırası: her porte ayrı açılır, sonra zamana göre birleşir */
function expandScore(doc) {
  const { lanes, lviews, lstreams } = scoreEvents(doc);
  const byId = new Map(doc.symbols.map(s => [s.id, s]));
  const out = [];
  lstreams.forEach((evs, li) => {
    const { staff: k, voice } = lanes[li];
    expandRepeats(lviews[li], evs).forEach((e, i) => {
      if (li > 0 && (e.kind === 'bar' || e.kind === 'timesig')) return;
      if (voice === 2 && !isMus(e)) return;
      const m = { ...e, staff: k, syms: e.syms.map(s => byId.get(s.id) || { ...s, staff: k }), _o: li * 1e6 + i };
      if (voice === 2) m.voice = 2;
      out.push(m);
    });
  });
  out.sort((a, b) => a.time - b.time || (a.kind === 'bar' ? 0 : 1) - (b.kind === 'bar' ? 0 : 1) || a._o - b._o);
  for (const e of out) delete e._o;
  return out;
}

/** Bir notanın tek başına perdesi (ses geri bildirimi için) */
export function pitchesForNote(doc, noteId) {
  const ev = buildEvents(doc).find(e => e.kind === 'note' && e.syms.some(s => s.id === noteId));
  return ev ? ev.pitches.filter(p => p.symId === noteId) : [];
}

export { ACCS };

// ---------- yazılar: nüans, tempo, ifade ----------
// MuseScore 4 Dinamikler paletinin tamamı (ana palet sırası): kalıcı düzeyler, vurgulu nüanslar, yapı harfleri
export const DYNAMICS = ['pppppp', 'ppppp', 'pppp', 'ppp', 'pp', 'p', 'mp', 'mf', 'f', 'ff', 'fff', 'ffff', 'fffff', 'ffffff',
  'fp', 'pf', 'sf', 'sfz', 'sff', 'sffz', 'sfff', 'sfffz', 'sfp', 'sfpp', 'rfz', 'rf', 'fz', 'm', 'r', 's', 'z', 'n'];
// kalıcı ses gücü (MuseScore hızlarına orantılı; n = niente, sese yakın sessizlik)
const DYN_VEL = { pppppp: 0.14, ppppp: 0.19, pppp: 0.24, ppp: 0.3, pp: 0.4, p: 0.52, mp: 0.66, mf: 0.8, f: 0.92, ff: 1, fff: 1.08,
  ffff: 1.12, fffff: 1.16, ffffff: 1.2, n: 0.06 };
// vurgulu nüanslar: [yalnız altındaki notanın gücü, sonraki notaların gücü (null: önceki düzeye döner)] — MuseScore gibi
const DYN_ACCENT = { fp: [0.92, 0.52], pf: [0.52, 0.92], sf: [1, null], sfz: [1, null], sff: [1.08, null], sffz: [1.08, null],
  sfff: [1.12, null], sfffz: [1.12, null], sfp: [1, 0.66], sfpp: [1, 0.4], rfz: [1, null], rf: [1, null], fz: [1, null] };
/** Nüansın çatal hedefi olarak gücü (vurgulularda vuruş gücü); m, r, s, z yapı harfleri çalmayı etkilemez */
const dynLevel = l => DYN_VEL[l] != null ? DYN_VEL[l] : DYN_ACCENT[l] ? DYN_ACCENT[l][0] : null;
export const TEMPO_WORDS = { 'ağır': 56, 'ağırca': 66, 'orta': 80, 'yürükçe': 100, 'yürük': 120, 'çok yürük': 144 };
const lowerTr = t => t.replace(/I/g, 'ı').replace(/İ/g, 'i').toLowerCase();
/**
 * Yazının anlamı: { kind: 'dyn', level } | { kind: 'tempo', bpm } | { kind: 'rit' } | { kind: 'atempo' } |
 * { kind: 'cresc' } | { kind: 'dim' } | { kind: 'pizz' } | { kind: 'arco' } | { kind: 'words' }
 */
export function textRole(text) {
  const t = String(text || '').trim();
  if (DYNAMICS.includes(t)) return { kind: 'dyn', level: t };
  const m = t.match(/(?:♩|q)?\s*=\s*(\d{2,3})\b/) || t.match(/^(\d{2,3})$/);
  if (m) return { kind: 'tempo', bpm: Math.max(20, Math.min(300, +m[1])) };
  const l = lowerTr(t).replace(/[.\s]+$/, '');
  if (TEMPO_WORDS[l]) return { kind: 'tempo', bpm: TEMPO_WORDS[l] };
  if (/^(rit|ritard|ritardando|rall|rallentando|ağırlaşarak|yavaşlayarak)$/.test(l)) return { kind: 'rit' };
  if (/^a ?tempo$/.test(l)) return { kind: 'atempo' };
  if (/^(cresc|crescendo|kuvvetlenerek)$/.test(l)) return { kind: 'cresc' };
  if (/^(dim|decresc|diminuendo|decrescendo|hafifleyerek)$/.test(l)) return { kind: 'dim' };
  if (/^(pizz|pizzicato)$/.test(l)) return { kind: 'pizz' };
  if (/^arco$/.test(l)) return { kind: 'arco' };
  return { kind: 'words' };
}

/**
 * Çalma için her olaya tempo (çeyrek/dk) ve ses gücü (vel) ekler. Tempo yazısı o noktadan sonrasını değiştirir;
 * rit. tempoyu yavaş yavaş %75'e indirir, a tempo son tempoya döner. Nüans gücü belirler; çatal ve cresc./dim.
 * gücü bir sonraki nüansa (yoksa ±0,2) doğru kaydırır. pizz. sonrasındaki notalar arco'ya kadar parmakla çalınır (ev.pizz).
 */
export function applyExpression(doc, events) {
  const key = s => (s.staff || 0) * 1e6 + s.x;
  const marks = [];
  for (const s of doc.symbols) {
    if (s.type === 'text' && !s.chord) { const r = textRole(s.text); if (r.kind !== 'words') marks.push({ k: key(s), ...r }); }
    else if (s.type === 'hairpin') marks.push({ k: key(s), kind: s.kind === 'dim' ? 'dim' : 'cresc', k2: (s.staff || 0) * 1e6 + (s.endX != null ? s.endX : s.x + 6) });
  }
  marks.sort((a, b) => a.k - b.k);
  const base = doc.tempo || 90;
  let tempo = base, markTempo = base, vel = 0.8, mi = 0, pizz = false;
  let vRamp = null, tRamp = null; // { k0, k1, from, to }
  let accent = null; // vurgulu nüansın yalnız altındaki notaya verdiği güç
  const nextDyn = (from, lo, hi) => marks.find((m, i) => i >= from && m.kind === 'dyn' && m.k >= lo && m.k <= hi);
  const at = (r, k) => r.from + (r.to - r.from) * Math.max(0, Math.min(1, (k - r.k0) / Math.max(1e-6, r.k1 - r.k0)));
  for (const ev of events) {
    const k = key(ev.syms[0]);
    while (mi < marks.length && marks[mi].k <= k + 0.3) {
      const m = marks[mi++];
      if (vRamp) { vel = at(vRamp, m.k); vRamp = null; }
      if (m.kind === 'dyn') {
        if (DYN_VEL[m.level] != null) vel = DYN_VEL[m.level];
        else if (DYN_ACCENT[m.level]) { const [a, after] = DYN_ACCENT[m.level]; accent = a; if (after != null) vel = after; }
      }
      else if (m.kind === 'pizz' || m.kind === 'arco') pizz = m.kind === 'pizz';
      else if (m.kind === 'tempo') { tempo = markTempo = m.bpm; tRamp = null; }
      else if (m.kind === 'atempo') { tempo = markTempo; tRamp = null; }
      else if (m.kind === 'rit') { tRamp = { k0: m.k, k1: m.k + 16, from: tempo, to: tempo * 0.75 }; }
      else if (m.kind === 'cresc' || m.kind === 'dim') {
        const k1 = m.k2 != null ? m.k2 : (nextDyn(mi, m.k, m.k + 1e5) || { k: m.k + 20 }).k;
        const tgt = nextDyn(mi, k1 - 1.5, k1 + 4);
        const to = tgt && dynLevel(tgt.level) != null ? dynLevel(tgt.level) : Math.max(0.3, Math.min(1.08, vel + (m.kind === 'cresc' ? 0.2 : -0.2)));
        vRamp = { k0: m.k, k1, from: vel, to };
      }
    }
    if (tRamp) { tempo = at(tRamp, k); }
    let v = vel;
    if (vRamp) { v = at(vRamp, k); if (k >= vRamp.k1) { vel = vRamp.to; vRamp = null; v = vel; } }
    if (accent != null && ev.kind === 'note') { v = accent; accent = null; }
    ev.tempo = tempo;
    ev.vel = v;
    if (pizz) ev.pizz = true;
  }
  return events;
}

/**
 * Akor sembolleri (text.chord): her biri yazıldığı yerdeki (yoksa sağındaki ilk) nota ya da sus olayına bağlanır (ev.harm).
 * Çalma bir sonraki akor sembolüne kadar o akoru tutar (perform.js).
 */
export function applyHarmony(doc, events) {
  const key = s => (s.staff || 0) * 1e6 + s.x;
  const marks = doc.symbols.filter(s => s.type === 'text' && s.chord).map(s => ({ k: key(s), text: s.text })).sort((a, b) => a.k - b.k);
  if (!marks.length) return events;
  const music = events.filter(ev => ev.kind === 'note' || ev.kind === 'rest');
  for (const m of marks) {
    let best = null;
    for (const ev of music) {
      const k = key(ev.syms[0]);
      if (k >= m.k - 0.6 && (!best || k < best.k)) best = { ev, k };
    }
    if (best) best.ev.harm = m.text;
  }
  return events;
}

// ---------- el yazısı izi (ink) ----------
// Eserde saklanan iz yalnız "El yazısını soluk göster" için çizilir. Kalemin sık noktaları gereksiz yer kaplar:
// şekilden en çok `eps` aralık sapan ara noktalar atılır (Douglas–Peucker), koordinatlar 0,01'e yuvarlanır.
export const INK_EPS = 0.015;
export function simplifyStroke(st, eps = INK_EPS) {
  if (st.length < 3) return st.map(([x, y]) => [Math.round(x * 100) / 100, Math.round(y * 100) / 100]);
  const keep = new Uint8Array(st.length);
  keep[0] = keep[st.length - 1] = 1;
  const stack = [[0, st.length - 1]];
  while (stack.length) {
    const [i0, i1] = stack.pop();
    const [ax, ay] = st[i0], [bx, by] = st[i1];
    const dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy);
    let dmax = -1, idx = -1;
    for (let i = i0 + 1; i < i1; i++) {
      const [px, py] = st[i];
      const d = L > 1e-9 ? Math.abs(dx * (ay - py) - (ax - px) * dy) / L : Math.hypot(px - ax, py - ay);
      if (d > dmax) { dmax = d; idx = i; }
    }
    if (dmax > eps) { keep[idx] = 1; stack.push([i0, idx], [idx, i1]); }
  }
  const out = [];
  for (let i = 0; i < st.length; i++) if (keep[i]) out.push([Math.round(st[i][0] * 100) / 100, Math.round(st[i][1] * 100) / 100]);
  return out;
}
/** Belgedeki bütün izleri sadeleştir (belgeyi değiştirir). Döndürür: atılan nokta sayısı */
export function compactInk(doc) {
  let removed = 0;
  for (const s of doc.symbols || []) if (Array.isArray(s.ink)) {
    s.ink = s.ink.map(st => { const o = simplifyStroke(st); removed += st.length - o.length; return o; });
  }
  return removed;
}
