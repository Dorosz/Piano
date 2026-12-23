import UIKit
import Capacitor
import CoreMIDI
import CoreAudioKit
import Network
import UniformTypeIdentifiers

@UIApplicationMain
class AppDelegate: UIResponder, UIApplicationDelegate {

    var window: UIWindow?

    func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        return true
    }

    func application(_ application: UIApplication,
                     configurationForConnecting connectingSceneSession: UISceneSession,
                     options: UIScene.ConnectionOptions) -> UISceneConfiguration {
        let config = UISceneConfiguration(name: "Default Configuration",
                                          sessionRole: connectingSceneSession.role)
        config.delegateClass = SceneDelegate.self
        return config
    }
}

// Wszystkie klasy są w tym pliku celowo: nowy plik Swift wymagałby ręcznej edycji project.pbxproj.

class MainViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(MidiPlugin())
        bridge?.registerPluginInstance(PeerPlugin())
        #if DEBUG
        // Tylko test w symulatorze (ios.yml): wykonuje podany skrypt, bo symulatora nie da się tam dotknąć.
        if let script = ProcessInfo.processInfo.environment["TEST_JS"] {
            runTest(script)
        }
        #endif
    }

    #if DEBUG
    /// Czeka, aż aplikacja pokaże menu: na wolnej maszynie trwa to dłużej, a skrypt wysłany wcześniej przepada.
    private func runTest(_ script: String) {
        DispatchQueue.main.asyncAfter(deadline: .now() + 1) { [weak self] in
            self?.webView?.evaluateJavaScript("document.querySelectorAll('button').length") { count, _ in
                if let count = count as? Int, count > 0 { self?.webView?.evaluateJavaScript(script) } else { self?.runTest(script) }
            }
        }
    }
    #endif

    override var prefersStatusBarHidden: Bool { true }
}

@objc(MidiPlugin)
public class MidiPlugin: CAPPlugin, CAPBridgedPlugin, UIDocumentPickerDelegate {
    public let identifier = "MidiPlugin"
    public let jsName = "Midi"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "start", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "listDevices", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "send", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "showBluetoothPairing", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "pickFile", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "shareFile", returnType: CAPPluginReturnPromise)
    ]

    private struct Message {
        let status: UInt8
        let data1: UInt8
        let data2: UInt8
    }

    // Cały stan poniżej jest używany tylko na głównym wątku.
    private var client = MIDIClientRef()
    private var inPort = MIDIPortRef()
    private var outPort = MIDIPortRef()
    private var started = false
    private var connected = Set<MIDIEndpointRef>()
    private var lastNoteOn: [UInt8: (time: TimeInterval, source: Int)] = [:]
    private var filePickCall: CAPPluginCall?

    // MARK: Metody dla JS

    @objc func start(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            UIApplication.shared.isIdleTimerDisabled = true
            if self.started {
                call.resolve()
                return
            }
            var err = noErr
            if self.client == 0 {
                err = MIDIClientCreateWithBlock("PianoTrainer" as CFString, &self.client) { [weak self] note in
                    guard note.pointee.messageID == .msgSetupChanged else { return }
                    DispatchQueue.main.async { self?.refreshSources() }
                }
            }
            if err == noErr && self.inPort == 0 {
                err = MIDIInputPortCreateWithProtocol(self.client, "in" as CFString, ._1_0, &self.inPort) { [weak self] list, refCon in
                    self?.receive(list, source: Int(bitPattern: refCon))
                }
            }
            if err == noErr && self.outPort == 0 {
                err = MIDIOutputPortCreate(self.client, "out" as CFString, &self.outPort)
            }
            guard err == noErr else {
                call.reject("Nie udało się uruchomić MIDI (błąd \(err)).")
                return
            }
            self.started = true
            self.refreshSources()
            call.resolve()
        }
    }

    @objc func listDevices(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            call.resolve([
                "sources": self.sources().map(self.name),
                "destinations": self.destinations().map(self.name)
            ])
        }
    }

    @objc func send(_ call: CAPPluginCall) {
        guard let values = call.getArray("bytes") as? [Int], !values.isEmpty, values.count <= 256,
              values.allSatisfy({ (0...255).contains($0) }) else {
            call.reject("Nieprawidłowy komunikat MIDI.")
            return
        }
        let bytes = values.map { UInt8($0) }
        DispatchQueue.main.async {
            let all = self.destinations()
            let pianos = all.filter {
                let n = self.name($0).lowercased()
                return n.contains("fp-") || n.contains("roland")
            }
            let targets = pianos.isEmpty ? all : pianos
            guard !targets.isEmpty else {
                call.reject("Nie widzę pianina.")
                return
            }
            var list = MIDIPacketList()
            let packet = MIDIPacketListInit(&list)
            _ = MIDIPacketListAdd(&list, MemoryLayout<MIDIPacketList>.size, packet, 0, bytes.count, bytes)
            for target in targets {
                let err = MIDISend(self.outPort, target, &list)
                if err != noErr {
                    call.reject("Nie udało się wysłać MIDI (błąd \(err)).")
                    return
                }
            }
            call.resolve()
        }
    }

    @objc func showBluetoothPairing(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            let pairing = CABTMIDICentralViewController()
            pairing.navigationItem.rightBarButtonItem = UIBarButtonItem(
                title: "Gotowe", style: .done, target: self, action: #selector(self.closePairing))
            let nav = UINavigationController(rootViewController: pairing)
            self.bridge?.viewController?.present(nav, animated: true)
            call.resolve()
        }
    }

    @objc private func closePairing() {
        bridge?.viewController?.dismiss(animated: true)
    }

    // MARK: Wybór pliku z aplikacji Pliki

    @objc func pickFile(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard self.filePickCall == nil else {
                call.reject("Okno wyboru pliku jest już otwarte.")
                return
            }
            self.filePickCall = call
            // Typ .item, bo iOS nie zna rozszerzenia .musicxml i wyszarzyłby takie pliki.
            let picker = UIDocumentPickerViewController(forOpeningContentTypes: [.item], asCopy: true)
            picker.delegate = self
            self.bridge?.viewController?.present(picker, animated: true)
        }
    }

    public func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) {
        let call = filePickCall
        filePickCall = nil
        guard let url = urls.first, let data = try? Data(contentsOf: url) else {
            call?.reject("Nie udało się odczytać pliku.")
            return
        }
        call?.resolve(["name": url.lastPathComponent, "base64": data.base64EncodedString()])
    }

    public func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) {
        filePickCall?.resolve()
        filePickCall = nil
    }

    // MARK: Udostępnianie pliku

    @objc func shareFile(_ call: CAPPluginCall) {
        guard let name = call.getString("name"), let base64 = call.getString("base64"),
              let data = Data(base64Encoded: base64) else {
            call.reject("Nieprawidłowy plik.")
            return
        }
        let url = FileManager.default.temporaryDirectory.appendingPathComponent((name as NSString).lastPathComponent)
        do {
            try data.write(to: url)
        } catch {
            call.reject("Nie udało się zapisać pliku.")
            return
        }
        DispatchQueue.main.async {
            guard let screen = self.bridge?.viewController else {
                call.reject("Nie udało się otworzyć okna udostępniania.")
                return
            }
            let share = UIActivityViewController(activityItems: [url], applicationActivities: nil)
            // iPad wymaga miejsca zaczepienia okna.
            share.popoverPresentationController?.sourceView = screen.view
            share.popoverPresentationController?.sourceRect = CGRect(x: screen.view.bounds.midX, y: screen.view.bounds.midY, width: 1, height: 1)
            screen.present(share, animated: true)
            call.resolve()
        }
    }

    // MARK: Odbiór

    /// Wołane przez CoreMIDI na jego własnym wątku.
    private func receive(_ list: UnsafePointer<MIDIEventList>, source: Int) {
        var messages: [Message] = []
        let wordsOffset = MemoryLayout<MIDIEventPacket>.offset(of: \MIDIEventPacket.words)!
        for packet in list.unsafeSequence() {
            let count = Int(packet.pointee.wordCount)
            let words = UnsafeRawPointer(packet).advanced(by: wordsOffset).assumingMemoryBound(to: UInt32.self)
            var i = 0
            while i < count {
                let word = words[i]
                let type = word >> 28
                // Typ 2 to zwykłe komunikaty kanałowe. Systemowe (clock, active sensing, sysex) pomijamy.
                if type == 2 {
                    messages.append(Message(status: UInt8((word >> 16) & 0xff),
                                            data1: UInt8((word >> 8) & 0x7f),
                                            data2: UInt8(word & 0x7f)))
                }
                switch type {
                case 0, 1, 2: i += 1
                case 3, 4: i += 2
                default: i += 4
                }
            }
        }
        guard !messages.isEmpty else { return }
        let time = ProcessInfo.processInfo.systemUptime
        DispatchQueue.main.async {
            for message in messages { self.deliver(message, source: source, time: time) }
        }
    }

    private func deliver(_ m: Message, source: Int, time: TimeInterval) {
        if m.status & 0xf0 == 0x90 && m.data2 > 0 {
            // Pianino połączone naraz przez USB i Bluetooth przysyła każdą nutę dwa razy.
            if let last = lastNoteOn[m.data1], last.source != source, time - last.time < 0.03 { return }
            lastNoteOn[m.data1] = (time, source)
        }
        notifyListeners("midi", data: ["status": Int(m.status), "data1": Int(m.data1), "data2": Int(m.data2)])
    }

    // MARK: Urządzenia

    private func refreshSources() {
        guard started else { return }
        let current = sources()
        for source in current where !connected.contains(source) {
            MIDIPortConnectSource(inPort, source, UnsafeMutableRawPointer(bitPattern: UInt(source)))
        }
        for source in connected where !current.contains(source) {
            MIDIPortDisconnectSource(inPort, source)
        }
        connected = Set(current)
        notifyListeners("devicesChanged", data: ["names": current.map(name)])
    }

    private func sources() -> [MIDIEndpointRef] {
        (0..<MIDIGetNumberOfSources()).map { MIDIGetSource($0) }.filter(isUsable)
    }

    private func destinations() -> [MIDIEndpointRef] {
        (0..<MIDIGetNumberOfDestinations()).map { MIDIGetDestination($0) }.filter(isUsable)
    }

    /// Odrzuca wbudowane porty sieciowe iOS, które są widoczne nawet bez pianina.
    private func isUsable(_ endpoint: MIDIEndpointRef) -> Bool {
        guard endpoint != 0 else { return false }
        let driver = property(endpoint, kMIDIPropertyDriverOwner) ?? ""
        return !driver.contains("RTP") && !driver.contains("IDAM")
    }

    private func name(_ endpoint: MIDIEndpointRef) -> String {
        property(endpoint, kMIDIPropertyDisplayName) ?? "MIDI"
    }

    private func property(_ object: MIDIObjectRef, _ key: CFString) -> String? {
        var value: Unmanaged<CFString>?
        guard MIDIObjectGetStringProperty(object, key, &value) == noErr else { return nil }
        return value?.takeRetainedValue() as String?
    }
}

/// Połączenie telefonów w tej samej sieci („Wspólne granie”): linie tekstu przez TCP. Goście łączą się z zapraszającym.
@objc(PeerPlugin)
public class PeerPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "PeerPlugin"
    public let jsName = "Peer"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "host", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "browse", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "connect", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "send", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "close", returnType: CAPPluginReturnPromise)
    ]

    private static let service = "_doroszmelodie._tcp"
    private static let port: NWEndpoint.Port = 47474
    private static let maxLine = 8 * 1024 * 1024
    private static let noNetwork = "Brak dostępu do sieci lokalnej. Włącz go: Ustawienia, Prywatność i ochrona, Sieć lokalna, Doroszowe Melodie. Jeśli jest włączony, uruchom iPhone'a ponownie."

    // Cały stan poniżej jest używany tylko na głównym wątku; tam też działa sieć (queue: .main).
    private var listener: NWListener?
    private var browser: NWBrowser?
    private final class Peer {
        let id: Int
        let connection: NWConnection
        var buffer = Data()
        /// Do kiedy próbujemy się połączyć.
        let deadline = Date().addingTimeInterval(12)
        init(id: Int, connection: NWConnection) {
            self.id = id
            self.connection = connection
        }
    }
    /// Połączone telefony. Zapraszający ma ich kilka, gość jeden.
    private var peers: [Int: Peer] = [:]
    private var nextId = 1
    /// Zapas ponad liczbę osób: nadmiarowym telefonom aplikacja odpowiada, że nie ma miejsca.
    private static let maxPeers = 8

    private func parameters() -> NWParameters {
        let tcp = NWProtocolTCP.Options()
        // Bez łączenia małych paczek: liczy się czas, a nie ilość danych.
        tcp.noDelay = true
        tcp.connectionTimeout = 6
        let p = NWParameters(tls: nil, tcp: tcp)
        p.allowLocalEndpointReuse = true
        return p
    }

    @objc func host(_ call: CAPPluginCall) {
        let name = call.getString("name") ?? "Telefon"
        DispatchQueue.main.async {
            self.stopAll()
            let address = Self.address()
            guard let listener = try? NWListener(using: self.parameters(), on: Self.port) else {
                call.reject("Nie udało się zaprosić. Zamknij aplikację i spróbuj ponownie.")
                return
            }
            listener.service = NWListener.Service(name: "\(name)|\(address ?? "")", type: Self.service)
            // Adres od razu: gdy iPhone czeka na zgodę na sieć lokalną, listener długo nie zgłasza gotowości.
            call.resolve(address.map { ["address": $0] } ?? [:])
            listener.stateUpdateHandler = { [weak self, weak listener] state in
                guard let self, let listener, listener === self.listener else { return }
                switch state {
                case .ready: self.notifyListeners("problem", data: ["text": ""])
                case .waiting: self.notifyListeners("problem", data: ["text": Self.noNetwork])
                case .failed: self.notifyListeners("closed", data: ["reason": "Nie udało się zaprosić. Zamknij aplikację i spróbuj ponownie."])
                default: break
                }
            }
            listener.newConnectionHandler = { [weak self] incoming in
                guard let self, self.peers.count < Self.maxPeers else { incoming.cancel(); return }
                self.adopt(incoming)
            }
            self.listener = listener
            listener.start(queue: .main)
        }
    }

    /// `keep`: telefon dalej jest widoczny dla innych (synchronizacja utworów).
    @objc func browse(_ call: CAPPluginCall) {
        let keep = call.getBool("keep") ?? false
        DispatchQueue.main.async {
            if !keep { self.stopAll() }
            let browser = NWBrowser(for: .bonjour(type: Self.service, domain: nil), using: self.parameters())
            browser.stateUpdateHandler = { [weak self, weak browser] state in
                guard let self, let browser, browser === self.browser else { return }
                switch state {
                case .ready: self.notifyListeners("problem", data: ["text": ""])
                // Po zgodzie szukanie rusza samo, więc nie zamykamy ekranu.
                case .waiting: self.notifyListeners("problem", data: ["text": Self.noNetwork])
                case .failed: self.notifyListeners("closed", data: ["reason": Self.noNetwork])
                default: break
                }
            }
            browser.browseResultsChangedHandler = { [weak self, weak browser] results, _ in
                guard let self, let browser, browser === self.browser else { return }
                let names = results.compactMap { result -> String? in
                    if case let .service(name, _, _, _) = result.endpoint { return name }
                    return nil
                }
                self.notifyListeners("found", data: ["names": names.sorted()])
            }
            self.browser = browser
            browser.start(queue: .main)
            call.resolve(Self.address().map { ["address": $0] } ?? [:])
        }
    }

    @objc func connect(_ call: CAPPluginCall) {
        guard let address = call.getString("address"), let ip = IPv4Address(address) else {
            call.reject("Nieprawidłowy adres.")
            return
        }
        DispatchQueue.main.async {
            self.dropConnections()
            self.adopt(NWConnection(host: .ipv4(ip), port: Self.port, using: self.parameters()))
            call.resolve()
        }
    }

    @objc func send(_ call: CAPPluginCall) {
        guard let text = call.getString("text") else {
            call.reject("Brak tekstu.")
            return
        }
        // Do jednego telefonu albo do wszystkich.
        let only = call.getInt("peer")
        DispatchQueue.main.async {
            let data = Data((text + "\n").utf8)
            for peer in self.peers.values where only == nil || only == peer.id {
                peer.connection.send(content: data, completion: .contentProcessed { _ in })
            }
            call.resolve()
        }
    }

    @objc func close(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            self.stopAll()
            call.resolve()
        }
    }

    private func adopt(_ connection: NWConnection) {
        let peer = Peer(id: nextId, connection: connection)
        nextId += 1
        peers[peer.id] = peer
        connection.stateUpdateHandler = { [weak self, weak peer] state in
            guard let self, let peer, self.peers[peer.id] === peer else { return }
            switch state {
            case .ready:
                self.notifyListeners("open", data: ["peer": peer.id])
                self.receive(peer)
            case .waiting(let error): self.retry(peer, error)
            case .failed, .cancelled: self.lost(peer)
            default: break
            }
        }
        connection.start(queue: .main)
    }

    /// iPhone pyta o sieć lokalną dopiero przy pierwszym połączeniu, więc czekamy na odpowiedź zamiast od razu się poddać.
    private func retry(_ peer: Peer, _ error: NWError) {
        // Odmowa: drugi telefon nie zaprasza.
        if case .posix(let code) = error, code == .ECONNREFUSED { lost(peer); return }
        let denied = peer.connection.currentPath?.unsatisfiedReason == .localNetworkDenied
        if Date() > peer.deadline { lost(peer, reason: denied ? Self.noNetwork : nil); return }
        DispatchQueue.main.asyncAfter(deadline: .now() + 1) { [weak self, weak peer] in
            guard let self, let peer, self.peers[peer.id] === peer, case .waiting = peer.connection.state else { return }
            peer.connection.restart()
        }
    }

    private func receive(_ from: Peer) {
        from.connection.receive(minimumIncompleteLength: 1, maximumLength: 65536) { [weak self, weak from] data, _, complete, error in
            guard let self, let from, self.peers[from.id] === from else { return }
            if let data { from.buffer.append(data) }
            while let end = from.buffer.firstIndex(of: 0x0A) {
                let line = String(decoding: from.buffer[from.buffer.startIndex..<end], as: UTF8.self)
                from.buffer = Data(from.buffer[from.buffer.index(after: end)...])
                self.notifyListeners("text", data: ["peer": from.id, "text": line])
            }
            if complete || error != nil || from.buffer.count > Self.maxLine { self.lost(from) } else { self.receive(from) }
        }
    }

    private func lost(_ which: Peer, reason: String? = nil) {
        guard peers[which.id] === which else { return }
        peers[which.id] = nil
        which.connection.cancel()
        var data: [String: Any] = ["peer": which.id]
        if let reason { data["reason"] = reason }
        notifyListeners("closed", data: data)
    }

    private func dropConnections() {
        let old = peers.values
        peers = [:]
        for peer in old { peer.connection.cancel() }
    }

    private func stopAll() {
        dropConnections()
        let oldListener = listener, oldBrowser = browser
        listener = nil
        browser = nil
        oldListener?.cancel()
        oldBrowser?.cancel()
    }

    /// Adres w Wi‑Fi (en0) albo we własnym hotspocie (bridge).
    private static func address() -> String? {
        var first: UnsafeMutablePointer<ifaddrs>?
        guard getifaddrs(&first) == 0 else { return nil }
        defer { freeifaddrs(first) }
        var found: [String: String] = [:]
        var next = first
        while let item = next {
            next = item.pointee.ifa_next
            guard let addr = item.pointee.ifa_addr, addr.pointee.sa_family == UInt8(AF_INET) else { continue }
            var text = [CChar](repeating: 0, count: Int(NI_MAXHOST))
            guard getnameinfo(addr, socklen_t(addr.pointee.sa_len), &text, socklen_t(text.count), nil, 0, NI_NUMERICHOST) == 0 else { continue }
            found[String(cString: item.pointee.ifa_name)] = String(cString: text)
        }
        return found["en0"] ?? found.first { $0.key.hasPrefix("bridge") }?.value ?? found.first { $0.key.hasPrefix("en") }?.value
    }
}
