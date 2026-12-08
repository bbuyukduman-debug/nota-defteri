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
