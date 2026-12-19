// HOMUS (Calvo-Zaragoza & Oncina, ICPR 2014) ile tanıyıcı ölçümü.
// Veri depoya KONMAZ (lisansı belirsiz); yalnız yerel ölçüm içindir.
// Veri: https://github.com/apacha/OMR-Datasets/releases/download/datasets/HOMUS-2.0.zip (düzeltilmiş sürüm, 100 yazar, 15.200 örnek)
// Kullanım: node tools/homus-eval.mjs <HOMUS klasörü> [aeu|west] [ölçek çarpanı] [--writer] [--confusions]
//   [--only=Sınıf] [--dump=yanlışlar.html] [--json=sonuç.json] [--base=önceki.json] [--writers]
//   --writer : her yazar tek ölçekle (dörtlük notasına göre) porteye konur; yazarın kendi oranları korunur (gerçekçi kip)
//   --writers: yazar başına doğruluk dağılımı (genelleme ölçüsü: en kötü yazarlar)
//   --base   : önceki --json çıktısıyla sınıf sınıf karşılaştır
import fs from 'node:fs';
import path from 'node:path';
import { recognizeGroup, createPDollar, decompose } from '../js/recognizer.js';

const pos = process.argv.slice(2).filter(a => !a.startsWith('--'));
const dir = pos[0];
const system = pos[1] || 'aeu';
const SCALE_MUL = +(pos[2] || 1);
const showConf = process.argv.includes('--confusions');
const argOf = n => (process.argv.find(a => a.startsWith(`--${n}=`)) || '').split('=')[1];
const FILES = argOf('files') ? argOf('files').split(',') : null; // --files=10/10-58.txt,... : yalnız bunlar, parçalarıyla yazdırılır
const SCALES = argOf('scales') ? argOf('scales').split(',').map(Number) : null;
const ONLY = argOf('only'), DUMP = argOf('dump'), JSON_OUT = argOf('json'), BASE = argOf('base'); // --only=Flat  --dump=çıktı.html (yanlışları çizer)
const dumped = [];
if (!dir) { console.error('HOMUS klasörü verin'); process.exit(1); }

// HOMUS sınıfı → beklenen sonuç (null = uygulamada karşılığı yok, atla)
const EXPECT = {
  'Whole-Note': 'note:w', 'Half-Note': 'note:h', 'Quarter-Note': 'note:q', 'Eighth-Note': 'note:8',
  'Sixteenth-Note': 'note:16', 'Thirty-Two-Note': 'note:32',
  'Quarter-Rest': 'rest:q', 'Eighth-Rest': 'rest:8', 'Sixteenth-Rest': 'rest:16', 'Thirty-Two-Rest': 'rest:32',
  'Whole-Half-Rest': ['rest:w', 'rest:h'],
  'Sharp': 'acc:sharp', 'Flat': 'acc:flat', 'Natural': 'acc:natural',
  'Barline': 'bar',
  '2-2-Time': 'time:2/2', '2-4-Time': 'time:2/4', '3-4-Time': 'time:3/4', '3-8-Time': 'time:3/8',
  '4-4-Time': 'time:4/4', '6-8-Time': 'time:6/8', '9-8-Time': 'time:9/8', '12-8-Time': 'time:12/8',
};

// ölçek kipi: 'class' = her sınıf portedeki olağan boyutuna getirilir; 'writer' = yazarın dörtlük notasına göre tek ölçek
const MODE = process.argv.includes('--writer') ? 'writer' : 'class';
const CLASS_H = { // ['h'|'w', porte aralığı]
  'Whole-Note': ['h', 1.0], 'Half-Note': ['h', 4.0], 'Quarter-Note': ['h', 4.0], 'Eighth-Note': ['h', 4.0],
  'Sixteenth-Note': ['h', 4.2], 'Thirty-Two-Note': ['h', 4.5],
  'Quarter-Rest': ['h', 3.0], 'Eighth-Rest': ['h', 2.0], 'Sixteenth-Rest': ['h', 2.8], 'Thirty-Two-Rest': ['h', 3.6],
  'Whole-Half-Rest': ['w', 1.2], 'Sharp': ['h', 3.0], 'Flat': ['h', 2.8], 'Natural': ['h', 3.2], 'Barline': ['h', 4.0],
};
for (const t of ['2-2', '2-4', '3-4', '3-8', '4-4', '6-8', '9-8', '12-8']) CLASS_H[t + '-Time'] = ['h', 3.8];
// örnek başına sabit oynama (dosya adından): --only ile de aynı sonuç çıkar
const jitter = f => { let h = 11; for (const c of f) h = (h * 31 + c.charCodeAt(0)) % 2147483647; for (let i = 0; i < 3; i++) h = (h * 16807) % 2147483647; return h / 2147483647; };

function readSample(file) {
  const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/).filter(l => l.trim());
  const label = lines[0].trim();
  const strokes = lines.slice(1).map(l => l.split(';').filter(Boolean).map(p => { const [x, y] = p.split(',').map(Number); return { x, y }; }))
    .filter(s => s.length);
  return { label, strokes };
}
const bbox = pts => { let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity; for (const p of pts) { a = Math.min(a, p.x); b = Math.min(b, p.y); c = Math.max(c, p.x); d = Math.max(d, p.y); } return { minX: a, minY: b, maxX: c, maxY: d, w: c - a, h: d - b }; };
const median = a => { const s = a.slice().sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };

function summarize(r) {
  const o = r.ops[0];
  if (!o) return 'yok';
  if (o.op === 'addNotes') return o.notes.length === 1 ? `note:${o.notes[0].dur}` : `notes×${o.notes.length}:${o.notes.map(n => n.dur).join('/')}`;
  if (o.op === 'addSymbol') {
    const s = o.symbol;
    if (s.type === 'rest') return `rest:${s.dur}`;
    if (s.type === 'timesig') return `time:${s.num}/${s.den}`;
    return s.type;
  }
  if (o.op === 'pendingAcc' || o.op === 'setAcc') return `acc:${o.acc}`;
  return o.op;
}

const writers = fs.readdirSync(dir).filter(d => fs.statSync(path.join(dir, d)).isDirectory());
const stats = {}; // sınıf → {n, ok, conf:{}}
const perWriter = {}; // yazar → {n, ok}
const pd = createPDollar();
for (const w of writers) {
  const samples = fs.readdirSync(path.join(dir, w)).filter(f => f.endsWith('.txt')).map(f => ({ ...readSample(path.join(dir, w, f)), file: `${w}/${f}` }));
  // yazar ölçeği: dörtlük notanın (baş + sap) yüksekliği ≈ 4 porte aralığı
  const qh = samples.filter(s => s.label === 'Quarter-Note').map(s => bbox(s.strokes.flat()).h);
  if (!qh.length) continue;
  const kWriter = 4.0 / median(qh) * SCALE_MUL;
  for (const s of samples) {
    const want = EXPECT[s.label];
    if (!want || (ONLY && s.label !== ONLY) || (FILES && !FILES.includes(s.file))) continue;
    const b = bbox(s.strokes.flat());
    // porteye göre olağan boyut (uygulamada porte ölçeği belirler); ±%15 oynama
    const H = CLASS_H[s.label];
    const k = MODE === 'class' && H ? (H[0] === 'w' ? H[1] / Math.max(1, b.w) : H[1] / Math.max(1, b.h)) * (0.85 + 0.3 * jitter(s.file)) * SCALE_MUL : kWriter;
    const isTime = s.label.endsWith('-Time');
    const cx = isTime ? 6 : 12, cy = 2;
    const strokes = s.strokes.map(st => st.map(p => ({ x: (p.x - (b.minX + b.maxX) / 2) * k + cx, y: (p.y - (b.minY + b.maxY) / 2) * k + cy })));
    const ctx = { notes: [], symbols: [], pd, system, headerEnd: -10 };
    if (isTime) ctx.zones = { keyStart: 2, keyEnd: 3, timeEnd: 10 };
    let got;
    try { got = summarize(recognizeGroup(strokes, ctx)); } catch (e) { got = 'HATA:' + e.message; }
    if (FILES) {
      const r = recognizeGroup(strokes, { ...ctx, notes: [], symbols: [] });
      console.log(s.file, s.label, '→', got, JSON.stringify(r.ops[0] && (r.ops[0].notes || r.ops[0].symbol || r.ops[0])).slice(0, 200));
      for (const p of strokes.flatMap((st, i) => decompose(st, i))) console.log('   ', p.strokeIndex, p.kind + (p.filled ? '*' : ''), ['minX', 'maxX', 'minY', 'maxY'].map(k => p.box[k].toFixed(2)).join(' '), 'L=' + p.f.L.toFixed(2), p.fromStemEnd ? 'fromStemEnd' : '');
    }
    let ok = Array.isArray(want) ? want.includes(got) : got === want;
    // --scales=0.7,1.4: başka bir porte ölçeğinde doğru çıkıyorsa da doğru say (yanlışların ne kadarı yalnız boyuttan?)
    if (!ok && SCALES) for (const m of SCALES) {
      const sc = strokes.map(st => st.map(p => ({ x: (p.x - cx) * m + cx, y: (p.y - cy) * m + cy })));
      let g2; try { g2 = summarize(recognizeGroup(sc, { ...ctx, notes: [], symbols: [] })); } catch { g2 = ''; }
      if (Array.isArray(want) ? want.includes(g2) : g2 === want) { ok = true; break; }
    }
    const st = stats[s.label] ||= { n: 0, ok: 0, conf: {}, bad: [] };
    const pw = perWriter[w] ||= { n: 0, ok: 0 }; pw.n++; if (ok) pw.ok++;
    st.n++; if (ok) st.ok++; else { st.conf[got] = (st.conf[got] || 0) + 1; if (st.bad.length < 5) st.bad.push(s.file); if (DUMP && dumped.length < 400) dumped.push({ file: s.file, label: s.label, got, strokes }); }
  }
}

let N = 0, OK = 0;
const base = BASE ? JSON.parse(fs.readFileSync(BASE, 'utf8')) : null;
const rows = Object.entries(stats).sort((a, b) => a[1].ok / a[1].n - b[1].ok / b[1].n);
console.log(`HOMUS — sistem: ${system}, ölçek ×${SCALE_MUL}\n`);
for (const [label, st] of rows) {
  N += st.n; OK += st.ok;
  const top = Object.entries(st.conf).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([k, v]) => `${k}×${v}`).join(' ');
  const b = base && base.classes[label], d = b ? 100 * (st.ok / st.n - b.ok / b.n) : null;
  const ds = d === null ? '' : (Math.abs(d) < 0.05 ? '   =  ' : `${d > 0 ? '+' : ''}${d.toFixed(1)}`.padStart(6));
  console.log(`${(100 * st.ok / st.n).toFixed(1).padStart(5)}% ${ds} ${label.padEnd(16)} ${String(st.n).padStart(4)}   ${top}`);
  if (showConf && st.bad.length) console.log('        örn: ' + st.bad.join(' '));
}
console.log(`\nToplam: ${(100 * OK / N).toFixed(1)}% (${OK}/${N})` + (base ? `  (önceki ${(100 * base.ok / base.n).toFixed(1)}%)` : ''));
const wacc = Object.entries(perWriter).map(([w, v]) => [w, v.ok / v.n]).sort((a, b) => a[1] - b[1]);
if (wacc.length) {
  const q = f => (100 * wacc[Math.min(wacc.length - 1, Math.floor(f * wacc.length))][1]).toFixed(1);
  console.log(`Yazar başına: en kötü ${q(0)}%, alt %10 ${q(0.1)}%, ortanca ${q(0.5)}%, en iyi ${(100 * wacc[wacc.length - 1][1]).toFixed(1)}%; %70 altı ${wacc.filter(x => x[1] < 0.7).length}/${wacc.length} yazar`);
  if (process.argv.includes('--writers')) console.log('en kötü 10: ' + wacc.slice(0, 10).map(([w, a]) => `${w}:${(100 * a).toFixed(0)}%`).join(' '));
}
if (JSON_OUT) fs.writeFileSync(JSON_OUT, JSON.stringify({ system, mode: MODE, n: N, ok: OK,
  classes: Object.fromEntries(Object.entries(stats).map(([k, v]) => [k, { n: v.n, ok: v.ok, conf: v.conf }])),
  writers: Object.fromEntries(Object.entries(perWriter)) }, null, 1));

if (DUMP) {
  const COL = { head: '#d33', vline: '#25c', hline: '#2a2', diag: '#c80', short: '#999', curve: '#a3c', dot: '#000', restbar: '#0aa' };
  const cells = dumped.map(d => {
    const prims = d.strokes.flatMap((st, i) => decompose(st, i));
    const all = d.strokes.flat(), b = bbox(all), pad = 0.6;
    const vb = `${b.minX - pad} ${Math.min(-0.5, b.minY - pad)} ${Math.max(b.w, 2) + 2 * pad} ${Math.max(b.maxY, 4.5) - Math.min(-0.5, b.minY) + pad}`;
    const staff = [0, 1, 2, 3, 4].map(y => `<line x1="${b.minX - pad}" x2="${b.maxX + pad}" y1="${y}" y2="${y}" stroke="#ddd" stroke-width="0.04"/>`).join('');
    const paths = prims.map(p => `<polyline fill="none" stroke="${COL[p.kind] || '#000'}" stroke-width="0.09" points="${(p.pts || []).map(q => q.x.toFixed(2) + ',' + q.y.toFixed(2)).join(' ')}"/>`).join('');
    const raw = d.strokes.map(st => `<polyline fill="none" stroke="#000" stroke-opacity="0.18" stroke-width="0.2" points="${st.map(q => q.x.toFixed(2) + ',' + q.y.toFixed(2)).join(' ')}"/>`).join('');
    return `<figure><svg viewBox="${vb}" width="150" height="190">${staff}${raw}${paths}</svg><figcaption>${d.file}<br><b>${d.got}</b><br>${prims.map(p => p.kind + (p.filled ? '*' : '')).join(' ')}</figcaption></figure>`;
  }).join('');
  fs.writeFileSync(DUMP, `<!doctype html><meta charset="utf-8"><style>body{font:11px sans-serif;display:flex;flex-wrap:wrap;gap:6px;margin:8px}figure{margin:0;border:1px solid #ccc;width:150px}figcaption{padding:2px}</style>
<p style="width:100%">kırmızı=baş, mavi=dikey, yeşil=yatay, turuncu=çapraz, mor=eğri, gri=kısa, camgöbeği=sus çubuğu</p>${cells}`);
  console.log('çizim: ' + DUMP);
}
