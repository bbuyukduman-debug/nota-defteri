// Büyük örnek deposu (IndexedDB): yazım kütüphanesi örnekleri yüzlerce olabilir, localStorage'a sığmaz.
// IndexedDB yoksa localStorage'a düşer.
const DB = 'nd-db', ST = 'samples', LS = 'nd.libsamples';
let dbp = null;
function db() {
  if (!('indexedDB' in globalThis)) return Promise.resolve(null);
  if (!dbp) dbp = new Promise(res => {
    try {
      const r = indexedDB.open(DB, 1);
      r.onupgradeneeded = () => { const s = r.result.createObjectStore(ST, { keyPath: 'k', autoIncrement: true }); s.createIndex('label', 'label'); };
      r.onsuccess = () => res(r.result);
      r.onerror = () => res(null);
    } catch { res(null); }
  });
  return dbp;
}
const lsGet = () => { try { return JSON.parse(localStorage.getItem(LS) || '[]'); } catch { return []; } };
const lsSet = v => { try { localStorage.setItem(LS, JSON.stringify(v)); return true; } catch { return false; } };
const req = r => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });

export async function addSample(s) {
  const d = await db();
  if (!d) { const a = lsGet(); a.push(s); return lsSet(a); }
  try { await req(d.transaction(ST, 'readwrite').objectStore(ST).add(s)); return true; } catch { return false; }
}
export async function allSamples() {
  const d = await db();
  if (!d) return lsGet();
  try { return await req(d.transaction(ST).objectStore(ST).getAll()); } catch { return []; }
}
/** etiket → { n, ok } */
export async function sampleCounts() {
  const out = {};
  for (const s of await allSamples()) { if (s.kind === 'libfail') continue; const c = out[s.label] ||= { n: 0, ok: 0 }; c.n++; if (s.ok) c.ok++; }
  return out;
}
export async function removeLast() {
  const d = await db();
  // silinmiş yanlış denemeler (libfail) değil, son kaydedilen örnek
  if (!d) { const a = lsGet(); let i = a.length - 1; while (i >= 0 && a[i].kind === 'libfail') i--; const x = i >= 0 ? a.splice(i, 1)[0] : null; lsSet(a); return x; }
  const all = (await allSamples()).filter(s => s.kind !== 'libfail');
  const last = all[all.length - 1];
  if (!last) return null;
  try { await req(d.transaction(ST, 'readwrite').objectStore(ST).delete(last.k)); } catch { /* */ }
  return last;
}
export async function clearSamples() {
  const d = await db();
  if (!d) return lsSet([]);
  try { await req(d.transaction(ST, 'readwrite').objectStore(ST).clear()); return true; } catch { return false; }
}
