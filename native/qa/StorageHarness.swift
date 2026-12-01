// Standalone QA target. native/build.sh neither compiles nor copies this file.
import Cocoa
import WebKit
import Darwin

let cvsBundleID = "local.cvs.simulator"
struct QAError: Error, CustomStringConvertible {
    let description: String
    init(_ message: String) { description = message }
}
struct Account {
    let uid: UInt32
    let effectiveUID: UInt32
    let name: String
    let home: String
    let foundationHome: String
    func validate(acknowledged: String) throws {
        guard uid >= 500, uid == effectiveUID, name == acknowledged,
              name.range(of: "^cvs-qa-[a-z0-9-]+$", options: .regularExpression) != nil,
              home == "/Users/" + name, foundationHome == home else {
            throw QAError("Use a fresh disposable cvs-qa-* macOS login, with --disposable-account matching that login. Root, sudo and HOME overrides are not allowed.")
        }
    }
    static func current() throws -> Account {
        guard let record = getpwuid(getuid()), let name = record.pointee.pw_name, let home = record.pointee.pw_dir else {
            throw QAError("Cannot resolve the actual macOS login")
        }
        return Account(uid: getuid(), effectiveUID: geteuid(), name: String(cString: name),
                       home: String(cString: home), foundationHome: FileManager.default.homeDirectoryForCurrentUser.path)
    }
}
struct Session: Codable {
    let version: Int
    let uid: UInt32
    let username: String
    let home: String
    let nonce: String
    let bundleID: String
    func validate(account: Account) throws {
        guard version == 1, uid == account.uid, username == account.name, home == account.home,
              bundleID == cvsBundleID, UUID(uuidString: nonce) != nil else { throw QAError("QA session does not match this account") }
    }
}
func privatePath(_ url: URL, directory: Bool, account: Account) throws {
    let attributes = try FileManager.default.attributesOfItem(atPath: url.path)
    guard url.resolvingSymlinksInPath().path == url.path,
          attributes[.type] as? FileAttributeType == (directory ? .typeDirectory : .typeRegular),
          (attributes[.ownerAccountID] as? NSNumber)?.uint32Value == account.uid,
          (attributes[.posixPermissions] as? NSNumber)?.intValue == (directory ? 0o700 : 0o600) else {
        throw QAError("QA session path must be private, owned by this login, and not a symlink")
    }
}
func sessionRoot(_ account: Account) -> URL { URL(fileURLWithPath: account.home).appendingPathComponent(".cvs-native-qa") }
func loadSession(_ account: Account) throws -> Session {
    let root = sessionRoot(account), file = root.appendingPathComponent("session.json")
    try privatePath(root, directory: true, account: account)
    try privatePath(file, directory: false, account: account)
    let data = try Data(contentsOf: file)
    guard data.count < 4096 else { throw QAError("Invalid session file") }
    let session = try JSONDecoder().decode(Session.self, from: data)
    try session.validate(account: account)
    return session
}
func initialize(_ account: Account) throws {
    let fm = FileManager.default, root = sessionRoot(account)
    let existing = ["Library/WebKit/\(cvsBundleID)", "Library/Caches/\(cvsBundleID)",
                    "Library/Preferences/\(cvsBundleID).plist", "Library/Application Support/\(cvsBundleID)"]
    guard !fm.fileExists(atPath: root.path), !existing.contains(where: { fm.fileExists(atPath: account.home + "/" + $0) }) else {
        throw QAError("Account already has CVS or QA data. Use a fresh disposable account; this tool never clears existing data.")
    }
    try fm.createDirectory(at: root, withIntermediateDirectories: false, attributes: [.posixPermissions: 0o700])
    let s = Session(version: 1, uid: account.uid, username: account.name, home: account.home,
                    nonce: UUID().uuidString, bundleID: cvsBundleID)
    let file = root.appendingPathComponent("session.json")
    try JSONEncoder().encode(s).write(to: file, options: .withoutOverwriting)
    try fm.setAttributes([.posixPermissions: 0o600], ofItemAtPath: file.path)
    print("Initialized disposable QA session at \(root.path). No WKWebView or app storage was opened.")
}
func selfTest() throws {
    let a = Account(uid: 501, effectiveUID: 501, name: "cvs-qa-test", home: "/Users/cvs-qa-test", foundationHome: "/Users/cvs-qa-test")
    try a.validate(acknowledged: a.name)
    let bad = [
        Account(uid: 0, effectiveUID: 0, name: a.name, home: a.home, foundationHome: a.home),
        Account(uid: 501, effectiveUID: 0, name: a.name, home: a.home, foundationHome: a.home),
        Account(uid: 501, effectiveUID: 501, name: "owner", home: "/Users/owner", foundationHome: "/Users/owner"),
        Account(uid: 501, effectiveUID: 501, name: a.name, home: a.home, foundationHome: "/Users/owner")
    ]
    for b in bad {
        do { try b.validate(acknowledged: b.name); throw QAError("Unsafe account was accepted") }
        catch let error as QAError { if error.description == "Unsafe account was accepted" { throw error } }
    }
    do { try a.validate(acknowledged: "cvs-qa-other"); throw QAError("Wrong acknowledgement accepted") }
    catch let error as QAError { if error.description == "Wrong acknowledgement accepted" { throw error } }
    let s = Session(version: 1, uid: a.uid, username: a.name, home: a.home, nonce: UUID().uuidString, bundleID: cvsBundleID)
    try s.validate(account: a)
    let badSession = Session(version: 1, uid: 502, username: a.name, home: a.home, nonce: s.nonce, bundleID: cvsBundleID)
    do { try badSession.validate(account: a); throw QAError("Other account session accepted") }
    catch let error as QAError { if error.description == "Other account session accepted" { throw error } }
    print("PASS: native QA identity/session guards (7 cases); no WebKit store opened")
}

final class StorageHarness: NSObject, NSApplicationDelegate, WKNavigationDelegate {
    let account: Account
    let session: Session
    let mode: String
    let server = Process()
    let lifetime = Pipe()
    var web: WKWebView!
    var window: NSWindow!
    var finishing = false
    var didRun = false
    init(account: Account, session: Session, mode: String) { self.account = account; self.session = session; self.mode = mode }
    func applicationDidFinishLaunching(_ notification: Notification) {
        let others = NSWorkspace.shared.runningApplications.filter { $0.bundleIdentifier == cvsBundleID && $0.processIdentifier != getpid() }
        guard others.isEmpty else { fail("Quit CVS and any other QA helper before using its persistent store"); return }
        guard Bundle.main.bundleIdentifier == cvsBundleID, Bundle.main.object(forInfoDictionaryKey: "CVSStorageQA") as? Bool == true else {
            fail("This must run from the separately built CVS storage QA bundle"); return
        }
        let configuration = WKWebViewConfiguration()
        configuration.websiteDataStore = .default() // Same default store and bundle identity as the normal app.
        guard configuration.websiteDataStore.isPersistent else { fail("Expected normal persistent WebKit store"); return }
        web = WKWebView(frame: NSRect(x: 0, y: 0, width: 700, height: 240), configuration: configuration)
        web.navigationDelegate = self
        window = NSWindow(contentRect: web.frame, styleMask: [.titled, .closable], backing: .buffered, defer: false)
        window.title = "CVS STORAGE QA — disposable account only"
        window.contentView = web; window.center(); window.makeKeyAndOrderFront(nil)
        let resources = Bundle.main.resourceURL!
        server.executableURL = Bundle.main.bundleURL.appendingPathComponent("Contents/MacOS/node")
        server.arguments = [resources.appendingPathComponent("server.mjs").path, session.nonce]
        let output = Pipe(); server.standardOutput = output; server.standardInput = lifetime
        server.terminationHandler = { [weak self] _ in DispatchQueue.main.async { if let self, !self.finishing { self.fail("QA loopback server stopped; ensure port 5186 is free") } } }
        do { try server.run() } catch { fail(error.localizedDescription); return }
        DispatchQueue.main.asyncAfter(deadline: .now() + 30) { [weak self] in
            if let self, !self.finishing { self.fail("QA operation timed out") }
        }
        DispatchQueue.global().async { [weak self] in
            var bytes = Data()
            while bytes.count < 4096 {
                let chunk = output.fileHandleForReading.availableData
                if chunk.isEmpty { break }
                bytes.append(chunk)
                if bytes.contains(10) { break }
            }
            let line = String(data: bytes, encoding: .utf8)?.trimmingCharacters(in: .whitespacesAndNewlines)
            DispatchQueue.main.async {
                guard let self, !self.finishing else { return }
                let expected = "http://127.0.0.1:5186/native-storage-qa/\(self.session.nonce)"
                guard line == expected, let url = URL(string: expected) else { self.fail("Unexpected QA server origin"); return }
                self.web.load(URLRequest(url: url))
            }
        }
    }
    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        let expected = "http://127.0.0.1:5186/native-storage-qa/\(session.nonce)"
        decisionHandler(action.request.url?.absoluteString == expected ? .allow : .cancel)
    }
    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) { fail(error.localizedDescription) }
    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        guard !didRun else { return }; didRun = true
        do {
            let script = try String(contentsOf: Bundle.main.resourceURL!.appendingPathComponent("storage-ops.js"), encoding: .utf8)
            webView.callAsyncJavaScript(script, arguments: ["mode": mode, "nonce": session.nonce], in: nil, in: .page) { result in
                switch result {
                case .failure(let error): self.fail(error.localizedDescription)
                case .success(let value):
                    guard let text = value as? String, let data = text.data(using: .utf8) else { self.fail("Invalid storage report"); return }
                    do {
                        guard var report = try JSONSerialization.jsonObject(with: data) as? [String: Any] else {
                            throw QAError("Invalid storage report object")
                        }
                        report["bundleID"] = Bundle.main.bundleIdentifier
                        report["persistent"] = webView.configuration.websiteDataStore.isPersistent
                        report["username"] = self.account.name
                        report["sourceCommit"] = Bundle.main.object(forInfoDictionaryKey: "CVSQACommit")
                        let file = sessionRoot(self.account).appendingPathComponent("\(self.mode)-\(UUID().uuidString).json")
                        try JSONSerialization.data(withJSONObject: report, options: [.prettyPrinted, .sortedKeys]).write(to: file, options: .withoutOverwriting)
                        try FileManager.default.setAttributes([.posixPermissions: 0o600], ofItemAtPath: file.path)
                        print("QA report: \(file.path)"); print(text); fflush(stdout)
                        // Persistence is verified by a separate inspect launch, never inferred from setItem alone.
                        webView.configuration.websiteDataStore.fetchDataRecords(ofTypes: [WKWebsiteDataTypeLocalStorage]) { _ in self.finish(0) }
                    } catch { self.fail(error.localizedDescription) }
                }
            }
        } catch { fail(error.localizedDescription) }
    }
    func fail(_ message: String) { fputs("QA refused/failed: \(message)\n", stderr); finish(1) }
    func finish(_ code: Int32) {
        guard !finishing else { return }; finishing = true
        try? lifetime.fileHandleForWriting.close()
        // Give WebKit its normal asynchronous disk-write/teardown opportunity.
        DispatchQueue.main.asyncAfter(deadline: .now() + 1) { if self.server.isRunning { self.server.terminate() }; exit(code) }
    }
    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { true }
    func applicationWillTerminate(_ notification: Notification) { try? lifetime.fileHandleForWriting.close(); if server.isRunning { server.terminate() } }
}

do {
    let args = Array(CommandLine.arguments.dropFirst())
    if args == ["--self-test"] { try selfTest(); exit(0) }
    guard args.count == 3, ["init", "seed", "inspect"].contains(args[0]), args[1] == "--disposable-account" else {
        throw QAError("Usage: CVS {init|seed|inspect} --disposable-account cvs-qa-NAME")
    }
    let account = try Account.current(); try account.validate(acknowledged: args[2])
    if args[0] == "init" { try initialize(account); exit(0) }
    let session = try loadSession(account)
    let app = NSApplication.shared, delegate = StorageHarness(account: account, session: session, mode: args[0])
    app.delegate = delegate; app.setActivationPolicy(.accessory); app.run()
} catch { fputs("QA refused/failed: \(error)\n", stderr); exit(1) }
