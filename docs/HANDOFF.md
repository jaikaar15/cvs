# CVS (Crappy Vex Simulator) handoff

You are taking over **CVS (Crappy Vex Simulator)**. It's a browser-based 3D simulator of the 2026–27 VEX IQ Robotics Competition game **Level Up**, with real physics. The project lives at `~/Documents/Claude stuff!/level up sim with 1 dollar budget/`. It is **not a git repo**, so back up files before large edits.

## Stack and running it
- Vite 8, TypeScript, three.js 0.187, and MuJoCo WASM (`@mujoco/mujoco` 4.0.1). MuJoCo runs in the browser on the main thread, and also in Node/vitest for headless tests.
- Node is at `~/.local/node/bin`. Prepend it to your PATH.
- Commands:
  - `npm run dev` serves on http://127.0.0.1:5180
  - `npx vitest run` runs the test suite (179 tests passed at the last full run)
  - `npx tsc --noEmit -p .`
- In the browser, the page exposes `window.cvs` with `{ runner, view, rig, camera, controls, startMatch, field }`, which you can use for debugging.

## Conventions
- **Units and axes:** metres, Z up. The field origin is the centre of the floor; +X runs along the 96 in length and +Y along the 72 in width (`src/types.ts`).
- **Robot frame:** origin on the floor under the chassis centre, +X forward (intake), +Y left. The contract is in `src/robots/types.ts`.
- **MuJoCo names:** `robot:<id>:<body>` for bodies and joints, `bag:<id>:<k>` for bags, `goal:<id>` for scoring surfaces, `field:*` for other field geometry, and `outside:*` for things that count as off the field.
- **Rules source:** VIQRC Level Up Game Manual v2.1. Rule numbers (SC3–SC5, SG1–SG7, GG11, RSC3, RSC8, T15, T17) are cited in code comments. `docs/game-modes-plan.md` summarises them.

## Code map
| Area | Files |
|---|---|
| Field (manual Appendix A + reveal-video look) | `src/game/field.ts`. Barrier rail centre is 6.25 in (underside ≈5.83 in); the floor strip is a low physics hump. |
| Bean bags | `src/physics/bag.ts`: 3 rigid segments on springy hinges, rounded seams, 40 g, 4×3×1.1 in. `src/render/bagMesh.ts` |
| Physics world | `src/physics/sim.ts` (Sim, worldXml), `src/physics/robotMjcf.ts` (spec→MJCF: mechanisms, couplings, winch, omni rollers), `src/physics/robotControl.ts` (Smart Motor DC model + speed limiter, arm hold, winch, auto-intake, `commandFromInput`) |
| Scoring and rules | `src/game/referee.ts` (scoreBags), `src/game/live.ts` (contacts→BagState), `src/game/rules.ts`, `src/game/loader.ts` (parked match loads + auto-loader, SG7) |
| Matches | `src/modes/setup.ts` (ModeId, MatchSetup, MatchLiveState: the contract), `src/modes/runner.ts` (MatchRunner: countdown, run, settle, judge, pause/resume, practice recycling, rule monitor, arm presets), `src/modes/assist.ts` (arm preset angles) |
| Robots | `src/robots/registry.ts` (`ROBOTS`: available robots, physics, visual, preload, control labels) |
| Flop (official hero bot) | `flopSpec.ts` (physics), `flopParts.ts` (271 real parts; regenerate with `scripts/flop-model/build.sh`), `flopVisual.ts` |
| RoboHive (user's PDF, team Quasar-3722U) | `robohiveSpec.ts`, `robohiveParts.ts` (430 parts; `scripts/robohive-model/`), `robohiveVisual.ts` (`poseJoints` rig), `docs/robohive-build-sheet.md`, instruction pages as `cad/robohive-pages/p001–p277.png` |
| Rendering | `src/main.ts` (entry and wiring), `src/render/matchView.ts` (copies physics poses onto visuals: rig via mounts or `poseJoints`), `cameras.ts` (overview, chase, driver, FPV), `partLibrary.ts` (part loading; model detail follows the Graphics preset), `meshOptimize.ts` (part simplification, one mesh per material per moving body, coarse shadow proxies on `SHADOW_LAYER`) |
| VEX parts | Official VEX IQ STEP CAD in `cad/` (personal/educational use only; don't redistribute). Converter: `scripts/step-to-glb.mjs`. Output: `public/models/parts/<part-no>.glb` |
| UI | `src/ui/*`: menu, hud, results, skillsRecord (T15/T17 ranking), settingsPanel, pause, statsPanel, controlsCard, sound (WebAudio). Settings contract: `src/settings.ts`. |
| Input | `src/input/*`: keyboard (remappable), gamepad (Gamepad API + overrides), mouse turning, VEX IQ controller (experimental; the USB protocol is unknown) |
| Tests | `tests/*.test.ts`: bags, loader, runner, modes, robot (Flop), robohive, field, referee, rules, match, input, ui |

## Working now
- **Modes:** Teamwork Solo (16 auto-loads), Driving Skills (4 red + 4 blue loads through the red zone), and Practice ∞.
- **Match flow:** match loads wait on the driver-station tables and an auto-loader places them, plus preloads. There's a live referee and a results screen, and the Skills record tracks Stop Time.
- **In-match features:** pause with a 3-2-1 resume, sounds, settings, the stats panel and controls card, arm presets (keys 1–4 and 0), and the cameras (V or Tab).
- **Flop** is tuned and verified: about 0.7 m/s, about 240–270°/s turning, fits under the barrier, the arm flips to 150°, and a bag stays held through the flip.

## In progress at handoff (check first)
A background agent was fixing **RoboHive** and was stopped partway through. It had added drive braking/hold (anti-drift) in `robotControl.ts` and was starting a paddle-conveyor push. State at handoff: typecheck clean; 179 of 180 tests pass; the one failure is `tests/robohive.test.ts` › slingshot scores L3, which broke mid-rework. Start by reviewing its partial changes in `src/physics/robotControl.ts`, `robotMjcf.ts` and `src/robots/robohiveSpec.ts`. The user's complaints, verbatim: *"intake too slow, the cata doesnt even shoot, and the robot drifts wayy too much, and the arm doesnt reach all the way, and you didn't use the actual cata that was in the instructions"*. Targets:
1. **Rebuild the slingshot ("cata") exactly as in the instructions** (steps 66–91 and 108–145; photos p144, p147, p158, p159), in both the 3D model and the physics. An earlier pass lowered the tray, moved its wall and added a channel plate; undo those.
2. **The slingshot must actually shoot** in a real match. Z (E-Up, `aux` +1) winds and X (E-Down, `aux` −1) fires. The bag must land on L3 (8 in) from a sensible distance, not only within a 0–2.5 in window with the arm at ≥50°. The carriage must visibly snap up when fired.
3. **Intake:** at most 1.5 s from a floor bag to resting in the cradle. It currently takes about 4.5 s. The conveyor is always on.
4. **Drift:** under 2° heading and under 1 in lateral drift over 1.5 m; stops within about 2 in when released; no idle creep; turning ≥ 250°/s. RoboHive uses an omni model with passive roller bodies (`omniModel: 'rollers'`).
5. **Arm:** must reach its real full travel per the instructions (p258, steps 220–248). The top stop is currently 105.7° and the cradle reaches about 24.5 in. It needs clear margin above the 24 in L4 platform, with the model and physics stops matching.

User-confirmed RoboHive behaviour:
- The conveyor is always on, and bags route to the cradle or the slingshot tray.
- The arm swings the cradle over L4, and the bag's momentum throws it onto the platform.
- The slide carriage is a slingshot for L3: the winch pulls it down against the bands, and releasing fires it up and back.

## Remaining roadmap (`docs/game-modes-plan.md`)
- **Phase C:** procedural AI partner for "Teamwork – AI partner". It should drive through the same DriverInput as a human, use A* paths and per-robot scoring scripts, and have difficulty levels.
- **Phase D:** local 2-player (InputManager already supports 2 players) with split or shared camera.
- **Phase E:** online play. The host's browser runs authoritative MuJoCo; WebRTC carries 60 Hz inputs and 30 Hz snapshots, with PeerJS for room codes. Hosting is outward-facing, so ask the user before publishing anything, and the VEX CAD licence restricts redistribution.
- **Phase F:** Autonomous Coding Skills editor (VEXcode-like API), learn-from-driving AI, tournament mode.
- **More robots:** Catapult bot, Six-bar L4 bot, XG Bot (Lemon Vex Robotics' L4 catapult), then wave 2 (L4 arm + catapult, DR4B).
- **Later ideas:** replays with "Watch replay" on results, touch joystick, accessibility fonts and translations, catapult aim rings, leaderboard (needs a backend).

## Working rules the user cares about
- **Compare against references** (instruction pages, the reveal video at youtube KP0FYPW604E, photos) before calling visual or mechanical work done. Screenshot your render next to the reference.
- **Test what the user reports, in a real match:** `MatchRunner` headless, plus the browser. Don't only rely on isolated unit tests; a held preload or wall contact has fooled numbers before.
- **The user likes parallel sub-agents** for independent pieces. Give each one clear file ownership and a shared contract file first.
- **Ask before downloading anything.** VEX's site sits behind a Cloudflare check, so the user downloads files themselves.
- **Keep everything green:** `npx vitest run` and `npx tsc --noEmit -p .`.
- **Gameplay facts:**
  - Flop's arm scores over the top. Its "top" preset stays at 150° because 160° breaks the 24 in footprint rule (SG2).
  - Flop is about 5.25 in tall stowed so it passes under the rail.
