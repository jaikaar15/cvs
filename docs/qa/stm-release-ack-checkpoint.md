# STM physical-release acknowledgement — 3 December 2026

**Review checkpoint, not a release candidate.** STM could announce a shot without releasing the winch. The firing request is now retained until `RobotController.shots` confirms the physical release. Manual cancellation, the eight-second timeout, firing window, contacts, bag physics and scoring are unchanged.

## Source and recovery boundary

- Baseline: `c35d926473eb82426e7f76815375ef9b753bf4ef`, PR #11.
- Exact source tested on the publishing Mac: **`d59f93d1d168f8e6766ab43d608fe5f1111eed01`**, local branch `fix/native-stm-route`, checkout `/Users/jaikaarsingh/CVS-Publish-20261203`.
- Cloud recovery commit: **`c31a582c8ce72f6dd2a01bab805d0bd933f1d41a`**, branch `fix/stm-release-ack`. The same two-file patch was recreated from the recorded complete diff after the Mac disconnected. It is a different commit. Reconcile it with the Mac's actual commit/tree before selecting a release candidate; do not relabel the native run as a test of this new SHA.

The Mac disconnected before its branch and full logs were pushed. The observations below were returned by tools before disconnection. The raw native logs, screenshots from scripted tests, and compressed evidence remain under `/Users/jaikaarsingh/cvs-qa-evidence/` and the untracked `artifacts/stm-release-ack/` in that Mac checkout. They are **not** attached to this recovery commit. Native CUA screenshots/AX results are retained in the task conversation. Cloud logs attached here are explicitly separate.

The restored `c31a582` source passes all **12 practice tests** in Cloud (151.82 seconds, one file at a time, original deadlines), standalone TypeScript, and the production web build. Logs: [Cloud recovery checks](../../artifacts/stm-release-ack/cloud/). No Cloud performance or native pass is inferred. For reconciliation, SHA-256 of `src/modes/runner.ts` is `5531289ad6022fc7acbd56a07e14950db6ecdcdecf5e0d5236ae4ae01f7acc3e`; `tests/practice.test.ts` is `e61a558df787b21df1641b9c74d25a48a11dbcf3eb98c1da74d10da6a7233162`.

## Reproduction and fix

`MatchRunner.frame()` and `sim.beforeStep` both compute STM commands. If the fire threshold is crossed in `frame()`, it sets the old `firedAt` flag and emits `aux: -1`. The immediately following physics callback sees that flag, returns zero, and overwrites the command before `applyStep()` releases the winch. After 0.3 seconds the UI nevertheless announces “Shot released”.

Normal STM practice, idle two simulated seconds, Shift+W for 1.6 seconds, idle five seconds, C for 0.25 seconds reproduces this at 60 FPS. The added test fails on baseline with **zero physical shots**; the 30/120 FPS variants pass. All three pass with the fix, requiring exactly one physical shot and a retained 12-point L3 score. No bag or robot relocation is used by these tests.

## Verified on the publishing Mac

Account `jaikaarsingh`, owner-selected `ajits-air-jaikaar.lan` connection, Apple M5, macOS 26.6, Node 24.22.3.

- All 12 practice tests pass, including manual L3, L4, waiting, cancellation and timeout.
- First default-concurrency full run: 264 passed, 16 test timeouts and four worker RPC timeouts while other applications were consuming CPU. Retained as a failed run.
- Rerun with two workers: **280/280 tests, 27 files**, 177.04 seconds. No assertion or deadline changed. The separate unchanged strict performance phase passes: RoboHive **0.390 ms/step, 5.1×**, against **>3×**; Flop 6.8×; bag pile 3.2×. These are one strict run, not medians or a claimed physics speedup.
- QA tooling and production TypeScript/Vite build pass. Native build, local ad-hoc signature verification and no-storage-QA bundle checker pass.
- Native bundle: `/Users/jaikaarsingh/CVS-Release-QA-Builds/candidate-d59f93d/CVS.app`. It retains **0.2.1/build 3** and the existing public key/feed; this is a developer QA bundle, not a newly versioned update.
- Executable SHA-256: `33972409711a4d4b4100fe630edf6edcf542bdc436aae15fb81ac9a22114818f`.
- Production web and packaged `index-BNNZP25A.js` both hash to `691509936f52faff1fcc943f4fe07ad9c7f9a56dd36f310726dd547dbb2bdc7e`.
- Packaged `--verify-match` ends at 0:00, no warnings, hardware rendering, 927 frames, zero automated resumes. It uses nonpersistent storage and Flop; it does not establish scoring, migration or physical USB acceptance.

### Normal packaged UI

No runtime object assignments, score changes, saved-plan seeding or real library writes were made. Inputs below are requested CUA **wall-time** holds; actual native key events/physics poses were not logged.

| Route | Inputs and result |
| --- | --- |
| Red STM attempt 1 | Shift+W 1600 ms, observe Loaded ready, C 250 ms. L3/12 at 0:21, retained at 0:29. |
| Red STM attempt 2 | Retry, same requested holds. L3/12 at 0:21, retained at 0:36. Transient SG6 two-bag warning at 0:21; absent at 0:36. This is not a clean legal-route pass. |
| Red manual catapult | Shift+W 1600 ms, observe Loaded ready, X 250 ms. L3/12 at 0:26, retained at 0:33. |
| Strategy Board arm | Unsaved waypoint (0, −20 in), Move arm L3, timeout 5, Test plan. Complete in 1.45 simulated seconds; arm 54° rounded, bag held, 5.9 in measured travel. Inspected in 3D. |

No top-landing loss occurred in those three native shots; that does not establish a general bounce fix. Native blue-side routes, short taps and broader approach/repeat coverage remain unverified. The original Driving Skills/RoboHive/Instant/Stop-Time-off selection was restored, all three Driving and Coding Skills attempts remained, and the normal QA app was closed.

Chrome 158.0.8127.91 on the Mac also passed the two production keyboard probes (STM and modifier-only manual input), with real L3 scores and zero page errors. The browser STM probe stops at x=34 in, so it is not an exact replay of native wall-time input. The five saved-plan/bounds checks pass: all four entries survive reload/save, the invalid legacy plan stays editable but blocked, repair generates and runs, typing/import bounds reject and off-canvas dragging clamps. This is isolated Chrome storage, **not native upgrade proof**.

## Separate practice-start contact issue

The unchanged long-wait route (idle four seconds, pickup 1.6 seconds, wait 25 seconds, C) still times out with the bag held, zero shots, and SG6. The robot begins in contact with `red-4`, the ordinary floor bag at (30,30 in). Timestamped samples show ramp/chassis contacts from elapsed zero; left-front wheel contacts appear around 30.75 seconds. Contact with `red-7` starts around 31.47 seconds and persists through the stall. No A-frame contact was recorded in this probe. Frame samples are not a complete substep contact history and sample counts are not contact durations.

The recovered diagnostic was run in Cloud at `504361793e462d7c9d308989aa09c99bcfa7775b` for the timed-60 and long-settle cases. It reproduces both the fixed 12-point shot and the separate zero-shot timeout, including the same sampled final bag/robot poses and first red-7 contact time. Those actual Cloud traces are attached as `artifacts/stm-release-ack/cloud/route-results.json.gz` and `route.log.gz` (`gzip -dc` to inspect). They do not substitute for native evidence.

Three **diagnostic pre-countdown fixtures**, retaining every other field bag and all contacts/scoring, moved only the initial robot and target-load lane. Lane 20 in scored L3 after both short and long waits, without other-bag contacts; lane 21 in fired but ended out of the field at zero. This is insufficient to promote a new practice setup. An additional lane-20 FPS/position matrix was started on the Mac, but its result was not retrieved before disconnection. Production starts were not changed.

The recovered diagnostic accepts `CVS_CASES` and labels alternate fixtures. It never changes positions after the countdown starts:

```sh
CVS_ARTIFACTS=/tmp/cvs-stm-route node_modules/.bin/vite-node scripts/probe-stm-route.ts
npx vitest run tests/practice.test.ts --no-file-parallelism
```

On the publishing Mac, from a clean reconciled candidate, reproduce the bounded canonical run with all original acceptance intact:

```sh
VITEST_MAX_THREADS=2 VITEST_MIN_THREADS=1 VITEST_MAX_FORKS=2 VITEST_MIN_FORKS=1 \
  native/qa/check-mac-gate.sh "$HOME/cvs-qa-evidence/NEW-UNUSED-DIRECTORY"
```

## Publication remains blocked

Reconcile/push the Mac commit and evidence; resolve the practice-start contact and complete native both-side/repeat scoring acceptance. Official diagonal-brace clearance and the reported rebound remain open. Run the disposable-account normal persistent 0.2.1-to-candidate four-plan upgrade, actual signed full/delta Sparkle and fresh installer checks, and physical IQ USB acceptance. No controller was detected in the native UI. Follow `native/qa/README.md` and the existing staging checklist; do not seed the real account.

No signing key was accessed in this run, and none was generated/exported/moved/replaced. No release version, tag, public feed, updater infrastructure or research-robot availability was changed. No merge or publication occurred.
## Follow-up

The publishing Mac reconnected. The recovered source was reconciled and the delayed practice collision was reproduced natively. A separate practice-only start correction is checkpointed at `8f4c3db`; see [the resumed Mac results and remaining release gates](stm-clear-start-checkpoint.md). The shot acknowledgement change above remains separate.
