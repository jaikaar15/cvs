# Focused app update staging

Authorized scope: the latest Strategy Board and Autonomous Lab with L3/core fixes after QA. Other planned modes/robots remain on a separate feature branch and are not part of this focused update.

Follow-up runtime **3b827e946748d96c664db219e1b971d2b6567dfc** has a measured tray-contact scan optimization but is **not a release candidate**: its unchanged strict test returns 2.010492×, below >3×. Repeated medians and regression evidence are in `performance-review.md`; the publishing-Mac steps and exact native fixture prerequisites are in `native-staging-checklist.md`. The e182c6d web ZIP below is retained as the earlier staging artifact, not represented as the new runtime's native package.

The separate [native storage QA harness](../../native/qa/README.md) now provides an opt-in disposable-account seed/inspect path and a key-free runner for the unchanged canonical Mac test/build gate. Its implementation does not establish a native migration pass: the normal packaged app must visibly recover the seeded entries and pass the four-entry workflow. Production `App.swift`, packaging, updater and physics remain unchanged by this tooling checkpoint.

## Established channel

`native/release.py VERSION NOTES [--publish]` uses the existing public `jaikaar15/cvs-downloads` GitHub release channel and Sparkle feed. It verifies the signing key against `native/updates.json`, fetches canonical archives/feed, enforces increasing version/build, runs `npm test`, builds the native installer, signs the app archive and available deltas, verifies those signatures, and only publishes with `--publish`.

Current supported version remains **0.2.1, build 3**. No version bump, signing-account/public-key change, update-feed edit, release, merge or deployment was made. The next version/build must be derived from the current feed again at release time.

## Preserved supported archive

`.releases/CVS-0.2.1.zip` is the canonical 206,625,258-byte published archive. Its feed Ed25519 signature verifies against the unchanged configured public key; Info.plist identifies 0.2.1/build 3. SHA-256: `35668c7e42f19c80b7406557420a09a15128523e14818f87721da52b511cca9b`. Keep this archive for Sparkle delta generation. Machine-readable evidence: `artifacts/l3/supported-archive.json`.

## Browser upgrade regression

`node scripts/browser-upgrade.mjs` serves the extracted supported app's web bundle, then swaps to the newly built `dist` at the same origin in one Chromium profile. It loads the old menu, retains seeded valid plan + invalid legacy plan + valid routine, swaps bundles, saves another valid plan, reloads all four, repairs the legacy plan, generates and runs it successfully. Screenshot and assertions: `artifacts/update/`.

The 0.2.1 archive does not contain Strategy Board/Autonomous Lab, so the old-origin plans were **seeded**, not created through a nonexistent old editor. This confirms browser-bundle storage preservation, not a macOS/Sparkle/WebKit upgrade. NativeApp.swift uses a persistent normal WKWebsiteDataStore; only smoke mode uses nonpersistent storage. Those paths were not changed.

## Remaining release gates

- L3 manual/STM keyboard and deterministic checks pass at e182c6d. Real A-brace dimensions/placement still require official reference verification; a diagonal-leg contact remains an open physical-fidelity question.
- Strict `npm test` performance threshold stays >3×. Final sequential isolated runs record main at 2.204761× and core e182c6d at 2.090904×. Both fail; the core sample is approximately 5% slower. Logs are retained in `artifacts/core-final/`.
- Linux cannot execute the macOS arm64 app, AppKit/Swift installer tooling, Sparkle native verification or signing Keychain. GitHub's macOS build/test workflow passes final core e182c6d, but does not exercise installation, a real Sparkle upgrade, persistent WebKit plans, or USB controllers.
- A signed packaged update and real supported-version native upgrade remain unverified. Do not publish while these gates are unresolved.

## Prepared payload

`.releases/staging/CVS-e182c6d-web-payload.zip` contains the built `site/` payload from e182c6d, including the Strategy Board and Autonomous Lab code. ZIP integrity and entry checks pass. It is 38,063,875 bytes, SHA-256 `3f43b04171dbe24288feafaecfc0f6b678d43690fc46aba95f6d5494d31c65da`. It is not a macOS app, installer or signed update. Manifest: `artifacts/update/staged-web-payload.json`.

The existing CI job builds **the downloader installer**, not a new packaged CVS app. Its success therefore does not verify that new web features are present in a native app package. A full `native/build.sh` / release build and an actual supported-version native upgrade remain required on a Mac.

## Reference-access handoff

The user explicitly approved content.vexrobotics.com, instructions.online and builds.vex.com. The request was retried once after that new evidence. It is now `pending_confirmation`, with no settings change observed (revision 1, allowed_hosts empty). The tool says: “Wait for the parent Dot to confirm that the settings were saved before retrying.” No download retry or proxy bypass was attempted after that instruction.

Pending card message ID: `9521f111cbd08196817873184d81787a~9521f111cbd08196817873184d81787a~CalpicoMessage~Sentinel_53dce35ce2488191a9fa10eae4e96685`. Expires 2026-12-02T03:04:17Z. This is an environment-save handoff, not a request for the user to approve the same hosts again.
