import CryptoKit
import Foundation

// Verification only needs the public key. Never request the signing key here.
guard CommandLine.arguments.count == 4,
      let keyData = Data(base64Encoded: CommandLine.arguments[1]),
      let signature = Data(base64Encoded: CommandLine.arguments[3]) else {
    fputs("Usage: verify-update PUBLIC_KEY FILE SIGNATURE\n", stderr)
    exit(1)
}
do {
    let key = try Curve25519.Signing.PublicKey(rawRepresentation: keyData)
    let file = try Data(contentsOf: URL(fileURLWithPath: CommandLine.arguments[2]), options: .mappedIfSafe)
    guard key.isValidSignature(signature, for: file) else {
        fputs("Invalid update signature\n", stderr)
        exit(1)
    }
    print("Verified \(URL(fileURLWithPath: CommandLine.arguments[2]).lastPathComponent)")
} catch {
    fputs("Update verification failed: \(error)\n", stderr)
    exit(1)
}
