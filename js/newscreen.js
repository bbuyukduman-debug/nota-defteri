// Yeni eser ekranı: şablonlar arasında yana kaydırılan kartlar (dokunma, kalem, fare, klavye).
// Her kartın arka planında şablonun gerçek dizgiyle çizilmiş partisyon sayfası (tplpreview.js) durur.
// Kaydırma tarayıcının kendi yatay kaydırmasıdır (scroll-snap): parmakla ve kalemle doğal, ivmeli, internetsiz.

import { SCORE_TEMPLATES, TEMPLATE_CATS } from './scoretemplates.js';
import { templatePreview, templateMeta } from './tplpreview.js';
import { fillIcons } from './icons.js';

const esc = t => String(t).replace(/[<>&"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]));

/** Ekrandaki sıra: katalog sırası; ilki (Sol Anahtarı) boş eserin kendisidir */
export const NEW_ITEMS = SCORE_TEMPLATES.map((t, i) => ({ tpl: t, cat: t.cat, name: t.name, key: String(i) }));

/**
 * dlg: #newDlg; onPick(tpl|null): seçilen şablonla yeni eser; store: { get, set } (son seçilen şablon hatırlanır)
 * Döndürür: open()
 */
export function initNewScreen(dlg, onPick, store) {
  const $ = id => dlg.querySelector('#' + id);
  const track = $('newTrack'), dots = $('newDots'), cats = $('newCats'), go = $('newGo');
  let cur = 0, built = false, aspectDrawn = 0, raf = 0;

  function build() {
    built = true;
    track.innerHTML = NEW_ITEMS.map((it, i) => {
      const m = templateMeta(it.tpl);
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
    cats.innerHTML = TEMPLATE_CATS.map(c => `<button type="button" data-cat="${esc(c)}">${esc(c)}</button>`).join('');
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
    go.textContent = `${NEW_ITEMS[i].name} ile başla`;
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
