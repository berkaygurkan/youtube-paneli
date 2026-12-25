"use strict";
const $ = (s, k = document) => k.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const kucult = s => String(s ?? "").toLocaleLowerCase("tr");

let V = null;               // sunucudan gelen veri
let acik = null;            // çekmecedeki video {kanal, no}
let bekleyenKayit = null;   // yazılırken geciktirilen kayıt
let ay = new Date(); ay.setDate(1);
const S = { gorunum: null, kanal: null, asama: null, ara: "", bekler: false, gruplar: {}, daha: {} };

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

function kapak(o) {
  if (!V.ayar.gorunum.kapak) return "";
  const src = o.videolar.length && V.kare ? "/kare/" + o.videolar[0].id : o.gorsel ? "/dosya/" + o.gorsel : "";
  return src ? `<img class="kapak" loading="lazy" alt="" src="${src}">` : `<span class="kapak yok"></span>`;
}
function suz(kanalHaric) {
  const a = kucult(S.ara);
  return hepsi().filter(o => (kanalHaric || !S.kanal || o.kanal === S.kanal) && (kanalHaric || !S.asama || o.asama === S.asama)
    && (!S.bekler || asamaBul(o.asama).bekler)
    && (!a || kucult([o.etiket, o.no, o.baslik, o.notu, o.canli?.baslik, kanalBul(o.kanal).ad].join(" ")).includes(a)));
}
const sirala = l => l.sort((x, y) => {
  if (x.canli && y.canli) return y.canli.zaman.localeCompare(x.canli.zaman);
  return (x.tarih || "9").localeCompare(y.tarih || "9") || kanallar().indexOf(kanalBul(x.kanal)) - kanallar().indexOf(kanalBul(y.kanal)) || (parseInt(x.no) || 0) - (parseInt(y.no) || 0);
});

// ---------- ana ekran ----------
function ciz() {
  const g = V.ayar.gorunum;
  S.gorunum ||= g.gorunum;
  const koyu = g.tema === "koyu" || (g.tema === "sistem" && matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.dataset.tema = koyu ? "koyu" : "acik";
  document.documentElement.dataset.yogunluk = g.yogunluk;
  document.title = $("#ad").textContent = V.ayar.ad;
  document.querySelectorAll("#gorunumler button").forEach(b => b.setAttribute("aria-pressed", b.dataset.gorunum === S.gorunum));
  const bek = hepsi().filter(o => asamaBul(o.asama).bekler).length;
  $("#bekleyen").textContent = `Seni bekleyen ${bek}`;
  $("#bekleyen").setAttribute("aria-pressed", S.bekler);
  const yt = kanallar().map(k => V.kanallar[k.id].youtube).filter(y => y.zaman);
  const son = yt.length && new Date(Math.min(...yt.map(y => y.zaman)) * 1000);
  $("#yenile").textContent = son ? `YouTube ${son.toLocaleTimeString("tr", { hour: "2-digit", minute: "2-digit" })}, yenile` : "YouTube'u yenile";
  $("#yenile").hidden = !kanallar().some(k => k.youtube);

  if (!kanallar().length) {
    $("#ana").innerHTML = `<div class="bos"><h2>Henüz kanal yok</h2><p style="margin:6px 0 14px">Kanalını ekle; panel senaryo ve video klasörlerini kendisi okur.</p><button class="dugme birincil" data-is="kanal-ekle">İlk kanalını ekle</button></div>`;
    return;
  }
  const kay = [scrollX, scrollY], pk = $(".pano")?.scrollLeft;
  const govde = S.gorunum === "pano" ? pano() : S.gorunum === "takvim" ? takvim() : liste();
  $("#ana").innerHTML = uyarilar() + (g.surec ? surec() : "") + (g.gunler && S.gorunum !== "takvim" ? gunler() : "") + govde;
  if (pk && $(".pano")) $(".pano").scrollLeft = pk;
  scrollTo(...kay);
  if (acik && !$("#cekmece").contains(document.activeElement)) cekmeceCiz();
}

function uyarilar() {
  return kanallar().map(k => {
    const v = V.kanallar[k.id];
    const u = [...v.uyarilar, v.youtube.hata].filter(Boolean).map(m => `<div class="uyari"><b>${esc(k.ad)}</b> ${esc(m)}</div>`);
    const secenek = v.ogeler.filter(o => !o.canli).map(o => `<option value="${esc(o.no)}">${esc(o.etiket)} ${esc(o.baslik)}</option>`).join("");
    v.eslesmeyen.forEach(y => u.push(`<div class="uyari"><span><b>${esc(k.ad)}</b> kanalında yayında, panelde karşılığı seçilmemiş: <a href="${esc(y.url)}" target="_blank" rel="noopener">${esc(y.baslik)}</a></span>
      <select class="asama" style="width:auto;max-width:300px;border-left-width:1px" data-eslestir="${esc(y.url)}" data-kanal="${esc(k.id)}" aria-label="Hangi video?"><option value="">Hangi video?</option>${secenek}<option value="yeni:${esc(y.id)}">Yeni kayıt olarak ekle</option></select></div>`));
    return u.join("");
  }).join("");
}

function surec() {
  const l = suz(true), as = asamalar();
  const say = (k, a) => l.filter(o => o.kanal === k && o.asama === a).length;
  const satir = kanallar().map(k => {
    const s = as.map(a => say(k.id, a.id)), top = s.reduce((x, y) => x + y, 0) || 1;
    return `<tr class="${S.kanal && S.kanal !== k.id ? "disi" : ""}" style="--k:${k.renk}"><th scope="row"><button class="kanal" data-sec-kanal="${esc(k.id)}" aria-pressed="${S.kanal === k.id && !S.asama}"><i></i>${esc(k.ad)}</button></th>` +
      s.map((n, i) => `<td><button class="${n ? "" : "sifir"}" style="--oran:${Math.round(14 + 40 * Math.sqrt(n / top))}%" data-sec-kanal="${esc(k.id)}" data-sec-asama="${esc(as[i].id)}" aria-pressed="${S.kanal === k.id && S.asama === as[i].id}" aria-label="${esc(k.ad)}, ${esc(as[i].ad)}: ${n}">${n}</button></td>`).join("") + "</tr>";
  }).join("");
  return `<section class="bolum kaydir" aria-label="Süreç"><table class="surec ${S.kanal ? "secili" : ""}"><colgroup><col class="ilk">${as.map(() => "<col>").join("")}</colgroup>
    <thead><tr><th>${S.kanal || S.asama ? `<button data-is="suzgec-sil" style="text-decoration:underline;padding-left:0">Tümünü göster</button>` : ""}</th>${as.map(a => `<th scope="col"><button style="--a:${a.renk}" data-sec-asama="${esc(a.id)}" aria-pressed="${!S.kanal && S.asama === a.id}"><span class="nokta"></span>${esc(a.ad)}</button></th>`).join("")}</tr></thead><tbody>${satir}</tbody></table></section>`;
}

function yayinKarti(o, surukle) {
  const z = yayinZamani(o);
  return `<button class="yayin" ${kimlik(o)} data-ac style="${renk(o)}" ${surukle && !o.canli ? 'draggable="true"' : ""} title="${esc(kanalBul(o.kanal).ad)}"><b>${esc(o.baslik)}</b><small class="${gecikti(o) ? "gec" : ""}"><span class="nokta"></span>${esc([saatYaz(z), gecikti(o) ? "gecikti" : asamaBul(o.asama).ad].filter(Boolean).join(", "))}</small></button>`;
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
    return `<div class="gun ${i ? "" : "bugun"}"><h3>${i ? gunYaz(d) : "Bugün"}</h3>${(h[gunAnahtar(d)] || []).map(o => yayinKarti(o)).join("")}</div>`;
  }).join("");
  const gec = l.filter(o => gecikti(o) && o.tarih.slice(0, 10) < gunAnahtar(bugun));
  return `<section class="bolum"><h2>Önümüzdeki 7 gün</h2>${gec.length ? `<div class="uyari">Hedef tarihi geçti: ${gec.map(o => `<button class="metinDugme" data-ac ${kimlik(o)}>${esc(o.baslik)}</button>`).join(", ")}</div>` : ""}<div class="kaydir"><div class="gunler">${kutular}</div></div></section>`;
}

function satir(o) {
  const z = zamanCoz(yayinZamani(o)), k = kanalBul(o.kanal);
  const alt = [k.ad, o.canli?.izlenme != null && `${o.canli.izlenme.toLocaleString("tr")} izlenme`, o.asama === "yayinda" && !o.canli && k.youtube && (o.youtube ? "YouTube'da görülmedi" : "YouTube bağlantısı eksik")].filter(Boolean).join(", ");
  return `<div class="satir ${acik && acik.kanal === o.kanal && acik.no === o.no ? "acik" : ""}" ${kimlik(o)} data-ac style="${renk(o)}"><i></i>${kapak(o)}<span class="no">${esc(o.etiket)}</span>
    <button class="bas"><b>${esc(o.baslik)}</b><small>${esc(alt)}</small></button><span class="notu">${esc(o.notu)}</span>
    <span class="zaman ${gecikti(o) ? "gec" : ""}">${z ? esc(gunYaz(z)) + "<br>" + esc(saatYaz(yayinZamani(o))) : ""}</span>${asamaSecici(o)}</div>`;
}
const asamaSecici = o => `<select class="asama" data-asama-sec aria-label="Aşama: ${esc(o.baslik)}">${asamalar().map(a => `<option value="${esc(a.id)}" ${a.id === o.asama ? "selected" : ""}>${esc(a.ad)}</option>`).join("")}</select>`;

function liste() {
  const l = suz();
  if (!l.length) return `<p class="bos">${hepsi().length ? "Bu süzgece uyan video yok." : "Henüz video bulunamadı. Ayarlar'da kanalın senaryo ve video yollarını yazıp Dene'ye bas."}</p>`;
  const kanala = V.ayar.gorunum.grup === "kanal";
  // Aşamaya göre: yayına en yakın olan üstte, kapalı aşamalar en altta.
  const gr = kanala ? kanallar() : [...asamalar()].reverse().sort((a, b) => !!a.kapali - !!b.kapali);
  const dar = S.ara || S.asama;
  return `<div class="${V.ayar.gorunum.kapak ? "" : "kapaksiz"}">` + gr.map(g => {
    const ic = sirala(l.filter(o => (kanala ? o.kanal : o.asama) === g.id));
    if (!ic.length) return "";
    const ac = S.gruplar[g.id] ?? (dar || (!g.kapali && ic.length <= 25)), sinir = S.daha[g.id] ? 1e9 : 40;
    return `<details class="grup" data-grup="${esc(g.id)}" ${ac ? "open" : ""}><summary style="--a:${g.renk}"><i class="nokta"></i>${esc(g.ad)}<span>${ic.length}</span></summary>
      <div class="satirlar">${ic.slice(0, sinir).map(satir).join("")}${ic.length > sinir ? `<button class="daha" data-daha="${esc(g.id)}">Kalan ${ic.length - sinir} videoyu göster</button>` : ""}</div></details>`;
  }).join("") + "</div>";
}

function pano() {
  const l = suz();
  return `<div class="pano">` + asamalar().filter(a => !S.asama || a.id === S.asama).map(a => {
    const ic = sirala(l.filter(o => o.asama === a.id)), sinir = S.daha[a.id] ? 1e9 : 10;
    return `<section class="kolon" data-birak-asama="${esc(a.id)}"><h2 style="--a:${a.renk}"><i class="nokta"></i>${esc(a.ad)}<span>${ic.length}</span></h2>` +
      ic.slice(0, sinir).map(o => `<button class="kart" draggable="true" data-ac ${kimlik(o)} style="${renk(o)}">${o.videolar.length || o.gorsel ? kapak(o) : ""}<div><b>${esc(o.etiket)} ${esc(o.baslik)}</b><small class="${gecikti(o) ? "gec" : ""}">${esc(yayinZamani(o) ? gunYaz(zamanCoz(yayinZamani(o))) + " " + saatYaz(yayinZamani(o)) : kanalBul(o.kanal).ad)}</small></div></button>`).join("") +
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
    <div class="kaydir"><div class="takvim">${["Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi", "Pazar"].map(g => `<b>${g}</b>`).join("")}${gun}</div></div>`;
}

// ---------- çekmece ----------
let metinSira = 0, calan = null;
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
  c.innerHTML = `<div class="cbas"><div><small>${esc([k.ad, o.etiket].filter(Boolean).join(", "))}</small><textarea rows="1" data-alan="baslik" aria-label="Başlık">${esc(o.baslik)}</textarea></div><button class="dugme" data-is="kapat">Kapat</button></div>
  <div class="cic">${vid ? `<video controls preload="metadata" ${V.kare ? `poster="/kare/${vid.id}"` : ""} src="/dosya/${vid.id}"></video>` : ""}
    <div class="adimlar" role="group" aria-label="Aşama">${asamalar().map(a => `<button style="--a:${a.renk}" data-asama="${esc(a.id)}" aria-pressed="${a.id === o.asama}"><i class="nokta"></i>${esc(a.ad)}</button>`).join("")}</div>
    <p class="ipucu">${esc(kaynak)} ${o.asamaKaynagi === "elle" ? `<button data-is="otomatik">Otomatiğe dön (${esc(asamaBul(o.otomatikAsama).ad)})</button>` : ""}</p>
    <div class="ikili"><label class="alan"><span>Hedef yayın zamanı</span><input type="datetime-local" data-alan="tarih" value="${o.tarih ? esc(o.tarih.length === 10 ? o.tarih + "T00:00" : o.tarih.slice(0, 16)) : ""}"></label>
    <label class="alan"><span>YouTube bağlantısı</span><input type="url" data-alan="youtube" value="${esc(o.youtube)}" placeholder="https://youtu.be/…"></label></div>
    <p class="ipucu" style="margin-top:5px">${o.canli ? `<a href="${esc(o.canli.url)}" target="_blank" rel="noopener">${esc(o.canli.baslik)}</a>, ${zamanCoz(o.canli.zaman).toLocaleDateString("tr", { day: "numeric", month: "long" })}${o.canli.izlenme != null ? `, ${o.canli.izlenme.toLocaleString("tr")} izlenme` : ""}` : o.tarihElle ? "Tarihi panelde sen verdin." : o.tarih ? "Tarih yayın planı notundan geliyor." : ""}</p>
    <label class="alan"><span>Not</span><textarea data-alan="not">${esc(o.notu)}</textarea></label>
    ${o.videolar.length ? `<h3>Videolar</h3>` + o.videolar.map(v => `<div class="dosya ${v === vid ? "calan" : ""}"><span>${esc(v.ad)}</span><small>${new Date(v.zaman * 1000).toLocaleString("tr", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}, ${boyut(v.boyut)}</small><button data-izle="${v.id}">İzle</button><button data-goster="${v.id}">Klasörde göster</button></div>`).join("") : ""}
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
  T = JSON.parse(JSON.stringify(V.ayar)); if (yeniKanal) kanalEkle(); ayarCiz(); $("#pencere").showModal();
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
    ${sec("tema", "Tema", [["sistem", "Bilgisayarla aynı"], ["acik", "Açık"], ["koyu", "Koyu"]])}${sec("gorunum", "Açılış ekranı", [["liste", "Liste"], ["pano", "Pano"], ["takvim", "Takvim"]])}
    ${sec("grup", "Listeyi grupla", [["asama", "Aşamaya göre"], ["kanal", "Kanala göre"]])}${sec("yogunluk", "Satır aralığı", [["rahat", "Rahat"], ["sik", "Sık"]])}</div><div style="margin-top:12px">
    ${kutu("surec", "Süreç tablosunu göster")}${kutu("gunler", "Önümüzdeki 7 günü göster")}${kutu("kapak", "Kapak karelerini göster")}${kutu("youtubeOtomatik", "YouTube'daki yayınları yarım saatte bir kontrol et")}</div>
    <h3>Kanallar</h3>${T.kanallar.map((k, i) => `<details class="kkart" data-i="${i}" ${k.yeni || acikKart.includes(String(i)) ? "open" : ""}><summary>${esc(k.ad || "Yeni kanal")}</summary><div>
      <div class="ikili"><label class="alan"><span>Kanal adı</span><input data-k="ad" value="${esc(k.ad)}"></label><label class="alan"><span>Renk</span><input type="color" data-k="renk" value="${esc(k.renk)}"></label>
      <label class="alan"><span>YouTube adresi</span><input data-k="youtube" value="${esc(k.youtube)}" placeholder="@kullaniciadi"></label><label class="alan"><span>Olağan yayın saati</span><input type="time" data-k="saat" value="${esc(k.saat)}"></label></div>
      ${kaynakAlanlari.map(([ad, etiket, ornek, acikla]) => { const cok = Array.isArray(k[ad]) || ["senaryolar", "videolar", "haric"].includes(ad), d = cok ? (k[ad] || []).join("\n") : k[ad] || ""; const o = pencere ? ornek.replace("~", "C:\\Users\\adin").replace(/\//g, ad === "haric" ? "/" : "\\") : ornek;
        return `<div class="alan"><span>${etiket}</span><div class="yolsatir">${cok ? `<textarea rows="2" data-k="${ad}" aria-label="${etiket}" placeholder="${esc(o)}">${esc(d)}</textarea>` : `<input data-k="${ad}" aria-label="${etiket}" value="${esc(d)}" placeholder="${esc(o)}">`}${ad === "haric" ? "" : `<button class="dugme" data-dene="${ad}">Dene</button>`}</div><p class="ipucu" data-sonuc="${ad}">${acikla}</p></div>`; }).join("")}
      <p style="margin-top:14px"><button class="metinDugme" data-kanal-sil>Kanalı panelden kaldır</button> <span class="ipucu">Dosyalarına dokunulmaz.</span></p></div></details>`).join("")}
    <p style="margin-top:10px"><button class="dugme" data-is="kanal-satiri">Kanal ekle</button></p>
    <h3>Aşamalar</h3><p class="ipucu">Sıra, videonun izlediği yoldur. İçinde video olan aşama silinemez.</p>${T.asamalar.map((a, i) => `<div class="asatir" data-i="${i}"><input type="color" data-a="renk" value="${esc(a.renk)}" aria-label="Renk"><input type="text" data-a="ad" value="${esc(a.ad)}" aria-label="Aşama adı"><label><input type="checkbox" data-a="bekler" ${a.bekler ? "checked" : ""}> Beni bekler</label><label><input type="checkbox" data-a="kapali" ${a.kapali ? "checked" : ""}> Kapalı iş</label>
      <button class="kucuk" data-tasi="-1" aria-label="Yukarı taşı" ${i ? "" : "disabled"}>↑</button><button class="kucuk" data-tasi="1" aria-label="Aşağı taşı" ${i < T.asamalar.length - 1 ? "" : "disabled"}>↓</button><button class="kucuk" data-asama-sil ${say(a.id) || a.id === "yayinda" ? "disabled" : ""}>Sil</button></div>`).join("")}
    <p style="margin-top:10px"><button class="dugme" data-is="asama-ekle">Aşama ekle</button></p></div>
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
  const b = $("#yenile"); b.disabled = true; b.textContent = "YouTube'a bakılıyor…";
  try { V = await istek("/api/youtube", {}); bildir("YouTube bilgisi yenilendi."); } finally { b.disabled = false; ciz(); }
});
$("#yenile").onclick = youtubeYenile;
$("#ayarlar").onclick = () => V && ayarAc();
$("#bekleyen").onclick = () => { S.bekler = !S.bekler; S.asama = null; ciz(); };
$("#ara").oninput = e => { S.ara = e.target.value.trim(); if (V) ciz(); };
$("#gorunumler").onclick = e => { const g = e.target.dataset.gorunum; if (g && V) { S.gorunum = g; ciz(); } };

document.addEventListener("click", e => {
  const el = e.target;
  if (el.closest("select,#pencere,a")) return;
  const b = el.closest("button"), d = b?.dataset || {};
  if (d.is === "kanal-ekle") return ayarAc(true);
  if (d.is === "suzgec-sil") { S.kanal = S.asama = null; return ciz(); }
  if (d.is === "kapat") return cekmeceKapat();
  if (d.secKanal || d.secAsama) {
    const k = d.secKanal || null, a = d.secAsama || null, ayni = S.kanal === k && S.asama === a;
    S.kanal = ayni ? null : k; S.asama = ayni ? null : a; return ciz();
  }
  if (d.daha) { S.daha[d.daha] = true; return ciz(); }
  if (d.ay) { ay = new Date(ay.getFullYear(), ay.getMonth() + +d.ay, 1); return ciz(); }
  if (d.goster) return dene(() => istek("/api/goster", { id: d.goster }));
  if (d.izle) { calan = d.izle; cekmeceCiz(); $("#cekmece").scrollTop = 0; return void $("#cekmece video").play().catch(() => {}); }
  if (d.metin) { metinSira = +d.metin; return cekmeceCiz(); }
  if (d.asama || d.is === "otomatik") { const o = ogeBul(acik); return void (async () => { await bosalt(); b.blur(); if (await kaydet(o, { asama: d.asama || "" })) cekmeceCiz(); })(); }
  const h = el.closest("[data-ac]"); if (h) cekmeceAc(adresOku(h));
});
document.addEventListener("toggle", e => { if (e.target.dataset?.grup) S.gruplar[e.target.dataset.grup] = e.target.open; }, true);
document.addEventListener("change", e => {
  const el = e.target;
  if ("asamaSec" in el.dataset) { const o = ogeBul(adresOku(el)); kaydet(o, { asama: el.value }, `${o.baslik}: ${asamaBul(el.value).ad}`); }
  if (el.dataset.eslestir && el.value) {
    const yeni = el.value.startsWith("yeni:"), no = yeni ? el.value.slice(5) : el.value, y = V.kanallar[el.dataset.kanal].eslesmeyen.find(x => x.url === el.dataset.eslestir);
    kaydet({ kanal: el.dataset.kanal, no }, { youtube: y.url, asama: "yayinda", ...(yeni ? { baslik: y.baslik } : {}) }, "Eşleştirildi.");
  }
});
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
