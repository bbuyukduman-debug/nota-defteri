// Veri toplama oturumu (geçici; ürün hazır olunca kaldırılacak): başka yazarlardan, izinleriyle, tek akışta örnek toplar.
// Akış: 1) onay ve tanışma soruları  2) porte boyutu  3) yönlendirmeli örnekler (yazım kütüphanesinden sabit liste,
// her biri iki kez)  4) örnek notayı (16 ölçü, AEU) kopyalama  5) tek dosya olarak paylaşma.
// Oturum boyunca kişisel şablonlar kapalıdır: "yeni bir kullanıcı ilk gün ne yaşar" ölçülür.
// Bu dosyadaki işlevlerin çoğu saftır (testlerde de çalışır); kalem/porte kısmı app.js'tedir.
import { LIB_ITEMS } from './writelib.js';

export const VERI_FORMAT = 1;
export const VERI_KEY = 'nd.veri';
export const CONSENT_VERSION = 1;

export const CONSENT_HTML = `
<p><b>Nota Defteri</b>, tabletlerde kalemle nota yazmak için geliştirilen bir uygulamadır. Uygulamanın el yazısını tanıması
şimdilik yalnız geliştiricinin yazısına göre ayarlıdır. Başka kişilerin yazısını da tanıyabilmesi için sizden yaklaşık
40 dakikalık bir yazım oturumu rica ediyoruz.</p>
<p><b>Ne kaydedilir:</b> porteye yazdığınız her çizginin biçimi ve zamanı, uygulamanın bunları nasıl tanıdığı, aşağıdaki
dört sorunun cevabı ve tabletinizin modeli. <b>Adınız, sesiniz, görüntünüz ya da başka bir kişisel bilginiz kaydedilmez.</b>
Kayıtta adınız yerine size verilen katılımcı kodu durur.</p>
<p><b>Ne için kullanılır:</b> yalnız uygulamanın el yazısı tanımasını geliştirmek ve ölçmek için. Yazılarınız kimseyle
paylaşılmaz, yayımlanmaz, başka bir amaçla kullanılmaz.</p>
<p><b>Nasıl gönderilir:</b> kayıt bu tablette kalır; oturumun sonunda dosyayı kendiniz gönderirsiniz. Göndermeden önce
vazgeçebilir, dosyayı tabletten silebilirsiniz.</p>
<p><b>Silme hakkı:</b> katılımı istediğiniz an bırakabilirsiniz. Gönderdikten sonra da katılımcı kodunuzu bildirerek
verinizin silinmesini isteyebilirsiniz.</p>`;

export const QUESTIONS = [
  { id: 'hand', q: 'Hangi elinizle yazıyorsunuz?', a: [['right', 'Sağ'], ['left', 'Sol']] },
  { id: 'music', q: 'En çok hangi notayla çalışıyorsunuz?', a: [['tr', 'Türk mûsikîsi (AEU)'], ['west', 'Batı müziği'], ['both', 'İkisi de']] },
  { id: 'pen', q: 'Bugün neyle yazacaksınız?', a: [['own', 'Tabletin kendi kalemi (S Pen, Apple Pencil vb.)'], ['active', 'Başka bir aktif kalem'], ['passive', 'Ucu yuvarlak basit kalem'], ['finger', 'Parmak']] },
  { id: 'years', q: 'Kaç yıldır elle nota yazıyorsunuz?', a: [['0-2', '0–2 yıl'], ['3-10', '3–10 yıl'], ['10+', '10 yıldan fazla']] },
];

// ---------- yönlendirmeli örnekler: yazım kütüphanesinden sabit 32 biçim, her biri iki kez (64 yazım) ----------
export const GUIDED_IDS = [
  // kirişli gruplar
  'g_8_8', 'g_16x4', 'g_8d_16', 'g_16_16', 'g_8_16_16', 'g_16_16_8', 'g_16_8_16', 'g_8t3',
  // tek notalar
  'n_w', 'n_h_up', 'n_q_down', 'n_qd', 'n_8_up', 'n_16_down',
  // suslar
  'r_q', 'r_8', 'r_h',
  // arızalar (notayla): AEU'nun dokuz arızası
  'a_b1', 'a_flat', 'a_b4', 'a_b8', 'a_natural', 'a_d1', 'a_sharp', 'a_d5', 'a_d8',
  // donanım, ölçü, çizgi, bağ, legato
  'k_4b4_5sharp', 'k_4b1_8sharp', 't_9_8', 'b_repEnd', 'o_tie', 'o_slur',
];
export const GUIDED_REPS = 2;
export const GUIDED_ITEMS = GUIDED_IDS.map(id => LIB_ITEMS.find(i => i.id === id));

/** Sıra: her tur bütün biçimleri karışık sırayla bir kez sorar; art arda aynı biçim gelmez */
export function guidedOrder(ids = GUIDED_IDS, reps = GUIDED_REPS, rnd = Math.random) {
  const out = [];
  for (let r = 0; r < reps; r++) {
    const a = ids.slice();
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    if (out.length && a.length > 1 && a[0] === out[out.length - 1]) [a[0], a[1]] = [a[1], a[0]];
    out.push(...a);
  }
  return out;
}

/** Katılımcı kodu: K- ve karışmayan 4 harf/rakam (ör. K-7F3A) */
export function newCode(rnd = Math.random) {
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let s = 'K-';
  for (let i = 0; i < 4; i++) s += A[Math.floor(rnd() * A.length)];
  return s;
}

export function newSession(rnd = Math.random, now = Date.now()) {
  return {
    format: VERI_FORMAT, code: newCode(rnd), started: now, stage: 'consent',
    consent: null, answers: {}, zoom: null,
    guided: { order: guidedOrder(GUIDED_IDS, GUIDED_REPS, rnd), i: 0, samples: [] },
    copy: { line: 0, doc: null, strokes: [], erases: 0, undos: 0, started: null, finished: null },
    log: [], finished: null,
  };
}

export const STAGES = ['consent', 'size', 'guided', 'copy', 'done'];
export const STAGE_NAMES = { consent: 'Onay', size: 'Porte boyutu', guided: 'Örnekler', copy: 'Notayı yazma', done: 'Gönderme' };

export function exportName(sess, date = new Date()) {
  const d = date, stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
  return `veri-toplama-${sess.code}-${stamp}.json`;
}

/** Gönderilecek dosyanın içeriği. env: { ua, screen, settings, input } */
export function buildExport(sess, env = {}) {
  return {
    app: 'Nota Defteri', kind: 'veri', format: VERI_FORMAT, code: sess.code,
    consent: sess.consent, answers: sess.answers, device: { ua: env.ua || null, screen: env.screen || null },
    settings: env.settings || null, zoom: sess.zoom, started: sess.started, finished: sess.finished,
    guided: sess.guided.samples,
    copy: { doc: sess.copy.doc, strokes: sess.copy.strokes, erases: sess.copy.erases, undos: sess.copy.undos,
      started: sess.copy.started, finished: sess.copy.finished },
    log: sess.log, input: env.input || [],
  };
}
