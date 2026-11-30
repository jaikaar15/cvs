// Flop (2026-27 VIQRC hero bot) physical layout. Robot frame per src/robots/types.ts. Arm collision boxes come straight
// from the instruction parts (src/robots/flopParts.ts); the chassis boxes sit where its heavy parts are; the intake
// tray/scoop and roller are physics-tuned (see FLOP_INTAKE). Stowed envelope ~15.3 x 10.3 x 5.25 in (passes under the
// barrier rail), inside the 11 x 20 x 15 in start box.
import { IN } from '../types';
import type { BoxDef, MotorDef, RobotPhysicsSpec } from './types';
import { FLOP_MEASURED, FLOP_PARTS, type FlopPart } from './flopParts';

/** VEX IQ Smart Motor at the shaft: ~120 rpm free, ~0.414 N·m stall. */
export const SMART_MOTOR: MotorDef = { freeRpm: 120, stallTorque: 0.414 };
const geared = (ratio: number): MotorDef => ({ freeRpm: SMART_MOTOR.freeRpm / ratio, stallTorque: SMART_MOTOR.stallTorque * ratio });

const i = (v: number) => v * IN;

/**
 * Drivetrain from the instructions (steps 91-97 / 118-124): one Smart Motor per side turns a 16T sprocket, chained to
 * 8T sprockets on both wheel axles -> 2:1 speed-up, wheels at 240 rpm (~0.8 m/s on 2.5 in wheels). The side's motor
 * torque (halved by the speed-up) is modelled on the rear traction wheel; the front omni rolls freely, because the
 * physics omni is a low-friction roller that can't transmit drive (see robotMjcf.ts).
 */
export const DRIVE_RATIO = 0.5; // wheel turns 2x the motor
const DRIVEN: MotorDef = { freeRpm: SMART_MOTOR.freeRpm / DRIVE_RATIO, stallTorque: SMART_MOTOR.stallTorque * DRIVE_RATIO };
const FREE_ROLLING: MotorDef = { freeRpm: SMART_MOTOR.freeRpm / DRIVE_RATIO, stallTorque: 0.002 };

/** Key dimensions shared by physics and visuals (inches in comments). */
export const FLOP = {
  railY: i(4.25),              // chassis side rails (2x beams) centre line
  wheelY: i(4.25),             // wheel centre plane, between the inner and outer side rails (instructions: ±4.25 in)
  front: { x: i(2.0), r: i(1.25), w: i(0.7) },  // 200 mm travel omni wheels (2.5 in) — instructions step 102/129
  rear: { x: i(-5.0), r: i(1.25), w: i(0.7) },  // 200 mm travel tyre on 64 mm hub (2.5 in)
  pivot: [i(-6.4), 0, i(4.0)] as [number, number, number], // arm pivot (60T gear axle), FLOP_MEASURED
  armSlopeDeg: 6,              // stowed arm spine/rails slope down toward the intake
  armLen: i(12.5),             // pivot to the front end of the arm's outer rails, along the arm
};

/** Chassis-frame point (inches) at the stowed pose -> arm-frame position (metres). The arm frame is the chassis frame
 *  shifted to the pivot (unrotated at 0 deg), so arm boxes below are authored where they sit on the stowed robot. */
const armAt = (x: number, y: number, z: number): [number, number, number] => [i(x) - FLOP.pivot[0], i(y), i(z) - FLOP.pivot[2]];

/**
 * Intake (PHYSICS TUNED around FLOP_MEASURED; chassis-frame inches at the stowed pose). A bag enters between the side
 * plates, is pushed up the tray's sloped front by the robot driving in, gripped by the roller and pulled back against
 * the back stop, where it rides clear of the floor, pinched between tray and roller.
 *  - tray: one plate sloping up ~7 deg from the lip (x 6.8, contact surface just below floor level) to the back stop
 *    (x 1.5, 0.6 in up; a 4 in bag held against it is >= 0.12 in off the floor). It reaches the floor, so robotMjcf
 *    treats it as a scoop (contact surface inset 4 mm): bags slide on without a lip and it never drags on the tiles.
 *    One plate, so there is no step between ramp and tray in either direction.
 *    (The real tray, plastic sheets on 1x12 beams, starts 0.3 in up at x 5.8: fine for a squashy bag, not a rigid one.)
 *  - roller: centre as measured (5.23, 0, 2.2); its collision radius is the flaps' working radius (~1.05 in: flaps fold
 *    when they squeeze a bag) rather than the 1.6 in tip radius, so it pinches a held bag by 0.1 in.
 */
const ROLLER_MEASURED = FLOP_MEASURED.rollers.low.pos; // arm frame, inches
const TRAY = {
  lipX: 6.8, backX: 1.5, backTop: 0.6, lipTop: -0.8 / 25.4, pinch: 0.1,
  rollerX: ROLLER_MEASURED[0] + FLOP_MEASURED.pivot[0], rollerZ: ROLLER_MEASURED[2] + FLOP_MEASURED.pivot[2],
};
const TRAY_SLOPE = Math.atan2(TRAY.backTop - TRAY.lipTop, TRAY.lipX - TRAY.backX);
/** Height (in) of the tray's contact surface at chassis x (stowed). */
const trayAt = (x: number) => TRAY.lipTop + (TRAY.lipX - x) * Math.tan(TRAY_SLOPE);
export const FLOP_INTAKE = {
  ...TRAY,
  slopeDeg: (TRAY_SLOPE * 180) / Math.PI,
  trayAt,
  /** roller collision radius: touches a 1.1 in bag lying on the tray under it, minus the pinch */
  rollerR: TRAY.rollerZ - (trayAt(TRAY.rollerX) + 1.1 / Math.cos(TRAY_SLOPE) - TRAY.pinch),
};

/** Where the yellow preload sits (robot frame, metres): on the tray against the back stop, lying lengthwise (the
 *  intake's 2x7 side beams leave a 3.5 in wide channel, so a bag only fits with its 3 in side across). */
export const FLOP_PRELOAD = { pos: [i(TRAY.backX + 2.05), 0, i(trayAt(TRAY.backX + 2.05) + 0.62)] as [number, number, number], yawDeg: 0 };

/** Tray plate: pitched box whose (inset 4 mm) contact surface follows trayAt(). */
function trayBox(): BoxDef {
  const a = TRAY_SLOPE, inset = 4 / 25.4, thick = 5.5 / 25.4;
  const topLip = TRAY.lipTop + inset / Math.cos(a); // actual top face height at the lip
  const halfLen = (TRAY.lipX - TRAY.backX) / Math.cos(a) / 2;
  const cx = TRAY.lipX - halfLen * Math.cos(a) - (thick / 2) * Math.sin(a);
  const cz = topLip + halfLen * Math.sin(a) - (thick / 2) * Math.cos(a);
  return { pos: armAt(cx, 0, cz), half: [i(halfLen), i(2.28), i(thick / 2)], pitch: (a * 180) / Math.PI };
}

/** Part sizes (inches, native part axes) from public/models/parts/index.json `sizeIn`; proc:motor2 is flopVisual's
 *  stand-in box. The 60T gear (2.58 in) is the square inscribed in it, so the box never pokes past the drawn gear. */
const PART_SIZE_IN: Record<string, [number, number, number]> = {
  '228-2500-030': [9.99, 0.99, 0.24],  // 2x20 beam
  '228-2500-025': [4.99, 0.99, 0.24],  // 2x10 beam
  '228-2500-022': [3.49, 0.99, 0.24],  // 2x7 beam
  '228-2500-036': [4.99, 1.49, 0.24],  // 3x10 plate
  '228-2500-065': [0.25, 0.25, 0.98],  // 1x pitch standoff
  '228-2500-067': [0.25, 0.25, 1.48],  // 2x pitch standoff
  '228-2500-1061': [0.25, 0.24, 4.48], // 8x pitch standoff
  '228-2500-170': [0.43, 0.25, 0.31],  // mini standoff connector
  '228-2500-220': [0.99, 0.49, 1.48],  // double 2x wide corner connector
  '228-2500-215': [1.82, 1.82, 0.25],  // 60 tooth gear, inscribed square
  'proc:motor2': [2.24, 1.99, 0.99],   // Smart Motor
};
/** Arm parts that are NOT collision boxes: the tray (6x6 / 6x12 plastic sheets on two 1x12 beams) is replaced by the
 *  functional floor-level scoop trayBox() — a rigid bag can't climb a tray whose front edge sits 0.3 in up. */
const TRAY_PARTS = new Set(['228-2500-2711', '228-2500-2712', '228-2500-011']);
/** Highest point of any stowed collision box (inches): clears the barrier rail. */
export const FLOP_MAX_STOWED_TOP = 5.25;

/** One FLOP_PARTS entry (arm frame, inches) -> an oriented collision box. Rotations are X then Y then Z about fixed
 *  axes (as in flopVisual's quatOf); every arm part's rotation keeps one native axis on +-Y, so it is a box + pitch. */
export function partBox(p: FlopPart): BoxDef {
  const size = PART_SIZE_IN[p.part];
  if (!size || p.rot.length !== 3) throw new Error(`partBox: no size/euler for ${p.part}`);
  const [rx, ry, rz] = p.rot.map((d) => (d * Math.PI) / 180);
  const Rx = [[1, 0, 0], [0, Math.cos(rx), -Math.sin(rx)], [0, Math.sin(rx), Math.cos(rx)]];
  const Ry = [[Math.cos(ry), 0, Math.sin(ry)], [0, 1, 0], [-Math.sin(ry), 0, Math.cos(ry)]];
  const Rz = [[Math.cos(rz), -Math.sin(rz), 0], [Math.sin(rz), Math.cos(rz), 0], [0, 0, 1]];
  const mul = (A: number[][], B: number[][]) => A.map((r) => [0, 1, 2].map((c) => r[0] * B[0][c] + r[1] * B[1][c] + r[2] * B[2][c]));
  const R = mul(Rz, mul(Ry, Rx));
  const col = (k: number) => [R[0][k], R[1][k], R[2][k]];
  const ky = [0, 1, 2].reduce((best, k) => (Math.abs(col(k)[1]) > Math.abs(col(best)[1]) ? k : best), 0);
  if (Math.abs(col(ky)[1]) < 0.999) throw new Error(`partBox: ${p.part} is not a pitch-only rotation`);
  const [ka, kb] = [0, 1, 2].filter((k) => k !== ky);
  const kx = Math.abs(col(ka)[0]) >= Math.abs(col(kb)[0]) ? ka : kb, kz = kx === ka ? kb : ka;
  let v = col(kx);
  if (v[0] < 0) v = v.map((x) => -x);
  const pitch = (Math.atan2(-v[2], v[0]) * 180) / Math.PI;
  let half: [number, number, number] = [size[kx] / 2, size[ky] / 2, size[kz] / 2];
  let pos: [number, number, number] = [...p.pos];
  // keep the stowed collision top under FLOP_MAX_STOWED_TOP (trim the box's upper end along its local Z)
  const t = (pitch * Math.PI) / 180;
  const top = FLOP_MEASURED.pivot[2] + pos[2] + half[0] * Math.abs(Math.sin(t)) + half[2] * Math.cos(t);
  if (top > FLOP_MAX_STOWED_TOP) {
    const d = (top - FLOP_MAX_STOWED_TOP) / Math.cos(t);
    half = [half[0], half[1], half[2] - d / 2];
    pos = [pos[0] - (d / 2) * Math.sin(t), pos[1], pos[2] - (d / 2) * Math.cos(t)];
  }
  return { pos: [i(pos[0]), i(pos[1]), i(pos[2])], half: [i(half[0]), i(half[1]), i(half[2])], pitch };
}

/** Collision boxes for the real arm parts (spine 2x20 pair + 60T gears, outer 2x20 rails at y ±2.125, cross beams,
 *  standoffs, 2x7 intake side beams, 3x10 intake plates at y ±2.375, intake motor), one oriented box per part. */
export const FLOP_ARM_PART_BOXES: BoxDef[] = FLOP_PARTS.filter((p) => p.body === 'arm' && !TRAY_PARTS.has(p.part)).map(partBox);

export const FLOP_PHYSICS: RobotPhysicsSpec = {
  id: 'flop',
  chassis: {
    // PHYSICS TUNED (was 0.95): Brain, battery, 3 Smart Motors, AI Vision, structure; mass is spread by box volume,
    // so the boxes below sit where the heavy parts are (FLOP_PARTS) to put the CoM ~3 in ahead of the rear axle
    mass: 1.0,
    boxes: [
      // side rails: inner (y ±3.25) and outer (y ±5.0) rail per side, wheels run between them
      { pos: [i(-1.25), i(5.0), i(1.25)], half: [i(6.25), i(0.125), i(0.5)] },     // left outer rail
      { pos: [i(-1.25), i(3.25), i(1.25)], half: [i(6.25), i(0.125), i(0.5)] },    // left inner rail
      { pos: [i(-1.25), i(-3.25), i(1.25)], half: [i(6.25), i(0.125), i(0.5)] },   // right inner rail
      { pos: [i(-1.25), i(-5.0), i(1.25)], half: [i(6.25), i(0.125), i(0.5)] },    // right outer rail
      { pos: [i(-2.3), 0, i(0.95)], half: [i(3.7), i(2.0), i(0.12)] },             // base plates (end at x 1.4, behind the tray)
      { pos: [i(-0.8), 0, i(2.25)], half: [i(2.2), i(1.5), i(1.0)] },              // Brain + battery
      { pos: [i(-3.13), i(2.625), i(1.75)], half: [i(1.12), i(0.5), i(1.0)] },     // left drive motor
      { pos: [i(-3.13), i(-2.625), i(1.75)], half: [i(1.12), i(0.5), i(1.0)] },    // right drive motor
      { pos: [i(-6.77), i(-1.35), i(1.5)], half: [i(1.12), i(0.5), i(1.0)] },      // arm motor
      { pos: [i(-6.4), i(1.25), i(2.6)], half: [i(0.5), i(0.25), i(1.6)] },        // arm pivot towers (top 4.2 in)
      { pos: [i(-6.4), i(-1.25), i(2.6)], half: [i(0.5), i(0.25), i(1.6)] },
      { pos: [i(-7.9), 0, i(1.25)], half: [i(0.6), i(3.5), i(0.5)] },              // rear cross member / bumper (back at x -8.5)
    ],
  },
  wheels: (['left', 'right'] as const).flatMap((side) => {
    const y = side === 'left' ? FLOP.wheelY : -FLOP.wheelY;
    return [
      { name: `${side}-front`, side, omni: true, pos: [FLOP.front.x, y, FLOP.front.r], radius: FLOP.front.r, width: FLOP.front.w, motor: FREE_ROLLING, mass: 0.045 },
      { name: `${side}-rear`, side, omni: false, pos: [FLOP.rear.x, y, FLOP.rear.r], radius: FLOP.rear.r, width: FLOP.rear.w, motor: DRIVEN, mass: 0.045 },
    ];
  }),
  arm: {
    pivot: FLOP.pivot,
    // stow (0) is the bottom stop; the arm flips over the top to score behind the robot
    range: [0, 170],
    mass: 0.22, // PHYSICS TUNED: plastic beams/plates, standoffs and the intake Smart Motor (roller adds 0.03 kg)
    motor: geared(10), // motor 24T -> 48T (compound with 12T) -> 60T on the arm axle = 10:1 (FLOP_MEASURED)
    boxes: [
      // sloped tray / floor-level scoop (FLOP_INTAKE): first and lowest arm box (src/modes/assist.ts relies on that)
      trayBox(),
      // back stop at the rear of the tray
      { pos: armAt(TRAY.backX - 0.05, 0, 1.25), half: [i(0.05), i(1.7), i(0.95)] },
      // everything else: the real arm parts from the build instructions
      ...FLOP_ARM_PART_BOXES,
    ],
  },
  // one powered roller with rubber flaps (FLOP_MEASURED centre); fills the gap between the 3x10 plates
  rollers: [
    { name: 'low', on: 'arm', pos: armAt(TRAY.rollerX, 0, TRAY.rollerZ), radius: i(FLOP_INTAKE.rollerR), length: i(4.4), motor: SMART_MOTOR },
  ],
};
