// Veri toplama oturumu (geçici; ürün hazır olunca kaldırılacak): başka yazarlardan, izinleriyle, tek akışta örnek toplar.
// Akış: 1) onay ve tanışma soruları  2) porte boyutu  3) yönlendirmeli örnekler (yazım kütüphanesinden sabit liste,
// her biri iki kez)  4) örnek notayı (16 ölçü, AEU) kopyalama  5) tek dosya olarak paylaşma.
// Oturum boyunca kişisel şablonlar kapalıdır: "yeni bir kullanıcı ilk gün ne yaşar" ölçülür.
// Bu dosyadaki işlevlerin çoğu saftır (testlerde de çalışır); kalem/porte kısmı app.js'tedir.
import { LIB_ITEMS } from './writelib.js';
import { newDoc } from './model.js';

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
<p><b>Ne için kullanılır:</b> yalnız uygulamanın el yazısı tanımasını geliştirmek ve ölçmek için. Yazılarınız başka bir amaçla
kullanılmaz ve kimseye satılmaz. Uygulamanın kaynak kodu herkese açıktır: tanımanın sınanması için yazılarınızdan
<b>adsız, kodsuz çizgi kesitleri</b> bu açık test dosyalarında yer alabilir. Bu kesitlerden kim olduğunuz anlaşılmaz.</p>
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
    consent: sess.consent, answers: sess.answers, device: { ua: env.ua || null, screen: env.screen || null, version: env.version || null },
    settings: env.settings || null, zoom: sess.zoom, started: sess.started, finished: sess.finished,
    guided: sess.guided.samples,
    copy: { piece: PIECE_ID, doc: sess.copy.doc, strokes: sess.copy.strokes, erases: sess.copy.erases, undos: sess.copy.undos,
      started: sess.copy.started, finished: sess.copy.finished },
    log: sess.log, input: env.input || [],
  };
}

// ---------- örnek nota: Hicaz, 4/4, 16 ölçü (bu uygulama için yazılmış özgün ezgi) ----------
// Yazım: [ ] kiriş, < > üçleme; nota SÜRE[.]:PERDE[arıza][~ bağ][( legato başı | ) legato sonu]; sus rSÜRE.
// Perde: porte konumu (0 = alt çizgi mi … 4 = 3. çizgi si … 8 = üst çizgi fa); arıza: # bakiye diyezi, n natürel, b1 koma bemolü.
// Donanım: si bakiye bemolü, do bakiye diyezi. 8. ölçünün sonunda tekrar (:|), sonda bitiş çizgisi.
export const PIECE_ID = 'hicaz-1';
export const PIECE_TITLE = 'Hicaz alıştırma (4/4)';
export const PIECE_KEY = [{ p: 4, acc: 'b4' }, { p: 5, acc: 'sharp' }];
export const PIECE_TIME = [4, 4];
export const PIECE = [
  '[8:3 8:4] [8:5 8:6] q:7 [16:6 16:7 16:6 16:5]',
  '[8.:4 16:3] [8:4 8:5] h:6~',
  '[8:6 8:7] [16:8 16:7 16:6 16:5] q:4 r8 8:3',
  'h:3 rq [8:4 8:5]',
  '[<8:6 8:7 8:8#>] [8:7 8:6] q:5 [16:4 16:5 16:4 16:3]',
  'q:9 [16:10 16:9 16:8# 16:9] [8.:8n 16:7] q:6',
  '[16:5 16:6 16:5 16:4] q:3 [8:4 8:5] [8:6 8:4]',
  'h.:3 rq',
  'q.:6 8:7 [8:8# 8:9] q:10',
  '[16:9 16:10 16:9 16:8] [8:7 16:6 16:7] q:8 q:7',
  '[8.:6( 16:5] [8:4 8:3)] h:4',
  '[16:5 16:4 16:3 16:2] q:3 rq [8:6 8:7]',
  'q:8 [8:7 8:6] [16:5n 16:6 16:5 16:4b1] [8:5 8:6]',
  '[8.:7 16:6] [8:5 8:4] h:3',
  '[8:4 8:3] [16:2 16:1 16:0 16:-1] q:0 [16:1 16:2 16:3 16:4]',
  'w:3',
];
const ACC_CODE = { '#': 'sharp', n: 'natural', b1: 'b1' };
const BEATS = { w: 4, h: 2, q: 1, '8': 0.5, '16': 0.25, '32': 0.125 };

/** Ölçü dizisini sembollere çevirir (x: sıra; asıl aralık respace ile verilir) */
export function parsePiece(measures = PIECE) {
  const syms = [];
  let id = 1, x = 12, beam = null, tup = null, slurFrom = null, beamN = 0, tupN = 0;
  const nid = () => 'v' + (id++);
  syms.push({ id: nid(), type: 'keysig', staff: 0, x: 3.8, accs: PIECE_KEY.map(a => ({ ...a })) });
  syms.push({ id: nid(), type: 'timesig', staff: 0, x: 9, num: PIECE_TIME[0], den: PIECE_TIME[1] });
  measures.forEach((m, mi) => {
    let beats = 0;
    for (let tok of m.trim().split(/\s+/)) {
      if (tok.startsWith('[')) { beam = 'vb' + (++beamN); tok = tok.slice(1); }
      if (tok.startsWith('<')) { tup = 'vt' + (++tupN); tok = tok.slice(1); }
      let endBeam = false, endTup = false;
      if (tok.endsWith(']')) { endBeam = true; tok = tok.slice(0, -1); }
      if (tok.endsWith('>')) { endTup = true; tok = tok.slice(0, -1); }
      let s;
      if (tok.startsWith('r')) {
        const dots = tok.endsWith('.') ? 1 : 0, dur = tok.slice(1).replace('.', '');
        s = { id: nid(), type: 'rest', staff: 0, x, dur, dots };
        beats += BEATS[dur] * (dots ? 1.5 : 1);
      } else {
        const mm = tok.match(/^(w|h|q|8|16|32)(\.?):(-?\d+)(#|n|b1)?(~)?([()])?$/);
        if (!mm) throw new Error('örnek nota: anlaşılmayan ' + tok);
        const [, dur, dot, p, acc, tie, sl] = mm;
        s = { id: nid(), type: 'note', staff: 0, x, dur, dots: dot ? 1 : 0, heads: [{ p: +p, acc: acc ? ACC_CODE[acc] : null }] };
        if (beam) s.beam = beam;
        if (tup) s.tuplet = tup;
        if (tie) s.tie = true;
        if (sl === '(') slurFrom = s.id;
        if (sl === ')' && slurFrom) { syms.push({ id: nid(), type: 'slur', staff: 0, x: syms.find(q => q.id === slurFrom).x, from: slurFrom, to: s.id }); slurFrom = null; }
        beats += BEATS[dur] * (dot ? 1.5 : 1) * (tup ? 2 / 3 : 1);
      }
      syms.push(s); x += 2.5;
      if (endBeam) beam = null;
      if (endTup) tup = null;
    }
    if (Math.abs(beats - 4) > 1e-6) throw new Error(`örnek nota: ${mi + 1}. ölçü ${beats} vuruş`);
    const kind = mi === 7 ? 'repEnd' : mi === measures.length - 1 ? 'final' : 'single';
    syms.push({ id: nid(), type: 'bar', staff: 0, x: x - 0.6, kind }); x += 1;
  });
  return syms;
}

/** Örnek notanın tamamı (tek porte): doğru cevap */
export function pieceDoc() {
  const d = newDoc('scroll');
  d.title = PIECE_TITLE; d.system = 'aeu';
  d.symbols = parsePiece();
  d.nextId = d.symbols.length + 1;
  return d;
}
/** Ekranda gösterilecek satırlar: her biri `per` ölçü; donanım her satırda, ölçü yalnız ilkinde */
export function pieceLines(per = 4) {
  const out = [];
  for (let i = 0; i < PIECE.length; i += per) {
    const syms = parsePiece(PIECE.slice(i, i + per));
    const d = newDoc('scroll'); d.system = 'aeu'; d.print = true;
    // ara satırlar: tekrar/bitiş çizgisi asıl yerinde kalsın
    const bars = syms.filter(s => s.type === 'bar');
    bars.forEach((b, k) => { const mi = i + k; b.kind = mi === 7 ? 'repEnd' : mi === PIECE.length - 1 ? 'final' : 'single'; });
    d.symbols = i === 0 ? syms : syms.filter(s => s.type !== 'timesig');
    d.nextId = 999;
    out.push(d);
  }
  return out;
}

// ---------- değerlendirme: yazılanı doğru cevapla karşılaştır ----------
/** Nota/sus dizisi: x sırasıyla kısa belirteçler (ör. "8.:6", "16:8:sharp", "r:q") */
export function tokensOf(symbols) {
  return symbols.filter(s => s.type === 'note' || s.type === 'rest').slice().sort((a, b) => a.x - b.x)
    .map(s => s.type === 'rest' ? `r:${s.dur}${s.dots ? '.' : ''}` : `${s.dur}${s.dots ? '.' : ''}:${s.heads.map(h => h.p + (h.acc ? ':' + h.acc : '')).join('+')}${s.tuplet ? ':3' : ''}`);
}
/** Düzenleme uzaklığı ile hizalama: doğru, yanlış (yerine başka), eksik, fazla */
export function compareTokens(ref, got) {
  const n = ref.length, m = got.length;
  const D = Array.from({ length: n + 1 }, (_, i) => Array.from({ length: m + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)));
  for (let i = 1; i <= n; i++) for (let j = 1; j <= m; j++)
    D[i][j] = Math.min(D[i - 1][j] + 1, D[i][j - 1] + 1, D[i - 1][j - 1] + (ref[i - 1] === got[j - 1] ? 0 : 1));
  let i = n, j = m, ok = 0, sub = 0, del = 0, ins = 0;
  const diffs = [];
  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && D[i][j] === D[i - 1][j - 1] + (ref[i - 1] === got[j - 1] ? 0 : 1)) {
      if (ref[i - 1] === got[j - 1]) ok++; else { sub++; diffs.push({ at: i - 1, want: ref[i - 1], got: got[j - 1] }); }
      i--; j--;
    } else if (i > 0 && D[i][j] === D[i - 1][j] + 1) { del++; diffs.push({ at: i - 1, want: ref[i - 1], got: null }); i--; }
    else { ins++; diffs.push({ at: i, want: null, got: got[j - 1] }); j--; }
  }
  return { total: n, ok, sub, del, ins, diffs: diffs.reverse() };
}
