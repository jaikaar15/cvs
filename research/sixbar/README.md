# Disabled six-bar linkage research

This is a **disabled research checkpoint**, not a completed Coming Soon button or an identified competition robot. `src/robots/registry.ts` remains unchanged. Nothing under `research/` is imported by the production application or its native packager. The separate visual entry labels the dimensions and end effector as assumptions.

## Grounding and mechanism

VEX's [Robot Arms article](https://kb.vex.com/hc/en-us/articles/4409556822548-Building-VEX-IQ-Robot-Arms) describes a six-bar made by extending a four-bar's upper link and intermediate upright to support a second parallelogram. The [Up and Over lesson](https://education.vex.com/stemlabs/exp/up-and-over/lesson-3-arm-designs/practice) is a separate educational reference. These establish topology, not this robot's dimensions. The linked EXP illustration was located, but its one direct download returned HTTP 403; no alternate route or retry was used. No measured visual comparison with that image is claimed. The three previously blocked official field-CAD hosts were not retried.

Five moving links plus the ground make six rigid members. The main upper arm extends from B0 through B1 to B2; the lower link joins A0 to A1; the intermediate upright extends A1 through B1 to C1; the second upper link joins C1 to C2; and the carrier joins C2 to B2. Seven revolute joints give one planar degree of freedom. Only the main arm has a lift motor. Two MuJoCo `connect` constraints close the real pin loops at B1/B2; they do not prescribe joint angles. Anchors use body1 local coordinates, following [MuJoCo's connect documentation](https://mujoco.readthedocs.io/en/stable/XMLreference.html#equality-connect).

The carrier stays level through those constraints, not a scripted pose. Its separate powered roller and tray interact with the ordinary articulated bag through contact. The normal RobotController, keyboard mapping, physics timestep and live scoring judge are used. No bag pose, velocity, score or successful-placement state is written by the controller or tests. Research fixture buttons initialize a starting world; they do not move bodies after simulation begins.

## Explicit assumptions

All geometry, materials, masses, ratios, limits and intake details are simulator design estimates. None is a measured Six-bar L4 competition build. Two 9.75-inch link spans, 2-inch upright spacing, a 10.8-inch pivot, 30° stowed link pitch, 1.25 kg chassis and a combined 8.28 N·m / 12 rpm lift motor budget are assumed. The linked VEX article supports the linkage class, not these parameters or a particular motor count. The rear-traction/front-omni drive approximation is inherited from the available robot generator.

The end effector is an experimental level tray/roller. Its roller clearance was increased after contacts showed the first version pinched the bag and prevented ejection. This lets the preload physically leave the tray onto L4. **It still cannot reliably acquire a floor bag.** Adding ramps/rollers or lowering the arm did not produce a justified complete intake; those experiments were rejected and are not enabled as a replacement robot. There are no empirical CAD dimensions to validate those alternatives.

The existing generator's absence of robot self-collision and field trim approximation also apply here. The research view renders compiled contact shapes; the existing partial support-plate proxies look unlike complete field CAD. Those proxies were not altered. This view is for inspecting simulated contact bodies, not claiming a photoreal or build-accurate robot.

## Evidence and open acceptance

`tests/sixbar-research.test.ts` intentionally retains the two **failing floor-pickup assertions**. It does not skip them, invert them with `it.fails`, lower the required height, or mark the robot available.

- Disabled registry check passes.
- Two closed loops lift a real preload from about 0.042 m to 0.647 m; carrier vertical axis remains above 0.99 and pin-loop joint relations remain within 0.02 rad.
- **6/6** normal keyboard-command L4 placements pass: both L4 goals at 30/60/120 FPS, 16 points each, then a further three-second hold after backing away.
- **0/2** floor pickups pass, bag yaw 0/90°. The tray pushes the bag ahead and it stays at floor height. This is a mechanism failure, not a runner/provisioning failure.
- Built research-page Chromium check physically places on L4-a and holds 16 points with real R/Q, Shift-W, E and Shift-S input. Its floor-pickup observation fails as above. Screenshots were opened and inspected. No production picker, MatchRunner integration, complete scored match, USB or WebKit result is claimed.

Build/test/browser logs and observations are in `evidence/`. The final checkpoint records the exact tested code commit. Production runtime is unchanged from main `9df158abdafbeb8218a32ed7e3acc6acc9740fa1`, whose separate full 271-test pass and strict performance failure are in PR #6.

## Reproduce

```sh
npx vitest run tests/sixbar-research.test.ts   # currently 8 pass, 2 fail: floor pickup
npx tsc --project research/tsconfig.json
npm run build                               # ordinary production build; excludes research
npx vite build --config research/sixbar/vite.config.ts
npx vite preview --outDir research-dist --host 127.0.0.1 --port 5190
# separate terminal; asserts actual L4 score, records floor pickupPassed:false
node scripts/browser-sixbar-research.mjs
```

Before enabling: identify/validate the intended real build or explicitly label and validate a generic simulator design; repair physical floor acquisition/holding/ejection; verify normal menu/team/autonomous integration and complete matches; test approaches, both field sides, collisions and clipping with synchronized visuals. Do not merge this draft because the preload tests pass. Catapult bot and XG remain separate entries, with their own evidence and blockers.
