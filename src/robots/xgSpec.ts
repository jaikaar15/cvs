// XG Bot physics, from the user's Blender build (xgbotvexiq/blender/xgbot.py v5 + xgbot_robot.blend). Joint pivots,
// axes and mechanism geometry come from xgModel.json (scripts/xg-model/joints.py dumps them from the build), and the
// collision boxes are the real parts' extents measured in the .blend, so physics and model line up.
//
// How it plays:
//  - 4 omni wheels, each on its own Smart Motor geared 36T -> 12T (3:1 up), tank drive.
//  - Pneumatic claw at the front (Lemon VEX claw): both jaws on one valve. L-Up closes (cylinders extend), L-Down
//    opens. The cylinders push all the time, so a closed claw keeps squeezing the bag.
//  - Flip arm (R-Up / R-Down): the claw arm swings from the floor (claw level on the tiles) up and back over the robot
//    to the drop pose above the catapult basket, 190 deg of travel. It starts folded up there (start size 17.4 in).
//  - Catapult: a long tray pivoting high at the back. A winch rope cocks it (E-Up winds); E-Down taps the ratchet
//    back and rubber bands fire it up. With the pneumatic gate across (L4 mode) the arm stops level; with the gate
//    swung clear (L3 mode, F-Down toggles) it swings on to the 42 deg stop.
//  - Differential PTO: the claw arm and the winch share two motors (diff 1 -> chain -> arm, diff 2 -> ratchet ->
//    winch), so flipping and winding at the same time each get half.
//  - F-Up: load macro (runner.ts) — grip, flip into the catapult, open, flip back down.
//
// Joint conventions here (MuJoCo):
//  - arm: 0 = folded up at the drop pose (design angle 145 deg), -190 deg = claw on the floor (design -45 deg).
//  - jawL / jawR: + opens (as in the build); 0 = pads parallel on a 3 in bag, -37 deg links meet, +31.5 deg open.
//  - cata: 0 = cocked (design -33 deg, the build pose); -33 deg = level (L4 gate); -75 deg = the L3 stop (42 deg).
import { IN } from '../types';
import { BAG } from '../physics/bag';
import type { BoxDef, MechBodyDef, MotorDef, V3 } from './types';
import { SMART_MOTOR } from './flopSpec';
import type { DriveSpec } from '../physics/robotControl';
import XG from './xgModel.json';

const i = (v: number) => v * IN;
const DEG = Math.PI / 180;
type P3 = readonly number[];

/** design flip angles (deg, from +X toward +Z) */
export const XG_CLAW = { restDeg: XG.claw.restDeg, dropDeg: XG.claw.dropDeg };
/** arm joint (deg): 0 at the drop pose, -SWEEP on the floor */
export const XG_ARM_SWEEP = XG.claw.dropDeg - XG.claw.restDeg; // 190
/** catapult joint (deg) for each stop */
export const XG_CATA = { cocked: 0, level: XG.cata.cockedDeg - XG.cata.levelDeg, l3: XG.cata.cockedDeg - XG.cata.l3StopDeg }; // 0, -33, -75

// ---------------------------------------------------------------------------------------------------------------------
// helpers (inches in, metres out)
// ---------------------------------------------------------------------------------------------------------------------
/** box from min/max corners (inches) */
const span = (lo: P3, hi: P3, pitch?: number): BoxDef => ({
  pos: [i((lo[0] + hi[0]) / 2), i((lo[1] + hi[1]) / 2), i((lo[2] + hi[2]) / 2)],
  half: [i((hi[0] - lo[0]) / 2), i((hi[1] - lo[1]) / 2), i((hi[2] - lo[2]) / 2)],
  ...(pitch ? { pitch } : {}),
});
const both = (f: (s: number) => BoxDef): BoxDef[] => [f(1), f(-1)];
/** rotate a design point (inches, robot frame) about a Y-axis pivot by `deg` in the xz plane (from +X toward +Z) */
function rotXZ(p: P3, pivot: P3, deg: number): [number, number, number] {
  const c = Math.cos(deg * DEG), s = Math.sin(deg * DEG), x = p[0] - pivot[0], z = p[2] - pivot[2];
  return [pivot[0] + c * x - s * z, p[1], pivot[2] + s * x + c * z];
}

// ---------------------------------------------------------------------------------------------------------------------
// Motors
// ---------------------------------------------------------------------------------------------------------------------
/** one Smart Motor per wheel, 36T -> 12T: 360 rpm, a third of the torque */
const WHEEL_MOTOR: MotorDef = { freeRpm: SMART_MOTOR.freeRpm * 3, stallTorque: SMART_MOTOR.stallTorque / 3 };
/** a differential housing with both motors on it: their torques add, speed = the motors' average */
const HOUSING: MotorDef = { freeRpm: SMART_MOTOR.freeRpm, stallTorque: 2 * SMART_MOTOR.stallTorque };
/** claw arm: diff-1 ring 36T -> 36T output -> sprocket -> chain -> sprocket on the arm. The build reference chains 16T
 *  to 32T (2:1, 60 rpm); geared 1:1 here (120 rpm) for a flip twice as quick, with torque to spare for claw + bag. */
const ARM_MOTOR: MotorDef = { freeRpm: HOUSING.freeRpm, stallTorque: HOUSING.stallTorque };
/** winch: diff-2 ring 36T -> 36T clutch shaft -> 36T swing gear -> 48T winch (4:3) */
const WINCH_MOTOR: MotorDef = { freeRpm: HOUSING.freeRpm * 36 / 48, stallTorque: HOUSING.stallTorque * 48 / 36 };
/** string on the 0.53 in spool, ~7.2 in from the catapult pivot (the rope runs almost straight down from the tip) */
const ROPE = { spool: XG.cata.spoolR, lever: 7.2 };
/** VEX IQ 2x pitch cylinder on the jaw lever (~20 N at ~0.88 in of lever): constant torque while pressurized */
const CYLINDER: MotorDef = { freeRpm: 600, stallTorque: 0.45 };

// ---------------------------------------------------------------------------------------------------------------------
// Chassis (robot frame, measured part extents from the .blend, inches)
// ---------------------------------------------------------------------------------------------------------------------
const CHASSIS_BOXES: BoxDef[] = [
  ...both((s) => span([-7.5, s > 0 ? 3.0 : -3.25, 0.76], [7.5, s > 0 ? 3.25 : -3.0, 1.74])),      // inner rails
  ...both((s) => span([-7.5, s > 0 ? 4.75 : -5.0, 0.76], [7.5, s > 0 ? 5.0 : -4.75, 1.74])),      // outer rails
  span([-7.5, -3.0, 1.75], [8.0, 3.0, 1.99]),                                                      // cross plates
  ...both((s) => span([-4.5, s > 0 ? 1.0 : -3.0, 0.75], [4.5, s > 0 ? 3.0 : -1.0, 1.75])),        // drive motors
  ...both((s) => span([5.0, s > 0 ? 2.75 : -3.0, 0.75], [6.0, s > 0 ? 3.0 : -2.75, 8.75])),       // front towers
  span([5.5, -2.5, 3.76], [7.5, 2.5, 4.0]),                                                        // Brain shelf
  span([5.75, -1.5, 4.0], [7.67, 1.5, 8.2]),                                                       // Brain
  span([0.5, -2.25, 2.0], [4.5, 2.25, 9.0]),                                                       // PTO tower
  ...both((s) => span([2.25, s > 0 ? 1.5 : -3.48, 2.26], [3.25, s > 0 ? 3.48 : -1.5, 4.5])),      // PTO motors
  span([-2.5, -2.25, 4.6], [-0.5, 2.25, 9.0]),                                                     // winch + plates
  ...both((s) => span([-8.5, s > 0 ? 2.25 : -2.5, 8.0], [1.5, s > 0 ? 2.5 : -2.25, 9.0])),        // overhang beams
  ...both((s) => span([-8.5, s > 0 ? 2.0 : -2.25, 7.5], [-7.5, s > 0 ? 2.25 : -2.0, 14.5])),      // catapult posts
  ...both((s) => span([-7.5, s > 0 ? 2.26 : -3.95, 5.2], [-3.0, s > 0 ? 3.95 : -2.26, 9.5])),     // tanks, PCU, pump
  span([-7.0, 2.25, 12.0], [-3.0, 4.5, 13.3]),                                                     // gate bracket + plate
];

// ---------------------------------------------------------------------------------------------------------------------
// Claw arm: authored at the design rest pose (claw on the floor), turned up by the sweep to the joint's 0 (drop pose)
// ---------------------------------------------------------------------------------------------------------------------
const PIVOT = XG.claw.pivot;
/** design rest-pose box (robot frame, inches) -> arm frame at joint 0 (origin at the pivot) */
function armBox(lo: P3, hi: P3, pitch = 0): BoxDef {
  const c = rotXZ([(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2], PIVOT, XG_ARM_SWEEP);
  return { pos: [i(c[0] - PIVOT[0]), i(c[1]), i(c[2] - PIVOT[2])],
    half: [i((hi[0] - lo[0]) / 2), i((hi[1] - lo[1]) / 2), i((hi[2] - lo[2]) / 2)], pitch: pitch - XG_ARM_SWEEP };
}
/** the 2x16 arm beams: 8 in along the arm from 3.5 in past the pivot (design angle -45) */
const ARM_BEAM = (() => {
  const a = [Math.cos(XG.claw.restDeg * DEG), Math.sin(XG.claw.restDeg * DEG)];
  const c = [PIVOT[0] + 3.5 * a[0], PIVOT[2] + 3.5 * a[1]];
  return (y: number) => armBox([c[0] - 4, y - 0.12, c[1] - 0.5], [c[0] + 4, y + 0.12, c[1] + 0.5], -XG.claw.restDeg);
})();
const ARM_BOXES: BoxDef[] = [
  ARM_BEAM(3.61), ARM_BEAM(-3.61),
  armBox([9.5, -3.0, 1.66], [10.49, 3.0, 1.9]),                                      // claw spine (blue 2x12)
  ...[1, -1].map((s) => armBox([9.5, s > 0 ? 3.0 : -3.24, 1.91], [10.49, s > 0 ? 3.24 : -3.0, 4.9])), // end walls
  armBox([10.5, -1.0, 0.67], [10.74, 1.0, 1.66]),                                    // palm plate (back-stop)
];

/** a jaw: hinge on its link pivot, frame turned with the arm so boxes and axis stay in design rest-pose axes */
function jaw(side: 'L' | 'R'): MechBodyDef {
  const g = XG.claw.geo[side], L0 = g.L0, s = g.s;
  const at = rotXZ(L0, PIVOT, XG_ARM_SWEEP);
  // pads + link + lever (design rest pose, relative to the link pivot)
  const lo = [10.0 - L0[0], (s > 0 ? 1.5 : -2.0) - L0[1], 0.18 - L0[2]], hi = [12.99 - L0[0], (s > 0 ? 2.0 : -1.5) - L0[1], 1.16 - L0[2]];
  return {
    name: `jaw${side}`, parent: 'arm', pos: [i(at[0] - PIVOT[0]), i(at[1]), i(at[2] - PIVOT[2])], pitch: -XG_ARM_SWEEP,
    joint: { type: 'hinge', axis: [0, 0, s], range: [-XG.claw.closeStopDeg, 31.5], damping: 0.004, armature: 0.0004 },
    boxes: [span(lo, hi)], mass: 0.02, surface: 'pad',
    actuator: { channel: 'intake', kind: 'pneumatic', motor: CYLINDER, sign: -1, startState: -1 },
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// Catapult: tray body in the arm's own axes (X along the arm from the pivot, Z = the tray's top normal), cocked pose
// ---------------------------------------------------------------------------------------------------------------------
/** Rubber bands as a torsion spring that goes slack 3 deg past the level (L4) stop, like real bands reaching their
 *  natural length: an L4 shot and an L3 shot get the same push, the L3 stroke just coasts on to its stop. PHYSICS
 *  TUNED (tests/xg-match.test.ts): the L4 lob lands 9 in behind the chassis centre (robot 8-11 in out from the post);
 *  the L3 shot scores from 31-38 in out. */
/** Where an L4 lob comes down, measured (tests/xg-match.test.ts): at platform height, this far straight behind the
 *  chassis centre (inches); about +-1 in of scatter. Robot 8-11 in in front of the post lands on the platform. Drives
 *  the in-game aim marker (green within 2.8 in of the post). */
export const XG_L4_THROW_IN = 9.0;
/** Where an L3 shot (gate clear) lands, measured the same way: this far behind the chassis centre (inches). The robot
 *  scores L3 from 31-38 in out from the L3 centre, i.e. the landing spot within ~3.5 in of it. */
export const XG_L3_THROW_IN = 34.5;
export const XG_BANDS = { stiffness: 3.8, refDeg: -36 };
const SHEET_END_IN = 8, END_PLATE_IN = 9;
const CATA: MechBodyDef = {
  name: 'cata', parent: 'chassis', pos: [i(XG.cata.pivot[0]), 0, i(XG.cata.pivot[2])], pitch: -XG.cata.cockedDeg,
  joint: {
    type: 'hinge', axis: [0, 1, 0], range: [XG_CATA.l3, XG_CATA.cocked],
    spring: { stiffness: XG_BANDS.stiffness, ref: XG_BANDS.refDeg, slack: true }, damping: 0.003,
    // the gate and the L3 stop are a shaft with rubber collars: a hard stop, not the default soft limit
    solrefLimit: [0.004, 1],
    // once the bag is away the arm settles instead of rocking (about critically damped for the empty arm)
    emptyDamping: 0.03,
  },
  actuator: { channel: 'aux', kind: 'winch', motor: WINCH_MOTOR, spool: ROPE.spool / ROPE.lever, startWound: true },
  boxes: [
    ...both((s) => span([-1.0, s * XG.cata.armY - 0.12, -0.5], [9.0, s * XG.cata.armY + 0.12, 0.5])),   // 2x20 side beams
    span([2.0, -1.5, -0.15], [SHEET_END_IN, 1.5, -0.09]),                                                          // clear sheet floor
    span([END_PLATE_IN, -2.0, -0.5], [END_PLATE_IN + .24, 2.0, 1.5]),                                     // end plate
  ],
  mass: 0.09, surface: 'plastic',
};

// ---------------------------------------------------------------------------------------------------------------------
// L4 gate: a swing gate on a vertical shaft over the catapult arm, worked by a 2x cylinder (retracted 2.0 in = gate
// across, L4; extended 3.0 in = swung clear, L3). Joint 0 = across; + swings it clear.
// ---------------------------------------------------------------------------------------------------------------------
/** gate swing angle (deg from its across pose) for a cylinder pin-to-pin length (in), from the build's linkage */
export function xgGateAngle(length: number): number {
  const { G0, B } = XG.gate;
  const len = (phi: number) => Math.hypot(G0[0] - Math.cos(phi) - B[0], G0[1] - Math.sin(phi) - B[1]);
  let lo = -Math.PI / 2, hi = 0;
  for (let k = 0; k < 60; k++) { const mid = (lo + hi) / 2; if (len(mid) < length) lo = mid; else hi = mid; }
  return ((lo + hi) / 2 + Math.PI / 2) / DEG;
}
export const XG_GATE_OPEN_DEG = xgGateAngle(3.0);
/** gate beam centre height: 0.5 in above the gate plate (13.30) plus half the beam */
const GATE_Z = 13.30 + 0.5 + 0.12;
const GATE: MechBodyDef = {
  name: 'gate', parent: 'chassis', pos: [i(XG.gate.G0[0]), i(XG.gate.G0[1]), i(GATE_Z)],
  joint: { type: 'hinge', axis: [0, 0, 1], range: [0, XG_GATE_OPEN_DEG], damping: 0.002 },
  // the 1x6 gate beam pointing across the catapult (-Y) in L4
  boxes: [span([-0.25, -2.75, -0.12], [0.25, 0.25, 0.12])], mass: 0.01,
  actuator: { channel: 'aux2', kind: 'pneumatic', motor: { freeRpm: 600, stallTorque: 0.08 }, sign: 1, startState: -1 },
};

/** where the pads squeeze a bag (design rest pose, xgbot.py claw(): 3.0 in side between the pads, long side forward,
 *  against the palm plate, lying flat), in the arm's frame at joint 0 */
const CLAW_SEAT = (() => {
  const sp = XG.claw.spine, rest = [sp[0] + 0.75 + 0.005 + 1.95, 0, 0.55];
  const c = rotXZ(rest, PIVOT, XG_ARM_SWEEP);
  const h = (-XG_ARM_SWEEP * DEG) / 2; // the arm frame at 0 is the rest pose turned 190 deg about -Y
  return { pos: [i(c[0] - PIVOT[0]), i(c[1]), i(c[2] - PIVOT[2])], quat: [Math.cos(h), 0, Math.sin(h), 0] };
})();

export const XG_DRIVE = { velocityGain: 6, velocityI: 40, brakeGain: 12, deadband: 0.02, holdBelow: 0.5, holdStiffness: 20, maxSpeed: 0.95 };

export const XG_PHYSICS: DriveSpec = {
  id: 'xg',
  chassis: { mass: 1.2, boxes: CHASSIS_BOXES },
  wheels: (['LF', 'LB', 'RF', 'RB'] as const).map((n) => ({
    name: n.toLowerCase(), side: n[0] === 'L' ? 'left' as const : 'right' as const, omni: true, omniModel: 'rollers' as const,
    pos: [i(n[1] === 'F' ? XG.drive.axlesX[1] : XG.drive.axlesX[0]), i(n[0] === 'L' ? XG.drive.wheelY : -XG.drive.wheelY), i(XG.drive.axleZ)] as V3,
    radius: i(1.253), width: i(0.75), motor: WHEEL_MOTOR, mass: 0.045,
  })),
  arm: {
    pivot: [i(PIVOT[0]), 0, i(PIVOT[2])],
    // The pads are at pickup height at the CAD rest angle. Driving past it
    // digs the jaws into the tiles and lifts the front wheels off the floor.
    range: [-XG_ARM_SWEEP, 0],
    // Brake before the loaded arm reaches the basket. Stopping in the last
    // six degrees lets a swinging flap drive through the thin sheet.
    boxes: ARM_BOXES, mass: 0.2, motor: ARM_MOTOR, damping: 0.01, softZoneDeg: [50, 55],
  },
  rollers: [],
  mechanisms: [jaw('L'), jaw('R'), CATA, GATE],
  // At the full swing stop allow 1/8 in for the folded edge of the bag
  // against the end plate. Calibrated on the L3 lane with both load paths.
  winchGate: { winch: 'cata', gate: 'gate', extendedDeg: XG_CATA.l3, retractedDeg: XG_CATA.level,
    sheetEnd: i(SHEET_END_IN), extendedSeatInset: i(.125) },
  drive: XG_DRIVE,
  // 360 rpm wheels on their own motors spin it ~550 deg/s at full stick; drivers get Flop's ~250 deg/s
  steeringScale: 0.3,
  cleanLaunch: true,
  // the bag leaves from flat on the tray (0.75 in up), however its plates were bouncing at the stop
  launchSeat: 0.75 * IN,
  maxLaunchRadius: i(END_PLATE_IN) - BAG.len / 2,
  differentialPto: true,
  // the catapult winds itself back down 0.4 s after every shot (auto reload)
  autoLoadDwell: 0.4,
  // a bean bag squishes into the Lemon claw's pads; the sim bag is rigid plates, so the grip is held for it
  // (with the soft 'pad' jaws the claw already holds most bags by itself; this catches the ones a real bag's squash would)
  // Parallel pads at 0° are three inches apart. Clear the fabric before releasing.
  gripAssist: { jaws: ['jawL', 'jawR'], holder: 'arm', stiffness: 300, damping: 6, maxForce: 5, seat: CLAW_SEAT, releaseDeg: 5 },
  // keys 1-3: claw down to the floor (pickup); 4: up to the drop pose; 0: folded up (start / drop pose)
  armPresetsDeg: { stow: 0, L1: -XG_ARM_SWEEP, L2: -XG_ARM_SWEEP, L3: -XG_ARM_SWEEP, top: 0 },
};

/** Preload in the cocked catapult tray (robot frame), long side along the tray; dropped a little and lets it settle. */
export const XG_PRELOAD = { pos: [i(XG.cata.bagRest[0]), 0, i(XG.cata.bagRest[2] + 1.0)] as [number, number, number], yawDeg: 0 };
