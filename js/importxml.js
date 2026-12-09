// MusicXML / MXL içe aktarma (internetsiz). MuseScore vb. programların dosyalarını deftere alır.
// Okunanlar: ilk bölümün ilk portesi ve ilk sesi; perde ve AEU koma arızaları, donanım, ölçü, anahtar,
// süre/nokta/akor, bağ, legato, üçleme, kiriş, çarpma, süsleme, tekrar, 1./2. son, güfte, tempo.

import { parseCredits } from './kunye.js';
import { newDoc, CLEFS, ARTICS } from './model.js';
import { ACCS } from './accidentals.js';
import { setLyric } from './lyrics.js';
import { zonesFor, CLEF_END, dropRedundantStems } from './render.js';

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
function directionItems(el, atStart) {
  const out = [];
  const place = el.attrs.placement === 'below' ? 'below' : el.attrs.placement === 'above' ? 'above' : null;
  let words = [], metro = null, wAttrs = {};
  for (const dt of kids(el, 'direction-type')) {
    for (const w of kids(dt, 'words')) {
      const t = (w.text || '').trim();
      if (!t || /^(d\.?\s*c\.?|da\s*capo|fine|fin|son)\.?$/i.test(t) || /^(d\.?\s*c\.?|da\s*capo)/i.test(t)) continue;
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
    const wg = kid(dt, 'wedge');
    if (wg) {
      const ty = wg.attrs.type;
      out.push({ wedge: ty === 'crescendo' ? 'cresc' : ty === 'diminuendo' ? 'dim' : 'stop', n: wg.attrs.number || '1', place: place || 'below' });
    }
  }
  if (metro && !(atStart && !words.length)) words.push(`♩ = ${metro}`);
  if (words.length) out.push({ text: words.join(' '), place: place || 'above', ...wAttrs });
  return out;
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
const ARTIC_XML = { staccato: ['staccato'], staccatissimo: ['staccato'], spiccato: ['staccato'], tenuto: ['tenuto'], accent: ['accent'], 'strong-accent': ['accent'], 'detached-legato': ['staccato', 'tenuto'] };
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
  const shift = clef === 'bass' ? -2 : 0;
  return list.map(({ letter, acc }) => ({ p: (FLATS.has(acc) ? FLAT_P : SHARP_P)[letter] + shift, acc }));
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
export function importMusicXML(xmlText, lineWidth = 60) {
  const root = parseXML(xmlText);
  const score = kid(root, 'score-partwise');
  if (!score) throw new Error(kid(root, 'score-timewise') ? 'score-timewise biçimi desteklenmiyor' : 'MusicXML değil');
  const warnings = [];
  const parts = kids(score, 'part');
  if (!parts.length) throw new Error('bölüm yok');
  if (parts.length > 1) {
    const names = kids(kid(score, 'part-list'), 'score-part').map(sp => txt(sp, 'part-name') || sp.attrs.id);
    warnings.push(`Yalnız ilk bölüm alındı (${names[0] || 'P1'}); ${parts.length - 1} bölüm atlandı.`);
  }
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
  }

  // yazım sistemi: mikrotonal alter ya da AEU SMuFL arızası varsa AEU
  const aeu = /<(key-)?alter>\s*-?\d*\.\d*[1-9]|smufl="accidental(Koma|Bakiye|KucukMucenneb|BuyukMucenneb)|>(double-)?slash-|>quarter-(flat|sharp)</.test(xmlText);
  const system = aeu ? 'aeu' : 'west';
  doc.system = system;

  let id = 1;
  const nid = () => 's' + (id++);
  let clef = 'treble', keyList = [], divisions = 1, time = null;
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
    doc.staves.push({ clef });
    if (withKey && keyList.length) doc.symbols.push({ id: nid(), type: 'keysig', staff: line, x: CLEF_END + 0.4, accs: keyToSymbolAccs(keyList, clef) });
    cursor = zonesFor(doc, line).musicStart + 1.0;
  };
  const place = sym => { doc.symbols.push(sym); return sym; };

  const measures = kids(part, 'measure');
  measures.forEach((meas, mi) => {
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
        const nc = txt(c, 'sign') === 'F' ? 'bass' : 'treble';
        if (nc !== clef) { clef = nc; if (line >= 0) needLine = true; }
      }
      if (num(at, 'staves') > 1) hasStaff2 = true;
      for (const ms of kids(at, 'measure-style')) for (const r of kids(ms, 'measure-repeat')) mrepActive = r.attrs.type === 'start';
    }
    if (keyChanged && line >= 0) needLine = true;
    // ölçü genişliği (notaları yerleştirirken kullanılan hesapla aynı): sığmıyorsa yeni satır
    const est = measureWidth(meas, voice) + 1.0;
    const lineStart = line >= 0 ? zonesFor(doc, line).musicStart + 1.0 : 0;
    if (!needLine && line >= 0 && cursor > lineStart + 0.1 && cursor + est > lineWidth) needLine = true;
    if (needLine) startLine(line < 0 || keyChanged); // donanım yalnız ilk satırda ve değiştiği yerde; diğer satırlar üstten alır
    if (newTime) {
      if (line === 0 && !doc.symbols.some(s => s.type === 'timesig')) place({ id: nid(), type: 'timesig', staff: 0, x: 1, num: newTime[0], den: newTime[1] });
      else if (!time || newTime[0] !== time[0] || newTime[1] !== time[1]) { place({ id: nid(), type: 'timesig', staff: line, x: cursor + 0.2, num: newTime[0], den: newTime[1] }); cursor += 2.6; }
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
      }
    }
    for (const n of navHere.filter(n => n.at === 'start')) place({ id: nid(), type: 'nav', staff: line, x: mStart + 0.3, kind: n.kind });

    // yazılar, nüanslar, çatallar: <direction> sıradaki notanın yerine konur
    let pendingDirs = [], seenNoteM = false;
    const flushDirs = x => {
      for (const d of pendingDirs) {
        if (d.wedge === 'stop') { const h = wedgeOpen[d.n]; if (h) { h.endX = h.staff === line ? Math.max(h.x + 1, x) : h.x + 6; delete wedgeOpen[d.n]; } continue; }
        if (d.wedge) { wedgeOpen[d.n] = place({ id: nid(), type: 'hairpin', staff: line, x, endX: x + 6, kind: d.wedge, place: d.place }); continue; }
        // 8va ve pedal bitişi son notanın ardından gelir: bitiş, sonraki notanın biraz solu
        const close = o => { if (o) o.endX = o.staff === line ? Math.max(o.x + 1, x - 1) : o.x + 6; };
        if (d.oct === 'stop') { close(octOpen[d.n]); delete octOpen[d.n]; continue; }
        if (d.oct) { octOpen[d.n] = place({ id: nid(), type: 'ottava', staff: line, x, endX: x + 6, shift: d.oct }); continue; }
        if (d.pedal) {
          if (d.pedal === 'stop' || d.pedal === 'change') { close(pedalOpen); pedalOpen = null; }
          if (d.pedal === 'start' || d.pedal === 'change') pedalOpen = place({ id: nid(), type: 'pedal', staff: line, x, endX: x + 6 });
          continue;
        }
        place({ id: nid(), type: 'text', staff: line, x, ...d });
      }
      pendingDirs = [];
    };
    // notalar
    for (const el of meas.children) {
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
      const pitch = kid(el, 'pitch');
      let p = null, acc = null;
      if (pitch) {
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
        lastNote = null;
      } else {
        sym = place({ id: nid(), type: 'note', staff: line, x, heads: [{ p, acc }], dur, dots });
        if (pendingGraces.length) { sym.graces = pendingGraces; pendingGraces = []; }
        lastNote = sym;
        notesSeq.push(sym);
        if (kids(el, 'tie').some(t => t.attrs.type === 'start')) sym.tie = true;
        const stemTxt = txt(el, 'stem');
        if (stemTxt === 'up' || stemTxt === 'down') sym.stem = stemTxt; // sonunda kendiliğinden yönle aynıysa silinir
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
          // artikülasyon: staccatissimo staccato, strong-accent aksan, detached-legato (portato) staccato + tenuto sayılır
          const art = kid(nota, 'articulations'), got = new Set(sym.artic || []);
          if (art) for (const a of art.children) for (const k of ARTIC_XML[a.name] || []) got.add(k);
          if (kid(nota, 'fermata')) got.add('fermata');
          const tech = kid(nota, 'technical');
          if (tech) { if (kid(tech, 'down-bow')) got.add('downbow'); if (kid(tech, 'up-bow')) got.add('upbow'); }
          if (got.size) sym.artic = ARTICS.filter(k => got.has(k));
          for (const t of kids(nota, 'tuplet')) if (t.attrs.type === 'start') { tupletId = 't' + id++; tupletCount = 0; }
        }
        // kiriş
        const b1 = kids(el, 'beam').find(b => (b.attrs.number || '1') === '1');
        if (b1) {
          const val = b1.text.trim();
          if (val === 'begin') curBeam = 'b' + id++;
          if (curBeam && val !== 'backward hook' && val !== 'forward hook') sym.beam = curBeam;
          if (val === 'end') curBeam = null;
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
      if (tm && tn >= 2 && tn <= 9 && num(tm, 'normal-notes') >= 1) {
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
      const rep = kid(bl, 'repeat');
      if (rep && rep.attrs.direction === 'backward') kind = 'repEnd';
      const end = kid(bl, 'ending');
      if (end && voltaOpen && (end.attrs.type === 'stop' || end.attrs.type === 'discontinue')) {
        voltaOpen.endX = voltaOpen.staff === line ? cursor : null;
        voltaOpen = null;
      }
    }
    if (mi === measures.length - 1 && kind === 'single') kind = 'final';
    place({ id: nid(), type: 'bar', staff: line, x: cursor + 0.2, kind });
    for (const n of navHere.filter(n => n.at === 'end')) place({ id: nid(), type: 'nav', staff: line, x: cursor - 0.1, kind: n.kind, ...(n.text ? { text: n.text } : {}) });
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
