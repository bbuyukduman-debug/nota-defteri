// Veri toplama dosyalarının yazar yazar değerlendirmesi (Menü > Veri toplama ile katılımcılardan gelen dosyalar).
// Kullanım: node tools/veri-eval.mjs veri-toplama-*.json [--diffs]
//   Örnekler: yazılırken uygulamanın canlı tanıması (ilk seferde doğru mu), biçim başlığına göre.
//   Notayı yazma: katılımcının bitirdiği belge örnek notayla karşılaştırılır (nota ve sus: süre, nokta, perde, arıza, üçleme).
//   --diffs: notadaki her farkı ölçü numarasıyla yazar.
// Güncel tanıyıcıyla yeniden deneme: örnekler için  node tools/lib-eval.mjs <dosya> --recheck
//                                    notadaki tanımalar için  node tools/reclog-eval.mjs <dosya> --recheck
// Bu dosyalar kişisel veridir: depoya girmez (.gitignore), yalnız bu bilgisayarda değerlendirilir.
import fs from 'node:fs';
import { CATEGORIES } from '../js/writelib.js';
import { QUESTIONS, PIECE, parsePiece, pieceDoc, tokensOf, compareTokens } from '../js/veritoplama.js';

const files = process.argv.slice(2).filter(a => !a.startsWith('--'));
const DIFFS = process.argv.includes('--diffs');
if (!files.length) { console.error('Dosyaları verin (veri-toplama-*.json)'); process.exit(1); }

const CAT = Object.fromEntries(CATEGORIES);
const ans = (id, v) => { const q = QUESTIONS.find(q => q.id === id); const a = q && q.a.find(([k]) => k === v); return a ? a[1] : (v || '?'); };
const pct = (a, b) => b ? `%${Math.round(100 * a / b)}` : '—';
const dk = ms => ms > 0 ? `${Math.round(ms / 60000)} dk` : '—';
function device(ua = '') {
  const m = ua.match(/;\s*([^;()]*?)\s+Build\//) || ua.match(/\((iPad|iPhone|Macintosh)/) || ua.match(/Android [\d.]+;\s*([^;)]+)/);
  return m ? m[1].trim() : (ua ? ua.slice(0, 40) : '?');
}
// doğru cevabın her belirtecinin ölçü numarası
const REF = tokensOf(pieceDoc().symbols);
const measureOf = [];
PIECE.forEach((m, i) => { const n = tokensOf(parsePiece([m])).length; for (let k = 0; k < n; k++) measureOf.push(i + 1); });

const total = { cat: {}, item: {}, copyOk: 0, copyN: 0, guidedOk: 0, guidedN: 0 };
for (const f of files) {
  const d = JSON.parse(fs.readFileSync(f, 'utf8'));
  if (d.kind !== 'veri') { console.log(`${f}: veri toplama dosyası değil, atlandı`); continue; }
  const a = d.answers || {};
  console.log(`\n${d.code}  ·  ${ans('hand', a.hand)} el · ${ans('music', a.music)} · ${ans('pen', a.pen)} · ${ans('years', a.years)} · ${device(d.device && d.device.ua)} · porte ${d.zoom}${d.device && d.device.version ? ' · ' + d.device.version : ''}`);
  // örnekler
  const g = d.guided || [];
  const ok = g.filter(s => s.ok).length;
  total.guidedOk += ok; total.guidedN += g.length;
  const span = g.length > 1 ? g[g.length - 1].t - g[0].t : 0;
  console.log(`  Örnekler: ilk seferde doğru ${ok}/${g.length} (${pct(ok, g.length)}) · ${dk(span)} · temizlenen deneme ${g.reduce((x, s) => x + (s.cleared || []).length, 0)}`);
  const byCat = {};
  for (const s of g) {
    const c = byCat[s.cat] ||= { ok: 0, n: 0 }; c.n++; if (s.ok) c.ok++;
    const tc = total.cat[s.cat] ||= { ok: 0, n: 0 }; tc.n++; if (s.ok) tc.ok++;
    const ti = total.item[s.label] ||= { ok: 0, n: 0, got: {} }; ti.n++; if (s.ok) ti.ok++; else ti.got[s.got] = (ti.got[s.got] || 0) + 1;
  }
  console.log('    ' + Object.entries(byCat).map(([k, c]) => `${CAT[k] || k} ${c.ok}/${c.n}`).join(' · '));
  const bad = g.filter(s => !s.ok);
  if (bad.length) console.log('    yanlışlar: ' + bad.map(s => `${s.label} → ${s.got}`).join('; '));
  // notayı yazma
  const c = d.copy || {};
  if (c.doc) {
    const got = tokensOf(c.doc.symbols || []), r = compareTokens(REF, got);
    total.copyOk += r.ok; total.copyN += r.total;
    console.log(`  Notayı yazma: ${r.ok}/${r.total} doğru (${pct(r.ok, r.total)}) · ${r.sub} yanlış, ${r.del} eksik, ${r.ins} fazla · ${c.undos || 0} geri alma, ${c.erases || 0} silgi · ${dk((c.finished || 0) - (c.started || 0))}${c.finished ? '' : ' · BİTİRİLMEMİŞ'}`);
    const recs = (d.log || []).filter(e => e.vs === 'copy' && e.kind === 'rec').length, undos = (d.log || []).filter(e => e.vs === 'copy' && e.kind === 'undo').length;
    console.log(`    ${recs} tanıma, ${undos} tanıması geri alındı (${pct(undos, recs)})`);
    if (DIFFS) for (const x of r.diffs) console.log(`    ölçü ${measureOf[Math.min(x.at, measureOf.length - 1)] || '?'}: ${x.want || '(fazla)'} → ${x.got || '(eksik)'}`);
  } else console.log('  Notayı yazma: yok');
}
if (files.length > 1) {
  console.log(`\nTOPLAM (${files.length} dosya)`);
  console.log(`  Örnekler ilk seferde doğru: ${total.guidedOk}/${total.guidedN} (${pct(total.guidedOk, total.guidedN)}) · nota: ${total.copyOk}/${total.copyN} (${pct(total.copyOk, total.copyN)})`);
  console.log('  ' + Object.entries(total.cat).map(([k, c]) => `${CAT[k] || k} ${pct(c.ok, c.n)}`).join(' · '));
  const hard = Object.entries(total.item).filter(([, x]) => x.ok < x.n).sort((p, q) => p[1].ok / p[1].n - q[1].ok / q[1].n).slice(0, 12);
  if (hard.length) console.log('  En zor biçimler:\n' + hard.map(([k, x]) => `    ${k} ${x.ok}/${x.n}  ← ${Object.entries(x.got).map(([gg, n]) => `${gg}×${n}`).join(', ')}`).join('\n'));
}
