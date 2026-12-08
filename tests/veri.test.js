// Veri toplama oturumu: katılımcı kodu, örnek sırası, oturum ve dışa aktarılan dosyanın biçimi.
import * as V from '../js/veritoplama.js';
import { LIB_ITEMS } from '../js/writelib.js';

let pass = 0, fail = 0;
const check = (n, g, w) => { if (JSON.stringify(g) === JSON.stringify(w)) pass++; else { fail++; console.log(`✗ ${n}\n   beklenen: ${JSON.stringify(w)}\n   gelen:    ${JSON.stringify(g)}`); } };
// tekrarlanabilir rastgele sayı
const seeded = seed => () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };

check('32 biçim, hepsi yazım kütüphanesinde', [V.GUIDED_IDS.length, V.GUIDED_ITEMS.every(Boolean)], [32, true]);
check('biçimler tekrarsız', new Set(V.GUIDED_IDS).size, V.GUIDED_IDS.length);
check('AEU arızalarının dokuzu da var', V.GUIDED_ITEMS.filter(i => i.cat === 'ariza').length, 9);
for (const seed of [1, 7, 42, 99]) {
  const o = V.guidedOrder(V.GUIDED_IDS, V.GUIDED_REPS, seeded(seed));
  check(`sıra (${seed}): 64 yazım`, o.length, 64);
  check(`sıra (${seed}): her biçim iki kez`, V.GUIDED_IDS.every(id => o.filter(x => x === id).length === 2), true);
  check(`sıra (${seed}): her tur her biçimi bir kez`, new Set(o.slice(0, 32)).size, 32);
  check(`sıra (${seed}): art arda aynısı yok`, o.some((x, i) => i && o[i - 1] === x), false);
}
{
  const codes = Array.from({ length: 50 }, (_, i) => V.newCode(seeded(i + 3)));
  check('kod biçimi K-XXXX (karışan harf yok)', codes.every(c => /^K-[A-HJ-NP-Z2-9]{4}$/.test(c)), true);
}
{
  const s = V.newSession(seeded(5), 1000);
  check('yeni oturum onayla başlar', [s.stage, s.consent, s.guided.i, s.guided.order.length, s.started], ['consent', null, 0, 64, 1000]);
  check('aşamalar', V.STAGES, ['consent', 'size', 'guided', 'copy', 'done']);
  check('dosya adı', V.exportName(s, new Date(2026, 11, 9)), `veri-toplama-${s.code}-20261209.json`);
  s.consent = { version: V.CONSENT_VERSION, at: 2000 }; s.answers = { hand: 'left' }; s.zoom = 20;
  const e = V.buildExport(s, { ua: 'test', screen: { w: 1, h: 2, dpr: 1 }, input: [[1]] });
  check('dosya: tür, kod, onay, cevaplar, boyut', [e.kind, e.code, e.consent.at, e.answers.hand, e.zoom, e.device.ua], ['veri', s.code, 2000, 'left', 20, 'test']);
  check('dosyada kişisel ad alanı yok', Object.keys(e).some(k => /name|ad$|isim|email/i.test(k)), false);
}
check('her sorunun en az iki cevabı', V.QUESTIONS.every(q => q.a.length >= 2), true);
check('onay metni silme hakkını anlatıyor', /silinmesini/.test(V.CONSENT_HTML), true);
check('LIB_ITEMS dokunulmadı', LIB_ITEMS.length > 100, true);

console.log(`\nVeri toplama: ${pass} geçti, ${fail} kaldı`);
if (fail) process.exit(1);
