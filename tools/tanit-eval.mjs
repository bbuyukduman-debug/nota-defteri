// "Kendini tanıt" ile gelen (Drive'daki kendini-tanit-*.json) dosyaların özeti: kişi kişi ve işaret işaret
// ilk seferde doğru tanınma oranı. Kullanım: node tools/tanit-eval.mjs <dosya ya da klasör>... [--recheck]
//   --recheck: ilk denemelerin mürekkebi güncel tanıyıcıdan, duraklamalarıyla gruplara bölünerek yeniden geçirilir
//   (dosyadaki kişisel ölçülerle; öğrenilen şablonlar dosyada yok: yaklaşık, değişiklik ölçmek için).
//   --dump: yanlış tanınan her deneme için canlı ve yeniden deneme sonucu
// Bu dosyalar kişisel veridir: depoya girmez, yalnız bu bilgisayarda değerlendirilir.
import fs from 'node:fs';
import path from 'node:path';
import { CALIB_ITEMS, calibMatches } from '../js/calibrate.js';
import { createPDollar, setProfile } from '../js/recognizer.js';
import { replay as replayInk } from './ink-replay.mjs';
import { zonesFor } from '../js/render.js';
import { newDoc } from '../js/model.js';

const args = process.argv.slice(2).filter(a => !a.startsWith('--'));
const RECHECK = process.argv.includes('--recheck'), DUMP = process.argv.includes('--dump');
const files = args.flatMap(a => fs.statSync(a).isDirectory() ? fs.readdirSync(a).filter(f => f.endsWith('.json')).map(f => path.join(a, f)) : [a]);
if (!files.length) { console.error('Dosya ya da klasör verin (kendini-tanit-*.json)'); process.exit(1); }

const NAME = Object.fromEntries(CALIB_ITEMS.map(i => [i.id, i.name]));
const per = {}; // işaret → { n, ok, re }
const pd = createPDollar([]);
function device(ua = '') {
  const m = ua.match(/;\s*([^;()]*?)\s+Build\//) || ua.match(/\((iPad|iPhone|Macintosh)/) || ua.match(/Android [\d.]+;\s*([^;)]+)/);
  return m ? m[1].trim() : (ua ? ua.slice(0, 40) : '?');
}
// yeniden deneme: mürekkep uygulamadaki gibi yazılış sırası ve duraklamalarıyla gruplara bölünür (tools/ink-replay.mjs)
function recheck(s) {
  const item = CALIB_ITEMS.find(i => i.id === s.label);
  if (!item || !s.strokes || !s.strokes.length) return null;
  try { return calibMatches(item, replayInk(s, pd, ZONES)); } catch { return null; }
}
// uygulamadaki gibi: Kendini tanıt portesi boş yeni eser (satır başında donanım ve ölçü alanı)
const ZONES = zonesFor(newDoc(), 0);
const DN = { w: '1', h: '1/2', q: '1/4', '8': '1/8', '16': '1/16', '32': '1/32' };
const desc = syms => syms.map(x => x.type === 'note' ? DN[x.dur] + (x.dots ? '.' : '') + x.heads.map(h => h.acc ? ' ' + h.acc : '').join('') + (x.beam ? '⌐' : '')
  : x.type === 'rest' ? DN[x.dur] + ' sus' : x.type === 'timesig' ? `${x.num}/${x.den}` : x.type === 'keysig' ? 'donanım ' + x.accs.map(a => a.acc).join(',') : x.type + (x.kind ? ':' + x.kind : '')).join(' ') || '—';
for (const f of files.sort()) {
  const d = JSON.parse(fs.readFileSync(f, 'utf8'));
  if (d.source !== 'kendini-tanit') { console.log(`${f}: Kendini tanıt dosyası değil, atlandı`); continue; }
  const sm = d.summary || {};
  console.log(`${d.code}  ${new Date(d.sent).toLocaleString('tr-TR')}  ${device(d.device && d.device.ua)}  ${d.device && d.device.version || ''}  ` +
    `ilk seferde ${sm.firstOk}/${sm.tried}${d.complete ? '' : ' (yarıda)'}${sm.wrongFirst && sm.wrongFirst.length ? '  ✗ ' + sm.wrongFirst.map(k => NAME[k] || k).join(', ') : ''}`);
  setProfile(d.profile || null);
  if (DUMP) for (const s of d.samples || []) {
    if (s.kind !== 'calib' || s.ok) continue;
    const it = CALIB_ITEMS.find(i => i.id === s.label), r = replayInk(s, pd, ZONES);
    console.log(`  ${s.label.padEnd(12)} canlı: ${String(s.got).padEnd(22)} yeniden: ${calibMatches(it, r) ? '✓' : '✗'} ${desc(r)}  (${s.strokes.length} çizgi)`);
  }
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
