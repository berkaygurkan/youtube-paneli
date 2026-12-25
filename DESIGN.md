# DESIGN.md: YouTube paneli

Arayüz bu dosyadaki değerleri kullanır; değişiklik önce burada yapılır.

## 1. Atmosfer
- Üç kelime: nötr, net, işe dönük.
- Dünya: kurgu odası. Zemin nötr gridir, çünkü renk bakılan odada duvar görüntünün rengini bozmaz. Renk video karelerinden gelir.
- İmza anı: Genel bakışta sıradaki yayının kırpılmamış büyük karesi, İzlenme'de film şeridinin altındaki izleyici eğrisi. Gerisi sessizdir.
- Tarz: ızgara (Swiss). Alanları kutu değil çizgi ve boşluk ayırır.

## 2. Ziyaretçi ve görev
- Birkaç kanalı olan üretici, çoğunlukla bilgisayarda.
- Sorular, sırasıyla: sırada ne var, benden ne bekleniyor, hangi video nerede.
- Birincil eylem: videoyu açıp aşamasını ilerletmek.

## 3. Boşluk
- Ölçek: 4 8 12 16 24 32 48 64. Kenar: masaüstü 24, mobil 16. Bölümler arası 48, mobilde 32.
- Kap en çok 1440. Sütunlar 24 aralıkla.
- 900 pikselin altında süreç tablosu yan döner (aşamalar satır olur), hafta alt alta dizilir. Pano ve aylık takvim bilerek kendi içinde yana kayar.

## 4. Tipografi
- Sistem yazı tipi: panel çevrimdışı çalışır, font indirmez; Mac ve Windows'ta yerli görünür.
- Boyutlar: 13, 15, 18, 22, 32. Ağırlıklar: 400, 600, 700. Rakamlar eşit genişlikte.

## 5. Renk rolleri
| Rol | Açık | Koyu | Kullanım |
|---|---|---|---|
| zemin | #e9ebeb | #17191a | sayfa |
| yuzey | #f8f9f9 | #212425 | çekmece, pencere, alanlar |
| yazi | #1a1d1e | #eceeee | metin, seçili durum |
| soluk | #555c5f | #a4abae | ikincil metin |
| cizgi | #c6cbcd | #393e40 | ayırıcılar |
| vurgu | #c4201d | #ff6b61 | yalnız yayın lambası: sıradaki yayın, gecikme |
- Kanal rengi yalnız küçük karede ve süreç çubuğunda, aşama rengi yalnız aşama noktasında görünür. İkisini de kullanıcı seçer.

## 6. Biçim
- Köşe 4. Çizgi 1. Gölge yalnız üste binen katmanlarda.
- Küçük kareler 1:1 ve üstten kırpılır, altyazı kesilmez; yatay ve dikey video aynı dizide tanınır. Büyük kare kırpılmaz.

## 7. Bileşenler
- Düğme 36 yüksek, 900 altında 44. Bağlantı görünümlü düğmenin altı çizilidir.
- Kart içinde kart yok. Sol kenarda renkli şerit yok.

## 8. İzlenme ve Üretim
- İki ayrı soru, iki ayrı ekran. İzlenme: video nasıl gitti. Üretim: film nasıl çizildi.
- İzlenme sırası: rakamlar, izleyici eğrisi, videolar, yayın saatleri, kanallar. Üretim sırası: rakamlar, makineler, 14 günün doluluğu, kanallar, video video döküm.
- Eğri film şeridiyle aynı genişliktedir; karenin altındaki nokta o anın değeridir. Kare, yayımlanan sürümden gelir: uzunluğu YouTube'dakiyle tutmayan dosya kullanılmaz.
- Eğri yazı rengindedir, vurgu rengi kullanılmaz. Okunan değer başlığın altında yazıyla durur; fareyle ve ok tuşlarıyla gezilir.
- Videolar aynı yaşta karşılaştırılır: ilk 24 saat ve ilk 7 gün. İki yandaki kayıt uzaksa değer yazılmaz.
- Çubuklar tek gridir; kanal ve aşama rengi büyüklük için kullanılmaz. Doluluk üç gri tonla gösterilir: koyudan açığa hazır, filmi var, filmi yok (koyu temada açıktan koyuya).
- Bilinmeyen değer çizgi ile gösterilir, tahmin edilmez. Toplamın kaç kayda dayandığı yanında yazar.
- Uzun tablolar dar ekranda kendi içinde yana kayar.

## 9. Hareket
- Yalnız bildirim solar (150 ms). Azaltılmış harekette o da yok.

## 10. İçerik
- Kısa ve somut Türkçe. Boş sayı sıfır yerine soluk nokta ile gösterilir; ekran okuyucu sayıyı duyar.
