import Foundation
import CryptoKit

struct InstallFailure: LocalizedError {
    let message: String
    var errorDescription: String? { message }
    init(_ message: String) { self.message = message }
}

struct CVSRelease {
    let version: String
    let build: String
    let archive: URL
    let size: Int64
    let signature: Data
}

final class ReleaseFeed: NSObject, XMLParserDelegate {
    private var items: [CVSRelease] = []
    private var fields: [String: String] = [:]
    private var enclosure: [String: String]?
    private var element = ""
    private var inItem = false
    private var inDeltas = false

    static func latest(_ data: Data) throws -> CVSRelease {
        guard data.count < 2_000_000 else { throw InstallFailure("The update feed is too large.") }
        let delegate = ReleaseFeed()
        let parser = XMLParser(data: data)
        parser.shouldResolveExternalEntities = false
        parser.delegate = delegate
        guard parser.parse(), let latest = delegate.items.max(by: {
            $0.build.compare($1.build, options: .numeric) == .orderedAscending
        }) else { throw InstallFailure("GitHub did not return a valid CVS release. Please try again later.") }
        return latest
    }

    func parser(_ parser: XMLParser, didStartElement name: String, namespaceURI: String?, qualifiedName: String?, attributes: [String: String]) {
        element = name
        if name == "item" { inItem = true; fields = [:]; enclosure = nil }
        if name == "sparkle:deltas" { inDeltas = true }
        if name == "enclosure", inItem, !inDeltas { enclosure = attributes }
    }
    func parser(_ parser: XMLParser, foundCharacters string: String) {
        if inItem { fields[element, default: ""] += string }
    }
    func parser(_ parser: XMLParser, didEndElement name: String, namespaceURI: String?, qualifiedName: String?) {
        if name == "sparkle:deltas" { inDeltas = false }
        guard name == "item" else { return }
        inItem = false
        guard let attrs = enclosure, let location = attrs["url"],
              let url = URL(string: location), url.scheme == "https", url.host == "github.com",
              url.path.hasPrefix("/" + InstallerConfig.repository + "/releases/download/"),
              url.pathExtension == "zip", url.user == nil, url.password == nil,
              let size = Int64(attrs["length"] ?? ""), size > 0, size < 4_000_000_000,
              let signature = Data(base64Encoded: attrs["sparkle:edSignature"] ?? ""), signature.count == 64,
              let build = fields["sparkle:version"]?.trimmingCharacters(in: .whitespacesAndNewlines),
              !build.isEmpty, build.allSatisfy({ $0.isNumber }),
              let version = fields["sparkle:shortVersionString"]?.trimmingCharacters(in: .whitespacesAndNewlines)
        else { return }
        items.append(CVSRelease(version: version, build: build, archive: url, size: size, signature: signature))
    }
}

enum CVSInstall {
    static let fileManager = FileManager.default
    static var testDestination: URL? {
        let args = CommandLine.arguments
        guard let index = args.firstIndex(of: "--test-destination"), index + 1 < args.count else { return nil }
        return URL(fileURLWithPath: args[index + 1])
    }
    static var destination: URL {
        testDestination ?? fileManager.homeDirectoryForCurrentUser.appendingPathComponent("Applications/CVS.app")
    }

    static func information(_ app: URL) -> [String: Any]? {
        guard let data = try? Data(contentsOf: app.appendingPathComponent("Contents/Info.plist")) else { return nil }
        return (try? PropertyListSerialization.propertyList(from: data, format: nil)) as? [String: Any]
    }

    static func existingApp() -> URL? {
        let candidates = testDestination.map { [$0] } ??
            [Bundle.main.bundleURL.deletingLastPathComponent().appendingPathComponent("CVS.app"),
             destination, URL(fileURLWithPath: "/Applications/CVS.app")]
        return candidates.first {
            let info = information($0)
            return info?["CFBundleIdentifier"] as? String == "local.cvs.simulator" &&
                   info?["SUPublicEDKey"] as? String == InstallerConfig.publicKey
        }
    }

    static func verify(_ archive: URL, release: CVSRelease) throws {
        let bytes = try Data(contentsOf: archive, options: .mappedIfSafe)
        guard bytes.count == release.size,
              let keyData = Data(base64Encoded: InstallerConfig.publicKey),
              let key = try? Curve25519.Signing.PublicKey(rawRepresentation: keyData),
              key.isValidSignature(release.signature, for: bytes) else {
            throw InstallFailure("The download failed its signature check. Nothing was installed. Please download it again.")
        }
    }

    static func install(_ archive: URL, release: CVSRelease, at destination: URL) throws {
        try verify(archive, release: release)
        let parent = destination.deletingLastPathComponent()
        try fileManager.createDirectory(at: parent, withIntermediateDirectories: true)
        // Stage beside the destination so the final rename stays on one filesystem.
        let stage = parent.appendingPathComponent(".cvs-install-" + UUID().uuidString)
        try fileManager.createDirectory(at: stage, withIntermediateDirectories: false)
        defer { try? fileManager.removeItem(at: stage) }
        let unpack = Process()
        unpack.executableURL = URL(fileURLWithPath: "/usr/bin/ditto")
        unpack.arguments = ["-xk", archive.path, stage.path]
        try unpack.run(); unpack.waitUntilExit()
        guard unpack.terminationStatus == 0 else { throw InstallFailure("CVS could not be unpacked. Check your free disk space and try again.") }
        let app = stage.appendingPathComponent("CVS.app")
        let info = information(app)
        guard info?["CFBundleIdentifier"] as? String == "local.cvs.simulator",
              info?["CFBundleVersion"] as? String == release.build,
              info?["SUPublicEDKey"] as? String == InstallerConfig.publicKey,
              info?["SUFeedURL"] as? String == InstallerConfig.feed.absoluteString else {
            throw InstallFailure("The downloaded app does not match the signed CVS release.")
        }
        let signature = Process()
        signature.executableURL = URL(fileURLWithPath: "/usr/bin/codesign")
        signature.arguments = ["--verify", "--deep", "--strict", app.path]
        try signature.run(); signature.waitUntilExit()
        guard signature.terminationStatus == 0 else { throw InstallFailure("The extracted app failed its integrity check.") }
        // Never replace an existing app or user file. Existing CVS copies update through Sparkle.
        guard !fileManager.fileExists(atPath: destination.path) else {
            throw InstallFailure("An app already exists at \(destination.path). Open CVS to check for updates, or move that copy before installing.")
        }
        try fileManager.moveItem(at: app, to: destination)
    }
}
