// MusicXML / MXL içe aktarma (internetsiz). MuseScore vb. programların dosyalarını deftere alır.
// Okunanlar: her portenin ilk sesi; perde ve AEU koma arızaları, donanım, ölçü, anahtar,
// süre/nokta/akor, bağ, legato, üçleme, kiriş, çarpma, süsleme, tekrar, 1./2. son, güfte, tempo.
// Çok bölümlü (ya da çok porteli) dosya çok partili eser olur: her porte ayrı okunur, ölçü ölçü hizalanır.

import { parseCredits, setEnd } from './kunye.js';
import { chordTextFrom } from './chords.js';
import { newDoc, CLEFS, ARTICS, keyPos, isGlobal, isHeaderKeysig, ensureParts, tsTotalW } from './model.js';
import { ACCS, ORN_AUX } from './accidentals.js';
import { setLyric } from './lyrics.js';
import { zonesFor, CLEF_END, dropRedundantStems } from './render.js';
import { toSingleStaff } from './layout.js';
import { respaceSystem } from './spacing.js';
import { INSTRUMENTS } from './instruments.js';

// ---------- küçük XML okuyucu (DOMParser'a gerek yok; Node testlerinde de çalışır) ----------
const ENT = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" };
const decode = s => s.replace(/&(#x[0-9a-fA-F]+|#\d+|\w+);/g, (m, e) =>
  e[0] === '#' ? String.fromCodePoint(e[1] === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)) : (ENT[e] ?? m));

export function parseXML(src) {
  const root = { name: '#root', attrs: {}, children: [], text: '' };
  const stack = [root];
  const re = /<!--[\s\S]*?-->|<!\[CDATA\[([\s\S]*?)\]\]>|<![^>]*>|<\?[\s\S]*?\?>|<\/([\w:.-]+)\s*>|<([\w:.-]+)((?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/g;
  let m;
  while ((m = re.exec(src))) {
    const top = stack[stack.length - 1];
    if (m[1] !== undefined) top.text += m[1];
    else if (m[2]) { if (stack.length > 1) stack.pop(); }
    else if (m[3]) {
      const attrs = {};
      m[4].replace(/([\w:.-]+)\s*=\s*("([^"]*)"|'([^']*)')/g, (_, k, __, a, b) => { attrs[k] = decode(a ?? b); return ''; });
      const el = { name: m[3], attrs, children: [], text: '' };
      top.children.push(el);
      if (!m[5]) stack.push(el);
    } else if (m[6]) top.text += decode(m[6]);
  }
  return root;
}
const kids = (el, name) => el ? el.children.filter(c => c.name === name) : [];
const kid = (el, name) => el ? el.children.find(c => c.name === name) : undefined;
const txt = (el, name) => { const k = kid(el, name); return k ? k.text.trim() : undefined; };
const num = (el, name) => { const t = txt(el, name); return t === undefined ? undefined : parseFloat(t); };

/**
 * <direction> → yazı/çatal öğeleri: { text, place, bold?, italic?, box? } | { wedge: 'cresc'|'dim'|'stop', n, place }.
 * Senyö/coda/D.C./Fin ayrıca okunur (burada atlanır); eserin başındaki tek başına metronom eserin temposudur.
 */
/** <harmony> → akor yazısı (C, Am7, Bb/D…) */
function harmonyText(el) {
  const r = kid(el, 'root'), k = kid(el, 'kind'), b = kid(el, 'bass');
  const h = {
    step: r ? txt(r, 'root-step') : null, alter: r ? num(r, 'root-alter') || 0 : 0,
    kind: k ? k.text.trim() : 'major', kindText: k && k.attrs.text != null ? k.attrs.text : null,
    bassStep: b ? txt(b, 'bass-step') : null, bassAlter: b ? num(b, 'bass-alter') || 0 : 0,
    degrees: kids(el, 'degree').map(d => ({ value: num(d, 'degree-value'), alter: num(d, 'degree-alter') || 0, type: txt(d, 'degree-type') })),
  };
  return chordTextFrom(h);
}

// usûl toplamı yazısı ("(120/4)"): Nota Defteri'nin dışa aktardığı Zencir ölçüsü
const TOTAL_RE = /^\(\s*(\d{1,3})\s*\/\s*(\d{1,2})\s*\)$/;
const lowerWord = t => t.toLowerCase().replace(/[.\s]+$/, '');
function directionItems(el, atStart) {
  const out = [];
  const place = el.attrs.placement === 'below' ? 'below' : el.attrs.placement === 'above' ? 'above' : null;
  let words = [], metro = null, wAttrs = {};
  for (const dt of kids(el, 'direction-type')) {
    for (const w of kids(dt, 'words')) {
      const t = (w.text || '').trim();
      if (!t || /^(d\.?\s*c\.?|da\s*capo|fine|fin|son)\.?$/i.test(t) || /^(d\.?\s*c\.?|da\s*capo)/i.test(t)) continue;
      if (TOTAL_RE.test(t)) continue; // usûl toplamı: ölçü işaretine eklenir
      words.push(t);
      if (w.attrs['font-weight'] === 'bold') wAttrs.bold = true;
      if (w.attrs['font-style'] === 'italic') wAttrs.italic = true;
      if (w.attrs.enclosure && w.attrs.enclosure !== 'none') wAttrs.box = true;
    }
    const mt = kid(dt, 'metronome');
    if (mt && num(mt, 'per-minute')) metro = Math.round(num(mt, 'per-minute'));
    const dy = kid(dt, 'dynamics');
    if (dy) for (const c of dy.children) {
      const t = c.name === 'other-dynamics' ? (c.text || '').trim() : c.name;
      if (t) out.push({ text: t, place: place || 'below' });
    }
    for (const r of kids(dt, 'rehearsal')) { const t = (r.text || '').trim(); if (t) out.push({ text: t, place: 'above', box: true, bold: true, reh: true }); }
    const os = kid(dt, 'octave-shift');
    if (os) { // yazılı notalar tizde (down) ya da peste (up) gösterilir
      const ty = os.attrs.type, size = parseInt(os.attrs.size, 10) || 8;
      out.push({ oct: ty === 'stop' ? 'stop' : (ty === 'down' ? 1 : -1) * (size >= 15 ? 2 : 1), n: os.attrs.number || '1' });
    }
    const pd = kid(dt, 'pedal');
    if (pd) out.push({ pedal: pd.attrs.type });
    const ds = kid(dt, 'dashes');
    if (ds) { // cresc./dim. çizgisi: sözcük + kesik çizgi (MuseScore böyle yazar); bitişi çatal bitişi gibi
      const ty = ds.attrs.type, w = words.length ? lowerWord(words[words.length - 1]) : '';
      if (ty === 'stop') out.push({ wedge: 'stop', n: 'd' + (ds.attrs.number || '1'), place: place || 'below' });
      else if (ty === 'start' && /^(cresc|crescendo|dim|decresc|diminuendo|decrescendo)$/.test(w)) {
        words.pop();
        out.push({ wedge: /^cresc/.test(w) ? 'cresc' : 'dim', line: true, n: 'd' + (ds.attrs.number || '1'), place: place || 'below' });
      }
    }
    const wg = kid(dt, 'wedge');
    if (wg) {
      const ty = wg.attrs.type;
      out.push({ wedge: ty === 'crescendo' ? 'cresc' : ty === 'diminuendo' ? 'dim' : 'stop', n: wg.attrs.number || '1', place: place || 'below' });
    }
  }
  if (metro && !(atStart && !words.length)) words.push(`♩ = ${metro}`);
  if (words.length) out.push({ text: words.join(' '), place: place || 'above', ...wAttrs });
  // Nota Defteri'nde elle yukarı/aşağı taşınmış işaret: ilk direction-type öğesinde relative-y (onda biri aralık, yukarı +)
  const d0 = kids(el, 'direction-type')[0], ry = d0 && d0.children[0] && parseFloat(d0.children[0].attrs['relative-y']);
  if (ry) for (const o of out) if (o.wedge !== 'stop' && o.oct !== 'stop' && o.pedal !== 'stop') o.dy = Math.round(-ry) / 10;
  return out;
}
/** Notaya bağlı işaretin relative-x/relative-y kayması → [dx, dy] (porte aralığı) ya da null */
function relOff(m) {
  const rx = parseFloat(m.attrs['relative-x']) || 0, ry = parseFloat(m.attrs['relative-y']) || 0;
  return rx || ry ? [Math.round(rx) / 10, Math.round(-ry) / 10] : null;
}

// ---------- MXL (sıkıştırılmış MusicXML = zip) ----------
async function inflateRaw(bytes) {
  const ds = new DecompressionStream('deflate-raw');
  const out = new Response(new Blob([bytes]).stream().pipeThrough(ds));
  return new Uint8Array(await out.arrayBuffer());
}
/** ZIP içindeki dosyalar: { names, read(name) → metin } */
export function unzipEntries(buf) {
  const u8 = new Uint8Array(buf), dv = new DataView(buf);
  let eocd = -1;
  for (let i = u8.length - 22; i >= 0; i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('zip değil');
  const count = dv.getUint16(eocd + 10, true);
  let p = dv.getUint32(eocd + 16, true);
  const files = {};
  const dec = new TextDecoder();
  for (let k = 0; k < count; k++) {
    const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true);
    const nlen = dv.getUint16(p + 28, true), elen = dv.getUint16(p + 30, true), clen = dv.getUint16(p + 32, true);
    const local = dv.getUint32(p + 42, true);
    const name = dec.decode(u8.subarray(p + 46, p + 46 + nlen));
    const lnlen = dv.getUint16(local + 26, true), lelen = dv.getUint16(local + 28, true);
    files[name] = { method, data: u8.subarray(local + 30 + lnlen + lelen, local + 30 + lnlen + lelen + csize) };
    p += 46 + nlen + elen + clen;
  }
  return {
    names: Object.keys(files),
    read: async name => { const f = files[name]; return dec.decode(f.method === 0 ? f.data : await inflateRaw(f.data)); },
  };
}

export async function unzipMxl(buf) {
  const u8 = new Uint8Array(buf), dv = new DataView(buf);
  let eocd = -1;
  for (let i = u8.length - 22; i >= 0; i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('zip değil');
  const count = dv.getUint16(eocd + 10, true);
  let p = dv.getUint32(eocd + 16, true);
  const files = {};
  const dec = new TextDecoder();
  for (let k = 0; k < count; k++) {
    const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true);
    const nlen = dv.getUint16(p + 28, true), elen = dv.getUint16(p + 30, true), clen = dv.getUint16(p + 32, true);
    const local = dv.getUint32(p + 42, true);
    const name = dec.decode(u8.subarray(p + 46, p + 46 + nlen));
    const lnlen = dv.getUint16(local + 26, true), lelen = dv.getUint16(local + 28, true);
    const data = u8.subarray(local + 30 + lnlen + lelen, local + 30 + lnlen + lelen + csize);
    files[name] = { method, data };
    p += 46 + nlen + elen + clen;
  }
  const read = async f => dec.decode(f.method === 0 ? f.data : await inflateRaw(f.data));
  let rootName = null;
  if (files['META-INF/container.xml']) {
    const c = parseXML(await read(files['META-INF/container.xml']));
    const find = el => el.name === 'rootfile' ? el : el.children.map(find).find(Boolean);
    const rf = find(c);
    if (rf) rootName = rf.attrs['full-path'];
  }
  if (!rootName || !files[rootName]) rootName = Object.keys(files).find(n => !n.startsWith('META-INF') && /\.(xml|musicxml)$/i.test(n));
  if (!rootName) throw new Error('MusicXML bulunamadı');
  return read(files[rootName]);
}

// ---------- eşlemeler ----------
const STEPS = { C: 0, D: 1, E: 2, F: 3, G: 4, A: 5, B: 6 };
const TYPES = { whole: 'w', half: 'h', quarter: 'q', eighth: '8', '16th': '16', '32nd': '32', breve: 'w', '64th': '32' };
const SMUFL = Object.fromEntries(Object.entries(ACCS).map(([k, v]) => [v.smufl, k]));
const ARTIC_XML = { staccato: ['staccato'], staccatissimo: ['staccato'], spiccato: ['staccato'], tenuto: ['tenuto'], accent: ['accent'], 'strong-accent': ['accent'], 'detached-legato': ['staccato', 'tenuto'], 'breath-mark': ['breath'] };
const HEAD_IN = { x: 'x', cross: 'x', diamond: 'diamond', triangle: 'triangle', 'inverted triangle': 'triangle', slash: 'slash' };
const ORN = { 'trill-mark': 'trill', 'inverted-mordent': 'mordent', mordent: 'mordentLower', turn: 'turn' };
const SHARP_P = { 3: 8, 0: 5, 4: 9, 1: 6, 5: 3, 2: 7, 6: 4 }; // harf → sol anahtarında diyez konumu
const FLAT_P = { 6: 4, 2: 7, 5: 3, 1: 6, 4: 2, 0: 5, 3: 1 };
const SHARP_ORDER = [3, 0, 4, 1, 5, 2, 6], FLAT_ORDER = [6, 2, 5, 1, 4, 0, 3];
const FLATS = new Set(['flat', 'b1', 'b4', 'b8']);

/** <alter> değerinden arıza kodu (AEU sent tablosuna en yakın) */
function accFromAlter(alter, system) {
  if (!alter) return 'natural';
  // yalnız sayı varsa: tam yarım ton → düz ♯/♭; yarım yarım ton (±0,5) → koma (Stein çeyrek ton işareti)
  if (Math.abs(Math.abs(alter) - 1) < 0.01) return alter > 0 ? 'sharp' : 'flat';
  if (Math.abs(Math.abs(alter) - 0.5) < 0.01) return alter > 0 ? 'd1' : 'b1';
  let best = null, bd = Infinity;
  for (const [k, v] of Object.entries(ACCS)) { const d = Math.abs(v.cents / 100 - alter); if (d < bd) { bd = d; best = k; } }
  return best;
}
// MusicXML'in standart arıza adları (MuseScore, Finale, Sibelius bunları yazar).
// "slash-…" adları MusicXML belirtiminde Türk mûsikîsi (AEU) içindir; "quarter-…" Stein çeyrek ton işaretleri
// Türk notalarında koma arızası olarak kullanılır. Numaralı adlar (flat-1 …) THM koma sayılarıdır.
const MXL_ACC = {
  natural: 'natural', sharp: 'sharp', flat: 'flat',
  'double-sharp': 'sharp', 'sharp-sharp': 'sharp', 'flat-flat': 'flat', 'double-flat': 'flat',
  'natural-sharp': 'sharp', 'natural-flat': 'flat',
  'quarter-flat': 'b1', 'quarter-sharp': 'd1',
  'slash-flat': 'b4', 'double-slash-flat': 'b8',
  'slash-quarter-sharp': 'd5', 'slash-sharp': 'd8',
  'three-quarters-flat': 'flat', 'three-quarters-sharp': 'sharp',
  'flat-1': 'b1', 'flat-2': 'b1', 'flat-3': 'b4', 'flat-4': 'b4', 'flat-5': 'flat',
  'sharp-1': 'd1', 'sharp-2': 'd1', 'sharp-3': 'sharp', 'sharp-4': 'sharp', 'sharp-5': 'd5',
  'flat-down': 'b1', 'sharp-up': 'd1', koron: 'b1', sori: 'd1',
};
function accFromElement(el, alter, system) {
  if (!el) return null;
  // öncelik: SMuFL adı > standart MusicXML adı > sayısal değer
  const sm = el.attrs.smufl;
  if (sm && SMUFL[sm]) return SMUFL[sm];
  const t = el.text.trim();
  if (MXL_ACC[t]) return MXL_ACC[t];
  return accFromAlter(alter || 0, system);
}

/** Donanım (<key>) → arıza listesi [{letter, acc}] */
function keyAccs(keyEl, system) {
  if (!keyEl) return [];
  const fifths = num(keyEl, 'fifths');
  if (fifths !== undefined) {
    const n = Math.abs(fifths);
    return (fifths > 0 ? SHARP_ORDER : FLAT_ORDER).slice(0, n).map(l => ({ letter: l, acc: fifths > 0 ? 'sharp' : 'flat' }));
  }
  const out = [];
  const ch = keyEl.children;
  for (let i = 0; i < ch.length; i++) {
    if (ch[i].name !== 'key-step') continue;
    const letter = STEPS[ch[i].text.trim()];
    const altEl = ch[i + 1] && ch[i + 1].name === 'key-alter' ? ch[i + 1] : null;
    const accEl = ch[i + 2] && ch[i + 2].name === 'key-accidental' ? ch[i + 2] : null;
    const alter = altEl ? parseFloat(altEl.text) : 0;
    out.push({ letter, acc: accFromElement(accEl, alter, system) || accFromAlter(alter, system) });
  }
  return out;
}
function keyToSymbolAccs(list, clef) {
  return list.map(({ letter, acc }) => ({ p: keyPos(letter, acc, clef, FLATS.has(acc)), acc }));
}
/** <clef> → anahtar (sol, fa, alto, tenor; oktav işaretli sol/fa anahtarı da sol/fa) */
function clefOf(c) {
  const sign = txt(c, 'sign'), line = num(c, 'line');
  if (sign === 'percussion') return 'perc';
  if (sign === 'F') return 'bass';
  if (sign === 'C') return line === 4 ? 'tenor' : 'alto';
  return 'treble';
}

// ---------- yatay yerleşim ----------
const BEATS = { w: 4, h: 2, q: 1, '8': 0.5, '16': 0.25, '32': 0.125 };
const lyricText = l => kids(l, 'text').map(t => t.text).join('');
/** Notanın en uzun hecesinin harf sayısı (bütün kıtalar) */
const longestLyric = el => Math.max(0, ...kids(el, 'lyric').map(l => [...lyricText(l)].length));
/** <lyric number="…"> → kıta numarası: sayıysa kendisi, yoksa 1; sayı olmayan adlar görülme sırasıyla numaralanır */
function verseNo(l, names) {
  const n = (l.attrs.number || '1').trim();
  if (/^\d+$/.test(n)) return Math.max(1, +n);
  if (!names.has(n)) names.set(n, 100 + names.size);
  return names.get(n);
}
/** Bir notanın kapladığı genişlik: süreye göre (√), hece uzunluğu, arıza ve çarpma payı */
function noteAdvance(el) {
  const dur = TYPES[txt(el, 'type')] || 'q';
  const beats = BEATS[dur] * (kids(el, 'dot').length ? 1.5 : 1);
  const lc = longestLyric(el);
  return Math.max(2.2 + 1.7 * Math.sqrt(beats), lc ? lc * 0.75 + 0.9 : 0) + (kid(el, 'accidental') ? 1.3 : 0);
}
function measureWidth(meas, voice) {
  let w = 0;
  for (const el of kids(meas, 'note')) {
    if (kid(el, 'chord') || kid(el, 'cue')) continue;
    if (voice !== null && (txt(el, 'voice') || '1') !== voice) continue;
    if (txt(el, 'staff') && txt(el, 'staff') !== '1') continue;
    w += kid(el, 'grace') ? 1.35 : noteAdvance(el);
  }
  return w;
}

// ---------- içe aktarma ----------
/**
 * @param {string} xmlText MusicXML metni
 * @param {number} lineWidth satır genişliği (porte aralığı)
 * @returns {{ doc, warnings: string[] }}
 */
export function importMusicXML(xmlText, lineWidth = 60, opts = {}) {
  const root = parseXML(xmlText);
  const score = kid(root, 'score-partwise');
  if (!score) throw new Error(kid(root, 'score-timewise') ? 'score-timewise biçimi desteklenmiyor' : 'MusicXML değil');
  const warnings = [];
  const parts = kids(score, 'part');
  if (!parts.length) throw new Error('bölüm yok');
  if (!opts.unit && (parts.length > 1 || stavesOf(parts[0]) > 1)) return importScore(score, xmlText, lineWidth);
  const part = parts[0];
  const doc = newDoc();
  doc.staves = [];
  doc.title = txt(kid(score, 'work'), 'work-title') || txt(score, 'movement-title') || 'İçe aktarılan eser';
  // künye: sayfa başı yazıları (credit) ve identification/creator
  {
    const k = {};
    const words = c => kids(c, 'credit-words').map(w => w.text).join('\n');
    for (const c of kids(score, 'credit')) {
      const type = (txt(c, 'credit-type') || '').toLowerCase(), w = words(c);
      if (type === 'title') { if (!kid(score, 'work')) doc.title = w.trim() || doc.title; }
      else if (type === 'subtitle') k.subtitle = k.subtitle || w.trim().replace(/^\((.*)\)$/, '$1');
      else if (type === 'composer') parseCredits(w, 'composer', k);
      else if (type === 'lyricist' || type === 'poet') parseCredits(w, 'lyricist', k);
      else if (type === 'usul') parseCredits(w, 'usul', k);
      else parseCredits(w, null, k); // türü belirsiz yazı: yalnız önekiyle (Usûl:, Beste:, Güfte:)
    }
    for (const c of kids(kid(score, 'identification'), 'creator')) {
      const t = (c.attrs.type || '').toLowerCase();
      if (t === 'composer') k.composer = k.composer || c.text.trim();
      if (t === 'lyricist' || t === 'poet') k.lyricist = k.lyricist || c.text.trim();
    }
    for (const f of ['subtitle', 'usul', 'composer', 'lyricist']) if (k[f]) doc[f] = k[f];
    // eser sonu: telif (rights) ile Nota Defteri'nin güfte/açıklama alanları
    const ident = kid(score, 'identification');
    const rights = kids(ident, 'rights').map(r => r.text.trim()).filter(Boolean).join(' ');
    const misc = {};
    for (const f of kids(kid(ident, 'miscellaneous'), 'miscellaneous-field')) misc[f.attrs.name] = f.text;
    setEnd(doc, { copyright: rights, endLyrics: misc.guefte, endNote: misc.aciklama });
  }

  // yazım sistemi: mikrotonal alter ya da AEU SMuFL arızası varsa AEU
  const system = opts.system || (isAeuXml(xmlText) ? 'aeu' : 'west');
  doc.system = system;

  let id = 1;
  const nid = () => 's' + (id++);
  let clef = 'treble', keyList = [], divisions = 1, time = null, staffLines = 5;
  let line = -1, cursor = 0;
  let voice = null, hasStaff2 = false, multiVoice = false;
  const notesSeq = [];      // asıl notalar (okuma sırasıyla)
  let lastNote = null, pendingGraces = [];
  const slurOpen = {};      // numara → nota kimliği
  const wedgeOpen = {};     // numara → açık çatal
  const octOpen = {};       // numara → açık 8va/8vb/15ma
  let pedalOpen = null;
  let tupletId = null, tupletCount = 0;
  const beamOpen = {};      // kiriş numarası 1 için grup kimliği
  let curBeam = null;
  const lyricCarry = {};    // kıta → önceki hece kelime içinde ya da uzatmalı → sözsüz notalar devam (cont)
  const verseNames = new Map();
  let pendingRepStart = false, pendingVolta = null, voltaOpen = null;
  let mrepActive = false;    // ölçü tekrarı süren ölçüler: notaları alınmaz, tekrar işareti konur

  const startLine = (withKey) => {
    line++;
    doc.staves.push(staffLines !== 5 ? { clef, lines: staffLines } : { clef });
    if (withKey && keyList.length) doc.symbols.push({ id: nid(), type: 'keysig', staff: line, x: CLEF_END + 0.4, accs: keyToSymbolAccs(keyList, clef) });
    cursor = zonesFor(doc, line).musicStart + 1.0;
  };
  const place = sym => { doc.symbols.push(sym); return sym; };

  const measures = kids(part, 'measure');
  let prevBar = null; // önceki ölçünün çizgisi (elle düzen kırılması ona yazılır)
  measures.forEach((meas, mi) => {
    // düzen kırılması: <print new-system/new-page> → önceki ölçüden sonra satır/sayfa sonu
    for (const pr of kids(meas, 'print')) {
      if (!prevBar) break;
      if (pr.attrs['new-page'] === 'yes') prevBar.brk = 'page';
      else if (pr.attrs['new-system'] === 'yes' && prevBar.brk !== 'page') prevBar.brk = 'line';
      else if (pr.attrs['new-system'] === 'no' && !prevBar.brk) prevBar.brk = 'keep';
    }
    // ölçü başı: anahtar/donanım değişikliği yeni satır ister
    let needLine = line < 0;
    let keyChanged = false, newTime = null;
    for (const at of kids(meas, 'attributes')) {
      if (num(at, 'divisions')) divisions = num(at, 'divisions');
      const k = kid(at, 'key');
      if (k) { const kl = keyAccs(k, system); if (JSON.stringify(kl) !== JSON.stringify(keyList)) { keyList = kl; keyChanged = true; } }
      const t = kid(at, 'time');
      if (t && num(t, 'beats')) newTime = [num(t, 'beats'), num(t, 'beat-type')];
      for (const c of kids(at, 'clef')) {
        if (c.attrs.number && c.attrs.number !== '1') continue;
        const nc = clefOf(c);
        if (nc !== clef) { clef = nc; if (line >= 0) needLine = true; }
      }
      if (num(at, 'staves') > 1) hasStaff2 = true;
      for (const sd of kids(at, 'staff-details')) if ((sd.attrs.number || '1') === '1' && num(sd, 'staff-lines')) staffLines = num(sd, 'staff-lines');
      for (const ms of kids(at, 'measure-style')) for (const r of kids(ms, 'measure-repeat')) mrepActive = r.attrs.type === 'start';
    }
    if (keyChanged && line >= 0) needLine = true;
    // ölçü genişliği (notaları yerleştirirken kullanılan hesapla aynı): sığmıyorsa yeni satır
    const est = measureWidth(meas, voice) + 1.0;
    const lineStart = line >= 0 ? zonesFor(doc, line).musicStart + 1.0 : 0;
    if (!needLine && line >= 0 && cursor > lineStart + 0.1 && cursor + est > lineWidth) needLine = true;
    if (needLine) startLine(line < 0 || keyChanged); // donanım yalnız ilk satırda ve değiştiği yerde; diğer satırlar üstten alır
    if (newTime) {
      let total = null;
      for (const el of kids(meas, 'direction')) for (const dt of kids(el, 'direction-type')) for (const w of kids(dt, 'words')) {
        const m = (w.text || '').trim().match(TOTAL_RE);
        if (m) total = { num: +m[1], den: +m[2] };
      }
      const tot = total ? { total } : {};
      if (line === 0 && !doc.symbols.some(s => s.type === 'timesig')) place({ id: nid(), type: 'timesig', staff: 0, x: 1, num: newTime[0], den: newTime[1], ...tot });
      else if (!time || newTime[0] !== time[0] || newTime[1] !== time[1] || total) { place({ id: nid(), type: 'timesig', staff: line, x: cursor + 0.2 + (total ? tsTotalW(tot) / 2 : 0), num: newTime[0], den: newTime[1], ...tot }); cursor += 2.6 + (total ? tsTotalW(tot) : 0); }
      time = newTime;
    }

    // sol ölçü çizgisi: tekrar başı, son başlangıcı
    for (const bl of kids(meas, 'barline')) {
      if ((bl.attrs.location || 'right') !== 'left') continue;
      const rep = kid(bl, 'repeat');
      if (rep && rep.attrs.direction === 'forward') {
        const prevBar = doc.symbols.filter(s => s.type === 'bar' && s.staff === line).pop();
        if (prevBar && !doc.symbols.some(s => s.staff === line && (s.type === 'note' || s.type === 'rest') && s.x > prevBar.x)) prevBar.kind = prevBar.kind === 'repEnd' ? 'repBoth' : 'repStart';
        else { place({ id: nid(), type: 'bar', staff: line, x: cursor - 0.4, kind: 'repStart' }); cursor += 1.0; }
      }
      const end = kid(bl, 'ending');
      if (end && end.attrs.type === 'start') {
        voltaOpen = place({ id: nid(), type: 'volta', staff: line, x: cursor - 0.6, endX: null, n: parseInt(end.attrs.number, 10) || 1 });
      }
    }

    // dönüş işaretleri (senyö, coda, D.C., Fin/Son): ölçü başında mı sonunda mı
    const mStart = cursor, navHere = [];
    {
      let seenNote = false;
      for (const el of meas.children) {
        if (el.name === 'note') { seenNote = true; continue; }
        if (el.name !== 'direction') continue;
        const snd = kid(el, 'sound'), sa = snd ? snd.attrs : {};
        const n0 = navHere.length;
        for (const dt of kids(el, 'direction-type')) {
          const atPos = seenNote ? 'end' : 'start';
          if (kid(dt, 'segno')) navHere.push({ kind: 'segno', at: sa.dalsegno ? 'end' : sa.segno ? 'start' : atPos });
          else if (kid(dt, 'coda')) navHere.push({ kind: 'coda', at: sa.tocoda ? 'end' : sa.coda ? 'start' : atPos });
          else if (kid(dt, 'words')) {
            const w = (kid(dt, 'words').text || '').trim();
            if (/^(d\.?\s*c\.?|da\s*capo)/i.test(w) || sa.dacapo) navHere.push({ kind: 'dc', at: 'end' });
            else if (/^(fine|fin|son)\.?$/i.test(w) || sa.fine) navHere.push({ kind: 'fine', at: 'end', text: /^son/i.test(w) ? 'Son' : /^fin/i.test(w) ? 'Fin' : 'Son' });
          }
        }
        // Nota Defteri'nde elle yukarı/aşağı taşınmış dönüş işareti
        const d0 = kids(el, 'direction-type')[0], ry = d0 && d0.children[0] && parseFloat(d0.children[0].attrs['relative-y']);
        if (ry) for (const n of navHere.slice(n0)) n.dy = Math.round(-ry) / 10;
      }
    }
    for (const n of navHere.filter(n => n.at === 'start')) place({ id: nid(), type: 'nav', staff: line, x: mStart + 0.3, kind: n.kind, ...(n.dy ? { dy: n.dy } : {}) });

    // yazılar, nüanslar, çatallar: <direction> sıradaki notanın yerine konur
    let pendingDirs = [], seenNoteM = false;
    const flushDirs = x => {
      for (const d of pendingDirs) {
        if (d.wedge === 'stop') { const h = wedgeOpen[d.n]; if (h) { h.endX = h.staff === line ? Math.max(h.x + 1, x) : h.x + 6; delete wedgeOpen[d.n]; } continue; }
        const dyOf = d.dy ? { dy: d.dy } : {};
        if (d.wedge) { wedgeOpen[d.n] = place({ id: nid(), type: 'hairpin', staff: line, x, endX: x + 6, kind: d.wedge, place: d.place, ...(d.line ? { line: true } : {}), ...dyOf }); continue; }
        // 8va ve pedal bitişi son notanın ardından gelir: bitiş, sonraki notanın biraz solu
        const close = o => { if (o) o.endX = o.staff === line ? Math.max(o.x + 1, x - 1) : o.x + 6; };
        if (d.oct === 'stop') { close(octOpen[d.n]); delete octOpen[d.n]; continue; }
        if (d.oct) { octOpen[d.n] = place({ id: nid(), type: 'ottava', staff: line, x, endX: x + 6, shift: d.oct, ...dyOf }); continue; }
        if (d.pedal) {
          if (d.pedal === 'stop' || d.pedal === 'change') { close(pedalOpen); pedalOpen = null; }
          if (d.pedal === 'start' || d.pedal === 'change') pedalOpen = place({ id: nid(), type: 'pedal', staff: line, x, endX: x + 6, ...dyOf });
          continue;
        }
        place({ id: nid(), type: 'text', staff: line, x, ...d });
      }
      pendingDirs = [];
    };
    // notalar
    for (const el of meas.children) {
      if (el.name === 'harmony') { // akor sembolü: sıradaki notanın üstüne
        const t = harmonyText(el);
        if (t && (!txt(el, 'staff') || txt(el, 'staff') === '1')) pendingDirs.push({ text: t, place: 'above', chord: true });
        continue;
      }
      if (el.name === 'direction') {
        const ds = directionItems(el, mi === 0 && !seenNoteM);
        pendingDirs.push(...ds);
        continue;
      }
      if (el.name !== 'note') continue;
      if (mrepActive) continue;
      seenNoteM = true;
      if (kid(el, 'cue')) continue;
      const v = txt(el, 'voice') || '1';
      if (voice === null) voice = v;
      if (v !== voice) { multiVoice = true; continue; }
      if (txt(el, 'staff') && txt(el, 'staff') !== '1') continue;
      const isChord = !!kid(el, 'chord'), isGrace = !!kid(el, 'grace'), isRest = !!kid(el, 'rest');
      const pitch = kid(el, 'pitch'), unp = kid(el, 'unpitched');
      let p = null, acc = null;
      if (unp) { // perdesiz vurmalı: porte yeri; tek çizgili portede hep çizginin üstünde
        const st = txt(unp, 'display-step'), oc = num(unp, 'display-octave');
        p = staffLines === 1 || !st || oc == null ? 4 : oc * 7 + STEPS[st] - CLEFS[clef].base;
      } else if (pitch) {
        const d = parseInt(txt(pitch, 'octave'), 10) * 7 + STEPS[txt(pitch, 'step')];
        p = d - CLEFS[clef].base;
        const alter = num(pitch, 'alter');
        const accEl = kid(el, 'accidental');
        // hatırlatma (parantezli) arızası yazılı arıza sayılmaz: uygulama kendisi gösterir
        acc = accEl && (accEl.attrs.cautionary === 'yes' || accEl.attrs.parentheses === 'yes') ? null : accFromElement(accEl, alter, system);
      }
      if (isGrace) { if (p !== null) pendingGraces.push({ p, acc }); continue; }
      let dur = TYPES[txt(el, 'type')];
      const dots = kids(el, 'dot').length;
      if (!dur) {
        const q = (num(el, 'duration') || divisions) / divisions; // dörtlük cinsinden
        dur = q >= 3 ? 'w' : q >= 1.5 ? 'h' : q >= 0.75 ? 'q' : q >= 0.375 ? '8' : q >= 0.19 ? '16' : '32';
      }
      if (isChord && lastNote && p !== null) {
        if (kid(el, 'notations') && kid(kid(el, 'notations'), 'arpeggiate')) lastNote.arp = true;
        if (!lastNote.heads.some(h => h.p === p)) lastNote.heads.push({ p, acc });
        continue;
      }
      // yatay yer: süreye göre (√), arıza ve çarpma için ek
      const beats = { w: 4, h: 2, q: 1, '8': 0.5, '16': 0.25, '32': 0.125 }[dur] * (dots ? 1.5 : 1);
      const lc = longestLyric(el);
      const pre = (acc ? 1.3 : 0) + pendingGraces.length * 1.35;
      cursor += pre;
      const x = cursor;
      if (pendingDirs.length && !isChord) flushDirs(x);
      const adv = Math.max(2.2 + 1.7 * Math.sqrt(beats), lc ? lc * 0.75 + 0.9 : 0);
      cursor += adv;

      let sym;
      if (isRest || p === null) {
        sym = place({ id: nid(), type: 'rest', staff: line, x, dur, dots });
        // bütün ölçülük sus: measure="yes" ya da (Sibelius) süresi dörtlük sayısından farklı tam sus (3/4'te 3 vuruş).
        // Süresi ölçü işaretinden alınır; yoksa 3/4'te 4 vuruş sayılıp ölçü taşıyordu (otomatik çizgiler birikiyordu)
        const restEl = kid(el, 'rest');
        const q = num(el, 'duration') / divisions;
        if (isRest && !kid(el, 'time-modification') && (restEl.attrs.measure === 'yes' || (dur === 'w' && !dots && q > 0 && Math.abs(q - 4) > 1e-6))) { sym.dur = 'w'; sym.dots = 0; sym.measure = true; }
        lastNote = null;
      } else {
        sym = place({ id: nid(), type: 'note', staff: line, x, heads: [{ p, acc }], dur, dots });
        if (pendingGraces.length) { sym.graces = pendingGraces; pendingGraces = []; }
        lastNote = sym;
        notesSeq.push(sym);
        if (kids(el, 'tie').some(t => t.attrs.type === 'start')) sym.tie = true;
        const stemTxt = txt(el, 'stem');
        if (stemTxt === 'up' || stemTxt === 'down') sym.stem = stemTxt; // sonunda kendiliğinden yönle aynıysa silinir
        const headTxt = (txt(el, 'notehead') || '').trim();
        if (HEAD_IN[headTxt]) sym.head = HEAD_IN[headTxt];
        const nota = kid(el, 'notations');
        if (nota) {
          for (const tie of kids(nota, 'tied')) if (tie.attrs.type === 'start') sym.tie = true;
          for (const sl of kids(nota, 'slur')) {
            const k = sl.attrs.number || '1';
            if (sl.attrs.type === 'start') slurOpen[k] = sym;
            else if (sl.attrs.type === 'stop' && slurOpen[k]) {
              if (slurOpen[k].staff === sym.staff) place({ id: nid(), type: 'slur', staff: sym.staff, x: slurOpen[k].x, from: slurOpen[k].id, to: sym.id });
              delete slurOpen[k];
            }
          }
          if (kid(nota, 'arpeggiate')) sym.arp = true;
          if (kids(nota, 'glissando').some(g => g.attrs.type === 'start')) sym.gliss = 'gliss';
          else if (kids(nota, 'slide').some(g => g.attrs.type === 'start')) sym.gliss = 'port';
          const orn = kid(nota, 'ornaments');
          if (orn) for (const o of orn.children) if (ORN[o.name]) sym.orn = ORN[o.name];
          // süsleme arızası: placement="above" üst, "below" alt yardımcı ses (yerleşim yoksa süslemenin tek yardımcısı)
          if (orn && sym.orn) {
            const oa = {};
            for (const m of kids(orn, 'accidental-mark')) {
              const a = (m.attrs.smufl && SMUFL[m.attrs.smufl]) || MXL_ACC[m.text.trim()] || null;
              if (!a) continue;
              const pl = m.attrs.placement, aux = ORN_AUX[sym.orn];
              const slot = aux.length === 1 ? aux[0] : pl === 'below' ? 'down' : 'up';
              oa[slot] = a;
            }
            if (Object.keys(oa).length) sym.ornAcc = oa;
          }
          // artikülasyon: staccatissimo staccato, strong-accent aksan, detached-legato (portato) staccato + tenuto sayılır
          const art = kid(nota, 'articulations'), got = new Set(sym.artic || []);
          if (art) for (const a of art.children) for (const k of ARTIC_XML[a.name] || []) got.add(k);
          if (kid(nota, 'fermata')) got.add('fermata');
          const tech = kid(nota, 'technical');
          if (tech) { if (kid(tech, 'down-bow')) got.add('downbow'); if (kid(tech, 'up-bow')) got.add('upbow'); }
          const trm = orn && kids(orn, 'tremolo').find(t => !t.attrs.type || t.attrs.type === 'single');
          if (trm) got.add('trem' + Math.max(1, Math.min(3, parseInt(trm.text, 10) || 3)));
          if (got.size) sym.artic = ARTICS.filter(k => got.has(k));
          // elle kaydırılmış işaretler (Nota Defteri'nin yazdığı relative-x/y)
          const offs = {}, setOff = (k, m) => { const o = m && relOff(m); if (o && got.has(k)) offs[k] = o; };
          if (art) for (const a of art.children) { const k = (ARTIC_XML[a.name] || [])[0]; if (k) setOff(k, a); }
          setOff('fermata', kid(nota, 'fermata'));
          if (tech) { setOff('downbow', kid(tech, 'down-bow')); setOff('upbow', kid(tech, 'up-bow')); }
          if (trm) setOff('trem' + Math.max(1, Math.min(3, parseInt(trm.text, 10) || 3)), trm);
          if (sym.orn && orn) { const om = orn.children.find(c => ORN[c.name]); const o = om && relOff(om); if (o) offs.orn = o; }
          if (Object.keys(offs).length) sym.markOff = offs;
          for (const t of kids(nota, 'tuplet')) if (t.attrs.type === 'start') { tupletId = 't' + id++; tupletCount = 0; }
        }
        // kiriş
        const b1 = kids(el, 'beam').find(b => (b.attrs.number || '1') === '1');
        if (b1) {
          const val = b1.text.trim();
          if (val === 'begin') curBeam = 'b' + id++;
          if (curBeam && val !== 'backward hook' && val !== 'forward hook') sym.beam = curBeam;
          if (val === 'end') curBeam = null;
          // birinci kiriş sürerken ikincisi kesiliyorsa ikincil kiriş kırılmış demektir
          if (sym.beam && (val === 'begin' || val === 'continue') && ['16', '32', '64'].includes(sym.dur)) {
            const b2 = kids(el, 'beam').find(b => b.attrs.number === '2'), v2 = b2 && b2.text.trim();
            if (!b2 || v2 === 'end' || v2 === 'backward hook') sym.bk = true;
          }
        }
        // güfte
        const here = new Set();
        for (const l of kids(el, 'lyric')) {
          const t = lyricText(l);
          if (!t) continue;
          const v = verseNo(l, verseNames);
          const syl = txt(l, 'syllabic') || 'single';
          const L = { text: t, hyphen: syl === 'begin' || syl === 'middle' };
          setLyric(sym, v, L);
          lyricCarry[v] = L.hyphen || !!kid(l, 'extend');
          here.add(v);
        }
        if (!sym.tie) for (const v of Object.keys(lyricCarry)) if (lyricCarry[v] && !here.has(+v)) setLyric(sym, +v, { cont: true });
      }
      // n'leme (3:2, 5:4, 6:4 …)
      const tm = kid(el, 'time-modification');
      const tn = tm ? num(tm, 'actual-notes') : 0;
      // iki nota arası tremolo (Sibelius: 2:1 n'lemeli iki tam nota): n'leme değil, her nota gerçek süresinde (yarımlık).
      // n'leme sayılınca ölçü 3 katı uzuyordu
      const trem2 = tm && kids(kid(kid(el, 'notations') || { children: [] }, 'ornaments') || { children: [] }, 'tremolo').some(t => t.attrs.type === 'start' || t.attrs.type === 'stop');
      if (trem2) {
        const q = num(el, 'duration') / divisions;
        const fit = [['w', 0, 4], ['h', 1, 3], ['h', 0, 2], ['q', 1, 1.5], ['q', 0, 1], ['8', 1, 0.75], ['8', 0, 0.5], ['16', 0, 0.25], ['32', 0, 0.125]].find(([, , b]) => Math.abs(b - q) < 1e-6);
        if (fit) { sym.dur = fit[0]; sym.dots = fit[1]; }
        tupletId = null;
      } else if (tm && tn >= 2 && tn <= 9 && num(tm, 'normal-notes') >= 1) {
        const startHere = kids(kid(el, 'notations') || { children: [] }, 'tuplet').some(t => t.attrs.type === 'start');
        if (!tupletId || tupletCount >= tn || startHere) { tupletId = 't' + id++; tupletCount = 0; }
        sym.tuplet = tupletId; tupletCount++;
        if (tn !== 3) sym.tupletN = tn;
        const nota = kid(el, 'notations');
        if (nota && kids(nota, 'tuplet').some(t => t.attrs.type === 'stop')) tupletId = null;
      } else tupletId = null;
    }
    if (pendingDirs.length) flushDirs(cursor - 0.4);
    if (multiVoice && !warnings.some(w => w.includes('ses'))) warnings.push('Birden çok ses (voice) var; yalnız ilk ses alındı.');

    if (mrepActive) { place({ id: nid(), type: 'mrepeat', staff: line, x: cursor + 1.6 }); cursor += 3.6; }
    // sağ ölçü çizgisi
    let kind = 'single';
    for (const bl of kids(meas, 'barline')) {
      if ((bl.attrs.location || 'right') !== 'right') continue;
      const style = txt(bl, 'bar-style');
      if (style === 'light-light') kind = 'double';
      if (style === 'light-heavy') kind = 'final';
      if (style === 'dashed' || style === 'dotted') kind = 'dashed';
      const rep = kid(bl, 'repeat');
      if (rep && rep.attrs.direction === 'backward') kind = 'repEnd';
      const end = kid(bl, 'ending');
      if (end && voltaOpen && (end.attrs.type === 'stop' || end.attrs.type === 'discontinue')) {
        voltaOpen.endX = voltaOpen.staff === line ? cursor : null;
        voltaOpen = null;
      }
    }
    if (mi === measures.length - 1 && kind === 'single') kind = 'final';
    prevBar = place({ id: nid(), type: 'bar', staff: line, x: cursor + 0.2, kind });
    for (const n of navHere.filter(n => n.at === 'end')) place({ id: nid(), type: 'nav', staff: line, x: cursor - 0.1, kind: n.kind, ...(n.text ? { text: n.text } : {}), ...(n.dy ? { dy: n.dy } : {}) });
    cursor += 1.0;
    const snd = kids(meas, 'direction').map(d => kid(d, 'sound')).find(s => s && s.attrs.tempo) || kids(meas, 'sound').find(s => s.attrs.tempo);
    if (snd && mi === 0) doc.tempo = Math.round(parseFloat(snd.attrs.tempo));
  });
  if (hasStaff2) warnings.push('Çok porteli bölüm: yalnız üst porte alındı.');
  if (!doc.staves.length) startLine(true);
  doc.staves.push({ clef }); // yazmaya devam için boş satır
  doc.nextId = id + 1;
  dropRedundantStems(doc);
  return { doc, warnings };
}

// ---------- çok partili içe aktarma ----------
/** Yazım sistemi: mikrotonal alter ya da AEU SMuFL arızası varsa AEU */
export function isAeuXml(xmlText) {
  return /<(key-)?alter>\s*-?\d*\.\d*[1-9]|smufl="accidental(Koma|Bakiye|KucukMucenneb|BuyukMucenneb)|>(double-)?slash-|>quarter-(flat|sharp)</.test(xmlText);
}
/** Bölümün porte sayısı (<staves>) */
function stavesOf(part) {
  let n = 1;
  for (const m of kids(part, 'measure')) for (const at of kids(m, 'attributes')) if (num(at, 'staves') > n) n = num(at, 'staves');
  return n;
}
const escX = v => String(v).replace(/[<>&"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]));
/** Okunan ağacı yeniden XML metnine çevir */
function serialize(el) {
  const a = Object.entries(el.attrs).map(([k, v]) => ` ${k}="${escX(v)}"`).join('');
  const inner = escX(el.text || '') + el.children.map(serialize).join('');
  return inner ? `<${el.name}${a}>${inner}</${el.name}>` : `<${el.name}${a}/>`;
}
const elOf = (name, children = [], attrs = {}, text = '') => ({ name, attrs, children, text });
/** Bir bölümün s. portesi, tek porteli bölüm gibi (<staff> ve numaralı anahtarlar ayıklanır, <backup>/<forward> atılır) */
function staffPart(part, s, S) {
  if (S <= 1) return part;
  const staffNo = el => txt(el, 'staff') || '1';
  const noStaff = el => ({ ...el, children: el.children.filter(c => c.name !== 'staff') });
  const measures = kids(part, 'measure').map(m => {
    const out = [];
    for (const c of m.children) {
      if (c.name === 'attributes') {
        const keep = c.children.filter(a => {
          if (a.name === 'clef' || a.name === 'key' || a.name === 'staff-details') return a.attrs.number ? a.attrs.number === String(s) : (a.name !== 'clef' || s === 1);
          return a.name !== 'staves' && a.name !== 'transpose';
        }).map(a => (a.attrs.number ? { ...a, attrs: { ...a.attrs, number: undefined } } : a))
          .map(a => ({ ...a, attrs: Object.fromEntries(Object.entries(a.attrs).filter(([, v]) => v !== undefined)) }));
        if (keep.length) out.push({ ...c, children: keep });
      } else if (c.name === 'note' || c.name === 'direction' || c.name === 'harmony') { if (staffNo(c) === String(s)) out.push(noStaff(c)); }
      else if (c.name === 'backup' || c.name === 'forward') continue;
      else if (c.name === 'barline' || s === 1) out.push(c);
    }
    return { ...m, children: out };
  });
  return { ...part, children: measures };
}

// çalgı tanıma: MusicXML ses adı (instrument-sound), MuseScore çalgı kimliği ya da parti adı (Türkçe/İngilizce)
const SOUND = {
  'wind.flutes.flute.piccolo': 'piccolo', 'wind.flutes.flute': 'flute', 'wind.reed.oboe': 'oboe', 'wind.reed.english-horn': 'english-horn',
  'wind.reed.clarinet.bflat': 'clarinet-bb', 'wind.reed.clarinet.a': 'clarinet-a', 'wind.reed.clarinet.bass': 'bass-clarinet',
  'wind.reed.bassoon': 'bassoon', 'wind.reed.contrabassoon': 'contrabassoon', 'wind.reed.saxophone.alto': 'alto-sax', 'wind.reed.saxophone.tenor': 'tenor-sax',
  'brass.french-horn': 'horn-f', 'brass.trumpet.bflat': 'trumpet-bb', 'brass.trumpet.c': 'trumpet-c', 'brass.trumpet': 'trumpet-c', 'brass.trombone': 'trombone',
  'brass.trombone.bass': 'bass-trombone', 'brass.tuba': 'tuba', 'drum.timpani': 'timpani', 'pitched-percussion.glockenspiel': 'glockenspiel',
  'pitched-percussion.xylophone': 'xylophone', 'keyboard.piano': 'piano', 'keyboard.celesta': 'celesta', 'pluck.harp': 'harp', 'keyboard.organ': 'organ',
  'keyboard.organ.pipe': 'organ', 'pluck.guitar': 'guitar', 'voice.soprano': 'soprano', 'voice.alto': 'alto-voice', 'voice.tenor': 'tenor-voice',
  'voice.bass': 'bass-voice', 'voice.vocals': 'voice', 'voice.female': 'women', 'voice.male': 'men', 'wind.flutes.ney': 'ney', 'pluck.oud': 'ud', 'strings.violin': 'violin', 'strings.viola': 'viola',
  'strings.cello': 'cello', 'strings.contrabass': 'contrabass',
  'wind.reed.saxophone.soprano': 'soprano-sax', 'wind.reed.saxophone.baritone': 'baritone-sax', 'brass.cornet': 'cornet-bb',
  'pitched-percussion.vibraphone': 'vibraphone', 'pitched-percussion.marimba': 'marimba', 'pitched-percussion.tubular-bells': 'chimes',
  'pitched-percussion.crotales': 'crotales', 'pitched-percussion.handbells': 'handbells', 'metal.bells.handbell': 'handbells',
  'drum.bass-drum': 'bass-drum', 'drum.snare-drum': 'snare', 'drum.group.set': 'drumset', 'metal.cymbal.suspended': 'susp-cymbal',
  'metal.cymbal.crash': 'cymbals', 'metal.cymbal': 'cymbals', 'metal.triangle': 'triangle', 'wood.claves': 'claves', 'wood.wood-block': 'wood-blocks',
  'drum.tambourine': 'tambourine', 'keyboard.harpsichord': 'harpsichord', 'pluck.guitar.electric': 'electric-guitar',
  'pluck.guitar.acoustic': 'acoustic-guitar', 'pluck.guitar.nylon-string': 'guitar', 'pluck.bass.electric': 'bass-guitar', 'pluck.bass': 'bass-guitar',
  'pluck.banjo': 'banjo', 'pluck.ukulele': 'ukulele', 'voice.mezzo-soprano': 'mezzo', 'voice.baritone': 'baritone', 'voice.kazoo': 'kazoo',
  'strings.group': 'violins', 'pluck.kanun': 'kanun', 'pluck.tanbur': 'tanbur', 'strings.kemence': 'kemence',
};
const NAME_RE = [
  [/pi[ck]{1,2}olo|pikolo/, 'piccolo'], [/bass?\s*clar|bas\s*klarnet/, 'bass-clarinet'], [/contra-?bassoon|kontrfagot/, 'contrabassoon'],
  [/english\s*horn|cor\s*anglais|ingiliz\s*korno/, 'english-horn'], [/clarinet.*\ba\b|klarnet.*\bla\b|a-clarinet/, 'clarinet-a'], [/clarinet|klarnet/, 'clarinet-bb'],
  [/soprano\s*sa[kx]/, 'soprano-sax'], [/bariton[e]?\s*sa[kx]/, 'baritone-sax'], [/cornet|kornet/, 'cornet-bb'],
  [/vibra/, 'vibraphone'], [/marimba/, 'marimba'], [/tubular|chimes/, 'chimes'], [/crotal|krotal/, 'crotales'], [/handbell|el çan/, 'handbells'],
  [/bass\s*drum|bas\s*davul/, 'bass-drum'], [/snare|trampet/, 'snare'], [/drum\s*set|drum\s*kit|davul\s*seti|bateri/, 'drumset'],
  [/susp.*cymbal|askıda\s*zil/, 'susp-cymbal'], [/cymbal|\bzil/, 'cymbals'], [/triangle|üçgen/, 'triangle'], [/claves|tahta\s*çubuk/, 'claves'],
  [/wood\s*block|ahşap\s*blok/, 'wood-blocks'], [/tambourine|\btef\b/, 'tambourine'], [/harpsichord|klavsen/, 'harpsichord'],
  [/bass\s*guitar|bas\s*gitar/, 'bass-guitar'], [/electric\s*guitar|elektro\s*gitar/, 'electric-guitar'], [/acoustic\s*guitar|akustik\s*gitar/, 'acoustic-guitar'],
  [/banjo/, 'banjo'], [/ukulele/, 'ukulele'], [/mezzo/, 'mezzo'], [/bariton/, 'baritone'], [/kazoo/, 'kazoo'], [/pipe\s*organ|borulu\s*org/, 'pipe-organ'],
  [/violins\b|kemanlar/, 'violins'], [/violas\b|viyolalar/, 'violas'], [/cellos\b|violoncellos|viyolonseller/, 'cellos'], [/contrabasses|kontrbaslar/, 'contrabasses'],
  [/flute|flüt/, 'flute'], [/oboe|obua/, 'oboe'], [/bassoon|fagot/, 'bassoon'], [/alto\s*sax/, 'alto-sax'], [/tenor\s*sax/, 'tenor-sax'],
  [/\bhorn|korno/, 'horn-f'], [/trumpet.*\bc\b|trompet.*\bdo\b|c-trumpet/, 'trumpet-c'], [/trumpet|trompet/, 'trumpet-bb'],
  [/bass\s*trombone|bas\s*trombon/, 'bass-trombone'], [/trombon/, 'trombone'], [/tuba/, 'tuba'], [/timpan/, 'timpani'],
  [/glockenspiel/, 'glockenspiel'], [/xylophon|ksilofon/, 'xylophone'], [/celest|çelesta/, 'celesta'], [/harp|\barp\b/, 'harp'], [/organ|\borg\b/, 'organ'],
  [/piano|piyano/, 'piano'], [/guitar|gitar/, 'guitar'], [/soprano/, 'soprano'], [/\balto\b(?!.*sax)/, 'alto-voice'], [/tenor/, 'tenor-voice'],
  [/\bbass\b|\bbas\b/, 'bass-voice'], [/\bney\b/, 'ney'], [/kem[ae]n[çc]e|kemenche/, 'kemence'], [/\bwomen\b|kadın/, 'women'], [/\bmen\b|erkek/, 'men'], [/voice|vocal|\bses\b/, 'voice'],
  [/tanbur|tambur/, 'tanbur'], [/\boud\b|\bud\b|\bud$/, 'ud'], [/kanun|qanun/, 'kanun'],
  [/violoncel|\bcello|viyolonsel/, 'cello'], [/contrabass|double\s*bass|kontrbas/, 'contrabass'], [/viol[ae]|viyola/, 'viola'], [/violin|keman/, 'violin'],
];
/** Çalgı kimliği: ses adından, MuseScore kimliğinden ya da adından; bulunamazsa porte sayısına göre */
export function guessInstrument({ sound = '', id = '', name = '', staves = 1 }) {
  const snd = (sound || '').toLowerCase();
  for (const k of Object.keys(SOUND).sort((a, b) => b.length - a.length)) if (snd === k || snd.startsWith(k + '.')) return SOUND[k];
  const text = `${id} ${name}`.toLocaleLowerCase('tr').replace(/-/g, ' ');
  for (const [re, ins] of NAME_RE) if (re.test(text)) return ins;
  if (snd.startsWith('strings.')) return 'violin';
  return staves > 1 ? 'piano' : 'melodi';
}

/** Bölümün çalgı bilgisi (part-list ve ilk ölçünün özelliklerinden) */
function partInfo(sp, part, S) {
  const name = txt(sp, 'part-name') || '', abbr = txt(sp, 'part-abbreviation') || '';
  const si = kid(sp, 'score-instrument'), mi = kid(sp, 'midi-instrument');
  const instr = guessInstrument({ sound: txt(si, 'instrument-sound'), name: `${name} ${txt(si, 'instrument-name') || ''}`, staves: S });
  const info = { instr, name, abbr };
  const prog = num(mi, 'midi-program');
  if (prog >= 1 && prog <= 128) info.program = prog - 1;
  let tr = null, octClef = 0;
  for (const m of kids(part, 'measure').slice(0, 1)) for (const at of kids(m, 'attributes')) {
    const t = kid(at, 'transpose');
    if (t && !tr) { const oc = num(t, 'octave-change') || 0; tr = { chromatic: (num(t, 'chromatic') || 0) + 12 * oc, diatonic: (num(t, 'diatonic') || 0) + 7 * oc }; }
    for (const c of kids(at, 'clef')) if ((c.attrs.number || '1') === '1' && num(c, 'clef-octave-change')) octClef = num(c, 'clef-octave-change');
  }
  if (!tr && octClef) tr = { chromatic: 12 * octClef, diatonic: 7 * octClef }; // oktav işaretli anahtar (ör. tenor sesi)
  if (tr && (tr.chromatic || tr.diatonic)) info.transpose = tr;
  return info;
}

/** Çok bölümlü / çok porteli MusicXML → çok partili eser */
function importScore(score, xmlText, lineWidth) {
  const system = isAeuXml(xmlText) ? 'aeu' : 'west';
  const list = kid(score, 'part-list') || elOf('part-list');
  const spById = new Map(kids(list, 'score-part').map(sp => [sp.attrs.id, sp]));
  // gruplar: part-group başlangıç/bitişi arasındaki bölümler
  const order = [], groups = [], open = {};
  for (const el of list.children) {
    if (el.name === 'score-part') order.push(el.attrs.id);
    if (el.name !== 'part-group') continue;
    const n = el.attrs.number || '1';
    if (el.attrs.type === 'start') open[n] = { sym: txt(el, 'group-symbol') || 'bracket', bar: txt(el, 'group-barline'), from: order.length };
    else if (el.attrs.type === 'stop' && open[n]) { const g = open[n]; delete open[n]; if (order.length - 1 >= g.from) groups.push({ ...g, to: order.length - 1 }); }
  }
  const others = score.children.filter(c => c.name !== 'part' && c.name !== 'part-list');
  const units = [], parts = [], partIdx = new Map();
  for (const part of kids(score, 'part')) {
    const S = stavesOf(part);
    const sp = spById.get(part.attrs.id) || elOf('score-part', [], { id: part.attrs.id });
    partIdx.set(part.attrs.id, parts.length);
    parts.push(partInfo(sp, part, S));
    for (let s = 1; s <= S; s++) {
      // ilk porte dışındakilerde künye ve tempo ilk birimden okunur
      const one = elOf('score-partwise', [...others, elOf('part-list', [elOf('score-part', [elOf('part-name', [], {}, 'P')], { id: 'P1' })]),
        { ...staffPart(part, s, S), attrs: { id: 'P1' } }], { version: '3.1' });
      units.push({ part: parts.length - 1, xml: serialize(one) });
    }
  }
  const gs = groups.map(g => {
    const a = partIdx.get(order[g.from]), b = partIdx.get(order[g.to]);
    const kind = g.sym === 'brace' ? 'brace' : g.sym === 'line' || g.sym === 'none' ? 'line' : 'bracket';
    return { kind, first: a, last: b, bar: g.bar !== 'no' };
  }).filter(g => g.first != null && g.last != null);
  return assembleScore(units.map(u => u.xml), units.map(u => u.part), parts, gs, { system, lineWidth });
}

/**
 * Tek porteli MusicXML birimlerinden çok partili eser. unitPart[k]: k. birimin (portenin) parti sırası;
 * parts: [{ instr, name, abbr, transpose?, program? }]; groups: [{ kind, first, last (parti sırası), bar }].
 * Her birim ayrı okunur; notalar en üst portenin ölçülerine ölçü ölçü taşınır, sonra ortak sütunlara dizilir.
 */
export function assembleScore(xmls, unitPart, parts, groups, { system, lineWidth = 60, warnings: pre = [] } = {}) {
  const warnings = [...pre];
  const docs = xmls.map(x => {
    const r = importMusicXML(x, lineWidth, { unit: true, system });
    for (const w of r.warnings) if (!warnings.includes(w)) warnings.push(w);
    toSingleStaff(r.doc, () => 's' + (r.doc.nextId++));
    return r.doc;
  });
  const doc = newDoc('scroll');
  const d0 = docs[0];
  for (const f of ['title', 'subtitle', 'usul', 'composer', 'lyricist', 'tempo', 'endLyrics', 'endNote', 'copyright']) if (d0[f] != null) doc[f] = d0[f];
  doc.system = system || d0.system;
  doc.parts = parts.map((p, i) => {
    const q = { id: 'p' + (i + 1), instr: p.instr || 'melodi', name: p.name || '', abbr: p.abbr || '' };
    if (p.transpose) q.transpose = { ...p.transpose };
    if (p.program != null) q.program = p.program;
    return q;
  });
  doc.staves = docs.map((d, k) => {
    const st = { clef: (d.staves[0] || {}).clef || 'treble', part: doc.parts[unitPart[k]].id };
    const ln = (d.staves[0] || {}).lines;
    if (ln && ln !== 5) st.lines = ln;
    return st;
  });
  doc.groups = groups.filter(g => g.first !== g.last).map(g => ({ kind: g.kind, first: doc.parts[g.first].id, last: doc.parts[g.last].id, bar: g.bar !== false }));
  // ölçü sınırları: her birimin ölçü çizgileri; notalar en üst portenin aynı ölçüsüne orantıyla taşınır
  const barsOf = d => d.symbols.filter(s => s.type === 'bar').map(s => s.x).sort((a, b) => a - b);
  const B = barsOf(d0), s0 = zonesFor(d0, 0).musicStart;
  let n = 1;
  const symbols = [];
  docs.forEach((d, k) => {
    const b = barsOf(d), sk = zonesFor(d, 0).musicStart;
    const mapX = x => {
      if (k === 0) return x;
      let m = 0; while (m < b.length && b[m] < x) m++;
      const a0 = m === 0 ? sk : b[m - 1], a1 = b[m];
      const t0 = m === 0 ? s0 : B[m - 1], t1 = B[m];
      if (a1 == null || t1 == null || t0 == null) return (t0 != null ? t0 : B[B.length - 1] || s0) + (x - a0); // en üst portede o ölçü yok: arkaya
      return t0 + (x - a0) / (a1 - a0 || 1) * (t1 - t0);
    };
    const ids = new Map();
    for (const s of d.symbols) ids.set(s.id, 's' + n++);
    for (const s of d.symbols) {
      if (k > 0 && (isGlobal(s) || s.type === 'timesig')) continue;
      const c = { ...s, id: ids.get(s.id), staff: k };
      if (c.from) c.from = ids.get(c.from);
      if (c.to) c.to = ids.get(c.to);
      if (c.beam) c.beam = `${k}.${c.beam}`;
      if (c.tuplet) c.tuplet = `${k}.${c.tuplet}`;
      if (!isHeaderKeysig(s) && typeof s.x === 'number') {
        c.x = mapX(s.x);
        if (s.endX != null) c.endX = Math.max(c.x + 1, mapX(s.endX));
      }
      symbols.push(c);
    }
  });
  doc.symbols = symbols.filter(s => s.type !== 'slur' || (s.from && s.to));
  doc.nextId = n + 1;
  ensureParts(doc);
  // ortak dizgi: aynı vuruş aynı sütunda
  const start = Math.max(...doc.staves.map((_, k) => zonesFor(doc, k).musicStart));
  respaceSystem(doc, start);
  return { doc, warnings };
}
