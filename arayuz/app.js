"use strict";
const $ = (s, k = document) => k.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const kucult = s => String(s ?? "").toLocaleLowerCase("tr");

let V = null;               // sunucudan gelen veri
let acik = null;            // çekmecedeki video {kanal, no}
let bekleyenKayit = null;   // yazılırken geciktirilen kayıt
let ay = new Date(); ay.setDate(1);
const S = { gorunum: null, kanal: null, asama: null, ara: "", bekler: false, gruplar: {}, daha: {}, sira: [2, -1], vsira: [1, -1], egri: null, an: 0 };

// ---------- sunucu ----------
async function istek(yol, govde) {
  let c;
  try {
    c = await fetch(yol, govde === undefined ? {} : { method: "POST", headers: { "Content-Type": "application/json", "X-Panel": "1" }, body: JSON.stringify(govde) });
  } catch { throw new Error("Panel kapanmış görünüyor. panel-ac dosyasını yeniden çalıştır."); }
  const j = await c.json();
  if (!c.ok) throw new Error(j.hata || "İşlem yapılamadı.");
  return j;
}
function bildir(m) {
  const b = $("#bildirim"); b.textContent = m; b.classList.add("acik");
  clearTimeout(bildir.t); bildir.t = setTimeout(() => b.classList.remove("acik"), 3500);
}
async function dene(is) { try { return await is(); } catch (e) { bildir(e.message); } }
const yukle = () => dene(async () => { V = await istek("/api/veri"); ciz(); });
const kaydet = (o, alanlar, mesaj) => dene(async () => {
  V = await istek("/api/oge", { kanal: o.kanal, no: o.no, alanlar }); ciz(); if (mesaj) bildir(mesaj); return true;
});
function bosalt() { if (bekleyenKayit) { clearTimeout(bekleyenKayit.t); const k = bekleyenKayit; bekleyenKayit = null; return k.is(); } }

// ---------- yardımcılar ----------
const kanallar = () => V.ayar.kanallar;
const asamalar = () => V.ayar.asamalar;
const kanalBul = id => kanallar().find(k => k.id === id);
const asamaBul = id => asamalar().find(a => a.id === id) || asamalar()[0];
const hepsi = () => kanallar().flatMap(k => V.kanallar[k.id].ogeler);
const ogeBul = a => a && V.kanallar[a.kanal]?.ogeler.find(o => o.no === a.no);
const bittiMi = o => o.asama === "yayinda" || asamaBul(o.asama).kapali;
const zamanCoz = s => s ? new Date(s.length === 10 ? s + "T00:00" : s) : null;
const gunAnahtar = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const saatYaz = s => s && s.length > 10 ? zamanCoz(s).toLocaleTimeString("tr", { hour: "2-digit", minute: "2-digit" }) : "";
const gunYaz = d => d.toLocaleDateString("tr", { day: "numeric", month: "short", weekday: "short" });
const yayinZamani = o => o.canli ? o.canli.zaman : o.tarih;
const gecikti = o => !bittiMi(o) && o.asama !== "planli" && o.tarih && (o.tarih.length > 10 ? zamanCoz(o.tarih) < new Date() : o.tarih < gunAnahtar(new Date()));
const boyut = b => b > 1e9 ? (b / 1e9).toFixed(1).replace(".", ",") + " GB" : Math.max(1, Math.round(b / 1e6)) + " MB";
const renk = o => `--k:${kanalBul(o.kanal).renk};--a:${asamaBul(o.asama).renk}`;
const kimlik = o => `data-kanal="${esc(o.kanal)}" data-no="${esc(o.no)}"`;
const adresOku = el => { const h = el.closest("[data-no]"); return h && { kanal: h.dataset.kanal, no: h.dataset.no }; };

const kareAdresi = o => o.videolar.length && V.kare ? "/kare/" + o.videolar[0].id : o.canli ? "/kapak/" + o.canli.id : o.gorsel ? "/dosya/" + o.gorsel : "";
const sayi = (n, k = 0) => n.toLocaleString("tr", { maximumFractionDigits: k });
const topla = (l, f) => l.reduce((t, x) => t + (f(x) || 0), 0);
function sureYaz(s) {
  if (!s) return "";
  if (s < 60) return `${sayi(s)} sn`;
  if (s < 3600) { const d = Math.floor(s / 60), k = Math.round(s % 60); return k && k < 60 ? `${d} dk ${k} sn` : `${Math.round(s / 60)} dk`; }
  const d = Math.round(s / 60); return `${Math.floor(d / 60)} sa${d % 60 ? ` ${d % 60} dk` : ""}`;
}
const uzunluk = o => o.canli?.sure || o.videolar[0]?.sure || 0;
const sonMakine = o => o.render.at(-1)?.makine || "";
const basladiMi = o => o.videolar.length > 0 || !!o.canli;
function hazirMi(o) {
  const as = asamalar(), i = as.findIndex(a => a.id === "hazir");
  return o.asama === "yayinda" || i >= 0 && !asamaBul(o.asama).kapali && as.findIndex(a => a.id === o.asama) >= i;
}
function kapak(o) {
  if (!V.ayar.gorunum.kapak) return "";
  const src = kareAdresi(o);
  return src ? `<img class="kapak" loading="lazy" alt="" src="${src}">` : `<span class="kapak"></span>`;
}
const dar = matchMedia("(max-width: 899px)");
const kanalYaz = (o, ek) => `<small class="kanal">${esc([kanalBul(o.kanal).ad, ek].filter(Boolean).join(", "))}</small>`;
function kalan(d) {
  const dk = Math.round((d - new Date()) / 60000);
  return dk < 60 ? `${dk} dakika sonra` : dk < 48 * 60 ? `${Math.round(dk / 60)} saat sonra` : `${Math.round(dk / 1440)} gün sonra`;
}
function suz(kanalHaric) {
  const a = kucult(S.ara);
  return hepsi().filter(o => (kanalHaric || !S.kanal || o.kanal === S.kanal) && (kanalHaric || !S.asama || o.asama === S.asama)
    && (!S.bekler || asamaBul(o.asama).bekler)
    && (!a || kucult([o.etiket, o.no, o.baslik, o.notu, o.canli?.baslik, kanalBul(o.kanal).ad, ...o.render.map(r => r.makine)].join(" ")).includes(a)));
}
const sirala = l => l.sort((x, y) => {
  if (x.canli && y.canli) return y.canli.zaman.localeCompare(x.canli.zaman);
  return (x.tarih || "9").localeCompare(y.tarih || "9") || kanallar().indexOf(kanalBul(x.kanal)) - kanallar().indexOf(kanalBul(y.kanal)) || (parseInt(x.no) || 0) - (parseInt(y.no) || 0);
});

// ---------- ana ekran ----------
function ciz() {
  const g = V.ayar.gorunum;
  S.gorunum ||= g.gorunum === "istatistik" ? "izlenme" : g.gorunum;
  const koyu = g.tema === "koyu" || (g.tema === "sistem" && matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.dataset.tema = koyu ? "koyu" : "acik";
  document.documentElement.dataset.yogunluk = g.yogunluk;
  document.title = $("#ad").textContent = V.ayar.ad;
  document.querySelectorAll("#gorunumler button").forEach(b => b.setAttribute("aria-pressed", b.dataset.gorunum === S.gorunum));
  if (!kanallar().length) {
    $("#ana").innerHTML = `<div class="bos"><h2>Henüz kanal yok</h2><p style="margin:8px 0 16px">Kanalını ekle; panel senaryo ve video klasörlerini kendisi okur.</p><button class="dugme birincil" data-is="kanal-ekle">İlk kanalını ekle</button></div>`;
    return;
  }
  const kay = [scrollX, scrollY], pk = $(".pano")?.scrollLeft;
  const govde = { pano, takvim, liste }[S.gorunum]?.();
  $("#ana").innerHTML = S.gorunum === "ozet" ? uyarilar() + (g.masa ? masa() : "") + ozetSayilar() + (g.gunler ? gunler() : "") + (g.surec ? surec() : "")
    : S.gorunum === "izlenme" ? izlenme() : S.gorunum === "uretim" ? uretim() : (g.surec && S.gorunum === "liste" ? surec() : "") + suzgec() + govde;
  if (pk && $(".pano")) $(".pano").scrollLeft = pk;
  scrollTo(...kay);
  if ($(".egri .an")) egriOku(S.an);
  if (acik && !$("#cekmece").contains(document.activeElement)) cekmeceCiz();
}

function uyarilar() {
  return (eskiSunucu() ? ESKI : "") + kanallar().map(k => {
    const v = V.kanallar[k.id];
    const u = [...v.uyarilar, v.youtube.hata].filter(Boolean).map(m => `<div class="uyari"><b>${esc(k.ad)}</b> ${esc(m)}</div>`);
    const secenek = v.ogeler.filter(o => !o.canli).map(o => `<option value="${esc(o.no)}">${esc(o.etiket)} ${esc(o.baslik)}</option>`).join("");
    if (v.youtube.dustu) u.push(`<div class="uyari"><span><b>${esc(k.ad)}</b> YouTube izninin süresi doldu; izlenmeler herkese açık sayfadan okunuyor.</span>${baglaDugmesi(k)}</div>`);
    v.eslesmeyen.forEach(y => u.push(`<div class="uyari"><span><b>${esc(k.ad)}</b> kanalında yayında, panelde karşılığı seçilmemiş: <a href="${esc(y.url)}" target="_blank" rel="noopener">${esc(y.baslik)}</a></span>
      <select class="asama" data-eslestir="${esc(y.url)}" data-kanal="${esc(k.id)}" aria-label="Hangi video?"><option value="">Hangi video?</option>${secenek}<option value="yeni:${esc(y.id)}">Yeni kayıt olarak ekle</option></select></div>`));
    return u.join("");
  }).join("");
}

function surec() {
  const l = suz(true), as = asamalar(), ks = kanallar();
  const say = (k, a) => l.filter(o => o.kanal === k.id && o.asama === a.id).length;
  const enCok = Object.fromEntries(ks.map(k => [k.id, Math.max(1, ...as.map(a => say(k, a)))]));
  const kBas = k => `<button class="kanal" style="--k:${k.renk}" data-sec-kanal="${esc(k.id)}" aria-pressed="${S.kanal === k.id && !S.asama}">${esc(k.ad)}</button>`;
  const aBas = a => `<button style="--a:${a.renk}" data-sec-asama="${esc(a.id)}" aria-pressed="${!S.kanal && S.asama === a.id}">${esc(a.ad)}</button>`;
  const hucre = (k, a) => {
    const n = say(k, a);
    return `<td><button style="--k:${k.renk};--oran:${n ? Math.max(8, Math.round(100 * Math.sqrt(n / enCok[k.id]))) : 0}%" data-sec-kanal="${esc(k.id)}" data-sec-asama="${esc(a.id)}" aria-pressed="${S.kanal === k.id && S.asama === a.id}" aria-label="${esc(k.ad)}, ${esc(a.ad)}: ${n}">${n ? `<b>${n}</b><i></i>` : `<span class="sifir">·</span>`}</button></td>`;
  };
  // Dar ekranda tablo yan döner: aşamalar satır, kanallar sütun olur.
  const [sat, sut, sBas, uBas, h] = dar.matches ? [as, ks, aBas, kBas, (a, k) => hucre(k, a)] : [ks, as, kBas, aBas, hucre];
  const yt = ks.map(k => V.kanallar[k.id].youtube).filter(y => y.zaman);
  const son = yt.length && new Date(Math.min(...yt.map(y => y.zaman)) * 1000);
  const yenile = ks.some(k => k.youtube) ? `<small>${son ? `YouTube ${son.toLocaleTimeString("tr", { hour: "2-digit", minute: "2-digit" })} itibarıyla. ` : ""}<button class="metinDugme" id="yenile">Yenile</button></small>` : "";
  return `<section class="bolum"><div class="bbas"><h2>Süreç</h2>${yenile}</div><table class="surec ${dar.matches ? "donuk" : ""}"><colgroup><col class="ilk">${sut.map(() => "<col>").join("")}</colgroup>
    <thead><tr><td></td>${sut.map(x => `<th scope="col">${uBas(x)}</th>`).join("")}</tr></thead><tbody>${sat.map(x => `<tr><th scope="row">${sBas(x)}</th>${sut.map(y => h(x, y)).join("")}</tr>`).join("")}</tbody></table></section>`;
}

function masa() {
  const acikIs = hepsi().filter(o => !bittiMi(o)), simdi = new Date();
  const ilk = acikIs.filter(o => o.tarih && zamanCoz(o.tarih) > simdi).sort((a, b) => zamanCoz(a.tarih) - zamanCoz(b.tarih))[0];
  const tum = sirala(acikIs.filter(o => asamaBul(o.asama).bekler)), bek = tum.filter(o => o !== ilk);
  if (!ilk && !bek.length) return "";
  const src = ilk && kareAdresi(ilk);
  const sol = ilk ? `<div><div class="bbas"><h2>Sıradaki yayın</h2></div><button class="siradaki" data-ac ${kimlik(ilk)} style="${renk(ilk)}">${src ? `<img alt="" src="${src}">` : ""}
    <span><span class="an">${esc(gunYaz(zamanCoz(ilk.tarih)))} ${esc(saatYaz(ilk.tarih))}, ${kalan(zamanCoz(ilk.tarih))}</span><span class="buyuk">${esc(ilk.baslik)}</span>${kanalYaz(ilk, asamaBul(ilk.asama).ad)}${teknik(ilk)}${ilk.notu ? `<span>${esc(ilk.notu)}</span>` : ""}</span></button></div>` : "";
  const sag = bek.length ? `<div><div class="bbas"><h2>Seni bekleyen ${bek.length} video${bek.length < tum.length ? " daha" : ""}</h2><button class="metinDugme" data-is="bekleyenler">Listede göster</button></div>
    <div class="bekleyenler">${bek.slice(0, 8).map(o => `<button class="bek" data-ac ${kimlik(o)} style="${renk(o)}">${kapak(o) || "<span></span>"}<span><b>${esc(o.baslik)}</b><small>${esc(o.notu || kanalBul(o.kanal).ad + ", " + asamaBul(o.asama).ad)}</small></span></button>`).join("")}</div></div>` : "";
  return `<section class="bolum masa ${sol && sag ? "" : "tek"}">${sol}${sag}</section>`;
}

const goruntu = v => v?.boy ? `${v.en} × ${v.boy}` : "";
const teknik = o => { const t = [sureYaz(uzunluk(o)), goruntu(o.videolar[0]), sonMakine(o)].filter(Boolean); return t.length ? `<small>${esc(t.join(", "))}</small>` : ""; };

// ---------- izlenme ve üretim ----------
const rakamlar = l => `<dl class="rakamlar">${l.map(([ad, deger, alt]) => `<div><dt>${ad}</dt><dd>${deger}</dd><small>${alt || ""}</small></div>`).join("")}</dl>`;
function stok(l) {
  const bas = new Date(); bas.setHours(0, 0, 0, 0);
  const h = gunHaritasi(l);
  const gunler = Array.from({ length: 14 }, (_, i) => { const d = new Date(bas.getFullYear(), bas.getMonth(), bas.getDate() + i); return { d, l: h[gunAnahtar(d)] || [] }; });
  const plan = gunler.flatMap(g => g.l).filter(o => o.asama !== "yayinda");
  return { gunler, plan, hazir: plan.filter(hazirMi).length, bos: gunler.filter(g => !g.l.length).length };
}
function ozetSayilar() {
  const l = hepsi(), y = l.filter(o => o.canli), s = stok(l), f = l.filter(basladiMi);
  if (!f.length && !y.length) return "";
  return `<section class="bolum"><div class="bbas"><h2>Rakamlarla</h2><button class="metinDugme" data-is="izlenme">İzlenme ayrıntıları</button></div>${sonGun(y)}${rakamlar([
    ["Yayında", sayi(y.length), `${sayi(topla(y, o => o.canli.izlenme))} izlenme`],
    ["Filmi olan video", sayi(f.length), `${sayi(l.filter(o => !asamaBul(o.asama).kapali).length)} videodan`],
    ["Önümüzdeki 14 gün", sayi(s.plan.length), `yayın planlı, ${s.hazir} tanesi hazır`],
    ["Seni bekleyen", sayi(l.filter(o => asamaBul(o.asama).bekler).length), "izleme ya da yükleme"]])}</section>`;
}
const isKaydi = l => l.flatMap(o => o.render.map(r => ({ ...r, o })));
const hiz = l => { const t = l.filter(r => r.sure && r.kare); return t.length ? topla(t, r => r.sure) / topla(t, r => r.kare) : 0; };
const yok = `<span class="yok" title="Bu bilgi yazılmamış" aria-label="yazılmamış">–</span>`;
const cubuk = (n, enCok) => `<span class="cubuk"><b>${sayi(n)}</b><i style="width:${n ? Math.max(1, 100 * n / enCok) : 0}%"></i></span>`;

const kanalSec = () => `<div class="secici" role="group" aria-label="Kanal"><button data-ist-kanal="" aria-pressed="${!S.kanal}">Bütün kanallar</button>${kanallar().map(k => `<button class="kanal" style="--k:${k.renk}" data-ist-kanal="${esc(k.id)}" aria-pressed="${S.kanal === k.id}">${esc(k.ad)}</button>`).join("")}</div>`;

function uretim() {
  const l = hepsi().filter(o => !S.kanal || o.kanal === S.kanal), f = l.filter(basladiMi), r = isKaydi(l), s = stok(l);
  const sureli = r.filter(x => x.sure), kredi = topla(r, x => x.kredi);
  const boyutT = topla(f, o => topla(o.videolar, v => v.boyut)), surum = topla(f, o => o.videolar.length);
  return `<section class="bolum">${kanalSec()}${rakamlar([
    ["Filmi olan video", sayi(f.length), `${sayi(surum)} sürüm, ${boyut(boyutT)}`],
    ["Çizilen kare", sayi(topla(r, x => x.kare)), `${sayi(r.length)} çizim kaydından`],
    ["Makine süresi", sureYaz(topla(sureli, x => x.sure)) || "0", `${sayi(r.length)} kaydın ${sayi(sureli.length)} tanesinde süre yazılı`],
    ["Colab kredisi", sayi(kredi, 2), `${sayi(r.filter(x => x.kredi).length)} kayıtta yazılı`]].filter(x => x[0] !== "Colab kredisi" || kredi))}</section>
    ${makineler(r, l)}${stokCiz(s)}${kanalTablosu()}${dokum(l)}`;
}

// Son 24 saatin özeti: yalnız ölçülmüş videolar sayılır.
const yeniGeldi = y => ({ olculen: y.filter(o => o.canli.artis != null), n: topla(y, o => Math.max(0, o.canli.artis || 0)) });
function sonGun(y) {
  const { olculen, n } = yeniGeldi(y);
  if (!olculen.length) return "";
  const ilk = [...olculen].sort((a, b) => b.canli.artis - a.canli.artis)[0];
  const abone = topla(kanallar(), k => V.kanallar[k.id].youtube.aboneArtis);
  return `<p class="ozetCumle">Son 24 saatte ${n ? `<b>${sayi(n)} izlenme</b> geldi${olculen.length > 1 ? `; en çok <button class="metinDugme" data-ac ${kimlik(ilk)}>${esc(ilk.baslik)}</button> (${sayi(ilk.canli.artis)})` : ""}` : "yeni izlenme yok"}${abone > 0 ? `, ${sayi(abone)} yeni abone` : ""}.</p>`;
}
const baglaDugmesi = k => { const b = V.kanallar[k.id].youtube.baglanti; return b.bekliyor ? `<small>Tarayıcıda izin bekleniyor…</small>` : `<button class="dugme" data-bagla="${esc(k.id)}">${V.kanallar[k.id].youtube.dustu ? "Yeniden bağla" : "Bağla"}</button>`; };
function baglantilar(ks) {
  const yt = ks.filter(k => k.youtube), bagsiz = yt.filter(k => !V.kanallar[k.id].youtube.bagli);
  const hata = yt.flatMap(k => { const y = V.kanallar[k.id].youtube; return [y.hata, y.baglanti.hata, y.bagli && y.analitikHata].filter(Boolean).map(m => `<div class="uyari"><span><b>${esc(k.ad)}</b> ${esc(m)}</span></div>`); }).join("");
  if (!bagsiz.length) return hata;
  return hata + (V.istemci ? `<div class="bolum"><p>Kanalını bağlayınca abone, beğeni, izlenme süresi ve izleyici eğrisi gelir. Panel yalnız okuma izni ister.</p>${bagsiz.map(k => `<p class="baglaSatir"><span><b>${esc(k.ad)}</b> ${V.kanallar[k.id].youtube.dustu ? "izninin süresi doldu" : "bağlı değil"}</span>${baglaDugmesi(k)}</p>`).join("")}</div>`
    : `<p class="ipucu">Şu an yalnız herkese açık izlenmeler okunuyor. Abone, beğeni ve izleyici eğrisi için README'deki “YouTube istatistikleri” bölümünü ajanına uygulat.</p>`);
}

// Arayüz diskten hemen yenilenir, sunucu ise ancak panel yeniden açılınca.
const eskiSunucu = () => V.istemci === undefined;
const ESKI = `<div class="uyari"><span><b>Panel güncellendi.</b> Yeni ekranlar için paneli tamamen kapatıp yeniden aç (Mac uygulamasında Cmd+Q).</span></div>`;
function izlenme() {
  if (eskiSunucu()) return ESKI;
  const ks = kanallar().filter(k => !S.kanal || k.id === S.kanal), y = ks.flatMap(k => V.kanallar[k.id].ogeler).filter(o => o.canli);
  const yt = ks.map(k => V.kanallar[k.id].youtube), ab = yt.filter(x => x.sayilar?.abone != null), { olculen, n } = yeniGeldi(y);
  const var_ = ad => y.filter(o => o.canli[ad] != null), an = y.filter(o => o.canli.analitik?.dakika != null);
  const toplam = (ad, l = var_(ad)) => l.length ? sayi(topla(l, o => o.canli[ad])) : yok;
  const abArtis = topla(ab, x => x.aboneArtis);
  if (!y.length) return `<section class="bolum">${kanalSec()}</section>${baglantilar(ks)}<p class="bos">Bu seçimde YouTube'da herkese açık video yok.</p>`;
  return `<section class="bolum">${kanalSec()}${rakamlar([
    ["İzlenme", toplam("izlenme"), `${sayi(y.length)} videoda`],
    ["Son 24 saat", olculen.length ? "+" + sayi(n) : yok, olculen.length ? `${sayi(y.length)} videonun ${sayi(olculen.length)} tanesi ölçüldü` : "kayıt birikiyor"],
    ["Abone", ab.length ? sayi(topla(ab, x => x.sayilar.abone)) : yok, ab.length ? (abArtis ? `son 24 saatte ${abArtis > 0 ? "+" : ""}${sayi(abArtis)}` : ks.length > 1 ? "kanalların toplamı" : "") : "kanal bağlı değil"],
    ["Beğeni", toplam("begeni"), var_("yorum").length ? `${toplam("yorum")} yorum` : ""],
    ["İzlenen süre", an.length ? sureYaz(60 * topla(an, o => o.canli.analitik.dakika)) || "0" : yok, an.length ? `${sayi(an.length)} videodan` : "YouTube henüz vermedi"]])}</section>
    ${baglantilar(ks)}${egri(y)}${izlenmeler(y)}${yayinSaatleri(y)}${kanalIzlenme()}`;
}

// ---------- izleyici eğrisi ----------
const KAYNAK = { SHORTS: "Shorts akışı", YT_SEARCH: "YouTube araması", RELATED_VIDEO: "Önerilen videolar", SUBSCRIBER: "Ana sayfa ve abonelikler", YT_CHANNEL: "Kanal sayfası", EXT_URL: "Başka siteler", NO_LINK_OTHER: "Doğrudan ya da bilinmiyor", NO_LINK_EMBEDDED: "Başka sitede gömülü", PLAYLIST: "Oynatma listesi", NOTIFICATION: "Bildirim", END_SCREEN: "Bitiş ekranı", YT_OTHER_PAGE: "Diğer YouTube sayfaları", HASHTAGS: "Etiket sayfası", SOUND_PAGE: "Ses sayfası", ADVERTISING: "Reklam", SHORTS_CONTENT_LINKS: "Shorts bağlantısı" };
const saatYazimi = s => { s = Math.round(s); const p = n => String(n).padStart(2, "0"); return s >= 3600 ? `${Math.floor(s / 3600)}:${p(Math.floor(s % 3600 / 60))}:${p(s % 60)}` : `${Math.floor(s / 60)}:${p(s % 60)}`; };
const yuzde = x => "%" + sayi(100 * x);
// Yayımlanan sürüm: uzunluğu YouTube'dakiyle tutan dosya.
const yayinDosyasi = o => o.videolar.find(v => v.sure && o.canli.sure && Math.abs(v.sure - o.canli.sure) <= Math.max(2, o.canli.sure * .01));
const seciliEgri = y => y.find(o => o.canli.id === S.egri) || [...y].sort((a, b) => (b.canli.analitik?.egri?.length || 0) - (a.canli.analitik?.egri?.length || 0) || (b.canli.izlenme || 0) - (a.canli.izlenme || 0))[0];
function egri(y) {
  const o = seciliEgri(y), a = o.canli.analitik, e = a?.egri || [], sure = o.canli.sure || 0, dosya = V.kare && yayinDosyasi(o);
  const n = dosya ? (dosya.boy > dosya.en ? 12 : 8) : 0, ust = Math.max(1, ...e.map(p => p[1]));
  const sec = `<select data-egri aria-label="Video">${y.map(v => `<option value="${esc(v.canli.id)}" ${v === o ? "selected" : ""}>${esc(v.canli.baslik)}</option>`).join("")}</select>`;
  const serit = n ? `<div class="serit ${dosya.boy > dosya.en ? "dikey" : ""}">${Array.from({ length: n }, (_, i) => `<img loading="lazy" alt="" src="/kare/${dosya.id}?an=${(sure * (i + .5) / n).toFixed(1)}">`).join("")}</div>` : "";
  const nokta = e.map(([x, d]) => `${(1000 * x).toFixed(1)},${(200 - 200 * d / ust).toFixed(1)}`).join(" ");
  let cumle = "";
  if (e.length > 9) {
    const g = n || 8, deger = x => e.reduce((b, p) => Math.abs(p[0] - x) < Math.abs(b[0] - x) ? p : b)[1];
    const k = Array.from({ length: g }, (_, i) => [i / g, (i + 1) / g, deger(i / g), deger((i + 1) / g)]).sort((p, q) => (q[2] - q[3]) - (p[2] - p[3]))[0];
    if (k[2] > k[3]) cumle = `<p class="ozetCumle">En büyük kayıp <b>${saatYazimi(k[0] * sure)} ile ${saatYazimi(k[1] * sure)}</b> arasında: ${yuzde(k[2])} → ${yuzde(k[3])}.</p>`;
  }
  const kap = V.kanallar[o.kanal].youtube;
  const neden = !kap.bagli ? "Eğri, kanal bağlanınca gelir." : kap.analitikHata ? "" : "YouTube bu video için henüz eğri vermiyor. İzlenme azken ve ilk günlerde boş kalır.";
  const cizim = e.length ? `<div class="alan2"><svg viewBox="0 0 1000 200" preserveAspectRatio="none" aria-hidden="true"><path d="M0 ${200 - 200 / ust}H1000M0 ${200 - 100 / ust}H1000"/><polygon points="${1000 * e[0][0]},200 ${nokta} 1000,200"/><polyline points="${nokta}"/></svg><small style="top:${100 - 100 / ust}%">%100</small><small style="top:${100 - 50 / ust}%">%50</small></div>
      <i class="cizgi"></i><input class="an" type="range" min="0" max="${e.length - 1}" value="${Math.min(S.an, e.length - 1)}" aria-label="Videodaki an">` : `<p class="bos">${neden}</p>`;
  const kaynak = a?.kaynak || [], kt = topla(kaynak, x => x[1]);
  const kunye = a && (a.ortYuzde != null || kaynak.length) ? `<div class="egriAlt">${a.ortYuzde != null ? rakamlar([
    ["Ortalama izlenen", "%" + sayi(a.ortYuzde), "videonun ne kadarı"], ["Ortalama süre", sureYaz(Math.round(a.ortSure || 0)) || "0", `${sureYaz(sure)} içinden`],
    ["Kazandırdığı abone", sayi(a.abone || 0), "bu videodan"]]) : ""}
    ${kaynak.length ? `<div><h3>Nereden geldiler</h3><table class="tablo">${kaynak.slice(0, 5).map(([t, k]) => `<tr><th scope="row">${esc(KAYNAK[t] || t)}</th><td>${cubuk(k, kaynak[0][1])}</td><td class="s">${yuzde(k / kt)}</td></tr>`).join("")}</table></div>` : ""}</div>
    <p class="ipucu">YouTube bu bölümü gecikmeli verir; son günler eksik olabilir ve toplam, güncel izlenmeyle tutmayabilir. Son okuma ${new Date(a.zaman * 1000).toLocaleString("tr", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}.</p>` : "";
  return `<section class="bolum egri" data-egri-kutu style="--n:${n}"><div class="bbas"><h2>İzleyici nerede gidiyor</h2>${sec}</div>${cumle}${e.length ? `<p class="okuma" aria-live="off"></p>` : ""}
    <div class="film ${e.length ? "" : "bosfilm"}">${serit}${cizim}</div>${e.length ? `<div class="eksen">${[0, .25, .5, .75, 1].map(x => `<small>${saatYazimi(x * sure)}</small>`).join("")}</div>` : ""}${kunye}</section>`;
}
function egriOku(i) {
  const y = hepsi().filter(o => o.canli && (!S.kanal || o.kanal === S.kanal)), o = seciliEgri(y), e = o.canli.analitik.egri;
  i = Math.max(0, Math.min(e.length - 1, i)); S.an = i;
  const [x, d] = e[i], m = `${saatYazimi(x * o.canli.sure)} anında izleyenlerin ${yuzde(d)} kadarı hâlâ izliyor.`;
  $(".egri .cizgi").style.left = 100 * x + "%"; $(".egri .okuma").textContent = m;
  const g = $(".egri .an"); g.value = i; g.setAttribute("aria-valuetext", m);
}
function makineler(r, l) {
  const bosOlan = l.filter(o => (basladiMi(o) || o.canli) && !o.render.length);
  const g = [...new Set(r.map(x => x.makine))].map(m => { const k = r.filter(x => x.makine === m); return { m, k, kare: topla(k, x => x.kare), sure: topla(k, x => x.sure), n: new Set(k.map(x => x.o)).size, sureli: k.filter(x => x.sure).length, hiz: hiz(k), kredi: topla(k, x => x.kredi) }; }).sort((a, b) => b.kare - a.kare);
  const enCok = Math.max(1, ...g.map(x => x.kare));
  return `<section class="bolum"><div class="bbas"><h2>Hangi makine ne kadar çizdi</h2></div>${g.length ? `<div class="kaydir"><table class="tablo"><thead><tr><th>Makine</th><th class="s">Video</th><th class="genis">Çizilen kare</th><th class="s">Süre</th><th class="s">Kare başına</th><th class="s">Kredi</th></tr></thead><tbody>
    ${g.map(x => `<tr><th scope="row"><button class="metinDugme" data-makine="${esc(x.m)}">${esc(x.m)}</button></th><td class="s">${x.n}</td><td>${cubuk(x.kare, enCok)}</td><td class="s">${x.sure ? sureYaz(x.sure) + `<small>${x.k.length} kaydın ${x.sureli} tanesi</small>` : yok}</td><td class="s">${x.hiz ? sayi(x.hiz, 1) + " sn" : yok}</td><td class="s">${x.kredi ? sayi(x.kredi, 2) : ""}</td></tr>`).join("")}</tbody></table></div>
    <p class="ipucu">Kare başına süre çizim ağırlığına ve çözünürlüğe bağlıdır; makineleri tek başına karşılaştırmaya yetmez.</p>` : `<p class="bos">Henüz çizim kaydı yok. Videoyu açıp Üretim bölümünden ya da ajanına <code>render</code> komutuyla ekletebilirsin.</p>`}
    ${bosOlan.length && g.length ? `<p class="ipucu">Makinesi yazılmamış: ${bosOlan.map(o => `<button data-ac ${kimlik(o)}>${esc(o.baslik)}</button>`).join(", ")}</p>` : ""}</section>`;
}
function stokCiz(s) {
  const tur = o => hazirMi(o) ? "h" : basladiMi(o) ? "u" : "b", ad = { h: "Hazır ya da yayında", u: "Filmi var, hazır değil", b: "Filmi yok" };
  return `<section class="bolum"><div class="bbas"><h2>Önümüzdeki 14 gün ne kadar hazır</h2><span class="aciklama">${Object.entries(ad).map(([t, a]) => `<small><i class="kutu ${t}"></i>${a}</small>`).join("")}</span></div>
    <p class="ozetCumle">${s.plan.length ? `Planlı ${s.plan.length} yayının ${s.hazir} tanesi hazır.` : "Planlı yayın yok."} ${s.bos ? `${s.bos} günde yayın yok.` : ""}</p>
    <div class="stok">${s.gunler.map(({ d, l }, i) => `<div class="${i ? "" : "bugun"}"><div class="yigin">${[...l].sort((a, b) => "buh".indexOf(tur(a)) - "buh".indexOf(tur(b))).map(o => `<button class="kutu ${tur(o)}" data-ac ${kimlik(o)} title="${esc(`${o.baslik}\n${kanalBul(o.kanal).ad}, ${saatYaz(yayinZamani(o))}\n${ad[tur(o)]}`)}" aria-label="${esc(`${gunYaz(d)}, ${o.baslik}: ${ad[tur(o)]}`)}"></button>`).join("")}</div><small><span>${d.toLocaleDateString("tr", { weekday: "short" })}</span>${d.getDate()}</small></div>`).join("")}</div></section>`;
}
const yas = o => (Date.now() - zamanCoz(o.canli.zaman)) / 3600000;
const VTABLO = [["Video", o => kucult(o.canli.baslik)], ["İzlenme", o => o.canli.izlenme, 1], ["Son 24 saat", o => o.canli.artis, 1], ["İlk 24 saat", o => o.canli.ilk24, 1], ["İlk 7 gün", o => o.canli.ilk7, 1], ["Beğeni", o => o.canli.begeni, 1], ["Yorum", o => o.canli.yorum, 1], ["Ort. izlenen", o => o.canli.analitik?.ortYuzde, 1], ["Yayında", o => -yas(o), 1]];
function izlenmeler(y) {
  const [i, yon] = S.vsira, d = VTABLO[i][1], enCok = Math.max(1, ...y.map(o => o.canli.izlenme || 0));
  const l = [...y].sort((a, b) => { const p = d(a), q = d(b); return p == null || q == null ? (p == null) - (q == null) : yon * (typeof p === "string" ? p.localeCompare(q, "tr") : p - q); });
  const gecen = o => { const s = yas(o); return s < 48 ? `${Math.max(0, Math.round(s))} saat` : `${Math.round(s / 24)} gün`; };
  const ilk = (o, ad, saat) => o.canli[ad] != null ? sayi(o.canli[ad]) : yas(o) < saat ? `<span class="yok">dolmadı</span>` : `<span class="yok" title="O sırada panel kapalıydı" aria-label="ölçülmedi">–</span>`;
  const de = n => n == null ? yok : sayi(n);
  return `<section class="bolum"><div class="bbas"><h2>YouTube'daki videolar</h2></div><div class="kaydir"><table class="tablo izl"><thead><tr>${VTABLO.map(([ad, , s], n) => `<th class="${n === 1 ? "genis" : s ? "s" : ""}" aria-sort="${n === i ? (yon > 0 ? "ascending" : "descending") : "none"}"><button data-vsirala="${n}">${ad}${n === i ? (yon > 0 ? " ↑" : " ↓") : ""}</button></th>`).join("")}</tr></thead><tbody>
    ${l.map(o => `<tr><th scope="row"><button data-ac ${kimlik(o)} style="${renk(o)}"><b>${esc(o.canli.baslik)}</b>${kanalYaz(o, sureYaz(o.canli.sure))}</button></th><td>${o.canli.izlenme == null ? yok : cubuk(o.canli.izlenme, enCok)}</td><td class="s">${o.canli.artis == null ? yok : (o.canli.artis < 0 ? "" : "+") + sayi(o.canli.artis)}</td><td class="s">${ilk(o, "ilk24", 24)}</td><td class="s">${ilk(o, "ilk7", 168)}</td><td class="s">${de(o.canli.begeni)}</td><td class="s">${de(o.canli.yorum)}</td><td class="s">${o.canli.analitik?.ortYuzde == null ? yok : "%" + sayi(o.canli.analitik.ortYuzde)}</td><td class="s">${gecen(o)}</td></tr>`).join("")}</tbody></table></div>
    <p class="ipucu">Eski video hep önde görünmesin diye ilk 24 saat ve ilk 7 gün sütunlarını karşılaştır. Panel izlenmeyi açıkken saatte bir kaydeder; uzun süre kapalı kalırsa o değer ölçülemez.</p></section>`;
}
function yayinSaatleri(y) {
  const g = {};
  y.forEach(o => { const s = zamanCoz(o.canli.zaman).getHours(), p = n => String(n % 24).padStart(2, "0") + ":00", saat = `${p(s)}–${p(s + 1)}`; (g[o.kanal + saat] ||= { o, saat, l: [] }).l.push(o); });
  const ort = (l, ad) => { const v = l.filter(o => o.canli[ad] != null); return v.length ? `${sayi(topla(v, o => o.canli[ad]) / v.length)}<small>${v.length} video</small>` : yok; };
  const s = Object.values(g).sort((a, b) => kanallar().indexOf(kanalBul(a.o.kanal)) - kanallar().indexOf(kanalBul(b.o.kanal)) || a.saat.localeCompare(b.saat));
  return `<section class="bolum"><div class="bbas"><h2>Hangi saat daha iyi</h2></div><div class="kaydir"><table class="tablo saatler"><thead><tr><th>Kanal</th><th class="s">Yayın saati</th><th class="s">Video</th><th class="s">İlk 24 saat, ortalama</th><th class="s">İlk 7 gün, ortalama</th></tr></thead><tbody>
    ${s.map(x => `<tr><th scope="row"><span class="kanal" style="${renk(x.o)}">${esc(kanalBul(x.o.kanal).ad)}</span></th><td class="s">${x.saat}</td><td class="s">${x.l.length}</td><td class="s">${ort(x.l, "ilk24")}</td><td class="s">${ort(x.l, "ilk7")}</td></tr>`).join("")}</tbody></table></div>
    <p class="ipucu">Aynı kanalın saatlerini karşılaştır. Her saatte en az 5 video ölçülmeden karar verme; daha azı tek bir videonun şansı olabilir.</p></section>`;
}
function kanalIzlenme() {
  if (kanallar().length < 2 || S.kanal) return "";
  return `<section class="bolum"><div class="bbas"><h2>Kanallar</h2></div><div class="kaydir"><table class="tablo"><thead><tr><th>Kanal</th><th class="s">Abone</th><th class="s">Yayında</th><th class="s">İzlenme</th><th class="s">Son 24 saat</th><th class="s">Beğeni</th></tr></thead><tbody>${kanallar().map(k => {
    const y = V.kanallar[k.id].ogeler.filter(o => o.canli), yt = V.kanallar[k.id].youtube, { olculen, n } = yeniGeldi(y), b = y.filter(o => o.canli.begeni != null);
    return `<tr><th scope="row"><button class="kanal" style="--k:${k.renk}" data-ist-kanal="${esc(k.id)}"><b>${esc(k.ad)}</b></button></th><td class="s">${yt.sayilar?.abone == null ? yok : sayi(yt.sayilar.abone)}</td><td class="s">${y.length}</td><td class="s">${sayi(topla(y, o => o.canli.izlenme))}</td><td class="s">${olculen.length ? "+" + sayi(n) : yok}</td><td class="s">${b.length ? sayi(topla(b, o => o.canli.begeni)) : yok}</td></tr>`;
  }).join("")}</tbody></table></div></section>`;
}
function kanalTablosu() {
  if (kanallar().length < 2 || S.kanal) return "";
  return `<section class="bolum"><div class="bbas"><h2>Kanallar</h2></div><div class="kaydir"><table class="tablo"><thead><tr><th>Kanal</th><th class="s">Yayında</th><th class="s">Hazır</th><th class="s">Filmi olan</th><th class="s">Bütün videolar</th><th class="s">Dosyalar</th><th>Sıradaki yayın</th></tr></thead><tbody>${kanallar().map(k => {
    const l = V.kanallar[k.id].ogeler, y = l.filter(o => o.canli), n = l.filter(o => !bittiMi(o) && o.tarih && zamanCoz(o.tarih) > new Date()).sort((a, b) => zamanCoz(a.tarih) - zamanCoz(b.tarih))[0];
    return `<tr><th scope="row"><button class="kanal" style="--k:${k.renk}" data-ist-kanal="${esc(k.id)}"><b>${esc(k.ad)}</b></button></th><td class="s">${y.length}</td><td class="s">${l.filter(o => hazirMi(o) && o.asama !== "yayinda").length}</td><td class="s">${l.filter(basladiMi).length}</td><td class="s">${l.length}</td><td class="s">${boyut(topla(l, o => topla(o.videolar, v => v.boyut)))}</td><td>${n ? esc(gunYaz(zamanCoz(n.tarih)) + " " + saatYaz(n.tarih)) : `<span class="yok">planlanmadı</span>`}</td></tr>`;
  }).join("")}</tbody></table></div></section>`;
}
const DOKUM = [["Video", o => kucult(o.baslik)], ["Makine", o => sonMakine(o)], ["Kare", o => topla(o.render, r => r.kare), 1], ["Çizim süresi", o => topla(o.render, r => r.sure), 1], ["Kare başına", o => hiz(o.render), 1], ["Uzunluk", uzunluk, 1], ["Görüntü", o => o.videolar[0]?.boy || 0, 1], ["Sürüm", o => o.videolar.length, 1], ["Boyut", o => topla(o.videolar, v => v.boyut), 1]];
function dokum(l) {
  const f = l.filter(o => basladiMi(o) || o.render.length || o.canli), [i, yon] = S.sira;
  if (!f.length) return "";
  const d = DOKUM[i][1]; f.sort((a, b) => { const x = d(a), y = d(b); return yon * (typeof x === "string" ? x.localeCompare(y, "tr") : x - y); });
  const satirlar = (o, g) => o.render.length ? o.render.map(r => `<span class="kat">${g(r) || yok}</span>`).join("") : yok;
  return `<section class="bolum"><div class="bbas"><h2>Video video üretim</h2><small>${sayi(f.length)} video. Çizgi, bilginin yazılmadığını gösterir.</small></div><div class="kaydir"><table class="tablo dokum"><thead><tr>${DOKUM.map(([ad, , s], n) => `<th class="${s ? "s" : ""}" aria-sort="${n === i ? (yon > 0 ? "ascending" : "descending") : "none"}"><button data-sirala="${n}">${ad}${n === i ? (yon > 0 ? " ↑" : " ↓") : ""}</button></th>`).join("")}</tr></thead><tbody>
    ${f.map(o => `<tr><th scope="row"><button data-ac ${kimlik(o)} style="${renk(o)}"><b>${esc(o.baslik)}</b>${kanalYaz(o, asamaBul(o.asama).ad)}</button></th><td>${satirlar(o, r => `${esc(r.makine)}${r.is ? ` <small>${esc(r.is)}</small>` : ""}`)}</td><td class="s">${satirlar(o, r => r.kare && sayi(r.kare))}</td><td class="s">${satirlar(o, r => sureYaz(r.sure))}</td><td class="s">${satirlar(o, r => r.sure && r.kare && sayi(r.sure / r.kare, 1) + " sn")}</td><td class="s">${sureYaz(uzunluk(o))}</td><td class="s">${goruntu(o.videolar[0])}</td><td class="s">${o.videolar.length || ""}</td><td class="s">${o.videolar.length ? boyut(topla(o.videolar, v => v.boyut)) : ""}</td></tr>`).join("")}</tbody></table></div></section>`;
}

function suzgec() {
  const p = [S.kanal && kanalBul(S.kanal).ad, S.asama && asamaBul(S.asama).ad, S.bekler && "Seni bekleyenler", S.ara && `“${S.ara}”`].filter(Boolean);
  return p.length ? `<div class="bbas"><h2>${esc(p.join(", "))}</h2><button class="metinDugme" data-is="suzgec-sil">Tümünü göster</button></div>` : "";
}

function yayinKarti(o, surukle) {
  const z = yayinZamani(o);
  return `<button class="yayin" ${kimlik(o)} data-ac style="${renk(o)}" ${surukle && !o.canli ? 'draggable="true"' : ""} title="${esc(kanalBul(o.kanal).ad)}"><small class="kanal ${gecikti(o) ? "gec" : ""}">${esc([saatYaz(z), gecikti(o) ? "gecikti" : asamaBul(o.asama).ad].filter(Boolean).join(", "))}</small><b>${esc(o.baslik)}</b></button>`;
}
function gunHaritasi(l) {
  const h = {};
  l.forEach(o => { const z = zamanCoz(yayinZamani(o)); if (z && !asamaBul(o.asama).kapali) (h[gunAnahtar(z)] ||= []).push(o); });
  Object.values(h).forEach(x => x.sort((a, b) => zamanCoz(yayinZamani(a)) - zamanCoz(yayinZamani(b))));
  return h;
}
function gunler() {
  const l = suz(true).filter(o => !S.kanal || o.kanal === S.kanal), h = gunHaritasi(l), bugun = new Date();
  const kutular = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(bugun.getFullYear(), bugun.getMonth(), bugun.getDate() + i);
    return `<div class="gun ${i ? "" : "bugun"} ${h[gunAnahtar(d)] ? "" : "bosgun"}"><h3>${i ? gunYaz(d) : "Bugün"}</h3>${(h[gunAnahtar(d)] || []).map(o => yayinKarti(o)).join("")}</div>`;
  }).join("");
  const gec = l.filter(o => gecikti(o) && o.tarih.slice(0, 10) < gunAnahtar(bugun));
  return `<section class="bolum"><div class="bbas"><h2>Önümüzdeki 7 gün</h2></div>${gec.length ? `<div class="uyari">Hedef tarihi geçti: ${gec.map(o => `<button class="metinDugme" data-ac ${kimlik(o)}>${esc(o.baslik)}</button>`).join(", ")}</div>` : ""}<div class="gunler">${kutular}</div></section>`;
}

function satir(o) {
  const z = zamanCoz(yayinZamani(o)), k = kanalBul(o.kanal);
  const ek = o.canli?.izlenme != null ? `${o.canli.izlenme.toLocaleString("tr")} izlenme` : o.asama === "yayinda" && !o.canli && k.youtube ? (o.youtube ? "YouTube'da görülmedi" : "YouTube bağlantısı eksik") : "";
  return `<div class="satir ${acik && acik.kanal === o.kanal && acik.no === o.no ? "acik" : ""}" ${kimlik(o)} data-ac style="${renk(o)}">${kapak(o)}<span class="no">${esc(o.etiket)}</span>
    <button class="bas"><b>${esc(o.baslik)}</b>${kanalYaz(o, [sureYaz(uzunluk(o)), sonMakine(o), ek].filter(Boolean).join(", "))}</button><span class="notu">${esc(o.notu)}</span>
    <span class="zaman ${gecikti(o) ? "gec" : ""}">${z ? esc(gunYaz(z)) + "<br>" + esc(saatYaz(yayinZamani(o))) : ""}</span><span class="durumu"><i class="nokta"></i>${asamaSecici(o)}</span></div>`;
}
const asamaSecici = o => `<select class="asama" data-asama-sec aria-label="Aşama: ${esc(o.baslik)}">${asamalar().map(a => `<option value="${esc(a.id)}" ${a.id === o.asama ? "selected" : ""}>${esc(a.ad)}</option>`).join("")}</select>`;

function liste() {
  const l = suz();
  if (!l.length) return `<p class="bos">${hepsi().length ? "Bu süzgece uyan video yok." : "Henüz video bulunamadı. Ayarlar'da kanalın senaryo ve video yollarını yazıp Dene'ye bas."}</p>`;
  const kanala = V.ayar.gorunum.grup === "kanal";
  // Aşamaya göre: yayına en yakın olan üstte, kapalı aşamalar en altta.
  const gr = kanala ? kanallar() : [...asamalar()].reverse().sort((a, b) => !!a.kapali - !!b.kapali);
  const secili = S.ara || S.asama || S.bekler;
  return `<div class="${V.ayar.gorunum.kapak ? "" : "kapaksiz"}">` + gr.map(g => {
    const ic = sirala(l.filter(o => (kanala ? o.kanal : o.asama) === g.id));
    if (!ic.length) return "";
    const ac = S.gruplar[g.id] ?? (secili || (!g.kapali && ic.length <= 25)), sinir = S.daha[g.id] ? 1e9 : 40;
    return `<details class="grup" data-grup="${esc(g.id)}" ${ac ? "open" : ""}><summary style="--a:${g.renk}"><i class="nokta"></i>${esc(g.ad)}<span>${ic.length}</span></summary>
      <div>${ic.slice(0, sinir).map(satir).join("")}${ic.length > sinir ? `<button class="daha" data-daha="${esc(g.id)}">Kalan ${ic.length - sinir} videoyu göster</button>` : ""}</div></details>`;
  }).join("") + "</div>";
}

function pano() {
  const l = suz();
  return `<div class="pano">` + asamalar().filter(a => !S.asama || a.id === S.asama).map(a => {
    const ic = sirala(l.filter(o => o.asama === a.id)), sinir = S.daha[a.id] ? 1e9 : 10;
    return `<section class="kolon" data-birak-asama="${esc(a.id)}"><h2 style="--a:${a.renk}"><i class="nokta"></i>${esc(a.ad)}<span>${ic.length}</span></h2>` +
      ic.slice(0, sinir).map(o => `<button class="kart" draggable="true" data-ac ${kimlik(o)} style="${renk(o)}">${o.videolar.length || o.gorsel ? kapak(o) : ""}<b>${esc(o.etiket)} ${esc(o.baslik)}</b>${kanalYaz(o, yayinZamani(o) && gunYaz(zamanCoz(yayinZamani(o))) + " " + saatYaz(yayinZamani(o)))}</button>`).join("") +
      (ic.length > sinir ? `<button class="daha" data-daha="${esc(a.id)}">${ic.length - sinir} video daha</button>` : "") + `</section>`;
  }).join("") + `</div>`;
}

function takvim() {
  const h = gunHaritasi(suz()), bas = new Date(ay); bas.setDate(1 - (ay.getDay() + 6) % 7);
  const bugun = gunAnahtar(new Date());
  const son = new Date(ay.getFullYear(), ay.getMonth() + 1, 0), hafta = Math.ceil(((ay.getDay() + 6) % 7 + son.getDate()) / 7);
  const gun = Array.from({ length: hafta * 7 }, (_, i) => {
    const d = new Date(bas.getFullYear(), bas.getMonth(), bas.getDate() + i), a = gunAnahtar(d);
    return `<div class="gun ${d.getMonth() === ay.getMonth() ? "" : "dis"} ${a === bugun ? "bugun" : ""}" data-birak-gun="${a}"><h3>${a === bugun ? "Bugün, " : ""}${d.getDate()}</h3>${(h[a] || []).map(o => yayinKarti(o, true)).join("")}</div>`;
  }).join("");
  return `<div class="ay"><h2>${ay.toLocaleDateString("tr", { month: "long", year: "numeric" })}</h2><button class="dugme" data-ay="-1">Önceki ay</button><button class="dugme" data-ay="1">Sonraki ay</button></div>
    <div class="kaydir"><div class="takvim">${["Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi", "Pazar"].map(g => `<strong>${g}</strong>`).join("")}${gun}</div></div>`;
}

// ---------- çekmece ----------
let metinSira = 0, calan = null;
const renderSatiri = (r = {}, i = -1) => `<div class="render" data-r="${i}"><label>Makine<input data-rf="makine" list="makineAdlari" value="${esc(r.makine)}"></label><label>Sürüm<input data-rf="is" value="${esc(r.is)}"></label><label>Kare<input data-rf="kare" type="number" min="1" value="${r.kare || ""}"></label><label>Dakika<input data-rf="sure" type="number" min="0" step="any" value="${r.sure ? +(r.sure / 60).toFixed(2) : ""}"></label><label>Kredi<input data-rf="kredi" type="number" min="0" step="any" value="${r.kredi || ""}"></label><button class="metinDugme" data-is="render-sil">Sil</button>${r.not ? `<small>${esc(r.not)}</small>` : ""}</div>`;
function renderOku(o) {
  return [...document.querySelectorAll("#cekmece .render")].map(d => {
    const eski = o.render[+d.dataset.r] || {}, a = Object.fromEntries([...d.querySelectorAll("[data-rf]")].map(x => [x.dataset.rf, x.value.trim()]));
    return { ...a, sure: a.sure ? +a.sure * 60 : "", ...(eski.not ? { not: eski.not } : {}) };
  }).filter(r => r.makine);
}
async function cekmeceAc(a) {
  await bosalt();
  acik = a; metinSira = 0; calan = null; $("#cekmece").dataset.icerik = "";
  cekmeceCiz(); document.querySelectorAll(".satir").forEach(s => s.classList.toggle("acik", s.dataset.no === a.no && s.dataset.kanal === a.kanal));
  $("#cekmece").scrollTop = 0; $("#cekmece [data-is=kapat]")?.focus();
}
async function cekmeceKapat() {
  await bosalt();
  const a = acik; acik = null; $("#cekmece").hidden = true; $("#cekmece").innerHTML = ""; $("#cekmece").dataset.icerik = "";
  document.querySelectorAll(".satir.acik").forEach(s => s.classList.remove("acik"));
  if (a) document.querySelector(`main [data-kanal="${CSS.escape(a.kanal)}"][data-no="${CSS.escape(a.no)}"]`)?.focus();
}
function cekmeceCiz() {
  const o = ogeBul(acik), c = $("#cekmece");
  if (!o) return cekmeceKapat();
  const iz = JSON.stringify([o, metinSira, calan, asamalar()]);
  if (c.dataset.icerik === iz) return;   // değişiklik yoksa oynayan videoyu bozma
  c.dataset.icerik = iz;
  const eskiVideo = $("video", c), vid = o.videolar.find(v => v.id === calan) || o.videolar[0], k = kanalBul(o.kanal);
  const kaynak = { elle: "Aşamayı panelde sen seçtin.", notlar: `Aşama notlardan geliyor: “${o.durumMetni}”.`, dosyalar: "Aşama, bulunan dosyalardan tahmin edildi.", youtube: "Video YouTube'da herkese açık." }[o.asamaKaynagi];
  c.style.cssText = renk(o); c.dataset.kanal = o.kanal; c.dataset.no = o.no; c.hidden = false;
  const kay = c.scrollTop;
  c.innerHTML = `<div class="cbas"><div>${kanalYaz(o, o.etiket)}<textarea rows="1" data-alan="baslik" aria-label="Başlık">${esc(o.baslik)}</textarea></div><button class="dugme" data-is="kapat">Kapat</button></div>
  <div class="cic">${vid ? `<video controls preload="metadata" ${V.kare ? `poster="/kare/${vid.id}"` : ""} src="/dosya/${vid.id}"></video>` : ""}
    <div class="adimlar" role="group" aria-label="Aşama">${asamalar().map(a => `<button style="--a:${a.renk}" data-asama="${esc(a.id)}" aria-pressed="${a.id === o.asama}"><i class="nokta"></i>${esc(a.ad)}</button>`).join("")}</div>
    <p class="ipucu">${esc(kaynak)} ${o.asamaKaynagi === "elle" ? `<button data-is="otomatik">Otomatiğe dön (${esc(asamaBul(o.otomatikAsama).ad)})</button>` : ""}</p>
    <div class="ikili"><label class="alan"><span>Hedef yayın zamanı</span><input type="datetime-local" data-alan="tarih" value="${o.tarih ? esc(o.tarih.length === 10 ? o.tarih + "T00:00" : o.tarih.slice(0, 16)) : ""}"></label>
    <label class="alan"><span>YouTube bağlantısı</span><input type="url" data-alan="youtube" value="${esc(o.youtube)}" placeholder="https://youtu.be/…"></label></div>
    <p class="ipucu">${o.canli ? `<a href="${esc(o.canli.url)}" target="_blank" rel="noopener">${esc(o.canli.baslik)}</a>, ${zamanCoz(o.canli.zaman).toLocaleDateString("tr", { day: "numeric", month: "long" })}${o.canli.izlenme != null ? `, ${o.canli.izlenme.toLocaleString("tr")} izlenme` : ""}` : o.tarihElle ? "Tarihi panelde sen verdin." : o.tarih ? "Tarih yayın planı notundan geliyor." : ""}</p>
    <label class="alan"><span>Not</span><textarea data-alan="not">${esc(o.notu)}</textarea></label>
    ${o.videolar.length ? `<h3>Videolar</h3>` + o.videolar.map(v => `<div class="dosya ${v === vid ? "calan" : ""}"><span>${esc(v.ad)}</span><small>${new Date(v.zaman * 1000).toLocaleString("tr", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}, ${boyut(v.boyut)}</small><button data-izle="${v.id}">İzle</button><button data-goster="${v.id}">Klasörde göster</button></div>`).join("") : ""}
    ${o.videolar.length || o.render.length || o.canli ? `<h3>Üretim</h3><p class="ipucu">${[uzunluk(o) && "Uzunluk " + sureYaz(uzunluk(o)), vid?.boy && goruntu(vid), vid?.kare && sayi(vid.kare) + " kare", vid?.kare && vid.sure && sayi(vid.kare / vid.sure) + " kare/sn"].filter(Boolean).join(", ")}</p>
    <div class="renderler">${o.render.map(renderSatiri).join("")}</div><button class="metinDugme" data-is="render-ekle">Çizim kaydı ekle</button><datalist id="makineAdlari">${[...new Set(isKaydi(hepsi()).map(r => r.makine))].map(m => `<option value="${esc(m)}">`).join("")}</datalist>` : ""}
    ${o.senaryolar.length ? `<h3>Senaryo</h3><div class="sekmeler">${o.senaryolar.map((s, i) => `<button class="dugme" data-metin="${i}" aria-pressed="${i === metinSira}">${esc(s.ad)}</button>`).join("")}<button class="dugme" data-goster="${o.senaryolar[metinSira]?.id}">Klasörde göster</button></div><div class="metin" id="metin">Yükleniyor…</div>` : ""}
    ${!o.videolar.length && !o.senaryolar.length ? `<p class="bos">Bu video için henüz senaryo ya da video dosyası bulunmadı.</p>` : ""}
    ${o.gecmis.length ? `<h3>Aşama geçmişi</h3><ul class="gecmis">${[...o.gecmis].reverse().map(g => `<li>${zamanCoz(g.zaman).toLocaleString("tr", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}: ${esc(g.asama === "otomatik" ? "Otomatik" : asamaBul(g.asama).ad)}</li>`).join("")}</ul>` : ""}</div>`;
  // Aynı video yeniden çizildiyse oynatıcıyı koru.
  const yeni = $("video", c);
  if (eskiVideo && yeni && eskiVideo.src === yeni.src) { const p = eskiVideo.currentTime, oynuyor = !eskiVideo.paused; yeni.replaceWith(eskiVideo); eskiVideo.currentTime = p; if (oynuyor) eskiVideo.play().catch(() => {}); }
  c.scrollTop = kay;
  const s = o.senaryolar[metinSira];
  if (s) fetch("/metin/" + s.id).then(r => r.ok ? r.text() : "Dosya okunamadı.").then(t => { if ($("#metin") && ogeBul(acik)?.senaryolar[metinSira]?.id === s.id) { $("#metin").innerHTML = markdown(t, s.id); c.scrollTop = kay; } });
}

// Senaryo notları için küçük Markdown okuyucu; metin önce kaçırılır, sonra biçimlenir.
function markdown(t, id) {
  t = t.replace(/^\uFEFF?---\r?\n[\s\S]*?\r?\n---\r?\n/, "").replace(/\r/g, "");
  const gorsel = ad => /^https?:/.test(ad) ? "" : `<img loading="lazy" alt="" src="/gorsel/${id}?ad=${encodeURIComponent(ad)}">`;
  const ic = s => esc(s)
    .replace(/!\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g, (_, a) => gorsel(a)).replace(/!\[[^\]]*\]\(([^)\s]+)\)/g, (_, a) => gorsel(a))
    .replace(/\[\[(?:[^\]|]*\|)?([^\]]+)\]\]/g, "$1")
    .replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>')
    .replace(/`([^`]+)`/g, "<code>$1</code>").replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>").replace(/(^|[^*\w])\*([^*\s][^*]*)\*/g, "$1<i>$2</i>");
  const L = t.split("\n"), c = []; let i = 0;
  const hucre = s => s.trim().replace(/^\||\|$/g, "").split(/(?<!\\)\|/).map(x => ic(x.trim().replace(/\\\|/g, "|")));
  while (i < L.length) {
    const s = L[i]; let m;
    if (!s.trim()) { i++; continue; }
    if (/^\s*```/.test(s)) { const b = []; i++; while (i < L.length && !/^\s*```/.test(L[i])) b.push(L[i++]); i++; c.push(`<pre>${esc(b.join("\n"))}</pre>`); continue; }
    if ((m = s.match(/^(#{1,6})\s+(.*)/))) { const n = Math.min(m[1].length, 4); c.push(`<h${n}>${ic(m[2])}</h${n}>`); i++; continue; }
    if (/^\s*\|/.test(s)) { const b = []; while (i < L.length && /^\s*\|/.test(L[i])) b.push(L[i++]);
      const bas = b.length > 1 && /^[\s|:\-]+$/.test(b[1]); c.push(`<div class="t"><table>${b.filter((_, j) => !(bas && j === 1)).map((r, j) => `<tr>${hucre(r).map(h => bas && !j ? `<th>${h}</th>` : `<td>${h}</td>`).join("")}</tr>`).join("")}</table></div>`); continue; }
    if (/^\s*([-*+]|\d+[.)])\s+/.test(s)) { const sayi = /^\s*\d/.test(s), b = []; while (i < L.length && /^\s*([-*+]|\d+[.)])\s+/.test(L[i])) b.push(`<li>${ic(L[i++].replace(/^\s*([-*+]|\d+[.)])\s+/, ""))}</li>`); c.push(sayi ? `<ol>${b.join("")}</ol>` : `<ul>${b.join("")}</ul>`); continue; }
    if (/^>/.test(s)) { const b = []; while (i < L.length && /^>/.test(L[i])) b.push(ic(L[i++].replace(/^>\s?/, ""))); c.push(`<blockquote>${b.join("<br>")}</blockquote>`); continue; }
    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(s)) { c.push("<hr>"); i++; continue; }
    const b = [ic(s)]; i++; while (i < L.length && L[i].trim() && !/^(#{1,6}\s|\s*\||\s*[-*+]\s|\s*\d+[.)]\s|>|\s*```)/.test(L[i])) b.push(ic(L[i++])); c.push(`<p>${b.join("<br>")}</p>`);
  }
  return c.join("");
}

// ---------- ayarlar ----------
let T = null; // düzenlenen taslak
const kaynakAlanlari = [
  ["senaryolar", "Senaryo dosyaları", "~/Belgeler/kanalim/senaryolar/{no}-*.md", "Numaranın geldiği yere {no} yaz. * herhangi bir ad, ** alt klasörler demektir. Her satıra bir yol."],
  ["videolar", "Video dosyaları", "~/Videolar/kanalim/bolum-{no}/**/*.mp4", "Aynı kural. Her satıra bir yol."],
  ["haric", "Atlanacak yollar", "/eski/", "Yolunda bu yazı geçen dosyalar görünmez. İsteğe bağlı."],
  ["tablo", "Durum tablosu", "~/Belgeler/kanalim/durum.md", "No, Konu ve Durum sütunları olan bir Markdown tablosu. İsteğe bağlı."],
  ["takvim", "Yayın takvimi", "~/Belgeler/kanalim/takvim.md", "Tarih ve No (ya da Bölüm) sütunları olan bir Markdown tablosu. İsteğe bağlı."]];
function ayarAc(yeniKanal) {
  T = JSON.parse(JSON.stringify(V.ayar)); if (T.gorunum.gorunum === "istatistik") T.gorunum.gorunum = "izlenme"; if (yeniKanal) kanalEkle(); ayarCiz(); $("#pencere").showModal();
}
function kanalEkle() {
  const renkler = ["#2f77b5", "#b5475f", "#5f7a2e", "#8a5bb0", "#b0701a", "#16808f"];
  T.kanallar.push({ id: "k" + Date.now().toString(36), ad: "", renk: renkler[T.kanallar.length % 6], youtube: "", saat: "", senaryolar: [], videolar: [], haric: [], yeni: true });
}
function ayarCiz() {
  const g = T.gorunum, p = $("#pencere"), kay = p.scrollTop, acikKart = [...p.querySelectorAll(".kkart[open]")].map(x => x.dataset.i);
  const sec = (ad, etiket, l) => `<label class="alan"><span>${etiket}</span><select data-g="${ad}">${l.map(([d, y]) => `<option value="${d}" ${g[ad] === d ? "selected" : ""}>${y}</option>`).join("")}</select></label>`;
  const kutu = (ad, etiket) => `<label class="onay"><input type="checkbox" data-g="${ad}" ${g[ad] ? "checked" : ""}> ${etiket}</label>`;
  const say = id => hepsi().filter(o => o.asama === id).length;
  const pencere = /Win/.test(navigator.platform);
  p.innerHTML = `<div class="pbas"><h2>Ayarlar</h2></div><div class="pic">
    <h3>Görünüm</h3><div class="ikili"><label class="alan"><span>Panelin adı</span><input data-ad value="${esc(T.ad)}"></label>
    ${sec("tema", "Tema", [["sistem", "Bilgisayarla aynı"], ["acik", "Açık"], ["koyu", "Koyu"]])}${sec("gorunum", "Açılış ekranı", [["ozet", "Genel bakış"], ["liste", "Liste"], ["pano", "Pano"], ["takvim", "Takvim"], ["izlenme", "İzlenme"], ["uretim", "Üretim"]])}
    ${sec("grup", "Listeyi grupla", [["asama", "Aşamaya göre"], ["kanal", "Kanala göre"]])}${sec("yogunluk", "Satır aralığı", [["rahat", "Rahat"], ["sik", "Sık"]])}</div><div class="ust4">
    ${kutu("masa", "Sıradaki yayını ve seni bekleyenleri göster")}${kutu("surec", "Süreç tablosunu göster")}${kutu("gunler", "Önümüzdeki 7 günü göster")}${kutu("kapak", "Kapak karelerini göster")}${kutu("youtubeOtomatik", "YouTube'daki yayınları yarım saatte bir kontrol et")}</div>
    <h3>Kanallar</h3>${T.kanallar.map((k, i) => `<details class="kkart" data-i="${i}" ${k.yeni || acikKart.includes(String(i)) ? "open" : ""}><summary>${esc(k.ad || "Yeni kanal")}</summary><div>
      <div class="ikili"><label class="alan"><span>Kanal adı</span><input data-k="ad" value="${esc(k.ad)}"></label><label class="alan"><span>Renk</span><input type="color" data-k="renk" value="${esc(k.renk)}"></label>
      <label class="alan"><span>YouTube adresi</span><input data-k="youtube" value="${esc(k.youtube)}" placeholder="@kullaniciadi"></label><label class="alan"><span>Olağan yayın saati</span><input type="time" data-k="saat" value="${esc(k.saat)}"></label></div>
      ${kaynakAlanlari.map(([ad, etiket, ornek, acikla]) => { const cok = Array.isArray(k[ad]) || ["senaryolar", "videolar", "haric"].includes(ad), d = cok ? (k[ad] || []).join("\n") : k[ad] || ""; const o = pencere ? ornek.replace("~", "C:\\Users\\adin").replace(/\//g, ad === "haric" ? "/" : "\\") : ornek;
        return `<div class="alan"><span>${etiket}</span><div class="yolsatir">${cok ? `<textarea rows="2" data-k="${ad}" aria-label="${etiket}" placeholder="${esc(o)}">${esc(d)}</textarea>` : `<input data-k="${ad}" aria-label="${etiket}" value="${esc(d)}" placeholder="${esc(o)}">`}${ad === "haric" ? "" : `<button class="dugme" data-dene="${ad}">Dene</button>`}</div><p class="ipucu" data-sonuc="${ad}">${acikla}</p></div>`; }).join("")}
      <p class="ust4"><button class="metinDugme" data-kanal-sil>Kanalı panelden kaldır</button> <span class="ipucu">Dosyalarına dokunulmaz.</span></p></div></details>`).join("")}
    <p class="ust4"><button class="dugme" data-is="kanal-satiri">Kanal ekle</button></p>
    <h3>Aşamalar</h3><p class="ipucu">Sıra, videonun izlediği yoldur. İçinde video olan aşama silinemez.</p>${T.asamalar.map((a, i) => `<div class="asatir" data-i="${i}"><input type="color" data-a="renk" value="${esc(a.renk)}" aria-label="Renk"><input type="text" data-a="ad" value="${esc(a.ad)}" aria-label="Aşama adı"><label><input type="checkbox" data-a="bekler" ${a.bekler ? "checked" : ""}> Beni bekler</label><label><input type="checkbox" data-a="kapali" ${a.kapali ? "checked" : ""}> Kapalı iş</label>
      <button class="kucuk" data-tasi="-1" aria-label="Yukarı taşı" ${i ? "" : "disabled"}>↑</button><button class="kucuk" data-tasi="1" aria-label="Aşağı taşı" ${i < T.asamalar.length - 1 ? "" : "disabled"}>↓</button><button class="kucuk" data-asama-sil ${say(a.id) || a.id === "yayinda" ? "disabled" : ""}>Sil</button></div>`).join("")}
    <p class="ust4"><button class="dugme" data-is="asama-ekle">Aşama ekle</button></p></div>
    <div class="palt"><button class="dugme" data-is="vazgec">Vazgeç</button><button class="dugme birincil" data-is="ayar-kaydet">Kaydet</button></div>`;
  p.scrollTop = kay;
}
$("#pencere").addEventListener("input", e => {
  const el = e.target, d = el.type === "checkbox" ? el.checked : el.value, i = el.closest("[data-i]")?.dataset.i;
  if ("ad" in el.dataset) T.ad = d;
  else if (el.dataset.g) T.gorunum[el.dataset.g] = d;
  else if (el.dataset.a) T.asamalar[i][el.dataset.a] = d;
  else if (el.dataset.k) { T.kanallar[i][el.dataset.k] = el.tagName === "TEXTAREA" ? d.split("\n").map(x => x.trim()).filter(Boolean) : d; if (el.dataset.k === "ad") el.closest("details").querySelector("summary").textContent = d || "Yeni kanal"; }
});
$("#pencere").addEventListener("click", e => {
  const b = e.target.closest("button"); if (!b) return;
  const i = +b.closest("[data-i]")?.dataset.i;
  if (b.dataset.is === "vazgec") return $("#pencere").close();
  if (b.dataset.is === "ayar-kaydet") return dene(async () => {
    T.ad = T.ad.trim() || "YouTube paneli"; T.kanallar.forEach(k => delete k.yeni);
    const yt = JSON.stringify(T.kanallar.map(k => k.youtube)) !== JSON.stringify(V.ayar.kanallar.map(k => k.youtube));
    V = await istek("/api/ayar", T); S.gorunum = T.gorunum.gorunum;
    if (S.kanal && !kanalBul(S.kanal)) S.kanal = null; if (S.asama && !asamalar().some(a => a.id === S.asama)) S.asama = null;
    $("#pencere").close(); ciz(); bildir("Ayarlar kaydedildi."); if (yt) youtubeYenile();
  });
  if (b.dataset.dene) return dene(async () => {
    const k = T.kanallar[i], ad = b.dataset.dene, l = Array.isArray(k[ad]) ? k[ad] : [k[ad] || ""], c = [];
    for (const yol of l.length ? l : [""]) c.push((await istek("/api/dene", { tur: ad, yol, haric: k.haric })).mesaj);
    b.closest(".alan").querySelector("[data-sonuc]").textContent = c.join(" · ");
  });
  if (b.dataset.is === "kanal-satiri") kanalEkle();
  else if (b.dataset.is === "asama-ekle") T.asamalar.splice(-1, 0, { id: "a" + Date.now().toString(36), ad: "Yeni aşama", renk: "#5b7083" });
  else if ("kanalSil" in b.dataset) T.kanallar.splice(i, 1);
  else if ("asamaSil" in b.dataset) T.asamalar.splice(i, 1);
  else if (b.dataset.tasi) { const y = i + +b.dataset.tasi;[T.asamalar[i], T.asamalar[y]] = [T.asamalar[y], T.asamalar[i]]; }
  else return;
  ayarCiz();
});

// ---------- olaylar ----------
const youtubeYenile = () => dene(async () => {
  const b = $("#yenile"); if (b) { b.disabled = true; b.textContent = "YouTube'a bakılıyor…"; }
  try { V = await istek("/api/youtube", {}); bildir("YouTube bilgisi yenilendi."); } finally { ciz(); }
});
dar.addEventListener("change", () => V && ciz());
$("#ayarlar").onclick = () => V && ayarAc();
$("#ara").oninput = e => { S.ara = e.target.value.trim(); if (S.ara && ["ozet", "izlenme", "uretim"].includes(S.gorunum)) S.gorunum = "liste"; if (V) ciz(); };
$("#gorunumler").onclick = e => { const g = e.target.dataset.gorunum; if (g && V) { S.gorunum = g; ciz(); scrollTo(0, 0); } };

document.addEventListener("click", e => {
  const el = e.target;
  if (el.closest("select,#pencere,a")) return;
  const b = el.closest("button"), d = b?.dataset || {};
  if (d.is === "kanal-ekle") return ayarAc(true);
  if (d.is === "izlenme") { S.gorunum = "izlenme"; S.kanal = null; ciz(); return scrollTo(0, 0); }
  if ("istKanal" in d) { S.kanal = d.istKanal || null; return ciz(); }
  if (d.bagla) return dene(async () => { V = await istek("/api/bagla", { kanal: d.bagla }); ciz(); bildir("Tarayıcıda izin sayfası açılıyor."); baglantiBekle(); });
  if (d.vsirala) { const n = +d.vsirala; S.vsira = S.vsira[0] === n ? [n, -S.vsira[1]] : [n, VTABLO[n][2] ? -1 : 1]; return ciz(); }
  if (d.sirala) { const n = +d.sirala; S.sira = S.sira[0] === n ? [n, -S.sira[1]] : [n, DOKUM[n][2] ? -1 : 1]; return ciz(); }
  if (d.makine) { S.gorunum = "liste"; S.ara = $("#ara").value = d.makine; ciz(); return scrollTo(0, 0); }
  if (d.is === "render-ekle") { $("#cekmece .renderler").insertAdjacentHTML("beforeend", renderSatiri()); return $("#cekmece .render:last-child input").focus(); }
  if (d.is === "render-sil") { const o = ogeBul(acik); b.closest(".render").remove(); return void (async () => { if (await kaydet(o, { render: renderOku(o) }, "Çizim kaydı silindi.")) cekmeceCiz(); })(); }
  if (d.is === "suzgec-sil") { S.kanal = S.asama = null; S.bekler = false; S.ara = $("#ara").value = ""; return ciz(); }
  if (d.is === "bekleyenler") { S.gorunum = "liste"; S.bekler = true; S.asama = S.kanal = null; ciz(); return scrollTo(0, 0); }
  if (b?.id === "yenile") return youtubeYenile();
  if (d.is === "kapat") return cekmeceKapat();
  if (d.secKanal || d.secAsama) {
    const k = d.secKanal || null, a = d.secAsama || null, ayni = S.kanal === k && S.asama === a;
    S.kanal = ayni ? null : k; S.asama = ayni ? null : a; if (S.gorunum === "ozet") { S.gorunum = "liste"; ciz(); return scrollTo(0, 0); } return ciz();
  }
  if (d.daha) { S.daha[d.daha] = true; return ciz(); }
  if (d.ay) { ay = new Date(ay.getFullYear(), ay.getMonth() + +d.ay, 1); return ciz(); }
  if (d.goster) return dene(() => istek("/api/goster", { id: d.goster }));
  if (d.izle) { calan = d.izle; cekmeceCiz(); $("#cekmece").scrollTop = 0; return void $("#cekmece video").play().catch(() => {}); }
  if (d.metin) { metinSira = +d.metin; return cekmeceCiz(); }
  if (d.asama || d.is === "otomatik") { const o = ogeBul(acik); return void (async () => { await bosalt(); b.blur(); if (await kaydet(o, { asama: d.asama || "" })) cekmeceCiz(); })(); }
  const h = el.closest("[data-ac]"); if (h) cekmeceAc(adresOku(h));
});
function baglantiBekle() {
  setTimeout(async () => { await yukle(); if (V && kanallar().some(k => V.kanallar[k.id].youtube.baglanti.bekliyor)) baglantiBekle(); }, 3000);
}
document.addEventListener("pointermove", e => { const g = e.target.closest?.(".egri .an"); if (g) { const r = g.getBoundingClientRect(); egriOku(Math.round((e.clientX - r.left) / r.width * (+g.max + 1)) - 1); } });
document.addEventListener("input", e => { if (e.target.matches(".egri .an")) egriOku(+e.target.value); });
document.addEventListener("toggle", e => { if (e.target.dataset?.grup) S.gruplar[e.target.dataset.grup] = e.target.open; }, true);
document.addEventListener("change", e => {
  const el = e.target;
  if ("egri" in el.dataset) { S.egri = el.value; S.an = 0; el.blur(); return ciz(); }
  if ("asamaSec" in el.dataset) { const o = ogeBul(adresOku(el)); kaydet(o, { asama: el.value }, `${o.baslik}: ${asamaBul(el.value).ad}`); }
  if (el.dataset.eslestir && el.value) {
    const yeni = el.value.startsWith("yeni:"), no = yeni ? el.value.slice(5) : el.value, y = V.kanallar[el.dataset.kanal].eslesmeyen.find(x => x.url === el.dataset.eslestir);
    kaydet({ kanal: el.dataset.kanal, no }, { youtube: y.url, asama: "yayinda", ...(yeni ? { baslik: y.baslik } : {}) }, "Eşleştirildi.");
  }
});
$("#cekmece").addEventListener("change", e => { const o = ogeBul(acik); if (o && e.target.dataset.rf && e.target.closest(".render").querySelector("[data-rf=makine]").value.trim()) kaydet(o, { render: renderOku(o) }, "Çizim kaydı kaydedildi."); });
$("#cekmece").addEventListener("input", e => {
  const ad = e.target.dataset.alan, o = ogeBul(acik); if (!ad || !o) return;
  const is = () => { const d = ad === "baslik" ? e.target.value.replace(/\s+/g, " ").trim() : e.target.value.trim(); return kaydet(o, { [ad]: d }); };
  if (bekleyenKayit && bekleyenKayit.ad !== ad) bosalt();
  clearTimeout(bekleyenKayit?.t);
  bekleyenKayit = { ad, is, t: setTimeout(bosalt, 900) };
});
document.addEventListener("keydown", e => { if (e.key === "Escape" && acik && !$("#pencere").open) cekmeceKapat(); });

// sürükle bırak: panoda aşama, takvimde gün değişir
let tasinan = null;
document.addEventListener("dragstart", e => { const h = e.target.closest?.("[data-no][draggable]"); if (h) { tasinan = adresOku(h); e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", tasinan.no); } });
document.addEventListener("dragover", e => { const h = e.target.closest?.("[data-birak-asama],[data-birak-gun]"); document.querySelectorAll(".hedef").forEach(x => x !== h && x.classList.remove("hedef")); if (h && tasinan) { e.preventDefault(); h.classList.add("hedef"); } });
document.addEventListener("dragend", () => { tasinan = null; document.querySelectorAll(".hedef").forEach(x => x.classList.remove("hedef")); });
document.addEventListener("drop", e => {
  const h = e.target.closest?.("[data-birak-asama],[data-birak-gun]"), o = ogeBul(tasinan); if (!h || !o) return;
  e.preventDefault();
  if (h.dataset.birakAsama && h.dataset.birakAsama !== o.asama) kaydet(o, { asama: h.dataset.birakAsama }, `${o.baslik}: ${asamaBul(h.dataset.birakAsama).ad}`);
  if (h.dataset.birakGun) { const saat = o.tarih?.length > 10 ? o.tarih.slice(10) : kanalBul(o.kanal).saat ? "T" + kanalBul(o.kanal).saat : ""; kaydet(o, { tarih: h.dataset.birakGun + saat }, `${o.baslik}: ${gunYaz(zamanCoz(h.dataset.birakGun))}`); }
});

const sessizYenile = () => { if (V && !document.hidden && !$("#pencere").open && !bekleyenKayit && !tasinan && document.activeElement?.tagName !== "SELECT") yukle(); };
addEventListener("focus", sessizYenile);
setInterval(sessizYenile, 60000);
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => V && ciz());
yukle();
