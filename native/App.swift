import Cocoa
import UniformTypeIdentifiers
import WebKit
import Sparkle

final class Simulator: NSObject, NSApplicationDelegate, WKNavigationDelegate, WKScriptMessageHandlerWithReply {
    var updater: SPUStandardUpdaterController?
    let server = Process()
    let controller = IQController()
    let lifetime = Pipe()
    var window: NSWindow!
    var web: WKWebView!
    var origin: URL?
    var quitting = false
    let preview = Bundle.main.bundleIdentifier == "local.cvs.simulator.preview"
    let smoke = CommandLine.arguments.contains("--verify-match")
    private var verificationBusy = false
    private var verificationActivity: NSObjectProtocol?

    func applicationDidFinishLaunching(_ notification: Notification) {
        let menu = NSMenu()
        let main = NSMenuItem()
        menu.addItem(main)
        main.submenu = NSMenu()
        main.submenu?.addItem(withTitle: "About CVS", action: #selector(NSApplication.orderFrontStandardAboutPanel(_:)), keyEquivalent: "")
        let checkUpdates = NSMenuItem(title: "Check for Updates…", action: #selector(checkForUpdates(_:)), keyEquivalent: "")
        checkUpdates.target = self
        if !preview { main.submenu?.addItem(checkUpdates) }
        main.submenu?.addItem(.separator())
        main.submenu?.addItem(withTitle: "Quit CVS", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        let edit = NSMenuItem(title:"Edit", action:nil, keyEquivalent:"")
        menu.addItem(edit)
        edit.submenu = NSMenu(title:"Edit")
        for (name,key,action) in [("Copy","c","copy:"),("Paste","v","paste:"),("Select All","a","selectAll:")] {
            edit.submenu?.addItem(withTitle:name,action:NSSelectorFromString(action),keyEquivalent:key)
        }
        NSApp.mainMenu = menu
        window = NSWindow(contentRect:NSRect(x:0,y:0,width:1120,height:760),styleMask:[.titled,.closable,.miniaturizable,.resizable],backing:.buffered,defer:false)
        window.title = preview ? "CVS Revamp" : "CVS"; window.center()
        let config = WKWebViewConfiguration()
        config.userContentController.addScriptMessageHandler(self, contentWorld: .page, name: "iqUSB")
        config.userContentController.addScriptMessageHandler(self, contentWorld: .page, name: "matchCSV")
        if smoke {
            config.websiteDataStore = .nonPersistent()
            verificationActivity = ProcessInfo.processInfo.beginActivity(
                options: .userInitiatedAllowingIdleSystemSleep, reason: "Verifying a timed CVS match")
            // Surface startup or frame failures even if the match never gets a first frame.
            let diagnostics = WKUserScript(source: """
                // A hidden WebKit window stops getting display callbacks. In verification
                // only, deliver those same pending callbacks on a wall-clock timer.
                const request = requestAnimationFrame.bind(window), cancel = cancelAnimationFrame.bind(window);
                const pending = new Map();
                window.verificationTicks = 0;
                window.requestAnimationFrame = callback => {
                    const id = request(t => { if (pending.delete(id)) callback(t) });
                    pending.set(id, callback);
                    return id;
                };
                window.cancelAnimationFrame = id => { pending.delete(id); cancel(id) };
                window.verifyHiddenFrame = () => {
                    if (!document.hidden || !pending.size) return;
                    window.verificationTicks++;
                    const now = performance.now();
                    for (const [id, callback] of [...pending]) {
                        if (!pending.delete(id)) continue;
                        cancel(id);
                        callback(now);
                    }
                };
                addEventListener('error', e => { window.cvsError = e.message + ' ' + (e.error?.stack || '') })
                addEventListener('unhandledrejection', e => { window.cvsError = String(e.reason) })
                """, injectionTime: .atDocumentStart, forMainFrameOnly: true)
            config.userContentController.addUserScript(diagnostics)
            DispatchQueue.main.asyncAfter(deadline: .now() + 180) { [weak self] in
                self?.error("Native match verification exceeded three minutes.")
            }
        }
        web = WKWebView(frame:window.contentView!.bounds,configuration:config)
        web.navigationDelegate=self
        window.contentView=web; window.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps:true)
        if !smoke, let feed = Bundle.main.object(forInfoDictionaryKey: "SUFeedURL") as? String, !feed.isEmpty {
            updater = SPUStandardUpdaterController(startingUpdater: true, updaterDelegate: nil, userDriverDelegate: nil)
        }
        let resources=Bundle.main.resourceURL!
        server.executableURL=Bundle.main.bundleURL.appendingPathComponent("Contents/MacOS/node")
        server.arguments=[resources.appendingPathComponent("server.mjs").path]
        if preview { server.arguments?.append("--preview") }
        let port=Pipe();server.standardOutput=port;server.standardInput=lifetime
        server.terminationHandler={ [weak self] _ in DispatchQueue.main.async {
            guard let self, !self.quitting else {return}
            self.error("The local simulator server stopped. Check that port \(self.preview ? 5196 : 5186) is available.")
        }}
        do { try server.run() } catch { self.error(error.localizedDescription); return }
        DispatchQueue.global().async {
            let data=port.fileHandleForReading.availableData
            guard let text=String(data:data,encoding:.utf8),let url=URL(string:text.trimmingCharacters(in:.whitespacesAndNewlines)),url.host=="127.0.0.1" else {return}
            DispatchQueue.main.async { self.origin=url;self.web.load(URLRequest(url:url)) }
        }
    }

    @objc func checkForUpdates(_ sender: Any?) {
        guard let updater else {
            let alert = NSAlert()
            alert.messageText = "Updates are being set up"
            alert.informativeText = "This build will receive online updates after the GitHub release feed is configured."
            alert.beginSheetModal(for: window)
            return
        }
        updater.checkForUpdates(sender)
    }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy)->Void) {
        let url=action.request.url
        decisionHandler(url?.scheme=="http" && url?.host==origin?.host && url?.port==origin?.port ? .allow : .cancel)
    }
    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage, replyHandler: @escaping (Any?, String?) -> Void) {
        guard message.frameInfo.isMainFrame, let origin,
              message.frameInfo.securityOrigin.protocol == "http", message.frameInfo.securityOrigin.host == origin.host,
              message.frameInfo.securityOrigin.port == origin.port else { replyHandler(nil, "Invalid origin"); return }
        if message.name == "matchCSV" {
            guard let csv = message.body as? String, csv.utf8.count < 65536,
                  csv.hasPrefix("Finished (UTC),Mode,Robots,Points,Warnings,Loads,Stop time (s)") else {
                replyHandler(nil, "Invalid match history")
                return
            }
            let panel = NSSavePanel()
            panel.allowedContentTypes = [.commaSeparatedText]
            panel.nameFieldStringValue = "cvs-matches.csv"
            panel.beginSheetModal(for: window) { result in
                guard result == .OK, let destination = panel.url else { replyHandler(false, nil); return }
                do {
                    try csv.write(to: destination, atomically: true, encoding: .utf8)
                    replyHandler(true, nil)
                } catch { replyHandler(nil, error.localizedDescription) }
            }
            return
        }
        switch message.body as? String {
        case "connect": replyHandler(self.controller.connect(), nil)
        case "read": replyHandler(self.controller.poll(), nil)
        case "disconnect": self.controller.closePort(); replyHandler(true,nil)
        default: replyHandler(nil,"Unknown action")
        }
    }
    func error(_ message:String) {
        if smoke {fputs(message+"\n",stderr);NSApp.terminate(nil);return}
        let alert=NSAlert();alert.messageText="CVS";alert.informativeText=message;alert.runModal();NSApp.terminate(nil)
    }
    @objc private func verifyHiddenFrame() {
        guard !verificationBusy else { return }
        verificationBusy = true
        web.evaluateJavaScript("if (document.hidden) window.verifyHiddenFrame?.()") { [weak self] _,_ in
            self?.verificationBusy = false
        }
    }
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        if smoke { error("WebKit terminated the verification page.") }
    }
    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        guard smoke else{return}
        // WebKit can throttle both display callbacks and JS timers while occluded.
        // Run at most one fallback frame at a time, still using performance.now().
        let pacer = Timer.scheduledTimer(timeInterval: 1.0 / 60, target: self,
                                        selector: #selector(verifyHiddenFrame), userInfo: nil, repeats: true)
        for seconds in [10, 30, 90] {
            DispatchQueue.main.asyncAfter(deadline: .now() + .seconds(seconds)) {
                webView.evaluateJavaScript("JSON.stringify({hidden:document.hidden, phase:window.cvs?.runner?.phase, fallbackTicks:window.verificationTicks, remaining:window.cvs?.runner?.timeRemaining, error:window.cvsError})") { result, failure in
                    print("Verification status", seconds, result ?? failure?.localizedDescription ?? "No page"); fflush(stdout)
                }
            }
        }
        if let i = CommandLine.arguments.firstIndex(of:"--snapshot"), i+1 < CommandLine.arguments.count {
            let path = CommandLine.arguments[i+1]
            func snapshotWhenReady(_ remaining: Int) {
                webView.evaluateJavaScript("!!window.cvs?.view && window.cvs.runner?.phase === 'running'") { result,_ in
                    guard (result as? Bool) == true else {
                        if remaining>0 { DispatchQueue.main.asyncAfter(deadline:.now()+1){snapshotWhenReady(remaining-1)} }
                        return
                    }
                    webView.takeSnapshot(with:nil) { image,_ in
                        guard let data=image?.tiffRepresentation, let bitmap=NSBitmapImageRep(data:data),
                              let png=bitmap.representation(using:.png,properties:[:]) else {return}
                        try? png.write(to:URL(fileURLWithPath:path))
                    }
                }
            }
            snapshotWhenReady(90)
        }
        let script = """
        const wait = ms => new Promise(r=>setTimeout(r,ms));
        for(let i=0; i<200 && !window.cvs; i++) await wait(100);
        if(!window.cvs) throw Error(window.cvsError || document.body.innerText);

        const open=document.querySelector('.cvs-settings-btn');
        if(!open) throw Error('Settings entry unavailable: '+document.body.innerText);
        open.click();
        const max=document.querySelector('input[value=max]');
        if(!max) throw Error('Max unavailable: '+document.body.innerText);
        max.click();
        const close=[...document.querySelectorAll('button')].find(b=>b.textContent?.trim()==='Done');
        close?.click();
        const mode=document.querySelector('[data-mode="teamwork-solo"]');mode?.click();
        const start=document.querySelector('.cvs-start');if(!start) throw Error('Missing match entry');start.click();
        let resumes=0, controllerSeen=false;
        for(let i=0;i<1400;i++){
            await wait(100);
            if (window.cvsError) throw Error(window.cvsError);
            if (!window.cvs.runner && document.body.innerText.includes('Unable to start the match')) throw Error(document.body.innerText);
            // Verification runs unattended. Returning to Codex can blur the
            // test window and open the normal pause dialog; resume through its UI.
            const resume=document.querySelector('.cvs-pause-btns .cvs-btn-primary');
            if(window.cvs.runner?.paused && resume){resume.click();resumes++}
            const panel=document.querySelector('.cvs-controller-panel');
            if(!controllerSeen && panel && !panel.hidden && window.cvs.runner?.phase==='running'){
                panel.querySelector('button').click();
                controllerSeen=panel.querySelector('button').getAttribute('aria-expanded')==='true'
                    && panel.innerText.includes('Slingshot');
            }
            if(window.cvs.runner?.phase==='ended')break;
        }
        const status=await(await fetch('/api/native/status')).json();
        const report={phase:window.cvs.runner?.phase, paused:window.cvs.runner?.paused,
            remaining:window.cvs.runner?.timeRemaining, resumes, controllerSeen, status, fallbackTicks:window.verificationTicks,
            graphics:JSON.parse(localStorage.getItem('cvs.settings.v1')).graphics, screen:document.body.innerText.slice(-320)};
        if(report.phase!=='ended'||!status.hardware||status.frames<2||report.graphics!=='max'||!controllerSeen)
            throw Error('Native match verification failed: '+JSON.stringify(report));
        return JSON.stringify(report);
        """
        webView.callAsyncJavaScript(script,arguments:[:],in:nil,in:.page){ result in
            pacer.invalidate()
            if let activity = self.verificationActivity { ProcessInfo.processInfo.endActivity(activity) }
            print("Verification:",result);fflush(stdout);NSApp.terminate(nil)
        }
    }
    func applicationShouldTerminateAfterLastWindowClosed(_ sender:NSApplication)->Bool {true}
    func applicationWillTerminate(_ notification:Notification) {
        controller.closePort(); quitting=true;try? lifetime.fileHandleForWriting.close()
    }
}
let app=NSApplication.shared
let delegate=Simulator()
app.delegate=delegate;app.setActivationPolicy(.regular);app.run()
