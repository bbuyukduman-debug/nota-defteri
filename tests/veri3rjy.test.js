// Veri toplama K-3RJY (Android tablet, 11.12) ve K-FV6E: gerçek mürekkeple tanıma sorunları. Mürekkep
// tests/data/veri-3rjy-20261211.json'da (kayıttaki sıra numarasıyla). İri, tek hamlede zikzaklı dörtlük sus
// büyük mücenneb bemolü / bakiye diyezi sanılıyordu (6 kez üst üste); sağa yatık çekilmiş yukarı saplı ikilik birlik oluyordu.
import fs from 'node:fs';
import { recognizeGroup, createPDollar } from '../js/recognizer.js';

let pass = 0, fail = 0;
const check = (n, g, w) => { if (JSON.stringify(g) === JSON.stringify(w)) pass++; else { fail++; console.log(`✗ ${n}\n   beklenen: ${JSON.stringify(w)}\n   gelen:    ${JSON.stringify(g)}`); } };
const fx = JSON.parse(fs.readFileSync(new URL('./data/veri-3rjy-20261211.json', import.meta.url), 'utf8'));
const pd = createPDollar();
const rec = i => recognizeGroup(fx[i].ink.map(s => s.map(([x, y]) => ({ x, y }))), { notes: [], symbols: [], timesigs: [], pd, system: 'aeu', headerEnd: -10 });
const ops = r => r.ops.map(o => o.op === 'addSymbol' ? o.symbol.type + ':' + (o.symbol.dur || '') : o.op === 'addNotes' ? o.notes.map(n => n.dur + n.heads.map(h => h.p).join('+')).join(' ') : o.op + (o.acc ? ':' + o.acc : ''));

for (const i of ['152', '159', '162', '163', 'fv43']) check(`iri dörtlük sus arıza değil (${i})`, ops(rec(i)), ['rest:q']);
check('yatık saplı ikilik (148)', ops(rec('148')), ['h3']);
check('ikilik (151)', ops(rec('151')), ['h3']);
// dokunulmaması gerekenler: aynı kişinin doğru tanınan dörtlük, sekizlik sus, sekizlik notası
check('dörtlük (145)', ops(rec('145')), ['q4']);
check('sekizlik sus (146)', ops(rec('146')), ['rest:8']);
check('sekizlik (147)', ops(rec('147')), ['83']);

console.log(`veri K-3RJY: ${pass} geçti, ${fail} kaldı`);
if (fail) process.exit(1);
