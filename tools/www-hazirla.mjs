// Capacitor için web dosyalarını www/ klasörüne kopyalar (www/ commit edilmez).
// Web sürümü (GitHub Pages) depo kökünden yayınlanmaya devam eder; bu yalnız uygulama paketi içindir.
import { cpSync, rmSync, mkdirSync } from 'node:fs';
const kok = new URL('..', import.meta.url);
const hedef = new URL('../www/', import.meta.url);
rmSync(hedef, { recursive: true, force: true });
mkdirSync(hedef);
for (const ad of ['index.html', 'manifest.webmanifest', 'sw.js', 'css', 'js', 'icons', 'sounds']) {
  cpSync(new URL(ad, kok), new URL(ad, hedef), { recursive: true });
}
console.log('www/ hazır');
