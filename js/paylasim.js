// "Kendini tanıt" örneklerini, kullanıcı açıkça izin verirse, geliştiriciye anonim olarak gönderme.
// Alıcı: geliştiricinin Google Apps Script web uygulaması (tools/veri-alici.gs); her gönderim Drive'da bir JSON dosyası olur.
// Giden: kalem çizgileri, tanınan sonuç, cihaz türü (tarayıcı kimliği, ekran), uygulama sürümü, rastgele katılımcı kodu.
// Ad, e-posta, eserler, konum vb. hiçbir kişisel bilgi gitmez. Çevrimdışıysa kuyrukta bekler, sonra yeniden denenir.
// Bu dosyadaki işlevler saftır (testlerde de çalışır); arayüz app.js'tedir.

// Apps Script web uygulamasının /exec adresi (boşsa hiçbir şey gönderilmez; kuyrukta bekler)
export const SHARE_URL = 'https://script.google.com/macros/s/AKfycby8457Qfn7WMjbjadf36VauLRt8-kl_D4CgFxi6qtmcMJ61v7VXCiNL9Y3YIa8lg7fp7Q/exec';
export const SHARE_KEY = 'nd.share';          // { ok, v, t, code }
export const QUEUE_KEY = 'nd.shareQueue';     // gönderilmeyi bekleyen dosyalar
export const SHARE_CONSENT_VERSION = 1;
export const QUEUE_MAX = 6;
export const MAX_BYTES = 1500 * 1024;          // alıcının (tools/veri-alici.gs EN_BUYUK) bir gönderim sınırı
export const PERMANENT_ERRS = ['boyut', 'bicim', 'kod']; // bu hatalarla dönen gönderim kuyruktan atılır                   // cihazda en çok bu kadar bekleyen gönderim (eskiler düşer)

export const SHARE_LABEL = 'Örneklerimi, yazı tanımayı geliştirmek için geliştiriciyle anonim olarak paylaş';
export const SHARE_DETAILS_HTML = `
<p><b>Ne gönderilir:</b> bu adımlarda porteye yazdığınız çizgilerin biçimi ve zamanı, uygulamanın bunları nasıl tanıdığı,
cihaz türünüz (tarayıcı bilgisi, ekran boyu), uygulama sürümü ve size rastgele verilen bir kod.
<b>Adınız, e-postanız, eserleriniz ya da başka bir kişisel bilginiz gönderilmez.</b></p>
<p><b>Ne için:</b> yalnız uygulamanın el yazısı tanımasını geliştirmek ve ölçmek için; başka bir amaçla kullanılmaz, kimseye satılmaz.
Uygulamanın kaynak kodu herkese açıktır: tanımanın sınanması için örneklerinizden <b>adsız, kodsuz çizgi kesitleri</b> bu açık
test dosyalarında yer alabilir; bu kesitlerden kim olduğunuz anlaşılmaz.</p>
<p><b>Vazgeçmek:</b> kutuyu boş bırakırsanız hiçbir şey gönderilmez, uygulama aynen çalışır. İzni istediğiniz an buradan geri
alabilirsiniz; gönderilmiş örneklerin silinmesini katılımcı kodunuzu bildirerek isteyebilirsiniz.</p>`;

/** Rastgele katılımcı kodu: T- ve karışmayan 6 harf/rakam (ör. T-7F3AQ2) */
export function newShareCode(rnd = Math.random) {
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let s = 'T-';
  for (let i = 0; i < 6; i++) s += A[Math.floor(rnd() * A.length)];
  return s;
}
export const CODE_RX = /^T-[A-Z2-9]{6}$/;

/** İzin durumu; kod ilk istendiğinde bir kez üretilir ve kalır */
export function shareState(get, set, rnd = Math.random) {
  let s = get(SHARE_KEY, null);
  if (!s || typeof s !== 'object') s = { ok: false, v: 0, t: 0, code: null };
  if (!s.code || !CODE_RX.test(s.code)) { s = { ...s, code: newShareCode(rnd) }; set(SHARE_KEY, s); }
  return s;
}
export function setConsent(get, set, ok, now = Date.now(), rnd = Math.random) {
  const s = shareState(get, set, rnd);
  const next = { ...s, ok: !!ok, v: SHARE_CONSENT_VERSION, t: now };
  set(SHARE_KEY, next);
  if (!ok) set(QUEUE_KEY, []); // izin geri alındıysa bekleyenler de gitmez
  return next;
}
export const hasConsent = s => !!(s && s.ok && s.v >= SHARE_CONSENT_VERSION);

/**
 * Gönderilecek dosya. Yazı toplama dışa aktarımıyla aynı biçim (kind 'samples', örnekler kind 'calib'),
 * böylece aynı araçlar okur; üstüne kod, cihaz ve oturum özeti eklenir.
 * run: { samples, firstOk: {id: bool}, total, learned: [ad], profile, complete }
 * env: { code, ua, screen, version, now, rnd }
 */
export function buildCalibPayload(run, env = {}) {
  const now = env.now || Date.now(), rnd = env.rnd || Math.random;
  const id = now.toString(36) + '-' + Math.floor(rnd() * 36 ** 4).toString(36).padStart(4, '0');
  const firstOk = run.firstOk || {};
  return {
    app: 'Nota Defteri', kind: 'samples', version: 1, source: 'kendini-tanit', format: 1,
    id, code: env.code, sent: now, complete: !!run.complete,
    device: { ua: env.ua || null, screen: env.screen || null, version: env.version || null },
    summary: { firstOk: Object.values(firstOk).filter(Boolean).length, tried: Object.keys(firstOk).length, total: run.total || 0,
      wrongFirst: Object.keys(firstOk).filter(k => firstOk[k] === false), learned: [...new Set(run.learned || [])] },
    profile: run.profile || null,
    samples: run.samples || [],
  };
}

/** Kuyruğa ekle (en yeni QUEUE_MAX kalır) */
export function enqueue(get, set, payload) {
  const q = (get(QUEUE_KEY, []) || []).filter(p => p && p.id !== payload.id);
  q.push(payload);
  while (q.length > QUEUE_MAX) q.shift();
  return set(QUEUE_KEY, q);
}

/**
 * Bekleyenleri sırayla gönder. Başarılı olanlar kuyruktan çıkar; ilk hatada durur (sonra yeniden denenir).
 * fetchFn: fetch benzeri. Gövde text/plain: Apps Script ön-uçuş (OPTIONS) isteğini karşılamaz.
 * Dönüş: gönderilen sayısı.
 */
export async function flushQueue(get, set, fetchFn, url = SHARE_URL) {
  if (!url || !fetchFn) return 0;
  const st = get(SHARE_KEY, null);
  if (!hasConsent(st)) return 0;
  let sent = 0;
  for (;;) {
    const q = get(QUEUE_KEY, []) || [];
    if (!q.length) break;
    const p = q[0];
    const body = JSON.stringify(p);
    let ok = false, drop = body.length > MAX_BYTES; // alıcının sınırını aşan hiç gitmez: kuyruğu tıkamasın
    if (!drop) {
      try {
        const res = await fetchFn(url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body });
        if (res && res.ok) {
          const j = await res.json().catch(() => null);
          ok = !!(j && j.ok);
          // alıcı biçimi kalıcı olarak reddettiyse yeniden denemek boşuna; günlük sınır/dolu ise sonra yeniden denenir
          if (j && !j.ok && PERMANENT_ERRS.includes(j.err)) drop = true;
        }
      } catch { ok = false; }
    }
    if (!ok && !drop) break;
    set(QUEUE_KEY, (get(QUEUE_KEY, []) || []).filter(x => x && x.id !== p.id));
    if (ok) sent++;
  }
  return sent;
}
