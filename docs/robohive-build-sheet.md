# RoboHive build sheet

This reconstruction follows the 277-page RoboHive assembly guide credited to Quasar-3722U. Pages 1–8 give the inventory. Pages 9–277 cover steps 1–258, including eleven extra views and photo checks.

The [workshop index](../src/robots/robohiveGuide.ts) maps each view to its printed step, PDF page and assembly. In the workshop, moving the step control reveals the parts attached up to that point. Subassemblies generally appear at their installed positions. The chain sits alongside the frame for step 180 and moves between the rails for step 181.

## Scoring paths

The assembly drawings establish what connects to what. The two scoring sequences come from the driver notes in [the robot specification](../src/robots/robohiveSpec.ts) and are exercised in the MuJoCo tests.

- **Front delivery to L4.** Keep the lift down while driving into a bag. Four flaps on each paddle sweep it up the clear ramp into the cradle. Raise the arm to carry the cradle up and forward. At the stop, cradle tilt and the bag’s momentum send the bag toward the platform. The floor starts 9.25 inches above the field and passes through a 25.5-inch high point.
- **Rear launch to L3.** Face the rear of the robot toward the pyramid. Raise the arm at least 50° to clear the discharge path. Wind the carriage down against the four bands. With the cradle out of the way, the conveyor feeds the bent tray. Release the winch to launch up and back along the slide. Keep the arm raised during release.

## Assembly map

| Steps | PDF pages | Check |
| --- | --- | --- |
| 1–31 and 32–62 | 9–70 | Mirror the two drive rails. Seat each wheel shaft through its 24T gear. Add the outer red rail last. |
| 63–65 | 71–73 | Two thin front crossbars and one wide rear beam tie the rails together. |
| 66–91 | 74–99 | A paired 36T gearbox drives a two-gear 48T spool between red rails. The spool photo on page 89 shows the cord. |
| 92–107 | 100–118 | Only the first corner has a stack of three rollers. The second has the longer rear plate. Page 118 shows the small band running over the tower brace. |
| 108–117 | 119–128 | Build a pair of inclined red rails. The white tracks face inward. |
| 118–135 | 129–147 | Stack eight slide trucks between two decks. Check the clear tray and its three fingers against pages 144 and 147. |
| 136–145 | 148–159 | Close the slide, brace it to the chassis, attach the winch line and route four return bands. |
| 146–169 | 160–185 | Extend the front frame. Mount the clear ramp between blue forks with the orange scoop low and the purple pivots high. |
| 170–190 | 186–207 | Install one sprocket per shaft, one 96-link loop and six paddle bars. The motor sits inside the high end. |
| 191–206 | 208–223 | Brace the slide with red diagonals. Fit the crossbar, ribbed guides, deck, white latch strip and thick band. |
| 207–211 | 224–228 | The Brain faces rearward, with the Touch LED on the end of the red mounting beam. |
| 212–219 | 229–236 | Overlap 2×10 and 2×18 beams at each front tower. Attach the feet and long braces. |
| 220–229 | 237–246 | Place the two 1×8 cranks on the same shaft. The first pivots sit one hole in from the beam ends. |
| 230–239 | 247–258 | Mount the hangers, blue bends, white crossbar and folded clear cradle. Page 258 shows the diagonal assist bands. |
| 240–248 | 259–267 | One crossbar spans the towers. Two travel with the linkage. Mesh the 12T pinion below one 60T gear. |
| 249–258 | 268–277 | Orange 30° beams sit between the gray lower bar and the red 1×16. Stand the blue T-beams with the stems up. |

## Transmission checks

| Assembly | Motors | Tooth counts | Motion shown |
| --- | ---: | --- | --- |
| Drive | 2 | Rear 24, 36, 24, motor 48, front 24 on each rail | Wheels turn together at twice the shaft speed. Adjacent gears turn in opposite directions. |
| Winch | 2 | Two 36T drives, two 36T idlers, two 48T spool flanges | A full motor turn drives three quarters of a spool turn. |
| Conveyor | 1 | Motor 36, upper shaft 24, two 16T sprockets | One motor turn gives 1.5 sprocket turns. The ramp-facing strand moves up on intake. |
| Lift | 1 | Motor 12, two 60T gears on a common shaft | Five pinion turns give one crank revolution. |

Paddle bars use every sixteenth link. The flaps are 0.74 inches wide at offsets of −2, −1, 1 and 2 inches from the centerline. The sprocket spacing is about 10 inches, with a 0.637-inch pitch radius and a nominal quarter-inch pitch. The rendered link spacing distributes the small rounding difference across the loop.

## Geometry and limits

- Dimensions in the generator use inches. Positive X points toward the front guard, positive Y to the driver's left and positive Z up. The origin lies on the field beneath the center of the drivetrain. The wheels span a 5.5-inch wheelbase and an 8-inch track.
- The guide gives close-ups and photos. The global positions, slide angle, band paths, plate folds, guard angle and stop positions are estimates. The visual fits within a 20 × 11 × 15 inch starting volume. The collision model uses simpler surfaces and a curved scoop. The front guard is fixed in the visual and has no bag collider.
- Most parts use the bundled VEX IQ meshes. [Shared procedural hardware](../src/robots/iqHardware.ts) supplies the omni wheels, Brain, folded panels, hole strips, small links, spacers and fork tips. Some small fasteners and brackets use the closest available part. The truck stack, tower braces and middle standoffs use scaled meshes to meet the estimated mounting planes. The generated placements count includes panel segments and repeated fittings and differs from the inventory total.
- The rendered crank reaches 3 inches from hole 1 to hole 7 and the blue link spans 9 inches from hole 1 to hole 19, counting from zero. The dynamics model retains its calibrated 3.5- and 8.5-inch effective lengths. Both place the cradle on the same 12-inch path. The model tests check that the moving pivots coincide throughout the sweep.
- A positive carriage coordinate winds the slide down, with 5 inches of travel. The model follows the simulated joint in metres. The return bands and winch line stretch between visual attachment points. The simulation uses spring and winch forces.

## Regeneration and checks

Edit [the generator](../scripts/robohive-model/genrobohive.mjs) and rerun the following from the repository root. The generated [placement file](../src/robots/robohiveParts.ts) is checked in so building the simulator does not require the source PDF.

```sh
bash scripts/robohive-model/build.sh
npx vitest run tests/robohive-assembly.test.ts tests/robohive.test.ts
```

The assembly tests verify the guide, inventory, pitch circles, loop spacing, gear directions, step controls, starting size and cradle positions. The physics tests exercise the drive, bag routing, lift, winch and scoring.

## Printed inventory

Counts are as printed on the pages. Identifications are best guesses using VEX IQ (2nd gen) names.

### Page 1

| Count | Part (best ID) |
|---|---|
| 6 | thin washer / thin shaft spacer (orange) |
| 20 | thick shaft spacer |
| 8 | flanged shaft bushing (unsure) |
| 4 | 1x1 block with round hole (unsure) |
| 75 | short capped pin (0x1 / capped connector pin, unsure) |
| 311 | 1x1 Connector Pin |
| 27 | pin with thick round head (capped pin, unsure) |
| 27 | Shaft Collar (black hex) |
| 5 | large flanged spacer / pulley (unsure) |
| 4 | 1x2 shaft-to-pin adapter block (unsure) |
| 71 | 1x2 Connector Pin |
| 41 | longer connector pin, 1x3 (unsure) |
| 32 | windowed standoff pin (unsure) |
| 1 | 12 Tooth Gear |
| 1 | small rubber pad on 2 pins (unsure) |
| 3 | U-clip / shaft-pin adapter (unsure) |
| 3 | 1x3 shaft-lock block (gray, holds white capped pins on the winch gearbox, unsure) |
| 5 | long pin with off-centre flange (unsure) |
| 16 | long capped windowed pin (unsure) |
| 96 | Chain / Tank Tread link (one conveyor loop) |
| 6 | 1x3 double-thick connector (unsure) |
| 2 | pin post with round head (unsure) |
| 7 | short capped shaft (about 2 long) |
| 8 | Linear Slide Truck (white U-channel) |
| 7 | 2x2 plate / connector (unsure) |
| 2 | 2x2 plate with square shaft hole (unsure) |
| 24 | tall paddle / intake flap on a 2-pin base (exact part unsure) |
| 1 | 1x2 offset 90° connector |
| 5 | Capped Shaft 3 |
| 1 | 1x2 90° connector |
| 4 | round blue hub (rubber-band pulley, unsure) |
| 12 | 1x2 Corner Connector (3-hole face + 2 pins) |
| 2 | triangular 2-hole plate with forked slot (band anchor, unsure) |
| 7 | 24 Tooth Gear |
| 11 | long standoff (black, unsure) |
| 2 | 1x3 offset 90° connector |
| 6 | 3-way corner connector with pins (unsure) |
| 2 | offset connector |
| 1 | shaft about 4 long with stop (capped shaft, unsure) |

### Page 2

| Count | Part (best ID) |
|---|---|
| 3 | 2x3 plate |
| 8 | 2-wide corner connector (5-hole face) |
| 1 | **Touch LED** |
| 2 | 3-face corner connector |
| 8 | 1x4 beam |
| 3 | corner cube with 4 pins |
| 1 | L 1x3 corner beam |
| 2 | 90° offset 1x3 |
| 1 | Shaft 4 |
| 2 | **Sprocket, about 16T** (conveyor) |
| 5 | offset link 1x3 |
| 2 | short ribbed angled scoop plate (blue guide plates) |
| 8 | corner connector with 2 pins |
| 8 | 2x2 corner connector with pins (black/orange "cubes") |
| 3 | Capped Shaft 4 |
| 2 | 2x3 corner plate with pins |
| 5 | offset link |
| 7 | **36 Tooth Gear** |
| 2 | offset link 1x2 |

### Page 3

| Count | Part (best ID) |
|---|---|
| 5 | 2x4 beam |
| 2 | 3x4/4x4 plate |
| 8 | long windowed standoff |
| 4 | long ribbed scoop / ramp plate (orange lip) |
| 10 | 2x3 Corner Connector (white) |
| 2 | **T-beam** (blue) |
| 4 | 1x5 beam |
| 6 | 2x5 beam |
| 2 | Shaft 5 |
| 4 | Capped Shaft 5 |
| 2 | **30° angled beam** (orange, front guard) |
| 2 | L-beam 3x3 |

### Page 4

| Count | Part (best ID) |
|---|---|
| 4 | L-beam 3x5 (red end-effector and carriage L's) |
| 9 | slim rail, about 12 long (white Linear Slide rail) |
| 6 | 2x6 beam |
| 2 | long capped standoff |
| 4 | **48 Tooth Gear** |
| 5 | 1x6 beam |
| 6 | **Smart Motor** |
| 5 | 2x7 beam |

### Page 5

| Count | Part (best ID) |
|---|---|
| 2 | **60 Tooth Gear** |
| 5 | slim rail, about 16 long (Linear Slide rail) |
| 1 | 2x8 beam |
| 4 | **Omni Wheel (200 mm travel)** |
| 2 | 1x8 beam |
| 2 | 2x9 beam |

### Page 6

| Count | Part (best ID) |
|---|---|
| 7 | 1x10 beam |
| 4 | 2x10 beam |
| 1 | **Brain** |
| 2 | 1x11 beam |

### Page 7

| Count | Part (best ID) |
|---|---|
| 7 | 1x12 beam |
| 3 | 2x12 beam |
| 6 | 1x13 beam |
| 2 | Shaft 14 |
| 2 | 1x14 beam |
| 9 | 2x14 beam / plate |
| 5 | 1x16 beam |
| 1 | 2x16 beam |
| 2 | **4x16 plate** (blue towers) |

### Page 8

| Count | Part (best ID) |
|---|---|
| 1 | Shaft 18 |
| 6 | 2x18 beam |
| 2 | 1x18 beam |
| 10 | 2x20 beam |
| 8 | 1x20 beam |
