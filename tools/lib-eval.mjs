// Yazım kütüphanesi örnekleriyle ölçüm (Menü > Yazım kütüphanesi > Dışa aktar).
// Kullanım: node tools/lib-eval.mjs yazim-kutuphanesi-*.json (ya da veri-toplama-*.json) [--recheck] [--tpl | --mytpl] [--dump=<regex>]
//   Kayıttaki sonuç: örnek yazılırken uygulamanın canlı tanıması (✓/✗).
//   --recheck: mürekkep güncel tanıyıcıdan, yazılış sırası ve duraklamalarıyla gruplara bölünerek yeniden geçirilir
//   (uygulamadaki dizgi geometrisi yerine el yazısı geometrisi kullanılır: yaklaşık bir yeniden deneme).
import fs from 'node:fs';
import { createPDollar, setProfile } from '../js/recognizer.js';
import { replay as replayInk } from './ink-replay.mjs';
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
// uygulamadaki gibi: donanım/ölçü örneği değilse satır başı alanı yoktur (anahtarın yanındaki arıza notanındır)
function replay(s) {
  const item = LIB_ITEMS.find(i => i.id === s.label);
  return replayInk(s, pd = pdAt(s.t), !item || !!(item.key || item.time));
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
