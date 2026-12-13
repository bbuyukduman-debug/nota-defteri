// Yazım kütüphanesi örnekleriyle ölçüm (Menü > Yazım kütüphanesi > Dışa aktar).
// Kullanım: node tools/lib-eval.mjs yazim-kutuphanesi-*.json (ya da veri-toplama-*.json) [--recheck] [--tpl | --mytpl] [--dump=<regex>]
//   Kayıttaki sonuç: örnek yazılırken uygulamanın canlı tanıması (✓/✗).
//   --recheck: mürekkep güncel tanıyıcıdan, yazılış sırası ve duraklamalarıyla gruplara bölünerek yeniden geçirilir
//   (uygulamadaki dizgi geometrisi yerine el yazısı geometrisi kullanılır: yaklaşık bir yeniden deneme).
import fs from 'node:fs';
import { recognizeGroup, createPDollar, applyPending, joinPenSkips, setProfile } from '../js/recognizer.js';
import { LIB_ITEMS, libMatches, libTemplates } from '../js/writelib.js';

const file = process.argv[2];
if (!file) { console.error('Dosyayı verin (yazim-kutuphanesi-*.json)'); process.exit(1); }
// veri toplama dosyası (veri-toplama-*.json) da okunur: yönlendirmeli örnekleri aynı biçimdedir
const data = JSON.parse(fs.readFileSync(file, 'utf8')), raw = data.kind === 'veri' ? data.guided : data.samples;
const samples = raw.filter(s => s.kind === 'lib');
const fails = raw.filter(s => s.kind === 'libfail'); // Temizle/Atla ile silinmiş yanlış denemeler
const RECHECK = process.argv.includes('--recheck');
// --mytpl: dışa aktarılan dosyadaki gerçek kişisel şablonlar ve profil (v52+) ile, uygulamadaki gibi
const MYTPL = process.argv.includes('--mytpl') && Array.isArray(data.templates);
if (MYTPL && data.profile) setProfile(data.profile);
const pd0 = createPDollar(MYTPL ? data.templates : []);
// --tpl: uygulamadaki gibi, o ana kadar kaydedilmiş örneklerden öğrenilen kişisel şablonlarla (biçim başına en yeni 12)
const TPL = process.argv.includes('--tpl');
const learned = TPL ? raw.filter(s => s.kind === 'lib').sort((a, b) => a.t - b.t).flatMap(s => {
  const it = LIB_ITEMS.find(i => i.id === s.label);
  const res = (s.result || []).map(x => x.type === 'note' && !x.heads ? { ...x, heads: (x.p || []).map(q => ({ p: parseInt(q) })) } : x);
  return it ? libTemplates(it, s.strokes, res, undefined).map(t => ({ ...t, t: s.t })) : [];
}) : [];
const pdCache = new Map();
function pdAt(t) {
  if (!TPL) return pd0;
  const use = [], per = {};
  for (const x of learned.filter(x => x.t < t).reverse()) { if ((per[x.name] = (per[x.name] || 0) + 1) <= 12) use.push(x); }
  const key = use.length;
  if (!pdCache.has(key)) pdCache.set(key, createPDollar(use.map(u => ({ name: u.name, strokes: u.strokes, lib: 1 }))));
  return pdCache.get(key);
}
let pd = pd0;

/** Uygulamadaki gibi grupla: duraklama > delay ya da yatay boşluk > 2,5 → yeni grup */
function groupsOf(s) {
  // uygulamadaki gibi: kalem kaymasıyla kopan çizgiler birleştirilir (NOJOIN=1 ile kapatılır)
  const st0 = s.strokes.slice().sort((a, b) => a.t0 - b.t0).map(k => ({ ...k, pts: k.pts.map(([x, y]) => ({ x, y })) }));
  const st = (process.env.NOJOIN ? st0 : joinPenSkips(st0)).map(k => ({ ...k, pts: k.pts.map(q => [q.x, q.y]) })), out = [];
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
  pd = pdAt(s.t);
  const syms = [], pending = [];
  syms.accSeen = [];
  const DUR = ['q', '8', '16', '32'];
  let lastBar = null, lastRest = null;
  // uygulamadaki gibi: donanım/ölçü örneği değilse satır başı alanı yoktur (anahtarın yanındaki arıza notanındır)
  const item = LIB_ITEMS.find(i => i.id === s.label), header = !item || !!(item.key || item.time);
  for (const g of groupsOf(s)) {
    // uygulamadaki gibi: kollu susun geç çizilen kancası az önceki susa eklenir
    if (lastRest) {
      const b = lastRest.box, all = g.strokes.flat(), xs = all.map(q => q.x), ys = all.map(q => q.y);
      const gb = { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) };
      if (gb.maxY - gb.minY <= 0.45 * (b.maxY - b.minY) && gb.maxX - gb.minX <= 1.2 && gb.minX > b.minX - 0.8 && gb.maxX < b.maxX + 0.3 &&
        gb.minY > b.minY - 0.4 && gb.maxY < b.minY + 0.8 * (b.maxY - b.minY)) {
        const both = lastRest.strokes.concat(g.strokes), r2 = recognizeGroup(both, { notes: [], symbols: [], pd, system: s.system || 'aeu', headerEnd: -10 }), o = r2.ops[0];
        const ORD = ['8', '16', '32'];
        if (r2.ops.length === 1 && o.op === 'addSymbol' && o.symbol.type === 'rest' && ORD.indexOf(o.symbol.dur) > ORD.indexOf(lastRest.sym.dur)) { syms.splice(syms.indexOf(lastRest.sym), 1); g.strokes = both; }
      }
      lastRest = null;
    }
    // uygulamadaki gibi: az önceki ölçü çizgisini kesen çizgiler gelirse birlikte arıza olarak dene
    if (lastBar) {
      const xs = g.strokes.flat().map(q => q.x), ys = g.strokes.flat().map(q => q.y), bys = lastBar.strokes.flat().map(q => q.y);
      const overlapY = Math.min(...ys) < Math.max(...bys) - 0.3 && Math.max(...ys) > Math.min(...bys) + 0.3;
      if (overlapY && Math.min(...xs) < lastBar.x - 0.1 && Math.max(...xs) > lastBar.x + 0.1) {
        const both = lastBar.strokes.concat(g.strokes);
        const r2 = recognizeGroup(both, { notes: [], symbols: [], pd, system: s.system || 'aeu', headerEnd: -10 });
        if (r2.ops.some(o => ['pendingAcc', 'setAcc', 'keysig'].includes(o.op))) { syms.splice(syms.indexOf(lastBar.sym), 1); g.strokes = both; lastBar = null; }
        else {
          const r1 = recognizeGroup(g.strokes, { notes: [], symbols: [], pd, system: s.system || 'aeu', headerEnd: -10 });
          if (!r1.ops.length) { lastBar.strokes = both; continue; }
          lastBar = null;
        }
      } else lastBar = null;
    }
    // sap yönü ve ucu uygulamadaki dizgi gibi (render.js stemDirFor): artikülasyon ve süsleme sapın yönüne bakar
    const notes = syms.filter(x => x.type === 'note').map(n => {
      const ps = n.heads.map(h => parseInt(h.p)), mx = Math.max(...ps), mn = Math.min(...ps);
      const dir = n.beam ? n.stemDir : (mx - 4) > (4 - mn) ? 'down' : (mx - 4) === (4 - mn) ? (mx >= 4 ? 'down' : 'up') : 'up';
      const stem = n.hasStem !== false && n.dur !== 'w';
      const tip = stem ? { x: n.x + (dir === 'up' ? 0.56 : -0.56), y: dir === 'up' ? (8 - mx) / 2 - 3.5 : (8 - mn) / 2 + 3.5 } : null;
      return { ...n, stemDir: dir, tip, artic: n.artic || [], heads: n.heads.map(h => ({ x: n.x, y: (8 - parseInt(h.p)) / 2, p: parseInt(h.p) })) };
    });
    const timesigs = syms.filter(x => x.type === 'timesig').map(x => ({ id: x.id, x: x.x, num: x.num, den: x.den, box: x.box }));
    const r = recognizeGroup(g.strokes, { notes, timesigs, symbols: [], pd, system: s.system || 'aeu', headerEnd: -10, zones: g.minX < 11 && header ? { keyStart: 3.4, keyEnd: 7.5, timeEnd: 11, musicStart: 11 } : undefined });
    for (const o of r.ops) {
      if (o.op === 'pendingAcc' || o.op === 'setAcc' || o.op === 'keysig') syms.accSeen.push(o.acc);
      if (o.op === 'pendingAcc') pending.push({ x: o.x, y: o.y, acc: o.acc });
      if (o.op === 'setAcc') { const x = syms.find(q => q.id === o.id); if (x) { const h = x.heads.find(h => h.p === o.p) || x.heads[0]; h.acc = o.acc; } }
      if (o.op === 'addNotes') applyPending(o.notes, pending);
      if (o.op === 'addNotes') for (const n of o.notes) syms.push({ type: 'note', id: 'n' + syms.length, x: n.x, dur: n.dur, dots: n.dots, heads: n.heads.map(h => ({ p: h.p, acc: h.acc })), beam: null, hasStem: n.hasStem, stemDir: 'up', tip: null });
      if (o.op === 'addNotes' && o.beams.length) { const ids = syms.slice(-o.notes.length); const b = 'b' + syms.length; ids.forEach(n => { n.beam = b; }); }
      if (o.op === 'addSymbol') { const all = g.strokes.flat(), xs = all.map(q => q.x), ys = all.map(q => q.y); const sym = { ...o.symbol, id: 's' + syms.length, box: { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) } }; syms.push(sym); if (sym.type === 'bar' && sym.kind === 'single' && r.ops.length === 1) lastBar = { x: sym.x, strokes: g.strokes, sym };
        if (sym.type === 'rest' && ['8', '16'].includes(sym.dur) && r.ops.length === 1) { const all = g.strokes.flat(), xs = all.map(q => q.x), ys = all.map(q => q.y); lastRest = { sym, strokes: g.strokes, box: { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) } }; } }
      if (o.op === 'modify') { const x = syms.find(q => q.id === o.id); if (x) Object.assign(x, o.changes); }
      if (o.op === 'beam') { const xs = o.ids.map(id => syms.find(q => q.id === id)).filter(Boolean); const b = 'b' + syms.length; xs.forEach(n => { n.beam = b; n.dur = DUR[Math.min(3, (o.levels && o.levels[n.id]) || 1)]; }); }
      // uygulamadaki gibi: satırın tek donanımına eklenir (aynı yerdeki arıza yenisiyle değişir)
      if (o.op === 'keysig') { let k = syms.find(q => q.type === 'keysig'); if (!k) syms.push(k = { type: 'keysig', accs: [] }); k.accs = k.accs.filter(a => a.p !== o.p); k.accs.push({ p: o.p, acc: o.acc }); }
    }
  }
  return syms;
}

// --dump=<regex>: eşleşen biçimlerin her örneği için yeniden deneme sonucunu yaz
const DUMP = (process.argv.find(a => a.startsWith('--dump=')) || '').slice(7);
if (DUMP) {
  const re = new RegExp(DUMP);
  const desc = syms => syms.filter(x => x.type).map(x => x.type === 'note' ? (x.hasStem === false ? 'n' : 'n') + x.dur + (x.dots ? '.' : '') + x.heads.map(h => h.p + (h.acc || '')).join('/') : x.type === 'rest' ? 'r' + x.dur : x.type === 'timesig' ? 't' + x.num + '/' + x.den : x.type === 'keysig' ? 'k' + x.accs.map(a => a.p + a.acc).join(',') : x.type === 'text' ? `text:${x.place === 'above' ? '↑' : '↓'}${x.text}` : x.type + (x.kind ? ':' + x.kind : '')).join(' ');
  raw.forEach((s, i) => {
    if (!re.test(s.label)) return;
    const it = LIB_ITEMS.find(q => q.id === s.label), r = replay(s);
    console.log(`${i} ${s.kind} ${s.label} canlı=${s.ok ? '✓' : '✗'}[${s.got}] yeniden=${it && libMatches(it, r) ? '✓' : '✗'} ${desc(r)}  çizgi=${s.strokes.length}${r.accSeen.length ? `  arıza görüldü: ${r.accSeen.join(',')}` : ''}`);
  });
  process.exit(0);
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
  for (const s of fails) {
    const x = f[s.label] ||= { n: 0, re: 0, acc: 0, got: {} }; x.n++; x.got[s.got] = (x.got[s.got] || 0) + 1;
    if (RECHECK) { const it = LIB_ITEMS.find(i => i.id === s.label); const r = it && replay(s); if (it && libMatches(it, r)) x.re++; if (it && it.acc && r.accSeen.includes(it.acc)) x.acc++; }
  }
  console.log(`
Silinmiş yanlış denemeler: ${fails.length}`);
  for (const [label, x] of Object.entries(f).sort((a, c) => c[1].n - a[1].n)) {
    const it = LIB_ITEMS.find(i => i.id === label);
    console.log(`  ${(it ? it.name : label).slice(0, 34).padEnd(34)} ${x.n}${RECHECK ? `  yeniden doğru: ${x.re}` + (LIB_ITEMS.find(i => i.id === label)?.acc ? `  arıza doğru: ${x.acc}` : '') : ''}  ` + Object.entries(x.got).sort((a, c) => c[1] - a[1]).slice(0, 2).map(([k, v]) => `[${k}]×${v}`).join(' '));
  }
}
