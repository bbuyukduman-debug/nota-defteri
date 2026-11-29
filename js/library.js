// Defter: cihazda saklanan eserler (internetsiz). Her eser ayrı anahtarda; dizin 'nd.library'.

const LIB = 'nd.library', CUR = 'nd.current';
const docKey = id => 'nd.doc.' + id;
const undoKey = id => 'nd.undo.' + id;
const redoKey = id => 'nd.redo.' + id;

function get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } }
/** true: kaydedildi; false: depolama dolu ya da kapalı */
function set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } }
function del(k) { try { localStorage.removeItem(k); } catch { /* yok say */ } }

export function newId() { return 'd' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }

/** Dizini yükle; ilk açılışta eski tek notayı (nd.doc) deftere taşı */
export function loadLibrary() {
  let lib = get(LIB, null);
  if (!lib) {
    lib = [];
    const old = get('nd.doc', null);
    if (old) {
      const id = newId();
      set(docKey(id), old);
      set(undoKey(id), get('nd.undo', []));
      set(redoKey(id), get('nd.redo', []));
      lib.push({ id, title: old.title || 'Adsız', updated: Date.now() });
      set(CUR, id);
      del('nd.doc'); del('nd.undo'); del('nd.redo');
    }
    set(LIB, lib);
  }
  return lib;
}
export function saveLibrary(lib) { return set(LIB, lib); }
export function currentId() { return get(CUR, null); }
export function setCurrentId(id) { set(CUR, id); }

export function loadDoc(id) { return get(docKey(id), null); }
export function loadUndo(id) { return { undo: get(undoKey(id), []), redo: get(redoKey(id), []) }; }

/** Eseri ve geri alma geçmişini kaydet; dizindeki adı/tarihi güncelle */
export function saveDoc(lib, id, doc, undo, redo) {
  let ok = set(docKey(id), doc);
  if (ok) {
    // geçmiş sığmazsa kısalt: önce eser kaydı önemli
    if (!set(undoKey(id), undo)) set(undoKey(id), undo.slice(-10));
    set(redoKey(id), redo);
  }
  const e = lib.find(x => x.id === id);
  if (e) { e.title = doc.title || 'Adsız'; e.updated = Date.now(); }
  else lib.unshift({ id, title: doc.title || 'Adsız', updated: Date.now() });
  saveLibrary(lib);
  return ok;
}

export function deleteDoc(lib, id) {
  del(docKey(id)); del(undoKey(id)); del(redoKey(id));
  const i = lib.findIndex(x => x.id === id);
  if (i >= 0) lib.splice(i, 1);
  saveLibrary(lib);
}
