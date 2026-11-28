# Nota Defteri

Android tablette kalemle porteye yazılan notaları temiz nota yazısına çeviren ve çalan, **internetsiz** çalışan bir web uygulaması (PWA).

## Neler var (v0.1 — batı notası)

- Kalemle yazma; parmakla kaydırma, avuç içi dokunuşlarını yok sayma
- Tanınan semboller: birlik, ikilik, dörtlük, sekizlik, onaltılık, otuzikilik (bayrak ya da kirişle), noktalı notalar, akorlar, ♯ ♭ ♮, birlik/ikilik/dörtlük/sekizlik/onaltılık sus, tek ve çift ölçü çizgisi, ek çizgiler
- Perde, nota başının porte üzerindeki yerinden okunur; donanım ve ölçü içi arıza kuralları uygulanır
- Karalayarak silme, silgi modu, S Pen silgi düğmesi
- **Seç** modu: süre, nokta, arıza, perde (▲▼), sus↔nota, sil, buradan çal
- **Öğret** modu: kendi el yazınızdan örnek vererek arıza ve sus tanımayı iyileştirme
- Çalma (vurgulu takip), tempo, sol/fa anahtarı (anahtara dokunarak), 15 donanım, ölçü seçimi
- Otomatik kayıt; JSON kaydet/aç; **MusicXML** dışa aktarma (MuseScore'da açılır)

## Dosyalar

| Dosya | Görevi |
|---|---|
| `js/recognizer.js` | Çizgileri parçalara ayırıp nota/sap/bayrak/kiriş/nokta tanır |
| `js/pdollar.js`, `js/templates.js` | Arıza ve sus için $P şekil tanıyıcı ve hazır şablonlar |
| `js/render.js` | Basılı nota görünümü (SVG) |
| `js/model.js` | Perde hesabı, donanım, çalma sırası |
| `js/audio.js` | Web Audio ile ses |
| `js/musicxml.js` | MusicXML çıktısı |
| `js/app.js` | Kalem girişi, arayüz, düzenleme |
| `sw.js`, `manifest.webmanifest` | Çevrimdışı çalışma ve ana ekrana ekleme |

## Bilgisayarda denemek

```powershell
python -m http.server 8765
```

Sonra tarayıcıda `http://localhost:8765` açın (fareyle yazılabilir; sağ tık = silgi).

Tanıyıcı testleri: `node tests/recognizer.test.js`

## Tablete kurmak

Çevrimdışı önbellek (service worker) yalnızca **HTTPS** ya da **localhost** üzerinden çalışır. Seçenekler:

1. **GitHub Pages** (önerilen): klasörü bir GitHub deposuna koyup Pages'i açın. Tablette Chrome ile adresi açın → menü → *Ana ekrana ekle*. İlk açılıştan sonra internet gerekmez.
2. **USB ile**: tablette USB hata ayıklamayı açın, bilgisayarda `adb reverse tcp:8765 tcp:8765` çalıştırın, sunucuyu başlatın, tablette `http://localhost:8765` açıp ana ekrana ekleyin.
3. **Aynı Wi-Fi** (yalnız deneme için): `python -m http.server 8765 --bind 0.0.0.0` ve tablette `http://<bilgisayar-IP>:8765`. Bu yolla çevrimdışı kurulum olmaz.
