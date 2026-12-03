# Publishing Mac staging checklist

**Latest continuation:** `8f4c3db` passes 285/285 functional tests and the unchanged strict >3× gate (5.5×) on the publishing Mac, plus production/native packaging. The new practice layout still needs native gameplay acceptance after a desktop disconnect. The matching Sparkle CLI is now built; persistent upgrade, signed installation, hardware and official clearance checks remain open. See [the exact source and evidence](stm-clear-start-checkpoint.md). Earlier checkpoints below remain historical records.

**Mac follow-up:** The exact integrated main `42c443d` and native metadata fix `1807676` now pass the unchanged canonical >3× gate on the connected Apple M3 Mac. Native packaging and planning UI also ran; native manual scoring, storage/upgrade, signing, physical USB and official diagonal clearance remain open. See [the current Mac checkpoint](publishing-mac-checkpoint.md) for exact SHAs, failures and evidence. The Cloud results below remain historical evidence, not the current Mac speed result.

**Blocked; no release-ready candidate SHA.** The current integrated source to validate is `9df158abdafbeb8218a32ed7e3acc6acc9740fa1` (Strategy Board, Autonomous Lab, team practice, local 2P, Coding Skills and native QA tooling). It passes 271 functional tests and five production Chromium workflows in Cloud, but the unchanged >3× gate fails at 1.086 ms/step / 1.842155036×. Official diagonal-brace clearance and the native checks below remain open. See [integrated-profile.md](integrated-profile.md) for logs, exact commands and current evidence; do not treat browser success as release readiness.

The narrower merged core/native-QA source is `ac94908cd8b7afa13038e54504b79efb99d5d3bc`, excluding the separate feature PR. Choose and record the exact intended tree; never include draft robot research. Both source choices contain the QA tooling. Historical tooling validation at `c5195d3466b51ea69bc5183fea5a3532f6bebbf1` remains in [native-qa-evidence.md](native-qa-evidence.md); current Cloud self-tests also pass 10 Node + 7 Python cases. Neither establishes native storage namespace sharing or an installed update.

1. **Run the key-free gate on the existing publishing Mac.** Use Apple Silicon/macOS 13+, Node 24 and a quiet machine. The standalone [native QA tooling](../../native/qa/README.md) adds an isolated seed/inspect workflow and a bounded gate runner; it does not change production code or relax acceptance. Record OS/CPU/Node, exact source SHA and clean Git status. Restore missing media with `native/restore-media.sh /absolute/path/to/current/CVS.app`. Preserve canonical `.releases/CVS-0.2.1.zip`, SHA-256 `35668c7e42f19c80b7406557420a09a15128523e14818f87721da52b511cca9b`.

   ```sh
   git switch --detach REVIEWED_SHA
   native/qa/check-mac-gate.sh "$HOME/cvs-qa-evidence/unique-run-name"
   ```

   The new output directory receives full logs for `npm ci`, tooling tests, unchanged `npm test` and the production build, plus a PASS/FAIL stage result. This canonical test/performance gate needs **no signing key, native signing, installation or publication**. Do not substitute functional-only tests, weaken >3×, or skip the wall-side brace, both-side STM/manual L3 and L4 checks. A passing gate alone does not establish native upgrade readiness.

2. **Stage through the established release command only once the gates are green.** This later step requires Xcode Command Line Tools, authenticated `gh` and the existing `cvs-simulator` Keychain identity, even without `--publish`. Read the live feed and choose the next unused version; the script derives the build number. Write focused release notes, then run:

   ```sh
   python3 native/release.py NEW_VERSION /absolute/path/to/release-notes.txt
   ```

   Omit `--publish`. Require its local preparation/signature checks to pass. Record archive/delta/installer sizes and hashes. Inspect the staged app's version/build, unchanged public key, bundle ID and production feed URL; run `codesign --verify --deep .releases/build/CVS.app` and `python3 native/qa/check-production-bundle.py .releases/build/CVS.app`. The latter rejects QA-only files, plist flags and binary/site markers. Confirm `native/updates.json` and the public feed remain unchanged. See [existing release procedure](../updates.md); ad-hoc code integrity and archive signatures do not establish notarization/Gatekeeper acceptance.

3. **Test the packaged app through its UI.** In a disposable macOS account, launch through Finder/Open. Verify Strategy Board and Autonomous Lab, bounds blocking, real keyboard L3 scoring and restart. Capture screenshots/results. `--verify-match` uses nonpersistent WebKit storage and cannot prove migration.

4. **Test persistent native plans.** Follow the exact commands in [native/qa/README.md](../../native/qa/README.md) in a fresh standard `cvs-qa-*` account. Initialize before first CVS launch, then install/open/quit canonical 0.2.1/build 3. The separate helper seeds three entries in the default persistent WKWebView store; a separate inspect process proves disk persistence. Require those same entries to appear in the normal candidate app UI, save the fourth valid plan, quit/relaunch and recover all four before repairing the legacy plan, Generate and Test. Compare the initial/final inspect reports; retain UI evidence too. Version 0.2.1 has no strategy editor, so record that data was seeded. **Still unverified until run on the Mac:** helper/app namespace sharing, packaged UI execution and actual native upgrade preservation. Chromium/Safari or the helper alone cannot establish this result. No real user's library is seeded or cleared.

5. **Test actual Sparkle installation separately.** Restore an unmodified canonical old app for a signed full-archive and delta test; changing its Info.plist invalidates the delta baseline. Use an isolated test-feed copy containing unchanged signed archive/delta bytes. [Sparkle CLI](https://sparkle-project.org/documentation/sparkle-cli/) supports a per-invocation feed override:

   ```sh
   /absolute/path/to/verified/sparkle.app/Contents/MacOS/sparkle \
     /absolute/path/to/test-account/Applications/CVS.app \
     --feed-url TEST_FEED_URL \
     --user-agent-name CVS-Staging-QA --verbose --probe
   # Probe only detects an update. For installation, replace --probe with
   # --check-immediately. Sparkle 2.10.1 rejects combining those two options.
   ```

   The pinned 2.10.1 SDK does not include this optional CLI (archive SHA verified: `1a856d2a9edb8e628de88121d7be04cf0e2167f8641650b78fca00b14244cf27`). A matching CLI was compiled and its help/argument handling verified on the publishing Mac on 3 December; see [the resumed STM checkpoint](stm-clear-start-checkpoint.md) for its exact path and limitations. Do not replace the app's framework, alter public distribution or weaken signatures. Record the fixture, selected delta/full archive, logs, restart, resulting version and four-plan preservation. Also exercise CVS's own **Check for Updates…** menu. Manual bundle replacement or CLI probing alone is insufficient. [Sparkle testing guidance](https://sparkle-project.org/documentation/#6-test-sparkle-out).

6. **Close installation/hardware gates.** Verify a fresh-account install and unchanged installer behavior with an existing updater-enabled app; record Gatekeeper handling without disabling it globally. Test actual IQ USB controls. Keep Mac, fixture, signing or hardware failures explicitly blocked.

Handoff: exact source SHA/version/build, test/build/release logs, signatures/hashes, packaged UI evidence, persistent WebKit result, actual Sparkle full/delta upgrade results and USB result. No publication until all gates pass; retain the existing `native/release.py ... --publish` path for any subsequently approved release.
