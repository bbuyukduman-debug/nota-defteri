// Nota Defteri — ana uygulama: kalem girişi, tanıma, düzenleme, çalma.

import { newDoc, migrate, compactInk, simplifyStroke, buildEvents, expandRepeats, pitchesForNote, pitchName, CLEFS, isHeaderKeysig, clefAt, keysigAt, keyAccsFromMap, clefShift, keyMapOf, textRole, DYNAMICS, ARTICS, ARTIC_LABELS, NOTEHEAD_LABELS, toggleArtic, SPANS, OTTAVA_LABELS, isMultiDoc, voiceDoc, isGlobal, voiceOf, eventsScope, TS_MAX_NUM, parseTimeSigFull, mergeUsulTimesig } from './model.js';
import { rehomeGlobals, copyKeysig, staffRows, addPart, removePart, movePart, partStaves, setHidden, focusPart, addGroup, updateGroup, removeGroup, GROUP_KINDS, soundEvents, soundShift, soundingMidi, partName } from './parts.js';
import { FAMILIES, INSTRUMENTS, instrument } from './instruments.js';
import { renderSheet, accidentalSvg, articSvg, articMarks, markOff, SYS_H, STAFF_TOP, zonesFor, CLEF_END, VERSE_GAP, CLEF_STYLES } from './render.js';
import { accsFor, accLabel, accShort, ACCS, glyphSvg, ORN_AUX } from './accidentals.js';
import { recognizeGroup, createPDollar, applyPending, describeNote, DURS, inkOf, setProfile, joinPenSkips, awaitingStems } from './recognizer.js';
import { barGroups, skipDots, isTap, farFromInk, boxOf as inkBox, unionBox as inkUnion, OPEN_GAP } from './barink.js';
import { CALIB_ITEMS, calibRef, calibMatches, describeResult, templatesFromAttempt, computeProfile } from './calibrate.js';
import { CATEGORIES, LIB_ITEMS, libRef, libMatches, libTemplates } from './writelib.js';
import { addSample as dbAdd, allSamples as dbAll, sampleCounts as dbCounts, removeLast as dbRemoveLast } from './sampledb.js';
import { SYMBOL_LABELS, ORN_CLASSES, ORN_LABELS } from './templates.js';
import { applyTemplate } from './scoretemplates.js';
import { initNewScreen } from './newscreen.js';
import { workPreview } from './tplpreview.js';
import { ORN_GLYPHS, ORN_W } from './glyphs.js';
import { ensureAudio, preview, playEvents, loadSet, missingSets } from './audio.js';
import { timbreMap, timbreAtStaff } from './timbres.js';
import { toMusicXML } from './musicxml.js';
import { toMidi } from './midi.js';
import * as Lib from './library.js';
import { printDoc, partDoc } from './print.js';
import { setBreak, breakBefore, pullUp, breakEvery, clearBreaks } from './pagelayout.js';
import { makePdf, docImage } from './pdf.js';
import { tokenize, detokenize, lyricTargets, existingUnits, applyLyrics, lyricSeq, applyPlacements, keyStep, getLyric, setLyric, verseCount } from './lyrics.js';
import { importMusicXML, unzipMxl } from './importxml.js';
import { isScroll, toSingleStaff, measureNumbers } from './layout.js';
import { importMuseScore } from './importmscx.js';
import { kunyeOf, hasKunye, setKunye, kunyeHtml, kunyeMatches, END_FIELDS, endOf, setEnd, endHtml, lyricsTextFromNotes } from './kunye.js';
import { INTRO_STEPS, INTRO_KEY } from './intro.js';
import { openCollect, RHYTHM_CLASSES, rhythmRefSvg, rhythmMatches } from './collect.js';
import * as Veri from './veritoplama.js';
import * as Pay from './paylasim.js';
import { fillIcons, setButton } from './icons.js';
import { checkMeasures, describeMeasure, courtesyAccs, autoBarlines } from './measures.js';
import { respaceRow, rowSignature, respaceSystem } from './spacing.js';
import { initStore, requestPersist, kvGet, kvSet, flush as flushStore, onStoreFail, onStoreOk, usingIndexedDB } from './kv.js';
import { penButtonErase, freshEvents, seenFrom, isIOS, palmLimits, isPalmTouch, penBlocksTouch, penTouchBlockMs } from './input.js';
const IOS = isIOS();
import { isChordText } from './chords.js';
import * as Yedek from './yedek.js';
import { createPenScratch, penFor, PENS } from './penscratch.js';
import * as Yerel from './yerel.js';
import { PAPER_THEMES, DEFAULT_PAPER, TILE as PAPER_TILE, themeById, themeColors, textureBitmap, edgeGradient, applyPaperTheme } from './themes.js';
import { PALETTE_TABS, CHORD_TILES, paletteItem, applyMark, articToNotes, ornToNotes, noteNear as markNoteNear, snapX as snapMarkX } from './palette.js';
import { pitchDragStart, pitchDragApply, dragSteps, measureIndexAt, measureBounds, measureCount, measureRangeIds, measureRangeCut, insertMeasures, removeMeasures, excerptDoc, transposeWithKey, pitchUnits, moveMeasures, measureGapAt, repeatMeasures, setStems, setVoice, alignVoice2, moveSymbols, lassoTest, copySymbols, pasteSymbols, pasteSpot, deleteSymbols, expandSelection, transposeDiatonic, transposeChromatic, toggleClefAfterBar, toggleClefBeforeNote, clefBeforeNote, setTimeAfterBar, setKeyAfterBar, removeClef, keyMapBefore, changesAfter, applyBeam, widenAt } from './edit.js';

// Sayfa (index.html) ile kod aynı sürümden olmalı. Önbellekten eski sayfa gelip kod yeni olursa
// (güncellemeden hemen sonra olabiliyor) bir kez yeniden yükle; düğmeler eksik kalıp kod çökmesin.
const BUILD = '118';
{
  const m = document.querySelector('meta[name="nd-build"]'), got = m ? m.content : '';
  if (got !== BUILD) {
    let tried = false; try { tried = sessionStorage.getItem('nd.reloaded') === BUILD; sessionStorage.setItem('nd.reloaded', BUILD); } catch { /* */ }
    if (!tried) { location.reload(); throw new Error('Nota Defteri: sayfa eski sürüm, yeniden yükleniyor'); }
  }
}
// eksik öğe (eski sayfa) kodu çökertmesin: boş bir yer tutucu döner
const $ = id => document.getElementById(id) || (console.warn('Nota Defteri: öğe yok:', id), document.createElement('div'));
const byId = id => document.getElementById(id); // yoksa null (dinamik oluşturulan öğeler için)
const sheet = $('sheet'), svg = $('svg'), scaleG = $('scale'), stage = $('stage'), msvg = $('msvg'), mscaleG = $('mscale'), hsvg = $('hsvg'), hscaleG = $('hscale'), musicG = $('music'), inkG = $('ink'), headsG = $('heads');
const NS = 'http://www.w3.org/2000/svg';

// ---------- kalıcı depolama ----------
// Eserler, geçmiş, tanıma kaydı ve öğretilenler IndexedDB'de (kv.js); eski localStorage kayıtları ilk açılışta taşınır.
const storeInfo = await initStore();
requestPersist(); // tarayıcı yer darlığında uygulamanın verisini silmesin
const store = { get: kvGet, set: kvSet };

const coarse = window.matchMedia && matchMedia('(pointer: coarse)').matches;
const settings = Object.assign({ zoom: coarse ? 32 : 24, delay: 600, showInk: false, sound: true, metronome: false, countIn: false, playChords: true, finger: false, theme: 'auto', lock: false, autoBars: true, showKunye: true, fixedSpacing: true, startLibrary: true, paper: DEFAULT_PAPER, paperPdf: false, penSound: true, penVol: 0.5, recMode: 'timed' }, store.get('nd.settings', {}));
// kalem sesi artık varsayılan olarak açık (19.12): eski varsayılanla (kapalı) kaydedilmiş ayarlarda bir kez açılır; sonra kullanıcı kapatabilir
if (!store.get('nd.penSoundOn', false)) { settings.penSound = true; store.set('nd.settings', settings); store.set('nd.penSoundOn', true); }
const penScratch = createPenScratch(ensureAudio);
penScratch.setVolume(settings.penVol);
// Defter: birden çok eser; açık olanın kimliği nd.current
let library = Lib.loadLibrary();
let docId = Lib.currentId();
if (!docId || !library.some(e => e.id === docId)) docId = library.length ? library[0].id : null;
let doc = (docId && migrate(Lib.loadDoc(docId))) || newDoc('scroll');
compactInk(doc); // eski eserlerin sık noktalı izi sadeleşir (sonraki kayıtta küçülür)
if (!docId) { docId = Lib.newId(); library.unshift({ id: docId, title: doc.title, updated: Date.now() }); Lib.saveLibrary(library); }
Lib.setCurrentId(docId);
let templates = store.get('nd.templates', []);
setProfile(store.get('nd.profile', null));
let pd = createPDollar(templates);

let mode = 'pen';
// Geri alma geçmişi kalıcıdır: Android uygulamayı arka planda kapatıp açsa da korunur.
// Yer kazanmak için anlık görüntülerde el yazısı izi (ink) tutulmaz; geri yüklerken id ile eklenir.
let { undo: undoStack, redo: redoStack } = Lib.loadUndo(docId);
const UNDO_MAX = 60;
let layouts = [];
let selected = null;      // sembol id
let multi = new Set();    // kementle seçilen semboller
let barSel = null;        // ölçü seçimi { staff, a, b (ölçü sıraları), multi (seçimin kümesi) }
let lastEmptyTap = null;  // çift dokunuşu tanımak için boş yere son dokunuş { t, x, y }
let pasteArmed = false;   // Yapıştır'a basıldı: porteye dokunulan yere yapıştırılacak
let selectedHeadP = null;
let stopPlayback = null;
let graceMode = false;     // araç çubuğu: açıkken yazılan notalar çarpma olur
let voice2Mode = false;    // araç çubuğu (çok partili eserde): açıkken yazılan nota ve suslar portenin 2. sesi olur
let pendingGrace = [];    // {staff, x, xEnd, graces, t} asıl notasını bekleyen çarpmalar
let pendingAcc = [];      // {staff, x, y, acc, t}
let loop = { start: null, end: null }; // döngüde çalınacak bölüm (sembol kimlikleri)
let rhythm = null;        // ritim toplama modu (aşağıda)
let calib = null;         // "Kendini tanıt" modu (aşağıda)
let wlib = null;
let veri = null;          // veri toplama oturumu (aşağıda); temp: geçici porte (porte boyu / örnekler)
const tempVeri = () => !!(veri && veri.temp);
let lastRest = null;       // az önce tanınan kollu sus (geç çizilen kanca eklenebilir)
let lastBracket = null;    // az önce çizilen, rakamı bekleyen 1./2. son parantezi (mürekkebi ekranda kalır)
let lastBar = null;        // az önce tanınan tek ölçü çizgisi (arıza sapı olabilir)          // yazım kütüphanesi modu (aşağıda)
// Ölçü sonunda tanıma (Ayarlar → Yazma → Tanıma): ölçünün mürekkebi boş bir yere dokununca topluca tanınır
let barPend = null;     // bekleyen ölçü {key, staff, idx, open, strokes:[çizgi], el}
let recBatch = null;    // topluca tanıma sürerken {undo, now}
let barFollow = null;   // kalem değerken yapılan tanımadan sonra görünüm kalem kalkınca kaydırılır
let barHintShown = false;
let barTapTimer = null;
let lastBarInk = null;   // son tanınan ölçünün mürekkebi: geri al, ölçüyü tanınmamış mürekkebine döndürür {strokes, n}  // boş yere kalem dokunuşu: hemen ardından kalem yeniden değerse (S Pen'in değme noktası) tanıma yapılmaz

// ---------- yardımcılar ----------
const S = () => settings.zoom;
const inkById = new Map();
function rememberInk() { for (const s of doc.symbols) if (s.ink) inkById.set(s.id, s.ink); }
function snapshot() {
  rememberInk();
  return JSON.stringify({ ...doc, symbols: doc.symbols.map(({ ink, ...rest }) => rest) });
}
function restore(json) {
  const d = migrate(JSON.parse(json));
  for (const s of d.symbols) { const ink = inkById.get(s.id); if (ink) s.ink = ink; }
  return d;
}
function pushUndo() {
  undoStack.push(snapshot());
  if (undoStack.length > UNDO_MAX) undoStack.shift();
  redoStack = [];
  updateUndoButtons();
}
function updateUndoButtons() { $('barCommit').hidden = !barPend; $('undo').disabled = !undoStack.length && !barPend; $('redo').disabled = !redoStack.length; }
let saveTimer = null;
function changed() {
  // çok partili eserde hangi portede yazılırsa yazılsın ölçü çizgisi, ölçü işareti, volta, dönüş, tempo en üst portede
  if (isMultiDoc(doc)) rehomeGlobals(doc);
  // notalarından biri silinmiş legato yaylarını temizle
  const ids = new Set(doc.symbols.map(s => s.id));
  doc.symbols = doc.symbols.filter(s => s.type !== 'slur' || (ids.has(s.from) && ids.has(s.to)));
  // ölçü işareti varsa ölçü dolunca çizgi kendiliğinden (yazım kütüphanesi/öğret modlarında kapalı)
  if (settings.autoBars && !(rhythm || calib || wlib || tempVeri())) autoBarlines(doc, newId);
  // ölçü sonunda tanımada gruplar arasında dizilmez: en sonda bir kez (önceki imzaya göre)
  if (!recBatch) {
    fixSpacing();
    normalizeLayout();
    spaceSigs.set(doc, spacingSigs());
  }
  render();
  if (rhythm) rhythmStatus();
  if (calib) calibStatus();
  if (wlib) wlibStatus();
  if (veri) veriChanged();
  if (multi.size) { const ids = new Set(doc.symbols.map(s => s.id)); const keepBar = barOn(); multi = new Set([...multi].filter(id => ids.has(id))); if (keepBar) barSel.multi = multi; }
  updateMultiBar();
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    saveNow();
  }, 300);
}
// Kayıt diske yazılamazsa kapanmayan kırmızı şerit: eser kaybolmasın diye hemen dışa aktarılabilir.
// Sonraki kayıt başarılı olunca kendiliğinden kalkar.
const UNDO_DISK = 30; // cihaza yazılan geri alma adımı (bellekte UNDO_MAX)
function saveBanner(on) {
  const b = byId('saveBanner');
  if (b) b.hidden = !on;
}
onStoreFail(keys => { if (keys.some(k => k.startsWith('nd.doc.'))) saveBanner(true); });
onStoreOk(keys => { if (keys.includes('nd.doc.' + docId)) saveBanner(false); });
function saveNow() {
  clearTimeout(saveTimer);
  if (rhythm || calib || wlib || veri) return; // ritim toplama / kendini tanıt / kütüphane / veri toplama: eser kaydedilmez
  const ok = Lib.saveDoc(library, docId, doc, undoStack.slice(-UNDO_DISK), redoStack);
  if (!ok) saveBanner(true);
  else if (!usingIndexedDB()) saveBanner(false);
}
// uygulama arka plana alınırken / kapanırken bekleyen kayıt hemen diske
function saveOnHide() { if (barPend) finalizeGroup(); saveNow(); saveRecLog(); flushStore(); }
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') saveOnHide(); });
window.addEventListener('pagehide', saveOnHide);

// ---------- defter ----------
function openPiece(id) {
  if (veri) pauseVeri();
  if (rhythm) stopRhythm();
  if (calib) stopCalib(false);
  if (wlib) stopWlib();
  finalizeGroup();
  saveNow();
  const d = Lib.loadDoc(id);
  if (!d) { toast('Eser bulunamadı', true); return; }
  docId = id; Lib.setCurrentId(id);
  doc = Object.assign(newDoc(), migrate(d));
  compactInk(doc);
  ({ undo: undoStack, redo: redoStack } = Lib.loadUndo(id));
  pendingAcc = []; pendingGrace = []; selected = null; accButtonsFor = null; multi = new Set(); pasteArmed = false;
  closeEditor(); updateUndoButtons();
  sheet.scrollTo({ left: 0, top: 0 });
  changed();
}
function addPiece(d) {
  finalizeGroup();
  saveNow();
  const id = Lib.newId();
  library.unshift({ id, title: d.title || 'Adsız', updated: Date.now() });
  Lib.saveDoc(library, id, d, [], []);
  openPiece(id);
}
function newPiece(tpl = null) {
  if (veri) pauseVeri();
  if (rhythm) stopRhythm();
  if (calib) stopCalib(false);
  if (wlib) stopWlib();
  const d = newDoc('scroll'); // yeni eserler tek portede, yana kaydırarak yazılır
  if (tpl) applyTemplate(d, tpl); // şablondan: partiler, porteler, ayraçlar
  d.system = doc.system || 'aeu';
  d.tempo = doc.tempo;
  d.title = 'Adsız ' + (library.length + 1);
  addPiece(d);
  toast('Yeni eser');
}
const fmtDate = t => new Date(t).toLocaleString('tr-TR', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
// ---------- Açılış ekranı: Ana Sayfa / Kütüphane / Şablonlar / Yardım ----------
// Üç tam sayfa pencere aynı üst çubuğu paylaşır (logo + sekmeler); sekme değişince biri kapanır, öteki açılır.
// Ana Sayfa: son 4 eser; Kütüphane: bütün eserler (A–Z ya da son düzenlenen); Şablonlar: Yeni eser ekranı.
const HOME_TABS = [['home', 'Ana Sayfa'], ['lib', 'Kütüphane'], ['tpl', 'Şablonlar'], ['help', 'Yardım']];
const libPreviews = new Map(); // "id:güncelleme:tür" → svg: aynı eserin önizlemesi her açılışta yeniden çizilmesin
let libTab = 'home', libSort = 'az', libFillToken = 0;
/** Boş ya da çok büyük eser için eski tek satırlık önizleme */
function libLinePreview(d) {
  try {
    const r = renderSheet(migrate(JSON.parse(JSON.stringify(d))), 40, {});
    return `<svg class="libpreview printsvg" viewBox="0 0.6 40 11" preserveAspectRatio="xMidYMid meet" aria-hidden="true">${r.staffSvgs[0] || ''}${r.staffHeads[0] || ''}</svg>`;
  } catch { return ''; }
}
/** Kartın nota kâğıdı: eserin ilk sistemleri (baskı dizgisi); olmazsa tek satır */
function libPreview(e, d) {
  const key = `${e.id}:${e.updated}`;
  let svg = libPreviews.get(key);
  if (svg != null) return svg;
  try {
    const big = d.symbols.length > 6000;
    const p = big ? null : workPreview(printCopy(d), 4, 64);
    svg = p && p.systems ? p.svg : libLinePreview(d);
  } catch { svg = libLinePreview(d); }
  libPreviews.set(key, svg);
  return svg;
}
function homeTabsInit() {
  for (const nav of document.querySelectorAll('.hometabs')) {
    const dlg = nav.closest('dialog');
    const cur = dlg.id === 'newDlg' ? 'tpl' : dlg.id === 'homeHelp' ? 'help' : null;
    nav.innerHTML = HOME_TABS.map(([k, t]) => `<button type="button" data-tab="${k}"${cur === k ? ' class="on" aria-current="page"' : ''}>${t}</button>`).join('');
    nav.onclick = ev => { const b = ev.target.closest('button[data-tab]'); if (b) goTab(b.dataset.tab); };
  }
  $('helpClose').onclick = () => $('homeHelp').close();
}
function goTab(k) {
  for (const id of ['library', 'newDlg', 'homeHelp']) { const d = $(id); if (d.open && !(k === 'home' || k === 'lib' ? id === 'library' : id === (k === 'tpl' ? 'newDlg' : 'homeHelp'))) d.close(); }
  if (k === 'home' || k === 'lib') openLibrary(k);
  else if (k === 'tpl') { if (!$('newDlg').open) openNewDlg(); }
  else if (!$('homeHelp').open) openHelpHome();
}
function renderLibrary() {
  saveNow();
  const list = $('libList');
  const q = libTab === 'lib' ? $('libSearch').value : '';
  const home = libTab === 'home';
  $('library').dataset.tab = libTab;
  $('libTools').hidden = home;
  $('homeCta').hidden = !home;
  for (const b of $('library').querySelectorAll('.hometabs button')) { const on = b.dataset.tab === libTab; b.classList.toggle('on', on); if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); }
  for (const b of $('library').querySelectorAll('.libsort button')) b.classList.toggle('on', b.dataset.sort === libSort);
  list.className = 'liblist ' + (home ? 'homerow' : 'libgrid');
  list.innerHTML = '';
  let entries = library.slice().sort((a, b) => b.updated - a.updated);
  if (home) entries = entries.slice(0, 4);
  const items = [];
  for (const e of entries) {
    const d = e.id === docId ? doc : Lib.loadDoc(e.id);
    if (!d || (q.trim() && !kunyeMatches(d, q))) continue;
    items.push({ e, d, k: kunyeOf(d) });
  }
  if (libTab === 'lib' && libSort === 'az') items.sort((a, b) => a.k.title.localeCompare(b.k.title, 'tr'));
  $('libCount').textContent = `${items.length} eser`;
  const token = ++libFillToken, pending = [];
  for (const { e, d, k } of items) {
    const card = document.createElement('div');
    card.className = 'wcard libcard' + (e.id === docId ? ' current' : '');
    const notes = d.symbols.filter(s => s.type === 'note').length;
    const meta = [k.usul, (d.system || 'aeu') === 'aeu' ? 'AEU' : 'Batı', `${notes} nota`].filter(Boolean).join(' · ');
    card.innerHTML = `<button type="button" class="libopen" data-a="open"><span class="tplpaper"></span><span class="tplinfo"><span class="tplcat"></span><b class="tplname"></b><span class="tplcount"></span><span class="libsub"></span></span>${e.id === docId ? '<span class="libbadge">açık</span>' : ''}</button>
      <div class="libbtns"><button type="button" data-a="rename" data-icon="text" title="Adlandır" aria-label="Adlandır"></button><button type="button" data-a="copy" data-icon="file" title="Kopyasını oluştur" aria-label="Kopyasını oluştur"></button><button type="button" data-a="pdf" data-icon="pdf" title="PDF" aria-label="PDF"></button><button type="button" data-a="del" data-icon="trash" class="danger" title="Sil" aria-label="Sil"></button></div>`;
    card.querySelector('.tplcat').textContent = new Date(e.updated).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' });
    card.querySelector('.tplname').textContent = k.title;
    card.querySelector('.tplcount').textContent = meta;
    card.querySelector('.libsub').textContent = [k.subtitle, k.composer].filter(Boolean).join(' · ');
    const paper = card.querySelector('.tplpaper');
    const cached = libPreviews.get(`${e.id}:${e.updated}`);
    if (cached != null) paper.innerHTML = cached; else pending.push({ e, d, paper });
    card.onclick = async ev => {
      const a = ev.target.closest('[data-a]')?.dataset.a;
      if (!a) return;
      if (a === 'open') { openPiece(e.id); $('library').close(); }
      if (a === 'rename') {
        const t = await ask({ title: 'Eserin adı', input: d.title || 'Adsız', ok: 'Kaydet' });
        if (t && t.trim()) {
          if (e.id === docId) { pushUndo(); doc.title = t.trim(); changed(); }
          else { d.title = t.trim(); const u = Lib.loadUndo(e.id); Lib.saveDoc(library, e.id, d, u.undo, u.redo); }
          renderLibrary();
        }
      }
      if (a === 'copy') { const c = JSON.parse(JSON.stringify(d)); c.title = (d.title || 'Adsız') + ' (kopya)'; addPiece(c); renderLibrary(); toast('Kopyası oluşturuldu ve açıldı'); }
      if (a === 'pdf') { $('library').close(); printPiece(printCopy(e.id === docId ? doc : d)); }
      if (a === 'del') {
        if (!(await ask({ title: 'Eser silinsin mi?', text: `"${d.title || 'Adsız'}" kalıcı olarak silinecek. Bu geri alınamaz.`, ok: 'Sil', danger: true }))) return;
        Lib.deleteDoc(library, e.id);
        for (const key of [...libPreviews.keys()]) if (key.startsWith(e.id + ':')) libPreviews.delete(key);
        if (e.id === docId) {
          if (library.length) openPiece(library.slice().sort((a, b) => b.updated - a.updated)[0].id);
          else { docId = null; newPiece(); }
        }
        renderLibrary();
      }
    };
    list.appendChild(card);
  }
  if (!items.length) list.insertAdjacentHTML('beforeend', `<p class="libempty">${q.trim() ? 'Eşleşen eser yok.' : 'Henüz eser yok. Yeni eser ya da Şablonlar ile başlayın.'}</p>`);
  fillIcons(list);
  // önizlemeler sırayla çizilir (açılış takılmasın); pencere yeniden çizilirse eski dolum durur
  const step = () => {
    if (token !== libFillToken) return;
    const t0 = performance.now();
    while (pending.length && performance.now() - t0 < 20) { const p = pending.shift(); p.paper.innerHTML = libPreview(p.e, p.d); }
    if (pending.length) setTimeout(step, 0);
  };
  setTimeout(step, 0);
}
function openLibrary(tab = 'home') {
  if (veri) pauseVeri(); if (rhythm) stopRhythm(); if (calib) stopCalib(false); if (wlib) stopWlib();
  finalizeGroup();
  libTab = tab === 'lib' ? 'lib' : 'home';
  $('libSearch').value = '';
  renderLibrary();
  if (!$('library').open) $('library').showModal();
  $('libList').scrollTop = 0;
}
$('libBtn').onclick = () => openLibrary('home');
$('libSearch').oninput = () => renderLibrary();
$('libSearch').onkeydown = e => { if (e.key === 'Enter') e.preventDefault(); };
$('library').querySelector('.libsort').onclick = ev => { const b = ev.target.closest('button[data-sort]'); if (b) { libSort = b.dataset.sort; renderLibrary(); } };
$('homeNew').onclick = () => { $('library').close(); openNewDlg(); };
$('homeImport').onclick = () => $('fileInput').click();
// Yardım sekmesi: konu kartları; her biri ilgili pencereyi açar
const HELP_CARDS = [
  ['Başlangıç', 'Kısa tanıtım', 'Üç adımda yazmayı, düzeltmeyi ve çalmayı gösterir.', () => openIntro(false)],
  ['Yazma', 'Nasıl yazılır?', 'Notayı, arızayı, sus ve işaretleri kalemle nasıl yazacağınız.', () => $('help').showModal()],
  ['Tanıma', 'Kendini tanıt', 'Tanımayı el yazınıza göre ayarlar; birkaç dakika sürer.', () => openCalibIntro(false)],
  ['Defter', 'Eserleriniz', 'Ana Sayfa son dört eseri, Kütüphane hepsini alfabetik gösterir.', () => goTab('lib')],
  ['Başlamak', 'Şablonlar', 'Yaylı dörtlüsünden senfoni orkestrasına hazır partisyon kadroları.', () => goTab('tpl')],
  ['Paylaşma', 'Dışa aktarma', 'PDF, MusicXML, MuseScore ve MIDI: ⋮ Menü → Bu eser.', () => $('help').showModal()],
];
function openHelpHome() {
  $('helpCards').innerHTML = HELP_CARDS.map((c, i) => `<button type="button" class="hcard" data-i="${i}"><svg class="hstaff" viewBox="0 0 300 52" preserveAspectRatio="none" aria-hidden="true">${[0, 1, 2, 3, 4].map(k => `<line x1="0" x2="300" y1="${12 + k * 7}" y2="${12 + k * 7}"/>`).join('')}</svg><span class="tplcat">${htmlEsc(c[0])}</span><b class="tplname">${htmlEsc(c[1])}</b><span class="hdesc">${htmlEsc(c[2])}</span></button>`).join('');
  $('homeHelp').showModal();
}
$('helpCards').onclick = ev => { const b = ev.target.closest('.hcard'); if (!b) return; $('homeHelp').close(); HELP_CARDS[+b.dataset.i][3](); };
$('helpIntro').onclick = () => { $('homeHelp').close(); openIntro(false); };
$('helpAll').onclick = () => { $('homeHelp').close(); $('help').showModal(); };

// ---------- PDF (dosya) ve yazdırma ----------
let pdfBusy = false;
/** Baskı kopyası: çok partili eserde yazım payı (eksik ölçülerdeki boş yer) kaldırılır, ölçüler sıkı dizilir */
function printCopy(d) {
  if (!isMultiDoc(d) || !settings.fixedSpacing) return d;
  const c = JSON.parse(JSON.stringify(d));
  respaceSystem(c, Math.max(...c.staves.map((_, si) => zonesFor(c, si).musicStart)), courtesyAccs(c), { slack: false });
  return c;
}
async function printPiece(d) {
  if (pdfBusy) return;
  finalizeGroup();
  pdfBusy = true;
  try {
    toast('PDF hazırlanıyor…');
    const paper = settings.paperPdf && settings.paper !== DEFAULT_PAPER ? themeById(settings.paper) : null;
    const blob = await makePdf(d, $('print'), (i, n) => { if (n > 1) toast(`PDF hazırlanıyor… sayfa ${i + 1} / ${n}`); }, paper);
    const pdfName = ((d.title || 'nota') + (d.partLabel ? ' - ' + d.partLabel : '')).replace(/[\\/:*?"<>|]+/g, '_') + '.pdf';
    if (Yerel.isNative()) { await nativeOut(pdfName, blob); return; }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = pdfName;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
    toast('PDF indirildi (İndirilenler klasörü)');
  } catch (e) {
    console.error(e);
    toast('PDF hazırlanamadı: ' + (e && e.message || e), true);
  } finally { pdfBusy = false; }
}
/** Tarayıcının yazdırma penceresi (bilgisayarda yazıcıya göndermek için) */
function printWindow(d) {
  finalizeGroup();
  printDoc(d, $('print'));
  document.body.classList.add('printing');
  const done = () => { document.body.classList.remove('printing'); $('print').innerHTML = ''; window.removeEventListener('afterprint', done); };
  window.addEventListener('afterprint', done);
  setTimeout(() => window.print(), 50);
}
function newId() { return 's' + (doc.nextId++); }

// Tanıma kaydı (cihazda): her tanıma (mürekkebiyle) ve sonradan yapılan her düzeltme.
// Tanınan her sembol, kendisini üreten tanımanın kimliğini (rid) taşır; düzeltmeler bu kimlikle kaydedilir.
// Böylece "tanıyıcı X dedi, kullanıcı Y'ye çevirdi" çiftleri çıkar. Kayıt bellekte tutulur, 1 sn sonra diske yazılır.
// Boyut sınırı (en eskiler silinir): IndexedDB'de ~8 MB ≈ 3000 tanıma; localStorage'a düşülmüşse ~1,5 MB.
const REC_MAX_CHARS = usingIndexedDB() ? 8000000 : 1500000;
const recLog = store.get('nd.reclog', []);
let recChars = recLog.reduce((a, e) => a + JSON.stringify(e).length + 1, 0), recTimer = 0;
function saveRecLog() {
  clearTimeout(recTimer); recTimer = 0;
  if (!store.set('nd.reclog', recLog)) { recLog.splice(0, Math.ceil(recLog.length / 2)); store.set('nd.reclog', recLog); }
}
function logRec(entry) {
  try {
    const e = { t: Date.now(), system: doc.system, zoom: settings.zoom, ...entry };
    if (veri) veriLog(e);
    recLog.push(e);
    recChars += JSON.stringify(e).length + 1;
    while (recChars > REC_MAX_CHARS && recLog.length > 50) {
      for (const x of recLog.splice(0, Math.ceil(recLog.length / 10))) recChars -= JSON.stringify(x).length + 1;
    }
    if (!recTimer) recTimer = setTimeout(saveRecLog, 1000);
  } catch { /* kayıt tutulamadı */ }
}
let ridSeq = 0;
const newRid = () => 'r' + Date.now().toString(36) + (ridSeq++).toString(36);
/** Sembolün kısa tanımı (kayıt için): tür, süre, nokta, perdeler/arızalar, tür ayrıntıları */
function symDesc(s) {
  if (!s) return null;
  const d = { type: s.type };
  if (s.dur) d.dur = s.dur;
  if (s.dots) d.dots = s.dots;
  if (s.heads) d.heads = s.heads.map(h => h.p + (h.acc ? ':' + h.acc : ''));
  if (s.graces && s.graces.length) d.graces = s.graces.length;
  if (s.orn) d.orn = s.orn;
  if (s.ornAcc) d.ornAcc = { ...s.ornAcc };
  if (s.artic) d.artic = s.artic.join('+');
  if (s.kind) d.kind = s.kind;
  if (s.type === 'timesig') { d.num = s.num; d.den = s.den; }
  if (s.type === 'keysig') d.accs = s.accs.map(a => a.p + ':' + a.acc);
  if (s.beam) d.beam = true;
  if (s.tie) d.tie = true;
  return d;
}
/** Kullanıcının tanınmış bir sembolde yaptığı değişikliği kaydet */
function logFix(s, action, before, after, extra = {}) {
  if (!s || !s.rid) return;
  if (after && JSON.stringify(before) === JSON.stringify(after)) return;
  logRec({ kind: 'fix', rid: s.rid, id: s.id, action, from: before, to: after || null, ...extra });
}

// Sabit nota aralığı: yalnız değişen satırlar dizilir (eski belgeler açılınca kendiliğinden değişmez).
// Belgenin son hâlindeki satır imzaları belge nesnesine göre tutulur; geri al / aç yeni nesne verir, ilk çizimde kaydedilir.
const spaceSigs = new WeakMap();
function spacingSigs() {
  const courtesy = courtesyAccs(doc);
  return doc.staves.map((_, si) => rowSignature(doc, si, zonesFor(doc, si).musicStart, courtesy));
}
function fixSpacing(all = false) {
  if ((!settings.fixedSpacing && !all) || rhythm || calib || wlib || tempVeri()) return false;
  const old = spaceSigs.get(doc);
  if (!old && !all) return false;
  const courtesy = courtesyAccs(doc);
  if (isMultiDoc(doc)) { // çok partili: bütün porteler birlikte, aynı vuruş aynı sütunda
    const starts = doc.staves.map((_, si) => zonesFor(doc, si).musicStart);
    if (!all && doc.staves.every((_, si) => old[si] === rowSignature(doc, si, starts[si], courtesy))) return false;
    return respaceSystem(doc, Math.max(...starts), courtesy);
  }
  let moved = false;
  doc.staves.forEach((_, si) => {
    const start = zonesFor(doc, si).musicStart;
    if (all || old[si] !== rowSignature(doc, si, start, courtesy)) moved = respaceRow(doc, si, start, courtesy) || moved;
  });
  return moved;
}

// Nota alanı satır başı alanlarının (donanım genişledikçe) sağında kalsın: gerekirse satırın notalarını sağa kaydır.
function normalizeLayout() {
  const courtesy = courtesyAccs(doc);
  // çok partili eserde porteler aynı miktarda kayar (sütunlar bozulmasın): en çok gereken kadar
  const multiDoc = isMultiDoc(doc);
  const needs = [];
  const shifts = [];
  doc.staves.forEach((_, si) => {
    const z = zonesFor(doc, si);
    const syms = doc.symbols.filter(s => s.staff === si);
    if (si === 0) {
      // satır başındaki ölçü işareti ölçü alanının ortasına
      const firstNote = Math.min(Infinity, ...syms.filter(s => s.type === 'note' || s.type === 'rest').map(s => s.x));
      for (const t of syms.filter(s => s.type === 'timesig' && s.x < firstNote && s.x < z.musicStart + 3)) t.x = (z.timeStart + z.timeEnd) / 2;
    }
    const music = syms.filter(s => !isHeaderKeysig(s) && !(s.type === 'timesig' && si === 0 && s.x < z.musicStart));
    if (!music.length) return;
    const left = s => s.type === 'note' ? s.x - 0.62 - (courtesy.has(s.id) ? 2.3 : s.heads.some(h => h.acc) ? 1.5 : 0.2) - (s.graces ? s.graces.length * 1.35 + 0.6 : 0) : s.type === 'slur' ? Infinity : s.x - 0.6;
    const need0 = z.musicStart + 0.4 - Math.min(...music.map(left));
    needs.push(need0);
    shifts.push([si, music, need0]);
  });
  const maxNeed = Math.max(0, ...needs);
  for (const [si, music, need0] of shifts) {
    const need = multiDoc ? maxNeed : need0;
    if (need > 0.01) {
      for (const s of music) {
        s.x += need;
        if (s.endX != null) s.endX += need;
        if (s.ink) s.ink = s.ink.map(st => st.map(([x, y]) => [x + need, y]));
      }
      pendingAcc.forEach(p => { if (p.staff === si) p.x += need; });
    }
  }
}

// Sağa kaydırılınca satır başı solda sabit: sayfa koordinatını satır başı koordinatına çevir
function scrollOffset() { return sheet.scrollLeft / S(); }
function headerPoint(lp, staff) {
  const z = layouts[staff] && layouts[staff].zones;
  const off = scrollOffset();
  if (z && off > 0 && lp.x - off < z.musicStart) return { x: lp.x - off, y: lp.y, header: true };
  return lp;
}
// Dönem kâğıdı: doku, notanın üstünde ekranı kaplayan sabit bir katmandır (body::after, çarpma karışımı).
// Kâğıdın kendisi düz renktir; böylece satır başının örtüsü de düz renk olur ve doku her yerde kesintisizdir.
// (Önceki çözüm satır başına kaydırmayla güncellenen SVG deseni koyuyordu; tablette her kaydırmada yeniden çiziliyordu.)
// Dokunun resmi (textureBitmap) bir kez çizilir: bellekte, seçili tema için cihazda da saklanır (açılışta yeniden çizilmez).
const paperTexCache = new Map(); // `${id}|${px}` → Promise<dataURL>
function paperTexture(t, px) {
  const key = `${t.id}|${px}|v2`;
  if (!paperTexCache.has(key)) {
    const saved = store.get('nd.papertex', null);
    paperTexCache.set(key, saved && saved.key === key ? Promise.resolve(saved.url)
      : textureBitmap(t, px).then(url => { if (url && px > 300) store.set('nd.papertex', { key, url }); return url; }));
  }
  return paperTexCache.get(key);
}
function loadPaperTexture() {
  const root = document.documentElement, t = themeById(settings.paper);
  root.style.removeProperty('--paper-tex-size');
  if (!root.dataset.tex) return;
  const px = Math.round(PAPER_TILE * Math.min(2, window.devicePixelRatio || 1));
  paperTexture(t, px).then(url => {
    if (!url || themeById(settings.paper) !== t || !root.dataset.tex) return;
    root.style.setProperty('--paper-tex', `url("${url}")`);
    root.style.setProperty('--paper-tex-size', `${PAPER_TILE}px`);
  }).catch(() => {});
}
function updateHeads() {
  hsvg.classList.toggle('scrolled', sheet.scrollLeft > 0);
  // yalnız görünen kısım çizilir: görünüm çizilmiş pencerenin kıyısına yaklaştıysa yeniden çiz;
  // tek portede görünen yerde anahtar ya da donanım değiştiyse satır başını da
  const off = scrollOffset(), vw = sheet.clientWidth / S();
  // dikeyde de (çok partili eser): yalnız görünen porteler ve bir ekran üstü/altı çizilir
  const top = sheet.scrollTop / (SYS_H * S()), vh = sheet.clientHeight / (SYS_H * S());
  const nearEdge = drawnView && (!drawnView.fullX && (off < drawnView.x0 + vw * 0.3 && drawnView.x0 > 0 || off + vw > drawnView.x1 - vw * 0.3) ||
    (drawnView.r0 != null && (top < drawnView.r0 + vh * 0.3 && drawnView.r0 > 0 || top + vh > drawnView.r1 - vh * 0.3)));
  // görünen yer çizilmiş pencerenin dışına taştıysa hemen; yalnız kıyıya yaklaştıysa ya da satır başı değiştiyse
  // kaydırma durunca çiz: kaydırma sırasındaki her yeniden çizim büyük partisyonda (özellikle uzak ölçekte) takılıyordu
  const outside = drawnView && (!drawnView.fullX && (off < drawnView.x0 && drawnView.x0 > 0 || off + vw > drawnView.x1) ||
    (drawnView.r0 != null && (top < drawnView.r0 && drawnView.r0 > 0 || top + vh > drawnView.r1 + 1)));
  if (outside) {
    clearTimeout(headIdle); headIdle = 0;
    if (!headRaf) headRaf = requestAnimationFrame(() => { headRaf = 0; render(true); });
    return;
  }
  if (headRaf) return;
  if (nearEdge || (headSig != null && headSigAt(headerX()) !== headSig)) {
    clearTimeout(headIdle);
    headIdle = setTimeout(() => { headIdle = 0; if (!headRaf) refreshView(); }, 140);
  }
}
let headIdle = 0;
/** Kaydırma durdu: pencere kıyısındaysa yeniden çiz, değilse yalnız satır başını yenile */
function refreshView() {
  const off = scrollOffset(), vw = sheet.clientWidth / S();
  const top = sheet.scrollTop / (SYS_H * S()), vh = sheet.clientHeight / (SYS_H * S());
  const nearEdge = drawnView && (!drawnView.fullX && (off < drawnView.x0 + vw * 0.3 && drawnView.x0 > 0 || off + vw > drawnView.x1 - vw * 0.3) ||
    (drawnView.r0 != null && (top < drawnView.r0 + vh * 0.3 && drawnView.r0 > 0 || top + vh > drawnView.r1 - vh * 0.3)));
  if (nearEdge) render(true);
  else if (headSig != null && headSigAt(headerX()) !== headSig) renderHeads();
}
// satır başında anahtar/donanım ya da parti adı değişti ama çizili pencere yetiyor: yalnız satır başları yeniden çizilir
// (uzak ölçekte kaydırırken her anahtar değişiminde bütün partisyon yeniden çiziliyordu)
function renderHeads() {
  if (!drawCache || drawCache.doc !== doc || drawCache.symbols !== doc.symbols || !drawCache.layouts || !drawnView) return render(true);
  headSig = headSigAt(headerX());
  const v = { x0: -1e9, x1: -1e9, r0: drawnView.r0, r1: drawnView.r1 };
  const res = eventsScope(() => renderSheet(doc, widthSpaces(), { view: v, selected, multi, headerAt: doc.staves.map(() => headerX()),
    measureNos: drawCache.mnos, cache: drawCache, reuse: true }));
  headsG.innerHTML = res.heads;
}
// çizilen pencere: görünen ekranın bir ekran solu ile bir ekran sağı (porte aralığı)
let drawnView = null;
function viewWindow() {
  const vw = sheet.clientWidth / S(), x0 = scrollOffset();
  const v = { x0: x0 - vw, x1: x0 + 2 * vw };
  // pencere eserin büyük kısmını tutuyorsa (uzak ölçek ya da kısa eser) bütün eser bir kez çizilir: kaydırınca yeniden çizilmez
  const W = widthSpaces();
  if (v.x1 - v.x0 >= 0.6 * W) { v.x0 = -1; v.x1 = W + 1; v.fullX = true; }
  if (isMultiDoc(doc)) { // satır (porte) aralığı: görünenin bir ekran üstü ve altı
    const top = sheet.scrollTop / (SYS_H * S()), vh = sheet.clientHeight / (SYS_H * S());
    v.r0 = Math.max(0, Math.floor(top - vh) - 1); v.r1 = Math.ceil(top + 2 * vh) + 1;
  }
  return v;
}
// tek porte: satır başının gösterdiği yer (görünen ilk nota alanı) ve oradaki anahtar/donanım
let headSig = null, headRaf = 0;
// kaydırırken her olayda bütün semboller taranmasın: son çizimdeki anahtar, donanım ve ölçü işaretleri (render'da yenilenir)
let headDoc = null;
const hdoc = () => (headDoc && headDoc.of === doc ? headDoc.d : doc);
function headerX() { const z = zonesFor(hdoc(), 0); return scrollOffset() + z.musicStart; }
function headSigAt(x) {
  const d = hdoc();
  // çok partili eserde bütün portelerin anahtarı/donanımı ve parti adlarının kısalıp kısalmadığı
  const sig = si => { const k = keysigAt(d, si, x); return clefAt(d, si, x) + '|' + (k ? k.id + JSON.stringify(k.accs) : ''); };
  if (!isMultiDoc(doc)) return sig(0);
  return doc.staves.map((_, si) => sig(si)).join('/') + (x > zonesFor(d, 0).musicStart + 0.5 ? '>' : '');
}
// tek porte: yazılan grup görünümün sağ dörtte birine düştüyse görünüm kendiliğinden sağa kayar
function followWriting(strokes) {
  const xs = strokes.flat().map(p => p.x);
  if (!xs.length) return;
  // sabit aralıkta yazılan sembol kalemin değdiği yerden sola dizilmiş olabilir: son sembole göre
  const px = (settings.fixedSpacing ? Math.min(Math.max(...xs), lastX() + 2) : Math.max(...xs)) * S();
  // sembol görünen alanın solunda (satır başının altında ya da ekran dışında) kaldıysa geri kaydır: kısa eserde
  // görünüm sağa kaydırılmışken yazılan nota sabit aralıkla satırın başına dizilip görünmüyordu (veri toplama)
  const head = zonesFor(doc, 0).musicStart * S();
  if (px < sheet.scrollLeft + head + 2 * S()) sheet.scrollTo({ left: Math.max(0, px - sheet.clientWidth * 0.6), behavior: 'smooth' });
  else if (px > sheet.scrollLeft + sheet.clientWidth * 0.75) sheet.scrollTo({ left: Math.max(0, px - sheet.clientWidth * 0.4), behavior: 'smooth' });
}
function lastX() { return Math.max(0, ...doc.symbols.map(s => s.endX != null ? s.endX : s.x)); }
sheet.addEventListener('scroll', updateHeads, { passive: true });

let toastTimer = null;
// uygulamanın kendi onay ve ad sorma penceresi (tarayıcının gri confirm/prompt kutuları yerine).
// input verilirse yazılan metni (vazgeçilirse null), verilmezse true/false döndürür.
function ask({ title, text = '', ok = 'Tamam', cancel = 'Vazgeç', danger = false, input = null }) {
  return new Promise(resolve => {
    let d = byId('askDlg');
    if (!d) { d = document.createElement('dialog'); d.id = 'askDlg'; d.className = 'askdlg'; document.body.appendChild(d); }
    d.innerHTML = `<form method="dialog" class="menu askbox"><h2></h2>${text ? '<p></p>' : ''}${input !== null ? '<input id="askIn" type="text" lang="tr" autocomplete="off">' : ''}
      <div class="buttons"><button value="cancel" type="submit"></button><button value="ok" type="submit" class="${danger ? 'danger-primary' : 'primary'}"></button></div></form>`;
    d.querySelector('h2').textContent = title;
    if (text) d.querySelector('p').textContent = text;
    const [bc, bo] = d.querySelectorAll('.buttons button');
    bc.textContent = cancel; bo.textContent = ok;
    const inp = d.querySelector('#askIn');
    if (inp) { inp.value = input; inp.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); d.close('ok'); } }; }
    d.returnValue = '';
    d.onclose = () => { const yes = d.returnValue === 'ok'; resolve(inp ? (yes ? inp.value : null) : yes); };
    d.showModal();
    if (inp) { inp.focus(); inp.select(); } else (danger ? bc : bo).focus(); // silmede Enter yanlışlıkla silmesin
  });
}
function toast(msg, bad = false) {
  const t = $('toast');
  t.textContent = msg;
  t.classList.toggle('bad', bad);
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), bad ? 2600 : 1400);
}

// ---------- çizim ----------
// Porte satırları ekrandan uzun olabilir: en sağdaki sembolün 14 aralık ötesine kadar uzar.
function sheetWidthPx() {
  let maxX = 0;
  for (const sym of doc.symbols) if (sym.x > maxX) maxX = sym.x;
  // her zaman ekranın en az iki katı genişlik: yana kaydırılacak yer olsun
  // tek portede sağda her zaman yazacak yer kalsın (ekranın çoğu kadar)
  return Math.max(sheet.clientWidth * 2, Math.ceil((maxX + 14) * S()) + (isScroll(doc) ? Math.round(sheet.clientWidth * 0.8) : 0));
}
function widthSpaces() { return sheetWidthPx() / S(); }

/** İlk portenin üst çizgisinin üstündeki çizimin satır payını (STAFF_TOP) aşan kısmı (aralık) */
function topOverflow(lay) {
  let minY = 0;
  if (lay) for (const g of lay.geoms.values()) if (g.box && g.box.minY < minY) minY = g.box.minY;
  return Math.max(0, -minY - STAFF_TOP + 0.5);
}
/** Yazılan sesin numarası: 2. ses düğmesi kaydırmalı eserde (tek ya da çok partili) geçerli */
function curVoice() { return voice2Mode && voiceDoc(doc) ? 2 : 1; }
function updateVoiceBtn() {
  const on = voiceDoc(doc);
  $('voiceBtn').hidden = !on;
  if (!on && voice2Mode) voice2Mode = false;
  $('voiceBtn').classList.toggle('active', voice2Mode);
}
// Yalnız kaydırmayla gelen yeniden çizimde (belge değişmedi) yerleşim, ölçü denetimi ve ölçü numaraları önceki
// çizimden alınır: büyük partisyonda her kaydırmada bütün eser yeniden hesaplanıyordu
let drawCache = null;
let zoomShown = null, zoomTimer = 0, zoomScroll = null; // ölçek önizlemesi (aşağıda previewZoom)
function render(viewOnly = false) {
  updateVoiceBtn();
  viewRows = null;
  if (settings.zoom < ZOOM_MIN && settings.zoom < zoomMin()) settings.zoom = zoomMin(); // tek porteli esere geçince ya da ekran büyüyünce
  if (!spaceSigs.has(doc)) spaceSigs.set(doc, spacingSigs());
  const s = S();
  const w = sheetWidthPx();
  // ikinci ve sonraki güfte kıtaları son satırın altına taşar: sayfa o kadar uzar
  const nv = verseCount(doc);
  viewRows = null;
  const h = (rowsNow().staffAt.length * SYS_H + (nv >= 2 ? (nv - 1) * VERSE_GAP + 0.6 : 0)) * s;
  svg.setAttribute('width', w);
  svg.setAttribute('height', h);
  msvg.setAttribute('width', w);
  msvg.setAttribute('height', h);
  hsvg.setAttribute('width', Math.min(w, sheet.clientWidth)); // satır başı solda: kaydırma alanını büyütmesin
  hsvg.setAttribute('height', h);
  hsvg.style.marginBottom = -h + 'px';
  if (zoomShown != null) { // CSS ile gösterilen ölçek önizlemesi biter: kaydırma yeni boyutta yerine konur
    const sc = zoomScroll;
    zoomShown = null; zoomScroll = null; clearTimeout(zoomTimer);
    stage.style.transform = '';
    if (sc) { sheet.scrollLeft = sc[0]; sheet.scrollTop = sc[1]; }
  }
  scaleG.setAttribute('transform', `scale(${s})`);
  mscaleG.setAttribute('transform', `scale(${s})`);
  hscaleG.setAttribute('transform', `scale(${s})`);
  const special = !!(rhythm || calib || wlib || tempVeri());
  const scroll = isScroll(doc) && !special;
  headDoc = { of: doc, d: { ...doc, symbols: doc.symbols.filter(x => x.type === 'clef' || x.type === 'keysig' || x.type === 'timesig') } };
  headSig = scroll ? headSigAt(headerX()) : null;
  drawnView = viewWindow();
  const ckey = [special, scroll, !!settings.autoBars, doc.symbols.length, doc.staves.length].join('|');
  const reuse = viewOnly && !!drawCache && drawCache.doc === doc && drawCache.symbols === doc.symbols && drawCache.key === ckey;
  // ölçü numaraları ve ölçü denetimi aynı partisyon olaylarını kullanır (bir kez hesaplanır)
  const res = eventsScope(() => {
    if (!reuse) drawCache = { doc, symbols: doc.symbols, key: ckey, mnos: scroll ? measureNumbers(doc) : null };
    return renderSheet(doc, widthSpaces(), { view: drawnView, selected, showInk: settings.showInk, checkMeasures: !special, guide: settings.autoBars && !special, multi,
      headerAt: scroll ? doc.staves.map(() => headerX()) : null, measureNos: drawCache.mnos, cache: drawCache, reuse });
  });
  document.body.classList.toggle('scrollmode', scroll);
  $('addStaff').parentElement.hidden = scroll;
  $('toScroll').hidden = isScroll(doc);
  $('partsBtn').hidden = !isScroll(doc);
  layouts = res.layouts;
  // ilk portenin üstüne taşan işaretler (senyö, coda, 1./2. son, yay, yazı) künyenin ya da araç çubuğunun altında
  // kalmasın: gerektiği kadar üst boşluk (dokunma koordinatları porte resminin ekrandaki yerinden hesaplanır)
  stage.style.marginTop = (p => (p > 0 ? Math.round(p * s) + 'px' : ''))(topOverflow(layouts[0]));
  let extra = '';
  for (const pa of pendingAcc) {
    extra += `<g style="color:var(--pending)" transform="translate(0 ${rowY(pa.staff) + STAFF_TOP})">${accidentalSvg(pa.acc, pa.x - 0.5, pa.y)}</g>`;
  }
  for (const pg of pendingGrace) {
    extra += `<g style="color:var(--pending)" fill="currentColor" stroke="currentColor" transform="translate(0 ${rowY(pg.staff) + STAFF_TOP})">` + pg.graces.map((g, i) => {
      const x = pg.x + i * 0.9, y = (8 - g.p) / 2;
      return `<ellipse cx="${x}" cy="${y}" rx="0.42" ry="0.3" transform="rotate(-20 ${x} ${y})" stroke="none"/><line x1="${x + 0.38}" x2="${x + 0.38}" y1="${y - 0.1}" y2="${y - 2.4}" stroke-width="0.1"/>` +
        `<line x1="${x - 0.1}" x2="${x + 0.9}" y1="${y - 0.9}" y2="${y - 1.6}" stroke-width="0.1"/>`;
    }).join('') + '</g>';
  }
  // boş eser: ilk portenin altında soluk bir yazma ipucu (ilk nota ya da sus tanınınca kaybolur)
  // (satır başı katmanında: kaydırınca görünen yerin solunda kalır)
  let hint = '';
  if (!special && !doc.symbols.some(x => x.type === 'note' || x.type === 'rest')) {
    hint = `<text class="emptyhint" x="${zonesFor(doc, 0).musicStart + 1}" y="${STAFF_TOP + 6.6}">Kalemle porteye yazın: nota, sus, arıza, ölçü çizgisi…</text>`;
  }
  musicG.innerHTML = barSelSvg() + res.svg + extra + loopBandSvg();
  headsG.innerHTML = res.heads + hint;
  updateHeads();
  if (selected && !doc.symbols.find(x => x.id === selected)) closeEditor();
  $('title').value = doc.title;
  updateKunyeBar();
  updateTbSub();
}

// ---------- künye ----------
let kunyeShown = null;
function updateKunyeBar() {
  const on = settings.showKunye !== false && hasKunye(doc);
  const html = on ? kunyeHtml(doc, 'kunye') : '';
  if (html !== kunyeShown) { kunyeShown = html; $('kunyeBar').innerHTML = html; }
  if (document.body.classList.contains('kunye-on') !== on) { document.body.classList.toggle('kunye-on', on); requestAnimationFrame(() => render()); }
  updateEndBlock();
}
// ---------- eser sonu: güftenin tamamı, açıklama, telif ----------
let endShown = null;
function updateEndBlock() {
  const html = settings.showKunye !== false ? endHtml(doc) : '';
  if (html === endShown) return;
  endShown = html;
  const el = $('eserSonu');
  el.innerHTML = html; el.hidden = !html;
}
function openEnd() {
  const e = endOf(doc);
  for (const f of END_FIELDS) $('e_' + f).value = e[f];
  $('menu').close();
  $('endDlg').showModal();
}
$('endBtn').onclick = openEnd;
$('eserSonu').onclick = openEnd;
$('endFromNotes').onclick = () => {
  // pencere kapanınca uygulanır: istenmezse Vazgeç ile eski metin kalır
  const t = lyricsTextFromNotes(doc, lyricSeq(doc)), b = $('endFromNotes');
  if (!t) { b.textContent = 'Notalarda söz yok'; setTimeout(() => { b.textContent = 'Notadaki sözlerden doldur'; }, 1800); return; }
  $('e_endLyrics').value = t;
};
$('endApply').onclick = () => {
  const f = {};
  for (const k of END_FIELDS) f[k] = $('e_' + k).value;
  pushUndo(); setEnd(doc, f); changed();
  $('endDlg').close();
};
/** Çubukta eser adının altındaki kısa satır: usûl · yazım sistemi */
function updateTbSub() {
  const k = kunyeOf(doc), t = (k.usul ? k.usul + ' · ' : '') + ((doc.system || 'aeu') === 'aeu' ? 'AEU' : 'Batı');
  const el = $('tbSub'); if (el.textContent !== t) el.textContent = t;
}
function openKunye() {
  const k = kunyeOf(doc);
  for (const f of ['title', 'subtitle', 'usul', 'composer', 'lyricist']) $('k_' + f).value = f === 'title' && k.title === 'Adsız' ? '' : k[f];
  $('menu').close();
  $('kunyeDlg').showModal();
}
$('kunyeBtn').onclick = openKunye;
$('kunyeBar').onclick = openKunye;
$('tbSub').onclick = openKunye;
$('kunyeApply').onclick = () => {
  const f = {};
  for (const k of ['title', 'subtitle', 'usul', 'composer', 'lyricist']) f[k] = $('k_' + k).value;
  pushUndo(); setKunye(doc, f); changed();
  $('kunyeDlg').close();
};

// ---------- partiler (çok partili yazım: Menü → Bu eser → Partiler) ----------
// Her değişiklik hemen uygulanır ve geri alınabilir; pencere açık kalır.
const htmlEsc = v => String(v).replace(/[<>&"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]));
{
  const sel = $('partInstr');
  sel.innerHTML = FAMILIES.map(fm => {
    const list = INSTRUMENTS.filter(i => i.family === fm.id && i.id !== 'melodi');
    return list.length ? `<optgroup label="${htmlEsc(fm.name)}">${list.map(i => `<option value="${i.id}">${htmlEsc(i.name)}</option>`).join('')}</optgroup>` : '';
  }).join('');
  sel.value = 'violin';
}
function partEdit(fn) { pushUndo(); if (fn() === false) { undoStack.pop(); updateUndoButtons(); return; } changed(); fillParts(); }
function fillParts() {
  const parts = doc.parts || [];
  const opts = parts.map(p => `<option value="${p.id}">${htmlEsc(p.name || instrument(p.instr).name)}</option>`).join('');
  const onlyShown = id => parts.every(q => (q.id === id) !== !!q.hidden);
  $('partRows').innerHTML = parts.map((p, i) => `<div class="prow${p.hidden ? ' hid' : ''}" data-part="${p.id}">
    <span class="pinstr">${htmlEsc(instrument(p.instr).name)}</span>
    <input data-pf="name" lang="tr" autocomplete="off" placeholder="ad" value="${htmlEsc(p.name || '')}" aria-label="Ad">
    <input data-pf="abbr" class="abbr" lang="tr" autocomplete="off" placeholder="kısa ad" value="${htmlEsc(p.abbr || '')}" aria-label="Kısa ad">
    <span class="pbtns"><button type="button" data-pact="up" title="Yukarı"${i === 0 ? ' disabled' : ''}>▲</button><button type="button" data-pact="down" title="Aşağı"${i === parts.length - 1 ? ' disabled' : ''}>▼</button>
    <button type="button" data-pact="hide" aria-pressed="${!!p.hidden}"${parts.length < 2 ? ' disabled' : ''}>${p.hidden ? 'Göster' : 'Gizle'}</button>
    <button type="button" data-pact="focus"${parts.length < 2 ? ' disabled' : ''}>${parts.length > 1 && onlyShown(p.id) ? 'Hepsi' : 'Odakla'}</button>
    <button type="button" data-pact="mute" aria-pressed="${!!p.mute}" title="Çalarken sessiz"${parts.length < 2 ? ' disabled' : ''}>Sessiz</button>
    <button type="button" data-pact="solo" aria-pressed="${!!p.solo}" title="Yalnız tek çalınanlar duyulur"${parts.length < 2 ? ' disabled' : ''}>Tek</button>
    <button type="button" data-pact="del" class="danger"${parts.length < 2 ? ' disabled' : ''}>Sil</button></span></div>`).join('');
  $('groupRows').innerHTML = (doc.groups || []).map((g, i) => `<div class="grow" data-group="${i}">
    <select data-gf="kind" aria-label="Ayraç">${GROUP_KINDS.map(k => `<option value="${k.id}"${k.id === g.kind ? ' selected' : ''}>${k.name}</option>`).join('')}</select>
    <select data-gf="first" aria-label="İlk parti">${opts}</select> – <select data-gf="last" aria-label="Son parti">${opts}</select>
    <label class="check"><input type="checkbox" data-gf="bar"${g.bar !== false ? ' checked' : ''}> ölçü çizgisi</label>
    <button type="button" data-gact="del" class="danger">Sil</button></div>`).join('') || '<p class="hint">Grup yok.</p>';
  (doc.groups || []).forEach((g, i) => {
    const row = $('groupRows').querySelector(`[data-group="${i}"]`);
    row.querySelector('[data-gf="first"]').value = g.first;
    row.querySelector('[data-gf="last"]').value = g.last;
  });
  $('groupAdd').disabled = parts.length < 2;
}
function openParts() {
  if (!isScroll(doc)) { toast('Partiler tek porte düzeninde: önce Tek porteye çevir'); return; }
  $('menu').close();
  fillParts();
  $('partsDlg').showModal();
}
$('partsBtn').onclick = openParts;
$('partAdd').onclick = () => {
  const id = $('partInstr').value;
  partEdit(() => { addPart(doc, id); });
  toast(instrument(id).name + ' eklendi');
};
$('partRows').addEventListener('change', e => {
  const f = e.target.dataset.pf, row = e.target.closest('[data-part]');
  if (!f || !row) return;
  const p = doc.parts.find(q => q.id === row.dataset.part);
  if (!p) return;
  const v = e.target.value.trim();
  if ((p[f] || '') === v) return;
  partEdit(() => { p[f] = v; });
});
$('partRows').addEventListener('click', async e => {
  const b = e.target.closest('[data-pact]'), row = e.target.closest('[data-part]');
  if (!b || !row) return;
  const id = row.dataset.part, i = doc.parts.findIndex(q => q.id === id), p = doc.parts[i];
  if (!p) return;
  const act = b.dataset.pact;
  if (act === 'up' || act === 'down') partEdit(() => movePart(doc, id, i + (act === 'up' ? -1 : 1)));
  else if (act === 'hide') partEdit(() => setHidden(doc, id, !p.hidden) || (toast('En az bir parti görünmeli'), false));
  else if (act === 'focus') partEdit(() => { focusPart(doc, id); });
  else if (act === 'mute' || act === 'solo') partEdit(() => { if (p[act]) delete p[act]; else p[act] = true; });
  else if (act === 'del') {
    const ks = new Set(partStaves(doc, id));
    const n = doc.symbols.filter(s => ks.has(s.staff) && !isGlobal(s)).length;
    if (n && !(await ask({ title: 'Parti silinsin mi?', text: `${p.name || instrument(p.instr).name}: ${n} işaret de silinecek (geri alınabilir).`, ok: 'Sil', danger: true }))) return;
    partEdit(() => removePart(doc, id));
  }
});
$('groupAdd').onclick = () => partEdit(() => {
  const ps = doc.parts;
  return !!addGroup(doc, { kind: 'bracket', first: ps[0].id, last: ps[ps.length - 1].id, bar: true });
});
$('groupRows').addEventListener('change', e => {
  const f = e.target.dataset.gf, row = e.target.closest('[data-group]');
  if (!f || !row) return;
  const v = f === 'bar' ? e.target.checked : e.target.value;
  partEdit(() => updateGroup(doc, +row.dataset.group, { [f]: v }));
});
$('groupRows').addEventListener('click', e => {
  const b = e.target.closest('[data-gact="del"]'), row = e.target.closest('[data-group]');
  if (b && row) partEdit(() => removeGroup(doc, +row.dataset.group));
});

/** Döngü bölümünü portenin üstünde renkli bantla göster */
function loopBandSvg() {
  if (!loop.start) return '';
  const syms = loopSymbols();
  if (!syms.length) return '';
  let out = '';
  const byStaff = new Map();
  for (const s of syms) { if (!byStaff.has(s.staff)) byStaff.set(s.staff, []); byStaff.get(s.staff).push(s.x); }
  for (const [st, xs] of byStaff) {
    const x0 = Math.min(...xs) - 0.9, x1 = Math.max(...xs) + 0.9, y = rowY(st) + STAFF_TOP - 3.4;
    out += `<rect class="loopband" x="${x0}" y="${y}" width="${x1 - x0}" height="0.45" rx="0.2"/>`;
  }
  return out;
}
/** Döngü başı ile sonu arasındaki notalar/suslar (okuma sırasında) */
function loopSymbols() {
  const seq = doc.symbols.filter(s => s.type === 'note' || s.type === 'rest').sort((a, b) => a.staff - b.staff || a.x - b.x);
  const i0 = seq.findIndex(s => s.id === loop.start);
  if (i0 < 0) return [];
  let i1 = loop.end ? seq.findIndex(s => s.id === loop.end) : seq.length - 1;
  if (i1 < i0) i1 = seq.length - 1;
  return seq.slice(i0, i1 + 1);
}

// ekrandaki satırlar: çok partili eserde gizli partilerin porteleri çizilmez, alttakiler yukarı kayar
let viewRows = null;
function rowsNow() { if (!viewRows || viewRows.doc !== doc || viewRows.n !== doc.staves.length) viewRows = { doc, n: doc.staves.length, ...staffRows(doc) }; return viewRows; }
/** Portenin satır başı y'si (aralık): gizli portede 0 */
function rowY(k) { const r = rowsNow().row[k]; return Math.max(0, r == null ? k : r) * SYS_H; }
const staffShown = k => rowsNow().row[k] !== -1;
function staffOfY(y) { const at = rowsNow().staffAt; return at[Math.max(0, Math.min(at.length - 1, Math.floor(y / SYS_H)))]; }
function toLocal(pt, staff) { return { x: pt.x, y: pt.y - rowY(staff) - STAFF_TOP }; }

/** Satırdaki yazılı arızaların glif konumları (sapına çizgi çekip yükseltmek için) */
function accMarksFor(staff, lay) {
  const marks = [];
  if (lay) for (const [id, g] of lay.geoms) {
    if (g.type === 'note') for (const a of g.accPos) marks.push({ target: { kind: 'note', id, p: a.p }, acc: a.acc, left: a.x, y: a.y });
    // süsleme arızası (küçük): sapına çizgi çekilerek o da yükseltilir
    if (g.type === 'note') for (const a of g.ornAccPos || []) marks.push({ target: { kind: 'orn', id, slot: a.slot }, acc: a.acc, left: a.x, y: a.y });
    if (g.type === 'keysig') for (const a of g.items) marks.push({ target: { kind: 'keysig', id, p: a.p }, acc: a.acc, left: a.x, y: (8 - a.p) / 2 });
  }
  pendingAcc.forEach((pa, index) => {
    if (pa.staff !== staff) return;
    const w = (ACCS[pa.acc] || { w: 1 }).w;
    marks.push({ target: { kind: 'pending', index }, acc: pa.acc, left: pa.x - 0.5 - w / 2, y: pa.y });
  });
  return marks;
}

/** Şu an yazılan kütüphane/veri toplama örneği donanım ya da ölçü örneği değil mi? */
function noHeaderSample() {
  let it = null;
  if (wlib && wlib.item) it = wlib.item;
  else if (veri && veri.temp && veri.sess && veri.sess.stage === 'guided') { const g = veri.sess.guided; it = g && LIB_ITEMS.find(i => i.id === g.order[g.i]); }
  return !!it && !it.key && !it.time;
}
/** Tanıyıcıya verilecek mevcut sembol bilgisi */
function contextFor(staff) {
  const lay = layouts[staff];
  const notes = [], symbols = [];
  if (lay) {
    const cur = curVoice();
    for (const [id, g] of lay.geoms) {
      // porte başına iki seste öbür sesin nota ve susları yok sayılır (yeni çizgi onlara eklenmez)
      if ((g.type === 'note' || g.type === 'rest') && voiceOf(g.sym) !== cur) continue;
      symbols.push({ id, box: g.box });
      if (g.type !== 'note') continue;
      notes.push({
        id, x: g.sym.x, dur: g.sym.dur, dots: g.sym.dots, beam: g.beamed ? g.sym.beam : null,
        heads: g.heads.map(h => ({ x: h.x, y: h.y, p: h.p, acc: h.acc })),
        ...(g.graceHeads ? { graces: g.graceHeads.map(h => ({ x: h.x, y: h.y, p: h.p })) } : {}),
        hasStem: g.hasStem, stemDir: g.dir, tip: g.hasStem ? { x: g.stemX, y: g.tip } : null, artic: g.sym.artic || [],
        ...(g.sym.orn && g.ornBox ? { orn: g.sym.orn, ornAcc: g.sym.ornAcc || {}, ornBox: g.ornBox } : {}),
      });
    }
  }
  // çok partili eserde partisyon işaretleri (ölçü çizgisi, ölçü işareti, volta) en üst portededir; her porte onları görür
  const multiDoc = isMultiDoc(doc);
  const syms = doc.symbols.filter(s => s.staff === staff || (multiDoc && isGlobal(s)));
  const music = syms.filter(s => s.type === 'note' || s.type === 'rest');
  const boxOf = id => (lay && lay.geoms.get(id) || {}).box;
  return {
    notes, symbols, pd, graceMode,
    system: doc.system || 'aeu',
    headerEnd: lay && lay.zones ? lay.zones.musicStart : CLEF_END,
    zones: lay && lay.zones,
    // örnek portesinde (yazım kütüphanesi, veri toplama örnekleri) donanım/ölçü örneği değilse satır başı alanı yoktur:
    // anahtarın hemen sağına yazılan arıza notanın arızasıdır (veri toplama K-V7F5 13.12: 18 arıza örneğinin hepsi donanım sanıldı)
    firstMusicX: noHeaderSample() ? -Infinity : music.length ? Math.min(...music.map(s => s.x)) : Infinity,
    keysigs: syms.filter(s => s.type === 'keysig').map(s => ({ id: s.id, box: boxOf(s.id) })).filter(k => k.box),
    timesigs: syms.filter(s => s.type === 'timesig').map(s => ({ id: s.id, x: s.x, num: s.num, den: s.den, box: boxOf(s.id) })).filter(t => t.box),
    bars: syms.filter(s => s.type === 'bar').map(s => s.x),
    barsInfo: syms.filter(s => s.type === 'bar').map(s => ({ id: s.id, x: s.x, kind: s.kind })),
    voltas: syms.filter(s => s.type === 'volta').map(s => ({ id: s.id, x: s.x, endX: s.endX, n: s.n })),
    accMarks: accMarksFor(staff, lay),
  };
}

// ---------- kalem girişi ----------
let current = null;     // çizilen çizgi {pts, el, kind}
let group = null;       // bekleyen grup {strokes:[{pts, el}], staff, box}
let groupTimer = null;
let penSeenAt = 0;
let touchScroll = null;
let eraseBatch = null;

function eventPoint(e, rect) {
  return { x: (e.clientX - rect.left) / S(), y: (e.clientY - rect.top) / S() };
}
// Kalemin silgi ucu (buttons 32 / button 5) ya da yan tuşu (S Pen vb.: buttons 2 / button 2).
// Bazı tabletler yan tuşu yalnız kalem havadayken (hover) bildirir: o zaman son havadaki durum da sayılır.
let penBarrelAt = 0; // kalem havadayken yan tuşun basılı görüldüğü son an
function isEraserEvent(e) { return penButtonErase(e, penBarrelAt); }

svg.addEventListener('contextmenu', e => e.preventDefault());

// Giriş kuralı:
//  - kalem ve fare her zaman yazar
//  - dokunma: bu cihazda gerçek kalem algılandıysa kaydırır (avuç içi koruması);
//    algılanmadıysa (pasif kalem ya da kalemin "dokunma" olarak bildirildiği tabletler) yazar.
//  - iki parmak her zaman kaydırır; çok geniş temaslar (avuç içi) yok sayılır.
let penDevice = store.get('nd.penDevice', false);
const touches = new Map(); // dokunma id -> {x, y}
let twoFinger = null;      // iki parmak: kaydırma + yakınlaştırma {cx, cy, z0, d0, px, py}
let touchHintShown = false;

function touchDraws() { return settings.finger || !penDevice; }
// Ekran kilidi: bilek/avuç ekrana değince kaydırma, yakınlaştırma olmasın.
//  - kalem "kalem" olarak bildiriliyorsa: kilitliyken dokunmaların hepsi yok sayılır
//  - kalem "dokunma" olarak bildiriliyorsa: yalnız tek temas yazar; ikinci temas yok sayılır,
//    ama yazan temas daha geniş (avuç) ve yeni gelen daha küçükse (kalem ucu) yazan değiştirilir
const PEN_TOUCH_MS = penTouchBlockMs(IOS); // kalem kalktıktan sonra dokunmaların yok sayıldığı süre
const LOCK_PALM = palmLimits(IOS).lock; // kilitliyken avuç sayılan temas genişliği (px); iPad'de genişlik çap olarak gelir
function contactSize(e) { return (e.width || 1) * (e.height || 1); }
function setLock(on) {
  settings.lock = on; saveSettings();
  document.body.classList.toggle('locked', on);
  const b = $('lockBtn');
  setButton(b, on ? 'lock' : 'unlock');
  b.classList.toggle('on', on);
}
function isPalm(e) { return isPalmTouch(e, IOS); }
function avgY() { let y = 0; for (const t of touches.values()) y += t.y; return y / touches.size; }
function avgX() { let x = 0; for (const t of touches.values()) x += t.x; return x / touches.size; }
function spread() { const [a, b] = [...touches.values()]; return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0; }

// İki parmak hareketi: parmakların altındaki nota noktası parmaklarla birlikte kalır (kaydırma);
// parmaklar açılıp kapanınca porte büyür/küçülür (yakınlaştırma).
const ZOOM_MIN = 14, ZOOM_MAX = 48;
// Çok partili eserde porte boyutu bütün portelerin ekrana sığacağı kadar küçülebilir (eserin tamamını görmek için);
// en küçük 2 px/aralık. Tek porteli eserde yazma ölçeği altına inilmez.
const ZOOM_FLOOR = 2;
function zoomMin() {
  if (!isMultiDoc(doc) || rhythm || calib || wlib || tempVeri()) return ZOOM_MIN;
  const rows = rowsNow().staffAt.length;
  const fit = (sheet.clientHeight - 8) / (rows * SYS_H);
  return Math.max(ZOOM_FLOOR, Math.min(ZOOM_MIN, Math.floor(fit * 4) / 4));
}
// 10'un altında çeyrek adımlarla (tam sayıya yuvarlayınca küçük ölçekte adım takılıyordu)
const roundZoom = z => (z >= 10 ? Math.round(z) : Math.round(z * 4) / 4);
const clampZoom = z => Math.max(zoomMin(), Math.min(ZOOM_MAX, roundZoom(z)));
function startTwoFinger() {
  const r = sheet.getBoundingClientRect();
  const cx = avgX() - r.left, cy = avgY() - r.top, z = S();
  twoFinger = { z0: z, d0: spread() || 1, px: (sheet.scrollLeft + cx) / z, py: (sheet.scrollTop + cy) / z, pinching: false };
}
// Yakınlaştırırken eser her adımda yeniden çizilmez: çizili resim CSS ile büyütülüp küçültülür, hareket durunca
// (ya da parmaklar kalkınca) bir kez yeni ölçekte çizilir. Büyük partisyonda uzak ölçekte her adımın çizimi uzun sürüyordu.
function previewZoom(z, left, top) {
  if (zoomShown == null) zoomShown = S();
  settings.zoom = z;
  const k = z / zoomShown;
  stage.style.transformOrigin = '0 0';
  stage.style.transform = Math.abs(k - 1) < 1e-6 ? '' : `scale(${k})`;
  zoomScroll = [left, top];
  sheet.scrollLeft = left; sheet.scrollTop = top;
  clearTimeout(zoomTimer);
  zoomTimer = setTimeout(commitZoom, 160);
}
function commitZoom() {
  if (zoomShown == null) return;
  render(true); // yerleşim aralık biriminde: ölçek değişince yeniden hesaplanmaz
  saveSettings();
}
function moveTwoFinger() {
  const r = sheet.getBoundingClientRect();
  const cx = avgX() - r.left, cy = avgY() - r.top;
  const ratio = spread() / twoFinger.d0;
  if (!twoFinger.pinching && Math.abs(ratio - 1) > 0.08) twoFinger.pinching = true; // küçük titremeler yakınlaştırmasın
  const z = twoFinger.pinching ? clampZoom(twoFinger.z0 * ratio) : S();
  const left = twoFinger.px * z - cx, top = twoFinger.py * z - cy;
  if (z !== S()) previewZoom(z, left, top);
  else {
    sheet.scrollLeft = left; sheet.scrollTop = top;
    if (zoomShown != null) zoomScroll = [left, top];
  }
}
// bilgisayarda Ctrl + tekerlek
sheet.addEventListener('wheel', e => {
  if (!e.ctrlKey) return;
  e.preventDefault();
  const r = sheet.getBoundingClientRect(), cx = e.clientX - r.left, cy = e.clientY - r.top, z0 = S();
  let z = clampZoom(z0 * (e.deltaY < 0 ? 1.1 : 0.9));
  if (z === z0 && z0 < 10) z = clampZoom(z0 + (e.deltaY < 0 ? 0.25 : -0.25));
  if (z === z0) return;
  const px = (sheet.scrollLeft + cx) / z0, py = (sheet.scrollTop + cy) / z0;
  previewZoom(z, px * z - cx, py * z - cy);
}, { passive: false });

// Kalem olay kaydı (son ~300 olay): cihaza özgü sorunları (ör. iPad'de kaybolan çizgi) görmek için tanıma kaydıyla dışa aktarılır
// Her olay: [zaman, tür, aygıt, kimlik, x, y, basınç, düğmeler, not, temas genişliği, yüksekliği]; not: dokunmaya ne yapıldı
// (avuç / kalem: yok sayıldı, kaydır, 2p: iki parmak, zoom: yakınlaştırma bitti) — iPad parmak hareketleri sorunu (K-V7F5 13.12) için
const inputLog = [];
function logInput(e, note = '') {
  inputLog.push([Date.now() % 1e7, e.type.replace('pointer', ''), (e.pointerType || '?')[0], e.pointerId, Math.round(e.clientX), Math.round(e.clientY),
    Math.round((e.pressure || 0) * 100) / 100, e.buttons, note, Math.round(e.width || 0), Math.round(e.height || 0)]);
  if (inputLog.length > 300) inputLog.splice(0, inputLog.length - 300);
}
/** Son kaydedilen olaya (bu dokunmaya) ne yapıldığını yaz */
function noteInput(id, note) {
  for (let i = inputLog.length - 1; i >= Math.max(0, inputLog.length - 6); i--) if (inputLog[i][3] === id) { inputLog[i][8] = note; return; }
}
// uygulama sürümü (önbellek adı, ör. nd-v149): dışa aktarılan kayıtlarda hangi sürümle yazıldığı görünsün
let appVersion = '';
try { if (self.caches) caches.keys().then(k => { appVersion = k.find(x => /^nd-v\d+/.test(x)) || ''; }).catch(() => {}); } catch { /* önbellek yok */ }
for (const ty of ['pointerdown', 'pointerup', 'pointercancel']) svg.addEventListener(ty, e => logInput(e), true);
// iPadOS/Safari: dokunma olaylarını burada durdur ki sistem hareketleri (çift dokunma algısı, büyüteç, kaydırma)
// kalem çizgisini iptal etmesin (pointercancel). Kaydırma ve yakınlaştırmayı zaten kendimiz yapıyoruz.
for (const ty of ['touchstart', 'touchmove', 'touchend']) svg.addEventListener(ty, e => { if (e.cancelable) e.preventDefault(); }, { passive: false });
svg.addEventListener('dblclick', e => e.preventDefault());
// ölçü sonunda tanıma: araç çubuğu, menü, palet gibi bir düğmeye dokunmak da bekleyen ölçüyü tanır; geri al hariç.
// Parmak/avuç (dokunma) yalnız düğmelerde sayılır: yazarken kâğıdın kenarına değen avuç ölçüyü tanıtmasın (kullanıcı 14.12)
document.addEventListener('pointerdown', e => {
  if (!barPend || svg.contains(e.target) || !e.target.closest || e.target.closest('#undo')) return;
  if (e.pointerType === 'touch' && !e.target.closest('button, select, input, label, a, dialog, [role=button]')) return;
  finalizeGroup();
}, true);
svg.addEventListener('contextmenu', e => e.preventDefault());
document.addEventListener('gesturestart', e => e.preventDefault()); // Safari'nin kendi kıstırma yakınlaştırması

svg.addEventListener('pointerdown', e => {
  armBackTrap();
  if (e.pointerType === 'pen') {
    penSeenAt = Date.now();
    if (!penDevice) { penDevice = true; store.set('nd.penDevice', true); toast('Kalem algılandı — kalemle yazın, parmakla kaydırın'); }
  }
  if (e.pointerType === 'touch' && settings.lock) {
    // kilitli: kaydırma ve yakınlaştırma yok
    if (penDevice && !settings.finger) return;
    if (isPalm(e) || e.width > LOCK_PALM || e.height > LOCK_PALM || Date.now() - penSeenAt < PEN_TOUCH_MS) return;
    if (current) {
      // ikinci temas: yazan temas avuçsa (daha geniş) onu iptal edip kalem ucuyla devam et; değilse yok say
      if (current.touch && current.size > 2 * contactSize(e)) { current.el.remove(); current = null; }
      else return;
    }
  } else if (e.pointerType === 'touch') {
    if (isPalm(e)) { noteInput(e.pointerId, 'avuç'); return; }
    if (Date.now() - penSeenAt < PEN_TOUCH_MS) { noteInput(e.pointerId, 'kalem'); return; }
    touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    try { svg.setPointerCapture(e.pointerId); } catch { /* sentetik olay */ }
    if (touches.size >= 2) {
      // iki parmak: yarım kalan dokunma çizgisini iptal edip kaydır
      if (current && current.touch) { current.el.remove(); current = null; }
      touchScroll = null;
      startTwoFinger();
      noteInput(e.pointerId, '2p');
      return;
    }
    if (!touchDraws()) {
      noteInput(e.pointerId, 'kaydır');
      touchScroll = { id: e.pointerId, x: e.clientX, y: e.clientY, left: sheet.scrollLeft, top: sheet.scrollTop, t0: Date.now() };
      if (mode === 'select' && !sozMode) {
        const ts = touchScroll, pt0 = eventPoint(e, svg.getBoundingClientRect());
        ts.hold = setTimeout(() => {
          if (touchScroll !== ts || Math.abs(sheet.scrollTop - ts.top) + Math.abs(sheet.scrollLeft - ts.left) > 8) return;
          touchScroll = null;
          openTextAt(pt0);
        }, 550);
      }
      return;
    }
    if (!touchHintShown && !settings.finger) { touchHintShown = true; toast('Dokunarak yazılıyor — kaydırmak için iki parmak kullanın'); }
  }
  // önceki kalem çizgisinin kalkış olayı kaybolmuşsa (iPad'de olabiliyor) onu bitir, yenisini kaçırma
  if (current && e.pointerType === 'pen' && !current.touch) { logInput(e, 'kayıp kalkış'); finishCurrent(); }
  if (current) return;
  e.preventDefault();
  ensureAudio();
  const rect = svg.getBoundingClientRect();
  const pt = eventPoint(e, rect);
  if (palArmed && !isEraserEvent(e)) { placeMark(paletteItem(palArmed), pt); return; } // paletten seçili işaret

  if (sozMode && !isEraserEvent(e)) { sozTap(pt); return; }

  if (mode === 'select') {
    if (pasteArmed) { pasteAt(pt); return; }
    try { svg.setPointerCapture(e.pointerId); } catch { /* sentetik olay */ }
    // seçili ölçülerin bandından tutulursa: yana sürükleyerek taşı (nota başından dikey sürükleme perde olur)
    if (barOn() && onBarGrip(pt)) {
      current = { id: e.pointerId, rep: true, x0: pt.x, box: barSelBox(), n: 0, rect, el: document.createElementNS(NS, 'g') };
      inkG.appendChild(current.el);
      return;
    }
    if (barOn() && barSel.cut && inBarSel(pt)) { // kısmi seçim: kement seçimi gibi taşınır
      current = { id: e.pointerId, selMove: true, x0: pt.x, y0: pt.y, tap: pt, nh: noteHeadAt(pt), rect, el: null };
      return;
    }
    if (barOn() && inBarSel(pt)) {
      current = { id: e.pointerId, meas: true, x0: pt.x, y0: pt.y, tap: pt, nh: noteHeadAt(pt), rect, el: null };
      return;
    }
    // kement seçiminin içinden tutulursa: sürükleyerek taşı (dikey sürükleme perdeyi değiştirir)
    if (multi.size && !barOn() && inSelBox(pt)) {
      const nh = noteHeadAt(pt);
      if (!nh || multi.has(nh.id)) {
        current = { id: e.pointerId, selMove: true, x0: pt.x, y0: pt.y, tap: pt, nh, rect, el: null };
        return;
      }
    }
    // işaretler (paletten ya da kalemle konanlar) basılı tutulup serbestçe taşınır; kıpırdamadan bırakmak dokunuştur
    const free = !multi.size && !barOn();
    // notaya bağlı işaret (artikülasyon, süsleme): notadan ayrılmadan yeri kaydırılır
    const mk = free && markAt(pt);
    if (mk) {
      current = { id: e.pointerId, markDrag: true, n: mk.n, key: mk.key, x0: pt.x, y0: pt.y, o0: markOff(mk.n, mk.key), tap: pt, moved: false, rect };
      return;
    }
    // yazı/çatal/8va/pedal/ölçü tekrarı: sürükleyerek taşı (seçili çatalın ucundan tutulursa o uç uzar/kısalır)
    const hs = free && hitTest(pt).hit;
    const ss = hs && hs.g.sym && (hs.g.sym.type === 'text' || isSpan(hs.g.sym) || hs.g.sym.type === 'mrepeat' || hs.g.sym.type === 'nav') ? hs.g.sym : null;
    if (ss) {
      const g = hs.g, lx = hs.lp.x, wasSel = hs.id === selected;
      const part = !isSpan(ss) || !wasSel ? 'move' : Math.abs(lx - g.x2) <= HAIR_GRAB && Math.abs(lx - g.x2) <= Math.abs(lx - g.x1) ? 'end'
        : Math.abs(lx - g.x1) <= HAIR_GRAB ? 'start' : 'move';
      current = { id: e.pointerId, drag: true, part, sym: ss, x0: pt.x, y0: pt.y, sx: ss.x, sy: ss.dy || 0, vert: ss.type !== 'volta' && ss.type !== 'mrepeat',
        ex: isSpan(ss) ? (ss.type === 'volta' ? g.x2 : hairEnd(ss)) : ss.endX, moved: false, wasSel, tap: pt, rect };
      return;
    }
    // nota başından tutulursa: yukarı/aşağı sürükleyerek perde (seçiliyse bütün seçili notalar)
    const nh = noteHeadAt(pt);
    if (nh) {
      current = { id: e.pointerId, pitch: true, nh, y0: pt.y, tap: pt, steps: 0, snap: null, rect, t0: Date.now() };
      return;
    }
    // dokunuş ya da kement: kalkışta karar verilir; kıpırdamadan uzun basış → yazı
    const el = document.createElementNS(NS, 'polyline');
    el.setAttribute('class', 'lassoline');
    inkG.appendChild(el);
    el.setAttribute('points', `${pt.x},${pt.y}`);
    current = { id: e.pointerId, pts: [pt], el, lasso: true, seen: seenFrom(e), rect, touch: e.pointerType === 'touch', size: contactSize(e), t0: Date.now() };
    const lp0 = current;
    lp0.hold = setTimeout(() => {
      if (current !== lp0 || pathLen(lp0.pts) > 0.4) return;
      current = null; lp0.el.remove();
      openTextAt(lp0.pts[0]);
    }, 550);
    return;
  }

  const erasing = mode === 'erase' || isEraserEvent(e);
  clearTimeout(groupTimer);
  // ölçü sonunda tanıma: başka ölçüye (ya da açık son ölçüde mürekkebin epey sağına) yazmaya başlandı → bekleyeni tanı
  let barDone = false;
  if (barTapTimer) { clearTimeout(barTapTimer); barTapTimer = null; } // az önceki "dokunuş" yazmaya başlarken bırakılan değme noktasıymış
  if (!erasing && barPend && (!barMode() || barBreaks(pt))) { commitBarPend(true); barDone = true; }
  try { svg.setPointerCapture(e.pointerId); } catch { /* sentetik olay */ }
  const el = document.createElementNS(NS, 'polyline');
  el.setAttribute('class', 'inkline' + (erasing ? ' erase' : mode === 'teach' ? ' teach' : ''));
  inkG.appendChild(el);
  current = { id: e.pointerId, pts: [pt], el, erasing, seen: seenFrom(e), rect, touch: e.pointerType === 'touch', size: contactSize(e), t0: Date.now(), barDone };
  el.setAttribute('points', `${pt.x},${pt.y}`);
  if (settings.penSound && !erasing) { current.scratch = true; penScratch.down(e); }
  if (erasing) { eraseBatch = eraseBatch || { ids: new Set() }; eraseAt(pt); }
});

svg.addEventListener('pointermove', e => {
  // kalem ekrana yaklaşınca (havada) da bildirilir: avuç koruması kalem değmeden başlasın
  if (e.pointerType === 'pen') {
    if (penBlocksTouch(e, IOS)) penSeenAt = Date.now();
    if (e.buttons & 62) { if (!penBarrelAt || Date.now() - penBarrelAt > 2000) logInput(e, 'yan tuş'); penBarrelAt = Date.now(); }
  }
  if (e.pointerType === 'touch' && touches.has(e.pointerId)) {
    const t = touches.get(e.pointerId);
    t.x = e.clientX; t.y = e.clientY;
    if (twoFinger) { moveTwoFinger(); return; }
  }
  if (touchScroll && e.pointerId === touchScroll.id) {
    sheet.scrollTop = touchScroll.top - (e.clientY - touchScroll.y);
    sheet.scrollLeft = touchScroll.left - (e.clientX - touchScroll.x);
    return;
  }
  if (!current || e.pointerId !== current.id) return;
  if (e.pointerType === 'pen') penSeenAt = Date.now();
  // yazarken yan tuşa basıldı (tuş durumu çizginin ortasında geldi): çizgi silgiye döner, geçtiği yol silinir
  if (!current.erasing && !current.lasso && !current.drag && mode !== 'select' && !sozMode && isEraserEvent(e)) {
    current.erasing = true;
    if (current.scratch) { current.scratch = false; penScratch.up(); }
    current.el.setAttribute('class', 'inkline erase');
    eraseBatch = eraseBatch || { ids: new Set() };
    for (const p of current.pts) eraseAt(p);
  }
  if (current.pitch) { pitchDragMove(current, eventPoint(e, current.rect)); return; }
  if (current.meas) { measDragMove(current, eventPoint(e, current.rect)); return; }
  if (current.selMove) { selMoveMove(current, eventPoint(e, current.rect)); return; }
  if (current.rep) { repDragMove(current, eventPoint(e, current.rect)); return; }
  if (current.markDrag) { markDragMove(current, eventPoint(e, current.rect)); return; }
  if (current.drag) {
    const c = current, p = eventPoint(e, c.rect), dx = p.x - c.x0, dy = c.vert && c.part === 'move' ? p.y - c.y0 : 0;
    if (!c.moved && Math.hypot(dx, dy) < 0.3) return;
    if (!c.moved) { pushUndo(); c.moved = true; selected = c.sym.id; }
    const r1 = v => Math.round(v * 10) / 10;
    if (c.part === 'end') c.sym.endX = r1(Math.max(c.sx + HAIR_MIN, c.ex + dx));
    else if (c.part === 'start') c.sym.x = r1(Math.min(c.ex - HAIR_MIN, c.sx + dx));
    else {
      c.sym.x = r1(c.sx + dx);
      if (c.ex != null) c.sym.endX = r1(c.ex + dx);
      if (c.vert) { const v = r1(c.sy + dy); if (v) c.sym.dy = v; else delete c.sym.dy; }
    }
    render();
    return;
  }
  let attr = current.el.getAttribute('points');
  for (const ce of freshEvents(e, current.seen ||= {})) {
    const pt = eventPoint(ce, current.rect);
    const last = current.pts[current.pts.length - 1];
    if (Math.hypot(pt.x - last.x, pt.y - last.y) < 0.03) continue;
    current.pts.push(pt);
    attr += ` ${pt.x.toFixed(3)},${pt.y.toFixed(3)}`;
    if (current.erasing) eraseAt(pt);
  }
  if (current.scratch) penScratch.move(e);
  current.el.setAttribute('points', attr);
});

function releaseTouch(e) {
  if (e.pointerType !== 'touch' || !touches.has(e.pointerId)) return;
  touches.delete(e.pointerId);
  if (twoFinger) {
    if (touches.size >= 2) startTwoFinger();
    else if (touches.size === 0) { if (twoFinger.pinching) { commitZoom(); saveSettings(); toast(`Porte boyutu: ${S()}`); noteInput(e.pointerId, 'zoom ' + S()); } twoFinger = null; }
  }
}

/** Yarım kalan çizgiyi (kalkış olayı gelmedi / sistem iptal etti) normal bir çizgi gibi bitir */
function finishCurrent() {
  const st = current;
  current = null;
  if (!st) return;
  if (st.scratch) penScratch.up();
  if (st.drag) { dragEnd(st); return; }
  if (st.markDrag) { if (st.moved) changed(); else handleSelectTap(st.tap); return; }
  if (st.pitch) { pitchDragEnd(st); return; }
  if (st.meas) { measDragEnd(st); return; }
  if (st.selMove) { selMoveEnd(st); return; }
  if (st.rep) { repDragEnd(st); return; }
  if (st.lasso) { clearTimeout(st.hold); finishLasso(st); return; }
  if (st.erasing) { st.el.remove(); commitErase(); return; }
  if (st.pts.length < 2) { st.el.remove(); return; }
  addStrokeToGroup(st);
}
function endPointer(e) {
  const wasTwoFinger = !!twoFinger;
  releaseTouch(e);
  if (touchScroll && e.pointerId === touchScroll.id) {
    const ts = touchScroll;
    touchScroll = null;
    clearTimeout(ts.hold);
    // paletten işaret seçiliyken kısa parmak dokunuşu: işareti oraya koy
    if (palArmed && Date.now() - (ts.t0 || 0) < 400 && Math.hypot(e.clientX - ts.x, e.clientY - ts.y) < 8) {
      placeMark(paletteItem(palArmed), eventPoint(e, svg.getBoundingClientRect()));
      return;
    }
    // seç modunda kısa parmak dokunuşu: yazıya dokunulduysa düzenleyici (kaydırma olmadıysa)
    if (mode === 'select' && Date.now() - (ts.t0 || 0) < 400 && Math.hypot(e.clientX - ts.x, e.clientY - ts.y) < 8) {
      const pt = eventPoint(e, svg.getBoundingClientRect());
      if (!sozMode && !pasteArmed) {
        // parmakla dokunuş: ölçü seçimi varken başka ölçüye uzatır, yoksa seçimi bırakır; seçim yokken çift dokunuş ölçüyü seçer
        if (barOn()) { if (!measureTap(pt)) clearBarSel(); return; }
        if (multi.size) { multi = new Set(); render(); updateMultiBar(); return; }
        if (measureTap(pt)) return;
      }
      const h = hitTest(pt).hit;
      if (h && (h.g.sym.type === 'text' || isSpan(h.g.sym))) { selected = h.id; render(); openEditor(); }
    }
    return;
  }
  if (wasTwoFinger) return;
  if (!current || e.pointerId !== current.id) return;
  if (e.pointerType === 'pen') penSeenAt = Date.now();
  const st = current;
  current = null;
  if (st.scratch) penScratch.up();
  if (st.drag) { dragEnd(st); return; }
  if (st.markDrag) { if (st.moved) changed(); else handleSelectTap(st.tap); return; }
  if (st.pitch) { pitchDragEnd(st); return; }
  if (st.meas) { measDragEnd(st); return; }
  if (st.selMove) { selMoveEnd(st); return; }
  if (st.rep) { repDragEnd(st); return; }
  if (st.lasso) { clearTimeout(st.hold); finishLasso(st); return; }
  if (st.erasing) {
    st.el.remove();
    commitErase();
    return;
  }
  // ölçü sonunda tanıma: boş yere dokunuş tanımayı başlatır, kendisi yazılmaz
  if (barMode() && isTap(st.pts, Date.now() - st.t0) && (st.barDone || (barPend && farFromInk(st.pts[0], barPend.strokes)))) {
    st.el.remove();
    // S Pen çizgiye başlarken çoğu kez ayrı, çok kısa bir değme noktası bırakır: dokunuş sayılmasın diye biraz beklenir
    // dokunmayla (parmak/avuç) gelen uzak dokunuş tanımaz, yalnız yok sayılır (avuç ölçüyü tanıtmasın); ✓ Tanı düğmesi var
    if (!st.barDone && !st.touch) { clearTimeout(barTapTimer); barTapTimer = setTimeout(() => { barTapTimer = null; if (barPend) commitBarPend(); }, 250); }
    followBar();
    return;
  }
  addStrokeToGroup(st);
  followBar();
}
svg.addEventListener('pointerup', endPointer);
svg.addEventListener('pointercancel', e => {
  releaseTouch(e);
  // kalem çizgisini sistem iptal ettiyse (iPad: hızlı ardışık çizgide çift dokunma sanması) çizileni koru
  if (current && e.pointerId === current.id && e.pointerType === 'pen' && current.pts && current.pts.length >= 3) { finishCurrent(); return; }
  // sürükleme durumları (tutamak, ölçü/seçim taşıma, perde): sistem iptal ettiyse sürükleme bırakılır
  if (current && e.pointerId === current.id && !current.pts) {
    const st = current;
    current = null;
    if (st.el) st.el.remove();
    if (st.pitch && st.snap && st.steps) { pitchDragEnd(st); return; }
    render();
    return;
  }
  if (current && e.pointerId === current.id) { if (current.scratch) penScratch.up(); current.el.remove(); current = null; }
  if (touchScroll && e.pointerId === touchScroll.id) touchScroll = null;
});

function strokeBox(pts) {
  const xs = pts.map(p => p.x), ys = pts.map(p => p.y);
  return { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) };
}

function addStrokeToGroup(st) {
  st.t1 = Date.now();
  const box = strokeBox(st.pts);
  const staff = staffOfY((box.minY + box.maxY) / 2);
  if (rhythm || calib || wlib || veri) (rhythm || calib || wlib || veri).strokes.push({ t0: st.t0, t1: Date.now(), staff, pts: st.pts.map(p => { const q = toLocal(p, staff); return [Math.round(q.x * 1000) / 1000, Math.round(q.y * 1000) / 1000]; }) });
  if (barMode()) { addBarStroke(st, staff); return; }
  if (group) {
    const gap = Math.max(box.minX - group.box.maxX, group.box.minX - box.maxX, 0);
    if (staff !== group.staff || gap > 2.5) finalizeCore();
  }
  if (!group) group = { strokes: [], staff, box: { ...box } };
  group.strokes.push(st);
  group.box = {
    minX: Math.min(group.box.minX, box.minX), maxX: Math.max(group.box.maxX, box.maxX),
    minY: Math.min(group.box.minY, box.minY), maxY: Math.max(group.box.maxY, box.maxY),
  };
  clearTimeout(groupTimer);
  // yalnız başlar yazılmışsa (saplar sonra gelecek) daha uzun bekle
  // (Samsung kaydı 08.12: başlardan saplara geçerken 1,4 sn.den uzun duraklanıyor; grup sapsız dörtlük olarak bitiyordu)
  groupTimer = setTimeout(finalizeCore, awaitingStems(group.strokes.map(s => s.pts)) ? Math.max(2200, 3 * settings.delay) : settings.delay);
}

// ---------- ölçü sonunda tanıma ----------
function barMode() { return settings.recMode === 'bar' && mode === 'pen' && !(rhythm || calib || wlib || veri) && !sozMode && !palArmed; }
const recNow = () => (recBatch ? recBatch.now : Date.now());
/** Noktanın ölçüsü: {key, staff, idx, open}; satır başı alanı (anahtar/donanım/ölçü) ayrı sayılır */
function inkSpot(pt) {
  const staff = staffOfY(pt.y);
  const lp = headerPoint(toLocal(pt, staff), staff);
  if (lp.header) return { key: staff + ':h', staff, idx: -1, header: true, open: false };
  const idx = measureIndexAt(doc, staff, lp.x);
  return { key: staff + ':' + idx, staff, idx, open: !isFinite(measureBounds(doc, staff, idx, musicStartOf(staff)).x1) };
}
/** Bu noktaya yazmaya başlamak bekleyen ölçüyü bitirir mi */
function barBreaks(pt) {
  const sp = inkSpot(pt);
  if (sp.key !== barPend.key) return true;
  // açık son ölçüde (kapanış çizgisi henüz yok) mürekkebin epey sağından başlayan çizgi: sonraki ölçü
  if (barPend.open) { const b = inkUnion(barPend.strokes.map(s => inkBox(s.pts))); return pt.x - b.maxX > OPEN_GAP; }
  return false;
}
function addBarStroke(st, staff) {
  st.staff = staff;
  st.off = scrollOffset();
  if (!barPend) {
    barPend = { ...inkSpot(st.pts[0]), strokes: [] };
    if (!barHintShown) { barHintShown = true; toast('Ölçü bitince boş bir yere dokunun: yazdıklarınız o zaman tanınır'); }
  }
  barPend.strokes.push(st);
  roomForPend();
  drawPendBar();
  updateUndoButtons();
}
/** Yazılan ölçüde mürekkep kapanış çizgisine yaklaşınca ölçü genişler (StaffPad gibi): sıkışık yazmak gerekmez.
 *  Sonraki her şey sağa kayar; ölçü tanınıp satır yeniden dizilince fazla yer kapanır. */
const PEND_ROOM = 2.5, PEND_GROW = 4;
function roomForPend() {
  const bp = barPend;
  if (!bp || bp.header || !settings.fixedSpacing) return; // serbest dizimde notaların yerini kullanıcı belirler
  const multi = isMultiDoc(doc), bs = multi ? 0 : bp.staff; // çok partili eserde ölçü çizgileri en üst portede
  const b = inkUnion(bp.strokes.map(s => inkBox(s.pts)));
  const start = musicStartOf(bs);
  const m = measureBounds(doc, bs, measureIndexAt(doc, bs, b.minX), start);
  if (!isFinite(m.x1) || m.x1 - b.maxX >= PEND_ROOM) return;
  widenAt(doc, multi ? doc.staves.map((_, i) => i) : [bp.staff], m.x1 - 0.02, b.maxX + PEND_ROOM + PEND_GROW - m.x1);
  bp.widened = true;
  render();
}
/** Bekleyen ölçünün arkasında soluk bant */
function drawPendBar() {
  const bp = barPend;
  if (!bp) return;
  if (!bp.el) { bp.el = document.createElementNS(NS, 'rect'); bp.el.setAttribute('class', 'pendbar'); inkG.insertBefore(bp.el, inkG.firstChild); }
  const b = inkUnion(bp.strokes.map(s => inkBox(s.pts)));
  let x0 = b.minX - 0.4, x1 = b.maxX + 0.4;
  if (!bp.header) {
    const m = measureBounds(doc, bp.staff, bp.idx, musicStartOf(bp.staff));
    if (isFinite(m.x0)) x0 = Math.min(x0, m.x0);
    if (isFinite(m.x1)) x1 = Math.max(x1, m.x1);
  }
  const top = rowY(bp.staff) + STAFF_TOP;
  const y0 = Math.min(top - 1.5, b.minY - 0.4), y1 = Math.max(top + 5.5, b.maxY + 0.4);
  bp.el.setAttribute('x', x0); bp.el.setAttribute('width', Math.max(0.5, x1 - x0));
  bp.el.setAttribute('y', y0); bp.el.setAttribute('height', y1 - y0);
}
function dropBarPend() { if (barPend && barPend.el) barPend.el.remove(); barPend = null; updateUndoButtons(); }
/** Bekleyen mürekkep tanınmadan bütünüyle silindi: ölçü için açılan fazla yer geri kapanır */
function dropBarPendUnused() { const w = barPend && barPend.widened; dropBarPend(); if (w) changed(); }
$('barCommit').onclick = () => finalizeGroup();
/** Bekleyen ölçünün bütün mürekkebi: yazıldığı sırayla, süreli tanımadaki gibi gruplara ayrılıp tanınır.
 *  Gruplar tanınırken notalar dizilmez (sonraki grubun mürekkebi yazıldığı yerde kalsın); en sonda bir kez dizilir,
 *  geri al bütün ölçüyü birden geri alır. */
function commitBarPend(penDown = false) {
  const bp = barPend;
  dropBarPend();
  if (!bp) return;
  if (group) finalizeCore();
  // kalemin asıl çizgiye yapışık minik değmeleri nokta sanılmasın
  const drop = new Set(skipDots(bp.strokes));
  bp.strokes.forEach((st, k) => { if (drop.has(k)) st.el.remove(); });
  const strokes = bp.strokes.filter((_, k) => !drop.has(k));
  if (!strokes.length) return;
  const groups = barGroups(strokes, { delay: settings.delay });
  recBatch = { undo: false, now: 0 };
  let done;
  try {
    for (const idx of groups) {
      const sts = idx.map(i => strokes[i]);
      group = { strokes: sts, staff: sts[0].staff, box: inkUnion(sts.map(s => inkBox(s.pts))), off: sts[0].off };
      recBatch.now = sts[sts.length - 1].t1 || Date.now();
      finalizeCore();
    }
  } finally { done = recBatch; recBatch = null; }
  if (!done.undo) return; // hiçbir şey tanınmadı
  changed();
  lastBarInk = { strokes, n: undoStack.length };
  if (isScroll(doc)) {
    const pts = strokes.map(s => s.pts.map(p => toLocal(p, s.staff)));
    // kalem değerken görünüm kaydırılmaz (çizilen çizgi kayardı): kalem kalkınca
    if (penDown) barFollow = pts; else followWriting(pts);
  }
}
function followBar() { if (barFollow) { const f = barFollow; barFollow = null; followWriting(f); } }
/** Silgi bekleyen mürekkebin üstünden geçti */
function eraseBarInk(pt) {
  if (!barPend) return;
  const keep = barPend.strokes.filter(s => !s.pts.some(p => Math.hypot(p.x - pt.x, p.y - pt.y) < 0.35));
  if (keep.length === barPend.strokes.length) return;
  barPend.strokes.filter(s => !keep.includes(s)).forEach(s => s.el.remove());
  barPend.strokes = keep;
  if (keep.length) drawPendBar(); else dropBarPendUnused();
}

/** Bekleyen her şeyi tanı: süreli grup ve ölçü sonunda tanımada bekleyen ölçü */
function finalizeGroup() {
  if (barPend) commitBarPend();
  finalizeCore();
}
function finalizeCore() {
  clearTimeout(groupTimer);
  if (!group) return;
  const g = group;
  group = null;
  // kalem kaymasıyla kopan çizgileri birleştir
  let strokes = joinPenSkips(g.strokes.map(s => ({ pts: s.pts.map(p => toLocal(p, g.staff)), t0: s.t0, t1: s.t1 }))).map(s => s.pts);
  {
    const z = layouts[g.staff] && layouts[g.staff].zones, off = g.off ?? scrollOffset();
    if (z && off > 0 && (g.box.minX + g.box.maxX) / 2 - off < z.musicStart) strokes = strokes.map(s => s.map(p => ({ x: p.x - off, y: p.y })));
  }
  if (mode === 'teach') { openTeach(strokes, g); return; }

  pendingAcc = pendingAcc.filter(p => recNow() - p.t < 20000);
  let ctx = contextFor(g.staff);
  let res = recognizeGroup(strokes, ctx);
  // arızanın sapı çizildikten sonra duraklanınca sap tek başına ölçü çizgisi sanılır; hemen ardından o çizgiyi
  // kesen çizgiler gelirse ikisini birlikte arıza olarak yeniden dene
  if (lastBar && lastBar.staff === g.staff && recNow() - lastBar.t < 3000 && doc.symbols.some(x => x.id === lastBar.id)) {
    const xs = strokes.flat().map(q => q.x), ys = strokes.flat().map(q => q.y), bys = lastBar.strokes.flat().map(q => q.y);
    // yalnız sapla aynı yükseklikteki çizgiler (portenin altındaki D.C./Fin yazısı çizginin altından geçebilir)
    const overlapY = Math.min(...ys) < Math.max(...bys) - 0.3 && Math.max(...ys) > Math.min(...bys) + 0.3;
    if (overlapY && Math.min(...xs) < lastBar.x - 0.1 && Math.max(...xs) > lastBar.x + 0.1) {
      const both = lastBar.strokes.concat(strokes);
      const saved = doc.symbols;
      doc.symbols = doc.symbols.filter(x => x.id !== lastBar.id);
      const ctx2 = contextFor(g.staff), res2 = recognizeGroup(both, ctx2);
      if (res2.ops.some(o => ['pendingAcc', 'setAcc', 'keysig'].includes(o.op))) {
        ctx = ctx2; res = res2; strokes = both; lastBar = null;
      } else {
        doc.symbols = saved;
        // tek başına tanınmayan çizgi (arızanın ilk çizgisi): sapla birlikte bir sonraki çizgiyi bekle
        if (!res.ops.length) { lastBar.strokes = both; lastBar.t = recNow(); } else lastBar = null;
      }
    } else lastBar = null;
  } else lastBar = null;
  // kollu susun son kancası duraklamadan sonra çizilince ayrı grup olur: az önceki susun kancası say
  if (lastRest && lastRest.staff === g.staff && recNow() - lastRest.t < 3000 && doc.symbols.some(x => x.id === lastRest.id)) {
    const b = lastRest.box, all = strokes.flat(), xs = all.map(q => q.x), ys = all.map(q => q.y);
    const gb = { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) };
    if (gb.maxY - gb.minY <= 0.45 * (b.maxY - b.minY) && gb.maxX - gb.minX <= 1.2 && gb.minX > b.minX - 0.8 && gb.maxX < b.maxX + 0.3 &&
      gb.minY > b.minY - 0.4 && gb.maxY < b.minY + 0.8 * (b.maxY - b.minY)) {
      const both = lastRest.strokes.concat(strokes), saved = doc.symbols;
      doc.symbols = doc.symbols.filter(x => x.id !== lastRest.id);
      const ctx2 = contextFor(g.staff), res2 = recognizeGroup(both, ctx2), o = res2.ops[0];
      const ORD = ['8', '16', '32'];
      if (res2.ops.length === 1 && o.op === 'addSymbol' && o.symbol.type === 'rest' && ORD.indexOf(o.symbol.dur) > ORD.indexOf(lastRest.dur)) {
        ctx = ctx2; res = res2; strokes = both;
      } else doc.symbols = saved;
    }
  }
  lastRest = null;
  // önce parantezi sonra rakamını yazan 1./2. son: rakam (ve noktası) parantezin sol yanının altına gelirse birlikte tanı
  if (lastBracket) {
    const lb = lastBracket, all = strokes.flat(), xs = all.map(q => q.x), ys = all.map(q => q.y);
    const gb = { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) };
    lastBracket = null; clearTimeout(lb.timer); lb.els.forEach(el => el.remove());
    if (lb.staff === g.staff && recNow() - lb.t < 6000 && gb.minY > lb.box.minY - 0.4 && gb.maxY < 0.6 &&
      gb.minX > lb.box.minX - 0.8 && gb.maxX < lb.box.minX + 0.5 * (lb.box.maxX - lb.box.minX) + 1.5) {
      const both = lb.strokes.concat(strokes), ctx2 = contextFor(g.staff), res2 = recognizeGroup(both, ctx2);
      if (res2.ops.length) { ctx = ctx2; res = res2; strokes = both; }
    }
  }
  const rid = newRid();
  const gx = strokes.flat().reduce((a, q) => a + q.x, 0) / Math.max(1, strokes.flat().length);
  const recEntry = {
    kind: 'rec', rid, staff: g.staff, ink: inkOf(strokes), label: res.label,
    header: !!(ctx.zones && gx < ctx.zones.musicStart), near: (ctx.notes || []).length, ...(recBatch ? { bar: 1 } : {}),
    ops: res.ops.map(o => o.op + (o.acc ? ':' + o.acc : '') + (o.notes ? ':' + o.notes.map(n => n.dur + n.heads.map(h => h.p + (h.acc || '')).join('+')).join(' ') : '') + (o.symbol ? ':' + o.symbol.type : '')),
  };
  if (!res.ops.length) logRec(recEntry);
  if (ctx.aeuHint && !res.ops.length) {
    g.strokes.forEach(s => s.el.remove());
    toast(`${accLabel(ctx.aeuHint, 'aeu')} algılandı, ama bu notanın yazım sistemi Batı. ⋮ Menü → Yazım sistemi'nden AEU'ya geçin.`, true);
    return;
  }
  if (!res.ops.length) {
    if (res.label === null) {
      g.strokes.forEach(s => { s.el.classList.add('bad'); setTimeout(() => { s.el.style.opacity = 0; }, 300); setTimeout(() => s.el.remove(), 900); });
      toast('Tanınamadı — Seç ile düzeltebilir ya da Öğret ile tanıtabilirsiniz', true);
    } else if (res.bracket) {
      // rakamı gelene kadar parantez ekranda kalır (ardından yazılan rakamla birlikte tanınır)
      const els = g.strokes.map(s => s.el);
      lastBracket = { staff: g.staff, strokes, box: res.bracket, t: recNow(), els, timer: setTimeout(() => { if (lastBracket && lastBracket.els === els) lastBracket = null; els.forEach(el => el.remove()); }, 6000) };
      toast(res.label);
    } else {
      g.strokes.forEach(s => s.el.remove());
      if (res.label) toast(res.label);
    }
    return;
  }
  g.strokes.forEach(s => s.el.remove());
  if (!recBatch || !recBatch.undo) pushUndo(); // ölçü sonunda tanımada bütün ölçü tek geri alma adımı
  if (recBatch) recBatch.undo = true;
  const beforeMap = new Map(doc.symbols.map(x => [x.id, { s: x, d: JSON.stringify(symDesc(x)) }]));
  let soundIds = [];
  for (const op of res.ops) soundIds = soundIds.concat(applyOp(op, g.staff, strokes));
  // 2. ses: ölçü ortasına yazılan nota başa kaymasın, önüne 2. seste sus eklenir
  if (curVoice() === 2) alignVoice2(doc, doc.symbols.filter(x => !beforeMap.has(x.id)).map(x => x.id), newId);
  // bu tanımanın oluşturduğu/değiştirdiği semboller; silinen tanınmış sembol (karalama) düzeltme sayılır
  const touched = [];
  for (const x of doc.symbols) {
    const b = beforeMap.get(x.id);
    if (!b || b.d !== JSON.stringify(symDesc(x))) { touched.push({ id: x.id, was: b ? JSON.parse(b.d) : null, now: symDesc(x) }); x.rid = rid; }
  }
  const alive = new Set(doc.symbols.map(x => x.id));
  for (const [id, b] of beforeMap) if (!alive.has(id)) logFix(b.s, 'erase', JSON.parse(b.d), null);
  recEntry.targets = touched;
  logRec(recEntry);
  // çok partili eserde kalemle yazılan donanım bütün partilere kopyalanır (göçüren çalgılara göçürülerek); Seç ile düzeltilebilir
  if (isMultiDoc(doc)) for (const t of touched) {
    const ks = t.now && t.now.type === 'keysig' && doc.symbols.find(x => x.id === t.id);
    if (ks && ks.staff === g.staff) for (const c of copyKeysig(doc, ks, newId)) c.rid = rid;
  }
  if (res.ops.length === 1 && res.ops[0].op === 'addSymbol' && res.ops[0].symbol.type === 'bar' && res.ops[0].symbol.kind === 'single') {
    const bar = doc.symbols[doc.symbols.length - 1];
    if (bar && bar.type === 'bar') lastBar = { id: bar.id, staff: g.staff, x: bar.x, t: recNow(), strokes };
  }
  if (res.ops.length === 1 && res.ops[0].op === 'addSymbol' && res.ops[0].symbol.type === 'rest' && ['8', '16'].includes(res.ops[0].symbol.dur)) {
    const r = doc.symbols[doc.symbols.length - 1], all = strokes.flat(), xs = all.map(q => q.x), ys = all.map(q => q.y);
    if (r && r.type === 'rest') lastRest = { id: r.id, staff: g.staff, dur: r.dur, t: recNow(), strokes,
      box: { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) } };
  }
  if (!isScroll(doc) && g.staff === doc.staves.length - 1) doc.staves.push({ clef: doc.staves[g.staff].clef });
  changed();
  if (isScroll(doc) && !recBatch) followWriting(strokes);
  if (res.label) toast(res.label);
  if (settings.sound && soundIds.length && !recBatch) {
    const midis = soundIds.flatMap(id => soundingPitches(id));
    if (midis.length) preview(midis, 0.45, timbreOfSym(soundIds[0]));
  }
}

function roundInk(strokes) { return strokes.map(s => simplifyStroke(s.map(p => [p.x, p.y]))); }

/** Tanıma sonucunu belgeye uygula; ses için nota id'leri döndürür */
function applyOp(op, staff, strokes) {
  const find = id => doc.symbols.find(s => s.id === id);
  switch (op.op) {
    case 'addNotes': {
      const created = op.notes.map(n => ({ id: newId(), type: 'note', staff, x: n.x, heads: n.heads, dur: n.dur, dots: n.dots, ...(n.graces ? { graces: n.graces } : {}), ...(curVoice() === 2 ? { voice: 2 } : {}) }));
      // asıl notasını bekleyen çarpmalar: sağlarına yazılan ilk notaya bağlanır
      for (const pg of pendingGrace.filter(p => p.staff === staff)) {
        const n = created.filter(c => c.x > pg.xEnd + 0.3 && c.x - pg.xEnd < 4.5).sort((a, b) => a.x - b.x)[0];
        if (!n) continue;
        n.graces = pg.graces.concat(n.graces || []);
        n.ink = pg.ink;
        pendingGrace = pendingGrace.filter(p => p !== pg);
      }
      applyPending(created, pendingAcc.filter(p => p.staff === staff).map(p => Object.assign(p, {})));
      // uygulanan bekleyenleri listeden çıkar
      pendingAcc = pendingAcc.filter(p => !created.some(n => n.x > p.x - 0.3 && n.x - p.x < 3.5 && n.heads.some(h => h.acc === p.acc && Math.abs((8 - h.p) / 2 - p.y) < 1.2)));
      // mürekkebi en yakın notaya ver
      strokes.forEach((s, i) => {
        const cx = s.reduce((a, p) => a + p.x, 0) / s.length;
        let best = created[0];
        for (const n of created) if (Math.abs(n.x - cx) < Math.abs(best.x - cx)) best = n;
        best.ink = (best.ink || []).concat(roundInk([s]));
      });
      for (const grp of op.beams || []) {
        const ids = grp.map(n => created[op.notes.indexOf(n)]).filter(Boolean);
        if (ids.length >= 2) { const b = 'b' + (doc.nextId++); ids.forEach(n => { n.beam = b; }); }
      }
      if (op.tuplet) {
        const ids = op.tuplet.notes.map(n => created[op.notes.indexOf(n)]).filter(Boolean);
        if (ids.length >= 2) { const t = 't' + (doc.nextId++); ids.forEach(n => { n.tuplet = t; if (op.tuplet.n !== 3) n.tupletN = op.tuplet.n; }); }
      }
      doc.symbols.push(...created);
      return created.map(n => n.id);
    }
    case 'modify': {
      const s = find(op.id);
      if (s) { const { hasStem, ...rest } = op.changes; Object.assign(s, rest); s.ink = (s.ink || []).concat(roundInk(strokes)); }
      const u = s && mergeUsulTimesig(doc, s);
      return u ? [u.id] : s ? [s.id] : [];
    }
    case 'pendingGrace':
      pendingGrace.push({ staff, x: op.x, xEnd: op.xEnd, graces: op.graces.map(g => ({ ...g })), t: recNow(), ink: roundInk(strokes) });
      return [];
    case 'addGrace': {
      const s = find(op.id);
      if (!s || s.type !== 'note') return [];
      s.graces = (s.graces || []).concat(op.graces.map(g => ({ ...g })));
      s.ink = (s.ink || []).concat(roundInk(strokes));
      return [s.id];
    }
    case 'addHeads': {
      // akora ses ekle (aynı perde zaten varsa atla); bekleyen arızayı yeni seslere uygula
      const s = find(op.id);
      if (!s || s.type !== 'note') return [];
      const fresh = op.heads.filter(h => !s.heads.some(k => k.p === h.p)).map(h => ({ ...h }));
      applyPending([{ x: s.x, heads: fresh }], pendingAcc.filter(p => p.staff === staff));
      pendingAcc = pendingAcc.filter(p => !fresh.some(h => h.acc === p.acc && Math.abs((8 - h.p) / 2 - p.y) < 1.2 && s.x > p.x - 0.3 && s.x - p.x < 3.5));
      s.heads.push(...fresh);
      s.ink = (s.ink || []).concat(roundInk(strokes));
      return [s.id];
    }
    case 'setAcc': {
      const s = find(op.id);
      if (s) { const h = s.heads.find(h => h.p === op.p) || s.heads[0]; h.acc = op.acc; h.accInk = inkOf(strokes); }
      return s ? [s.id] : [];
    }
    case 'pendingAcc':
      pendingAcc.push({ staff, x: op.x, y: op.y, acc: op.acc, t: recNow(), ink: inkOf(strokes) });
      return [];
    case 'upgradeAcc': {
      const t = op.target;
      if (t.kind === 'pending') { if (pendingAcc[t.index]) pendingAcc[t.index].acc = op.acc; return []; }
      const s = find(t.id);
      if (!s) return [];
      if (t.kind === 'note') { const h = s.heads.find(h => h.p === t.p); if (h) h.acc = op.acc; return [s.id]; }
      if (t.kind === 'orn') { s.ornAcc = { ...(s.ornAcc || {}), [t.slot]: op.acc }; return [s.id]; }
      if (t.kind === 'keysig') { const a = s.accs.find(a => a.p === t.p); if (a) a.acc = op.acc; }
      return [];
    }
    case 'keysig': {
      // satırın donanımına ekle; satırın kendi donanımı yoksa (üstten geliyorsa) yenisini başlat
      let ks = doc.symbols.find(s => s.staff === staff && s.type === 'keysig');
      if (!ks) { ks = { id: newId(), type: 'keysig', staff, x: CLEF_END + 0.4, accs: [] }; doc.symbols.push(ks); }
      ks.accs = ks.accs.filter(a => a.p !== op.p);
      ks.accs.push({ p: op.p, acc: op.acc });
      return [];
    }
    case 'addSymbol': {
      const sym = { id: newId(), staff, ...op.symbol, ink: roundInk(strokes) };
      if ((sym.type === 'rest' || sym.type === 'note') && curVoice() === 2) sym.voice = 2;
      const z = layouts[staff] && layouts[staff].zones;
      if (sym.type === 'timesig' && staff === 0 && z && sym.x < z.musicStart) {
        // ölçü alanı: tek ölçü işareti, alanın ortasında
        sym.x = (z.timeStart + z.timeEnd) / 2;
        doc.symbols = doc.symbols.filter(s => !(s.type === 'timesig' && s.staff === 0 && s.x < z.musicStart));
      }
      doc.symbols.push(sym);
      mergeUsulTimesig(doc, sym);
      return [];
    }
    case 'erase':
      doc.symbols = doc.symbols.filter(s => !op.ids.includes(s.id));
      return [];
    case 'tuplet': {
      const syms = op.ids.map(find).filter(Boolean);
      const t = 't' + (doc.nextId++);
      syms.forEach(s => { s.tuplet = t; if (op.n && op.n !== 3) s.tupletN = op.n; else delete s.tupletN; });
      return [];
    }
    case 'beam': {
      // ayrı yazılmış notaları ve önceki kiriş gruplarını birleştirir; bkz. edit.js applyBeam
      applyBeam(doc, op.ids, op.levels, () => 'b' + (doc.nextId++));
      return [];
    }
  }
  return [];
}

// ---------- silgi ----------
function eraseAt(pt) {
  eraseBarInk(pt);
  const staff = staffOfY(pt.y);
  const lay = layouts[staff];
  if (!lay) return;
  const lp = headerPoint(toLocal(pt, staff), staff);
  for (const [id, g] of lay.geoms) {
    const b = g.box;
    if (lp.x >= b.minX - 0.2 && lp.x <= b.maxX + 0.2 && lp.y >= b.minY - 0.2 && lp.y <= b.maxY + 0.2 && !eraseBatch.ids.has(id)) {
      if (g.type === 'keysig') {
        // donanımdan yalnız üstünden geçilen arızayı sil
        const it = g.items.find(a => lp.x >= a.x - 0.15 && lp.x <= a.x + (ACCS[a.acc] || { w: 1 }).w + 0.15 && Math.abs(lp.y - (8 - a.p) / 2) < 1.6);
        if (it) { eraseBatch.keyItems = eraseBatch.keyItems || new Set(); eraseBatch.keyItems.add(id + '|' + it.p); }
        continue;
      }
      eraseBatch.ids.add(id);
      const el = stage.querySelector(`[data-id="${id}"]`);
      if (el) el.style.opacity = 0.25;
    }
  }
  // bekleyen arıza
  pendingAcc = pendingAcc.filter(p => !(p.staff === staff && Math.abs(p.x - 0.5 - lp.x) < 1 && Math.abs(p.y - lp.y) < 1.5));
}
function commitErase() {
  if (rhythm || calib || wlib || veri) (rhythm || calib || wlib || veri).erases++;
  const ids = eraseBatch ? [...eraseBatch.ids] : [];
  const keyItems = eraseBatch && eraseBatch.keyItems ? [...eraseBatch.keyItems] : [];
  eraseBatch = null;
  if (!ids.length && !keyItems.length) { if (barPend) drawPendBar(); else render(); return; }
  if (barPend) commitBarPend(); // bekleyen ölçü önce tanınır, sonra silinir
  pushUndo();
  for (const x of doc.symbols) if (ids.includes(x.id)) logFix(x, 'erase', symDesc(x), null);
  doc.symbols = doc.symbols.filter(s => !ids.includes(s.id));
  for (const k of keyItems) {
    const [id, p] = k.split('|');
    const ks = doc.symbols.find(s => s.id === id);
    if (ks) ks.accs = ks.accs.filter(a => a.p !== +p);
  }
  doc.symbols = doc.symbols.filter(s => s.type !== 'keysig' || s.accs.length);
  changed();
  toast(`${ids.length + keyItems.length} sembol silindi`);
}

// ---------- seçim ve düzenleyici ----------
// çatal: uçlarındaki tutamaçtan sürüklenerek uzatılır/kısaltılır
const HAIR_GRAB = 0.9, HAIR_MIN = 1;
const hairEnd = s => (s.endX != null ? s.endX : s.type === 'volta' ? voltaEnd(s) : s.x + 6);
// çatal, ottava, pedal ve volta parantezi uçlarından sürüklenerek boyutlandırılır
const isSpan = s => SPANS.has(s.type) || s.type === 'volta';
function voltaEnd(s) { for (const lay of layouts) { const g = lay && lay.geoms.get(s.id); if (g) return g.x2; } return s.x + 6; }

function hitTest(pt) {
  const staff = staffOfY(pt.y);
  const lay = layouts[staff];
  const lp = headerPoint(toLocal(pt, staff), staff);
  let best = null, bd = Infinity;
  if (lay) for (const [id, g] of lay.geoms) {
    const b = g.box;
    const dx = Math.max(b.minX - lp.x, 0, lp.x - b.maxX), dy = Math.max(b.minY - lp.y, 0, lp.y - b.maxY);
    const d = Math.hypot(dx, dy);
    if (d < 0.6 && d < bd) { bd = d; best = { id, g, lp }; }
  }
  return { staff, lp, hit: best };
}

function handleSelectTap(pt) {
  if (measureTap(pt)) return;
  // kement seçimi varken kalemle dokunmak seçimin kopyasını oraya koyar (seçim yerinde kalır)
  if (multi.size && !barOn()) { cloneAt(pt); return; }
  if (multi.size) { multi = new Set(); render(); updateMultiBar(); }
  const { staff, lp, hit } = hitTest(pt);
  if (!hit && lp.x < CLEF_END && lp.y > -1.5 && lp.y < 5.5) {
    pushUndo();
    const st = doc.staves[staff];
    // çok partili eserde viyola ve viyolonsel için Do anahtarları da
    const cyc = isMultiDoc(doc) ? ['treble', 'bass', 'alto', 'tenor'] : ['treble', 'bass'];
    st.clef = cyc[(cyc.indexOf(st.clef) + 1) % cyc.length] || 'treble';
    changed();
    toast(`${CLEFS[st.clef].label} anahtarı`);
    return;
  }
  if (!hit) { closeEditor(); return; }
  selected = hit.id;
  const sym = hit.g.sym;
  if (sym.type === 'note') {
    let bh = sym.heads[0], bd = Infinity;
    for (const h of hit.g.heads) { const d = Math.abs(h.y - lp.y); if (d < bd) { bd = d; bh = h; } }
    selectedHeadP = bh.p;
    if (settings.sound) preview(soundingPitches(sym.id), 0.4, timbreOfSym(sym.id));
  }
  render();
  openEditor();
}

function selSym() { return doc.symbols.find(s => s.id === selected); }

/** Kement seçiminin kopyasını dokunulan yere koy (pano değişmez; seçim yerinde kalır, art arda dokunulabilir) */
function cloneAt(pt) {
  const { hit } = hitTest(pt);
  if (hit && multi.has(hit.id)) return; // seçimin kendisine dokunuş: bir şey yapma
  const c = copySymbols(doc, [...multi]);
  if (!c) return;
  const staff = staffOfY(pt.y);
  const lp = headerPoint(toLocal(pt, staff), staff);
  const start = zonesFor(doc, staff).musicStart + 0.2;
  const x = pasteSpot(doc, c, staff, Math.max(lp.x, start), start);
  pushUndo();
  const ids = pasteSymbols(doc, c, staff, x);
  changed();
  toast(`${ids.length} sembol çoğaltıldı — başka yere de dokunabilirsiniz; bitirmek için Kapat ya da parmakla dokunun`);
}

// ---------- ölçü seçimi ----------
// Seç modunda bir ölçünün boş yerine çift dokunmak ölçüyü seçer; seçim varken başka ölçünün boş yerine dokunmak aralığı
// o ölçünün tamamına, bir unsuruna (nota, sus…) dokunmak o unsura kadar uzatır (kısmi seçim: barSel.cut).
const barOn = () => !!(barSel && barSel.multi === multi);
const musicStartOf = staff => zonesFor(doc, staff).musicStart;
/** Dokunuş ölçü seçimiyle ilgiliyse işler ve true döner */
function measureTap(pt) {
  const { staff, lp, hit } = hitTest(pt);
  const inStaff = lp.y > -2 && lp.y < 6 && lp.x > musicStartOf(staff);
  if (barOn()) {
    if (inStaff && staff === barSel.staff) {
      const el = hit && hit.g.sym && typeof hit.g.sym.x === 'number' && !NOT_CUT.has(hit.g.sym.type) ? hit.g.sym : null;
      const j = measureIndexAt(doc, staff, el ? el.x : lp.x);
      barSel.b = j;
      barSel.cut = el && j !== barSel.a ? { x: el.x, side: j > barSel.a ? 'end' : 'start' } : null;
      selectMeasures();
      return true;
    }
    return false;
  }
  if (multi.size) return false; // kement seçimi varken dokunuşlar çoğaltır
  if (hit || !inStaff) { lastEmptyTap = null; return false; }
  const now = Date.now(), prev = lastEmptyTap;
  lastEmptyTap = { t: now, x: pt.x, y: pt.y };
  if (prev && now - prev.t < 450 && Math.hypot(pt.x - prev.x, pt.y - prev.y) < 1.5) {
    lastEmptyTap = null;
    const i = measureIndexAt(doc, staff, lp.x);
    barSel = { staff, a: i, b: i };
    selectMeasures();
    return true;
  }
  return false;
}
const NOT_CUT = new Set(['bar', 'clef', 'keysig', 'timesig', 'slur']);
function selectMeasures() {
  const { staff, a, b, cut } = barSel;
  $('editor').hidden = true; selected = null; pasteArmed = false;
  multi = measureRangeCut(doc, staff, a, b, musicStartOf(staff), cut);
  barSel.multi = multi;
  render(); updateMultiBar();
}
function clearBarSel() { barSel = null; multi = new Set(); render(); updateMultiBar(); }
/** Seçili ölçülerin arkasındaki bant */
function barSelSvg() {
  const b = barSelBox();
  if (!b) return '';
  // sağ üst köşedeki tutamaç: sağa çekilince seçim arkasına tekrarlanır
  const grip = b.closed ? `<g class="bargrip"><circle cx="${b.x1}" cy="${b.y}" r="0.55"/><path d="M${b.x1 - 0.25} ${b.y - 0.22}l0.22 0.22l-0.22 0.22M${b.x1 + 0.02} ${b.y - 0.22}l0.22 0.22l-0.22 0.22"/></g>` : '';
  return `<rect class="barsel" x="${b.x0}" y="${b.y}" width="${b.x1 - b.x0}" height="${b.h}" rx="0.3"/>` + grip;
}
/** Seçili ölçülerin bandı (svg koordinatı) */
function barSelBox() {
  if (!barOn()) return null;
  const { staff, a, b } = barSel, st = musicStartOf(staff);
  const m0 = measureBounds(doc, staff, Math.min(a, b), st), m1 = measureBounds(doc, staff, Math.max(a, b), st);
  if (!isFinite(m0.x0)) return null;
  let x0 = m0.x0, x1 = isFinite(m1.x1) ? m1.x1 : Math.max(m0.x0 + 4, lastX() + 1.5);
  // kısmi seçim: bant dokunulan unsurda biter (ya da başlar); tutamak ve ölçü taşıma yok
  const cut = barSel.cut;
  if (cut && cut.side === 'end') x1 = cut.x + 1.3;
  if (cut && cut.side === 'start') x0 = cut.x - 1.7;
  return { staff, x0, x1, y: rowY(staff) + STAFF_TOP - 1, h: 6, closed: !cut && isFinite(m1.x1), cut: !!cut };
}
function inBarSel(pt) {
  const b = barSelBox();
  return !!b && pt.x >= b.x0 && pt.x <= b.x1 && pt.y >= b.y && pt.y <= b.y + b.h;
}
function onBarGrip(pt) {
  const b = barSelBox();
  return !!b && b.closed && Math.hypot(pt.x - b.x1, pt.y - b.y) < 1.5;
}
// ---------- köşe tutamacını sağa çekerek tekrarlama ----------
function repDragMove(c, pt) {
  const b = c.box, w = b.x1 - b.x0;
  c.n = Math.max(0, Math.min(16, Math.floor((pt.x - c.x0) / w + 0.35)));
  let h = '';
  for (let k = 1; k <= c.n; k++) h += `<rect class="barghost" x="${b.x0 + k * w}" y="${b.y}" width="${w}" height="${b.h}" rx="0.3"/>`;
  if (c.n) h += `<text class="barcount" x="${b.x1 + c.n * w}" y="${b.y - 0.6}" text-anchor="end">×${c.n}</text>`;
  c.el.innerHTML = h;
}
function repDragEnd(c) {
  c.el.remove();
  if (!c.n) return;
  const { staff, a, b } = barSel;
  pushUndo();
  const ids = repeatMeasures(doc, staff, a, b, c.n, musicStartOf(staff));
  if (!ids.length) { undoStack.pop(); updateUndoButtons(); return; }
  changed();
  selectMeasures();
  toast(`Seçim ${c.n} kez tekrarlandı`);
}
// ---------- seçili ölçüleri sürükleyerek taşıma ----------
function measDragMove(c, pt) {
  const dx = pt.x - c.x0, dy = pt.y - c.y0;
  if (!c.dir) {
    if (Math.hypot(dx, dy) < 0.6) return;
    if (Math.abs(dy) > Math.abs(dx) && c.nh) { // dikey: seçili notaların perdesi
      current = { id: c.id, pitch: true, nh: c.nh, y0: c.y0, tap: c.tap, steps: 0, snap: null, rect: c.rect, t0: Date.now() };
      pitchDragMove(current, pt);
      return;
    }
    c.dir = 'move';
    c.box = barSelBox();
    c.el = document.createElementNS(NS, 'g');
    inkG.appendChild(c.el);
  }
  const b = c.box, lo = Math.min(barSel.a, barSel.b), hi = Math.max(barSel.a, barSel.b);
  const gap = measureGapAt(doc, b.staff, dx < 0 ? b.x0 + dx : b.x1 + dx, musicStartOf(b.staff));
  const ok = b.closed && (gap < lo || gap > hi + 1);
  c.gap = ok ? gap : null;
  const gx = gap === 0 ? musicStartOf(b.staff) : measureBounds(doc, b.staff, gap - 1, musicStartOf(b.staff)).x1;
  c.el.innerHTML = `<rect class="barghost" x="${b.x0 + dx}" y="${b.y}" width="${b.x1 - b.x0}" height="${b.h}" rx="0.3"/>`
    + (ok ? `<line class="bardrop" x1="${gx}" y1="${b.y - 0.8}" x2="${gx}" y2="${b.y + b.h + 0.8}"/>` : '');
}
function measDragEnd(c) {
  if (c.el) c.el.remove();
  if (!c.dir) { handleSelectTap(c.tap); return; }
  if (c.gap == null) { if (!c.box.closed) toast('Son ölçünün çizgisi yok — taşımak için önce ölçü çizgisi çizin', true); return; }
  const { staff, a, b } = barSel;
  pushUndo();
  const r = moveMeasures(doc, staff, a, b, c.gap, musicStartOf(staff));
  if (!r) { undoStack.pop(); updateUndoButtons(); return; }
  changed();
  barSel = { staff, a: r.a, b: r.b };
  selectMeasures();
  toast(`${r.b - r.a + 1} ölçü taşındı`);
}
// ---------- kement seçimini sürükleyerek taşıma ----------
/** Kement seçiminin kapladığı alan (svg koordinatı) */
function selBox() {
  let b = null;
  layouts.forEach((lay, si) => {
    if (!lay || !staffShown(si)) return;
    const oy = rowY(si) + STAFF_TOP;
    for (const [id, g] of lay.geoms) {
      if (!multi.has(id) || !g.box || g.sym.type === 'slur') continue;
      const r = { x0: g.box.minX, x1: g.box.maxX, y0: g.box.minY + oy, y1: g.box.maxY + oy };
      b = b ? { x0: Math.min(b.x0, r.x0), x1: Math.max(b.x1, r.x1), y0: Math.min(b.y0, r.y0), y1: Math.max(b.y1, r.y1) } : r;
    }
  });
  return b;
}
function inSelBox(pt) {
  const b = selBox();
  return !!b && pt.x >= b.x0 - 0.3 && pt.x <= b.x1 + 0.3 && pt.y >= b.y0 - 0.3 && pt.y <= b.y1 + 0.3;
}
/** Bırakılacak yer: gölgenin sol üst köşesine göre satır ve x */
function selDrop(c, dx, dy) {
  const b = c.box, staff = staffOfY((b.y0 + b.y1) / 2 + dy);
  const lp = headerPoint(toLocal({ x: b.x0 + dx, y: (b.y0 + b.y1) / 2 + dy }, staff), staff);
  const start = musicStartOf(staff) + 0.2;
  return { staff, x: Math.max(lp.x, start), start };
}
function selMoveMove(c, pt) {
  const dx = pt.x - c.x0, dy = pt.y - c.y0;
  if (!c.dir) {
    if (Math.hypot(dx, dy) < 0.6) return;
    const first = doc.symbols.find(s => multi.has(s.id) && s.type === 'note');
    if (Math.abs(dy) > Math.abs(dx) && (c.nh || first)) { // dikey: seçili notaların perdesi
      current = { id: c.id, pitch: true, nh: c.nh || { id: first.id, p: first.heads[0].p }, y0: c.y0, tap: c.tap, steps: 0, snap: null, rect: c.rect, t0: Date.now() };
      pitchDragMove(current, pt);
      return;
    }
    c.dir = 'move';
    c.box = selBox();
    c.clip = copySymbols(doc, [...multi]);
    c.rest = { ...doc, symbols: doc.symbols.filter(s => !multi.has(s.id)) }; // yer, seçim kalkmış hâliyle
    c.el = document.createElementNS(NS, 'g');
    inkG.appendChild(c.el);
  }
  const b = c.box, d = selDrop(c, dx, dy);
  c.drop = d;
  let line = '';
  if (c.clip) {
    const gx = pasteSpot(c.rest, c.clip, d.staff, d.x, d.start), gy = rowY(d.staff) + STAFF_TOP;
    line = `<line class="bardrop" x1="${gx}" y1="${gy - 1.5}" x2="${gx}" y2="${gy + 5.5}"/>`;
  }
  c.el.innerHTML = `<rect class="barghost" x="${b.x0 + dx}" y="${b.y0 + dy}" width="${b.x1 - b.x0}" height="${b.y1 - b.y0}" rx="0.3"/>` + line;
}
function selMoveEnd(c) {
  if (c.el) c.el.remove();
  if (!c.dir) { handleSelectTap(c.tap); return; }
  if (!c.drop) return;
  pushUndo();
  const ids = moveSymbols(doc, [...multi], c.drop.staff, c.drop.x, c.drop.start);
  if (!ids) { undoStack.pop(); updateUndoButtons(); return; }
  multi = new Set(ids); selected = null;
  changed(); updateMultiBar();
  toast(`${ids.length} sembol taşındı`);
}
function barEditAllowed() {
  if (isScroll(doc)) return true;
  toast('Ölçü ekleme ve kaldırma tek porte düzeninde çalışır: ⋮ Menü → Tek porteye çevir', true);
  return false;
}
$('mBarIns').onclick = () => {
  if (!barOn() || barSel.cut || !barEditAllowed()) return;
  const { staff, a, b } = barSel, lo = Math.min(a, b), n = Math.abs(b - a) + 1;
  pushUndo();
  insertMeasures(doc, staff, lo, n, 6, musicStartOf(staff), newId);
  changed();
  barSel = { staff, a: lo, b: lo + n - 1 };
  selectMeasures();
  toast(`${n} boş ölçü eklendi`);
};
$('mBarDel').onclick = () => {
  if (!barOn() || barSel.cut || !barEditAllowed()) return;
  const { staff, a, b } = barSel, n = Math.abs(b - a) + 1;
  pushUndo();
  removeMeasures(doc, staff, a, b, musicStartOf(staff));
  barSel = null; multi = new Set();
  changed(); updateMultiBar();
  toast(`${n} ölçü kaldırıldı`);
};
$('mSelAll').onclick = () => {
  const staff = barOn() ? barSel.staff : 0;
  barSel = { staff, a: 0, b: Math.max(0, measureCount(doc, staff) - 1) };
  selectMeasures();
};

// ---------- eseri donanımıyla göçürme ----------
const NOTE_NAMES = ['Do', 'Re', 'Mi', 'Fa', 'Sol', 'La', 'Si'];
let gcFrom = null; // kaynak perdenin oktavı için: { d, acc }
function gcFill(sel, items, val) { sel.innerHTML = items.map(([v, t]) => `<option value="${v}">${t}</option>`).join(''); sel.value = val; }
/** Seçilenlerden aralık: { k, n } ya da null */
function gcInterval() {
  const sys = doc.system || 'aeu';
  const fl = +$('gcFromL').value, fa = $('gcFromA').value || null, tl = +$('gcToL').value, ta = $('gcToA').value || null;
  const dir = +document.querySelector('[data-gcdir].on').dataset.gcdir;
  const from = { d: gcFrom.d - ((gcFrom.d % 7) + 7) % 7 + fl, acc: fa };
  const fu = pitchUnits(from.d, from.acc, sys);
  let best = null;
  for (let d = from.d - 8; d <= from.d + 8; d++) {
    if (((d % 7) + 7) % 7 !== tl) continue;
    const u = pitchUnits(d, ta, sys);
    if (dir > 0 ? u <= fu : u >= fu) continue;
    if (!best || (dir > 0 ? u < best.u : u > best.u)) best = { d, u };
  }
  return best ? { k: best.d - from.d, n: best.u - fu } : null;
}
function gcUpdate() {
  const iv = gcInterval(), unit = doc.system === 'west' ? 'yarım ses' : 'koma';
  $('gcInfo').textContent = iv ? `${Math.abs(iv.k)} basamak, ${Math.abs(iv.n)} ${unit} ${iv.n > 0 ? 'yukarı' : 'aşağı'}` : 'Aynı perde: göçürülecek aralık yok';
  $('gcApply').disabled = !iv;
}
$('mGocur').onclick = () => {
  const sys = doc.system || 'aeu';
  const notes = buildEvents(doc).filter(e => e.kind === 'note' && e.pitches.length);
  if (!notes.length) { toast('Eserde nota yok', true); return; }
  const last = notes[notes.length - 1].pitches.reduce((a, p) => p.d < a.d ? p : a); // karar: son notanın en pesi
  gcFrom = { d: last.d, acc: last.acc && last.acc !== 'natural' ? last.acc : null };
  const accOpts = [['', 'doğal'], ...accsFor(sys).filter(a => a !== 'natural').map(a => [a, accLabel(a, sys)])];
  const names = NOTE_NAMES.map((n, i) => [i, n]);
  const l = ((gcFrom.d % 7) + 7) % 7;
  gcFill($('gcFromL'), names, l); gcFill($('gcFromA'), accOpts, gcFrom.acc || '');
  gcFill($('gcToL'), names, (l + 3) % 7); gcFill($('gcToA'), accOpts, gcFrom.acc || '');
  gcUpdate();
  $('gocurDlg').showModal();
};
['gcFromL', 'gcFromA', 'gcToL', 'gcToA'].forEach(id => { $(id).onchange = gcUpdate; });
document.querySelectorAll('[data-gcdir]').forEach(b => { b.onclick = () => { document.querySelectorAll('[data-gcdir]').forEach(x => x.classList.toggle('on', x === b)); gcUpdate(); }; });
$('gcApply').onclick = () => {
  const iv = gcInterval();
  if (!iv) return;
  pushUndo();
  const r = transposeWithKey(doc, iv.k, iv.n, (d, si) => zonesFor(d, si).musicStart);
  $('gocurDlg').close();
  changed();
  if (barOn()) selectMeasures();
  toast(`Eser ${$('gcToL').selectedOptions[0].text}${$('gcToA').value ? ' ' + $('gcToA').selectedOptions[0].text : ''} perdesine göçürüldü` + (r.inexact ? ` — ${r.inexact} ses/arıza bu sistemde tam yazılamadı, en yakın yazımla yazıldı` : ''), !!r.inexact);
};

// ---------- notayı kalemle sürükleyerek perde değiştirme ----------
/** Dokunulan yer bir nota başının üstündeyse { id, p } */
/** Dokunulan yerdeki notaya bağlı işaret (artikülasyon ya da süsleme): { n, key } */
function markAt(pt) {
  const staff = staffOfY(pt.y), lay = layouts[staff];
  if (!lay) return null;
  const lp = headerPoint(toLocal(pt, staff), staff), pad = 0.25;
  let best = null, bd = Infinity;
  const consider = (n, key, b) => {
    if (lp.x < b.minX - pad || lp.x > b.maxX + pad || lp.y < b.minY - pad || lp.y > b.maxY + pad) return;
    const d = Math.hypot(lp.x - (b.minX + b.maxX) / 2, lp.y - (b.minY + b.maxY) / 2);
    if (d < bd) { bd = d; best = { n, key }; }
  };
  for (const g of lay.geoms.values()) {
    if (g.type !== 'note' || !g.sym) continue;
    if (g.sym.orn && g.ornBox) consider(g.sym, 'orn', g.ornBox);
    if (!g.sym.artic) continue;
    for (const m of articMarks(g)) {
      const hw = m.kind === 'fermata' ? 1.1 : /^trem/.test(m.kind) ? 0.65 : 0.6;
      consider(g.sym, m.kind, { minX: m.x - hw, maxX: m.x + hw, minY: m.y1, maxY: m.y2 });
    }
  }
  return best;
}
function markDragMove(c, pt) {
  const dx = pt.x - c.x0, dy = pt.y - c.y0;
  if (!c.moved && Math.hypot(dx, dy) < 0.3) return;
  if (!c.moved) { pushUndo(); c.moved = true; selected = c.n.id; }
  const r1 = v => Math.round(v * 10) / 10;
  const o = [r1(c.o0[0] + dx), r1(c.o0[1] + dy)], n = c.n;
  n.markOff = n.markOff || {};
  if (o[0] || o[1]) n.markOff[c.key] = o; else delete n.markOff[c.key];
  if (!Object.keys(n.markOff).length) delete n.markOff;
  render();
}
/** Yazı/çatal sürüklemesi bitti: kıpırdamadıysa dokunuştur (seçer ya da düzenleyiciyi açar) */
function dragEnd(st) {
  if (!st.moved) { if (st.wasSel) openEditor(); else handleSelectTap(st.tap); return; }
  if (st.sym.type === 'mrepeat') { // ölçü tekrarı bırakıldığı boş ölçünün ortasına oturur; dolu ölçüye bırakılırsa geri döner
    const s = st.sym, i = measureIndexAt(doc, s.staff, s.x), { x0, x1 } = measureBounds(doc, s.staff, i, musicStartOf(s.staff));
    const busy = doc.symbols.some(q => q !== s && q.staff === s.staff && (q.type === 'note' || q.type === 'rest' || q.type === 'mrepeat') && q.x > x0 + 1e-6 && q.x < x1 - 1e-6);
    if (busy || (i === 0 && s.staff === 0)) { s.x = st.sx; toast('Ölçü tekrarını boş bir ölçüye bırakın'); }
    else s.x = Math.round((x1 < Infinity ? (x0 + x1) / 2 : x0 + 2.5) * 10) / 10;
  }
  changed();
}
function noteHeadAt(pt) {
  const { hit, lp } = hitTest(pt);
  if (!hit || hit.g.type !== 'note') return null;
  let best = null, bd = Infinity;
  for (const h of hit.g.heads) {
    const d = Math.hypot((lp.x - h.x) / 1.1, (lp.y - h.y) / 0.75);
    if (d < 1 && d < bd) { bd = d; best = h; }
  }
  return best ? { id: hit.id, p: best.p } : null;
}
function pitchDragMove(c, pt) {
  const steps = dragSteps(pt.y - c.y0);
  if (steps === c.steps) return;
  if (!c.snap) {
    pushUndo();
    const group = multi.has(c.nh.id) ? [...multi] : [c.nh.id];
    c.snap = pitchDragStart(doc, group, group.length > 1 ? null : c.nh.p);
    if (!multi.has(c.nh.id)) { if (multi.size) { multi = new Set(); updateMultiBar(); } $('editor').hidden = true; selected = c.nh.id; selectedHeadP = c.nh.p; }
  }
  c.steps = steps;
  pitchDragApply(doc, c.snap, steps);
  if (!multi.size) selectedHeadP = c.nh.p + steps;
  render();
  if (settings.sound) preview(soundingPitches(c.nh.id), 0.3, timbreOfSym(c.nh.id));
}
function pitchDragEnd(c) {
  if (!c.snap) { if (multi.has(c.nh.id)) return; handleSelectTap(c.tap); return; }
  if (!c.steps) { undoStack.pop(); updateUndoButtons(); render(); return; }
  changed();
  if (!multi.size) openEditor();
  toast(`${Math.abs(c.steps)} basamak ${c.steps > 0 ? 'yukarı' : 'aşağı'}`);
}

// ---------- çoklu seçim ve toplu düzenleme ----------
let clip = store.get('nd.clip', null); // pano: başka esere de yapıştırılabilir
function selIds() { return multi.size ? [...multi] : selected ? [selected] : []; }
function pathLen(pts) { let l = 0; for (let i = 1; i < pts.length; i++) l += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y); return l; }

function finishLasso(st) {
  st.el.remove();
  if (pathLen(st.pts) < 0.8) { handleSelectTap(st.pts[0]); return; }
  const inside = lassoTest(st.pts);
  const ids = new Set();
  layouts.forEach((lay, si) => {
    if (!lay || !staffShown(si)) return;
    const z = lay.zones;
    for (const [id, g] of lay.geoms) {
      const s = g.sym, b = g.box;
      if (!b || !s || s.type === 'keysig' || (s.type === 'timesig' && si === 0 && z && s.x < z.musicStart)) continue;
      const oy = rowY(si) + STAFF_TOP;
      // notada baş(lar), diğerlerinde kutunun ortası
      const pts = g.type === 'note' ? g.heads.map(h => ({ x: h.x, y: h.y + oy })) : [{ x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2 + oy }];
      if (pts.some(inside)) ids.add(id);
    }
  });
  closeEditor();
  if (!ids.size) { multi = new Set(); render(); updateMultiBar(); toast('Kementin içinde sembol yok'); return; }
  if (ids.size === 1) { // tek sembol: her zamanki düzenleyici
    multi = new Set();
    selected = [...ids][0];
    const s = selSym();
    if (s && s.type === 'note') selectedHeadP = s.heads[0].p;
    render(); openEditor(); updateMultiBar();
    return;
  }
  multi = expandSelection(doc, ids);
  render(); updateMultiBar();
}

function updateMultiBar() {
  const bar = $('multiEd');
  if (!bar) return;
  const bars = barOn();
  const show = mode === 'select' && (multi.size > 0 || pasteArmed || bars);
  bar.hidden = !show;
  if (!show) return;
  const has = multi.size > 0;
  for (const id of ['mCopy', 'mCut', 'mDelete', 'mImgCopy', 'mImgShare', 'mDiaUp', 'mDiaDown', 'mChrUp', 'mChrDown', 'mChrN']) $(id).disabled = !has;
  $('mPaste').disabled = !clip;
  $('mBarRow').style.display = bars ? '' : 'none';
  // kısmi ölçü seçiminde ölçü ekleme/kaldırma yok (bütün ölçüler gerekir)
  for (const id of ['mBarIns', 'mBarDel']) $(id).disabled = bars && !!barSel.cut;
  $('mPaste').classList.toggle('on', pasteArmed);
  const unit = doc.system === 'west' ? 'yarım ses' : 'koma';
  if ($('mChrUnit').textContent !== unit) { $('mChrUnit').textContent = unit; $('mChrN').value = doc.system === 'west' ? 1 : 9; $('mChrN').max = doc.system === 'west' ? 12 : 53; }
  const noteSyms = doc.symbols.filter(s => multi.has(s.id) && s.type === 'note'), notes = noteSyms.length;
  $('mArtRow').style.display = notes ? '' : 'none';
  $('mStemRow').style.display = noteSyms.some(s => s.dur !== 'w') ? '' : 'none';
  $('mHeadRow').style.display = notes ? '' : 'none';
  $('mVoiceRow').style.display = voiceDoc(doc) && doc.symbols.some(s => multi.has(s.id) && (s.type === 'note' || s.type === 'rest')) ? '' : 'none';
  if (notes) buildMultiArtic(noteSyms);
  const music = doc.symbols.filter(s => multi.has(s.id) && (s.type === 'note' || s.type === 'rest'));
  $('mTupRow').style.display = music.length >= 2 ? '' : 'none';
  $('mTupDel').disabled = !music.some(s => s.tuplet);
  const lo = bars ? Math.min(barSel.a, barSel.b) + 1 : 0, hi = bars ? Math.max(barSel.a, barSel.b) + 1 : 0;
  const cloneHint = !bars && !pasteArmed && multi.size ? ' · sürükleyerek taşıyın, kopyası için başka yere dokunun' : '';
  $('mInfo').textContent = pasteArmed ? `Yapıştırılacak yere dokunun (${clip ? clip.syms.length : 0} sembol)`
    : bars && barSel.cut ? `${lo}–${hi}. ölçü seçili, ${barSel.cut.side === 'end' ? `${hi}. ölçüde dokunulan yere kadar` : `${lo}. ölçüde dokunulan yerden başlayarak`} (${multi.size} sembol) · sürükleyerek taşıyın; bütün ölçü için ölçünün boş yerine dokunun`
    : bars ? `${hi - lo + 1} ölçü seçili (${lo === hi ? lo : lo + '–' + hi}. ölçü) · ölçünün boş yerine dokunmak aralığı o ölçüye, bir notasına dokunmak o notaya kadar uzatır` : `${multi.size} sembol seçili${notes ? ` · ${notes} nota` : ''}${cloneHint}`;
}
function setClip(c) { clip = c; store.set('nd.clip', c); }
function copySel() {
  const c = copySymbols(doc, selIds());
  if (!c) return null;
  setClip(c);
  toast(`${c.syms.length} sembol kopyalandı — Yapıştır'a basıp yere dokunun`);
  updateMultiBar();
  return c;
}
function cutSel() {
  const ids = [...expandSelection(doc, selIds())];
  if (!copySel()) return;
  pushUndo();
  deleteSymbols(doc, ids);
  multi = new Set(); closeEditor();
  changed();
  toast(`${ids.length} sembol kesildi — Yapıştır'a basıp yere dokunun`);
}
function armPaste() {
  if (!clip) return;
  if (mode !== 'select') setMode('select');
  closeEditor();
  pasteArmed = !pasteArmed;
  updateMultiBar();
  if (pasteArmed) toast('Yapıştırılacak yere dokunun');
}
function pasteAt(pt) {
  pasteArmed = false;
  const staff = staffOfY(pt.y);
  const lp = headerPoint(toLocal(pt, staff), staff);
  const start = zonesFor(doc, staff).musicStart + 0.2;
  const x = pasteSpot(doc, clip, staff, Math.max(lp.x, start), start); // ölçünün/notaların arasına otur
  pushUndo();
  const ids = pasteSymbols(doc, clip, staff, x);
  multi = new Set(ids); selected = null;
  changed();
  toast(`${ids.length} sembol yapıştırıldı`);
}
function multiEdit(fn) {
  const ids = selIds();
  if (!ids.length) return;
  pushUndo();
  fn(ids);
  changed();
  if (selected && !multi.size) openEditor();
}
// n'leme: seçili nota ve susları (okuma sırasıyla) tek gruba al
document.querySelectorAll('[data-tup]').forEach(b => b.onclick = () => {
  const n = +b.dataset.tup;
  multiEdit(ids => {
    const set = new Set(ids);
    const syms = doc.symbols.filter(s => set.has(s.id) && (s.type === 'note' || s.type === 'rest'));
    if (syms.length < 2) return;
    const t = 't' + (doc.nextId++);
    for (const s of syms) { s.tuplet = t; if (n === 3) delete s.tupletN; else s.tupletN = n; }
  });
  updateMultiBar();
  toast(`${n}'${[6, 9].includes(n) ? 'lama' : 'leme'} yapıldı`);
});
$('mTupDel').onclick = () => {
  multiEdit(ids => {
    const groups = new Set(doc.symbols.filter(s => ids.includes(s.id) && s.tuplet).map(s => s.tuplet));
    for (const s of doc.symbols) if (groups.has(s.tuplet)) { delete s.tuplet; delete s.tupletN; }
  });
  updateMultiBar();
  toast("n'leme kaldırıldı");
};
// ---------- seçimi resim olarak kopyalama / paylaşma ----------
let imgBusy = false;
async function selImage() {
  const ex = excerptDoc(doc, selIds(), d => zonesFor(d, 0).musicStart);
  if (!ex) { toast('Seçimde nota yok', true); return null; }
  return docImage(ex, $('print'));
}
async function imageOut(share) {
  if (imgBusy) return;
  imgBusy = true;
  try {
    if (!share && navigator.clipboard && window.ClipboardItem && !Yerel.isNative()) {
      // panoya yazma kullanıcı dokunuşu sırasında başlamalı: görüntü söz (promise) olarak verilir
      const blob = selImage();
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob.then(b => { if (!b) throw new Error('boş'); return b; }) })]);
      toast('Resim panoya kopyalandı — başka bir uygulamaya yapıştırabilirsiniz');
      return;
    }
    const blob = await selImage();
    if (!blob) return;
    const name = safeName() + '.png';
    if (Yerel.isNative()) { await nativeOut(name, blob); return; }
    const file = new File([blob], name, { type: 'image/png' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: name }); return; }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
    toast(share ? 'Paylaşım desteklenmiyor — resim indirildi' : 'Pano desteklenmiyor — resim indirildi');
  } catch (e) {
    if (e && e.name === 'AbortError') return; // paylaşım penceresi kapatıldı
    console.error(e);
    toast('Resim hazırlanamadı: ' + (e && e.message || e), true);
  } finally { imgBusy = false; }
}
$('mImgCopy').onclick = () => imageOut(false);
$('mImgShare').onclick = () => imageOut(true);
$('mCopy').onclick = () => copySel();
$('mCut').onclick = () => cutSel();
$('mPaste').onclick = () => armPaste();
$('mDelete').onclick = () => { const n = multi.size; multiEdit(ids => deleteSymbols(doc, ids)); multi = new Set(); render(); updateMultiBar(); toast(`${n} sembol silindi`); };
$('mClose').onclick = () => { multi = new Set(); pasteArmed = false; render(); updateMultiBar(); };
$('mDiaUp').onclick = () => multiEdit(ids => transposeDiatonic(doc, ids, 1));
$('mDiaDown').onclick = () => multiEdit(ids => transposeDiatonic(doc, ids, -1));
$('mOctUp').onclick = () => multiEdit(ids => transposeDiatonic(doc, ids, 7));
$('mOctDown').onclick = () => multiEdit(ids => transposeDiatonic(doc, ids, -7));
const chrN = () => Math.max(1, Math.min(53, parseInt($('mChrN').value, 10) || 1));
$('mChrUp').onclick = () => multiEdit(ids => transposeChromatic(doc, ids, chrN()));
$('mChrDown').onclick = () => multiEdit(ids => transposeChromatic(doc, ids, -chrN()));
$('edCopy').onclick = () => copySel();
$('edPaste').onclick = () => armPaste();

function openEditor() {
  const s = selSym();
  if (!s) return closeEditor();
  const ed = $('editor');
  ed.hidden = false;
  const isNote = s.type === 'note', isRest = s.type === 'rest';
  const isSign = ['bar', 'keysig', 'timesig', 'slur', 'volta', 'nav', 'clef', 'text', 'hairpin', 'ottava', 'pedal', 'mrepeat'].includes(s.type);
  $('edTie').style.display = isNote ? '' : 'none';
  $('edLyric').style.display = isNote ? '' : 'none';
  $('edOrn').style.display = isNote ? '' : 'none';
  if (isNote) buildOrnButtons(s);
  $('edArt').style.display = isNote ? '' : 'none';
  if (isNote) buildArticButtons(s);
  $('edToGrace').style.display = isNote && !s.graces ? '' : 'none';
  $('edDelGrace').style.display = isNote && s.graces && s.graces.length ? '' : 'none';
  $('edDelHead').style.display = isNote && s.heads.length > 1 ? '' : 'none';
  $('edTie').classList.toggle('on', !!s.tie);
  $('edStemRow').style.display = isNote && s.dur !== 'w' ? '' : 'none';
  $('edHeadRow').style.display = isNote ? '' : 'none';
  if (isNote) document.querySelectorAll('[data-head]').forEach(b => b.classList.toggle('on', b.dataset.head === (s.head || 'normal')));
  $('edVoiceRow').style.display = (isNote || isRest) && voiceDoc(doc) ? '' : 'none';
  if (isNote || isRest) document.querySelectorAll('[data-voice]').forEach(b => b.classList.toggle('on', +b.dataset.voice === voiceOf(s)));
  if (isNote) document.querySelectorAll('[data-stem]').forEach(b => b.classList.toggle('on', b.dataset.stem === (s.stem || 'auto')));
  $('edTuplet').style.display = s.tuplet ? '' : 'none';
  $('edTupRow').style.display = s.tuplet ? '' : 'none';
  if (s.tuplet) {
    const n = s.tupletN || 3;
    $('edTuplet').textContent = `${tupletName(n)} kaldır`;
    [...document.querySelectorAll('[data-edtup]')].forEach(b => b.classList.toggle('on', +b.dataset.edtup === n));
  }
  $('edText').style.display = s.type === 'text' ? '' : 'none';
  $('edNudgeL').style.display = $('edNudgeR').style.display = s.type === 'text' || isSpan(s) ? '' : 'none';
  $('edHairShort').style.display = $('edHairLong').style.display = isSpan(s) ? '' : 'none';
  $('edHairFlip').style.display = s.type === 'hairpin' ? '' : 'none';
  $('edBarKinds').style.display = s.type === 'bar' ? '' : 'none';
  if (s.type === 'bar') document.querySelectorAll('[data-barkind]').forEach(b => b.classList.toggle('on', b.dataset.barkind === s.kind));
  $('edClefChg').style.display = s.type === 'bar' || isNote || isRest ? '' : 'none';
  if (s.type === 'bar') $('edClefChg').textContent = changesAfter(doc, s).clef ? 'Anahtar değişikliğini kaldır' : 'Anahtar değiştir';
  else if (isNote || isRest) $('edClefChg').textContent = clefBeforeNote(doc, s) ? 'Anahtar değişikliğini kaldır' : 'Buraya anahtar koy';
  $('edKeyChg').style.display = s.type === 'bar' || (s.type === 'keysig' && !isHeaderKeysig(s)) ? '' : 'none';
  $('edKeyChg').textContent = s.type === 'keysig' ? 'Donanımı düzenle' : 'Donanım değiştir';
  $('edTimeChg').style.display = s.type === 'timesig' || s.type === 'bar' ? '' : 'none';
  $('edTimeChg').textContent = s.type === 'bar' ? 'Ölçü değiştir…' : 'Ölçüyü değiştir…';
  const music = isNote || s.type === 'rest';
  $('edLoopStart').style.display = $('edLoopEnd').style.display = music ? '' : 'none';
  $('edLoopClear').style.display = loop.start ? '' : 'none';
  $('edLoopStart').classList.toggle('on', loop.start === s.id);
  $('edLoopEnd').classList.toggle('on', loop.end === s.id);
  $('edDur').style.display = isSign ? 'none' : '';
  $('edPitch').style.display = isSign ? 'none' : '';
  buildAccButtons();
  $('edAcc').style.display = isNote ? '' : 'none';
  [...ed.querySelectorAll('[data-dur]')].forEach(b => b.classList.toggle('on', b.dataset.dur === s.dur));
  $('edDot').classList.toggle('on', !!s.dots);
  [...ed.querySelectorAll('[data-acc]')].forEach(b => { b.style.display = isNote ? '' : 'none'; });
  $('edUp').style.display = $('edDown').style.display = $('edOctUp').style.display = $('edOctDown').style.display = isNote ? '' : 'none';
  if (isNote) {
    const h = s.heads.find(h => h.p === selectedHeadP) || s.heads[0];
    [...ed.querySelectorAll('[data-acc]')].forEach(b => b.classList.toggle('on', (h.acc || '') === b.dataset.acc));
  }
  $('edToRest').textContent = isRest ? 'Nota yap' : 'Sus yap';
  $('edUnbeam').style.display = s.beam ? '' : 'none';
  showEdTabs({ dur: !isSign, acc: isNote, orn: isNote, more: true });
  let info = '';
  if (isNote) {
    const ps = pitchesForNote(doc, s.id);
    info = `${describeNote(s)} · ${ps.map(p => pitchName(p.d, p.acc, doc.system)).join(' ')}`;
  } else if (isRest) info = 'Sus';
  else if (s.type === 'keysig') info = (isHeaderKeysig(s) ? 'Donanım: ' : 'Donanım değişikliği: ') + (s.accs.map(a => accLabel(a.acc, doc.system)).join(', ') || 'donanımsız');
  else if (s.type === 'clef') info = `Anahtar değişikliği: ${s.clef === 'bass' ? 'Fa' : 'Sol'} anahtarı (silince önceki anahtara döner, notaların sesi korunur)`;
  else if (s.type === 'timesig') info = `Ölçü ${s.num || '?'}/${s.den || '?'}` + (s.total ? ` · usûl toplamı (${s.total.num}/${s.total.den})` : '');
  else if (s.type === 'slur') info = 'Legato bağı';
  else if (s.type === 'text') {
    const r = textRole(s.text);
    if (s.chord) info = `Akor sembolü: ${s.text}${isChordText(s.text) ? '' : ' (okunamadı, çalınmaz)'} · dokunup düzenleyin, kalemle sürükleyerek taşıyın`;
    else info = (s.place === 'below' ? 'Alttaki yazı' : 'Üstteki yazı') + ': ' + s.text + ({ dyn: ' · nüans', tempo: ` · tempo ♩ = ${r.bpm}`, rit: ' · yavaşlayarak', atempo: ' · ilk tempoya dönüş', cresc: ' · kuvvetlenerek', dim: ' · hafifleyerek', pizz: ' · parmakla çalınır (arco yazılana kadar)', arco: ' · yayla çalınır' }[r.kind] || '') + ' · kalemle sürükleyerek taşıyın';
  } else if (s.type === 'hairpin') info = (s.line ? (s.kind === 'dim' ? 'dim. çizgisi' : 'cresc. çizgisi') : s.kind === 'dim' ? 'Decrescendo çatalı (>)' : 'Crescendo çatalı (<)') + ' · uçlarından sürükleyerek uzatın ya da kısaltın, ortasından taşıyın';
  else if (s.type === 'ottava') info = `${OTTAVA_LABELS[s.shift || 1]} · ${(s.shift || 1) > 0 ? (s.shift === 2 ? 'iki oktav tiz' : 'bir oktav tiz') : 'bir oktav pes'} çalınır · uçlarından sürükleyerek uzatın ya da kısaltın, ortasından taşıyın`;
  else if (s.type === 'pedal') info = 'Pedal · altındaki sesler pedalın sonuna kadar uzar · uçlarından sürükleyerek uzatın ya da kısaltın';
  else if (s.type === 'mrepeat') info = 'Ölçü tekrarı · bir önceki ölçü yeniden çalınır';
  else if (s.type === 'volta') info = `${s.n}. son · uçlarından sürükleyerek uzatın ya da kısaltın, ortasından taşıyın`;
  else if (s.type === 'nav') info = s.kind === 'segno' ? 'Senyö' : s.kind === 'coda' ? 'Coda' : s.kind === 'dc' ? 'D.C. (başa dön)' : `${s.text || 'Son'} (dönüşten sonra burada biter)`;
  else if (s.type === 'bar') {
    info = { single: 'Ölçü çizgisi', double: 'Çift ölçü çizgisi', dashed: 'Kesik ölçü çizgisi · iç usûlleri ayırır, ölçüyü bitirmez', repStart: 'Tekrar başı', repEnd: 'Tekrar sonu', repBoth: 'Tekrar sonu ve başı', final: 'Bitiş çizgisi' }[s.kind] || 'Ölçü çizgisi';
    // bu çizginin kapattığı ölçünün süresi
    const m = s.kind === 'dashed' ? checkMeasures(doc).find(m => m.segs.some(sg => sg.staff === s.staff && sg.x0 < s.x && (sg.toBar != null ? sg.toBar : sg.x1) > s.x))
      : checkMeasures(doc).find(m => m.closed && m.segs.some(sg => sg.staff === s.staff && sg.toBar === s.x));
    if (m) info += ' · ' + describeMeasure(m);
    if (s.auto) info += ' · kendiliğinden konuldu';
  }
  else info = 'Ölçü çizgisi';
  $('edInfo').textContent = info;
}
// arıza düğmeleri: belgenin yazım sistemine göre (AEU: 8 koma arızası + natürel)
let accButtonsFor = null;
function buildAccButtons() {
  const sys = doc.system || 'aeu';
  if (accButtonsFor === sys) return;
  accButtonsFor = sys;
  const row = $('edAcc');
  row.innerHTML = '';
  for (const acc of accsFor(sys)) {
    const b = document.createElement('button');
    b.dataset.acc = acc;
    b.title = accLabel(acc, sys);
    const w = ACCS[acc].w;
    b.innerHTML = `<svg viewBox="${-0.15} -2.3 ${w + 0.3} 3.8" width="${Math.round((w + 0.3) * 9)}" height="34" style="color:currentColor">${glyphSvg(acc, 0, 0)}</svg>`;
    row.appendChild(b);
  }
  const none = document.createElement('button');
  none.dataset.acc = '';
  none.textContent = 'Arızasız';
  row.appendChild(none);
}

// düzenleyici sekmeleri: yalnız seçili sekmenin düğmeleri görünür; son seçilen sekme hatırlanır
let edTab = 'dur', edTabsOk = {};
function showEdTabs(ok) {
  edTabsOk = ok;
  const tab = ok[edTab] ? edTab : Object.keys(ok).find(k => ok[k]);
  const ed = $('editor');
  const shown = Object.keys(ok).filter(k => ok[k]);
  for (const b of ed.querySelectorAll('[data-edtab]')) {
    b.hidden = !ok[b.dataset.edtab];
    b.classList.toggle('on', b.dataset.edtab === tab);
    b.setAttribute('aria-selected', b.dataset.edtab === tab);
  }
  ed.querySelector('.edtabs').hidden = shown.length < 2;
  for (const p of ed.querySelectorAll('[data-pane]')) p.hidden = p.dataset.pane !== tab;
}
$('editor').querySelector('.edtabs').addEventListener('click', e => {
  const b = e.target.closest('[data-edtab]');
  if (!b) return;
  e.stopPropagation();
  edTab = b.dataset.edtab;
  showEdTabs(edTabsOk);
});

function closeEditor() {
  $('editor').hidden = true;
  if (selected) { selected = null; render(); }
}
function editSel(fn) {
  const s = selSym();
  if (!s) return;
  pushUndo();
  const before = symDesc(s);
  // arıza ayrı yazılıp sonra notaya bağlandıysa mürekkebi notada durur: düzeltmeyle birlikte kaydet
  const accInk = s.heads ? s.heads.filter(h => h.accInk).map(h => ({ p: h.p, ink: h.accInk })) : [];
  fn(s);
  logFix(s, 'edit', before, symDesc(s), accInk.length && JSON.stringify(before.heads) !== JSON.stringify(symDesc(s).heads) ? { accInk } : {});
  changed();
  openEditor();
}

$('editor').addEventListener('click', e => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.dur) editSel(s => { s.dur = b.dataset.dur; if (['w', 'h', 'q'].includes(s.dur)) delete s.beam; });
  else if (b.dataset.acc !== undefined) editSel(s => {
    const h = s.heads.find(h => h.p === selectedHeadP) || s.heads[0];
    const next = b.dataset.acc || null;
    // el yazısından tanınmış arıza başka bir arızaya düzeltildi → bu yazımı doğru adıyla öğren
    if (h.accInk && h.acc && next && next !== h.acc && !veri) {
      templates.push({ name: next, strokes: h.accInk.map(st => st.map(([x, y]) => ({ x, y }))) });
      store.set('nd.templates', templates);
      pd = createPDollar(templates);
      delete h.accInk;
      setTimeout(() => toast(`Düzeltildi — bu yazımı "${accLabel(next, doc.system)}" olarak öğrendim`), 50);
    }
    h.acc = next;
    if (settings.sound) setTimeout(() => preview(soundingPitches(s.id), 0.4, timbreOfSym(s.id)));
  });
});
$('edDot').onclick = () => editSel(s => { s.dots = s.dots ? 0 : 1; });
$('edUp').onclick = () => editSel(s => { s.heads.forEach(h => h.p++); selectedHeadP++; if (settings.sound) setTimeout(() => preview(soundingPitches(s.id), 0.35, timbreOfSym(s.id))); });
$('edDown').onclick = () => editSel(s => { s.heads.forEach(h => h.p--); selectedHeadP--; if (settings.sound) setTimeout(() => preview(soundingPitches(s.id), 0.35, timbreOfSym(s.id))); });
// oktav: bütün başlar (ve çarpmalar) 7 basamak; yazılı arızalar korunur
const octSel = n => editSel(s => { transposeDiatonic(doc, [s.id], n); selectedHeadP += n; if (settings.sound) setTimeout(() => preview(soundingPitches(s.id), 0.35, timbreOfSym(s.id))); });
$('edOctUp').onclick = () => octSel(7);
$('edOctDown').onclick = () => octSel(-7);
$('edToRest').onclick = () => editSel(s => {
  if (s.type === 'note') { s.type = 'rest'; s._heads = s.heads; delete s.heads; delete s.beam; }
  else { s.type = 'note'; s.heads = s._heads || [{ p: 4, acc: null }]; delete s._heads; selectedHeadP = s.heads[0].p; }
});
// ---------- süsleme ve çarpma (düzenleyici) ----------
function buildOrnButtons(s) {
  const row = $('edOrn');
  row.innerHTML = '';
  for (const o of ORN_CLASSES) {
    const b = document.createElement('button');
    b.title = ORN_LABELS[o];
    const w = ORN_W[o];
    b.innerHTML = `<svg viewBox="-0.2 -1.8 ${w + 0.4} 2.2" width="${Math.round((w + 0.4) * 11)}" height="26"><path transform="scale(0.004 -0.004)" d="${ORN_GLYPHS[o]}" fill="currentColor"/></svg>`;
    b.classList.toggle('on', s.orn === o);
    b.onclick = () => editSel(x => { if (x.orn === o) { delete x.orn; delete x.ornAcc; } else x.orn = o; });
    row.appendChild(b);
  }
  // yardımcı sesin arızası: üst komşu (işaretin üstünde), alt komşu (altında)
  const box = $('edOrnAcc');
  box.innerHTML = '';
  const sys = doc.system || 'aeu';
  for (const slot of (s.orn && ORN_AUX[s.orn]) || []) {
    const r = document.createElement('div');
    r.className = 'row';
    r.innerHTML = `<span class="lbl">${slot === 'up' ? 'Üst ses' : 'Alt ses'}</span>`;
    const cur = (s.ornAcc || {})[slot] || null;
    for (const acc of [null, ...accsFor(sys)]) {
      const b = document.createElement('button');
      b.title = acc ? accLabel(acc, sys) : 'Arızasız (dizideki perde)';
      if (acc) { const w = ACCS[acc].w; b.innerHTML = `<svg viewBox="-0.15 -2.3 ${w + 0.3} 3.8" width="${Math.round((w + 0.3) * 7)}" height="26">${glyphSvg(acc, 0, 0)}</svg>`; }
      else b.textContent = '–';
      b.classList.toggle('on', acc === cur);
      b.onclick = () => editSel(x => {
        const oa = { ...(x.ornAcc || {}) };
        if (acc) oa[slot] = acc; else delete oa[slot];
        if (Object.keys(oa).length) x.ornAcc = oa; else delete x.ornAcc;
      });
      r.appendChild(b);
    }
    box.appendChild(r);
  }
}
// ---------- artikülasyon (düzenleyici ve toplu seçim) ----------
const ARTIC_ICON = { staccato: [0, 0.6, '-0.9 -0.4 1.8 1.6'], tenuto: [0, 0.6, '-0.9 -0.4 1.8 1.6'], accent: [0, 0.6, '-0.9 -0.4 1.8 1.6'], fermata: [0, 1.6, '-1.3 -0.1 2.6 1.9'], downbow: [0, 1.3, '-0.9 0.1 1.8 1.5'], upbow: [0, 1.3, '-0.9 0.1 1.8 1.5'], breath: [0, 1.0, '-0.7 0 1.4 1.2'], trem1: [0, 0, '-0.9 -0.9 1.8 1.8'], trem2: [0, 0, '-0.9 -0.9 1.8 1.8'], trem3: [0, 0, '-0.9 -0.9 1.8 1.8'] };
function articButton(kind, on, onclick) {
  const b = document.createElement('button');
  const [x, y, vb] = ARTIC_ICON[kind];
  b.title = ARTIC_LABELS[kind];
  b.innerHTML = `<svg viewBox="${vb}" width="26" height="22">${articSvg({ kind, x, y })}</svg>`;
  b.classList.toggle('on', on);
  b.onclick = onclick;
  return b;
}
function buildArticButtons(s) {
  const row = $('edArt');
  row.innerHTML = '<span class="lbl">Artikülasyon</span>';
  for (const k of ARTICS) row.appendChild(articButton(k, (s.artic || []).includes(k), () => editSel(x => { toggleArtic(x, k); })));
}
/** Toplu seçim: seçili notaların hepsinde varsa kaldırır, yoksa hepsine ekler */
function buildMultiArtic(notes) {
  const row = $('mArtRow');
  row.innerHTML = '<span class="lbl">Artikülasyon</span>';
  for (const k of ARTICS) {
    const all = notes.length > 0 && notes.every(n => (n.artic || []).includes(k));
    row.appendChild(articButton(k, all, () => {
      multiEdit(ids => { for (const n of doc.symbols) if (ids.includes(n.id) && n.type === 'note') toggleArtic(n, k, !all); });
      updateMultiBar();
    }));
  }
}
// seçili notayı sağındaki notanın çarpması yap
$('edToGrace').onclick = () => {
  const s = selSym();
  if (!s || s.type !== 'note') return;
  const next = doc.symbols.filter(x => x.type === 'note' && x.staff === s.staff && x.x > s.x + 0.3).sort((a, b) => a.x - b.x)[0];
  if (!next) { toast('Sağında nota yok', true); return; }
  pushUndo();
  logFix(s, 'toGrace', symDesc(s), null);
  next.graces = (next.graces || []).concat(s.heads.map(h => ({ p: h.p, acc: h.acc || null })));
  doc.symbols = doc.symbols.filter(x => x !== s);
  selected = next.id; selectedHeadP = next.heads[0].p;
  changed(); openEditor();
  toast('Çarpma yapıldı');
};
$('edDelGrace').onclick = () => editSel(s => { delete s.graces; doc.symbols = doc.symbols.filter(x => !(x.type === 'slur' && x.fromGrace != null && x.from === s.id)); });

// ---------- güfte ----------
let lyricStart = null;
$('edLyric').onclick = () => { const s = selSym(); if (s && s.type === 'note') openLyrics(s.id); };
function openLyrics(id) {
  lyricStart = id;
  fillVerseBtns();
  loadLyricDlg();
  $('lyricDlg').showModal();
  setTimeout(() => { const t = $('lyricText'); t.focus(); t.setSelectionRange(t.value.length, t.value.length); }, 60);
}
function loadLyricDlg() {
  $('lyricText').value = detokenize(existingUnits(lyricTargets(doc, lyricStart), curVerse));
  updateLyricPreview();
}
function updateLyricPreview() {
  const units = tokenize($('lyricText').value);
  const n = lyricTargets(doc, lyricStart).length;
  $('lyricPreview').innerHTML = units.map((u, i) => `<span class="${u.cont ? 'cont' : ''}${i >= n ? ' over' : ''}">${u.cont ? '—' : escapeHtml(u.text + (u.hyphen ? '-' : ''))}</span>`).join('');
  const info = $('lyricInfo');
  info.textContent = units.length > n ? `${units.length} hece, ama bu notadan sonra ${n} nota var: ${units.length - n} hece sığmaz.` : `${units.length} hece → ${n} notanın ilk ${units.length} tanesine.`;
  info.classList.toggle('over', units.length > n);
}
const escapeHtml = s => String(s).replace(/[<>&"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]));
$('lyricText').addEventListener('input', updateLyricPreview);
$('lyricText').addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); $('lyricApply').click(); } });
$('lyricApply').onclick = () => {
  pushUndo();
  const r = applyLyrics(lyricTargets(doc, lyricStart), tokenize($('lyricText').value), curVerse);
  $('lyricDlg').close();
  changed(); openEditor();
  const k = verseCount(doc) > 1 ? ` (${verseName(curVerse)})` : '';
  toast(r.overflow ? `Söz yazıldı${k} — ${r.overflow} hece sığmadı` : `Söz yazıldı${k}`);
};
// ---------- Söz: iki yöntem ----------
//  kalem (pen): satırın sözü bir kerede yazılır (S Pen ile metne dönüştürme), heceler başladıkları notaya
//               dokunularak yerleştirilir; aradaki notalar önceki heceyi uzatır (melisma), "Saz" notaya SAZ yazar ve sonraki heceye kadar çizgiyle sürer
//  klavye (key): notanın altındaki kutuya hece yazılır; boşluk → sonraki nota, tire → heceyi bir nota uzat
let sozMode = null;      // null | 'pen' | 'key'
let sozPen = null;       // { lyr: Map(id → söz), items: [{id, gap}], staff, gapNext }
let sozKey = null;       // { lyr: Map(id → söz), cur: notaKimliği }
// söz durumu: bütün kıtalar (note.lyric + note.verses)
const lyricOf = s => (s.lyric || s.verses ? JSON.stringify({ l: s.lyric || null, v: s.verses || null }) : null);
const lyricState = () => new Map(doc.symbols.filter(s => s.type === 'note').map(s => [s.id, lyricOf(s)]));
function restoreLyricState(map) {
  for (const s of doc.symbols) if (s.type === 'note' && map.has(s.id)) {
    const j = map.get(s.id), o = j ? JSON.parse(j) : { l: null, v: null };
    if (o.l) s.lyric = o.l; else delete s.lyric;
    if (o.v) s.verses = o.v; else delete s.verses;
  }
}
const sameLyrics = map => doc.symbols.every(s => s.type !== 'note' || !map.has(s.id) || lyricOf(s) === map.get(s.id));
// ---------- güfte kıtaları ----------
// Söz araçları (kalem, klavye, Söz yaz penceresi) seçili kıtaya yazar. Seçici: mevcut kıtalar + bir yeni kıta.
let curVerse = 1;
const verseName = v => `${v}. kıta`;
function fillVerseBtns() {
  const n = verseCount(doc);
  if (curVerse > n + 1) curVerse = Math.max(1, n);
  document.querySelectorAll('[data-versebtns]').forEach(box => {
    box.innerHTML = Array.from({ length: n + 1 }, (_, i) => i + 1).map(v =>
      `<button type="button" data-verse="${v}" class="${v === curVerse ? 'active' : ''}" title="${v > n ? 'Yeni kıta' : verseName(v)}">${v > n && n ? '+ ' + v : v}</button>`).join('');
  });
  $('verseNumsSoz').checked = !!doc.verseNums;
}
document.querySelectorAll('[data-versebtns]').forEach(box => box.addEventListener('click', e => {
  const b = e.target.closest('button[data-verse]');
  if (!b) return;
  curVerse = +b.dataset.verse;
  fillVerseBtns();
  if ($('lyricDlg').open) loadLyricDlg();
}));
function setVerseNums(on) { pushUndo(); if (on) doc.verseNums = true; else delete doc.verseNums; changed(); }
$('verseNumsSoz').onchange = () => setVerseNums($('verseNumsSoz').checked);
$('verseNums').onchange = () => setVerseNums($('verseNums').checked);
/** Söz oturumu bitti: değişiklik varsa tek adımda geri alınabilir olsun */
function commitLyricSession(map) {
  if (sameLyrics(map)) { render(); return; }
  const now = lyricState();
  restoreLyricState(map);
  pushUndo();
  restoreLyricState(now);
  changed();
}

$('sozBtn').onclick = () => {
  if (sozMode) { setSozMode(null); return; }
  fillVerseBtns();
  $('sozDlg').showModal();
};
$('sozPenBtn').onclick = () => { $('sozDlg').close(); setSozMode('pen'); };
$('sozKeyBtn').onclick = () => { $('sozDlg').close(); setSozMode('key'); };
function setSozMode(m) {
  closeSozPen(true); closeSozKey(true);
  sozMode = m;
  $('sozBtn').classList.toggle('active', !!m);
  if (m) {
    finalizeGroup();
    if (graceMode) { graceMode = false; $('graceBtn').classList.remove('active'); }
    closeEditor();
    const k = curVerse > 1 || verseCount(doc) > 1 ? `, ${verseName(curVerse)}` : '';
    toast(m === 'pen' ? `Söz (kalem${k}): sözün başlayacağı notaya dokunun` : `Söz (klavye${k}): sözün başlayacağı notaya dokunun`);
  } else toast('Söz kapalı');
}
/** Dokunulan nota (yoksa o satırda en yakın nota) */
function noteNear(pt) {
  const { staff, lp, hit } = hitTest(pt);
  if (hit && hit.g.type === 'note') return { id: hit.id, staff };
  const lay = layouts[staff];
  let best = null, bd = Infinity;
  if (lay) for (const [id, g] of lay.geoms) if (g.type === 'note') { const d = Math.abs(g.sym.x - lp.x); if (d < bd) { bd = d; best = id; } }
  return best && bd < 4 ? { id: best, staff } : null;
}
function sozTap(pt) {
  const n = noteNear(pt);
  if (!n) { toast('Bir notaya dokunun'); return; }
  // akorun diğer simgesi ya da bağlı devam notası: söz alan notaya çevir
  const seq = lyricSeq(doc);
  if (!seq.some(q => q.id === n.id)) {
    const sym = doc.symbols.find(s => s.id === n.id);
    const prev = seq.filter(q => q.staff === sym.staff && q.x <= sym.x + 0.8).pop();
    if (!prev) return;
    n.id = prev.id;
  }
  if (sozMode === 'pen') sozPenTap(n);
  else if (sozMode === 'key') sozKeyGo(n.id, n.staff);
}
/** Notanın ekran konumu (görünmüyorsa sayfayı kaydırır) */
function noteScreen(id, staff, dy) {
  const s = doc.symbols.find(q => q.id === id);
  if (!s) return null;
  let rect = svg.getBoundingClientRect();
  const sx = () => rect.left + s.x * S(), sy = () => rect.top + (rowY(staff) + STAFF_TOP + dy) * S();
  const vw = window.innerWidth, vh = window.visualViewport ? window.visualViewport.height : window.innerHeight;
  let dx = 0, dyy = 0;
  if (sx() < 40) dx = sx() - vw * 0.3; else if (sx() > vw - 40) dx = sx() - vw * 0.6;
  if (sy() < 60) dyy = sy() - vh * 0.3; else if (sy() > vh - 60) dyy = sy() - vh * 0.5;
  if (dx || dyy) { sheet.scrollLeft += dx; sheet.scrollTop += dyy; rect = svg.getBoundingClientRect(); }
  return { x: sx(), y: sy() };
}

// --- kalemle: yaz, notalara dokunarak yerleştir ---
const penSyls = () => tokenize($('lyricBarText').value).filter(u => !u.cont);
function sozPenTap(n) {
  if (!sozPen) {
    sozPen = { lyr: lyricState(), items: [{ id: n.id }], staff: n.staff, gapNext: false };
    $('lyricBarText').value = '';
    $('lyricBar').hidden = false;
    sozPenUpdate();
    setTimeout(() => { $('lyricBarText').focus(); placeLyricBar(); }, 60);
    return;
  }
  if (sozPen.gapNext) {
    sozPen.items.push({ id: n.id, gap: true });
    sozPen.gapNext = false;
  } else {
    const used = sozPen.items.filter(it => !it.gap).length;
    if (used >= penSyls().length) { toast('Sıradaki hece yok — önce sözü yazın'); return; }
    sozPen.items.push({ id: n.id });
  }
  sozPen.staff = n.staff;
  sozPenUpdate();
}
function sozPenUpdate() {
  if (!sozPen) return;
  const syls = penSyls();
  let k = 0;
  const items = sozPen.items.map(it => it.gap ? { id: it.id, gap: true } : { id: it.id, syl: syls[k++] });
  restoreLyricState(sozPen.lyr);
  applyPlacements(doc, items, curVerse);
  const placed = Math.min(k, syls.length);
  $('lyricBarChips').innerHTML = syls.map((u, i) => `<span class="${i < placed ? 'done' : i === placed ? 'next' : ''}">${escapeHtml(u.text)}</span>`).join('');
  $('lyricBarInfo').textContent = !syls.length ? 'Satırın sözünü yazın; ilk hece dokunduğunuz notaya gelir.'
    : sozPen.gapNext ? 'Sazın başladığı notaya dokunun (SAZ yazılır)'
    : placed < syls.length ? `Sıradaki: ${syls[placed].text} — başladığı notaya dokunun`
    : 'Bütün heceler yerleşti. Sözü sürdürebilir ya da Tamam diyebilirsiniz.';
  $('lyricBarBack').disabled = sozPen.items.length < 2 && !sozPen.gapNext;
  render();
  placeLyricBar();
}
function placeLyricBar() {
  if (!sozPen) return;
  const bar = $('lyricBar');
  const rect = svg.getBoundingClientRect();
  const h = bar.offsetHeight || 160;
  let top = rect.top + (rowY(sozPen.staff) + STAFF_TOP + 9.6 + (curVerse - 1) * VERSE_GAP) * S();
  const vh = window.visualViewport ? window.visualViewport.height : window.innerHeight;
  if (top + h > vh - 8) {
    const before = sheet.scrollTop;
    sheet.scrollTop += top + h - (vh - 8);
    top -= sheet.scrollTop - before;
    if (top + h > vh - 8) top = Math.max(8, vh - 8 - h);
  }
  bar.style.top = `${Math.max(8, top)}px`;
}
function closeSozPen(keep) {
  if (!sozPen) return;
  const o = sozPen;
  sozPen = null;
  $('lyricBar').hidden = true;
  $('lyricBarText').blur();
  if (!keep) { restoreLyricState(o.lyr); render(); return; }
  commitLyricSession(o.lyr);
}
$('lyricBarText').addEventListener('input', sozPenUpdate);
$('lyricBarText').addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); $('lyricBarApply').click(); } });
$('lyricBarApply').onclick = () => { closeSozPen(true); toast('Söz kaydedildi — başka bir notaya dokunarak yeni söz yazabilirsiniz'); };
$('lyricBarCancel').onclick = () => closeSozPen(false);
$('lyricBarGap').onclick = () => { if (!sozPen) return; sozPen.gapNext = true; sozPenUpdate(); };
$('lyricBarBack').onclick = () => {
  if (!sozPen) return;
  if (sozPen.gapNext) sozPen.gapNext = false;
  else if (sozPen.items.length > 1) sozPen.items.pop();
  sozPenUpdate();
};
if (window.visualViewport) window.visualViewport.addEventListener('resize', () => { placeLyricBar(); placeKeyBox(); });
sheet.addEventListener('scroll', () => { if (sozPen) placeLyricBar(); if (sozKey) placeKeyBox(); });

// --- klavyeyle: nota nota ---
// Kutunun başında görünmez bir işaret durur: boş kutuda geri silme tuşu onu siler, böylece Android klavyesinde
// de (tuş olayı gelmese bile) "önceki hamleyi geri al" anlaşılır
const KEY_MARK = '​';
const keyText = s => { const L = s && getLyric(s, curVerse); return L && !L.cont ? L.text : ''; };
function setKeyBox(text, selectAll) {
  const box = $('lyricKey');
  const cur = sozKey && doc.symbols.find(q => q.id === sozKey.cur);
  const CL = cur && getLyric(cur, curVerse);
  box.placeholder = CL ? (CL.cont ? '—' : CL.text) : 'hece';
  box.value = KEY_MARK + text;
  if (selectAll && text) box.setSelectionRange(1, box.value.length);
  else box.setSelectionRange(box.value.length, box.value.length);
}
function sozKeyGo(id, staff) {
  if (!sozKey) sozKey = { lyr: lyricState(), cur: null, hist: [] };
  else if (sozKey.cur && sozKey.cur !== id) sozKey.hist.push({ cur: sozKey.cur, staff: sozKey.staff, lyr: lyricState() });
  sozKey.cur = id;
  sozKey.staff = staff;
  sozKey.touched = false;
  const box = $('lyricKey');
  box.hidden = false;
  $('lyricKeySaz').hidden = false;
  selected = id;
  render();
  placeKeyBox();
  box.focus();
  setKeyBox(keyText(doc.symbols.find(q => q.id === id)), true);
}
function placeKeyBox() {
  if (!sozKey) return;
  const p = noteScreen(sozKey.cur, sozKey.staff, 9.4 + (curVerse - 1) * VERSE_GAP);
  if (!p) return;
  const box = $('lyricKey');
  box.style.left = `${Math.max(4, p.x - box.offsetWidth / 2)}px`;
  box.style.top = `${p.y - box.offsetHeight / 2}px`;
  const saz = $('lyricKeySaz');
  saz.style.left = `${box.offsetLeft + box.offsetWidth + 6}px`;
  saz.style.top = `${p.y - saz.offsetHeight / 2}px`;
}
function sozKeyLive(text) {
  const s = doc.symbols.find(q => q.id === sozKey.cur);
  if (!s) return;
  const t = text.trim();
  const L = getLyric(s, curVerse);
  if (t) setLyric(s, curVerse, { text: t, hyphen: false });
  else if (L && !L.cont) setLyric(s, curVerse, null);
}
/** Boş kutuda geri silme: son hamle (boşluk, tire ya da notaya dokunma) geri alınır, önceki hece düzenlenebilir olur */
function sozKeyBack() {
  const h = sozKey.hist.pop();
  if (!h) { setKeyBox('', false); return; }
  restoreLyricState(h.lyr);
  sozKey.cur = h.cur;
  sozKey.staff = h.staff;
  sozKey.touched = true;
  selected = h.cur;
  setKeyBox(keyText(doc.symbols.find(q => q.id === h.cur)), false);
}
$('lyricKey').addEventListener('input', () => {
  if (!sozKey) return;
  const box = $('lyricKey');
  const raw = box.value;
  if (!raw.startsWith(KEY_MARK)) {
    // işaret silindi: kutu boşken geri silmeye basıldı
    if (raw.replace(/​/g, '') === '') sozKeyBack();
    else setKeyBox(raw.replace(/​/g, ''), false);
    render();
    placeKeyBox();
    return;
  }
  let v = raw.replace(/​/g, '');
  let moved = false;
  // Android klavyesi tuş olayı göndermez: boşluk ve tire yazının içinden yakalanır
  while (/[ -]/.test(v)) {
    const m = v.match(/[ -]/);
    const before = v.slice(0, m.index);
    v = v.slice(m.index + 1);
    const prev = { cur: sozKey.cur, staff: sozKey.staff, lyr: lyricState() };
    // dokunulmamış boş kutu: notadaki eski hece korunur (boşlukla üstünden geçilebilir)
    const keep = !sozKey.touched && !before ? keyText(doc.symbols.find(q => q.id === sozKey.cur)) : before;
    const next = keyStep(doc, sozKey.cur, keep, m[0], curVerse);
    moved = true;
    if (!next) { box.value = ''; closeSozKey(true); toast('Eserin sonuna gelindi'); return; }
    sozKey.hist.push(prev);
    sozKey.touched = false;
    sozKey.cur = next;
    sozKey.staff = doc.symbols.find(q => q.id === next).staff;
  }
  if (moved) {
    if (v) { sozKey.touched = true; setKeyBox(v, false); sozKeyLive(v); }
    else setKeyBox('', false);
    selected = sozKey.cur;
  } else { sozKey.touched = true; sozKeyLive(v); }
  render();
  placeKeyBox();
});
// Saz düğmesi: notaya SAZ (art arda basışta uzatma çizgisi) yazılır, sonraki notaya geçilir (kutuya yazılmış hece atılır). Odak kutuda kalır, klavye kapanmaz
$('lyricKeySaz').addEventListener('pointerdown', e => e.preventDefault());
$('lyricKeySaz').addEventListener('mousedown', e => e.preventDefault());
$('lyricKeySaz').onclick = () => {
  if (!sozKey) return;
  const prev = { cur: sozKey.cur, staff: sozKey.staff, lyr: lyricState() };
  const next = keyStep(doc, sozKey.cur, '', 'saz', curVerse);
  if (!next) { $('lyricKey').value = ''; closeSozKey(true); toast('Eserin sonuna gelindi'); render(); return; }
  sozKey.hist.push(prev);
  sozKey.touched = false;
  sozKey.cur = next;
  sozKey.staff = doc.symbols.find(q => q.id === next).staff;
  selected = next;
  $('lyricKey').focus();
  setKeyBox('', false);
  render();
  placeKeyBox();
};
$('lyricKey').addEventListener('keydown', e => {
  if (e.key === 'Enter') { e.preventDefault(); closeSozKey(true); toast('Söz kaydedildi'); }
  else if (e.key === 'Escape') { e.preventDefault(); closeSozKey(false); }
});
function closeSozKey(keep) {
  if (!sozKey) return;
  const o = sozKey;
  sozKey = null;
  const box = $('lyricKey');
  box.hidden = true;
  $('lyricKeySaz').hidden = true;
  box.blur();
  selected = null;
  if (!keep) { restoreLyricState(o.lyr); render(); return; }
  commitLyricSession(o.lyr);
}

$('lyricClear').onclick = () => {
  pushUndo();
  applyLyrics(lyricTargets(doc, lyricStart), [], curVerse);
  $('lyricDlg').close();
  changed(); openEditor();
  toast('Söz silindi');
};

$('edDelHead').onclick = () => editSel(s => {
  if (!s.heads || s.heads.length < 2) return;
  s.heads = s.heads.filter(h => h.p !== selectedHeadP);
  selectedHeadP = s.heads[0].p;
});
$('edTie').onclick = () => editSel(s => { if (s.tie) delete s.tie; else s.tie = true; });
/** 3 → "3'lemeyi", 6 → "6'lamayı" (kaldır düğmesi için) */
function tupletName(n) { return [6, 9].includes(n) ? `${n}'lamayı` : `${n}'lemeyi`; }
document.querySelectorAll('[data-edtup]').forEach(b => b.onclick = () => editSel(s => {
  const n = +b.dataset.edtup;
  for (const x of doc.symbols) if (x.tuplet === s.tuplet) { if (n === 3) delete x.tupletN; else x.tupletN = n; }
}));
$('edTuplet').onclick = () => editSel(s => { const t = s.tuplet; doc.symbols.forEach(x => { if (x.tuplet === t) { delete x.tuplet; delete x.tupletN; } }); });
document.querySelectorAll('[data-barkind]').forEach(b => b.onclick = () => editSel(s => { if (s.type === 'bar') { s.kind = b.dataset.barkind; delete s.auto; } }));
// sap yönü: ilk yazımda kendiliğinden; istenirse elle çevrilir
function stemDirOf(id) {
  for (const lay of layouts) { const g = lay && lay.geoms.get(id); if (g && g.dir) return g.dir; }
  return 'up';
}
const STEM_MSG = { flip: 'Saplar çevrildi', up: 'Saplar yukarı', down: 'Saplar aşağı', auto: 'Sap yönü kendiliğinden' };
document.querySelectorAll('[data-stem]').forEach(b => { b.onclick = () => { editSel(s => setStems(doc, [s.id], b.dataset.stem, stemDirOf)); toast(STEM_MSG[b.dataset.stem]); }; });
// nota başı biçimi (çarpı, baklava, üçgen, eğik çizgi); olağan baş alanı siler
const setHead = (n, h) => { if (h === 'normal') delete n.head; else n.head = h; };
document.querySelectorAll('[data-head]').forEach(b => { b.onclick = () => { editSel(s => setHead(s, b.dataset.head)); toast(`Baş: ${NOTEHEAD_LABELS[b.dataset.head]}`); }; });
document.querySelectorAll('[data-mhead]').forEach(b => { b.onclick = () => { multiEdit(ids => { for (const n of doc.symbols) if (ids.includes(n.id) && n.type === 'note') setHead(n, b.dataset.mhead); }); toast(`Seçili notaların başı: ${NOTEHEAD_LABELS[b.dataset.mhead]}`); }; });
document.querySelectorAll('[data-mstem]').forEach(b => { b.onclick = () => { multiEdit(ids => setStems(doc, ids, b.dataset.mstem, stemDirOf)); toast(STEM_MSG[b.dataset.mstem]); }; });
// porte başına iki ses: seçili nota/sus (kirişli notada bütün kiriş grubu) öbür sese geçer
document.querySelectorAll('[data-voice]').forEach(b => { b.onclick = () => { editSel(s => setVoice(doc, [s.id], +b.dataset.voice)); toast(b.dataset.voice === '2' ? '2. ses' : '1. ses'); }; });
document.querySelectorAll('[data-mvoice]').forEach(b => { b.onclick = () => { multiEdit(ids => setVoice(doc, ids, +b.dataset.mvoice)); toast(b.dataset.mvoice === '2' ? 'Seçilenler 2. ses' : 'Seçilenler 1. ses'); }; });
$('edUnbeam').onclick = () => editSel(s => { const b = s.beam; doc.symbols.forEach(x => { if (x.beam === b) { delete x.beam; delete x.bk; } }); });
// ---------- yazı (nüans, tempo, ifade) ve çatal ----------
// Seç modunda portenin üstüne ya da altına uzun basılınca yazı kutusu açılır; yeri türünü belirler
// (üst: tempo, bölüm, saz; alt: nüans, ifade). Yazıya dokununca düzenleyici; seçili yazı kalemle sürüklenir.
const TILES_UP = ['♩ = 60', '♩ = 72', '♩ = 88', '♩ = 100', '♩ = 120', 'Ağır', 'Ağırca', 'Orta', 'Yürükçe', 'Yürük', 'rit.', 'a tempo', 'pizz.', 'arco', '( Saz…… )', 'Zemin', 'Nakarat', 'Meyan', 'Aranağme'];
const TILES_DN = ['ppp', 'pp', 'p', 'mp', 'mf', 'f', 'ff', 'fff', 'fp', 'sf', 'sfz', '<', '>', 'cresc.', 'dim.', 'rit.', 'a tempo', 'espressivo'];
const BOXED = new Set(['Zemin', 'Nakarat', 'Meyan', 'Aranağme']);
let textEd = null; // { id|null, staff, x, place, bold, italic, box }
function snapX(staff, x) { return snapMarkX(doc, staff, x); }
function openTextAt(pt) {
  const { staff, lp, hit } = hitTest(pt);
  if (hit && hit.g.sym.type === 'text') { selected = hit.id; render(); openTextDlg(hit.g.sym); return; }
  if (lp.x < CLEF_END) return;
  closeEditor();
  openTextDlg(null, { staff, x: snapX(staff, lp.x), place: lp.y < 2 ? 'above' : 'below' });
}
function openTextDlg(sym, at) {
  textEd = sym ? { id: sym.id, staff: sym.staff, x: sym.x, place: sym.place || 'above', bold: sym.bold, italic: !!sym.italic, box: !!sym.box, chord: !!sym.chord }
    : { id: null, ...at, bold: undefined, italic: false, box: false, chord: undefined };
  $('textIn').value = sym ? sym.text : '';
  $('textDel').hidden = !sym;
  textDlgSync();
  $('textDlg').showModal();
  setTimeout(() => $('textIn').focus(), 50);
}
/** Yazı kutusundaki yazı akor sembolü mü: elle seçilmediyse üstteki, akor gibi okunan yazı akor sayılır */
const textIsChord = (t, v) => (t.chord != null ? t.chord : t.place === 'above' && isChordText(v) && !TILES_UP.includes(v.trim()));
function textDlgSync() {
  const t = textEd, up = t.place === 'above';
  const chord = textIsChord(t, $('textIn').value);
  $('textChord').classList.toggle('on', chord);
  $('textDlgTitle').textContent = up ? 'Yazı — portenin üstü (tempo, bölüm, saz)' : 'Yazı — portenin altı (nüans, ifade)';
  $('textPlace').textContent = up ? 'Alta al' : 'Üste al';
  $('textLyric').hidden = up || !!t.id;
  const role = textRole($('textIn').value);
  const bold = t.bold != null ? t.bold : role.kind === 'tempo';
  $('textB').classList.toggle('on', bold);
  $('textI').classList.toggle('on', t.italic);
  $('textBox').classList.toggle('on', t.box);
  $('textTiles').innerHTML = (chord ? CHORD_TILES : up ? TILES_UP : TILES_DN).map(v => {
    const cls = DYNAMICS.includes(v) ? ' class="dyn"' : '';
    const label = v === '<' ? '&lt; çatal' : v === '>' ? 'çatal &gt;' : v;
    return `<button type="button"${cls} data-tile="${v.replace(/"/g, '&quot;')}">${label}</button>`;
  }).join('');
}
function textApply(text) {
  const t = textEd;
  const v = (text != null ? text : $('textIn').value).trim();
  $('textDlg').close();
  textEd = null;
  if (v === '<' || v === '>') { // çatal
    pushUndo();
    doc.symbols.push({ id: newId(), type: 'hairpin', staff: t.staff, x: t.x, endX: t.x + 6, kind: v === '<' ? 'cresc' : 'dim', place: t.place });
    changed();
    toast('Çatal eklendi — uzunluğunu Seç modunda dokunup ayarlayın');
    return;
  }
  const old = t.id && doc.symbols.find(q => q.id === t.id);
  if (!v) { if (old) { pushUndo(); doc.symbols = doc.symbols.filter(q => q !== old); changed(); } return; }
  pushUndo();
  const sym = old || { id: newId(), type: 'text', staff: t.staff, x: t.x };
  const chord = textIsChord(t, v);
  sym.text = v; sym.place = chord ? 'above' : t.place;
  if (chord) sym.chord = true; else delete sym.chord;
  if (t.bold != null) sym.bold = t.bold; else delete sym.bold;
  if (t.italic) sym.italic = true; else delete sym.italic;
  if (t.box || (!old && text != null && BOXED.has(v))) sym.box = true; else delete sym.box;
  if (!old) doc.symbols.push(sym);
  changed();
  if (old) openEditor();
}
// ---------- işaret paleti ----------
// Nüans, artikülasyon, tempo ve bölüm işaretleri. Öğeye dokununca seçili kalır, porteye her dokunuşta bir tane konur;
// ya da öğe porteye sürüklenip bırakılır. Artikülasyon notaya iliştirilir; kement seçimi varken dokunulursa seçimin
// notalarına eklenir. Notalar, suslar ve arızalar kalemle yazılır.
let palOpen = false, palArmed = null, palTab = store.get('nd.palTab') || PALETTE_TABS[0].id;
if (!PALETTE_TABS.some(t => t.id === palTab)) palTab = PALETTE_TABS[0].id;
function renderPalette() {
  $('palBtn').classList.toggle('active', palOpen);
  $('palette').hidden = !palOpen;
  if (!palOpen) return;
  const esc = v => v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  $('palTabs').innerHTML = PALETTE_TABS.map(t => `<button type="button" data-paltab="${t.id}" class="${t.id === palTab ? 'on' : ''}">${t.label}</button>`).join('');
  const tab = PALETTE_TABS.find(t => t.id === palTab);
  $('palItems').innerHTML = tab.items.map(it => {
    const cls = [it.dyn ? 'dyn' : '', it.key === palArmed ? 'armed' : ''].filter(Boolean).join(' ');
    const ico = it.kind === 'orn' ? `<svg class="palorn" viewBox="-0.2 -1.8 ${ORN_W[it.orn] + 0.4} 2.2" width="${Math.round((ORN_W[it.orn] + 0.4) * 11)}" height="26" aria-hidden="true"><path transform="scale(0.004 -0.004)" d="${ORN_GLYPHS[it.orn]}" fill="currentColor"/></svg>` : '';
    return `<button type="button" data-pal="${it.key}"${cls ? ` class="${cls}"` : ''}>${ico}${esc(it.label)}</button>`;
  }).join('');
  // ipucu listenin sonunda, öğelerle birlikte kayar: dar ekranda listeye yer kalsın
  const it = palArmed && paletteItem(palArmed);
  const hint = document.createElement('div');
  hint.className = 'palhint';
  $('palItems').appendChild(hint);
  hint.textContent = it ? `“${it.label}” seçili: porteye dokundukça konur. Bitirmek için yeniden dokunun.`
    : palTab === 'artic' ? 'Notanın üstüne sürükleyin ya da dokunup notaya dokunun; yeniden bırakmak kaldırır. Kement seçimi varken dokunmak hepsine ekler.'
    : palTab === 'orn' ? 'Süslemeyi notanın üstüne sürükleyin ya da dokunup notaya dokunun; yeniden bırakmak kaldırır. Yardımcı sesin arızası için işaretin üstüne (alt ses: altına) kalemle arıza yazın ya da Seç modunda notaya dokunun. Kement seçimi varken dokunmak hepsine koyar.'
    : palTab === 'chord' ? 'Akoru başladığı notanın üstüne sürükleyin ya da dokunup porteye dokunun. Başka bir akor için porte üstüne uzun basıp yazın (ör. F#m7b5, Bb/D) ve Akor düğmesini açın.'
    : palTab === 'more' ? 'Glissando ve portamento başladığı notaya, arpej akora bırakılır; yeniden bırakmak kaldırır. 8va ve pedal çizgileri Seç modunda uçlarından uzatılır. Ölçü tekrarı boş ölçüye konur.'
    : 'Porteye sürükleyin ya da dokunup porteye dokunun.';
}
function setPalette(open) {
  palOpen = open;
  if (!open) palArmed = null;
  renderPalette();
}
$('palBtn').onclick = () => setPalette(!palOpen);
$('palClose').onclick = () => setPalette(false);
$('palTabs').addEventListener('click', e => {
  const b = e.target.closest('[data-paltab]');
  if (!b) return;
  palTab = b.dataset.paltab; store.set('nd.palTab', palTab);
  renderPalette();
  $('palItems').scrollTop = 0;
});
/** Palet öğesini porte noktasına koy (sayfa koordinatı); başarılıysa true */
function placeMark(item, pt) {
  if (!item) return false;
  finalizeGroup();
  const { staff, lp, hit } = hitTest(pt);
  if (lp.x < CLEF_END) { toast('İşareti ölçülerin içine koyun'); return false; }
  const at = { staff, x: lp.x, start: musicStartOf(staff), note: hit && hit.g.sym.type === 'note' ? hit.g.sym : null };
  if (item.kind === 'artic' || item.kind === 'flag' || item.kind === 'orn') {
    const n = at.note || markNoteNear(doc, staff, lp.x);
    if (!n) { toast('Bu işareti bir notanın üstüne bırakın'); return false; }
    at.note = n;
  }
  pushUndo();
  const r = applyMark(doc, item, at, newId);
  if (!r.ok) { undoStack.pop(); updateUndoButtons(); if (r.msg) toast(r.msg); return false; }
  changed();
  const name = item.name;
  toast(r.msg || (item.kind === 'hairpin' || item.kind === 'span' ? `${name} eklendi — uzunluğunu Seç modunda uçlarından sürükleyerek ayarlayın`
    : r.removed ? `${name} kaldırıldı` : `${name} eklendi`));
  return true;
}
// öğeye dokunma = seç/bırak; yana sürükleme = porteye bırak; dikey sürükleme = listeyi kaydır.
// Liste touch-action: none olduğundan (sürükleyip bırakma kalemle de çalışsın diye) tarayıcı kaydırmaz:
// kalemle de parmakla da kaydırmayı burada elle yaparız (bırakınca kısa bir süzülmeyle).
let palDrag = null, palFling = 0;
$('palItems').addEventListener('pointerdown', e => {
  if (e.button > 0) return;
  const b = e.target.closest('[data-pal]');
  const list = $('palItems');
  e.preventDefault();
  cancelAnimationFrame(palFling);
  try { list.setPointerCapture(e.pointerId); } catch { /* sentetik olay */ }
  palDrag = { id: e.pointerId, key: b ? b.dataset.pal : null, x: e.clientX, y: e.clientY, moved: false, mode: null,
    top0: list.scrollTop, vy: 0, ly: e.clientY, lt: e.timeStamp };
});
$('palItems').addEventListener('pointermove', e => {
  const d = palDrag;
  if (!d || e.pointerId !== d.id) return;
  const list = $('palItems');
  const dx = e.clientX - d.x, dy = e.clientY - d.y;
  if (!d.mode) {
    if (Math.hypot(dx, dy) < 10) return;
    d.moved = true;
    const canScroll = list.scrollHeight > list.clientHeight + 1;
    d.mode = canScroll && Math.abs(dy) > Math.abs(dx) ? 'scroll' : 'drag';
  }
  if (d.mode === 'scroll') {
    // kaydırırken paletin dışına (sola, porteye doğru) çıkılırsa öğe sürüklenmeye başlar
    if (d.key && e.clientX < $('palette').getBoundingClientRect().left - 12) d.mode = 'drag';
    else {
      list.scrollTop = d.top0 - dy;
      const dt = e.timeStamp - d.lt;
      if (dt > 0) d.vy = 0.8 * ((e.clientY - d.ly) / dt) + 0.2 * d.vy;
      d.ly = e.clientY; d.lt = e.timeStamp;
      return;
    }
  }
  if (!d.key) return;
  const g = $('palGhost');
  if (g.hidden) { g.textContent = paletteItem(d.key).label; g.hidden = false; }
  g.style.left = e.clientX + 'px'; g.style.top = e.clientY + 'px';
});
/** Kaydırma bırakılınca listeyi hızına göre bir süre daha kaydırır */
function palFlingStart(vy) {
  const list = $('palItems');
  let v = Math.max(-4, Math.min(4, vy)), last = performance.now();
  const step = now => {
    const dt = Math.min(40, now - last); last = now;
    list.scrollTop -= v * dt;
    v *= Math.pow(0.995, dt);
    if (Math.abs(v) > 0.02) palFling = requestAnimationFrame(step);
  };
  if (Math.abs(v) > 0.1) palFling = requestAnimationFrame(step);
}
function palDragEnd(e, cancel) {
  const d = palDrag;
  if (!d || e.pointerId !== d.id) return;
  palDrag = null;
  $('palGhost').hidden = true;
  if (cancel) return;
  if (d.mode === 'scroll') { if (e.timeStamp - d.lt < 80) palFlingStart(d.vy); return; }
  if (!d.key) return;
  const item = paletteItem(d.key);
  if (!d.moved) {
    // kement seçimi varken artikülasyona dokunmak: seçimin notalarına ekle/kaldır
    if (item.kind === 'artic' && mode === 'select' && multi.size) {
      const ids = [...multi];
      if (!doc.symbols.some(s => ids.includes(s.id) && s.type === 'note')) { toast('Seçimde nota yok'); return; }
      pushUndo();
      const n = articToNotes(doc, ids, item.artic);
      changed();
      toast(`${n} notada ${ARTIC_LABELS[item.artic]} değişti`);
      return;
    }
    if (item.kind === 'orn' && mode === 'select' && multi.size) {
      const ids = [...multi];
      if (!doc.symbols.some(s => ids.includes(s.id) && s.type === 'note')) { toast('Seçimde nota yok'); return; }
      pushUndo();
      const n = ornToNotes(doc, ids, item.orn);
      changed();
      toast(`${n} notada ${item.name} değişti`);
      return;
    }
    palArmed = palArmed === d.key ? null : d.key;
    renderPalette();
    return;
  }
  const el = document.elementFromPoint(e.clientX, e.clientY);
  if (!el || !el.closest('#sheet')) return; // porte dışına bırakıldı
  placeMark(item, eventPoint(e, svg.getBoundingClientRect()));
}
$('palItems').addEventListener('pointerup', e => palDragEnd(e, false));
$('palItems').addEventListener('pointercancel', e => palDragEnd(e, true));
$('textIn').addEventListener('input', () => textEd && textDlgSync());
$('textIn').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); textApply(); } });
$('textTiles').addEventListener('click', e => { const b = e.target.closest('[data-tile]'); if (b && textEd) textApply(b.dataset.tile); });
$('textOk').onclick = () => textEd && textApply();
$('textDel').onclick = () => { if (textEd) { $('textIn').value = ''; textApply(); closeEditor(); } };
$('textPlace').onclick = () => { textEd.place = textEd.place === 'above' ? 'below' : 'above'; textDlgSync(); };
$('textB').onclick = () => { const role = textRole($('textIn').value); const cur = textEd.bold != null ? textEd.bold : role.kind === 'tempo'; textEd.bold = !cur; textDlgSync(); };
$('textI').onclick = () => { textEd.italic = !textEd.italic; textDlgSync(); };
$('textBox').onclick = () => { textEd.box = !textEd.box; textDlgSync(); };
$('textChord').onclick = () => { textEd.chord = !textIsChord(textEd, $('textIn').value); if (textEd.chord) textEd.place = 'above'; textDlgSync(); };
$('textLyric').onclick = () => { $('textDlg').close(); textEd = null; $('sozDlg').showModal(); };
$('textDlg').addEventListener('close', () => { textEd = null; });
$('edText').onclick = () => { const s = selSym(); if (s && s.type === 'text') openTextDlg(s); };
const nudge = dx => editSel(s => { s.x = Math.round((s.x + dx) * 10) / 10; if (isSpan(s) && s.endX != null) s.endX = Math.round((s.endX + dx) * 10) / 10; });
$('edNudgeL').onclick = () => nudge(-0.5);
$('edNudgeR').onclick = () => nudge(0.5);
$('edHairLong').onclick = () => editSel(s => { s.endX = hairEnd(s) + 1; });
$('edHairShort').onclick = () => editSel(s => { s.endX = Math.max(s.x + HAIR_MIN, hairEnd(s) - 1); });
$('edHairFlip').onclick = () => editSel(s => { s.kind = s.kind === 'dim' ? 'cresc' : 'dim'; });

$('edDelete').onclick = () => {
  const s = selSym(); if (!s) return;
  pushUndo();
  if (s.type === 'clef') removeClef(doc, s); // notalar sesini koruyarak önceki anahtara göre yazılır
  else { logFix(s, 'delete', symDesc(s), null); doc.symbols = doc.symbols.filter(x => x !== s); }
  closeEditor(); changed();
};
// satır ortasında anahtar değişikliği (ölçü çizgisinin ardına)
$('edClefChg').onclick = () => {
  const s = selSym(); if (!s || (s.type !== 'bar' && s.type !== 'note' && s.type !== 'rest')) return;
  pushUndo();
  const c = s.type === 'bar' ? toggleClefAfterBar(doc, s, newId) : toggleClefBeforeNote(doc, s, newId);
  toast(c ? `${c.clef === 'bass' ? 'Fa' : 'Sol'} anahtarına geçildi` : 'Anahtar değişikliği kaldırıldı');
  changed(); openEditor();
};
// satır ortasında donanım değişikliği
let keyDlgBar = null, keyDlgMap = {};
function buildKeyRows() {
  const rows = $('keyRows');
  rows.innerHTML = '';
  const names = ['Do', 'Re', 'Mi', 'Fa', 'Sol', 'La', 'Si'];
  const sys = doc.system || 'aeu';
  [6, 2, 5, 1, 4, 0, 3].forEach(l => {
    const row = document.createElement('div');
    row.className = 'krow';
    row.innerHTML = `<span>${names[l]}</span>`;
    for (const acc of ['', ...accsFor(sys).filter(a => a !== 'natural')]) {
      const b = document.createElement('button');
      b.type = 'button';
      b.classList.toggle('on', (keyDlgMap[l] || '') === acc);
      if (acc) {
        const w = ACCS[acc].w;
        b.title = accLabel(acc, sys);
        b.innerHTML = `<svg viewBox="${-0.15} -2.3 ${w + 0.3} 3.8" width="${Math.round((w + 0.3) * 8)}" height="30" style="color:currentColor">${glyphSvg(acc, 0, 0)}</svg>`;
      } else b.textContent = '—';
      b.onclick = () => { if (acc) keyDlgMap[l] = acc; else delete keyDlgMap[l]; buildKeyRows(); };
      row.appendChild(b);
    }
    rows.appendChild(row);
  });
}
// ölçü işaretini klavyeyle yazma (kalemle yazılamayan büyük usûller için de: 120/4, 88/4)
$('edTimeChg').onclick = async () => {
  const s = selSym(); if (!s || (s.type !== 'timesig' && s.type !== 'bar')) return;
  const cur = s.type === 'timesig' ? s : null;
  const v = await ask({ title: 'Ölçü işareti', text: `Pay/payda yazın (ör. 9/8, 120/4). Pay 1–${TS_MAX_NUM}, payda 1, 2, 4, 8, 16 ya da 32. İçinde başka usûller barındıran büyük usûlde toplamı parantezle önce yazın: Zencir için (120/4) 16/4.`, input: cur ? `${cur.total ? `(${cur.total.num}/${cur.total.den}) ` : ''}${cur.num || ''}/${cur.den || ''}` : '', ok: 'Uygula' });
  if (v == null) return;
  const t = parseTimeSigFull(v);
  if (!t) { toast('Ölçü okunamadı: ör. 120/4 ya da (120/4) 16/4 yazın', true); return; }
  if (s.type === 'bar') {
    pushUndo();
    const n = setTimeAfterBar(doc, s, t, newId);
    selected = n.id; toast(`Ölçü ${t.num}/${t.den} oldu`);
    changed(); openEditor();
    return;
  }
  editSel(x => { x.num = t.num; x.den = t.den; if (t.total) x.total = t.total; else delete x.total; });
};
$('edKeyChg').onclick = () => {
  const s = selSym(); if (!s) return;
  // donanım sembolü düzenlenirken hemen önüne sanal bir çizgi konmuş gibi davranılır
  keyDlgBar = s.type === 'bar' ? { staff: s.staff, x: s.x } : { staff: s.staff, x: s.x - 0.01 };
  const ex = changesAfter(doc, keyDlgBar).keysig;
  keyDlgMap = ex ? keyMapOf(ex, clefAt(doc, ex.staff, ex.x)) : keyMapBefore(doc, keyDlgBar.staff, keyDlgBar.x + 0.01);
  buildKeyRows();
  $('keyDlg').showModal();
};
function applyKey(map) {
  if (!keyDlgBar) return;
  pushUndo();
  const k = setKeyAfterBar(doc, keyDlgBar, map, newId);
  $('keyDlg').close();
  if (k) { selected = k.id; toast('Donanım değişti'); } else { if (selSym() == null) selected = null; toast('Donanım değişikliği yok'); }
  changed(); if (selSym()) openEditor(); else closeEditor();
}
$('keyApply').onclick = () => applyKey(keyDlgMap);
$('keyClear').onclick = () => applyKey({});
$('edClose').onclick = closeEditor;
$('edPlay').onclick = () => startPlayback(selected);
$('edLoopStart').onclick = () => {
  const s = selSym(); if (!s || (s.type !== 'note' && s.type !== 'rest')) return;
  loop = { start: s.id, end: loop.end && loopSymbolsFrom(s.id, loop.end) ? loop.end : null };
  render(); openEditor();
  toast(loop.end ? 'Döngü hazır — Çal\'a basın' : 'Döngü başı — şimdi sonunu seçin (ya da Çal\'a basın)');
};
$('edLoopEnd').onclick = () => {
  const s = selSym(); if (!s || (s.type !== 'note' && s.type !== 'rest')) return;
  if (!loop.start || !loopSymbolsFrom(loop.start, s.id)) loop.start = firstMusicOfMeasure(s) || s.id;
  loop.end = s.id;
  render(); openEditor();
  toast('Döngü hazır — Çal\'a basın');
};
$('edLoopClear').onclick = () => { loop = { start: null, end: null }; render(); openEditor(); toast('Döngü kaldırıldı'); };
/** b, a'dan sonra mı (okuma sırasında)? */
function loopSymbolsFrom(a, b) {
  const seq = doc.symbols.filter(s => s.type === 'note' || s.type === 'rest').sort((p, q) => p.staff - q.staff || p.x - q.x);
  const ia = seq.findIndex(s => s.id === a), ib = seq.findIndex(s => s.id === b);
  return ia >= 0 && ib >= ia;
}
/** Sembolün bulunduğu ölçünün ilk notası */
function firstMusicOfMeasure(s) {
  const staff = doc.symbols.filter(x => x.staff === s.staff);
  const barBefore = Math.max(-Infinity, ...staff.filter(x => x.type === 'bar' && x.x < s.x).map(x => x.x));
  const first = staff.filter(x => (x.type === 'note' || x.type === 'rest') && x.x > barBefore).sort((p, q) => p.x - q.x)[0];
  return first ? first.id : null;
}

// ---------- çalma ----------
/** Notanın duyulan perdeleri (yazarken geri bildirim): göçüren çalgıda duyulan ses */
function soundingPitches(id) {
  const s = doc.symbols.find(x => x.id === id);
  return pitchesForNote(doc, id).map(p => soundingMidi(doc, s ? s.staff : 0, p));
}
/** Notanın partisinin tınısı (yazarken/düzenlerken duyulan ses) */
function timbreOfSym(id) {
  const s = doc.symbols.find(x => x.id === id);
  return timbreAtStaff(doc, s ? s.staff : 0);
}
let loadingSounds = false;
async function startPlayback(fromId = null) {
  finalizeGroup();
  if (stopPlayback) { stopPlayback(); stopPlayback = null; return; }
  if (loadingSounds) return;
  // tekrarlar ve 1./2. sonlar açılmış sıra; partiler: göçüren çalgılar duyulan seste, sessiz/tek çalma
  let events = soundEvents(doc, expandRepeats(doc), { mix: true });
  if (!events.some(e => e.kind === 'note')) { toast('Çalınacak nota yok'); return; }
  // gerçek kayıtlı çalgılar (piyano, yaylılar, nefesliler, kemençe): ilk çalışta indirilir, sonra önbellekten gelir
  const tmap = timbreMap(doc);
  const missing = missingSets(Object.keys(tmap).length ? tmap : { _: 'piano' }); // partisiz eser piyanoyla çalar
  if (missing.length) {
    loadingSounds = true;
    ensureAudio();
    const t = setTimeout(() => toast('Çalgı sesleri yükleniyor…'), 300);
    const ok = await Promise.all(missing.map(n => loadSet(n)));
    clearTimeout(t);
    loadingSounds = false;
    if (ok.includes(false)) toast('Çalgı sesleri yüklenemedi, sentezle çalınıyor');
  }
  let loopBeats = 0;
  if (loop.start && !fromId) {
    // döngü: başlangıçtan sona kadar olan bölüm, kesintisiz tekrar
    const has = (e, id) => e.syms.some(s => s.id === id);
    const i0 = events.findIndex(e => has(e, loop.start));
    let i1 = loop.end ? events.findIndex((e, i) => i >= i0 && has(e, loop.end)) : events.length - 1;
    if (i0 >= 0) {
      if (i1 < 0) i1 = events.length - 1;
      const base = events[i0].time;
      events = events.slice(i0, i1 + 1).map(e => ({ ...e, time: e.time - base }));
      const lastEv = events[events.length - 1];
      loopBeats = lastEv.time + lastEv.beats;
    }
  }
  let from = 0;
  if (fromId) { const ev = events.find(e => e.syms.some(s => s.id === fromId)); if (ev) from = ev.time; }
  const btn = $('play');
  btn.classList.add('playing'); setButton(btn, 'stop', 'Durdur');
  let lastStaff = -1;
  const symById = new Map(doc.symbols.map(x => [x.id, x]));
  const multiPlay = isMultiDoc(doc);
  stopPlayback = playEvents(events, doc.tempo, ids => {
    musicG.querySelectorAll('.playing').forEach(el => el.classList.remove('playing'));
    const syms = ids.map(id => symById.get(id)).filter(Boolean);
    for (const id of ids) {
      const el = musicG.querySelector(`[data-id="${id}"]`);
      if (el) el.classList.add('playing');
    }
    // çalan nota ekran dışındaysa yatay kaydır (en soldaki çalan notaya göre, bir kez)
    if (syms.length) {
      const px = Math.min(...syms.map(x => x.x)) * S();
      if (px < sheet.scrollLeft + 40 || px > sheet.scrollLeft + sheet.clientWidth - 40) sheet.scrollTo({ left: Math.max(0, px - sheet.clientWidth / 3), behavior: 'smooth' });
    }
    // dikey: tek partide satır değişince; çok partili eserde porteler arasında sıçramasın: yalnız çalan
    // partilerin hiçbiri ekranda değilse en üstteki çalan porteye kaydırılır
    const shown = syms.filter(x => staffShown(x.staff));
    if (!shown.length) return;
    const visible = x => { const top = rowY(x.staff) * S(); return top + 4 * S() > sheet.scrollTop && top + STAFF_TOP * S() < sheet.scrollTop + sheet.clientHeight; };
    if (multiPlay) {
      if (shown.some(visible)) return;
      const k = Math.min(...shown.map(x => rowsNow().row[x.staff]));
      sheet.scrollTo({ top: Math.max(0, k * SYS_H * S() - 20), behavior: 'smooth' });
      return;
    }
    const s = shown[0];
    if (s.staff !== lastStaff) {
      lastStaff = s.staff;
      const top = rowY(s.staff) * S();
      if (top < sheet.scrollTop || top + SYS_H * S() > sheet.scrollTop + sheet.clientHeight) sheet.scrollTo({ top: Math.max(0, top - 20), behavior: 'smooth' });
    }
  }, () => { stopPlayback = null; btn.classList.remove('playing'); setButton(btn, 'play', 'Çal'); }, loopBeats ? 0 : from, { loopBeats, timbres: timbreMap(doc), metronome: settings.metronome, countIn: settings.countIn, chords: settings.playChords !== false, system: doc.system || 'aeu' });
  if (loopBeats) toast('Döngü çalınıyor — durdurmak için ■');
  const origStop = stopPlayback;
  stopPlayback = () => { origStop(); btn.classList.remove('playing'); setButton(btn, 'play', 'Çal'); };
}
$('play').onclick = () => startPlayback(null);
// menüdeki Öğret: modu seçince menü kapanır
$('teachModeBtn').addEventListener('click', () => $('menu').close());
fillIcons();

// ---------- araç çubuğu ----------
document.querySelectorAll('[data-mode]').forEach(b => b.onclick = () => setMode(b.dataset.mode));
function setMode(m) {
  if (m === 'teach' && veri) { toast('Veri toplama sırasında Öğret kapalı'); return; }
  finalizeGroup();
  mode = m;
  document.querySelectorAll('[data-mode]').forEach(b => b.classList.toggle('active', b.dataset.mode === m));
  if (m !== 'select') { closeEditor(); multi = new Set(); pasteArmed = false; render(); updateMultiBar(); }
  if (palArmed) { palArmed = null; renderPalette(); }
  const hints = { pen: 'Kalem: porteye yazın', erase: 'Silgi: silmek istediğinizin üstünden geçin', select: 'Seç: düzenlemek için sembole dokunun', teach: 'Öğret: bir sembol çizin, ne olduğunu söyleyin' };
  toast(hints[m]);
}
$('undo').onclick = () => {
  if (sozPen) { $('lyricBarBack').disabled ? closeSozPen(false) : $('lyricBarBack').click(); return; } // son yerleştirmeyi geri al
  if (sozKey) closeSozKey(true);
  // ölçü sonunda tanıma: bekleyen son çizgi geri alınır
  if (barPend) {
    const st = barPend.strokes.pop();
    if (st) st.el.remove();
    if (barPend.strokes.length) drawPendBar(); else dropBarPendUnused();
    return;
  }
  finalizeGroup();
  if (!undoStack.length) return;
  // ölçü bitince tanıma: az önce tanınan ölçü geri alınınca mürekkebi bekleyen hâline döner (düzeltip yeniden tanıtmak için)
  const barBack = lastBarInk && lastBarInk.n === undoStack.length ? lastBarInk : null;
  lastBarInk = null;
  redoStack.push(snapshot());
  const prev = doc.symbols;
  if (rhythm || calib || wlib || veri) (rhythm || calib || wlib || veri).undos++;
  doc = restore(undoStack.pop());
  // geri alınan tanıma (yeni oluşan sembol yok oldu): tanıyıcı yanlış anlamış olabilir
  const now = new Map(doc.symbols.map(x => [x.id, x])), seen = new Set();
  for (const x of prev) if (x.rid && !now.has(x.id) && !seen.has(x.rid)) { seen.add(x.rid); logRec({ kind: 'undo', rid: x.rid, id: x.id, from: symDesc(x) }); }
  // değiştiren tanımanın (kiriş, süre, tekrar noktası…) geri alınması da kaydedilir: sembol yerinde kalır, eski hâline döner
  // (Samsung kaydı 11.12: notaları sekizliğe çeviren yanlış "Kiriş" geri alınmış ama kayıtta görünmüyordu)
  for (const x of prev) {
    const y = x.rid && now.get(x.id);
    if (y && y.rid !== x.rid && !seen.has(x.rid)) { seen.add(x.rid); logRec({ kind: 'undo', rid: x.rid, id: x.id, from: symDesc(x), to: symDesc(y) }); }
  }
  pendingAcc = [];
  pruneMulti();
  updateUndoButtons(); changed();
  if (barBack && barMode()) {
    for (const st of barBack.strokes) { st.el.classList.remove('bad'); st.el.style.opacity = ''; inkG.appendChild(st.el); }
    barPend = { ...inkSpot(barBack.strokes[0].pts[0]), strokes: barBack.strokes.slice() };
    drawPendBar(); updateUndoButtons();
  }
};
$('redo').onclick = () => {
  if (!redoStack.length) return;
  if (barPend) { barPend.strokes.forEach(st => st.el.remove()); dropBarPend(); } // yinelenen ölçü bekleyen mürekkebin yerine geçer
  undoStack.push(snapshot());
  doc = restore(redoStack.pop());
  pruneMulti();
  updateUndoButtons(); changed();
};
/** Geri al / yinele sonrası kement seçiminden artık olmayan sembolleri çıkar (ölçü seçimi kendini yeniler) */
function pruneMulti() {
  if (!multi.size || barOn()) return;
  const have = new Set(doc.symbols.map(s => s.id)), kept = [...multi].filter(id => have.has(id));
  if (kept.length < multi.size) { multi = new Set(kept); updateMultiBar(); }
}
// "Tamam" denince not bir daha çıkmaz (cihazda hatırlanır)
if (store.get('nd.portraitOk', false)) document.body.classList.add('portrait-ok');
$('portraitOk').onclick = () => { document.body.classList.add('portrait-ok'); store.set('nd.portraitOk', true); };
$('toStart').onclick = () => sheet.scrollTo({ left: 0, behavior: 'smooth' });
$('toEnd').onclick = () => sheet.scrollTo({ left: Math.max(0, lastX() * S() - sheet.clientWidth * 0.6), behavior: 'smooth' });
$('toScroll').onclick = () => {
  if (isScroll(doc)) return;
  pushUndo();
  toSingleStaff(doc, newId);
  $('menu').close();
  changed();
  sheet.scrollTo({ left: 0, top: 0 });
  toast('Tek porteye çevrildi (geri alınabilir)');
};
$('addStaff').onclick = () => { pushUndo(); doc.staves.push({ clef: doc.staves[doc.staves.length - 1]?.clef || 'treble' }); changed(); };
$('title').onchange = () => { pushUndo(); doc.title = $('title').value.trim() || 'Adsız'; changed(); };

// ---------- menü ----------

function zoomLabel() { $('zoomVal').textContent = '%' + Math.round(settings.zoom / 24 * 100); }

function syncMenu() {
  $('system').value = doc.system || 'aeu';
  $('tempo').value = doc.tempo;
  $('zoom').min = zoomMin(); $('zoom').step = zoomMin() < ZOOM_MIN ? 0.25 : 1;
  $('zoom').value = settings.zoom;
  $('delay').value = settings.delay;
  $('recMode').value = settings.recMode === 'bar' ? 'bar' : 'timed';
  $('delayVal').textContent = settings.delay + ' ms';
  zoomLabel();
  $('showInk').checked = settings.showInk;
  $('showKunye').checked = settings.showKunye !== false;
  $('startLibrary').checked = settings.startLibrary !== false;
  $('autoBars').checked = settings.autoBars;
  $('fixedSpacing').checked = settings.fixedSpacing;
  $('courtesy').checked = !!doc.courtesy;
  $('verseNums').checked = !!doc.verseNums;
  $('clefStyle').value = CLEF_STYLES.some(c => c.id === doc.clefStyle) ? doc.clefStyle : '';
  $('sound').checked = settings.sound;
  $('metronome').checked = !!settings.metronome;
  $('countIn').checked = !!settings.countIn;
  $('playChords').checked = settings.playChords !== false;
  $('finger').checked = settings.finger;
}
function saveSettings() { store.set('nd.settings', veri ? veri.stash.settings : settings); } // oturumda kullanıcının kendi ayarları korunur
$('menuBtn').onclick = async () => {
  if (veri) { if (!(await ask({ title: 'Veri toplamaya ara verilsin mi?', text: 'Menüden "Veri toplama" ile kaldığınız yerden devam edebilirsiniz.', ok: 'Ara ver' }))) return; pauseVeri(); }
  finalizeGroup(); syncMenu(); $('menu').showModal();
};
// Panel dışına (karartılmış boşluğa) tıklayınca menü kapansın
$('menu').addEventListener('click', e => {
  if (e.target !== $('menu')) return;
  const r = $('menu').getBoundingClientRect();
  if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) $('menu').close();
});
$('system').onchange = () => {
  pushUndo(); doc.system = $('system').value; accButtonsFor = null; changed();
  toast(doc.system === 'aeu' ? 'Türk mûsikîsi (AEU): ♭ = küçük mücenneb, ♯ = bakiye' : 'Batı müziği: ♭ ♯ yarım ses');
};
$('tempo').onchange = () => { pushUndo(); doc.tempo = Math.max(20, Math.min(300, +$('tempo').value || 90)); changed(); };
$('zoom').oninput = () => { settings.zoom = +$('zoom').value; zoomLabel(); saveSettings(); render(true); };
$('recMode').onchange = () => {
  finalizeGroup();
  settings.recMode = $('recMode').value; saveSettings();
  barHintShown = false;
};
$('delay').oninput = () => { settings.delay = +$('delay').value; $('delayVal').textContent = settings.delay + ' ms'; saveSettings(); };
$('startLibrary').onchange = () => { settings.startLibrary = $('startLibrary').checked; saveSettings(); };
$('showKunye').onchange = () => { settings.showKunye = $('showKunye').checked; saveSettings(); render(); };
$('showInk').onchange = () => { settings.showInk = $('showInk').checked; saveSettings(); render(); };
// anahtar stili (esere kaydedilir): el çizimi, basılı ya da bir bestecinin el yazması sol anahtarı
$('clefStyle').innerHTML = CLEF_STYLES.map(c => `<option value="${c.id}">${c.name}</option>`).join('');
$('clefStyle').onchange = () => {
  pushUndo();
  const v = $('clefStyle').value;
  if (v) doc.clefStyle = v; else delete doc.clefStyle;
  changed();
  const c = CLEF_STYLES.find(x => x.id === v);
  if (c && c.work) toast(`${c.name} el yazmasından: ${c.work}`);
};
$('courtesy').onchange = () => { pushUndo(); if ($('courtesy').checked) doc.courtesy = true; else delete doc.courtesy; changed(); };
$('autoBars').onchange = () => { settings.autoBars = $('autoBars').checked; saveSettings(); pushUndo(); changed(); };
// açılınca yalnız bundan sonra değişen satırlar dizilir; bütün eser için "Aralıkları düzelt"
$('fixedSpacing').onchange = () => { settings.fixedSpacing = $('fixedSpacing').checked; saveSettings(); };
$('respaceBtn').onclick = () => {
  pushUndo();
  const moved = fixSpacing(true);
  $('menu').close();
  if (!moved) { undoStack.pop(); updateUndoButtons(); toast('Aralıklar zaten düzgün'); return; }
  changed();
  toast('Notalar süreye göre dizildi (geri alınabilir)');
};
$('sound').onchange = () => { settings.sound = $('sound').checked; saveSettings(); };
$('metronome').onchange = () => { settings.metronome = $('metronome').checked; saveSettings(); };
$('countIn').onchange = () => { settings.countIn = $('countIn').checked; saveSettings(); };
$('playChords').onchange = () => { settings.playChords = $('playChords').checked; saveSettings(); };
$('finger').onchange = () => { settings.finger = $('finger').checked; saveSettings(); };
$('helpBtn').onclick = () => { $('menu').close(); $('help').showModal(); };

/** Play uygulamasında dosya: Belgeler/Nota Defteri'ye yazılır, paylaşma menüsü açılır (yerel.js) */
async function nativeOut(name, data, after) {
  try {
    const r = await Yerel.saveAndShare(name, data);
    if (after) after(r); else toast(Yerel.savedText(name, r.where));
  } catch (e) {
    console.error(e);
    toast('Dosya kaydedilemedi: ' + (e && e.message || e), true);
  }
}
function download(name, text, type, after) {
  if (Yerel.isNative()) return nativeOut(name, text, after);
  const blob = new Blob([text], { type });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}
const safeName = () => (doc.title || 'nota').replace(/[\\/:*?"<>|]+/g, '_');
$('newDoc').onclick = () => { $('menu').close(); openNewDlg(); };
// Yeni eser: boş eser ya da şablondan (scoretemplates.js)
const openNewDlg = initNewScreen($('newDlg'), tpl => newPiece(tpl), store);
homeTabsInit();
$('newClose').onclick = () => $('newDlg').close();
$('pdfDoc').onclick = () => { $('menu').close(); askPrint('pdf'); };
// Play uygulamasında tarayıcının yazdırma penceresi yok: PDF hazırlanır, paylaşma menüsünden yazıcıya gönderilir
$('printDoc').onclick = () => { $('menu').close(); askPrint(Yerel.isNative() ? 'pdf' : 'print'); };
/** Çok partili eserde PDF/yazdırma: partisyon, parti nüshası ya da (PDF) bütün partiler ayrı ayrı */
function askPrint(kind) {
  if (!isMultiDoc(doc) || doc.staves.length < 2) { if (kind === 'pdf') printPiece(printCopy(doc)); else printWindow(printCopy(doc)); return; } // tek porte (2. sesli olsa da): seçim yok
  const parts = doc.parts.filter(p => !p.hidden);
  const btn = (v, t, sm) => `<button type="button" data-print="${v}">${htmlEsc(t)}${sm ? `<small>${htmlEsc(sm)}</small>` : ''}</button>`;
  $('printDlgTitle').textContent = kind === 'pdf' ? 'PDF indir' : 'Yazdır';
  $('printChoices').innerHTML = btn('score', 'Partisyon', `${parts.length} parti, üst üste`) +
    (kind === 'pdf' && parts.length > 1 ? btn('all', 'Bütün partiler', `her parti ayrı PDF (${parts.length} dosya)`) : '') +
    parts.map(p => btn(p.id, partName(p) || 'Parti', 'parti nüshası')).join('');
  $('printDlg').dataset.kind = kind;
  $('printDlg').showModal();
}
// ---------- sayfa düzeni: baskı görünümünde elle satır/sayfa sonları ----------
// Ekrandaki yazım tek kayan portede kalır; kırılmalar ölçü çizgilerine yazılır (bar.brk) ve baskıya, PDF'e,
// MusicXML'e yansır. Ölçüye dokunulur, üstteki şeritten işlem seçilir.
let lySel = -1;        // seçili ölçünün sırası (sayfalardaki dokunma alanlarında)
let lyTarget = 'score'; // çok partili eserde: partisyon ya da parti nüshası
let lySrc = new Map();  // baskıdaki simge kimliği → eserdeki simge
let lyPrint = new Map(); // baskıdaki simge kimliği → { q: baskı kopyası, list: aynı sistemin simgeleri }
function layoutSource() {
  if (!isMultiDoc(doc)) return doc;
  const src = printCopy(doc);
  return lyTarget === 'score' || !src.parts.some(p => p.id === lyTarget) ? src : partDoc(src, lyTarget);
}
function lyRegions() { return [...$('layoutPages').querySelectorAll('rect.lmeas')]; }
function renderLayout() {
  const sc = $('lyScroll'), ratio = sc.scrollHeight ? sc.scrollTop / sc.scrollHeight : 0;
  $('layoutPages').classList.toggle('land', doc.printOrient === 'landscape');
  const res = printDoc(layoutSource(), $('layoutPages'), { layout: true });
  // tek partili baskıda simgelerin kimlikleri yenidir: özgün simgeye eşle (partisyonda kimlikler aynı kalır)
  lySrc = new Map(); lyPrint = new Map();
  if (res && res.symbols) for (const q of res.symbols) { if (q.srcId) lySrc.set(q.id, q.srcId); lyPrint.set(q.id, { q, list: res.symbols }); }
  if (res && res.systems) for (const sy of res.systems) for (const q of sy.doc.symbols) lyPrint.set(q.id, { q, list: sy.doc.symbols });
  lyZoom();
  sc.scrollTop = ratio * sc.scrollHeight;
  $('lyScale').value = String(doc.printScale || 1);
  $('lyOrient').value = doc.printOrient === 'landscape' ? 'landscape' : 'portrait';
  $('layoutPages').classList.toggle('land', doc.printOrient === 'landscape');
  lySelect(lySel);
}
function lyZoom() {
  const px = (doc.printOrient === 'landscape' ? 297 : 210) * 96 / 25.4; // A4 genişliği (CSS pikseli)
  const z = Math.max(0.3, Math.min(1.6, ($('lyScroll').clientWidth - 24) / px));
  $('layoutPages').style.setProperty('--lyz', z.toFixed(3));
}
function lySelect(i) {
  const rs = lyRegions();
  if (i >= rs.length) i = -1;
  lySel = i;
  rs.forEach((r, k) => r.classList.toggle('sel', k === i));
  const own = i >= 0 ? rs[i].dataset.bar : '', prev = i > 0 ? rs[i - 1].dataset.bar : '';
  const brk = own ? (doc.symbols.find(s => s.id === own) || {}).brk : null;
  const prevBrk = prev ? (doc.symbols.find(s => s.id === prev) || {}).brk : null;
  $('lyInfo').textContent = i >= 0 ? `${i + 1}. ölçü` : 'Bir ölçüye dokunun · işaretleri sürükleyip kaydırın';
  document.querySelectorAll('[data-ly]').forEach(b => {
    const k = b.dataset.ly;
    b.disabled = i < 0 || ((k === 'down' || k === 'up') ? !prev : !own);
    b.classList.toggle('on', i >= 0 && (k === brk || (k === 'down' && (prevBrk === 'line' || prevBrk === 'page')) || (k === 'up' && prevBrk === 'keep')));
  });
}
function lyEdit(fn, msg) {
  pushUndo();
  if (fn() === false) { undoStack.pop(); updateUndoButtons(); return; }
  changed();
  renderLayout();
  if (msg) toast(msg);
}
function openLayout() {
  $('menu').close();
  finalizeGroup();
  const multiDoc = isMultiDoc(doc);
  const sel = $('lyTarget');
  sel.hidden = !multiDoc;
  if (multiDoc) {
    const parts = doc.parts.filter(p => !p.hidden);
    sel.innerHTML = `<option value="score">Partisyon</option>` + parts.map(p => `<option value="${htmlEsc(p.id)}">${htmlEsc(partName(p) || 'Parti')} (parti)</option>`).join('');
    if (![...sel.options].some(o => o.value === lyTarget)) lyTarget = 'score';
    sel.value = lyTarget;
  }
  lySel = -1;
  $('layoutDlg').showModal();
  renderLayout();
  $('lyScroll').scrollTop = 0;
}
$('layoutBtn').onclick = openLayout;
$('lyClose').onclick = () => $('layoutDlg').close();
$('layoutDlg').addEventListener('close', () => { $('layoutPages').innerHTML = ''; });
$('lyTarget').onchange = () => { lyTarget = $('lyTarget').value; lySel = -1; renderLayout(); };
$('lyScale').onchange = () => {
  const v = parseFloat($('lyScale').value);
  lyEdit(() => { if (v === 1) delete doc.printScale; else doc.printScale = v; });
};
$('lyOrient').onchange = () => {
  const land = $('lyOrient').value === 'landscape';
  lyEdit(() => { if (land) doc.printOrient = 'landscape'; else delete doc.printOrient; }, land ? 'Yatay sayfa' : 'Dikey sayfa');
};
$('lyEveryBtn').onclick = () => {
  const n = Math.round(+$('lyEvery').value);
  if (!(n >= 1)) { toast('Ölçü sayısı girin', true); return; }
  lyEdit(() => breakEvery(doc, n), `Her satırda ${n} ölçü`);
};
$('lyClear').onclick = () => lyEdit(() => { if (!doc.symbols.some(s => s.type === 'bar' && s.brk)) return false; clearBreaks(doc); }, 'Kırılmalar kaldırıldı; satırlar kendiliğinden dizilir');
$('lyUndo').onclick = () => { if (!undoStack.length) return; $('undo').click(); renderLayout(); };
$('lyPdf').onclick = () => printPiece(layoutSource());
// sayfada işaretler (senyö, koda, D.C., Son, yazı, nüans, çatal, 8va, pedal) kalemle/parmakla her yöne kaydırılır
const LY_MOVE = new Set(['text', 'nav', 'hairpin', 'ottava', 'pedal']);
let lyDrag = null, lyNoClick = false;
/** Baskıdaki satırın gerilme oranı (baskı birimi / eser birimi), sürüklenen işaretin çevresindeki notalardan */
function lyStretch(pid, sym) {
  const e = lyPrint.get(pid);
  if (!e) return 1;
  const src = q => doc.symbols.find(o => o.id === (q.srcId || q.id));
  const pairs = [];
  for (const q of e.list) {
    if (q.staff !== e.q.staff || (q.type !== 'note' && q.type !== 'rest' && q.type !== 'bar')) continue;
    const o = src(q);
    if (o && o.staff === sym.staff) pairs.push([q.x, o.x]);
  }
  if (pairs.length < 2) return 1;
  pairs.sort((a, b) => Math.abs(a[0] - e.q.x) - Math.abs(b[0] - e.q.x));
  const near = pairs.slice(0, 6);
  const px = near.map(p => p[0]), sx = near.map(p => p[1]);
  const r = (Math.max(...px) - Math.min(...px)) / Math.max(1e-6, Math.max(...sx) - Math.min(...sx));
  return Number.isFinite(r) && r > 0.3 && r < 4 ? r : 1;
}
function lyMarkAt(cx, cy) {
  for (const [ox, oy] of [[0, 0], [0, -6], [0, 6], [-6, 0], [6, 0], [-5, -5], [5, 5], [5, -5], [-5, 5]]) {
    for (const el of document.elementsFromPoint(cx + ox, cy + oy)) {
      const g = el.closest && el.closest('#layoutPages g[data-id]');
      if (!g) continue;
      const id = lySrc.get(g.dataset.id) || g.dataset.id;
      const sym = doc.symbols.find(q => q.id === id);
      if (sym && LY_MOVE.has(sym.type)) return { g, sym, pid: g.dataset.id };
    }
  }
  return null;
}
$('layoutPages').addEventListener('touchstart', e => { // işaretten tutulunca sayfa kaymasın
  const t = e.touches[0];
  if (e.touches.length === 1 && t && lyMarkAt(t.clientX, t.clientY)) e.preventDefault();
}, { passive: false });
$('layoutPages').addEventListener('pointerdown', e => {
  if (lyDrag || (e.pointerType === 'mouse' && e.button !== 0)) return;
  const hit = lyMarkAt(e.clientX, e.clientY);
  if (!hit) return;
  const svg = hit.g.ownerSVGElement, vb = svg.viewBox.baseVal, r = svg.getBoundingClientRect();
  lyDrag = { id: e.pointerId, ...hit, x0: e.clientX, y0: e.clientY, k: vb && r.height ? vb.height / r.height : 0, d: 0, dx: 0, moved: false };
  try { $('layoutPages').setPointerCapture(e.pointerId); } catch { /* sentetik olay */ }
  e.preventDefault();
});
$('layoutPages').addEventListener('pointermove', e => {
  const c = lyDrag;
  if (!c || e.pointerId !== c.id) return;
  const dpx = e.clientY - c.y0, dxp = e.clientX - c.x0;
  if (!c.moved && Math.hypot(dpx, dxp) < 4) return;
  c.moved = true;
  c.d = Math.round(dpx * c.k * 10) / 10;
  c.dx = Math.round(dxp * c.k * 10) / 10;
  c.g.setAttribute('transform', `translate(${c.dx} ${c.d})`);
  c.g.classList.add('lydrag');
});
const lyDragEnd = e => {
  const c = lyDrag;
  if (!c || e.pointerId !== c.id) return;
  lyDrag = null;
  if (!c.moved) return;
  lyNoClick = true;
  setTimeout(() => { lyNoClick = false; }, 0);
  const dxs = Math.round(c.dx / lyStretch(c.pid, c.sym) * 10) / 10; // baskıda satır gerilmiştir: eserdeki kayma daha kısa
  if (!c.d && !dxs) { c.g.removeAttribute('transform'); return; }
  lyEdit(() => {
    const s = c.sym, r1 = v => Math.round(v * 10) / 10;
    const v = r1((s.dy || 0) + c.d); if (v) s.dy = v; else delete s.dy;
    if (dxs) {
      if (isSpan(s)) s.endX = r1(hairEnd(s) + dxs); else if (s.endX != null) s.endX = r1(s.endX + dxs);
      // eserin son ölçü çizgisinin ötesine geçmesin (baskıda görünmez olur)
      const end = Math.max(...doc.symbols.filter(q => q.staff === s.staff && (q.type === 'bar' || q.type === 'note' || q.type === 'rest')).map(q => q.x));
      const nx = Number.isFinite(end) ? Math.min(r1(s.x + dxs), r1(end - 0.1)) : r1(s.x + dxs);
      if (s.endX != null && !isSpan(s)) s.endX = r1(s.endX + nx - s.x - dxs);
      s.x = nx;
    }
  });
};
$('layoutPages').addEventListener('pointerup', lyDragEnd);
$('layoutPages').addEventListener('pointercancel', e => { const c = lyDrag; if (c && e.pointerId === c.id) { c.g.removeAttribute('transform'); lyDrag = null; } });
$('layoutPages').onclick = e => {
  if (lyNoClick) return;
  const r = e.target.closest('rect.lmeas');
  if (!r) return;
  const i = lyRegions().indexOf(r);
  lySelect(i === lySel ? -1 : i);
};
document.querySelectorAll('[data-ly]').forEach(b => b.onclick = () => {
  const rs = lyRegions(), i = lySel;
  if (i < 0 || !rs[i]) return;
  const own = rs[i].dataset.bar, prev = i > 0 ? rs[i - 1].dataset.bar : '';
  const k = b.dataset.ly;
  if (k === 'down') lyEdit(() => breakBefore(doc, prev), 'Ölçü alt satıra alındı');
  else if (k === 'up') lyEdit(() => {
    const p = doc.symbols.find(s => s.id === prev);
    if (p && p.brk === 'keep') { delete p.brk; return; } // yeniden basınca kalkar
    return pullUp(doc, prev);
  });
  else lyEdit(() => { setBreak(doc, own, k); });
  // üst satıra alınamadıysa söyle (sığmıyor)
  if (k === 'up' && lySel > 0) {
    const r2 = lyRegions();
    const line = el => el.closest('svg');
    if (r2[lySel] && r2[lySel - 1] && line(r2[lySel]) !== line(r2[lySel - 1]) && (doc.symbols.find(s => s.id === prev) || {}).brk === 'keep') toast('Ölçü üst satıra sığmıyor; nota boyutunu küçültmeyi deneyin');
  }
});
window.addEventListener('resize', () => { if ($('layoutDlg').open) lyZoom(); });

$('printChoices').onclick = async e => {
  const b = e.target.closest('button[data-print]');
  if (!b) return;
  const kind = $('printDlg').dataset.kind, v = b.dataset.print;
  $('printDlg').close();
  const src = printCopy(doc);
  const targets = v === 'score' ? [src] : v === 'all' ? src.parts.filter(p => !p.hidden).map(p => partDoc(src, p.id)) : [partDoc(src, v)];
  for (const t of targets) { if (kind === 'pdf') await printPiece(t); else printWindow(t); }
};
$('exportLog').onclick = () => {
  const log = recLog;
  if (!log.length) { toast('Tanıma kaydı boş'); return; }
  const d = new Date(), stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
  download(`tanima-kaydi-${stamp}.json`, JSON.stringify({ app: 'Nota Defteri', kind: 'reclog', version: 2, templates: templates.length, ua: navigator.userAgent, appVersion, delay: settings.delay, input: inputLog, log }, null, 0), 'application/json');
  toast(`${log.filter(e => e.kind === 'rec').length} tanıma, ${log.filter(e => e.kind === 'fix' || e.kind === 'undo').length} düzeltme dışa aktarıldı`);
};
// ---------- ritim toplama: gerçek portede, uygulamanın kendi tanımasıyla ----------
// Eser kenara alınır (kaydedilmez, değişmez); geçici portede hedef ritim yazılır, "Kaydet" ile
// çizgiler (zamanlarıyla) ve tanınan sonuç nd.samples'a eklenir, sonra porte temizlenir.
function rhythmSamples() { return store.get('nd.samples', []); }
function startRhythm() {
  finalizeGroup(); saveNow();
  rhythm = { stash: { doc, undo: undoStack, redo: redoStack }, strokes: [], erases: 0, undos: 0, target: null, queue: [] };
  const sys = doc.system;
  doc = newDoc(); doc.system = sys; undoStack = []; redoStack = []; pendingAcc = []; pendingGrace = [];
  let bar = byId('rhythmBar');
  if (!bar) { bar = document.createElement('div'); bar.id = 'rhythmBar'; document.body.appendChild(bar); }
  bar.innerHTML = `<div class="rref" id="rRef"></div>
    <div class="rtext"><div class="rname" id="rName"></div><div class="rhint" id="rHint"></div><div class="rstat" id="rStat"></div><div class="rprog" id="rProg"></div></div>
    <div class="rbtns"><button id="rClear">Temizle</button><button id="rSkip">Atla</button><button id="rSave" class="primary">Kaydet →</button><button id="rStop">Bitir</button></div>`;
  $('rClear').onclick = () => { rhythmClear(); };
  $('rSkip').onclick = () => { rhythmNext(); };
  $('rSave').onclick = () => rhythmSave();
  $('rStop').onclick = () => stopRhythm();
  document.body.classList.add('rhythm');
  updateUndoButtons();
  rhythmNext();
  toast('Ritim toplama: hedefi portede her zamanki gibi yazın, sonra Kaydet');
}
function rhythmClear() {
  finalizeGroup();
  const sys = doc.system;
  doc = newDoc(); doc.system = sys; undoStack = []; redoStack = []; pendingAcc = []; pendingGrace = [];
  rhythm.strokes = []; rhythm.erases = 0; rhythm.undos = 0;
  updateUndoButtons(); changed();
}
function rhythmNext() {
  const counts = id => rhythmSamples().filter(s => s.kind === 'rhythm' && s.label === id).length;
  if (!rhythm.queue.length) {
    const min = Math.min(...RHYTHM_CLASSES.map(c => counts(c.id)));
    rhythm.queue = RHYTHM_CLASSES.filter(c => counts(c.id) === min).map(c => c.id).sort(() => Math.random() - 0.5);
  }
  rhythm.target = rhythm.queue.shift();
  const c = RHYTHM_CLASSES.find(c => c.id === rhythm.target);
  $('rRef').innerHTML = rhythmRefSvg(c.id);
  $('rName').textContent = c.name;
  $('rHint').textContent = c.hint + ' — notaları ve kirişleri her zamanki gibi yazın';
  const all = rhythmSamples().filter(s => s.kind === 'rhythm');
  const round = Math.min(...RHYTHM_CLASSES.map(c => counts(c.id))) + 1;
  const ok = all.filter(s => s.ok).length;
  $('rProg').textContent = `Tur ${Math.min(round, 10)} / 10 · ${all.length} örnek` + (all.length ? ` · ilk seferde doğru: %${Math.round(100 * ok / all.length)}` : '');
  rhythmClear();
}
function rhythmNotes() { return doc.symbols.filter(s => s.type === 'note').sort((a, b) => a.x - b.x); }
function rhythmStatus() {
  const el = byId('rStat');
  if (!el || !rhythm) return;
  const notes = rhythmNotes(), other = doc.symbols.filter(s => s.type !== 'note' && s.type !== 'keysig' && s.type !== 'timesig');
  if (!notes.length && !other.length) { el.textContent = 'Tanınan: —'; el.className = 'rstat'; return; }
  const ok = !other.length && rhythmMatches(rhythm.target, notes);
  const txt = notes.map(n => ({ w: '1', h: '1/2', q: '1/4', '8': '1/8', '16': '1/16', '32': '1/32' }[n.dur] || n.dur) + (n.dots ? '.' : '')).join(' ');
  const beams = new Set(notes.map(n => n.beam).filter(Boolean)).size;
  el.textContent = `Tanınan: ${txt || '—'}${beams ? ` · ${beams} kiriş grubu` : ''}${other.length ? ` · +${other.length} başka işaret` : ''}  ${ok ? '✓' : '✗'}`;
  el.className = 'rstat ' + (ok ? 'ok' : 'bad');
}
function rhythmSave() {
  finalizeGroup();
  if (!rhythm.strokes.length) { toast('Önce hedef ritmi yazın'); return; }
  const notes = rhythmNotes(), other = doc.symbols.filter(s => s.type !== 'note' && s.type !== 'keysig' && s.type !== 'timesig');
  const sample = {
    kind: 'rhythm', label: rhythm.target, strokes: rhythm.strokes,
    result: notes.map(n => ({ dur: n.dur, dots: n.dots || 0, beam: n.beam || null, x: Math.round(n.x * 100) / 100, p: n.heads.map(h => h.p) })),
    other: other.map(s => s.type), ok: !other.length && rhythmMatches(rhythm.target, notes),
    erases: rhythm.erases, undos: rhythm.undos, zoom: settings.zoom, delay: settings.delay, system: doc.system, t: Date.now(),
  };
  const all = rhythmSamples(); all.push(sample);
  if (!store.set('nd.samples', all)) { toast('Cihazda yer kalmadı — Yazı toplama ekranından dışa aktarın', true); return; }
  toast(sample.ok ? 'Kaydedildi ✓' : 'Kaydedildi (tanıma yanlıştı — bu da işimize yarar)');
  rhythmNext();
}
function stopRhythm() {
  if (!rhythm) return;
  finalizeGroup();
  doc = rhythm.stash.doc; undoStack = rhythm.stash.undo; redoStack = rhythm.stash.redo; pendingAcc = []; pendingGrace = [];
  rhythm = null;
  document.body.classList.remove('rhythm');
  const bar = byId('rhythmBar'); if (bar) bar.remove();
  updateUndoButtons(); changed();
  toast('Ritim toplama bitti — örnekler Yazı toplama ekranından dışa aktarılır');
}

// ---------- ilk açılış tanıtımı: üç adım, sonunda "Kendini tanıt" önerisi ----------
function openIntro(first = false) {
  let d = byId('intro');
  if (!d) { d = document.createElement('dialog'); d.id = 'intro'; d.className = 'intro'; document.body.appendChild(d); }
  let i = 0;
  const n = INTRO_STEPS.length;
  const done = () => { store.set(INTRO_KEY, true); if (first) store.set('nd.calibAsked', true); };
  const draw = () => {
    const st = INTRO_STEPS[i], last = i === n - 1;
    d.innerHTML = `<form method="dialog" class="introbox">
      <div class="introart">${st.art}</div>
      <div class="introdots">${INTRO_STEPS.map((_, k) => `<i class="${k === i ? 'on' : ''}"></i>`).join('')}</div>
      <h2>${i + 1}. ${st.title}</h2>
      <p>${st.text}</p>
      ${last ? `<div class="introcalib"><b>Son bir öneri:</b> "Kendini tanıt" ile uygulamayı 2 dakikada el yazınıza alıştırın; tanıma belirgin biçimde iyileşir. İsterseniz sonra ⋮&nbsp;Menü'den de yapabilirsiniz.</div>` : ''}
      <div class="buttons">
        <button type="button" id="introSkip" class="link">${last ? 'Nasıl yazılır?' : 'Geç'}</button>
        <span class="spacer"></span>
        ${i ? '<button type="button" id="introBack">Geri</button>' : ''}
        ${last ? '<button type="button" id="introWrite">Hemen yaz</button><button type="button" id="introCalib" class="primary">Kendini tanıt</button>'
               : '<button type="button" id="introNext" class="primary">İleri</button>'}
      </div></form>`;
    const on = (id, f) => { const b = d.querySelector('#' + id); if (b) b.onclick = f; };
    on('introNext', () => { i++; draw(); });
    on('introBack', () => { i--; draw(); });
    on('introSkip', () => { done(); d.close(); if (last) $('help').showModal(); });
    on('introWrite', () => { done(); d.close(); });
    on('introCalib', () => { done(); d.close(); openCalibIntro(false); }); // paylaşma izni kutusu orada
  };
  draw();
  d.onclose = done;
  d.showModal();
}
$('introBtn').onclick = () => { $('menu').close(); openIntro(false); };

// ---------- "Kendini tanıt": örnek nota adım adım, gerçek portede ----------
function calibTemplatesCount() { return templates.filter(t => t.calib).length; }
function openCalibIntro(first = false) {
  let d = byId('calibIntro');
  if (!d) { d = document.createElement('dialog'); d.id = 'calibIntro'; document.body.appendChild(d); }
  const prof = store.get('nd.profile', null);
  const profTxt = prof ? `<p class="hint">Son ayar: ${new Date(prof.date).toLocaleDateString('tr-TR')} · ${calibTemplatesCount()} kişisel şablon` +
    `${prof.fill ? ` · dolu baş ≥ ${prof.fill} tur` : ''}${prof.stemMin ? ` · sap ≥ ${prof.stemMin}` : ''}${prof.dotMax ? ` · nokta ≤ ${prof.dotMax}` : ''} · bekleme ${prof.delay} ms</p>` : '';
  const share = Pay.shareState(store.get, store.set);
  d.innerHTML = `<form method="dialog" class="menu">
    <h2>${first && !store.get('nd.calibSkips', 0) ? 'Hoş geldiniz! Önce uygulamayı yazınıza alıştıralım' : 'Uygulamayı yazınıza alıştıralım'}</h2>
    <p>Örnek bir notanın işaretlerini (nota süreleri, kirişli gruplar, suslar, dokuz AEU arızası, ölçü rakamları, ölçü çizgileri)
    portede <b>tek tek</b>, her zamanki gibi yazacaksınız. Uygulama yazınızı ölçüp tanımayı size göre ayarlar ve
    yanlış tanıdığı yazımlarınızı öğrenir. Yaklaşık <b>2 dakika</b> sürer; ayarlar bu cihazda kalır.</p>
    ${profTxt}
    <label class="check share"><input type="checkbox" id="calibShare"${Pay.hasConsent(share) ? ' checked' : ''}><span>${Pay.SHARE_LABEL}</span></label>
    <details class="sharedetails"><summary>Ne gönderilir?</summary>${Pay.SHARE_DETAILS_HTML}<p class="hint">Katılımcı kodunuz: <b>${share.code}</b></p></details>
    <div class="buttons">
      ${prof ? '<button type="button" id="calibReset" class="danger">Ayarlarımı sıfırla</button>' : ''}
      <button value="cancel">${first ? 'Şimdi değil' : 'Kapat'}</button>
      <button type="button" id="calibStart" class="primary">Başla</button>
    </div></form>`;
  const shareBox = d.querySelector('#calibShare');
  // izin yalnız kutuya dokunulunca değişir (varsayılan kapalı); geri almak da buradan
  shareBox.onchange = () => { Pay.setConsent(store.get, store.set, shareBox.checked); if (shareBox.checked) flushShare(); };
  d.querySelector('#calibStart').onclick = () => { store.set('nd.calibAsked', true); store.set('nd.calibStartedOnce', true); afterCalibIntro = null; d.close(); startCalib(); };
  const reset = d.querySelector('#calibReset'); if (reset) reset.onclick = async () => {
    if (!(await ask({ title: 'Kişisel ayarlar sıfırlansın mı?', text: 'Kişisel ayarlar ve "Kendini tanıt" ile öğrenilen şablonlar silinecek.', ok: 'Sıfırla', danger: true }))) return;
    store.set('nd.profile', null); setProfile(null);
    templates = templates.filter(t => !t.calib); store.set('nd.templates', templates); pd = createPDollar(templates);
    settings.delay = 600; saveSettings();
    d.close(); toast('Kişisel ayarlar sıfırlandı');
  };
  // ilk açılışta "Şimdi değil" denirse kısa tanıtım gösterilir
  afterCalibIntro = first && !store.get('nd.calibSkips', 0) ? () => { if (!store.get(INTRO_KEY, false)) setTimeout(() => openIntro(false), 200); } : null;
  d.addEventListener('close', () => {
    if (first) {
      store.set('nd.calibAsked', true);
      // yapmadan kapatılırsa sonraki iki açılışta bir kez daha sorulur (Kendini tanıt verisi geliştirme için gerekli)
      if (!store.get('nd.calibStartedOnce', false) && !store.get('nd.profile', null)) store.set('nd.calibSkips', (store.get('nd.calibSkips', 0) || 0) + 1);
    }
    const f = afterCalibIntro; afterCalibIntro = null; if (f) f();
  }, { once: true });
  d.showModal();
}
let afterCalibIntro = null;
function startCalib() {
  if (rhythm) stopRhythm();
  finalizeGroup(); saveNow();
  calib = { stash: { doc, undo: undoStack, redo: redoStack }, idx: 0, strokes: [], erases: 0, undos: 0, results: [], firstOk: {}, wrong: [], learned: [], samples: [] };
  const sys = doc.system;
  doc = newDoc(); doc.system = sys; undoStack = []; redoStack = []; pendingAcc = []; pendingGrace = [];
  let bar = byId('rhythmBar');
  if (!bar) { bar = document.createElement('div'); bar.id = 'rhythmBar'; document.body.appendChild(bar); }
  bar.innerHTML = `<div class="rref" id="kRef"></div>
    <div class="rtext"><div class="rname" id="kName"></div><div class="rhint" id="kHint"></div><div class="rstat" id="kStat"></div><div class="rprog" id="kProg"></div></div>
    <div class="rbtns"><button id="kRetry">Tekrar yaz</button><button id="kNext" class="primary">Sonraki →</button><button id="kStop">Vazgeç</button></div>`;
  $('kRetry').onclick = () => calibRetry();
  $('kNext').onclick = () => calibNext();
  $('kStop').onclick = async () => { if (await ask({ title: 'Kendini tanıt yarıda bırakılsın mı?', text: 'Şimdiye kadar öğrenilen şablonlar kalır, ölçüler kaydedilmez.', ok: 'Bırak', cancel: 'Devam et' })) stopCalib(true); };
  document.body.classList.add('rhythm');
  updateUndoButtons();
  calibShow();
}
function calibClearStaff() {
  finalizeGroup();
  const sys = doc.system;
  doc = newDoc(); doc.system = sys; undoStack = []; redoStack = []; pendingAcc = []; pendingGrace = [];
  calib.strokes = []; calib.erases = 0; calib.undos = 0;
  updateUndoButtons(); changed();
}
function calibShow() {
  const item = CALIB_ITEMS[calib.idx];
  $('kRef').innerHTML = calibRef(item);
  $('kName').textContent = item.name;
  $('kHint').textContent = (item.hint ? item.hint + ' — ' : '') + 'her zamanki gibi yazın; yanlış tanınırsa "Tekrar yaz"';
  $('kProg').textContent = `Adım ${calib.idx + 1} / ${CALIB_ITEMS.length}`;
  calibClearStaff();
}
function calibStatus() {
  const el = byId('kStat'); if (!el || !calib) return;
  const syms = doc.symbols;
  if (!syms.filter(s => s.type !== 'keysig').length) { el.textContent = 'Tanınan: —'; el.className = 'rstat'; return; }
  const ok = calibMatches(CALIB_ITEMS[calib.idx], syms);
  el.textContent = `Tanınan: ${describeResult(syms)}  ${ok ? '✓' : '✗'}`;
  el.className = 'rstat ' + (ok ? 'ok' : 'bad');
}
// bu denemeyi değerlendir: yanlışsa (şablonla tanınan sınıflarda) yazımı kişisel şablon olarak öğren
function calibAttempt(final) {
  finalizeGroup();
  const item = CALIB_ITEMS[calib.idx];
  if (!calib.strokes.length) return null;
  const syms = doc.symbols.map(s => JSON.parse(JSON.stringify(s)));
  const ok = calibMatches(item, syms);
  if (!(item.id in calib.firstOk)) calib.firstOk[item.id] = ok;
  if (!ok) {
    calib.wrong.push({ item, got: describeResult(syms) });
    for (const t of templatesFromAttempt(item, calib.strokes, syms, layouts[0] && layouts[0].zones)) {
      templates.push({ name: t.name, strokes: t.strokes.map(st => st.map(p => ({ x: Math.round(p.x * 100) / 100, y: Math.round(p.y * 100) / 100 }))), calib: true });
      calib.learned.push(t.name);
    }
    store.set('nd.templates', templates); pd = createPDollar(templates);
  }
  // örnek (geliştirici ölçümü için; Yazı toplama'dan dışa aktarılır)
  const all = store.get('nd.samples', []);
  const smp = { kind: 'calib', label: item.id, strokes: calib.strokes, ok, final, got: describeResult(syms), zoom: settings.zoom, delay: settings.delay, system: doc.system, t: Date.now() };
  all.push(smp);
  store.set('nd.samples', all);
  calib.samples.push(smp);
  if (final) calib.results.push({ item, strokes: calib.strokes, ok });
  return ok;
}
function calibRetry() {
  const ok = calibAttempt(false);
  if (ok === null) { toast('Önce işareti yazın'); return; }
  if (!ok) toast('Bu yazımı öğrendim — bir kez daha yazın');
  calibClearStaff();
}
function calibNext() {
  if (!calib.strokes.length) { toast('Önce işareti yazın'); return; }
  calibAttempt(true);
  calib.idx++;
  if (calib.idx >= CALIB_ITEMS.length) { finishCalib(); return; }
  calibShow();
}
function stopCalib(withToast) {
  if (!calib) return;
  finalizeGroup();
  if (withToast) shareCalib(calib, null, false); // yarıda bırakılsa da o ana kadarki örnekler (izin varsa)
  doc = calib.stash.doc; undoStack = calib.stash.undo; redoStack = calib.stash.redo; pendingAcc = [];
  calib = null;
  document.body.classList.remove('rhythm');
  const bar = byId('rhythmBar'); if (bar) bar.remove();
  updateUndoButtons(); changed();
  if (withToast) toast('Kendini tanıt yarıda bırakıldı');
}
function finishCalib() {
  const c = calib;
  const before = { delay: settings.delay, prof: store.get('nd.profile', null) };
  const prof = computeProfile(c.results, settings.delay);
  store.set('nd.profile', prof); setProfile(prof);
  settings.delay = prof.delay; saveSettings();
  const shared = shareCalib(c, prof, true);
  stopCalib(false);
  const firstOk = Object.values(c.firstOk).filter(Boolean).length, total = CALIB_ITEMS.length;
  const lines = [];
  if (prof.fill) lines.push(`Dolu nota başı: ${prof.fill} tur karalama yeterli sayılıyor (genel ayar 1,2)`);
  if (prof.stemMin) lines.push(`Sap: ${prof.stemMin} aralıktan uzun çizgiler sap sayılıyor (genel 1,4)`);
  if (prof.dotMax) lines.push(`Uzatma noktası: ${prof.dotMax} aralığa kadar iri lekeler nokta sayılıyor (genel 0,65)`);
  lines.push(`Tanıma bekleme: ${before.delay} ms → ${prof.delay} ms` + (prof.measured.gap != null ? ` (bir işaretin çizgileri arasında en çok ~${prof.measured.gap} ms duraklıyorsunuz)` : ''));
  const learned = [...new Set(c.learned)];
  const LBL = { qrest: 'dörtlük sus', erest: 'sekizlik sus', srest: 'onaltılık sus', trest: 'otuzikilik sus', b1: 'koma bemolü', flat: 'bemol', b4: 'bakiye bemolü', b8: 'büyük mücenneb bemolü', natural: 'natürel', d1: 'koma diyezi', sharp: 'diyez', d5: 'küçük mücenneb diyezi', d8: 'büyük mücenneb diyezi' };
  const lname = n => LBL[n] || (n[0] === 'n' ? 'rakam ' + n.slice(1) : n);
  let d = byId('calibReport');
  if (!d) { d = document.createElement('dialog'); d.id = 'calibReport'; document.body.appendChild(d); }
  const wrongFirst = CALIB_ITEMS.filter(it => c.firstOk[it.id] === false);
  d.innerHTML = `<form method="dialog" class="menu">
    <h2>Yazınız tanındı</h2>
    <p><b>${firstOk} / ${total}</b> işaret ilk seferde doğru tanındı.</p>
    ${wrongFirst.length ? `<p class="hint">İlk seferde yanlış tanınanlar: ${wrongFirst.map(it => it.name).join(', ')}</p>` : ''}
    <p><b>Size göre ayarlananlar</b></p><ul>${lines.map(l => `<li>${l}</li>`).join('')}</ul>
    ${learned.length ? `<p><b>Öğrenilen yazımlarınız:</b> ${learned.map(lname).join(', ')}</p>` : ''}
    <p class="hint">Ayarlar bu cihazda saklanır; ⋮ Menü → Kendini tanıt ile yeniden yapabilir ya da sıfırlayabilirsiniz.</p>
    ${shared ? `<p class="hint">Örnekleriniz geliştiriciye anonim olarak gönderiliyor (kod ${shared}); internet yoksa bağlanınca gider. Teşekkürler!</p>` : ''}
    <div class="buttons"><button value="close" class="primary">Tamam</button></div></form>`;
  d.showModal();
}
// izin varsa bu turun örneklerini kuyruğa koy ve göndermeyi dene; dönüş: katılımcı kodu ya da null
function shareCalib(c, prof, complete) {
  const st = store.get(Pay.SHARE_KEY, null);
  if (!Pay.hasConsent(st) || !c || !c.samples.length) return null;
  const payload = Pay.buildCalibPayload({ samples: c.samples, firstOk: c.firstOk, total: CALIB_ITEMS.length, learned: c.learned, profile: prof, complete }, {
    code: st.code, ua: navigator.userAgent, screen: { w: screen.width, h: screen.height, dpr: window.devicePixelRatio || 1 }, version: appVersion,
  });
  Pay.enqueue(store.get, store.set, payload);
  flushShare();
  return st.code;
}
let shareBusy = false;
async function flushShare() {
  if (shareBusy || !Pay.SHARE_URL || (typeof navigator !== 'undefined' && navigator.onLine === false)) return;
  shareBusy = true;
  try { await Pay.flushQueue(store.get, store.set, (u, o) => fetch(u, o)); } finally { shareBusy = false; }
}
window.addEventListener('online', () => flushShare());
setTimeout(flushShare, 5000);
$('calibBtn').onclick = () => { $('menu').close(); openCalibIntro(false); };

// ---------- yazım kütüphanesi: eserlerdeki her yazım biçimi, gerçek portede, birçok kez ----------
// Örnekler IndexedDB'de (sampledb.js); şablonla tanınan sınıflarda kişisel şablon olarak da kullanılır (lib: true).
const LIB_TPL_MAX = 12; // sınıf başına en çok kişisel kütüphane şablonu (en yenileri)
async function startWlib(cat) {
  if (rhythm) stopRhythm();
  if (calib) stopCalib(false);
  finalizeGroup(); saveNow();
  wlib = { stash: { doc, undo: undoStack, redo: redoStack }, strokes: [], erases: 0, undos: 0, cat: cat || settings.wlibCat || 'grup', reps: settings.wlibReps || 8, item: null, counts: {}, recent: [] };
  const sys = doc.system;
  doc = newDoc(); doc.system = sys; undoStack = []; redoStack = []; pendingAcc = []; pendingGrace = [];
  let bar = byId('rhythmBar');
  if (!bar) { bar = document.createElement('div'); bar.id = 'rhythmBar'; document.body.appendChild(bar); }
  bar.innerHTML = `<div class="rref" id="wRef"></div>
    <div class="rtext"><div class="rname" id="wName"></div><div class="rhint" id="wHint"></div><div class="rstat" id="wStat"></div><div class="rprog" id="wProg"></div>
      <div class="wsel"><select id="wCat"><option value="">Hepsi</option>${CATEGORIES.map(([k, n]) => `<option value="${k}">${n}</option>`).join('')}</select>
      <select id="wReps">${[5, 8, 12, 20].map(n => `<option value="${n}">her biri ${n} kez</option>`).join('')}</select></div></div>
    <div class="rbtns"><button id="wClear">Temizle</button><button id="wSkip">Atla</button><button id="wSave" class="primary">Kaydet →</button>
      <button id="wUndo">Son kaydı sil</button><button id="wExport">Dışa aktar</button><button id="wStop">Bitir</button></div>`;
  $('wCat').value = wlib.cat; $('wReps').value = String(wlib.reps);
  $('wCat').onchange = () => { wlib.cat = $('wCat').value; settings.wlibCat = wlib.cat; saveSettings(); wlibNext(); };
  $('wReps').onchange = () => { wlib.reps = +$('wReps').value; settings.wlibReps = wlib.reps; saveSettings(); wlibNext(); };
  $('wClear').onclick = () => { wlibKeepFail(); wlibClear(); };
  $('wSkip').onclick = () => { wlibKeepFail(); wlibNext(true); };
  $('wSave').onclick = () => wlibSave();
  $('wUndo').onclick = async () => {
    const s = await dbRemoveLast();
    if (!s) return;
    // bu örnekten öğrenilen kişisel şablonlar da silinir
    const n0 = templates.length; templates = templates.filter(x => x.lib !== s.t);
    if (templates.length !== n0) { store.set('nd.templates', templates); pd = createPDollar(templates); }
    toast('Son kayıt silindi: ' + ((LIB_ITEMS.find(i => i.id === s.label) || {}).name || s.label));
    wlib.counts = await dbCounts(); wlibShowProgress();
  };
  $('wExport').onclick = () => wlibExport();
  $('wStop').onclick = () => stopWlib();
  document.body.classList.add('rhythm', 'wlib');
  updateUndoButtons();
  wlib.counts = await dbCounts();
  wlibNext();
}
function wlibPool() { return LIB_ITEMS.filter(i => !wlib.cat || i.cat === wlib.cat); }
function wlibNext(skip = false) {
  const pool = wlibPool();
  const n = i => (wlib.counts[i.id] || { n: 0 }).n;
  const open = pool.filter(i => n(i) < wlib.reps);
  if (!open.length) { toast('Bu başlıktaki bütün biçimler hedefe ulaştı — başka başlık seçin ya da tekrar sayısını artırın'); }
  const cand = (open.length ? open : pool);
  const min = Math.min(...cand.map(n));
  // en az yazılmışlar; arka arkaya aynısı gelmesin
  let choice = cand.filter(i => n(i) === min && !(skip && wlib.item && i.id === wlib.item.id));
  if (!choice.length) choice = cand;
  wlib.item = choice[Math.floor(Math.random() * choice.length)];
  const it = wlib.item;
  $('wRef').innerHTML = libRef(it);
  $('wName').textContent = it.name;
  $('wHint').textContent = it.line ? it.hint + '; sıra size kalmış (önce başlar, sonra saplar da olur)'
    : (it.hint ? it.hint + ' — ' : '') + 'her zamanki gibi; notaları istediğiniz perdeye yazın';
  wlibShowProgress();
  wlibClear();
}
function wlibShowProgress() {
  const pool = wlibPool(), it = wlib.item;
  const c = it && wlib.counts[it.id] || { n: 0, ok: 0 };
  const done = pool.reduce((a, i) => a + Math.min(wlib.reps, (wlib.counts[i.id] || { n: 0 }).n), 0), total = pool.length * wlib.reps;
  const all = Object.values(wlib.counts).reduce((a, x) => a + x.n, 0);
  $('wProg').textContent = `Bu biçim: ${c.n} / ${wlib.reps}` + (c.n ? ` (ilk seferde doğru ${c.ok})` : '') + ` · başlık: ${done} / ${total} · toplam ${all} örnek`;
}
function wlibClear() {
  finalizeGroup();
  const sys = doc.system;
  doc = newDoc(); doc.system = sys; undoStack = []; redoStack = []; pendingAcc = []; pendingGrace = [];
  wlib.strokes = []; wlib.erases = 0; wlib.undos = 0;
  updateUndoButtons(); changed();
}
// silinen/atlanan yanlış tanınmış deneme de kaydedilir (sayıma ve şablonlara girmez): asıl öğretici örnekler bunlar
function wlibKeepFail() {
  finalizeGroup();
  if (!wlib || !wlib.item || !wlib.strokes.length) return;
  const syms = doc.symbols;
  if (libMatches(wlib.item, syms)) return;
  dbAdd({ kind: 'libfail', label: wlib.item.id, cat: wlib.item.cat, strokes: wlib.strokes, ok: false, got: describeResult(syms),
    erases: wlib.erases, undos: wlib.undos, zoom: settings.zoom, delay: settings.delay, system: doc.system, t: Date.now() });
}
function wlibStatus() {
  const el = byId('wStat'); if (!el || !wlib || !wlib.item) return;
  const syms = doc.symbols;
  if (!syms.length) { el.textContent = 'Tanınan: —'; el.className = 'rstat'; return; }
  const ok = libMatches(wlib.item, syms);
  el.textContent = `Tanınan: ${describeResult(syms)}  ${ok ? '✓' : '✗'}`;
  el.className = 'rstat ' + (ok ? 'ok' : 'bad');
}
/** Örneğin tanınan sonucu (kayıt için kısa biçim) */
function libResult(syms) {
  return syms.map(s => ({ type: s.type, dur: s.dur, dots: s.dots || 0, beam: s.beam || null, tuplet: s.tuplet || null, x: s.x != null ? Math.round(s.x * 100) / 100 : null, p: s.heads ? s.heads.map(h => h.p + (h.acc ? ':' + h.acc : '')) : null, kind: s.kind, num: s.num, den: s.den, accs: s.accs }));
}
async function wlibSave() {
  finalizeGroup();
  if (!wlib.strokes.length) { toast('Önce işareti yazın'); return; }
  const accMiss = accWithoutNote(wlib.item);
  if (accMiss && !wlib.accWarned) { wlib.accWarned = true; accNoteToast(accMiss, 'kaydedin'); return; }
  wlib.accWarned = false;
  const it = wlib.item, syms = doc.symbols.map(s => JSON.parse(JSON.stringify(s)));
  const ok = libMatches(it, syms);
  const sample = { kind: 'lib', label: it.id, cat: it.cat, strokes: wlib.strokes, ok, got: describeResult(syms),
    result: libResult(syms),
    erases: wlib.erases, undos: wlib.undos, zoom: settings.zoom, delay: settings.delay, system: doc.system, t: Date.now() };
  if (!(await dbAdd(sample))) { toast('Kaydedilemedi — cihazda yer kalmamış olabilir; Dışa aktar ile yedekleyin', true); return; }
  // kişisel şablon (en yeni LIB_TPL_MAX tanesi)
  const tpls = libTemplates(it, wlib.strokes, syms, layouts[0] && layouts[0].zones);
  if (tpls.length) {
    for (const t of tpls) {
      templates.push({ name: t.name, strokes: t.strokes.map(st => st.map(p => ({ x: Math.round(p.x * 100) / 100, y: Math.round(p.y * 100) / 100 }))), lib: sample.t });
      const mine = templates.filter(x => x.lib && x.name === t.name);
      if (mine.length > LIB_TPL_MAX) templates.splice(templates.indexOf(mine[0]), 1);
    }
    store.set('nd.templates', templates); pd = createPDollar(templates);
  }
  const c = wlib.counts[it.id] ||= { n: 0, ok: 0 }; c.n++; if (ok) c.ok++;
  toast(ok ? 'Kaydedildi ✓' : 'Kaydedildi (tanıma yanlıştı — bu örnek tanımayı geliştirmek için en değerlisi)');
  wlibNext();
}
async function wlibExport() {
  const all = (await dbAll()).filter(s => s.kind === 'lib' || s.kind === 'libfail');
  if (!all.length) { toast('Henüz örnek yok'); return; }
  const d = new Date(), stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
  download(`yazim-kutuphanesi-${stamp}.json`, JSON.stringify({ app: 'Nota Defteri', kind: 'writelib', version: 1, ua: navigator.userAgent, samples: all.map(({ k, ...s }) => s),
    // kişisel şablonlar ve profil: tanımayı uygulamadaki gibi yeniden oynatabilmek için
    templates, profile: store.get('nd.profile', null) }), 'application/json');
  toast(`${all.length} örnek dışa aktarıldı`);
}
function stopWlib() {
  if (!wlib) return;
  finalizeGroup();
  doc = wlib.stash.doc; undoStack = wlib.stash.undo; redoStack = wlib.stash.redo; pendingAcc = []; pendingGrace = [];
  wlib = null;
  document.body.classList.remove('rhythm', 'wlib');
  const bar = byId('rhythmBar'); if (bar) bar.remove();
  updateUndoButtons(); changed();
  toast('Yazım kütüphanesi kapandı — örnekler cihazda saklı; Dışa aktar ile bana gönderebilirsiniz');
}
$('wlibBtn').onclick = () => { $('menu').close(); startWlib(); };
// tek çizgi boncuk örnekleri: aynı kütüphane, yalnız o başlık (dışa aktarılan dosya da aynı)
$('lineHeadBtn').onclick = () => { $('menu').close(); startWlib('tekcizgi'); };
// Doğrudan veri toplama bağlantısı: …/nota-defteri/?veri (ya da #veri) katılımcıyı menüsüz oturuma götürür
const VERI_LINK = /(^|[?&])veri(=|&|$)/.test(location.search.slice(1)) || location.hash === '#veri';
// ilk açılışta bir kez sor (eser yoksa ya da boşsa); veri bağlantısıyla gelen katılımcıya sorulmaz
setTimeout(() => {
  if (VERI_LINK || store.get('nd.calibAsked', false) || store.get('nd.profile', null)) return;
  if (document.querySelector('dialog[open]')) return;
  openCalibIntro(true);
}, 1200);

// ---------- veri toplama (geçici): başka yazarlardan, izinleriyle, tek akışta örnek ----------
// Onay → porte boyu → örnekler → örnek nota → dosya. Oturum nd.veri'de saklanır; ara verilirse kaldığı yerden sürer.
// Oturumda kişisel şablonlar ve profil kapalıdır, hiçbir şey öğrenilmez; ayarlar varsayılandır. Çıkınca hepsi geri gelir.
const VERI_SETTINGS = { delay: 600, autoBars: true, fixedSpacing: true, showInk: false };
let veriSaveTimer = 0;
function veriSave(now = false) {
  clearTimeout(veriSaveTimer); veriSaveTimer = 0;
  const run = () => { if (veri) store.set(Veri.VERI_KEY, veri.sess); };
  if (now) run(); else veriSaveTimer = setTimeout(run, 500);
}
function veriLog(e) {
  const st = veri.sess.stage;
  if (st !== 'guided' && st !== 'copy') return;
  veri.sess.log.push({ ...e, vs: st, vi: st === 'guided' ? veri.sess.guided.i : veri.sess.copy.line });
}
function veriChanged() {
  veriBarTop();
  if (veri.temp || veri.sess.stage !== 'copy') return;
  const c = veri.sess.copy;
  c.doc = JSON.parse(snapshot()); c.erases = veri.erases; c.undos = veri.undos;
  veriSave();
}
/** Çubuğun yüksekliği kadar porte aşağıda başlar */
function veriBarTop() {
  const bar = byId('rhythmBar');
  if (bar) document.documentElement.style.setProperty('--vbar', (bar.getBoundingClientRect().bottom + 6) + 'px');
}
function veriEnter(sess) {
  if (rhythm) stopRhythm();
  if (calib) stopCalib(false);
  if (wlib) stopWlib();
  finalizeGroup(); saveNow();
  veri = { sess, temp: false, strokes: [], erases: 0, undos: 0, cleared: [], stash: { doc, undo: undoStack, redo: redoStack, settings: { ...settings } } };
  templates = []; pd = createPDollar([]); setProfile(null);
  Object.assign(settings, VERI_SETTINGS);
  if (sess.zoom) settings.zoom = sess.zoom;
  if (mode !== 'pen') setMode('pen');
  document.body.classList.add('rhythm', 'veri');
}
function veriLeave() {
  if (!veri) return;
  finalizeGroup();
  veriSave(true);
  const st = veri.stash;
  doc = st.doc; undoStack = st.undo; redoStack = st.redo; pendingAcc = []; pendingGrace = [];
  Object.assign(settings, st.settings);
  veri = null;
  saveSettings();
  templates = store.get('nd.templates', []); pd = createPDollar(templates); setProfile(store.get('nd.profile', null));
  document.body.classList.remove('rhythm', 'veri', 'wlib');
  const bar = byId('rhythmBar'); if (bar) bar.remove();
  updateUndoButtons(); changed();
}
function pauseVeri() {
  if (!veri) return;
  veriLeave();
  toast('Ara verildi — menüden "Veri toplama" ile kaldığınız yerden devam edersiniz');
}
/** Geçici boş porte (porte boyu ve örnekler) */
function veriBlank() {
  finalizeGroup();
  doc = newDoc(); doc.system = 'aeu'; undoStack = []; redoStack = []; pendingAcc = []; pendingGrace = [];
  veri.strokes = []; veri.erases = 0; veri.undos = 0;
  updateUndoButtons(); changed();
  sheet.scrollLeft = 0;
}
function veriBar(html) {
  let bar = byId('rhythmBar');
  if (!bar) { bar = document.createElement('div'); bar.id = 'rhythmBar'; document.body.appendChild(bar); }
  bar.innerHTML = html;
  return bar;
}
const veriStep = st => `Adım ${Veri.STAGES.indexOf(st) + 1} / ${Veri.STAGES.length} · ${Veri.STAGE_NAMES[st]}`;
/** Menüdeki düğme: yeni oturum ya da kaldığı yerden */
function openVeri() {
  const sess = store.get(Veri.VERI_KEY, null);
  if (!sess) { veriConsent(Veri.newSession()); return; }
  if (sess.stage === 'consent') { veriConsent(sess); return; }
  if (sess.stage === 'done') { veriDone(sess); return; }
  veriEnter(sess);
  veriGo();
}
function veriGo() {
  const st = veri.sess.stage;
  if (st === 'size') veriSize();
  else if (st === 'guided') veriGuided();
  else if (st === 'copy') veriCopy();
  else { const sess = veri.sess; veriLeave(); veriDone(sess); }
}

// 1) onay ve sorular
function veriConsent(sess) {
  let d = byId('veriDlg');
  if (!d) { d = document.createElement('dialog'); d.id = 'veriDlg'; document.body.appendChild(d); }
  const qs = Veri.QUESTIONS.map(q => `<fieldset class="vq" data-q="${q.id}"><legend>${q.q}</legend>${q.a.map(([v, t]) =>
    `<label><input type="radio" name="vq_${q.id}" value="${v}"${sess.answers[q.id] === v ? ' checked' : ''}> ${t}</label>`).join('')}</fieldset>`).join('');
  d.innerHTML = `<form method="dialog" class="menu veridlg">
    <h2>Veri toplama</h2>
    <p class="vstep">${veriStep('consent')} · katılımcı kodu: <b>${sess.code}</b></p>
    <div class="vconsent">${Veri.CONSENT_HTML}</div>
    ${qs}
    <label class="check"><input type="checkbox" id="vAgree"> Yukarıdakileri okudum; yazılarımın bu amaçla kaydedilmesini onaylıyorum.</label>
    <p class="hint">Oturum yaklaşık 40 dakika sürer: önce porte boyutunu seçersiniz, sonra 64 kısa örnek yazarsınız, en sonda 16 ölçülük bir notayı kopyalarsınız. İstediğiniz an ara verebilirsiniz.</p>
    <div class="buttons"><button type="button" id="vCancel">Vazgeç</button><button type="button" id="vStart" class="primary" disabled>Başla →</button></div>
  </form>`;
  const ready = () => d.querySelector('#vAgree').checked && Veri.QUESTIONS.every(q => d.querySelector(`input[name="vq_${q.id}"]:checked`));
  d.querySelector('form').onchange = () => { d.querySelector('#vStart').disabled = !ready(); };
  d.querySelector('#vCancel').onclick = () => d.close();
  d.querySelector('#vStart').onclick = () => {
    if (!ready()) return;
    for (const q of Veri.QUESTIONS) sess.answers[q.id] = d.querySelector(`input[name="vq_${q.id}"]:checked`).value;
    sess.consent = { version: Veri.CONSENT_VERSION, at: Date.now() };
    sess.stage = 'size';
    store.set(Veri.VERI_KEY, sess);
    d.close();
    veriEnter(sess);
    veriGo();
  };
  d.showModal();
}

// 2) porte boyu: deneme yazısı kaydedilmez
function veriSize() {
  veri.temp = true;
  veriBlank();
  veriBar(`<div class="rtext"><div class="vstep">${veriStep('size')}</div>
      <div class="rname">Rahat yazacağınız porte boyunu seçin</div>
      <div class="rhint">Porteye birkaç nota yazıp deneyin, gerekirse boyutu değiştirin. Bu adımda yazdıklarınız kaydedilmez.</div>
      <label class="vzoom">Porte boyutu <input type="range" id="vZoom" min="14" max="48" value="${settings.zoom}"></label></div>
    <div class="rbtns"><button id="vClear">Temizle</button><button id="vPause">Ara ver</button><button id="vNext" class="primary">Devam →</button></div>`);
  $('vZoom').oninput = () => { settings.zoom = veri.sess.zoom = +$('vZoom').value; render(); veriSave(); };
  $('vClear').onclick = () => veriBlank();
  $('vPause').onclick = () => pauseVeri();
  $('vNext').onclick = () => {
    veri.sess.zoom = settings.zoom;
    veri.sess.stage = 'guided';
    veriSave(true);
    veriGo();
  };
  veriBarTop();
}

// 3) yönlendirmeli örnekler: sonuç ekranda görünür ama düzeltilmez; yanlış tanınsa da Sonraki
function veriGuided() {
  veri.temp = true;
  const g = veri.sess.guided;
  if (g.i >= g.order.length) { veri.sess.stage = 'copy'; veriSave(true); veriGo(); return; }
  const it = LIB_ITEMS.find(i => i.id === g.order[g.i]);
  veriBar(`<div class="rref">${libRef(it)}</div>
    <div class="rtext"><div class="vstep">${veriStep('guided')} · örnek ${g.i + 1} / ${g.order.length}</div>
      <div class="rname"></div><div class="rhint"></div>
      <div class="vnote">Yazınca "Sonraki"ye basın. Yanlış tanınsa bile düzeltmeyin, "Sonraki"ye basın: yanlış tanınan örnekler bizim için en değerlileri. "Temizle"yi yalnız kaleminiz kayarsa kullanın.</div></div>
    <div class="rbtns"><button id="vClear">Temizle</button><button id="vPause">Ara ver</button><button id="vNext" class="primary">Sonraki →</button></div>`);
  document.querySelector('#rhythmBar .rname').textContent = it.name;
  document.querySelector('#rhythmBar .rhint').textContent = (it.hint ? it.hint + ' — ' : '') + 'her zamanki gibi; notaları istediğiniz perdeye yazın';
  veri.cleared = []; veri.accWarned = false;
  $('vClear').onclick = () => { finalizeGroup(); if (veri.strokes.length) veri.cleared.push(veri.strokes); veriBlank(); };
  $('vPause').onclick = () => pauseVeri();
  $('vNext').onclick = () => veriGuidedNext();
  veriBlank();
  veriBarTop();
}
/** Arıza örneği: arıza tanınıp notayı bekliyor ama nota yazılmamış ('none') ya da nota arızadan çok uzakta kalmış ('far') */
function accWithoutNote(it) {
  if (!(it && it.acc) || !pendingAcc.length) return null;
  return doc.symbols.some(s => s.type === 'note') ? 'far' : 'none';
}
/** accWithoutNote sonucuna göre hatırlatma (veri toplama K-V7F5 13.12: arıza anahtarın yanına, nota birkaç aralık ötesine yazılmıştı) */
function accNoteToast(kind, then) {
  toast(kind === 'far' ? `Arıza notadan uzak kaldı: arızayı notanın hemen soluna yazın, sonra ${then}` : `Arızanın sağına bir dörtlük nota da yazın, sonra ${then}`, true);
}
function veriGuidedNext() {
  finalizeGroup();
  if (!veri.strokes.length) { toast('Önce işareti yazın'); return; }
  const g = veri.sess.guided, it = LIB_ITEMS.find(i => i.id === g.order[g.i]);
  // arıza örneğinde yalnız arıza yazılıp nota unutulursa bir kez hatırlat (veri toplama K-BHZ3, K-FV6E, K-3RJY: arızalar notasız yazılmıştı)
  const accMiss = accWithoutNote(it);
  if (accMiss && !veri.accWarned) { veri.accWarned = true; accNoteToast(accMiss, '"Sonraki"ye basın'); return; }
  const syms = doc.symbols.map(s => JSON.parse(JSON.stringify(s)));
  // yazım kütüphanesi örneğiyle aynı biçim (araçlar ikisini de okur); temizlenen denemeler de saklanır
  g.samples.push({ kind: 'lib', label: it.id, cat: it.cat, rep: g.i < Veri.GUIDED_IDS.length ? 1 : 2, strokes: veri.strokes, cleared: veri.cleared,
    ok: libMatches(it, syms), got: describeResult(syms), result: libResult(syms),
    erases: veri.erases, undos: veri.undos, zoom: settings.zoom, delay: settings.delay, system: doc.system, t: Date.now() });
  g.i++;
  veriSave(true);
  veriGuided();
}

// 4) örnek notayı kopyalama: uygulamanın gerçek kullanımı (geri alma, silgi serbest); eser deftere kaydedilmez
let veriLines = null;
function veriLineSvg(i) {
  veriLines ||= Veri.pieceLines();
  const L = JSON.parse(JSON.stringify(veriLines[i]));
  respaceRow(L, 0, zonesFor(L, 0).musicStart);
  const w = Math.max(...L.symbols.map(s => s.x)) + 1;
  const r = renderSheet(L, w + 2, { openEnd: true });
  return `<svg class="printsvg" viewBox="0 0.3 ${w + 0.5} 12.4" preserveAspectRatio="xMinYMid meet">${r.staffSvgs[0]}${r.staffHeads[0]}</svg>`;
}
function veriCopy() {
  const c = veri.sess.copy;
  if (!c.started) { veriCopyIntro(); return; }
  veri.temp = false;
  finalizeGroup();
  doc = c.doc ? restore(JSON.stringify(c.doc)) : Object.assign(newDoc('scroll'), { system: 'aeu', title: Veri.PIECE_TITLE });
  undoStack = []; redoStack = []; pendingAcc = []; pendingGrace = [];
  veri.strokes = c.strokes; veri.erases = c.erases; veri.undos = c.undos;
  veriCopyBar();
  updateUndoButtons(); changed();
  // kullanıcının kendi eserinden kalan kaydırma taşınmasın: yazılmış son yer görünsün
  sheet.scrollLeft = Math.max(0, lastX() * S() - sheet.clientWidth * 0.6);
}
function veriCopyBar() {
  const c = veri.sess.copy, n = Veri.pieceLines().length, k = c.line, per = Veri.PIECE.length / n;
  veriBar(`<div class="vref">${veriLineSvg(k)}</div>
    <div class="rtext"><div class="vstep">${veriStep('copy')} · satır ${k + 1} / ${n} · ölçü ${k * per + 1}–${(k + 1) * per}</div>
      <div class="rhint">${k === 0 ? 'Yukarıdaki notayı porteye her zamanki gibi yazın: önce satır başındaki <b>donanım</b> ve <b>ölçü</b> alanlarına donanımı ve 4/4’ü, sonra notaları. ' : ''}Yanlış tanınanı geri alıp yeniden yazabilir, silgiyi kullanabilirsiniz: uygulamayı nasıl kullanacaksanız öyle. Bütün satırlar aynı porteye, arka arkaya yazılır.</div></div>
    <div class="rbtns"><button id="vPrev"${k ? '' : ' disabled'}>‹ Önceki satır</button><button id="vNextLine"${k < n - 1 ? '' : ' disabled'}>Sonraki satır ›</button>
      <button id="vPause">Ara ver</button><button id="vFinish" class="primary">Bitirdim →</button></div>`);
  const go = d => { finalizeGroup(); c.line = Math.max(0, Math.min(n - 1, c.line + d)); veriSave(); veriCopyBar(); };
  $('vPrev').onclick = () => go(-1);
  $('vNextLine').onclick = () => go(1);
  $('vPause').onclick = () => pauseVeri();
  $('vFinish').onclick = async () => {
    finalizeGroup();
    if (!(await ask({ title: 'Notanın tamamını yazdınız mı?', text: 'Bitirince bu adıma geri dönülmez.', ok: 'Bitir', cancel: 'Yazmaya devam' }))) return;
    const sess = veri.sess;
    sess.copy.doc = JSON.parse(snapshot()); sess.copy.erases = veri.erases; sess.copy.undos = veri.undos;
    sess.copy.finished = sess.finished = Date.now();
    sess.stage = 'done';
    veriLeave();
    store.set(Veri.VERI_KEY, sess);
    veriDone(sess);
  };
  veriBarTop();
}
function veriCopyIntro() {
  let d = byId('veriDlg');
  if (!d) { d = document.createElement('dialog'); d.id = 'veriDlg'; document.body.appendChild(d); }
  d.innerHTML = `<form method="dialog" class="menu veridlg">
    <h2>Örnekler bitti, teşekkürler!</h2>
    <p class="vstep">${veriStep('copy')}</p>
    <p>Son adımda 16 ölçülük kısa bir notayı yazacaksınız. Nota ekranın üstünde dörder ölçülük satırlar hâlinde görünür; "Sonraki satır" ile ilerlersiniz.</p>
    <p>Bu kez uygulamayı <b>kendi notanızı yazar gibi</b> kullanın: yanlış tanınanı geri alıp yeniden yazabilir, silgiyi kullanabilirsiniz. Önce satır başına donanımı ve ölçüyü yazın. Yaklaşık 15–20 dakika sürer.</p>
    <div class="buttons"><button type="button" id="vLater">Ara ver</button><button type="button" id="vGo" class="primary">Başla →</button></div>
  </form>`;
  d.querySelector('#vLater').onclick = () => { d.close(); pauseVeri(); };
  d.querySelector('#vGo').onclick = () => { d.close(); veri.sess.copy.started = Date.now(); veriSave(true); veriCopy(); };
  d.showModal();
}

// 5) bitiş: dosyayı gönder / indir / sil
function veriExport(sess) {
  return JSON.stringify(Veri.buildExport(sess, {
    ua: navigator.userAgent, screen: { w: screen.width, h: screen.height, dpr: window.devicePixelRatio || 1 }, version: appVersion,
    settings: { ...VERI_SETTINGS, zoom: sess.zoom }, input: inputLog,
  }));
}
function veriDone(sess) {
  let d = byId('veriDlg');
  if (!d) { d = document.createElement('dialog'); d.id = 'veriDlg'; document.body.appendChild(d); }
  const name = Veri.exportName(sess, new Date(sess.finished || Date.now()));
  d.innerHTML = `<form method="dialog" class="menu veridlg">
    <h2>Teşekkürler!</h2>
    <p class="vstep">${veriStep('done')} · katılımcı kodu: <b>${sess.code}</b></p>
    <p>Kaydınız hazır: <b>${name}</b></p>
    <p class="hint">"Dosyayı gönder" ile dosyayı oturumu yürüten kişiye (WhatsApp, e-posta vb.) gönderin. Paylaşma menüsü açılmazsa "İndir" ile İndirilenler klasörüne kaydedip oradan gönderebilirsiniz. Gönderdikten sonra kaydı bu tabletten silebilirsiniz.</p>
    <div class="buttons"><button type="button" id="vShare" class="primary">Dosyayı gönder</button><button type="button" id="vDown">İndir</button>
      <button type="button" id="vDel" class="danger">Bu tabletten sil</button><button type="button" id="vClose">Kapat</button></div>
  </form>`;
  const text = () => veriExport(sess);
  d.querySelector('#vShare').onclick = async () => {
    if (Yerel.isNative()) { nativeOut(name, text()); return; }
    try {
      const file = new File([text()], name, { type: 'application/json' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: name }); return; }
    } catch (e) { if (e && e.name === 'AbortError') return; }
    download(name, text(), 'application/json');
    toast('Paylaşma açılamadı; dosya İndirilenler klasörüne kaydedildi');
  };
  d.querySelector('#vDown').onclick = () => download(name, text(), 'application/json');
  d.querySelector('#vDel').onclick = async () => {
    if (!(await ask({ title: 'Kayıt silinsin mi?', text: `${sess.code} kodlu kayıt bu tabletten silinecek. Göndermediyseniz kayıt kaybolur.`, ok: 'Sil', danger: true }))) return;
    store.set(Veri.VERI_KEY, null);
    d.close();
    toast('Kayıt silindi. Yeni katılımcı için menüden "Veri toplama"ya basın.');
  };
  d.querySelector('#vClose').onclick = () => d.close();
  if (!d.open) d.showModal();
}
$('veriBtn').onclick = () => { $('menu').close(); openVeri(); };

$('collectBtn').onclick = () => {
  $('menu').close();
  openCollect({
    startRhythm,
    zoom: () => S(), touchDraws, download, toast, system: doc.system,
    isPen: () => { penSeenAt = Date.now(); if (!penDevice) { penDevice = true; store.set('nd.penDevice', true); } },
  });
};
$('saveDoc').onclick = () => download(safeName() + '.ntd', JSON.stringify(doc, null, 1), 'application/octet-stream');
$('saveBannerExport').onclick = () => $('saveDoc').onclick();
$('exportXml').onclick = () => download(safeName() + '.musicxml', toMusicXML(doc), 'application/vnd.recordare.musicxml+xml');
$('exportMidi').onclick = () => {
  if (!buildEvents(doc).some(e => e.kind === 'note')) { toast('Aktarılacak nota yok'); return; }
  download(safeName() + '.mid', toMidi(doc), 'audio/midi');
};
// ---------- bütün eserleri yedekle / geri yükle (tek .ntd dosyası) ----------
$('backupAll').onclick = () => {
  $('menu').close();
  finalizeGroup(); saveNow();
  const works = library.map(e => ({ title: e.title, updated: e.updated, doc: Lib.loadDoc(e.id) })).filter(w => w.doc);
  if (!works.length) { toast('Defterde yedeklenecek eser yok'); return; }
  const done = where => toast(`${works.length} eser tek dosyaya yedeklendi (${where}). Geri yüklemek için: Proje aç`);
  download(Yedek.backupFileName(), JSON.stringify(Yedek.buildBackup(works, Date.now(), appVersion || null)), 'application/octet-stream',
    r => done(r.where === 'docs' ? `Belgeler › ${Yerel.FOLDER}` : 'paylaşım menüsünden kaydedin'));
  store.set('nd.lastBackup', Date.now());
  if (!Yerel.isNative()) done('İndirilenler klasörü');
};
async function restoreBackup(o) {
  const { works, bad } = Yedek.backupWorks(o);
  if (!works.length) { toast('Yedekte açılabilir eser yok', true); return; }
  finalizeGroup(); saveNow();
  const { add, same } = Yedek.planRestore(works, library.map(e => Lib.loadDoc(e.id)));
  $('menu').close();
  if (!add.length) { toast(`Yedekteki ${works.length} eserin hepsi defterde zaten var`); return; }
  const when = o.created ? new Date(o.created).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' }) : '';
  const text = `Yedekte ${works.length} eser var${when ? ` (${when})` : ''}.` +
    (same.length ? ` ${same.length} tanesi defterde birebir aynısıyla durduğu için atlanacak.` : '') +
    ` ${add.length} eser deftere eklenecek; defterdeki eserlere dokunulmaz.` + (bad ? ` ${bad} bozuk kayıt okunamadı.` : '');
  if (!(await ask({ title: 'Yedek geri yüklensin mi?', text, ok: `${add.length} eseri ekle` }))) return;
  let failed = 0;
  for (const w of [...add].reverse()) { // defterdeki sıra korunsun: en üstteki en son eklenir
    const d = Object.assign(newDoc(), migrate(w.doc));
    if (!Lib.saveDoc(library, Lib.newId(), d, [], [])) failed++;
  }
  if ($('library').open) renderLibrary();
  toast(failed ? `${add.length - failed} eser eklendi, ${failed} eser kaydedilemedi (cihazda yer kalmamış olabilir)` : `${add.length} eser deftere eklendi`, failed > 0);
}
// Android dosya seçicisi .ntd gibi bilinmeyen uzantıları "accept" süzgecinde gizler: uygulamada bütün dosyalar gösterilir
if (Yerel.isNative()) $('fileInput').removeAttribute('accept');
$('openDoc').onclick = () => $('fileInput').click();
$('fileInput').onchange = async () => {
  const file = $('fileInput').files[0];
  if (!file) return;
  const name = file.name.toLowerCase();
  try {
    if (/\.(mscz|mscx)$/.test(name)) {
      // MuseScore'un kendi dosyası
      const data = name.endsWith('.mscz') ? await file.arrayBuffer() : await file.text();
      const { doc: d, warnings } = await importMuseScore(name, data, Math.max(40, Math.floor(sheet.clientWidth / S()) - 1));
      toSingleStaff(d, () => 's' + (d.nextId++));
      $('menu').close(); $('library').close?.();
      addPiece(d);
      toast(warnings.length ? `Deftere eklendi — ${warnings.join(' ')}` : 'Deftere eklendi: ' + doc.title, warnings.length > 0);
    } else if (/\.(musicxml|xml|mxl)$/.test(name)) {
      // MusicXML (MuseScore vb.): satırlar ekran genişliğine göre dizilir
      const text = name.endsWith('.mxl') ? await unzipMxl(await file.arrayBuffer()) : await file.text();
      const { doc: d, warnings } = importMusicXML(text, Math.max(40, Math.floor(sheet.clientWidth / S()) - 1));
      toSingleStaff(d, () => 's' + (d.nextId++)); // içe aktarılan eser de tek portede açılır
      $('menu').close(); $('library').close?.();
      addPiece(d);
      toast(warnings.length ? `Deftere eklendi — ${warnings.join(' ')}` : 'Deftere eklendi: ' + doc.title, warnings.length > 0);
    } else {
      const d = JSON.parse(await file.text());
      if (Yedek.isBackup(d)) { await restoreBackup(d); $('fileInput').value = ''; return; }
      if (!Array.isArray(d.symbols) || !Array.isArray(d.staves)) throw new Error('biçim');
      $('menu').close(); addPiece(Object.assign(newDoc(), migrate(d))); toast('Deftere eklendi: ' + doc.title);
    }
  } catch (err) { toast('Dosya okunamadı' + (err && err.message ? ': ' + err.message : ''), true); }
  $('fileInput').value = '';
};

// ---------- öğret ----------
let teachStrokes = null;
function openTeach(strokes, g) {
  g.strokes.forEach(s => s.el.remove());
  teachStrokes = strokes;
  const all = strokes.flat();
  const xs = all.map(p => p.x), ys = all.map(p => p.y);
  const minX = Math.min(...xs), minY = Math.min(...ys), w = Math.max(...xs) - minX, h = Math.max(...ys) - minY;
  const pad = 0.6, size = Math.max(w, h) + pad * 2;
  const pv = $('teachPreview');
  pv.setAttribute('viewBox', `${minX - pad - (size - w - 2 * pad) / 2} ${minY - pad - (size - h - 2 * pad) / 2} ${size} ${size}`);
  pv.innerHTML = strokes.map(s => `<polyline points="${s.map(p => `${p.x},${p.y}`).join(' ')}" fill="none" stroke="currentColor" stroke-width="${size / 50}" stroke-linecap="round" stroke-linejoin="round"/>`).join('');
  const box = $('teachButtons');
  box.innerHTML = '';
  for (const [name, label] of Object.entries(SYMBOL_LABELS)) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    b.onclick = () => {
      templates.push({ name, strokes: teachStrokes.map(s => s.map(p => ({ x: Math.round(p.x * 100) / 100, y: Math.round(p.y * 100) / 100 }))) });
      store.set('nd.templates', templates);
      pd = createPDollar(templates);
      $('teach').close();
      toast(`${label} öğrenildi (${templates.filter(t => t.name === name).length}. örnek)`);
    };
    box.appendChild(b);
  }
  $('teach').showModal();
}
$('teachClear').onclick = async () => {
  if (!(await ask({ title: 'Öğretilenler silinsin mi?', text: 'Öğretilen tüm örnekler silinecek.', ok: 'Sil', danger: true }))) return;
  templates = []; store.set('nd.templates', templates); pd = createPDollar(templates); $('teach').close(); toast('Öğretilenler sıfırlandı');
};


// ---------- Android geri tuşu = geri al ----------
// Geçmişe bir "tuzak" girdisi eklenir; geri tuşu onu tüketince popstate gelir.
// Chrome, kullanıcı etkileşimi olmadan eklenen girdileri atlayabildiği için tuzak her dokunuşta yeniden kurulur.
let backTrapped = false;
function armBackTrap() {
  if (backTrapped) return;
  try { history.pushState({ nd: 'trap' }, ''); backTrapped = true; } catch { /* desteklenmiyor */ }
}
window.addEventListener('popstate', () => {
  backTrapped = false;
  const openDialog = document.querySelector('dialog[open]');
  if (openDialog) { openDialog.close(); armBackTrap(); return; }
  if (sozPen || sozKey) { closeSozPen(true); closeSozKey(true); armBackTrap(); return; }
  if (!$('editor').hidden) { closeEditor(); armBackTrap(); return; }
  if (group || barPend) finalizeGroup();
  if (undoStack.length) { $('undo').click(); toast('Geri alındı'); armBackTrap(); return; }
  // tuzağı yeniden kurmuyoruz: bir sonraki geri tuşu uygulamadan çıkar
  toast('Geri alınacak bir şey yok — çıkmak için tekrar geri');
});
// tam ekran düğmesinde tuzak kurulmaz: aynı dokunuştaki geçmiş girdisi Android Chrome'da tam ekranı engelleyebiliyor
document.addEventListener('click', e => { if (!(e.target && e.target.closest && e.target.closest('#fullBtn'))) armBackTrap(); }, true);


// ---------- gece / gündüz ----------
const darkMQ = window.matchMedia ? matchMedia('(prefers-color-scheme: dark)') : null;
function effectiveDark() { return settings.theme === 'dark' || (settings.theme === 'auto' && !!(darkMQ && darkMQ.matches)); }
function applyTheme() {
  if (settings.theme === 'auto') document.documentElement.removeAttribute('data-theme');
  else document.documentElement.setAttribute('data-theme', settings.theme);
  const dark = effectiveDark();
  setButton($('themeBtn'), dark ? 'sun' : 'moon', dark ? 'Gündüz' : 'Gece');
  $('themeBtn').title = dark ? 'Gündüz moduna geç' : 'Gece moduna geç';
  document.querySelector('meta[name="theme-color"]').setAttribute('content', dark ? '#1f1d1a' : '#f6f2e8');
  $('themeAuto').checked = settings.theme === 'auto';
  const t = applyPaperTheme(document.documentElement, settings.paper, dark);
  loadPaperTexture();
  penScratch.setPen(penFor(t.id));
  $('lookBtn').classList.toggle('dim', dark); $('lookNote').hidden = !dark;
  $('lookCur').textContent = t.id === DEFAULT_PAPER ? 'Rönesans, Barok, Klasik, Romantik, Çağdaş' : `${t.name} (${t.era})`;
}

// ---------- Görünüm: dönem kâğıdı ----------
// Her kart açık eserin ilk satırını o dönemin kâğıdına ve mürekkebine çizer (gece modunda koyu eşiyle).
function lookPreviewSvg() {
  try {
    const r = renderSheet(migrate(JSON.parse(JSON.stringify(doc))), 40, {});
    return `<svg class="printsvg" viewBox="0 -0.4 40 11" preserveAspectRatio="xMinYMid slice" aria-hidden="true">${r.staffSvgs[0] || ''}${r.staffHeads[0] || ''}</svg>`;
  } catch { return ''; }
}
function renderLook() {
  const svg = lookPreviewSvg(), title = doc.title || 'Adsız';
  const esc = t => String(t).replace(/[<>&"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]));
  $('lookGrid').innerHTML = PAPER_THEMES.map(t => {
    const c = themeColors(t); // kartlar her zaman gündüz görünümünü gösterir
    const style = `--paper:${c.paper};--ink:${c.ink};--staff:${c.staff};background-color:${c.paper};color:${c.ink};${c.rubric ? `--lrub:${c.rubric};` : ''}`;
    return `<button type="button" class="lookcard${settings.paper === t.id ? ' on' : ''}" data-paper="${t.id}" aria-pressed="${settings.paper === t.id}">
      <span class="lpaper" style="${style}"><span class="ledge" style="background:${edgeGradient(t, 0.35)}"></span><span class="lt">${esc(title)}</span>${svg}</span>
      <span class="lname">${t.name}<span class="era">${t.era}</span><small>${t.desc}</small></span></button>`;
  }).join('');
  // kartların dokusu: küçük resimler, hazır oldukça (bir kez çizilir, bellekte kalır)
  for (const t of PAPER_THEMES) if (t.tex.length) paperTexture(t, 256).then(url => {
    const el = $('lookGrid').querySelector(`.lookcard[data-paper="${t.id}"] .lpaper`);
    if (url && el) { el.style.backgroundImage = `url("${url}")`; el.style.backgroundSize = '256px'; el.style.backgroundBlendMode = 'multiply'; }
  }).catch(() => {});
  for (const b of $('lookGrid').querySelectorAll('.lookcard')) b.onclick = () => {
    settings.paper = b.dataset.paper; saveSettings(); applyTheme();
    for (const o of $('lookGrid').querySelectorAll('.lookcard')) { o.classList.toggle('on', o === b); o.setAttribute('aria-pressed', o === b); }
    toast(`Kâğıt: ${themeById(settings.paper).name}` + (effectiveDark() ? ' (gece modunda görünmez, gündüze geçince uygulanır)' : ''));
  };
  $('paperPdf').checked = !!settings.paperPdf;
  $('penSound').checked = !!settings.penSound;
  $('penVol').value = Math.round(settings.penVol * 100);
  $('penVol').disabled = !settings.penSound;
  $('penKind').textContent = PENS[penScratch.pen].name;
}
$('lookBtn').onclick = () => { $('menu').close(); renderLook(); $('lookDlg').showModal(); };
$('paperPdf').onchange = () => { settings.paperPdf = $('paperPdf').checked; saveSettings(); };
// Kalem sesi: yazarken kâğıda sürtünme sesi (kâğıda göre kalem; varsayılan kapalı)
$('penSound').onchange = () => {
  settings.penSound = $('penSound').checked; saveSettings();
  $('penVol').disabled = !settings.penSound;
  if (settings.penSound) penScratch.demo();
};
$('penVol').oninput = () => { settings.penVol = $('penVol').value / 100; penScratch.setVolume(settings.penVol); };
$('penVol').onchange = () => { saveSettings(); penScratch.demo(); };
$('penTry').onclick = () => penScratch.demo();
$('graceBtn').onclick = () => {
  finalizeGroup();
  if (sozMode) setSozMode(null);
  graceMode = !graceMode;
  $('graceBtn').classList.toggle('active', graceMode);
  if (graceMode && mode !== 'pen') setMode('pen');
  toast(graceMode ? 'Çarpma açık: yazdığınız notalar çarpma olur. Asıl notayı yazmadan önce düğmeyi kapatın.' : 'Çarpma kapalı');
};
$('voiceBtn').onclick = () => {
  finalizeGroup();
  if (sozMode) setSozMode(null);
  voice2Mode = !voice2Mode;
  updateVoiceBtn();
  if (voice2Mode && mode !== 'pen') setMode('pen');
  toast(voice2Mode ? '2. ses: yazdığınız nota ve suslar portenin ikinci sesi olur (sap aşağı)' : '1. ses: yazdığınız notalar portenin birinci sesi (sap yukarı)');
};
$('lockBtn').onclick = () => { setLock(!settings.lock); toast(settings.lock ? 'Ekran kilitli — dokunma kaydırmaz, yakınlaştırmaz. Kaydırmak için kilidi açın.' : 'Kilit açık — iki parmakla kaydırıp yakınlaştırabilirsiniz'); };
setLock(!!settings.lock);
$('themeBtn').onclick = () => {
  settings.theme = effectiveDark() ? 'light' : 'dark';
  saveSettings(); applyTheme();
  toast(settings.theme === 'dark' ? 'Gece modu' : 'Gündüz modu');
};
$('themeAuto').onchange = () => { settings.theme = $('themeAuto').checked ? 'auto' : (effectiveDark() ? 'dark' : 'light'); saveSettings(); applyTheme(); };
if (darkMQ && darkMQ.addEventListener) darkMQ.addEventListener('change', applyTheme);
applyTheme();

// ---------- tam ekran ----------
const fsEl = document.documentElement;
const fsSupported = !!(document.fullscreenEnabled || document.webkitFullscreenEnabled);
function inFullscreen() { return !!(document.fullscreenElement || document.webkitFullscreenElement); }
function updateFullBtn() {
  setButton($('fullBtn'), inFullscreen() ? 'minimize' : 'maximize', inFullscreen() ? 'Tam ekrandan çık' : 'Tam ekran');
  $('fullBtn').title = inFullscreen() ? 'Tam ekrandan çık' : 'Tam ekran';
}
// ana ekrana eklenmiş uygulama zaten tam ekran açılır: düğmeye gerek yok
const appFullscreen = !!(window.matchMedia && matchMedia('(display-mode: fullscreen)').matches);
if (!fsSupported || appFullscreen) $('fullBtn').hidden = true;
$('fullBtn').onclick = () => {
  if (inFullscreen()) { Promise.resolve((document.exitFullscreen || document.webkitExitFullscreen).call(document)).catch(() => {}); return; }
  const fail = why => { if (!inFullscreen()) toast('Tam ekran açılamadı' + (why ? ' (' + why + ')' : '') + '. Menüden "Ana ekrana ekle" ile kurulan uygulama da tam ekrana yakın açılır.', true); };
  let req;
  try { req = (fsEl.requestFullscreen || fsEl.webkitRequestFullscreen).call(fsEl, { navigationUI: 'hide' }); }
  catch (err) { fail(err && err.name); return; }
  // bazı tarayıcılar isteği ne kabul eder ne reddeder: bir süre sonra hâlâ açılmadıysa söyle
  const timer = setTimeout(() => fail('tarayıcı yanıt vermedi'), 1500);
  Promise.resolve(req).then(() => {
    clearTimeout(timer);
    // tam ekranda yatay kilitlenir (desteklenmiyorsa sessizce geçilir)
    try { Promise.resolve(screen.orientation.lock('landscape')).catch(() => {}); } catch { /* desteklenmiyor */ }
  }, err => { clearTimeout(timer); fail(err && err.name); });
};
document.addEventListener('fullscreenchange', () => { updateFullBtn(); render(); });
document.addEventListener('webkitfullscreenchange', () => { updateFullBtn(); render(); });
updateFullBtn();

// ---------- başlat ----------
window.addEventListener('resize', () => render());
document.addEventListener('keydown', e => {
  if (e.target && (e.target.tagName === 'TEXTAREA' || e.target.tagName === 'INPUT')) return; // yazı alanında tarayıcının kendi geri alması
  if ((e.ctrlKey || e.metaKey) && e.key === 'z') { e.preventDefault(); $('undo').click(); }
  if ((e.ctrlKey || e.metaKey) && e.key === 'y') { e.preventDefault(); $('redo').click(); }
  if (e.key === ' ' && e.target === document.body) { e.preventDefault(); startPlayback(null); }
  if ((e.key === 'Delete' || e.key === 'Backspace') && e.target === document.body) { if (multi.size) $('mDelete').click(); else if (selected) $('edDelete').click(); }
  if ((e.ctrlKey || e.metaKey) && e.target === document.body && mode === 'select') {
    const k = e.key.toLowerCase();
    if (k === 'c' && selIds().length) { e.preventDefault(); copySel(); }
    if (k === 'x' && selIds().length) { e.preventDefault(); cutSel(); }
    if (k === 'v' && clip) { e.preventDefault(); armPaste(); }
  }
});
updateUndoButtons();
normalizeLayout();
render();
if (VERI_LINK) setTimeout(openVeri, 300);
// ilk açılış: doğrudan "Kendini tanıt" (paylaşma izniyle); "Şimdi değil" denirse kısa tanıtım
else if (!store.get('nd.seenHelp', false) && !store.get(INTRO_KEY, false)) {
  store.set('nd.seenHelp', true);
  setTimeout(() => { if (store.get('nd.calibAsked', false) || store.get('nd.profile', null)) openIntro(true); else openCalibIntro(true); }, 400);
}
// Kendini tanıt atlanmışsa (en çok 3 kez) sonraki açılışlarda yeniden sor
else if (!store.get('nd.profile', null) && !store.get('nd.calibStartedOnce', false) && store.get('nd.calibAsked', false) && (store.get('nd.calibSkips', 0) || 0) > 0 && store.get('nd.calibSkips', 0) < 3) {
  setTimeout(() => { if (!document.querySelector('dialog[open]')) openCalibIntro(true); }, 600);
}
// açılış ekranı: birden çok eser varsa Defter (en son düzenlenen önde, tek dokunuşla devam)
else if (settings.startLibrary !== false && library.length > 1) openLibrary('home');

// Play uygulamasında (Capacitor) dosyalar zaten pakette ve güncelleme Play'den gelir: service worker gerekmez
const yerelUygulama = !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
if ('serviceWorker' in navigator && location.protocol !== 'file:' && !yerelUygulama) {
  // Açık sayfa yeni sürümü kendiliğinden almaz (eski kodla çalışır): sayfa öne gelince güncelleme denetlenir,
  // yeni sürüm yüklenince uyarı çıkar (Samsung kaydı 18.12 (3): düzeltmeler yayında ama kullanıcının sayfası eski sürümdeydi)
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('sw.js').then(reg => {
    document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => {}); });
  }).catch(() => { /* çevrimdışı önbellek kurulamadı */ });
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController) return; // ilk kurulum
    const t = $('toast');
    t.textContent = 'Yeni sürüm yüklendi: sayfayı yenileyin (F5 ya da yukarıdan çekin)';
    t.classList.remove('bad'); t.classList.add('show');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 12000);
  });
}

// Test/otomasyon yardımcısı: porte aralığı birimiyle çizgi çiz
window.__nd = {
  get doc() { return doc; },
  layouts: () => layouts,
  finalize: finalizeGroup,
  render, setMode: m => setMode(m),
  draw(strokes, staff = 0) {
    const rect = svg.getBoundingClientRect();
    for (const s of strokes) {
      const pts = s.map(p => ({ clientX: rect.left + p.x * S(), clientY: rect.top + (p.y + rowY(staff) + STAFF_TOP) * S() }));
      const opts = { pointerId: 99, pointerType: 'pen', bubbles: true, buttons: 1, button: 0 };
      svg.dispatchEvent(new PointerEvent('pointerdown', { ...opts, ...pts[0] }));
      for (const p of pts.slice(1)) svg.dispatchEvent(new PointerEvent('pointermove', { ...opts, ...p }));
      svg.dispatchEvent(new PointerEvent('pointerup', { ...opts, ...pts[pts.length - 1], buttons: 0 }));
    }
  },
  reset() { doc = newDoc(); undoStack = []; redoStack = []; pendingAcc = []; pendingGrace = []; changed(); },
  newPiece, openPiece, printPiece, get library() { return library; }, get docId() { return docId; },
};
