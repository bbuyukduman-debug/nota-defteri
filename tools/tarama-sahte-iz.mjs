// Taramadan ölçülen tire baş + sap geometrisinden sahte kalem izi üretip tanıyıcıdan geçirir.
// node tools/tarama-sahte-iz.mjs olcumler.jsonl [kaynak]  (kaynak: dosya adının başı, ör. dur / derman)
// Uyarı: iz kusursuz düz çizgidir, gerçek kalem izinin titremesi ve yazılış sırası yoktur; kaba bir sınavdır.
import fs from 'node:fs';
import { recognizeGroup, createPDollar } from '../js/recognizer.js';
const [file, only] = process.argv.slice(2);
const pd = createPDollar([]);
const base = { symbols: [], notes: [], pd, system: 'aeu', headerEnd: -10, bars: [], barsInfo: [], voltas: [] };
const line = (x0, y0, x1, y1) => { const n = Math.max(2, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 0.05)); return Array.from({ length: n + 1 }, (_, i) => ({ x: x0 + (x1 - x0) * i / n, y: y0 + (y1 - y0) * i / n })); };
const tally = {}, byBin = {};
let total = 0;
for (const l of fs.readFileSync(file, 'utf8').split('\n')) {
  if (!l) continue;
  const r = JSON.parse(l), f = r.file.split('/').pop();
  if (only && !f.startsWith(only)) continue;
  for (const b of r.bas || []) {
    if (b.en / b.boy > 0.6) continue;
    const Lc = Math.max(0.2, b.boy - r.kalem), a = b.aci * Math.PI / 180;
    // sap: üst uç (10, y0), alt uç; eğim derece (alt uç sağa +)
    const top = { x: 10, y: 0.5 }, h = b.sapBoy, bot = { x: 10 + Math.tan(b.sapEgim * Math.PI / 180) * h, y: 0.5 + h };
    const end = b.uc === 'alt' ? bot : top;
    const c = { x: end.x + b.dx, y: end.y + b.dy };
    // görüntüde + açı sağa yükselen; uygulamada y aşağı
    const hx = Math.cos(a) * Lc / 2, hy = -Math.sin(a) * Lc / 2;
    const head = line(c.x - hx, c.y - hy, c.x + hx, c.y + hy), stem = line(top.x, top.y, bot.x, bot.y);
    const res = recognizeGroup([head, stem], { ...base });
    const k = res.ops.map(o => o.op === 'addSymbol' ? o.symbol.type + ':' + (o.symbol.dur || '') + (o.symbol.heads ? 'x' + o.symbol.heads.length : '') : o.op).join(',') || '(' + res.label + ')';
    tally[k] = (tally[k] || 0) + 1; total++;
    const md = Math.max(Math.abs(hx), Math.abs(hy)) * 2, bin = md <= 0.8 ? '≤0.8' : md <= 1.1 ? '0.8–1.1' : md <= 1.3 ? '1.1–1.3' : '>1.3';
    const B = byBin[bin] = byBin[bin] || { n: 0, ok: 0 }; B.n++; if (k === 'addNotes') B.ok++;
  }
}
console.log('toplam', total);
for (const [k, v] of Object.entries(tally).sort((a, b) => b[1] - a[1]).slice(0, 12)) console.log(String(v).padStart(5), (100 * v / total).toFixed(0).padStart(3) + '%', k);
console.log('kutu boyuna göre dörtlük olarak doğru tanınan:', Object.entries(byBin).map(([k, B]) => `${k}: ${B.ok}/${B.n} (${(100 * B.ok / B.n).toFixed(0)}%)`).join('  '));
