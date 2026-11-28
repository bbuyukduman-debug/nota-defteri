// Notaların temiz (basılı) görünümünü SVG olarak çizer. Tüm ölçüler porte aralığı birimindedir.

import { HEAD_RX, yFromPos } from './recognizer.js';

export const SYS_H = 13;      // bir porte satırının yüksekliği
export const STAFF_TOP = 4.5; // satır içinde üst çizginin konumu
const STEM_LEN = 3.5;
const SHARP_P = [8, 5, 9, 6, 3, 7, 4];
const FLAT_P = [4, 7, 3, 6, 2, 5, 1];
const BEAM_COUNT = { '8': 1, '16': 2, '32': 3 };

export function headerWidth(doc, staffIndex) {
  return 3.6 + Math.abs(doc.keySig) * 0.95 + (staffIndex === 0 ? 2.4 : 0) + 0.6;
}

const f = n => Math.round(n * 1000) / 1000;

// ---------- geometri ----------
function stemDirFor(ps) {
  const max = Math.max(...ps), min = Math.min(...ps);
  return (max - 4) > (4 - min) ? 'down' : (max - 4) === (4 - min) ? (max >= 4 ? 'down' : 'up') : 'up';
}

/** Bir satırdaki tüm sembollerin geometrisi (kirişler dahil). */
export function layoutStaff(doc, staffIndex) {
  const geoms = new Map();
  const syms = doc.symbols.filter(s => s.staff === staffIndex);
  const notes = syms.filter(s => s.type === 'note');

  for (const n of notes) {
    const ps = n.heads.map(h => h.p);
    const dir = stemDirFor(ps);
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
    geoms.set(n.id, { type: 'note', sym: n, heads, dir, hasStem, stemX, stemBase, tip, top, bot });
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
    const dir = (Math.max(...allPs) - 4) > (4 - Math.min(...allPs)) ? 'down' : 'up';
    for (const g of gs) {
      g.dir = dir;
      g.stemX = dir === 'up' ? g.sym.x + HEAD_RX - 0.06 : g.sym.x - HEAD_RX + 0.06;
      g.stemBase = dir === 'up' ? g.bot : g.top;
      g.tip = dir === 'up' ? g.top - STEM_LEN : g.bot + STEM_LEN;
      g.beamed = true;
    }
    const x0 = gs[0].stemX, x1 = gs[gs.length - 1].stemX;
    let slope = (gs[gs.length - 1].tip - gs[0].tip) / Math.max(0.1, x1 - x0);
    slope = Math.max(-0.25, Math.min(0.25, slope));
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

  // sınırlayıcı kutular
  for (const s of syms) {
    let box;
    if (s.type === 'note') {
      const g = geoms.get(s.id);
      const xs = g.heads.map(h => h.x);
      let minX = Math.min(...xs) - HEAD_RX - (g.heads.some(h => h.acc) ? 1.6 : 0), maxX = Math.max(...xs) + HEAD_RX + (s.dots ? 1 : 0);
      let minY = g.top - 0.5, maxY = g.bot + 0.5;
      if (g.hasStem) { minY = Math.min(minY, g.tip); maxY = Math.max(maxY, g.tip); if (!g.beamed && BEAM_COUNT[s.dur]) maxX = Math.max(maxX, g.stemX + 1.2); }
      box = { minX, maxX, minY, maxY };
    } else if (s.type === 'rest') {
      box = { minX: s.x - 0.8, maxX: s.x + 0.8 + (s.dots ? 0.8 : 0), minY: 0.3, maxY: 3.7 };
      geoms.set(s.id, { type: 'rest', sym: s });
    } else if (s.type === 'bar') {
      box = { minX: s.x - 0.6, maxX: s.x + 0.4, minY: 0, maxY: 4 };
      geoms.set(s.id, { type: 'bar', sym: s });
    }
    geoms.get(s.id).box = box;
  }
  return { geoms, beams };
}

// ---------- glifler ----------
function noteheadSvg(x, y, dur) {
  if (dur === 'w') {
    return `<ellipse cx="${f(x)}" cy="${f(y)}" rx="0.78" ry="0.5" fill="currentColor"/>` +
      `<ellipse cx="${f(x)}" cy="${f(y)}" rx="0.36" ry="0.27" transform="rotate(-50 ${f(x)} ${f(y)})" fill="var(--paper)"/>`;
  }
  const rot = `transform="rotate(-20 ${f(x)} ${f(y)})"`;
  if (dur === 'h') {
    return `<ellipse cx="${f(x)}" cy="${f(y)}" rx="${HEAD_RX}" ry="0.44" ${rot} fill="currentColor"/>` +
      `<ellipse cx="${f(x)}" cy="${f(y)}" rx="0.5" ry="0.2" transform="rotate(-30 ${f(x)} ${f(y)})" fill="var(--paper)"/>`;
  }
  return `<ellipse cx="${f(x)}" cy="${f(y)}" rx="${HEAD_RX}" ry="0.44" ${rot} fill="currentColor"/>`;
}

export function accidentalSvg(type, x, y) {
  if (type === 'sharp') {
    return `<g stroke="currentColor" fill="none" stroke-linecap="butt">` +
      `<line x1="${f(x - 0.22)}" y1="${f(y - 1.15)}" x2="${f(x - 0.22)}" y2="${f(y + 1.3)}" stroke-width="0.11"/>` +
      `<line x1="${f(x + 0.22)}" y1="${f(y - 1.3)}" x2="${f(x + 0.22)}" y2="${f(y + 1.15)}" stroke-width="0.11"/>` +
      `<line x1="${f(x - 0.5)}" y1="${f(y - 0.25)}" x2="${f(x + 0.5)}" y2="${f(y - 0.5)}" stroke-width="0.3"/>` +
      `<line x1="${f(x - 0.5)}" y1="${f(y + 0.5)}" x2="${f(x + 0.5)}" y2="${f(y + 0.25)}" stroke-width="0.3"/></g>`;
  }
  if (type === 'flat') {
    return `<g stroke="currentColor" fill="none"><line x1="${f(x - 0.3)}" y1="${f(y - 1.9)}" x2="${f(x - 0.3)}" y2="${f(y + 0.55)}" stroke-width="0.12"/>` +
      `<path d="M${f(x - 0.3)} ${f(y + 0.55)} C ${f(x + 0.2)} ${f(y + 0.15)} ${f(x + 0.75)} ${f(y - 0.25)} ${f(x + 0.45)} ${f(y - 0.55)} C ${f(x + 0.2)} ${f(y - 0.75)} ${f(x - 0.15)} ${f(y - 0.45)} ${f(x - 0.3)} ${f(y - 0.2)}" stroke-width="0.17"/></g>`;
  }
  if (type === 'natural') {
    return `<g stroke="currentColor" fill="none"><line x1="${f(x - 0.28)}" y1="${f(y - 1.35)}" x2="${f(x - 0.28)}" y2="${f(y + 0.55)}" stroke-width="0.11"/>` +
      `<line x1="${f(x + 0.28)}" y1="${f(y - 0.55)}" x2="${f(x + 0.28)}" y2="${f(y + 1.35)}" stroke-width="0.11"/>` +
      `<line x1="${f(x - 0.28)}" y1="${f(y - 0.2)}" x2="${f(x + 0.28)}" y2="${f(y - 0.42)}" stroke-width="0.28"/>` +
      `<line x1="${f(x - 0.28)}" y1="${f(y + 0.42)}" x2="${f(x + 0.28)}" y2="${f(y + 0.2)}" stroke-width="0.28"/></g>`;
  }
  return '';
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

function restSvg(dur, x) {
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

function clefSvg(clef, x) {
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
export function renderSheet(doc, widthSpaces, opts = {}) {
  let out = '';
  const layouts = [];
  doc.staves.forEach((staff, si) => {
    const oy = si * SYS_H + STAFF_TOP;
    let g = `<g transform="translate(0 ${oy})" data-staff="${si}">`;
    // çizgiler
    for (let l = 0; l < 5; l++) g += `<line class="staffline" x1="0.5" y1="${l}" x2="${f(widthSpaces - 0.5)}" y2="${l}"/>`;
    g += `<line class="staffline" x1="0.5" y1="0" x2="0.5" y2="4"/>`;
    // başlık: anahtar, donanım, ölçü
    g += `<g class="clef" data-staff="${si}">${clefSvg(staff.clef, 0.9)}</g>`;
    const shift = staff.clef === 'bass' ? -2 : 0;
    let kx = 3.6;
    const n = Math.abs(doc.keySig);
    for (let i = 0; i < n; i++) {
      const p = (doc.keySig > 0 ? SHARP_P[i] : FLAT_P[i]) + shift;
      g += accidentalSvg(doc.keySig > 0 ? 'sharp' : 'flat', kx + 0.4, yFromPos(p));
      kx += 0.95;
    }
    if (si === 0) {
      g += `<text class="timesig" x="${f(kx + 0.9)}" y="1.85" text-anchor="middle">${doc.time[0]}</text>` +
        `<text class="timesig" x="${f(kx + 0.9)}" y="3.85" text-anchor="middle">${doc.time[1]}</text>`;
    }
    const hw = headerWidth(doc, si);
    g += `<line class="headerline" x1="${f(hw)}" y1="-1.5" x2="${f(hw)}" y2="5.5"/>`;

    const lay = layoutStaff(doc, si);
    layouts[si] = lay;

    // mürekkep izi
    if (opts.showInk) {
      for (const s of doc.symbols) {
        if (s.staff !== si || !s.ink) continue;
        for (const st of s.ink) g += `<polyline class="ghostink" points="${st.map(p => `${f(p[0])},${f(p[1])}`).join(' ')}"/>`;
      }
    }

    for (const [id, geo] of lay.geoms) {
      const s = geo.sym;
      const cls = `sym${opts.selected === id ? ' selected' : ''}`;
      let body = '';
      if (geo.type === 'note') {
        for (const h of geo.heads) {
          // ek çizgiler
          if (h.p <= -2) for (let q = -2; q >= h.p; q -= 2) body += `<line class="ledger" x1="${f(h.x - 1.0)}" y1="${f(yFromPos(q))}" x2="${f(h.x + 1.0)}" y2="${f(yFromPos(q))}"/>`;
          if (h.p >= 10) for (let q = 10; q <= h.p; q += 2) body += `<line class="ledger" x1="${f(h.x - 1.0)}" y1="${f(yFromPos(q))}" x2="${f(h.x + 1.0)}" y2="${f(yFromPos(q))}"/>`;
          body += noteheadSvg(h.x, h.y, s.dur);
        }
        // arızalar
        const accHeads = geo.heads.filter(h => h.acc).sort((a, b) => b.p - a.p);
        let lastP = null, col = 0;
        for (const h of accHeads) {
          col = lastP !== null && lastP - h.p < 6 ? col + 1 : 0;
          lastP = h.p;
          body += accidentalSvg(h.acc, s.x - HEAD_RX - 0.85 - col * 1.0 - (geo.heads.some(k => k.shift && k.x < s.x) ? 1.2 : 0), h.y);
        }
        if (geo.hasStem) {
          body += `<line x1="${f(geo.stemX)}" y1="${f(geo.stemBase)}" x2="${f(geo.stemX)}" y2="${f(geo.tip)}" stroke="currentColor" stroke-width="0.12"/>`;
          if (!geo.beamed && BEAM_COUNT[s.dur]) body += flagSvg(geo.stemX, geo.tip, geo.dir, BEAM_COUNT[s.dur]);
        }
        if (s.dots) {
          const dx = Math.max(...geo.heads.map(h => h.x)) + HEAD_RX + 0.45;
          for (const h of geo.heads) {
            const dy = h.p % 2 === 0 ? h.y - 0.5 : h.y;
            for (let k = 0; k < s.dots; k++) body += `<circle cx="${f(dx + k * 0.5)}" cy="${f(dy)}" r="0.18" fill="currentColor"/>`;
          }
        }
      } else if (geo.type === 'rest') {
        body += restSvg(s.dur, s.x);
        if (s.dots) body += `<circle cx="${f(s.x + 1.0)}" cy="1.5" r="0.18" fill="currentColor"/>`;
      } else if (geo.type === 'bar') {
        if (s.kind === 'double') body += `<line x1="${f(s.x - 0.35)}" y1="0" x2="${f(s.x - 0.35)}" y2="4" stroke="currentColor" stroke-width="0.12"/><line x1="${f(s.x)}" y1="0" x2="${f(s.x)}" y2="4" stroke="currentColor" stroke-width="0.12"/>`;
        else if (s.kind === 'final') body += `<line x1="${f(s.x - 0.5)}" y1="0" x2="${f(s.x - 0.5)}" y2="4" stroke="currentColor" stroke-width="0.12"/><line x1="${f(s.x)}" y1="0" x2="${f(s.x)}" y2="4" stroke="currentColor" stroke-width="0.45"/>`;
        else body += `<line x1="${f(s.x)}" y1="0" x2="${f(s.x)}" y2="4" stroke="currentColor" stroke-width="0.13"/>`;
      }
      g += `<g class="${cls}" data-id="${id}">${body}</g>`;
    }

    // kiriş çizimi
    for (const b of lay.beams) {
      const t = 0.48, s = b.dir === 'up' ? 1 : -1;
      const levels = b.gs.map(g => BEAM_COUNT[g.sym.dur] || 1);
      const max = Math.max(...levels);
      const sel = b.gs.some(g => g.sym.id === opts.selected) ? ' selected' : '';
      let body = '';
      for (let lv = 0; lv < max; lv++) {
        let i = 0;
        while (i < b.gs.length) {
          if (levels[i] <= lv) { i++; continue; }
          let j = i;
          while (j + 1 < b.gs.length && levels[j + 1] > lv) j++;
          let xa = b.gs[i].stemX, xb = b.gs[j].stemX;
          if (i === j) { // kısa kiriş parçası
            if (i > 0) xa = xb - 1.0; else xb = xa + 1.0;
          }
          const off = s * lv * 0.75;
          const ya = b.y0 + b.slope * (xa - b.x0) + off, yb = b.y0 + b.slope * (xb - b.x0) + off;
          body += `<polygon points="${f(xa)},${f(ya)} ${f(xb)},${f(yb)} ${f(xb)},${f(yb + s * t)} ${f(xa)},${f(ya + s * t)}" fill="currentColor"/>`;
          i = j + 1;
        }
      }
      g += `<g class="sym beam${sel}" data-beam="${b.id}">${body}</g>`;
    }
    g += '</g>';
    out += g;
  });
  return { svg: out, layouts };
}
