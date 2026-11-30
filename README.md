# CVS — Crappy Vex Simulator

A VEX IQ **Level Up** (2026-27) simulator in the browser: MuJoCo physics (official `@mujoco/mujoco` WebAssembly build) and three.js rendering.

## Run
```bash
export PATH="$HOME/.local/node/bin:$PATH"
npm install
npm run dev        # http://127.0.0.1:5180
npm test           # vitest: referee, rules, match, field, input
```

## What works now
- Field built from Game Manual v2.1 Appendix A, styled after the official reveal video: pyramids (L1/L2/L3), two 24 in L4 goals, barriers, floor goals, load zones, 20 field bags in their start spots.
- Bean bags: 3 rigid fabric segments joined by springy hinges (floppy, stackable, stable). Soft-body `flexcomp` bags were tried first and were too slow and unstable (see `src/physics/bag.ts`, `scripts/stab.mjs`).
- Live referee: reads MuJoCo contacts and applies the manual's scoring rules (SC3-SC5: colour rules, stacks, highest level only, yellow-only L4). Score and match clock in the HUD.
- Drive Flop or RoboHive with keyboard or gamepad; CVS.app also has experimental VEX IQ USB input and calibration.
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

Open **Strategy & autonomous** from the main menu to plan waypoints, run the generated commands in the simulator, and compare intended and actual movement. The lab also includes step debugging, physical pickup and scoring examples, and seeded repeat trials. See the [workspace guide](docs/autonomous/README.md).

## RoboHive practice and controls

Select **Practice → RoboHive**, then **STM → L3** or **Yellow bag → L4** for a repeatable starting position. **Retry** restores the field and bag.

- Hold **Shift** while driving with the keyboard for gentle pickups. Analog sticks retain their normal range.
- **3** raises the arm and winds the slingshot for L3. Pick up a load, release drive, and tap **C** at the load zone for STM. Releasing C does not cancel; driving, another C press, or an arm command cancels it.
- For L4, approach the post, stop, press **4** to lift, then **0** to lower and release any bag still touching the cradle.
- Expand **Controller & robot** at the bottom right to see live sticks/buttons, input source, arm travel, possession, intake and slingshot state. This is a read-only display of existing controls; USB still uses the existing connection and calibration flow.

### LAN teamwork with two local copies

Use the same CVS version on both computers and connect them to the same Wi-Fi or Ethernet network. Each player starts their own copy with `Start CVS.command` on Mac or `npm run dev` and opens the local website. Both copies need the installed dependencies and the detailed models in `public/models/parts`.

1. Both players select **Teamwork – Online** and leave **Local network** checked.
2. The host chooses the robots and clicks **Host**.
3. The guest clicks **Join**, then clicks the host computer’s name. The match connects automatically.

Allow local network access for CVS if prompted. Discovery uses IPv4 multicast on UDP 41867 and a temporary TCP port for pairing. Both browsers load graphics from their own computers. Guest Wi-Fi with device isolation can prevent discovery and gameplay.

### Native Mac app and Max graphics

On this Apple Silicon Mac, run `native/build.sh` to build `CVS.app` in the project folder. The build uses the installed Node 24 runtime, project dependencies and Xcode Command Line Tools. The bundle includes its own runtime, simulator and local part models. Keep the build for personal use under the parts licence.

Open the app and select **Settings → General → Graphics → Max**. On hardware with Apple GPU family 9 or newer and Metal ray tracing, the app traces visibility from the field floor to four points across the overhead light. It uses field geometry and simplified moving robot and bag silhouettes. A world-space texture carries the result to the existing material shader. The rest of the scene uses the Ultra renderer. The app compiles the Metal kernel locally when it starts.

The app serves the simulator on loopback port 5186, uses WebKit for the existing game interface and runs LAN discovery on demand. WebKit has its own settings and device API support. To exercise the native build with temporary settings, run `CVS.app/Contents/MacOS/CVS --verify-match`.

Max also captures a field-centre reflection probe of the arena and overhead lights, adds warm and cool edge lighting, sharpens steel and clear-coat glints, and brings out the weave on bean bags. Short Metal rays measure contact shading around objects on the floor.

The sound mix is available at every graphics setting. Wheel, arm and winch voices follow joint motion. Loads, pickups, the slingshot, scoring and field signals have distinct sounds with short stereo hall reflections. The Sound setting and M mute the whole mix.

### App updates

CVS.app includes **CVS → Check for Updates…** and automatic update checks. Updates use signed Sparkle patches when available. The private source is at [jaikaar15/cvs](https://github.com/jaikaar15/cvs); downloads are at [jaikaar15/cvs-downloads](https://github.com/jaikaar15/cvs-downloads/releases/latest). See [publishing and source setup](docs/updates.md).

For a small first download, share [CVS Installer](https://github.com/jaikaar15/cvs-downloads/releases/latest/download/CVS-Installer.zip). It fetches the ready-to-play app during setup, with no GitHub login or developer tools.
