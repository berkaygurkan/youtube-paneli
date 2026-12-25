# YouTube paneli: ajan talimatı

Bu depo, kullanıcının YouTube videolarını izlediği yerel bir paneldir. Yalnız Python 3.9+ standart kütüphanesi kullanılır; paket kurma.

Komutlar macOS ve Linux'ta `python3`, Windows'ta `py -3` ile çalışır.

## Kullanıcı "kur" derse
1. `python3 --version` ile 3.9 veya üstü olduğunu doğrula.
2. Kanalları öğren. Kullanıcının proje klasöründe senaryo ve video dosyalarına bak, dosya adlarındaki numarayı bul. Klasörü bilmiyorsan sor; bütün diski tarama.
3. Her kanal için kanal ekle:
   ```
   python3 panel.py kanal <kimlik> --ad "Kanal adı" --youtube @kullaniciadi --senaryo "<yol>/{no}-*.md" --video "<yol>/bolum-{no}/**/*.mp4"
   ```
   - `{no}` numaranın yeridir, `*` herhangi bir ad, `**` alt klasörler. `--senaryo`, `--video` ve `--haric` birden çok kez yazılabilir.
   - Yolları tırnak içinde ver; kabuk yıldızları açmasın.
   - `--tablo`: No, Konu, Durum sütunlu Markdown tablosu. `--takvim`: Tarih ve No sütunlu Markdown tablosu. İkisi de isteğe bağlı.
   - Komut her yolun kaç dosya bulduğunu yazar. 0 çıkarsa kalıbı düzelt.
   - Aynı kimlikle yeniden çalıştırmak yalnız verdiğin alanları değiştirir.
4. `python3 panel.py liste` ile numara ve başlıkların doğru eşleştiğini kontrol et. Dosyası olmayan ya da numarası uymayan video için `durum <kanal> <kisa-ad> <aşama> --baslik "..."` ile kayıt aç.
5. Emin olmadığın aşamaları kullanıcıya sor.
6. Beceriyi kur: `python3 panel.py beceri-kur`. Kullanıcının `~/.claude/skills/youtube-paneli` klasörüne yazar; başka ajan için `--hedef <beceri klasörü>`. Böylece ajan başka projelerde de paneli güncelleyebilir. Depo sonradan taşınırsa komutu yeniden çalıştır.
7. Paneli arka planda aç: `python3 panel.py`. Adres `http://127.0.0.1:4870`.

## Kullanıcı istatistikleri bağlamak isterse
README'deki "YouTube istatistikleri" adımlarını izlet. Google hesabına giriş, izin ve koşul adımlarını kullanıcı kendisi yapar. İstemci dosyasını ve `~/.config/youtube-paneli/` içindeki jetonları açma, yazdırma, kopyalama, depoya koyma.

## Günlük kullanım
Komutlar ve güncelleme kuralları `beceri/SKILL.md` dosyasında. Oradaki kurallar burada da geçerli.

## Kodu değiştirirken
- `panel.py` sunucu ve komutlar, `youtube_api.py` YouTube izni ve istatistikler (yalnız okuma yetkisi; genişletme), `arayuz/` arayüz, `varsayilan-ayar.json` ilk ayarlar.
- Kullanıcının kendi ayarı ve durumları `kisisel/` içindedir ve `.gitignore` kapsamındadır. Asla commit etme; örnek, test ve ekran görüntüsünde gerçek veriyi kullanma.
- Sunucu yalnız `127.0.0.1` üzerinde dinler; bunu açma.
- Test: `python3 -m unittest test_panel`

## Güncelleme
`git pull --ff-only`, sonra açık paneli kapatıp yeniden aç. `kisisel/` yerinde kalır.
