// Akor sembolleri (C, Am7, F#m7b5, Bb/D…): porte üstündeki yazının akor olanı (text.chord = true).
// Çözümleme, görünen biçim (♯ ♭ ° ø Δ), çalınacak sesler ve MusicXML <harmony> karşılığı burada.

const STEP_SEMI = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const ACC = { '#': 1, '♯': 1, b: -1, '♭': -1 };

// nitelik: [eşleşen yazımlar, MusicXML kind, aralıklar (kökten yarım ses)]
const QUALITIES = [
  [['', 'maj', 'M'], 'major', [0, 4, 7]],
  [['m', 'min', '-', 'mi'], 'minor', [0, 3, 7]],
  [['aug', '+'], 'augmented', [0, 4, 8]],
  [['dim', '°', 'o'], 'diminished', [0, 3, 6]],
  [['7'], 'dominant', [0, 4, 7, 10]],
  [['maj7', 'M7', 'Δ', 'Δ7', 'ma7', 'j7'], 'major-seventh', [0, 4, 7, 11]],
  [['m7', 'min7', '-7', 'mi7'], 'minor-seventh', [0, 3, 7, 10]],
  [['dim7', '°7', 'o7'], 'diminished-seventh', [0, 3, 6, 9]],
  [['aug7', '+7', '7#5', '7+5'], 'augmented-seventh', [0, 4, 8, 10]],
  [['m7b5', 'ø', 'ø7', '-7b5', 'min7b5'], 'half-diminished', [0, 3, 6, 10]],
  [['mMaj7', 'mM7', 'm(maj7)', '-Δ7', 'mΔ7'], 'major-minor', [0, 3, 7, 11]],
  [['6'], 'major-sixth', [0, 4, 7, 9]],
  [['m6', '-6', 'min6'], 'minor-sixth', [0, 3, 7, 9]],
  [['9'], 'dominant-ninth', [0, 4, 7, 10, 14]],
  [['maj9', 'M9', 'Δ9'], 'major-ninth', [0, 4, 7, 11, 14]],
  [['m9', '-9', 'min9'], 'minor-ninth', [0, 3, 7, 10, 14]],
  [['11'], 'dominant-11th', [0, 4, 7, 10, 14, 17]],
  [['m11', '-11'], 'minor-11th', [0, 3, 7, 10, 14, 17]],
  [['13'], 'dominant-13th', [0, 4, 7, 10, 14, 21]],
  [['sus2'], 'suspended-second', [0, 2, 7]],
  [['sus4', 'sus'], 'suspended-fourth', [0, 5, 7]],
  [['7sus4', '7sus'], 'dominant', [0, 5, 7, 10], 'sus4'],
  [['5'], 'power', [0, 7]],
  [['add9', 'add2'], 'major', [0, 4, 7, 14], 'add9'],
  [['madd9', 'm(add9)'], 'minor', [0, 3, 7, 14], 'add9'],
];
const BY_TEXT = new Map();
for (const [names, kind, iv, deg] of QUALITIES) for (const n of names) BY_TEXT.set(n, { kind, iv, deg: deg || null, text: n });
const KIND_TEXT = { major: '', minor: 'm', augmented: '+', diminished: '°', dominant: '7', 'major-seventh': 'maj7', 'minor-seventh': 'm7',
  'diminished-seventh': '°7', 'augmented-seventh': '+7', 'half-diminished': 'ø7', 'major-minor': 'mMaj7', 'major-sixth': '6', 'minor-sixth': 'm6',
  'dominant-ninth': '9', 'major-ninth': 'maj9', 'minor-ninth': 'm9', 'dominant-11th': '11', 'minor-11th': 'm11', 'dominant-13th': '13',
  'major-13th': 'maj13', 'minor-13th': 'm13', 'suspended-second': 'sus2', 'suspended-fourth': 'sus4', power: '5', 'augmented-ninth': '9#5',
  'Neapolitan': 'N6', 'Italian': 'It6', 'French': 'Fr6', 'German': 'Ger6', pedal: 'ped', other: '', none: 'N.C.' };
const KIND_IV = Object.fromEntries(QUALITIES.map(([, k, iv]) => [k, iv]).reverse());
Object.assign(KIND_IV, { 'major-13th': [0, 4, 7, 11, 14, 21], 'minor-13th': [0, 3, 7, 10, 14, 21], 'augmented-ninth': [0, 4, 8, 10, 14] });

/** Ek değişiklikler: (b9) #11 b13 … → { semi: aralık, text } */
function extensions(rest) {
  const out = [];
  const re = /\(?([#♯b♭])(5|9|11|13)\)?/gy;
  let m, at = 0;
  while ((m = re.exec(rest))) { out.push({ semi: { 5: 7, 9: 14, 11: 17, 13: 21 }[m[2]] + ACC[m[1]], text: m[1] + m[2] }); at = re.lastIndex; }
  return at === rest.length ? out : null;
}

/**
 * Akor yazısını çözer. Döndürür: { root: {step, alter}, kind, kindText, iv: [yarım ses], bass?: {step, alter}, alts } ya da null.
 * N.C. (akorsuz) da tanınır: { none: true }.
 */
export function parseChord(text) {
  const t = String(text || '').trim().replace(/\s+/g, '');
  if (/^(N\.?C\.?|NC)$/i.test(t)) return { none: true, kind: 'none', iv: [] };
  const m = t.match(/^([A-G])([#♯b♭]?)(.*?)(?:\/([A-G])([#♯b♭]?))?$/);
  if (!m) return null;
  const root = { step: m[1], alter: m[2] ? ACC[m[2]] : 0 };
  let rest = m[3];
  // en uzun eşleşen nitelik, kalanı ek değişiklikler
  let q = null;
  for (let k = rest.length; k >= 0 && !q; k--) {
    const cand = BY_TEXT.get(rest.slice(0, k));
    if (cand) { const ext = extensions(rest.slice(k)); if (ext) q = { ...cand, ext }; }
  }
  if (!q) return null;
  const iv = q.iv.slice();
  for (const e of q.ext) {
    const base = e.semi - ACC[e.text[0]];
    const i = iv.indexOf(base);
    if (i >= 0 && (base === 7)) iv[i] = e.semi; else iv.push(e.semi);
  }
  const out = { root, kind: q.kind, kindText: q.text, iv, alts: q.ext.map(e => e.text) };
  if (q.deg) out.deg = q.deg;
  if (m[4]) out.bass = { step: m[4], alter: m[5] ? ACC[m[5]] : 0 };
  return out;
}
export const isChordText = text => !!parseChord(text);

const accTxt = a => (a > 0 ? '♯' : a < 0 ? '♭' : '');
/** Görünen biçim: kök, bas ve değişikliklerde # → ♯, b → ♭ */
export function chordDisplay(text) {
  const c = parseChord(text);
  if (!c) return String(text || '');
  if (c.none) return 'N.C.';
  const q = c.kindText; // nitelik yazıldığı gibi (m7, maj7, dim…)
  const alts = c.alts.map(a => a.replace('#', '♯').replace(/^b/, '♭')).join('');
  return c.root.step + accTxt(c.root.alter) + q + alts + (c.bass ? '/' + c.bass.step + accTxt(c.bass.alter) : '');
}

/**
 * Çalınacak sesler (MIDI): bas (kökün ya da / sesinin) 36–47 arasında, akor sesleri 55'ten başlayıp yakın konumda.
 * shift: göçüren çalgının yarım ses kayması.
 */
export function chordMidis(c, shift = 0) {
  if (!c || c.none || !c.iv.length) return [];
  const pc = (STEP_SEMI[c.root.step] + c.root.alter + 120 + shift) % 12;
  const bassPc = c.bass ? (STEP_SEMI[c.bass.step] + c.bass.alter + 120 + shift) % 12 : pc;
  const bass = 36 + bassPc;
  let base = 48 + pc;
  if (base < 54) base += 12;
  const upper = [...new Set(c.iv.map(i => (i >= 12 && c.iv.length > 4 ? i - 12 : i)))].map(i => base + i).sort((a, b) => a - b);
  return [bass, ...upper];
}

/** MusicXML <harmony> */
export function harmonyXml(text, placeEl = '') {
  const c = parseChord(text);
  if (!c) return '';
  if (c.none) return `<harmony print-frame="no"${placeEl}><root><root-step>C</root-step></root><kind text="N.C.">none</kind></harmony>`;
  const alt = a => (a ? `<root-alter>${a}</root-alter>` : '');
  const degs = c.alts.map(a => {
    const v = parseInt(a.slice(1), 10), al = ACC[a[0]];
    return `<degree><degree-value>${v}</degree-value><degree-alter>${al}</degree-alter><degree-type>${v === 5 ? 'alter' : 'add'}</degree-type></degree>`;
  }).join('') + (c.deg === 'add9' ? '<degree><degree-value>9</degree-value><degree-alter>0</degree-alter><degree-type>add</degree-type></degree>' : '')
    + (c.deg === 'sus4' ? '<degree><degree-value>4</degree-value><degree-alter>0</degree-alter><degree-type>add</degree-type></degree><degree><degree-value>3</degree-value><degree-alter>0</degree-alter><degree-type>subtract</degree-type></degree>' : '');
  const bass = c.bass ? `<bass><bass-step>${c.bass.step}</bass-step>${c.bass.alter ? `<bass-alter>${c.bass.alter}</bass-alter>` : ''}</bass>` : '';
  return `<harmony print-frame="no"${placeEl}><root><root-step>${c.root.step}</root-step>${alt(c.root.alter)}</root><kind text="${esc(c.kindText)}">${c.kind}</kind>${bass}${degs}</harmony>`;
}
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');

/**
 * MusicXML <harmony> parçalarından akor yazısı: kök, kind (text özniteliği öncelikli), degree'ler, bas.
 * h: { step, alter, kind, kindText, bassStep, bassAlter, degrees: [{ value, alter, type }] }
 */
export function chordTextFrom(h) {
  if (h.kind === 'none') return 'N.C.';
  if (!h.step) return null;
  const a = v => (v > 0 ? '#' : v < 0 ? 'b' : '');
  let q = h.kindText != null && BY_TEXT.has(h.kindText) ? h.kindText : KIND_TEXT[h.kind] ?? '';
  q = q.replace('°', 'dim').replace('ø7', 'm7b5').replace(/^\+/, 'aug');
  let ext = '';
  for (const d of h.degrees || []) {
    if (d.type === 'subtract') continue;
    if (d.value === 9 && !d.alter && d.type === 'add') { q = q === 'm' ? 'madd9' : q === '' ? 'add9' : q; continue; }
    if (d.value === 4 && d.type === 'add' && q === '7') { q = '7sus4'; continue; }
    if (d.alter) ext += a(d.alter) + d.value;
  }
  const out = h.step + a(h.alter || 0) + q + ext + (h.bassStep ? '/' + h.bassStep + a(h.bassAlter || 0) : '');
  return parseChord(out) ? out : null;
}
