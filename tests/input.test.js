// Kalem girişi: silgi ucu ve yan tuş (S Pen vb.) silgi sayılır; normal kalem ve parmak yazar.
import { penButtonErase, BARREL_HOVER_MS, freshEvents, seenFrom } from '../js/input.js';

let pass = 0, fail = 0;
const check = (n, g, w) => { if (JSON.stringify(g) === JSON.stringify(w)) pass++; else { fail++; console.log(`✗ ${n}\n   beklenen: ${JSON.stringify(w)}\n   gelen:    ${JSON.stringify(g)}`); } };
const ev = (o) => ({ type: 'pointerdown', pointerType: 'pen', button: 0, buttons: 1, ...o });

check('normal kalem yazar', penButtonErase(ev({})), false);
check('yan tuş (buttons 2) siler', penButtonErase(ev({ buttons: 3 })), true);
check('yan tuş (button 2) siler', penButtonErase(ev({ button: 2, buttons: 2 })), true);
check('silgi ucu (buttons 32) siler', penButtonErase(ev({ buttons: 32 })), true);
check('silgi ucu (button 5) siler', penButtonErase(ev({ button: 5 })), true);
check('yazarken yan tuşa basma (move, buttons 3) siler', penButtonErase(ev({ type: 'pointermove', button: -1, buttons: 3 })), true);
check('havada yan tuş görüldü, hemen değdi: siler', penButtonErase(ev({}), 1000, 1000 + BARREL_HOVER_MS - 50), true);
check('havadaki yan tuş eskidi: yazar', penButtonErase(ev({}), 1000, 1000 + BARREL_HOVER_MS + 50), false);
check('havadaki tuş yalnız değmede sayılır', penButtonErase(ev({ type: 'pointermove', buttons: 1 }), 1000, 1010), false);
check('parmak yazar/kaydırır', penButtonErase(ev({ pointerType: 'touch', buttons: 2 })), false);
check('fare sağ tuş siler', penButtonErase(ev({ pointerType: 'mouse', button: 2, buttons: 2 })), true);
check('fare sol tuş yazar', penButtonErase(ev({ pointerType: 'mouse' })), false);

// iPad Safari: getCoalescedEvents önceki olayın noktalarını yeniden gönderir; çizgi ileri geri titremesin
const pt = (i) => ({ clientX: 100 + i * 1.5, clientY: 200 + i * 0.75, timeStamp: 1000 + i * 4 });
const mv = (idx) => { const c = idx.map(pt), last = c[c.length - 1]; return { ...last, getCoalescedEvents: () => c }; };
const run = (batches) => { const seen = {}; return batches.flatMap(b => freshEvents(mv(b), seen)).map(c => c.timeStamp); };
check('Safari: tekrar gelen 4 nokta atlanır', run([[0, 1, 2, 3], [0, 1, 2, 3, 4, 5, 6, 7], [4, 5, 6, 7, 8, 9, 10, 11]]), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map(i => 1000 + i * 4));
check('Chrome: tekrarsız olaylar olduğu gibi', run([[0, 1], [2, 3, 4], [5]]), [0, 1, 2, 3, 4, 5].map(i => 1000 + i * 4));
check('aynı zamanlı ama yeni yerdeki nokta alınır', (() => { const seen = {}; freshEvents({ ...pt(0) }, seen); return freshEvents({ clientX: 300, clientY: 300, timeStamp: 1000 }, seen).length; })(), 1);
check('birleştirilmiş olay yoksa olayın kendisi', freshEvents({ ...pt(2), getCoalescedEvents: () => [] }, {}).length, 1);

check('Safari değme noktasını yeniden gönderirse atlanır', (() => { const seen = seenFrom(pt(0)); return [mv([0, 1, 2]), mv([1, 2, 3, 4])].flatMap(b => freshEvents(b, seen)).map(c => c.timeStamp); })(), [1, 2, 3, 4].map(i => 1000 + i * 4));
console.log(`input: ${pass} geçti, ${fail} kaldı`);
if (fail) process.exit(1);
