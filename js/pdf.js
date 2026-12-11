// PDF dosyası (internetsiz): yazdırma için dizilen A4 sayfaları (#print) ekran dışında ölçülür, her sayfa
// 300 dpi gri tonlu görüntüye çizilir ve elle kurulan küçük bir PDF'e gömülür. Tarayıcının yazdırma penceresine
// gerek kalmaz (ana ekrana eklenmiş uygulamada Android Chrome window.print()'i açmıyor).

import { printDoc, isLandscape } from './print.js';
import { textureSvg, themeColors, TILE } from './themes.js';

const DPI = 300;
const PAGE_W_MM = 210, PAGE_H_MM = 297;
const PX_W = Math.round(PAGE_W_MM / 25.4 * DPI), PX_H = Math.round(PAGE_H_MM / 25.4 * DPI);
const SVG_PROPS = ['fill', 'fill-rule', 'fill-opacity', 'stroke', 'stroke-width', 'stroke-opacity', 'stroke-dasharray', 'stroke-linecap',
  'stroke-linejoin', 'opacity', 'font-family', 'font-size', 'font-style', 'font-weight', 'display', 'visibility', 'color'];

/** Biçim sayfasındaki (CSS) görünümü SVG'nin içine yaz: resim olarak çizilen SVG belgenin CSS'ini görmez */
function inlineSvg(svg, w, h) {
  const clone = svg.cloneNode(true);
  const src = [svg, ...svg.querySelectorAll('*')], dst = [clone, ...clone.querySelectorAll('*')];
  src.forEach((el, i) => {
    const cs = getComputedStyle(el);
    dst[i].setAttribute('style', SVG_PROPS.map(p => `${p}:${cs.getPropertyValue(p)}`).join(';'));
    dst[i].removeAttribute('class');
  });
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  clone.setAttribute('width', w);
  clone.setAttribute('height', h);
  return new XMLSerializer().serializeToString(clone);
}

async function svgImage(text) {
  const url = URL.createObjectURL(new Blob([text], { type: 'image/svg+xml' }));
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } finally { setTimeout(() => URL.revokeObjectURL(url), 0); }
}

/** Sayfadaki yazılar (künye, sayfa numarası): sözcük sözcük, ekrandaki yerlerine */
function drawTexts(ctx, page, k, origin, ink = '#000', rubric = null) {
  const walker = document.createTreeWalker(page, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const el = node.parentElement;
    if (!el || el.closest('svg')) continue;
    const cs = getComputedStyle(el);
    ctx.font = `${cs.fontStyle} ${cs.fontWeight} ${parseFloat(cs.fontSize) * k}px ${cs.fontFamily}`;
    ctx.fillStyle = ink;
    ctx.textBaseline = 'alphabetic';
    // Rönesans: başlığın ilk harfi kırmızı (ekrandaki ::first-letter gibi)
    let first = !!rubric && el.closest('.printhead h1') && node === el.closest('h1').firstChild;
    for (const m of node.data.matchAll(/\S+/g)) {
      range.setStart(node, m.index);
      range.setEnd(node, m.index + m[0].length);
      const r = range.getBoundingClientRect();
      if (!r.width) continue;
      const mt = ctx.measureText(m[0]);
      const asc = mt.fontBoundingBoxAscent ?? parseFloat(cs.fontSize) * k * 0.8;
      const desc = mt.fontBoundingBoxDescent ?? parseFloat(cs.fontSize) * k * 0.2;
      const top = (r.top - origin.top) * k, hgt = r.height * k, y = top + (hgt - asc - desc) / 2 + asc;
      if (first) {
        first = false;
        const ch = [...m[0]][0], rest = m[0].slice(ch.length);
        ctx.fillStyle = rubric; ctx.fillText(ch, (r.left - origin.left) * k, y);
        if (rest) { range.setStart(node, m.index + ch.length); const r2 = range.getBoundingClientRect(); ctx.fillStyle = ink; ctx.fillText(rest, (r2.left - origin.left) * k, y); }
        continue;
      }
      ctx.fillText(m[0], (r.left - origin.left) * k, y);
    }
  }
}

async function deflate(bytes) {
  const cs = new CompressionStream('deflate');
  const out = new Blob([bytes]).stream().pipeThrough(cs);
  return new Uint8Array(await new Response(out).arrayBuffer());
}

/** Bir sayfanın görüntüsü: { data, filter, cs } (gri + Flate; CompressionStream yoksa JPEG). color: dönem kâğıdı (RGB) */
async function pageImage(canvas, color = false) {
  if (color) { // dokulu kâğıt kayıpsız sıkışmaz: renkli sayfa JPEG (sayfa başına ~1 MB)
    const blob = await new Promise(res => canvas.toBlob(res, 'image/jpeg', 0.85));
    return { data: new Uint8Array(await blob.arrayBuffer()), filter: 'DCTDecode', cs: 'DeviceRGB' };
  }
  if (!color && typeof CompressionStream === 'function') {
    const px = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
    const gray = new Uint8Array(canvas.width * canvas.height);
    for (let i = 0, j = 0; j < gray.length; i += 4, j++) gray[j] = (px[i] * 77 + px[i + 1] * 150 + px[i + 2] * 29) >> 8;
    return { data: await deflate(gray), filter: 'FlateDecode', cs: 'DeviceGray' };
  }
  const blob = await new Promise(res => canvas.toBlob(res, 'image/jpeg', 0.92));
  return { data: new Uint8Array(await blob.arrayBuffer()), filter: 'DCTDecode', cs: 'DeviceRGB' };
}

/** Küçük PDF yazıcı: her sayfada tam sayfa bir görüntü */
export function buildPdf(images, w = PX_W, h = PX_H, title = '') {
  const enc = new TextEncoder();
  const parts = [], offsets = [];
  let len = 0;
  const push = x => { const b = typeof x === 'string' ? enc.encode(x) : x; parts.push(b); len += b.length; };
  // başlık + ikili dosya işaret satırı
  push(new Uint8Array([...enc.encode('%PDF-1.4\n%'), 0xE2, 0xE3, 0xCF, 0xD3, 10]));
  const obj = (n, body) => { offsets[n] = len; push(`${n} 0 obj\n`); for (const b of [].concat(body)) push(b); push('\nendobj\n'); };
  const n = images.length, PW = w > h ? 841.89 : 595.28, PH = w > h ? 595.28 : 841.89; // A4, yatay ya da dikey
  const pageNo = i => 4 + i * 3;
  const hex = s => '<FEFF' + [...s].map(c => c.charCodeAt(0).toString(16).padStart(4, '0').toUpperCase()).join('') + '>';
  obj(1, `<< /Type /Catalog /Pages 2 0 R >>`);
  obj(2, `<< /Type /Pages /Count ${n} /Kids [${images.map((_, i) => `${pageNo(i)} 0 R`).join(' ')}] >>`);
  obj(3, `<< /Producer (Nota Defteri) /Title ${hex(title)} >>`);
  images.forEach((im, i) => {
    const p = pageNo(i);
    obj(p, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PW} ${PH}] /Resources << /XObject << /Im0 ${p + 2} 0 R >> >> /Contents ${p + 1} 0 R >>`);
    const content = `q ${PW} 0 0 ${PH} 0 0 cm /Im0 Do Q`;
    obj(p + 1, `<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
    obj(p + 2, [`<< /Type /XObject /Subtype /Image /Width ${w} /Height ${h} /ColorSpace /${im.cs} /BitsPerComponent 8 /Filter /${im.filter} /Length ${im.data.length} >>\nstream\n`, im.data, '\nendstream']);
  });
  const total = 4 + n * 3;
  const xref = len;
  let x = `xref\n0 ${total}\n0000000000 65535 f \n`;
  for (let i = 1; i < total; i++) x += String(offsets[i]).padStart(10, '0') + ' 00000 n \n';
  push(x + `trailer\n<< /Size ${total} /Root 1 0 R /Info 3 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return new Blob(parts, { type: 'application/pdf' });
}

/** Dönem kâğıdının zemini: renk, doku deseni, kenar kararması (k: CSS px → tuval px) */
async function paperBackground(ctx, w, h, theme, k) {
  const c = themeColors(theme);
  ctx.fillStyle = c.paper;
  ctx.fillRect(0, 0, w, h);
  const svg = textureSvg(theme, Math.round(TILE * k));
  if (svg) {
    const img = await svgImage(svg);
    ctx.fillStyle = ctx.createPattern(img, 'repeat');
    ctx.fillRect(0, 0, w, h);
  }
  if (theme.edge) {
    const d = theme.edge[0] * k * 0.9, col = theme.edge[1], clear = col.replace(/[\d.]+\)$/, '0)');
    for (const [x0, y0, x1, y1, rx, ry, rw, rh] of [[0, 0, d, 0, 0, 0, d, h], [w, 0, w - d, 0, w - d, 0, d, h], [0, 0, 0, d, 0, 0, w, d], [0, h, 0, h - d, 0, h - d, w, d]]) {
      const g = ctx.createLinearGradient(x0, y0, x1, y1);
      g.addColorStop(0, col); g.addColorStop(1, clear);
      ctx.fillStyle = g; ctx.fillRect(rx, ry, rw, rh);
    }
  }
}

/**
 * Sayfaları sırayla tuvale çizer; her sayfa için onPage(canvas, i, n) çağrılır (PDF ve önizleme için).
 * paper: dönem kâğıdı teması (themes.js) ya da null (beyaz kâğıt, siyah mürekkep).
 */
export async function renderPages(doc, container, onPage, scale = 1, paper = null) {
  printDoc(doc, container);
  container.classList.add('pdfmake');
  const colors = paper ? themeColors(paper) : null;
  if (colors) {
    container.classList.add('paper-on');
    container.style.setProperty('--paper', colors.paper);
    container.style.setProperty('--ink', colors.ink);
    container.style.setProperty('--staff', colors.staff);
    if (colors.rubric) container.style.setProperty('--rubric', colors.rubric);
  }
  try {
    if (document.fonts && document.fonts.ready) await document.fonts.ready;
    const pages = [...container.querySelectorAll('.page')];
    const canvas = document.createElement('canvas');
    const land = isLandscape(doc);
    canvas.width = Math.round((land ? PX_H : PX_W) * scale); canvas.height = Math.round((land ? PX_W : PX_H) * scale);
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    for (let i = 0; i < pages.length; i++) {
      const page = pages[i], origin = page.getBoundingClientRect(), k = canvas.width / origin.width;
      if (colors) await paperBackground(ctx, canvas.width, canvas.height, paper, k);
      else { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height); }
      for (const svg of page.querySelectorAll('svg.printline')) {
        const r = svg.getBoundingClientRect();
        const w = Math.max(1, Math.round(r.width * k)), h = Math.max(1, Math.round(r.height * k));
        const img = await svgImage(inlineSvg(svg, w, h));
        ctx.drawImage(img, Math.round((r.left - origin.left) * k), Math.round((r.top - origin.top) * k), w, h);
      }
      drawTexts(ctx, page, k, origin, colors ? colors.ink : '#000', colors && colors.rubric);
      await onPage(canvas, i, pages.length);
    }
  } finally {
    container.classList.remove('pdfmake', 'paper-on');
    for (const p of ['--paper', '--ink', '--staff', '--rubric']) container.style.removeProperty(p);
    container.innerHTML = '';
  }
}

/** Eserin PDF dosyası (Blob). onProgress(i, n) sayfa ilerlemesi için. paper: dönem kâğıdı (null: beyaz) */
export async function makePdf(doc, container, onProgress = () => {}, paper = null) {
  const images = [];
  await renderPages(doc, container, async (canvas, i, n) => { onProgress(i, n); images.push(await pageImage(canvas, !!paper)); }, 1, paper);
  return isLandscape(doc) ? buildPdf(images, PX_H, PX_W, doc.title || '') : buildPdf(images, PX_W, PX_H, doc.title || '');
}

/** Tuvaldeki mürekkebin (beyaz olmayan) sınırları: { x0, y0, x1, y1 } ya da null */
export function inkBounds(px, w, h, thr = 245) {
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4;
    if (px[i] < thr || px[i + 1] < thr || px[i + 2] < thr) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  }
  return x1 < 0 ? null : { x0, y0, x1, y1 };
}

/**
 * Alıntı belgesinin PNG görüntüsü (Blob): yazdırma görünümünde çizilir, sayfalar kırpılıp alt alta dizilir.
 * Başka uygulamalara yapıştırmak / paylaşmak için. scale: 300 dpi'ye göre.
 */
export async function docImage(doc, container, scale = 1) {
  const crops = [];
  await renderPages(doc, container, async canvas => {
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const b = inkBounds(ctx.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height);
    if (!b) return;
    const c = document.createElement('canvas');
    c.width = b.x1 - b.x0 + 1; c.height = b.y1 - b.y0 + 1;
    c.getContext('2d').drawImage(canvas, b.x0, b.y0, c.width, c.height, 0, 0, c.width, c.height);
    crops.push(c);
  }, scale);
  if (!crops.length) return null;
  const pad = Math.round(40 * scale), gap = Math.round(50 * scale);
  const out = document.createElement('canvas');
  out.width = Math.max(...crops.map(c => c.width)) + 2 * pad;
  out.height = crops.reduce((a, c) => a + c.height, 0) + gap * (crops.length - 1) + 2 * pad;
  const ctx = out.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, out.width, out.height);
  let y = pad;
  for (const c of crops) { ctx.drawImage(c, pad, y); y += c.height + gap; }
  return new Promise(res => out.toBlob(res, 'image/png'));
}
