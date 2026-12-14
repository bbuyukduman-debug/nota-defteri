// Yazı toplama: kullanıcının kendi el yazısından etiketli örnekler.
// Her işaret gerçek porte boyutunda yazılır; örnekler bu cihazda (nd.samples) saklanır ve tek dosya olarak dışa aktarılır.
// Bu veriyle tanıyıcı kullanıcının yazısına göre ölçülür ve ayarlanır (tools/user-eval.mjs).
import { glyphSvg } from './accidentals.js';
import { restSvg } from './render.js';
import { kvGet, kvSet } from './kv.js';
import { freshEvents, seenFrom } from './input.js';

const KEY = 'nd.samples';
const ROUNDS = 10; // önerilen tur sayısı (her tur her işareti bir kez sorar)

// id → { ad, ipucu, çizim }. Sıra yalnız listedeki düzen; turlarda karıştırılır.
export const COLLECT_CLASSES = [
  ['note_w', 'Birlik nota', 'Boş baş, sapsız'],
  ['note_h_up', 'İkilik nota — sap yukarı', ''],
  ['note_h_down', 'İkilik nota — sap aşağı', ''],
  ['note_q_up', 'Dörtlük nota — sap yukarı', ''],
  ['note_q_down', 'Dörtlük nota — sap aşağı', ''],
  ['note_8_up', 'Sekizlik nota — sap yukarı', 'Bayraklı'],
  ['note_8_down', 'Sekizlik nota — sap aşağı', 'Bayraklı'],
  ['note_16_up', 'Onaltılık nota — sap yukarı', 'İki bayrak'],
  ['note_16_down', 'Onaltılık nota — sap aşağı', 'İki bayrak'],
  ['note_32_up', 'Otuzikilik nota', 'Üç bayrak'],
  ['beam_8', 'İki sekizlik, kirişli', 'İki nota ve aralarında kiriş'],
  ['beam_16', 'İki onaltılık, kirişli', 'İki nota ve iki kiriş'],
  ['rest_w', 'Birlik sus', '4. çizgiden (üstten 2.) sarkan dolu dikdörtgen'],
  ['rest_h', 'İkilik sus', '3. çizginin üstüne oturan dolu dikdörtgen'],
  ['rest_q', 'Dörtlük sus', ''],
  ['rest_8', 'Sekizlik sus', ''],
  ['rest_16', 'Onaltılık sus', ''],
  ['rest_32', 'Otuzikilik sus', ''],
  ['acc_b1', 'Koma bemolü', 'Tek seferde, notasız'],
  ['acc_flat', 'Küçük mücenneb bemolü (♭)', 'Tek seferde, notasız'],
  ['acc_b4', 'Bakiye bemolü', 'Tek seferde: ♭ ve sapı kesen çizgi'],
  ['acc_b8', 'Büyük mücenneb bemolü', 'Tek seferde: ♭ ve iki çizgi'],
  ['acc_natural', 'Natürel', 'Tek seferde, notasız'],
  ['acc_d1', 'Koma diyezi', 'Tek sap, iki çizgi'],
  ['acc_sharp', 'Bakiye diyezi (♯)', 'İki sap, iki çizgi'],
  ['acc_d5', 'Küçük mücenneb diyezi', 'Tek sap, üç çizgi'],
  ['acc_d8', 'Büyük mücenneb diyezi', 'İki sap, üç çizgi'],
  ...['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'].map(d => ['dig_' + d, `Rakam ${d}`, 'Portenin üst yarısına (ölçü payı gibi)']),
  ['ts_5_8', 'Ölçü 5/8', 'İki rakam alt alta, porte boyunca'],
  ['ts_7_8', 'Ölçü 7/8', 'İki rakam alt alta'],
  ['ts_10_8', 'Ölçü 10/8', 'İki rakam alt alta'],
  ['bar_single', 'Ölçü çizgisi', 'Porte boyunca'],
  ['bar_double', 'Çift ölçü çizgisi', ''],
  ['bar_repEnd', 'Tekrar sonu', 'İki nokta ve çizgi (:|)'],
].map(([id, name, hint]) => ({ id, name, hint }));

// ---- ritim grupları: gerçek portede, uygulamanın kendi tanımasıyla toplanır ----
// notes: süreler ('8.' = noktalı sekizlik); beam: hepsi tek kiriş grubunda olmalı; dir: sap yönü (ipucu)
export const RHYTHM_CLASSES = [
  { id: 'r_16x4', name: 'Dört onaltılık', hint: 'Kirişli', notes: ['16', '16', '16', '16'], beam: true },
  { id: 'r_16x4_down', name: 'Dört onaltılık — sap aşağı', hint: 'Kirişli, saplar aşağı', notes: ['16', '16', '16', '16'], beam: true, dir: 'down' },
  { id: 'r_8_16_16', name: 'Sekizlik + iki onaltılık', hint: 'Kirişli', notes: ['8', '16', '16'], beam: true },
  { id: 'r_16_16_8', name: 'İki onaltılık + sekizlik', hint: 'Kirişli', notes: ['16', '16', '8'], beam: true },
  { id: 'r_16_8_16', name: 'Onaltılık + sekizlik + onaltılık', hint: 'Kirişli', notes: ['16', '8', '16'], beam: true },
  { id: 'r_8d_16', name: 'Noktalı sekizlik + onaltılık', hint: 'Kirişli', notes: ['8.', '16'], beam: true },
  { id: 'r_16_8d', name: 'Onaltılık + noktalı sekizlik', hint: 'Kirişli', notes: ['16', '8.'], beam: true },
  { id: 'r_8x2', name: 'İki sekizlik', hint: 'Kirişli', notes: ['8', '8'], beam: true },
  { id: 'r_8d_flag', name: 'Noktalı sekizlik', hint: 'Tek nota, bayraklı', notes: ['8.'], beam: false },
  { id: 'r_16d_flag', name: 'Noktalı onaltılık', hint: 'Tek nota, iki bayrak', notes: ['16.'], beam: false },
  { id: 'r_qd_8', name: 'Noktalı dörtlük + sekizlik', hint: 'Sekizlik bayraklı', notes: ['q.', '8'], beam: false },
];

/** Ritim grubunun örnek resmi */
export function rhythmRefSvg(id) {
  const c = RHYTHM_CLASSES.find(c => c.id === id);
  if (!c) return '';
  const n = c.notes.length, down = c.dir === 'down', gap = 2.2;
  const w = Math.max(6, n * gap + 1.2);
  const staff = [0, 1, 2, 3, 4].map(y => `<line x1="-0.5" x2="${w}" y1="${y}" y2="${y}" class="st"/>`).join('');
  const xs = c.notes.map((_, i) => 0.9 + i * gap), y = down ? 1 : 3;
  const sx = x => down ? x - 0.56 : x + 0.56, tipY = down ? y + 3.3 : y - 3.3, sg = down ? -1 : 1;
  let body = '';
  c.notes.forEach((d, i) => {
    const x = xs[i];
    body += `<ellipse cx="${x}" cy="${y}" rx="0.6" ry="0.43" transform="rotate(-22 ${x} ${y})" fill="currentColor"/>`;
    body += `<line x1="${sx(x)}" x2="${sx(x)}" y1="${y}" y2="${tipY}" stroke="currentColor" stroke-width="0.12"/>`;
    if (d.endsWith('.')) body += `<circle cx="${x + 0.95}" cy="${y - 0.25}" r="0.17" fill="currentColor"/>`;
  });
  const level = d => ({ '8': 1, '16': 2, '32': 3 })[d.replace('.', '')] || 0;
  if (c.beam && n > 1) {
    body += `<line x1="${sx(xs[0])}" x2="${sx(xs[n - 1])}" y1="${tipY}" y2="${tipY}" stroke="currentColor" stroke-width="0.45"/>`;
    // ikinci kiriş: art arda onaltılıklar; yalnız kalan onaltılıkta komşuya doğru kısa kanca
    const by = tipY + sg * 0.75;
    for (let i = 0; i < n; i++) {
      if (level(c.notes[i]) < 2) continue;
      const nextIs = i + 1 < n && level(c.notes[i + 1]) >= 2, prevIs = i > 0 && level(c.notes[i - 1]) >= 2;
      if (nextIs) body += `<line x1="${sx(xs[i])}" x2="${sx(xs[i + 1])}" y1="${by}" y2="${by}" stroke="currentColor" stroke-width="0.45"/>`;
      else if (!prevIs) { const toLeft = i === n - 1; const x2 = sx(xs[i]) + (toLeft ? -0.9 : 0.9); body += `<line x1="${sx(xs[i])}" x2="${x2}" y1="${by}" y2="${by}" stroke="currentColor" stroke-width="0.45"/>`; }
    }
  } else {
    c.notes.forEach((d, i) => {
      for (let k = 0; k < level(d); k++) {
        const y0 = tipY + sg * k * 0.8;
        body += `<path d="M${sx(xs[i])} ${y0} c 0.3 ${sg * 0.7} 1.2 ${sg * 1.1} 0.8 ${sg * 2.2}" fill="none" stroke="currentColor" stroke-width="0.16"/>`;
      }
    });
  }
  return `<svg viewBox="-0.8 -2.5 ${w + 0.6} 9" class="ref wide">${staff}${body}</svg>`;
}

/** Portede tanınan notalar hedef ritimle aynı mı? notes: x'e göre sıralı nota sembolleri */
export function rhythmMatches(id, notes) {
  const c = RHYTHM_CLASSES.find(c => c.id === id);
  if (!c || notes.length !== c.notes.length) return false;
  const got = notes.map(n => n.dur + (n.dots ? '.'.repeat(n.dots) : ''));
  if (got.join(',') !== c.notes.join(',')) return false;
  if (c.beam) return notes.every(n => n.beam && n.beam === notes[0].beam);
  return notes.every(n => !n.beam);
}

const W = 12;          // yazma alanı genişliği (porte aralığı)
const TOP = -3.5, BOT = 7.5; // porte çevresindeki boşluk (porte: y = 0 … 4)

/** withNote: arıza örneğinde arızanın sağına bir dörtlük nota da çizilir (Kendini tanıt: arıza notasıyla yazılır) */
export function refSvg(id, { withNote = false } = {}) {
  const NS = 'viewBox="-0.5 -2.5 7 9" class="ref"';
  const staff = [0, 1, 2, 3, 4].map(y => `<line x1="-1" x2="7" y1="${y}" y2="${y}" class="st"/>`).join('');
  const head = (x, y, filled) => `<ellipse cx="${x}" cy="${y}" rx="0.62" ry="0.44" transform="rotate(-22 ${x} ${y})" ${filled ? 'fill="currentColor"' : 'fill="none" stroke="currentColor" stroke-width="0.16"'}/>`;
  const note = (x, y, filled, dir, flags) => {
    let s = head(x, y, filled);
    if (dir) {
      const sx = dir === 'up' ? x + 0.56 : x - 0.56, ty = dir === 'up' ? y - 3.4 : y + 3.4, sg = dir === 'up' ? 1 : -1;
      s += `<line x1="${sx}" x2="${sx}" y1="${y}" y2="${ty}" stroke="currentColor" stroke-width="0.12"/>`;
      for (let i = 0; i < flags; i++) {
        const y0 = ty + sg * i * 0.8;
        s += `<path d="M${sx} ${y0} c 0.3 ${sg * 0.7} 1.2 ${sg * 1.1} 0.8 ${sg * 2.2}" fill="none" stroke="currentColor" stroke-width="0.16"/>`;
      }
    }
    return s;
  };
  let body = '';
  const m = id.match(/^note_(h|q|8|16|32)_(up|down)$/);
  if (id === 'note_w') body = head(3, 2, false);
  else if (m) {
    const dur = m[1], dir = m[2] || 'up', y = dir === 'up' ? 3 : 1;
    body = note(3, y, dur !== 'h', dir, { '8': 1, '16': 2, '32': 3 }[dur] || 0);
  } else if (id.startsWith('beam_')) {
    const n = id === 'beam_8' ? 1 : 2;
    body = note(1.5, 3, true, 'up', 0) + note(4.5, 2.5, true, 'up', 0);
    for (let i = 0; i < n; i++) body += `<line x1="2.06" x2="5.06" y1="${-0.4 + i * 0.6}" y2="${-0.9 + i * 0.6}" stroke="currentColor" stroke-width="0.4"/>`;
  } else if (id.startsWith('rest_')) body = restSvg(id.slice(5), 3);
  else if (id.startsWith('acc_') && withNote) body = glyphSvg(id.slice(4), 1.6, 2) + note(4.1, 2, true, 'up', 0);
  else if (id.startsWith('acc_')) body = `<g transform="translate(2.4 0) scale(1.5)">${glyphSvg(id.slice(4), 0, 1.4)}</g>`;
  else if (id.startsWith('dig_')) body = `<text x="3" y="1.75" font-size="2.2" text-anchor="middle" font-family="Georgia, serif" font-weight="700" fill="currentColor">${id.slice(4)}</text>`;
  else if (id.startsWith('ts_')) {
    const [, a, b] = id.split('_');
    body = `<text x="3" y="1.75" font-size="2.2" text-anchor="middle" font-family="Georgia, serif" font-weight="700" fill="currentColor">${a}</text>` +
      `<text x="3" y="3.75" font-size="2.2" text-anchor="middle" font-family="Georgia, serif" font-weight="700" fill="currentColor">${b}</text>`;
  } else if (id === 'bar_single') body = `<line x1="3" x2="3" y1="0" y2="4" stroke="currentColor" stroke-width="0.14"/>`;
  else if (id === 'bar_double') body = `<line x1="2.8" x2="2.8" y1="0" y2="4" stroke="currentColor" stroke-width="0.14"/><line x1="3.3" x2="3.3" y1="0" y2="4" stroke="currentColor" stroke-width="0.14"/>`;
  else if (id === 'bar_repEnd') body = `<circle cx="2.4" cy="1.5" r="0.2" fill="currentColor"/><circle cx="2.4" cy="2.5" r="0.2" fill="currentColor"/><line x1="3" x2="3" y1="0" y2="4" stroke="currentColor" stroke-width="0.14"/><line x1="3.4" x2="3.4" y1="0" y2="4" stroke="currentColor" stroke-width="0.4"/>`;
  return `<svg ${NS}>${staff}${body}</svg>`;
}

/**
 * Yazı toplama ekranını aç.
 * env: { zoom(): px/aralık, touchDraws(): bool, isPen(e), download(name, text, type), toast(msg), system }
 */
export function openCollect(env) {
  const store = {
    get() { return kvGet(KEY, []); },
    set(v) { return kvSet(KEY, v); },
  };
  let samples = store.get();
  let dlg = document.getElementById('collect');
  if (!dlg) {
    dlg = document.createElement('dialog');
    dlg.id = 'collect';
    document.body.appendChild(dlg);
  }
  dlg.innerHTML = `
    <div class="collect">
      <div class="chead">
        <div class="ctarget"><div id="cRef"></div><div><div id="cName" class="cname"></div><div id="cHint" class="chint"></div></div></div>
        <div class="cprog"><span id="cProg"></span><div class="cbar"><div id="cBarIn"></div></div></div>
      </div>
      <div class="cpad" id="cPad"><svg id="cSvg"></svg></div>
      <div class="cbtns">
        <button type="button" id="cClear">Temizle</button>
        <button type="button" id="cSkip">Atla</button>
        <button type="button" id="cUndo">Son kaydı geri al</button>
        <button type="button" id="cSave" class="primary">Kaydet →</button>
      </div>
      <div class="cbtns cfoot">
        <button type="button" id="cRhythm">Ritim grupları (portede yaz)</button>
        <button type="button" id="cExport">Dışa aktar (.json)</button>
        <button type="button" id="cReset" class="danger">Tüm örnekleri sil</button>
        <button type="button" id="cClose">Kapat</button>
      </div>
    </div>`;
  const $ = id => dlg.querySelector('#' + id);
  const svg = $('cSvg');
  const S = env.zoom();
  const pxW = W * S, pxH = (BOT - TOP) * S;
  svg.setAttribute('viewBox', `0 ${TOP} ${W} ${BOT - TOP}`);
  svg.setAttribute('width', pxW); svg.setAttribute('height', pxH);

  // sıradaki işaret: en az örneği olan sınıflar önce, aralarında karışık
  const countOf = id => samples.filter(s => s.label === id).length;
  let queue = [];
  const refill = () => {
    const min = Math.min(...COLLECT_CLASSES.map(c => countOf(c.id)));
    queue = COLLECT_CLASSES.filter(c => countOf(c.id) === min).map(c => c.id).sort(() => Math.random() - 0.5);
  };
  let target = null, strokes = [], cur = null;

  const drawPad = () => {
    const lines = [0, 1, 2, 3, 4].map(y => `<line x1="0" x2="${W}" y1="${y}" y2="${y}" class="st"/>`).join('');
    const ink = strokes.concat(cur ? [cur.pts] : []).map(st => `<polyline points="${st.map(p => p.x.toFixed(3) + ',' + p.y.toFixed(3)).join(' ')}" class="ink"/>`).join('');
    svg.innerHTML = lines + ink;
  };
  const show = () => {
    if (!queue.length) refill();
    target = queue.shift();
    const c = COLLECT_CLASSES.find(c => c.id === target);
    $('cRef').innerHTML = refSvg(target);
    $('cName').textContent = c.name;
    $('cHint').textContent = c.hint;
    const total = COLLECT_CLASSES.length * ROUNDS, done = samples.length;
    const round = Math.min(...COLLECT_CLASSES.map(c => countOf(c.id))) + 1;
    $('cProg').textContent = `Tur ${Math.min(round, ROUNDS)} / ${ROUNDS} · ${done} örnek`;
    $('cBarIn').style.width = Math.min(100, 100 * done / total) + '%';
    strokes = []; cur = null; drawPad();
  };

  // --- kalem girişi (porte-yerel koordinatlar) ---
  const toLocal = e => {
    const r = svg.getBoundingClientRect();
    return { x: (e.clientX - r.left) / r.width * W, y: TOP + (e.clientY - r.top) / r.height * (BOT - TOP) };
  };
  const draws = e => e.pointerType === 'pen' || e.pointerType === 'mouse' || (e.pointerType === 'touch' && env.touchDraws());
  svg.addEventListener('pointerdown', e => {
    if (e.pointerType === 'pen') env.isPen && env.isPen(e);
    if (!draws(e) || (e.pointerType === 'touch' && (e.width > 45 || e.height > 45))) return;
    e.preventDefault();
    try { svg.setPointerCapture(e.pointerId); } catch { /* sentetik olay */ }
    cur = { id: e.pointerId, pts: [toLocal(e)], seen: seenFrom(e) };
    drawPad();
  });
  svg.addEventListener('pointermove', e => {
    if (!cur || e.pointerId !== cur.id) return;
    for (const ev of freshEvents(e, cur.seen ||= {})) {
      const p = toLocal(ev), q = cur.pts[cur.pts.length - 1];
      if (Math.hypot(p.x - q.x, p.y - q.y) >= 0.03) cur.pts.push(p);
    }
    drawPad();
  });
  const end = e => {
    if (!cur || e.pointerId !== cur.id) return;
    if (cur.pts.length) strokes.push(cur.pts);
    cur = null; drawPad();
  };
  svg.addEventListener('pointerup', end);
  svg.addEventListener('pointercancel', end);

  const r3 = n => Math.round(n * 1000) / 1000;
  $('cSave').onclick = () => {
    if (!strokes.length) { env.toast('Önce işareti yazın'); return; }
    samples.push({ label: target, strokes: strokes.map(st => st.map(p => [r3(p.x), r3(p.y)])), zoom: S, system: env.system, t: Date.now() });
    if (!store.set(samples)) { samples.pop(); env.toast('Cihazda yer kalmadı — önce dışa aktarın'); return; }
    show();
  };
  $('cClear').onclick = () => { strokes = []; cur = null; drawPad(); };
  $('cSkip').onclick = () => show();
  $('cUndo').onclick = () => {
    if (!samples.length) return;
    const last = samples.pop(); store.set(samples);
    env.toast('Geri alındı: ' + (COLLECT_CLASSES.find(c => c.id === last.label) || {}).name);
    queue.unshift(target); target = last.label; queue.unshift(target); show();
  };
  $('cExport').onclick = () => {
    if (!samples.length) { env.toast('Henüz örnek yok'); return; }
    const d = new Date(), stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
    env.download(`yazi-ornekleri-${stamp}.json`, JSON.stringify({ app: 'Nota Defteri', kind: 'samples', version: 1, samples }), 'application/json');
  };
  $('cReset').onclick = () => {
    if (!samples.length) return;
    if (!confirm(`${samples.length} örneğin hepsi silinsin mi? Bu geri alınamaz. Önce dışa aktarmanız önerilir.`)) return;
    samples = []; store.set(samples); refill(); show();
  };
  $('cClose').onclick = () => dlg.close();
  $('cRhythm').onclick = () => { dlg.close(); env.startRhythm && env.startRhythm(); };

  refill(); show();
  dlg.showModal();
}
