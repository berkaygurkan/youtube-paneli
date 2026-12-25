// YouTube paneli için küçük Mac penceresi: panel.py'yi başlatır, kendi penceresinde gösterir, çıkınca kapatır.
import Cocoa
import WebKit

final class Uygulama: NSObject, NSApplicationDelegate, WKNavigationDelegate, WKUIDelegate {
    var pencere: NSWindow!
    var web: WKWebView!
    let surec = Process()
    var adres: URL?
    var cikti = ""

    func applicationDidFinishLaunching(_ n: Notification) {
        menuKur()
        web = WKWebView(frame: .zero, configuration: WKWebViewConfiguration())
        web.navigationDelegate = self
        web.uiDelegate = self
        web.setValue(false, forKey: "drawsBackground")          // yüklenirken beyaz parlamasın
        pencere = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1320, height: 860),
                           styleMask: [.titled, .closable, .miniaturizable, .resizable], backing: .buffered, defer: false)
        pencere.title = "YouTube Paneli"
        pencere.minSize = NSSize(width: 390, height: 500)
        pencere.contentView = web
        pencere.isReleasedWhenClosed = false
        pencere.center()
        pencere.setFrameAutosaveName("panel")
        pencere.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)
        baslat()
    }

    func baslat() {
        let klasor = Bundle.main.object(forInfoDictionaryKey: "PanelKlasoru") as? String ?? ""
        let betik = klasor + "/panel.py"
        guard FileManager.default.isReadableFile(atPath: betik) else {
            return hata("Panel klasörü okunamadı:\n\(klasor)\n\nmacOS Masaüstü izni sorduysa izin ver. Klasör taşındıysa mac/kur.sh dosyasını yeniden çalıştır.")
        }
        guard let py = ["/opt/homebrew/bin/python3", "/usr/local/bin/python3", "/usr/bin/python3"]
            .first(where: { FileManager.default.isExecutableFile(atPath: $0) }) else { return hata("Python 3 bulunamadı.") }
        surec.executableURL = URL(fileURLWithPath: py)
        surec.arguments = ["-u", betik, "--tarayici-acma"]
        surec.currentDirectoryURL = URL(fileURLWithPath: klasor)
        var ortam = ProcessInfo.processInfo.environment
        ortam["PATH"] = "/opt/homebrew/bin:/usr/local/bin:" + (ortam["PATH"] ?? "/usr/bin:/bin")   // ffmpeg için
        ortam["PYTHONIOENCODING"] = "utf-8"
        surec.environment = ortam
        let boru = Pipe()
        surec.standardOutput = boru
        surec.standardError = boru
        boru.fileHandleForReading.readabilityHandler = { h in
            let v = h.availableData
            if v.isEmpty { h.readabilityHandler = nil; return }
            DispatchQueue.main.async { self.oku(String(decoding: v, as: UTF8.self)) }
        }
        surec.terminationHandler = { _ in
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) {
                if self.adres == nil { self.hata("Panel başlamadı.\n\n" + String(self.cikti.suffix(600))) }
            }
        }
        do { try surec.run() } catch { hata("Python başlatılamadı: \(error.localizedDescription)") }
    }

    /// "Panel açık: …" ya da başka yerde çalışıyorsa "Panel zaten açık: …" satırındaki adres.
    func oku(_ s: String) {
        guard adres == nil else { return }
        cikti += s
        if let r = cikti.range(of: #"http://127\.0\.0\.1:\d+(?=\s)"#, options: .regularExpression) {
            adres = URL(string: String(cikti[r]))
            web.load(URLRequest(url: adres!))
        }
    }

    func hata(_ m: String) {
        let a = NSAlert()
        a.messageText = "YouTube Paneli açılamadı"
        a.informativeText = m
        a.runModal()
        NSApp.terminate(nil)
    }

    // Panel dışındaki bağlantılar normal tarayıcıda açılır.
    func webView(_ w: WKWebView, decidePolicyFor a: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let u = a.request.url, a.targetFrame?.isMainFrame ?? true, u.host != adres?.host || u.port != adres?.port,
              u.scheme == "http" || u.scheme == "https" else { return decisionHandler(.allow) }
        NSWorkspace.shared.open(u)
        decisionHandler(.cancel)
    }

    func webView(_ w: WKWebView, createWebViewWith c: WKWebViewConfiguration, for a: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        if let u = a.request.url, u.scheme == "http" || u.scheme == "https" { NSWorkspace.shared.open(u) }
        return nil
    }

    func menuKur() {
        let ana = NSMenu()
        func menu(_ ad: String, _ ogeler: [(String, Selector, String)]) {
            let m = NSMenu(title: ad)
            for (b, s, k) in ogeler { m.addItem(withTitle: b, action: s, keyEquivalent: k) }
            let i = NSMenuItem(); i.submenu = m; ana.addItem(i)
        }
        menu("YouTube Paneli", [("Gizle", #selector(NSApplication.hide(_:)), "h"), ("Çık", #selector(NSApplication.terminate(_:)), "q")])
        menu("Düzen", [("Geri Al", Selector(("undo:")), "z"), ("Kes", #selector(NSText.cut(_:)), "x"), ("Kopyala", #selector(NSText.copy(_:)), "c"),
                       ("Yapıştır", #selector(NSText.paste(_:)), "v"), ("Tümünü Seç", #selector(NSText.selectAll(_:)), "a")])
        menu("Görünüm", [("Yenile", #selector(yenile), "r")])
        menu("Pencere", [("Küçült", #selector(NSWindow.performMiniaturize(_:)), "m"), ("Kapat", #selector(NSWindow.performClose(_:)), "w")])
        NSApp.mainMenu = ana
    }

    @objc func yenile() { web.reload() }
    func applicationShouldTerminateAfterLastWindowClosed(_ a: NSApplication) -> Bool { true }
    func applicationWillTerminate(_ n: Notification) { if surec.isRunning { surec.terminate() } }   // yalnız kendi başlattığını kapatır
}

let uyg = NSApplication.shared
let temsilci = Uygulama()
uyg.delegate = temsilci
uyg.setActivationPolicy(.regular)
uyg.run()
