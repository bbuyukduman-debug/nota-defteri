// Ayrı yazılmış notaları kirişle birleştirme (kullanıcı bildirimi 13.12: ayrı yazılıp tanınmış 16'lıklarda kiriş
// birleştirme çalışmıyordu — tek çizgi onları 8'liğe çeviriyordu; 8'liklerde yanyana çiftlere çekilen kirişler en
// fazla iki notayı birleştiriyor, yeni çift önceki çifti koparıyordu).
import { newDoc } from '../js/model.js';
import { layoutStaff } from '../js/render.js';
import { recognizeGroup, createPDollar } from '../js/recognizer.js';
import { applyBeam } from '../js/edit.js';
import { replayGroups } from '../js/barink.js';
import { awaitingStems } from '../js/recognizer.js';
import fs from 'node:fs';

const pd = createPDollar();
let pass = 0, fail = 0;
function check(name, got, want) {
  if (got === want) pass++; else { fail++; console.log(`✗ ${name}: ${got} (beklenen ${want})`); }
}
const line = (x1, y1, x2, y2, n = 20) => Array.from({ length: n + 1 }, (_, i) => ({ x: x1 + (x2 - x1) * i / n, y: y1 + (y2 - y1) * i / n }));
// app.js contextFor ile aynı nota bilgisi
function ctxOf(doc) {
  const notes = [];
  for (const [id, g] of layoutStaff(doc, 0).geoms) if (g.type === 'note') notes.push({
    id, x: g.sym.x, dur: g.sym.dur, dots: g.sym.dots, beam: g.beamed ? g.sym.beam : null,
    heads: g.heads.map(h => ({ x: h.x, y: h.y, p: h.p })), hasStem: g.hasStem, stemDir: g.dir,
    tip: g.hasStem ? { x: g.stemX, y: g.tip } : null, artic: [],
  });
  return { notes, symbols: [], pd, headerEnd: -10, system: 'aeu' };
}
const mk = (ps, durs) => {
  const doc = newDoc();
  doc.symbols = ps.map((p, i) => ({ id: 'n' + i, type: 'note', staff: 0, x: 8 + i * 2.5, dur: Array.isArray(durs) ? durs[i] : durs, heads: [{ p }] }));
  return doc;
};
const show = doc => {
  const names = new Map(); // kiriş kimliklerini sırayla a, b, … diye adlandır
  return doc.symbols.map(s => s.dur + (s.beam ? '[' + (names.has(s.beam) ? names.get(s.beam) : (names.set(s.beam, 'abcdefgh'[names.size]), names.get(s.beam))) + ']' : '')).join(' ');
};
// kiriş, notaların üstünden çekilir (sapı aşağı olan notada yukarı sap ucunun yerine)
const upTip = n => (n.stemDir === 'up' ? n.tip : { x: n.heads[0].x + 0.5, y: n.heads[0].y - 3.5 });
function draw(doc, i, j, nLines = 1, off = 0) {
  const c = ctxOf(doc);
  const a = upTip(c.notes.find(n => n.id === 'n' + i)), b = upTip(c.notes.find(n => n.id === 'n' + j));
  const strokes = Array.from({ length: nLines }, (_, k) => line(a.x, a.y + 0.6 * (k + off), b.x, b.y + 0.6 * (k + off)));
  const op = recognizeGroup(strokes, c).ops[0];
  if (!op || op.op !== 'beam') return false;
  applyBeam(doc, op.ids, op.levels, () => 'b' + doc.nextId++);
  return true;
}
function pairwise(ps, durs, nLines = 1) {
  const doc = mk(ps, durs);
  for (let i = 0; i + 1 < ps.length; i++) draw(doc, i, i + 1, nLines);
  return show(doc);
}

check('8\'likler çift çift → tek grup', pairwise([0, 1, 2, 3], '8'), '8[a] 8[a] 8[a] 8[a]');
check('sekiz 8\'lik çift çift (sap yönü değişen)', pairwise([0, 1, 2, 3, 4, 5, 6, 7], '8'), '8[a] 8[a] 8[a] 8[a] 8[a] 8[a] 8[a] 8[a]');
check('16\'lıklar tek çizgiyle çift çift', pairwise([0, 1, 2, 3], '16'), '16[a] 16[a] 16[a] 16[a]');
check('16\'lıklar iki çizgiyle çift çift', pairwise([0, 1, 2, 3], '16', 2), '16[a] 16[a] 16[a] 16[a]');
check('16\'lıklar, saplar karışık', pairwise([4, 2, 4, 2], '16'), '16[a] 16[a] 16[a] 16[a]');
check('8 + 16 + 16 tek çizgi', pairwise([1, 2, 3], ['8', '16', '16']), '8[a] 16[a] 16[a]');
{
  const d = mk([0, 1, 2, 3], '16');
  draw(d, 0, 3);
  check('16\'lıklara tek uzun çizgi', show(d), '16[a] 16[a] 16[a] 16[a]');
  draw(d, 0, 3, 1, 1);
  check('ardından ikinci kiriş ayrı çekilir: 32\'lik olmaz', show(d), '16[a] 16[a] 16[a] 16[a]');
}
{
  const d = mk([0, 1, 2, 3], '8');
  draw(d, 0, 3); draw(d, 0, 3, 1, 1);
  check('8\'liklere iki ayrı kiriş → 16\'lık', show(d), '16[a] 16[a] 16[a] 16[a]');
}
{
  const d = mk([0, 1, 2, 3], 'q');
  draw(d, 0, 3);
  check('dörtlüklere kiriş → 8\'lik', show(d), '8[a] 8[a] 8[a] 8[a]');
}
{
  const d = mk([0, 1, 2, 3, 4, 5], '8');
  draw(d, 0, 1); draw(d, 2, 3); draw(d, 1, 2);
  check('iki grup aradaki çizgiyle birleşir', show(d), '8[a] 8[a] 8[a] 8[a] 8 8');
}

// kullanıcı kaydı 13.12 (Samsung, tire başlar, saplar aşağı, kiriş altta), "Ölçü bitince" tanıma
{
  const kayit = JSON.parse(fs.readFileSync(new URL('./data/kayit-20261213-kiris.json', import.meta.url), 'utf8'));
  const S = i => kayit[i].map(s => s.map(([x, y]) => ({ x, y })));
  const ctx = { notes: [], symbols: [], pd, headerEnd: 10.8, system: 'aeu', timesigs: [], keysigs: [], bars: [], barsInfo: [], voltas: [], accMarks: [] };
  const sum = r => r.ops.map(o => o.notes ? o.notes.map(n => n.dur + (n.dots ? '.' : '') + ':' + n.heads.map(h => h.p).join('+')).join(' ') +
    ' | ' + o.beams.map(b => b.length).join(',') : o.op).join(' / ');
  // üç ayrı kirişli 8'lik çifti + dörtlük: üç ayrı kiriş grubu (16'lık değil)
  check('yan yana üç kirişli çift', sum(recognizeGroup(S(1671), ctx)), '8:5 8:6 8:7 8:8 8:5 8:4 q:3 | 2,2,2');
  // ileri geri çekilmiş tire baş; üstündeki minik kalem izleri nokta/baş sayılmaz
  check('ileri geri tire baş, minik izler', sum(recognizeGroup(S(1678), ctx)), '8:5 8:6 q:7 q:8 | 2');
  // önce dört tire baş (iki öbek arası > 2,5 aralık), sonra geri dönüp saplar ve ilk çiftin kirişi
  let t = 0;
  const strokes = [1660, 1661, 1662, 1663, 1664].flatMap(i => kayit[i].map(s => ({ pts: s.map(([x, y]) => ({ x, y })), t0: (t += 300), t1: t + 200, staff: 0 })));
  const groups = replayGroups(strokes, { delay: 700, awaiting: awaitingStems });
  check('başlar önce, saplar sonra: iki öbek', groups.length, 2);
  check('ilk öbek: kirişli iki 8\'lik', sum(recognizeGroup(groups[0].map(k => strokes[k].pts), ctx)), '8:6 8:5 | 2');
}

console.log(`kiriş: ${pass} geçti, ${fail} kaldı`);
if (fail) process.exit(1);
