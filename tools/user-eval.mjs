// Kullanıcının "Yazı toplama" ile kaydettiği örneklerle tanıyıcı ölçümü.
// Kullanım: node tools/user-eval.mjs yazi-ornekleri.json [--confusions] [--only=acc_b1] [--dump=çıktı.html]
// Örnekler porte-yerel koordinatlardadır (porte aralığı = 1, üst çizgi y = 0); ölçek tahmini gerekmez.
import fs from 'node:fs';
import { recognizeGroup, createPDollar, decompose } from '../js/recognizer.js';

const file = process.argv[2];
if (!file) { console.error('Örnek dosyasını verin (yazi-ornekleri-*.json)'); process.exit(1); }
const argOf = n => (process.argv.find(a => a.startsWith(`--${n}=`)) || '').split('=')[1];
const ONLY = argOf('only'), DUMP = argOf('dump'), showConf = process.argv.includes('--confusions');
const data = JSON.parse(fs.readFileSync(file, 'utf8'));
const allSamples = data.samples || data;
// ritim grupları portede, uygulamanın kendi tanımasıyla toplanır: sonucu örnekte kayıtlı (ok, result)
const rhythmSamples = allSamples.filter(s => s.kind === 'rhythm');
const samples = allSamples.filter(s => s.kind !== 'rhythm');

/** Beklenen sonuç: sınıf kimliğinden */
function expected(label) {
  let m;
  if (label === 'note_w') return 'note:w';
  if ((m = label.match(/^note_(h|q|8|16|32)_(up|down)$/))) return `note:${m[1]}`;
  if (label === 'beam_8') return 'beam:8/8';
  if (label === 'beam_16') return 'beam:16/16';
  if ((m = label.match(/^rest_(\w+)$/))) return `rest:${m[1]}`;
  if ((m = label.match(/^acc_(\w+)$/))) return `acc:${m[1]}`;
  if (label === 'dig_0') return 'time:10/null';
  if ((m = label.match(/^dig_(\d)$/))) return `time:${m[1]}/null`;
  if ((m = label.match(/^ts_(\d+)_(\d+)$/))) return `time:${m[1]}/${m[2]}`;
  if ((m = label.match(/^bar_(\w+)$/))) return `bar:${m[1]}`;
  return '?';
}

function summarize(r) {
  const o = r.ops[0];
  if (!o) return 'yok';
  if (o.op === 'addNotes') {
    if (o.notes.length === 1) return `note:${o.notes[0].dur}`;
    return (o.beams.length ? 'beam:' : 'notes:') + o.notes.map(n => n.dur).join('/');
  }
  if (o.op === 'addSymbol') {
    const s = o.symbol;
    if (s.type === 'rest') return `rest:${s.dur}`;
    if (s.type === 'timesig') return `time:${s.num}/${s.den}`;
    if (s.type === 'bar') return `bar:${s.kind}`;
    return s.type;
  }
  if (o.op === 'pendingAcc' || o.op === 'setAcc') return `acc:${o.acc}`;
  return o.op;
}

const pd = createPDollar();
const stats = {}, dumped = [];
for (const s of samples) {
  if (ONLY && s.label !== ONLY) continue;
  const want = expected(s.label);
  let strokes = s.strokes.map(st => st.map(([x, y]) => ({ x, y })));
  const ctx = { notes: [], symbols: [], pd, system: s.system || 'aeu', headerEnd: -10 };
  // rakam ve ölçü: satır başının ölçü alanına yazılmış gibi
  if (/^(dig|ts)_/.test(s.label)) {
    const minX = Math.min(...strokes.flat().map(p => p.x));
    strokes = strokes.map(st => st.map(p => ({ x: p.x - minX + 5, y: p.y })));
    ctx.zones = { keyStart: 2, keyEnd: 3, timeEnd: 12 };
    // tek başına "0" geçerli bir ölçü rakamı değil: önüne düz bir "1" konur, "10" olarak ölçülür
    if (s.label === 'dig_0') {
      const ys = strokes.flat().map(p => p.y), y0 = Math.min(...ys), y1 = Math.max(...ys);
      strokes = [Array.from({ length: 12 }, (_, i) => ({ x: 4.2, y: y0 + (y1 - y0) * i / 11 })), ...strokes];
    }
  }
  let got;
  try { got = summarize(recognizeGroup(strokes, ctx)); } catch (e) { got = 'HATA:' + e.message; }
  const st = stats[s.label] ||= { n: 0, ok: 0, conf: {} };
  st.n++;
  if (got === want) st.ok++;
  else { st.conf[got] = (st.conf[got] || 0) + 1; if (DUMP && dumped.length < 400) dumped.push({ label: s.label, got, strokes }); }
}

let N = 0, OK = 0;
console.log(`Kullanıcı örnekleri: ${samples.length}\n`);
for (const [label, st] of Object.entries(stats).sort((a, b) => a[1].ok / a[1].n - b[1].ok / b[1].n)) {
  N += st.n; OK += st.ok;
  const top = Object.entries(st.conf).sort((a, b) => b[1] - a[1]).slice(0, showConf ? 6 : 3).map(([k, v]) => `${k}×${v}`).join(' ');
  console.log(`${(100 * st.ok / st.n).toFixed(0).padStart(4)}%  ${label.padEnd(12)} ${String(st.ok).padStart(3)}/${String(st.n).padEnd(3)} ${top}`);
}
console.log(`\nToplam: ${(100 * OK / N).toFixed(1)}% (${OK}/${N})`);

if (DUMP) {
  const COL = { head: '#d33', vline: '#25c', hline: '#2a2', diag: '#c80', short: '#999', curve: '#a3c', dot: '#000', restbar: '#0aa' };
  const cells = dumped.map(d => {
    const prims = d.strokes.flatMap((st, i) => decompose(st, i));
    const xs = d.strokes.flat().map(p => p.x), ys = d.strokes.flat().map(p => p.y);
    const x0 = Math.min(...xs) - 0.6, x1 = Math.max(...xs) + 0.6, y0 = Math.min(-0.5, ...ys) - 0.4, y1 = Math.max(4.5, ...ys) + 0.4;
    const staff = [0, 1, 2, 3, 4].map(y => `<line x1="${x0}" x2="${x1}" y1="${y}" y2="${y}" stroke="#ccc" stroke-width="0.04"/>`).join('');
    const paths = prims.map(p => `<polyline fill="none" stroke="${COL[p.kind] || '#000'}" stroke-width="0.09" points="${p.pts.map(q => q.x.toFixed(2) + ',' + q.y.toFixed(2)).join(' ')}"/>`).join('');
    return `<figure><svg viewBox="${x0} ${y0} ${x1 - x0} ${y1 - y0}" width="150" height="190">${staff}${paths}</svg><figcaption>${d.label}<br><b>${d.got}</b><br>${prims.map(p => p.kind).join(' ')}</figcaption></figure>`;
  }).join('');
  fs.writeFileSync(DUMP, `<!doctype html><meta charset="utf-8"><style>body{font:11px sans-serif;display:flex;flex-wrap:wrap;gap:6px}figure{margin:0;border:1px solid #ccc}</style>${cells}`);
  console.log('çizim: ' + DUMP);
}

if (rhythmSamples.length) {
  console.log(`
Ritim grupları (portede, canlı tanıma): ${rhythmSamples.length} örnek`);
  const by = {};
  for (const s of rhythmSamples) {
    const b = by[s.label] ||= { n: 0, ok: 0, got: {} };
    b.n++; if (s.ok) b.ok++;
    else { const g = s.result.map(r => r.dur + '.'.repeat(r.dots) + (r.beam ? '' : '¬')).join(' ') + (s.other.length ? ' +' + s.other.join(',') : ''); b.got[g] = (b.got[g] || 0) + 1; }
  }
  let N = 0, OK = 0;
  for (const [label, b] of Object.entries(by).sort((a, c) => a[1].ok / a[1].n - c[1].ok / c[1].n)) {
    N += b.n; OK += b.ok;
    const top = Object.entries(b.got).sort((a, c) => c[1] - a[1]).slice(0, 3).map(([k, v]) => `[${k}]×${v}`).join(' ');
    console.log(`${(100 * b.ok / b.n).toFixed(0).padStart(4)}%  ${label.padEnd(14)} ${b.ok}/${b.n}  ${top}`);
  }
  console.log(`Ritim toplam: ${(100 * OK / N).toFixed(1)}% (${OK}/${N})   (¬ = kirişsiz)`);
}
