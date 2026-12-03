# STM practice start — publishing Mac continuation, 3 December 2026

Runtime/test checkpoint: **`8f4c3dbf07469d158bdf3c18984a7e6da7e6a8dc`**, branch `fix/stm-practice-lane`, stacked on PR #12 / `3649cca436aa94455cb9042b131938ae280e5361`. No merge, version bump, release, public feed or signing-key change.

## Reproduction and scoped correction

The Mac attachment was `ajits-air-jaikaar.lan`; the command account was verified as `jaikaarsingh`. PR #12's recovered tree and the earlier Mac commit `d59f93d1d168f8e6766ab43d608fe5f1111eed01` have no differences in `src`, `native`, tests, dependencies or build configuration. The earlier native executable still has SHA-256 `33972409711a4d4b4100fe630edf6edcf542bdc436aae15fb81ac9a22114818f`.

The delayed-start failure reproduces in that normal packaged app, through Practice → RoboHive → STM, without changing bodies or saved plans. A requested native Shift-W hold of 1600 ms finishes around practice 0:06; the monitor shows Loaded/ready at 0:18. C is pressed around 0:38 after inspecting the field. STM backs up, shows an SG6 two-bag warning at 0:41, then times out at 0:46 with the bag still held and score zero. These are observed HUD times and wall-time CUA requests, **not a captured native event/physics trace**. Screenshots were inspected in the task; they were not exported as PNG files. Menu preferences were restored and the baseline QA app's local server was confirmed closed.

The corresponding deterministic regression contacts `red-4` and `red-7` and fails on the old practice setup. The robot originally starts at (25,29) inches, already overlapping the bag at (30,30). The fix starts **STM practice only** at (23,20), and places its existing target bag at (42,20). Every unrelated field bag stays at its original pose. No material, mass, contact mask, geometry, scoring, firing window, timeout or success criterion changes. The normal manual/L4 drills and match starts are unchanged. Saved Autonomous Lab pickup scenarios retain their existing (25,29) robot and (42,29) target coordinates; their compatibility is explicitly tested.

This corrects the drill's initial overlap. It does not add general obstacle avoidance to STM or guarantee scoring from arbitrary pickup poses. The shot-acknowledgement fix in PR #12 remains separate.

## Results at the exact runtime checkpoint

- The new 60 FPS regression fails on the old layout with contacts against the original `red-4`/`red-7` geometries. It is not a timeout-only reproduction.
- A diagnostic initial fixture at (23,20), with ordinary Shift-W/C input thereafter, holds red L3 for **6/6** cases: 30/60/120 FPS × short/25-second waits. All fire once and record no other bag or barrier contact at the render-frame samples and no warning. These samples are not an exhaustive physics-substep contact history. This fixture experiment preceded the production change and is not normal UI evidence.
- The first focused suite passes **14/15**. The new 60 FPS delayed case hits its original 30-second deadline at 30.543 seconds. Its log is retained; no deadline is raised.
- With the QA app closed and one test worker, the unchanged canonical Mac gate at `8f4c3db` passes **285/285 tests, 28 files**, in 325.70 seconds. This includes all three delayed-start frame rates, both-side STM/manual physical regressions, L4, ordinary collisions, saved-plan safety, waypoint execution and the two layout/compatibility tests.
- The separate strict performance phase passes: RoboHive **0.360 ms/step / 5.5×** against the unchanged **>3×** requirement; Flop 0.280 ms/step / 7.1×; bag pile 3.3×. One strict run, not repeated medians or a speed-improvement claim.
- QA tooling and TypeScript/Vite production build pass. The normal native builder, production-bundle checker and deep code-integrity verification also pass. The new package is `/Users/jaikaarsingh/CVS-Release-QA-Builds/candidate-8f4c3db/CVS.app`. It still identifies as **0.2.1/build 3** and is a local development QA build, not a released update.
- The candidate process and server were observed running, but native CUA repeatedly returned `cgWindowNotFound`. A later desktop call was aborted and the Mac became unavailable. **No successful gameplay run in the new native bundle is claimed.** It may still be open on the Mac; verify its exact process/path before resuming or closing it.

The earlier alternate (25,20) fixture did not qualify: its recovered matrix holds L3 in only 2/5 cases; other cases land on L2 or leave the field. Two small ordinary steering adjustments on the original delayed route both time out. These failures are retained; they are not counted as acceptance.

## Cloud continuation after the disconnect

The pushed `8f4c3db` runtime was checked out directly, and `npm run build` passed again. Chromium 156.0.8078.79 then passed all **five** existing saved-plan/keyboard browser checks against that production build: a valid plan, legacy out-of-field plan and valid routine survived reload and saving a fourth entry; fixing the legacy plan enabled Generate/Test and actually completed its generated routine (3.09 simulated seconds); keyboard bounds, off-canvas drag and invalid import remained enforced. No page errors were recorded. Evidence is under [`artifacts/stm-clear-start`](../../artifacts/stm-clear-start/), including the blocked/repaired screenshots, result JSON and build/browser logs. This is isolated Chromium storage, **not** the outstanding WKWebView upgrade test.

The default headless 3D keyboard probe was stopped after very slow scene progression (about 3.5 wall minutes to 5.8 simulated seconds). Its partial input/pose trace is retained in `browser-default/partial.log`; it did not reach STM or establish a scoring result. The optional probe parameters keep existing defaults while allowing a fixed simulated pickup duration and delayed trigger, and record any explicit browser rendering arguments. No production timing, rendering setting, physics or test deadline was changed for this diagnostic.

The bounded SwiftShader retry also failed its original 180-second wait before the delayed STM trigger. Its screenshot shows practice at 0:16 with a held bag and no score; the required trigger would have been after approximately 0:30. The trace records trusted Shift/W down and up events, but **no C press or shot**. This is an incomplete gameplay check caused by insufficient simulation progress within the browser deadline, not evidence of a failed shot or a scoring pass. `browser-swiftshader/results.json` and its screenshot retain the actual result. No third rendering retry was attempted.

The manual case in the same two-case run completed: **1/1 red manual L3**, one physical shot, 12 points still present at 13.40 simulated seconds, no warnings at the recorded stages and no page errors. Its real-keyboard Shift/W pickup and X trigger are recorded in the JSON, with a scored screenshot. Overall this is **one scoring pass and one timeout**, not a passing two-case suite. It does not establish native or blue-side acceptance, or general rebound reliability.

Reproduce the saved-plan check from the checkout with a locally running production preview:

```sh
npm run build
# Run this in a separate terminal, without publishing a preview:
node_modules/.bin/vite preview --host 127.0.0.1 --port 5194 --strictPort
CVS_URL=http://127.0.0.1:5194 CVS_ARTIFACTS=artifacts/stm-clear-start/saved-plans \
  node scripts/browser-regression.mjs
```

The failed/incomplete 3D diagnostic command used the same preview:

```sh
CVS_URL=http://127.0.0.1:5194 \
CVS_ARTIFACTS=artifacts/stm-clear-start/browser-swiftshader \
CVS_BROWSER_ARGS='["--use-gl=angle","--use-angle=swiftshader"]' \
CVS_CASES='[{"drill":"stm","input":"separate-shift","seconds":1.6,"timed":true,"pre":4,"waitAfterPickup":25},{"drill":"manual-l3","input":"separate-shift","seconds":1.6}]' \
  node scripts/probe-native-input.mjs
```

This is a diagnostic recorder: inspect every `results.json` entry's `error` and `scoredL3`, rather than treating the process exit code as a scoring assertion. Native input delivery is not inferred from a Chromium event stream.

## Raw Mac evidence and reproduction

Raw Mac logs remain on that Mac. The observations above came from actual tool output; this document is not a reconstructed substitute for those logs. Under `/Users/jaikaarsingh/cvs-qa-evidence/`:

- `stm-clear-start-before-test-20261203.log`: failing physical regression.
- `stm-clear-start-practice-20261203.log`: focused 14/15 run and timeout.
- `stm-clear-start-canonical-20261203/`: exact SHA/environment, dependency/tooling, full functional/strict performance and production build logs; `result.txt` is PASS.
- `stm-clear-start-native-build-20261203.log`: native build and package/integrity checks.
- `stm-clear-start-20261203/results.json`: six successful initial-fixture experiments, with body/contact traces.
- `stm-long-wait-steering-20261203/results.json`: two unsuccessful steering variations.
- `stm-lane-20-matrix-20261203/results.json`: recovered earlier 2/5 matrix.

On the publishing Mac, from a clean checkout at the runtime SHA, with Node 24:

```sh
VITEST_MAX_THREADS=1 VITEST_MIN_THREADS=1 VITEST_MAX_FORKS=1 VITEST_MIN_FORKS=1 \
  native/qa/check-mac-gate.sh "$HOME/cvs-qa-evidence/NEW-UNUSED-DIRECTORY"
SDKROOT=/Library/Developer/CommandLineTools/SDKs/MacOSX26.5.sdk \
  native/build.sh "$HOME/CVS-Release-QA-Builds/NEW-DIRECTORY/CVS.app"
```

The Mac checkout is `/Users/jaikaarsingh/CVS-STM-Lane-20261203`. Its branch was pushed before disconnection, so the same runtime SHA is available in Cloud; there is no recreated or rebased runtime commit in this continuation.

## Signed-update test tool prerequisite

The matching **official Sparkle 2.10.1 CLI** was compiled from its five source/header files at `https://raw.githubusercontent.com/sparkle-project/Sparkle/2.10.1/sparkle-cli/`, using the existing pinned SDK and macOS Command Line Tools. The sources were downloaded with normal system-curl certificate verification after the separate Python installation lacked a certificate issuer. The framework in the production app was not replaced.

Isolated QA executable:

```text
/Users/jaikaarsingh/cvs-qa-evidence/sparkle-cli-2.10.1-20261203/sparkle.app/Contents/MacOS/sparkle
SHA-256 0dffc5ee3adbd6b244d676138343e6b132fa27c8604d53414bc1235f22b174d1
```

Its separate bundle ID is `local.cvs.sparkle-qa`; local ad-hoc integrity verification, usage output and rejection of incompatible arguments pass. `sources.json`, `build.log`, `help.log`, `incompatible-probe.log` and `validation.json` are beside it. This removed the missing-tool prerequisite; **no archive verification or update installation was performed**.

The previous checklist incorrectly combined `--probe` and `--check-immediately`. The actual 2.10.1 executable rejects that pair before opening an app. The checklist now uses `--probe` alone for detection, then replaces it with `--check-immediately` for a later approved installation. See [official usage](https://sparkle-project.org/documentation/sparkle-cli/) and [the pinned argument validation](https://github.com/sparkle-project/Sparkle/blob/2.10.1/sparkle-cli/main.m#L166).

## Still blocks publication

1. New-candidate packaged native keyboard acceptance, including both field sides, manual and STM, plus the relevant complete-match/clearance checks. Red-only observations and deterministic mirrored fixtures do not close both-side native acceptance.
2. Official diagonal A-brace dimensions/clearance and the broader reported top-landing rebound. No blocked CAD or creator URL was retried.
3. Normal persistent WKWebView old-0.2.1 → candidate four-plan preservation, actual signed full/delta Sparkle installation, fresh installer acceptance and app-menu update checks. The Mac has only `ajitsingh`/`jaikaarsingh` among normal logins; **no fresh `cvs-qa-*` GUI account is available**. Do not seed or clear the real account's library or weaken the helper guards. The existing [native QA instructions](../../native/qa/README.md) remain applicable.
4. Physical IQ USB acceptance: the USB inventory found no VEX device and the native menu showed no controller. Software bridge tests are not hardware evidence.

The original signing identity was already verified in the prior checkpoint. It was not queried, exported, moved, replaced or used here. No release command, signing-key configuration, public feed, tag, installer or research robot availability was changed.
