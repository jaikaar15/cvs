# RoboHive build sheet (VEX IQ, Level Up 2026-27)

Source: the "RoboHive" step-by-step CAD instructions, credited to team Quasar-3722U ("New World Record with RoboHive with STMacro!! 360 Points"), rendered to `cad/robohive-pages/p001.png … p277.png`.

- Pages p001–p008 are the parts inventory.
- Step 1 is on p009 and step 258 is on p277.
- Photo pages are mixed in, so the page number = step number + offset. The offset is +8 for steps 1–97, +9 for 98–106, +10 for step 107, +11 for 108–135, +12 for 136–145, +14 for 146–162, +15 for 163–168, +16 for 169–190, +17 for 191–239, and +19 for 240–258.

Not one page renders the whole robot. Every CAD step is a close-up, so the overall layout below was put together from the subassembly views and the real-robot photos. Anything marked **(est.)** is an estimate, and anything marked **(unsure)** is an inference that has not been confirmed.

The instructions also include notes in Chinese next to some photos (for example "上下四根细皮筋" means "four thin rubber bands, top and bottom"; "粗皮筋" means "thick rubber band").

---

## 1. Overview

RoboHive is a tall, single-bag "conveyor-to-arm" robot on a 4-omni tank drive. A chain conveyor fitted with paddle bars sits at the front, angled at about 55° (est.). It sweeps bean bags off the floor and pushes them up a clear polycarbonate ramp to the top of the robot. At the top of the conveyor sits the cradle of a lifting arm: a polycarbonate plate on red L-beams. The arm is a two-stage linkage driven by one motor through a 5:1 reduction and helped by rubber bands. It raises the bag for scoring on the high pyramid tiers (L2/L3) and should reach the 24 in L4 platform (end effector at about 24–26 in, est.). A tray carriage also rides on an inclined linear slide between two blue towers. It is pulled down by a string winch driven by 2 motors and pulled up by four rubber bands. It appears to be a second lift and transfer stage (its exact role is unsure; see §2). The robot holds at most one bag at a time, in the cradle or the tray, and nothing actively grips the bag. Floor goals and L1 can probably be reached straight off the conveyor or the arm at low height (unsure).

## 2. Mechanism sheet

### Drivetrain (steps 1–65)

- **Wheels:** 4 × VEX IQ Omni Wheel (200 mm travel, about 2.5 in diameter, radius about 1.25 in), 2 per side, on blue wheel hubs.
- **Layout:** a tank (skid-steer) drive with 2 wheels per side.
  - Each side rail is a sandwich: dark grey inner beam (2x18), then a red 2x20, then the wheels, then an outer red 2x20 (added at step 55/58).
  - The rails are joined by dark grey 2x20 and 2x12 cross beams (steps 63–65) and orange 2x2 corner "cubes".
- **Gearing:** inside each rail sandwich, a gear train links both wheels to that side's motor.
  - Callouts per rail: 3 × 24T, 1 × 36T and 1 × 48T. Side 1 uses steps 3, 5, 7 and 9; side 2 uses steps 34, 36, 38 and 40.
  - The wheel shafts appear to carry 24T gears, with 36T/48T gears as idlers or the drive gear.
  - The exact motor-to-wheel ratio cannot be read from the views (unsure). It is close to 1:1, possibly geared slightly for speed.
- **Wheelbase:** about 6.5 in (est., about 13 holes between axles). **Track:** about 8 in between wheel centre planes (est.).

### Inclined linear slide, the "carriage" (steps 108–145)

- **Rails:** 2 × red 2x20 beams. Each carries two rows of white slim **linear-slide rails** laid end to end (steps 108–117; step 116 says "make a second identical one").
- **Carriage** (steps 118–135):
  - Two decks of dark grey 2x14 plates, with 8 white **linear-slide trucks** (4 per side, stacked 2 high).
  - 3 light-grey vertical "fingers" (1x outer, 2x centre).
  - A red 1x10 front bar and red L-brackets.
  - A clear polycarbonate sheet bent into an L-shaped tray (floor plus back wall), shown in the photos on p144 and p147.
  - The tray is about 7 in wide by 4.5 in deep (est.).
- **Mounting** (step 144): the bottom of the slide sits at mid-chassis, next to the winch spine. It climbs steeply (about 70° from the floor, est.) toward the rear, where it meets the dark grey 2x14 corner uprights.
- **Actuation:**
  - A black **string** runs from the bottom centre of the carriage down to a winch spool in the chassis (photo p158).
  - **4 thin orange rubber bands** run on blue round pulleys/hubs at the top and bottom of each slide side (photo p159, "上下四根细皮筋").
  - Most likely the bands lift the carriage and the winch pulls it down or holds it (unsure which way is powered).
- **Travel:** about 8 in along the incline (est.).
- **Role (unsure):** it most likely lifts and transfers the bag between the conveyor top and the arm cradle, or dumps it out over the rear for the low tiers.

### Winch gearbox (steps 66–91)

- **Spine:** a central longitudinal spine made of two red 2x20 beams spaced by orange 2x2 cubes.
- **Gearbox block:** 3 × 36T gears in a row between dark grey 3x4 plates (steps 70–77).
- **Motors:** two Smart Motors mounted back-to-back across the spine (step 86, p094). Both drive the same 36T train, which meshes with a **double 48T string spool** (steps 80–84).
  - The spool is two 48T gears with 4 black long pins as winding posts.
  - The note on step 81 says: put a thick spacer above and below the shaft hole, wrap the string around 3 posts, and knot it.
- **Ratio:** 36T → 48T, about 1.33:1 torque (est.). The effective spool radius is about 0.4 in (est.).
- **Band:** the smallest rubber band is wrapped over two white-capped pins and a shaft on the gearbox (step 78, photo p086/p118). It is probably a brake or anti-backdrive tension (unsure).

### Intake: ramp plus paddle conveyor (steps 146–190)

- **Front extension** (steps 146–150): two light-grey 2x12 beams stick forward from the front cross member, which carries a row of orange 2x2 cubes as a bumper.
- **Ramp panel** (steps 151–168, photo p184):
  - A clear polycarbonate sheet about 6 in wide (12 holes) by 10 in long (20 holes).
  - Framed by doubled 1x20 side rails (light grey over dark grey), 1x16 inner rails and dark grey 1x12 cross members.
  - The bottom lip is a ribbed scoop plate (orange in CAD, blue on the real robot), clamped with a white slim rail ("中间夹张膜", "clamp the film in the middle"). Blue hook pieces sit at the bottom corners.
  - The top end has black corner connectors with sideways shafts and purple offset links, which form a **top pivot**.
  - The panel is mounted at step 169 (p185), angled from the front floor up and back.
  - A **thick rubber band** pulls the ramp or scoop down at the front (step 206, photo p207).
- **Conveyor** (steps 170–189):
  - Two parallel dark grey 1x20 beams with red 2x20 side plates.
  - 2 blue sprockets (about 16T) on 14-long shafts, about 9.5–10 in apart.
  - One loop of **96 chain/tread links** (step 180).
  - **6 paddle bars**, evenly spaced (step 189: "6组均匀安装", "install the 6 sets evenly"). Each bar is a light-grey 1x10 beam carrying 4 tall grey flaps (2 + 2 either side of a central black standoff), so 24 flaps in total. The paddle width is about 5 in.
  - The **conveyor motor sits inside the chain loop** (step 183). It drives the sprocket shaft through a 24T/36T pair (step 184, ratio unsure).
  - Mounted at step 190, angled about 55° (est.), running over the ramp so the paddles push the bag up the polycarbonate.
- **Front guard** (steps 249–258):
  - A light-grey 1x12 beam with 2 orange 30° angled beams under a red 1x16 bar, with grey and dark grey offset links at the ends.
  - It hangs on 3-long shafts with white spacers in front of the lower sprocket, so it can pivot to guide bags and act as a bumper.
  - 2 blue T-beams stand upright at the front corners (step 258).
  - Blue ribbed guide plates flank the chain at floor level.

### Lift arm (steps 212–248)

- **Towers:** two light-grey 1x20 vertical beams (step 220) sit on light-grey 1x18/1x10 side frames (steps 212–219). They are cross-braced by a red 1x13 bar at the top, a grey 1x12 bar and white L corner connectors (steps 240–242).
- **Drive:** an 18-long shaft passes through both towers at about mid-height. It carries a light-grey 1x8 crank and a blue **60T gear** on the outboard side of each tower (steps 220–222).
  - The arm motor (step 246) is mounted on the inboard face of one tower.
  - It drives a **12T** on a short shaft (step 243) meshing with the 60T: **5:1 reduction**.
  - Red tall plates sit outboard of the 60T gears.
- **Linkage** (photo p258 and steps 223–229): a two-stage linkage, best modelled as a 6-bar-style arm that keeps the end effector level.
  - **Stage 1:** the crank (grey 1x8, about 3.5 in between pivots) and a red 1x13 link pinned near the tower top both connect to a dark grey 1x11/1x12 vertical coupler.
  - **Stage 2:** a **parallelogram** of blue 1x20 (lower, about 9.5 in between pivots) and red 1x13 (upper) links runs from that coupler to a light-grey 1x12 far coupler that carries the end effector.
- **Bands:** 2–3 orange rubber bands run diagonally from the red upper link near the tower to the blue lower link near the far end (p258) to help lift.
- **End effector** (steps 230–239, photo p257):
  - Two red L-beams (3x5) hang from the far couplers. They are joined at the bottom by blue L-beams, a white slim-rail crossbar and dark grey 1x6 beams.
  - It holds a clear polycarbonate plate about 5 x 4 in. Black 2x2 corner connectors on each side act as pivot pins, and a small yellow spacer sits on top.
  - When stowed, it sits right at the **top of the conveyor**, beside the upper sprocket (p253). This is how the bag gets from the conveyor into the cradle.
- **Height:** tower pivots are at about 9.5 in (crank) and 14.5 in (upper) (est.). With the arm raised, the bottom of the end effector reaches about 24–26 in (est.), enough for L4 at 24 in.

### Passive parts and rubber bands (summary)

| Band or passive part | Where | Purpose |
|---|---|---|
| 4 thin orange bands | slide sides, on blue pulleys | spring the carriage along the slide |
| 1 thick band | front, from a blue hub to a dark grey chassis standoff (step 206) | holds the ramp or scoop down |
| 2–3 orange bands | arm, red upper link to blue lower link | lift assist |
| 1 smallest band | winch gearbox | brake or tension (unsure) |
| Black string | winch spool to carriage bottom | pulls the carriage |

The robot has no catapult or slingshot.

## 3. Motors (6 Smart Motors; 6 are allowed)

| # | Step (page) | Mounted on | Drives |
|---|---|---|---|
| 1 | 31 (p039) | Drive rail 1, inboard of the inner dark grey beam at the rail's rear end | left or right drive (both wheels on that side) |
| 2 | 62 (p070) | Drive rail 2, mirror of motor 1 | the other drive side |
| 3, 4 | 86 (p094) | Central spine, back-to-back across it | ganged winch: 36T train → double-48T string spool → carriage |
| 5 | 183 (p199) | Inside the conveyor chain loop, between the red conveyor side plates | conveyor sprocket shaft (24T/36T) |
| 6 | 246 (p265) | Inboard face of an arm tower | 12T → 60T (5:1) on the 18-long arm shaft |

Other electronics: the Brain at step 209 (p226), mounted upright at the rear with its screen facing out and held by black standoffs (step 210). A **Touch LED** at step 211 (p228), on a red bracket beside the Brain at a rear corner.

## 4. Subassemblies and step ranges

| Steps | Subassembly | Contents |
|---|---|---|
| 1–31 | Drive rail 1 | dark grey 2x18 inner, red 2x20 ×2, 24T/36T/48T train, 2 omnis, blue 4x16 tower plate (17), light-grey 2x9 front plate, orange cube, white 2x3 corner, dark grey 2x14 upright (27), **motor 1** (31) |
| 32–62 | Drive rail 2 | mirror of rail 1, blue tower (48), **motor 2** (62) |
| 63–65 | Chassis frame | dark grey 2x20 and 2x12 cross beams joining the rails |
| 66–91 | Spine and winch | red double 2x20 spine, 3×36T gearbox, string spool (80–84), **motors 3–4** (86), long black standoffs to the side rails (87); installed at 91 (p099 overview) |
| 92–107 | Chassis end frames | dark grey 2x14 corner uprights, light-grey 2x6 end plates, black corner connectors, spacer bumper rollers (97), grey 1x14 bar joining the two blue towers (107) |
| 108–117 | Slide rails | 2 × red 2x20 with white linear-slide rails and end blocks |
| 118–135 | Carriage tray | dark grey 2x14 decks, 8 linear-slide trucks, fingers, red L-brackets, polycarbonate L-tray |
| 136–145 | Slide frame and mounting | carriage between the rails, dark grey 2x14/2x7 crossbars, black standoffs; mounted on the chassis at an angle at 144–145 |
| 146–150 | Front extension | light-grey 2x12 forward arms, orange cube bumper |
| 151–169 | Ramp panel | polycarbonate panel, frame, scoop lip, top pivot; mounted at 169 |
| 170–190 | Conveyor | chain loop, 2 sprockets, **motor 5** (183), gears (184), 6 paddle bars (187–189); mounted at 190 |
| 191–208 | Upper bracing | red 1x18/1x14 diagonals, light-grey 2x18 beams, purple offsets, blue ribbed guide plates (196), dark grey 2x14 deck (198–199), band hubs (201), thick band (206) |
| 209–211 | Electronics | Brain and Touch LED |
| 212–219 | Arm tower bases | light-grey 1x18/1x10/1x16 side beams and plates |
| 220–229 | Arm linkage | towers, 18-long shaft, cranks, 60T gears, red 1x13 links, dark grey couplers, blue 1x20 links, far couplers |
| 230–239 | End effector | red and blue L-beams, slim-rail crossbar, 1x6 beams, polycarbonate cradle |
| 240–248 | Tower bracing and arm drive | red 1x13 and grey 1x12 cross bars, 12T (243), **motor 6** (246), offset links |
| 249–258 | Front guard | red 1x16, orange 30° beams, pivot shafts, blue T-beams |

## 5. Dimensions and key positions (robot frame)

**Frame:** the origin is on the floor under the chassis centre. **+X points forward, toward the intake/scoring face** (where the conveyor, ramp lip and front guard are). +Y is left and +Z is up. All values are in inches.

The intake and the arm cradle are both on the +X side. The arm probably scores toward +X, but this is unsure. The ±Y sides were not distinguished in the instructions.

**Overall size (all est.):**
- **Stowed:** about **14.5 L × 10.5 W × 15 H**.
  - The chassis rails (2x20) are 10 in long.
  - The front extension, guard and ramp lip reach about x = +8.5. The Brain and the rear uprights reach about x = −5.5.
  - Width is set by the 2x20 cross beams plus the outer rails.
  - The tower tops set the height, at the 15 in start limit.
- **Lifted:** the bottom of the end effector reaches about 24–26 in. The top of the arm is about 28 in.
- No footprint expansion is used apart from the front guard and ramp lip, so the robot stays inside 11 × 20.

| Feature | Position (x, y, z) | Notes |
|---|---|---|
| Omni wheels ×4 | (±3.25, ±4.0, 1.25), r = 1.25 | wheel width about 1 in; sandwiched between the red 2x20 beams |
| Side rails | x −4.75…+4.75, y ±3.5…±4.6, z 0.75…1.75 | inner dark grey 2x18, red 2x20 ×2 |
| Drive motors | (−4.0, ±3.0, 1.5) | at the rail rear ends (est.) |
| Spine and winch motors and spool | (0…+1.5, 0, 1.0…2.5) | motors run across the robot |
| Blue tower plates (4x16) | x −1…+1, y ±3.3, z 1…9 | 8 in tall, 2 in wide |
| Ramp (polycarbonate, 6×10) | lip (+7.5, 0, 0.3) → top pivot (+2, 0, 8.5) | about 55° |
| Conveyor sprockets (about 16T, r ≈ 0.64) | lower (+6.5, 0, 1.5), upper (+1.0, 0, 9.5) | paddle bars 5 in wide; flaps stick out about 1.5 in |
| Front guard bar | (+8.3, −4…+4, 1.0) | red 1x16, pivots on 3-long shafts |
| Blue T-beams | (+7.5, ±4.6, 0.5…3) | front corners |
| Slide | bottom (0, 0, 2) → top (−3.5, 0, 11.5), rails at y ±3.5 | about 70°; carriage tray 7 wide × 4.5 deep |
| Arm towers (1x20) | (−3.5, ±3.75, 5…15) | |
| Arm crank shaft (18-long), 60T outboard | (−3.5, 0, 9.5); 60T at y ±4.3 (r = 1.25) | 5:1 from the motor's 12T |
| Upper arm pivot (red 1x13) | (−3.5, ±3.75, 14.5) | |
| End effector, stowed | about (+2…+4, 0, 10) | above the upper conveyor sprocket |
| End effector, raised | about (0…+4, 0, 24–26) | must reach the 24 in L4 octagon |
| Brain | (−5.0, 0, 3.0), upright | rear; Touch LED at a rear corner |

## 6. Colour scheme (CAD colours)

The real robot in the photos is mostly blue, light grey and dark grey. Its arm is red and blue like the CAD. Use the CAD colours for the model.

- **Red:** drive-rail 2x20 beams (inner and outer), spine double 2x20, slide-rail 2x20 beams, conveyor side plates 2x20, diagonal braces (1x18, 1x14), upper arm links 1x13, end-effector L-beams, carriage front 1x10 and L-brackets, tall plates outboard of the 60T gears, front-guard 1x16.
- **Dark grey:** inner drive beams 2x18, chassis cross beams 2x20/2x12, corner uprights 2x14, gearbox plates, carriage decks 2x14, conveyor 1x20 beams, ramp-frame inner rails and cross members, arm couplers 1x11/1x12, end-effector 1x6, tread/chain links, paddle flaps (grey or dark grey).
- **Light grey:** forward arms 2x12, end plates 2x6/2x9, ramp outer 1x20, arm towers 1x20, tower crossbar 1x12, crank 1x8, chassis crossbar 1x14, long braces 1x16/1x18, paddle bars 1x10, far couplers 1x12, offset links.
- **Blue:** 4x16 tower plates, all gears and sprockets, omni hubs, arm lower links 1x20, T-beams, ribbed guide plates, L-brackets on the end effector, hooks at the ramp corners, connector pins.
- **Orange:** 2x2 corner "cubes" (chassis ends, spine, front bumper), ribbed ramp lip, 30° angled beams on the front guard, thin washers, rubber bands.
- **White:** linear-slide rails and trucks, 2x3 corner connectors, L corner connectors at the tower tops, shafts and capped pins, spacers.
- **Black:** 2x2 corner connectors, long standoffs, shaft collars, winch string.
- **Purple:** small offset links (ramp pivot, bracing).
- **Clear polycarbonate:** ramp sheet, carriage L-tray, end-effector cradle.
- **Electronics:** Smart Motors and Brain are grey with dark grey caps. The Touch LED is white and grey.

## 7. Parts inventory (pages p001–p008)

Counts are as printed on the pages. Identifications are best guesses using VEX IQ (2nd gen) names.

**p001 (hardware):**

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
| 3 | 1x3 shaft-lock block (grey; holds white capped pins on the winch gearbox, unsure) |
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

**p002:**

| Count | Part (best ID) |
|---|---|
| 3 | small 2x3/2x4 plate |
| 8 | 2-wide corner connector (5-hole face) |
| 1 | **Touch LED** |
| 2 | 3-face corner connector |
| 8 | rounded 1x3 beam (unsure) |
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

**p003:**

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

**p004:**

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

**p005:**

| Count | Part (best ID) |
|---|---|
| 2 | **60 Tooth Gear** |
| 5 | slim rail, about 16 long (Linear Slide rail) |
| 1 | 2x8 beam |
| 4 | **Omni Wheel (200 mm travel)** |
| 2 | 1x8 beam |
| 2 | 2x9 beam |

**p006:**

| Count | Part (best ID) |
|---|---|
| 7 | 1x10 beam |
| 4 | 2x10 beam |
| 1 | **Brain** |
| 2 | 1x11 beam |

**p007:**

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

**p008:**

| Count | Part (best ID) |
|---|---|
| 1 | Shaft 18 |
| 6 | 2x18 beam |
| 2 | 1x18 beam |
| 10 | 2x20 beam |
| 8 | 1x20 beam |

**Not on the inventory pages but visible in photos:** black string (winch), about 4 thin and 1–2 thick orange rubber bands, 2–3 arm bands, 1 smallest band, and 3 clear polycarbonate sheets (ramp, carriage tray, end-effector cradle).

**Gear accounting check:**
- 24T: 6 in the drive plus 1 in the conveyor, matching 7.
- 36T: 2 in the drive plus 3 in the winch plus about 2 in the conveyor, matching 7.
- 48T: 2 in the drive plus 2 in the spool, matching 4.
- 60T: 2 on the arm, matching 2.
- 12T: 1 on the arm, matching 1.

## 8. Most informative pages for modelling

1. **p099** (step 91): best chassis overview, showing the drive rails, omnis, blue towers, spine with 2 winch motors and the orange cubes.
2. **p024** (step 16): drive-rail wheel and gear sandwich.
3. **p094** (step 86): winch gearbox with 2 motors; **p089** (step 81): string spool photo.
4. **p156** (step 144): angle of the inclined slide on the chassis.
5. **p141** (step 130) and **p147** (photo): carriage tray with fingers and polycarbonate L-tray.
6. **p159** (photo): carriage between the slide rails with the 4 rubber bands, and the Brain below.
7. **p184** (photo) and **p185** (step 169): ramp panel and how it mounts.
8. **p205** (step 189): conveyor with 6 paddle bars and the motor inside the loop; **p206** (step 190): conveyor angle.
9. **p227 / p228** (steps 210–211): Brain and Touch LED placement.
10. **p243** (step 226): stage-1 arm linkage, towers and 60T gears.
11. **p253** (step 236): end effector stowed at the top of the conveyor.
12. **p257** (photo): end-effector polycarbonate cradle, front and back.
13. **p258** (photo): real arm, a red/blue parallelogram with lift bands.
14. **p265** (step 246): arm motor, 12T → 60T.
15. **p277** (step 258): final front view with front guard, scoop plates and T-beams.

Open questions for whoever models this next:
- Which way the carriage winch is powered, and exactly what the carriage does.
- Which way the arm swings to score (+X or −X).
- The exact drive gear ratio.

Watching the referenced world-record video would settle all three.
