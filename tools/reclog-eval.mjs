// Tanıma kaydının (Menü > Tanıma kaydı) çözümlemesi: gerçek kullanımda ne tanındı, kullanıcı neyi düzeltti.
// Kullanım: node tools/reclog-eval.mjs tanima-kaydi-*.json [--recheck]
//   --recheck: düzeltilen tanımaların mürekkebini güncel tanıyıcıdan yeniden geçirir (düzeldi mi?)
import fs from 'node:fs';
import { recognizeGroup, createPDollar } from '../js/recognizer.js';

const file = process.argv[2];
if (!file) { console.error('Kayıt dosyasını verin (tanima-kaydi-*.json)'); process.exit(1); }
const data = JSON.parse(fs.readFileSync(file, 'utf8'));
const log = data.log || data;

// kısa yazım: "note q 3:b4+5", "rest 8", "bar single", "timesig 9/8"
const short = d => !d ? '—' : [d.type, d.dur ? d.dur + (d.dots ? '.'.repeat(d.dots) : '') : '', d.heads ? d.heads.join('+') : '',
  d.kind || '', d.type === 'timesig' ? `${d.num}/${d.den}` : '', d.graces ? `çarpma×${d.graces}` : '', d.orn || '', d.beam ? 'kirişli' : ''].filter(Boolean).join(' ');
/** İki tanım arasındaki farkın türü: süre, perde, arıza, tür, nokta… */
function diffKind(a, b) {
  if (!a || !b) return 'silindi';
  if (a.type !== b.type) return `tür ${a.type}→${b.type}`;
  const out = [];
  if (a.dur !== b.dur) out.push(`süre ${a.dur}→${b.dur}`);
  if ((a.dots || 0) !== (b.dots || 0)) out.push('nokta');
  const pa = (a.heads || []).map(h => h.split(':')[0]).join('+'), pb = (b.heads || []).map(h => h.split(':')[0]).join('+');
  if (pa !== pb) out.push('perde');
  const aa = (a.heads || []).map(h => h.split(':')[1] || '-').join('+'), ab = (b.heads || []).map(h => h.split(':')[1] || '-').join('+');
  if (aa !== ab) out.push(`arıza ${aa}→${ab}`);
  if (a.kind !== b.kind) out.push(`çizgi ${a.kind}→${b.kind}`);
  if (a.type === 'timesig' && (a.num !== b.num || a.den !== b.den)) out.push(`ölçü ${a.num}/${a.den}→${b.num}/${b.den}`);
  if (!!a.beam !== !!b.beam) out.push('kiriş');
  if ((a.graces || 0) !== (b.graces || 0)) out.push('çarpma');
  if (a.orn !== b.orn) out.push('süsleme');
  if (!!a.tie !== !!b.tie) out.push('bağ');
  return out.join(', ') || 'değişiklik yok';
}

const recs = log.filter(e => e.kind === 'rec');
const byRid = new Map(recs.map(r => [r.rid, { rec: r, fixes: [] }]));
for (const e of log) if ((e.kind === 'fix' || e.kind === 'undo') && byRid.has(e.rid)) byRid.get(e.rid).fixes.push(e);

let untouched = 0, edited = 0, rejected = 0, unrecognized = 0, legacy = 0;
const kinds = {}, pairs = {};
for (const { rec, fixes } of byRid.values()) {
  if (!rec.rid) { legacy++; continue; }
  if (!rec.ops || !rec.ops.length) { unrecognized++; continue; }
  if (!fixes.length) { untouched++; continue; }
  const gone = fixes.some(f => f.kind === 'undo' || f.action === 'erase' || f.action === 'delete' || f.action === 'toGrace');
  if (gone) rejected++; else edited++;
  for (const f of fixes) {
    const k = f.kind === 'undo' ? 'geri alındı' : f.action === 'toGrace' ? 'çarpmaya çevrildi' : diffKind(f.from, f.to);
    kinds[k] = (kinds[k] || 0) + 1;
    const p = `${short(f.from)}  →  ${f.kind === 'undo' ? '(geri alındı)' : short(f.to)}`;
    pairs[p] = (pairs[p] || 0) + 1;
  }
}
const n = untouched + edited + rejected + unrecognized;
const pct = x => n ? (100 * x / n).toFixed(1) + '%' : '-';
console.log(`Tanıma: ${n}  (eski biçim kayıt: ${legacy})`);
console.log(`  dokunulmadı (doğru sayılır): ${untouched}  ${pct(untouched)}`);
console.log(`  düzeltildi:                  ${edited}  ${pct(edited)}`);
console.log(`  silindi / geri alındı:       ${rejected}  ${pct(rejected)}`);
console.log(`  tanınamadı:                  ${unrecognized}  ${pct(unrecognized)}`);
console.log('\nDüzeltme türleri:');
for (const [k, v] of Object.entries(kinds).sort((a, b) => b[1] - a[1])) console.log(`  ${String(v).padStart(4)}  ${k}`);
console.log('\nEn sık düzeltmeler (tanınan → düzeltilmiş):');
for (const [k, v] of Object.entries(pairs).sort((a, b) => b[1] - a[1]).slice(0, 25)) console.log(`  ${String(v).padStart(4)}  ${k}`);

// güncel tanıyıcıyla yeniden dene: tek sembollü, düzeltilmiş tanımalar
if (process.argv.includes('--recheck')) {
  const pd = createPDollar();
  let tried = 0, nowOk = 0;
  for (const { rec, fixes } of byRid.values()) {
    const edits = fixes.filter(f => f.kind === 'fix' && f.action === 'edit');
    if (!edits.length || !rec.targets || rec.targets.length !== 1 || rec.header) continue;
    const want = edits[edits.length - 1].to;
    const strokes = rec.ink.map(st => st.map(([x, y]) => ({ x, y })));
    const r = recognizeGroup(strokes, { notes: [], symbols: [], pd, system: rec.system || 'aeu', headerEnd: -10 });
    const o = r.ops[0];
    let got = null;
    if (o && o.op === 'addNotes' && o.notes.length === 1) got = { type: 'note', dur: o.notes[0].dur };
    else if (o && o.op === 'addSymbol') got = { type: o.symbol.type, dur: o.symbol.dur };
    tried++;
    if (got && got.type === want.type && (!want.dur || got.dur === want.dur)) nowOk++;
  }
  console.log(`\nYeniden deneme (tek sembol, bağlamsız; yalnız tür ve süre): ${nowOk}/${tried} artık doğru`);
}
