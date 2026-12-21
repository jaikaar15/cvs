# CVS improvement checklist

This list tracks the changes on the local revamp branch. An unchecked box means work or verification remains. The game manual, scoring rules, match length and saved control bindings stay in force.

## Play screen

- [x] Replace the scrolling setup form with a full-window robot selection screen.
- [x] Make Practice with RoboHive the first visit while keeping the previous setup for returning drivers.
- [x] Give Practice, Teamwork and Skills their own relevant options.
- [x] Remove unplayable robot placeholders from the active roster.
- [x] Show a live CAD model before loading a physics match.
- [x] Support orbit, zoom and a one-click view reset.
- [x] Render selector thumbnails from the simulator models.
- [x] Stop redrawing the hidden arena when the menu is idle.
- [x] Keep the current drill visible and explain why its loader is manual.
- [x] Preserve local two-player, AI, LAN and room-code setup.
- [x] Put controller mappings and connected pads in a dedicated panel.
- [x] Make practice team creation and editing available from any mode.
- [x] Add a quick scoring reference that works without the optional intro movie.
- [x] Keep the main actions reachable on short and narrow displays.
- [x] Bundle type and icons locally for offline play.

## RoboHive and robot inspection

- [x] Review all eight inventory pages and 269 assembly pages.
- [x] Index all 258 numbered steps with PDF page references.
- [x] Keep the extra reference views in sequence.
- [x] Audit wheel pods, axle retention and gears.
- [x] Correct the chassis braces and attachments.
- [x] Audit the slingshot rails, carriage and drive.
- [x] Rebuild the conveyor and paddle details.
- [x] Check the linkage, cradle, crossbars and final pickup assembly.
- [x] Animate the mechanisms in the same coordinate frames as physics.
- [x] Batch repeated parts for interactive assembly playback.
- [x] Add chapter navigation, a step scrubber and previous/next controls.
- [x] Let the camera target newly installed parts.
- [x] Remember the last build page on this device.
- [x] Allow switching between partial and completed models for comparison.
- [x] Keep the XG visual model and both gate modes.
- [x] Improve Flop's procedural electronics and wheel detailing.

## Physics and scoring

- [x] Drive one 96-link conveyor loop with six bars and four flaps per bar.
- [x] Calculate flap contact from shaft angle, lateral overlap and bag position.
- [x] Load the intake shaft and apply the reaction to the chassis.
- [x] Check the lower pickup bend and the upper transition with the arm up and down.
- [x] Test forward, reversed and stopped intake, edge contact and misses.
- [x] Support floor pickups with rotated bags.
- [x] Model the projecting carriage brackets from steps 131–134.
- [x] Let the bands drive the carriage through its five-inch travel.
- [x] Account for spool drag and flex at the backstop.
- [x] Let contact determine the bag’s velocity, spin and folding at release.
- [x] Compare a partial draw with a full draw in the physics tests.
- [x] Correct large steering errors during the STM reverse run.
- [x] Test both lanes, a heading offset, both field sides and multiple frame rates.
- [x] Mirror all three training routes.
- [x] Offer the complete yellow floor pickup in addition to a cradle preload.
- [x] Clear the rear wheel at the floor drill start.
- [x] Report the actual bag height, arm angle, shot readiness and approach distance.
- [x] Use the target bag and exact goal from the referee to recognize a successful drill.
- [x] Keep the match clock and physics advance synchronized during a render stall.
- [x] Stop a manual load request while a robot or bag occupies the zone.

## XG pickup, launch and driving

- [x] Stop the arm at its 190° pickup angle so the pads cannot lift the front wheels on flat tiles.
- [x] Brake the flip before the bag reaches the tray and soften the return to pickup height.
- [x] Keep the tray solid while the grip spring carries the bag.
- [x] Wait for both pads to open before restoring contact with the jaws.
- [x] Track both end flaps through the drop, including a rotated pickup off the centreline.
- [x] Start the return once the basket catches the bag and both pads are clear.
- [x] Keep a bag in one claw out of the other robot’s grip and ready indicators.
- [x] Track possession while the claw carries a bag and clear cached contacts on a Skills reset.
- [x] Bound the launch lever by the end plate and the length of the bag.
- [x] Check acceleration, forward and reverse travel, turn rate and a moving descent.
- [x] Exercise Q pickup through X launch at the edge of the floor goal and check the L3 score.
- [x] Choose the automatic gate from the loaded bag and its eligible goals on both pyramids.
- [x] Hold a manual gate choice for one shot and show the selected level in the HUD.
- [x] Distinguish a supported release from a folded bag still clearing the tray lip.
- [x] Do the deeper claw dip before the long L3 swing.
- [x] Brake during a lined-up precision shot and resume held drive input after release.
- [x] Show range and turn corrections and keep the ring amber while moving.
- [x] Offer mirrored XG practice starts with the robot and goal in view, plus a saved team side.
- [x] Check XG scoring at 30, 60 and 144 FPS and with forward and reverse drive held.
- [x] Share a single contact scan across each robot’s mechanism queries per physics tick.
- [x] Suspend contact solving for queued bags on the driver tables and restore it at placement.

The claw holds the bag with a spring while its pads compress. The three bag segments keep colliding with the tray and field during the flip. When the driver opens the valve, the pads need time to move. Restoring contact while one pad is still inside the fabric can wedge a flap against the basket. The landing check now follows the physical drop. A clean drop allows the return after 0.16 seconds. A bounce or missed catch gets up to 0.35 seconds.

The launch model uses the arm’s angular velocity and the position of the bag along the tray. The end plate sits nine inches from the pivot. The centre of a four-inch bag seated against it can ride at most seven inches from the pivot. The full L3 swing allows another eighth of an inch of clearance, giving a maximum effective radius of 6.875 inches. If the centre is over the sheet when the arm stops, the release uses the angle between the two gate stops. If the bag has folded past the end of the sheet, the release waits for separation and uses the measured angle. Chassis velocity still contributes to the throw. The flight, landing and score all use the ordinary field physics and referee.

## Driving and match review

- [x] Add a fitted tactical overhead view and a Home reset.
- [x] Improve camera clearance, chase motion and view framing.
- [x] Refine field finishes and make goals easier to read.
- [x] Fix bag markings and scoreboard readability.
- [x] Make pause, camera and controls available without memorizing keys.
- [x] Give drivers more visible field space by default.
- [x] Show custom load keys in the HUD.
- [x] Add half-speed practice for learning shot timing.
- [x] Clear stale drill state and score feedback on retry.
- [x] Add match loading feedback and a safe route back after a load error.
- [x] Record a bounded local replay without re-running physics.
- [x] Scrub, pause and slow down completed match footage.
- [x] Review the last seconds of a practice shot.
- [x] Preserve scored results across reloads in a local history.
- [x] Compare previous results for the same robot and mode.
- [x] Export match history for a driver notebook.

## Local desktop build

- [x] Package the detailed Mac preview alongside the existing release.
- [x] Use a separate identifier and local server port for the preview.
- [x] Leave the released app’s Sparkle feed and archive untouched.
- [x] Serve the local fonts and portraits with their proper MIME types.
- [x] Offer a native save dialog for the history export.
- [x] Use the existing perimeter boxes as Metal shadow casters to keep full CAD out of the 16 MiB tracing request.
- [x] Run a full 60-second match on Max graphics with the native Metal tracer.

## Verification

- [x] Run the full physics, referee, controls and match regression suites.
- [x] Verify the manual index has neither missing steps nor missing pages.
- [x] Test the workshop, setup and replay in the actual browser app.
- [x] Drive and score a RoboHive shot from a realistic pickup.
- [x] Verify XG and RoboHive in timed matches.
- [x] Check desktop and narrow layouts visually.
- [x] Type-check and build the detailed and shared editions.
- [x] Generate the lightweight XG stand-in for the shared build using only part bounds and the existing rig.
- [x] Launch all three robot previews and verify the L4 floor drill in both builds.
- [x] Verify the autonomous STM example through the Strategy Lab with a real 12-point result.
- [x] Update the run guide and document any limitations.

## How the scoring model works

The [build sheet](robohive-build-sheet.md) describes the assembly and the two bag paths. The 277-page PDF establishes the structure. The driver notes in the robot specification explain the intended use. The workshop uses 1,165 placements and 16 cord or band spans. Some placements represent pieces of a folded panel or a substitute fitting.

The conveyor motor drives a 36T gear into a 24T shaft gear. The chain makes a roughly 46° climb. Each paddle sweeps the pickup and discharge bends according to shaft phase. MuJoCo resolves bag collisions against the scoop, ramp, cradle, tray, field and other bags. The contact model estimates flexible flap reach and motor load. The chain links move visually as a loop.

With the arm down, a bag rides over the lip and into the cradle. The lift swings the bag forward. A stop and a small final tilt release it. With the arm raised, the bag falls into the slide instead. The winch draws the tray against the bands. Releasing the winch lets the tray accelerate the bag in contact. The live referee evaluates where it settles.

The spring stiffness of 66 N/m, 60 mm preload, 90 g moving mass, friction and backing compliance are tuning estimates. A 127 mm draw stores about 1.04 J above the relaxed stop. This is a simulator calibration. Measurements of an actual build would be needed to establish range, timing and consistency on a competition field.

## Sound, responsiveness and playback

- [x] Buffer short keyboard taps for both drivers through the next input poll.
- [x] Separate XG’s hinged ratchet from RoboHive’s sliding tray stability check.
- [x] Accept an XG shot during loading, claw clearance or rewind and show its pending state.
- [x] Fire once per XG press and let the winch rewind while the button is held.
- [x] Use the correct claw and catapult names in XG’s controller display.
- [x] Give the catapult and sliding tray separate release and stop sounds.
- [x] Drive wheel, lift and winch audio from measured joint travel per simulated second.
- [x] Fade motors when updates stall and stop active sounds when leaving play.
- [x] Replace the burst of crowd noise with a short score chime and hand-shaped field cues.
- [x] Filter repeated contacts, warnings and overlapping loads before playing feedback.
- [x] Share mute across the speaker button, settings and M. Keep held controls active while changing volume.
- [x] Add independent robot and field levels, a master level and two sound previews.
- [x] Reuse up to two detached robot rigs at matching detail on retry.
- [x] Reduce shadow preparation work and reuse native lighting buffers.
- [x] Skip redundant controller display and hidden panel updates.
- [x] Interpolate replay poses and rotate along the shortest arc between samples.
- [x] Hold discontinuous bag placements until the new pose and preserve the judged score on seek.
- [x] Smooth follow cameras and restore the live target on replay exit.
- [x] Keep the recent 12 seconds of practice footage and retain full timed matches.
- [x] Prevent overlapping pause countdowns and block loads during resume.

## Running the checks

`npm test` runs the regression suite with bounded concurrency, followed by isolated real-time checks. `npm run build` and `npm run build:shared` type-check both editions. The shared build uses dimension proxies for licensed meshes. The detailed build uses the local IQ models.

For a full-minute scoring check, run `npm run test:teamwork`. The fixture sets the robots and preloads in shooting lanes before the countdown. Then XG uses its L3 gate and RoboHive drives up to the L4 post, swings the lift and lowers it. The test runs until the referee finishes judging and checks both bags and the 28-point total. This exercises the mechanisms from known positions. Standard match starts are unchanged.

With the app running locally, set `CVS_URL` and `CHROMIUM_PATH` and run `npm run test:workshop` and `node scripts/browser-l3.mjs`. They drive the drills with keyboard input and read the simulated result. The first also checks the Workshop, replay, pause, Skills, history and CSV. For development, `node scripts/robot-previews.mjs` regenerates the three selector portraits from a running Vite development server.

Run `npm run test:sound` with the same browser environment to check the Web Audio output. The test meters the output before it reaches the speakers, sends a complete XG press between two frames, and checks for one physical shot and one launch sound. It also checks that mute, pause, replay and returning to the menu silence the robot.

## Verification results

| Check | Result |
| --- | --- |
| Regression suite | All 385 checks in 39 files passed, followed by the three isolated performance checks. After the release adjustments, all 42 existing XG checks and two new floor-goal pickup checks passed in focused runs. |
| XG drive | Lowering the claw had cut straight-line speed to 0.53 m/s. On level tiles it now averages 1.13 m/s in the first second after reaching pickup height. Manual lowering took 0.48 seconds and the preset took 0.58 seconds with a loaded basket. |
| XG drop | Verified the rendered pickup in Chrome. In MuJoCo, straight and rotated pickups beside the raised floor trim each scored 12 on red L3. |
| XG L3 | In Chrome a single tap scored 12 on red and 12 on blue in separate practice runs. Simulated matches also scored 12 with precision forward and reverse held. The shot still inherits speed, so brake before firing from a sprint. |
| XG controls | A quick press between two frames produced one release and one sound. Tests covered a folded claw, early fire during loading, holding the trigger, a tap during rewind and L4 shots at both posts. |
| Sound | The browser output meter detected motor and launch audio, silence on pause and mute, and clean replay exit and retry. |
| Retry timing | On this Mac in Chrome, Retry to a new countdown took 401 ms for RoboHive on Nice and 221 ms for XG on Low. Model reconstruction alone took 5–10 ms for a cached RoboHive. |
| Isolated simulation throughput | All three checks passed. RoboHive with field and 20 bags ran at 3.1× real time on the development Mac. Rendering is separate. |
| Physical scoring | Manual and automatic rear launches held L3. Both floor-start and preloaded yellow bags settled on L4. |
| Timed local teamwork | XG scored 12 and RoboHive scored 16 from the test starts. The referee awarded 28 after the full minute. |
| Native app | Verified the local signature and a complete 60-second match on Max. The final run used hardware lighting, recorded 527 Metal visibility updates and completed without fallback animation callbacks. |
| Browser | Checked practice, step navigation, replay, two local players, team setup, Skills, autonomous scoring, saved plans and history export. |
| Lightweight edition | Checked the complete roster, workshop and L4 drill without bundling the full CAD or intro movie. |

The browser tests used keyboard input. Physical USB controllers, a second machine on the LAN and an internet relay were outside this verification run. The simulator has no measurement data from a physical RoboHive.
