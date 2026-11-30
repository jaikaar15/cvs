# CVS game modes plan

Rules follow the VIQRC Level Up Game Manual v2.1 (rule numbers in brackets).

## Modes

| Mode | Robots | Match loads | Notes |
|---|---|---|---|
| **Teamwork – Solo** | 1 (you, Team 1) | All 16: 8 red via red Load Zone, 8 blue via blue Load Zone, auto-loaded | Partner absent, so the partner's yellow preload starts in the blue Load Zone [SG5] |
| **Teamwork – AI partner** | 2 (you + AI as Team 2) | 16, both zones auto-loaded | Shared alliance score [glossary] |
| **Teamwork – Local 2P** | 2 | 16 | Two gamepads (or keyboard halves) on one computer; shared or split-screen view |
| **Teamwork – Online** | 2 | 16 | You host and a friend joins over the internet |
| **Driving Skills** | 1 | 8: 4 red + 4 blue, all through the red Load Zone; the blue zone is unused [RSC3] | Robot starts on the wall shared with the red pyramid; Skills bag layout (Figure RSC3-1) |
| Autonomous Coding Skills (later) | 1 | as Driving Skills | VEXcode-style code editor; hand-reset to the start position, and a possessed bag is removed [RSC5] |

All matches are 1:00 with no autonomous period in Teamwork. There's a 3 s countdown, and inputs are cut at 0:00. Scores are judged once everything comes to rest [SC1, GG12].

## Shared foundation (Phase A)
1. **Match setup config**: mode, robots and their starts, preloads, load queues per zone, loader setting. Team 1 starts on the wall shared with the **blue** pyramid, Team 2 on the wall shared with the **red** pyramid [SG1]. Skills starts by the red pyramid [RSC3].
2. **Match loads as real bags**:
   - MuJoCo can't add bodies mid-match, so all 38 bags exist from the start.
   - Match loads wait on a table beside the field at each driver station (visible, like the reveal).
   - The auto-loader moves them into place.
3. **Auto-loader (every mode)**: the loader places the next bag flat and stationary, fully inside the zone and touching the floor [SG7.b, SG7.g]. It loads a zone only when:
   - no bag is touching that Load Zone [SG7.c]
   - no robot is inside it (so a bag never lands on a robot)

   Loader settings:
   - **Realistic** (default): about 1.2 s after the zone clears, like a human loader.
   - **Instant**.
   - **Manual**: press the Load button.

   The order is configurable. Skills defaults to alternating red and blue. A bag that leaves the field is never re-introduced [SG4].
4. **Preloads**: each robot starts with its yellow preload in its intake [SG5].
5. **Rule monitor (warnings, not DQs, in v1)**:
   - possession or plowing of more than 1 bag [SG6]
   - footprint over 11 x 24 in [SG2]
   - bags out of the field [SG4]
   - scoring after 0:00 [GG12]
   - driver-swap window between 0:35 and 0:25 [GG11]: a banner, plus a swap button that hands the robot to player 2 in local hot-seat play
6. **Results screen**: final score with per-level breakdown, a bag-by-bag view, rule warnings, and replay entry. For Skills it also records:
   - opt-in Stop Time [RSC8]
   - a local skills record: 3 attempts per type [T15], ranked by best Auto + best Driving [T17]
7. **Menus**: mode picker, robot picker (robots appear as each is built), controller setup, loader setting.

Depends on: Flop being drivable (robot physics agent).

## Phase B – Solo Teamwork + Driving Skills
- Solo Teamwork on top of Phase A.
- Skills field layout from Figure RSC3-1: read the figure like the field agent did for Appendix A. The skills bag positions differ from Teamwork.
- Skills run flow: opt in to Stop Time, an early "Done" button, attempt counter and leaderboard.

## Phase C – Teamwork with a Flop AI partner
- In **Teamwork – AI partner**, you choose your robot and drive from the red station. The blue station always uses a Flop controlled by the bot. Both robots contribute to the alliance score.
- The bot uses ordinary driver inputs. It plans routes on a 1-inch A* grid, gives the player room, skips occupied or inaccessible bags, backs out when stuck, and can request blue-zone loads in manual mode.
- Flop targets the floor goals and nearby L1 tiers. Rookie, Regular and World-class vary drive speed, route refresh rate and how many bags the bot considers.
- Run `npm run train:partner` to evaluate steering and approach parameters in MuJoCo. Training rewards final score and early scores, and penalizes blue-robot rule warnings. The command writes the best policy to `src/ai/flopPolicy.json` and reports a separate validation match. The planner and arm sequence are scripted. Training runs offline in the simulator.
- Learning from recorded human driving remains a later feature.

## Phase D – Local 2-player
- The input manager already supports 2 players (keyboard halves, multiple gamepads, with gamepads taking priority).
- Camera options:
  - shared field view that frames both robots
  - split screen with a chase camera each
  - driver-station view for both
- A controller assignment screen.

## Phase E – Online with a friend
- Start the existing CVS site, choose **Teamwork → Online → Host**, then enter the room code under **Join** in a second tab. The invite link opens the join form with the code filled in.
- The host chooses both robots and the loader mode. Both players use their own Player 1 bindings. The host drives red, the guest drives blue, and each player requests loads for their own zone.
- The host runs MuJoCo and sends the clock, referee state, and rendered poses over WebRTC. The guest sends inputs and renders host snapshots without a local physics simulation.
- The Vite server handles same-origin room signaling in development and preview. This build uses direct local connections. Cross-network play needs a remotely reachable signaling endpoint and ICE infrastructure such as STUN and TURN. Publishing also requires reviewing the VEX CAD redistribution terms.

## Phase F – later
- Autonomous Coding Skills with a code editor and a VEXcode-like API (drive_for, turn_for, arm.spin_to_position, intake.spin, wait). Hand resets per RSC5.
- Learn-from-your-driving AI.
- Tournament mode: qualification averages with lowest scores dropped [T9–T11], then finals [T12–T14].

## Order and parallel work
A (needs drivable Flop) → B, then C, D and E in parallel. Each has its own files:
- `src/modes/*`
- `src/ai/*`
- `src/net/*`
- `src/ui/menus/*`

## Verification
- Unit tests:
  - auto-loader rules: one bag per zone, waits for a clear zone, exact counts, Skills alternating order, no re-introduction of out-of-field bags
  - match flow
  - start positions
  - Skills record ranking
- Headless AI test: a solo AI Flop scores at least a target score in 60 s, never breaks the 1-bag rule, and doesn't get stuck for more than 5 s.
- Browser checks for each mode:
  - play a full match
  - check the auto-loader visually
  - 2 gamepads for local
  - two tabs on localhost for online
- Screenshots at each phase.

## Ideas borrowed from vr.lemonvex.com (Lemon Vex Robotics' Level Up simulator)
Looked at 2026-11-26. Ideas only — CVS keeps its own look, robots and real-motor physics.

**Next (small, high value)**
1. **Practice mode**: unlimited match loads, no clock, not ranked.
2. **Arm presets**: one-button arm heights for L1 / L2 / L3 / L4 (and stow) on top of manual arm control. Real teams program these.
3. **Pause (Esc)** with a 3-2-1 resume countdown, and an **endgame cue** at 15 s left. Basic sound effects, with M to mute.
4. **In-match controls card** (H to toggle) and a small stats panel: bag held yes/no, FPS, loads left, active input.
5. **Driving feel settings**: a stick response curve (Normal / Precise), a top-speed cap (100 / 75 / 50 %), and optional mouse turning.
6. **Robot FPV camera** and a camera-angle slider, alongside overview, chase and driver station.
7. **Graphics presets** (Low / Fast / Nice / Ultra). Flop alone is about 1M triangles, so a Low preset helps slower laptops.
8. **Rebindable keys and controller mapping**: "click a row, press the button", plus a VEX IQ controller Connect/Diagnostics panel. This completes our experimental USB-C controller work.

**Later**
- **Watch replay** straight from the results card (fits the planned replay system).
- **Touch joystick** for tablets and phones.
- **Accessibility**: easier-to-read fonts (OpenDyslexic, Lexend, Atkinson) and translations.
- **Catapult aim rings** that show where each throw lands, for our catapult robots.
- **Leaderboard and accounts**: these need a hosted backend, so they wait until the hosting decision in Phase E.
