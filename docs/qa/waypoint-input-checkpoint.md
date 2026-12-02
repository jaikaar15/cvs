# Waypoint arm and native-input diagnosis — 2 December 2026

Review: [draft PR #11](https://github.com/jaikaar15/cvs/pull/11), branch `fix/native-keyboard-l3`, stacked on PR #10 / `bc629f3aed9d6155926980a2b2129edf56ec9c2d`.
Runtime fix: **`bafbdbfaaf4c6bd52509757e0cb67011764e9a0a`**. This is not a release candidate.

## Loaded waypoint arm timeout

Through the production entry point, Strategy & autonomous → Insert waypoint → Move arm / L3 → Test plan, the baseline times out on command 3 at **53.8° / 56.0°**, after 5.73 simulated seconds. The normal preload remains held. The proportional motor command balances the load just below the existing 2° completion tolerance.

The fix adds bounded integral error correction through the normal arm motor input. Each command resets the integral. The motor limits, 2° acceptance, command timeout and physical contacts remain unchanged. Top/L4 retains its continuous throw behavior. This does not make unreachable commands succeed.

On the fixed production bundle, the identical UI plan completes in **1.45 simulated seconds**, with the preload held. The Top/L4 UI plan still completes in 1.82 seconds. Both runs have no page errors. Before/after screenshots and JSON are under `artifacts/native-input/waypoint-arm{,-fixed}`. The new physical regression covers the loaded L3 waypoint at 30/120 FPS and a genuinely insufficient timeout.

The user reported a timeout but did not specify the preset. This reproduces and repairs an actual L3 arm-command failure; it does not establish that every user route timeout has this cause. A drive command can also time out before its following arm action starts.

## Shift event delivery and L3 approach

The baseline KeyboardDriver requires a separate Shift keydown. A trusted Chromium KeyW event with `shiftKey=true` but no preceding Shift event produces **100%** drive, instead of **22%** precision. This event stream is possible when focus arrives after Shift is already held. The fix respects the modifier flag while preserving side-specific custom Shift bindings and clearing state on blur/remapping.

Baseline production-UI replays:

| Drill / input | Result |
| --- | --- |
| Manual, separate Shift keydown, 1.6 simulated seconds | L3, 12 points |
| Manual, modifier flag only, 1.6 seconds | Miss, zero points; overshoot and transient two-bag SG6 |
| Manual, modifier flag only, 1.2 seconds | Miss, zero points; overshoot and transient two-bag SG6 |
| STM, separate Shift keydown | L3, 12 points |
| STM, modifier flag only | Miss, zero points |

Every browser case starts through the normal menu in fresh disposable browser storage. All gameplay actions are keyboard input; telemetry reads do not move bodies or change scores. The baseline JSON's `bag.z` comes from spawn metadata and is **not physical height**; only later `bagXYZ` and contact-probe positions are actual body coordinates.

On the fixed production bundle, **all three matching modifier-only replays pass**: manual 1.6 seconds, manual 1.2 seconds, and STM. All deliver 22% precision drive, physically pick up and fire, and end on red L3 for 12 points with no warnings or page errors. The final observation is nine simulated seconds after the fire/STM input. Screenshots were visually inspected: bag on the L3 top, normal rendered robot/field, no score override. Logs, actual trusted key events, physical bag coordinates and screenshots are in `artifacts/native-input/fixed-browser`. This is three tested red-side browser routes, not universal or native acceptance.

The four baseline deterministic manual replays (red/blue × 1.2/1.6 seconds) deliver full speed, overshoot to about ±26 inches in Y, miss L3, and record **no L3 bag contact and no robot/A-brace contact**. These misses are approach failures, not rebound. With the modifier fix, centered red/blue 1.6-second approaches deliver 22%, physically load and shoot, and both hold L3 for nine seconds after firing.

The blue deterministic case uses the existing mirrored fixture staged before countdown; the shipped manual drill starts on red. Lateral 2.5-inch variations fail to load cleanly and do not reach L3; they are preserved as failed explorations, not counted as scoring passes.

**Native limit:** the original Mac CUA key events were not captured. Its 1200/1600 ms requests were wall time; these replays use simulation time. Overshoot/SG6 is consistent with the modifier bug but is not proof of the native cause or an exact trajectory match. The publishing Mac is unavailable in this continuation; no native success is claimed.

## Reported bounce after landing on L3

The user's report remains **open**, distinct from the overshoot above. Centered real shots briefly rebound and then hold L3 on both sides. The contact trace records the actual goal geometry, body position and velocity; it does not award a score or alter contacts.

`scripts/probe-bag-landing.ts` isolates L3 impacts at the observed shot-like downward speed (3.09 m/s) and horizontal speed (1.21 m/s). Two lateral positions and four assumed pitch variations all settle on L3 with the unchanged material (8/8). Root rise from the post-contact minimum is 0.04–0.56 inches in these cases, including contact penetration recovery. These synthetic impacts are not evidence that arbitrary robot routes work or that the material matches a measured real bag.

An XML-only experiment doubled the bag contact damping ratio. It reduced upward speed but did not consistently reduce that root-rise measure (0.04–0.61 inches), so **it was rejected**. No bag/goal material, friction, mass or geometry change is included, and no direct body-position, launch-velocity or score override was added. [MuJoCo's solver documentation](https://mujoco.readthedocs.io/en/stable/modeling.html#solver-parameters) explains that this parameter also changes constraint stiffness/penetration; it is not a standalone restitution slider.

Six further red-side trials use only ordinary keyboard controls after the same physical pickup, with the bag already Ready. Move with Shift-W/S, release drive, then X, either immediately or after one second:

| Loaded drive input | Immediate shot | Wait 1 second then shoot |
| --- | --- | --- |
| W, 0.2 seconds (away from goal) | L2 | L3 |
| W, 0.4 seconds (away from goal) | L2 | L2 |
| S, 0.4 seconds (toward goal) | L3 | L3 |

The three misses contact L3's **front face**, not its top (sampled maximum vertical normal 0–0.158), and settle on L2. A moving launch has different range; waiting helps the shorter adjustment, but the farther position remains short. No A-brace contacts or SG6 warnings occur in these six runs. They do not demonstrate excessive rebound after a top landing. Their raw traces are under `loaded-motion{,-edge}`; contact sampling is every 10 ms, with body state every 50 ms. The centered comparison samples contacts every 2 ms.

## Reproduction

Use Node 24, `npm ci`, then:

```sh
npx vitest run --maxWorkers=2 --minWorkers=2
npm run test:perf
npm run build -- --outDir dist-input-fix
npx vite preview --outDir dist-input-fix --host 127.0.0.1 --port 5193 --strictPort
```

In another shell:

```sh
CVS_URL=http://127.0.0.1:5193 CVS_SOURCE_COMMIT=$(git rev-parse HEAD) CVS_ARTIFACTS=artifacts/new-arm node scripts/probe-waypoint-arm.mjs
CVS_URL=http://127.0.0.1:5193 CVS_SOURCE_COMMIT=$(git rev-parse HEAD) CVS_ARTIFACTS=artifacts/new-input node scripts/probe-native-input.mjs
CVS_URL=http://127.0.0.1:5193 CVS_ARTIFACTS=artifacts/new-storage npm run test:browser
CVS_ARTIFACTS=artifacts/new-contact npx vite-node scripts/probe-l3-contact.ts
CVS_ARTIFACTS=artifacts/new-landing npx vite-node scripts/probe-bag-landing.ts
```

The probes record unsuccessful outcomes as evidence; inspect the JSON rather than treating exit zero as scoring acceptance. Long contact/landing traces are committed as `results.json.gz`; read them with `gzip -dc path/to/results.json.gz`. Chromium defaults to `/usr/bin/chromium`; override `CHROMIUM_PATH` if necessary. No probe accesses a real user's browser or native saved plans.

## Release boundary

On Linux x86_64 / Node 24.22.3 / Chromium 156, the exact runtime commit passes **277/277 functional tests, 27 files** with two workers and unchanged per-test limits (413.86 seconds). Production TypeScript/Vite build passes. No test failures were waived.

The production keyboard/pointer/import regression also passes: three seeded entries survive reload, saving a fourth preserves all four, the invalid legacy plan stays editable with Generate/Test gated, repairing it enables successful generation/execution, off-canvas capture clamps to the field, and out-of-field typing/import remains blocked. This uses disposable Chromium storage, not native WKWebView upgrade storage.

Quiet strict performance runs, one per source, both fail the unchanged RoboHive >3× assertion:

| Source | ms/step | Real-time factor | Strict result |
| --- | --- | --- | --- |
| Baseline `bc629f3` (web runtime identical to main `42c443d`) | 0.959 | 2.086449× | Fail |
| Fixed `bafbdbf` | 0.923 | 2.167525× | Fail |

Flop and the bag-pile performance assertions pass on both. These single runs are validation evidence, not repeated medians or proof of a speed improvement. No physics optimization or acceptance change was made.

The existing release requirements remain in [publishing-mac-checkpoint.md](publishing-mac-checkpoint.md): exact-candidate Mac gates and native keyboard gameplay, official diagonal clearance, disposable-account 0.2.1-to-candidate four-plan persistence, original Sparkle signing identity, signed full/delta installation, and physical USB acceptance. Earlier Mac performance passes apply to the earlier sources only. No signing key is requested or touched here; no feed, installer, version, release or research-picker changes are included.
