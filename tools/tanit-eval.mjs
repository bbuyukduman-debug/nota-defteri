// "Kendini tanıt" ile gelen (Drive'daki kendini-tanit-*.json) dosyaların özeti: kişi kişi ve işaret işaret
// ilk seferde doğru tanınma oranı. Kullanım: node tools/tanit-eval.mjs <dosya ya da klasör>... [--recheck]
//   --recheck: son denemelerin mürekkebi güncel tanıyıcıdan tek grup olarak yeniden geçirilir (yaklaşık; değişiklik ölçmek için).
// Bu dosyalar kişisel veridir: depoya girmez, yalnız bu bilgisayarda değerlendirilir.
import fs from 'node:fs';
import path from 'node:path';
import { CALIB_ITEMS, calibMatches } from '../js/calibrate.js';
import { recognizeGroup, createPDollar, applyPending } from '../js/recognizer.js';

const args = process.argv.slice(2).filter(a => !a.startsWith('--'));
const RECHECK = process.argv.includes('--recheck');
const files = args.flatMap(a => fs.statSync(a).isDirectory() ? fs.readdirSync(a).filter(f => f.endsWith('.json')).map(f => path.join(a, f)) : [a]);
if (!files.length) { console.error('Dosya ya da klasör verin (kendini-tanit-*.json)'); process.exit(1); }

const NAME = Object.fromEntries(CALIB_ITEMS.map(i => [i.id, i.name]));
const per = {}; // işaret → { n, ok, re }
const pd = createPDollar([]);
function device(ua = '') {
  const m = ua.match(/;\s*([^;()]*?)\s+Build\//) || ua.match(/\((iPad|iPhone|Macintosh)/) || ua.match(/Android [\d.]+;\s*([^;)]+)/);
  return m ? m[1].trim() : (ua ? ua.slice(0, 40) : '?');
}
// yaklaşık yeniden deneme: bütün mürekkep tek grup (Kendini tanıt adımları çoğunlukla tek işaret)
function recheck(s) {
  const item = CALIB_ITEMS.find(i => i.id === s.label);
  if (!item || !s.strokes || !s.strokes.length) return null;
  try {
    const r = recognizeGroup(s.strokes, { notes: [], symbols: [], pd, system: s.system || 'aeu', headerEnd: -10 });
    const syms = [], pending = [];
    for (const o of r.ops || []) {
      if (o.op === 'pendingAcc') pending.push({ x: o.x, y: o.y, acc: o.acc });
      if (o.op === 'addNotes') {
        applyPending(o.notes, pending);
        const b = o.beams && o.beams.length ? 'b1' : null;
        for (const n of o.notes) syms.push({ type: 'note', x: n.x, dur: n.dur, dots: n.dots, heads: n.heads.map(h => ({ p: h.p, acc: h.acc })), beam: b });
      }
      if (o.op === 'addSymbol') syms.push({ ...o.symbol });
    }
    return calibMatches(item, syms);
  } catch { return null; }
}
for (const f of files.sort()) {
  const d = JSON.parse(fs.readFileSync(f, 'utf8'));
  if (d.source !== 'kendini-tanit') { console.log(`${f}: Kendini tanıt dosyası değil, atlandı`); continue; }
  const sm = d.summary || {};
  console.log(`${d.code}  ${new Date(d.sent).toLocaleString('tr-TR')}  ${device(d.device && d.device.ua)}  ${d.device && d.device.version || ''}  ` +
    `ilk seferde ${sm.firstOk}/${sm.tried}${d.complete ? '' : ' (yarıda)'}${sm.wrongFirst && sm.wrongFirst.length ? '  ✗ ' + sm.wrongFirst.map(k => NAME[k] || k).join(', ') : ''}`);
  const first = {};
  for (const s of d.samples || []) {
    if (s.kind !== 'calib' || s.label in first) continue;
    first[s.label] = s;
    const e = per[s.label] = per[s.label] || { n: 0, ok: 0, re: 0 };
    e.n++; if (s.ok) e.ok++;
    if (RECHECK && recheck(s)) e.re++;
  }
}
console.log('\nİşaret işaret, ilk seferde doğru:');
for (const it of CALIB_ITEMS) {
  const e = per[it.id]; if (!e) continue;
  console.log(`  ${it.name.padEnd(34)} ${e.ok}/${e.n}${RECHECK ? `  → güncel: ${e.re}/${e.n}` : ''}`);
}
