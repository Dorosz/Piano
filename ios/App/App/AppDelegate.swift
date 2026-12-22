import UIKit
import Capacitor
import CoreMIDI
import CoreAudioKit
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

// Obie klasy są w tym pliku celowo: nowy plik Swift wymagałby ręcznej edycji project.pbxproj.

class MainViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(MidiPlugin())
    }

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
