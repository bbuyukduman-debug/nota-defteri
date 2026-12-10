// Çalgı tınıları: her parti, çalgısına göre bir sentez tınısıyla çalınır (indirme yok, çevrimdışı).
// Burada yalnızca saf hesaplar var (hangi parti hangi tını, telli çalgılar için Karplus-Strong dalgası);
// sesin kendisini audio.js kurar. Koma perdeleri kesirli MIDI sayısıyla tam Hz'de çalınır.

import { instrument } from './instruments.js';
import { partProgram, playsParts, partOf } from './parts.js';

/** Tınılar: id → { name, kind } (kind: sesi audio.js'de hangi yöntemin kurduğu) */
export const TIMBRES = {
  piano: { name: 'Piyano', kind: 'piano' },
  organ: { name: 'Org', kind: 'organ' },
  mallet: { name: 'Tokmaklı (çelesta, ksilofon)', kind: 'mallet' },
  glock: { name: 'Glockenspiel', kind: 'mallet' },
  timpani: { name: 'Timpani', kind: 'timpani' },
  guitar: { name: 'Gitar', kind: 'pluck' },
  'bass-guitar': { name: 'Bas gitar', kind: 'pluck' },
  banjo: { name: 'Banjo', kind: 'pluck' },
  ukulele: { name: 'Ukulele', kind: 'pluck' },
  harpsichord: { name: 'Harpsichord', kind: 'pluck' },
  drums: { name: 'Vurmalılar (perdesiz)', kind: 'drum' },
  kazoo: { name: 'Kazoo', kind: 'reed' },
  harp: { name: 'Arp', kind: 'pluck' },
  pizz: { name: 'Pizzicato', kind: 'pluck' },
  ud: { name: 'Ud', kind: 'pluck' },
  tanbur: { name: 'Tanbur', kind: 'pluck' },
  kanun: { name: 'Kanun', kind: 'pluck' },
  violin: { name: 'Keman', kind: 'bowed' },
  'violin-ens': { name: 'Keman grubu', kind: 'bowed' },
  viola: { name: 'Viyola', kind: 'bowed' },
  cello: { name: 'Viyolonsel', kind: 'bowed' },
  contrabass: { name: 'Kontrbas', kind: 'bowed' },
  strings: { name: 'Yaylılar topluluğu', kind: 'bowed' },
  kemence: { name: 'Kemençe', kind: 'bowed' },
  flute: { name: 'Flüt', kind: 'wind' },
  ney: { name: 'Ney', kind: 'wind' },
  oboe: { name: 'Obua', kind: 'reed' },
  clarinet: { name: 'Klarnet', kind: 'reed' },
  bassoon: { name: 'Fagot', kind: 'reed' },
  sax: { name: 'Saksafon', kind: 'reed' },
  brass: { name: 'Bakır', kind: 'brass' },
  trumpet: { name: 'Trompet', kind: 'brass' },
  trombone: { name: 'Trombon', kind: 'brass' },
  tuba: { name: 'Tuba', kind: 'brass' },
  horn: { name: 'Korno', kind: 'brass' },
  choir: { name: 'Koro (aa)', kind: 'choir' },
};

/**
 * Gerçek kayıtlarla çalan tınılar: tını → örnek seti (sounds/<set>/). Set inene kadar ya da inemezse sentezle çalar.
 * Kemençe için şimdilik keman kayıtları, kemençenin genizden gelen gövdesine benzeten süzgeçle (gerçek kemençe
 * kayıtları bulununca kendi setine geçer).
 */
export const SAMPLE_SETS = {
  piano: 'piano', harp: 'harp', glock: 'glock',
  violin: 'violin', kemence: 'violin', 'violin-ens': 'violin-ens', strings: 'violin-ens', viola: 'viola', cello: 'cello', contrabass: 'contrabass',
  flute: 'flute', oboe: 'oboe', clarinet: 'clarinet', bassoon: 'bassoon',
  horn: 'horn', trumpet: 'trumpet', brass: 'trumpet', trombone: 'trombone', tuba: 'tuba',
  timpani: 'timpani', drums: 'cymbals', // perdesiz vurmalılarda yalnız ziller kayıttan, ötekiler sentez
};
/** Tınıların gerektirdiği örnek setleri (tekrarsız) */
export function setsFor(timbres) {
  return [...new Set(Object.values(timbres || {}).map(t => SAMPLE_SETS[t]).filter(Boolean))];
}

// Türk mûsikîsi çalgıları GM'de yok: MIDI'deki yaklaşık sesinden (ney→flüt, ud→banjo) değil, kendi tınısından çalar
const BY_INSTR = { ney: 'ney', ud: 'ud', tanbur: 'tanbur', kanun: 'kanun', kemence: 'kemence', 'klasik-keman': 'violin',
  banjo: 'banjo', ukulele: 'ukulele', harpsichord: 'harpsichord', kazoo: 'kazoo' };

/** General MIDI program numarasından (0'dan) tını */
export function timbreOfProgram(p) {
  if (p <= 7) return 'piano';
  if (p === 15) return 'kanun'; // santur: en yakın tını
  if (p === 9) return 'glock';
  if (p <= 15) return 'mallet';
  if (p <= 23) return 'organ';
  if (p <= 31) return 'guitar';
  if (p <= 39) return 'bass-guitar';
  if (p === 40 || p === 110) return 'violin';
  if (p === 41) return 'viola';
  if (p === 42) return 'cello';
  if (p === 43) return 'contrabass';
  if (p === 45) return 'pizz';
  if (p === 46) return 'harp';
  if (p === 47) return 'timpani';
  if (p <= 51 || p === 44) return 'strings';
  if (p <= 55) return 'choir';
  if (p === 60) return 'horn';
  if (p === 56) return 'trumpet';
  if (p === 57) return 'trombone';
  if (p === 58) return 'tuba';
  if (p <= 63) return 'brass';
  if (p <= 67) return 'sax';
  if (p === 68 || p === 69) return 'oboe';
  if (p === 70) return 'bassoon';
  if (p === 71) return 'clarinet';
  if (p <= 79) return 'flute';
  if (p >= 104 && p <= 108) return 'ud';
  return 'piano';
}

/** Partinin tınısı: elle seçilmiş ses (part.program) önce, sonra Türk çalgıları, sonra çalgının GM sesi */
// yaylılar topluluğu sesi (GM 48–51) seçilmiş yaylı partisi: kendi grubunun kaydıyla
const SECTION = { violin: 'violin-ens', viola: 'viola', cello: 'cello', contrabass: 'contrabass', violins: 'violin-ens', violas: 'viola', cellos: 'cello', contrabasses: 'contrabass' };
export function timbreOf(part) {
  if (!part) return 'piano';
  const ins = instrument(part.instr);
  if (ins.unpitched) return 'drums';
  // elle başka ses seçilmemişse (program yok ya da çalgının kendi sesi) çalgının kendi tınısı
  if ((part.program == null || part.program === ins.program) && BY_INSTR[part.instr]) return BY_INSTR[part.instr];
  const t = timbreOfProgram(partProgram(part));
  if (t === 'strings' && SECTION[part.instr]) return SECTION[part.instr];
  return t;
}

/** Belgenin partilerine tını haritası (parti id → tını); partisiz çalınan eserde boş (piyano) */
export function timbreMap(doc) {
  const m = {};
  if (!playsParts(doc)) return m;
  for (const p of doc.parts) m[p.id] = timbreOf(p);
  return m;
}

/** Portedeki notanın tınısı (yazarken duyulan ses) */
export function timbreAtStaff(doc, staff) {
  return playsParts(doc) ? timbreOf(partOf(doc, staff || 0)) : 'piano';
}

// Telli çalgılar: Karplus-Strong. t60: sesin 60 dB sönme süresi (saniye, La4'te; pesler daha uzun sürer),
// bright: 0 (yumuşak) – 1 (parlak); pos: mızrabın telin neresine vurduğu (0–0.5); course: aynı perdede kaç tel (çift tel)
export const PLUCK = {
  // body: gövde rezonansları [Hz, Q, dB]; lp: üst sınır (Hz); pick: mızrap/tırnak tıkırtısı
  guitar: { t60: 3, bright: 0.45, pos: 0.18, course: 1, gain: 0.9, body: [[110, 1, 3], [2500, 1, 2]], lp: 7000, pick: 0.04 },
  harp: { t60: 3.5, bright: 0.3, pos: 0.5, course: 1, gain: 0.9, body: [[200, 1, 2]], lp: 6000, pick: 0 },
  pizz: { t60: 0.35, bright: 0.35, pos: 0.25, course: 1, gain: 1.1, body: [[300, 1, 3]], lp: 5000, pick: 0 },
  // ud: perdesiz, kalın gövdeli, sıcak; mızrap sesi belirgin, tiz harmonikler çabuk söner
  ud: { t60: 2.4, bright: 0.3, pos: 0.12, course: 2, gain: 1, body: [[130, 1, 5], [380, 1.2, 4], [1600, 1.5, -3]], lp: 3800, pick: 0.12 },
  // tanbur: uzun ince sap, ince tel, uzun ve parlak tınlama
  tanbur: { t60: 4.5, bright: 0.75, pos: 0.08, course: 1, gain: 0.85, body: [[260, 1, 2], [2400, 1.5, 4]], lp: 9000, pick: 0.08 },
  // kanun: üç telli dizi, parlak; tırnak (mızrap) vuruşu
  'bass-guitar': { t60: 2.5, bright: 0.25, pos: 0.2, course: 1, gain: 1.1, body: [[80, 1, 4]], lp: 2500, pick: 0.03 },
  banjo: { t60: 0.9, bright: 0.8, pos: 0.1, course: 1, gain: 0.9, body: [[500, 1, 6], [2200, 1.5, 4]], lp: 8000, pick: 0.12 },
  ukulele: { t60: 1.2, bright: 0.5, pos: 0.2, course: 1, gain: 0.95, body: [[400, 1, 4], [2000, 1.5, 2]], lp: 6000, pick: 0.03 },
  harpsichord: { t60: 2, bright: 0.9, pos: 0.07, course: 2, gain: 0.8, body: [[250, 1, 2], [3000, 1.5, 3]], lp: 9000, pick: 0.08 },
  kanun: { t60: 4, bright: 0.85, pos: 0.15, course: 3, gain: 0.85, body: [[350, 1, 3], [2200, 1.5, 3]], lp: 7500, pick: 0.1 },
};

/** Basit, tekrarlanabilir rastgele sayı (testlerde aynı dalga çıksın) */
function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296 * 2 - 1; };
}

/**
 * Karplus-Strong tel sesi: tamsayı N örnek uzunluğunda gecikme + iki noktalı süzgeç. Temel frekans pluckFreq ile
 * hesaplanır; istenen perdeye çalarken playbackRate ile tam oturtulur, böylece komalar kusursuz olur.
 * Döndürür: { data: Float32Array (len örnek), freq }
 */
export function pluckWave(sr, N, len, opt = {}) {
  const { t60 = 2, bright = 0.5, pos = 0.15, seed = N } = opt;
  const b = 0.5 - 0.35 * bright;
  const f = pluckFreq(sr, N, b);
  const loss = Math.pow(0.001, 1 / Math.max(1, f * t60 * Math.pow(440 / f, 0.35)));
  const out = new Float32Array(len);
  const buf = new Float32Array(N + 2);
  const r = rng(seed * 2654435761);
  // uyarım: gürültü + mızrap yeri (tarak süzgeci) + yumuşatma (parlaklığa göre)
  let prev = 0;
  const smooth = 0.15 + 0.6 * bright;
  for (let i = 0; i < N; i++) { const v = r(); prev = prev + smooth * (v - prev); buf[i] = prev; }
  const d = Math.max(1, Math.round(pos * N));
  const ex = Float32Array.from(buf.subarray(0, N));
  for (let i = 0; i < N; i++) buf[i] = ex[i] - ex[(i + N - d) % N];
  let mean = 0; for (let i = 0; i < N; i++) mean += buf[i]; mean /= N;
  let peak = 0; for (let i = 0; i < N; i++) { buf[i] -= mean; peak = Math.max(peak, Math.abs(buf[i])); }
  if (peak > 0) for (let i = 0; i < N; i++) buf[i] /= peak;
  // döngü: halka tampon
  const ring = new Float32Array(N);
  ring.set(buf.subarray(0, N));
  let w = 0, last = ring[N - 1];
  for (let n = 0; n < len; n++) {
    const cur = ring[w];
    out[n] = cur;
    const y = loss * ((1 - b) * cur + b * last);
    last = cur;
    ring[w] = y;
    w = (w + 1) % N;
  }
  return { data: out, freq: f };
}

/**
 * Döngünün temel frekansı: N örneklik gecikme + süzgecin (1-b) + b·z⁻¹ temel frekanstaki faz gecikmesi.
 * b: parlaklık ağırlığı (0.5 en yumuşak; küçük b üst harmonikleri daha uzun tutar)
 */
export function pluckFreq(sr, N, b) {
  let w = 2 * Math.PI / (N + b);
  for (let i = 0; i < 6; i++) {
    const tau = Math.atan2(b * Math.sin(w), (1 - b) + b * Math.cos(w)) / w;
    w = 2 * Math.PI / (N + tau);
  }
  return w * sr / (2 * Math.PI);
}

/** Perde için gecikme uzunluğu (tamsayı; çalarken hız oranı freq/pluckFreq ile ince ayar) */
export function pluckPeriod(sr, freq) { return Math.max(8, Math.floor(sr / freq)); }

// ---------- legato ----------
/** Yay, nefes ve sesle çalınan tınılar: art arda notalar yeniden basılmadan bağlanır */
export const LEGATO_KINDS = new Set(['bowed', 'wind', 'reed', 'brass', 'choir']);
export const isLegato = timbre => !!TIMBRES[timbre] && LEGATO_KINDS.has(TIMBRES[timbre].kind);

/**
 * Çalınacak sesleri legato cümlelerine ayırır. Legato tınılı partide, bir nota bir öncekinin bittiği yerde
 * (çalınış boşluğu notanın %8'inden az) başlıyorsa aynı cümleye girer: tek ses, perde notadan notaya geçer.
 * Staccato (kısa çalınan), akor, iki sesin aynı anda başlayan notaları ve glissandolu notalar ayrı basılır.
 * notes: performNotes().notes; timbres: parti id → tını. Döndürür: [{ notes: [...], end }]
 */
export function legatoLines(notes, timbres = {}) {
  const lines = [];
  const byPart = new Map();
  for (const n of notes) {
    if (!byPart.has(n.part)) byPart.set(n.part, []);
    byPart.get(n.part).push(n);
  }
  for (let [part, ns] of byPart) {
    if (!isLegato(timbres[part] || 'piano')) { for (const n of ns) lines.push({ notes: [n], end: n.start + n.dur }); continue; }
    // pizz. (notaya özgü tını) ve tremolo tekrarları her seferinde yeniden basılır
    for (const n of ns) if (n.timbre || n.rep) lines.push({ notes: [n], end: n.start + n.dur });
    ns = ns.filter(n => !n.timbre && !n.rep);
    const sorted = ns.slice().sort((a, b) => a.start - b.start);
    const together = n => sorted.some(m => m !== n && Math.abs(m.start - n.start) < 0.005);
    const open = [];
    for (const n of sorted) {
      if (n.glide || together(n)) { lines.push({ notes: [n], end: n.start + n.dur }); continue; }
      const ln = open.find(l => {
        const last = l.notes[l.notes.length - 1];
        const span = n.start - last.start, gap = n.start - l.end;
        return span > 0.005 && gap >= -0.03 && gap <= 0.02 + 0.08 * span;
      });
      if (ln) { ln.notes.push(n); ln.end = Math.max(ln.end, n.start + n.dur); }
      else { const l = { notes: [n], end: n.start + n.dur }; open.push(l); lines.push(l); }
    }
  }
  return lines;
}
