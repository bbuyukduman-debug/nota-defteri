// Sayfa düzeni: yazım bittikten sonra baskı/PDF görünümünde elle düzen kırılmaları.
// Kırılma ölçünün sonundaki çizgiye yazılır (bar.brk): 'line' satır sonu, 'page' sayfa sonu, 'keep' satırda tut
// (bu çizgide satır kırılmaz). Ekrandaki yazım tek kayan portede kalır; kırılmalar yalnız baskıyı, PDF'i ve
// MusicXML'i (<print new-system/new-page>) etkiler. Saf fonksiyonlar: geri alma (undo) çağıranın işidir.
import { isMultiDoc } from './model.js';

/** Eserin ölçülerini kapatan çizgiler, okuma sırasıyla (çok partili eserde en üst portedekiler) */
export function measureBars(doc) {
  const multi = isMultiDoc(doc);
  return doc.symbols.filter(s => s.type === 'bar' && (!multi || s.staff === 0))
    .sort((a, b) => (a.staff || 0) - (b.staff || 0) || a.x - b.x);
}
const barOf = (doc, id) => doc.symbols.find(s => s.id === id && s.type === 'bar');

/** Çizgiye kırılma koy; aynı kırılma zaten varsa kaldırır (kind null: kaldır). Döndürür: yeni değer */
export function setBreak(doc, barId, kind) {
  const b = barOf(doc, barId);
  if (!b) return null;
  if (!kind || b.brk === kind) delete b.brk;
  else b.brk = kind;
  return b.brk || null;
}

/** Ölçüyü alt satıra al: önceki ölçünün çizgisine satır sonu (sayfa sonu varsa kalır) */
export function breakBefore(doc, prevBarId) {
  const b = barOf(doc, prevBarId);
  if (!b) return false;
  if (b.brk !== 'page') b.brk = 'line';
  return true;
}

/** Ölçüyü üst satıra al: önceki ölçüyle aynı satırda tut (sığmazsa yine kırılır) */
export function pullUp(doc, prevBarId) {
  const b = barOf(doc, prevBarId);
  if (!b) return false;
  b.brk = 'keep';
  return true;
}

/** Her satırda n ölçü: satır sonları ve "satırda tut"lar yeniden konur, sayfa sonları kalır */
export function breakEvery(doc, n) {
  const bars = measureBars(doc);
  bars.forEach((b, i) => {
    if (b.brk === 'page') return;
    if ((i + 1) % n === 0 && i < bars.length - 1) b.brk = 'line';
    else delete b.brk;
  });
}

/** Bütün elle kırılmaları kaldır */
export function clearBreaks(doc) {
  for (const s of doc.symbols) if (s.type === 'bar') delete s.brk;
}

/** Eserde elle kırılma var mı */
export const hasBreaks = doc => doc.symbols.some(s => s.type === 'bar' && s.brk);
