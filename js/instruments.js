// Çalgı kataloğu: çok partili eserlerde partilerin çalgısı (ad, kısa ad, anahtarlar, göçürme, MIDI sesi).
// Göçürme MusicXML'deki gibidir: yazılan ses + chromatic yarım ses = duyulan ses (diatonic: harf basamağı).
// Notalar yazıldığı gibi saklanır; göçürme yalnızca çalarken, MIDI'de ve MusicXML'de uygulanır.
// program: General MIDI çalgı numarası (0'dan). family: partisyon sırası için çalgı ailesi.

// range: duyulan ses aralığı [en pes, en tiz] (MIDI); partisyonda çalgının sınırları için.
// Perdesiz vurmalılar (unpitched): vurmalı anahtarı ('perc'), porte çizgi sayısı (lines; yoksa 5) ve General MIDI
// vurmalı kanalı (10. kanal) tuşu: drum (tek ses) ya da kit (porte yerine göre ses; bkz. drumKey).

/** Çalgı aileleri, partisyondaki sırasıyla (MuseScore'un orkestra sırası) */
export const FAMILIES = [
  { id: 'woodwind', name: 'Tahta nefesliler' },
  { id: 'brass', name: 'Bakır nefesliler' },
  { id: 'perc', name: 'Vurmalılar (akortlu)' },
  { id: 'drums', name: 'Vurmalılar (akortsuz)' },
  { id: 'keys', name: 'Tuşlular' },
  { id: 'plucked', name: 'Telli – mızraplı' },
  { id: 'voice', name: 'Vokaller' },
  { id: 'turkish', name: 'Türk mûsikîsi çalgıları' },
  { id: 'strings', name: 'Yaylılar' },
  { id: 'other', name: 'Diğer' },
];

const T = (chromatic, diatonic) => ({ chromatic, diatonic });
const R = (lo, hi) => [lo, hi];

export const INSTRUMENTS = [
  // tahta nefesliler
  { id: 'piccolo', family: 'woodwind', name: 'Do Pikolo', abbr: 'Pk.', clefs: ['treble'], transpose: T(12, 7), program: 72, range: R(74, 108) },
  { id: 'flute', family: 'woodwind', name: 'Flüt', abbr: 'Fl.', clefs: ['treble'], program: 73, range: R(60, 96) },
  { id: 'oboe', family: 'woodwind', name: 'Obua', abbr: 'Ob.', clefs: ['treble'], program: 68, range: R(58, 91) },
  { id: 'english-horn', family: 'woodwind', name: 'İngiliz kornosu', abbr: 'İ.K.', clefs: ['treble'], transpose: T(-7, -4), program: 69, range: R(52, 81) },
  { id: 'clarinet-bb', family: 'woodwind', name: 'Si♭ Klarnet', abbr: 'Kl.', clefs: ['treble'], transpose: T(-2, -1), program: 71, range: R(50, 91) },
  { id: 'clarinet-a', family: 'woodwind', name: 'La Klarnet', abbr: 'Kl.', clefs: ['treble'], transpose: T(-3, -2), program: 71, range: R(49, 90) },
  { id: 'bass-clarinet', family: 'woodwind', name: 'Si♭ Bas Klarnet', abbr: 'B.Kl.', clefs: ['treble'], transpose: T(-14, -8), program: 71, range: R(34, 77) },
  { id: 'soprano-sax', family: 'woodwind', name: 'Soprano Saksafon', abbr: 'S.Sks.', clefs: ['treble'], transpose: T(-2, -1), program: 64, range: R(56, 87) },
  { id: 'alto-sax', family: 'woodwind', name: 'Alto Saksafon', abbr: 'A.Sks.', clefs: ['treble'], transpose: T(-9, -5), program: 65, range: R(49, 81) },
  { id: 'tenor-sax', family: 'woodwind', name: 'Tenor Saksafon', abbr: 'T.Sks.', clefs: ['treble'], transpose: T(-14, -8), program: 66, range: R(44, 76) },
  { id: 'baritone-sax', family: 'woodwind', name: 'Bariton Saksafon', abbr: 'Bar.Sks.', clefs: ['treble'], transpose: T(-21, -12), program: 67, range: R(36, 69) },
  { id: 'bassoon', family: 'woodwind', name: 'Fagot', abbr: 'Fg.', clefs: ['bass'], program: 70, range: R(34, 75) },
  { id: 'contrabassoon', family: 'woodwind', name: 'Kontrfagot', abbr: 'K.Fg.', clefs: ['bass'], transpose: T(-12, -7), program: 70, range: R(22, 53) },
  // bakır nefesliler
  { id: 'horn-f', family: 'brass', name: 'Fa Korno', abbr: 'Kr.', clefs: ['treble'], transpose: T(-7, -4), program: 60, range: R(35, 77) },
  { id: 'trumpet-bb', family: 'brass', name: 'Si♭ Trompet', abbr: 'Tr.', clefs: ['treble'], transpose: T(-2, -1), program: 56, range: R(52, 82) },
  { id: 'trumpet-c', family: 'brass', name: 'Do Trompet', abbr: 'Tr.', clefs: ['treble'], program: 56, range: R(54, 84) },
  { id: 'cornet-bb', family: 'brass', name: 'Si♭ Kornet', abbr: 'Krn.', clefs: ['treble'], transpose: T(-2, -1), program: 56, range: R(52, 82) },
  { id: 'trombone', family: 'brass', name: 'Trombon', abbr: 'Trb.', clefs: ['bass'], program: 57, range: R(40, 72) },
  { id: 'bass-trombone', family: 'brass', name: 'Bas trombon', abbr: 'B.Trb.', clefs: ['bass'], program: 57, range: R(34, 67) },
  { id: 'tuba', family: 'brass', name: 'Tuba', abbr: 'Tb.', clefs: ['bass'], program: 58, range: R(28, 58) },
  // akortlu vurmalılar
  { id: 'timpani', family: 'perc', name: 'Timpani', abbr: 'Tim.', clefs: ['bass'], program: 47, range: R(38, 57) },
  { id: 'glockenspiel', family: 'perc', name: 'Glockenspiel', abbr: 'Glk.', clefs: ['treble'], transpose: T(24, 14), program: 9, range: R(79, 108) },
  { id: 'xylophone', family: 'perc', name: 'Ksilofon', abbr: 'Ksl.', clefs: ['treble'], transpose: T(12, 7), program: 13, range: R(65, 108) },
  { id: 'vibraphone', family: 'perc', name: 'Vibrafon', abbr: 'Vib.', clefs: ['treble'], program: 11, range: R(53, 89) },
  { id: 'marimba-grand', family: 'perc', name: 'Marimba (büyük dizek)', abbr: 'Mrm.', clefs: ['treble', 'bass'], program: 12, range: R(36, 96) },
  { id: 'marimba', family: 'perc', name: 'Marimba (tek dizek)', abbr: 'Mrm.', clefs: ['treble'], program: 12, range: R(36, 96) },
  { id: 'chimes', family: 'perc', name: 'Chimes', abbr: 'Chm.', clefs: ['treble'], program: 14, range: R(60, 77) },
  { id: 'crotales', family: 'perc', name: 'El zilleri (krotal)', abbr: 'Krt.', clefs: ['treble'], transpose: T(24, 14), program: 9, range: R(84, 108) },
  { id: 'handbells', family: 'perc', name: 'El çanları', abbr: 'El ç.', clefs: ['treble', 'bass'], transpose: T(12, 7), program: 14, range: R(55, 103) },
  // akortsuz vurmalılar (10. MIDI kanalı)
  { id: 'bass-drum', family: 'drums', name: 'Bas Davul', abbr: 'B.D.', clefs: ['perc'], lines: 1, unpitched: true, drum: 36 },
  { id: 'snare', family: 'drums', name: 'Trampet', abbr: 'Tramp.', clefs: ['perc'], lines: 1, unpitched: true, drum: 38 },
  { id: 'drumset-full', family: 'drums', name: 'Davul seti (büyük)', abbr: 'D. seti', clefs: ['perc'], unpitched: true, kit: 'full' },
  { id: 'drumset-min', family: 'drums', name: 'Davul seti (minimal)', abbr: 'D. seti', clefs: ['perc'], unpitched: true, kit: 'min' },
  { id: 'drumset', family: 'drums', name: 'Davul seti (yaygın)', abbr: 'D. seti', clefs: ['perc'], unpitched: true, kit: 'common' },
  { id: 'susp-cymbal', family: 'drums', name: 'Askıda zil', abbr: 'As. zil', clefs: ['perc'], lines: 1, unpitched: true, drum: 49 },
  { id: 'cymbals', family: 'drums', name: 'El zilleri', abbr: 'Zil', clefs: ['perc'], lines: 1, unpitched: true, drum: 57 },
  { id: 'triangle', family: 'drums', name: 'Üçgen', abbr: 'Üçg.', clefs: ['perc'], lines: 1, unpitched: true, drum: 81 },
  { id: 'claves', family: 'drums', name: 'Tahta Çubuklar', abbr: 'T.Çub.', clefs: ['perc'], lines: 1, unpitched: true, drum: 75 },
  { id: 'wood-blocks', family: 'drums', name: 'Ahşap bloklar', abbr: 'A.Blk.', clefs: ['perc'], lines: 1, unpitched: true, drum: 77, high: 76 },
  { id: 'tambourine', family: 'drums', name: 'Tef', abbr: 'Tef', clefs: ['perc'], lines: 1, unpitched: true, drum: 54 },
  // tuşlular
  { id: 'harpsichord', family: 'keys', name: 'Harpsichord', abbr: 'Hpsd.', clefs: ['treble', 'bass'], program: 6, range: R(29, 89) },
  { id: 'piano', family: 'keys', name: 'Piyano', abbr: 'Pya.', clefs: ['treble', 'bass'], program: 0, range: R(21, 108) },
  { id: 'celesta', family: 'keys', name: 'Çelesta', abbr: 'Çel.', clefs: ['treble', 'bass'], transpose: T(12, 7), program: 8, range: R(60, 108) },
  { id: 'organ', family: 'keys', name: 'Org', abbr: 'Org', clefs: ['treble', 'bass'], program: 19, range: R(36, 96) },
  { id: 'pipe-organ', family: 'keys', name: 'Borulu Org', abbr: 'B.Org', clefs: ['treble', 'bass', 'bass'], program: 19, range: R(24, 103) },
  // telli – mızraplı
  { id: 'harp', family: 'plucked', name: 'Arp', abbr: 'Arp', clefs: ['treble', 'bass'], program: 46, range: R(23, 104) },
  { id: 'electric-guitar', family: 'plucked', name: 'Elektro Gitar', abbr: 'E.Gt.', clefs: ['treble'], transpose: T(-12, -7), program: 27, range: R(40, 88) },
  { id: 'acoustic-guitar', family: 'plucked', name: 'Akustik Gitar', abbr: 'A.Gt.', clefs: ['treble'], transpose: T(-12, -7), program: 25, range: R(40, 83) },
  { id: 'guitar', family: 'plucked', name: 'Klasik Gitar', abbr: 'Gt.', clefs: ['treble'], transpose: T(-12, -7), program: 24, range: R(40, 83) },
  { id: 'bass-guitar', family: 'plucked', name: 'Bas Gitar', abbr: 'B.Gt.', clefs: ['bass'], transpose: T(-12, -7), program: 33, range: R(28, 67) },
  { id: 'banjo', family: 'plucked', name: 'Banjo', abbr: 'Bj.', clefs: ['treble'], transpose: T(-12, -7), program: 105, range: R(48, 81) },
  { id: 'ukulele', family: 'plucked', name: 'Ukulele', abbr: 'Uk.', clefs: ['treble'], program: 24, range: R(60, 81) },
  // vokaller
  { id: 'soprano', family: 'voice', name: 'Soprano', abbr: 'S.', clefs: ['treble'], program: 52, range: R(60, 84) },
  { id: 'mezzo', family: 'voice', name: 'Mezzo-soprano', abbr: 'Mz.', clefs: ['treble'], program: 52, range: R(57, 81) },
  { id: 'alto-voice', family: 'voice', name: 'Alto', abbr: 'A.', clefs: ['treble'], program: 52, range: R(55, 77) },
  { id: 'tenor-voice', family: 'voice', name: 'Tenor', abbr: 'T.', clefs: ['treble'], transpose: T(-12, -7), program: 52, range: R(48, 69) },
  { id: 'baritone', family: 'voice', name: 'Bariton', abbr: 'Bar.', clefs: ['bass'], program: 52, range: R(43, 65) },
  { id: 'bass-voice', family: 'voice', name: 'Bas', abbr: 'B.', clefs: ['bass'], program: 52, range: R(40, 64) },
  { id: 'voice', family: 'voice', name: 'Vokal', abbr: 'Vok.', clefs: ['treble'], program: 52, range: R(55, 79) },
  // Kadın / Erkek: tek portede iki ses de yazılabilir (kapalı partisyon: 1. ses sap yukarı, 2. ses sap aşağı)
  { id: 'women', family: 'voice', name: 'Kadın', abbr: 'K.', clefs: ['treble'], program: 52, range: R(55, 84) },
  { id: 'men', family: 'voice', name: 'Erkek', abbr: 'E.', clefs: ['bass'], program: 52, range: R(40, 69) },
  { id: 'kazoo', family: 'voice', name: 'Kazoo', abbr: 'Kz.', clefs: ['treble'], program: 65, range: R(55, 84) },
  // Türk mûsikîsi çalgıları: ahenk göçürmesi yapılmaz, yazıldığı gibi çalınır
  // usûl yazımı: iki çizgili porte; üst çizgi düm (alçak, sap yukarı), alt çizgi tek/te/ke (tiz, sap aşağı). high = üst çizginin tuşu
  { id: 'usul', family: 'turkish', name: 'Usûl (düm-tek)', abbr: 'Usûl', clefs: ['perc'], lines: 2, unpitched: true, drum: 50, high: 41 },
  { id: 'ney', family: 'turkish', name: 'Ney', abbr: 'Ney', clefs: ['treble'], program: 73, range: R(59, 91) },
  { id: 'kemence', family: 'turkish', name: 'Kemençe', abbr: 'Kmç.', clefs: ['treble'], program: 110, range: R(59, 88) },
  { id: 'tanbur', family: 'turkish', name: 'Tanbur', abbr: 'Tnb.', clefs: ['treble'], program: 105, range: R(43, 81) },
  { id: 'ud', family: 'turkish', name: 'Ud', abbr: 'Ud', clefs: ['treble'], program: 105, range: R(40, 76) },
  { id: 'kanun', family: 'turkish', name: 'Kanun', abbr: 'Knn.', clefs: ['treble'], program: 15, range: R(41, 89) },
  { id: 'klasik-keman', family: 'turkish', name: 'Keman', abbr: 'Kmn.', clefs: ['treble'], program: 40, range: R(55, 100) },
  // yaylılar (bölüm: yaylılar topluluğu sesi, GM 48)
  { id: 'violin', family: 'strings', name: 'Keman', abbr: 'Kmn.', clefs: ['treble'], program: 40, range: R(55, 103) },
  { id: 'violins', family: 'strings', name: 'Kemanlar', abbr: 'Kmn.', clefs: ['treble'], program: 48, section: true, range: R(55, 103) },
  { id: 'viola', family: 'strings', name: 'Viyola', abbr: 'Vla.', clefs: ['alto'], program: 41, range: R(48, 91) },
  { id: 'violas', family: 'strings', name: 'Viyolalar', abbr: 'Vla.', clefs: ['alto'], program: 48, section: true, range: R(48, 91) },
  { id: 'cello', family: 'strings', name: 'Viyolonsel', abbr: 'Vc.', clefs: ['bass'], program: 42, range: R(36, 84) },
  { id: 'cellos', family: 'strings', name: 'Viyolonseller', abbr: 'Vc.', clefs: ['bass'], program: 48, section: true, range: R(36, 84) },
  { id: 'contrabass', family: 'strings', name: 'Kontrbas', abbr: 'Kb.', clefs: ['bass'], transpose: T(-12, -7), program: 43, range: R(28, 67) },
  { id: 'contrabasses', family: 'strings', name: 'Kontrbaslar', abbr: 'Kb.', clefs: ['bass'], transpose: T(-12, -7), program: 48, section: true, range: R(28, 67) },
  // tek partili eserlerin partisi
  { id: 'melodi', family: 'other', name: 'Melodi', abbr: '', clefs: ['treble'], program: 0 },
];

const BY_ID = new Map(INSTRUMENTS.map(i => [i.id, i]));
/** Çalgı tanımı (bilinmeyen kimlikte 'melodi') */
export function instrument(id) { return BY_ID.get(id) || BY_ID.get('melodi'); }

/** Çalgının partisyondaki sırası (aile sırası, sonra katalog sırası) */
export function scoreRank(id) {
  const ins = instrument(id);
  return FAMILIES.findIndex(f => f.id === ins.family) * 1000 + INSTRUMENTS.indexOf(ins);
}

// Davul setleri: porte yeri (yazılı diatonik basamak: oktav*7 + harf, Do = 0) → GM vurmalı tuşu (MuseScore'un
// varsayılan davul seti dizilişi). Listede olmayan yerde en yakın basamağın sesi çalar.
const KIT_COMMON = { 29: 44, 30: 35, 31: 36, 32: 43, 33: 41, 34: 45, 35: 38, 36: 48, 37: 50, 38: 51, 39: 42, 40: 49, 41: 57 };
const KITS = {
  common: KIT_COMMON,
  full: { ...KIT_COMMON, 28: 44, 42: 52, 43: 55 },
  min: { 31: 36, 35: 38, 37: 50, 33: 41, 39: 42, 40: 49, 38: 51 },
};
/**
 * Perdesiz vurmalının çalınan GM tuşu. d: yazılı diatonik basamak (porte yeri). Tek çizgili portede çizginin
 * üstündeki nota (varsa) tizi (high) çalar. Perdeli çalgıda null.
 */
export function drumKey(id, d) {
  const ins = instrument(id);
  if (!ins.unpitched) return null;
  if (ins.kit) {
    const map = KITS[ins.kit] || KIT_COMMON;
    let best = null, bd = Infinity;
    for (const k of Object.keys(map)) { const dd = Math.abs(k - d); if (dd < bd || (dd === bd && +k > best)) { bd = dd; best = +k; } }
    return map[best];
  }
  // tek çizgi orta çizginin yerindedir (Sol anahtarı yerleriyle Si4 = 34)
  return ins.high && d > 34 ? ins.high : ins.drum;
}
/** Partisyon bilgisi: aralık yazısı (ör. "Do4–Do7") */
const NOTE_TR = ['Do', 'Do♯', 'Re', 'Mi♭', 'Mi', 'Fa', 'Fa♯', 'Sol', 'Sol♯', 'La', 'Si♭', 'Si'];
export function rangeLabel(id) {
  const r = instrument(id).range;
  if (!r) return '';
  const nm = m => NOTE_TR[m % 12] + (Math.floor(m / 12) - 1);
  return `${nm(r[0])}–${nm(r[1])}`;
}
