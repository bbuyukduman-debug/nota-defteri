// Nota Defteri — "Kendini tanıt" örneklerini alan Google Apps Script web uygulaması.
// Kurulum (bir kez): script.google.com → Yeni proje → bu dosyanın tamamını yapıştır → Kaydet →
//   Dağıt → Yeni dağıtım → tür: Web uygulaması · Yürüten: Ben · Erişim: Herkes → Dağıt → izinleri onayla →
//   çıkan ".../exec" adresini js/paylasim.js içindeki SHARE_URL'ye yaz.
// Gelen her gönderim, Drive'ınızdaki KLASOR klasörüne (yoksa kendisi açar) ayrı bir JSON dosyası olarak yazılır.
// Gönderenler Drive'ınızı göremez; yalnız bu klasöre dosya bırakabilirler.
// Kodu değiştirirseniz: Dağıt → Dağıtımları yönet → kalem → Sürüm: Yeni sürüm → Dağıt (adres aynı kalır).
//
// Kötüye kullanıma karşı sınırlar (adres herkese açık depoda durduğu için):
//  - bir gönderim en çok EN_BUYUK bayt (gerçek gönderimler 170–300 KB),
//  - bir katılımcı kodundan günde en çok KOD_GUNLUK gönderim,
//  - herkesten toplam günde en çok GUNLUK gönderim,
//  - klasöre yazılan toplam boyut TOPLAM_SINIR baytı geçince yeni gönderim alınmaz.
// Sınıra takılan gönderim 'sinir' ya da 'dolu' hatası alır; uygulama bunları sonra yeniden dener.
// Sayaçlar Proje ayarları → Komut dosyası özellikleri'nde durur; sıfırlamak için sayacSifirla() çalıştırın.

var KLASOR = 'Nota Defteri - Kendini tanit verileri';
var EN_BUYUK = 1500 * 1024;            // bir gönderim en çok 1,5 MB
var KOD_GUNLUK = 8;                    // bir koddan günde en çok 8 gönderim
var GUNLUK = 150;                      // herkesten günde en çok 150 gönderim
var TOPLAM_SINIR = 2 * 1024 * 1024 * 1024; // klasörde en çok 2 GB
var EN_COK_ORNEK = 400;                // bir gönderimde en çok bu kadar örnek

function doPost(e) {
  try {
    var text = e && e.postData && e.postData.contents;
    if (!text || text.length > EN_BUYUK) return cevap({ ok: false, err: 'boyut' });
    var d = JSON.parse(text);
    if (!d || d.app !== 'Nota Defteri' || d.source !== 'kendini-tanit' || !Array.isArray(d.samples)) return cevap({ ok: false, err: 'bicim' });
    if (d.samples.length > EN_COK_ORNEK) return cevap({ ok: false, err: 'bicim' });
    if (!/^T-[A-Z2-9]{6}$/.test(d.code || '') || !/^[a-z0-9-]{4,24}$/.test(d.id || '')) return cevap({ ok: false, err: 'kod' });

    // yalnız beklenen alanlar yazılır; başka her şey atılır
    var temiz = {
      app: d.app, kind: 'samples', version: d.version, source: d.source, format: d.format,
      id: d.id, code: d.code, sent: d.sent, complete: !!d.complete,
      device: d.device || null, summary: d.summary || null, profile: d.profile || null,
      samples: d.samples, received: new Date().toISOString(),
    };
    var ad = 'kendini-tanit-' + d.code + '-' + d.id + '.json';

    var kilit = LockService.getScriptLock();
    if (!kilit.tryLock(10000)) return cevap({ ok: false, err: 'sinir' });
    try {
      var klasor = klasorBul();
      // aynı gönderim yeniden gelirse (bağlantı yarıda koptuysa) ikinci kez yazılmaz ve sayaçlara eklenmez
      if (klasor.getFilesByName(ad).hasNext()) return cevap({ ok: true });

      var ozl = PropertiesService.getScriptProperties();
      var gun = Utilities.formatDate(new Date(), 'Etc/UTC', 'yyyyMMdd');
      if (ozl.getProperty('gun') !== gun) { // yeni gün: günlük sayaçları sıfırla (toplam kalır)
        var toplamEski = ozl.getProperty('toplam') || '0';
        ozl.deleteAllProperties();
        ozl.setProperties({ gun: gun, toplam: toplamEski, gunluk: '0' });
      }
      var gunluk = Number(ozl.getProperty('gunluk') || 0);
      var kodSay = Number(ozl.getProperty('k_' + d.code) || 0);
      var toplam = Number(ozl.getProperty('toplam') || 0);
      var json = JSON.stringify(temiz);
      if (toplam + json.length > TOPLAM_SINIR) return cevap({ ok: false, err: 'dolu' });
      if (gunluk >= GUNLUK || kodSay >= KOD_GUNLUK) return cevap({ ok: false, err: 'sinir' });

      klasor.createFile(ad, json, 'application/json');
      var yeni = { gunluk: String(gunluk + 1), toplam: String(toplam + json.length) };
      yeni['k_' + d.code] = String(kodSay + 1);
      ozl.setProperties(yeni);
    } finally {
      kilit.releaseLock();
    }
    return cevap({ ok: true });
  } catch (err) {
    return cevap({ ok: false, err: 'hata' });
  }
}

// tarayıcıda adresi açınca çalıştığını gösterir
function doGet() { return cevap({ ok: true, app: 'Nota Defteri veri alıcı' }); }

// elle çalıştırmak için: bütün sayaçları sıfırlar (toplam dahil)
function sayacSifirla() { PropertiesService.getScriptProperties().deleteAllProperties(); }

function klasorBul() {
  var it = DriveApp.getFoldersByName(KLASOR);
  return it.hasNext() ? it.next() : DriveApp.createFolder(KLASOR);
}

function cevap(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
