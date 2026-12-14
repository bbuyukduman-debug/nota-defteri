// Nota Defteri — "Kendini tanıt" örneklerini alan Google Apps Script web uygulaması.
// Kurulum (bir kez): script.google.com → Yeni proje → bu dosyanın tamamını yapıştır → Kaydet →
//   Dağıt → Yeni dağıtım → tür: Web uygulaması · Yürüten: Ben · Erişim: Herkes → Dağıt → izinleri onayla →
//   çıkan ".../exec" adresini js/paylasim.js içindeki SHARE_URL'ye yaz.
// Gelen her gönderim, Drive'ınızdaki KLASOR klasörüne (yoksa kendisi açar) ayrı bir JSON dosyası olarak yazılır.
// Gönderenler Drive'ınızı göremez; yalnız bu klasöre dosya bırakabilirler.
// Kodu değiştirirseniz: Dağıt → Dağıtımları yönet → kalem → Sürüm: Yeni sürüm → Dağıt (adres aynı kalır).

var KLASOR = 'Nota Defteri - Kendini tanit verileri';
var EN_BUYUK = 5 * 1024 * 1024; // bir gönderim en çok 5 MB

function doPost(e) {
  try {
    var text = e && e.postData && e.postData.contents;
    if (!text || text.length > EN_BUYUK) return cevap({ ok: false, err: 'boyut' });
    var d = JSON.parse(text);
    if (d.app !== 'Nota Defteri' || d.source !== 'kendini-tanit' || !Array.isArray(d.samples)) return cevap({ ok: false, err: 'bicim' });
    if (!/^T-[A-Z2-9]{6}$/.test(d.code || '') || !/^[a-z0-9-]{4,24}$/.test(d.id || '')) return cevap({ ok: false, err: 'kod' });
    var ad = 'kendini-tanit-' + d.code + '-' + d.id + '.json';
    var klasor = klasorBul();
    // aynı gönderim yeniden gelirse (bağlantı yarıda koptuysa) ikinci kez yazılmaz
    if (!klasor.getFilesByName(ad).hasNext()) {
      d.received = new Date().toISOString();
      klasor.createFile(ad, JSON.stringify(d), 'application/json');
    }
    return cevap({ ok: true });
  } catch (err) {
    return cevap({ ok: false, err: String(err).slice(0, 200) });
  }
}

// tarayıcıda adresi açınca çalıştığını gösterir
function doGet() { return cevap({ ok: true, app: 'Nota Defteri veri alıcı' }); }

function klasorBul() {
  var it = DriveApp.getFoldersByName(KLASOR);
  return it.hasNext() ? it.next() : DriveApp.createFolder(KLASOR);
}

function cevap(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
