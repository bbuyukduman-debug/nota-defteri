// Veri toplama oturumu: katılımcı kodu, örnek sırası, oturum ve dışa aktarılan dosyanın biçimi.
import * as V from '../js/veritoplama.js';
import { LIB_ITEMS } from '../js/writelib.js';
import { checkMeasures } from '../js/measures.js';
import { renderSheet } from '../js/render.js';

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

// örnek nota
{
  const d = V.pieceDoc();
  check('16 ölçü, hepsi tam', checkMeasures(d).map(m => m.status), Array(16).fill('ok'));
  check('donanım: si bakiye bemolü, do bakiye diyezi', d.symbols.find(s => s.type === 'keysig').accs, [{ p: 4, acc: 'b4' }, { p: 5, acc: 'sharp' }]);
  const ts = d.symbols.find(s => s.type === 'timesig');
  check('ölçü 4/4', [ts.num, ts.den], [4, 4]);
  const notes = d.symbols.filter(s => s.type === 'note');
  check('arızalar: bakiye diyezi, natürel, koma bemolü', [...new Set(notes.flatMap(n => n.heads.map(h => h.acc)).filter(Boolean))].sort(), ['b1', 'natural', 'sharp']);
  check('üçleme, bağ, legato, noktalı, ek çizgi, porte altı', [notes.filter(n => n.tuplet).length, notes.filter(n => n.tie).length, d.symbols.filter(s => s.type === 'slur').length,
    notes.some(n => n.dots), notes.some(n => n.heads[0].p >= 10), notes.some(n => n.heads[0].p < 0)], [3, 1, 1, true, true, true]);
  check('suslar: dörtlük ve sekizlik', [...new Set(d.symbols.filter(s => s.type === 'rest').map(s => s.dur))].sort(), ['8', 'q']);
  check('çizgiler: 8. ölçüde tekrar, sonda bitiş', d.symbols.filter(s => s.type === 'bar').map(s => s.kind).filter(k => k !== 'single'), ['repEnd', 'final']);
  check('kirişler en az iki notalı', d.symbols.filter(s => s.beam).every(n => d.symbols.filter(q => q.beam === n.beam).length >= 2), true);
  const L = V.pieceLines();
  check('4 satır; donanım her satırda, ölçü yalnız ilkinde', [L.length, L.every(l => l.symbols.some(s => s.type === 'keysig')), L.map(l => l.symbols.some(s => s.type === 'timesig'))], [4, true, [true, false, false, false]]);
  check('satırlar 4 ölçü', L.map(l => l.symbols.filter(s => s.type === 'bar').length), [4, 4, 4, 4]);
  check('satır çizimi: openEnd son çizgiyi kalınlaştırmaz', renderSheet(L[0], 130, { openEnd: true }).svg !== renderSheet(L[0], 130, {}).svg, true);
  // karşılaştırma
  const ref = V.tokensOf(d.symbols);
  check('belirteç sayısı = nota + sus', ref.length, d.symbols.filter(s => s.type === 'note' || s.type === 'rest').length);
  check('kendisiyle: hepsi doğru', V.compareTokens(ref, ref).ok, ref.length);
  const got = ref.slice(); got[3] = 'q:6'; got.splice(10, 1); got.splice(20, 0, '8:2');
  const c = V.compareTokens(ref, got);
  check('bir yanlış, bir eksik, bir fazla', [c.sub, c.del, c.ins, c.ok], [1, 1, 1, ref.length - 2]);
  check('yanlışın yeri ve içeriği', c.diffs.find(x => x.want && x.got), { at: 3, want: ref[3], got: 'q:6' });
  check('x sırasıyla okunur', V.tokensOf([{ type: 'note', x: 5, dur: 'q', heads: [{ p: 3 }] }, { type: 'rest', x: 2, dur: '8' }]), ['r:8', 'q:3']);
}

console.log(`\nVeri toplama: ${pass} geçti, ${fail} kaldı`);
if (fail) process.exit(1);
