# Publishing Mac M5 checkpoint — 3 December 2026

Later follow-up: [STM release acknowledgement and native retest](stm-release-ack-checkpoint.md). The results below remain the original checkpoint, including its failed STM attempts.

The original CVS signing identity is available on the owner-selected `ajits-air-jaikaar.lan` connection, running as `jaikaarsingh` (shell hostname `ajits-air.lan`). This closes the missing-key and current-candidate Mac performance blockers. **Native STM acceptance still fails; do not publish this checkpoint.** No source/runtime, key, version, public feed, installed app, or saved-plan changes were made.

## Exact source and isolated work

Tested checkout: `2c495da997d3b06846a64d925235e8c79fc1d05b`, runtime `bafbdbfaaf4c6bd52509757e0cb67011764e9a0a`. The checkout was clean when the canonical gate started. The original checkout under Documents has a local AGENTS.md edit and an untracked PDF; neither was touched. QA ran in `/Users/jaikaarsingh/CVS-Publish-20261203`, outside Documents. This evidence commit changes no runtime, tests, build scripts or acceptance.

Host: Apple M5, macOS 26.6 (25G72), arm64, Node 24.22.3, npm 11.19.1, Swift 6.3.3, explicit SDKROOT MacOSX26.5.sdk. GitHub CLI is already authorized as jaikaar15.

## Keychain and canonical baseline

A login Keychain already exists. A restricted metadata query could not see the entry; the authorized non-secret host query found the existing `cvs-simulator` item for `https://sparkle-project.org`. Official Sparkle `generate_keys --account cvs-simulator -p` returned the public key already in native/updates.json and the released app. No replacement was generated and no secret was printed, exported, imported, moved or replaced. This verifies presence/public compatibility; actual signed archive creation remains untested.

The original preserved `.releases/CVS-0.2.1.zip` has SHA-256 `35668c7e42f19c80b7406557420a09a15128523e14818f87721da52b511cca9b`. Its bytes were not modified.

## Canonical checks and native package

`native/qa/check-mac-gate.sh` passed, unchanged: 277/277 functional tests (27 files), QA tooling tests, strict performance and production TypeScript/Vite build. The functional phase took 135.84 seconds. The separate strict phase measured RoboHive **0.359 ms/step, 5.6x**, Flop 0.265 ms/step, 7.6x, and bag pile 3.4x. These are a single canonical run, not repeated medians or a claimed code speedup. Concurrent functional-phase timing is not the strict performance result.

The normal native builder succeeded, including ad-hoc signing and deep integrity verification. The production bundle checker passed and the existing bundle ID, public key, feed and 0.2.1/build 3 metadata were verified. Artifact: `/Users/jaikaarsingh/CVS-Release-QA-Builds/candidate-2c495da/CVS.app`; executable SHA-256 `6b1b71cd0d7f262523e4610c17d04bcfa3c84ab23e22a0655a6374456b806af2`. This is a developer QA bundle, not a new update.

The existing `--verify-match` smoke test reached phase ended, remaining 0, controllerSeen true, graphics max, hardware true, 898 frames, and no warnings. The window needed raising after the visible clock stopped progressing in the background; no automated pause resume was reported. Its nonpersistent store cannot prove saved-plan migration. The stored snapshot shows the rendered field at match start, not scoring acceptance.

## Actual packaged UI results

The same bundle was opened normally with its persistent WKWebView. Only normal menu/keyboard controls were used. No live body/score assignment or fixture seeding occurred. CUA screenshots and AX observations are retained in the task conversation; they are not the stored smoke-test snapshot.

- **Manual L3: 1/1 tested route passed.** Normal Practice -> RoboHive -> Manual catapult. After countdown, Shift+W requested for 1600 ms wall time. Waited for Loaded ready. A default-duration X did not visibly fire; X held 250 ms then fired. Actual 12-point L3 score at practice time 0:40 remained at 1:03. This does not verify all tap durations, repeat reliability or blue-side UI.
- **STM: 0/2 tested routes passed.** Normal STM drill, Shift+W requested for 1600 ms, then C held 250 ms. First attempt fired and settled at L2/6 points (0:15, still 1:04). Retry: explicitly observed Loaded ready at 0:16, pressed C around 0:37, saw Backing up plus transient SG6; at 0:50 the score was 0 and the bag remained held/Loaded ready. The final macro stop reason was not captured. These are failed native observations, not proof of rebound or brace contact.
- **Waypoint arm passed.** Strategy Board -> Insert waypoint (0,-20 in) -> Move arm L3, timeout 5 -> Test plan completed in 1.45 simulated seconds. Arm 54 degrees (rounded), bag held, 5.9 inches measured travel. 3D field inspected. The plan was never saved.

The browser STM probe is not an exact input match: it releases drive at x=34 inches, whereas these native CUA trials use a 1600 ms wall-time request. Native key event timing, physical approach pose and per-substep contacts were not captured. Diagnose those before adjusting physics. Both-side deterministic tests passed on this Mac in the full suite, but native blue-side control routes were not tested. No claim of fixed top-landing bounce is warranted.

The original Driving Skills/RoboHive/Instant/Stop-Time-off selection was restored; all three Driving and Coding Skills attempts remain available. The QA app was closed. No saved plan was seeded, saved, deleted or changed. No `cvs-qa-*` account was found on this Mac; disposable-account persistent upgrade QA remains pending.

## Release boundary and next work

Keep PR #11 draft. Reproduce the native STM failures with actual key events, approach pose and bag/field contacts; compare the ordinary native path to the browser probe's x=34-inch stop. A short default tap also needs input-delivery diagnosis. Do not infer a physics fix from these screenshots alone.

Still open: native both-side STM/manual acceptance and relevant L4 checks; official diagonal clearance; reported top-landing bounce; disposable-account 0.2.1-to-candidate four-plan persistence; signed full/delta Sparkle installation and fresh installer acceptance; physical IQ USB. The research robots remain disabled. The original signing identity's availability does not waive these gates. No merge, release, feed edit, version bump or key change was performed.

Lossless logs (`gzip -dc file.log.gz`) and machine-readable outcomes: [artifacts/publishing-mac-m5](../../artifacts/publishing-mac-m5/). Reproduce the canonical gate from the exact source with Node 24 on PATH and a new evidence directory; build with SDKROOT=/Library/Developer/CommandLineTools/SDKs/MacOSX26.5.sdk and the unchanged native/build.sh. Do not run release.py --publish until all applicable release gates pass.
