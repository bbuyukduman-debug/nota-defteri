// Anahtar çizimi penceresi: sol, fa, do ve vurmalı anahtarlarını büyük bir portede kalemle çizersiniz.
// Kaydet: çizim bu cihazda hemen anahtar olarak kullanılır (ekran, PDF). Dışa aktar: dosyayı geliştiriciye
// verirsiniz, userclefs.js'e gömülünce uygulamanın herkes için anahtarı olur.
import { CLEF_KINDS, buildClef, clefsFile, strokeOutline } from './clefdraw.js';
import { setCustomClefs, customClef } from './render.js';
import { USER_CLEFS } from './userclefs.js';
import { kvGet, kvSet } from './kv.js';
import { freshEvents, seenFrom } from './input.js';

const KEY = 'nd.clefs';
const X0 = -2.5, X1 = 5.5, Y0 = -3.5, Y1 = 8.5;  // çizim alanı (porte aralığı birimi)

/** Açılışta: cihazda kaydedilmiş çizimleri anahtar olarak kullan */
export function loadDeviceClefs() { setCustomClefs(kvGet(KEY, {})); }

/** Önizleme için bir anahtar türünün örnek adı (render.js türü) */
const SAMPLE = { treble: 'treble', bass: 'bass', c: 'alto', perc: 'perc' };

export function openClefPad(env) {
  let saved = kvGet(KEY, {});
  let dlg = document.getElementById('clefPad');
  if (!dlg) { dlg = document.createElement('dialog'); dlg.id = 'clefPad'; document.body.appendChild(dlg); }
  dlg.innerHTML = `
    <div class="collect clefpad">
      <div class="chead">
        <div><div class="cname">Anahtar çizimi</div><div id="kHint" class="chint"></div></div>
        <div class="ktabs" id="kTabs">${CLEF_KINDS.map(k => `<button type="button" data-k="${k.id}">${k.name.replace(' anahtarı', '')}</button>`).join('')}</div>
      </div>
      <div class="kbody">
        <div class="cpad"><svg id="kSvg" viewBox="${X0} ${Y0} ${X1 - X0} ${Y1 - Y0}" preserveAspectRatio="xMidYMid meet"></svg></div>
        <div class="kside">
          <div class="klabel">Gerçek boyda</div>
          <svg id="kPrev" viewBox="-0.5 -3 12 11"></svg>
          <label class="klabel">Kalınlık <input type="range" id="kBase" min="0.14" max="0.4" step="0.02"></label>
          <div id="kState" class="chint"></div>
        </div>
      </div>
      <div class="cbtns">
        <button type="button" id="kUndo">Son vuruşu sil</button>
        <button type="button" id="kClear">Temizle</button>
        <button type="button" id="kSave" class="primary">Kaydet (bu cihazda kullan)</button>
      </div>
      <div class="cbtns cfoot">
        <button type="button" id="kReset" class="danger">Bu anahtarı uygulamanınkine döndür</button>
        <button type="button" id="kExport">Dışa aktar (.json)</button>
        <button type="button" id="kClose">Kapat</button>
      </div>
    </div>`;
  const $ = id => dlg.querySelector('#' + id);
  const svg = $('kSvg');
  let kind = 'treble', strokes = [], cur = null, base = 0.24;

  const kindOf = () => CLEF_KINDS.find(k => k.id === kind);
  // vuruşları çizime göre (sol kenar x=0) değil, çizildiği yerde gösteririz; kaydedilmiş çizim x=0'dan başlar
  const ghost = () => {
    const c = customClef(SAMPLE[kind]);
    return c ? `<path d="${c.d}" class="kghost"/>` : '';
  };
  const drawPad = () => {
    const k = kindOf();
    const lines = [0, 1, 2, 3, 4].map(y => `<line x1="${X0}" x2="${X1}" y1="${y}" y2="${y}" class="st${y === k.anchor && kind !== 'perc' ? ' kanchor' : ''}"/>`).join('');
    const guide = `<line x1="0.1" x2="0.1" y1="${Y0}" y2="${Y1}" class="kguide"/><line x1="2.5" x2="2.5" y1="${Y0}" y2="${Y1}" class="kguide"/>`;
    const all = strokes.concat(cur ? [cur.pts] : []);
    const built = all.length ? buildClef(kind, all, base) : null;
    // çizildiği yerde göster (kaydedilen şekil sola, x=0'a çekilir)
    const ink = all.map(st => `<path d="${strokeOutline(st, base)}" class="kink"/>`).join('');
    svg.innerHTML = lines + guide + (all.length ? '' : ghost()) + ink;
    preview(built);
  };
  const preview = built => {
    const k = kindOf();
    const lines = [0, 1, 2, 3, 4].map(y => `<line x1="-0.5" x2="11.5" y1="${y}" y2="${y}" class="st"/>`).join('');
    let clef = '';
    // satır başı boyu ve satır ortası boyu (do anahtarında: alto ve tenor)
    if (built) clef = `<path transform="translate(0.9 0)" d="${built.d}" fill="currentColor"/>` +
      (kind === 'c' ? `<path transform="translate(6 -1)" d="${built.d}" fill="currentColor"/>` : `<g transform="translate(6.5 ${(k.anchor - k.anchor * 0.75)}) scale(0.75)"><path d="${built.d}" fill="currentColor"/></g>`);
    else { const c = customClef(SAMPLE[kind]); if (c) clef = `<path transform="translate(0.9 0)" d="${c.d}" fill="currentColor"/>`; }
    $('kPrev').innerHTML = lines + clef;
    const isSaved = !!saved[kind], isApp = !!USER_CLEFS[kind];
    $('kState').textContent = isSaved ? 'Bu cihazda sizin çiziminiz kullanılıyor.' : isApp ? 'Uygulamaya gömülü el çiziminiz kullanılıyor.' : 'Uygulamanın yerleşik anahtarı kullanılıyor.';
    $('kHint').textContent = k.hint + '. Kesikli çizgiler anahtar alanının kenarı; daha geniş çizim sığacak kadar küçültülür.';
  };
  const select = id => {
    kind = id; strokes = []; cur = null;
    base = (saved[kind] && saved[kind].base) || base;
    $('kBase').value = String(base);
    for (const b of dlg.querySelectorAll('#kTabs button')) b.classList.toggle('on', b.dataset.k === kind);
    drawPad();
  };
  $('kTabs').onclick = e => { const b = e.target.closest('button'); if (b) select(b.dataset.k); };
  $('kBase').oninput = () => { base = +$('kBase').value; drawPad(); };

  // --- kalem girişi: porte birimli nokta + basınç ---
  const toLocal = e => {
    const m = svg.getScreenCTM();
    const p = m ? new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse()) : { x: 0, y: 0 };
    const pr = e.pointerType === 'pen' && e.pressure > 0 ? e.pressure : 0.5;
    return [Math.round(p.x * 1000) / 1000, Math.round(p.y * 1000) / 1000, Math.round(pr * 100) / 100];
  };
  let penSeen = false;
  svg.addEventListener('pointerdown', e => {
    if (e.pointerType === 'pen') penSeen = true;
    if (e.pointerType === 'touch' && (penSeen || e.width > 45 || e.height > 45)) return; // avuç/parmak: kalem varken çizmez
    e.preventDefault();
    try { svg.setPointerCapture(e.pointerId); } catch { /* sentetik olay */ }
    cur = { id: e.pointerId, pts: [toLocal(e)], seen: seenFrom(e) };
    drawPad();
  });
  svg.addEventListener('pointermove', e => {
    if (!cur || e.pointerId !== cur.id) return;
    for (const ev of freshEvents(e, cur.seen ||= {})) {
      const p = toLocal(ev), q = cur.pts[cur.pts.length - 1];
      if (Math.hypot(p[0] - q[0], p[1] - q[1]) >= 0.015) cur.pts.push(p);
    }
    drawPad();
  });
  const end = e => {
    if (!cur || e.pointerId !== cur.id) return;
    strokes.push(cur.pts); cur = null; drawPad();
  };
  svg.addEventListener('pointerup', end);
  svg.addEventListener('pointercancel', end);

  const apply = () => { setCustomClefs(saved); env.changed(); };
  $('kUndo').onclick = () => { strokes.pop(); drawPad(); };
  $('kClear').onclick = () => { strokes = []; drawPad(); };
  $('kSave').onclick = () => {
    const built = buildClef(kind, strokes, base);
    if (!built) { env.toast('Önce anahtarı çizin'); return; }
    saved = { ...saved, [kind]: { ...built, t: Date.now() } };
    if (!kvSet(KEY, saved)) { env.toast('Cihaza kaydedilemedi'); return; }
    apply(); strokes = []; drawPad();
    env.toast(`${kindOf().name} kaydedildi. Hepsi bitince Dışa aktar ile bana gönderin.`);
  };
  $('kReset').onclick = () => {
    if (!saved[kind]) { env.toast('Bu anahtar için cihazda çizim yok'); return; }
    const { [kind]: _, ...rest } = saved; saved = rest;
    kvSet(KEY, saved); apply(); drawPad();
  };
  $('kExport').onclick = () => {
    if (!Object.keys(saved).length) { env.toast('Henüz kaydedilmiş anahtar yok'); return; }
    const d = new Date(), stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
    env.download(`anahtarlar-${stamp}.json`, JSON.stringify(clefsFile(saved)), 'application/json');
  };
  $('kClose').onclick = () => dlg.close();
  select('treble');
  dlg.showModal();
}
