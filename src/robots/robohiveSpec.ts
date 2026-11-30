// RoboHive (Quasar-3722U, 2026-27 VIQRC) physics. Robot frame per src/robots/types.ts (inches in comments, metres in
// the spec). Geometry comes from the visual model's measurements (ROBOHIVE_MEASURED in robohiveParts.ts, from the
// build instructions) so physics and model line up; parts marked PHYSICS TUNED were sized so the mechanism works.
//
// How it plays (confirmed by the team's driver):
//  - 4 omni wheels, tank drive (omniModel 'rollers': real rolling traction, free sideways roll).
//  - Paddle-chain conveyor up a 46 deg polycarbonate ramp at the front. It always runs (intakeDefault 1; L-Down
//    reverses it). A bag the robot drives into is swept onto the ramp, pushed up, carried over the upper sprocket by
//    the paddles and dropped behind it: into the cradle when the arm is stowed, otherwise onto the slingshot tray.
//  - Arm (R-Up/R-Down): towers at the front; 12T -> 60T (5:1) crank and three parallelograms keep the cradle level
//    while it swings from folded back over the conveyor, up and forward to the forward stop (links past vertical). The arm slams
//    the stop and the bag's momentum throws it forward onto an L4 platform.
//  - Slingshot (E-Up winds, E-Down fires): a 2-motor string winch pulls the tray carriage down an inclined slide against
//    4 rubber bands; released, the bands fling the tray back up and the bag flies up-and-back over the robot's rear
//    onto L3 of a pyramid behind the robot.
//
// Physics model:
//  - Conveyor: MuJoCo has no chains, and rigid paddles can't bend over a bag like the real flexible flaps, so the
//    chain is grippy, compliant pinch rollers coupled to one motor (on 'roller:c1'): c1 on the lower sprocket axle and
//    c2 on the upper one at the paddles' working radius, cm1..cm7 under the run (Flop's proven intake: the robot drives
//    its near-flat scoop under the bag, the rollers grip its top and roll it up). The ramp is a welded smooth
//    polycarbonate body: a floor-level scoop (ROBOT_MJCF.scoop) reaching forward under the front guard, a curved foot
//    (so bags lying across the robot, rigid along the ramp, turn onto it) and the measured 46 deg ramp. The stowed
//    cradle carries a front lip that continues the ramp past its top edge up to its floor (the paddles carry bags over
//    the upper sprocket in reality): bags pushed up it land in the cradle; with the arm raised the lip is gone and they
//    tip off the ramp's top edge straight down onto the tray behind it.
//  - Arm: 'arm' = crank (hinge at the 60T shaft, axis +Y, + raises), 'arm:d' (coupler D, stays vertical: -1 x arm),
//    'arm:blue' (stage-2 blue link, +1 x arm), 'arm:e' (coupler E, -1 x arm), 'cradle' (tilt relative to level, held
//    at 0 by a coupling, the visual's convention). That is exactly the measured linkage: the cradle pivot moves on a
//    12 in circle about the tower pivot + 1.5 in (see robohiveArmPose / ROBOHIVE_MEASURED.arm.table). Rubber bands =
//    a torsion spring on the crank. The driven arm may slam its top stop (softZoneDeg [12, 0]).
//  - Slingshot: 'carriage' slides along the slide axis (0 = top/relaxed, + = wound down, metres, max 0.127). Bands =
//    joint spring with a preload (ref < 0); the string winch is a one-way stop moved by RobotController (aux channel).
//  - Routing: stowed arm (0 deg) -> cradle (floor 9.25 in, x -6..-2), whatever the carriage does. Arm raised
//    >= ROBOHIVE_ROUTE.trayArmDeg -> slingshot tray: straight into the relaxed tray (just behind and below the ramp
//    top) or into the wound tray under the conveyor exit.
//    Fire the slingshot with the arm raised >= trayArmDeg too: the stowed / low cradle sits over the launch path.
//  - L4: the cradle tips forward near the top stop (CRADLE_TIP, quartic coupling: level for most of the travel), so a
//    bag the momentum throw leaves on the cradle's front edge still slides off onto the platform.
//  - The front guard bar (z ~1 in, pivots up on the real robot when a bag pushes it) has no collision.
import { IN } from '../types';
import type { BoxDef, MechBodyDef, MotorDef, RobotPhysicsSpec, RollerDef, V3 } from './types';
import { SMART_MOTOR } from './flopSpec';
import { ROBOHIVE_MEASURED as M } from './robohiveParts';
import type { DriveSpec } from '../physics/robotControl';

const i = (v: number) => v * IN;
const DEG = Math.PI / 180;
const geared = (ratio: number, motors = 1): MotorDef => ({ freeRpm: SMART_MOTOR.freeRpm / ratio, stallTorque: SMART_MOTOR.stallTorque * ratio * motors });
type P2 = [number, number]; // (x, z) inches
const xz = (p: readonly number[]): P2 => [p[0], p[2]];
const add = (a: P2, b: P2, k = 1): P2 => [a[0] + k * b[0], a[1] + k * b[1]];
const sub = (a: P2, b: P2): P2 => [a[0] - b[0], a[1] - b[1]];
const unit = (v: P2): P2 => { const l = Math.hypot(v[0], v[1]); return [v[0] / l, v[1] / l]; };
/** up-facing normal of a direction in the xz plane */
const upNormal = (d: P2): P2 => (d[0] <= 0 ? [d[1], -d[0]] : [-d[1], d[0]]);
const v3 = (p: P2, y = 0): V3 => [i(p[0]), i(y), i(p[1])];

/** Drivetrain (measured): 48T on the motor, 24T on each wheel, both wheels of a side in one gear train. Each wheel
 *  gets half of its side motor's torque. */
export const DRIVE_RATIO = 0.5;
const WHEEL_MOTOR: MotorDef = { freeRpm: SMART_MOTOR.freeRpm / DRIVE_RATIO, stallTorque: (SMART_MOTOR.stallTorque * DRIVE_RATIO) / 2 };

// ---------------------------------------------------------------------------------------------------------------------
// Measured geometry
// ---------------------------------------------------------------------------------------------------------------------
const CONV = M.conveyor;
const LOW = xz(CONV.lowerSprocket), UP = xz(CONV.upperSprocket);
const RAMP_LIP = xz(M.ramp.lip), RAMP_TOP = xz(M.ramp.top);
const RAMP_D = unit(sub(RAMP_TOP, RAMP_LIP)); // up the ramp (back and up)
const RAMP_N = upNormal(RAMP_D);              // surface normal, up/front
const RAMP_LEN = Math.hypot(...sub(RAMP_TOP, RAMP_LIP));
const RAMP_HALF_W = M.ramp.width / 2;
/** point on the ramp surface, s inches up from the lip, h inches above it */
const onRamp = (s: number, h = 0): P2 => add(add(RAMP_LIP, RAMP_D, s), RAMP_N, h);
const SC = 0.157; // ROBOT_MJCF.scoop.inset (in): a floor-level scoop's contact surface is this far inside its top face
/**
 * Foot of the ramp (PHYSICS TUNED): a bag lying across the robot is rigid along the ramp, so it can't turn a sharp
 * corner from the floor onto the 46 deg plate. The physics ramp joins the measured ramp line at s = FOOT.joinS and
 * curves down to the floor in bends (FOOT.bends, front to back: angle deg, length in), the front one a floor-level
 * scoop reaching forward under the front guard (where the real ribbed scoop lip and the paddles sweeping around the
 * lower sprocket bring the bag in).
 */
const FOOT = { joinS: 1.6, bends: [{ deg: 32, len: 1.1 }, { deg: 18, len: 1.05 }], scoopDeg: 12, slack: 0.2 };
/** front to back: floor point of the scoop, then the bend points, ending on the ramp line */
const FOOT_PTS: P2[] = (() => {
  const pts: P2[] = [onRamp(FOOT.joinS)];
  for (const b of FOOT.bends) { const p = pts[pts.length - 1]; pts.push([p[0] + b.len * Math.cos(b.deg * DEG), p[1] - b.len * Math.sin(b.deg * DEG)]); }
  const a = pts[pts.length - 1];
  pts.push([a[0] + (a[1] + 0.8 / 25.4) / Math.tan(FOOT.scoopDeg * DEG), -0.8 / 25.4]); // scoop surface starts 0.8 mm below the floor
  return pts.reverse();
})();
/** height (in) of the foot's contact surface at x (front part, before the measured ramp) */
const footZ = (x: number): number => {
  for (let k = 0; k + 1 < FOOT_PTS.length; k++) {
    const [a, b] = [FOOT_PTS[k], FOOT_PTS[k + 1]];
    if (x <= a[0] && x >= b[0]) return a[1] + ((a[0] - x) / (a[0] - b[0])) * (b[1] - a[1]);
  }
  return NaN;
};

const SLIDE = M.slide;
const SLIDE_UP = unit(xz(SLIDE.axis));            // up the slide (back and up)
const SLIDE_N: P2 = [SLIDE_UP[1], -SLIDE_UP[0]]; // front-facing normal
const SLIDE_BOTTOM = xz(SLIDE.bottom), SLIDE_TOP = xz(SLIDE.top);
const TRAY = SLIDE.tray;
// The floor and wall share the same fold as the polycarbonate sheet in the visual model.
const TRAY_CORNER = add(xz(TRAY.floorCentreRelaxed), SLIDE_N, -TRAY.floorDepth / 2);
const CARRIAGE_ORIGIN = xz(SLIDE.relaxedOrigin);

const ROBOHIVE_L3_ARM_DEG = 56;
const ARM_M = M.arm;
const SHAFT = xz(ARM_M.crankShaft), TOWER = xz(ARM_M.towerPivot);
const L = ARM_M.links;
const TH0 = ARM_M.stowedLinkDeg * DEG;
/** measured link direction: u(th) = (-cos th, sin th) */
const u = (th: number): P2 => [-Math.cos(th), Math.sin(th)];
const D0 = add(SHAFT, u(TH0), L.crank.length);         // crank tip = coupler D bottom
const D_TOP = add(D0, [0, L.couplerD.crankToBlue]);     // coupler D: blue link pivot
const E_BLUE = add(D_TOP, u(TH0), L.blue.DtoE);         // coupler E: blue link pivot
const CRADLE_PIVOT = xz(M.cradle.pivotStowed);
const CRADLE = { depth: M.cradle.size[0], halfW: M.cradle.size[1] / 2, floorZ: M.cradle.floorZStowed, backLip: M.cradle.backLip, sideLip: 0.6, thick: 0.1 };

/**
 * Arm kinematics (robot frame, inches): cradle pivot and floor centre for an arm angle (radians, 0 = stowed). The
 * cradle stays level. Same as ROBOHIVE_MEASURED.arm.table / the visual rig.
 */
export function robohiveArmPose(armRad: number): { cradlePivot: P2; cradleFloorCentre: P2 } {
  const du = sub(u(TH0 + armRad), u(TH0));
  const cradlePivot = add(CRADLE_PIVOT, du, L.crank.length + L.blue.DtoE);
  return { cradlePivot, cradleFloorCentre: add(cradlePivot, sub(xz(M.cradle.floorCentreStowed), CRADLE_PIVOT)) };
}

// ---------------------------------------------------------------------------------------------------------------------
// Box helpers (inches in, metres out)
// ---------------------------------------------------------------------------------------------------------------------
const box = (x: number, y: number, z: number, hx: number, hy: number, hz: number, pitch?: number): BoxDef =>
  ({ pos: [i(x), i(y), i(z)], half: [i(hx), i(hy), i(hz)], ...(pitch ? { pitch } : {}) });
/** Plate along segment a -> b (x, z inches) at y, half width hy, thickness t, centre offset `off` along the left
 *  normal of a->b (a->b rotated +90 deg in the xz plane). */
function plate(a: P2, b: P2, y: number, hy: number, t: number, off = 0): BoxDef {
  const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz);
  const nx = -dz / len, nz = dx / len;
  let pitch = -Math.atan2(dz, dx) / DEG; // BoxDef pitch: + tips +X down; local +X along a->b
  if (pitch > 90) pitch -= 180; else if (pitch < -90) pitch += 180;
  return box((a[0] + b[0]) / 2 + nx * off, y, (a[1] + b[1]) / 2 + nz * off, len / 2, hy, t / 2, pitch);
}
const both = (f: (s: number) => BoxDef) => [f(1), f(-1)];

// ---------------------------------------------------------------------------------------------------------------------
// Chassis
// ---------------------------------------------------------------------------------------------------------------------
const R = M.driveRails;
const CHASSIS_BOXES: BoxDef[] = [
  ...both((s) => box(0, s * R.outerY, 1.5, 5, 0.12, 0.5)),            // outer drive rails
  ...both((s) => box(0, s * R.gearPlaneY, 1.5, 5, 0.12, 0.5)),        // inner rails / gear plates
  box(4.75, 0, 1.25, 0.25, 3.2, 0.25), box(-4.75, 0, 1.25, 0.25, 3.2, 0.25), // cross beams
  box(0, 0, 1.25, 3.0, 0.75, 0.6),                                     // spine, winch motors, spool
  ...both((s) => box(-1.25, s * 2.4, 1.25, 1.1, 0.45, 0.6)),          // drive motors
  box(-5.65, 0, 4.5, 0.45, 2.0, 1.6),                                  // Brain (upright at the rear)
  ...both((s) => box(9.55, s * ARM_M.towerY, 6.4, 0.3, 0.12, 5.35)),  // arm towers (front)
  box(10.05, 0, 6.25, 0.12, 3.0, 0.25), box(10.05, 0, 10.75, 0.12, 3.0, 0.25), // tower cross bars
  box(SHAFT[0], 0, SHAFT[1], 0.08, 4.5, 0.08),                         // 18-long crank shaft
  box(8.65, 2.9, 7.55, 1.0, 0.5, 1.1),                                 // arm motor
  // conveyor side plates along the ramp (keep bags on it)
  ...both((s) => plate(onRamp(RAMP_LEN + 1.5, 1.5), onRamp(0.3, 1.5), s * (RAMP_HALF_W + 0.15), 0.06, 3.0)),
  // slingshot rails
  ...both((s) => plate(SLIDE_TOP, SLIDE_BOTTOM, s * SLIDE.railY, 0.12, 0.25)),
];

// ---------------------------------------------------------------------------------------------------------------------
// Conveyor
// ---------------------------------------------------------------------------------------------------------------------
/** Step 184 (p200): 36T on the motor shaft drives a 24T on the sprocket shaft, a 1.5:1 speed-up: sprockets at
 *  180 rpm, chain (16T sprocket, 0.637 in pitch radius) at 12 in/s. */
export const CONVEYOR_GEAR = 24 / 36;
const CONVEYOR_MOTOR: MotorDef = geared(CONVEYOR_GEAR);
/** chain speed (in per rad of the sprocket shafts) = sprocket pitch radius */
const SPR_R = M.conveyor.sprocketPitchRadius;
/**
 * Conveyor stand-ins (PHYSICS TUNED): grippy compliant pinch rollers whose surface is PINCH short of a 1.1 in bag lying
 * on the scoop/ramp. c1 sits on the lower sprocket axle (radius = the paddles' working radius over the scoop), cm1/cm2
 * over the foot's bends (extra FOOT.slack: a straight bag rides higher over a curve), cm3..cm7 under the straight run,
 * c2 on the upper sprocket axle pinching the bag on the cradle's lip. `ratio` = angular speed relative to c1 (equal
 * surface speeds); 'soft' rollers give way like flexible flaps.
 */
const PINCH = 0.1, BAG_T = 1.1, ROLLER_R = 0.6, GAP = BAG_T - PINCH;
const C1_R = LOW[1] - GAP - footZ(LOW[0]);
/** roller centre over the middle of foot segment k (0 = scoop). Over the bends a straight (rigid) bag rides up to
 *  FOOT.slack higher than the curved surface, so those rollers get that much more clearance. */
const overFoot = (k: number): P2 => { const [a, b] = [FOOT_PTS[k], FOOT_PTS[k + 1]]; return add([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], upNormal(unit(sub(b, a))), GAP + FOOT.slack + ROLLER_R); };
export const CONVEYOR = {
  width: 4.6,
  /** the stowed cradle's front lip runs on from the ramp's top edge, a little steeper, to `exitEdge` just above its
   *  floor (the real paddles carry bags over the upper sprocket; here the c2 roller pushes them up the lip) */
  exitEdge: [M.cradle.floorX[1] + 0.05, M.cradle.floorZStowed + 0.1] as P2,
  wheels: [
    { name: 'c1', pos: LOW, r: SPR_R, ratio: 1, soft: true },
    // upper sprocket: its centre is ~2.5 in above the ramp line, so the paddles' working radius pinches the bag
    { name: 'c2', pos: UP, r: 0, ratio: 0, soft: false },
  ],
};
/** the extension plate past the measured top: direction and up normal */
const EXT_D = unit(sub(CONVEYOR.exitEdge, RAMP_TOP)), EXT_N = upNormal(EXT_D);
// upper sprocket: the paddles' working radius pinches the bag on the extension plate
for (const w of CONVEYOR.wheels) if (w.name === 'c2') { w.r = SPR_R; w.ratio = 1; }
const ROLLERS: RollerDef[] = CONVEYOR.wheels.map((w) => ({
  name: w.name, on: 'chassis', pos: v3(w.pos), radius: i(w.r), length: i(CONVEYOR.width), mass: 0.03, soft: w.soft,
  ...(w.name === 'c1' ? { motor: CONVEYOR_MOTOR } : {}),
}));

/** Ramp (welded smooth polycarbonate): floor-level scoop lip (robotMjcf treats it as a scoop: top face SC proud of the
 *  surface bags slide on) up to the ramp lip, then the measured ramp to its top. */
const RAMP_BODY: MechBodyDef = (() => {
  const boxes: BoxDef[] = [];
  for (let k = 0; k + 1 < FOOT_PTS.length; k++) {
    const [a, b] = [FOOT_PTS[k + 1], FOOT_PTS[k]]; // back -> front: left normal points up
    if (k === 0) {
      // scoop: like Flop's tray, top face SC proud of the contact surface, 5.5 mm thick (thicker than the inset, or the
      // negative margin makes it transparent), hanging into the floor by less than the inset
      const n = upNormal(unit(sub(a, b))), t = 5.5 / 25.4;
      boxes.push(plate(add(a, n, SC), add(b, n, SC), 0, RAMP_HALF_W, t, -t / 2));
    } else boxes.push(plate(add(a, unit(sub(a, b)), 0.05), b, 0, RAMP_HALF_W, 0.12, -0.06));
  }
  boxes.push(plate(RAMP_TOP, onRamp(FOOT.joinS - 0.05), 0, RAMP_HALF_W, 0.12, -0.06));
  return { name: 'ramp', parent: 'chassis', pos: [0, 0, 0], surface: 'plastic', mass: 0.1, boxes };
})();

/** PHYSICS TUNED chute under the ramp, in front of the wound-down slingshot tray (~25 deg, ending just in front of the
 *  tray floor's front edge): a bag that drops off the ramp top at an angle and lands with one end on the spine slides
 *  back into the tray instead of jamming half on it (it then barely left the robot when fired). Its own welded, nearly
 *  massless body so it doesn't shift the ramp's mass. */
const CHUTE_BODY: MechBodyDef = {
  name: 'chute', parent: 'chassis', pos: [0, 0, 0], surface: 'slick', mass: 0.005,
  boxes: [plate([2.0, 4.6], [-0.5, 3.4], 0, TRAY.width / 2, 0.12, -0.06)],
};

// ---------------------------------------------------------------------------------------------------------------------
// Arm: crank -> coupler D -> blue link -> coupler E -> cradle (all hinges about +Y at the measured pivots)
// ---------------------------------------------------------------------------------------------------------------------
const LY = ARM_M.linkY;
const hinge = { type: 'hinge' as const, axis: [0, 1, 0] as V3, damping: 0.002 };
const rel = (p: P2, o: P2): V3 => v3(sub(p, o));
const COUPLER_D: MechBodyDef = {
  name: 'arm:d', parent: 'arm', pos: rel(D0, SHAFT), joint: hinge, mass: 0.02,
  boxes: both((s) => box(0, s * LY.couplers, L.couplerD.crankToBlue / 2, 0.25, 0.12, L.couplerD.crankToBlue / 2 + 0.25)),
};
const BLUE: MechBodyDef = {
  name: 'arm:blue', parent: 'arm:d', pos: rel(D_TOP, D0), joint: hinge, mass: 0.06,
  // blue 1x20 + red 1x13 of the stage-2 parallelogram, lumped per side (outside the bag path)
  boxes: both((s) => plate([0, 0], sub(E_BLUE, D_TOP), s * LY.blue, 0.12, 0.5)),
};
const COUPLER_E: MechBodyDef = {
  name: 'arm:e', parent: 'arm:blue', pos: rel(E_BLUE, D_TOP), joint: hinge, mass: 0.02,
  boxes: both((s) => box(0, s * LY.couplers, 0.6, 0.25, 0.12, 1.4)),
};
const CRADLE_BODY: MechBodyDef = {
  // slick: at the top stop the bag must slide off the front edge onto the L4 platform (PHYSICS TUNED)
  name: 'cradle', parent: 'arm:e', pos: rel(CRADLE_PIVOT, E_BLUE), joint: hinge, surface: 'slick', mass: 0.05,
  boxes: (() => {
    const fz = CRADLE.floorZ - CRADLE_PIVOT[1], x0 = M.cradle.floorX[0] - CRADLE_PIVOT[0], d = CRADLE.depth, t = CRADLE.thick;
    return [
      box(x0 + d / 2, 0, fz - t / 2, d / 2, CRADLE.halfW, t / 2),                                   // polycarbonate floor
      // front lip (PHYSICS TUNED): stowed, it continues the conveyor ramp from its top edge up to just above the floor,
      // so bags pushed over the top slide into the cradle; it lifts away with the arm, so bags then tip off the
      // ramp's top onto the tray behind it
      plate(sub(CONVEYOR.exitEdge, CRADLE_PIVOT), sub(add(RAMP_TOP, EXT_D, -0.5), CRADLE_PIVOT), 0, RAMP_HALF_W, 0.12, -0.06),
      box(x0 - t / 2, 0, fz + CRADLE.backLip / 2, t / 2, CRADLE.halfW, CRADLE.backLip / 2),         // back lip
      ...both((s) => box(x0 + d / 2, s * (CRADLE.halfW + t / 2), fz + CRADLE.sideLip / 2, d / 2, t / 2, CRADLE.sideLip / 2)), // side L-beams
    ];
  })(),
};

// ---------------------------------------------------------------------------------------------------------------------
// Slingshot carriage
// ---------------------------------------------------------------------------------------------------------------------
/** Four bands represented by a preloaded spring along the slide. PHYSICS TUNED: with the clean release
 *  (spec.cleanLaunch) the bag leaves along the 70 deg slide; stiffness 66 N/m launches it ~3.6 m/s (apex ~32 in), which
 *  lands it on L3 when the robot's rear is about 15-18 in off the pyramid in the lane south of it - where it sits after
 *  picking up a bag in front with its back to the pyramid - within +-5 deg of square, whatever way the bag sits in the
 *  tray (12-16 in when square and against the wall). Closer shots run long, glance off the backstop and leave the field;
 *  94 N/m flew the bag out of the field from anywhere. */
export const SLINGSHOT = { stiffness: 66, preload: 0.06, damping: 0.02, mass: 0.09 };
/** Winch (measured): two Smart Motors -> 36T idler -> double 48T spool (spool:motor 3:4), 0.45 in string radius. */
const WINCH_MOTOR = geared(48 / 36, 2);
const CARRIAGE: MechBodyDef = {
  name: 'carriage', parent: 'chassis', pos: v3(CARRIAGE_ORIGIN), surface: 'plastic',
  joint: {
    type: 'slide', axis: [-SLIDE_UP[0], 0, -SLIDE_UP[1]], range: [0, SLIDE.carriageTravelM],
    spring: { stiffness: SLINGSHOT.stiffness, ref: -SLINGSHOT.preload }, damping: SLINGSHOT.damping,
  },
  actuator: { channel: 'aux', kind: 'winch', motor: WINCH_MOTOR, spool: i(M.bands.winchString.spoolRadius) },
  boxes: (() => {
    const c = sub(TRAY_CORNER, CARRIAGE_ORIGIN), t = 0.04, w = TRAY.width / 2;
    const front = add(c, SLIDE_N, TRAY.floorDepth), top = add(c, SLIDE_UP, TRAY.wallHeight);
    return [
      plate(front, c, 0, w, t, t / 2),   // floor (on the fingers, perpendicular to the slide; top face on c..front)
      plate(top, c, 0, w, t, -t / 2),    // wall (in the slide plane; front face on c..top)
    ];
  })(),
  mass: SLINGSHOT.mass,
};

// ---------------------------------------------------------------------------------------------------------------------
// Spec
// ---------------------------------------------------------------------------------------------------------------------
/** Cradle tilt at the top stop (degrees, + tips its front down; the visual's 'cradle' joint). Zero-ish for most of the
 *  travel (quartic in the arm angle: 1 deg at 1 rad), so stowed it receives bags level; at the top the bag slides off
 *  the slick front edge onto the L4 platform even when the momentum throw falls short. PHYSICS TUNED. */
export const CRADLE_TIP = { deg: 20 };

/** Arm rubber bands: torsion spring on the crank (N·m/rad), zero-force angle above the top stop. PHYSICS TUNED. */
export const ARM_BANDS = { stiffness: 0.08, refDeg: 115 };
const ARM_TOP_DEG = ARM_M.armRangeDeg[1];

/** Drive: Smart Motor velocity control while driven, brake mode when the sticks are released (robotControl
 *  DriveControl). Both wheels of a side share one gear train (coupled 1:1 in `couplings`). */
export const ROBOHIVE_DRIVE = { velocityGain: 6, velocityI: 40, brakeGain: 12, deadband: 0.02, holdBelow: 0.5, holdStiffness: 20, maxSpeed: 0.95 };

export const ROBOHIVE_PHYSICS: DriveSpec = {
  id: 'robohive',
  chassis: { mass: 1.35, boxes: CHASSIS_BOXES },
  wheels: Object.entries(M.wheels).map(([name, p]) => ({
    name, side: p[1] > 0 ? 'left' as const : 'right' as const, omni: true, omniModel: 'rollers' as const,
    pos: [i(p[0]), i(p[1]), i(p[2])] as V3, radius: i(M.wheelRadius), width: i(M.wheelWidth), motor: WHEEL_MOTOR, mass: 0.045,
  })),
  arm: {
    pivot: v3(SHAFT),
    axis: [0, 1, 0],
    range: [0, ARM_TOP_DEG],
    boxes: both((s) => plate([0, 0], sub(D0, SHAFT), s * LY.crank, 0.12, 0.5)),
    mass: 0.04,
    motor: geared(5), // 12T -> 60T
    spring: { stiffness: ARM_BANDS.stiffness, ref: ARM_BANDS.refDeg },
    damping: 0.01,
    softZoneDeg: [12, 0],
  },
  rollers: ROLLERS,
  mechanisms: [RAMP_BODY, CHUTE_BODY, COUPLER_D, BLUE, COUPLER_E, CRADLE_BODY, CARRIAGE],
  drive: ROBOHIVE_DRIVE,
  steeringScale: 0.62,
  autoLoadDwell: 0.36,
  cleanLaunch: true,
  conveyor: {
    roller: 'c1', pitchRadius: i(SPR_R),
    path: [...FOOT_PTS, RAMP_TOP].map((p) => [i(p[0]), i(p[1])] as [number, number]),
    // stowed: up the cradle's lip, then the paddles rounding the upper sprocket carry the bag on back over the cradle
    lip: { points: [CONVEYOR.exitEdge, [CONVEYOR.exitEdge[0] - 0.15, CONVEYOR.exitEdge[1]]].map((p) => [i(p[0]), i(p[1])] as [number, number]), armBelow: 3 * DEG },
    trayReleaseOverrun: i(0.6),
    band: [i(-0.2), i(1.6)], halfWidth: i(RAMP_HALF_W), gain: 9, maxForce: 3,
    sprockets: { centres: [LOW].map((p) => [i(p[0]), i(p[1])] as [number, number]), reach: i(CONV.paddles.flapReach + BAG_T / 2) },
  },
  couplings: [
    // drive gear trains: front and rear wheel of a side turn together
    { joint: 'wheel:lr', to: 'wheel:lf', ratio: 1 },
    { joint: 'wheel:rr', to: 'wheel:rf', ratio: 1 },
    { joint: 'arm:d', to: 'arm', ratio: -1 },
    { joint: 'arm:blue', to: 'arm', ratio: 1 },
    { joint: 'arm:e', to: 'arm', ratio: -1 },
    // cradle level, tipping forward near the top stop: tilt = c4 arm^4 (CRADLE_TIP)
    { joint: 'cradle', to: 'arm', ratio: 0, poly: [0, 0, CRADLE_TIP.deg * DEG / (ARM_M.armRange[1] ** 4)] },
    ...CONVEYOR.wheels.filter((w) => w.name !== 'c1').map((w) => ({ joint: `roller:${w.name}`, to: 'roller:c1', ratio: w.ratio })),
  ],
  intakeDefault: 1,
  armPresetsDeg: { stow: 0, L1: ARM_TOP_DEG, L2: ARM_TOP_DEG, L3: ROBOHIVE_L3_ARM_DEG, top: ARM_TOP_DEG },
};

/** Arm angles (degrees): stowed (receives bags from the conveyor), clear of the tray route / slingshot launch path,
 * top stop (L4 throw). */
export const ROBOHIVE_ROUTE = { stowDeg: 0, trayArmDeg: 50, topDeg: ARM_TOP_DEG };

/** Preload: yellow bag in the stowed cradle, lying across the robot (4 in side along Y), against the back lip. */
export const ROBOHIVE_PRELOAD = {
  pos: [i(M.cradle.floorX[0] + CRADLE.thick + 1.55), 0, i(CRADLE.floorZ + 0.58)] as [number, number, number],
  yawDeg: 90,
};

/** Key layout (inches) for tests and tuning. */
export const ROBOHIVE = {
  ramp: { lip: RAMP_LIP, top: RAMP_TOP, len: RAMP_LEN, dir: RAMP_D, normal: RAMP_N, foot: FOOT_PTS },
  slide: { bottom: SLIDE_BOTTOM, top: SLIDE_TOP, up: SLIDE_UP, travelM: SLIDE.carriageTravelM },
  tray: { corner: TRAY_CORNER, depth: TRAY.floorDepth },
  cradle: { pivot: CRADLE_PIVOT, floorX: M.cradle.floorX, floorZ: CRADLE.floorZ },
  arm: { shaft: SHAFT, tower: TOWER, topDeg: ARM_TOP_DEG },
  envelope: M.envelope,
};
