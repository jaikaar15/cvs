> Historical research evidence at `53d14f47fea060716d0fcb222db3193b80356da6` / PR #7. On `feat/sixbar-app-prototype`, this mechanism is integrated into the normal app as an explicitly labeled prototype; see [the latest size and route checkpoint](../../docs/qa/sixbar-size-route-checkpoint.md). The review branch moves the complete intake 0.7 inches rearward, trims 0.4 inches of rear rail overhang, and narrows each wheel track by 0.35 inches. Its measured compiled stowed envelope is about 19.9 × 8.7 × 11 inches. These remain simulator assumptions, not measurements of a physical build. The disabled-registry and production-unchanged statements below describe the earlier research checkpoint, not this review branch. Main retains its research gate.

# Disabled six-bar linkage research

This is a **disabled research checkpoint**, not a completed Coming Soon button or an identified competition robot. `src/robots/registry.ts` remains unchanged. Nothing under `research/` is imported by the production application or its native packager. The separate visual entry labels the dimensions and end effector as assumptions.

## Grounding and mechanism

VEX's [Robot Arms article](https://kb.vex.com/hc/en-us/articles/4409556822548-Building-VEX-IQ-Robot-Arms) describes a six-bar made by extending a four-bar's upper link and intermediate upright to support a second parallelogram. The [Up and Over lesson](https://education.vex.com/stemlabs/exp/up-and-over/lesson-3-arm-designs/practice) is a separate educational reference. These establish topology, not this robot's dimensions. The linked EXP illustration was located, but its one direct download returned HTTP 403; no alternate route or retry was used. No measured visual comparison with that image is claimed. The three previously blocked official field-CAD hosts were not retried.

Five moving links plus the ground make six rigid members. The main upper arm extends from B0 through B1 to B2; the lower link joins A0 to A1; the intermediate upright extends A1 through B1 to C1; the second upper link joins C1 to C2; and the carrier joins C2 to B2. Seven revolute joints give one planar degree of freedom. Only the main arm has a lift motor. Two MuJoCo `connect` constraints close the real pin loops at B1/B2; they do not prescribe joint angles. Anchors use body1 local coordinates, following [MuJoCo's connect documentation](https://mujoco.readthedocs.io/en/stable/XMLreference.html#equality-connect).

The carrier stays level through those constraints, not a scripted pose. Its separate powered roller and tray interact with the ordinary articulated bag through contact. The normal RobotController, keyboard mapping, physics timestep and live scoring judge are used. No bag pose, velocity, score or successful-placement state is written by the controller or tests. Research fixture buttons initialize a starting world; they do not move bodies after simulation begins.

## Explicit assumptions

All geometry, materials, masses, ratios, limits and intake details are simulator design estimates. None is a measured Six-bar L4 competition build. Two 9.75-inch link spans, 2-inch upright spacing, a 10.8-inch pivot, 30° stowed link pitch, 1.25 kg chassis and a combined 8.28 N·m / 12 rpm lift motor budget are assumed. The linked VEX article supports the linkage class, not these parameters or a particular motor count. The rear-traction/front-omni drive approximation is inherited from the available robot generator.

The end effector is a generic experimental scoop with two rollers driven by one motor. The nose roller shares the intake shaft through a 1:1 joint coupling; it does not add a second motor. This is an assumed simulator design, not a measured VEX six-bar intake. The plate is 4.5 × 5.6 inches at an 18° pitch, with a taller rear stop and 5.2-inch roller span. The lower leading edge uses the generator's existing compliant scoop material; the front roller uses its existing soft-roller material. No global contact, field geometry, scoring, or bag parameters were changed.

The original floor failures were reproduced before editing. The old tray's leading edge first hit the bag about 16 mm above the floor with an almost horizontal contact normal, pushing it ahead before a roller could pull it in. Lowering/lengthening the scoop establishes upward contact; the front roller engages the incoming bag, and the rear stop prevents it being drawn over the back. A narrow intermediate design passed centered pickup but failed 12/36 lateral cases. Widening the working intake surface corrected those offsets. Added side guides were rejected because they trapped the bag during ejection.

A carried bag must be backed away from the nearby goal structure before lifting. For placement, the longer scoop requires lifting to 1.37 rad (about 78.5°), instead of 1.32 rad, before approaching the L4 rim. The lower approach genuinely catches the platform; the live judge correctly withholds points while the robot still touches the bag. This is a changed driver maneuver, not suppressed collision or scripted success. The preload starting position was moved forward to remove overlap with the taller rear stop; live bag poses are never assigned after initialization.

The existing generator's absence of robot self-collision and field trim approximation also apply here. The research view renders compiled contact shapes; the existing partial support-plate proxies look unlike complete field CAD. Those proxies were not altered. This view is for inspecting simulated contact bodies, not claiming a photoreal or build-accurate robot.

## Evidence and open acceptance

The original evidence from `14058c183ef0a6a7b372153fcb5e36a3a9da56d1` remains in `evidence/` (8 pass, 2 genuine floor failures). The new mechanism/code checkpoint is **9f59c21e58c8edb49b3445180ddf0cb553fc290e**; the follow-up evidence is kept separately under `evidence/pickup-cycle/` and `diagnostics/`.

**Final result: 46/46 research assertions pass, with no worker error.** Both real-keyboard browser scripts pass in Chromium 156.0.8078.79; both full-field cycles retain 16 points through 60.05 simulated seconds. The original floor UI check now lifts the bag to 0.490 m. Production build, research TypeScript and research bundle build pass. Screenshots of carry, both goal placements and the repaired floor pickup were opened and inspected.

The expanded matrix includes both L4 goals, 30/60/120 FPS, bag yaw 0/90°, and lateral offsets −0.5/0/+0.5 inches. Every case uses ordinary drive/intake/lift commands to acquire from the floor, reverse and advance while carrying, lift, approach, eject, back away, score 16 points, and retain the score for another three seconds. The field has its original 20 bags plus one research target; it is deliberately a full-field fixture, not a regulation match. Carry requires height >0.15 m and live robot contact. Placement uses the ordinary referee with no scoring override. Original isolated pickup height >0.1 m assertions remain unchanged.

`diagnostics/before-contacts.jsonl` records the original first contacts; `scripts/probe-sixbar-pickup.ts` reproduces the ordinary loop and contact trace. Traces report positions, normals and penetration distances, not forces. The initial centered cycle run had all 12 assertions pass but Vitest worker RPC reporting timed out; this is preserved separately from mechanism failures. A zero-delay event-loop yield between CPU-bound test cases fixes reporting starvation without changing simulation timing, assertions, or test deadlines. Final checks use one worker.

The research view offers **Floor to L4-a/b** and uses the same keyboard/controller mapping as the app. `scripts/browser-sixbar-cycle.mjs` checks actual keyboard acquisition, carry and placement on both sides, then holds the score through 60 seconds of simulated physics. That is not production MatchRunner integration or a complete regulation match. No normal app picker, team/autonomous integration, USB or WebKit result is claimed. See the machine-readable checkpoint for final counts and screenshot inspection.

Production `src/` and `native/` remain identical to integrated main **9df158abdafbeb8218a32ed7e3acc6acc9740fa1**. Its separate 271-test pass and strict >3× performance failure are in PR #6. No performance experiments, publishing-Mac attempts, blocked field-reference retries, or release operations were made for this checkpoint.

## Reproduce

```sh
npx vitest run tests/sixbar-research.test.ts tests/sixbar-cycle.test.ts --maxWorkers=1 --minWorkers=1
npx vite-node scripts/probe-sixbar-pickup.ts
npx tsc --project research/tsconfig.json
npm run build                               # ordinary production build; excludes research
npx vite build --config research/sixbar/vite.config.ts
npx vite preview --outDir research-dist --host 127.0.0.1 --port 5190 --strictPort
# separate terminal, from this worktree
CVS_SOURCE_COMMIT=$(git rev-parse HEAD) CVS_ARTIFACTS=/tmp/sixbar-browser node scripts/browser-sixbar-research.mjs
CVS_SOURCE_COMMIT=$(git rev-parse HEAD) CVS_ARTIFACTS=/tmp/sixbar-cycle-browser node scripts/browser-sixbar-cycle.mjs
```

Before enabling: validate the intended real build or explicitly label and validate this generic simulator design; add proper closed-loop joint support to the normal robot/world pipeline with collision regressions; verify normal menu/team/autonomous entry and complete matches; inspect approaches and clipping with synchronized visuals. Do not merge this draft because the research cycles pass. Catapult bot and XG remain separate entries with their own evidence and blockers.
