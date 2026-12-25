# YouTube paneli
Kanallarındaki videoların hangi aşamada olduğunu, senaryolarını, video dosyalarını, yayın takvimini ve YouTube'a yüklenenleri tek ekranda gösterir. Kendi bilgisayarında çalışır; hesap, API anahtarı veya kurulum istemez.

## Ajanına kurdur
Claude Code, Codex ya da benzeri bir ajana şunu yapıştır:

> https://github.com/berkaygurkan/youtube-paneli deposunu projelerimin yanına klonla ve içindeki `AGENTS.md` dosyasına göre kur. Kanallarımı ve klasörlerini bana sor, beceriyi de kur ki videoların durumunu sen güncelleyebilesin.

Ajan kanallarını ekler, dosyalarının bulunduğunu kontrol eder ve paneli açar. Beceri kurulunca başka projelerde çalışırken de "bunu panelde hazır yap" diyebilirsin.

## Kendin aç
Tek gereken Python 3.9 veya üstü.

- **Mac:** `panel-ac.command` dosyasına çift tıkla. "Geliştirici doğrulanamadı" derse sağ tıkla, Aç de. Mac klasör izni sorarsa izin ver.
- **Windows:** `panel-ac.bat` dosyasına çift tıkla. Python yoksa [python.org](https://www.python.org/downloads/) üzerinden kur.

Panel tarayıcıda `http://127.0.0.1:4870` adresinde açılır. Açılan siyah pencereyi kapatınca panel de kapanır. `ffmpeg` kuruluysa videolardan kapak karesi de çıkarılır; değilse kareler boş kalır.

## İlk kanalını eklemek
**Ayarlar > Kanal ekle.** Senaryoların ve videoların yolunu bir kez yaz; panel yeni dosyaları kendisi bulur. Numaranın geldiği yere `{no}` yaz:

| Alan | Örnek |
|---|---|
| Senaryo dosyaları | `~/Belgeler/kanalim/senaryolar/{no}-*.md` |
| Video dosyaları | `C:\Videolar\kanalim\bolum-{no}\**\*.mp4` |
| Durum tablosu (isteğe bağlı) | `No`, `Konu`, `Durum` sütunlu bir Markdown tablosu |
| Yayın takvimi (isteğe bağlı) | `Tarih` ve `No` ya da `Bölüm` sütunlu bir Markdown tablosu |

`*` herhangi bir ad, `**` alt klasörler demektir. **Dene** düğmesi yolun ne bulduğunu söyler. Aşamaların adı, rengi ve sırası, tema, açılış ekranı ve görünen bölümler de Ayarlar'dan değişir.

## Aşama nereden geliyor
1. Video YouTube'da herkese açıksa ve bağlantısı girilmişse: **Yayında**.
2. Değilse panelde senin seçtiğin aşama.
3. Seçmediysen durum tablosundaki veya senaryodaki `Durum:` satırı.
4. O da yoksa dosyalar: video varsa Üretimde, senaryo varsa Senaryo taslağı.

Panel senaryolarına ve videolarına yazmaz. Panelde yaptığın değişiklik notlarındaki tabloya da geçmez.

Kanal bağlı değilse YouTube bilgisi herkese açık sayfalardan okunur. Gizli, liste dışı ve planlı videolar bu yüzden görünmez; onları elle "YouTube'da planlı" yap. YouTube sayfa düzenini değiştirirse bu bölüm bozulabilir, panelin kalanı çalışır.

## YouTube istatistikleri
**İzlenme** ekranı bağlantısız da çalışır ve herkese açık izlenmeleri gösterir. Kanalını bağlarsan abone, beğeni, yorum, izlenme süresi, trafik kaynağı ve film karelerinin altında izleyici eğrisi de gelir. Panel yalnız okuma izni ister; kanalında hiçbir şeyi değiştiremez.

Bir kez yapılır:
1. [Google Cloud](https://console.cloud.google.com) içinde bir proje aç. **YouTube Data API v3** ve **YouTube Analytics API**'yi etkinleştir.
2. Google Auth Platform'da uygulamayı External olarak kur, kendi hesabını Test users'a ekle.
3. Clients bölümünde **Desktop app** türünde istemci oluştur, JSON dosyasını indirip panel klasörünün dışında bir yere koy.
4. Her kanal için `python3 panel.py bagla <kanal> --istemci <dosyanın yolu>` çalıştır; açılan sayfada o kanalı seç ve iki izin kutusunu da işaretle. Yol bir kez yazılır; sonraki kanalları İzlenme ekranındaki **Bağla** düğmesiyle de bağlayabilirsin.

İstemci dosyasını ve `~/.config/youtube-paneli` klasörünü kimseyle paylaşma. Uygulama Google'da "Testing" durumundayken izin 7 günde bir düşer; panel haber verir, **Yeniden bağla** yeter. İzin düşükken izlenmeler herkese açık sayfadan okunur.

YouTube eğriyi ve trafik kaynağını gecikmeli verir, izlenmesi az videolarda boş bırakır. İlk 24 saat ve ilk 7 gün değerleri panelin kendi saatlik kaydından gelir; panel uzun süre kapalıysa ölçülemez. Kapağa tıklama oranı bu API'lerde yok, YouTube Studio'dan bakılır.

## Üretim istatistikleri
Süre, çözünürlük ve kare sayısı MP4/MOV dosyalarının kendisinden okunur.

Hangi makinede çizildiğini panel bilemez. Videoyu açıp **Üretim** bölümünden yaz ya da ajanın `render` komutuyla eklesin. Süre ve kredi isteğe bağlıdır, boş kalan değer tahmin edilmez.

## Komutlar
```
python3 panel.py liste [kanal] [--json]
python3 panel.py durum <kanal> <no> <aşama> --not "..." --youtube "..." --tarih "2026-12-27 22:00"
python3 panel.py render <kanal> <no> --makine "..." --is 1080p --kare 672 --sure "22dk" --kredi 2.8
python3 panel.py kanal <kimlik> --ad "..." --youtube @ad --senaryo "..." --video "..."
python3 panel.py bagla <kanal> [--istemci <dosya>]
python3 panel.py beceri-kur
```
Windows'ta `python3` yerine `py -3`. Ayrıntı: [AGENTS.md](AGENTS.md).

## Kişisel veri
Ayarların ve durumların `kisisel/` klasöründe durur ve `.gitignore` ile depoya girmez. Depoyu güncellemek onları silmez; yedeğini kendin al.

Test: `python3 -m unittest test_panel`

## Mac uygulaması

`sh mac/kur.sh` paneli kendi penceresi ve simgesi olan bir uygulama olarak `~/Applications` içine kurar. Xcode komut satırı araçları gerekir (`xcode-select --install`). Panel klasörünü taşırsan komutu yeniden çalıştır.

Lisans: [MIT](LICENSE)
