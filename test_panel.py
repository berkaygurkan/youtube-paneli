"""python3 -m unittest test_panel  (ağ gerektirmez)"""
import datetime as dt
import json
import os
import struct
import subprocess
import sys
import tempfile
import threading
import unittest
import urllib.error
import urllib.request
from pathlib import Path

import panel

AKIS = """<feed xmlns="http://www.w3.org/2005/Atom" xmlns:yt="http://www.youtube.com/xml/schemas/2015" xmlns:media="http://search.yahoo.com/mrss/">
<entry><yt:videoId>abcdefghijk</yt:videoId><title>T</title><link href="https://youtu.be/abcdefghijk"/><published>2026-12-25T06:34:25+00:00</published>
<media:group><media:community><media:statistics views="6"/></media:community></media:group></entry></feed>"""


class PanelTesti(unittest.TestCase):
    def setUp(self):
        self.gecici = tempfile.TemporaryDirectory()
        k = self.kok = Path(self.gecici.name).resolve()
        for ad, ic in {"s/001-ilk.md": "# 001 · İlk iş\n\nDurum: taslak", "s/002-iki.md": "# Bölüm 2: İkinci\n![[r.png]]",
                       "s/r.png": "x", "v/bolum-2/a/film.mp4": "0123456789", "v/bolum-3/eski/film.mp4": "x",
                       "durum.md": "| No | Konu | Durum |\n|---|---|---|\n| 001 | Bir | metin onaylı |\n| 004 | Dört | bekliyor |",
                       "takvim.md": "| Zaman (TR) | Bölüm |\n|---|---|\n| 27 Aralık 03.00 | 2, ikinci |"}.items():
            (k / ad).parent.mkdir(parents=True, exist_ok=True)
            (k / ad).write_text(ic, encoding="utf-8")
        panel.KISISEL = k / "kisisel"
        panel.AYAR, panel.DURUM, panel.ONBELLEK = (panel.KISISEL / x for x in ("ayar.json", "durumlar.json", "onbellek"))
        panel.IZLENME, panel.youtube_api.EV = panel.KISISEL / "izlenme.json", k / "google"
        panel.json_yaz(panel.AYAR, {"kanallar": [{"id": "x", "ad": "Kanal", "renk": "#112233", "youtube": "@x", "tablo": str(k / "durum.md"),
                       "takvim": str(k / "takvim.md"), "senaryolar": [f"{k}/s/{{no}}-*.md"], "videolar": [f"{k}/v/bolum-{{no}}/**/*.mp4"], "haric": ["/eski/"]}]})

    def tearDown(self):
        self.gecici.cleanup()

    def ogeler(self):
        return {o["no"]: o for o in panel.veri_topla()["kanallar"]["x"]["ogeler"]}

    def test_birlestirme(self):
        o = self.ogeler()
        self.assertEqual(set(o), {"1", "2", "4"})  # 3 numara atlanan yolda
        self.assertEqual((o["1"]["baslik"], o["1"]["asama"], o["1"]["etiket"]), ("Bir", "onayli", "001"))
        self.assertEqual((o["2"]["baslik"], o["2"]["asama"], o["2"]["tarih"][5:]), ("İkinci", "uretim", "12-27T03:00"))
        self.assertTrue(o["2"]["gorsel"])

    def test_tarih(self):
        b = dt.date(2026, 12, 25)
        self.assertEqual(panel.tarih_coz("Cum 1 Oca", "22:00", b), "2027-01-01T22:00")
        self.assertEqual(panel.tarih_coz("26 Aralık 15.00", "", b), "2026-12-26T15:00")
        self.assertIsNone(panel.tarih_coz("Sonrası", "22:00", b))

    def test_guncelleme_ve_yayin(self):
        panel.oge_guncelle("x", "002", {"asama": "hazir", "youtube": "https://youtube.com/shorts/abcdefghijk", "not": "n"})
        o = self.ogeler()["2"]
        self.assertEqual((o["asama"], o["notu"], len(o["gecmis"])), ("hazir", "n", 1))
        panel.json_yaz(panel.ONBELLEK / "youtube.json", {"x": {"adres": "@x", "videolar": panel.akis_coz(AKIS)}})
        o = self.ogeler()["2"]
        self.assertEqual((o["asama"], o["asamaKaynagi"], o["canli"]["izlenme"]), ("yayinda", "youtube", 6))
        for kotu in ({"asama": "yok"}, {"youtube": "https://ornek.com"}, {"tarih": "yarın"}, {"baska": 1}):
            with self.assertRaises(panel.Hata):
                panel.oge_guncelle("x", "2", kotu)

    def test_istatistik(self):
        def kutu(ad, ic):
            return struct.pack(">I4s", len(ic) + 8, ad) + ic
        iz = kutu(b"tkhd", bytes(76) + struct.pack(">II", 1080 << 16, 1920 << 16)) + kutu(b"mdia", kutu(b"hdlr", bytes(8) + b"vide" + bytes(12))
             + kutu(b"minf", kutu(b"stbl", kutu(b"stsz", struct.pack(">III", 0, 0, 672)))))
        mvhd = kutu(b"mvhd", bytes(12) + struct.pack(">II", 1000, 28000) + bytes(80))
        (self.kok / "v/bolum-2/a/film.mp4").write_bytes(kutu(b"ftyp", b"isom") + kutu(b"moov", mvhd + kutu(b"trak", iz)))
        panel.oge_guncelle("x", "2", {"render": [{"makine": "A", "sure": panel.sure_coz("2sa 5dk"), "kare": "672", "kredi": ""}]})
        o = self.ogeler()["2"]
        self.assertEqual([o["videolar"][0][x] for x in ("sure", "en", "boy", "kare")], [28, 1080, 1920, 672])
        self.assertEqual(o["render"], [{"makine": "A", "sure": 7500, "kare": 672}])
        for kotu in ([{"makine": ""}], [{"makine": "A", "sure": "çok"}]):
            with self.assertRaises(panel.Hata):
                panel.oge_guncelle("x", "2", {"render": kotu})
        self.assertIsNone(panel.izlenme_artisi([[1000, 5]], 2000))
        self.assertEqual(panel.izlenme_artisi([[1000, 5], [90000, 9]], 90000), 4)

    def test_yasinda(self):
        s = 3600
        g = [[20 * s, 10], [28 * s, 18]]
        self.assertEqual(panel.yasinda(g, 0, 24), 14)
        self.assertIsNone(panel.yasinda([[5 * s, 1], [40 * s, 9]], 0, 24))  # kayıtlar arası çok açık
        self.assertIsNone(panel.yasinda(g[:1], 0, 24))
        self.assertEqual(panel.izlenme_artisi([[9 * s, 7]], 10 * s, yayin=1 * s), 7)
        self.assertIsNone(panel.izlenme_artisi([[1 * s, 5], [90 * s, 9]], 90 * s))  # eski kayıt 24 saate yakın değil

    def test_youtube_izni(self):
        api, vid = panel.youtube_api, "abcdefghijk"
        kid = "UC" + "a" * 22
        ayar = panel.ayar_oku()
        ayar["kanallar"][0]["youtube"] = kid
        panel.json_yaz(panel.AYAR, {"kanallar": ayar["kanallar"]})
        panel.oge_guncelle("x", "2", {"youtube": "https://youtu.be/" + vid})
        (self.kok / "istemci.json").write_text('{"installed": {"client_id": "c"}}')
        api.istemci_sec(self.kok / "istemci.json")
        api.gizli_yaz("jeton-x.json", {"yenile": "r"})
        mod = {"izlenme": 40, "analitik": True, "dustu": False}

        def video(no, gizlilik):
            return {"id": no, "snippet": {"title": "T", "publishedAt": "2026-12-20T10:00:00Z"}, "status": {"privacyStatus": gizlilik},
                    "statistics": {"viewCount": "50", "likeCount": "3"}, "contentDetails": {"duration": "PT6M18S"}}

        def sahte(url, govde=None, erisim=None):
            if url == api.JETON:
                if mod["dustu"]:
                    raise api.ApiHatasi("doldu", True)
                return {"access_token": "e"}
            self.assertEqual(erisim, "e")
            if "/channels?" in url:
                return {"items": [{"id": kid, "statistics": {"viewCount": "60", "subscriberCount": "9"}, "contentDetails": {"relatedPlaylists": {"uploads": "U"}}}]}
            if "/playlistItems?" in url:
                return {"items": [{"contentDetails": {"videoId": vid}}, {"contentDetails": {"videoId": "gizlivideo1"}}]}
            if "/videos?" in url:
                return {"items": [video(vid, "public"), video("gizlivideo1", "private")]}
            if not mod["analitik"]:
                raise api.ApiHatasi("kapalı")
            ad = "elapsedVideoTimeRatio" if "elapsed" in url else "insightTrafficSourceType" if "insight" in url else ""
            satir = {"elapsedVideoTimeRatio": [[1.0, 0.4], [0.01, 1.0]], "insightTrafficSourceType": [["SHORTS", 40]], "": [[mod["izlenme"], 60]]}[ad]
            olcut = ["audienceWatchRatio"] if "elapsed" in url else ["views"] if ad else ["views", "averageViewPercentage"]
            return {"columnHeaders": [{"name": x} for x in [ad, *olcut] if x], "rows": satir}
        asil, sayfa = api.istek, panel.sayfadan_oku
        self.addCleanup(lambda: (setattr(api, "istek", asil), setattr(panel, "sayfadan_oku", sayfa)))
        api.istek = sahte
        panel.sayfadan_oku = lambda *a: panel.akis_coz(AKIS)

        def yenile():
            panel.youtube_yenile(panel.ayar_oku())
            k = panel.veri_topla()["kanallar"]["x"]
            return k["youtube"], next(o for o in k["ogeler"] if o["no"] == "2")["canli"], k["eslesmeyen"]
        yt, c, bos = yenile()
        self.assertEqual((yt["bagli"], yt["sayilar"]["abone"], c["izlenme"], c["begeni"], c["yorum"], c["sure"], bos), (True, 9, 50, 3, None, 378, []))
        self.assertEqual((c["analitik"]["egri"], c["analitik"]["kaynak"], c["analitik"]["ortYuzde"]), ([[0.01, 1.0], [1.0, 0.4]], [["SHORTS", 40]], 60))
        onbellek = panel.json_oku(panel.ONBELLEK / "youtube.json", {})
        onbellek["x"]["analitik"][vid]["zaman"] = 0
        panel.json_yaz(panel.ONBELLEK / "youtube.json", onbellek)
        mod["analitik"] = False
        yt, c, _ = yenile()
        self.assertEqual((yt["analitikHata"], c["izlenme"], len(c["analitik"]["egri"])), ("kapalı", 50, 2))
        onbellek["x"]["analitik"][vid]["izlenme"] = 0
        panel.json_yaz(panel.ONBELLEK / "youtube.json", onbellek)
        self.assertIsNone(next(o for o in panel.veri_topla()["kanallar"]["x"]["ogeler"] if o["no"] == "2")["canli"]["analitik"])
        mod["dustu"] = True
        yt, c, _ = yenile()
        self.assertEqual((yt["bagli"], yt["dustu"], c["izlenme"]), (False, True, 6))
        self.assertEqual(set(panel.json_oku(panel.IZLENME, {})), {"api:" + vid, vid, "abone:x"})

    def test_ajan_komutlari(self):
        def calis(*arg):
            c = subprocess.run([sys.executable, str(panel.KOK / "panel.py"), *arg], capture_output=True, encoding="utf-8",
                               env={**os.environ, "PANEL_KISISEL": str(panel.KISISEL)})
            self.assertEqual(c.returncode, 0, c.stderr)
            return c.stdout
        self.assertIn("2 dosya", calis("kanal", "yeni", "--ad", "Yeni", "--senaryo", f"{self.kok}/s/{{no}}-*.md"))
        calis("kanal", "yeni", "--saat", "20:00")
        calis("durum", "yeni", "1", "inceleme", "--not", "ığüş")
        k = json.loads(calis("liste", "yeni", "--json"))["kanallar"]
        self.assertEqual((len(k), k[0]["ad"], k[0]["ogeler"][0]["notu"]), (1, "Yeni", "ığüş"))
        calis("beceri-kur", "--hedef", str(self.kok / "beceriler"))
        metin = (self.kok / "beceriler/youtube-paneli/SKILL.md").read_text(encoding="utf-8")
        self.assertIn(str(panel.KOK), metin)
        self.assertNotIn("{KOMUT}", metin)

    def test_sunucu(self):
        s = panel.Sunucu(("127.0.0.1", 0), panel.Istek)
        threading.Thread(target=s.serve_forever, daemon=True).start()
        self.addCleanup(s.server_close)
        self.addCleanup(s.shutdown)
        a = f"http://127.0.0.1:{s.server_address[1]}"

        def al(yol, **k):
            return urllib.request.urlopen(urllib.request.Request(a + yol, **k))
        v = json.load(al("/api/veri"))
        vid = next(o for o in v["kanallar"]["x"]["ogeler"] if o["no"] == "2")["videolar"][0]["id"]
        r = al("/dosya/" + vid, headers={"Range": "bytes=2-4"})
        self.assertEqual((r.status, r.read(), r.headers["Content-Range"]), (206, b"234", "bytes 2-4/10"))
        for yol, k in (("/api/veri", {"headers": {"Host": "kotu.example"}}), ("/api/oge", {"data": b"{}"}), ("/../panel.py", {}), ("/dosya/" + "0" * 14, {})):
            with self.assertRaises(urllib.error.HTTPError):
                al(yol, **k)


if __name__ == "__main__":
    unittest.main()
