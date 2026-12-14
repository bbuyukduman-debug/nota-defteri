// "Kendini tanıt": kişi örnek notadaki işaretleri gerçek portede tek tek yazar; uygulama
//  1) yanlış tanınan arıza/sus/rakam yazımlarını kişisel şablon olarak öğrenir,
//  2) kişinin ölçülerini (dolu baş karalaması, sap boyu, nokta iriliği) çıkarıp tanıyıcı eşiklerini ayarlar,
//  3) bir işaretin çizgileri arasındaki duraklamaya göre "tanıma bekleme" süresini ayarlar.
// Her şey cihazda kalır (nd.profile, nd.templates).
import { decompose } from './recognizer.js';
import { refSvg, rhythmRefSvg, rhythmMatches } from './collect.js';

const ACC_NAMES = {
  b1: 'Koma bemolü', flat: 'Küçük mücenneb bemolü (♭)', b4: 'Bakiye bemolü', b8: 'Büyük mücenneb bemolü', natural: 'Natürel',
  d1: 'Koma diyezi', sharp: 'Bakiye diyezi (♯)', d5: 'Küçük mücenneb diyezi', d8: 'Büyük mücenneb diyezi',
};

// type: note | acc | rest | group | timesig | bar
export const CALIB_ITEMS = [
  { id: 'note_w', type: 'note', dur: 'w', name: 'Birlik nota' },
  { id: 'note_h_up', type: 'note', dur: 'h', name: 'İkilik nota' },
  { id: 'note_q_up', type: 'note', dur: 'q', name: 'Dörtlük nota — sap yukarı' },
  { id: 'note_q_down', type: 'note', dur: 'q', name: 'Dörtlük nota — sap aşağı' },
  { id: 'note_8_up', type: 'note', dur: '8', name: 'Sekizlik nota (bayraklı)' },
  { id: 'note_16_up', type: 'note', dur: '16', name: 'Onaltılık nota (iki bayrak)' },
  { id: 'r_8d_flag', type: 'group', name: 'Noktalı sekizlik' },
  { id: 'r_8x2', type: 'group', name: 'İki sekizlik, kirişli' },
  { id: 'r_16x4', type: 'group', name: 'Dört onaltılık, kirişli' },
  { id: 'r_8_16_16', type: 'group', name: 'Sekizlik + iki onaltılık' },
  { id: 'r_8d_16', type: 'group', name: 'Noktalı sekizlik + onaltılık' },
  { id: 'rest_q', type: 'rest', dur: 'q', name: 'Dörtlük sus' },
  { id: 'rest_8', type: 'rest', dur: '8', name: 'Sekizlik sus' },
  { id: 'rest_16', type: 'rest', dur: '16', name: 'Onaltılık sus' },
  { id: 'rest_w', type: 'rest', dur: 'w', name: 'Birlik sus', hint: '4. çizgiden (üstten 2.) sarkan dolu dikdörtgen' },
  { id: 'rest_h', type: 'rest', dur: 'h', name: 'İkilik sus', hint: '3. çizginin üstüne oturan dolu dikdörtgen' },
  ...Object.entries(ACC_NAMES).map(([acc, name]) => ({ id: 'acc_' + acc, type: 'acc', acc, name: name + ' + nota', hint: 'Arızayı ve sağına bir dörtlük notayı yazın' })),
  ...[[9, 8], [10, 8], [5, 8], [7, 8], [3, 4], [6, 8], [2, 4]].map(([a, b]) => ({ id: `ts_${a}_${b}`, type: 'timesig', num: a, den: b, name: `Ölçü ${a}/${b}`, hint: 'Satır başındaki "ölçü" alanına, iki rakam alt alta' })),
  { id: 'bar_single', type: 'bar', kind: 'single', name: 'Ölçü çizgisi' },
  { id: 'bar_repEnd', type: 'bar', kind: 'repEnd', name: 'Tekrar sonu', hint: 'İki nokta ve çizgi (:|)' },
];

export function calibRef(item) {
  return item.type === 'group' ? rhythmRefSvg(item.id) : refSvg(item.id, { withNote: item.type === 'acc' });
}

/** Portedeki sonuç hedefle aynı mı? syms: geçici porte sembolleri */
export function calibMatches(item, syms) {
  const notes = syms.filter(s => s.type === 'note').sort((a, b) => a.x - b.x);
  const rests = syms.filter(s => s.type === 'rest'), other = syms.filter(s => !['note', 'rest', 'keysig'].includes(s.type));
  switch (item.type) {
    case 'note': return notes.length === 1 && !rests.length && !other.length && notes[0].dur === item.dur && !notes[0].dots;
    case 'group': return !rests.length && !other.length && rhythmMatches(item.id, notes);
    case 'rest': return rests.length === 1 && !notes.length && rests[0].dur === item.dur;
    case 'acc': return notes.length === 1 && notes[0].heads.some(h => h.acc === item.acc);
    case 'timesig': return other.some(s => s.type === 'timesig' && s.num === item.num && s.den === item.den);
    case 'bar': return other.some(s => s.type === 'bar' && s.kind === item.kind) && !notes.length;
  }
  return false;
}

/** Bu adımın ne olarak tanındığı (rapor için kısa metin) */
export function describeResult(syms) {
  const DN = { w: '1', h: '1/2', q: '1/4', '8': '1/8', '16': '1/16', '32': '1/32' };
  const parts = syms.slice().sort((a, b) => a.x - b.x).map(s =>
    s.type === 'note' ? DN[s.dur] + (s.dots ? '.' : '') + (s.tuplet ? '³' : '') + (s.heads.some(h => h.acc) ? ' ' + s.heads.map(h => h.acc).filter(Boolean).join('/') : '') + (s.graces && s.graces.length ? ' +çarpma' : '') + (s.orn ? ' ' + s.orn : '') + (s.tie ? ' bağ' : '')
      : s.type === 'rest' ? DN[s.dur] + ' sus' : s.type === 'timesig' ? `${s.num}/${s.den}` : s.type === 'bar' ? 'çizgi ' + s.kind
      : s.type === 'keysig' ? 'donanım ' + s.accs.map(a => a.p + ':' + a.acc).join(',') : s.type === 'slur' ? 'legato' : s.type === 'volta' ? `${s.n}. son` : s.type === 'nav' ? (s.kind === 'segno' ? 'senyö' : s.kind === 'coda' ? 'coda' : s.kind === 'dc' ? 'D.C.' : (s.text || 'Son')) : s.type);
  const beams = new Set(syms.filter(s => s.type === 'note' && s.beam).map(s => s.beam)).size;
  if (beams) parts.push(`(${beams} kiriş grubu)`);
  return parts.join(' ') || '—';
}

/**
 * Yanlış tanınan bir denemeden kişisel şablon(lar) çıkar. strokes: [{pts:[[x,y]...]}], syms: tanınan semboller
 * Döndürür: [{ name, strokes }] (yalnız şablonla tanınan sınıflar: arıza, sus, tek rakam)
 */
export function templatesFromAttempt(item, strokes, syms, zones) {
  const S = strokes.map(s => s.pts.map(([x, y]) => ({ x, y })));
  if (!S.length || S.length > 6) return [];
  const box = st => { const xs = st.map(p => p.x), ys = st.map(p => p.y); return { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys), cx: (Math.min(...xs) + Math.max(...xs)) / 2, cy: (Math.min(...ys) + Math.max(...ys)) / 2 }; };
  const all = box(S.flat());
  // akla yatkınlık: kişi sorulan işaret yerine başka bir şey yazmışsa (ör. nota) onu öğrenme
  const notes = syms.filter(s => s.type === 'note');
  if (item.type === 'rest') {
    const name = { q: 'qrest', '8': 'erest', '16': 'srest', '32': 'trest' }[item.dur];
    if (!name || notes.length || all.maxY - all.minY < 1.0 || all.maxY - all.minY > 4.5 || all.maxX - all.minX > 2.5) return [];
    return [{ name, strokes: S }];
  }
  if (item.type === 'acc') {
    // arıza çizgileri: notanın başının solundakiler; nota tanınmış olmalı
    if (notes.length !== 1) return [];
    const noteX = notes[0].x;
    const acc = S.filter(st => { const b = box(st); return b.maxX < noteX - 0.25 && b.cx < noteX - 0.6; });
    if (!acc.length) return [];
    const ab = box(acc.flat());
    if (ab.maxY - ab.minY < 1.0 || ab.maxY - ab.minY > 4.5 || ab.maxX - ab.minX > 2.2) return [];
    return [{ name: item.acc, strokes: acc }];
  }
  if (item.type === 'timesig') {
    // tek rakamlı pay/payda: ölçü alanındaki üst ve alt yarı çizgileri
    if (!zones || all.maxX > zones.timeEnd + 0.5 || notes.length) return [];
    const out = [];
    const up = S.filter(st => box(st).cy < 2), lo = S.filter(st => box(st).cy >= 2);
    if (String(item.num).length === 1 && up.length) out.push({ name: 'n' + item.num, strokes: up });
    if (String(item.den).length === 1 && lo.length) out.push({ name: 'n' + item.den, strokes: lo });
    return out;
  }
  return [];
}

const ratio = p => p.f.L / (Math.PI * (p.f.w + p.f.h) / 2 || 1);
const med = a => { const s = a.slice().sort((x, y) => x - y); return s.length ? s[s.length >> 1] : null; };
const pct = (a, q) => { const s = a.slice().sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(q * s.length))] : null; };
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/**
 * Kişisel ölçüler. results: [{ item, strokes, ok }] (her adımın son denemesi)
 * Döndürür: { fill, stemMin, dotMax, delay, n, measured: {...} } — ölçülemeyen değer null
 */
export function computeProfile(results, currentDelay) {
  const filledR = [], hollowR = [], stems = [], dots = [], gaps = [];
  for (const r of results) {
    const S = r.strokes.map(s => s.pts.map(([x, y]) => ({ x, y })));
    const prims = S.flatMap((st, i) => decompose(st, i));
    const heads = prims.filter(p => p.kind === 'head' && p.f.maxDim >= 0.35 && p.f.maxDim <= 1.6);
    const isNoteLike = r.item.type === 'note' || r.item.type === 'group' || r.item.type === 'acc';
    if (isNoteLike) {
      const hollow = r.item.type === 'note' && (r.item.dur === 'w' || r.item.dur === 'h');
      // noktalı ritimde nokta da "baş" görünebilir: en büyükleri al
      const big = heads.filter(h => h.f.maxDim >= 0.45);
      for (const h of big) (hollow ? hollowR : filledR).push(ratio(h));
      for (const v of prims.filter(p => p.kind === 'vline')) stems.push(v.box.h);
      // nokta: noktalı hedeflerde, en sağdaki küçük leke
      if (/8d|16d|qd/.test(r.item.id)) {
        const small = prims.filter(p => p.f.maxDim < 0.8 && p.f.maxDim >= 0.08 && p.kind !== 'vline');
        if (small.length) dots.push(Math.max(...small.map(p => p.f.maxDim)));
      }
    }
    // tek işaretlik adımlarda çizgiler arası duraklama (aynı işaretin parçaları)
    if (['note', 'rest', 'bar'].includes(r.item.type) && r.strokes.length > 1) {
      const st = r.strokes.slice().sort((a, b) => a.t0 - b.t0);
      for (let i = 1; i < st.length; i++) if (st[i].t0 && st[i - 1].t1) gaps.push(st[i].t0 - st[i - 1].t1);
    }
  }
  const measured = {
    filled: filledR.length ? +pct(filledR, 0.1).toFixed(2) : null,
    hollow: hollowR.length ? +pct(hollowR, 0.9).toFixed(2) : null,
    stem: stems.length ? +med(stems).toFixed(2) : null,
    dot: dots.length ? +pct(dots, 0.9).toFixed(2) : null,
    gap: gaps.length ? Math.round(pct(gaps, 0.9)) : null,
  };
  // dolu baş eşiği: boş başların üstü ile dolu başların altı arasında
  let fill = null;
  if (measured.filled != null && measured.hollow != null && measured.filled > measured.hollow) fill = clamp((measured.filled + measured.hollow) / 2, 1.05, 1.5);
  else if (measured.filled != null) fill = clamp(measured.filled - 0.05, 1.05, 1.5);
  const stemMin = measured.stem != null ? clamp(0.6 * measured.stem, 1.0, 2.0) : null;
  const dotMax = measured.dot != null ? clamp(1.25 * measured.dot, 0.5, 0.9) : null;
  // bekleme: aynı işaretin çizgileri arasındaki en uzun olağan duraklama + pay; en az şimdiki kadar kısa değil
  // bekleme: aynı işaretin çizgileri arasındaki uzun duraklama + pay; birden çok kısaltılmaz (kirişler, notalar ayrılmasın)
  const delay = measured.gap != null ? Math.round(clamp(measured.gap + 250, Math.max(500, currentDelay - 100), 1500) / 50) * 50 : currentDelay;
  return { fill: fill != null ? +fill.toFixed(2) : null, stemMin: stemMin != null ? +stemMin.toFixed(2) : null, dotMax: dotMax != null ? +dotMax.toFixed(2) : null, delay, measured, n: results.length, date: Date.now() };
}
