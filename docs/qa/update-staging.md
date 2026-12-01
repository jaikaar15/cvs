# Focused app update staging

Authorized scope: the latest Strategy Board and Autonomous Lab with L3/core fixes after QA. Other planned modes/robots remain on a separate feature branch and are not part of this focused update.

## Established channel

`native/release.py VERSION NOTES [--publish]` uses the existing public `jaikaar15/cvs-downloads` GitHub release channel and Sparkle feed. It verifies the signing key against `native/updates.json`, fetches canonical archives/feed, enforces increasing version/build, runs `npm test`, builds the native installer, signs the app archive and available deltas, verifies those signatures, and only publishes with `--publish`.

Current supported version remains **0.2.1, build 3**. No version bump, signing-account/public-key change, update-feed edit, release, merge or deployment was made. The next version/build must be derived from the current feed again at release time.

## Preserved supported archive

`.releases/CVS-0.2.1.zip` is the canonical 206,625,258-byte published archive. Its feed Ed25519 signature verifies against the unchanged configured public key; Info.plist identifies 0.2.1/build 3. SHA-256: `35668c7e42f19c80b7406557420a09a15128523e14818f87721da52b511cca9b`. Keep this archive for Sparkle delta generation. Machine-readable evidence: `artifacts/l3/supported-archive.json`.

## Browser upgrade regression

`node scripts/browser-upgrade.mjs` serves the extracted supported app's web bundle, then swaps to the newly built `dist` at the same origin in one Chromium profile. It loads the old menu, retains seeded valid plan + invalid legacy plan + valid routine, swaps bundles, saves another valid plan, reloads all four, repairs the legacy plan, generates and runs it successfully. Screenshot and assertions: `artifacts/update/`.

The 0.2.1 archive does not contain Strategy Board/Autonomous Lab, so the old-origin plans were **seeded**, not created through a nonexistent old editor. This confirms browser-bundle storage preservation, not a macOS/Sparkle/WebKit upgrade. NativeApp.swift uses a persistent normal WKWebsiteDataStore; only smoke mode uses nonpersistent storage. Those paths were not changed.

## Remaining release gates

- Complete L3 manual/STM keyboard and deterministic checks, and verify real A-brace dimensions/placement against official references.
- Strict `npm test` performance threshold stays >3×. Baseline and first core checkpoint miss it on this Linux machine; a latest isolated result must be recorded, not hidden by a weaker threshold.
- Linux cannot execute the macOS arm64 app, AppKit/Swift installer tooling, Sparkle native verification or signing Keychain. GitHub's macOS build/test workflow passed commit 964c330, but does not exercise installation, a real Sparkle upgrade, persistent WebKit plans, or USB controllers.
- A signed packaged update and real supported-version native upgrade remain unverified. Do not publish while these gates are unresolved.
