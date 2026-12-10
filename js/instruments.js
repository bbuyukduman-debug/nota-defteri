// Çalgı kataloğu: çok partili eserlerde partilerin çalgısı (ad, kısa ad, anahtarlar, göçürme, MIDI sesi).
// Göçürme MusicXML'deki gibidir: yazılan ses + chromatic yarım ses = duyulan ses (diatonic: harf basamağı).
// Notalar yazıldığı gibi saklanır; göçürme yalnızca çalarken, MIDI'de ve MusicXML'de uygulanır.
// program: General MIDI çalgı numarası (0'dan). family: partisyon sırası için çalgı ailesi.

export const FAMILIES = [
  { id: 'woodwind', name: 'Ahşap üflemeliler' },
  { id: 'brass', name: 'Bakır üflemeliler' },
  { id: 'perc', name: 'Vurmalılar' },
  { id: 'keys', name: 'Tuşlu ve telli' },
  { id: 'voice', name: 'Sesler' },
  { id: 'turkish', name: 'Türk mûsikîsi çalgıları' },
  { id: 'strings', name: 'Yaylılar' },
  { id: 'other', name: 'Diğer' },
];

const T = (chromatic, diatonic) => ({ chromatic, diatonic });

export const INSTRUMENTS = [
  // ahşap üflemeliler
  { id: 'piccolo', family: 'woodwind', name: 'Pikolo', abbr: 'Pk.', clefs: ['treble'], transpose: T(12, 7), program: 72 },
  { id: 'flute', family: 'woodwind', name: 'Flüt', abbr: 'Fl.', clefs: ['treble'], program: 73 },
  { id: 'oboe', family: 'woodwind', name: 'Obua', abbr: 'Ob.', clefs: ['treble'], program: 68 },
  { id: 'english-horn', family: 'woodwind', name: 'İngiliz kornosu', abbr: 'İ.K.', clefs: ['treble'], transpose: T(-7, -4), program: 69 },
  { id: 'clarinet-bb', family: 'woodwind', name: 'Klarnet (Si♭)', abbr: 'Kl.', clefs: ['treble'], transpose: T(-2, -1), program: 71 },
  { id: 'clarinet-a', family: 'woodwind', name: 'Klarnet (La)', abbr: 'Kl.', clefs: ['treble'], transpose: T(-3, -2), program: 71 },
  { id: 'bass-clarinet', family: 'woodwind', name: 'Bas klarnet', abbr: 'B.Kl.', clefs: ['treble'], transpose: T(-14, -8), program: 71 },
  { id: 'bassoon', family: 'woodwind', name: 'Fagot', abbr: 'Fg.', clefs: ['bass'], program: 70 },
  { id: 'contrabassoon', family: 'woodwind', name: 'Kontrfagot', abbr: 'K.Fg.', clefs: ['bass'], transpose: T(-12, -7), program: 70 },
  { id: 'alto-sax', family: 'woodwind', name: 'Alto saksafon', abbr: 'A.Sks.', clefs: ['treble'], transpose: T(-9, -5), program: 65 },
  { id: 'tenor-sax', family: 'woodwind', name: 'Tenor saksafon', abbr: 'T.Sks.', clefs: ['treble'], transpose: T(-14, -8), program: 66 },
  // bakır üflemeliler
  { id: 'horn-f', family: 'brass', name: 'Korno (Fa)', abbr: 'Kr.', clefs: ['treble'], transpose: T(-7, -4), program: 60 },
  { id: 'trumpet-bb', family: 'brass', name: 'Trompet (Si♭)', abbr: 'Tr.', clefs: ['treble'], transpose: T(-2, -1), program: 56 },
  { id: 'trumpet-c', family: 'brass', name: 'Trompet (Do)', abbr: 'Tr.', clefs: ['treble'], program: 56 },
  { id: 'trombone', family: 'brass', name: 'Trombon', abbr: 'Trb.', clefs: ['bass'], program: 57 },
  { id: 'bass-trombone', family: 'brass', name: 'Bas trombon', abbr: 'B.Trb.', clefs: ['bass'], program: 57 },
  { id: 'tuba', family: 'brass', name: 'Tuba', abbr: 'Tb.', clefs: ['bass'], program: 58 },
  // vurmalılar (perdesiz vurmalılar ileride)
  { id: 'timpani', family: 'perc', name: 'Timpani', abbr: 'Tim.', clefs: ['bass'], program: 47 },
  { id: 'glockenspiel', family: 'perc', name: 'Glockenspiel', abbr: 'Glk.', clefs: ['treble'], transpose: T(24, 14), program: 9 },
  { id: 'xylophone', family: 'perc', name: 'Ksilofon', abbr: 'Ksl.', clefs: ['treble'], transpose: T(12, 7), program: 13 },
  // tuşlu ve telli
  { id: 'piano', family: 'keys', name: 'Piyano', abbr: 'Pya.', clefs: ['treble', 'bass'], program: 0 },
  { id: 'celesta', family: 'keys', name: 'Çelesta', abbr: 'Çel.', clefs: ['treble', 'bass'], transpose: T(12, 7), program: 8 },
  { id: 'harp', family: 'keys', name: 'Arp', abbr: 'Arp', clefs: ['treble', 'bass'], program: 46 },
  { id: 'organ', family: 'keys', name: 'Org', abbr: 'Org', clefs: ['treble', 'bass'], program: 19 },
  { id: 'guitar', family: 'keys', name: 'Gitar', abbr: 'Gt.', clefs: ['treble'], transpose: T(-12, -7), program: 24 },
  // sesler
  { id: 'soprano', family: 'voice', name: 'Soprano', abbr: 'S.', clefs: ['treble'], program: 52 },
  { id: 'alto-voice', family: 'voice', name: 'Alto', abbr: 'A.', clefs: ['treble'], program: 52 },
  { id: 'tenor-voice', family: 'voice', name: 'Tenor', abbr: 'T.', clefs: ['treble'], transpose: T(-12, -7), program: 52 },
  { id: 'bass-voice', family: 'voice', name: 'Bas', abbr: 'B.', clefs: ['bass'], program: 52 },
  { id: 'voice', family: 'voice', name: 'Ses', abbr: 'Ses', clefs: ['treble'], program: 52 },
  // kapalı partisyon: bir portede iki ses (1. ses sap yukarı, 2. ses sap aşağı)
  { id: 'women', family: 'voice', name: 'Soprano, Alto', abbr: 'S. A.', clefs: ['treble'], program: 52 },
  { id: 'men', family: 'voice', name: 'Tenor, Bas', abbr: 'T. B.', clefs: ['bass'], program: 52 },
  // Türk mûsikîsi çalgıları: ahenk göçürmesi yapılmaz, yazıldığı gibi çalınır
  { id: 'ney', family: 'turkish', name: 'Ney', abbr: 'Ney', clefs: ['treble'], program: 73 },
  { id: 'kemence', family: 'turkish', name: 'Kemençe', abbr: 'Kmç.', clefs: ['treble'], program: 110 },
  { id: 'tanbur', family: 'turkish', name: 'Tanbur', abbr: 'Tnb.', clefs: ['treble'], program: 105 },
  { id: 'ud', family: 'turkish', name: 'Ud', abbr: 'Ud', clefs: ['treble'], program: 105 },
  { id: 'kanun', family: 'turkish', name: 'Kanun', abbr: 'Knn.', clefs: ['treble'], program: 15 },
  { id: 'klasik-keman', family: 'turkish', name: 'Keman', abbr: 'Kmn.', clefs: ['treble'], program: 40 },
  // yaylılar
  { id: 'violin', family: 'strings', name: 'Keman', abbr: 'Kmn.', clefs: ['treble'], program: 40 },
  { id: 'viola', family: 'strings', name: 'Viyola', abbr: 'Vla.', clefs: ['alto'], program: 41 },
  { id: 'cello', family: 'strings', name: 'Viyolonsel', abbr: 'Vc.', clefs: ['bass'], program: 42 },
  { id: 'contrabass', family: 'strings', name: 'Kontrbas', abbr: 'Kb.', clefs: ['bass'], transpose: T(-12, -7), program: 43 },
  // tek partili eserlerin partisi
  { id: 'melodi', family: 'other', name: 'Melodi', abbr: '', clefs: ['treble'], program: 0 },
];

const BY_ID = new Map(INSTRUMENTS.map(i => [i.id, i]));
/** Çalgı tanımı (bilinmeyen kimlikte 'melodi') */
export function instrument(id) { return BY_ID.get(id) || BY_ID.get('melodi'); }
