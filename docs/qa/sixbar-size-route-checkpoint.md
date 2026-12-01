> Historical size/route checkpoint. The [new SG6 investigation](sixbar-sg6-checkpoint.md) retains this exact production runtime and demonstrates clean earlier-turn routes on both normal sides, with timestamped evidence explaining the old warnings.

# Six-bar size and normal-route checkpoint

Review branch `feat/sixbar-app-prototype`, draft [PR #9](https://github.com/jaikaar15/cvs/pull/9). Final code under test **14bcdd2e4dcc41b3ecad69befab5d743a96b9e6d** (runtime geometry introduced at `80f08b514959c50a11f79d469c856fd3a593ffd1`). This supersedes the size/route status in [the earlier app checkpoint](sixbar-app-checkpoint.md); historical failure evidence is retained. Main and the focused updater are separate.

## Geometry and measurement

The old compiled robot measured **20.9928 × 9.4 × 11 inches** and correctly produced the existing start-length warning. The new design moves the complete scoop, backstop and both rollers 0.7 inches rearward, preserving their spacing, floor height and tilt. It trims the chassis rails' rear overhang by 0.4 inches. The wheel track narrows by 0.35 inches on each side, with matching rails. Link lengths, linkage angles, motor parameters, contact materials, scoring and collision masks are unchanged. The shared specification drives the visible boxes/cylinders and actual collision geometry.

The final compiled stowed envelope is about **19.9 × 8.7 × 11 inches**. `tests/helpers/collisionBounds.ts` measures all 24 compiled collision primitives using their actual positions, rotations and support extents. It uses the robot's yaw frame with world Z vertical, so chassis pitch/roll is not removed to hide size. Unsupported shapes fail explicitly. `tests/sixbar-size.test.ts` checks both normal starting sides at spawn and after settling, against the unchanged 20 × 11 × 15-inch limits. A separate rotated 20.1-inch box must still trigger the existing warning; `checkStartSize` itself was not edited.

These are **simulator design assumptions**, not dimensions measured from an identified physical robot. The prototype label remains. The menu reports simulator collision dimensions, not physical-reference fidelity.

## Contact diagnosis and driving route

The previous browser failure at `ec69d1e` is preserved in `artifacts/sixbar-app/normal-browser-partial.log`: after picking yellow-1, the robot stalled near 178.1° while touching blue-5. A fresh B-side retry of the old `9b59211` build completed successfully, demonstrating intermittence rather than proving the old route fixed.

A controlled compact-model comparison in `scripts/probe-sixbar-track-clearance.ts` isolates track width. With the prior wider track, `robot:sixbar-research:wheel:left-0` contacts the unchanged `bag:red-7:1`, displacing the chassis sideways about 1.6 inches and leaving the target against an intake support. With the narrower physical track, that contact is absent and the target is retained above the floor. `WIDE_TRACK=1` is a diagnostic counterfactual using the compact intake, not a claim to reproduce the entire old commit. Both use the same field/bags and real physics; no contacts or objects are deleted.

The normal keyboard route approaches the original field bag until it is 10.5 inches ahead of the chassis, rather than assuming the bag stayed at its initial coordinate after preload interactions. It backs to the 24-inch line before the loaded turn (formerly 22), then stops at the 13.2-inch approach line to release on L4. Tests use read-only pose/bag telemetry to time ordinary keys. They do not set poses, teleport bags, seed a special normal-match scenario, alter scoring or override time.

The 36 research approach cases retain both sides, 30/60/120 FPS, yaw 0/90 and lateral offsets −0.5/0/+0.5 inches. Their shorter intake requires 1.6 seconds of precision approach and a nearer release position; all carry/physical-score/retention assertions and per-test timeouts are unchanged. Full normal-match fixtures still contain their original 29/38 bags.

The first candidate browser attempt ran out of match time after an unusually slow pickup turn. It is retained as a failure. The browser harness released Shift before the motion key, allowing a transient full-power frame between asynchronous input events. It now releases motion first and Shift last, keeps intake active during the pickup turn, and reports a failed maneuver if the match ends before a timed input completes. No scoring assertion or 180-second browser deadline was relaxed.

## Verification

Exact logs, counts and screenshots are in `artifacts/sixbar-size-route/`. Captured text logs have only trailing spaces/tabs removed; failure messages and results are retained. Focused checks pass **49/49 size/research tests** and **8/8 normal app tests** (six complete matches, both sides × 30/60/120 FPS; two linkage/visual/control tests). Physical complete-match probes also pass on both sides at the application's 20 FPS clamped timestep. Rejected steeper-fold and shortened-scoop variants are retained as failed experiments; neither is in the candidate.

On final code `14bcdd2`, the first complete Chromium pass finishes **both** normal keyboard matches with the original field bag on L4, 16 points at 60.05 simulated seconds, and zero after results Retry. The same run passes team save/reload, cancelled edit, normal Practice/Retry, manual cancellation of a lift preset, pause/resume, and normal six-bar Coding Skills run/pause/resume/stop. It reports zero page errors. Carry, both L4 placements, the second-side results screen, team controls and stopped Skills screenshots were opened and inspected. The results screen honestly shows its SG6 two-bag possession/plowing warning; this is a physical placement and full-match result, not a clean competition run.

All five saved-plan browser checks pass again on `14bcdd2`: four entries survive reload/save, repairing the legacy plan enables Generate/Test, typing/pointer bounds work, and invalid imports preserve saved entries. Production TypeScript/build and separate research TypeScript pass.

The final full functional suite on `14bcdd2` passes **328/328 tests, 31/31 files** in 1569.12 seconds with one worker and no worker error. This includes all six normal six-bar matches, all 36 approach variations, both start-size checks and the oversized counterexample, existing L3/STM/manual and L4 checks, ordinary collisions, pickup dwell, scoring, team, autonomous and saved-plan tests. Assertions and per-test deadlines were not loosened. The standalone strict performance gate is separate from this functional suite.

A second fresh Chromium profile repeats both full matches and all team/controls/Lab checks successfully, again with zero page errors: **4/4 complete normal keyboard matches total**, each with physical L4 score 16 retained through 60.05 seconds and reset to zero. The two first-side runs reach their scored checkpoint at different times (51.10 and 42.30 seconds), rather than depending on one exact browser event schedule. Second-side placement, retention and restart pass twice. This is a bounded result for this route and build, not universal reliability. The earlier old-build stall and the first candidate timeout remain recorded; they are not counted as passes.

```sh
git worktree add /tmp/cvs-sixbar-qa 14bcdd2e4dcc41b3ecad69befab5d743a96b9e6d
cd /tmp/cvs-sixbar-qa
npm ci
npm run build
npx vitest run --maxWorkers=1 --minWorkers=1
npx vite preview --host 127.0.0.1 --port 5191 --strictPort
# another terminal, fresh Chromium profile created by the script:
CVS_SOURCE_COMMIT=14bcdd2e4dcc41b3ecad69befab5d743a96b9e6d \
  CVS_ARTIFACTS=artifacts/sixbar-size-route/recheck node scripts/browser-sixbar-app.mjs
CVS_URL=http://127.0.0.1:5191 \
  CVS_ARTIFACTS=artifacts/sixbar-size-route/saved-plans-recheck node scripts/browser-regression.mjs
npx vite-node scripts/measure-sixbar.ts
WIDE_TRACK=1 npx vite-node scripts/probe-sixbar-track-clearance.ts
npx vite-node scripts/probe-sixbar-track-clearance.ts
```

## Remaining limits

The robot is still a generic prototype. Possession/other rule warnings remain visible and recorded; scoring a bag is not a clean-competition claim. Native/macOS/WebKit, USB hardware, packaged storage upgrade and signed Sparkle verification are not available here. The prior strict performance result remains 1.842× against required >3×; this work does not rerun or relax that gate. The mandatory functional suite prints incidental performance samples with `CVS_PERF` unset: Flop **0.747 ms/step (2.7×)** and RoboHive **1.028 ms/step (1.9×)**. These samples were not isolated benchmarks, have no enabled strict performance assertion, and are also below 3×. They cannot establish a release pass or an improvement over main. Official diagonal-brace reference clearance remains unresolved. No offline Mac or blocked reference host was retried. No release, updater-feed, version or signing changes are included.
