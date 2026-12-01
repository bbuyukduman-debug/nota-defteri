// "Kendini tanıt" hesapları: hedef kontrolü, şablon çıkarma güvenlikleri, kişisel ölçüler.
import { CALIB_ITEMS, calibMatches, templatesFromAttempt, computeProfile } from '../js/calibrate.js';
let pass = 0, fail = 0;
const check = (n, g, w) => { if (JSON.stringify(g) === JSON.stringify(w)) pass++; else { fail++; console.log(`✗ ${n}\n   beklenen: ${JSON.stringify(w)}\n   gelen:    ${JSON.stringify(g)}`); } };
const item = id => CALIB_ITEMS.find(i => i.id === id);
const note = (x, dur, extra = {}) => ({ type: 'note', x, dur, heads: [{ p: 3, acc: extra.acc || null }], ...extra });

check('dörtlük eşleşir', calibMatches(item('note_q_up'), [note(10, 'q')]), true);
check('ikilik ≠ dörtlük', calibMatches(item('note_h_up'), [note(10, 'q')]), false);
check('4×16 kirişli', calibMatches(item('r_16x4'), [0, 1, 2, 3].map(i => note(10 + 2 * i, '16', { beam: 'b1' }))), true);
check('4×16 kirişsiz değil', calibMatches(item('r_16x4'), [0, 1, 2, 3].map(i => note(10 + 2 * i, '16'))), false);
check('bakiye + nota', calibMatches(item('acc_b4'), [note(12, 'q', { acc: 'b4' })]), true);
check('ölçü 10/8', calibMatches(item('ts_10_8'), [{ type: 'timesig', x: 8, num: 10, den: 8 }]), true);

// şablon güvenliği: sus adımında nota yazılmışsa öğrenilmez; düzgün sus öğrenilir
const zig = [{ pts: [[10.1, 0.6], [10.7, 1.3], [10.15, 1.9], [10.75, 2.6], [10.2, 2.9], [10.5, 3.5]] }];
check('sus öğrenilir', templatesFromAttempt(item('rest_q'), zig, []).map(t => t.name), ['qrest']);
check('nota çizilmiş sus öğrenilmez', templatesFromAttempt(item('rest_q'), zig, [note(10, 'q')]).length, 0);
const accSt = [{ pts: [[8, 0.5], [8, 3.2], [8.5, 2.8], [8, 3.2]] }, { pts: [[10, 2.8], [10.5, 3.1], [10, 3.3]] }, { pts: [[10.6, 3], [10.6, 0]] }];
check('arıza, notanın solundaki çizgilerden', templatesFromAttempt(item('acc_b4'), accSt, [note(10.3, 'q')]).map(t => [t.name, t.strokes.length]), [['b4', 1]]);
check('notasız arıza öğrenilmez', templatesFromAttempt(item('acc_b4'), accSt, []).length, 0);
const ts = [{ pts: [[7, 0.2], [7.6, 0.2], [7.1, 1.8]] }, { pts: [[7, 2.3], [7.5, 2.2], [7.6, 3.0], [7, 3.8]] }];
check('ölçü alanı dışındaki rakam öğrenilmez', templatesFromAttempt(item('ts_7_8'), ts, [], { timeEnd: 5 }).length, 0);
check('ölçü alanındaki rakamlar', templatesFromAttempt(item('ts_7_8'), ts, [], { timeEnd: 9 }).map(t => t.name), ['n7', 'n8']);

// kişisel ölçüler: bekleme birden çok kısalmaz, en çok 1500
const r = (id, strokes) => ({ item: item(id), strokes, ok: true });
const two = (gap) => [{ t0: 0, t1: 300, pts: [[10, 3], [10.3, 3.2], [10, 3.4], [9.7, 3.2], [10, 3]] }, { t0: 300 + gap, t1: 600 + gap, pts: [[10.35, 3], [10.35, 0.8]] }];
check('uzun duraklama → uzun bekleme', computeProfile([r('note_q_up', two(900))], 600).delay, 1150);
check('kısa duraklama → en çok 100 ms kısalır', computeProfile([r('note_q_up', two(10))], 600).delay, 500);
check('ölçü yoksa bekleme aynı', computeProfile([], 700).delay, 700);

console.log(`\nKendini tanıt: ${pass} geçti, ${fail} kaldı`);
process.exit(fail ? 1 : 0);
