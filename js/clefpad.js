// Anahtar çizimi penceresi: sol, fa, do ve vurmalı anahtarlarını büyük bir portede kalemle çizersiniz.
// Kaydet: çizim bu cihazda hemen anahtar olarak kullanılır (ekran, PDF). Dışa aktar: dosyayı geliştiriciye
// verirsiniz, userclefs.js'e gömülünce uygulamanın herkes için anahtarı olur.
import { CLEF_KINDS, buildClef, clefsFile, strokeOutline } from './clefdraw.js';
import { setCustomClefs, customClef, builtinClefSvg as builtinSvg } from './render.js';
import { USER_CLEFS } from './userclefs.js';
import { CLEF_SAMPLES } from './clefsamples.js';
import { kvGet, kvSet } from './kv.js';
import { freshEvents, seenFrom } from './input.js';

const KEY = 'nd.clefs';
// çizim alanı (porte aralığı birimi): en az bu kadarı görünür, pencerenin kalanı da çizilebilir alana katılır
const MIN_W = 6, MIN_H = 12, CX = 1.25, CY = 2;
let X0 = -2.5, X1 = 5, Y0 = -5.5, Y1 = 9.5;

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
        <div class="cpad"><svg id="kSvg"></svg></div>
        <div class="kside">
          <div class="klabel">Örnekler</div>
          <div class="ksamples" id="kSamples"></div>
          <label class="klabel kcheck"><input type="checkbox" id="kShowSample" checked> Basılı örneği çizim alanında göster</label>
          <div class="klabel">Sizin çiziminiz, gerçek boyda</div>
          <svg id="kPrev" viewBox="-0.5 -4.5 12 14"></svg>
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
  const svg = $('kSvg'), pad = dlg.querySelector('.cpad');
  let kind = 'treble', strokes = [], cur = null, base = 0.24;

  const kindOf = () => CLEF_KINDS.find(k => k.id === kind);
  // vuruşları çizime göre (sol kenar x=0) değil, çizildiği yerde gösteririz; kaydedilmiş çizim x=0'dan başlar
  const sampleAt = (dy = 0) => `<path transform="translate(0 ${kindOf().anchor + dy})" d="${CLEF_SAMPLES[kind]}"/>`;
  const ghost = () => $('kShowSample').checked ? `<g class="kghost">${sampleAt()}</g>` : '';
  // görünür alan: svg'nin tamamı çizilebilir (boş kenar kalmaz), porte ortada
  const fit = () => {
    const w = svg.clientWidth || 600, h = svg.clientHeight || 800;
    const sc = Math.min(w / MIN_W, h / MIN_H), vw = w / sc, vh = h / sc;
    X0 = CX - vw / 2; X1 = CX + vw / 2; Y0 = CY - vh / 2; Y1 = CY + vh / 2;
    svg.setAttribute('viewBox', `${X0} ${Y0} ${vw} ${vh}`);
  };
  // yan panel: basılı örnek, uygulamada şu an kullanılan ve (do anahtarında) tenor konumu
  const samples = () => {
    const staff = w => [0, 1, 2, 3, 4].map(y => `<line x1="-0.3" x2="${w}" y1="${y}" y2="${y}" class="st"/>`).join('');
    const cur = customClef(SAMPLE[kind]);
    const card = (title, body) => `<figure><svg viewBox="-0.6 -3.2 4 10.4">${staff(3.4)}${body}</svg><figcaption>${title}</figcaption></figure>`;
    $('kSamples').innerHTML = card('Basılı', `<g fill="currentColor">${sampleAt()}</g>`) +
      card(cur ? 'Şu anki (el çizimi)' : 'Şu anki', cur ? `<path transform="translate(0 ${cur.dy})" d="${cur.d}" fill="currentColor"/>` : `<g fill="currentColor">${builtinSvg(SAMPLE[kind])}</g>`) +
      (kind === 'c' ? card('Tenor', `<g fill="currentColor">${sampleAt(-1)}</g>`) : '');
  };
  const drawPad = () => {
    fit();
    const k = kindOf();
    const lines = [0, 1, 2, 3, 4].map(y => `<line x1="${X0}" x2="${X1}" y1="${y}" y2="${y}" class="st${y === k.anchor && kind !== 'perc' ? ' kanchor' : ''}"/>`).join('');
    const guide = `<line x1="0.1" x2="0.1" y1="${Y0}" y2="${Y1}" class="kguide"/><line x1="2.5" x2="2.5" y1="${Y0}" y2="${Y1}" class="kguide"/>`;
    const all = strokes.concat(cur ? [cur.pts] : []);
    const built = all.length ? buildClef(kind, all, base) : null;
    // çizildiği yerde göster (kaydedilen şekil sola, x=0'a çekilir)
    const ink = all.map(st => `<path d="${strokeOutline(st, base)}" class="kink"/>`).join('');
    svg.innerHTML = lines + guide + ghost() + ink;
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
    samples(); drawPad();
  };
  $('kTabs').onclick = e => { const b = e.target.closest('button'); if (b) select(b.dataset.k); };
  $('kBase').oninput = () => { base = +$('kBase').value; drawPad(); };
  $('kShowSample').onchange = () => drawPad();
  const onResize = () => { if (dlg.open) drawPad(); };
  addEventListener('resize', onResize);
  dlg.addEventListener('close', () => removeEventListener('resize', onResize), { once: true });

  // --- kalem girişi: porte birimli nokta + basınç ---
  const toLocal = e => {
    const m = svg.getScreenCTM();
    const p = m ? new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse()) : { x: 0, y: 0 };
    const pr = e.pointerType === 'pen' && e.pressure > 0 ? e.pressure : 0.5;
    return [Math.round(p.x * 1000) / 1000, Math.round(p.y * 1000) / 1000, Math.round(pr * 100) / 100];
  };
  let penSeen = false;
  pad.addEventListener('pointerdown', e => {
    if (e.pointerType === 'pen') penSeen = true;
    if (e.pointerType === 'touch' && (penSeen || e.width > 45 || e.height > 45)) return; // avuç/parmak: kalem varken çizmez
    e.preventDefault();
    try { pad.setPointerCapture(e.pointerId); } catch { /* sentetik olay */ }
    cur = { id: e.pointerId, pts: [toLocal(e)], seen: seenFrom(e) };
    drawPad();
  });
  pad.addEventListener('pointermove', e => {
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
  pad.addEventListener('pointerup', end);
  pad.addEventListener('pointercancel', end);

  const apply = () => { setCustomClefs(saved); env.changed(); };
  $('kUndo').onclick = () => { strokes.pop(); drawPad(); };
  $('kClear').onclick = () => { strokes = []; drawPad(); };
  $('kSave').onclick = () => {
    const built = buildClef(kind, strokes, base);
    if (!built) { env.toast('Önce anahtarı çizin'); return; }
    saved = { ...saved, [kind]: { ...built, t: Date.now() } };
    if (!kvSet(KEY, saved)) { env.toast('Cihaza kaydedilemedi'); return; }
    apply(); strokes = []; samples(); drawPad();
    env.toast(`${kindOf().name} kaydedildi. Hepsi bitince Dışa aktar ile bana gönderin.`);
  };
  $('kReset').onclick = () => {
    if (!saved[kind]) { env.toast('Bu anahtar için cihazda çizim yok'); return; }
    const { [kind]: _, ...rest } = saved; saved = rest;
    kvSet(KEY, saved); apply(); samples(); drawPad();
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
