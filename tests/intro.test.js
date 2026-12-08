// İlk açılış tanıtımı: üç adım, her birinin başlığı, metni ve geçerli bir çizimi var.
import { INTRO_STEPS, INTRO_KEY } from '../js/intro.js';
let pass = 0, fail = 0;
const check = (n, g, w) => { if (JSON.stringify(g) === JSON.stringify(w)) pass++; else { fail++; console.log(`✗ ${n}\n   beklenen: ${JSON.stringify(w)}\n   gelen:    ${JSON.stringify(g)}`); } };
check('üç adım', INTRO_STEPS.map(s => s.title), ['Kalemle yazın', 'Seçip düzeltin', 'Çalıp dinleyin']);
check('anahtar', INTRO_KEY, 'nd.seenIntro');
for (const s of INTRO_STEPS) {
  check(`${s.title}: metin`, s.text.length > 60 && s.text.length < 320, true);
  check(`${s.title}: svg`, /^<svg viewBox="0 0 240 100" aria-hidden="true">[\s\S]+<\/svg>$/.test(s.art), true);
  const open = (s.art.match(/<(path|rect|circle|ellipse)\b/g) || []).length, selfClose = (s.art.match(/\/>/g) || []).length;
  check(`${s.title}: etiketler kapalı`, open, selfClose);
  check(`${s.title}: g dengeli`, (s.art.match(/<g\b/g) || []).length, (s.art.match(/<\/g>/g) || []).length);
  check(`${s.title}: sabit renk yok`, /#[0-9a-f]{3,6}\b/i.test(s.art), false);
}
check('AEU anılıyor', INTRO_STEPS[0].text.includes('AEU'), true);
console.log(`Tanıtım: ${pass} geçti, ${fail} kaldı`);
if (fail) process.exit(1);
