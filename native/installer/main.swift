import Cocoa

final class Installer: NSObject, NSApplicationDelegate, NSWindowDelegate, URLSessionDownloadDelegate {
    var window: NSWindow!
    let heading = NSTextField(labelWithString: "Install CVS")
    let detail = NSTextField(wrappingLabelWithString: "A small installer. The complete simulator downloads when you’re ready.")
    let status = NSTextField(wrappingLabelWithString: "")
    let progress = NSProgressIndicator()
    let primary = NSButton(title: "Install CVS", target: nil, action: nil)
    let cancel = NSButton(title: "Cancel", target: nil, action: nil)
    var release: CVSRelease?
    var installed: URL?
    var task: URLSessionTask?
    var session: URLSession!
    var working: URL?
    var installing = false

    func applicationDidFinishLaunching(_ notification: Notification) {
        let menu = NSMenu()
        let item = NSMenuItem(); menu.addItem(item); item.submenu = NSMenu()
        item.submenu?.addItem(withTitle: "Quit CVS Installer", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        NSApp.mainMenu = menu
        window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 520, height: 360),
                          styleMask: [.titled, .closable, .miniaturizable], backing: .buffered, defer: false)
        window.title = "CVS Installer"; window.delegate = self; window.center()
        let content = NSStackView()
        content.orientation = .vertical; content.alignment = .leading; content.spacing = 16
        content.edgeInsets = NSEdgeInsets(top: 28, left: 30, bottom: 26, right: 30)
        heading.font = .systemFont(ofSize: 28, weight: .bold)
        detail.font = .systemFont(ofSize: 14)
        detail.textColor = .secondaryLabelColor
        status.font = .systemFont(ofSize: 12)
        status.textColor = .secondaryLabelColor
        for label in [detail, status] { label.preferredMaxLayoutWidth = 460 }
        progress.style = .bar; progress.isIndeterminate = false; progress.minValue = 0; progress.maxValue = 1
        primary.bezelStyle = .rounded; primary.keyEquivalent = "\r"; primary.target = self; primary.action = #selector(start)
        cancel.bezelStyle = .rounded; cancel.target = self; cancel.action = #selector(cancelDownload)
        cancel.isHidden = true
        let buttons = NSStackView(views: [primary, cancel]); buttons.spacing = 12
        [heading, detail, progress, status, buttons].forEach(content.addArrangedSubview)
        window.contentView = content
        progress.widthAnchor.constraint(equalToConstant: 460).isActive = true
        status.heightAnchor.constraint(greaterThanOrEqualToConstant: 48).isActive = true
        window.makeKeyAndOrderFront(nil); NSApp.activate(ignoringOtherApps: true)
        session = URLSession(configuration: .default, delegate: self, delegateQueue: .main)
        if let app = CVSInstall.existingApp() { ready(app, existing: true) }
        else { loadRelease() }
    }

    func loadRelease() {
        primary.isEnabled = false
        status.stringValue = "Finding the latest CVS release…"
        var request = URLRequest(url: InstallerConfig.feed)
        request.timeoutInterval = 30; request.cachePolicy = .reloadIgnoringLocalCacheData
        task = session.dataTask(with: request) { [weak self] data, response, error in
            DispatchQueue.main.async {
                guard let self else { return }
                self.task = nil
                do {
                    if let error { throw error }
                    guard (response as? HTTPURLResponse)?.statusCode == 200, let data else {
                        throw InstallFailure("GitHub is unavailable. Check your connection and try again.")
                    }
                    let release = try ReleaseFeed.latest(data)
                    self.release = release
                    self.detail.stringValue = "CVS \(release.version) · Apple silicon Mac\nDownloads the simulator, robot models, and intro once. Future updates happen inside CVS."
                    self.status.stringValue = "Download: \(self.bytes(release.size))\nInstalls in your Applications folder. No GitHub account needed."
                    self.primary.title = "Install CVS"; self.primary.isEnabled = true
                } catch { self.failed(error) }
            }
        }
        task?.resume()
    }

    @objc func start() {
        if let installed {
            NSWorkspace.shared.openApplication(at: installed, configuration: .init()) { _, error in
                DispatchQueue.main.async {
                    if let error { self.failed(error) } else { NSApp.terminate(nil) }
                }
            }
            return
        }
        guard let release else { loadRelease(); return }
        do {
            working = FileManager.default.temporaryDirectory.appendingPathComponent("cvs-download-" + UUID().uuidString)
            try FileManager.default.createDirectory(at: working!, withIntermediateDirectories: false)
            primary.isEnabled = false; cancel.isHidden = false
            heading.stringValue = "Downloading CVS"
            progress.doubleValue = 0
            status.stringValue = "Connecting to GitHub…"
            var request = URLRequest(url: release.archive); request.timeoutInterval = 60
            task = session.downloadTask(with: request); task?.resume()
        } catch { failed(error) }
    }

    func urlSession(_ session: URLSession, downloadTask: URLSessionDownloadTask,
                    didWriteData bytesWritten: Int64, totalBytesWritten: Int64, totalBytesExpectedToWrite: Int64) {
        guard let release else { return }
        progress.doubleValue = min(1, Double(totalBytesWritten) / Double(release.size))
        status.stringValue = "\(bytes(totalBytesWritten)) of \(bytes(release.size))\nFuture updates can reuse unchanged files."
    }

    func urlSession(_ session: URLSession, downloadTask: URLSessionDownloadTask, didFinishDownloadingTo location: URL) {
        guard let working, let release else { return }
        do {
            guard (downloadTask.response as? HTTPURLResponse)?.statusCode == 200 else {
                throw InstallFailure("GitHub could not provide the app download. Please try again.")
            }
            let archive = working.appendingPathComponent("CVS.zip")
            try FileManager.default.moveItem(at: location, to: archive)
            installing = true; task = nil; cancel.isHidden = true
            heading.stringValue = "Installing CVS"
            status.stringValue = "Verifying the signed download and unpacking the simulator…"
            progress.isIndeterminate = true; progress.startAnimation(nil)
            DispatchQueue.global(qos: .userInitiated).async {
                do {
                    try CVSInstall.install(archive, release: release, at: CVSInstall.destination)
                    DispatchQueue.main.async {
                        self.installing = false; self.cleanDownload(); self.ready(CVSInstall.destination, existing: false)
                    }
                } catch { DispatchQueue.main.async { self.installing = false; self.failed(error) } }
            }
        } catch { failed(error) }
    }

    func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: Error?) {
        if let error, (error as NSError).code != NSURLErrorCancelled { failed(error) }
    }

    @objc func cancelDownload() {
        task?.cancel(); task = nil; cleanDownload()
        heading.stringValue = "Download cancelled"
        status.stringValue = "Nothing was installed. You can try again whenever you’re ready."
        primary.title = "Try Again"; primary.isEnabled = true; cancel.isHidden = true
        progress.doubleValue = 0
    }

    func ready(_ app: URL, existing: Bool) {
        installed = app
        heading.stringValue = existing ? "CVS is already installed" : "CVS is ready"
        detail.stringValue = existing ? "Open your existing copy to play or check for updates. There’s no need to download it again." : "The simulator is installed. Future updates are available from CVS → Check for Updates… in the menu bar."
        status.stringValue = app.path
        progress.stopAnimation(nil); progress.isIndeterminate = false; progress.doubleValue = 1
        primary.title = "Open CVS"; primary.isEnabled = true; cancel.isHidden = true
    }

    func failed(_ error: Error) {
        task = nil; cleanDownload()
        heading.stringValue = "Couldn’t finish setup"
        status.stringValue = error.localizedDescription
        progress.stopAnimation(nil); progress.isIndeterminate = false; progress.doubleValue = 0
        primary.title = "Try Again"; primary.isEnabled = true; cancel.isHidden = true
    }

    func bytes(_ count: Int64) -> String { ByteCountFormatter.string(fromByteCount: count, countStyle: .file) }
    func cleanDownload() { if let working { try? FileManager.default.removeItem(at: working) }; working = nil }
    func windowShouldClose(_ sender: NSWindow) -> Bool { !installing }
    func applicationShouldTerminate(_ sender: NSApplication) -> NSApplication.TerminateReply { installing ? .terminateCancel : .terminateNow }
    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { true }
    func applicationWillTerminate(_ notification: Notification) { task?.cancel(); cleanDownload() }
}

// Exercise the same verification and installation code without changing a user's Applications folder.
if CommandLine.arguments.count == 5, CommandLine.arguments[1] == "--test-install" {
    do {
        let release = try ReleaseFeed.latest(Data(contentsOf: URL(fileURLWithPath: CommandLine.arguments[3])))
        try CVSInstall.install(URL(fileURLWithPath: CommandLine.arguments[2]), release: release,
                               at: URL(fileURLWithPath: CommandLine.arguments[4]))
        print("Verified and installed CVS \(release.version)")
        exit(0)
    } catch { fputs("\(error.localizedDescription)\n", stderr); exit(1) }
}
let app = NSApplication.shared
let delegate = Installer()
app.delegate = delegate; app.setActivationPolicy(.regular); app.run()
