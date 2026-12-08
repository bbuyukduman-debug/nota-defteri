// Arayüz simgeleri: her simge geçerli, tek biçimli SVG üretir.
import { icon, ICON_NAMES } from '../js/icons.js';
let pass = 0, fail = 0;
const check = (n, g, w) => { if (JSON.stringify(g) === JSON.stringify(w)) pass++; else { fail++; console.log(`✗ ${n}\n   beklenen: ${JSON.stringify(w)}\n   gelen:    ${JSON.stringify(g)}`); } };
const NEED = ['defter', 'pen', 'eraser', 'select', 'text', 'grace', 'teach', 'undo', 'redo', 'play', 'stop', 'dots', 'lock', 'unlock', 'sun', 'moon', 'maximize', 'minimize', 'trash', 'close'];
check('araç çubuğunun simgeleri var', NEED.filter(n => !ICON_NAMES.includes(n)), []);
for (const n of ICON_NAMES) {
  const s = icon(n);
  check(`${n}: svg`, /^<svg class="ico" viewBox="0 0 24 24"[^>]*aria-hidden="true">.+<\/svg>$/.test(s), true);
  check(`${n}: etiketler kapalı`, (s.match(/<(path|rect|circle|ellipse)\b/g) || []).length === (s.match(/\/>/g) || []).length, true);
  check(`${n}: renk yazıdan`, /fill="none" stroke="currentColor"/.test(s), true);
}
check('bilinmeyen simge boş', icon('yok'), '');
check('ek sınıf', icon('pen', 'big').startsWith('<svg class="ico big"'), true);
console.log(`\nSimgeler: ${pass} geçti, ${fail} kaldı`);
if (fail) process.exit(1);
