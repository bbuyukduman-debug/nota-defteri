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
    // yan tuş bazı tabletlerde 2 yerine 4 (orta) ya da 8/16 olarak da bildirilir: birincil dışındaki her tuş
    if ((e.buttons & 62) || e.button === 5 || e.button === 2 || e.button === 1 || e.button === 3 || e.button === 4) return true;
    if (e.type === 'pointerdown' && now - barrelAt < BARREL_HOVER_MS) return true;
  }
  if (e.pointerType === 'mouse' && (e.button === 2 || e.button === 1 || (e.buttons & 6))) return true;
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

/** iPhone / iPad (iPadOS 13+ masaüstü Safari gibi "MacIntel" der ama dokunmatiktir) */
export function isIOS(nav = typeof navigator !== 'undefined' ? navigator : null) {
  if (!nav) return false;
  return /iPad|iPhone|iPod/.test(nav.userAgent || '') || (nav.platform === 'MacIntel' && nav.maxTouchPoints > 1);
}

/**
 * Avuç içi sayılan temas genişliği (px). Safari (iOS) dokunma genişliğini parmak yarıçapının iki katı olarak verir
 * (WebKit PointerEventIOS: width = 2 * radiusX) ve yarıçap kaba adımlarla gelir: parmak ucu 40–105 px görünür.
 * Android'deki 45 px sınırı iPad'de parmakları avuç sayıp iki parmakla kaydırma / yakınlaştırmayı kapatıyordu
 * (veri toplama, Apple katılımcısı 13.12). iPadOS, kalem kullanılırken avucu zaten kendisi ayıklar.
 * lock: ekran kilitliyken tek temasın yazabileceği en büyük genişlik.
 */
export function palmLimits(ios) { return ios ? { palm: 120, lock: 80 } : { palm: 45, lock: 30 }; }
export function isPalmTouch(e, ios) {
  const lim = palmLimits(ios).palm;
  return e.pointerType === 'touch' && (e.width > lim || e.height > lim);
}

/**
 * Bu kalem olayı "kalem ekranda" sayılıp parmak dokunuşlarını kısa süre durdursun mu (avuç koruması)?
 * iPad'de Apple Pencil havadayken (hover) de pointermove gönderir; kalemi elde tutup parmakla kaydırırken
 * bu olaylar parmakları sürekli durduruyordu. iPad'de yalnız ekrana değen kalem sayılır.
 */
export function penBlocksTouch(e, ios) {
  if (e.pointerType !== 'pen') return false;
  if (!ios) return true;
  return e.type !== 'pointermove' || (e.buttons & 1) === 1 || e.pressure > 0;
}

/**
 * Kalem kalktıktan sonra parmak dokunuşları ne kadar süre (ms) yok sayılsın (avuç koruması)? iPadOS avucu kalem
 * yazarken zaten kendisi ayıklar; 800 ms, yazıp hemen iki parmakla kaydırmak / yakınlaştırmak isteyeni durduruyordu
 * (veri toplama K-RWM8 13.12, iPad: kalem kalktıktan 0,7 sn sonra başlayan iki parmak hareketi yok sayıldı).
 */
export function penTouchBlockMs(ios) { return ios ? 350 : 800; }
