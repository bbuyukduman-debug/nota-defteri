// Artikülasyon (staccato, tenuto, aksan, fermata) testleri.
import { newDoc, migrate, toggleArtic, ARTICS, buildEvents } from '../js/model.js';
import { timeMap } from '../js/audio.js';
import { toMusicXML } from '../js/musicxml.js';
import { importMusicXML } from '../js/importxml.js';
import { importMuseScore } from '../js/importmscx.js';
import { LIB_ITEMS, libMatches, libTemplates, libRef } from '../js/writelib.js';
import { SYMBOL_LABELS } from '../js/templates.js';
import { layoutStaff, articMarks, renderSheet } from '../js/render.js';
import { recognizeGroup, createPDollar, yFromPos } from '../js/recognizer.js';

let pass = 0, fail = 0;
const check = (n, g, w) => { if (JSON.stringify(g) === JSON.stringify(w)) pass++; else { fail++; console.log(`✗ ${n}\n   beklenen: ${JSON.stringify(w)}\n   gelen:    ${JSON.stringify(g)}`); } };
const r2 = v => Math.round(v * 100) / 100;

function doc(notes) {
  const d = newDoc();
  d.system = 'west';
  notes.forEach((n, i) => d.symbols.push({ id: 'n' + i, type: 'note', staff: 0, x: 14 + i * 3, dur: n.dur || 'q', dots: 0, heads: n.ps.map(p => ({ p, acc: null })), ...(n.artic ? { artic: n.artic } : {}) }));
  return d;
}

// --- model: aç/kapa, sıra ---
{
  const n = {};
  toggleArtic(n, 'fermata'); toggleArtic(n, 'staccato');
  check('sıra ARTICS düzeninde', n.artic, ['staccato', 'fermata']);
  toggleArtic(n, 'staccato');
  check('kapatma', n.artic, ['fermata']);
  toggleArtic(n, 'fermata', false);
  check('boşalınca alan silinir', 'artic' in n, false);
  toggleArtic(n, 'accent', true); toggleArtic(n, 'accent', true);
  check('açık olanı yeniden açmak çiftlemez', n.artic, ['accent']);
  check('türler (yay işaretleri sonda)', ARTICS, ['staccato', 'tenuto', 'accent', 'fermata', 'downbow', 'upbow', 'breath', 'trem1', 'trem2', 'trem3']);
  const old = migrate(JSON.parse(JSON.stringify(doc([{ ps: [4] }]))));
  check('eski belge artikülasyonsuz', 'artic' in old.symbols[0], false);
}

// --- yerleşim ---
{
  // alçak nota (sap yukarı) → staccato altta; yüksek nota (sap aşağı) → üstte
  const d = doc([{ ps: [3], artic: ['staccato'] }, { ps: [6], artic: ['staccato'] }, { ps: [4], artic: ['tenuto', 'staccato'] }, { ps: [2], artic: ['accent'] }, { ps: [2], artic: ['fermata'] }, { ps: [9], artic: ['fermata', 'staccato'] }]);
  const lay = layoutStaff(d, 0);
  const m = i => articMarks(lay.geoms.get('n' + i));
  const g0 = lay.geoms.get('n4');
  check('sap yukarı → staccato altta', m(0)[0].above, false);
  check('staccato başın altındaki aralıkta', r2(m(0)[0].y), 3.5);
  check('sap aşağı → staccato üstte', m(1)[0].above, true);
  check('çizgideki başın staccatosu portenin dışında', r2(m(1)[0].y), -0.5);
  check('tenuto başa yakın, staccato dışında', m(2).map(k => k.kind), ['tenuto', 'staccato']);
  check('tenuto ile staccato üst üste binmez', Math.abs(m(2)[1].y - m(2)[0].y) >= 0.4, true);
  check('aksan portenin dışında', m(3)[0].y >= 4.8, true);
  check('fermata hep üstte', m(4)[0].above, true);
  check('fermata sap ucunun üstünde', m(4)[0].y2 < g0.tip, true);
  check('fermata staccatonun da üstünde', m(5)[1].y2 < m(5)[0].y1, true);
  check('kutu artikülasyonu kapsar', lay.geoms.get('n3').box.maxY >= m(3)[0].y2, true);
  check('kutu fermatayı kapsar', lay.geoms.get('n4').box.minY <= m(4)[0].y1, true);
  const svg = renderSheet(d, 80, {}).svg;
  check('SVG: fermata noktası ve yayı çizilir', /<circle[^>]*r="0\.2"/.test(svg), true);
  check('SVG: aksan çizilir', /stroke-linejoin="miter"/.test(svg), true);
  // artikülasyonsuz notada işaret yok
  check('işaretsiz nota', articMarks(layoutStaff(doc([{ ps: [4] }]), 0).geoms.get('n0')), []);
}

// --- yay ve güfte işaretin dışından geçer ---
{
  const d = doc([{ ps: [2], artic: ['accent'] }, { ps: [3] }]);
  const plain = layoutStaff(doc([{ ps: [2] }, { ps: [3] }]), 0).lyricY;
  check('aksanlı notada güfte aşağı iner', layoutStaff(d, 0).lyricY > plain, true);
}

// --- çalma ---
{
  const d = doc([{ ps: [4], artic: ['staccato'] }, { ps: [4], artic: ['tenuto', 'accent'] }, { ps: [4], artic: ['fermata'] }, { ps: [4] }]);
  d.tempo = 60;
  const ev = buildEvents(d).filter(e => e.kind === 'note');
  check('staccato yarı boy', ev[0].pitches[0].len, 0.5);
  check('tenuto tam boy', ev[1].pitches[0].len, 1);
  check('aksan güçlü', ev[1].pitches[0].velAdd > 0, true);
  check('fermata olayı uzatır', ev[2].hold, 1);
  check('işaretsiz nota etkilenmez', [ev[3].pitches[0].len, ev[3].pitches[0].velAdd, ev[3].hold], [undefined, undefined, undefined]);
  const tm = timeMap(ev, 60);
  check('fermatadan sonraki nota gecikir', tm.sec.map(v => Math.round(v * 100) / 100), [0, 1, 2, 4]);
  check('bitiş', tm.end, 5);
}

// --- MusicXML ve MuseScore ---
{
  const d = doc([{ ps: [4], artic: ['staccato', 'accent'] }, { ps: [4], artic: ['tenuto'] }, { ps: [4], artic: ['fermata'] }, { ps: [4] }]);
  d.symbols.unshift({ id: 't', type: 'timesig', staff: 0, x: 9, num: 4, den: 4 });
  const xml = toMusicXML(d);
  check('MusicXML: staccato + aksan', xml.includes('<articulations><staccato/><accent/></articulations>'), true);
  check('MusicXML: tenuto', xml.includes('<articulations><tenuto/></articulations>'), true);
  check('MusicXML: fermata', xml.includes('<fermata type="upright"/>'), true);
  const back = importMusicXML(xml, 60).doc.symbols.filter(s => s.type === 'note').map(s => s.artic || []);
  check('MusicXML gidiş-dönüş', back, [['staccato', 'accent'], ['tenuto'], ['fermata'], []]);
  const ext = xml.replace('<articulations><tenuto/></articulations>', '<articulations><detached-legato/><strong-accent/></articulations>');
  check('portato ve marcato', importMusicXML(ext, 60).doc.symbols.filter(s => s.type === 'note')[1].artic, ['staccato', 'tenuto', 'accent']);
}
{
  const note = (pitch, tpc) => `<Note><pitch>${pitch}</pitch><tpc>${tpc}</tpc></Note>`;
  const chord = (extra) => `<Chord>${extra}<durationType>quarter</durationType>${note(71, 19)}</Chord>`;
  const art = st => `<Articulation><subtype>${st}</subtype></Articulation>`;
  const m = `<?xml version="1.0" encoding="UTF-8"?><museScore version="4.60"><Score><Division>480</Division><Part id="1"><trackName>P</trackName></Part>
<Staff id="1"><Measure><voice><TimeSig><sigN>4</sigN><sigD>4</sigD></TimeSig>
${chord(art('articStaccatoBelow'))}${chord(art('articTenutoAbove') + art('articAccentAbove'))}<Fermata><subtype>fermataAbove</subtype></Fermata>${chord('')}${chord(art('articMarcatoAbove'))}
</voice></Measure></Staff></Score></museScore>`;
  const r = await importMuseScore('a.mscx', m, 60);
  check('MuseScore artikülasyon ve fermata', r.doc.symbols.filter(s => s.type === 'note').map(s => s.artic || []), [['staccato'], ['tenuto', 'accent'], ['fermata'], ['accent']]);
}

// --- Öğret listesi ve yazım kütüphanesi ---
{
  check('Öğret listesinde dört artikülasyon', ['art_staccato', 'art_tenuto', 'art_accent', 'art_fermata'].every(k => SYMBOL_LABELS[k]), true);
  const items = LIB_ITEMS.filter(i => i.cat === 'artik');
  check('kütüphanede dört öğe', items.map(i => i.art), ['staccato', 'tenuto', 'accent', 'fermata']);
  check('kütüphane resmi', items.every(i => libRef(i).includes('<svg')), true);
  const n = { id: 'n', type: 'note', x: 12, dur: 'q', heads: [{ p: 7, acc: null }], artic: ['staccato'] };
  check('hedef: staccatolu nota', libMatches(items[0], [n]), true);
  check('hedef: aksan yok', libMatches(items[2], [n]), false);
  // çizgiler: baş (y=0.5), sap (aşağı), üstte nokta
  const st = [{ pts: [[11.5, 0.4], [12.5, 0.6], [11.6, 0.7]] }, { pts: [[11.45, 0.5], [11.45, 3.9]] }, { pts: [[12, -0.6], [12.05, -0.55]] }];
  const tp = libTemplates(items[0], st, [n]);
  check('kişisel şablon: yalnız işaretin çizgisi', tp.map(t => [t.name, t.strokes.length]), [['art_staccato', 1]]);
}

// --- kalemle tanıma (sentetik şekiller) ---
{
  let seed = 11;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const j = (a = 0.03) => (rnd() - 0.5) * 2 * a;
  const poly = (points, step = 0.05) => {
    const out = [];
    for (let i = 0; i < points.length - 1; i++) {
      const [x1, y1] = points[i], [x2, y2] = points[i + 1];
      const n = Math.max(1, Math.ceil(Math.hypot(x2 - x1, y2 - y1) / step));
      for (let k = 0; k < n; k++) out.push({ x: x1 + (x2 - x1) * k / n + j(), y: y1 + (y2 - y1) * k / n + j() });
    }
    out.push({ x: points.at(-1)[0], y: points.at(-1)[1] });
    return out;
  };
  const dot = (cx, cy, r = 0.12) => Array.from({ length: 14 }, (_, i) => ({ x: cx + r * Math.cos(i * 0.9) + j(0.02), y: cy + r * Math.sin(i * 0.9) + j(0.02) }));
  const scr = (cx, cy, r = 0.55) => Array.from({ length: 61 }, (_, i) => ({ x: cx - r + 2 * r * ((i % 10) < 5 ? (i % 5) / 5 : 1 - (i % 5) / 5) + j(), y: cy - r * 0.75 + 1.5 * r * i / 60 + j() }));
  const note = (id, x, p, dir, extra = {}) => ({ id, x, dur: 'q', dots: 0, heads: [{ x, y: yFromPos(p), p }], hasStem: dir !== 'none', stemDir: dir === 'none' ? (p >= 4 ? 'down' : 'up') : dir,
    tip: dir === 'none' ? null : { x: x + (dir === 'up' ? 0.56 : -0.56), y: yFromPos(p) + (dir === 'up' ? -3.5 : 3.5) }, artic: [], ...extra });
  const pd = createPDollar();
  const base = { symbols: [], pd, system: 'aeu', headerEnd: -10, bars: [], barsInfo: [], voltas: [] };
  const res = (st, notes) => {
    const r = recognizeGroup(st, { ...base, notes });
    return r.ops.map(o => o.op === 'modify' ? (o.changes.artic ? 'artic:' + o.changes.artic.join('+') : o.changes.dots ? 'dots' : 'mod:' + Object.keys(o.changes)) :
      o.op === 'addSymbol' ? o.symbol.type + (o.symbol.dur ? ':' + o.symbol.dur : '') : o.op).join(',') || `(${r.label})`;
  };
  for (let t = 0; t < 5; t++) {
    const up = note('u', 12, 3, 'up'), dn = note('d', 18, 7, 'down'), w = note('w', 24, 4, 'none', { dur: 'w' });
    const ns = [up, dn, w];
    const yu = yFromPos(3), yd = yFromPos(7);
    // staccato
    check('staccato: sap yukarı notanın altına', res([dot(12 + j(0.2), yu + 1.0)], ns), 'artic:staccato');
    check('staccato: sap aşağı notanın üstüne', res([dot(18 + j(0.2), yd - 1.0)], ns), 'artic:staccato');
    check('staccato: birlik notanın üstüne', res([dot(24, yFromPos(4) - 1.1)], ns), 'artic:staccato');
    check('uzatma noktası: başın sağında', res([dot(13.0, yu - 0.1)], ns), 'dots');
    check('akora eklenen baş staccato değil', res([scr(12, yu + 1.0)], ns), 'addHeads');
    // tenuto
    check('tenuto: porte içinde notanın altında', res([poly([[11.45, yu + 1.0], [12.55, yu + 1.02]])], ns), 'artic:tenuto');
    check('tenuto: notanın üstünde', res([poly([[17.4, yd - 1.0], [18.6, yd - 0.98]])], ns), 'artic:tenuto');
    check('nota hizasında olmayan kısa yatay çizgi sus', res([poly([[30, 2.0], [31.2, 2.0]])], ns), 'rest:h');
    // aksan
    const acc = (cx, cy, s = 1) => [poly([[cx - 0.5 * s, cy - 0.3 * s], [cx + 0.5 * s, cy + j(0.04)], [cx - 0.5 * s, cy + 0.3 * s]])];
    check('aksan: notanın altında', res(acc(12, yu + 1.6), ns), 'artic:accent');
    check('aksan: notanın üstünde (büyük)', res(acc(18, yd - 1.5, 1.4), ns), 'artic:accent');
    check('bakışımsız aksan (alt kol uzun ve daha solda)', res([poly([[17.75, yd - 1.9], [18.6, yd - 1.5], [17.4, yd - 0.95]])], ns), 'artic:accent');
    check('tepede birleşmeyen iki kollu aksan', res([poly([[17.7, yd - 1.85], [18.55, yd - 1.65]]), poly([[18.4, yd - 1.45], [17.5, yd - 1.1]])], ns), 'artic:accent');
    check('aksan iki hamlede', res([poly([[17.5, yd - 1.8], [18.5, yd - 1.5]]), poly([[18.5, yd - 1.5], [17.5, yd - 1.2]])], ns), 'artic:accent');
    // fermata
    const ferm = (cx, by, s = 1) => [poly([[cx - 0.9 * s, by], [cx - 0.75 * s, by - 0.6 * s], [cx - 0.35 * s, by - 0.95 * s], [cx, by - 1.0 * s], [cx + 0.4 * s, by - 0.92 * s], [cx + 0.78 * s, by - 0.55 * s], [cx + 0.9 * s, by + 0.02]]), dot(cx + j(0.1), by - 0.3 * s)];
    check('fermata: sap yukarı notanın sap ucunun üstünde', res(ferm(12.2, yu - 3.9), ns), 'artic:fermata');
    check('fermata: sap aşağı notanın üstünde', res(ferm(18, yd - 0.8), ns), 'artic:fermata');
    // var olanla birleşir, aynısı yeniden yazılınca değişmez
    const dn2 = note('d', 18, 7, 'down', { artic: ['staccato'] });
    check('fermata var olan staccatoya eklenir', res(ferm(18, yd - 1.8), [up, dn2, w]), 'artic:staccato+fermata');
    check('aynı işaret ikinci kez', res([dot(18, yd - 1.0)], [up, dn2, w]), '(Staccato zaten var)');
  }

  // Öğret: kişisel biçim (ör. aksanı "^" yazan kişi)
  {
    const yd = yFromPos(7);
    const hat = (cx, by) => [poly([[cx - 0.45, by], [cx, by - 0.75], [cx + 0.45, by]])];
    const ns = [note('d', 18, 7, 'down')];
    check('öğretilmemiş "^" artikülasyon değil', res(hat(18, yd - 1.0), ns).startsWith('artic'), false);
    const taught = createPDollar([{ name: 'art_accent', strokes: hat(0, 0) }, { name: 'art_accent', strokes: hat(0.1, 0.05) }]);
    const r = recognizeGroup(hat(18.05, yd - 1.0), { ...base, pd: taught, notes: ns });
    check('öğretilmiş "^" aksan', r.ops.map(o => o.changes && o.changes.artic), [['accent']]);
    check('öğretilmiş biçim notadan uzakta tanınmaz', recognizeGroup(hat(25, yd - 1.0), { ...base, pd: taught, notes: ns }).ops.some(o => o.changes && o.changes.artic), false);
  }
  // karışmaması gerekenler
  {
    const a = note('a', 10, 5, 'down'), b = note('b', 13, 5, 'down');
    const y = yFromPos(5);
    const arc = [poly([[10.4, y - 0.9], [11.0, y - 1.5], [11.8, y - 1.75], [12.6, y - 1.45], [13.1, y - 0.85]])];
    check('noktasız yay bağ olarak kalır', res(arc, [a, b]), 'mod:tie');
    const lt = res([poly([[9.3, yFromPos(6) - 1.6], [9.6, yFromPos(6) - 2.1], [9.9, yFromPos(6) - 1.6], [10.2, yFromPos(6) - 2.1], [10.5, yFromPos(6) - 1.6], [10.8, yFromPos(6) - 2.0]])], [note('m', 10, 6, 'down')]);
    check('zikzak mordan tenuto sanılmaz', lt, 'mod:orn');
    check('küçük "<" aksan değil', res([poly([[12.5, yFromPos(3) + 1.3], [11.5, yFromPos(3) + 1.6], [12.5, yFromPos(3) + 1.9]])], [note('u', 12, 3, 'up')]).startsWith('artic'), false);
  }
}

console.log(`artic: ${pass} geçti, ${fail} kaldı`);
if (fail) process.exit(1);
