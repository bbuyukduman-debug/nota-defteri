// Yazdırma / PDF: takdim edilebilir nota dizgisi (internetsiz).
// - Notalar süreye göre aralıklanır, satırlar dengeli kırılır (yarım kalan satır olmaz) ve iki yana yaslanır.
// - Sayfalar uygulama tarafından A4 olarak dizilir: başlık, alt başlık, ölçü numaraları, sayfa numarası;
//   tarayıcının kendi üst/alt bilgisi basılmaz (@page kenarı 0). Satırlar sayfaya dikeyde dengeli yayılır.
// Tarayıcının yazdırma penceresinden "PDF olarak kaydet" seçilir.

import { kunyeHtml, kunyeHeightMm } from './kunye.js';
import { renderSheet, zonesFor, SYS_H, STAFF_TOP, CLEF_END, VERSE_GAP } from './render.js';
import { ACCS } from './accidentals.js';
import { courtesyAccs } from './measures.js';
import { lyricChars, versesOf } from './lyrics.js';
import { isHeaderKeysig, clefAt, moveKeyAccs, beatsOf } from './model.js';

const PAGE_H = 297;                        // A4 (mm)
const MARGIN_TOP = 14, MARGIN_BOTTOM = 16;
const PAGE_W_MM = 180;                     // 210 − 2 × 15 mm yazı alanı
export const SPACE_MM = 1.75;              // porte aralığı (porte yüksekliği 7 mm)
const W = Math.floor(PAGE_W_MM / SPACE_MM); // satır genişliği (aralık)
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
    if (s.type === 'bar') { cur.end = s.x + 0.6; out.push(cur); cur = { syms: [] }; }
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
      const adv = Math.max(2.2 + 1.7 * Math.sqrt(beatsOf(s)), lyric);
      cursor += pre;
      const it = { sym: s, x: cursor };
      items.push(it);
      prevNote = s.type === 'note' ? it : null;
      cursor += adv;
    } else if (s.type === 'timesig') {
      items.push({ sym: s, x: cursor + 1.0 }); cursor += 2.8; prevNote = null;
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
  const tsW = !ts ? 0 : Math.max(String(ts.num || '').length, String(ts.den || '').length) > 1 ? 3.7 : 2.6;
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
      let cost;
      if (w > avail) cost = 1e6;                                       // tek ölçü bile sığmıyor
      else if (last && isDocEnd) cost = r > 2.2 ? (r - 2.2) * 30 : 0; // eserin son satırı doğal genişlikte kalabilir
      else cost = (r - 1) ** 2 * 100 + (r > 1.9 ? 800 : 0);
      cost += 12; // daha az satır tercih edilir
      if (cost + best[j] < best[i]) { best[i] = cost + best[j]; next[i] = j; }
    }
  }
  const out = [];
  for (let i = 0; i < n; i = next[i]) out.push(measures.slice(i, next[i]));
  return out;
}

/** Yazdırma belgesi */
export function buildPrintDoc(doc) {
  const out = { ...doc, print: true, staves: [], symbols: [], measureNos: [], staffEnds: [], stretch: [] };
  let nextId = 1;
  const id = () => 'p' + (nextId++);
  const idMap = new Map();
  const courtesy = courtesyAccs(doc);
  const headerTs = doc.symbols.find(s => s.type === 'timesig' && s.staff === 0 && s.x < zonesFor(doc, 0).musicStart);

  // 1) bölümler: donanımı ya da anahtarı değişen satır yeni bölüm başlatır
  const segments = [];
  let seg = null, measNo = 0, keyNow = [];
  doc.staves.forEach((st, si) => {
    const own = doc.symbols.find(s => isHeaderKeysig(s) && s.staff === si);
    const clef = st.clef || 'treble';
    if (!seg || (own && si > 0) || seg.clef !== clef) {
      if (own) keyNow = own.accs.map(a => ({ ...a }));
      seg = { clef, key: keyNow, ownKey: !!own || !segments.length, measures: [] };
      segments.push(seg);
    }
    for (const m of measuresOf(doc, si)) {
      measNo++;
      const parts = splitSpaced(spaceMeasure(m, courtesy), W - headerWidth(keyNow, null) - 1);
      parts.forEach((sp, k) => { sp.src = m; sp.no = measNo; sp.cont = k > 0; seg.measures.push(sp); });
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
      out.staves.push({ clef: lineClef });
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

export function printDoc(doc, container) {
  const pdoc = buildPrintDoc(doc);
  const res = renderSheet(pdoc, W, { showInk: false });

  // satırlar: görünüm + yükseklik
  const lines = pdoc.staves.map((_, i) => {
    // satırdaki en alt kıta (sözü olmayan ara kıtalar da yer tutar: kıtalar her satırda aynı hizada)
    const verses = Math.max(0, ...pdoc.symbols.filter(s => s.staff === i && s.type === 'note').flatMap(versesOf));
    const { top, bot } = lineExtent(res.layouts[i], verses);
    const no = pdoc.measureNos[i];
    let svgBody = res.staffSvgs[i] + res.staffHeads[i];
    if (i > 0 && no) svgBody += `<g transform="translate(0 ${i * SYS_H + STAFF_TOP})"><text class="measno" x="0.6" y="-1.3">${no}</text></g>`;
    return { svg: svgBody, y0: i * SYS_H + STAFF_TOP + top, h: bot - top, mm: (bot - top) * SPACE_MM };
  });

  // sayfalara böl
  const usable = PAGE_H - MARGIN_TOP - MARGIN_BOTTOM;
  const titleBlock = doc.excerpt ? 0 : kunyeHeightMm(doc); // alıntı (resim) künyesiz
  const minGap = 3; // satırlar arası en az boşluk (mm)
  const pages = [];
  let page = { lines: [], used: titleBlock, first: true };
  for (const ln of lines) {
    const need = ln.mm + (page.lines.length ? minGap : 0);
    if (page.used + need > usable && page.lines.length) { pages.push(page); page = { lines: [], used: 0, first: false }; }
    page.used += ln.mm + (page.lines.length ? minGap : 0);
    page.lines.push(ln);
  }
  pages.push(page);
  balancePages(pages, usable, titleBlock, minGap);

  // dikey yaslama: satırlar sayfaya dengeli yayılır; son sayfa öncekilerden geniş aralıklı olmaz
  const gapOf = (pg, pi) => {
    const avail = usable - (pi === 0 ? titleBlock : 0);
    const content = pg.lines.reduce((a, l) => a + l.mm, 0);
    return pg.lines.length > 1 ? Math.max(minGap, Math.min(14, (avail - content) / (pg.lines.length - 1))) : minGap;
  };
  const gaps = pages.map(gapOf);
  if (pages.length > 1) gaps[gaps.length - 1] = Math.min(gaps[gaps.length - 1], Math.max(...gaps.slice(0, -1)));
  else if (pages[0].lines.reduce((a, l) => a + l.mm, 0) / (usable - titleBlock) < 0.6) gaps[0] = Math.min(gaps[0], 8);
  let html = '';
  pages.forEach((pg, pi) => {
    const gap = gaps[pi];
    html += `<section class="page">`;
    if (pg.first && !doc.excerpt) html += kunyeHtml(doc, 'printhead kunye');
    pg.lines.forEach((l, k) => {
      html += `<svg class="printsvg printline" xmlns="http://www.w3.org/2000/svg" viewBox="0 ${l.y0.toFixed(3)} ${W} ${l.h.toFixed(3)}" width="${PAGE_W_MM}mm" height="${l.mm.toFixed(2)}mm" style="margin-top:${k ? gap.toFixed(2) : 0}mm">${l.svg}</svg>`;
    });
    if (pages.length > 1 && !doc.excerpt) html += `<footer class="printfoot">${pi + 1} / ${pages.length}</footer>`;
    html += `</section>`;
  });
  container.innerHTML = html;
  return pdoc;
}

