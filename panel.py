#!/usr/bin/env python3
"""YouTube paneli: videoların durumunu, senaryolarını ve yüklemelerini gösterir.

Yalnız Python'un kendi kütüphanesini kullanır (3.9+). Senaryo ve video
klasörlerini sadece okur; kendi yazdığı her şey kisisel/ klasöründedir.

  python3 panel.py                         paneli açar
  python3 panel.py liste [kanal]           durumları terminalde listeler
  python3 panel.py kanal <kimlik> --ad ..  kanal ekler
  python3 panel.py bagla <kanal>           YouTube istatistikleri için yalnız okuma izni alır
  python3 panel.py beceri-kur              ajan becerisini kurar
  python3 panel.py render <kanal> <no> --makine ..   hangi makinede çizildiğini yazar
  python3 panel.py durum <kanal> <no> <aşama> [--not ..] [--youtube ..] [--tarih "2026-12-27 22:00"]
"""
import argparse
import datetime as dt
import fnmatch
import hashlib
import json
import mimetypes
import os
import re
import shutil
import struct
import subprocess
import sys
import threading
import time
import unicodedata
import urllib.parse
import urllib.request
import webbrowser
import xml.etree.ElementTree as ET
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import youtube_api

KOK = Path(__file__).resolve().parent
ARAYUZ = KOK / "arayuz"
KISISEL = Path(os.environ.get("PANEL_KISISEL") or KOK / "kisisel")
AYAR = KISISEL / "ayar.json"
DURUM = KISISEL / "durumlar.json"
ONBELLEK = KISISEL / "onbellek"
IZLENME = KISISEL / "izlenme.json"
VARSAYILAN = KOK / "varsayilan-ayar.json"

KILIT = threading.RLock()
BAGLANTI = {}  # kanal -> süren ya da başarısız olan bağlama: {"bekliyor", "hata"}
DOSYALAR = {}  # kimlik -> yol; sunucu yalnız taramada bulunan dosyaları verir
KARE_SIRASI = threading.Semaphore(2)
ATLA = {"node_modules", "__pycache__", "$RECYCLE.BIN"}
VIDEO_UZANTI = {".mp4", ".mov", ".webm", ".m4v", ".mkv"}
GORSEL_UZANTI = {".png", ".jpg", ".jpeg", ".webp", ".gif"}


class Hata(Exception):
    """Kullanıcıya olduğu gibi gösterilecek hata."""


# ---------- dosya okuma ve yazma ----------

def json_oku(yol, yoksa):
    try:
        return json.loads(Path(yol).read_text(encoding="utf-8-sig"))
    except FileNotFoundError:
        return yoksa
    except json.JSONDecodeError as e:
        raise Hata(f"{Path(yol).name} okunamadı: {e.lineno}. satırda yazım hatası var.")


def json_yaz(yol, veri):
    yol = Path(yol)
    yol.parent.mkdir(parents=True, exist_ok=True)
    gecici = yol.with_name(f"{yol.name}.{os.getpid()}.tmp")
    gecici.write_text(json.dumps(veri, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    os.replace(gecici, yol)


def ayar_oku():
    varsayilan = json_oku(VARSAYILAN, {})
    ayar = json_oku(AYAR, {})
    sonuc = {**varsayilan, **ayar}
    sonuc["gorunum"] = {**varsayilan["gorunum"], **ayar.get("gorunum", {})}
    return sonuc


def ayar_denetle(a):
    if not isinstance(a, dict):
        raise Hata("Ayarlar okunamadı.")
    for alan, ad in (("asamalar", "aşama"), ("kanallar", "kanal")):
        liste = a.get(alan)
        if not isinstance(liste, list):
            raise Hata(f"Ayarlarda {ad} listesi yok.")
        kimlikler = [x.get("id") for x in liste if isinstance(x, dict)]
        if len(kimlikler) != len(liste) or not all(kimlikler) or len(set(kimlikler)) != len(liste):
            raise Hata(f"Her {ad} için ayrı bir kimlik gerekli.")
        if not all(str(x.get("ad", "")).strip() for x in liste):
            raise Hata(f"Adı boş bir {ad} var.")
        if not all(re.fullmatch(r"#[0-9a-fA-F]{6}", x.get("renk", "")) for x in liste):
            raise Hata(f"Rengi geçersiz bir {ad} var.")
    if not a["asamalar"]:
        raise Hata("En az bir aşama kalmalı.")
    return a


def damga(yol):
    return hashlib.sha1(str(yol).encode("utf-8", "surrogatepass")).hexdigest()[:14]


def dosya_kaydi(yol):
    yol = Path(yol)
    st = yol.stat()
    kimlik = damga(yol)
    DOSYALAR[kimlik] = yol
    return {"id": kimlik, "ad": yol.name, "yol": str(yol), "boyut": st.st_size, "zaman": int(st.st_mtime)}


# ---------- video bilgisi ----------

BILGI = {}  # (yol, boyut, zaman) -> süre, en, boy, kare


def mp4_oku(yol):
    """MP4/MOV başlığından süre, boyut ve kare sayısını okur; ek program gerekmez."""
    b = {}
    with open(yol, "rb") as f:
        def gez(bas, son, iz):
            while bas + 8 <= son:
                f.seek(bas)
                n, tur = struct.unpack(">I4s", f.read(8))
                ic = bas + 8
                if n == 1:
                    n, ic = struct.unpack(">Q", f.read(8))[0], bas + 16
                n = n or son - bas
                if n < ic - bas:
                    return
                if tur in (b"moov", b"trak", b"mdia", b"minf", b"stbl"):
                    gez(ic, min(bas + n, son), {} if tur == b"trak" else iz)
                elif tur == b"mvhd":
                    v = f.read(32)
                    olcek, sure = struct.unpack(">IQ", v[20:32]) if v[0] else struct.unpack(">II", v[12:20])
                    b["sure"] = round(sure / olcek, 2) if olcek else 0
                elif tur == b"tkhd":
                    f.seek(bas + n - 8)
                    iz["en"], iz["boy"] = (x >> 16 for x in struct.unpack(">II", f.read(8)))
                elif tur == b"hdlr":
                    iz["video"] = f.read(12)[8:12] == b"vide"
                elif tur == b"stsz" and iz.get("video") and "kare" not in b:
                    b.update(en=iz.get("en", 0), boy=iz.get("boy", 0), kare=struct.unpack(">I", f.read(12)[8:12])[0])
                bas += n
        gez(0, os.fstat(f.fileno()).st_size, {})
    return b


def video_bilgisi(yol):
    yol = Path(yol)
    st = yol.stat()
    anahtar = (str(yol), st.st_size, st.st_mtime)
    if anahtar not in BILGI:
        try:
            BILGI[anahtar] = mp4_oku(yol) if yol.suffix.lower() in (".mp4", ".m4v", ".mov") else {}
        except (OSError, struct.error):
            BILGI[anahtar] = {}
    return BILGI[anahtar]


def video_kaydi(yol):
    return {**dosya_kaydi(yol), **video_bilgisi(yol)}


# ---------- {no} kalıpları ----------

def parca_regex(parca):
    cikti = ""
    for p in re.split(r"(\{no\}|\*|\?)", parca):
        cikti += {"{no}": r"(\d+)", "*": ".*", "?": "."}.get(p, re.escape(unicodedata.normalize("NFC", p)))
    return re.compile(cikti, re.I)


def kalip_ara(kalip, haric=()):
    """'~/x/bolum-{no}/**/*.mp4' kalıbına uyan (no, yol) çiftlerini verir."""
    kalip = os.path.expanduser(kalip.strip())
    yol = Path(kalip)
    if not kalip or not yol.is_absolute():
        return []
    parcalar = yol.parts
    sabit = 1
    while sabit < len(parcalar) and not re.search(r"[*?]|\{no\}", parcalar[sabit]):
        sabit += 1
    taban = Path(*parcalar[:sabit])
    if sabit == len(parcalar):
        return [(None, taban)] if taban.is_file() else []
    bulunan = {}

    def gez(klasor, i, no):
        parca = parcalar[i]
        son = i == len(parcalar) - 1
        try:
            girdiler = sorted(os.scandir(klasor), key=lambda g: g.name)
        except OSError:
            return
        if parca == "**":
            if not son:
                gez(klasor, i + 1, no)
            for g in girdiler:
                if g.is_dir(follow_symlinks=False) and g.name not in ATLA and not g.name.startswith("."):
                    gez(g.path, i, no)
            return
        rx = parca_regex(parca)
        for g in girdiler:
            if g.name.startswith(".") or g.name in ATLA:
                continue
            m = rx.fullmatch(unicodedata.normalize("NFC", g.name))
            if not m:
                continue
            yeni = no
            if m.groups():
                sayilar = {int(x) for x in m.groups()} | ({no} if no is not None else set())
                if len(sayilar) != 1:
                    continue
                yeni = sayilar.pop()
            if son and g.is_file():
                tam = Path(g.path).as_posix()
                if not any(fnmatch.fnmatch(tam, f"*{h.strip()}*") for h in haric if h.strip()):
                    bulunan[g.path] = yeni
            elif not son and g.is_dir():
                gez(g.path, i + 1, yeni)

    gez(taban, sabit, None)
    return [(no, Path(p)) for p, no in bulunan.items()]


# ---------- Markdown'dan bilgi ----------

AYLAR = {a: i for i, adlar in enumerate(
    ("oca jan", "şub feb", "mar", "nis apr", "may", "haz jun", "tem jul", "ağu aug", "eyl sep", "eki oct",
     "kas nov", "ara dec"), 1) for a in adlar.split()}


def kucult(s):
    return s.replace("İ", "i").replace("I", "ı").lower()


def tarih_coz(metin, saat="", bugun=None):
    """'Paz 27 Ara', '26 Aralık 15.00', '2026-12-27 22:00' -> ISO; yıl yoksa bugüne en yakını."""
    bugun = bugun or dt.date.today()
    gun = None
    m = re.search(r"(\d{4})-(\d{2})-(\d{2})", metin)
    try:
        if m:
            gun = dt.date(*map(int, m.groups()))
        else:
            m = re.search(r"(\d{1,2})\s+([a-zçğışöü]{3})[a-zçğışöü]*\.?(?:\s+(\d{4}))?", kucult(metin))
            if m and m[2] in AYLAR:
                yillar = [int(m[3])] if m[3] else [bugun.year - 1, bugun.year, bugun.year + 1]
                gun = min((dt.date(y, AYLAR[m[2]], int(m[1])) for y in yillar), key=lambda d: abs(d - bugun))
    except ValueError:
        return None
    if not gun:
        return None
    kalan = metin[:m.start()] + " " + metin[m.end():]
    s = re.search(r"\b([01]?\d|2[0-3])[.:]([0-5]\d)\b", kalan) or re.fullmatch(r"(\d{1,2})[.:](\d{2})", saat or "")
    return f"{gun}T{int(s[1]):02d}:{s[2]}" if s else str(gun)


def tablolar(metin):
    """Her Markdown tablosunu sözlük satırlarına çevirir."""
    sonuc, baslik, onceki = [], None, None
    for satir in metin.splitlines():
        s = satir.strip()
        if not s.startswith("|"):
            baslik = onceki = None
            continue
        h = [x.strip().replace("\\|", "|") for x in re.split(r"(?<!\\)\|", s.strip("|") if not s.endswith("||") else s[1:-1])]
        if baslik is None:
            if onceki and all(re.fullmatch(r":?-+:?", x) for x in h if x) and any(h):
                baslik = onceki
                sonuc.append([])
            onceki = h
        else:
            sonuc[-1].append(dict(zip(baslik, h)))
    return sonuc


def sutun(satir, *adlar):
    for ad, deger in satir.items():
        ilk = re.match(r"[^\W\d_]+|#", kucult(ad).strip("* "))
        if ilk and ilk[0] in adlar:
            return deger
    return ""


def bas_sayi(metin):
    m = re.match(r"\D{0,3}(\d+)", metin or "")
    return int(m[1]) if m else None


def oku(yol):
    try:
        return Path(os.path.expanduser(str(yol))).read_text(encoding="utf-8-sig", errors="replace")
    except OSError:
        return None


def senaryo_bilgisi(yol):
    metin = oku(yol) or ""
    b = re.search(r"^#\s+(.+)$", metin, re.M)
    baslik = b[1].strip() if b else Path(yol).stem
    kisa = re.sub(r"^(?:bölüm|bolum|episode|video)?\s*\d+\s*[·:.\-–—]\s*", "", baslik, flags=re.I).strip()
    d = re.search(r"^\**(?:Durum|Status)\**\s*:\s*(.+)$", metin, re.M | re.I)
    gorsel = re.search(r"!\[\[([^\]|]+)", metin) or re.search(r"!\[[^\]]*\]\(([^)\s]+)\)", metin)
    return {"baslik": kisa or baslik, "durum": d[1].strip() if d else "", "gorsel": gorsel[1] if gorsel else ""}


def gorsel_bul(senaryo, ad):
    """Obsidian gömülü görselini notun yanında, üst klasörde ve kardeş klasörlerde arar."""
    ad = Path(urllib.parse.unquote(ad).replace("\\", "/")).name
    if Path(ad).suffix.lower() not in GORSEL_UZANTI:
        return None
    ust = Path(senaryo).parent
    adaylar = [ust, ust.parent]
    for k in (ust, ust.parent):
        try:
            adaylar += [p for p in k.iterdir() if p.is_dir() and not p.name.startswith(".")]
        except OSError:
            pass
    return next((k / ad for k in adaylar if (k / ad).is_file()), None)


# ---------- YouTube'un herkese açık akışı ----------

def indir(url):
    istek = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0", "Accept-Language": "en"})
    with urllib.request.urlopen(istek, timeout=15) as y:
        return y.read().decode("utf-8", "replace")


def video_kimligi(url):
    m = re.search(r"(?:youtu\.be/|/shorts/|/live/|/video/|[?&]v=)([\w-]{11})(?![\w-])", url or "")
    return m[1] if m else (url if re.fullmatch(r"[\w-]{11}", url or "") else "")


def akis_coz(xml):
    ns = {"a": "http://www.w3.org/2005/Atom", "yt": "http://www.youtube.com/xml/schemas/2015",
          "m": "http://search.yahoo.com/mrss/"}
    liste = []
    for e in ET.fromstring(xml).findall("a:entry", ns):
        ist = e.find(".//m:statistics", ns)
        link = e.find("a:link", ns)
        liste.append({"id": e.findtext("yt:videoId", "", ns), "baslik": e.findtext("a:title", "", ns),
                      "url": link.get("href") if link is not None else "",
                      "zaman": e.findtext("a:published", "", ns),
                      "izlenme": int(ist.get("views", 0)) if ist is not None else None})
    return liste


def video_sayfasi(vid, kanal_id):
    """Akışta olmayan tek videoyu kendi sayfasından okur; başka kanalınki ya da liste dışıysa None."""
    s = indir("https://www.youtube.com/watch?v=" + vid)
    d = s.find('"videoDetails":{"videoId":"' + vid)
    if d < 0 or kanal_id not in s[d:d + 20000] or '"isUnlisted":true' in s:
        return None
    baslik = re.search(r'"title":("(?:[^"\\]|\\.)*")', s[d:])
    izlenme = re.search(r'"viewCount":"(\d+)"', s[d:])
    zaman = re.search(r'"publishDate":"([^"]+)"', s)
    sure = re.search(r'"lengthSeconds":"(\d+)"', s[d:])
    if not baslik or not zaman:
        return None
    return {"id": vid, "baslik": json.loads(baslik[1]), "url": "https://youtu.be/" + vid,
            "zaman": zaman[1], "izlenme": int(izlenme[1]) if izlenme else None,
            "sure": int(sure[1]) if sure else None}


def akisi_tamamla(videolar, kanal_id, bagli):
    """YouTube'un akışı yeni kanallarda geriden gelebiliyor; eksikleri kanal sayfasından ekler."""
    adaylar = list(bagli)
    for sekme in ("videos", "shorts"):
        try:
            adaylar += re.findall(r'"videoId":"([\w-]{11})"', indir(f"https://www.youtube.com/channel/{kanal_id}/{sekme}"))
        except OSError:
            pass
    var = {v["id"] for v in videolar}
    for vid in [x for x in dict.fromkeys(adaylar) if x not in var][:12]:
        try:
            v = video_sayfasi(vid, kanal_id)
        except (OSError, ValueError):
            v = None
        if v:
            videolar.append(v)
    return sorted(videolar, key=lambda v: v["zaman"], reverse=True)


def kanal_kimligi(adres, bilinen=None):
    m = re.search(r"UC[\w-]{22}", adres)
    if m or bilinen:
        return m[0] if m else bilinen
    h = re.search(r"@[\w.\-]+", adres)
    if not h:
        raise Hata("Kanal adresi @kullaniciadi veya UC ile başlayan kimlik olmalı.")
    m = re.search(r'"externalId":"(UC[\w-]{22})"', indir("https://www.youtube.com/" + h[0]))
    if not m:
        raise Hata(f"{h[0]} kanalı bulunamadı.")
    return m[1]


def sayfadan_oku(kid, eski, elle):
    """İzin verilmemiş kanal: herkese açık akış ve sayfalar."""
    videolar = akis_coz(indir("https://www.youtube.com/feeds/videos.xml?channel_id=" + kid))
    bagli = [video_kimligi(o.get("youtube")) for o in elle.values() if o.get("youtube")]
    videolar = akisi_tamamla(videolar, kid, bagli)
    sureler = {v["id"]: v.get("sure") for v in eski.get("videolar", [])}
    for v in [v for v in videolar if not v.get("sure")][:12]:  # akış süreyi vermiyor
        try:
            v["sure"] = sureler.get(v["id"]) or (video_sayfasi(v["id"], kid) or {}).get("sure")
        except (OSError, ValueError):
            pass
    return videolar


def analitik_yenile(erisim, videolar, eski, sinir=20):
    """Eğri ve izlenme süresini altı saatte bir yeniler. YouTube bunları birkaç gün geriden verir."""
    sonuc = {v["id"]: eski[v["id"]] for v in videolar if v["id"] in eski}
    sira = sorted((v for v in videolar if time.time() - sonuc.get(v["id"], {}).get("zaman", 0) > 21000),
                  key=lambda v: sonuc.get(v["id"], {}).get("zaman", 0))
    try:
        for v in sira[:sinir]:
            sonuc[v["id"]] = youtube_api.analitik_oku(erisim, v)
    except youtube_api.ApiHatasi as e:
        return sonuc, str(e)
    return sonuc, ""


def youtube_yenile(ayar):
    onceki = json_oku(ONBELLEK / "youtube.json", {})
    elle = json_oku(DURUM, {})
    sonuc = {}
    for k in ayar["kanallar"]:
        adres = (k.get("youtube") or "").strip()
        if not adres:
            continue
        eski = onceki.get(k["id"], {})
        if eski.get("adres") != adres:
            eski = {}
        try:
            kid = kanal_kimligi(adres, eski.get("kanalId"))
            yeni = {"adres": adres, "kanalId": kid, "kaynak": "sayfa", "zaman": int(time.time()), "hata": "", "dustu": False}
            if youtube_api.bagli(k["id"]):
                try:
                    erisim = youtube_api.oturum(k["id"])
                    yeni["sayilar"], yeni["videolar"] = youtube_api.kanal_oku(erisim)
                    yeni["analitik"], yeni["analitikHata"] = analitik_yenile(erisim, yeni["videolar"], eski.get("analitik", {}))
                    yeni["kaynak"] = "api"
                except youtube_api.ApiHatasi as e:
                    if not e.dustu:
                        raise
                    yeni.update(dustu=True, analitik=eski.get("analitik", {}))
            if yeni["kaynak"] == "sayfa":
                yeni["videolar"] = sayfadan_oku(kid, eski, elle.get(k["id"], {}))
            sonuc[k["id"]] = yeni
        except Exception as e:  # ağ yoksa son bilinen liste kalır
            mesaj = str(e) if isinstance(e, (Hata, youtube_api.ApiHatasi)) else "YouTube'a ulaşılamadı; son bilinen liste gösteriliyor."
            sonuc[k["id"]] = {"adres": adres, "videolar": [], "zaman": 0, **eski, "hata": mesaj}
    with KILIT:
        json_yaz(ONBELLEK / "youtube.json", sonuc)
        izlenme_kaydet(sonuc)
    return sonuc


def baglamayi_baslat(kanal):
    """Panel düğmesi: izin sayfasını açar, sonucu arka planda bekler."""
    k = next((x for x in ayar_oku()["kanallar"] if x["id"] == kanal), None)
    if not k or not k.get("youtube"):
        raise Hata("Önce Ayarlar'da kanalın YouTube adresini yaz.")
    if any(b.get("bekliyor") for b in BAGLANTI.values()):
        raise Hata("Bir izin sayfası zaten açık; önce onu bitir.")
    if not youtube_api.istemci_var():
        raise Hata("Google istemci dosyası gerekli; README'deki YouTube istatistikleri bölümüne bak.")
    BAGLANTI[kanal] = {"bekliyor": True}

    def is_():
        try:
            kanal_bagla(k)
            BAGLANTI.pop(kanal, None)
        except Exception as e:
            BAGLANTI[kanal] = {"hata": str(e) if isinstance(e, (Hata, youtube_api.ApiHatasi)) else "Bağlanamadı, yeniden dene."}
    threading.Thread(target=is_, daemon=True).start()


def kanal_bagla(k):
    bilinen = json_oku(ONBELLEK / "youtube.json", {}).get(k["id"], {})
    kid = kanal_kimligi(k["youtube"], bilinen.get("kanalId") if bilinen.get("adres") == k["youtube"].strip() else None)
    youtube_api.bagla(k["id"], k["ad"], kid)
    youtube_yenile(ayar_oku())


# API ile sayfa aynı anda farklı sayı verebiliyor; iki kaynağın geçmişi karışmaz.
def gecmis_adi(vid, kaynak):
    return "api:" + vid if kaynak == "api" else vid


def izlenme_kaydet(sonuc, simdi=None):
    """İzlenmeyi saatte en çok bir kez not eder; YouTube saatlik geçmiş vermiyor."""
    simdi = int(simdi or time.time())
    gecmis = json_oku(IZLENME, {})

    def ekle(ad, *degerler):
        g = gecmis.setdefault(ad, [])
        if None not in degerler and (not g or simdi - g[-1][0] >= 3000):
            g.append([simdi, *degerler])
    for kid, k in sonuc.items():
        if k["hata"]:
            continue
        for v in k["videolar"]:
            if v.get("izlenme") is not None:
                ekle(gecmis_adi(v["id"], k.get("kaynak")), v["izlenme"])
        if k.get("sayilar"):
            ekle("abone:" + kid, k["sayilar"]["abone"])
    json_yaz(IZLENME, gecmis)


def izlenme_artisi(gecmis, simdi=None, yayin=None):
    """Son 24 saatteki artış; o zamana yakın kayıt yoksa None."""
    simdi = simdi or time.time()
    if not gecmis:
        return None
    if yayin and simdi - yayin < 86400:
        return gecmis[-1][1]
    eski = [n for t, n in gecmis if simdi - 129600 <= t <= simdi - 86400]
    return gecmis[-1][1] - eski[-1] if eski else None


def yasinda(gecmis, yayin, saat):
    """Yayından `saat` sonra kaç izlenme vardı; iki yandaki kayıtlar fazla uzaksa None."""
    hedef = yayin + saat * 3600
    once = [[yayin, 0]] + [x for x in gecmis if yayin < x[0] <= hedef]
    sonra = [x for x in gecmis if x[0] > hedef]
    if not sonra or sonra[0][0] - once[-1][0] > saat * 1800:
        return None
    (t0, n0), (t1, n1) = once[-1], sonra[0]
    return round(n0 + (n1 - n0) * (hedef - t0) / (t1 - t0))


def zaman_coz(s):
    try:
        z = dt.datetime.fromisoformat(s.replace("Z", "+00:00"))
        return z.timestamp()
    except ValueError:
        return None


def yayin_kaydi(v, yt, izlenme):
    g, z = izlenme.get(gecmis_adi(v["id"], yt.get("kaynak")), []), zaman_coz(v["zaman"])
    if v.get("izlenme") is not None and yt.get("zaman", 0) > (g[-1][0] if g else 0):
        g = g + [[yt["zaman"], v["izlenme"]]]  # kayıt saatte bir, son okuma daha yeni olabilir
    a = yt.get("analitik", {}).get(v["id"]) or {}
    return {**v, "artis": izlenme_artisi(g, yayin=z), "ilk24": z and yasinda(g, z, 24), "ilk7": z and yasinda(g, z, 168),
            "analitik": a if a.get("izlenme") else None}  # işlenmemiş videoda YouTube boş ya da sıfır verir


def youtube_kapagi(vid):
    """Yayındaki videonun kapağını bir kez indirir; yalnız kendi kanalındaki videolar için."""
    if vid not in {v["id"] for k in json_oku(ONBELLEK / "youtube.json", {}).values() for v in k["videolar"]}:
        return None
    hedef = ONBELLEK / "kareler" / f"yt-{vid}.jpg"
    if not hedef.exists():
        try:
            with urllib.request.urlopen(f"https://i.ytimg.com/vi/{vid}/mqdefault.jpg", timeout=15) as y:
                veri = y.read(2_000_000)
        except OSError:
            return None
        hedef.parent.mkdir(parents=True, exist_ok=True)
        hedef.write_bytes(veri)
    return hedef


# ---------- tarama ve birleştirme ----------

def asama_tahmin(metin, kurallar):
    for kalip, asama in kurallar:
        if re.search(kucult(kalip), kucult(metin)):
            return asama
    return None


def kanal_tara(k, ayar, elle, yt, izlenme=None):
    asamalar = [a["id"] for a in ayar["asamalar"]]
    ogeler, uyarilar = {}, []
    genislik = 1

    def oge(no):
        return ogeler.setdefault(str(no), {"no": str(no), "baslik": "", "durumMetni": "", "tarih": None,
                                           "senaryolar": [], "videolar": [], "gorsel": None})

    if k.get("tablo"):
        metin = oku(k["tablo"])
        if metin is None:
            uyarilar.append("Durum tablosu dosyası bulunamadı.")
        for satir in (s for t in tablolar(metin or "") for s in t):
            ham = sutun(satir, "no", "#", "bölüm", "video")
            no = bas_sayi(ham)
            if no is None:
                continue
            genislik = max(genislik, len(re.search(r"\d+", ham)[0]))
            o = oge(no)
            o["baslik"] = sutun(satir, "konu", "başlık", "ad", "title") or o["baslik"]
            o["durumMetni"] = sutun(satir, "durum", "aşama", "status")

    haric = k.get("haric") or []
    for kalip in k.get("senaryolar") or []:
        for no, yol in kalip_ara(kalip, haric):
            if no is None:
                continue
            o, b = oge(no), senaryo_bilgisi(yol)
            o["senaryolar"].append(dosya_kaydi(yol))
            o["baslik"] = o["baslik"] or b["baslik"]
            o["durumMetni"] = o["durumMetni"] or b["durum"]
            if b["gorsel"] and not o["gorsel"]:
                g = gorsel_bul(yol, b["gorsel"])
                o["gorsel"] = dosya_kaydi(g)["id"] if g else None
    for kalip in k.get("videolar") or []:
        for no, yol in kalip_ara(kalip, haric):
            if no is not None and yol.suffix.lower() in VIDEO_UZANTI:
                oge(no)["videolar"].append(video_kaydi(yol))

    if k.get("takvim"):
        metin = oku(k["takvim"])
        if metin is None:
            uyarilar.append("Takvim dosyası bulunamadı.")
        for satir in (s for t in tablolar(metin or "") for s in t):
            no = bas_sayi(sutun(satir, "no", "#", "bölüm", "video"))
            tarih = tarih_coz(sutun(satir, "tarih", "zaman", "yayın", "date"), k.get("saat", ""))
            if no is not None and tarih:
                o = oge(no)
                o["tarih"] = o["tarih"] or tarih
                o["baslik"] = o["baslik"] or re.sub(r"^\d+\W*", "", sutun(satir, "konu", "bölüm", "video"))

    yayin = {v["id"]: yayin_kaydi(v, yt, izlenme or {}) for v in yt.get("videolar", [])}
    eslesen = set()
    for no in elle:
        oge(no)
    for no, o in ogeler.items():
        e = elle.get(no, {})
        for kalip in e.get("videolar") or []:
            for _, yol in kalip_ara(kalip):
                if yol.suffix.lower() in VIDEO_UZANTI:
                    o["videolar"].append(video_kaydi(yol))
        o["videolar"] = sorted({v["id"]: v for v in o["videolar"]}.values(), key=lambda v: -v["zaman"])
        if no.isdigit():
            o["etiket"] = no.zfill(genislik)
        else:
            o["etiket"] = ""
        otomatik = asama_tahmin(o["durumMetni"], ayar.get("durumKurallari", [])) if o["durumMetni"] else None
        if otomatik not in asamalar:
            otomatik = "uretim" if o["videolar"] else "senaryo" if o["senaryolar"] else "fikir"
        vid = video_kimligi(e.get("youtube"))
        canli = yayin.get(vid)
        if canli:
            eslesen.add(vid)
        asama = e.get("asama")
        o["asamaKaynagi"] = "elle" if asama in asamalar else "notlar" if o["durumMetni"] else "dosyalar"
        asama = asama if asama in asamalar else otomatik
        if canli and "yayinda" in asamalar:
            asama, o["asamaKaynagi"] = "yayinda", "youtube"
        o.update(kanal=k["id"], asama=asama if asama in asamalar else asamalar[0],
                 otomatikAsama=otomatik if otomatik in asamalar else asamalar[0],
                 baslik=e.get("baslik") or o["baslik"] or f"Video {no}", tarihElle=bool(e.get("tarih")),
                 tarih=e.get("tarih") or o["tarih"], youtube=e.get("youtube", ""), notu=e.get("not", ""),
                 gecmis=e.get("gecmis", []), render=e.get("render", []), canli=canli)
    bos = [v for v in yt.get("videolar", []) if v["id"] not in eslesen]
    return {"ogeler": list(ogeler.values()), "uyarilar": uyarilar, "eslesmeyen": bos,
            "youtube": {"zaman": yt.get("zaman", 0), "hata": yt.get("hata", ""), "sayi": len(yayin), "kaynak": yt.get("kaynak", ""),
                        "bagli": youtube_api.bagli(k["id"]) and not yt.get("dustu"), "dustu": bool(yt.get("dustu")),
                        "analitikHata": yt.get("analitikHata", ""), "baglanti": BAGLANTI.get(k["id"], {}), "sayilar": yt.get("sayilar"),
                        "aboneArtis": izlenme_artisi((izlenme or {}).get("abone:" + k["id"], []))}}


def veri_topla():
    with KILIT:
        ayar, elle = ayar_oku(), json_oku(DURUM, {})
        try:
            yt = json_oku(ONBELLEK / "youtube.json", {})
        except Hata:
            yt = {}
        kanallar, izlenme = {}, json_oku(IZLENME, {})
        for k in ayar["kanallar"]:
            akis = yt.get(k["id"], {})
            if akis.get("adres") != (k.get("youtube") or "").strip():
                akis = {}
            kanallar[k["id"]] = kanal_tara(k, ayar, elle.get(k["id"], {}), akis, izlenme)
    return {"ayar": ayar, "kanallar": kanallar, "sistem": sys.platform, "kare": bool(shutil.which("ffmpeg")),
            "istemci": youtube_api.istemci_var()}


ALANLAR = {"asama", "baslik", "tarih", "youtube", "not", "videolar", "render"}


def render_denetle(liste):
    """[{makine, is, sure (saniye), kare, kredi, not}]; bilinmeyen değer yazılmaz."""
    temiz = []
    for r in liste:
        if set(r) - {"makine", "is", "sure", "kare", "kredi", "not"} or not str(r.get("makine") or "").strip():
            raise Hata("Çizim kaydında makine adı gerekli.")
        t = {x: str(r[x]).strip() for x in ("makine", "is", "not") if str(r.get(x) or "").strip()}
        for x in ("sure", "kare", "kredi"):
            if r.get(x) not in (None, ""):
                try:
                    n = float(r[x])
                except (TypeError, ValueError):
                    n = -1
                if not 0 < n < 1e10:
                    raise Hata("Süre, kare ve kredi sıfırdan büyük sayı olmalı.")
                t[x] = round(n, 2) if x == "kredi" else round(n)
        temiz.append(t)
    return temiz


def sure_coz(metin):
    """'1362', '22.7dk', '2sa 5dk' -> saniye"""
    m = metin.lower().replace(",", ".").replace(" ", "")
    if re.fullmatch(r"[\d.]+", m):
        return float(m)
    p = re.findall(r"([\d.]+)(sa|dk|sn)", m)
    if not p or "".join(a + b for a, b in p) != m:
        raise Hata("Süre '1362', '22.7dk' ya da '2sa 5dk' biçiminde olmalı.")
    return sum(float(a) * {"sa": 3600, "dk": 60, "sn": 1}[b] for a, b in p)


def oge_guncelle(kanal, no, alanlar):
    with KILIT:
        ayar = ayar_oku()
        if kanal not in {k["id"] for k in ayar["kanallar"]}:
            raise Hata("Bu kanal ayarlarda yok.")
        no = str(no).strip()
        if not re.fullmatch(r"[\w-]{1,60}", no):
            raise Hata("Video numarası harf, rakam ve tire içerebilir.")
        no = str(int(no)) if re.fullmatch(r"[0-9]+", no) else no
        if set(alanlar) - ALANLAR:
            raise Hata("Bilinmeyen alan.")
        if alanlar.get("asama") and alanlar["asama"] not in {a["id"] for a in ayar["asamalar"]}:
            raise Hata("Bu aşama ayarlarda yok.")
        if alanlar.get("youtube") and not video_kimligi(alanlar["youtube"]):
            raise Hata("YouTube bağlantısı tanınmadı. Video adresini olduğu gibi yapıştır.")
        if alanlar.get("tarih"):
            try:
                dt.datetime.fromisoformat(alanlar["tarih"])
            except ValueError:
                raise Hata("Tarih 2026-12-27 veya 2026-12-27 22:00 biçiminde olmalı.")
            alanlar["tarih"] = alanlar["tarih"].replace(" ", "T")
        if "render" in alanlar:
            alanlar["render"] = render_denetle(alanlar["render"] or [])
        hepsi = json_oku(DURUM, {})
        o = hepsi.setdefault(kanal, {}).setdefault(no, {})
        if "asama" in alanlar and alanlar["asama"] != o.get("asama"):
            o.setdefault("gecmis", []).append({"zaman": dt.datetime.now().isoformat(timespec="minutes"),
                                               "asama": alanlar["asama"] or "otomatik"})
        for ad, deger in alanlar.items():
            if deger:
                o[ad] = deger
            else:
                o.pop(ad, None)
        if not o:
            del hepsi[kanal][no]
        json_yaz(DURUM, hepsi)


# ---------- işletim sistemi ----------

def klasorde_goster(yol):
    if sys.platform == "darwin":
        subprocess.Popen(["open", "-R", str(yol)])
    elif os.name == "nt":
        subprocess.Popen(f'explorer /select,"{yol}"')
    else:
        subprocess.Popen(["xdg-open", str(Path(yol).parent)])


def kare_uret(yol, an=None):
    """Videodan küçük kapak karesi ya da `an` saniyesindeki kareyi çıkarır; ffmpeg yoksa None."""
    ffmpeg = shutil.which("ffmpeg")
    if not ffmpeg:
        return None
    hedef = ONBELLEK / "kareler" / f"{damga(yol)}-{int(yol.stat().st_mtime)}-{'b' if an is None else f'{an:.1f}'}.jpg"
    if hedef.exists():
        return hedef
    hedef.parent.mkdir(parents=True, exist_ok=True)
    with KARE_SIRASI:
        for sn in ("6", "0") if an is None else (f"{an:.1f}",):
            try:
                subprocess.run([ffmpeg, "-v", "error", "-y", "-ss", sn, "-i", str(yol), "-frames:v", "1",
                                "-vf", "scale=720:-2" if an is None else "scale=360:-2", str(hedef)], timeout=40, stdin=subprocess.DEVNULL)
            except subprocess.TimeoutExpired:
                return None
            if hedef.exists():
                return hedef
    return None


# ---------- sunucu ----------

class Istek(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, *a):
        pass

    def guvenli(self):
        # Başka bir sitenin tarayıcı üzerinden bu sunucuya ulaşmasını engeller.
        port = self.server.server_address[1]
        return self.headers.get("Host") in (f"127.0.0.1:{port}", f"localhost:{port}")

    def json(self, veri, kod=200):
        self.gonder(json.dumps(veri, ensure_ascii=False).encode("utf-8"), "application/json; charset=utf-8", kod)

    def gonder(self, govde, tur, kod=200, onbellek="no-store"):
        self.send_response(kod)
        self.send_header("Content-Type", tur)
        self.send_header("Content-Length", str(len(govde)))
        self.send_header("Cache-Control", onbellek)
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        self.wfile.write(govde)

    def do_GET(self):
        if not self.guvenli():
            return self.json({"hata": "Geçersiz adres."}, 403)
        u = urllib.parse.urlsplit(self.path)
        q = dict(urllib.parse.parse_qsl(u.query))
        try:
            if u.path == "/api/veri":
                return self.json(veri_topla())
            if u.path == "/api/kimim":
                return self.json({"uygulama": "youtube-paneli"})
            m = re.fullmatch(r"/(dosya|kare|metin|gorsel)/(\w{14})", u.path)
            if m:
                return self.dosya(m[1], DOSYALAR.get(m[2]), q)
            m = re.fullmatch(r"/kapak/([\w-]{11})", u.path)
            if m:
                yol = youtube_kapagi(m[1])
                if not yol:
                    return self.json({"hata": "Görsel yok."}, 404)
                return self.gonder(yol.read_bytes(), "image/jpeg", onbellek="max-age=3600")
            ad = "index.html" if u.path == "/" else u.path.lstrip("/")
            if ad in ("index.html", "app.js", "stil.css", "simge.svg"):
                tur = {"html": "text/html", "js": "text/javascript", "css": "text/css", "svg": "image/svg+xml"}[ad.rsplit(".")[-1]]
                return self.gonder((ARAYUZ / ad).read_bytes(), tur + "; charset=utf-8", onbellek="no-cache")
            self.json({"hata": "Bulunamadı."}, 404)
        except Hata as e:
            self.json({"hata": str(e)}, 400)
        except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError):
            self.close_connection = True

    def dosya(self, ne, yol, q):
        if not yol or not yol.is_file():
            return self.json({"hata": "Dosya artık yerinde değil."}, 404)
        if ne == "metin":
            return self.gonder((oku(yol) or "").encode("utf-8"), "text/plain; charset=utf-8")
        if ne == "gorsel":
            yol = gorsel_bul(yol, q.get("ad", ""))
        if ne == "kare":
            yol = kare_uret(yol, float(q["an"]) if re.fullmatch(r"\d{1,6}(\.\d)?", q.get("an", "")) else None)
        if not yol:
            return self.json({"hata": "Görsel yok."}, 404)
        if ne != "dosya" or yol.suffix.lower() in GORSEL_UZANTI:
            return self.gonder(yol.read_bytes(), mimetypes.guess_type(yol.name)[0] or "image/jpeg", onbellek="max-age=3600")
        boyut = yol.stat().st_size
        bas, son, kod = 0, boyut - 1, 200
        r = re.fullmatch(r"bytes=(\d*)-(\d*)", self.headers.get("Range", ""))
        if r and (r[1] or r[2]):
            if r[1]:
                bas, son = int(r[1]), min(int(r[2] or son), son)
            else:
                bas = max(0, boyut - int(r[2]))
            if bas > son:
                self.send_response(416)
                self.send_header("Content-Range", f"bytes */{boyut}")
                self.send_header("Content-Length", "0")
                return self.end_headers()
            kod = 206
        self.send_response(kod)
        self.send_header("Content-Type", mimetypes.guess_type(yol.name)[0] or "application/octet-stream")
        self.send_header("Accept-Ranges", "bytes")
        self.send_header("Content-Length", str(son - bas + 1))
        if kod == 206:
            self.send_header("Content-Range", f"bytes {bas}-{son}/{boyut}")
        self.end_headers()
        with open(yol, "rb") as f:
            f.seek(bas)
            kalan = son - bas + 1
            while kalan > 0:
                parca = f.read(min(1 << 18, kalan))
                if not parca:
                    break
                self.wfile.write(parca)
                kalan -= len(parca)

    def do_POST(self):
        n = int(self.headers.get("Content-Length") or 0)
        govde = self.rfile.read(n) if n <= 2_000_000 else b""
        if not self.guvenli() or self.headers.get("X-Panel") != "1":
            return self.json({"hata": "Geçersiz istek."}, 403)
        try:
            v = json.loads(govde or b"{}")
            if self.path == "/api/oge":
                oge_guncelle(v["kanal"], v["no"], v["alanlar"])
            elif self.path == "/api/ayar":
                with KILIT:
                    json_yaz(AYAR, ayar_denetle(v))
            elif self.path == "/api/youtube":
                youtube_yenile(ayar_oku())
            elif self.path == "/api/bagla":
                baglamayi_baslat(v["kanal"])
            elif self.path == "/api/dene":
                return self.json(self.dene(v))
            elif self.path == "/api/goster":
                yol = DOSYALAR.get(v.get("id"))
                if not yol or not yol.exists():
                    raise Hata("Dosya artık yerinde değil.")
                klasorde_goster(yol)
                return self.json({"tamam": True})
            else:
                return self.json({"hata": "Bulunamadı."}, 404)
            self.json(veri_topla())
        except Hata as e:
            self.json({"hata": str(e)}, 400)
        except (KeyError, TypeError, ValueError, AttributeError):
            self.json({"hata": "İstek okunamadı."}, 400)

    @staticmethod
    def dene(v):
        """Ayar ekranındaki 'Dene': yolun ne bulduğunu söyler."""
        yol = str(v.get("yol", "")).strip()
        if v.get("tur") in ("tablo", "takvim"):
            metin = oku(yol)
            if metin is None:
                return {"sayi": 0, "mesaj": "Dosya bulunamadı."}
            n = sum(bas_sayi(sutun(s, "no", "#", "bölüm", "video")) is not None for t in tablolar(metin) for s in t)
            return {"sayi": n, "mesaj": f"{n} satır okundu." if n else "Dosya var, ama No ya da Bölüm sütunlu tablo yok."}
        if "{no}" not in yol:
            return {"sayi": 0, "mesaj": "Numaranın geldiği yere {no} yaz."}
        b = kalip_ara(yol, v.get("haric") or [])
        ornek = ", ".join(p.name for _, p in b[:3])
        return {"sayi": len(b), "mesaj": f"{len(b)} dosya bulundu: {ornek}" if b else "Bu kalıba uyan dosya yok."}


class Sunucu(ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = os.name != "nt"  # Windows'ta aynı porta iki sunucu bağlanmasın


def youtube_dongusu():
    while True:
        try:
            ayar = ayar_oku()
            if ayar["gorunum"].get("youtubeOtomatik", True):
                youtube_yenile(ayar)
        except Exception as e:
            print("YouTube yenilenemedi:", e)
        time.sleep(1800)


def calistir(port, tarayici):
    for p in range(port, port + 10):
        adres = f"http://127.0.0.1:{p}"
        try:
            sunucu = Sunucu(("127.0.0.1", p), Istek)
            break
        except OSError:
            try:
                if "youtube-paneli" in indir(adres + "/api/kimim"):
                    print("Panel zaten açık:", adres)
                    if tarayici:
                        webbrowser.open(adres)
                    return
            except Exception:
                pass
    else:
        raise Hata(f"{port} ile {port + 9} arasında boş port yok.")
    threading.Thread(target=youtube_dongusu, daemon=True).start()
    print(f"Panel açık: {adres}\nKapatmak için bu pencereyi kapat ya da Ctrl+C.", flush=True)
    if tarayici:
        webbrowser.open(adres)
    try:
        sunucu.serve_forever()
    except KeyboardInterrupt:
        print("\nPanel kapandı.")


def kanal_bul(ayar, ad):
    a = kucult(ad)
    uyan = [k for k in ayar["kanallar"] if a == k["id"] or a in kucult(k["ad"])]
    if len(uyan) != 1:
        raise Hata("Kanal bulunamadı. Kanallar: " + ", ".join(k["id"] for k in ayar["kanallar"]))
    return uyan[0]["id"]


def kanal_kaydet(a):
    """Komut satırından kanal ekler; kanal varsa yalnız verilen alanları değiştirir."""
    if not re.fullmatch(r"[a-z0-9-]{1,40}", a.kimlik):
        raise Hata("Kanal kimliği küçük harf, rakam ve tireden oluşmalı.")
    alanlar = {"ad": a.ad, "renk": a.renk, "youtube": a.youtube, "saat": a.saat, "tablo": a.tablo, "takvim": a.takvim,
               "senaryolar": a.senaryo, "videolar": a.video, "haric": a.haric}
    with KILIT:
        kayitli, ayar = json_oku(AYAR, {}), ayar_oku()
        kanallar = ayar["kanallar"]
        k = next((x for x in kanallar if x["id"] == a.kimlik), None)
        if k is None:
            if not a.ad:
                raise Hata("Yeni kanal için --ad gerekli.")
            renkler = ["#2f77b5", "#b5475f", "#5f7a2e", "#8a5bb0", "#b0701a", "#16808f"]
            k = {"id": a.kimlik, "ad": "", "renk": renkler[len(kanallar) % 6], "youtube": "", "saat": "",
                 "senaryolar": [], "videolar": [], "haric": []}
            kanallar.append(k)
        k.update({x: y for x, y in alanlar.items() if y is not None})
        ayar_denetle(ayar)
        json_yaz(AYAR, {**kayitli, "kanallar": kanallar})
    print(f"Kaydedildi: {k['id']} ({k['ad']})")
    for tur in ("senaryolar", "videolar", "tablo", "takvim"):
        for yol in k[tur] if isinstance(k.get(tur), list) else [k.get(tur)]:
            if yol:
                print(f"  {yol}\n    {Istek.dene({'tur': tur, 'yol': yol, 'haric': k['haric']})['mesaj']}")


def beceri_kur(hedef):
    """Ajan becerisini bu klasörün yoluyla doldurup beceri klasörüne yazar."""
    yol = Path(hedef).expanduser() / "youtube-paneli" / "SKILL.md"
    metin = (KOK / "beceri" / "SKILL.md").read_text(encoding="utf-8")
    komut = f'{"py -3" if os.name == "nt" else "python3"} "{KOK / "panel.py"}"'
    if yol.exists() and "# YouTube paneli" not in yol.read_text(encoding="utf-8", errors="replace"):
        raise Hata(f"{yol} başka bir beceriye ait, dokunulmadı.")
    yol.parent.mkdir(parents=True, exist_ok=True)
    yol.write_text(metin.replace("{PANEL}", str(KOK)).replace("{KOMUT}", komut), encoding="utf-8")
    print(f"Beceri kuruldu: {yol}\nAjanında yeni bir oturum aç.")


def liste_json(v, sec):
    alanlar = ("no", "baslik", "asama", "asamaKaynagi", "tarih", "youtube", "notu", "senaryolar", "videolar", "canli", "render")
    return {"asamalar": [{"id": a["id"], "ad": a["ad"]} for a in v["ayar"]["asamalar"]],
            "kanallar": [{"id": k["id"], "ad": k["ad"], "uyarilar": v["kanallar"][k["id"]]["uyarilar"],
                          "ogeler": [{x: [d["yol"] for d in o[x]] if x in ("senaryolar", "videolar") else o[x] for x in alanlar}
                                     for o in v["kanallar"][k["id"]]["ogeler"]]}
                         for k in v["ayar"]["kanallar"] if sec in (None, k["id"])]}


def ana():
    for akis in (sys.stdout, sys.stderr):
        if hasattr(akis, "reconfigure"):
            akis.reconfigure(encoding="utf-8", errors="replace")
    p = argparse.ArgumentParser(description="YouTube paneli")
    p.add_argument("--port", type=int, default=4870)
    p.add_argument("--tarayici-acma", action="store_true", help="tarayıcıyı kendiliğinden açma")
    alt = p.add_subparsers(dest="komut")
    l = alt.add_parser("liste", help="durumları listele")
    l.add_argument("kanal", nargs="?")
    l.add_argument("--json", action="store_true", help="ajanlar için ayrıntılı çıktı")
    d = alt.add_parser("durum", help="bir videonun durumunu değiştir")
    d.add_argument("kanal")
    d.add_argument("no")
    d.add_argument("asama")
    d.add_argument("--not", dest="notu")
    d.add_argument("--youtube")
    d.add_argument("--tarih")
    d.add_argument("--baslik")
    r = alt.add_parser("render", help="videonun hangi makinede çizildiğini yaz")
    r.add_argument("kanal")
    r.add_argument("no")
    r.add_argument("--makine", required=True)
    r.add_argument("--is", dest="isi", default="", help="hangi sürüm ya da parça; aynı makine ve iş yeniden yazılırsa kayıt güncellenir")
    r.add_argument("--sure", help="saniye ya da 2sa 5dk")
    r.add_argument("--kare")
    r.add_argument("--kredi")
    r.add_argument("--not", dest="notu")
    r.add_argument("--sil", action="store_true", help="bu makine ve iş kaydını sil")
    k = alt.add_parser("kanal", help="kanal ekle ya da değiştir")
    k.add_argument("kimlik")
    for ad in ("ad", "renk", "youtube", "saat", "tablo", "takvim"):
        k.add_argument("--" + ad)
    for ad in ("senaryo", "video", "haric"):
        k.add_argument("--" + ad, action="append")
    g = alt.add_parser("bagla", help="YouTube istatistikleri için yalnız okuma izni al")
    g.add_argument("kanal")
    g.add_argument("--istemci", help="Google Cloud'dan indirilen 'Desktop app' dosyası; bir kez yazılır, yeri hatırlanır")
    b = alt.add_parser("beceri-kur", help="ajan becerisini kur")
    b.add_argument("--hedef", default="~/.claude/skills")
    a = p.parse_args()
    try:
        if a.komut == "liste":
            v = veri_topla()
            sec = kanal_bul(v["ayar"], a.kanal) if a.kanal else None
            if a.json:
                return print(json.dumps(liste_json(v, sec), ensure_ascii=False, indent=1))
            for kid, k in v["kanallar"].items():
                for o in k["ogeler"] if sec in (None, kid) else []:
                    print(f'{kid}\t{o["no"]}\t{o["asama"]}\t{o["tarih"] or "-"}\t{o["baslik"]}')
        elif a.komut == "durum":
            alanlar = {"asama": a.asama, "not": a.notu, "youtube": a.youtube, "tarih": a.tarih, "baslik": a.baslik}
            kid = kanal_bul(ayar_oku(), a.kanal)
            oge_guncelle(kid, a.no, {x: y for x, y in alanlar.items() if y is not None})
            print(f"Kaydedildi: {kid} {a.no} -> {a.asama}")
        elif a.komut == "render":
            kid = kanal_bul(ayar_oku(), a.kanal)
            no = str(int(a.no)) if re.fullmatch(r"[0-9]+", a.no) else a.no
            eski = json_oku(DURUM, {}).get(kid, {}).get(no, {}).get("render", [])
            yeni = [x for x in eski if (x["makine"], x.get("is", "")) != (a.makine, a.isi)]
            if not a.sil:
                yeni.append({"makine": a.makine, "is": a.isi, "sure": sure_coz(a.sure) if a.sure else None,
                             "kare": a.kare, "kredi": a.kredi, "not": a.notu})
            oge_guncelle(kid, no, {"render": yeni})
            print(f"Kaydedildi: {kid} {no}, {len(yeni)} çizim kaydı")
        elif a.komut == "kanal":
            kanal_kaydet(a)
        elif a.komut == "bagla":
            if a.istemci:
                youtube_api.istemci_sec(a.istemci)
            ayar = ayar_oku()
            k = next(x for x in ayar["kanallar"] if x["id"] == kanal_bul(ayar, a.kanal))
            if not k.get("youtube"):
                raise Hata("Önce kanalın YouTube adresini ekle.")
            print(f"Tarayıcıda «{k['ad']}» kanalını seç ve izin ver. 5 dakika bekliyorum.", flush=True)
            kanal_bagla(k)
            print("Bağlandı.")
        elif a.komut == "beceri-kur":
            beceri_kur(a.hedef)
        else:
            calistir(a.port, not a.tarayici_acma)
    except (Hata, youtube_api.ApiHatasi) as e:
        sys.exit(str(e))


if __name__ == "__main__":
    ana()
