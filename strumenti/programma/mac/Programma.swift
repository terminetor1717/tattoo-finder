// "Tattoo Finder.app": avvia l'app senza finestra di terminale e mette un'icona nella barra dei menu.
// È il gemello Mac di strumenti/programma/Programma.cs: stessa logica (avvia avvio.py, menu con Apri /
// Avvia al login / Esci, registro degli errori, una sola istanza).
//
// Layout: il bundle contiene in Contents/Resources/payload tutta l'app (avvio.py, app/, estensione/ e
// runtime/ con Python). Al primo avvio la copia in ~/Library/Application Support/Axas Tattoo Finder,
// una cartella scrivibile dove gli aggiornamenti automatici possono lavorare (come su Windows in
// %LOCALAPPDATA%). La cartella "dati" (chiave Google, contatti) non viene mai toccata.
import AppKit
import ServiceManagement

let NOME = "Axas Tattoo Finder"
let AGENTE = "com.axas.tattoofinder.avvio.plist"   // LaunchAgent in Contents/Library/LaunchAgents
let PORTA = ProcessInfo.processInfo.environment["AXAS_PORTA"] ?? "8767"

// Cartella di lavoro scrivibile, gemella di %LOCALAPPDATA%\Axas Tattoo Finder su Windows.
let RADICE: URL = {
    let support = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
    return support.appendingPathComponent(NOME, isDirectory: true)
}()
let DATI = RADICE.appendingPathComponent("dati", isDirectory: true)
let REGISTRO = RADICE.appendingPathComponent("aggiornamenti/registro.txt")
let SEGNO_LOGIN = DATI.appendingPathComponent("avvio-automatico")

// Avvio silenzioso (niente browser): o passato come --no-browser, o perché parte dal login
// (il LaunchAgent imposta AXAS_LOGIN=1). Come il ramo --no-browser del comando nel registro su Windows.
let silenzioso = CommandLine.arguments.contains("--no-browser")
    || ProcessInfo.processInfo.environment["AXAS_LOGIN"] == "1"

final class App: NSObject, NSApplicationDelegate {
    var stato: NSStatusItem!
    var processo: Process?
    var ingresso: FileHandle?        // stdin del processo: chiuderlo = ferma l'app
    var fineSessione = false

    func applicationDidFinishLaunching(_ note: Notification) {
        do {
            try prepara()
            try avviaServer()
        } catch {
            avviso("Non riesco ad avviare Tattoo Finder: \(error.localizedDescription)\n\nReinstallalo con il file di installazione.")
            NSApp.terminate(nil)
            return
        }
        creaIcona()
        primaVolta()
        NSWorkspace.shared.notificationCenter.addObserver(
            self, selector: #selector(logout), name: NSWorkspace.willPowerOffNotification, object: nil)
    }

    // Copia l'app dal bundle alla cartella di lavoro la prima volta, o quando il bundle cambia versione.
    func prepara() throws {
        let fm = FileManager.default
        let payload = Bundle.main.resourceURL!.appendingPathComponent("payload", isDirectory: true)
        let versioneBundle = (try? String(contentsOf: payload.appendingPathComponent("VERSIONE"), encoding: .utf8))?
            .trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        let segnoVersione = RADICE.appendingPathComponent("aggiornamenti/bundle-versione.txt")
        let installata = (try? String(contentsOf: segnoVersione, encoding: .utf8)) ?? ""
        try fm.createDirectory(at: DATI, withIntermediateDirectories: true)
        try fm.createDirectory(at: REGISTRO.deletingLastPathComponent(), withIntermediateDirectories: true)
        let serverPresente = fm.fileExists(atPath: RADICE.appendingPathComponent("app/server.py").path)
        if serverPresente && installata == versioneBundle { return }
        // Copia (sovrascrivendo) tutto il payload tranne "dati" e "aggiornamenti": quelli restano dell'utente.
        for voce in try fm.contentsOfDirectory(at: payload, includingPropertiesForKeys: nil) {
            let nome = voce.lastPathComponent
            if nome == "dati" || nome == "aggiornamenti" || nome == "VERSIONE" { continue }
            let dest = RADICE.appendingPathComponent(nome)
            try? fm.removeItem(at: dest)
            try fm.copyItem(at: voce, to: dest)
        }
        try? versioneBundle.write(to: segnoVersione, atomically: true, encoding: .utf8)
        // I file di Python nel runtime devono restare eseguibili.
        let py = RADICE.appendingPathComponent("runtime/bin/python3").path
        if fm.fileExists(atPath: py) { try? fm.setAttributes([.posixPermissions: 0o755], ofItemAtPath: py) }
    }

    // Python incluso nel pacchetto; in mancanza, quello del sistema (PATH ridotto all'avvio dal login).
    func python() throws -> URL {
        let incluso = RADICE.appendingPathComponent("runtime/bin/python3")
        if FileManager.default.isExecutableFile(atPath: incluso.path) { return incluso }
        for p in ["/opt/homebrew/bin/python3", "/usr/local/bin/python3", "/usr/bin/python3"] {
            if FileManager.default.isExecutableFile(atPath: p) { return URL(fileURLWithPath: p) }
        }
        throw Errore.messaggio("Python 3 non è installato su questo Mac.")
    }

    func avviaServer() throws {
        let p = Process()
        p.executableURL = try python()
        var args = ["avvio.py"]
        if silenzioso { args.append("--no-browser") }   // all'avvio dal login parte in silenzio
        p.arguments = args
        p.currentDirectoryURL = RADICE

        var env = ProcessInfo.processInfo.environment
        env["AXAS_PROGRAMMA"] = "1"
        env["PYTHONUTF8"] = "1"
        env["PYTHONUNBUFFERED"] = "1"
        env.removeValue(forKey: "PYTHONHOME")
        env.removeValue(forKey: "PYTHONPATH")
        p.environment = env

        // stdin aperto: chiudendolo il server capisce che deve fermarsi (come su Windows).
        let ingresso = Pipe()
        p.standardInput = ingresso
        self.ingresso = ingresso.fileHandleForWriting
        // stdout/stderr nel registro; se è troppo grande riparte da capo.
        let troppoGrande = (try? REGISTRO.resourceValues(forKeys: [.fileSizeKey]).fileSize ?? 0) ?? 0 > 1_000_000
        if troppoGrande || !FileManager.default.fileExists(atPath: REGISTRO.path) {
            FileManager.default.createFile(atPath: REGISTRO.path, contents: nil)
        }
        if let log = try? FileHandle(forWritingTo: REGISTRO) {
            log.seekToEndOfFile()
            p.standardOutput = log
            p.standardError = log
        }
        p.terminationHandler = { [weak self] proc in
            DispatchQueue.main.async { self?.finito(proc.terminationStatus) }
        }
        try p.run()
        processo = p
    }

    func finito(_ codice: Int32) {
        if !fineSessione && codice != 0 {
            avviso("Tattoo Finder si è fermato per un errore.\n\nI dettagli sono in:\n\(REGISTRO.path)")
        }
        NSApp.terminate(nil)
    }

    // ------------------------------------------------------------------ icona nella barra dei menu
    func creaIcona() {
        stato = NSStatusBar.system.statusItem(withLength: NSStatusItem.variableLength)
        if let icona = NSImage(contentsOf: Bundle.main.resourceURL!.appendingPathComponent("barra.png")) {
            icona.size = NSSize(width: 18, height: 18)
            icona.isTemplate = true   // si adatta a barra chiara/scura
            stato.button?.image = icona
        } else {
            stato.button?.title = "AX"
        }
        let menu = NSMenu()
        menu.addItem(NSMenuItem(title: "Apri Tattoo Finder", action: #selector(apri), keyEquivalent: ""))
        let login = NSMenuItem(title: "Avvia al login", action: #selector(cambiaLogin), keyEquivalent: "")
        login.target = self
        menu.addItem(login)
        menu.addItem(.separator())
        menu.addItem(NSMenuItem(title: "Esci", action: #selector(esci), keyEquivalent: ""))
        menu.items.forEach { $0.target = self }
        menu.delegate = self
        stato.menu = menu
    }

    @objc func apri() { apriPagina() }

    // Apre la pagina nel profilo Chrome giusto: lo fa il server (apri_app in server.py), riavviando
    // avvio.py senza argomenti; vede la porta occupata e apre soltanto il browser. Come su Windows.
    func apriPagina() {
        guard let py = try? python() else {
            NSWorkspace.shared.open(URL(string: "http://127.0.0.1:\(PORTA)")!); return
        }
        let p = Process()
        p.executableURL = py
        p.arguments = ["avvio.py"]
        p.currentDirectoryURL = RADICE
        var env = ProcessInfo.processInfo.environment
        env["PYTHONUTF8"] = "1"
        p.environment = env
        try? p.run()
    }

    // ------------------------------------------------------------------ avvio al login (LaunchAgent)
    func loginAttivo() -> Bool {
        if #available(macOS 13.0, *) { return SMAppService.agent(plistName: AGENTE).status == .enabled }
        return false
    }

    @objc func cambiaLogin() { impostaLogin(!loginAttivo()) }

    func impostaLogin(_ acceso: Bool) {
        guard #available(macOS 13.0, *) else { return }
        let agente = SMAppService.agent(plistName: AGENTE)
        do {
            if acceso { try agente.register() } else { try agente.unregister() }
        } catch {
            avviso("Non riesco a cambiare l'avvio al login: \(error.localizedDescription)")
        }
    }

    // Come avvio_con_windows in server.py: la prima volta accende l'avvio al login da solo.
    func primaVolta() {
        if FileManager.default.fileExists(atPath: SEGNO_LOGIN.path) { return }
        impostaLogin(true)
        try? "1".write(to: SEGNO_LOGIN, atomically: true, encoding: .utf8)
    }

    @objc func esci() {
        fineSessione = true
        ingresso?.closeFile()               // segnala lo stop al server
        processo?.waitUntilExit()
        NSApp.terminate(nil)
    }

    @objc func logout() { fineSessione = true }

    func avviso(_ testo: String) {
        let a = NSAlert()
        a.messageText = NOME
        a.informativeText = testo
        a.alertStyle = .warning
        a.runModal()
    }

    enum Errore: LocalizedError {
        case messaggio(String)
        var errorDescription: String? { if case let .messaggio(m) = self { return m }; return nil }
    }
}

extension App: NSMenuDelegate {
    func menuWillOpen(_ menu: NSMenu) {
        menu.items.first { $0.title == "Avvia al login" }?.state = loginAttivo() ? .on : .off
    }
    // Doppio clic sull'app mentre è già attiva: apre solo la pagina (una sola istanza, come su Windows).
    func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows: Bool) -> Bool {
        apriPagina(); return true
    }
}

let app = NSApplication.shared
let delegato = App()
app.delegate = delegato
app.setActivationPolicy(.accessory)   // solo barra dei menu, niente Dock (equivale a LSUIElement)
app.run()
