// Yazım kütüphanesi örnekleriyle ölçüm (Menü > Yazım kütüphanesi > Dışa aktar).
// Kullanım: node tools/lib-eval.mjs yazim-kutuphanesi-*.json [--recheck]
//   Kayıttaki sonuç: örnek yazılırken uygulamanın canlı tanıması (✓/✗).
//   --recheck: mürekkep güncel tanıyıcıdan, yazılış sırası ve duraklamalarıyla gruplara bölünerek yeniden geçirilir
//   (uygulamadaki dizgi geometrisi yerine el yazısı geometrisi kullanılır: yaklaşık bir yeniden deneme).
import fs from 'node:fs';
import { recognizeGroup, createPDollar } from '../js/recognizer.js';
import { LIB_ITEMS, libMatches } from '../js/writelib.js';

const file = process.argv[2];
if (!file) { console.error('Dosyayı verin (yazim-kutuphanesi-*.json)'); process.exit(1); }
const raw = JSON.parse(fs.readFileSync(file, 'utf8')).samples;
const samples = raw.filter(s => s.kind === 'lib');
const fails = raw.filter(s => s.kind === 'libfail'); // Temizle/Atla ile silinmiş yanlış denemeler
const RECHECK = process.argv.includes('--recheck');
const pd = createPDollar();

/** Uygulamadaki gibi grupla: duraklama > delay ya da yatay boşluk > 2,5 → yeni grup */
function groupsOf(s) {
  const st = s.strokes.slice().sort((a, b) => a.t0 - b.t0), out = [];
  let cur = null;
  for (const k of st) {
    const xs = k.pts.map(p => p[0]), box = { minX: Math.min(...xs), maxX: Math.max(...xs) };
    const gap = cur ? Math.max(box.minX - cur.maxX, cur.minX - box.maxX, 0) : 0;
    if (!cur || k.t0 - cur.t1 > (s.delay || 600) || gap > 2.5 || k.staff !== cur.staff) { cur = { strokes: [], minX: box.minX, maxX: box.maxX, t1: k.t1, staff: k.staff }; out.push(cur); }
    cur.strokes.push(k.pts.map(([x, y]) => ({ x, y }))); cur.minX = Math.min(cur.minX, box.minX); cur.maxX = Math.max(cur.maxX, box.maxX); cur.t1 = k.t1;
  }
  return out;
}
/** Basit uygulama benzetimi: ops'ları sembollere uygula (ctx için notalar el yazısı geometrisinde) */
function replay(s) {
  const syms = [];
  const DUR = ['q', '8', '16', '32'];
  for (const g of groupsOf(s)) {
    const notes = syms.filter(x => x.type === 'note').map(n => ({ ...n, heads: n.heads.map(h => ({ x: n.x, y: (8 - parseInt(h.p)) / 2, p: parseInt(h.p) })) }));
    const r = recognizeGroup(g.strokes, { notes, symbols: [], pd, system: s.system || 'aeu', headerEnd: -10, zones: g.minX < 11 ? { keyStart: 3.4, keyEnd: 7.5, timeEnd: 11, musicStart: 11 } : undefined });
    for (const o of r.ops) {
      if (o.op === 'addNotes') for (const n of o.notes) syms.push({ type: 'note', id: 'n' + syms.length, x: n.x, dur: n.dur, dots: n.dots, heads: n.heads.map(h => ({ p: h.p, acc: h.acc })), beam: null, hasStem: n.hasStem, stemDir: 'up', tip: null });
      if (o.op === 'addNotes' && o.beams.length) { const ids = syms.slice(-o.notes.length); const b = 'b' + syms.length; ids.forEach(n => { n.beam = b; }); }
      if (o.op === 'addSymbol') syms.push({ ...o.symbol, id: 's' + syms.length });
      if (o.op === 'modify') { const x = syms.find(q => q.id === o.id); if (x) Object.assign(x, o.changes); }
      if (o.op === 'beam') { const xs = o.ids.map(id => syms.find(q => q.id === id)).filter(Boolean); const b = 'b' + syms.length; xs.forEach(n => { n.beam = b; n.dur = DUR[Math.min(3, (o.levels && o.levels[n.id]) || 1)]; }); }
      if (o.op === 'keysig') syms.push({ type: 'keysig', accs: o.accs || [] });
    }
  }
  return syms;
}

const by = {};
for (const s of samples) {
  const b = by[s.label] ||= { n: 0, ok: 0, re: 0, got: {} };
  b.n++; if (s.ok) b.ok++; else b.got[s.got] = (b.got[s.got] || 0) + 1;
  if (RECHECK) { const it = LIB_ITEMS.find(i => i.id === s.label); if (it && libMatches(it, replay(s))) b.re++; }
}
let N = 0, OK = 0, RE = 0;
console.log(`Yazım kütüphanesi: ${samples.length} örnek, ${Object.keys(by).length} biçim\n`);
for (const [label, b] of Object.entries(by).sort((a, c) => a[1].ok / a[1].n - c[1].ok / c[1].n)) {
  N += b.n; OK += b.ok; RE += b.re;
  const it = LIB_ITEMS.find(i => i.id === label);
  const top = Object.entries(b.got).sort((a, c) => c[1] - a[1]).slice(0, 2).map(([k, v]) => `[${k}]×${v}`).join(' ');
  console.log(`${(100 * b.ok / b.n).toFixed(0).padStart(4)}%  ${(it ? it.name : label).slice(0, 34).padEnd(34)} ${b.ok}/${b.n}${RECHECK ? `  yeniden: ${b.re}/${b.n}` : ''}  ${top}`);
}
console.log(`\nKayıtta doğru: ${(100 * OK / N).toFixed(1)}% (${OK}/${N})` + (RECHECK ? `   yeniden deneme: ${(100 * RE / N).toFixed(1)}%` : ''));
if (fails.length) {
  const f = {};
  for (const s of fails) { const x = f[s.label] ||= { n: 0, re: 0, got: {} }; x.n++; x.got[s.got] = (x.got[s.got] || 0) + 1; if (RECHECK) { const it = LIB_ITEMS.find(i => i.id === s.label); if (it && libMatches(it, replay(s))) x.re++; } }
  console.log(`
Silinmiş yanlış denemeler: ${fails.length}`);
  for (const [label, x] of Object.entries(f).sort((a, c) => c[1].n - a[1].n)) {
    const it = LIB_ITEMS.find(i => i.id === label);
    console.log(`  ${(it ? it.name : label).slice(0, 34).padEnd(34)} ${x.n}${RECHECK ? `  yeniden doğru: ${x.re}` : ''}  ` + Object.entries(x.got).sort((a, c) => c[1] - a[1]).slice(0, 2).map(([k, v]) => `[${k}]×${v}`).join(' '));
  }
}
