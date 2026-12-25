---
name: youtube-paneli
description: Kullanıcının YouTube videolarının aşamasını, hedef tarihini, notunu ve bağlantısını yerel YouTube panelinden okur ve günceller; panele kanal ekler, paneli açar. "Paneli aç", "panelde ne var", "hangi video hangi aşamada", "hangileri yüklendi", "bunu hazır yap", "panele ekle" isteklerinde ve bir videonun senaryosu, filmi ya da yüklemesi bittiğinde kullan. Video üretmek veya YouTube'a yüklemek için kullanma.
---

# YouTube paneli

Panel: `{PANEL}`

Komut kalıbı: `{KOMUT} <komut>`

| İş | Komut |
|---|---|
| Durumları oku | `liste --json` ya da `liste <kanal>` |
| Aşama değiştir | `durum <kanal> <no> <aşama>` |
| Not, bağlantı, tarih | aynı komuta `--not "..."`, `--youtube "..."`, `--tarih "2026-12-27 22:00"` |
| Hangi makinede çizildi | `render <kanal> <no> --makine "Colab T4" --is 1080p --kare 672 --sure "2sa 5dk" --kredi 2.8` |
| Kanal ekle ya da değiştir | `kanal <kimlik> --ad ... --senaryo ... --video ...` |
| Paneli aç | komutsuz çalıştır; açık kalır, arka planda başlat |

Aşama kimliklerini `liste --json` çıktısındaki `asamalar` verir; kullanıcı onları değiştirmiş olabilir.

## Kurallar
- Bir iş gerçekten bitince güncelle: metin onaylandı, film çıktı, kullanıcı izledi, video yüklendi. Tahminle ilerletme.
- Kullanıcının vereceği onayı onun yerine verme. Film bittiyse aşama `inceleme` olur, `hazir` değil.
- Bir çizim (render) bitince `render` ile makineyi, ölçtüğün süreyi ve kareyi yaz. Bilmediğin alanı boş bırak, tahmin etme. Aynı `--makine` ve `--is` yeniden yazılırsa kayıt güncellenir, `--sil` siler.
- `durum` komutu önceki notun yerine geçer. Notu korumak istiyorsan `--not` yazma.
- `kisisel/` klasöründeki dosyaları elle düzenleme, bir depoya ekleme, başka yere gönderme.
- Panel senaryo ve video dosyalarına yazmaz; sen de panel için onları taşıma veya yeniden adlandırma.
