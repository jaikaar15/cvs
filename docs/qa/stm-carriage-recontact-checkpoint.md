# STM carriage recontact checkpoint — 2026-12-03

**Keep draft. Not a release or merge recommendation.**

Runtime/test source: `8bae44bf4e7ad6c65f7e65444a177d24588b3714` on `fix/slingshot-clearance-dwell`, stacked on PR #13 (`fix/stm-practice-lane`, `8210c42b048948bdbd37525f836b9c4c8503e4ab`). This report records observations made before a publishing-Mac disconnect. The final full-suite/performance/build result has **not been collected**. It must not be inferred from partial output or from the previous candidate's pass.

## Two different failures

The earlier production Chromium delayed probe exhausted its unchanged 180-second wall deadline **before sending C**. Its screenshot was around practice 0:16, still short of the requested delayed trigger. The app caps a frame's simulation advance at 50 ms; a slow renderer can therefore take much longer than wall time to reach a simulation-time wait. The old input trace showed a requested 1.6-second simulated pickup held from about 4.05 to 5.70 seconds. That observation justified the additional 20 FPS / 1.65-second deterministic case. It does not identify native CUA event timing.

The instrumented browser script now records read-only animation-frame wall/simulation timing, key events, renderer, wait targets and failed phase. **The new recorder has not yet been run**; no new rAF measurements are claimed. Its 180-second deadline and production simulation are unchanged.

Separately, the real MatchRunner loop reproduced a short shot on PR #13's runtime at 20 FPS: wait 4 seconds, precision pickup for 1.65 seconds, wait 25 seconds, hold C for 0.25 seconds, then settle for 10 seconds. Red delayed trials fired exactly once but settled on **L2 / 6 points in 2/2 traced repeats**. The corresponding red 5-second baseline retained **L3 / 12 in 2/2**. The initial both-side baseline/delayed four-case matrix passed 3/4; only delayed red failed.

At 2 ms contact sampling, the failed red shot first appeared clear around shot +0.062 seconds, so the previous clean-launch tracker ended. A subsequent contact with `carriage:1` around +0.064 seconds reduced horizontal velocity from approximately −1.531 to −1.301 m/s. The bag then fell short. This is a carriage-release finding; it does **not** close the separately reported top-landing bounce or official diagonal-brace clearance questions.

## Current proposal and rejected experiments

The final implementation preserves the previous first-clear-step velocity correction. It continues observing that bag and the same carriage through the already existing 50 ms post-stop window. A new carriage contact makes the existing correction pending again; uninterrupted flight receives no additional correction. Scoring, field geometry, bag materials, spring parameters and collision masks are unchanged.

This is a change to the existing `cleanLaunch` simulator approximation, which assigns release velocity and removes segment spin. It is **not measured physical beanbag behavior**. Keeping contacts enabled does not by itself prove all collision outcomes remain correct; full regressions, native visual checks and clearance acceptance remain required.

The history intentionally retains failures:

| Revision / experiment | Observed result |
| --- | --- |
| `28a1210cb3ed22cb6a15bea6f647092a10f0a87b`: delay first correction until 4 ms clear | Rejected. Exact Mac matrix 5/6; delayed blue at 60 FPS failed. Existing full-match Teamwork Solo setup 5 also regressed to L2. The full gate was stopped after that failure. |
| Uncommitted provisional first-clear correction plus 4 ms observation | Rejected. Three full-match cases passed, delayed red 20 FPS still failed. Trace showed another carriage contact after the short observation interval. |
| Final 50 ms observation proposal before committing `8bae44b` | Targeted Teamwork Solo setups 4/5/6 plus delayed red 20 FPS: 4/4. Separate delayed blue 60 FPS diagnostic passed. These are precommit experiment results, not an exact-commit full-suite pass. |
| Exact `8bae44b` | QA tooling resumed successfully: 10 Node and 7 Python checks. Full suite started; 24/24 RoboHive match cases were observed passing in partial output. Overall functional, strict performance, build and package completion remain **unknown pending log recovery**. |

The exact source adds red baseline/delayed 20 FPS coverage and eight blue baseline/delayed cases at 20/30/60/120 FPS. Blue is an explicitly staged **pre-countdown fixture**, restoring the red drill bag to its original field pose and mirroring only the blue target and robot. Other bags remain in place. These tests are not proof of a player route through the normal native picker. Assertions and per-test deadlines have not been relaxed.

## Publishing-Mac execution boundary

Verified host: `ajits-air-jaikaar.lan`, exact environment `ccarenv_b64_Y2NhcmVudl82YWVjMTFmMTllYTg4MTkxYmVlMTNlZDA0M2JhZDllZQ`, account `jaikaarsingh`, Apple M5 arm64, macOS 26.6 (25G72), Node 24.22.3.

Checkout: `/Users/jaikaarsingh/CVS-Launch-Clearance-20261203`.

The first exact-source canonical wrapper stopped in QA tooling with `EADDRINUSE` on port 5186. The installed app was visibly running the owner's active 80-point practice. It was left intact. After the owner replied “closed,” the port was verified free and the blocked tooling stage passed. This was an environment conflict, not a functional assertion failure.

A sequential command then ran the unchanged `npm test` (full functional suite followed by strict performance), production build, native build, production-bundle checker and deep ad-hoc signature verification. Later stages were conditional on earlier success. Session ID was `32375`. The Mac disconnected before its final result was retrieved. The next retrieval attempt returned “No usable execution environment is available”; inventory showed this exact Mac offline. Other listed computers were not substituted.

Do not rerun the entire checklist blindly after reconnecting. First inspect the existing process and these files under `/Users/jaikaarsingh/cvs-qa-evidence/`:

- `launch-window-canonical-20261203/`: exact-source installation/tooling attempt and port-conflict result.
- `launch-window-qa-resume-20261203.log`: successful resumed tooling checks.
- `launch-window-resume-source-20261203.txt`: source/OS/Node for the resumed pipeline.
- `launch-window-functional-20261203.log`: full functional and strict performance output; final status not yet retrieved.
- `launch-window-build-20261203.log`: only created if the preceding stage completed successfully.
- `launch-window-native-build-20261203.log`: only created if preceding stages succeeded.
- Intended package output: `/Users/jaikaarsingh/CVS-Release-QA-Builds/candidate-8bae44b/CVS.app`. Its existence/completion/hash has not yet been verified.

Keep the canonical wrapper's recorded failure, resumed stage results and eventual final result separate. Expected test count is 295; this is an expectation, **not a pass count**. PR #13's prior 285/285 and 0.360 ms/step / 5.5× result does not establish this candidate's gate.

## Other evidence locations

Mac evidence, same directory above:

- `launch-clearance-side-matrix-20261203/results.json` and corresponding log: rejected exact `28a1210` matrix.
- `launch-clearance-canonical-20261203/`: rejected candidate full-match failure.
- `launch-provisional-20261203.patch`, `launch-provisional-targeted-20261203.log`, `launch-provisional-contact-20261203/results.json`: intermediate proposal and failures.
- `launch-window-targeted-20261203.log`, `launch-window-blue-20261203/results.json`: final proposal's precommit targeted checks.

Original Cloud checkout `/workspace/cvs-stm-lane/artifacts/stm-delay-decisive/` contains `matrix-20/results.json.gz`, `repeat-contact/results.json.gz`, `separation-candidate/` and `exact-matrix/`. That former environment is no longer attachable from this task. These raw artifacts have **not been copied into this PR**. This document preserves observed results and precise recovery locations, not recreated raw logs.

## Focused reproduction after recovering the existing results

Use a clean checkout of the exact runtime commit, installed dependencies and the same pinned assets. Do not edit the existing Mac checkout while its test process might still be running.

```sh
export VITEST_MAX_THREADS=1 VITEST_MIN_THREADS=1
export VITEST_MAX_FORKS=1 VITEST_MIN_FORKS=1
npx vitest run tests/practice.test.ts tests/stm-blue-delay.test.ts tests/robohive-match.test.ts --no-file-parallelism
```

A bounded four-case 20 FPS diagnostic (output directory must be new):

```sh
CVS_ASSERT_L3=1 \
CVS_ARTIFACTS=artifacts/stm-recontact-recheck \
CVS_CASES='[{"name":"red-baseline","side":"red","fps":20,"pre":4,"pickup":1.65,"wait":5,"traceLanding":true},{"name":"red-delayed","side":"red","fps":20,"pre":4,"pickup":1.65,"wait":25,"traceLanding":true},{"name":"blue-baseline","side":"blue","fps":20,"pre":4,"pickup":1.65,"wait":5,"traceLanding":true},{"name":"blue-delayed","side":"blue","fps":20,"pre":4,"pickup":1.65,"wait":25,"traceLanding":true}]' \
npx vite-node scripts/probe-stm-route.ts
```

Run the instrumented production Chromium probe only after CPU performance measurement is complete, against this exact candidate's own built preview. Use `timed:true`, `pre:4`, `seconds:1.6` and `waitAfterPickup:5` or `25` to avoid the script's default x-position-based STM stop. Inspect `scoredL3`, `error`, `failedPhase`, events and frames; script exit alone does not assert success. This remains Chromium evidence, not native WKWebView input delivery.

## Outstanding release acceptance

- Recover and assess exact `8bae44b` full-suite, unchanged strict **>3×** performance, build and package results.
- Run normal packaged manual and STM L3 on both sides with baseline/delayed/repeated routes; verify retained scoring and ordinary collisions/L4. No new packaged gameplay result is claimed here.
- Compare actual native input and route behavior with Chromium. Reproduce the reported top rebound if still present.
- Resolve official diagonal-brace geometry/clearance. No blocked CAD/creator URL was retried.
- Verify v0.2.1 → candidate normal persistent WKWebView plans, Strategy Board and Autonomous Lab using [the disposable-account procedure](../../native/qa/README.md).
- Validate signed full/delta Sparkle installation, fresh installer and the app's Check for Updates entry point through the existing channel.
- Perform physical VEX IQ USB input acceptance.

Physical prerequisites already communicated: a fresh standard GUI login such as `cvs-qa-storage` for safe storage/updater testing, plus a powered VEX IQ controller connected with a USB **data** cable for physical controls. Do not seed, clear or inspect real saved-plan contents to replace the disposable-account check.

No merge, release tag, public-feed edit, version bump, key export/replacement, signed update or research-robot promotion occurred. The original identity and canonical old archive remain untouched.
