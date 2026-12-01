# Integrated main validation — 2026-12-01

**The update remains blocked.** Tested production source: `9df158abdafbeb8218a32ed7e3acc6acc9740fa1` (merged PRs #2, #3, #4). No production physics optimization was accepted. This evidence branch adds diagnostics and records only; it does not enable a research robot, change a release gate, or edit the updater. v0.2.1 remains the last published update.

## Unchanged acceptance and functional checks

On the restored AMD EPYC 7763 Cloud host, Node 24.22.3, MuJoCo 4.0.1:

- `npx vitest run --maxWorkers=2 --minWorkers=1`: **271/271 across 27 files**, 432.33 s. Assertions and individual test limits are unchanged. This resolves the prior parallel-load timeouts for this integrated runtime, not GitHub runner allocation.
- `npm run build`: passes TypeScript and the production build.
- Native QA tooling self-tests: **10 Node + 7 Python pass** (`native-tooling.log`); this tests isolation/inspection guards, not native Mac execution.
- Separate, unchanged `npm run test:perf`: **FAIL**. RoboHive **1.086 ms/step, 1.842155036×**, required **>3×**. Flop 0.763 ms/step, about 2.6×. One failed/two passed; no threshold override. Therefore `npm test` and release acceptance are **not green**.
- `scripts/probe-brace.ts`: original y=30/31 inch wall-side reproduction has exactly the previous contact counts/poses. y=30: 1,183 Brain/barrier-tube samples; y=31: 702 outer-rail/A-right-diagonal and 530 Brain/tube samples. The remaining diagonal clearance is unresolved against real field geometry. No collision mask was removed or success state fabricated.

Logs are in [`artifacts/integrated-profile`](../../artifacts/integrated-profile/). The earlier GitHub Actions run failed before allocating a runner (runner ID 0, no steps, unavailable logs), not at a test assertion. Its underlying provisioning cause is unknown; do not relabel that as a code test failure or infer that these local passes repair GitHub provisioning.

## Measured physics experiments

`profile-integrated-physics.ts` applies variants to a temporary in-memory MJCF string only. The full field, twenty bags, 2 ms timestep, 100 idle warmup and 2,000 measured steps match the strict RoboHive workload. Each variant discards a full warmup run; five measured repetitions alternate forward/reverse order. Controller and physics timers add diagnostic overhead. Frozen collision timings use 100 warmup and 1,000 timed calls, not integrated motion. The task's browser/build/test work ran after these profiles, not concurrently.

| Diagnostic variant | Median ms/step | Realtime factor | Frozen collision ms/call |
| --- | ---: | ---: | ---: |
| Integrated source unchanged | 0.919524 | 2.1750× | 0.301685 |
| Floor in a fixed body | 0.901675 | 2.2181× | 0.290045 |
| Each field geom in a fixed body | 0.793793 | 2.5195× | 0.168960 |
| Infinite plane floor | 0.775336 | 2.5795× | 0.246793 |

The best shape-preserving layout is roughly 13.7% faster in this sample, but still below 3× and changes the final trajectory/contact ordering. Final contact count changes from 230 to 240. Maximum qpos difference is 10.4549 (mixed linear/angular coordinates, **not a distance in metres**); maximum qvel difference is 17.9178. The plane also changes the finite outer floor boundary. Neither is a fidelity-preserving production fix. Five further interleaved runs show disabling MuJoCo midphase **worsens** median time from 0.890504 to 0.979368 ms/step, so it was rejected too.

CPU sampling identifies collision traversal as a substantial hotspot: `mj_collideOBB` 1,682.878 ms leaf samples and `mj_collideTree` 555.150 ms. The profile includes startup, discarded warmup and frozen-collision calls; these numbers are **not whole-step percentage attribution**. Raw profiles, full state arrays and smaller JSON summaries are retained. `gzip -dc` reads the compressed originals. Previous matched original-main/core/A-frame measurements remain in [performance-review.md](performance-review.md); they found no consistent additional A-frame cost in that workload.

No controller micro-optimization, solver tolerance reduction, contact removal, sleeping, lower timestep frequency or weakened acceptance was introduced. Further speculative layout tweaking is not a productive release path on this host.

## Production Chromium entry-point evidence

The exact source above was built and served with `vite preview` on port 5187. Chromium 156.0.8078.79, Linux software rendering, low graphics. All five existing scripts exited 0, no page errors:

1. `browser-regression.mjs`: seed valid plan + invalid legacy plan + valid routine, reload, save a fourth entry, retain all four; legacy editable but Generate/Test blocked; fix it and run successfully (3.09 s, 45.7 in, 1°). Invalid typing/import rejected; off-canvas capture clamped to field bounds.
2. `browser-l3.mjs`: real Shift-W pickup then C for STM, and Shift-W/early X tap for manual fire; **2/2 scored L3 and held three further simulated seconds**. Both-side/30–120 FPS and L4 matrices are also in the deterministic full suite.
3. `browser-autonomous-stm.mjs`: menu → Autonomous Lab → example → Run using keyboard; physical L3 score **12 new points / 7.67 simulated seconds**.
4. `browser-team.mjs`: Create/save/reload team → Practice → real keyboard drive → Retry; edit/reload robot/drill; local two-player independent W/I movement.
5. `browser-skills.mjs`: menu opens actual Coding Skills editor; code apply/save/reload, run, pause/resume, RSC5 reset, Stop Time and saved attempt/menu record.

JSON and screenshots are under `browser/`. The repaired-plan, manual-L3, team-practice and Coding-Skills screenshots were opened and inspected. UI checks use telemetry only to time normal keyboard input; they do not set robot/bag poses or mark scores. No WebKit, Mac package, persistent native upgrade, signing, Sparkle full/delta install or USB device was tested here.

## Reproduce and publishing-Mac handoff

```sh
npm ci --cache /workspace/.npm-cache  # Cloud cache path only; normal npm ci on Mac
npx vitest run --maxWorkers=2 --minWorkers=1
npm run build
npm run test:perf                    # strict gate; currently fails in Cloud
CVS_VARIANTS=core,core-floor-body,core-static-bodies,core-floor-plane \
  CVS_REPEATS=5 CVS_PROFILE_OUT=/tmp/layouts.json npx vite-node scripts/profile-integrated-physics.ts
CVS_VARIANTS=core,core-no-midphase CVS_REPEATS=5 \
  CVS_PROFILE_OUT=/tmp/midphase.json npx vite-node scripts/profile-integrated-physics.ts
npx vite preview --host 127.0.0.1 --port 5187 --strictPort
# In another terminal, for each regression/l3/autonomous-stm/team/skills:
CVS_URL=http://127.0.0.1:5187 CVS_SOURCE_COMMIT=9df158abdafbeb8218a32ed7e3acc6acc9740fa1 \
  node scripts/browser-regression.mjs
```

No release-ready candidate is asserted. The **next exact integrated source to validate** on the existing publishing Mac is `9df158abdafbeb8218a32ed7e3acc6acc9740fa1`; the narrower merged core/native-QA checkpoint is `ac94908cd8b7afa13038e54504b79efb99d5d3bc`. Do not include draft robot research.

On the actual Mac, use an isolated checkout and a new evidence directory:

```sh
git worktree add --detach /tmp/cvs-native-validation 9df158abdafbeb8218a32ed7e3acc6acc9740fa1
cd /tmp/cvs-native-validation
native/qa/check-mac-gate.sh "$HOME/cvs-qa-evidence/integrated-9df158"
```

That canonical CPU/game/build gate needs **no signing or publication**, keeps strict >3×, and records exact environment/SHA. A Mac pass still does not resolve the real diagonal clearance or native release checks. Follow [native/qa/README.md](../../native/qa/README.md) for a fresh disposable `cvs-qa-*` account, opt-in seed/inspect helper and normal persistent WKWebView storage. Then follow [native-staging-checklist.md](native-staging-checklist.md) for normal release staging, packaged Strategy Board/Autonomous UI, real four-entry upgrade preservation from canonical 0.2.1, signed Sparkle full/delta installation and USB checks. Preserve archive SHA-256 `35668c7e42f19c80b7406557420a09a15128523e14818f87721da52b511cca9b`.

No offline Mac reconnection or blocked field-CAD download was retried. Existing-account native testing/signing, verified brace reference geometry, actual full/delta upgrades and USB remain explicit blockers to publication.
