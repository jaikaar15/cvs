# CVS — Crappy Vex Simulator

A VEX IQ **Level Up** (2026-27) simulator in the browser: MuJoCo physics (official `@mujoco/mujoco` WebAssembly build) and three.js rendering.

The [improvement checklist](docs/revamp.md) tracks this local revision. Open **Workshop** to inspect the RoboHive assembly or choose **Play → Practice** to drive it. The [build sheet](docs/robohive-build-sheet.md) covers the mechanisms and reconstruction limits.

## Run

Use Node 24 and a WebGL 2 browser. The detailed edition loads the part meshes under `public/models/parts`. The introductory video is optional in the browser.

```bash
export PATH="$HOME/.local/node/bin:$PATH"
npm ci
npm run dev        # http://127.0.0.1:5180
npm test           # vitest: referee, rules, match, field, input
```

## What works now
- Field built from Game Manual v2.1 Appendix A, styled after the official reveal video: pyramids (L1/L2/L3), two 24 in L4 goals, barriers, floor goals, load zones, 20 field bags in their start spots.
- Bean bags: 3 rigid fabric segments joined by springy hinges (floppy, stackable, stable). Soft-body `flexcomp` bags were tried first and were too slow and unstable (see `src/physics/bag.ts`, `scripts/stab.mjs`).
- Live referee: reads MuJoCo contacts and applies the manual's scoring rules (SC3-SC5: colour rules, stacks, highest level only, yellow-only L4). Score and match clock in the HUD.
- Drive RoboHive, Flop or XG Bot with keyboard or gamepad; CVS.app also has experimental VEX IQ USB input and calibration.
- Solo, Flop AI teamwork, LAN teamwork, driving skills, and unlimited practice.

## VEX part models
Robots are built from VEX's official IQ STEP CAD. Put `VEX-IQ-All-Parts-*.zip` in `cad/` (git-ignored), unzip it to
`cad/vex-iq-step/`, then convert the parts you need:
```bash
node scripts/step-to-glb.mjs "^60 Tooth Gear \\(" "^1x6 Beam"          # -> public/models/parts/<part-number>.glb
node scripts/step-to-glb.mjs --quality draft "Beam"                  # draft = about half the triangles
```
The all-parts zip has structure, gears, chain and wheels but no electronics. Those come from VEX's "All Control"
STEP bundle, copied to `cad/vex-iq-control/` (Brain 228-2540, Smart Motor 228-2560, battery, bumper, touch, distance,
colour and gyro sensors; "Smart Sensors" is a subset of it). They are 1st-gen IQ electronics: the Smart Motor and
bumper match current robots, but the 2nd-gen Brain/battery shapes differ and the AI Vision sensor isn't included.
Structural STEP files carry no colour (set per part when a robot is assembled); the electronics come with VEX's colours.

## Layout
- `src/types.ts` — shared conventions: metres, Z up, origin at field centre, +X along the 8 ft side.
- `src/physics/` — MuJoCo world (`sim.ts`) and bag model (`bag.ts`).
- `src/game/` — field geometry (`field.ts`), referee, rules, match timer, live contact bridge (`live.ts`).
- `src/render/` — bag rendering. `src/input/` — controllers.
- `scripts/stab.mjs` — bag pile stability/speed test (`node scripts/stab.mjs`).

## Strategy Board and Autonomous Lab

Open **Strategy Lab** from the main menu to plan waypoints, run the generated commands in the simulator, and compare intended and actual movement. The lab also includes step debugging, physical pickup and scoring examples, and seeded repeat trials. See the [workspace guide](docs/autonomous/README.md).

## RoboHive practice and controls

Pick **RoboHive** and **Practice**, then choose a drill and a field side. Each drill sets up the field once. The conveyor, linkage and slingshot still have to move the bag, and the live referee counts the score. **Retry** restores the starting position.

| Drill | Drive and score with the default keys |
| --- | --- |
| Manual catapult → L3 | Let the arm rise and the tray wind. Hold **Shift + W** until the stop prompt, then release. The conveyor drops the bag into the tray. Aim the **rear** at the pyramid, wait for **Ready**, then tap **X**. A settled matching bag on L3 scores 12. |
| STM → L3 | Pick up with **Shift + W** into the load zone and stop. Tap **C** once. The controller backs up, steers, fires and brakes before the bar. Steering, driving, commanding the arm or tapping **C** again cancels the maneuver. |
| Yellow bag → L4 | Choose **Floor** for the full pickup or **Preload** for just the lift. With the arm down, approach the post with **Shift + W**. Stop at the base with the yellow bag in the cradle. Press **4**, wait for the swing to finish, then **0** to lower the arm clear. A settled yellow bag on L4 scores 16. |

In free drive and matches, deliver the yellow preload before taking another bag. Use **3** *before pickup* to raise the cradle out of the way and wind the slingshot for L3. Use **0** before a cradle pickup. **WASD** drives, **E** reverses the running conveyor, **R/F** move the arm and **Z/X** wind and release the tray. The two L3 drills prepare the arm and winch for you. A premature tap on a loaded tray queues one shot until the bag settles.

Expand **Controller & robot** to see the input, arm travel, possession and launcher state. **H** shows controls, **Tab** cycles cameras and **Home** restores the overview. The **0.5×** practice switch slows the entire simulation. Practice **Replay** freezes play and shows up to twelve seconds of recorded motion. In a drill, the line follows the middle segment of the selected bag.

## Workshop and results

- In **Workshop**, pick a chapter or enter a step from 1 to 258. Use the arrow buttons for the extra detail pages. Drag to orbit, scroll to zoom and use **Focus parts** to inspect a connection. **Show complete** lets you check how a subassembly fits.
- Local driving results offer **Watch replay** until you leave the match. Change the camera, scrub or play at quarter, half, normal or double speed. Replay poses stay in memory.
- **History** stores up to 100 completed Teamwork and Skills results on this device. Filter by mode and choose **Export CSV** to save the selected results. Event attempts use their own record.
- **My team** keeps a practice roster and a starting drill. **Controls** shows the active bindings and detected gamepads.

### LAN teamwork with two local copies

Use the same CVS version on both computers and connect them to the same Wi-Fi or Ethernet network. Each player starts their own copy with `Start CVS.command` on Mac or `npm run dev` and opens the local website. Both copies need the installed dependencies and the detailed models in `public/models/parts`.

1. Both players select **Teamwork → Online** and leave **Local network** checked.
2. The host chooses the robots and clicks **Host**.
3. The guest clicks **Join**, then clicks the host computer’s name. The match connects automatically.

Allow local network access for CVS if prompted. Discovery uses IPv4 multicast on UDP 41867 and a temporary TCP port for pairing. Both browsers load graphics from their own computers. Guest Wi-Fi with device isolation can prevent discovery and gameplay.

### Native Mac app and Max graphics

On this Apple Silicon Mac, run `native/build.sh` to build `CVS.app` in the project folder. The build uses the installed Node 24 runtime, project dependencies and Xcode Command Line Tools. The bundle includes its own runtime, simulator and local part models. Keep the build for personal use under the parts licence.

Open the app and select **Settings → General → Graphics → Max**. On hardware with Apple GPU family 9 or newer and Metal ray tracing, the app traces visibility from the field floor to four points across the overhead light. It uses field geometry and simplified moving robot and bag silhouettes. A world-space texture carries the result to the existing material shader. The rest of the scene uses the Ultra renderer. The app compiles the Metal kernel locally when it starts.

The app serves the simulator on loopback port 5186, uses WebKit for the existing game interface and runs LAN discovery on demand. WebKit has its own settings and device API support. To exercise the native build with temporary settings, run `CVS.app/Contents/MacOS/CVS --verify-match`.

Max also captures a field-centre reflection probe of the arena and overhead lights, adds warm and cool edge lighting, sharpens steel and clear-coat glints, and brings out the weave on bean bags. Short Metal rays measure contact shading around objects on the floor.

### Catapult controls and sound

With XG, hold **F** to lower the claw. Drive the open pads around a floor bag and tap **Q**. The claw closes, flips the bag into the basket, then returns to pickup height. Both pads open before releasing the bag. On flat tiles the front wheels stay planted with the claw down. Lift it with **R** to clear a raised barrier.

Tap **X** once to shoot. A tap during loading waits for the bag. A folded claw automatically swings clear, and a tap during rewind waits for the winch. Holding the button fires once and lets the motor rewind. These are the default keyboard bindings.

Try **Practice → XG Bot → XG catapult → L3**. Pick red or blue, wait for **GO** and tap **X**. Both starts have a yellow bag and a clear shot. The camera opens on the shooting lane if you use Field overview. **Home** returns to the whole field.

For L3 in a match, aim the rear of XG at the pyramid with the chassis centre about 34.5 inches from the middle of L3. Slow down, stop and look for the green ring. At pickup speed a tap briefly brakes the wheels through the swing. At full speed, stop first to avoid coasting past the mark.

Yellow can score on either pyramid. Aim red or blue bags at the matching pyramid. XG selects the gate from the loaded bag and your aim. **B** toggles the gate for one shot. **3** explicitly selects L3 and lowers the claw. **4** selects the short L4 lob and folds the claw.

Open **Settings → General → Sound** to adjust overall, robot and field levels. **Test launch** previews the robot mix and **Test score** previews the field mix. The menu speaker and **M** during play share one saved mute setting. Motors follow joint travel, and the two launchers have distinct release sounds. Instant replay stays quiet when you scrub or play back a shot.

### Local preview build

To keep a private test build alongside the installed release, run the following on the development Mac. The restore command uses a local copy of CVS with the licensed media.

```sh
./native/restore-media.sh "$HOME/Applications/CVS.app"
CVS_LOCAL_PREVIEW=1 ./native/build.sh "$PWD/../CVS Revamp.app"
```

The preview uses the identifier `local.cvs.simulator.preview`, listens on loopback port 5196 and has no update feed. It is ad hoc signed for local use. The regular release configuration is separate.

### App updates

CVS.app includes **CVS → Check for Updates…** and automatic update checks. Updates use signed Sparkle patches when available. The private source is at [jaikaar15/cvs](https://github.com/jaikaar15/cvs); downloads are at [jaikaar15/cvs-downloads](https://github.com/jaikaar15/cvs-downloads/releases/latest). See [publishing and source setup](docs/updates.md).

For a small first download, share [CVS Installer](https://github.com/jaikaar15/cvs-downloads/releases/latest/download/CVS-Installer.zip). It fetches the ready-to-play app during setup, with no GitHub login or developer tools.
