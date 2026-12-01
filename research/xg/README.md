# Disabled XG mechanism research

Latest: [landing diagnosis and clear-start control trials](../../docs/qa/xg-landing-checkpoint.md) at `3985babee967706d2f3827d2c9104a662f45323b`. Contact briefly scores, then support is lost; six instrumented baseline launches and eight clear-start moving launches still produce zero settled placements. The updated research UI passes four keyboard control checks, all ending at zero. See the [morning handoff](../../docs/qa/morning-handoff.md) for merged versus draft work and release blockers.

This checkpoint is **not a selectable robot, a finished Coming Soon feature, or a release candidate**. The production registry remains unchanged. No production entry imports `research/`; the separate research build is never passed to the native builder.

The creator identifies the XG V2 as using a **gear-only differential PTO shared by claw and catapult**. That mechanism is the basis of this experiment. The supplied V2 still could not be downloaded (HTTP 403), and video access was throttled. We have not observed scaled views, the complete gearing/selector, or a continuous pickup/fire/rearm cycle. We have not retried those blocked routes.

References remain distinct:

- Ajit's original V2 video: https://www.youtube.com/watch?v=EtRlHJUkInQ&t=2s
- Ajit's other examples: https://www.youtube.com/shorts/2vPfvIlPwq0 , https://www.youtube.com/watch?v=A7_5pg-sAOI , https://www.youtube.com/watch?v=Hx_1WIWP8GE
- Creator page and labeled V2 still: https://lemonvex.com/ and https://lemonvex.com/yt/EtRlHJUkInQ.webp
- V2 companion: https://www.youtube.com/watch?v=8KnXB_VAYQs
- Later refined-claw tutorial: https://www.youtube.com/watch?v=_jAgc1rxhoM — a separate revision, not interchangeable geometry evidence.

## What is physically implemented

A single input motor budget drives two differential outputs. Input speed is `8 * armSpeed + 2 * clawSpeed`; each output torque is its coefficient times the same input torque. This obeys virtual work, so simultaneous output motion does not create extra motor power. Two mirrored claw fingers are joined by a gear equality constraint. Bag pickup and release use ordinary MuJoCo contacts; the controller never changes bag positions, velocities, scoring, or contact filters.

The catapult is driven by a joint spring. On X, the claw must physically open before the arm brake releases. A 1.5-second opening timeout leaves the arm braked and reports `jammed`. Holding X fires once. Z winds the arm back through the shared motor. The ordinary CVS keyboard mapping drives the model: WASD, Q/E claw, R/F arm, Z/X wind/fire. This is a standalone research harness, **not verification through the production robot picker or a complete scored match**.

## Explicit simulator assumptions

Every length, mass, ratio, spring and selector-brake parameter in `spec.ts` and `differential.ts` is estimated. The chassis layout, wheel arrangement, two input motors (combined 0.828 N·m / 120 rpm), 8:2 output coefficients, 2.6 N·m/rad spring referenced to 100°, 65° stop, and 12/3 N·m output brakes are **not measured XG dimensions or ratings**. The dry-friction brakes approximate a mechanical output selector; their construction has not been established. Joint friction is a bounded passive constraint, per MuJoCo's [friction-loss model](https://mujoco.readthedocs.io/en/stable/computation/index.html#friction-loss).

The ideal differential has no explicit gear meshes or carrier inertia. Existing per-output reflected armatures approximate the inertia and omit cross coupling. The production robot generator omits robot self-collision; this existing approximation also applies to the prototype. These limitations preclude claiming a faithful physical XG replica. The view draws the compiled collision geometry so visible external bodies follow the physics rather than an invented CAD assembly.

## Reproduce

From the repository root, with the pinned Node dependencies installed:

```sh
npx vitest run tests/xg-research.test.ts
npx tsc --project research/tsconfig.json
npx vite build --config research/xg/vite.config.ts
# Development-only visual harness:
npm run dev -- --port 5181
# Open http://127.0.0.1:5181/research/xg/
```

Nine deterministic checks pass: disabled registry, bounded input/power balance, physical close/fire/wind, floor pickup at bag yaw 0/90°, blocked-claw interlock, and keyboard close/fire/wind at 30/60/120 FPS. The release cycle reaches a 0.676 m bag apex in the isolated floor fixture; this is **not an L3/L4 score**. Floor pickup lifts the two test bags to 0.204/0.203 m. Tests do not establish broad reliability, real hardware fidelity, UI rendering quality or complete-match behavior.

The separate visual build, production build and TypeScript pass. In the restored Cloud workspace, real Chromium now works. The **built research bundle** passes close/fire/rewind and floor pickup with real Q/X/Z and Shift-W/Q/R keyboard events. Its observed release apex is recorded in `evidence/browser/results.json`; bag position is observed, never set. Screenshots were opened and inspected. This closes the previous environment-only visual blocker, but **does not prove production menu integration, scoring or source fidelity**.

The first development-server attempt failed because a shared node_modules symlink resolved the WASM file outside Vite's root. Serving the ordinary built research bundle resolved that local provisioning issue without broadening Vite access or changing production configuration. The visual harness now supports compiled mesh geoms as well as primitives and uses native field colors for inspection. Current field geoms are primitives; the mesh addition is not a field-physics fix. The collision-only view shows gaps below the existing partial support-plate proxies; it does not claim to render complete field CAD.

Reproduce the browser check separately from the app build:

```sh
npx vite build --config research/xg/vite.config.ts
npx vite preview --outDir research-dist --host 127.0.0.1 --port 5189
# separate terminal
node scripts/browser-xg-research.mjs
```

The integrated production runtime remains separately blocked by >3× and native upgrade checks. See PR #6 / `docs/qa/integrated-profile.md` on branch `perf/integrated-physics` for a fresh 271/271 run and all five production Chromium workflows. GitHub Actions provisioning failure is not a failed assertion.

## Full-field scoring checkpoint

At **c2c18a5ee1da01a8006861da306d17ecf1708ad8**, the disabled research view adds two full-field launch fixtures with all 20 original field bags plus one research preload. The robot starts at an explicitly labeled, non-match pose. The view uses the real LiveReferee and scoreBags result and displays the observed goal contacts separately. It does not set live bag poses or award points for touching a platform. Production source, registry, native packaging and mechanism parameters are unchanged.

The bounded launch investigation tests both sides at 22, 24 and 26 inches from the L4 center. With the arm stowed, all six launches contact L4 but **0/6 settle for a score**; observed apex is 0.636–0.698 m. Adding 0.15 seconds of ordinary R input before firing lowers the apex to 0.388–0.435 m: **0/6 contact or score on L4**. These traces preceded the final probe's added `liftSeconds`/`preFireArm` metadata; they use the same mechanism, geometry and initial-pose logic. They are diagnostic trials, not passing placement tests. The raw 50 ms path samples are in `evidence/full-field/`.

The built research page on exact code **c2c18a5** passes both A/B keyboard fixture/control smoke checks in Chromium 156, with no page errors. Both Q/X launches contact L4 and both end at score 0. Their observed apexes are 0.683/0.676 m. Start and settled screenshots were opened and inspected; the bag is visibly away from the platform after release. This verifies the new diagnostic UI and exposes failed placement, **not a completed scoring robot**. Nine existing mechanism tests, research TypeScript, research build and production build pass. See `evidence/full-field/checkpoint.json` and the browser JSON for the exact boundary of each result.

```sh
git worktree add /tmp/cvs-xg-field-qa c2c18a5ee1da01a8006861da306d17ecf1708ad8
cd /tmp/cvs-xg-field-qa
npm ci
npx vitest run tests/xg-research.test.ts
npx tsc --project research/tsconfig.json
npx vite-node scripts/probe-xg-full-field.ts
LIFT_SECONDS=0.15 npx vite-node scripts/probe-xg-full-field.ts
npx vite build --config research/xg/vite.config.ts
npx vite preview --outDir research-dist --host 127.0.0.1 --port 5189 --strictPort
# another terminal:
CVS_SOURCE_COMMIT=c2c18a5ee1da01a8006861da306d17ecf1708ad8 node scripts/browser-xg-full-field.mjs
```

Keep this separate draft disabled. A source-backed release configuration, selector geometry and bag-retention/release sequence are needed before tuning dimensions or claiming XG fidelity. The current experiments establish insufficient retention on L4; they do not identify one validated physical root cause. The next useful physics check is a source-grounded release trajectory/contact comparison, followed by normal-match entry and complete-match scoring. Do not substitute new guessed geometry merely to turn this into a passing placement test. No blocked creator/CAD reference or publishing Mac was retried.

## Before enabling the button

1. Obtain accessible front/side/top/underside views with a known VEX pitch, output shafts and selector locks, and a continuous pickup → release → rearm sequence. Resolve V2 versus the later claw revision.
2. Replace or validate the marked assumptions and synchronize any detailed visual model with collision bodies.
3. Exercise this robot through the normal menu, MatchRunner, team save/restart and supported autonomous controls; do not patch it into the registry solely to make the button clickable.
4. Verify full matches, repeated floor pickup/holding, physical L3/L4 scoring, both field sides, approach variation, ordinary collisions and rendered clipping. Add evidence before merging an enabled robot.

Catapult bot and Six-bar L4 remain separate unfinished entries. No source-verified intended build was identified for either; this prototype does not count as completing them.
