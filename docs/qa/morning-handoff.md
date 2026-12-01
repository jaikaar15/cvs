# CVS morning handoff — December 1, 2026

**No release-ready candidate and no new update published.** Remote main was checked again and remains **9df158abdafbeb8218a32ed7e3acc6acc9740fa1**. The latest verified supported baseline is **0.2.1/build 3**. The production update and the experimental robots are separate; do not package a research branch as the focused update.

## Merged production work

GitHub confirms [PR #2](https://github.com/jaikaar15/cvs/pull/2), [PR #4](https://github.com/jaikaar15/cvs/pull/4), then [PR #3](https://github.com/jaikaar15/cvs/pull/3) merged into main. Integrated source `9df158a` includes Strategy Board/Autonomous Lab and their bounds/saved-plan work, core L3/pickup fixes, team creation/practice/restart, local two-player/Coding Skills work, and separate opt-in native QA tooling. Publishing this integrated tree would include those implemented modes, not just the two advertised editors. No experimental XG, Catapult or Six-bar button is enabled on main.

- Exact integrated test source: **9df158abdafbeb8218a32ed7e3acc6acc9740fa1**. Previous Cloud evidence: 271/271 functional tests across 27 files, production build and five browser workflows. These checks were not repeated this turn.
- Strict performance remains **FAIL: RoboHive 1.086 ms/step, 1.842155036×, required >3×**. Functional-only success does not make `npm test` or release validation green.
- [Integrated evidence and rejected optimizations](https://github.com/jaikaar15/cvs/blob/663ce763d44b1c88cc04e672c7a3682027188e6e/docs/qa/integrated-profile.md) records trajectory/contact changes that disqualify the faster variants. No new performance experiment was justified or attempted.
- Narrower merged core/native-QA source: **ac94908cd8b7afa13038e54504b79efb99d5d3bc**. It excludes the separate mode/features merge. If that narrower scope is chosen, validate that exact tree; neither choice is currently release-ready.

## Draft work and exact review checkpoints

| PR / branch | Tested source or evidence head | Status / next decision |
| --- | --- | --- |
| [#5 XG](https://github.com/jaikaar15/cvs/pull/5), `feat/xg-differential-pto` | Latest code **3985babee967706d2f3827d2c9104a662f45323b**; final evidence follows on the same branch | Keep disabled/draft. Six substep-instrumented baseline launches briefly score, then lose support. Eight clear-start ordinary-control trials and four keyboard UI trials still end at zero. Need calibrated V2 release/selector geometry, not more ungrounded tuning. [Diagnosis and commands](xg-landing-checkpoint.md). |
| [#6 integrated profiling](https://github.com/jaikaar15/cvs/pull/6), `perf/integrated-physics` | **663ce763d44b1c88cc04e672c7a3682027188e6e**; production source `9df158a` | Diagnostics/evidence only. No physics optimization accepted. Canonical publishing-Mac gate remains open. |
| [#7 six-bar research](https://github.com/jaikaar15/cvs/pull/7), `research/sixbar-linkage` | **53d14f47fea060716d0fcb222db3193b80356da6** | Disabled research foundation; PR #9 is stacked on it. |
| [#8 Catapult research](https://github.com/jaikaar15/cvs/pull/8), `research/catapult-reference` | **25056259e866240dcf01576007161813acf6d886** | Source-backed mechanism notes only. Official Pitching In material does not identify the intended Level Up robot; do not substitute it under the planned button. |
| [#9 six-bar app prototype](https://github.com/jaikaar15/cvs/pull/9), `feat/sixbar-app-prototype` | Head **23ea69cb98658dfeb94639ed8d0731e59cc23b43**; QA **7058162f871249bd6d0fb40f23674cc9f68ed312**; runtime **14bcdd2e4dcc41b3ecad69befab5d743a96b9e6d** | Keep draft for physical-build fidelity. 13/13 targeted checks, ten clean full matches, a positive SG6 control, and 2/2 clean full keyboard matches. Previous unchanged runtime has 328/328 functional tests. No repeat this turn. [Evidence](https://github.com/jaikaar15/cvs/blob/23ea69cb98658dfeb94639ed8d0731e59cc23b43/docs/qa/sixbar-sg6-checkpoint.md). |

The XG research UI now exposes clear 17/18-inch starting fixtures and labels the legacy contact fixtures. Neither a fixture/control pass nor a transient 16-point contact counts as settled physical scoring or a complete match. The production picker stays gated. Every assumed dimension/motor/spring/selector parameter remains labeled.

## Publishing-Mac sequence — still required

Use the existing publishing Mac once available. There was no connection retry this turn. The [exact native checklist](https://github.com/jaikaar15/cvs/blob/663ce763d44b1c88cc04e672c7a3682027188e6e/docs/qa/native-staging-checklist.md) and [isolated storage workflow on main](https://github.com/jaikaar15/cvs/blob/9df158abdafbeb8218a32ed7e3acc6acc9740fa1/native/qa/README.md) supply runnable commands.

1. **Quiet-host canonical test/build gate, no key or publication needed.** Use the exact intended clean source, Node 24, then run:

   ```sh
   git switch --detach 9df158abdafbeb8218a32ed7e3acc6acc9740fa1
   native/qa/check-mac-gate.sh "$HOME/cvs-qa-evidence/new-unique-run"
   ```

   It runs unchanged `npm test`, including >3×, and records OS/CPU/Node/source/logs. Keep both-side manual/STM L3, original wall-brace repro, L4, ordinary collisions, pickup and saved-plan assertions. A Mac pass alone does not close the other gates.

2. **Resolve official diagonal A-brace clearance.** The user approved three reference hosts, but the environment-save confirmation was not observed. Await a genuinely new access signal; do not retry blocked URLs or bypass access. Do not declare the remaining diagonal contact faithful without official geometry.

3. **Build and inspect the real package.** A developer bundle can be built/checked without the Sparkle private key; that does not make it distributable. Through Finder/Open, prove the packaged Strategy Board and Autonomous Lab work, plus keyboard physical scoring. Record exact source, package hashes and actual version/build. The downloader-only CI artifact does not establish a new CVS app package.

4. **Old-to-new native saved-plan preservation in a fresh disposable `cvs-qa-*` account.** Initialize the separate QA helper before first use; install/open/quit canonical 0.2.1. Seed valid plan + editable invalid legacy plan + valid routine, then inspect in a separate process. Open the normal candidate in its persistent WKWebView, require those three names, save a fourth valid plan, quit/relaunch and prove all four survive **before** repairing the legacy plan. Repair, Generate/Test, run Autonomous Lab, relaunch and compare reports. 0.2.1 has no strategy editor, so seeding must stay explicit. Helper namespace sharing and native preservation remain unverified; browser evidence is insufficient. Never touch real user data or package the helper.

5. **Stage/sign through the existing workflow only after gates pass.** Derive the next unused version/build from the live established feed; preserve the existing signing identity/channel. Run `python3 native/release.py NEW_VERSION NOTES` without `--publish` to stage and sign. This step requires the existing Keychain access even without publication. Verify bundle, archive and delta signatures; retain logs/hashes. The canonical old archive is `.releases/CVS-0.2.1.zip`, SHA-256 **35668c7e42f19c80b7406557420a09a15128523e14818f87721da52b511cca9b**; preserve it unchanged for delta generation.

6. **Actual full and delta Sparkle installations, normal Check for Updates menu, fresh install and USB controls.** Keep signed bytes and the old app unchanged. The optional matching official Sparkle CLI is absent from the pinned SDK and must be obtained/built on the Mac if used for isolated-feed QA; a CLI probe or manual bundle swap alone is not an updater installation. Record the resulting version and four-plan retention after real installation. Verify Gatekeeper handling without weakening it, plus real IQ USB controls. Linux/Chromium cannot close macOS, WebKit, signing or hardware checks.

Publication remains authorized only after the exact selected candidate passes every established gate, via the existing signed updater path. No version/feed edit, signing, merge or publication happened in this checkpoint. No further performance change is proposed without a new substantial measurable approach that preserves trajectories and contact behavior.
