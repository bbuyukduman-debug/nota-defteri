// Kalıcı depo: eserler, geri alma geçmişi, tanıma kaydı ve öğretilenler IndexedDB'de tutulur.
// localStorage ~5 MB ile sınırlı; el yazılı birkaç eserle dolup kayıtları sessizce düşürüyordu.
// IndexedDB cihazın diskinden pay alır (yüzlerce MB). Okuma eşzamanlıdır: açılışta bütün değerler belleğe
// (JSON metni olarak) alınır; yazma belleğe hemen, diske arkadan gider (aynı anahtarın son değeri yazılır).
// Diske yazılamazsa onFail ile bildirilir. IndexedDB yoksa localStorage kullanılır.

const DB = 'nd-store', ST = 'kv';
let idb = null;                 // açık veritabanı (yoksa localStorage)
const cache = new Map();        // anahtar → JSON metni
const pending = new Map();      // diske yazılacaklar: anahtar → JSON metni (null: sil)
let flushing = null, flushTimer = 0;
let failHandler = () => {}, okHandler = () => {};

export function onStoreFail(fn) { failHandler = fn; }
export function onStoreOk(fn) { okHandler = fn; }
export const usingIndexedDB = () => !!idb;

function openDb() {
  return new Promise(res => {
    try {
      if (!('indexedDB' in globalThis)) return res(null);
      const r = indexedDB.open(DB, 1);
      r.onupgradeneeded = () => r.result.createObjectStore(ST);
      r.onsuccess = () => res(r.result);
      r.onerror = () => res(null);
      r.onblocked = () => res(null);
    } catch { res(null); }
  });
}
const done = tx => new Promise((res, rej) => { tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error); tx.onabort = () => rej(tx.error || new Error('abort')); });

/** localStorage'daki uygulama anahtarı mı (taşınacak) */
const isOurs = k => k && k.startsWith('nd.');

/**
 * Depoyu aç, bütün değerleri belleğe al; localStorage'daki eski kayıtları IndexedDB'ye taşı
 * (taşındığı doğrulanınca localStorage'dan silinir). Uygulama başlamadan önce beklenmeli.
 */
export async function initStore() {
  idb = await openDb();
  if (!idb) return { migrated: 0, idb: false };
  try {
    const tx = idb.transaction(ST);
    const os = tx.objectStore(ST);
    const keys = await new Promise((res, rej) => { const r = os.getAllKeys(); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
    const vals = await new Promise((res, rej) => { const r = os.getAll(); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
    keys.forEach((k, i) => cache.set(k, vals[i]));
  } catch { idb = null; return { migrated: 0, idb: false }; }
  // localStorage'dan taşı: IndexedDB'de olmayanlar (olanlar zaten taşınmıştır; localStorage'daki eski kopya silinir)
  const move = [];
  try {
    for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (isOurs(k)) move.push(k); }
  } catch { /* localStorage kapalı */ }
  if (!move.length) return { migrated: 0, idb: true };
  const fresh = move.filter(k => !cache.has(k));
  try {
    if (fresh.length) {
      const tx = idb.transaction(ST, 'readwrite');
      const os = tx.objectStore(ST);
      for (const k of fresh) { const v = localStorage.getItem(k); os.put(v, k); }
      await done(tx);
      // doğrula: geri oku
      const rtx = idb.transaction(ST);
      const ros = rtx.objectStore(ST);
      const back = await Promise.all(fresh.map(k => new Promise(res => { const r = ros.get(k); r.onsuccess = () => res(r.result); r.onerror = () => res(undefined); })));
      fresh.forEach((k, i) => { if (back[i] !== localStorage.getItem(k)) throw new Error('doğrulanamadı: ' + k); });
      for (const k of fresh) cache.set(k, localStorage.getItem(k));
    }
    for (const k of move) localStorage.removeItem(k);
  } catch {
    // taşınamadı: localStorage'daki kayıtlar yerinde kalır, okunabilsin diye belleğe de alınır
    for (const k of fresh) if (!cache.has(k)) cache.set(k, localStorage.getItem(k));
  }
  return { migrated: fresh.length, idb: true };
}

/** Tarayıcıdan kalıcı depolama iste (yer darlığında silinmesin). true: kalıcı */
export async function requestPersist() {
  try {
    if (!navigator.storage || !navigator.storage.persist) return false;
    if (await navigator.storage.persisted()) return true;
    return await navigator.storage.persist();
  } catch { return false; }
}

export function kvGet(k, d) {
  if (!idb) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } }
  const v = cache.get(k);
  if (v == null) return d;
  try { return JSON.parse(v); } catch { return d; }
}
/** Yaz (bellek hemen, disk arkadan). localStorage'da true/false; IndexedDB'de sonuç onFail/onOk ile gelir. */
export function kvSet(k, v) {
  const s = JSON.stringify(v);
  if (!idb) { try { localStorage.setItem(k, s); return true; } catch { failHandler([k]); return false; } }
  cache.set(k, s);
  pending.set(k, s);
  schedule();
  return true;
}
export function kvDel(k) {
  if (!idb) { try { localStorage.removeItem(k); } catch { /* */ } return; }
  cache.delete(k);
  pending.set(k, null);
  schedule();
}
export function kvKeys(prefix = '') {
  if (!idb) { const out = []; try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k.startsWith(prefix)) out.push(k); } } catch { /* */ } return out; }
  return [...cache.keys()].filter(k => k.startsWith(prefix));
}

function schedule() {
  if (flushTimer) return;
  flushTimer = setTimeout(() => { flushTimer = 0; flush(); }, 50);
}
/** Bekleyen yazmaları hemen diske gönder (sayfa kapanırken de çağrılır). Bittiğinde çözülür. */
export async function flush() {
  if (!idb) return true;
  if (flushTimer) { clearTimeout(flushTimer); flushTimer = 0; }
  if (flushing) { await flushing; if (!pending.size) return true; }
  if (!pending.size) return true;
  const batch = new Map(pending);
  pending.clear();
  flushing = (async () => {
    try {
      const tx = idb.transaction(ST, 'readwrite');
      const os = tx.objectStore(ST);
      for (const [k, v] of batch) { if (v === null) os.delete(k); else os.put(v, k); }
      await done(tx);
      okHandler([...batch.keys()]);
      return true;
    } catch (e) {
      // yazılamadı: sonraki denemede yeniden gönder (bu arada daha yenisi geldiyse o kalır)
      for (const [k, v] of batch) if (!pending.has(k)) pending.set(k, v);
      failHandler([...batch.keys()], e);
      setTimeout(schedule, 5000);
      return false;
    }
  })();
  const ok = await flushing;
  flushing = null;
  return ok;
}
