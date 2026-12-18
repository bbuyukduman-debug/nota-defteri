// Yazdırma / PDF: takdim edilebilir nota dizgisi (internetsiz).
// - Notalar süreye göre aralıklanır, satırlar dengeli kırılır (yarım kalan satır olmaz) ve iki yana yaslanır.
// - Sayfalar uygulama tarafından A4 olarak dizilir: başlık, alt başlık, ölçü numaraları, sayfa numarası;
//   tarayıcının kendi üst/alt bilgisi basılmaz (@page kenarı 0). Satırlar sayfaya dikeyde dengeli yayılır.
// Tarayıcının yazdırma penceresinden "PDF olarak kaydet" seçilir.

import { kunyeHtml, kunyeHeightMm, endBlocksPrint, copyrightPrint } from './kunye.js';
import { renderSheet, textLook, zonesFor, SYS_H, STAFF_TOP, CLEF_END, VERSE_GAP } from './render.js';
import { ACCS } from './accidentals.js';
import { courtesyAccs } from './measures.js';
import { lyricChars, versesOf } from './lyrics.js';
import { isHeaderKeysig, clefAt, keysigAt, moveKeyAccs, beatsOf, isMultiDoc, isGlobal, tsExtra, tsTotalW } from './model.js';
import { staffRows, partName } from './parts.js';

const MARGIN_TOP = 14, MARGIN_BOTTOM = 16;
const PAGE_W_MM = 180;                     // 210 − 2 × 15 mm yazı alanı (dikey)
/** Sayfa yönü (sayfa düzeninde seçilir): dikey A4 ya da yatay A4 */
export const isLandscape = doc => !!doc && doc.printOrient === 'landscape';
const pageH = doc => (isLandscape(doc) ? 210 : 297);       // sayfa yüksekliği (mm)
const textW = doc => (isLandscape(doc) ? 267 : PAGE_W_MM); // yazı alanı genişliği (mm)
export const SPACE_MM = 1.75;              // porte aralığı (porte yüksekliği 7 mm)
const W0 = Math.floor(PAGE_W_MM / SPACE_MM); // satır genişliği (aralık), nota boyutu %100
/** Sayfa düzeninde seçilen nota boyutu (1 = %100; porte aralığı 1,75 mm) */
export const printScaleOf = doc => Math.max(0.6, Math.min(1.4, +(doc && doc.printScale) || 1));
/** Yazdırma satır genişliği (aralık): nota küçüldükçe satıra daha çok ölçü sığar */
const widthOf = doc => Math.floor(textW(doc) / (SPACE_MM * printScaleOf(doc)));
/** Elle düzen kırılması (ölçü çizgisinde, ölçüden sonra): satır sonu, sayfa sonu ya da satırda tut */
export const BREAKS = ['line', 'page', 'keep'];
const hardBreak = b => b === 'line' || b === 'page';
const MARKS = new Set(['slur', 'volta']);
const FLOAT = new Set(['slur', 'volta', 'nav', 'text', 'hairpin', 'ottava', 'pedal']); // ölçüde yer kaplamayan işaretler
const SPAN = new Set(['hairpin', 'ottava', 'pedal']); // ucu bittiği notaya göre yeniden hesaplanan işaretler

const MAX_STRETCH = 1.45;
const SLOT = new Set(['note', 'rest', 'bar', 'clef', 'keysig', 'timesig']);

/** Bir satırın notalarını ölçülere böl (ölçü çizgisi ölçünün sonundadır) */
function measuresOf(doc, si) {
  const z = zonesFor(doc, si);
  const syms = doc.symbols
    .filter(s => s.staff === si && !isHeaderKeysig(s) && !(s.type === 'timesig' && si === 0 && s.x < z.musicStart))
    .sort((a, b) => a.x - b.x);
  const out = [];
  let cur = { syms: [] };
  for (const s of syms) {
    cur.syms.push(s);
    if (s.type === 'bar') { cur.end = s.x + 0.6; cur.bar = s; out.push(cur); cur = { syms: [] }; }
  }
  if (cur.syms.some(s => !FLOAT.has(s.type))) { cur.end = Math.max(...cur.syms.map(s => s.x)) + 2; out.push(cur); }
  // ölçünün başında geçerli anahtar (satır ortasındaki anahtar değişikliklerine göre)
  for (const m of out) m.clefIn = clefAt(doc, si, (m.syms.length ? Math.min(...m.syms.map(s => s.x)) : 0) - 1e-3);
  return out;
}

/** Ölçünün sembollerini süreye göre aralıkla. Döndürür: { items: [{ sym, x }], width } */
function spaceMeasure(m, courtesy = new Map()) {
  const syms = m.syms.filter(s => !FLOAT.has(s.type)).sort((a, b) => a.x - b.x);
  const items = [];
  let cursor = 0.6, prevNote = null;
  for (const s of syms) {
    if (s.type === 'note' && prevNote && Math.abs(s.x - prevNote.sym.x) < 0.8 && !(s.beam && s.beam === prevNote.sym.beam)) { items.push({ sym: s, x: prevNote.x }); continue; }
    if (s.type === 'note' || s.type === 'rest') {
      const pre = (courtesy.has(s.id) ? 2.1 : s.heads && s.heads.some(h => h.acc) ? 1.3 : 0) + (s.graces ? s.graces.length * 1.35 + 0.3 : 0);
      const lc = s.type === 'note' ? lyricChars(s) : 0, lyric = lc ? lc * 0.75 + 0.9 : 0;
      // akor sembolü notanın hizasından başlar: sonraki notaya kadar sığsın (yan yana akorlar üst üste binmesin)
      const ch = m.syms.find(q => q.type === 'text' && q.chord && Math.abs(q.x - s.x) < 0.7);
      const chordW = ch ? textLook(ch).w + 1.2 : 0;
      const adv = s.mmrest ? 4.4 : Math.max(2.2 + 1.7 * Math.sqrt(beatsOf(s)), lyric, chordW);
      cursor += pre + (s.mmrest ? 3.6 : 0); // çok ölçülük susun çubuğu ortasından ±3 uzanır
      const it = { sym: s, x: cursor };
      items.push(it);
      prevNote = s.type === 'note' ? it : null;
      cursor += adv;
    } else if (s.type === 'timesig') {
      const e = tsExtra(s); items.push({ sym: s, x: cursor + 1.0 + e / 2 }); cursor += 2.8 + e; prevNote = null;
    } else if (s.type === 'clef') {
      // satır ortasında anahtar değişikliği
      items.push({ sym: s, x: cursor + 0.2, adv: 2.2 }); cursor += 2.2; prevNote = null;
    } else if (s.type === 'keysig') {
      const w = s.accs.reduce((a, k) => a + (ACCS[k.acc] || { w: 1 }).w + 0.15, 0) + 0.7;
      items.push({ sym: s, x: cursor + 0.1, adv: w }); cursor += w; prevNote = null;
    } else if (s.type === 'bar') {
      cursor += 0.2; items.push({ sym: s, x: cursor });
      cursor += s.kind === 'repStart' || s.kind === 'repBoth' ? 1.6 : 0.8; prevNote = null;
    } else if (s.type === 'mrepeat') {
      cursor += 2.4; items.push({ sym: s, x: cursor }); cursor += 2.4; prevNote = null;
    } else items.push({ sym: s, x: cursor });
  }
  for (const s of m.syms.filter(s => MARKS.has(s.type))) items.push({ sym: s, x: 0.3, mark: true });
  // dönüş işaretleri: senyö/coda yazıldığı notanın hizasında, D.C./Fin/Son ölçünün sonunda
  for (const s of m.syms.filter(s => s.type === 'nav')) {
    if (s.kind === 'segno' || s.kind === 'coda') {
      const near = items.filter(it => it.sym.type === 'note' || it.sym.type === 'rest').sort((a, b) => Math.abs(a.sym.x - s.x) - Math.abs(b.sym.x - s.x))[0];
      items.push({ sym: s, x: near && Math.abs(near.sym.x - s.x) < 2 ? near.x : (s.x < (items[0] ? items[0].sym.x : 0) ? 0.3 : cursor - 0.4), mark: true });
    } else { const barIt = items.find(it => it.sym.type === 'bar'); items.push({ sym: s, x: barIt ? barIt.x - 0.3 : cursor - 0.4, mark: true }); }
  }
  // yazı ve çatal: en yakın notayla birlikte (notaya göre kayması korunur, en çok 1,5 aralık)
  for (const s of m.syms.filter(s => s.type === 'text' || SPAN.has(s.type))) {
    const near = items.filter(it => it.sym.type === 'note' || it.sym.type === 'rest').sort((a, b) => Math.abs(a.sym.x - s.x) - Math.abs(b.sym.x - s.x))[0];
    const x = near && Math.abs(near.sym.x - s.x) < 3 ? near.x + Math.max(-1.5, Math.min(1.5, s.x - near.sym.x)) : (s.x < (items[0] ? items[0].sym.x : 0) ? 0.3 : cursor - 0.4);
    items.push({ sym: s, x: Math.max(0.2, x), mark: true });
  }
  return { items, width: cursor };
}

/** Çok uzun (ölçü çizgisiz) bölümü parçalara böl */
function splitSpaced(sp, maxW) {
  if (sp.width <= maxW) return [sp];
  const parts = [];
  let cur = { items: [], width: 0 }, base = 0;
  for (const it of sp.items) {
    if (!it.mark && it.x - base > maxW - 3 && cur.items.length) {
      cur.width = it.x - base - 0.6; parts.push(cur); cur = { items: [], width: 0 }; base = it.x - 0.6;
    }
    cur.items.push({ ...it, x: it.mark ? 0.3 : it.x - base });
  }
  cur.width = sp.width - base;
  parts.push(cur);
  return parts;
}

/** Yazdırma satır başı genişliği (sıkı): anahtar + donanım (+ ilk satırda ölçü) */
function headerWidth(keyAccs, ts) {
  const used = (keyAccs || []).reduce((a, k) => a + (ACCS[k.acc] || { w: 1 }).w + 0.15, 0);
  const tsW = !ts ? 0 : (Math.max(String(ts.num || '').length, String(ts.den || '').length) > 1 ? 3.7 : 2.6) + tsTotalW(ts);
  return CLEF_END + 0.3 + used + (used ? 0.4 : 0) + tsW + 0.8;
}

/**
 * Dengeli satır kırma: ölçüleri satırlara, satırların doluluğu birbirine yakın olacak şekilde dağıt
 * (yarım kalan satır ve aşırı gerilmiş tek ölçülü satır olmaz). Dinamik programlama.
 */
function breakLines(measures, availFirst, availRest, isDocEnd) {
  const n = measures.length;
  const best = new Array(n + 1).fill(Infinity), next = new Array(n + 1).fill(n);
  best[n] = 0;
  for (let i = n - 1; i >= 0; i--) {
    let w = 0;
    for (let j = i + 1; j <= n; j++) {
      w += measures[j - 1].width;
      const avail = i === 0 ? availFirst : availRest;
      if (w > avail && j > i + 1) break;
      const r = avail / Math.max(1, w);
      const last = j === n;
      const brk = measures[j - 1].brk;
      let cost;
      if (w > avail) cost = 1e6;                                       // tek ölçü bile sığmıyor
      else if (hardBreak(brk)) cost = 0;                               // elle kırılan satır: kalanı ne kadarsa (önceki satırlar değişmez)
      else if (last && isDocEnd) cost = r > 2.2 ? (r - 2.2) * 30 : 0; // eserin son satırı doğal genişlikte kalabilir
      else cost = (r - 1) ** 2 * 100 + (r > 1.9 ? 800 : 0);
      cost += 12; // daha az satır tercih edilir
      if (brk === 'keep' && !last) cost += 4000; // satırda tut: sığmazsa yine de kırılır
      if (cost + best[j] < best[i]) { best[i] = cost + best[j]; next[i] = j; }
      if (hardBreak(brk)) break; // elle satır/sayfa sonu: satır burada biter
    }
  }
  const out = [];
  for (let i = 0; i < n; i = next[i]) out.push(measures.slice(i, next[i]));
  return out;
}

/** Yazdırma belgesi */
export function buildPrintDoc(doc) {
  const W = widthOf(doc);
  const out = { ...doc, print: true, staves: [], symbols: [], measureNos: [], staffEnds: [], stretch: [], pageBreaks: [] };
  let nextId = 1;
  const id = () => 'p' + (nextId++);
  const idMap = new Map();
  const courtesy = courtesyAccs(doc);
  const headerTs = doc.symbols.find(s => s.type === 'timesig' && s.staff === 0 && s.x < zonesFor(doc, 0).musicStart);

  // 1) bölümler: donanımı ya da anahtarı değişen satır yeni bölüm başlatır
  const segments = [];
  let seg = null, measNo = 0, keyNow = [], afterDashed = false;
  doc.staves.forEach((st, si) => {
    const own = doc.symbols.find(s => isHeaderKeysig(s) && s.staff === si);
    const clef = st.clef || 'treble';
    if (!seg || (own && si > 0) || seg.clef !== clef) {
      if (own) keyNow = own.accs.map(a => ({ ...a }));
      seg = { clef, key: keyNow, ownKey: !!own || !segments.length, measures: [] };
      segments.push(seg);
    }
    for (const m of measuresOf(doc, si)) {
      // kesik çizgiden sonraki parça aynı ölçünün devamıdır: numara artmaz
      if (!afterDashed) measNo++;
      afterDashed = !!(m.bar && m.bar.kind === 'dashed');
      const parts = splitSpaced(spaceMeasure(m, courtesy), W - headerWidth(keyNow, null) - 1);
      parts.forEach((sp, k) => { sp.src = m; sp.no = measNo; sp.cont = k > 0; seg.measures.push(sp); });
      if (m.bar && m.bar.brk) parts[parts.length - 1].brk = m.bar.brk;
      const mm = m.syms.find(s => s.mmrest); // çok ölçülük sus: ölçü numaraları atlanır
      if (mm) measNo += mm.mmrest - 1;
    }
  });
  if (!segments.length) segments.push({ clef: 'treble', key: [], ownKey: true, measures: [] });

  // 2) satırlara dağıt ve yerleştir
  let li = -1;
  let runClef = 'treble';
  let carryRep = false; // önceki satır tekrar başlangıcıyla (‖:) bitti: işaret bu satırın başına geçer
  segments.forEach((sg, gi) => {
    const availFirst = W - 0.6 - headerWidth(sg.key, gi === 0 ? headerTs : null);
    const availRest = W - 0.6 - headerWidth(sg.key, null);
    const lines = sg.measures.length ? breakLines(sg.measures, availFirst, availRest, gi === segments.length - 1) : [[]];
    lines.forEach((lm, k) => {
      li++;
      // satır başındaki anahtar: satırın ilk ölçüsünde geçerli olan; ölçü anahtar/donanım değişikliğiyle
      // başlıyorsa değişiklik satır başına alınır
      const first = lm[0];
      let lineClef = first && !first.cont ? first.src.clefIn : k === 0 ? sg.clef : runClef;
      let leadKey = null, cut = 0;
      const skip = new Set();
      if (first && !first.cont) {
        for (const it of first.items) {
          if (it.mark) continue;
          if (it.sym.type === 'clef' && !leadKey) { lineClef = it.sym.clef; skip.add(it); cut += it.adv; }
          else if (it.sym.type === 'keysig' && !leadKey) { leadKey = it.sym; skip.add(it); cut += it.adv; }
          else break;
        }
      }
      const nl = (doc.staves[0] || {}).lines; // vurmalı partinin çizgi sayısı (tek partili çıktı)
      out.staves.push(nl ? { clef: lineClef, lines: nl } : { clef: lineClef });
      if (leadKey) {
        const accs = moveKeyAccs(leadKey.accs.filter(a => a.acc !== 'natural'), clefAt(doc, leadKey.staff, leadKey.x), lineClef);
        out.symbols.push({ id: id(), type: 'keysig', staff: li, x: CLEF_END + 0.4, accs });
      } else if (k === 0 && sg.ownKey && sg.key.length) out.symbols.push({ id: id(), type: 'keysig', staff: li, x: CLEF_END + 0.4, accs: moveKeyAccs(sg.key, sg.clef, lineClef) });
      if (li === 0 && headerTs) out.symbols.push({ ...headerTs, id: id(), staff: 0, x: 1 });
      out.measureNos[li] = lm.length ? lm[0].no : null;
      let start = zonesFor(out, li).musicStart + 1.4; // anahtar/donanım/ölçüden sonra nefes payı
      if (carryRep) {
        out.symbols.push({ id: id(), type: 'bar', staff: li, x: start - 0.6, kind: 'repStart' });
        start += 1.4;
        carryRep = false;
      }
      const natural = lm.reduce((a, m) => a + m.width, 0) - cut;
      const docLast = gi === segments.length - 1 && k === lines.length - 1;
      // satırın son öğesi ölçü çizgisiyse, çizgi tam sağ kenara gelsin (sonrasındaki boşluk sayılmaz)
      const lastM = lm[lm.length - 1];
      const lastBarIt = lastM ? [...lastM.items].reverse().find(it => it.sym.type === 'bar') : null;
      const tail = lastBarIt ? lastM.width - lastBarIt.x : 0;
      let r = (W - 0.6 - start) / Math.max(1, natural - tail);
      if (docLast) r = Math.min(1, r);
      // seyrek satır aşırı gerilmesin: oran en çok MAX_STRETCH; kalan boşluk notalar/çizgiler arasına eşit dağıtılır
      // (uzun notaların ardında dev boşluklar olmaz, satır yine sağ kenarda biter)
      const full = r;
      r = Math.max(0.6, Math.min(r, MAX_STRETCH));
      out.stretch[li] = r;
      const slotXs = [];
      {
        let cur = start - cut * r;
        for (const m of lm) {
          for (const it of m.items) if (!skip.has(it) && !it.mark && SLOT.has(it.sym.type)) slotXs.push(cur + it.x * r);
          cur += m.width * r;
        }
      }
      const uniq = [...new Set(slotXs.map(x => Math.round(x * 1000) / 1000))].sort((a, b) => a - b);
      const extra = !docLast && lastBarIt && full > r && uniq.length > 1 ? (W - 0.6 - start) * (1 - r / full) / (uniq.length - 1) : 0;
      const shift = x => { if (!extra) return 0; let n = 0; for (const u of uniq) if (u <= x + 0.001) n++; return Math.max(0, n - 1) * extra; };
      let cursor = start - cut * r;
      runClef = lineClef;
      for (const m of lm) {
        for (const it of m.items) {
          if (skip.has(it)) continue;
          const s = it.sym;
          if (s.type === 'clef') runClef = s.clef;
          const c = JSON.parse(JSON.stringify(s));
          delete c.ink;
          if (SPAN.has(c.type)) c._src = { staff: s.staff, endX: s.endX != null ? s.endX : s.x + 6 };
          c.id = id();
          idMap.set(s.id, c.id);
          c.staff = li;
          c.srcId = s.id; // sayfa düzeni: kırılma özgün çizgiye yazılır, işaretler özgün simgede kaydırılır
          const x0 = cursor + it.x * r;
          c.x = (it.mark && m === first && cut ? Math.max(start, x0) : x0) + shift(x0);
          if (c.type === 'volta') {
            const e0 = cursor + m.width * r - 0.4;
            c.endX = s.endX != null && m.src && s.endX <= m.src.end + 0.01 ? e0 + shift(e0) : null;
          }
          out.symbols.push(c);
        }
        cursor += m.width * r;
      }
      // porte her satırda son ölçü çizgisinde biter (taşma olmaz)
      const lastBar = out.symbols.filter(s => s.staff === li && s.type === 'bar').sort((a, b) => b.x - a.x)[0];
      // satır sonundaki tekrar başlangıcı (‖:) sonraki satırın başına alınır; satır düz çizgiyle (ya da :‖ ile) biter
      if (lastBar && lastBarIt && !docLast && !lastM.items.some(it => !it.mark && it.x > lastBarIt.x) && (lastBar.kind === 'repStart' || lastBar.kind === 'repBoth')) {
        lastBar.kind = lastBar.kind === 'repBoth' ? 'repEnd' : 'single';
        carryRep = true;
      }
      if (lastM && lastM.brk === 'page' && !docLast) out.pageBreaks[li] = true;
      if (lastBar && lastBarIt) out.staffEnds[li] = lastBar.x + (lastBar.kind === 'final' || lastBar.kind === 'repEnd' ? 0.05 : 0);
    });
  });
  for (const s of out.symbols) if (s.type === 'slur') { s.from = idMap.get(s.from); s.to = idMap.get(s.to); }
  // çatalın ucu: bittiği yerden önceki son notanın yeni yerine göre (başka satıra taşarsa satır sonunda biter)
  for (const c of out.symbols) if (SPAN.has(c.type) && c._src) {
    const { staff, endX } = c._src;
    delete c._src;
    const n = doc.symbols.filter(q => q.staff === staff && (q.type === 'note' || q.type === 'rest') && q.x <= endX + 0.01).sort((a, b) => b.x - a.x)[0];
    const nc = n && out.symbols.find(q => q.id === idMap.get(n.id));
    if (nc && nc.staff === c.staff) c.endX = Math.max(c.x + 1.5, nc.x + Math.min(1.5, endX - n.x));
    else if (nc && nc.staff > c.staff) c.endX = (out.staffEnds[c.staff] || W - 0.6) - 0.8;
    else c.endX = c.x + 3;
  }
  out.symbols = out.symbols.filter(s => s.type !== 'slur' || (s.from && s.to));
  return out;
}

/** Satırın dikey sınırları (porte aralığı): üst/alt taşan notalar, son parantezi, güfte */
function lineExtent(lay, verses) {
  let top = -1.8, bot = 5.4;
  for (const g of lay.geoms.values()) {
    if (!g.box) continue;
    top = Math.min(top, g.box.minY - 0.4);
    bot = Math.max(bot, g.box.maxY + 0.4);
  }
  for (const t of lay.tuplets || []) { top = Math.min(top, t.box.minY - 0.4); bot = Math.max(bot, t.box.maxY + 0.4); }
  if (verses) bot = Math.max(bot, (lay.lyricY != null ? lay.lyricY : Math.min(8.3, Math.max(6.7, bot - 0.4 + 1.7))) + (verses - 1) * VERSE_GAP + 0.8);
  return { top, bot };
}

/** Takdim edilebilir A4 sayfalarını hazırla (#print) */
/**
 * Satırları aynı sayfa sayısında, sayfaların doluluğu birbirine yakın olacak şekilde yeniden dağıt
 * (ilk sayfa tıklım tıklım, son sayfada iki satır kalmasın). En dolu sayfanın doluluğunu en aza indirir.
 */
export function balancePages(pages, usable, titleBlock, minGap) {
  const P = pages.length;
  if (P < 2) return pages;
  const lines = pages.flatMap(pg => pg.lines);
  const n = lines.length;
  const fill = (i, j, pi) => {
    let mm = 0;
    for (let k = i; k < j; k++) mm += lines[k].mm;
    const avail = usable - (pi === 0 ? titleBlock : 0);
    const used = mm + minGap * (j - i - 1);
    return used > avail ? Infinity : used / avail;
  };
  // best[pi][i]: i. satırdan başlayarak pi..P-1 sayfalarına dağıtımda en dolu sayfanın doluluğu
  const best = Array.from({ length: P + 1 }, () => new Array(n + 1).fill(Infinity));
  const cut = Array.from({ length: P + 1 }, () => new Array(n + 1).fill(n));
  best[P][n] = 0;
  for (let pi = P - 1; pi >= 0; pi--) {
    for (let i = n - 1; i >= 0; i--) {
      for (let j = i + 1; j <= n; j++) {
        const f = fill(i, j, pi);
        if (f === Infinity) break;
        const v = Math.max(f, best[pi + 1][j]);
        if (v < best[pi][i] - 1e-9) { best[pi][i] = v; cut[pi][i] = j; }
      }
    }
  }
  if (best[0][0] === Infinity) return pages;
  let i = 0;
  for (let pi = 0; pi < P; pi++) { const j = cut[pi][i]; pages[pi].lines = lines.slice(i, j); i = j; }
  return pages;
}

const BRK_LABEL = { line: 'satır sonu', page: 'sayfa sonu', keep: 'satırda tut' };
/**
 * Sayfa düzeni görünümü: satırın (sistemin) ölçülerine dokunma alanları ve elle kırılma işaretleri (yalnız ekranda).
 * bars: satırdaki ölçü çizgileri [{ x, id (özgün çizgi), brk }]; tail: son çizgiden sonra çizgisiz ölçü var.
 */
function layoutOverlay(bars, x0, xEnd, yTop, yBot, tail) {
  let svg = '';
  let px = x0;
  const rect = (a, b, id) => `<rect class="lmeas" data-bar="${id || ''}" x="${f3(a)}" y="${f3(yTop)}" width="${f3(Math.max(0.5, b - a))}" height="${f3(yBot - yTop)}"/>`;
  for (const b of bars) { svg += rect(px, b.x, b.id); px = b.x; }
  if (tail && xEnd > px + 0.5) svg += rect(px, xEnd, '');
  for (const b of bars) if (b.brk && BRK_LABEL[b.brk]) {
    svg += `<g class="lbrk ${b.brk}"><line x1="${f3(b.x)}" x2="${f3(b.x)}" y1="${f3(yTop)}" y2="${f3(yBot)}"/>` +
      `<text x="${f3(b.x - 0.3)}" y="${f3(yTop + 0.9)}" text-anchor="end">${BRK_LABEL[b.brk]}</text></g>`;
  }
  return svg;
}

/**
 * Yazdırma/PDF için A4 sayfaları. opts.layout: sayfa düzeni görünümü (ölçülere dokunma alanları, kırılma işaretleri).
 */
export function printDoc(doc, container, opts = {}) {
  if (isMultiDoc(doc)) {
    // çok partili: tek görünen parti kendi parti nüshası olarak, birden çoksa partisyon olarak dizilir
    const vis = (doc.parts || []).filter(p => !p.hidden);
    if (vis.length === 1 && doc.parts.length > 1) return printDoc(partDoc(doc, vis[0].id), container, opts);
    return printScore(doc, container, opts);
  }
  const pdoc = buildPrintDoc(doc);
  const W = widthOf(doc), scale = printScaleOf(doc);
  const res = renderSheet(pdoc, W, { showInk: false });

  // satırlar: görünüm + yükseklik
  const lines = pdoc.staves.map((_, i) => {
    // satırdaki en alt kıta (sözü olmayan ara kıtalar da yer tutar: kıtalar her satırda aynı hizada)
    const verses = Math.max(0, ...pdoc.symbols.filter(s => s.staff === i && s.type === 'note').flatMap(versesOf));
    const ext = lineExtent(res.layouts[i], verses);
    const no = pdoc.measureNos[i];
    const top = i > 0 && no ? Math.min(ext.top, -2.7) : ext.top, bot = ext.bot; // ölçü numarası kesilmesin
    let svgBody = res.staffSvgs[i] + res.staffHeads[i];
    if (i > 0 && no) svgBody += `<g transform="translate(0 ${i * SYS_H + STAFF_TOP})"><text class="measno" x="0.6" y="-1.3">${no}</text></g>`;
    if (opts.layout) {
      const oy = i * SYS_H + STAFF_TOP;
      const bars = pdoc.symbols.filter(s => s.staff === i && s.type === 'bar').sort((a, b) => a.x - b.x);
      const lastX = bars.length ? bars[bars.length - 1].x : -Infinity;
      const tail = pdoc.symbols.some(s => s.staff === i && NOTEISH.has(s.type) && s.x > lastX);
      const srcBrk = id => (doc.symbols.find(q => q.id === id) || {}).brk;
      svgBody += layoutOverlay(bars.map(b => ({ x: b.x, id: b.srcId, brk: srcBrk(b.srcId) })), zonesFor(pdoc, i).musicStart, pdoc.staffEnds[i] || W - 0.6, oy - 1.5, oy + 5.5, tail);
    }
    return { svg: svgBody, y0: i * SYS_H + STAFF_TOP + top, h: bot - top, mm: (bot - top) * SPACE_MM * scale, x0: 0, w: W, pageBreak: !!pdoc.pageBreaks[i] };
  });
  paginate(doc, lines, container);
  return pdoc;
}

/** Satırları (ya da partisyon sistemlerini) A4 sayfalarına diz ve #print'e yaz */
function paginate(doc, lines, container) {
  // sayfalara böl
  const usable = pageH(doc) - MARGIN_TOP - MARGIN_BOTTOM;
  // alıntı (resim) künyesiz; telif ilk sayfanın altında yer tutar; güfte ve açıklama notanın ardından gelir
  const rights = doc.excerpt ? { html: '', mm: 0 } : copyrightPrint(doc);
  const titleBlock = doc.excerpt ? 0 : kunyeHeightMm(doc) + rights.mm;
  if (!doc.excerpt) lines = [...lines, ...endBlocksPrint(doc)];
  const minGap = 3; // satırlar arası en az boşluk (mm)
  // elle sayfa sonları eseri bölümlere ayırır; her bölüm kendi sayfalarına dizilip kendi içinde dengelenir
  const pages = [];
  let chunk = [];
  const flush = () => {
    const firstChunk = !pages.length;
    const cp = [];
    let page = { lines: [], used: firstChunk ? titleBlock : 0, first: firstChunk };
    for (const ln of chunk) {
      const need = ln.mm + (page.lines.length ? minGap : 0);
      if (page.used + need > usable && page.lines.length) { cp.push(page); page = { lines: [], used: 0, first: false }; }
      page.used += ln.mm + (page.lines.length ? minGap : 0);
      page.lines.push(ln);
    }
    cp.push(page);
    balancePages(cp, usable, firstChunk ? titleBlock : 0, minGap);
    pages.push(...cp);
    chunk = [];
  };
  lines.forEach((ln, i) => { chunk.push(ln); if (ln.pageBreak && i < lines.length - 1) { flush(); pages[pages.length - 1].forced = true; } });
  flush();

  // dikey yaslama: satırlar sayfaya dengeli yayılır; son sayfa öncekilerden geniş aralıklı olmaz
  const gapOf = (pg, pi) => {
    const avail = usable - (pi === 0 ? titleBlock : 0);
    const content = pg.lines.reduce((a, l) => a + l.mm, 0);
    const g = pg.lines.length > 1 ? Math.max(minGap, Math.min(14, (avail - content) / (pg.lines.length - 1))) : minGap;
    return pg.forced && content / avail < 0.6 ? Math.min(g, 8) : g; // elle sayfa sonu: az satırlı sayfa yayılmaz
  };
  // eser sonu yazısı olan sayfada notalar yayılmaz (yazı notanın hemen ardından gelsin)
  const gaps = pages.map((pg, pi) => (pg.lines.some(l => l.end) ? Math.min(gapOf(pg, pi), 8) : gapOf(pg, pi)));
  if (pages.length > 1) gaps[gaps.length - 1] = Math.min(gaps[gaps.length - 1], Math.max(...gaps.slice(0, -1)));
  else if (pages[0].lines.reduce((a, l) => a + l.mm, 0) / (usable - titleBlock) < 0.6) gaps[0] = Math.min(gaps[0], 8);
  const partLabel = doc.partLabel ? `<div class="printpart">${escHtml(doc.partLabel)}</div>` : '';
  let html = '';
  pages.forEach((pg, pi) => {
    const gap = gaps[pi];
    html += `<section class="page${isLandscape(doc) ? ' land' : ''}">`;
    if (pg.first && !doc.excerpt) html += partLabel + kunyeHtml(doc, 'printhead kunye');
    else if (partLabel && !doc.excerpt) html += partLabel; // parti nüshasında her sayfanın köşesinde partinin adı
    pg.lines.forEach((l, k) => {
      if (l.end) { html += `<div class="printendwrap" style="margin-top:${k && !pg.lines[k - 1].end ? Math.max(gap, 6).toFixed(2) : 0}mm">${l.html}</div>`; return; }
      html += `<svg class="printsvg printline" xmlns="http://www.w3.org/2000/svg" viewBox="${f3(l.x0)} ${l.y0.toFixed(3)} ${f3(l.w)} ${l.h.toFixed(3)}" width="${textW(doc)}mm" height="${l.mm.toFixed(2)}mm" style="margin-top:${k ? gap.toFixed(2) : 0}mm">${l.svg}</svg>`;
    });
    if (pi === 0 && rights.html) html += rights.html;
    if (pages.length > 1 && !doc.excerpt) html += `<footer class="printfoot">${pi + 1} / ${pages.length}</footer>`;
    html += `</section>`;
  });
  container.innerHTML = html;
}
const f3 = n => String(Math.round(n * 1000) / 1000);
const escHtml = t => String(t).replace(/[<>&"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]));

// ---------- çok partili: parti nüshası ve partisyon ----------

/**
 * Çok partili eserden tek partinin nüshası: partinin porteleri ve partisyon işaretleri (ölçü çizgileri, ölçü,
 * volta, dönüş, tempo ve prova yazıları). Partinin hiç notası olmayan ölçülerine ölçü susu konur.
 */
export function partDoc(doc, partId) {
  const part = (doc.parts || []).find(p => p.id === partId) || (doc.parts || [])[0];
  const ks = doc.staves.map((st, k) => (st.part === part.id ? k : -1)).filter(k => k >= 0);
  const map = new Map(ks.map((k, i) => [k, i]));
  const symbols = [];
  for (const s of doc.symbols) {
    if (map.has(s.staff)) symbols.push({ ...s, staff: map.get(s.staff) });
    else if (s.staff === 0 && isGlobal(s)) symbols.push({ ...s, staff: 0 });
  }
  const out = {
    ...doc, staves: ks.map(k => ({ ...doc.staves[k] })), parts: [{ ...part, hidden: false, mute: false, solo: false }], groups: [],
    symbols, partLabel: partName(part) || '',
  };
  const start = Math.max(...doc.staves.map((_, k) => zonesFor(doc, k).musicStart));
  fillEmptyMeasures(out, start);
  if (out.staves.length === 1) collapseRests(out, start);
  return out;
}

/**
 * Çok ölçülük sus: tek porteli parti nüshasında art arda iki ya da daha çok boş ölçü (yalnız ölçü susu) tek ölçüye
 * toplanır; üstünde ölçü sayısı yazan kalın çizgi çizilir (rest.mmrest = ölçü sayısı). Ölçü işareti, donanım,
 * anahtar, yazı, prova işareti, volta, dönüş işareti ya da düz olmayan ölçü çizgisi topluluğu böler.
 */
export function collapseRests(d, start) {
  const bars = d.symbols.filter(s => s.type === 'bar' && s.staff === 0).sort((a, b) => a.x - b.x);
  const meas = [];
  let px = start;
  for (const b of bars) {
    const inside = d.symbols.filter(s => s.staff === 0 && s !== b && s.x > px && s.x < b.x && s.type !== 'bar');
    const rests = inside.filter(s => s.type === 'rest' && s.mrest);
    const empty = rests.length === 1 && inside.length === 1;
    // volta ölçünün başından başlar (x ≤ px); ölçü başındaki işaretler de toplamayı böler
    const breaker = d.symbols.some(s => s.staff === 0 && ['volta', 'nav', 'timesig', 'keysig', 'clef', 'text'].includes(s.type) && s.x > px - 0.7 && s.x < b.x);
    meas.push({ bar: b, rest: rests[0], empty: empty && !breaker, plainEnd: (!b.kind || b.kind === 'single') && !hardBreak(b.brk) });
    px = b.x;
  }
  const drop = new Set();
  for (let i = 0; i < meas.length;) {
    let j = i;
    while (j < meas.length && meas[j].empty && (j === i || meas[j - 1].plainEnd)) j++;
    if (j - i >= 2) {
      const run = meas.slice(i, j);
      const first = run[0].rest, last = run[run.length - 1];
      first.mmrest = run.length;
      for (const m of run.slice(0, -1)) drop.add(m.bar);
      for (const m of run.slice(1)) drop.add(m.rest);
      first.x = (first.x + last.rest.x) / 2;
      i = j;
    } else i = Math.max(i + 1, j);
  }
  if (drop.size) d.symbols = d.symbols.filter(s => !drop.has(s));
  return d;
}

/** Notası ve susu olmayan ölçülere (her portede) ölçü susu */
function fillEmptyMeasures(d, start) {
  const bars = d.symbols.filter(s => s.type === 'bar' && s.staff === 0).sort((a, b) => a.x - b.x);
  let px = start, n = 0;
  for (const b of bars) {
    d.staves.forEach((_, k) => {
      if (d.symbols.some(s => s.staff === k && (s.type === 'note' || s.type === 'rest' || s.type === 'mrepeat') && s.x > px && s.x < b.x)) return;
      d.symbols.push({ id: `mr${k}.${n}`, type: 'rest', staff: k, x: (px + b.x) / 2, dur: 'w', dots: 0, mrest: true });
    });
    px = b.x; n++;
  }
}

const NAME_EM = 0.78; // parti adı harf genişliği (aralık, yaklaşık)
const NOTEISH = new Set(['note', 'rest', 'mrepeat']);

/**
 * Partisyonun sistemleri: eser (ekrandaki ortak dizgide bütün porteler hizalı) ölçü çizgilerinden sistemlere
 * bölünür; her sistem kendi başına çizilecek çok porteli bir belgedir (doc.print + doc.score). Gizli partiler
 * çizilmez. Wt: satır genişliği (aralık; parti adları dahil).
 */
export function buildScore(doc, Wt = W0) {
  const rows = staffRows(doc);
  const shown = rows.staffAt;
  const start0 = Math.max(...doc.staves.map((_, k) => zonesFor(doc, k).musicStart));
  const bars = doc.symbols.filter(s => s.type === 'bar' && s.staff === 0).sort((a, b) => a.x - b.x);
  const measures = [];
  let px = start0;
  for (const b of bars) { measures.push({ x0: px, x1: b.x, width: Math.max(2, b.x - px), bar: b, brk: b.brk }); px = b.x; }
  const tailX = Math.max(px, ...doc.symbols.filter(s => NOTEISH.has(s.type) && s.x > px).map(s => s.x));
  if (tailX > px) measures.push({ x0: px, x1: tailX + 2.5, width: tailX + 2.5 - px, bar: null });
  measures.forEach((m, i) => { m.no = i + 1; });

  // parti adları: ilk sistemde tam ad, sonrakilerde kısa ad (partinin ilk görünen portesinin hizasında)
  const visParts = (doc.parts || []).filter(p => !p.hidden && doc.staves.some((st, k) => st.part === p.id && rows.row[k] >= 0));
  if (doc.partLabel) visParts.length = 0; // parti nüshası (piyano gibi çok porteli): ad sayfa köşesinde, sistem başında değil
  const nameW = abbr => {
    const len = Math.max(0, ...visParts.map(p => (partName(p, abbr) || '').length));
    return len ? Math.min(abbr ? 9 : 16, len * NAME_EM + 1.2) : 0;
  };
  const nameFirst = nameW(false), nameRest = nameW(true);
  // satır başı: anahtar + en geniş donanım + (ilk sistemde) ölçü + nefes payı
  const keyW = Math.max(0, ...doc.symbols.filter(s => s.type === 'keysig').map(s => s.accs.reduce((a, k) => a + (ACCS[k.acc] || { w: 1 }).w + 0.15, 0)));
  const headTs = doc.symbols.find(s => s.type === 'timesig' && s.staff === 0 && s.x < start0);
  const head = ts => CLEF_END + 0.3 + keyW + (keyW ? 0.4 : 0) + (ts ? (Math.max(String(ts.num || '').length, String(ts.den || '').length) > 1 ? 3.7 : 2.6) : 0) + 1.4;
  const availFirst = Wt - nameFirst - 0.6 - head(headTs), availRest = Wt - nameRest - 0.6 - head(null);
  const lines = measures.length ? breakLines(measures, availFirst, availRest, true) : [];

  const finalId = (() => { const b = bars[bars.length - 1]; return b && !measures.some(m => !m.bar && m.x0 >= b.x) ? b.id : null; })();
  const systems = [];
  lines.forEach((lm, li) => {
    const first = li === 0, last = li === lines.length - 1;
    const x0 = lm[0].x0, x1 = lm[lm.length - 1].x1;
    const nW = first ? nameFirst : nameRest;
    const inSys = s => s.x > x0 + 1e-6 && s.x <= x1 + 1e-6;
    // her portede sistemin başında geçerli anahtar ve donanım (ölçünün ilk notasından önceki değişiklikler satır başına)
    const lead = doc.staves.map((_, k) => {
      const firstNote = doc.symbols.filter(s => s.staff === k && NOTEISH.has(s.type) && inSys(s)).reduce((a, s) => Math.min(a, s.x), x1);
      return firstNote - 1e-3;
    });
    const staves = doc.staves.map((st, k) => ({ ...st, clef: clefAt(doc, k, lead[k]) }));
    const symbols = [];
    doc.staves.forEach((_, k) => {
      const ks = keysigAt(doc, k, lead[k]);
      if (ks) {
        const accs = moveKeyAccs(ks.accs.filter(a => a.acc !== 'natural'), clefAt(doc, k, ks.x), staves[k].clef);
        if (accs.length) symbols.push({ id: `hk${k}`, type: 'keysig', staff: k, x: CLEF_END + 0.4, accs });
      }
    });
    if (first && headTs) symbols.push({ ...headTs, x: 1 });
    const sub = { ...doc, print: true, score: true, staves, symbols, staffEnds: [], measureNos: [], stretch: [] };
    const start = zonesFor(sub, 0).musicStart + 1.4;
    const natural = lm.reduce((a, m) => a + m.width, 0);
    let r = (Wt - nW - 0.6 - start) / Math.max(1, natural);
    r = last ? Math.min(r, 1) : Math.min(r, MAX_STRETCH);
    const X = x => start + (x - x0) * r;
    const end = X(x1);
    for (const s of doc.symbols) {
      if (s.type === 'slur') continue;
      if (!inSys(s) || isHeaderKeysig(s)) continue;
      if ((s.type === 'clef' || s.type === 'keysig') && s.x < lead[s.staff]) continue; // satır başına alındı
      if (s.type === 'timesig' && s.staff === 0 && s.x < start0) continue;
      const c = JSON.parse(JSON.stringify(s));
      delete c.ink;
      c.x = X(s.x);
      if (c.endX != null) c.endX = Math.min(X(s.endX), end - (s.type === 'volta' ? 0.4 : 0.8));
      symbols.push(c);
    }
    // legato: iki ucu da sistemdeyse
    const ids = new Set(symbols.map(q => q.id));
    for (const s of doc.symbols) if (s.type === 'slur' && ids.has(s.from) && ids.has(s.to)) symbols.push({ ...s, x: X(Math.max(x0, s.x)) });
    fillEmptyMeasures(sub, start); // (yalnız bu sistemin ölçüleri; yeni ölçü çizgisi konumlarıyla)
    const lastBar = symbols.filter(q => q.type === 'bar' && q.staff === 0).sort((a, b) => b.x - a.x)[0];
    if (lastBar && lm[lm.length - 1].bar) sub.staffEnds = doc.staves.map(() => lastBar.x + (lastBar.kind === 'final' || lastBar.kind === 'repEnd' || lastBar.id === finalId ? 0.05 : 0));
    const names = [];
    for (const p of visParts) {
      const ks = doc.staves.map((st, k) => (st.part === p.id && rows.row[k] >= 0 ? rows.row[k] : -1)).filter(k => k >= 0);
      const nm = partName(p, !first);
      if (nm && nW) names.push({ text: nm, y: ((ks[0] + ks[ks.length - 1]) * SYS_H) / 2 + STAFF_TOP + 2 + 0.5 });
    }
    const lastM = lm[lm.length - 1];
    systems.push({ doc: sub, nameW: nW, names, no: lm[0].no, openEnd: !last || lastBar?.id !== finalId, shown, pageBreak: !last && !!lastM.bar && lastM.brk === 'page', tail: !lastM.bar });
  });
  return systems;
}

/** Partisyon: sistemler sayfa genişliğine; çok porteli sistem sayfaya sığmazsa bütün partisyon küçültülür */
function printScore(doc, container, opts = {}) {
  const n = staffRows(doc).staffAt.length;
  const usable = pageH(doc) - MARGIN_TOP - MARGIN_BOTTOM - (doc.excerpt ? 0 : kunyeHeightMm(doc)) - 4;
  const sysMm = ((n - 1) * SYS_H + 9) * SPACE_MM;
  const user = printScaleOf(doc);
  const scale = Math.max(0.4, Math.min((n >= 3 ? 0.8 : 1) * user, usable / sysMm));
  const Wt = Math.floor(textW(doc) / SPACE_MM) / scale;
  const systems = buildScore(doc, Wt);
  const lines = systems.map(sy => {
    const res = renderSheet(sy.doc, Wt - sy.nameW, { showInk: false, openEnd: sy.openEnd });
    let top = Infinity, bot = -Infinity;
    for (const k of sy.shown) {
      const oy = staffRows(sy.doc).row[k] * SYS_H + STAFF_TOP;
      const verses = Math.max(0, ...sy.doc.symbols.filter(s => s.staff === k && s.type === 'note').flatMap(versesOf));
      const e = lineExtent(res.layouts[k], verses);
      top = Math.min(top, oy + e.top); bot = Math.max(bot, oy + e.bot);
    }
    let svg = res.svg + res.heads;
    for (const nm of sy.names) svg += `<text class="pname" x="-0.9" y="${f3(nm.y)}" text-anchor="end">${escHtml(nm.text)}</text>`;
    if (sy.no > 1) svg += `<text class="measno" x="0.6" y="${f3(staffRows(sy.doc).row[sy.shown[0]] * SYS_H + STAFF_TOP - 1.3)}">${sy.no}</text>`;
    top = Math.min(top, STAFF_TOP - 3);
    if (opts.layout) {
      const R = staffRows(sy.doc).row;
      const y0 = R[sy.shown[0]] * SYS_H + STAFF_TOP - 1.5, y1 = R[sy.shown[sy.shown.length - 1]] * SYS_H + STAFF_TOP + 5.5;
      const bars = sy.doc.symbols.filter(q => q.type === 'bar' && q.staff === 0).sort((a, b) => a.x - b.x).map(b => ({ x: b.x, id: b.id, brk: b.brk }));
      svg += layoutOverlay(bars, zonesFor(sy.doc, 0).musicStart, Wt - sy.nameW - 0.6, y0, y1, sy.tail);
    }
    return { svg, y0: top, h: bot - top, mm: (bot - top) * SPACE_MM * scale, x0: -sy.nameW, w: Wt, pageBreak: sy.pageBreak };
  });
  paginate(doc, lines, container);
  return { systems };
}
