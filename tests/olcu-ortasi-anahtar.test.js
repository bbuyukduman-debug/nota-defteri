// Ölçü ortasında anahtar değişikliği (notanın önüne), sesler korunur
import { newDoc, pitchesForNote } from '../js/model.js';
import { toggleClefBeforeNote, clefBeforeNote } from '../js/edit.js';
let id = 100; const nid = () => 's' + id++;
let fails = 0; const ok = (c, m) => { if (!c) { fails++; console.log('FAIL', m); } };
const d = newDoc();
d.symbols.push({ id: 'n1', type: 'note', staff: 0, x: 20, dur: 'q', heads: [{ p: 0 }] }, { id: 'n2', type: 'note', staff: 0, x: 22, dur: 'q', heads: [{ p: 2 }] }, { id: 'n3', type: 'note', staff: 0, x: 24, dur: 'q', heads: [{ p: 4 }] });
const n2 = d.symbols.find(s => s.id === 'n2'), n3 = d.symbols.find(s => s.id === 'n3'), n1 = d.symbols.find(s => s.id === 'n1');
const before = [n1, n2, n3].map(n => JSON.stringify(pitchesForNote(d, n.id).map(p => p.d + (p.oct || 0) * 7)));
const c = toggleClefBeforeNote(d, n2, nid);
ok(c && c.clef === 'bass' && c.x < n2.x && c.x > n1.x, 'anahtar notanın önünde');
ok(n3.x > 24, 'sağdakiler kaydı'); ok(n1.x === 20, 'soldaki yerinde');
ok(clefBeforeNote(d, n2) === c, 'bulunur');
const after = [n1, n2, n3].map(n => JSON.stringify(pitchesForNote(d, n.id).map(p => p.d + (p.oct || 0) * 7)));
ok(before[0] === after[0] && before[1] === after[1] && before[2] === after[2], 'sesler korundu');
ok(toggleClefBeforeNote(d, n2, nid) === null && !d.symbols.some(s => s.type === 'clef' && s.x > 5), 'kaldırma');
if (fails) process.exit(1); console.log('olcu-ortasi-anahtar tamam');
