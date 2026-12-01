# Isolated native persistent-storage QA

This is a **separate, opt-in local QA application**, not an app feature or a release candidate. It supplies the missing seed/inspect step for the publishing-Mac checklist. It cannot make the current >3× performance or official A-brace geometry gates pass.

The normal app uses the default persistent `WKWebsiteDataStore` and `http://127.0.0.1:5186`; only its existing `--verify-match` mode is nonpersistent. This helper deliberately uses `.default()`, the same origin, bundle identifier (`local.cvs.simulator`), name and executable identity. Apple's [default data store documentation](https://developer.apple.com/documentation/webkit/wkwebsitedatastore/default()) describes its persistent disk storage. Sharing the intended namespace **must still be demonstrated in the normal packaged CVS UI on the target Mac**. A helper-only round trip is not proof of an app upgrade. No private WebKit storage paths/APIs are used to seed data.

## Scope and safeguards

- No changes to `App.swift`, the production build, release code, update feed, version or signing key. `native/build.sh` compiles/copies named production files and excludes this directory. A separate package checker scans the built executable/resources for QA markers.
- Only a real, explicitly acknowledged `cvs-qa-*` macOS login is accepted, with a matching `/Users/…` home and UID ≥500. Root, sudo, normal account names and home-directory overrides are refused. `--self-test` exercises pure guards without opening WebKit.
- Run `init` before that disposable account ever runs CVS. It refuses existing session files or known CVS application data and creates a private session marker. Nothing is deleted. Do not use a pre-existing account renamed to fit the pattern.
- `seed` requires that the plan library and QA marker are both absent. It cannot overwrite an existing empty, corrupt, real or previously seeded library. Unrelated settings remain intact. `inspect` is read-only and only reports the initialized QA session's named fixtures.
- The helper refuses another running CVS instance and refuses an occupied port. Its temporary server serves one blank nonce path on loopback only. Each operation has a 30-second timeout. Quit CVS before every helper invocation and quit the helper before opening CVS.
- The helper shares the app's bundle identity **only in the disposable account**. Keep it outside Applications, launch its executable by exact path, and never distribute it. Do not open it with `open -b`, make it the default CVS app, or substitute it for the installed app.

## 1. Gate the exact reviewed source without signing or publishing

On the existing publishing Mac, use the clean checkout/commit under review, Node 24 and a quiet machine. Close CVS, browsers and other CPU-heavy work. This command needs neither the Sparkle Keychain key nor a release/upload permission:

```sh
native/qa/check-mac-gate.sh "$HOME/cvs-qa-evidence/unique-run-name"
```

The output directory must not exist. Logs record commit/OS/architecture/Node/npm and each command. It runs `npm ci`, the QA tooling checks, **unchanged `npm test`** (functional tests then strict `test:perf`, including >3×), and the production web build. A failed stage is recorded in `result.txt`; it never invokes `native/release.py`, native signing, an installer, the update feed or an upload. This is the canonical CPU/test/build gate, **not** native installation acceptance.

`native/release.py` without `--publish` is different: it still reads the existing signing Keychain, builds and signs archives/deltas. Do not use it as a substitute for this key-free gate. A developer `.app` built by `native/build.sh` uses local ad-hoc `codesign`; no Developer ID or Sparkle private key is required for that separate packaging check.

## 2. Build the helper and package checks

Create a fresh **standard** macOS account in System Settings named, for example, `cvs-qa-storage`. Log into its GUI session; use its own checkout and Node installation. No script here creates, deletes or elevates an OS account. Preserve the real user's account and app untouched.

In that QA login, from the exact clean source checkout:

```sh
npm ci
native/qa/build-storage-qa.sh "$HOME/CVS-Storage-QA.app"
qa_app="$HOME/CVS-Storage-QA.app"
qa_user="$(id -un)"
"$qa_app/Contents/MacOS/CVS" init --disposable-account "$qa_user"
```

The output app path must be new. Building compiles Swift/AppKit/WebKit and runs identity/session guard tests. It does not open an app data store. No explicit signing command/key/publication is invoked by the helper build; Apple's toolchain may apply its normal local ad-hoc signature. This helper is not suitable for distribution or a Gatekeeper/notarization test.

## 3. Exercise old app → normal persistent storage → new app

1. In the QA account, install/open the preserved canonical **CVS 0.2.1/build 3** at `$HOME/Applications/CVS.app`, through Finder/Open. Its archive SHA-256 must be `35668c7e42f19c80b7406557420a09a15128523e14818f87721da52b511cca9b`. Record its version and launch. Quit it fully. Version 0.2.1 has no strategy editor, so the following plans are explicitly **seeded**, not claimed as old UI creations.
2. Seed once, then inspect in a **separate process launch**. Both commands print private report file paths under `$HOME/.cvs-native-qa/`:

   ```sh
   "$qa_app/Contents/MacOS/CVS" seed --disposable-account "$qa_user"
   "$qa_app/Contents/MacOS/CVS" inspect --disposable-account "$qa_user"
   ```

   Record the inspect path as `initial_report`. Require three entries: `CVS QA original` (valid), `CVS QA legacy` (X=60 inches), and `CVS QA routine` (valid). Reopen the old app normally and quit it; inspect again and confirm the same three entries. Do not use `--verify-match` or a browser tab to claim this check.
3. Build the candidate `.app` to a **new explicit path** using the unchanged production builder, after restoring media if necessary. This requires Xcode/Swift and the pinned Sparkle SDK but no release publication or Sparkle private key:

   ```sh
   native/build.sh "$HOME/CVS-Candidate.app"
   python3 native/qa/check-production-bundle.py "$HOME/CVS-Candidate.app"
   codesign --verify --deep "$HOME/CVS-Candidate.app"
   ```

   Preserve the canonical old bundle/archive. Put a copy of the candidate at the QA account's `Applications/CVS.app` while the app/helper are closed. Record that this is **manual bundle replacement**, not a Sparkle installation. Record source SHA, package hash and actual Info.plist version/build; a development build may retain 0.2.1/build 3 and is not a publishable update.
4. Open the candidate through Finder/Open, using its normal persistent launch. In Strategy Board, require **all three seeded names** to appear. If they do not, stop: the shared namespace assumption has not been verified; do not reseed the candidate or call it a migration pass.
5. Confirm legacy X=60 remains editable and Generate/Test are blocked. Save another valid plan named **`CVS QA after upgrade`**, quit/relaunch the app and prove **all four names survive** before repairing anything. Record the names/invalid coordinate and disabled controls in a screenshot.
6. Repair the legacy plan to an in-field route (for example X=0, Y=20), save under its original name, Generate and Test it. Also open Autonomous Lab and run a routine through its normal controls. Record the actual result; a storage report cannot establish that execution worked. Quit/relaunch the app, check all four again, quit, and run a fresh inspect. Record its report path as `final_report`.
7. Compare explicit reports:

   ```sh
   node native/qa/compare-reports.mjs "$initial_report" "$final_report"
   ```

   This requires four distinct entries, the original plan and routine unchanged, the same disposable session and repaired in-field legacy coordinates. Retain both JSON reports plus UI screenshots/run results. Report comparison alone is not a UI, physical-robot or updater test.

## 4. Remaining native acceptance

Follow [the publishing checklist](../../docs/qa/native-staging-checklist.md) for real keyboard STM/manual L3 on both sides, wall-brace repro, L4, complete-match checks, real IQ USB, fresh install and actual signed full/delta Sparkle upgrade. The helper can seed/inspect around those upgrades in the same disposable session; it neither drives nor bypasses Sparkle. Test CVS's own **Check for Updates…** entry point separately. Keep the production channel/key/framework unchanged.

Cleanup is removal of the disposable account through normal macOS account management after evidence is retained. The tooling deliberately has no clear/reset/delete-store command. If any identity, existing-data or port check refuses to run, investigate that condition; do not weaken the guard.

## Runnable tooling tests

```sh
node --test native/qa/check-storage.mjs native/qa/check-server.mjs
python3 native/qa/check-bundle-checker.py
bash -n native/qa/build-storage-qa.sh native/qa/check-mac-gate.sh
# macOS only, new path; compiles Swift and runs its 7 pure guard cases:
native/qa/build-storage-qa.sh "$HOME/CVS-Storage-QA-Compile-Check.app"
```

Linux checks can establish fixture/server safety and the package checker's behavior. CI compilation can establish Swift/toolchain compatibility. Neither is evidence of persistent WKWebView sharing, macOS install/upgrade, the publishing Mac's strict speed gate or real USB operation.
