// Play uygulaması (Capacitor) dosya köprüsü: kaydetme yeri, base64, paylaşma, web'de devre dışı.
import * as Y from '../js/yerel.js';

let pass = 0, fail = 0;
const check = (n, g, w) => { if (JSON.stringify(g) === JSON.stringify(w)) pass++; else { fail++; console.log(`✗ ${n}\n   beklenen: ${JSON.stringify(w)}\n   gelen:    ${JSON.stringify(g)}`); } };

check('web sürümünde yerel değil', Y.isNative(), false);
check('dosya adı temizlenir', Y.cleanName('Uşşak: Şarkı/1?.pdf'), 'Uşşak_ Şarkı_1_.pdf');
check('boş ad', Y.cleanName(''), 'nota');
check('base64 Uint8Array', await Y.toBase64(new Uint8Array([77, 84, 104, 100])), 'TVRoZA==');
check('base64 Blob', await Y.toBase64(new Blob(['%PDF'])), 'JVBERg==');
{
  const big = new Uint8Array(100000).map((_, i) => i & 255);
  check('büyük veri bozulmaz', Buffer.from(await Y.toBase64(big), 'base64').equals(Buffer.from(big)), true);
}

const calls = [];
const mock = (fail = {}) => {
  calls.length = 0;
  globalThis.Capacitor = {
    isNativePlatform: () => true,
    nativePromise: async (p, m, o) => {
      calls.push([p, m, o]);
      if (fail[p + '.' + (o && o.directory || m)]) throw new Error(fail[p + '.' + (o && o.directory || m)]);
      if (m === 'writeFile') return { uri: `file:///${o.directory}/${o.path}` };
      return {};
    },
  };
};
mock();
check('uygulamada yerel', Y.isNative(), true);
{
  const r = await Y.saveAndShare('Hicaz.ntd', '{"a":1}');
  check('Belgelere yazılır', r, { uri: 'file:///DOCUMENTS/Nota Defteri/Hicaz.ntd', where: 'docs', shared: true });
  check('metin utf8', [calls[0][2].encoding, calls[0][2].data, calls[0][2].recursive], ['utf8', '{"a":1}', true]);
  check('paylaşma menüsü dosyayla açılır', [calls[1][0], calls[1][1], calls[1][2].files], ['Share', 'share', ['file:///DOCUMENTS/Nota Defteri/Hicaz.ntd']]);
  check('kayıt bilgisi', Y.savedText('Hicaz.ntd', r.where), 'Hicaz.ntd kaydedildi: Belgeler › Nota Defteri');
}
{
  calls.length = 0;
  await Y.saveAndShare('a.pdf', new Uint8Array([1, 2, 3]));
  check('ikili veri base64, encoding yok', [calls[0][2].data, 'encoding' in calls[0][2]], ['AQID', false]);
}
mock({ 'Filesystem.DOCUMENTS': 'izin yok' });
{
  const r = await Y.saveAndShare('b.mid', new Uint8Array([0]));
  check('Belgeler olmazsa geçici klasör', [r.where, r.uri], ['cache', 'file:///CACHE/paylas/b.mid']);
}
mock({ 'Share.share': 'Share canceled' });
{
  const r = await Y.saveAndShare('c.ntd', 'x');
  check('paylaşma kapatılırsa hata yok, dosya kayıtlı', [r.where, r.shared], ['docs', false]);
}
mock({ 'Share.share': 'başka hata' });
{
  let err = null;
  try { await Y.saveAndShare('d.ntd', 'x'); } catch (e) { err = e.message; }
  check('gerçek paylaşma hatası bildirilir', err, 'başka hata');
}
delete globalThis.Capacitor;

console.log(`yerel: ${pass} geçti, ${fail} kaldı`);
if (fail) process.exit(1);
