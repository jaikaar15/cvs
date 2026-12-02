# Publishing Mac checkpoint — 2 December 2026

This is a verified build/test checkpoint, **not a release-ready update**. No release, version bump, public feed edit, key rotation or prototype promotion was performed.

## Exact sources and machine

- Integrated main: `42c443dc3c50836f8dfbd32ce821db4bbb92d771`.
- Native build fix: `18076769cc6a1b987812793b23d5bfaf5e6c8484`, branch `fix/native-signing-finderinfo`. Only three lines in `native/build.sh` differ in runtime/build source.
- Apple M3, arm64, macOS 26.6.2 (25G83), Node 24.21.0, npm 11.19.0, Swift 6.3.3.
- Both canonical gate runs started from clean tracked source. The evidence/documentation commit after these source commits changes no runtime or build behavior.
- XG, Six-bar and Catapult research remain excluded from the production picker.

## Canonical gates

`native/qa/check-mac-gate.sh /absolute/new/evidence-directory` passed on both sources, using unchanged `npm test`, its separate strict performance phase, QA tooling tests and production TypeScript/Vite build.

| Exact source | Functional suite | Strict RoboHive | Strict Flop | Strict bag pile |
| --- | --- | --- | --- | --- |
| main 42c443d | 271/271, 27 files | 0.468 ms/step; 4.3× | 0.444 ms/step; 4.5× | 1.1× |
| fix 1807676 | 271/271, 27 files | 0.496 ms/step; 4.0× | 0.341 ms/step; 5.9× | 2.7× |

The >3× RoboHive assertion is unchanged. These are two observed canonical runs, not repeated medians or a measured physics improvement. Functional-phase timing under concurrency is recorded separately in the logs and is not the strict speed gate. The native metadata fix changes no physics.

The source suites retain bounds/direct-model/storage, continuous pickup, STM/manual L3 on both field sides and FPS variations, legitimate field contacts, L4, team practice and Autonomous Lab checks. 10 Node QA tooling tests and 7 Python package-checker tests also pass.

## Native provisioning and packaging

Default SDK selection failed because the installed macOS 27 SDK Swift interfaces required a different compiler. Per-command `SDKROOT=/Library/Developer/CommandLineTools/SDKs/MacOSX26.5.sdk` compiles with this host's toolchain. No global Xcode configuration was changed.

The original builder fails real `codesign` on staged `com.apple.FinderInfo` metadata. Clearing vendor attributes alone was insufficient: metadata reappeared in copied bundle directories. The fix removes **only FinderInfo from the newly generated staging bundle immediately before the existing signing command**. Quarantine and other attributes are not cleared; signature verification remains enabled.

Controlled output-location comparison:
- Original main builder, output outside Documents: **FAIL**, FinderInfo in Sparkle.framework.
- Patched builder, same output parent outside Documents: **PASS**, native compilation, real ad-hoc signing and deep verification.
- Patched builder, output under Documents: **FAIL**, metadata reappeared. The metadata writer has not been identified. Use a local release checkout/output outside Documents for subsequent staging; do not claim the cleanup solves every folder configuration.

Successful developer bundle:
`/Users/jaikaarsingh/CVS-Release-QA-Builds/candidate-1807676/CVS.app`.

It retains **0.2.1/build 3**, `local.cvs.simulator`, the existing public key and production feed. It is a developer artifact, not a new release version. Native executable SHA-256: `d4ccfbee1e92c20e2cf413dbe2ef53cdd993dfabeae7ec30ad21fe2d05d4ffa7`. The production bundle checker confirms no storage-QA target. A later deep verification also passes.

## Normal packaged UI observations

The app was opened by exact bundle path through the native UI, using normal persistent WKWebView behavior. No library fixtures were seeded and no plans were saved/deleted in the real account.

- Main menu shows Strategy & autonomous, team practice and intended supported modes; the three research robots remain disabled.
- Strategy Board: inserted an unsaved waypoint, typed X=49 inches; Generate and Test both became disabled with the bounds error. Restored X=0; both enabled.
- Generate routine → Autonomous Lab → Run completed successfully: 0.73 simulated seconds, 5.7 inches measured travel.
- Strategy Board → Test plan independently completed with the same success result.
- Show 3D field renders the field and robot.
- Manual practice was entered normally. Two CUA keyboard approaches (Shift-W requested for 1600 ms and 1200 ms, then X; the second explicitly waited for Loaded/ready) did **not** settle on L3. The second ended with one floor point. Transient SG6 warnings appeared. This is an unresolved native/input-path discrepancy, not a passing native L3 check. Actual modifier-key delivery and approach displacement require investigation before blaming or changing physics.
- Practice/Retry initially showed a camera inside the robot; using V restored overview. Camera initialization also needs follow-up.

These observations do not establish both-side native scoring, complete-match acceptance or saved-plan upgrade preservation. UI screenshots are retained in the task conversation; the report above is an observation record, not an automated UI test log.

## Storage and signing prerequisites

The isolated storage helper compiled with SDK 26.5 and passed seven identity/session guards. Its data store has **not** been opened or seeded. A new standard `cvs-qa-*` GUI account is still required for the documented three-seed → old app → candidate → fourth plan → repair → four-plan persistence test. Do not seed the real account or weaken the helper's guards.

The canonical old archive was downloaded through authenticated GitHub access and preserved byte-for-byte: SHA-256 `35668c7e42f19c80b7406557420a09a15128523e14818f87721da52b511cca9b`. Its deep code-signature verification passes; its signature is ad-hoc with no Developer ID team.

Official Sparkle's public-key-only query, `native/vendor/Sparkle/bin/generate_keys --account cvs-simulator -p`, reports **No existing signing key found** in this login. No private key was generated, read into output, exported, imported, moved or replaced. A fresh random key would not match existing installs. Recover the original signing identity in the publishing account through an owner-controlled recovery process; do not send key material in chat. Sparkle's [key-rotation documentation](https://sparkle-project.org/documentation/#rotating-signing-keys) requires an existing trusted signing path, which this ad-hoc baseline does not provide as a substitute for the missing EdDSA key.

## Remaining release gates

1. Resolve the native keyboard/manual-scoring and initial-camera observations; verify normal keyboard STM/manual on both sides, L4 and complete matches.
2. Verify official diagonal A-brace clearance. No unresolved reference access was retried.
3. Run persistent old-to-new four-plan QA in a fresh disposable standard GUI account.
4. Recover the original signing identity; stage using the unchanged release command only after applicable gates pass.
5. Verify actual signed full and delta Sparkle installation, CVS's Check for Updates entry, fresh-account installation and original installer behavior.
6. Verify physical IQ USB controls.

No release-ready SHA is declared. v0.2.1 remains the live release. Follow [native-staging-checklist.md](native-staging-checklist.md) and [the storage helper instructions](../../native/qa/README.md), retaining all signature and >3× requirements.

## Reproduction

From the exact clean source, with Node 24 available:

```sh
native/qa/check-mac-gate.sh "$HOME/cvs-qa-evidence/new-run"
SDKROOT=/Library/Developer/CommandLineTools/SDKs/MacOSX26.5.sdk \
  native/build.sh "$HOME/CVS-Release-QA-Builds/new-candidate/CVS.app"
python3 native/qa/check-production-bundle.py "$HOME/CVS-Release-QA-Builds/new-candidate/CVS.app"
codesign --verify --deep "$HOME/CVS-Release-QA-Builds/new-candidate/CVS.app"
```

Full gate and native build logs are in [artifacts/publishing-mac](../../artifacts/publishing-mac/). The failing control used the unmodified main build script copied beside its original path, preserving relative-path behavior. No signing command was skipped or replaced in that comparison.
