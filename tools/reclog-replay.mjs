// Tanıma kaydını (tanima-kaydi-*.json) güncel tanıyıcıdan sırayla yeniden geçirir: her tanımanın mürekkebi,
// önceki tanımaların (geri alınanlar çıkarılarak) el yazısı geometrisindeki notalarıyla bağlam kurularak tanınır.
// Kullanım: node tools/reclog-replay.mjs tanima-kaydi-*.json [--since=<ms>] [--diff] [--only=i,j,...]
//   --tpl=<yazim-kutuphanesi-*.json>: kişisel şablonlar
//   --profile=<kendini-tanit-*.json>: kişisel ayar (sap/dolu baş eşikleri)
//   --diff: yalnız kayıttakinden farklı sonuçları yazar
import fs from 'node:fs';
import { recognizeGroup, createPDollar, applyPending, setProfile } from '../js/recognizer.js';

const file = process.argv[2];
const arg = k => (process.argv.find(a => a.startsWith(`--${k}=`)) || '').slice(k.length + 3);
const data = JSON.parse(fs.readFileSync(file, 'utf8'));
const log = data.log || data;
const since = +arg('since') || 0;
const only = arg('only') ? new Set(arg('only').split(',').map(Number)) : null;
const DIFF = process.argv.includes('--diff');
// --tpl=<yazim-kutuphanesi-*.json>: o dosyadaki kişisel şablonlarla (uygulamadaki gibi; kayıtta yalnız sayıları var)
const tplFile = arg('tpl');
// --profile=<dosya>: kişisel ayar (Kendini tanıt / yazım kütüphanesi dosyasındaki profile; uygulamadaki gibi sap/dolu baş eşikleri)
const profFile = arg('profile');
if (profFile) setProfile(JSON.parse(fs.readFileSync(profFile, 'utf8')).profile || null);
const pd = createPDollar(tplFile ? JSON.parse(fs.readFileSync(tplFile, 'utf8')).templates || [] : []);
const DUR = ['q', '8', '16', '32'];
const opStr = o => o.op + (o.acc ? ':' + o.acc : '') + (o.notes ? ':' + o.notes.map(n => n.dur + n.heads.map(h => h.p + (h.acc || '')).join('+')).join(' ') : '') + (o.symbol ? ':' + o.symbol.type : '');

export function replayLog(log, { since = 0, onRec } = {}) {
  const syms = [], pending = [];
  let n = 0;
  for (let i = 0; i < log.length; i++) {
    const e = log[i];
    if (e.t < since) continue;
    // yeni eser: satır başına donanım/ölçü yazılınca önceki notalar başka eserindir
    if (e.kind === 'undo' && e.to) { // değiştiren tanımanın geri alınması (v130+ kayıt): sembol eski hâline döner
      const x = syms.find(q => q.id === e.id);
      if (x) Object.assign(x, e.to, { heads: e.to.heads ? e.to.heads.map(h => ({ p: parseInt(h), acc: h.split(':')[1] })) : x.heads });
      continue;
    }
    if (e.kind === 'undo') { for (let k = syms.length - 1; k >= 0; k--) if (syms[k].rid === e.rid) syms.splice(k, 1); continue; }
    if (e.kind === 'fix') {
      const x = syms.find(q => q.rid === e.rid && q.lid === e.id);
      if (x && e.action === 'erase') syms.splice(syms.indexOf(x), 1);
      continue;
    }
    if (e.kind !== 'rec') continue;
    const ink = typeof e.ink === 'string' ? JSON.parse(e.ink) : e.ink;
    const strokes = ink.map(s => s.map(([x, y]) => ({ x, y })));
    const st = syms.filter(x => x.staff === e.staff);
    const notes = st.filter(x => x.type === 'note').map(nn => {
      const ps = nn.heads.map(h => parseInt(h.p)), mx = Math.max(...ps), mn = Math.min(...ps);
      const dir = nn.stemDir || ((mx - 4) > (4 - mn) ? 'down' : 'up');
      const stem = nn.hasStem !== false && nn.dur !== 'w';
      const tip = stem ? { x: nn.x + (dir === 'up' ? 0.56 : -0.56), y: dir === 'up' ? (8 - mx) / 2 - 3.5 : (8 - mn) / 2 + 3.5 } : null;
      return { id: nn.id, x: nn.x, dur: nn.dur, dots: nn.dots, beam: nn.beam, hasStem: stem, stemDir: dir, tip, artic: [], heads: nn.heads.map(h => ({ x: nn.x, y: (8 - parseInt(h.p)) / 2, p: parseInt(h.p), acc: h.acc })) };
    });
    const ctx = {
      notes, pd, system: e.system || 'aeu',
      symbols: st.filter(x => x.box).map(x => ({ id: x.id, box: x.box })),
      headerEnd: 10.8,
      zones: e.header ? { keyStart: 3.4, keyEnd: 7.4, timeStart: 7.4, timeEnd: 10.8, musicStart: 10.8 } : undefined,
      timesigs: [], keysigs: [],
      bars: st.filter(x => x.type === 'bar').map(x => x.x),
      barsInfo: st.filter(x => x.type === 'bar').map(x => ({ id: x.id, x: x.x, kind: x.kind })),
      voltas: st.filter(x => x.type === 'volta').map(x => ({ id: x.id, x: x.x, endX: x.endX, n: x.n })),
      accMarks: [],
    };
    let r;
    try { r = recognizeGroup(strokes, ctx); } catch (err) { r = { ops: [], label: 'HATA ' + err.message }; }
    const all = strokes.flat(), xs = all.map(q => q.x), ys = all.map(q => q.y);
    const box = { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) };
    // kayıttaki sonucu (kullanıcının gördüğü) simülasyona uygula ki sonraki bağlam gerçeğe yakın olsun
    const lids = (e.targets || []).filter(t => !t.was).map(t => t.id);
    let li = 0;
    for (const o of r.ops) {
      if (o.op === 'pendingAcc') pending.push({ x: o.x, y: o.y, acc: o.acc });
    }
    if (onRec) onRec(i, e, r, ctx, strokes);
    n++;
    // bağlam için kayıttaki sonuç: yeni notalar mürekkep x'lerinden (aynı sayıdaysa), yoksa yeni tanımadan
    const newNotes = (e.targets || []).filter(t => !t.was && t.now && t.now.type === 'note');
    const ao = r.ops.find(o => o.op === 'addNotes');
    const xsN = ao && ao.notes.length === newNotes.length ? ao.notes.map(nn => nn.x) : null;
    newNotes.forEach((t, k) => {
      const x = xsN ? xsN[k] : box.minX + (box.maxX - box.minX) * (k + 0.5) / newNotes.length;
      syms.push({ type: 'note', rid: e.rid, lid: t.id, id: t.id, staff: e.staff, x, dur: t.now.dur, dots: t.now.dots, beam: t.now.beam ? e.rid : null,
        heads: t.now.heads.map(h => ({ p: parseInt(h), acc: h.split(':')[1] })), box: { minX: x - 0.6, maxX: x + 0.6, minY: box.minY, maxY: box.maxY } });
    });
    for (const t of (e.targets || [])) {
      if (!t.was && t.now && t.now.type !== 'note') syms.push({ ...t.now, rid: e.rid, lid: t.id, id: t.id, staff: e.staff, x: box.minX, endX: box.maxX, box });
      if (t.was && t.now) { const x = syms.find(q => q.id === t.id); if (x) Object.assign(x, t.now, { heads: t.now.heads ? t.now.heads.map(h => ({ p: parseInt(h), acc: h.split(':')[1] })) : x.heads }); }
    }
  }
  return n;
}

if (process.argv[1] && process.argv[1].endsWith('reclog-replay.mjs')) {
  let same = 0, diff = 0;
  replayLog(log, { since, onRec(i, e, r) {
    const now = r.ops.map(opStr), was = e.ops || [];
    const eq = JSON.stringify(now) === JSON.stringify(was);
    if (eq) same++; else diff++;
    if (only && !only.has(i)) return;
    if (DIFF && eq) return;
    const det = r.ops.map(o => (o.n ? `n=${o.n}` : '') + (o.p != null ? ` p=${o.p}` : '') + (o.symbol && o.symbol.n ? ` n=${o.symbol.n}` : '')).filter(Boolean).join(' ');
    console.log(`${String(i).padStart(4)} ${eq ? '=' : '≠'} kayıt: ${e.label} ${JSON.stringify(was)}${eq ? `  (${r.label}${det ? ' ' + det : ''})` : `\n       şimdi: ${r.label} ${JSON.stringify(now)} ${det}`}`);
  } });
  console.log(`\naynı: ${same}  farklı: ${diff}`);
}
