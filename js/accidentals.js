// Arızalar: Batı müziği ve Arel-Ezgi-Uzdilek (AEU) sistemi.
// Kaynak: Özkan, "Türk Mûsikîsi Nazariyatı ve Usûlleri"; koma değerleri Pisagor hesabıdır (1 koma = 23,46 sent).
//
// Not: AEU'da düz ♭ işareti KÜÇÜK MÜCENNEB bemolüdür (5 koma), düz ♯ işareti BAKİYE diyezidir (4 koma).
// Bu yüzden 'flat' ve 'sharp' işaretlerinin sesi belgenin yazım sistemine göre değişir.

import { GLYPHS } from './glyphs.js';

// w: glif genişliği (porte aralığı), cents: AEU sent sapması, west: Batı sent sapması
export const ACCS = {
  b8:      { glyph: 'b8',      w: 1.11, cents: -180.45, west: -180.45, smufl: 'accidentalBuyukMucennebFlat',  name: 'Büyük mücenneb bemolü', short: 'b.mücenneb♭', koma: -8 },
  flat:    { glyph: 'flat',    w: 0.81, cents: -113.69, west: -100,    smufl: 'accidentalKucukMucennebFlat',  name: 'Küçük mücenneb bemolü', short: 'k.mücenneb♭', koma: -5, westName: 'Bemol' },
  b4:      { glyph: 'b4',      w: 1.11, cents: -90.22,  west: -90.22,  smufl: 'accidentalBakiyeFlat',         name: 'Bakiye bemolü',         short: 'bakiye♭',     koma: -4 },
  b1:      { glyph: 'b1',      w: 0.77, cents: -23.46,  west: -23.46,  smufl: 'accidentalKomaFlat',           name: 'Koma bemolü',           short: 'koma♭',       koma: -1 },
  natural: { glyph: 'natural', w: 0.68, cents: 0,       west: 0,       smufl: 'accidentalNatural',            name: 'Natürel',               short: '♮',           koma: 0, westName: 'Natürel' },
  d1:      { glyph: 'd1',      w: 0.72, cents: 23.46,   west: 23.46,   smufl: 'accidentalKomaSharp',          name: 'Koma diyezi',           short: 'koma♯',       koma: 1 },
  sharp:   { glyph: 'sharp',   w: 0.98, cents: 90.22,   west: 100,     smufl: 'accidentalBakiyeSharp',        name: 'Bakiye diyezi',         short: 'bakiye♯',     koma: 4, westName: 'Diyez' },
  d5:      { glyph: 'd5',      w: 1.39, cents: 113.69,  west: 113.69,  smufl: 'accidentalKucukMucennebSharp', name: 'Küçük mücenneb diyezi', short: 'k.mücenneb♯', koma: 5 },
  d8:      { glyph: 'd8',      w: 1.39, cents: 180.45,  west: 180.45,  smufl: 'accidentalBuyukMucennebSharp', name: 'Büyük mücenneb diyezi', short: 'b.mücenneb♯', koma: 8 },
};

export const WEST_ACCS = ['flat', 'natural', 'sharp'];
export const AEU_ACCS = ['b8', 'flat', 'b4', 'b1', 'natural', 'd1', 'sharp', 'd5', 'd8'];
export const ACC_SET = new Set(AEU_ACCS);

export function accsFor(system) { return system === 'west' ? WEST_ACCS : AEU_ACCS; }

/** Arızanın sent sapması */
export function accCents(acc, system) {
  const a = ACCS[acc];
  if (!a) return 0;
  return system === 'west' ? a.west : a.cents;
}

export function accLabel(acc, system) {
  const a = ACCS[acc];
  if (!a) return '';
  return system === 'west' && a.westName ? a.westName : a.name;
}
export function accShort(acc, system) {
  const a = ACCS[acc];
  if (!a) return '';
  if (system === 'west') return { flat: '♭', sharp: '♯', natural: '♮' }[acc] || a.short;
  return a.short;
}

// Doğal perdeler: Batı = eşit taşım; AEU = Pisagor (tanini 203,91 sent, bakiye 90,22 sent).
// La (A4) her iki sistemde de 440 Hz kabul edilir.
const PYTH = [0, 203.91, 407.82, 498.04, 701.96, 905.87, 1109.78]; // Do Re Mi Fa Sol La Si
const EQUAL = [0, 200, 400, 500, 700, 900, 1100];

/** Kesirli MIDI numarası (69 = La4 = 440 Hz) */
export function pitchMidi(letter, octave, acc, system) {
  const table = system === 'west' ? EQUAL : PYTH;
  const cents = (table[letter] - table[5]) + 900 + accCents(acc, system);
  return 12 * (octave + 1) + cents / 100;
}

/** Arıza glifi (SVG). x = glifin sol kenarı, y = perdenin çizgisi; birimler porte aralığı. */
export function glyphSvg(acc, x, y, extra = '') {
  const a = ACCS[acc];
  if (!a) return '';
  return `<path ${extra} transform="translate(${r(x)} ${r(y)}) scale(0.004 -0.004)" d="${GLYPHS[a.glyph]}" fill="currentColor"/>`;
}
const r = n => Math.round(n * 1000) / 1000;

// ---------- süsleme arızaları ----------
// Tril, mordan ve grupettonun yardımcı sesinin perdesi, işaretin üstüne (üst komşu) ya da altına (alt komşu) yazılan
// küçük arızayla belirtilir. Tril ve mordan üst komşuya, ters mordan alt komşuya gider; grupettoda ikisi de vardır.
/** Süslemenin yardımcı sesleri: 'up' = üst komşu, 'down' = alt komşu */
export const ORN_AUX = { trill: ['up'], mordent: ['up'], mordentLower: ['down'], turn: ['up', 'down'] };
/** Süsleme arızasının boyu (normal arızaya göre) */
export const ORN_ACC_K = 0.62;
/** Arıza glifinin perde çizgisinden yukarı ve aşağı taşması (porte aralığı, normal boyda) */
export function accExtent(acc) {
  return ['flat', 'b1', 'b4', 'b8'].includes(acc) ? { above: 1.95, below: 0.8 } : { above: 1.45, below: 1.4 };
}
/** Süslemenin geçerli arızaları: yalnız o süslemede bulunan yardımcı seslere ait olanlar */
export function ornAccs(s) {
  const out = {};
  if (!s || !s.orn || !s.ornAcc) return out;
  for (const k of ORN_AUX[s.orn] || []) if (s.ornAcc[k] && ACCS[s.ornAcc[k]]) out[k] = s.ornAcc[k];
  return out;
}
