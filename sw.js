// Çevrimdışı önbellek: uygulama bir kez açıldıktan sonra internetsiz çalışır.
const VERSION = 'nd-v199';
const FILES = [
  './', './index.html', './manifest.webmanifest', './css/style.css',
  './js/app.js', './js/audio.js', './js/perform.js', './js/midi.js', './js/parts.js', './js/instruments.js', './js/accidentals.js', './js/glyphs.js', './js/model.js', './js/musicxml.js', './js/pdollar.js',
  './js/recognizer.js', './js/render.js', './js/templates.js', './js/scoretemplates.js', './js/library.js', './js/lyrics.js', './js/importxml.js', './js/importmscx.js', './js/print.js', './js/pdf.js', './js/collect.js', './js/calibrate.js', './js/writelib.js', './js/sampledb.js', './js/measures.js', './js/edit.js', './js/spacing.js', './js/kv.js', './js/input.js',
  './js/layout.js', './js/pagelayout.js', './js/timbres.js', './js/chords.js',
  './js/kunye.js', './js/veritoplama.js', './js/icons.js', './js/intro.js', './js/palette.js', './js/newscreen.js', './js/tplpreview.js', './js/customscore.js', './js/clefdraw.js', './js/userclefs.js', './js/composerclefs.js', './js/printedclefs.js', './js/themes.js', './js/penscratch.js', './js/barink.js', './js/paylasim.js', './js/yedek.js',
  './icons/icon-192.png', './icons/icon-512.png', './icons/icon-maskable-512.png', './icons/apple-touch-icon.png', './icons/favicon-48.png', './icons/nota-defteri-isaret-gunduz.png', './icons/nota-defteri-isaret-gece.png',
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});
// Çalgı kayıtları (sounds/): büyük ve değişmez; ilk kullanımda iner, sürüm yükseltmelerinde silinmez.
// Kayıtlar değişirse SOUNDS adı yükseltilir.
const SOUNDS = 'nd-sesler-1';
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== VERSION && k !== SOUNDS).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
// Önce ağ (güncelleme için), ağ yoksa önbellek
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  // çalgı kayıtları: önce önbellek
  if (new URL(e.request.url).pathname.includes('/sounds/')) {
    e.respondWith(caches.open(SOUNDS).then(c => c.match(e.request).then(hit => hit || fetch(e.request).then(res => {
      if (res.ok) c.put(e.request, res.clone());
      return res;
    }))));
    return;
  }
  // Tarayıcının HTTP önbelleğini atla (GitHub Pages 10 dk önbellekler): sunucuya sorup doğrula
  // Sayfanın kendisi de doğrulanır: eski sayfa + yeni kod karışmasın
  const req = e.request.mode === 'navigate' ? new Request(e.request.url, { cache: 'no-cache', credentials: 'same-origin' }) : new Request(e.request, { cache: 'no-cache' });
  e.respondWith(
    fetch(req).then(res => {
      const copy = res.clone();
      caches.open(VERSION).then(c => c.put(e.request, copy));
      return res;
    }).catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || caches.match('./index.html')))
  );
});
