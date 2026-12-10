// Yeni eser ekranı: şablonlar arasında yana kaydırılan kartlar (dokunma, kalem, fare, klavye).
// Her kartın arka planında şablonun gerçek dizgiyle çizilmiş partisyon sayfası (tplpreview.js) durur.
// Kaydırma tarayıcının kendi yatay kaydırmasıdır (scroll-snap): parmakla ve kalemle doğal, ivmeli, internetsiz.

import { SCORE_TEMPLATES, TEMPLATE_CATS } from './scoretemplates.js';
import { templatePreview, templateMeta } from './tplpreview.js';
import { fillIcons } from './icons.js';
import { customTemplate, scoreOrder, searchInstruments, PICK_FAMILIES } from './customscore.js';
import { instrument, rangeLabel } from './instruments.js';

const esc = t => String(t).replace(/[<>&"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]));

/**
 * Ekrandaki sıra: katalog sırası; ilki (Sol Anahtarı) boş eserin kendisidir. Genel'in ardından Özel kartı gelir:
 * çalgıları kullanıcı seçer (custom: true; tpl son seçimden kurulur).
 */
const CUSTOM = { tpl: null, cat: 'Özel', name: 'Özel', key: 'custom', custom: true };
export const NEW_ITEMS = (() => {
  const items = SCORE_TEMPLATES.map((t, i) => ({ tpl: t, cat: t.cat, name: t.name, key: String(i) }));
  let at = 0;
  items.forEach((it, i) => { if (it.cat === 'Genel') at = i + 1; });
  items.splice(at, 0, CUSTOM);
  return items;
})();
/** Kategori düğmeleri: Genel, Özel, sonra öteki şablon türleri */
export const NEW_CATS = [...new Set(NEW_ITEMS.map(it => it.cat))];
export { TEMPLATE_CATS };

/** Seçicideki çalgının kısa bilgisi: anahtar, göçürme, ses aralığı */
const CLEF_TR = { treble: 'Sol', bass: 'Fa', alto: 'Do', tenor: 'Do', perc: 'Vurmalı' };
const TR_KEY = { 10: 'Si♭', 9: 'La', 5: 'Fa', 3: 'Mi♭', 2: 'Re' };
export function instrumentInfo(ins) {
  const bits = [[...new Set(ins.clefs.map(c => CLEF_TR[c] || c))].join(' + ') + ' anahtarı'];
  if (ins.unpitched) bits.push(`perdesiz${ins.lines === 1 ? ', tek çizgi' : ''}`);
  const c = ins.transpose ? ins.transpose.chromatic : 0;
  if (c) {
    const k = TR_KEY[((c % 12) + 12) % 12];
    bits.push(k ? `${k} göçürmeli` : c > 0 ? `${c / 12 === 2 ? 'iki ' : ''}oktav tiz duyulur` : `${c / -12 === 2 ? 'iki ' : ''}oktav pes duyulur`);
  }
  const r = rangeLabel(ins.id);
  if (r) bits.push(r);
  return bits.join(' · ');
}

/**
 * dlg: #newDlg; onPick(tpl|null): seçilen şablonla yeni eser; store: { get, set } (son seçilen şablon hatırlanır)
 * Döndürür: open()
 */
export function initNewScreen(dlg, onPick, store) {
  const $ = id => dlg.querySelector('#' + id);
  const track = $('newTrack'), dots = $('newDots'), cats = $('newCats'), go = $('newGo');
  let cur = 0, built = false, aspectDrawn = 0, raf = 0;
  // Özel kartı: son seçilen çalgılar (yoksa boş; kart çağrı gösterir)
  const savedIds = () => { const v = store.get('nd.customParts', []); return Array.isArray(v) ? v.filter(id => instrument(id).id === id) : []; };
  const refreshCustom = () => { const ids = savedIds(); CUSTOM.tpl = ids.length ? customTemplate(ids) : null; };
  const customMeta = () => CUSTOM.tpl
    ? { count: `${templateMeta(CUSTOM.tpl).count} · son seçiminiz`, list: CUSTOM.tpl.parts.map(p => p.name).join(' · ') }
    : { count: 'Çalgıları siz seçin', list: 'Tahta ve bakır nefesliler, vurmalılar, tuşlular, sesler, telliler, Türk çalgıları, yaylılar: partiler partisyon sırasıyla dizilir' };
  const CUSTOM_ART = `<div class="tplcustom" aria-hidden="true"><span class="tplplus">+</span><span>Çalgı seçerek partisyon kurun</span></div>`;
  const picker = initInstrumentPicker(store, ids => {
    store.set('nd.customParts', ids);
    store.set('nd.lastTpl', 'custom');
    refreshCustom();
    dlg.close();
    onPick(customTemplate(ids));
  });

  function build() {
    built = true;
    refreshCustom();
    track.innerHTML = NEW_ITEMS.map((it, i) => {
      const m = it.custom ? customMeta() : templateMeta(it.tpl);
      return `<article class="tplcard" data-i="${i}" role="option" aria-label="${esc(it.name)}">
        <div class="tplpaper"></div>
        <div class="tplinfo">
          <span class="tplcat">${esc(it.cat)}</span>
          <b class="tplname">${esc(it.name)}</b>
          <span class="tplcount">${esc(m.count)}</span>
          <span class="tpllist">${esc(m.list)}</span>
        </div>
      </article>`;
    }).join('');
    dots.innerHTML = NEW_ITEMS.map((it, i) => `<button type="button" data-i="${i}" aria-label="${esc(it.name)}"></button>`).join('');
    cats.innerHTML = NEW_CATS.map(c => `<button type="button" data-cat="${esc(c)}">${esc(c)}</button>`).join('');
    fillIcons(dlg);
  }
  /** önizlemeler kartın kâğıt alanının oranına göre (döndürünce yeniden) çizilir */
  function drawPreviews() {
    const paper = track.querySelector('.tplpaper');
    if (!paper || !paper.clientWidth) return;
    const aspect = Math.round((paper.clientWidth / Math.max(1, paper.clientHeight)) * 10) / 10;
    if (Math.abs(aspect - aspectDrawn) < 0.05) return;
    aspectDrawn = aspect;
    const papers = [...track.querySelectorAll('.tplpaper')];
    // görünen kart önce, ötekiler sırayla (açılış takılmasın)
    const order = papers.map((_, i) => i).sort((a, b) => Math.abs(a - cur) - Math.abs(b - cur));
    let k = 0;
    const step = () => {
      const t0 = performance.now();
      while (k < order.length && performance.now() - t0 < 24) {
        const i = order[k++];
        if (NEW_ITEMS[i].custom && !NEW_ITEMS[i].tpl) { papers[i].innerHTML = CUSTOM_ART; continue; }
        try { papers[i].innerHTML = templatePreview(NEW_ITEMS[i].tpl, aspect).svg; } catch { papers[i].innerHTML = ''; }
      }
      if (k < order.length) requestAnimationFrame(step);
    };
    step();
  }
  const cards = () => [...track.children];
  /** kartların merkeze uzaklığına göre ölçek ve soluklaştırma; ortadaki kart seçilidir */
  function onScroll() {
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(() => {
      const mid = track.scrollLeft + track.clientWidth / 2;
      let best = 0, bestD = Infinity;
      cards().forEach((c, i) => {
        const cm = c.offsetLeft + c.offsetWidth / 2;
        const d = (cm - mid) / (c.offsetWidth || 1);
        const a = Math.min(1, Math.abs(d));
        c.style.setProperty('--d', a.toFixed(3));
        if (Math.abs(d) < bestD) { bestD = Math.abs(d); best = i; }
      });
      if (best !== cur || !go.textContent) setCurrent(best);
    });
  }
  function setCurrent(i) {
    cur = i;
    cards().forEach((c, k) => { c.classList.toggle('on', k === i); c.setAttribute('aria-selected', k === i); });
    [...dots.children].forEach((b, k) => b.classList.toggle('on', k === i));
    [...cats.children].forEach(b => b.classList.toggle('on', b.dataset.cat === NEW_ITEMS[i].cat));
    go.textContent = NEW_ITEMS[i].custom ? 'Çalgıları seç' : `${NEW_ITEMS[i].name} ile başla`;
    $('newPrev').disabled = i === 0;
    $('newNext').disabled = i === NEW_ITEMS.length - 1;
  }
  function goTo(i, smooth = true) {
    i = Math.max(0, Math.min(NEW_ITEMS.length - 1, i));
    const c = cards()[i];
    if (!c) return;
    const left = c.offsetLeft + c.offsetWidth / 2 - track.clientWidth / 2;
    track.scrollTo({ left, behavior: smooth && !matchMedia('(prefers-reduced-motion: reduce)').matches ? 'smooth' : 'auto' });
  }
  function pick(i) {
    if (NEW_ITEMS[i].custom) { picker.open(); return; }
    store.set('nd.lastTpl', NEW_ITEMS[i].key);
    dlg.close();
    onPick(NEW_ITEMS[i].tpl);
  }

  track.addEventListener('scroll', onScroll, { passive: true });
  // dokunma: yandaki karta dokununca ona geçilir, ortadakine dokununca eser açılır
  let moved = false;
  track.addEventListener('click', e => {
    if (moved) { moved = false; return; }
    const c = e.target.closest('.tplcard');
    if (!c) return;
    const i = +c.dataset.i;
    if (i === cur) pick(i); else goTo(i);
  });
  // fare ile sürükleme (dokunma ve kalem tarayıcının kendi kaydırmasıyla)
  let drag = null;
  track.addEventListener('pointerdown', e => {
    if (e.pointerType !== 'mouse' || e.button !== 0) return;
    drag = { x: e.clientX, left: track.scrollLeft, id: e.pointerId, t: performance.now() };
    moved = false;
  });
  track.addEventListener('pointermove', e => {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x;
    if (!moved && Math.abs(dx) > 6) { moved = true; track.setPointerCapture(e.pointerId); track.classList.add('dragging'); }
    if (moved) track.scrollLeft = drag.left - dx;
  });
  const endDrag = e => {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x, fast = Math.abs(dx) / Math.max(1, performance.now() - drag.t) > 0.4;
    track.classList.remove('dragging');
    if (moved) goTo(fast ? cur + (dx < 0 ? 1 : -1) * (Math.abs(dx) < track.clientWidth * 0.3 ? 1 : 0) : cur);
    drag = null;
  };
  track.addEventListener('pointerup', endDrag);
  track.addEventListener('pointercancel', endDrag);
  // fare tekerleği: dikey tekerlek de yana kaydırır, bir çentik bir şablon
  let wheelLock = 0;
  track.addEventListener('wheel', e => {
    if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) return; // dokunmatik yüzeyin yatay kaydırması doğal
    e.preventDefault();
    const now = performance.now();
    if (now < wheelLock) return;
    wheelLock = now + 280;
    goTo(cur + (e.deltaY > 0 ? 1 : -1));
  }, { passive: false });
  dots.addEventListener('click', e => { const b = e.target.closest('button[data-i]'); if (b) goTo(+b.dataset.i); });
  cats.addEventListener('click', e => {
    const b = e.target.closest('button[data-cat]');
    if (b) goTo(NEW_ITEMS.findIndex(it => it.cat === b.dataset.cat));
  });
  $('newPrev').onclick = () => goTo(cur - 1);
  $('newNext').onclick = () => goTo(cur + 1);
  go.onclick = () => pick(cur);
  dlg.addEventListener('keydown', e => {
    if (e.key === 'ArrowRight') { e.preventDefault(); goTo(cur + 1); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); goTo(cur - 1); }
    else if (e.key === 'Home') { e.preventDefault(); goTo(0); }
    else if (e.key === 'End') { e.preventDefault(); goTo(NEW_ITEMS.length - 1); }
    else if (e.key === 'Enter' && !e.target.closest('button')) { e.preventDefault(); pick(cur); }
  });
  addEventListener('resize', () => { if (dlg.open) { drawPreviews(); goTo(cur, false); onScroll(); } });

  return function open() {
    if (!built) build();
    dlg.showModal();
    const last = store.get('nd.lastTpl', '0');
    const i = Math.max(0, NEW_ITEMS.findIndex(it => it.key === last));
    setCurrent(i);
    requestAnimationFrame(() => { drawPreviews(); goTo(i, false); onScroll(); go.focus({ preventScroll: true }); });
  };
}

// ---------- Özel: çalgı seçici ----------
const PICK_HTML = `
  <div class="ipick">
    <header class="ipick-head">
      <h2>Çalgıları seçin</h2>
      <button type="button" class="icobtn" data-act="close" data-icon="close" title="Kapat" aria-label="Kapat"></button>
    </header>
    <div class="ipick-body">
      <section class="ipick-cat" aria-label="Çalgılar">
        <input type="search" class="ipick-search" placeholder="Çalgı ara (ör. klarnet, zil, yaylı)" lang="tr" autocomplete="off" aria-label="Çalgı ara">
        <div class="ipick-list" role="list"></div>
      </section>
      <section class="ipick-sel" aria-label="Partisyon">
        <div class="ipick-selhead"><b>Partisyon</b><span class="ipick-n"></span>
          <button type="button" class="ipick-sort" data-act="sort" title="Partisyon sırasına diz (MuseScore sırası)">Sırala</button>
          <button type="button" class="ipick-clear" data-act="clear">Temizle</button></div>
        <ol class="ipick-chosen"></ol>
        <p class="ipick-empty">Soldan çalgılara dokunarak ekleyin. Aynı çalgıyı birden çok ekleyebilirsiniz (Flüt 1, Flüt 2).</p>
      </section>
    </div>
    <footer class="ipick-foot">
      <button type="button" class="ipick-cancel" data-act="close">Vazgeç</button>
      <button type="button" class="ipick-go newgo" data-act="go">Eseri aç</button>
    </footer>
  </div>`;

/**
 * Çalgı seçici (Özel). onDone(ids): seçilen çalgılar, partisyondaki sırasıyla.
 * Eklenen çalgı partisyon sırasındaki yerine girer; ↑ ↓ ile elle de taşınabilir.
 * Döndürür: { open, dlg }
 */
export function initInstrumentPicker(store, onDone) {
  if (typeof document === 'undefined') return { open() {}, dlg: null };
  const dlg = document.createElement('dialog');
  dlg.className = 'fullpage ipickdlg';
  dlg.setAttribute('aria-label', 'Çalgıları seçin');
  dlg.innerHTML = PICK_HTML;
  document.body.appendChild(dlg);
  fillIcons(dlg);
  const q = sel => dlg.querySelector(sel);
  const list = q('.ipick-list'), chosen = q('.ipick-chosen'), search = q('.ipick-search');
  let sel = []; // çalgı kimlikleri, partisyon sırasıyla

  function drawList() {
    const found = new Set(searchInstruments(search.value).map(i => i.id));
    const count = id => sel.filter(x => x === id).length;
    list.innerHTML = PICK_FAMILIES.map(fm => {
      const items = [...found].map(id => instrument(id)).filter(i => i.family === fm.id);
      if (!items.length) return '';
      return `<div class="ipick-fam" role="listitem"><h3>${esc(fm.name)}</h3>` + items.map(i => {
        const n = count(i.id);
        return `<button type="button" class="ipick-ins${n ? ' on' : ''}" data-add="${esc(i.id)}">` +
          `<span class="ipick-nm">${esc(i.name)}</span><span class="ipick-info">${esc(instrumentInfo(i))}</span>` +
          `<span class="ipick-badge">${n ? '×' + n : '+'}</span></button>`;
      }).join('') + '</div>';
    }).join('') || '<p class="ipick-none">Bu adla bir çalgı yok.</p>';
  }
  function drawSel() {
    const names = customTemplate(sel).parts.map(p => p.name);
    chosen.innerHTML = sel.map((id, k) => `<li data-k="${k}"><span class="ipick-nm">${esc(names[k])}</span>` +
      `<button type="button" data-up="${k}" title="Yukarı" aria-label="Yukarı" ${k === 0 ? 'disabled' : ''}>↑</button>` +
      `<button type="button" data-down="${k}" title="Aşağı" aria-label="Aşağı" ${k === sel.length - 1 ? 'disabled' : ''}>↓</button>` +
      `<button type="button" data-del="${k}" class="danger" title="Çıkar" aria-label="Çıkar">✕</button></li>`).join('');
    q('.ipick-n').textContent = sel.length ? `${sel.length} parti` : '';
    q('.ipick-empty').hidden = sel.length > 0;
    q('.ipick-go').disabled = !sel.length;
    q('.ipick-go').textContent = sel.length ? `Eseri aç (${sel.length} parti)` : 'Eseri aç';
    q('.ipick-sort').disabled = sel.length < 2;
    q('.ipick-clear').disabled = !sel.length;
  }
  const redraw = () => { drawList(); drawSel(); };

  /** Partisyon sırasındaki yerine ekle: aynı ya da önceki sıradaki son çalgının arkasına */
  function add(id) {
    const order = scoreOrder([...sel, id]);
    // seçimin elle değiştirilmiş sırası bozulmasın: yeni çalgı, sıralı listede kendinden sonra gelen ilk çalgının önüne
    const pos = order.lastIndexOf(id);
    const next = order.slice(pos + 1).find(x => x !== id);
    let at = next ? sel.indexOf(next) : sel.length;
    if (at < 0) at = sel.length;
    // aynı çalgıdan varsa sonuncusunun arkasına
    const lastSame = sel.lastIndexOf(id);
    if (lastSame >= 0) at = lastSame + 1;
    sel.splice(at, 0, id);
    redraw();
    const li = chosen.children[at];
    if (li && li.scrollIntoView) li.scrollIntoView({ block: 'nearest' });
  }

  dlg.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.add) return add(b.dataset.add);
    if (b.dataset.up) { const k = +b.dataset.up; [sel[k - 1], sel[k]] = [sel[k], sel[k - 1]]; return drawSel(); }
    if (b.dataset.down) { const k = +b.dataset.down; [sel[k + 1], sel[k]] = [sel[k], sel[k + 1]]; return drawSel(); }
    if (b.dataset.del) { sel.splice(+b.dataset.del, 1); return redraw(); }
    const act = b.dataset.act;
    if (act === 'close') dlg.close();
    else if (act === 'sort') { sel = scoreOrder(sel); drawSel(); }
    else if (act === 'clear') { sel = []; redraw(); }
    else if (act === 'go' && sel.length) { const ids = sel.slice(); dlg.close(); onDone(ids); }
  });
  search.addEventListener('input', drawList);
  search.addEventListener('keydown', e => {
    if (e.key === 'Enter') { e.preventDefault(); const first = list.querySelector('[data-add]'); if (first) add(first.dataset.add); }
  });

  return {
    dlg,
    open() {
      const v = store.get('nd.customParts', []);
      sel = Array.isArray(v) ? v.filter(id => instrument(id).id === id) : [];
      search.value = '';
      redraw();
      dlg.showModal();
      list.scrollTop = 0;
    },
  };
}
