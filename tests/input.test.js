// Kalem girişi: silgi ucu ve yan tuş (S Pen vb.) silgi sayılır; normal kalem ve parmak yazar.
import { penButtonErase, BARREL_HOVER_MS } from '../js/input.js';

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

console.log(`input: ${pass} geçti, ${fail} kaldı`);
if (fail) process.exit(1);
