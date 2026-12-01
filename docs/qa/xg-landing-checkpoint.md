# XG landing diagnosis and bounded control trial

Research code **3985babee967706d2f3827d2c9104a662f45323b**, draft [PR #5](https://github.com/jaikaar15/cvs/pull/5). Production source, the bag/contact model, field, scoring, robot mechanism geometry, spring and motor parameters are unchanged. Only research diagnostics, clear starting fixtures and keyboard QA changed. This is not a normal MatchRunner entry or a finished robot.

## What the recorded trials establish

The premise needs a correction: platform contact **does briefly score**, but no trial retains support. The original 50 ms path/frame observations could miss these short intervals. The new probe inspects actual contacts and LiveReferee/scoreBags on every 2 ms step, retaining contact/score transitions and 10 ms trajectory samples. Velocities below are finite differences of the bag's central segment position, not measured contact forces or the whole bag's centre of mass.

The actual bag uses three rigid segments with two compliant folding hinges, rounded hinge seams and normal frictional contacts. No contact material, seam, stiffness, damping or scoring condition was adjusted. For this yellow bag, loss of support or contact with the robot/outside removes L4 credit through the ordinary scorer. This probe does not impose an additional dwell rule.

| Original stationary trial | First platform contact and approach | Subsequent motion | Scoring support A / B | Final result |
| --- | --- | --- | --- | --- |
| 22 in, both sides | 1.880 s, central segment 1.724 in beyond platform centre toward the far edge; horizontal speed 1.774 m/s, descending 0.690 m/s; upward contact normal | Slides across the far half of the deck; still moving horizontally at about 1.545 m/s on last contact. No upward rebound in the retained interval. Ends against a barrier base and another yellow bag. | 28 / 28 ms | 0 / 0 |
| 24 in, A | 1.726 s, central segment 5.599 in on the approach side; ascending 0.488 m/s, horizontal 2.175 m/s; tilted rim normal with Z=0.503 | Near-rim strike redirects the bag; it briefly gains top support, then drifts back over the near edge and eventually contacts the robot tray. | 120 ms | 0 |
| 24 in, B | 1.732 s, central segment 5.100 in on the approach side; ascending 0.369 m/s, horizontal 2.196 m/s | Near-rim deflection develops sideways speed about 0.56 m/s; leaves the near/side edge and reaches the floor. | 60 ms | 0 |
| 26 in, both sides | 1.894 s; central segment about 1.35 in on approach side; descending about 0.8 m/s with horizontal speed about 1.78 m/s; upward normal | Lands on the top, rebounds (sampled upward peak 0.331/0.225 m/s), continues across the deck and loses support over the far edge. Ends against floor/bags. | 62 / 64 ms | 0 / 0 |

Coordinates are relative to the goal and mirrored consistently between sides. Full raw named contacts, normals, positions, phase, robot-touch state and instantaneous score are retained in `research/xg/evidence/landing/baseline.jsonl.gz`. Contact-duration sums can span separate episodes; they are not a claim of uninterrupted settled support. The existing scorer awards 16 during the qualifying contact intervals, then zero after support is lost. **This evidence does not justify changing scoring or field friction.**

The prior raised-arm trials are a different failure: 0.15 s of ordinary R input before firing produces only 0.388–0.435 m apex, below the 0.6096 m L4 deck. Their six misses and traces remain in the previous checkpoint; they were not repeated.

## Initial contact confound and ordinary controls

All original 22/24/26-inch fixtures touch original floor bags from the first 0.002 s sample. At 24 inches the wheel/bag contacts persist through approximately 1.52 s, overlapping launch. These are valid collision observations in explicitly non-match research fixtures, but not clean independent launch conditions or normal starting positions. They can perturb launch pose; this work does not claim they alone explain the asymmetry.

The research view now defaults to an 18-inch fixture, with 17 inches also selectable. Both begin clear of other bags in the measured runs. Legacy 22/24/26 fixtures remain selectable and explicitly labeled for reproduction. **All 20 original bags and every field collision remain.** A read-only display reports other bags currently touching the robot. The bag and robot are set only as initial fixtures, never teleported during a trial.

The bounded control variation closes the claw with Q, then holds **Shift + W + X** for 1.5 s: driving away from the goal during the rearward launch can reduce the bag's world-space approach speed without changing a mechanism parameter. It then releases all controls and lets physics settle for four seconds. This is an ordinary keyboard action from a research pose, not a completed normal-match route.

- Both sides × two initial ranges (17/18 in) × two deterministic repeats: **0/8 settled L4 placements**. The repeats use identical initial conditions and repeat deterministically; they are not eight independent hardware samples.
- No other floor-bag/robot contacts occur before about 2.294 s, after launch/impact. The initial-contact confound is removed for these trials without moving a field object.
- At 17 inches, the bag overshoots without platform contact. At 18 inches it glances the far edge at approximately 1.888 s, horizontal speed 1.664 m/s and downward speed 0.747 m/s, receiving only 10 ms of scoring support. Both cases end at zero. Apex remains about 0.694 m.
- Exact-code Chromium 156: **4/4 research fixture/control checks** pass, but **0/4 settled scores**. All starts report 21 bags and no other bag touching the robot; actual Q and Shift/W/X inputs fire once. No page errors. The A-side start and B-side settled screenshots were inspected. Frame-sampled UI contact history is not exhaustive enough to rule out a millisecond contact; use the substep probe for that distinction.
- Research TypeScript and research build pass. Production/model files are unchanged, so the previous 9/9 mechanism tests and production build are retained as prior evidence, not relabeled as new runs. Six-bar and performance tests were not repeated.

## Reproduce

```sh
git worktree add /tmp/cvs-xg-landing 3985babee967706d2f3827d2c9104a662f45323b
cd /tmp/cvs-xg-landing
npm ci
npx vite-node scripts/probe-xg-landing.ts > baseline.jsonl
ROUTE=moving-shot RANGES=17,18 REPEATS=2 npx vite-node scripts/probe-xg-landing.ts > moving.jsonl
npx tsc --project research/tsconfig.json
npx vite build --config research/xg/vite.config.ts
npx vite preview --outDir research-dist --host 127.0.0.1 --port 5189 --strictPort
# separate terminal:
CVS_SOURCE_COMMIT=3985babee967706d2f3827d2c9104a662f45323b node scripts/browser-xg-full-field.mjs
# Read the losslessly compressed recorded traces:
gzip -dc research/xg/evidence/landing/baseline.jsonl.gz
```

The final evidence commit adds only documentation/artifacts. `classification-data.json` records impact quantities and final contact bodies; `browser/results.json` records the exact browser source and all four trials. These are failed placement investigations, not passed scoring acceptance tests.

## Where grounded work must resume

Keep XG disabled and PR #5 draft. The observed simulator failure is excessive horizontal motion at top contact or an ascending near-rim strike, followed by loss of support. It is not yet a source-verified defect of a real XG design. Changing arbitrary spring, friction or tray parameters until one run scores would not establish fidelity.

Missing evidence is specific:

1. Calibrated side/top views of the **original V2**, with a known VEX hole pitch, arm pivot, tray surface/lip, claw fingers and bag placement visible at stow and release. Launch direction and release angle must be established rather than inferred from this prototype.
2. Gear tooth counts, differential carrier/input/output connections and the actual output-selection/locking mechanism. Current 8:2 coefficients and friction brakes are assumptions.
3. A continuous floor pickup → hold → launch onto L4 → rearm sequence showing the arm stop, claw opening timing and bag motion, preferably from two measured distances. Later refined-claw footage is a separate revision.
4. Elastic routing/rest configuration and motor/drive gearing. Force, mass distribution and friction require calibration or measurements; a still image alone cannot validate them.

No blocked creator/CAD URL or offline Mac was retried. No physics optimization, merge, update-feed edit, signing or release occurred. See [morning handoff](morning-handoff.md) for the separate production release gates.
