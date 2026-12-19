// Play uygulaması (Capacitor, Android) için dosya kaydetme ve paylaşma köprüsü.
// Uygulamanın WebView'unda <a download> ile indirme ve navigator.share çalışmaz: dosya
// Filesystem eklentisiyle Belgeler/Nota Defteri klasörüne (olmazsa uygulamanın geçici
// klasörüne) yazılır, ardından Android'in paylaşma menüsü açılır (Drive, WhatsApp, e-posta, Dosyalar…).
// @capacitor/core paketlenmediği için eklentiler yerel köprünün nativePromise'i ile doğrudan çağrılır.
// Web sürümünde (GitHub Pages) bu dosyadaki hiçbir şey çalışmaz: isNative() false döner.

const cap = () => globalThis.Capacitor;
export function isNative() {
  const c = cap();
  return !!(c && typeof c.isNativePlatform === 'function' && c.isNativePlatform() && typeof c.nativePromise === 'function');
}
const call = (plugin, method, opts) => cap().nativePromise(plugin, method, opts);

export const FOLDER = 'Nota Defteri';

/** Dosya adında Android'in kabul etmediği karakterler alt çizgi olur */
export const cleanName = name => String(name || 'nota').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '_').trim() || 'nota';

/** Blob / ArrayBuffer / Uint8Array → base64 (Filesystem ikili veriyi base64 ister) */
export async function toBase64(data) {
  let bytes;
  if (typeof Blob !== 'undefined' && data instanceof Blob) bytes = new Uint8Array(await data.arrayBuffer());
  else if (data instanceof ArrayBuffer) bytes = new Uint8Array(data);
  else if (ArrayBuffer.isView(data)) bytes = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  else throw new Error('desteklenmeyen veri');
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

const canceled = e => /cancel|iptal/i.test(String(e && (e.message || e.errorMessage || e)));

/**
 * Dosyayı cihaza yazar ve (share açıksa) paylaşma menüsünü açar.
 * data: metin (utf8 yazılır) ya da Blob/ArrayBuffer/Uint8Array.
 * Döner: { uri, where: 'docs' | 'cache', shared }
 */
export async function saveAndShare(name, data, { share = true, title } = {}) {
  name = cleanName(name);
  const text = typeof data === 'string';
  const base = { data: text ? data : await toBase64(data), recursive: true };
  if (text) base.encoding = 'utf8';
  let uri, where = 'docs';
  try {
    uri = (await call('Filesystem', 'writeFile', { ...base, path: `${FOLDER}/${name}`, directory: 'DOCUMENTS' })).uri;
  } catch (e) {
    // eski Android (izin yok) ya da aynı adlı dosya başka kurulumdan kalmış: paylaşmak için geçici klasöre yaz
    where = 'cache';
    uri = (await call('Filesystem', 'writeFile', { ...base, path: `paylas/${name}`, directory: 'CACHE' })).uri;
  }
  let shared = false;
  if (share) {
    try {
      await call('Share', 'share', { title: title || name, files: [uri], dialogTitle: 'Gönder ya da kaydet' });
      shared = true;
    } catch (e) {
      if (!canceled(e)) throw e;
    }
  }
  return { uri, where, shared };
}

/** Kullanıcıya gösterilecek kısa bilgi */
export const savedText = (name, where) => where === 'docs'
  ? `${cleanName(name)} kaydedildi: Belgeler › ${FOLDER}`
  : `${cleanName(name)} paylaşım için hazırlandı`;
