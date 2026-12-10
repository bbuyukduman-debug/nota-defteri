// Kalem girişi yardımcıları (saf fonksiyonlar; testlerde de kullanılır).

/** Kalem havadayken görülen yan tuş, bu kadar süre içinde gelen değmede de silgi sayılır */
export const BARREL_HOVER_MS = 400;

/**
 * Bu işaretçi olayı silgi mi? Kalemin silgi ucu (buttons 32 / button 5) ya da yan tuşu
 * (S Pen ve benzerleri: buttons 2 / button 2); farede sağ tuş.
 * barrelAt: kalem havadayken yan tuşun basılı görüldüğü son an (bazı tabletler tuşu yalnız havada bildirir).
 */
export function penButtonErase(e, barrelAt = 0, now = Date.now()) {
  if (e.pointerType === 'pen') {
    if ((e.buttons & 32) || (e.buttons & 2) || e.button === 5 || e.button === 2) return true;
    if (e.type === 'pointerdown' && now - barrelAt < BARREL_HOVER_MS) return true;
  }
  if (e.pointerType === 'mouse' && (e.button === 2 || (e.buttons & 2))) return true;
  return false;
}

/** Bir çizgide son kaç noktanın tutulacağı (Safari'nin yeniden gönderdiği noktaları tanımak için) */
export const SEEN_KEEP = 10;

/**
 * pointermove olayının çizgiye eklenecek yeni noktaları (birleştirilmiş olaylar dahil).
 * iPad Safari, getCoalescedEvents ile önceki olayda gelen noktaları yeniden gönderiyor
 * (veri toplama, 2026-12-10: noktaların %46'sı tekrar, çizgi ileri geri titriyordu).
 * Zamanı daha önce gelenden eski olanlar ve son birkaç noktayla birebir aynı olanlar atlanır.
 * seen: çizgiye özel durum ({ ts, recent }); pointerdown'da seenFrom(e) ile başlatın
 * (Safari değme noktasını da yeniden gönderebilir).
 */
export function freshEvents(e, seen) {
  const list = (e.getCoalescedEvents && e.getCoalescedEvents()) || [];
  const evs = list.length ? list : [e];
  if (!seen.recent) seen.recent = [];
  const out = [];
  let maxTs = seen.ts;
  for (const ce of evs) {
    const ts = ce.timeStamp;
    if (seen.ts != null && ts < seen.ts) continue;
    if (seen.recent.some(([x, y]) => x === ce.clientX && y === ce.clientY)) continue;
    out.push(ce);
    seen.recent.push([ce.clientX, ce.clientY]);
    if (seen.recent.length > SEEN_KEEP) seen.recent.shift();
    if (maxTs == null || ts > maxTs) maxTs = ts;
  }
  seen.ts = maxTs;
  return out;
}

/** Çizginin ilk olayından (pointerdown) freshEvents durumu */
export const seenFrom = e => ({ ts: e.timeStamp, recent: [[e.clientX, e.clientY]] });
