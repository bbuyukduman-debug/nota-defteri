// Seç modunda elle taşınan işaretler: yazı/çatal kayması (dy) ve notaya bağlı işaret kayması (markOff)
// MusicXML'e relative-x/relative-y olarak yazılır ve geri okununca korunur.
import { newDoc, toggleArtic } from '../js/model.js';
import { toMusicXML } from '../js/musicxml.js';
import { importMusicXML } from '../js/importxml.js';

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('KALDI:', m); } };

const doc = newDoc();
doc.symbols.push(
  { id: 'n1', type: 'note', staff: 0, x: 12, dur: 'q', heads: [{ p: 4 }], artic: ['staccato', 'fermata'], orn: 'trill', markOff: { fermata: [-1, -0.5], orn: [0.5, -1], staccato: [0.3, 0.2] } },
  { id: 'n2', type: 'note', staff: 0, x: 16, dur: 'q', heads: [{ p: 2 }] },
  { id: 't1', type: 'text', staff: 0, x: 12, text: 'f', place: 'below', dy: 1.5 },
  { id: 'h1', type: 'hairpin', staff: 0, x: 12, endX: 16, kind: 'cresc', place: 'below', dy: -1 },
  { id: 'w1', type: 'text', staff: 0, x: 16, text: 'Meyan', place: 'above', box: true, dy: -2 },
);
const xml = toMusicXML(doc);
ok(/<fermata type="upright" relative-x="-10" relative-y="5"\/>/.test(xml), 'fermata relative-x/y');
ok(/<trill-mark relative-x="5" relative-y="10"\/>/.test(xml), 'tril relative-x/y');
ok(/<staccato relative-x="3" relative-y="-2"\/>/.test(xml), 'staccato relative-x/y');
ok(/<dynamics relative-y="-15">/.test(xml), 'nüans relative-y');
ok(/<wedge relative-y="10" type="crescendo"/.test(xml), 'çatal relative-y');
ok(/<words relative-y="20"[^>]*>Meyan/.test(xml), 'yazı relative-y');

const back = importMusicXML(xml).doc || importMusicXML(xml);
const syms = back.symbols;
const n = syms.find(s => s.type === 'note' && s.orn);
ok(n && JSON.stringify(n.markOff) === JSON.stringify({ staccato: [0.3, 0.2], fermata: [-1, -0.5], orn: [0.5, -1] }), 'nota işaret kaymaları geri okundu: ' + JSON.stringify(n && n.markOff));
ok(syms.some(s => s.type === 'text' && s.text === 'f' && s.dy === 1.5), 'nüans dy geri okundu');
ok(syms.some(s => s.type === 'hairpin' && s.dy === -1), 'çatal dy geri okundu');
ok(syms.some(s => s.type === 'text' && s.text === 'Meyan' && s.dy === -2), 'yazı dy geri okundu');

// işaret kaldırılınca kayması da silinir
const m = { artic: ['staccato', 'fermata'], markOff: { fermata: [1, 1], orn: [1, 0] } };
toggleArtic(m, 'fermata', false);
ok(JSON.stringify(m.markOff) === JSON.stringify({ orn: [1, 0] }), 'fermata kalkınca kayması silindi');

// dönüş işaretleri (senyö, coda, D.C., Son) yukarı/aşağı taşınır
{
  const d = newDoc();
  d.symbols.push({ id: 'a', type: 'note', staff: 0, x: 8, dur: 'w', heads: [{ p: 4 }] }, { id: 'sg', type: 'nav', staff: 0, x: 8, kind: 'segno', dy: -1.5 },
    { id: 'b1', type: 'bar', staff: 0, x: 12, kind: 'single' }, { id: 'b', type: 'note', staff: 0, x: 14, dur: 'w', heads: [{ p: 4 }] },
    { id: 'ds', type: 'nav', staff: 0, x: 17, kind: 'dc', dy: 1 }, { id: 'b2', type: 'bar', staff: 0, x: 18, kind: 'single' });
  const x2 = toMusicXML(d);
  ok(/<segno relative-y="15"\/>/.test(x2), 'senyö relative-y');
  ok(/<words relative-y="-10">D\.C\.<\/words>/.test(x2), 'D.C. relative-y');
  const bk = (importMusicXML(x2).doc || importMusicXML(x2)).symbols.filter(s => s.type === 'nav');
  ok(bk.some(s => s.kind === 'segno' && s.dy === -1.5) && bk.some(s => s.kind === 'dc' && s.dy === 1), 'dönüş işaretleri dy geri okundu: ' + JSON.stringify(bk));
}

console.log(`taşıma: ${pass} geçti, ${fail} kaldı`);
if (fail) process.exit(1);
