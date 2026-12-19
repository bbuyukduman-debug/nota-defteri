// Notaların temiz (basılı) görünümünü SVG olarak çizer. Tüm ölçüler porte aralığı birimindedir.

import { HEAD_RX, yFromPos } from './recognizer.js';
import { ACCS, glyphSvg, ornAccs, accExtent, ORN_ACC_K } from './accidentals.js';
import { ORN_GLYPHS, ORN_W, SEGNO_GLYPH } from './glyphs.js';
import { checkMeasures, courtesyAccs } from './measures.js';
import { getLyric, verseCount, verseStarts } from './lyrics.js';
import { isHeaderKeysig, clefAt, keysigAt, moveKeyAccs, autoFinalBar, textRole, SPANS, spanEnd, OTTAVA_LABELS, isMultiDoc, tsTotalW, secondaryBreaks } from './model.js';
import { partOf, partName, staffRows } from './parts.js';
import { chordDisplay } from './chords.js';
import { USER_CLEFS } from './userclefs.js';
import { COMPOSER_CLEFS } from './composerclefs.js';
import { drawKind } from './clefdraw.js';
import { PRINTED_CLEFS } from './printedclefs.js';

const GRACE_K = 0.62;   // çarpma notası boyu
const GRACE_STEP = 1.35; // çarpmalar arası

export const SYS_H = 16.5;    // bir porte satırının yüksekliği (14.12: tiz ek çizgili notalar ve üstlerindeki üçleme rakamına yer, 13 → 16.5)
export const STAFF_TOP = 8;   // satır içinde üst çizginin konumu (14.12: 4.5 → 8, üç ek çizgili nota + üçleme rakamı sığsın)
export const VERSE_GAP = 1.8; // güfte kıtaları arası dikey aralık
const STEM_LEN = 3.5;
const BEAM_COUNT = { '8': 1, '16': 2, '32': 3 };

// ---------- satır başı alanları ----------
// Her satır: anahtar | donanım alanı | (yalnız ilk satırda) ölçü alanı | nota alanı; aralarında kesik çizgi.
// Donanım alanı yazılan arızalarla genişler; sağında her zaman bir arızalık boş yer kalır.
export const CLEF_END = 3.4;
const KEY_MIN = 4.0;
const TIME_W = 3.4;
/** Ölçü işaretinin en uzun sayısının basamak sayısı (120/4 → 3) */
export const tsDigits = ts => ts ? Math.max(String(ts.num || '?').length, String(ts.den || '?').length) : 1;
/** Ölçü alanının genişliği: yazım ekranında en az TIME_W; üç basamaklı usûl (120/4, 88/4 değil) daha geniş */
const timeW = ts => Math.max(TIME_W, tsDigits(ts) * 1.25 + 0.9) + tsTotalW(ts);
/** Basılı satır başında ölçü işaretinin genişliği */
const printTsW = ts => !ts ? 0 : (tsDigits(ts) > 2 ? 1.25 * tsDigits(ts) + 1.2 : tsDigits(ts) > 1 ? 3.7 : 2.6) + tsTotalW(ts);
const CLEF_BASE = { treble: 30, bass: 18, alto: 24, tenor: 22, perc: 30 };
/** Portenin çizgilerinin y'leri: olağan 5 çizgi; vurmalılarda 1 (orta çizgi), 2 ya da 3 çizgi de olabilir */
export function staffLineYs(staff) {
  const n = (staff && staff.lines) || 5;
  if (n === 1) return [2];
  if (n === 2) return [1, 3];
  if (n === 3) return [1, 2, 3];
  return [0, 1, 2, 3, 4];
}
/** Çok partili eserde porte başında çizilen partisyon işaretleri: ölçü çizgisi ve ölçü işareti her portede görünür */
const SHOWN_ON_ALL = new Set(['bar', 'timesig']);
/** Portede çizilecek semboller: kendi sembolleri; çok partili eserde alt portelere en üstteki ölçü çizgileri ve ölçü işaretleri de */
export function staffSymbols(doc, si) {
  if (si === 0 || !isMultiDoc(doc)) return doc.symbols.filter(s => s.staff === si);
  return doc.symbols.filter(s => s.staff === si || (s.staff === 0 && SHOWN_ON_ALL.has(s.type)));
}
const accsWidth = accs => accs.reduce((a, it) => a + (ACCS[it.acc] || { w: 1 }).w + 0.15, 0);

/** Donanım arızalarını alanın içinde sırayla diz */
function layoutAccs(accs, x0) {
  let x = x0;
  return accs.map(a => { const w = (ACCS[a.acc] || { w: 1 }).w; const r = { ...a, x }; x += w + 0.15; return r; });
}
export function keysigLayout(sym) { return layoutAccs(sym.accs, CLEF_END + 0.4); }

/** Satırın alan sınırları ve (kendi ya da üst satırdan gelen) donanımı */
export function zonesFor(doc, si) {
  const multi = isMultiDoc(doc);
  // satır başı donanımları tek geçişte (her porte için ilk bulunan): büyük partisyonda porte × sembol taraması kasıyordu
  let own = null, usedAll = 0;
  const seen = multi ? new Set() : null;
  for (const s of doc.symbols) {
    if (s.type !== 'keysig' || !isHeaderKeysig(s)) continue;
    if (s.staff === si && !own) own = s;
    if (multi && !seen.has(s.staff)) { seen.add(s.staff); if (s.staff < doc.staves.length) usedAll = Math.max(usedAll, accsWidth(s.accs)); }
    else if (!multi && own) break;
  }
  let accs = own ? own.accs : [];
  let inherited = false;
  if (multi) {
    // çok partili: her porte yalnız kendi donanımını gösterir (üstteki porte başka partidir); nota alanı bütün
    // portelerde aynı yerden başlar (en geniş donanıma göre), ölçü alanı her portede
    const items = layoutAccs(accs, CLEF_END + 0.4);
    const used = usedAll;
    if (doc.print) {
      // yazdırılan partisyon sistemi: sıkı satır başı; ölçü işareti yalnız ilk sistemde
      const keyEnd = CLEF_END + 0.3 + used + (used ? 0.4 : 0);
      const headTs = doc.symbols.find(s => s.type === 'timesig' && s.staff === 0 && s.x < 2);
      const tsW = printTsW(headTs);
      return { keyStart: CLEF_END, keyEnd, timeStart: keyEnd, timeEnd: keyEnd + tsW, musicStart: keyEnd + tsW, items, inherited: false, keysigId: own ? own.id : null, hasTime: !!headTs };
    }
    const keyEnd = CLEF_END + Math.max(KEY_MIN, 0.4 + used + 1.6);
    const timeEnd = keyEnd + timeW(screenHeadTs(doc, keyEnd));
    return { keyStart: CLEF_END, keyEnd, timeStart: keyEnd, timeEnd, musicStart: timeEnd, items, inherited: false, keysigId: own ? own.id : null, hasTime: true };
  }
  if (!own) {
    // üst satırlardan en alttakinin son donanımı (satır ortasındaki değişiklik de sayılır); tek geçişte
    let ks = null;
    for (const s of doc.symbols) if (s.type === 'keysig' && s.staff < si && s.staff >= 0 && (!ks || s.staff > ks.staff || (s.staff === ks.staff && s.x > ks.x))) ks = s;
    if (ks) {
      // aynı harfler; anahtar farklıysa porte içine düşecek oktava taşı
      const shift = CLEF_BASE[clefAt(doc, ks.staff, ks.x)] - CLEF_BASE[(doc.staves[si] || {}).clef || 'treble'];
      accs = ks.accs.filter(a => a.acc !== 'natural').map(a => { let p = a.p + shift; while (p > 9) p -= 7; while (p < 0) p += 7; return { p, acc: a.acc }; });
      inherited = accs.length > 0;
    }
  }
  const items = layoutAccs(accs, CLEF_END + 0.4);
  const used = items.reduce((a, it) => a + (ACCS[it.acc] || { w: 1 }).w + 0.15, 0);
  // yazdırmada (doc.print) satır başı sıkı: boş yer ve kılavuz bırakılmaz
  const keyEnd = doc.print ? CLEF_END + 0.3 + used + (used ? 0.4 : 0) : CLEF_END + Math.max(KEY_MIN, 0.4 + used + 1.6);
  const headTs = doc.print && si === 0 ? doc.symbols.find(s => s.type === 'timesig' && s.staff === 0 && s.x < 2) : null;
  const hasTime = si === 0 && (!doc.print || !!headTs);
  // iki basamaklı ölçü (10/8, 12/8) daha geniş yer ister; üç basamaklı usûl (120/4) daha da geniş
  const tsW = headTs ? printTsW(headTs) : 2.6;
  const timeEnd = !hasTime ? keyEnd : keyEnd + (doc.print ? tsW : timeW(screenHeadTs(doc, keyEnd)));
  return { keyStart: CLEF_END, keyEnd, timeStart: keyEnd, timeEnd, musicStart: timeEnd, items, inherited, keysigId: own ? own.id : null, hasTime };
}

/** Yazım ekranında satır başındaki ölçü işareti (ölçü alanının ortasında durur) */
function screenHeadTs(doc, keyEnd) {
  for (const s of doc.symbols) if (s.type === 'timesig' && s.staff === 0 && s.x < keyEnd + TIME_W + tsTotalW(s)) return s;
  return null;
}

/** Eski arayüz uyumu: satır başının bittiği yer */
export function headerWidth(doc, si = 0) { return doc ? zonesFor(doc, si).musicStart : CLEF_END; }

const f = n => Math.round(n * 1000) / 1000;

/**
 * Ölçü işaretinin çizimi; cx bütün işaretin ortası. Usûl toplamı varsa (Zencir: "(120/4) 16/4") önce parantez içinde
 * toplam, ardından geçerli bölümün ölçüsü yazılır.
 */
export function tsSvg(s, cx) {
  const frac = (o, x) => `<text class="timesig" x="${f(x)}" y="1.85" text-anchor="middle">${o.num || '?'}</text>` +
    `<text class="timesig" x="${f(x)}" y="3.85" text-anchor="middle">${o.den || '?'}</text>`;
  const tw = tsTotalW(s);
  if (!tw) return frac(s, cx);
  // "(" uçları 0,55'te, karnı 0,05'te; rakamlar 0,75'ten; ")" rakamlardan 0,2 sonra; ölçüyle arası 0,5
  const dm = tsDigits(s) * 1.25, dt = tw - 2.0, left = cx - (tw + dm) / 2;
  const arc = (xe, xc) => `<path d="M${f(xe)} -0.15 Q${f(xc)} 2 ${f(xe)} 4.15" fill="none" stroke="currentColor" stroke-width="0.16" stroke-linecap="round"/>`;
  return arc(left + 0.55, left + 0.05) + frac(s.total, left + 0.75 + dt / 2) + arc(left + dt + 0.95, left + dt + 1.45) + frac(s, left + tw + dm / 2);
}
const esc = s => String(s).replace(/[<>&"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]));

// ---------- geometri ----------
function stemDirFor(ps, twoLine = false) {
  // usûl portesi (iki çizgi): üst çizgi (düm) sapı yukarı, alt çizgi (tek, te, ke) sapı aşağı
  if (twoLine) return Math.max(...ps) + Math.min(...ps) >= 8 ? 'up' : 'down';
  const max = Math.max(...ps), min = Math.min(...ps);
  return (max - 4) > (4 - min) ? 'down' : (max - 4) === (4 - min) ? (max >= 4 ? 'down' : 'up') : 'up';
}

/**
 * Porte başına iki ses: 2. sesi olan ölçülerde 1. sesin sapları yukarı, 2. sesinki aşağı; suslar yukarı/aşağı kayar.
 * syms: portenin sembolleri (ölçü çizgileri dahil). Döndürür: Map(symId → 'up' | 'down') yalnız iki sesli ölçüler için.
 */
export function voiceDirs(syms) {
  const out = new Map();
  if (!syms.some(s => s.voice === 2 && (s.type === 'note' || s.type === 'rest'))) return out;
  const bars = syms.filter(s => s.type === 'bar').map(s => s.x).sort((a, b) => a - b);
  const mOf = x => { let i = 0; while (i < bars.length && bars[i] < x) i++; return i; };
  const music = syms.filter(s => s.type === 'note' || s.type === 'rest');
  const two = new Set(music.filter(s => s.voice === 2).map(s => mOf(s.x)));
  for (const s of music) if (two.has(mOf(s.x))) out.set(s.id, s.voice === 2 ? 'down' : 'up');
  return out;
}

/** Elle verilmiş sap yönü kendiliğinden yönle aynıysa kaldırılır (içe aktarılan dosyalar her notaya yön yazar). */
export function dropRedundantStems(doc) {
  const notes = doc.symbols.filter(s => s.type === 'note' && s.stem);
  if (!notes.length) return doc;
  const groups = new Map();
  for (const s of doc.symbols) if (s.type === 'note' && s.beam) {
    const k = s.staff + ':' + s.beam;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(s);
  }
  const vd = new Map();
  for (const k of new Set(notes.map(n => n.staff))) for (const [id, d] of voiceDirs(staffSymbols(doc, k))) vd.set(id, d);
  for (const n of notes) {
    const grp = n.beam && groups.get(n.staff + ':' + n.beam);
    let auto;
    if (vd.has(n.id)) auto = vd.get(n.id);
    else if (grp && grp.length >= 2) {
      const ps = grp.flatMap(g => g.heads.map(h => h.p));
      auto = (doc.staves[n.staff] || {}).lines === 2 ? stemDirFor(ps, true) : (Math.max(...ps) - 4) > (4 - Math.min(...ps)) ? 'down' : 'up';
    } else auto = stemDirFor(n.heads.map(h => h.p), (doc.staves[n.staff] || {}).lines === 2);
    if (n.stem === auto) delete n.stem;
  }
  return doc;
}

/** Bir satırdaki tüm sembollerin geometrisi (kirişler dahil). */
export function layoutStaff(doc, staffIndex, courtesy = new Map()) {
  useClefStyle(doc);
  const geoms = new Map();
  let zoneHere = null; // satır başı alanları bir kez
  const syms = staffSymbols(doc, staffIndex);
  const notes = syms.filter(s => s.type === 'note');
  const vdir = voiceDirs(syms); // iki sesli ölçüler: ses yönü
  // 2. sesin notası 1. sesin aynı sütundaki notasına ikili ya da daha yakınsa sağa kayar
  const xoff = new Map();
  if (vdir.size) for (const n of notes) if (n.voice === 2) {
    const ps = n.heads.map(h => h.p);
    const hit = notes.some(m => m.voice !== 2 && Math.abs(m.x - n.x) < 0.8 && m.heads.some(h => ps.some(p => Math.abs(p - h.p) <= 1 && !(p === h.p && m.dur === n.dur && m.dur !== 'w' && m.dur !== 'h'))));
    if (hit) xoff.set(n.id, 2 * HEAD_RX + 0.1);
  }

  for (const n0 of notes) {
    const n = xoff.has(n0.id) ? { ...n0, x: n0.x + xoff.get(n0.id) } : n0;
    const ps = n.heads.map(h => h.p);
    const dir = n.stem === 'up' || n.stem === 'down' ? n.stem : vdir.get(n.id) || stemDirFor(ps, (doc.staves[staffIndex] || {}).lines === 2); // elle çevrilmişse o yön
    const sorted = n.heads.slice().sort((a, b) => a.p - b.p);
    // ikili aralıktaki başları sapın öbür yanına kaydır
    const heads = [];
    let prev = null;
    const order = dir === 'up' ? sorted : sorted.slice().reverse();
    for (const h of order) {
      let x = n.x;
      if (prev && Math.abs(prev.p - h.p) === 1 && !prev.shift) x = n.x + (dir === 'up' ? 2 * HEAD_RX - 0.05 : -(2 * HEAD_RX - 0.05));
      const g = { p: h.p, acc: h.acc, x, y: yFromPos(h.p), shift: x !== n.x };
      heads.push(g); prev = g;
    }
    const hasStem = n.dur !== 'w';
    const top = Math.min(...heads.map(h => h.y)), bot = Math.max(...heads.map(h => h.y));
    let stemX = null, tip = null, stemBase = null;
    if (hasStem) {
      if (dir === 'up') {
        stemX = n.x + HEAD_RX - 0.06; stemBase = bot;
        tip = Math.min(top - STEM_LEN, 2);
      } else {
        stemX = n.x - HEAD_RX + 0.06; stemBase = top;
        tip = Math.max(bot + STEM_LEN, 2);
      }
    }
    // arıza glif konumları (sol kenar x, perde y)
    // hatırlatma arızası (parantez içinde): yazılı arızası olmayan baş
    const cour = courtesy.get(n.id) || [];
    const accHeads = heads.map(h => h.acc ? { h, acc: h.acc, paren: false } : (c => c ? { h, acc: c.acc, paren: true } : null)(cour.find(c => c.p === h.p))).filter(Boolean);
    const accPos = [];
    const shiftL = heads.some(k => k.shift && k.x < n.x) ? 1.2 : 0;
    let lastP = null, col = 0;
    for (const { h, acc, paren } of accHeads.sort((a, b) => b.h.p - a.h.p)) {
      col = lastP !== null && lastP - h.p < 6 ? col + 1 : 0;
      lastP = h.p;
      const aw = (ACCS[acc] || { w: 1 }).w;
      const pad = paren ? 0.4 : 0;
      accPos.push({ p: h.p, acc, paren, w: aw, x: n.x - HEAD_RX - 0.25 - pad - aw - col * 1.3 - shiftL, y: h.y });
    }
    // çarpma başları: asıl notanın (ve arızasının) solunda; çizim, kutu ve çarpmadan çıkan bağ bunları kullanır
    let graceHeads = null;
    if (n0.graces && n0.graces.length) {
      const base = accPos.length ? Math.min(...accPos.map(a => a.x)) - 0.25 : n0.x - HEAD_RX - 0.35, gn = n0.graces.length;
      graceHeads = n0.graces.map((gr, i) => ({ x: base - 0.55 - (gn - 1 - i) * GRACE_STEP, y: yFromPos(gr.p), p: gr.p }));
    }
    geoms.set(n.id, { type: 'note', sym: n0, heads, dir, hasStem, stemX, stemBase, tip, top, bot, accPos, ...(graceHeads ? { graceHeads } : {}), ...(n !== n0 ? { xoff: n.x - n0.x } : {}) });
  }

  // kirişler
  const beamGroups = new Map();
  for (const n of notes) if (n.beam) {
    if (!beamGroups.has(n.beam)) beamGroups.set(n.beam, []);
    beamGroups.get(n.beam).push(n);
  }
  const beams = [];
  for (const [id, grp] of beamGroups) {
    if (grp.length < 2) { grp.forEach(n => { const g = geoms.get(n.id); g.beamed = false; }); continue; }
    grp.sort((a, b) => a.x - b.x);
    const gs = grp.map(n => geoms.get(n.id));
    const allPs = grp.flatMap(n => n.heads.map(h => h.p));
    // grupta elle çevrilmiş nota varsa (çoğunluğun) yönü bütün gruba geçer
    const forced = grp.map(n => n.stem || vdir.get(n.id)).filter(d => d === 'up' || d === 'down');
    const dir = forced.length ? (forced.filter(d => d === 'up').length * 2 >= forced.length ? 'up' : 'down')
      : (Math.max(...allPs) - 4) > (4 - Math.min(...allPs)) ? 'down' : 'up';
    for (const g of gs) {
      g.dir = dir;
      const gx = g.sym.x + (g.xoff || 0);
      g.stemX = dir === 'up' ? gx + HEAD_RX - 0.06 : gx - HEAD_RX + 0.06;
      g.stemBase = dir === 'up' ? g.bot : g.top;
      g.tip = dir === 'up' ? g.top - STEM_LEN : g.bot + STEM_LEN;
      g.beamed = true;
    }
    const x0 = gs[0].stemX, x1 = gs[gs.length - 1].stemX;
    let slope = (gs[gs.length - 1].tip - gs[0].tip) / Math.max(0.1, x1 - x0);
    // eğim sınırı: aralık başına en çok 0,25 ve toplamda en çok ~1 aralık; içteki bir nota iki uçtan da
    // kirişe yakınsa (iç bükey grup) kiriş yatay
    const lim = Math.min(0.25, 1.0 / Math.max(1, x1 - x0));
    slope = Math.max(-lim, Math.min(lim, slope));
    if (gs.length > 2) {
      const ext = g => (dir === 'up' ? g.top : -g.bot);
      const ends = Math.min(ext(gs[0]), ext(gs[gs.length - 1]));
      if (gs.slice(1, -1).some(g => ext(g) < ends - 0.01)) slope = 0;
    }
    let y0 = gs[0].tip;
    // tüm saplar en az 2.8 olsun
    for (const g of gs) {
      const ly = y0 + slope * (g.stemX - x0);
      if (dir === 'up') { const need = (g.top - 2.8) - ly; if (need < 0) y0 += need; }
      else { const need = (g.bot + 2.8) - ly; if (need > 0) y0 += need; }
    }
    for (const g of gs) g.tip = y0 + slope * (g.stemX - x0);
    beams.push({ id, dir, gs, x0, y0, slope });
  }

  // n'lemeler: notaların baş tarafında (sap yukarıysa altta, aşağıysa üstte; sapsızsa üstte) ince bir yay, rakam
  // yayın ortasındaki boşlukta. Yay notalara, arızalara ve artikülasyonlara değmez; ilk ve son notanın yerine göre
  // eğik (eğim sınırlı, içbükey grupta düz). Satır yüksekliğine katılır; yay, volta, senyö ve güfte onu aşar.
  const tuplets = [];
  {
    const byId = new Map();
    for (const n of notes.slice().sort((p, q) => p.x - q.x)) if (n.tuplet) {
      if (!byId.has(n.tuplet)) byId.set(n.tuplet, []);
      byId.get(n.tuplet).push(geoms.get(n.id));
    }
    for (const grp of byId.values()) {
      const stems = grp.filter(q => q.hasStem);
      const ups = stems.filter(q => q.dir === 'up').length;
      const above = !stems.length || ups * 2 < stems.length; // sap aşağı (ya da sapsız) → üstte
      const s = above ? -1 : 1;
      const x1 = Math.min(...grp.map(q => Math.min(...q.heads.map(h => h.x)) - HEAD_RX + 0.1));
      const x2 = Math.max(...grp.map(q => Math.max(...q.heads.map(h => h.x)) + HEAD_RX - 0.1));
      const exts = grp.map(q => noteExtent(q, above)), cx = grp.map(q => q.heads[0].x);
      const k = grp.length - 1, len = cx[k] - cx[0];
      let slope = len > 0.5 ? (exts[k] - exts[0]) / len : 0;
      const lim = Math.min(0.25, 1.0 / Math.max(len, 0.01));
      slope = Math.max(-lim, Math.min(lim, slope));
      const concave = exts.some((e, i) => i > 0 && i < k && s * (e - (exts[0] + (exts[k] - exts[0]) * (cx[i] - cx[0]) / (len || 1))) > 0.3);
      if (concave) slope = 0;
      const n = grp[0].sym.tupletN || 3, mx = (x1 + x2) / 2, half = 0.45 * String(n).length + 0.3;
      const bulge = Math.min(0.75, 0.3 + 0.06 * (x2 - x1));
      // taban çizgisi: bütün notaların dışında (yayın uçları 0,25 aralık notalara yaklaşır)
      let base = s < 0 ? Math.min(...exts.map((e, i) => e - 0.1 - slope * (cx[i] - x1))) : Math.max(...exts.map((e, i) => e + 0.1 - slope * (cx[i] - x1)));
      // rakam ortadaki notaya değmesin
      exts.forEach((e, i) => {
        if (Math.abs(cx[i] - mx) >= half + HEAD_RX + 0.2) return;
        const need = e + s * 1.4 - s * bulge - slope * (mx - x1);
        base = s < 0 ? Math.min(base, need) : Math.max(base, need);
      });
      const yAt = (x, t) => base + slope * (x - x1) + s * bulge * 4 * t * (1 - t);
      const apex = yAt(mx, 0.5);
      grp.forEach((q, i) => { const t = (cx[i] - x1) / ((x2 - x1) || 1); if (above) q.tupTop = yAt(cx[i], t) - 0.2; else q.tupBot = yAt(cx[i], t) + 0.2; });
      const ends = [yAt(x1, 0), yAt(x2, 1)];
      tuplets.push({ grp, n, x1, x2, above, base, slope, bulge, half, apex,
        box: { minX: x1, maxX: x2, minY: above ? apex - 0.75 : Math.min(...ends) - 0.1, maxY: above ? Math.max(...ends) + 0.1 : apex + 0.75 } });
    }
  }

  // volta parantezleri: altındaki notalar yüksekse yukarı çıkar (y = parantezin yatay çizgisi)
  const voltas = new Map();
  for (const s of syms) if (s.type === 'volta') {
    let end = s.endX;
    if (end == null) {
      const bar = syms.filter(b => b.type === 'bar' && b.x > s.x + 0.5).sort((p, q) => p.x - q.x)[0];
      end = bar ? bar.x - 0.2 : s.x + 6;
    }
    const under = [...geoms.values()].filter(g => g.type === 'note' && g.sym.x > s.x - 1 && g.sym.x < end + 0.5);
    const y = Math.min(-2.6, ...under.map(g => noteExtent(g, true) - 1.65));
    voltas.set(s.id, { x: s.x, end, y });
  }
  // art arda gelen 1. ve 2. son aynı yükseklikte (en yükseğine göre) durur; ayrı yüksekliklerde merdiven gibi görünüyordu
  {
    const vs = [...voltas.values()].sort((a, b) => a.x - b.x);
    for (let i = 0; i < vs.length;) {
      let j = i;
      while (j + 1 < vs.length && vs[j + 1].x - vs[j].end < 3) j++;
      const y = Math.min(...vs.slice(i, j + 1).map(v => v.y));
      for (let k = i; k <= j; k++) vs[k].y = y;
      i = j + 1;
    }
  }

  // sınırlayıcı kutular
  for (const s of syms) {
    let box;
    if (s.type === 'note') {
      const g = geoms.get(s.id);
      const xs = g.heads.map(h => h.x);
      let minX = Math.min(...xs) - HEAD_RX - (g.heads.some(h => h.acc) ? 1.6 : 0) - (s.graces ? s.graces.length * GRACE_STEP + 0.4 : 0), maxX = Math.max(...xs) + HEAD_RX + (s.dots ? 1 : 0);
      let minY = g.top - 0.5, maxY = g.bot + 0.5;
      if (s.orn) {
        minY = Math.min(minY, ornTop(g) - 0.65);
        const w = ORN_W[s.orn] || 1.6, y = ornY(g), ox = s.x + markOff(s, 'orn')[0];
        g.ornBox = { minX: ox - w / 2, maxX: ox + w / 2, minY: y - ornH(s)[0], maxY: y + ornH(s)[1] + 0.05 };
        g.ornAccPos = ornAccPos(g);
      }
      if (s.arp && g.heads.length > 1) { // arpej: akorun (ve arızalarının) solunda dalgalı dikey çizgi
        const ax = minX - 0.45;
        g.arp = { x: ax, y1: g.top - 0.4, y2: g.bot + 0.4 };
        minX = ax - 0.4;
      }
      for (const m of articMarks(g)) { minY = Math.min(minY, m.y1); maxY = Math.max(maxY, m.y2); if (m.kind === 'fermata' || m.dx) { minX = Math.min(minX, m.x - 1.1); maxX = Math.max(maxX, m.x + 1.1); } }
      // arıza glifleri baştan yukarı taşar (bemol ailesi ~1,9 aralık, diğerleri ~1,4)
      for (const a of g.accPos || []) {
        const flatFam = ['flat', 'b1', 'b4', 'b8'].includes(a.acc);
        minY = Math.min(minY, a.y - (flatFam ? 1.95 : 1.45));
        maxY = Math.max(maxY, a.y + (flatFam ? 0.8 : 1.4));
      }
      if (g.hasStem) { minY = Math.min(minY, g.tip); maxY = Math.max(maxY, g.tip); if (!g.beamed && BEAM_COUNT[s.dur]) maxX = Math.max(maxX, g.stemX + 1.2); }
      box = { minX, maxX, minY, maxY };
    } else if (s.type === 'mrepeat') {
      box = { minX: s.x - 1.4, maxX: s.x + 1.4, minY: 0.2, maxY: 3.8 };
      geoms.set(s.id, { type: 'mrepeat', sym: s });
    } else if (s.type === 'rest') {
      // iki sesli ölçüde 1. sesin susu yukarı, 2. sesinki aşağı kayar
      const dy = vdir.has(s.id) ? (vdir.get(s.id) === 'up' ? -1 : 1.5) : 0;
      box = s.mmrest ? { minX: s.x - 3.1, maxX: s.x + 3.1, minY: -2.6, maxY: 3.1 } // çok ölçülük sus, üstünde sayı
        : { minX: s.x - 0.8, maxX: s.x + 0.8 + (s.dots ? 0.8 : 0), minY: 0.3 + dy, maxY: 3.7 + dy };
      geoms.set(s.id, { type: 'rest', sym: s, ...(dy ? { dy } : {}) });
    } else if (s.type === 'bar') {
      box = { minX: s.x - 0.6, maxX: s.x + 0.4, minY: 0, maxY: 4 };
      geoms.set(s.id, { type: 'bar', sym: s });
    } else if (s.type === 'keysig') {
      const items = isHeaderKeysig(s) ? keysigLayout(s) : layoutAccs(s.accs, s.x);
      const ys = items.map(a => yFromPos(a.p));
      const last = items[items.length - 1];
      box = { minX: s.x - 0.1, maxX: last ? last.x + (ACCS[last.acc] || { w: 1 }).w : s.x + 0.5, minY: Math.min(0, ...ys.map(y => y - 1.6)), maxY: Math.max(4, ...ys.map(y => y + 1.0)) };
      geoms.set(s.id, { type: 'keysig', sym: s, items });
    } else if (s.type === 'clef') {
      // satır ortasında anahtar değişikliği (küçük boy)
      const cc = customClef(s.clef);
      if (cc) {
        // küçük boy (0.75) anahtar kendi çizgisinin çevresinde: kutu da aynı ölçekle
        const k = 0.75, cy = C_CLEF_Y[s.clef] != null ? C_CLEF_Y[s.clef] : s.clef === 'bass' ? 1 : 3, ty = cy - cy * k;
        box = { minX: s.x + cc.box.minX * k - 0.2, maxX: s.x + cc.box.maxX * k + 0.1, minY: ty + (cc.box.minY + cc.dy) * k, maxY: ty + (cc.box.maxY + cc.dy) * k };
      } else box = s.clef === 'bass' ? { minX: s.x - 0.2, maxX: s.x + 2.0, minY: -0.2, maxY: 3.4 } : { minX: s.x - 0.2, maxX: s.x + 1.5, minY: -0.6, maxY: 4.8 };
      geoms.set(s.id, { type: 'clef', sym: s });
    } else if (s.type === 'timesig') {
      const w = Math.max(String(s.num || '?').length, String(s.den || '?').length) * 1.25;
      const z0 = staffIndex === 0 || isMultiDoc(doc) ? (zoneHere || (zoneHere = zonesFor(doc, staffIndex))) : null;
      const cx = z0 && s.x < z0.musicStart ? (z0.timeStart + z0.timeEnd) / 2 : s.x;
      box = { minX: cx - w / 2 - 0.2, maxX: cx + w / 2 + 0.2, minY: -0.1, maxY: 4.1 };
      geoms.set(s.id, { type: 'timesig', sym: s });
    } else if (s.type === 'slur') {
      const a = geoms.get(s.from), b = geoms.get(s.to);
      if (!a || !b || a.type !== 'note' || b.type !== 'note') continue; // notalardan biri silinmiş
      if (s.fromGrace != null) { // çarpmadan çıkan bağ / legato yayı
        const gh = a.graceHeads && a.graceHeads[s.fromGrace];
        if (!gh) continue; // çarpma silinmiş
        const arc = graceArc(gh, b, s.to === s.from);
        box = { minX: arc.x1, maxX: arc.x2, minY: arc.minY - 0.4, maxY: arc.maxY + 0.4 };
        geoms.set(s.id, { type: 'slur', sym: s, arc });
      } else {
        const between = notes.filter(n => n.x > a.sym.x + 0.01 && n.x < b.sym.x - 0.01).map(n => geoms.get(n.id));
        const arc = slurArc(a, b, between);
        box = { minX: arc.x1, maxX: arc.x2, minY: arc.minY - 0.4, maxY: arc.maxY + 0.4 };
        geoms.set(s.id, { type: 'slur', sym: s, arc });
      }
    } else if (s.type === 'volta') {
      const v = voltas.get(s.id);
      box = { minX: s.x - 0.2, maxX: v.end + 0.2, minY: v.y - 0.4, maxY: v.y + 1.55 };
      geoms.set(s.id, { type: 'volta', sym: s, end: v.end, y: v.y, x1: s.x, x2: v.end, box });
    } else if (s.type === 'nav') {
      if (s.kind === 'segno' || s.kind === 'coda') {
        // portenin üstünde, yazıldığı notanın hizasında (yüksek notanın üstüne çıkar)
        const near = [...geoms.values()].filter(g => g.type === 'note' && Math.abs(g.sym.x - s.x) < 1.2);
        // volta parantezi ya da tekrar çizgisinin üstündeyse onların da üstüne
        const over = [...voltas.values()].filter(v => s.x > v.x - 2.2 && s.x < v.end + 2.2).map(v => v.y - 0.35);
        const top = Math.min(-1.0, ...over, ...near.map(g => noteExtent(g, true) - 0.15));
        box = { minX: s.x - 1.35, maxX: s.x + 1.35, minY: top - 2.6, maxY: top };
        geoms.set(s.id, { type: 'nav', sym: s, y: top - 1.3 });
      } else {
        // D.C., Fin/Son: portenin altında, ölçü sonundaki çizgiye yaslı
        const bar = syms.filter(b => b.type === 'bar' && b.x >= s.x - 0.8).sort((p, q) => p.x - q.x)[0];
        const right = bar ? bar.x - 0.2 : s.x;
        const text = s.kind === 'dc' ? 'D.C.' : (s.text || 'Son');
        const w = text.length * 0.85;
        const low = Math.max(5.6, ...[...geoms.values()].filter(g => g.type === 'note' && g.sym.x > right - w - 1 && g.sym.x < right + 0.5).map(g => (g.hasStem && g.dir === 'down' ? g.tip : g.bot) + 1.4));
        box = { minX: right - w, maxX: right + 0.2, minY: low - 1.2, maxY: low + 0.3 };
        geoms.set(s.id, { type: 'nav', sym: s, right, y: low, text });
      }
      if (s.dy) { geoms.get(s.id).y += s.dy; box = { ...box, minY: box.minY + s.dy, maxY: box.maxY + s.dy }; } // Seç modunda elle taşınmış
    }
    if (geoms.get(s.id)) geoms.get(s.id).box = box;
  }
  // glissando çizgisi: başın sağından sonraki notanın başının soluna (aynı satırda)
  const cols = notes.slice().sort((a, b) => a.x - b.x);
  for (const n of notes) {
    if (!n.gliss) continue;
    const g = geoms.get(n.id), nx = cols.find(o => o.x > n.x + 0.8);
    if (!g || !nx) continue;
    const h = geoms.get(nx.id);
    const ha = g.heads.reduce((a, b) => (b.y < a.y ? b : a)), hb = h.heads.reduce((a, b) => (b.y < a.y ? b : a));
    const x1 = Math.max(...g.heads.map(q => q.x)) + HEAD_RX + 0.3 + (n.dots ? 0.5 * n.dots + 0.3 : 0);
    const x2 = Math.min(...h.heads.map(q => q.x)) - HEAD_RX - 0.3 - (h.accPos && h.accPos.length ? 1.4 : 0);
    if (x2 > x1 + 0.4) g.gliss = { x1, y1: ha.y, x2, y2: hb.y };
  }
  const lyricY = placeTexts(syms, geoms, tuplets);
  return { geoms, beams, tuplets, lyricY };
}

/** Dönüş işareti: senyö (𝄋) ve coda (𝄌) ortası (x, y) verilir; D.C./Fin/Son yazısı sağ ucu x'te, taban çizgisi y'de */
export function navSvg(kind, x, y, text) {
  const f = v => Math.round(v * 1000) / 1000;
  if (kind === 'coda') {
    return `<ellipse cx="${f(x)}" cy="${f(y)}" rx="0.55" ry="0.72" fill="none" stroke="currentColor" stroke-width="0.2"/>` +
      `<line x1="${f(x)}" x2="${f(x)}" y1="${f(y - 1.05)}" y2="${f(y + 1.05)}" stroke="currentColor" stroke-width="0.13"/>` +
      `<line x1="${f(x - 0.95)}" x2="${f(x + 0.95)}" y1="${f(y)}" y2="${f(y)}" stroke="currentColor" stroke-width="0.13"/>`;
  }
  if (kind === 'segno') {
    // Leland senyösü (MuseScore'daki gibi), ortası (x, y), yüksekliği ~2,4 aralık
    const k = 2.4 / 869;
    return `<path transform="translate(${f(x - 327 * k)} ${f(y + 434.5 * k)}) scale(${f(k)} ${f(-k)})" d="${SEGNO_GLYPH}" fill="currentColor"/>`;
  }
  return `<text class="navtext" x="${f(x)}" y="${f(y)}" text-anchor="end">${text || (kind === 'dc' ? 'D.C.' : 'Son')}</text>`;
}

/** Yazının görünümü: nüans kalın italik ve büyük (notanın altında ortalı), öteki yazılar notadan başlar */
export function textLook(s) {
  if (s.chord) { // akor sembolü: kalın, biraz büyük, notanın hizasından başlar
    const shown = chordDisplay(s.text);
    return { role: { kind: 'chord' }, cls: 'stext b chordsym', fs: 1.75, anchor: 'start', shown, w: [...shown].length * 1.12 + 0.1 };
  }
  const role = textRole(s.text);
  if (role.kind === 'dyn') return { role, cls: 'dyn', fs: 2.1, anchor: 'middle', w: [...s.text].length * 1.2 + 0.3 };
  const bold = s.bold != null ? s.bold : role.kind === 'tempo';
  const cls = 'stext' + (bold ? ' b' : '') + (s.italic ? ' i' : '');
  return { role, cls, fs: 1.45, anchor: 'start', w: [...String(s.text || '')].length * 0.78 * (bold ? 1.08 : 1) + (s.box ? 0.9 : 0) + 0.1 };
}

/**
 * Yazıları ve çatalları yerleştirir: üsttekiler notaların, voltaların, senyönün üstünde (çakışanlar üst üste dizilir);
 * alttakiler portenin ve notaların altında, birbirine değen nüans/çatal zinciri aynı hizada. Güfte satırının
 * yüksekliğini döndürür (alttaki yazıların altında kalır).
 */
function placeTexts(syms, geoms, tuplets) {
  const others = [...geoms.values()].filter(g => g.box && g.type !== 'text' && !SPANS.has(g.type)).map(g => g.box)
    .concat(tuplets.map(t => t.box));
  const overl = (b, x1, x2) => b.maxX > x1 && b.minX < x2;
  const items = [];
  for (const s of syms) {
    if (s.type === 'text') {
      const L = textLook(s);
      const below = s.place === 'below';
      const x1 = L.anchor === 'middle' ? s.x - L.w / 2 : s.x - 0.2, x2 = x1 + L.w + (L.anchor === 'middle' ? 0 : 0.2);
      items.push({ s, L, below, x1, x2 });
    } else if (s.type === 'hairpin') {
      const x2 = s.endX != null ? s.endX : s.x + 6;
      items.push({ s, below: s.place !== 'above', x1: s.x, x2: Math.max(s.x + 1, x2), hair: true });
    } else if (s.type === 'ottava' || s.type === 'pedal') {
      // 8va/15ma üstte, 8vb ve pedal altta; nüans zincirine girmez
      items.push({ s, below: s.type === 'pedal' || (s.shift || 1) < 0, x1: s.x, x2: Math.max(s.x + 2.5, spanEnd(s)), hair: true, span: true });
    }
  }
  // üst
  const placedUp = [];
  for (const it of items.filter(i => !i.below).sort((a, b) => a.x1 - b.x1)) {
    const h = it.hair ? 1.3 : it.L.fs * 0.85;
    let bottom = Math.min(-1.2, ...others.filter(b => overl(b, it.x1, it.x2)).map(b => b.minY - 0.35));
    for (const p of placedUp) if (overl(p, it.x1, it.x2) && p.maxY > bottom - h - 0.1 && p.minY < bottom + 0.1) bottom = Math.min(bottom, p.minY - 0.25);
    const box = { minX: it.x1, maxX: it.x2, minY: bottom - h, maxY: bottom };
    placedUp.push(box);
    setGeom(it, box, bottom);
  }
  // alt: zincirler (aralarında 1,5'ten az boşluk olan nüans/çatal) aynı hizada
  const lows = items.filter(i => i.below).sort((a, b) => a.x1 - b.x1);
  const chains = [];
  for (const it of lows) {
    const c = chains[chains.length - 1];
    if (c && !it.span && !c.span && it.x1 <= c.x2 + 1.5) { c.items.push(it); c.x2 = Math.max(c.x2, it.x2); } else chains.push({ items: [it], x2: it.x2, span: !!it.span });
  }
  // çatal, aynı zincirdeki nüans yazılarına değmez
  for (const c of chains) for (const it of c.items) if (it.hair && !it.span) {
    for (const o of c.items) if (!o.hair) {
      if (o.x2 > it.x1 && o.x1 <= it.x1 + 0.5) it.x1 = o.x2 + 0.4;
      else if (o.x1 < it.x2 && o.x2 >= it.x2 - 0.5) it.x2 = o.x1 - 0.4;
    }
    if (it.x2 - it.x1 < 1) it.x2 = it.x1 + 1;
  }
  const placedDn = [];
  let lowest = -Infinity;
  for (const c of chains) {
    let top = 5.0;
    for (const it of c.items) top = Math.max(top, ...others.filter(b => overl(b, it.x1, it.x2)).map(b => b.maxY + 0.35));
    const h = Math.max(...c.items.map(it => (it.hair ? 1.3 : it.L.fs * 0.85)));
    for (const p of placedDn) if (c.items.some(it => overl(p, it.x1, it.x2)) && p.minY < top + h + 0.1 && p.maxY > top - 0.1) top = Math.max(top, p.maxY + 0.25);
    for (const it of c.items) {
      const box = { minX: it.x1, maxX: it.x2, minY: top, maxY: top + h };
      placedDn.push(box);
      setGeom(it, box, top + h);
      lowest = Math.max(lowest, top + h);
    }
  }
  function setGeom(it, box, base) {
    const dy = it.s.dy || 0; // Seç modunda elle yukarı/aşağı taşınmışsa kendiliğinden yerinden o kadar kayar
    if (dy) { box = { ...box, minY: box.minY + dy, maxY: box.maxY + dy }; base += dy; }
    if (it.hair) geoms.set(it.s.id, { type: it.s.type, sym: it.s, x1: it.x1, x2: it.x2, y: (box.minY + box.maxY) / 2, box });
    else geoms.set(it.s.id, { type: 'text', sym: it.s, look: it.L, y: base - (it.below ? 0.15 * it.L.fs : 0.12), box });
  }
  // güfte: notaların altında; alttaki yazılar varsa onların da altında
  const low = Math.max(4, ...[...geoms.values()].filter(g => g.type === 'note' && g.box).map(g => g.box.maxY), ...tuplets.map(t => t.box.maxY));
  let ly = Math.min(8.3, Math.max(6.7, low + 1.7));
  if (lowest > -Infinity) ly = Math.max(ly, lowest + 1.6);
  return ly;
}

// süsleme gliflerinin taban çizgisinden yukarı / aşağı taşması (porte aralığı)
const ORN_H = { trill: [1.53, 0], mordent: [0.99, 0], mordentLower: [1.26, 0.31], turn: [0.93, 0] };
const ornH = s => ORN_H[s.orn] || [1, 0];
/** Süsleme işaretinin taban çizgisi (portenin ve notanın üstünde) */
function ornY(g) { return ornYAuto(g) + markOff(g.sym, 'orn')[1]; }
/** Elle kaydırılmamış yeri: öteki işaretler (fermata, yay) buna göre dizilir, taşınan süsleme onları itmez */
function ornYAuto(g) {
  let top = g.hasStem && g.dir === 'up' ? g.tip : g.top;
  for (const m of articNear(g)) if (m.above) top = Math.min(top, m.y1 - 0.2);
  // alt komşunun arızası işaretle nota arasına girer: işaret o kadar yukarı çıkar
  const dn = ornAccs(g.sym).down, room = dn ? ornH(g.sym)[1] + ORN_ACC_K * (accExtent(dn).above + accExtent(dn).below) + 0.25 : 0;
  return Math.min(-0.8 - room, top - 0.9 - room);
}
/** Süsleme arızalarının yerleri: üst komşununki işaretin üstünde, alt komşununki altında (ortalı, küçük).
 *  Döner: [{ slot, acc, x (glifin sol kenarı), y (perde çizgisi) }] */
export function ornAccPos(g) {
  const s = g.sym, a = ornAccs(s), base = ornY(g), out = [];
  const at = (slot, y) => out.push({ slot, acc: a[slot], x: s.x + markOff(s, 'orn')[0] - ORN_ACC_K * ACCS[a[slot]].w / 2, y });
  const [hu, hd] = ornH(s);
  if (a.up) at('up', base - hu - 0.18 - ORN_ACC_K * accExtent(a.up).below);
  if (a.down) at('down', base + hd + 0.2 + ORN_ACC_K * accExtent(a.down).above);
  return out;
}
/** Süslemenin (üst arızası dahil) en üst noktası */
function ornTop(g) {
  const up = ornAccs(g.sym).up;
  return ornYAuto(g) - ornH(g.sym)[0] - (up ? 0.18 + ORN_ACC_K * (accExtent(up).above + accExtent(up).below) : 0);
}

/**
 * Artikülasyon yerleri. Staccato, tenuto ve aksan sapın karşı yanında (sap yukarıysa başın altında),
 * fermata her zaman üstte. Baştan dışa sıra: tenuto, staccato, aksan, fermata. Porte içine düşen nokta ve
 * çizgi aralığa oturur; aksan portenin dışına çıkar. Döner: [{ kind, x, y, above, y1, y2 }] (y1..y2 dikey kapsam)
 */
/** Elle taşınmış işaretin kayması [dx, dy] (porte aralığı): n.markOff[artikülasyon | 'orn'] */
export const markOff = (s, k) => (s.markOff && s.markOff[k]) || [0, 0];

export function articMarks(g) {
  const out = articMarksAuto(g), mo = g.sym.markOff;
  if (mo) for (const m of out) {
    const o = mo[m.kind];
    if (o) { m.x += o[0]; m.y += o[1]; m.y1 += o[1]; m.y2 += o[1]; m.dx = o[0]; }
  }
  return out;
}
function articMarksAuto(g) {
  const s = g.sym, list = s.artic || [];
  if (!list.length) return [];
  const out = articNear(g);
  for (const k of ['downbow', 'upbow']) if (list.includes(k)) { // yay işareti: üstte, portenin dışında
    let top = g.hasStem && g.dir === 'up' ? g.tip - 0.2 : g.top - 0.6;
    if (s.orn) top = Math.min(top, ornTop(g) - 0.55);
    for (const m of out) if (m.above) top = Math.min(top, m.y1 - 0.35);
    const y = Math.min(-0.7, top - 0.1);
    out.push({ kind: k, x: s.x, y, above: true, y1: y - 1.0, y2: y });
  }
  if (list.includes('fermata')) {
    let top = g.hasStem && g.dir === 'up' ? g.tip - 0.2 : g.top - 0.6;
    if (s.orn) top = Math.min(top, ornTop(g) - 0.55);
    for (const m of out) if (m.above) top = Math.min(top, m.y1 - 0.35);
    const y = Math.min(-0.9, top - 0.2); // fermatanın tabanı
    out.push({ kind: 'fermata', x: s.x, y, above: true, y1: y - 1.3, y2: y });
  }
  const tr = list.find(k => /^trem\d$/.test(k));
  if (tr) { // tremolo: sapın ortasına eğik kalın çizgiler; sapsız notada başın üstüne
    const n = +tr[4], h = n * 0.42 + 0.1;
    let x = s.x, y = g.top - 0.9 - h / 2;
    if (g.hasStem) {
      const head = g.dir === 'up' ? g.bot - 0.5 : g.top + 0.5;
      x = g.stemX;
      y = g.beamed ? head + (g.tip - head) * 0.4 : (head + g.tip) / 2;
    }
    out.push({ kind: tr, n, x, y, above: null, y1: y - h / 2 - 0.25, y2: y + h / 2 + 0.25 });
  }
  if (list.includes('breath')) { // nefes işareti: başın sağında, portenin üstünde (virgül)
    const right = Math.max(...(g.heads || [{ x: s.x }]).map(h => h.x));
    const x = right + 1.35 + (s.dots ? 0.5 * s.dots : 0);
    const y = Math.min(-0.45, g.top - 0.6);
    out.push({ kind: 'breath', x, y, above: true, y1: y - 0.95, y2: y });
  }
  return out;
}

/** Fermata dışındaki artikülasyonlar (süsleme işareti bunların da üstüne çıkar) */
function articNear(g) {
  const s = g.sym, list = s.artic || [];
  const out = [], x = s.x;
  const above = g.dir !== 'up';
  const sg = above ? -1 : 1;
  let cur = above ? g.top - 0.5 : g.bot + 0.5; // başın kenarı
  const inStaff = y => y > -0.4 && y < 4.4;
  const snap = y => (inStaff(y) ? (above ? Math.floor(y + 0.5) - 0.5 : Math.ceil(y - 0.5) + 0.5) : y);
  for (const k of ['tenuto', 'staccato']) if (list.includes(k)) {
    const y = snap(cur + sg * 0.45);
    out.push({ kind: k, x, y, above, y1: y - 0.2, y2: y + 0.2 });
    cur = y + sg * 0.25;
  }
  if (list.includes('accent')) {
    let y = cur + sg * 0.6;
    y = above ? Math.min(y, -0.8) : Math.max(y, 4.8);
    out.push({ kind: 'accent', x, y, above, y1: y - 0.38, y2: y + 0.38 });
    cur = y + sg * 0.4;
  }
  return out;
}

/** 8va/8vb/15ma (yazı + kesik çizgi + uçta kanca) ya da pedal (Ped. + çizgi + uçta dik çentik) */
export function spanSvg(s, geo) {
  const { x1, x2, y } = geo;
  if (s.type === 'pedal') {
    return `<text class="stext b i" x="${f(x1)}" y="${f(y + 0.5)}">Ped.</text>` +
      `<path d="M${f(x1 + 3.2)} ${f(y + 0.3)} L${f(x2)} ${f(y + 0.3)} L${f(x2)} ${f(y - 0.6)}" fill="none" stroke="currentColor" stroke-width="0.1"/>`;
  }
  const label = OTTAVA_LABELS[s.shift || 1] || '8va', up = (s.shift || 1) > 0;
  const tw = label.length * 0.72 + 0.3, hook = up ? 0.8 : -0.8;
  return `<text class="stext b i" x="${f(x1)}" y="${f(y + 0.5)}">${label}</text>` +
    (x2 > x1 + tw + 0.3 ? `<path d="M${f(x1 + tw)} ${f(y)} L${f(x2)} ${f(y)} L${f(x2)} ${f(y + hook)}" fill="none" stroke="currentColor" stroke-width="0.1" stroke-dasharray="0.5 0.35"/>` : '');
}

/** Çok ölçülük sus: orta çizgide kalın yatay çubuk, uçlarında dik çizgiler, üstünde ölçü sayısı */
export function mmrestSvg(x, n) {
  return `<rect x="${f(x - 3)}" y="1.6" width="6" height="0.8" fill="currentColor"/>` +
    `<line x1="${f(x - 3)}" y1="1" x2="${f(x - 3)}" y2="3" stroke="currentColor" stroke-width="0.16"/>` +
    `<line x1="${f(x + 3)}" y1="1" x2="${f(x + 3)}" y2="3" stroke="currentColor" stroke-width="0.16"/>` +
    `<text class="timesig" x="${f(x)}" y="-0.6" text-anchor="middle">${n}</text>`;
}

/** Ölçü tekrarı işareti: eğik kalın çizgi, iki yanında nokta */
export function mrepeatSvg(x) {
  return `<polygon points="${f(x - 1.0)},3 ${f(x - 0.45)},3 ${f(x + 1.0)},1 ${f(x + 0.45)},1" fill="currentColor"/>` +
    `<circle cx="${f(x - 0.75)}" cy="1.5" r="0.25" fill="currentColor"/><circle cx="${f(x + 0.75)}" cy="2.5" r="0.25" fill="currentColor"/>`;
}

/** Glissando (dalgalı) ya da portamento (düz) çizgisi */
export function glissSvg(l, kind) {
  const { x1, y1, x2, y2 } = l;
  if (kind === 'port') return `<line x1="${f(x1)}" y1="${f(y1)}" x2="${f(x2)}" y2="${f(y2)}" stroke="currentColor" stroke-width="0.12"/>`;
  const len = Math.hypot(x2 - x1, y2 - y1), ux = (x2 - x1) / len, uy = (y2 - y1) / len;
  const n = Math.max(2, Math.round(len / 0.5));
  let d = '';
  for (let i = 0; i <= n * 4; i++) {
    const t = i / (n * 4), w = Math.sin(t * n * 2 * Math.PI) * 0.18;
    d += `${i ? 'L' : 'M'}${f(x1 + ux * len * t - uy * w)} ${f(y1 + uy * len * t + ux * w)} `;
  }
  return `<path d="${d.trim()}" fill="none" stroke="currentColor" stroke-width="0.11"/>`;
}

/** Artikülasyon işaretinin SVG'si */
export function articSvg(m) {
  const { x, y } = m;
  if (/^trem\d$/.test(m.kind)) { // eğik paralelkenar çizgiler, ortası (x, y)
    const n = m.n || +m.kind[4], gap = 0.42;
    let out = '';
    for (let i = 0; i < n; i++) {
      const cy = y + (i - (n - 1) / 2) * gap;
      out += `<polygon points="${f(x - 0.6)},${f(cy + 0.22)} ${f(x + 0.6)},${f(cy - 0.12)} ${f(x + 0.6)},${f(cy - 0.32)} ${f(x - 0.6)},${f(cy + 0.02)}" fill="currentColor"/>`;
    }
    return out;
  }
  if (m.kind === 'breath') // virgül: dolu baş, sola kıvrılan kuyruk; tabanı y
    return `<circle cx="${f(x + 0.08)}" cy="${f(y - 0.68)}" r="0.24" fill="currentColor"/>` +
      `<path d="M${f(x + 0.3)} ${f(y - 0.7)} Q${f(x + 0.38)} ${f(y - 0.2)} ${f(x - 0.12)} ${f(y)}" fill="none" stroke="currentColor" stroke-width="0.13" stroke-linecap="round"/>`;
  if (m.kind === 'staccato') return `<circle cx="${f(x)}" cy="${f(y)}" r="0.19" fill="currentColor"/>`;
  if (m.kind === 'tenuto') return `<line x1="${f(x - 0.6)}" x2="${f(x + 0.6)}" y1="${f(y)}" y2="${f(y)}" stroke="currentColor" stroke-width="0.17"/>`;
  if (m.kind === 'downbow') return `<path d="M${f(x - 0.55)} ${f(y)} L${f(x - 0.55)} ${f(y - 0.9)} L${f(x + 0.55)} ${f(y - 0.9)} L${f(x + 0.55)} ${f(y)}" fill="none" stroke="currentColor" stroke-width="0.12"/>` +
    `<rect x="${f(x - 0.61)}" y="${f(y - 0.96)}" width="1.22" height="0.3" fill="currentColor"/>`;
  if (m.kind === 'upbow') return `<path d="M${f(x - 0.42)} ${f(y - 1.0)} L${f(x)} ${f(y)} L${f(x + 0.42)} ${f(y - 1.0)}" fill="none" stroke="currentColor" stroke-width="0.12" stroke-linejoin="miter"/>`;
  if (m.kind === 'accent') return `<path d="M${f(x - 0.62)} ${f(y - 0.36)} L${f(x + 0.62)} ${f(y)} L${f(x - 0.62)} ${f(y + 0.36)}" fill="none" stroke="currentColor" stroke-width="0.15" stroke-linejoin="miter"/>`;
  // fermata: hilal biçimli yay, ortasında nokta
  return `<path d="M${f(x - 1.05)} ${f(y)} C${f(x - 1.0)} ${f(y - 1.55)} ${f(x + 1.0)} ${f(y - 1.55)} ${f(x + 1.05)} ${f(y)} ` +
    `L${f(x + 0.92)} ${f(y)} C${f(x + 0.85)} ${f(y - 1.3)} ${f(x - 0.85)} ${f(y - 1.3)} ${f(x - 0.92)} ${f(y)} Z" fill="currentColor"/>` +
    `<circle cx="${f(x)}" cy="${f(y - 0.25)}" r="0.2" fill="currentColor"/>`;
}

/** Notanın yay tarafındaki en uç noktası (baş, sap ucu/kiriş, arıza): above → en küçük y, değilse en büyük y */
function noteExtent(g, above) {
  let y = above ? g.top - 0.45 : g.bot + 0.45;
  if (above && g.tupTop != null) y = Math.min(y, g.tupTop - 0.1);
  if (!above && g.tupBot != null) y = Math.max(y, g.tupBot + 0.1);
  if (g.hasStem && (g.dir === 'up') === above) y = above ? Math.min(y, g.tip - (g.beamed ? 0.5 : 0.1)) : Math.max(y, g.tip + (g.beamed ? 0.5 : 0.1));
  for (const a of g.accPos || []) {
    const flatFam = ['flat', 'b1', 'b4', 'b8'].includes(a.acc);
    y = above ? Math.min(y, a.y - (flatFam ? 1.9 : 1.4)) : Math.max(y, a.y + (flatFam ? 0.7 : 1.3));
  }
  for (const m of articMarks(g)) if (m.above === above) y = above ? Math.min(y, m.y1 - 0.15) : Math.max(y, m.y2 + 0.15);
  return y;
}

/**
 * Legato yayı (kübik eğri). Yön: aradaki notaların hepsi yukarı saplıysa altta, değilse üstte.
 * Uçlar başa yaslanır (sap yay tarafındaysa sap ucuna); aradaki notaların başı, sapı, kirişi ve arızası
 * yayın altında/üstünde ~0,5 aralık boşlukla kalacak kadar yay yükseltilir. Aynı perdeden iki komşu nota
 * arasındaki yay bağ gibi basık çizilir.
 */
function slurArc(a, b, between = []) {
  const all = [a, ...between, b];
  const stemmed = all.filter(g => g.hasStem);
  const below = stemmed.length > 0 && stemmed.every(g => g.dir === 'up');
  const above = !below, s = above ? -1 : 1;
  const tieLike = !between.length && a.heads.length === 1 && b.heads.length === 1 && a.heads[0].p === b.heads[0].p;
  const end = (g, first) => {
    if (!tieLike && g.hasStem && (g.dir === 'up') === above) {
      return { x: g.stemX + (first ? 0.05 : -0.05), y: g.tip + s * (g.beamed ? 0.55 : 0.4) };
    }
    const h = above ? g.heads.reduce((m, q) => (q.y < m.y ? q : m)) : g.heads.reduce((m, q) => (q.y > m.y ? q : m));
    return { x: h.x + (tieLike ? (first ? 0.45 : -0.45) : (first ? 0.15 : -0.15)), y: h.y + s * (tieLike ? 0.5 : 0.65) };
  };
  const p0 = end(a, true), p3 = end(b, false);
  const len = Math.max(0.5, p3.x - p0.x);
  let h = tieLike ? Math.min(0.9, 0.45 + len * 0.06) : Math.min(2.4, 0.7 + len * 0.07);
  const inset = Math.min(len * 0.25, 2.5);
  const make = hh => ({
    x1: p0.x, y1: p0.y, x2: p3.x, y2: p3.y,
    c1x: p0.x + inset, c1y: p0.y + s * hh, c2x: p3.x - inset, c2y: p3.y + s * hh, s,
  });
  const yAt = (arc, x) => {
    // eğriyi örnekleyip x'teki y'yi bul
    let prev = null;
    for (let i = 0; i <= 40; i++) {
      const t = i / 40, u = 1 - t;
      const px = u * u * u * arc.x1 + 3 * u * u * t * arc.c1x + 3 * u * t * t * arc.c2x + t * t * t * arc.x2;
      const py = u * u * u * arc.y1 + 3 * u * u * t * arc.c1y + 3 * u * t * t * arc.c2y + t * t * t * arc.y2;
      if (prev && px >= x) { const k = (x - prev.x) / Math.max(1e-6, px - prev.x); return { y: prev.y + k * (py - prev.y), t }; }
      prev = { x: px, y: py };
    }
    return { y: arc.y2, t: 1 };
  };
  // engeller: aradaki notalar (ve uç notaların yay tarafındaki başka başları)
  const obstacles = between.map(g => ({ x: g.sym.x, y: noteExtent(g, above) }));
  for (let it = 0; it < 6; it++) {
    const arc = make(h);
    let need = 0;
    for (const o of obstacles) {
      if (o.x <= arc.x1 + 0.2 || o.x >= arc.x2 - 0.2) continue;
      const { y, t } = yAt(arc, o.x);
      const gap = above ? o.y - 0.5 - y : y - (o.y + 0.5);
      if (gap < 0) need = Math.max(need, -gap / Math.max(0.25, 3 * t * (1 - t)));
    }
    if (need <= 0.01) break;
    h = Math.min(h + need, 7);
  }
  const arc = make(h);
  const pts = [0.25, 0.5, 0.75].map(t => yAt(arc, arc.x1 + t * (arc.x2 - arc.x1)).y);
  arc.minY = Math.min(arc.y1, arc.y2, ...pts); arc.maxY = Math.max(arc.y1, arc.y2, ...pts);
  arc.thick = tieLike ? 0.14 : 0.17;
  return arc;
}

/**
 * Çarpmadan asıl notaya (ya da sonraki bir notaya) yay: çarpma başının altından hedef notanın
 * aynı taraftaki başına, küçük ve basık. Aynı perdeye giden bağ daha ince çizilir.
 */
function graceArc(gh, b, own) {
  const h = b.heads.reduce((m, q) => (Math.abs(q.p - gh.p) < Math.abs(m.p - gh.p) ? q : m));
  const tie = h.p === gh.p;
  const x1 = gh.x, y1 = gh.y + 0.45;
  // yay hep altta: hedef başın altına (sap aşağıysa da başın altı boştur)
  const x2 = h.x - (tie ? 0.3 : 0.15), y2 = h.y + 0.65;
  const len = Math.max(0.5, x2 - x1), hh = Math.min(tie ? 0.6 : 1.2, 0.45 + len * 0.08), inset = Math.min(len * 0.3, 2);
  const low = Math.max(y1, y2) + hh;
  return { x1, y1, x2, y2, c1x: x1 + inset, c1y: low, c2x: x2 - inset, c2y: low, s: 1, minY: Math.min(y1, y2), maxY: Math.max(y1, y2) + 0.75 * hh, thick: tie ? 0.11 : 0.13 };
}

/** Kübik yayın içi dolu (ortası kalın, uçları ince) çizimi */
function slurPath(a) {
  const t = a.thick, s = a.s;
  return `<path d="M${f(a.x1)} ${f(a.y1)} C${f(a.c1x)} ${f(a.c1y)} ${f(a.c2x)} ${f(a.c2y)} ${f(a.x2)} ${f(a.y2)} ` +
    `C${f(a.c2x)} ${f(a.c2y - s * t * 1.5)} ${f(a.c1x)} ${f(a.c1y - s * t * 1.5)} ${f(a.x1)} ${f(a.y1)} Z" fill="currentColor"/>`;
}

/** İçi dolu yay (hilal) */
function arcPath(x1, y1, x2, y2, cx, cy, s, t = 0.16) {
  return `<path d="M${f(x1)} ${f(y1)} Q${f(cx)} ${f(cy)} ${f(x2)} ${f(y2)} Q${f(cx)} ${f(cy - s * t * 2)} ${f(x1)} ${f(y1)} Z" fill="currentColor"/>`;
}

// ---------- glifler ----------
/** Döndürülmüş elips yolu (deg derece) */
function ellPath(x, y, rx, ry, deg) {
  const t = deg * Math.PI / 180, dx = rx * Math.cos(t), dy = rx * Math.sin(t);
  return `M${f(x + dx)} ${f(y + dy)}A${f(rx)} ${f(ry)} ${deg} 1 0 ${f(x - dx)} ${f(y - dy)}A${f(rx)} ${f(ry)} ${deg} 1 0 ${f(x + dx)} ${f(y + dy)}Z`;
}
function noteheadSvg(x, y, dur, shape = null) {
  if (shape && shape !== 'normal') return shapedHead(x, y, dur, shape);
  // içi boş başlarda delik boyanmaz (evenodd): porte ve ek çizgileri başın içinden geçer. Delik uzun: halka uçlarda
  // ince, kenarlarda kalın (basılı notadaki gibi); birlikte delik dik, üstü hafif sola yatık
  if (dur === 'w') {
    return `<path d="${ellPath(x, y, 0.76, 0.5, 0)}${ellPath(x, y, 0.46, 0.31, 70)}" fill="currentColor" fill-rule="evenodd"/>`;
  }
  const rot = `transform="rotate(-20 ${f(x)} ${f(y)})"`;
  if (dur === 'h') {
    return `<path d="${ellPath(x, y, HEAD_RX + 0.01, 0.42, -23)}${ellPath(x, y, 0.58, 0.22, -32)}" fill="currentColor" fill-rule="evenodd"/>`;
  }
  return `<ellipse cx="${f(x)}" cy="${f(y)}" rx="${HEAD_RX}" ry="0.44" ${rot} fill="currentColor"/>`;
}

/** Biçimli nota başları: çarpı, baklava, üçgen, eğik çizgi. İkilik ve birlikte içi boş (çarpı hep çizgi) */
function shapedHead(x, y, dur, shape) {
  const open = dur === 'h' || dur === 'w';
  const fill = open ? 'fill="none" stroke="currentColor" stroke-width="0.15" stroke-linejoin="round"' : 'fill="currentColor"';
  const r = HEAD_RX;
  if (shape === 'x') return `<path d="M${f(x - r + 0.08)} ${f(y - 0.42)} L${f(x + r - 0.08)} ${f(y + 0.42)} M${f(x - r + 0.08)} ${f(y + 0.42)} L${f(x + r - 0.08)} ${f(y - 0.42)}" stroke="currentColor" stroke-width="0.17" stroke-linecap="round"/>` +
    (dur === 'w' ? `<circle cx="${f(x)}" cy="${f(y)}" r="0.62" fill="none" stroke="currentColor" stroke-width="0.12"/>` : '');
  if (shape === 'diamond') return `<polygon points="${f(x - r)},${f(y)} ${f(x)},${f(y - 0.5)} ${f(x + r)},${f(y)} ${f(x)},${f(y + 0.5)}" ${fill}/>`;
  if (shape === 'triangle') return `<polygon points="${f(x - r)},${f(y + 0.45)} ${f(x)},${f(y - 0.5)} ${f(x + r)},${f(y + 0.45)}" ${fill}/>`;
  if (shape === 'slash') return `<polygon points="${f(x - r - 0.15)},${f(y + 0.5)} ${f(x - r + 0.45)},${f(y + 0.5)} ${f(x + r + 0.15)},${f(y - 0.5)} ${f(x + r - 0.45)},${f(y - 0.5)}" ${fill}/>`;
  return noteheadSvg(x, y, dur);
}

/** Arıza glifi; x = glifin ortası */
export function accidentalSvg(type, x, y) {
  const a = ACCS[type];
  return a ? glyphSvg(type, x - a.w / 2, y) : '';
}

function flagSvg(x, y, dir, count) {
  let out = '';
  const s = dir === 'up' ? 1 : -1;
  for (let i = 0; i < count; i++) {
    const yy = y + s * i * 0.8;
    out += `<path d="M${f(x)} ${f(yy)} C ${f(x + 0.1)} ${f(yy + s * 1.1)} ${f(x + 1.35)} ${f(yy + s * 1.4)} ${f(x + 0.95)} ${f(yy + s * 3.0)} ` +
      `C ${f(x + 1.05)} ${f(yy + s * 1.7)} ${f(x + 0.25)} ${f(yy + s * 1.5)} ${f(x)} ${f(yy + s * 1.15)} Z" fill="currentColor"/>`;
  }
  return out;
}

export function restSvg(dur, x) {
  if (dur === 'w') return `<rect x="${f(x - 0.6)}" y="1" width="1.2" height="0.5" fill="currentColor"/>`;
  if (dur === 'h') return `<rect x="${f(x - 0.6)}" y="1.5" width="1.2" height="0.5" fill="currentColor"/>`;
  if (dur === 'q') {
    return `<path d="M${f(x - 0.25)} 0.5 L${f(x + 0.4)} 1.3 C${f(x + 0.05)} 1.6 ${f(x - 0.1)} 1.9 ${f(x + 0.4)} 2.6 ` +
      `C${f(x - 0.1)} 2.4 ${f(x - 0.5)} 2.7 ${f(x + 0.05)} 3.5 C${f(x - 0.85)} 2.9 ${f(x - 0.3)} 2.2 ${f(x + 0.05)} 2.45 ` +
      `L${f(x - 0.45)} 1.8 C${f(x - 0.05)} 1.5 ${f(x + 0.1)} 1.15 ${f(x - 0.25)} 0.5 Z" fill="currentColor" stroke="currentColor" stroke-width="0.06" stroke-linejoin="round"/>`;
  }
  // 8, 16, 32
  const n = BEAM_COUNT[dur] || 1;
  let out = `<line x1="${f(x + 0.55)}" y1="1.5" x2="${f(x - 0.15 - (n - 1) * 0.25)}" y2="${f(3.0 + (n - 1) * 1.0)}" stroke="currentColor" stroke-width="0.14"/>`;
  for (let i = 0; i < n; i++) {
    const yy = 1.5 + i * 1.0, xx = x + 0.55 - i * 0.25;
    out += `<circle cx="${f(xx - 0.75)}" cy="${f(yy - 0.05)}" r="0.24" fill="currentColor"/>` +
      `<path d="M${f(xx - 0.95)} ${f(yy)} C ${f(xx - 0.6)} ${f(yy + 0.35)} ${f(xx - 0.2)} ${f(yy + 0.2)} ${f(xx)} ${f(yy - 0.05)}" stroke="currentColor" stroke-width="0.12" fill="none"/>`;
  }
  return out;
}

// Catmull-Rom → Bezier
function smoothPath(pts) {
  let d = `M${f(pts[0][0])} ${f(pts[0][1])}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] || pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] || p2;
    d += ` C${f(p1[0] + (p2[0] - p0[0]) / 6)} ${f(p1[1] + (p2[1] - p0[1]) / 6)} ${f(p2[0] - (p3[0] - p1[0]) / 6)} ${f(p2[1] - (p3[1] - p1[1]) / 6)} ${f(p2[0])} ${f(p2[1])}`;
  }
  return d;
}

// Do anahtarının ortası: alto orta çizgide (y=2), tenor dördüncü çizgide (y=1)
const C_CLEF_Y = { alto: 2, tenor: 1 };
// elle çizilmiş anahtarlar: uygulamanın gömülü çizimleri, üzerine cihazdaki önizleme (setCustomClefs)
let customClefs = { ...USER_CLEFS };
/** Anahtar çizimlerini değiştir ({ treble|bass|c|perc: { d, box } }); boş tür yerleşik çizime döner */
export function setCustomClefs(map) { customClefs = { ...USER_CLEFS, ...(map || {}) }; }
// eserin anahtar stili (doc.clefStyle): yok = el çizimi anahtarlar, 'printed' = basılı (Leland yazı tipi) anahtarlar,
// besteci kimliği (COMPOSER_CLEFS) = o bestecinin el yazması sol anahtarı (öteki anahtarlar el çizimi kalır)
export const CLEF_STYLES = [{ id: '', name: 'El çizimi (varsayılan)' }, { id: 'printed', name: 'Basılı' },
  ...COMPOSER_CLEFS.map(c => ({ id: c.id, name: c.name, work: c.work, source: c.source, license: c.license }))];
const COMPOSER_BY_ID = new Map(COMPOSER_CLEFS.map(c => [c.id, c]));
let clefStyle = '';
/** Çizimden önce eserin anahtar stilini seç (renderSheet ve layoutStaff çağırır) */
export function useClefStyle(doc) { clefStyle = (doc && doc.clefStyle) || ''; }
/** Elle çizilmiş anahtarın şekli ve dikey kayması (tenor do anahtarı alto çiziminden bir çizgi yukarı) */
export function customClef(clef) {
  const kind = drawKind(clef);
  if (clefStyle === 'printed') { const pc = PRINTED_CLEFS[kind]; return pc ? { ...pc, dy: clef === 'tenor' ? -1 : 0 } : null; }
  const comp = kind === 'treble' && COMPOSER_BY_ID.get(clefStyle);
  if (comp) return { d: comp.d, box: comp.box, evenodd: true, dy: 0 };
  const c = customClefs[kind];
  return c && c.d ? { ...c, dy: clef === 'tenor' ? -1 : 0 } : null;
}
function clefSvg(clef, x) {
  const cc = customClef(clef);
  if (cc) return `<path transform="translate(${f(x)} ${f(cc.dy)})" d="${cc.d}" fill="currentColor"${cc.evenodd ? ' fill-rule="evenodd"' : ''}/>`;
  return builtinClefSvg(clef, x);
}
/** Uygulamanın yerleşik (kodla çizilmiş) anahtarı */
export function builtinClefSvg(clef, x = 0) {
  // vurmalı anahtarı: orta çizginin çevresinde iki kalın dikey çubuk
  if (clef === 'perc') return `<rect x="${f(x + 0.45)}" y="1" width="0.4" height="2" fill="currentColor"/><rect x="${f(x + 1.25)}" y="1" width="0.4" height="2" fill="currentColor"/>`;
  if (C_CLEF_Y[clef] != null) {
    const cy = C_CLEF_Y[clef];
    const lobe = s => smoothPath([[0.85, 0], [1.12, s * 0.45], [1.7, s * 0.6], [2.05, s * 1.2], [1.85, s * 1.8], [1.35, s * 1.98], [1.02, s * 1.7]].map(([a, b]) => [x + a, cy + b]));
    return `<rect x="${f(x + 0.12)}" y="${f(cy - 2)}" width="0.38" height="4" fill="currentColor"/>` +
      `<line x1="${f(x + 0.74)}" y1="${f(cy - 2)}" x2="${f(x + 0.74)}" y2="${f(cy + 2)}" stroke="currentColor" stroke-width="0.13"/>` +
      `<path d="${lobe(-1)} ${lobe(1)}" stroke="currentColor" stroke-width="0.22" fill="none" stroke-linecap="round"/>` +
      `<circle cx="${f(x + 1.2)}" cy="${f(cy - 1.62)}" r="0.24" fill="currentColor"/><circle cx="${f(x + 1.2)}" cy="${f(cy + 1.62)}" r="0.24" fill="currentColor"/>`;
  }
  if (clef === 'bass') {
    const pts = [[0.05, 1.05], [0.35, 0.25], [1.1, 0.05], [1.75, 0.6], [1.75, 1.6], [1.1, 2.6], [0.0, 3.5]];
    return `<circle cx="${f(x + 0.32)}" cy="1.05" r="0.36" fill="currentColor"/>` +
      `<path d="${smoothPath(pts.map(([a, b]) => [x + a, b]))}" stroke="currentColor" stroke-width="0.24" fill="none" stroke-linecap="round"/>` +
      `<circle cx="${f(x + 2.25)}" cy="0.5" r="0.17" fill="currentColor"/><circle cx="${f(x + 2.25)}" cy="1.5" r="0.17" fill="currentColor"/>`;
  }
  // sol anahtarı (y aşağı; alt çizgi y=4, G çizgisi y=3)
  const pts = [[1.0, 2.7], [1.45, 2.95], [1.25, 3.5], [0.6, 3.45], [0.2, 2.9], [0.35, 2.0], [1.1, 1.35], [1.55, 0.6],
    [1.5, -0.6], [1.15, -1.0], [0.85, -0.4], [0.85, 0.6], [1.05, 2.5], [1.2, 4.2], [1.15, 5.0], [0.65, 5.25], [0.35, 4.9]];
  return `<path d="${smoothPath(pts.map(([a, b]) => [x + a, b]))}" stroke="currentColor" stroke-width="0.2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>` +
    `<circle cx="${f(x + 0.5)}" cy="4.75" r="0.3" fill="currentColor"/>`;
}

// ---------- sayfa ----------
/**
 * @returns {{ svg: string, layouts: Array }}
 */
/** Hatırlatma arızasının parantezleri */
function parenSvg(xl, xr, y) {
  const arc = (x, s) => `<path d="M${f(x + s * 0.2)} ${f(y - 1.1)} Q${f(x - s * 0.15)} ${f(y - 0.1)} ${f(x + s * 0.2)} ${f(y + 0.9)}" fill="none" stroke="currentColor" stroke-width="0.09" stroke-linecap="round"/>`;
  return arc(xl, 1) + arc(xr, -1);
}

/** Kesik ölçü çizgisi (Zencir gibi büyük usûllerde iç usûlleri ayırır; ölçüyü bitirmez) */
export function dashedBar(x, y0 = 0, y1 = 4) {
  return `<line x1="${f(x)}" y1="${f(y0)}" x2="${f(x)}" y2="${f(y1)}" stroke="currentColor" stroke-width="0.13" stroke-dasharray="0.55 0.4"/>`;
}

/** Ölçü çizgisinin y0–y1 arası parçası (porteler arasından geçen çizgi için; noktalar çizilmez) */
function barLines(s, kind, y0, y1) {
  const ln = (x, w) => `<line x1="${f(x)}" y1="${f(y0)}" x2="${f(x)}" y2="${f(y1)}" stroke="currentColor" stroke-width="${w}"/>`;
  if (kind === 'double') return ln(s.x - 0.35, 0.12) + ln(s.x, 0.12);
  if (kind === 'dashed') return dashedBar(s.x, y0, y1);
  if (kind === 'final') return ln(s.x - 0.5, 0.12) + ln(s.x, 0.45);
  if (kind === 'repStart') return ln(s.x, 0.45) + ln(s.x + 0.5, 0.12);
  if (kind === 'repEnd') return ln(s.x, 0.45) + ln(s.x - 0.5, 0.12);
  if (kind === 'repBoth') return ln(s.x - 0.5, 0.12) + ln(s.x, 0.45) + ln(s.x + 0.5, 0.12);
  return ln(s.x, 0.13);
}

/** Partinin grubu (köşeli/kıvrık ayraç ya da çizgi): doc.groups içinde partiyi kapsayanlar */
function groupsOf(doc, partId) {
  const idx = id => doc.parts.findIndex(p => p.id === id);
  const i = idx(partId);
  return (doc.groups || []).filter(g => idx(g.first) <= i && i <= idx(g.last));
}
/** joined[k]: k. portenin ölçü çizgileri k+1. porteye kesintisiz geçer mi (aynı parti ya da ölçü çizgili ortak grup) */
export function joinedStaves(doc) {
  const rows = staffRows(doc); // gizli partiler atlanır: çizgi bir sonraki görünen porteye geçer
  return doc.staves.map((st, k) => {
    const r = rows.row[k];
    const nx = r < 0 ? null : doc.staves[rows.staffAt[r + 1]];
    if (!nx) return false;
    if (nx.part === st.part) return true;
    const a = groupsOf(doc, st.part), b = new Set(groupsOf(doc, nx.part));
    return a.some(g => b.has(g) && g.bar !== false);
  });
}

/** Kıvrık ayraç (y0–y1, sağ kenarı x) */
function braceSvg(x, y0, y1) {
  const m = (y0 + y1) / 2, w = 0.32;
  const half = (a, b) => `M${f(x)} ${f(a)} C${f(x - w * 1.1)} ${f(a + (b - a) * 0.15)} ${f(x + w * 0.25)} ${f(a + (b - a) * 0.8)} ${f(x - w)} ${f(b)}` +
    ` C${f(x + w * 0.05)} ${f(a + (b - a) * 0.8)} ${f(x - w * 1.35)} ${f(a + (b - a) * 0.12)} ${f(x)} ${f(a)}Z`;
  return `<path d="${half(y0, m)} ${half(y1, m)}" fill="currentColor"/>`;
}

/** Partisyonun sol kenarı: bütün portelerden geçen başlangıç çizgisi, gruplar için köşeli ayraç, çok porteli partiler için kıvrık ayraç */
function systemBracketsSvg(doc, joined) {
  // gizli partiler çizilmez: ayraçlar görünen portelerin satırlarına göre
  const rows = staffRows(doc);
  const top = k => rows.row[k] * SYS_H + STAFF_TOP, bot = k => rows.row[k] * SYS_H + STAFF_TOP + 4;
  if (rows.staffAt.length < 2 && doc.staves.length < 2) return ''; // tek porte (2. sesli tek partili eser): ayraç yok
  const last = rows.staffAt[rows.staffAt.length - 1];
  let h = `<g class="brackets"><line x1="0.5" y1="${f(top(rows.staffAt[0]))}" x2="0.5" y2="${f(bot(last))}" stroke="currentColor" stroke-width="0.13"/>`;
  const stavesOf = id => doc.staves.map((st, k) => (st.part === id && rows.row[k] >= 0 ? k : -1)).filter(k => k >= 0);
  const pidx = id => doc.parts.findIndex(p => p.id === id);
  for (const g of doc.groups || []) {
    const a = pidx(g.first), b = pidx(g.last);
    const ks = doc.staves.map((st, k) => k).filter(k => rows.row[k] >= 0 && pidx(doc.staves[k].part) >= a && pidx(doc.staves[k].part) <= b);
    if (a < 0 || b < 0 || !ks.length) continue;
    const k0 = ks[0], k1 = ks[ks.length - 1];
    if (g.kind === 'brace') { h += braceSvg(0.45, top(k0), bot(k1)); continue; }
    if (g.kind !== 'bracket') continue;
    const y0 = top(k0) - 0.5, y1 = bot(k1) + 0.5;
    h += `<rect x="0.0" y="${f(y0)}" width="0.32" height="${f(y1 - y0)}" fill="currentColor"/>` +
      `<path d="M0 ${f(y0 + 0.02)} Q0.9 ${f(y0)} 1.5 ${f(y0 - 0.75)} Q1.0 ${f(y0 + 0.3)} 0 ${f(y0 + 0.45)}Z" fill="currentColor"/>` +
      `<path d="M0 ${f(y1 - 0.02)} Q0.9 ${f(y1)} 1.5 ${f(y1 + 0.75)} Q1.0 ${f(y1 - 0.3)} 0 ${f(y1 - 0.45)}Z" fill="currentColor"/>`;
  }
  // çok porteli parti (piyano, arp, org): kıvrık ayraç (kendi grubu yoksa)
  for (const p of doc.parts || []) {
    const ks = stavesOf(p.id);
    if (ks.length < 2 || (doc.groups || []).some(g => g.kind === 'brace' && g.first === p.id && g.last === p.id)) continue;
    h += braceSvg(0.45, top(ks[0]), bot(ks[ks.length - 1]));
  }
  return h + '</g>';
}

export function renderSheet(doc, widthSpaces, opts = {}) {
  useClefStyle(doc);
  let out = '', heads = '';
  // görünür pencere (porte aralığı): yalnız bu aralıktaki semboller çizilir; geometri yine bütün eser için hesaplanır
  const view = opts.view || null;
  const vis = (a, b) => !view || (b >= view.x0 && a <= view.x1);
  const symVis = geo => {
    if (!view) return true;
    if (geo.box) return vis(geo.box.minX, geo.box.maxX);
    const s = geo.sym;
    return vis(s.x, Math.max(s.x, s.endX != null ? s.endX : s.x, geo.end != null ? geo.end : s.x) + 2);
  };
  const isSel = id => id != null && (opts.selected === id || !!(opts.multi && opts.multi.has(id)));
  // opts.cache: yalnız görünüm değiştiyse (kaydırma) belgeden hesaplananlar önceki çizimden alınır; yoksa doldurulur
  const C = opts.cache && opts.cache.layouts && opts.reuse ? opts.cache : null;
  const courtesy = C ? C.courtesy : courtesyAccs(doc);
  // güfte kıtaları; numaralar (1., 2.) yalnız eserde açılmışsa ve iki ya da daha çok kıta varsa:
  // baskıda her kıtanın ilk hecesinin önünde, ekranda satır başında
  const nVerses = verseCount(doc);
  const verseList = Array.from({ length: nVerses }, (_, i) => i + 1);
  const vStarts = doc.verseNums && nVerses >= 2 ? verseStarts(doc) : null;
  // eserin son çizgisi kalın bitiş çizgisi olarak çizilir (openEnd: parça gösterimi, ör. veri toplamadaki örnek nota satırı)
  const finalBar = opts.openEnd ? null : autoFinalBar(doc);
  // ölçü denetimi: fazla/eksik vuruşlu ölçüler (yalnız ekranda)
  const measures = C ? C.measures : opts.checkMeasures || opts.guide ? checkMeasures(doc) : [];
  const badSegs = opts.checkMeasures ? measures.filter(m => m.status === 'over' || m.status === 'under')
    .flatMap(m => m.segs.map(sg => ({ ...sg, status: m.status }))) : [];
  // rehber: kapanmış son ölçünün ardında sonraki ölçünün yeri (soluk kesikli kutu)
  let guide = null;
  const lastM = measures[measures.length - 1];
  if (opts.guide && lastM && lastM.closed && lastM.expected) {
    const sg = lastM.segs[lastM.segs.length - 1];
    guide = { staff: sg.staff, x: sg.toBar + 0.5, w: Math.max(7, Math.min(22, lastM.expected * 3.2)) };
    if (guide.x + guide.w > widthSpaces - 1 && doc.staves.length > sg.staff + 1) {
      const z1 = zonesFor(doc, sg.staff + 1);
      if (!doc.symbols.some(s => s.staff === sg.staff + 1)) guide = { staff: sg.staff + 1, x: z1.musicStart + 0.5, w: guide.w };
      else guide = null;
    }
  }
  const layouts = [], staffSvgs = [], staffHeads = [];
  const multiDoc = isMultiDoc(doc);
  const joined = multiDoc ? joinedStaves(doc) : [];
  let prevLast = null; // önceki satırın son notası (satırlar arası bağ için)
  const rows = staffRows(doc); // gizli partilerin porteleri çizilmez (geometrisi yine hesaplanır)
  const lastRow = rows.staffAt[rows.staffAt.length - 1];
  // çok partili eserde dikey pencere (view.r0..r1 satırları): dışındaki porteler çizilmez, geometrisi de ilk
  // istendiğinde hesaplanır (büyük partisyonda ekranda birkaç porte görünürken bütün porteler diziliyordu)
  const rowsOn = multiDoc && view && view.r0 != null;
  let prevSkipped = -1;
  const lazyLayout = si => {
    let v = null;
    Object.defineProperty(layouts, si, { get() { if (!v) { v = layoutStaff(doc, si, courtesy); v.zones = zonesFor(doc, si); } return v; }, enumerable: true, configurable: true });
  };
  const lastNoteOf = lay => { let b = null; for (const q of lay.geoms.values()) if (q.type === 'note' && (!b || q.sym.x >= b.sym.x)) b = q; return b; };
  doc.staves.forEach((staff, si) => {
    if (rowsOn && rows.row[si] >= 0 && (rows.row[si] < view.r0 || rows.row[si] > view.r1)) {
      if (C) Object.defineProperty(layouts, si, Object.getOwnPropertyDescriptor(C.layouts, si));
      else lazyLayout(si);
      staffSvgs[si] = ''; staffHeads[si] = '';
      prevSkipped = si;
      return;
    }
    if (prevSkipped >= 0 && prevSkipped === si - 1) prevLast = lastNoteOf(layouts[si - 1]);
    const oy = Math.max(0, rows.row[si]) * SYS_H + STAFF_TOP;
    const z = C ? C.layouts[si].zones : zonesFor(doc, si);
    let g = `<g transform="translate(0 ${oy})" data-staff="${si}">`;
    // çizgiler
    const lineEnd = doc.staffEnds && doc.staffEnds[si] ? doc.staffEnds[si] : widthSpaces - 0.5; // yazdırmada son satır bitiş çizgisinde biter
    for (const l of staffLineYs(staff)) g += `<line class="staffline" x1="0.5" y1="${l}" x2="${f(lineEnd)}" y2="${l}"/>`;

    const lay = C ? C.layouts[si] : layoutStaff(doc, si, courtesy);
    lay.zones = z;
    layouts[si] = lay;
    if (rows.row[si] < 0) { staffSvgs[si] = ''; staffHeads[si] = ''; return; }
    for (const sg of badSegs.filter(b => b.staff === si)) {
      const x0 = sg.fromBar != null ? sg.fromBar + 0.25 : Math.max(z.musicStart + 0.2, sg.x0 - 1.8);
      const x1 = sg.toBar != null ? sg.toBar - 0.25 : sg.x1 + 1.5;
      if (!vis(x0, x1)) continue;
      g += `<rect class="mcheck ${sg.status}" x="${f(x0)}" y="-0.9" width="${f(Math.max(0.5, x1 - x0))}" height="5.8" rx="0.4"/>`;
    }
    if (guide && guide.staff === si) g += `<rect class="mguide" x="${f(guide.x)}" y="-0.3" width="${f(Math.min(guide.w, widthSpaces - 1 - guide.x))}" height="4.6" rx="0.4"/>`;

    // ---- satır başı (ayrı grup: sağa kaydırınca solda sabit kalır) ----
    // tek portede sağa kaydırınca satır başı, görünen yerde geçerli anahtarı ve donanımı gösterir
    let hClef = staff.clef || 'treble', hItems = z.items, hInherited = z.inherited, hKeyId = z.keysigId, hEnd = z.musicStart, moved = false;
    const at = opts.headerAt ? opts.headerAt[si] : null;
    if (at != null) {
      const c = clefAt(doc, si, at), ks = keysigAt(doc, si, at);
      if (c !== hClef || (ks && !isHeaderKeysig(ks))) {
        moved = true;
        const accs = ks ? moveKeyAccs(ks.accs.filter(a => a.acc !== 'natural'), clefAt(doc, ks.staff, ks.x), c) : [];
        hClef = c; hItems = layoutAccs(accs, CLEF_END + 0.4); hInherited = true; hKeyId = null;
        const used = hItems.reduce((a, it) => a + (ACCS[it.acc] || { w: 1 }).w + 0.15, 0);
        hEnd = Math.max(z.musicStart, CLEF_END + 0.4 + used + 1.0);
      }
    }
    let h = `<g transform="translate(0 ${oy})" data-staff="${si}">`;
    // son satırın altına taşan güfte kıtaları da satır başının arkasında kalsın
    const headH = SYS_H + (si === lastRow && nVerses >= 2 ? (nVerses - 1) * VERSE_GAP + 0.6 : 0);
    if (!doc.print) h += `<rect class="headbg" x="-0.2" y="${-STAFF_TOP}" width="${f(hEnd + 0.1)}" height="${f(headH)}"/>`;
    for (const l of staffLineYs(staff)) h += `<line class="staffline" x1="0.5" y1="${l}" x2="${f(hEnd + 0.1)}" y2="${l}"/>`;
    if (!doc.print) h += `<line class="staffline" x1="0.5" y1="0" x2="0.5" y2="4"/>`;
    h += `<g class="clef" data-staff="${si}">${clefSvg(hClef, 0.9)}</g>`;
    if (!doc.print && !moved) for (const x of z.hasTime ? [z.keyStart, z.keyEnd, z.timeEnd] : [z.keyStart, z.keyEnd]) {
      h += `<line class="headerline" x1="${f(x)}" y1="-1.5" x2="${f(x)}" y2="5.5"/>`;
    }
    // donanım (kendi ya da üst satırdan gelen)
    const kcls = hInherited && !doc.print ? 'sym inherited' : `sym${isSel(hKeyId) ? ' selected' : ''}`;
    let kb = '';
    for (const a of hItems) kb += glyphSvg(a.acc, a.x, yFromPos(a.p));
    if (kb) h += `<g class="${kcls}"${hKeyId ? ` data-id="${hKeyId}"` : ''}>${kb}</g>`;
    else if (!doc.print && !moved) h += `<text class="zonelabel" x="${f((z.keyStart + z.keyEnd) / 2)}" y="-0.6" text-anchor="middle">donanım</text>`;
    // ölçü (ilk satır; çok partili eserde her porte, en üstteki işaret)
    if (z.hasTime && !moved) {
      const ts = doc.symbols.find(s => s.type === 'timesig' && s.staff === 0 && s.x < z.musicStart);
      if (ts) {
        const tx = (z.timeStart + z.timeEnd) / 2;
        h += `<g class="sym${isSel(ts.id) ? ' selected' : ''}" data-id="${ts.id}">${tsSvg(ts, tx)}</g>`;
      } else if (!doc.print) h += `<text class="zonelabel" x="${f((z.timeStart + z.timeEnd) / 2)}" y="-0.6" text-anchor="middle">ölçü</text>`;
    }
    if (!doc.print) h += `<line class="headedge" x1="${f(hEnd + 0.1)}" y1="-1.5" x2="${f(hEnd + 0.1)}" y2="5.5"/>`;
    // parti adı: partinin ilk portesinin üstünde, satır başında; sağa kaydırılınca kısa adı
    if (multiDoc && !doc.print && (si === 0 || (doc.staves[si - 1] || {}).part !== staff.part)) {
      const scrolled = at != null && at > z.musicStart + 0.5;
      const name = partName(partOf(doc, si), scrolled);
      if (name) h += `<text class="partname" x="0.6" y="-2.1">${esc(name)}</text>`;
    }
    // ekranda kıta numaraları satır başında (kaydırınca solda sabit; her kıta satırının hizasında)
    if (vStarts && !doc.print) for (const v of verseList) {
      if (!doc.symbols.some(s => s.type === 'note' && s.staff === si && getLyric(s, v))) continue;
      h += `<text class="lyric versenum" x="${f(hEnd - 0.3)}" y="${f(lay.lyricY + (v - 1) * VERSE_GAP)}" text-anchor="end">${v}.</text>`;
    }
    h += '</g>';
    heads += h;
    staffHeads[si] = h;

    // mürekkep izi
    if (opts.showInk) {
      for (const s of doc.symbols) {
        if (s.staff !== si || !s.ink || !vis(s.x - 3, s.x + 3)) continue;
        for (const st of s.ink) g += `<polyline class="ghostink" points="${st.map(p => `${f(p[0])},${f(p[1])}`).join(' ')}"/>`;
      }
    }

    for (const [id, geo] of lay.geoms) {
      const s = geo.sym;
      if ((geo.type === 'keysig' && isHeaderKeysig(s)) || (geo.type === 'timesig' && (si === 0 || z.hasTime) && s.x < z.musicStart)) continue; // satır başında çizilir
      if (!isSel(id) && !symVis(geo)) continue; // görünür pencerenin dışında
      const cls = `sym${isSel(id) ? ' selected' : ''}`;
      let body = '';
      if (geo.type === 'note') {
        for (const h of geo.heads) {
          // ek çizgiler
          if (h.p <= -2) for (let q = -2; q >= h.p; q -= 2) body += `<line class="ledger" x1="${f(h.x - 1.0)}" y1="${f(yFromPos(q))}" x2="${f(h.x + 1.0)}" y2="${f(yFromPos(q))}"/>`;
          if (h.p >= 10) for (let q = 10; q <= h.p; q += 2) body += `<line class="ledger" x1="${f(h.x - 1.0)}" y1="${f(yFromPos(q))}" x2="${f(h.x + 1.0)}" y2="${f(yFromPos(q))}"/>`;
          body += noteheadSvg(h.x, h.y, s.dur, s.head);
        }
        // arızalar
        for (const a of geo.accPos) {
          body += glyphSvg(a.acc, a.x, a.y);
          if (a.paren) body += parenSvg(a.x - 0.18, a.x + a.w + 0.18, a.y);
        }
        if (geo.hasStem) {
          body += `<line x1="${f(geo.stemX)}" y1="${f(geo.stemBase)}" x2="${f(geo.stemX)}" y2="${f(geo.tip)}" stroke="currentColor" stroke-width="0.12"/>`;
          if (!geo.beamed && BEAM_COUNT[s.dur]) body += flagSvg(geo.stemX, geo.tip, geo.dir, BEAM_COUNT[s.dur]);
        }
        // çarpmalar: asıl notanın (ve arızasının) solunda, küçük, sapı eğik çizgili
        if (s.graces && s.graces.length && geo.graceHeads) {
          s.graces.forEach((gr, i) => {
            const gx = geo.graceHeads[i].x, gy = geo.graceHeads[i].y;
            if (gr.p <= -2) for (let q = -2; q >= gr.p; q -= 2) body += `<line class="ledger" x1="${f(gx - 0.6)}" y1="${f(yFromPos(q))}" x2="${f(gx + 0.6)}" y2="${f(yFromPos(q))}"/>`;
            if (gr.p >= 10) for (let q = 10; q <= gr.p; q += 2) body += `<line class="ledger" x1="${f(gx - 0.6)}" y1="${f(yFromPos(q))}" x2="${f(gx + 0.6)}" y2="${f(yFromPos(q))}"/>`;
            const k = GRACE_K, sx = HEAD_RX - 0.06;
            body += `<g transform="translate(${f(gx)} ${f(gy)}) scale(${k})">${noteheadSvg(0, 0, '8')}` +
              `<line x1="${f(sx)}" y1="0" x2="${f(sx)}" y2="-3.3" stroke="currentColor" stroke-width="0.16"/>${flagSvg(sx, -3.3, 'up', 1)}` +
              `<line x1="${f(sx - 0.75)}" y1="-1.3" x2="${f(sx + 0.85)}" y2="-2.5" stroke="currentColor" stroke-width="0.15"/></g>`;
            if (gr.acc) { const aw = (ACCS[gr.acc] || { w: 1 }).w * k; body += `<g transform="translate(${f(gx - 0.5 - aw)} ${f(gy)}) scale(${k})">${glyphSvg(gr.acc, 0, 0)}</g>`; }
          });
        }
        // süsleme işareti: notanın (sap yukarıysa sap ucunun) üstünde
        if (s.orn && ORN_GLYPHS[s.orn]) {
          const w = ORN_W[s.orn];
          body += `<path transform="translate(${f(s.x + markOff(s, 'orn')[0] - w / 2)} ${f(ornY(geo))}) scale(0.004 -0.004)" d="${ORN_GLYPHS[s.orn]}" fill="currentColor"/>`;
          for (const a of ornAccPos(geo)) body += `<g transform="translate(${f(a.x)} ${f(a.y)}) scale(${ORN_ACC_K})">${glyphSvg(a.acc, 0, 0)}</g>`;
        }
        for (const m of articMarks(geo)) body += articSvg(m);
        if (geo.gliss) body += glissSvg(geo.gliss, s.gliss);
        if (geo.arp) body += glissSvg({ x1: geo.arp.x, y1: geo.arp.y2, x2: geo.arp.x, y2: geo.arp.y1 }, 'gliss');
        if (s.dots) {
          const dx = Math.max(...geo.heads.map(h => h.x)) + HEAD_RX + 0.45;
          for (const h of geo.heads) {
            const dy = h.p % 2 === 0 ? h.y - 0.5 : h.y;
            for (let k = 0; k < s.dots; k++) body += `<circle cx="${f(dx + k * 0.5)}" cy="${f(dy)}" r="0.18" fill="currentColor"/>`;
          }
        }
      } else if (geo.type === 'mrepeat') {
        body += mrepeatSvg(s.x);
      } else if (geo.type === 'rest') {
        const rs = s.mmrest ? mmrestSvg(s.x, s.mmrest) : restSvg(s.dur, s.x) + (s.dots ? `<circle cx="${f(s.x + 1.0)}" cy="1.5" r="0.18" fill="currentColor"/>` : '');
        body += geo.dy ? `<g transform="translate(0 ${f(geo.dy)})">${rs}</g>` : rs;
      } else if (geo.type === 'keysig') {
        for (const a of geo.items) body += glyphSvg(a.acc, a.x, yFromPos(a.p));
      } else if (geo.type === 'clef') {
        // küçük anahtar: sol anahtarı Sol çizgisinde (y=3), fa anahtarı Fa çizgisinde (y=1) sabit kalır
        const k = 0.75, cy = C_CLEF_Y[s.clef] != null ? C_CLEF_Y[s.clef] : s.clef === 'bass' ? 1 : 3, ty = cy - cy * k;
        body += `<g transform="translate(${f(s.x)} ${f(ty)}) scale(${k})">${clefSvg(s.clef, 0)}</g>`;
      } else if (geo.type === 'timesig') {
        body += tsSvg(s, s.x);
      } else if (geo.type === 'bar') {
        const kind = s.id === finalBar ? 'final' : s.kind;
        if (kind === 'dashed') body += dashedBar(s.x);
        else if (kind === 'double') body += `<line x1="${f(s.x - 0.35)}" y1="0" x2="${f(s.x - 0.35)}" y2="4" stroke="currentColor" stroke-width="0.12"/><line x1="${f(s.x)}" y1="0" x2="${f(s.x)}" y2="4" stroke="currentColor" stroke-width="0.12"/>`;
        else if (kind === 'final') body += `<line x1="${f(s.x - 0.5)}" y1="0" x2="${f(s.x - 0.5)}" y2="4" stroke="currentColor" stroke-width="0.12"/><line x1="${f(s.x)}" y1="0" x2="${f(s.x)}" y2="4" stroke="currentColor" stroke-width="0.45"/>`;
        else if (s.kind === 'repStart' || s.kind === 'repEnd' || s.kind === 'repBoth') {
          const thick = (x) => `<line x1="${f(x)}" y1="0" x2="${f(x)}" y2="4" stroke="currentColor" stroke-width="0.45"/>`;
          const thin = (x) => `<line x1="${f(x)}" y1="0" x2="${f(x)}" y2="4" stroke="currentColor" stroke-width="0.12"/>`;
          const dots = (x) => `<circle cx="${f(x)}" cy="1.5" r="0.22" fill="currentColor"/><circle cx="${f(x)}" cy="2.5" r="0.22" fill="currentColor"/>`;
          body += thick(s.x);
          if (s.kind !== 'repEnd') body += thin(s.x + 0.5) + dots(s.x + 0.95);
          if (s.kind !== 'repStart') body += thin(s.x - 0.5) + dots(s.x - 0.95);
        }
        else body += `<line x1="${f(s.x)}" y1="0" x2="${f(s.x)}" y2="4" stroke="currentColor" stroke-width="0.13"/>`;
      } else if (geo.type === 'slur') {
        const a = geo.arc;
        body += slurPath(a);
      } else if (geo.type === 'nav') {
        body += navSvg(s.kind, s.kind === 'segno' || s.kind === 'coda' ? s.x : geo.right, geo.y, geo.text);
      } else if (geo.type === 'text') {
        const L = geo.look, b = geo.box;
        const tx = L.anchor === 'middle' ? s.x : s.x + (s.box ? 0.35 : 0) - (s.chord ? 0.6 : 0);
        if (s.box) body += `<rect x="${f(b.minX + 0.15)}" y="${f(b.minY - 0.05)}" width="${f(b.maxX - b.minX - 0.3)}" height="${f(b.maxY - b.minY + 0.1)}" fill="none" stroke="currentColor" stroke-width="0.1"/>`;
        body += `<text class="${L.cls}" x="${f(tx)}" y="${f(geo.y)}"${L.anchor === 'middle' ? ' text-anchor="middle"' : ''}>${esc(L.shown != null ? L.shown : s.text)}</text>`;
      } else if (geo.type === 'hairpin') {
        const { x1, x2, y } = geo, o = 0.55;
        if (s.line) { // cresc. / dim. çizgisi: italik sözcük, ardından kesik çizgi
          const word = s.kind === 'dim' ? 'dim.' : 'cresc.', tw = word.length * 0.57 + 0.4;
          body += `<text class="stext i" x="${f(x1)}" y="${f(y + 0.45)}">${word}</text>` +
            (x2 > x1 + tw + 0.3 ? `<line x1="${f(x1 + tw)}" y1="${f(y + 0.1)}" x2="${f(x2)}" y2="${f(y + 0.1)}" stroke="currentColor" stroke-width="0.1" stroke-dasharray="0.45 0.45"/>` : '');
        } else body += s.kind === 'dim'
          ? `<path d="M${f(x1)} ${f(y - o)} L${f(x2)} ${f(y)} L${f(x1)} ${f(y + o)}" stroke="currentColor" stroke-width="0.1" fill="none"/>`
          : `<path d="M${f(x2)} ${f(y - o)} L${f(x1)} ${f(y)} L${f(x2)} ${f(y + o)}" stroke="currentColor" stroke-width="0.1" fill="none"/>`;
        // seçiliyken iki uçta tutamaç (uçtan sürükleyince uzar/kısalır)
        if (opts.selected === id && !(opts.multi && opts.multi.size) && !doc.print) body += [x1, x2].map(hx => `<circle class="hhandle" cx="${f(hx)}" cy="${f(y)}" r="0.32"/>`).join('');
      } else if (geo.type === 'ottava' || geo.type === 'pedal') {
        body += spanSvg(s, geo);
        if (opts.selected === id && !(opts.multi && opts.multi.size) && !doc.print) body += [geo.x1, geo.x2].map(hx => `<circle class="hhandle" cx="${f(hx)}" cy="${f(geo.y)}" r="0.32"/>`).join('');
      } else if (geo.type === 'volta') {
        const vy = geo.y;
        body += `<path d="M${f(s.x)} ${f(vy + 1.3)} L${f(s.x)} ${f(vy)} L${f(geo.end)} ${f(vy)} L${f(geo.end)} ${f(vy + 1.3)}" stroke="currentColor" stroke-width="0.11" fill="none"/>` +
          `<text class="voltanum" x="${f(s.x + 0.5)}" y="${f(vy + 1.4)}">${s.n}.</text>`;
      }
      g += `<g class="${cls}" data-id="${id}">${body}</g>`;
    }

    // kiriş çizimi
    for (const b of lay.beams) {
      if (!vis(b.gs[0].stemX - 1, b.gs[b.gs.length - 1].stemX + 1)) continue;
      const t = 0.48, s = b.dir === 'up' ? 1 : -1;
      const levels = b.gs.map(g => BEAM_COUNT[g.sym.dur] || 1);
      const max = Math.max(...levels);
      const brk = secondaryBreaks(b.gs.map(g => g.sym)); // elle ya da kendiliğinden kırılan ikincil kirişler
      const sel = b.gs.some(g => isSel(g.sym.id)) ? ' selected' : '';
      let body = '';
      for (let lv = 0; lv < max; lv++) {
        let i = 0;
        while (i < b.gs.length) {
          if (levels[i] <= lv) { i++; continue; }
          let j = i;
          // ikincil kirişler (2. düzey ve üstü) elle kırılmış notada biter: birinci kiriş sürer (sym.bk)
          while (j + 1 < b.gs.length && levels[j + 1] > lv && !(lv >= 1 && brk.has(b.gs[j].sym))) j++;
          let xa = b.gs[i].stemX, xb = b.gs[j].stemX;
          if (i === j) { // kısa kiriş parçası: kırılmanın sağında kalan nota gruba doğru, öbürleri geriye kısa çıkıntı
            const brokeLeft = lv >= 1 && i > 0 && brk.has(b.gs[i - 1].sym);
            if ((i > 0 && !brokeLeft) || i === b.gs.length - 1) xa = xb - 1.0; else xb = xa + 1.0;
          }
          const off = s * lv * 0.75;
          const ya = b.y0 + b.slope * (xa - b.x0) + off, yb = b.y0 + b.slope * (xb - b.x0) + off;
          body += `<polygon points="${f(xa)},${f(ya)} ${f(xb)},${f(yb)} ${f(xb)},${f(yb + s * t)} ${f(xa)},${f(ya + s * t)}" fill="currentColor"/>`;
          i = j + 1;
        }
      }
      g += `<g class="sym beam${sel}" data-beam="${b.id}">${body}</g>`;
    }
    // bağlar: bağlı notadan sonraki notanın aynı perdesine (sonraki satırdaysa satır sonuna)
    const staffNotes = [...lay.geoms.values()].filter(q => q.type === 'note').sort((p, q) => p.sym.x - q.sym.x);
    staffNotes.forEach((a, i) => {
      if (!a.sym.tie) return;
      const b = staffNotes[i + 1];
      const below = a.dir === 'up', sgn = below ? 1 : -1;
      for (const h of a.heads) {
        const k = b && b.heads.find(q => q.p === h.p);
        if (b && !k) continue;
        const x1 = h.x + 0.55, x2 = k ? k.x - 0.55 : widthSpaces - 0.8;
        const y = h.y + sgn * 0.55;
        if (!vis(x1, x2)) continue;
        const sel = isSel(a.sym.id) ? ' selected' : '';
        g += `<g class="sym${sel}">${arcPath(x1, y, x2, y, (x1 + x2) / 2, y + sgn * Math.min(1.2, 0.45 + (x2 - x1) * 0.08), sgn, 0.13)}</g>`;
      }
    });

    // önceki satırdan gelen bağ: satır başından ilk notaya
    if (prevLast && prevLast.sym.tie && staffNotes[0]) {
      const first = staffNotes[0];
      const below = prevLast.dir === 'up', sgn = below ? 1 : -1;
      for (const k of first.heads) {
        if (!prevLast.heads.some(h => h.p === k.p)) continue;
        const x1 = z.musicStart - 0.3, x2 = k.x - 0.55, y = k.y + sgn * 0.55;
        if (x2 - x1 < 0.4) continue;
        g += `<g class="sym">${arcPath(x1, y, x2, y, (x1 + x2) / 2, y + sgn * Math.min(1.2, 0.45 + (x2 - x1) * 0.08), sgn, 0.13)}</g>`;
      }
    }
    prevLast = staffNotes.length ? staffNotes[staffNotes.length - 1] : null;

    // n'lemeler: baş tarafında ince yay, ortasındaki boşlukta rakam
    for (const { grp, n, x1, x2, base, slope, bulge, half, apex, above } of lay.tuplets) {
      if (!vis(x1, x2)) continue;
      const sel = grp.some(q => isSel(q.sym.id)) ? ' selected' : '';
      const sgn = above ? -1 : 1, mx = (x1 + x2) / 2, W = x2 - x1;
      const pt = t => { const x = x1 + W * t; return `${f(x)} ${f(base + slope * (x - x1) + sgn * bulge * 4 * t * (1 - t))}`; };
      const piece = (t0, t1) => { const N = 10; let d = `M${pt(t0)}`; for (let i = 1; i <= N; i++) d += ` L${pt(t0 + (t1 - t0) * i / N)}`; return d; };
      const gap = Math.min(0.45, (half + 0.1) / (W || 1));
      let body = `<path d="${piece(0, 0.5 - gap)} ${piece(0.5 + gap, 1)}" stroke="currentColor" stroke-width="0.09" fill="none" stroke-linecap="round"/>`;
      body += `<text class="tupletnum" x="${f(mx)}" y="${f(apex + 0.6)}" text-anchor="middle">${n}</text>`;
      g += `<g class="sym${sel}">${body}</g>`;
    }

    // güfte: hece notanın altında ortalanır; kelime içinde tire, uzatılan hecede çizgi. Her kıta ayrı satırda.
    const wOf = t => Math.max(0.6, [...t].length * 0.72);
    for (const v of verseList) {
      const lyr = staffNotes.filter(q => getLyric(q.sym, v));
      if (!lyr.length) continue;
      const by = lay.lyricY + (v - 1) * VERSE_GAP;
      const Lof = q => getLyric(q.sym, v);
      let body = '';
      lyr.forEach((q, i) => {
        const L = Lof(q);
        if (L.cont) return;
        if (view && (q.sym.x < view.x0 - 12 || q.sym.x > view.x1 + 2)) return; // görünür pencerenin dışı
        const x = q.sym.x, w = wOf(L.text), end = x + w / 2;
        if (vStarts && doc.print && vStarts.get(v) === q.sym.id) body += `<text class="lyric versenum" x="${f(x - w / 2 - 0.35)}" y="${f(by)}" text-anchor="end">${v}.</text>`;
        body += `<text class="lyric" x="${f(x)}" y="${f(by)}" text-anchor="middle">${esc(L.text)}</text>`;
        let k = i + 1;
        while (k < lyr.length && Lof(lyr[k]).cont) k++;
        const conts = lyr.slice(i + 1, k);
        const next = lyr[k];
        if (L.hyphen) {
          const nx = next ? next.sym.x - wOf(Lof(next).text) / 2 : end + 2.2;
          if (nx - end > 0.7) {
            // uzun boşlukta birden çok tire
            const n = Math.max(1, Math.floor((nx - end) / 5));
            for (let t = 1; t <= n; t++) { const hx = end + (nx - end) * t / (n + 1); body += `<line class="lyricline" x1="${f(hx - 0.3)}" y1="${f(by - 0.42)}" x2="${f(hx + 0.3)}" y2="${f(by - 0.42)}"/>`; }
          }
        } else if (conts.length) {
          const x2 = conts[conts.length - 1].sym.x + 0.6;
          if (x2 > end + 0.3) body += `<line class="lyricline" x1="${f(end + 0.2)}" y1="${f(by)}" x2="${f(x2)}" y2="${f(by)}"/>`;
        }
      });
      g += `<g class="lyrics" data-verse="${v}">${body}</g>`;
    }
    // ölçü numaraları (tek porte): her ölçünün üstünde, ölçü çizgisinin hemen sağında
    if (opts.measureNos) for (const mn of opts.measureNos) {
      if ((mn.staff !== si && !(mn.staff === 0 && rows.row[0] < 0 && si === rows.staffAt[0])) || (mn.first && mn.n === 1) || !vis(mn.x, mn.x + 2)) continue;
      g += `<text class="mno" x="${f(mn.x + 0.3)}" y="-1.4">${mn.n}</text>`;
    }

    // çok partili: grup içinde ve çok porteli partide ölçü çizgisi alttaki porteye kesintisiz geçer
    if (joined[si]) for (const geo of lay.geoms.values()) {
      if (geo.type !== 'bar' || !symVis(geo)) continue;
      g += `<g class="sym${isSel(geo.sym.id) ? ' selected' : ''}" data-id="${geo.sym.id}">${barLines(geo.sym, geo.sym.id === finalBar ? 'final' : geo.sym.kind, 4, SYS_H)}</g>`;
    }

    g += '</g>';
    out += g;
    staffSvgs[si] = g;
  });
  if (multiDoc) heads += systemBracketsSvg(doc, joined);
  if (opts.cache && !C) Object.assign(opts.cache, { courtesy, measures, layouts });
  return { svg: out, heads, layouts, staffSvgs, staffHeads };
}
