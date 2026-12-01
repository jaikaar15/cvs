# Performance follow-up — 2026-12-01

Review runtime: **3b827e946748d96c664db219e1b971d2b6567dfc**, core branch `feat/field-safety-team-practice` / PR #2. Baseline main remains aa9ac436; pre-optimization core is 737ac5d. The feature/robot work remains separate. This is not a release-ready candidate.

## Method and repeated measurements

AMD EPYC 7763 host, Node 24.22.3, MuJoCo 4.0.1 WASM. Stopped this task's Vite servers; no active browser or concurrent test/build workload during measurement. The host has four CPU equivalents of quota. The benchmark uses the unchanged performance test's full field, RoboHive, 20 bags, 100 idle steps followed by 2,000 measured steps (600 driving, 1,400 turning/raising/winding), at the existing 2 ms timestep. One full run per variant is discarded for JIT warm-up, then seven repetitions alternate forward/reverse variant order. Timers separate controller and physics work. These instrumented measurements supplement, not replace, the strict test.

First seven-run profile before editing: main **0.908132 ms/step (2.2023×)**, core **0.941281 ms/step (2.1248×)**. Median controller time was 0.020304 vs 0.062173 ms; physics time was 0.881728 vs 0.883432 ms. The added tray sensor scan, rather than a consistent A-frame collision increase, was the clearest new cost. Raw data: `artifacts/performance-review/before.json`.

The final paired comparison loads the saved pre-change core and optimized core in the same process, interleaved with main and an old-brace diagnostic:

| Variant | Median ms/step | Median realtime factor | Controller ms/step | Physics ms/step |
| --- | ---: | ---: | ---: | ---: |
| Main aa9ac436 | 0.831000 | 2.4067× | 0.014292 | 0.817704 |
| Pre-change core 737ac5d | 0.888397 | 2.2512× | 0.055837 | 0.831168 |
| Optimized core 3b827e9 | 0.906632 | 2.2060× | 0.048158 | 0.857617 |
| Core with old solid brace, diagnostic only | 0.925696 | 2.1605× | 0.048991 | 0.871105 |

The optimization acquires the `geom_bodyid` WASM-backed view once per tray contact scan rather than once or twice for every contact. Controller time is lower in **all 7/7 paired runs**, with median paired reduction **0.009118 ms/step**. Final qpos and qvel arrays are bit-for-bit equal to pre-change core in every run. No collision geometry, contact masks, sensor timing, shot control, timestep or solver tolerance changed.

Whole-step timings are noisy: the paired median improvement is 0.019217 ms, but the median optimized run is 0.018234 ms slower than the median pre-change run. Do not claim an established overall speedup or a 3× pass. `paired.json` contains every timing sample and state hashes; `equivalence.json` records comparisons. Complete unrounded positions/velocities for all three profiling runs are preserved in the read-back-verified `raw-profiles.json.gz` (`gzip -dc` to inspect), keeping the review diff compact.

## Isolating the A-frame

The diagnostic swaps only the 12 beam/hub geoms for main's two old solid boxes (243 total geoms → 233). This substitution exists solely in the profiling script, never in application source. All seven benchmark final states are identical with/without that substitution. It therefore isolates extra broadphase/shape overhead here, rather than changed robot motion.

At each frozen resulting pose, 100 warm-up and 1,000 timed `mj_collision` calls isolate collision detection from integration, control and constraint solving. Median call time is **0.299717 ms with beams vs 0.303503 ms with old boxes**; paired differences range from -0.065968 to +0.085367 ms, median -0.009279 ms. Whole-step paired difference is -0.000254 ms. There is no consistent measurable added brace cost in this workload. This does not prove zero cost at the wall: the original y=30/31-inch contact repro must still be run separately, and the real brace's dimensions remain unverified.

Five-run exploratory solver-layout probes did not justify changes: dense Jacobians 1.861227 ms/step, robot-first body ordering 0.882247, explicit sparse 0.937650, unmodified core layout 0.858920. The layouts can change numerical trajectories, and none solved the gate. They remain diagnostics only. [MuJoCo's modeling guidance](https://mujoco.readthedocs.io/en/stable/modeling.html) motivated comparing Jacobian/body ordering; no sleeping, reduced iterations or relaxed tolerance was enabled.

## Strict gate and regression status

The actual unchanged `npm run test:perf` after this change **fails**: RoboHive **0.995 ms/step, 2.010491956×**, required **>3×**. Flop is 2.9×. A separate quiet-host main recheck also fails: **0.945 ms/step, 2.116457674×** (Flop 2.7×). Full logs: `strict-core.log` and `strict-main.log`. These are individual gate invocations, distinct from the repeated instrumented medians above. The focused update remains blocked regardless of browser success.

The isolated existing core suite passes **261/261 across 22 files** in 599.34 seconds (`functional.log`). Added blue-side manual catapult pickup/release tests pass **3/3 at 30/60/120 FPS**, holding L3 for three additional seconds after scoring (`manual-blue.log`, test checkpoint 159b1e2). These are separate runs, not a claim that one combined 264-test invocation ran. The original red-side manual tests, both-side STM matrix, six L4 reliability cases and legitimate field-contact checks are included in the full suite.

Existing macOS CI passes runtime 3b827e9: [run 46575892956](https://github.com/jaikaar15/cvs/actions/runs/46575892956). It checks TypeScript, the downloader installer and functional tests; it does not build a new CVS.app or exercise native upgrade/storage/hardware. Local TypeScript/production build also passes (`build.log`).

The original wall-side runner repro exactly matches the prior beam checkpoint's poses and contact counts (`brace.log`): y=30 inches has 1,183 Brain/tube contact samples; y=31 has 702 outer-rail/diagonal-leg and 530 Brain/tube samples. There is no slingshot-rail/solid-box ghost contact. No contact was removed by this optimization. The remaining diagonal-leg contact is still an open physical-fidelity issue pending official geometry; the user-approved environment-save action remains unconfirmed and no blocked reference download was retried.

Production Chromium replay at source 159b1e2 (same runtime as 3b827e9) passes with no page errors:

- Real Shift-W pickup/C trigger for STM, and Shift-W pickup/early X tap for manual fire: **2/2**, each holding L3 for three additional simulated seconds. Manual X is released while queued, before the single shot fires. Screenshots were inspected. These UI checks use the shipped red-side practice starts; blue-side coverage above is deterministic normal-control input.
- Autonomous Lab STM example: **12 new points in 7.67 simulated seconds** via the normal menu/editor/Run keyboard path.
- Strategy Board: all four entries survive save/reload; out-of-bounds typing/import is rejected, off-canvas pointer capture clamps, and the repaired legacy plan generates/tests successfully.
- Verified 0.2.1 web bundle → current production bundle at the same browser origin: all four seeded entries survive, and the repaired legacy plan runs. This remains browser-bundle evidence, not native WebKit/Sparkle upgrade proof.

JSON assertions/screenshots are in `browser-l3/`, `autonomous/`, `board/` and `upgrade/` below `artifacts/performance-review/`. The separate feature branch passes its seven focused tests and production build after integrating this core; its existing team/Skills UI evidence is retained, not relabelled as a new UI run.

## Reproduce

Create detached baseline checkouts for aa9ac436 and 737ac5d, install the lockfile dependencies, then run serially from the reviewed core checkout:

```sh
CVS_MAIN=/absolute/path/to/main CVS_BEFORE=/absolute/path/to/pre-change-core \
  CVS_VARIANTS=main,before,core,core-old-brace-diagnostic CVS_REPEATS=7 \
  CVS_PROFILE_OUT=/tmp/cvs-profile.json npx vite-node scripts/profile-physics.ts
npm run test:perf
npx vitest run --no-file-parallelism
npx vite-node scripts/probe-brace.ts
npm run build
CVS_SOURCE_COMMIT=$(git rev-parse HEAD) CVS_URL=http://127.0.0.1:5182 \
  CVS_ARTIFACTS=artifacts/local-replay node scripts/browser-l3.mjs
```

Start the built preview with `npm exec vite preview -- --host 127.0.0.1 --port 5182` before the browser command. The other browser commands are listed in `final-checkpoint.md` and accept `CVS_ARTIFACTS` for a separate evidence folder. Do not run the profiler, functional suite, browser or build concurrently. `profile-physics.ts` asserts bitwise final position/velocity equivalence when a before checkout is provided. Native staging steps are in `native-staging-checklist.md`; no ready release SHA is assigned until the strict gate, official brace check and native verification are green.
