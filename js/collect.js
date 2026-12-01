// Yazı toplama: kullanıcının kendi el yazısından etiketli örnekler.
// Her işaret gerçek porte boyutunda yazılır; örnekler bu cihazda (nd.samples) saklanır ve tek dosya olarak dışa aktarılır.
// Bu veriyle tanıyıcı kullanıcının yazısına göre ölçülür ve ayarlanır (tools/user-eval.mjs).
import { glyphSvg } from './accidentals.js';
import { restSvg } from './render.js';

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

const W = 12;          // yazma alanı genişliği (porte aralığı)
const TOP = -3.5, BOT = 7.5; // porte çevresindeki boşluk (porte: y = 0 … 4)

function refSvg(id) {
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
    get() { try { return JSON.parse(localStorage.getItem(KEY) || '[]'); } catch { return []; } },
    set(v) { try { localStorage.setItem(KEY, JSON.stringify(v)); return true; } catch { return false; } },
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
    cur = { id: e.pointerId, pts: [toLocal(e)] };
    drawPad();
  });
  svg.addEventListener('pointermove', e => {
    if (!cur || e.pointerId !== cur.id) return;
    const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
    for (const ev of (evs.length ? evs : [e])) {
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

  refill(); show();
  dlg.showModal();
}
