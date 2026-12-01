# Native QA tooling checkpoint — 2026-12-01

**No release-ready candidate.** This checkpoint makes the publishing-Mac validation path executable; it does not claim that a native upgrade or the strict >3× gate passed.

- Review: draft [PR #4](https://github.com/jaikaar15/cvs/pull/4), branch `feat/native-storage-qa`, stacked on core [PR #2](https://github.com/jaikaar15/cvs/pull/2).
- Exact tested tooling source: **`c5195d3466b51ea69bc5183fea5a3532f6bebbf1`**, tree `33cb0e7b12d002eaaaf53125222a245fa4b6386b`. Subsequent evidence-only commits do not change implementation.
- Core base: `963f154e9271d4b3103e07448d126675faeb19f0`. App source, physics/contact geometry, numerical settings, production builder, release code, update configuration and existing tests are byte-for-byte unchanged from that base.
- CI checked GitHub's temporary test merge `1bce9104c1aca756fce0df6f879b99f62aef0500` of the tested head into the unchanged core base. No PR was merged.

## Observed checks

[macOS run 46580750398](https://github.com/jaikaar15/cvs/actions/runs/46580750398), job 142414379488, completed successfully on **macOS 15.8.2 / arm64**:

- TypeScript check passed.
- Node fixture/server/report checks: **10/10**.
- Python package-checker fixtures: **7/7**.
- Separate Swift QA app compiled with macOS 13 deployment target; **7 pure identity/session guard cases** passed.
- Actual invocation in the hosted `runner` account was refused with the expected disposable-login message before any WebKit store opened.
- Existing downloader-installer build passed. This is not a build or installation of the new packaged CVS app.
- Existing functional suite: **264/264**, 23 files, 258.29 seconds. This is now a single complete invocation including all three blue-side manual cases.
- Its parallel-suite RoboHive timing diagnostic was **0.690 ms/step / 2.9×**. The CI command is `npx vitest run`, **not** the canonical strict `npm test`; this diagnostic does not enforce or satisfy >3×. No threshold was changed.

Linux tooling checks also passed 10/10 and 7/7 (Node 24.22.3/npm 11.19.1), shell syntax passed, and both Mac-only scripts refused Linux with exit 78 without creating output. Selected verbatim CI lines: [`artifacts/native-qa/macos-tooling-and-functional.log`](../../artifacts/native-qa/macos-tooling-and-functional.log). Full logs remain linked above.

No additional performance optimization or physics change was made. The last strict Cloud comparison remains core **2.010492×**, main **2.116458×**, both below >3×; repeated medians/profile attribution are in [performance-review.md](performance-review.md).

## Exact next commands on the publishing Mac

Use a fresh worktree so the publishing checkout is preserved. From the existing repository, with Node 24 and a quiet machine:

```sh
git fetch origin feat/native-storage-qa
git worktree add --detach ../cvs-native-qa-c519 c5195d3466b51ea69bc5183fea5a3532f6bebbf1
cd ../cvs-native-qa-c519
native/qa/check-mac-gate.sh "$HOME/cvs-qa-evidence/c5195d3-$(date -u +%Y%m%dT%H%M%SZ)"
```

This runs the exact canonical test/performance command and web build with stage logs. **No signing key, native signing, installer, release script or publication is needed for this gate.** Retain the entire evidence directory. A fail ends the gate; do not weaken >3× or relabel it as a pass.

The separate [native QA guide](../../native/qa/README.md) has the complete fresh-account → helper init → old 0.2.1 open/quit → seed → separate inspect → candidate UI → four plans → repair/Generate/Test → inspect/compare sequence. A manual candidate bundle can be built with the unchanged production builder and local ad-hoc signing, without a Sparkle private key. Actual signed full/delta installation is a later distinct check using the existing release channel and safeguards.

## Remaining blockers and limits

1. **Publishing-Mac strict gate:** not executed here. CI functional success is not a substitute.
2. **Real native persistence/UI:** no disposable GUI Mac account is available in this Linux workspace. Default-store namespace sharing between the helper and normal app, four-plan preservation, packaged Strategy Board/Autonomous Lab execution, real keyboard gameplay, fresh install and Sparkle full/delta installation remain unverified. The helper-only tests do not establish any of these.
3. **Production package exclusion:** source/build exclusion and package-checker tests pass; the checker still must run on the actual newly built native candidate. No QA target is compiled/copied by production code.
4. **Official A-brace geometry:** environment-save confirmation for the already approved VEX hosts is still pending; no reference download retry or bypass was performed. The remaining diagonal contact is still an open physical-fidelity issue.
5. **USB and OS coverage:** actual IQ USB controls, macOS 13/14 execution and native WebKit gameplay are not tested here. Compiling with a macOS 13 deployment target is not an OS execution test.

No new release version, update-feed/public-key edit, release signing, PR merge or production publication occurred. The current 0.2.1 install/update behavior remains unchanged.
