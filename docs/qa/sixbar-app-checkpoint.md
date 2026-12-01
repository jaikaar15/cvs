# Six-bar normal-app prototype checkpoint

> Historical checkpoint at `646e37d`. See [the size and normal-route follow-up](sixbar-size-route-checkpoint.md) for the compact geometry and latest exact-commit test results. The 21-inch size and blocked second-side route below describe the earlier build; its failures remain recorded as evidence.

Review branch: `feat/sixbar-app-prototype`, [draft PR #9](https://github.com/jaikaar15/cvs/pull/9), stacked on the verified PR #7 research checkpoint. Full functional/physics/browser build: **ec69d1e68f517cd3de8037b19d6ed90147168a4d**. Final runtime commit: **9b5921120db8ccb755a644a87c2e977a3e6c409b**, which changes only the Autonomous Lab capability hint to name the selected robot instead of always saying Flop. That final build and normal team/controls/Lab browser flow are checked separately. The full functional suite was not repeated for this presentation-only correction.

This branch is separate from integrated main `9df158abdafbeb8218a32ed7e3acc6acc9740fa1` and the focused updater staging path. No merge, release, version/feed edit, signing operation or offline-Mac retry is part of this work.

## What changed

The normal picker now offers **Six-bar L4 (prototype)** in this review build. MatchRunner constructs both physical pin-loop closures through the shared robot contract, with per-slot names so two copies do not couple to each other. The geometry and intake are the previously tested research mechanism; source-backed linkage topology and all dimensional/motor/intake assumptions remain documented in the research README.

The renderer copies every independent moving body from one physics snapshot. A new visual test caught a 0.526 mm discrepancy in the first implementation: MuJoCo's latest qpos was one integration tick ahead of its body xpos. Copying all compiled body poses fixes that mismatch without loosening the test's 0.020 mm position bound or changing existing robots' rigs.

The menu, controls card, team profile, results and Autonomous Lab identify the prototype. Its normal drive/intake/lift/preset controls work through the existing input and runner paths. STM, wind and fire are not offered for it. The Lab accepts its ordinary drive, turn, intake, arm and wait commands; RoboHive-only scenarios remain restricted to RoboHive. No saved-data schema change or migration is required.

## Known gate: not competition-ready geometry

The assumed model is about **21 inches long while stowed**, exceeding the 20-inch competition start limit. The normal picker explicitly states this. No body was shortened, contact disabled or scoring changed to hide the discrepancy. This is a playable prototype for review, not a completed, measured competition robot. Main still has the six-bar unavailable. Do not merge this branch as completion of the planned robot until its start envelope and remaining design assumptions are resolved and the resulting geometry is revalidated.

The existing field/CAD clearance question, robot self-collision exclusion and compliant scoop/contact approximations also remain. Catapult's older Pitching In reference is not substituted for the intended Level Up robot. XG research is unchanged.

## Reproduce the actual app workflow

```sh
git checkout feat/sixbar-app-prototype
npm ci
npm run build
npx vite preview --host 127.0.0.1 --port 5191 --strictPort
# In another terminal:
CVS_SOURCE_COMMIT=$(git rev-parse HEAD) node scripts/browser-sixbar-app.mjs
npx vitest run --maxWorkers=1 --minWorkers=1
```

The browser script starts with a fresh profile (only low-graphics preferences are set). It chooses the normal Driving Skills and Teamwork Solo menu entries, selects the prototype, and uses keyboard events. It never calls `startMatch`/`runner.start`, writes qpos, moves a bag, seeds a scenario, changes a score or overrides the clock. Read-only telemetry times the keys.

The script attempts each side with an original yellow field bag (`skills-yellow-4` or `yellow-1`), carry, placement on L4, retreat, complete match/results screen, and Run again/Retry. The standard layouts remain 29 bags for Driving Skills and 38 for Solo, including their normal preloads and parked match loads. Its separate controls portion tests team save/reload/cancel-edit/Practice/Retry, manual cancellation of a lift preset, pause/resume, and normal Coding Skills entry/run/pause/resume/stop. `CVS_CONTROLS_ONLY=1` runs only that portion; its result explicitly records the narrower scope.

`tests/sixbar-app.test.ts` covers both normal field sides at 30/60/120 FPS, final score retention and match reset, independent two-slot constraints, visual/body agreement, team persistence, preset cancellation and autonomous cancellation. The earlier 36 research approach cases and original floor/preload tests remain in the full suite.

The complete-match tests preserve and print the referee warnings. The route can contact another original field bag and receive an SG6 two-bag possession warning; a 16-point placement is not a claim of a clean competition run. No warning or legitimate field contact is filtered out for the prototype.

## Evidence

Final logs, counts and browser results are recorded in `artifacts/sixbar-app/` with their exact tested SHA. Four direct old/new model comparisons confirm **byte-identical generated Flop and RoboHive MJCF** for red and blue slots against main; hashes are in `legacy-models.log`. That comparison does not replace the functional or browser regressions.

- `npx vitest run --maxWorkers=1 --minWorkers=1`: **325/325 tests, 30/30 files passed** in 1639.46 seconds on `ec69d1e`; no worker/provisioning failure in this run. The six normal match cases pass at both sides × 30/60/120 FPS, with real field-bag pickup, carry, physical L4, final score retention and reset. Two more app tests cover independent constraints/visuals and persistent team/cancellation controls. All existing L3/STM/pickup dwell, L4, collisions, scoring, autonomous and saved-plan unit regressions are included.
- `npm run build`: production TypeScript/Vite pass at both `ec69d1e` and final runtime `9b59211`. Research TypeScript also passes. Existing build chunk/external-module warnings are retained in the logs.
- `scripts/browser-regression.mjs`: **5 saved-plan/field-bound checks passed**, zero page errors. All four seeded entries survive reload/save; legacy invalid plan remains editable, then Generate/Test succeeds after correction. Keyboard, off-canvas capture and invalid import gates pass.
- `scripts/browser-l3.mjs`: **both STM and manual catapult keyboard paths pass**, each retaining real L3 scoring for three further simulated seconds, zero page errors. Screenshots and results are in `artifacts/sixbar-app/l3/`. These two browser checks supplement the full unit suite's side/timing matrix; they are not a universal reliability claim.
- `CVS_CONTROLS_ONLY=1 node scripts/browser-sixbar-app.mjs`: team save/reload/cancel edit, normal Practice/Retry, lift-preset manual cancellation, Escape pause/resume and normal six-bar Coding Skills run/pause/resume/stop pass on `ec69d1e`. An earlier script failure targeted the exact name `Resume`, while the real pause button also includes its `Esc` hint. The corrected test uses the advertised Escape shortcut; the paused clock assertion is unchanged. The final labeled build `9b59211` also passes this complete controls flow, now asserting the correct Six-bar capability message: `browser-controls-labeled/results.json`, zero page errors. Screenshots of the team practice and stopped Skills run were visually inspected.

This functional invocation does **not** include the separate strict `npm run test:perf` release gate. There is no claim that `npm test` or release acceptance is green.

### Actual normal-match browser result: partial, not green

On `ec69d1e`, Driving Skills picked the original `skills-yellow-4`, carried it, physically scored **16 on L4-a**, retained it through the results screen at **60.05 simulated seconds**, and reset to **0** through Run again. The screenshots were visually inspected: the bag rests on the elevated goal, the robot has backed clear, and the results show one L4 bag for 16 points.

Teamwork Solo picked and carried `yellow-1`, but the next turn to 180° failed the unchanged **180-second browser timeout**. At failure, elapsed time was 55.05 simulated seconds, heading 178.10°, speed 0.00086 m/s, and the robot was touching both its held yellow bag and the normal `blue-5` floor bag. Score remained 0. This is a failed live navigation/contact case, not a runner-provisioning error or a completed second-side match. The normal field and all collision geometry remain intact. A separate headless attempt reducing the retreat from 22 to 20 inches also failed to complete the following turn/drive; it was not adopted.

Therefore the both-side keyboard/full-match gate is **not passed**. The browser script now saves partial results and failure state incrementally for subsequent diagnosis; it does not convert incomplete work into a pass. The review branch remains draft, and main retains its unavailable six-bar entry.

The initial normal-app browser attempt at `f790207` was stopped after field pickup to rebuild with the visual correction. It is not counted as a passing complete browser run. The initial visual assertion failure is retained separately from final results. No assertion, contact, score, clock or existing test deadline was relaxed.

No new performance claim is made. The previously measured integrated-main strict gate was 1.842× against required >3× and remains unresolved. Normal native WKWebView storage, packaged install/upgrade, Sparkle signing/update verification, macOS/WebKit and USB controllers remain untested here. The existing native staging checklist and supported 0.2.1 archive remain untouched.
