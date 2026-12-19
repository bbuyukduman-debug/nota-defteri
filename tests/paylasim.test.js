// "Kendini tanıt" örneklerini paylaşma: izin, kod, dosya biçimi, kuyruk ve yeniden deneme.
import * as P from '../js/paylasim.js';
let pass = 0, fail = 0;
const check = (n, g, w) => { if (JSON.stringify(g) === JSON.stringify(w)) pass++; else { fail++; console.log(`✗ ${n}\n   beklenen: ${JSON.stringify(w)}\n   gelen:    ${JSON.stringify(g)}`); } };
const mem = () => { const m = {}; return { get: (k, d) => k in m ? JSON.parse(m[k]) : d, set: (k, v) => { m[k] = JSON.stringify(v); return true; }, m }; };

check('kod biçimi', P.CODE_RX.test(P.newShareCode()), true);
{
  const s = mem();
  const a = P.shareState(s.get, s.set);
  check('varsayılan izin yok', P.hasConsent(a), false);
  check('kod kalıcı', P.shareState(s.get, s.set).code, a.code);
  P.setConsent(s.get, s.set, true, 5);
  check('izin verildi', P.hasConsent(s.get(P.SHARE_KEY)), true);
  check('kod değişmez', s.get(P.SHARE_KEY).code, a.code);
  P.enqueue(s.get, s.set, { id: 'x1' });
  P.setConsent(s.get, s.set, false);
  check('izin geri alınınca kuyruk boşalır', s.get(P.QUEUE_KEY, []).length, 0);
}
// dosya: yazı toplama biçimi + özet; kişisel alan yok
const run = { samples: [{ kind: 'calib', label: 'note_w', strokes: [{ pts: [[1, 2]] }], ok: false }], firstOk: { note_w: false, rest_q: true }, total: 19, learned: ['qrest', 'qrest'], complete: true };
const p = P.buildCalibPayload(run, { code: 'T-ABCDEF', ua: 'X', now: 1000, rnd: () => 0.5 });
check('biçim', [p.app, p.kind, p.source, p.code, p.samples.length], ['Nota Defteri', 'samples', 'kendini-tanit', 'T-ABCDEF', 1]);
check('özet', p.summary, { firstOk: 1, tried: 2, total: 19, wrongFirst: ['note_w'], learned: ['qrest'] });
check('kimlik alıcının kalıbına uyar', /^[a-z0-9-]{4,24}$/.test(p.id), true);
check('kişisel alan yok', ['name', 'email', 'doc', 'library'].filter(k => k in p), []);
// kuyruk sınırı
{
  const s = mem();
  for (let i = 0; i < 9; i++) P.enqueue(s.get, s.set, { id: 'q' + i });
  check('kuyruk sınırı', s.get(P.QUEUE_KEY).map(x => x.id), ['q3', 'q4', 'q5', 'q6', 'q7', 'q8']);
}
// gönderim
const ok = { ok: true, json: async () => ({ ok: true }) };
{
  const s = mem(); P.setConsent(s.get, s.set, true);
  P.enqueue(s.get, s.set, { id: 'a' }); P.enqueue(s.get, s.set, { id: 'b' });
  let calls = 0;
  check('adres yoksa gönderilmez', await P.flushQueue(s.get, s.set, async () => { calls++; return ok; }, ''), 0);
  check('adres yoksa çağrı yok', calls, 0);
  let n = 0;
  const flaky = async (u, o) => { n++; check('text/plain gövde', o.headers['Content-Type'].startsWith('text/plain'), true); if (n === 2) throw new Error('çevrimdışı'); return ok; };
  check('ilk hatada durur', await P.flushQueue(s.get, s.set, flaky, 'https://x/exec'), 1);
  check('kalan bekler', s.get(P.QUEUE_KEY).map(x => x.id), ['b']);
  check('sonra gider', await P.flushQueue(s.get, s.set, async () => ok, 'https://x/exec'), 1);
  check('kuyruk boş', s.get(P.QUEUE_KEY), []);
  P.enqueue(s.get, s.set, { id: 'c' });
  check('alıcı ok:false → bekler', await P.flushQueue(s.get, s.set, async () => ({ ok: true, json: async () => ({ ok: false }) }), 'https://x/exec'), 0);
  check('ok:false sonrası kuyrukta kalır', s.get(P.QUEUE_KEY).map(x => x.id), ['c']);
  // günlük sınır: bekler, sonra yeniden denenir
  check('sınır → bekler', await P.flushQueue(s.get, s.set, async () => ({ ok: true, json: async () => ({ ok: false, err: 'sinir' }) }), 'https://x/exec'), 0);
  check('sınır sonrası kuyrukta', s.get(P.QUEUE_KEY).map(x => x.id), ['c']);
  // kalıcı ret: kuyruktan atılır, arkadaki gider
  P.enqueue(s.get, s.set, { id: 'e' });
  let k = 0;
  const reject1 = async () => (k++ === 0 ? { ok: true, json: async () => ({ ok: false, err: 'bicim' }) } : ok);
  check('kalıcı ret atlanır, arkadaki gider', await P.flushQueue(s.get, s.set, reject1, 'https://x/exec'), 1);
  check('kalıcı ret sonrası kuyruk boş', s.get(P.QUEUE_KEY), []);
  // sınırı aşan gönderim hiç gönderilmez, atılır
  P.enqueue(s.get, s.set, { id: 'big', samples: ['x'.repeat(P.MAX_BYTES)] });
  let bigCalls = 0;
  check('çok büyük gönderilmez', await P.flushQueue(s.get, s.set, async () => { bigCalls++; return ok; }, 'https://x/exec'), 0);
  check('çok büyük için çağrı yok', bigCalls, 0);
  check('çok büyük atıldı', s.get(P.QUEUE_KEY), []);
  P.setConsent(s.get, s.set, false); P.enqueue(s.get, s.set, { id: 'd' });
  check('izinsiz gönderilmez', await P.flushQueue(s.get, s.set, async () => ok, 'https://x/exec'), 0);
}
console.log(`\nPaylaşım: ${pass} geçti, ${fail} kaldı`);
if (fail) process.exit(1);
