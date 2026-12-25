"""Kanal sahibinin kendi istatistikleri: YouTube Data API ve YouTube Analytics API.

Yalnız okuma izni ister; panel bu izinle kanalda hiçbir şeyi değiştiremez.
Jetonlar panel klasörünün dışında, ~/.config/youtube-paneli içinde durur.
"""
import base64
import datetime as dt
import hashlib
import json
import os
import re
import secrets
import time
import urllib.error
import urllib.parse
import urllib.request
import webbrowser
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

EV = Path(os.environ.get("PANEL_GOOGLE") or "~/.config/youtube-paneli").expanduser()
VERI = "https://www.googleapis.com/youtube/v3/"
ANALITIK = "https://youtubeanalytics.googleapis.com/v2/reports"
JETON = "https://oauth2.googleapis.com/token"
KAPI = "https://accounts.google.com/o/oauth2/v2/auth"
YETKILER = ("https://www.googleapis.com/auth/youtube.readonly", "https://www.googleapis.com/auth/yt-analytics.readonly")
TOPLAM = ("views", "engagedViews", "estimatedMinutesWatched", "averageViewDuration", "averageViewPercentage", "subscribersGained")


class ApiHatasi(Exception):
    """Kullanıcıya gösterilecek kısa neden; `dustu` ise izin yenilenmeli."""
    def __init__(self, mesaj, dustu=False):
        super().__init__(mesaj)
        self.dustu = dustu


def gizli_yaz(ad, veri):
    EV.mkdir(parents=True, exist_ok=True)
    gecici = EV / (ad + ".tmp")
    with os.fdopen(os.open(gecici, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), "w", encoding="utf-8") as f:
        json.dump(veri, f)
    os.replace(gecici, EV / ad)


def gizli_oku(ad):
    try:
        return json.loads((EV / ad).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}


def istemci_sec(yol):
    """Google'dan indirilen 'Desktop app' dosyasının yerini hatırlar; dosyayı kopyalamaz."""
    yol = Path(yol).expanduser().resolve()
    istemci(yol)
    gizli_yaz("ayar.json", {"istemci": str(yol)})


def istemci(yol=None):
    yol = Path(yol or gizli_oku("ayar.json").get("istemci") or EV / "istemci.json")
    try:
        v = json.loads(yol.read_text(encoding="utf-8")).get("installed")
    except (OSError, ValueError, AttributeError):
        raise ApiHatasi("Google istemci dosyası bulunamadı.") from None
    if not v:
        raise ApiHatasi("Google istemci dosyası 'Desktop app' türünde değil.")
    return v


def istemci_var():
    try:
        return bool(istemci())
    except ApiHatasi:
        return False


def bagli(kanal):
    return (EV / f"jeton-{kanal}.json").is_file()


def istek(url, govde=None, erisim=None):
    r = urllib.request.Request(url, data=urllib.parse.urlencode(govde).encode() if govde else None,
                               headers={"Authorization": "Bearer " + erisim} if erisim else {})
    try:
        with urllib.request.urlopen(r, timeout=30) as y:
            return json.loads(y.read() or b"{}")
    except urllib.error.HTTPError as e:
        try:
            h = json.loads(e.read()).get("error")
        except (ValueError, AttributeError):
            h = None
        neden = h if isinstance(h, str) else ((h or {}).get("errors") or [{}])[0].get("reason", "")
        if "SERVICE_DISABLED" in json.dumps(h):
            neden = "accessNotConfigured"
        if neden == "invalid_grant" or e.code == 401:
            raise ApiHatasi("YouTube izninin süresi doldu; yeniden bağla.", True) from None
        if neden == "accessNotConfigured":
            hangi = "YouTube Analytics API" if url.startswith(ANALITIK) else "YouTube Data API v3"
            raise ApiHatasi(f"Google Cloud'da {hangi} açık değil.") from None
        if neden == "insufficientPermissions":
            raise ApiHatasi("İzin eksik; yeniden bağla ve iki kutuyu da işaretle.", True) from None
        if neden in ("quotaExceeded", "rateLimitExceeded"):
            raise ApiHatasi("Google'ın günlük sınırı doldu; yarın yeniden denenir.") from None
        raise ApiHatasi(f"YouTube cevap vermedi ({e.code} {neden}).") from None
    except (OSError, ValueError):
        raise ApiHatasi("YouTube'a ulaşılamadı.") from None


def erisim_al(yenile):
    i = istemci()
    return istek(JETON, {"client_id": i["client_id"], "client_secret": i.get("client_secret", ""),
                         "grant_type": "refresh_token", "refresh_token": yenile})["access_token"]


def oturum(kanal):
    yenile = gizli_oku(f"jeton-{kanal}.json").get("yenile")
    if not yenile:
        raise ApiHatasi("Kanal bağlı değil.", True)
    return erisim_al(yenile)


def veri(erisim, yol, **sorgu):
    return istek(VERI + yol + "?" + urllib.parse.urlencode(sorgu), erisim=erisim)


def bagla(kanal, ad, kanal_id, bekle=300):
    """Tarayıcıda izin alır. İzin başka kanal için verilmişse kaydetmez."""
    if not re.fullmatch(r"[\w-]{1,40}", kanal):
        raise ApiHatasi("Kanal kimliği geçersiz.")
    i, dogru, durum, cevap = istemci(), secrets.token_urlsafe(64), secrets.token_urlsafe(24), {}

    class Cevap(BaseHTTPRequestHandler):
        def do_GET(self):
            q = dict(urllib.parse.parse_qsl(urllib.parse.urlsplit(self.path).query))
            tamam = q.get("state") == durum
            if tamam:
                cevap.update(q)
            self.send_response(200 if tamam else 400)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.end_headers()
            self.wfile.write(("Bu sekmeyi kapatıp panele dönebilirsin." if tamam else "Geçersiz istek.").encode("utf-8"))

        def log_message(self, *a):
            pass

    with HTTPServer(("127.0.0.1", 0), Cevap) as s:
        s.timeout = 2
        donus = f"http://127.0.0.1:{s.server_port}"
        ozet = base64.urlsafe_b64encode(hashlib.sha256(dogru.encode()).digest()).rstrip(b"=").decode()
        webbrowser.open(KAPI + "?" + urllib.parse.urlencode({
            "client_id": i["client_id"], "redirect_uri": donus, "response_type": "code", "scope": " ".join(YETKILER), "state": durum,
            "code_challenge": ozet, "code_challenge_method": "S256", "access_type": "offline", "prompt": "consent select_account"}))
        son = time.time() + bekle
        while not cevap and time.time() < son:
            s.handle_request()
    if "code" not in cevap:
        raise ApiHatasi("İzin verilmedi." if cevap else "İzin beklenirken süre doldu.")
    j = istek(JETON, {"client_id": i["client_id"], "client_secret": i.get("client_secret", ""), "grant_type": "authorization_code",
                      "code": cevap["code"], "code_verifier": dogru, "redirect_uri": donus})
    if not set(YETKILER) <= set(j.get("scope", "").split()) or not j.get("refresh_token"):
        raise ApiHatasi("İzin eksik; yeniden bağla ve iki kutuyu da işaretle.")
    k = (veri(j["access_token"], "channels", part="snippet", mine="true").get("items") or [None])[0]
    if not k or k["id"] != kanal_id:
        raise ApiHatasi(f"İzin «{k['snippet']['title'] if k else '?'}» için verilmiş; {ad} kanalını seçmelisin.")
    gizli_yaz(f"jeton-{kanal}.json", {"yenile": j["refresh_token"]})


def sure_coz(s):
    m = re.fullmatch(r"P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?", s or "")
    return sum(int(x or 0) * k for x, k in zip(m.groups(), (86400, 3600, 60, 1))) if m else None


def tam(sayilar, ad):
    return int(sayilar[ad]) if ad in sayilar else None


def video_coz(v):
    s = v.get("statistics", {})
    return {"id": v["id"], "baslik": v["snippet"]["title"], "url": "https://youtu.be/" + v["id"], "zaman": v["snippet"]["publishedAt"],
            "izlenme": tam(s, "viewCount"), "begeni": tam(s, "likeCount"), "yorum": tam(s, "commentCount"),
            "sure": sure_coz(v["contentDetails"].get("duration"))}


def kanal_oku(erisim, sinir=200):
    """Kanal sayıları ve herkese açık videoları."""
    k = (veri(erisim, "channels", part="statistics,contentDetails", mine="true").get("items") or [None])[0]
    if not k:
        raise ApiHatasi("Bu izinde kanal yok.", True)
    idler, sayfa = [], {}
    while len(idler) < sinir:
        c = veri(erisim, "playlistItems", part="contentDetails", maxResults=50, playlistId=k["contentDetails"]["relatedPlaylists"]["uploads"], **sayfa)
        idler += [x["contentDetails"]["videoId"] for x in c.get("items", [])]
        if not c.get("nextPageToken"):
            break
        sayfa = {"pageToken": c["nextPageToken"]}
    videolar = []
    for i in range(0, len(idler), 50):
        c = veri(erisim, "videos", part="snippet,status,statistics,contentDetails", id=",".join(idler[i:i + 50]))
        videolar += [video_coz(v) for v in c.get("items", []) if v["status"]["privacyStatus"] == "public"]
    s = k["statistics"]
    return {"abone": None if s.get("hiddenSubscriberCount") else tam(s, "subscriberCount"), "izlenme": tam(s, "viewCount")}, \
        sorted(videolar, key=lambda v: v["zaman"], reverse=True)


def rapor(erisim, vid, yayin, olcutler, **ek):
    # Günler Pasifik saatine göredir; yayın gününü kaçırmamak için bir gün geriden başlar.
    bas = dt.date.fromisoformat(yayin[:10]) - dt.timedelta(days=1)
    c = istek(ANALITIK + "?" + urllib.parse.urlencode({"ids": "channel==MINE", "startDate": bas, "endDate": dt.date.today(),
              "metrics": ",".join(olcutler), "filters": "video==" + vid, **ek}), erisim=erisim)
    adlar = [s["name"] for s in c.get("columnHeaders", [])]
    return [dict(zip(adlar, r)) for r in c.get("rows") or []]


def analitik_oku(erisim, v):
    """Tek videonun izlenme süresi, izleyici eğrisi ve trafik kaynakları."""
    toplam = rapor(erisim, v["id"], v["zaman"], TOPLAM)
    egri = rapor(erisim, v["id"], v["zaman"], ("audienceWatchRatio",), dimensions="elapsedVideoTimeRatio")
    kaynak = rapor(erisim, v["id"], v["zaman"], ("views",), dimensions="insightTrafficSourceType")
    t = toplam[0] if toplam else {}
    return {"zaman": int(time.time()), "izlenme": t.get("views"), "ilgili": t.get("engagedViews"), "dakika": t.get("estimatedMinutesWatched"),
            "ortSure": t.get("averageViewDuration"), "ortYuzde": t.get("averageViewPercentage"), "abone": t.get("subscribersGained"),
            "egri": sorted([x["elapsedVideoTimeRatio"], round(x["audienceWatchRatio"], 4)] for x in egri),
            "kaynak": sorted(([x["insightTrafficSourceType"], x["views"]] for x in kaynak if x["views"]), key=lambda x: -x[1])}
