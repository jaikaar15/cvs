// Robot -> MJCF. Builds the chassis (free joint) with child bodies for wheels, arm, rollers and any extra mechanism
// bodies from a RobotPhysicsSpec, plus the matching <actuator> block (and an <equality> block for joint couplings).
// Names follow src/robots/types.ts so the referee and renderer can find things.
//
// Collision filtering: every robot gets a "slot" (0..6). Its geoms use contype = its own bit and conaffinity = field/bag
// bit (1) | every OTHER robot's bit, so a robot never collides with itself but does collide with the field, bags and
// other robots (field and bag geoms use MuJoCo's default contype = conaffinity = 1).
//
// Omni wheels, two models (WheelDef.omniModel):
//  - 'slick' (default, Flop): MuJoCo friction is isotropic per contact and the contact tangent frame is world-fixed
//    (checked: a <pair> with anisotropic friction keeps tangent1 = world Y whatever the wheel's yaw), so
//    direction-dependent friction can't follow a turning wheel. The omni is a low-friction cylinder (mu 0.04,
//    `priority` so its value wins over the floor's 0.9): it rolls and slides sideways almost freely, while the rear
//    traction tyres (mu 1.3) carry the drive and side load. That is how a 2-omni / 2-traction VEX drive behaves: it
//    pivots about the middle of the traction axle when turning in place, smoothly and without the scrub/hop of a
//    4-traction skid steer. (Flop's front omnis are chained to the same motor as the rear tyres; the spec models that
//    motor on the rear tyre and lets the omni roll freely, since this omni can't transmit drive.)
//  - 'rollers' (RoboHive's all-omni drive): like the real wheel. The driven hub carries 2 staggered rows of passive
//    rollers (OMNI.rows x OMNI.perRow), each an ellipsoid on its own hinge along the wheel's tangent. Ellipsoid
//    semi-axes: b across (the roller's own radius) and a = sqrt(b R) along the tangent, which matches the curvature of
//    the wheel's outer circle R at the contact, so the rolling radius stays within ~0.2 mm of R as contact passes from
//    roller to roller. Rolling about the axle grips with the rollers' rubber friction (drive + braking); sideways the
//    contact roller just spins. The hub cylinder is mass/inertia only (no collision).
//
// Usage: worldXml(fieldXml, bags, robotXml(spec, pose, slot), robotActuatorsXml(spec)), then a RobotController per
// robot with sim.beforeStep = () => controller.applyStep(). Two robots in one world need different spec ids and slots.
// Joint couplings (spec.couplings) are MuJoCo joint equality constraints; robotActuatorsXml() closes the <actuator>
// block around them (`</actuator><equality>...</equality><actuator>`), so worldXml/runner need no changes (MJCF allows
// repeated <actuator>/<equality> sections). robotEqualityXml() returns just the equality children.
//
// Motors are torque actuators (ctrl = N·m, or N on a slide; ctrlrange = ±stall); src/physics/robotControl.ts computes
// the DC-motor torque each step. Joints get `armature` = reflected rotor inertia of the geared Smart Motor, which is
// also what keeps the explicit back-EMF damping term stable when a wheel or roller spins in the air. A 'winch'
// (one-way string) has no MuJoCo actuator: the string is a one-sided stop on its slide joint that RobotController moves
// (see robotControl.ts), so the spool's reflected inertia never slows the released mechanism.
import type { BoxDef, MechBodyDef, MotorDef, RobotPhysicsSpec, RollerDef, V3 } from '../robots/types';
import { FIELD_TRIM_BIT, HELD_BAG_BIT } from '../types';

/** Physical tuning shared by all robots built from a spec. */
export const ROBOT_MJCF = {
  /** structure (beams, plates) */
  friction: 0.9,
  /** smooth polycarbonate (ramps, trays, cradles) */
  plasticFriction: 0.35,
  /** claw pads squeezing a bean bag (MechBodyDef.surface 'pad'): the bag's beans squash around the pad, so the pad
   *  sinks into it (soft, deep contact) and it can't squirt out sideways (grippy) */
  padFriction: 1.6,
  padSolref: '0.006 1', // catch the bag before the pneumatic jaws can close through it
  padSolimp: '0.3 0.95 0.012',
  /** polished polycarbonate (MechBodyDef.surface 'slick') */
  slickFriction: 0.2,
  /** rubber traction tyres on foam tiles (grip matters most when turning in place: one rear tyre carries the turn) */
  tyreFriction: 1.3,
  tyreSolref: '0.02 1',
  /** omni wheels: low isotropic friction, see header */
  omniFriction: 0.04,
  /** intake rollers with rubber flaps: grippy and compliant */
  rollerFriction: 1.6,
  rollerSolref: '0.008 1',
  rollerSolimp: '0.7 0.95 0.005',
  rollerMass: 0.03,
  /** RollerDef.soft: long flexible flaps that give way (RoboHive's chain paddles) */
  softRollerSolref: '0.02 1',
  softRollerSolimp: '0.5 0.95 0.01',
  /** paddle-wheel flaps (long plastic intake flaps on a chain): grippy, compliant */
  paddleFriction: 0.8,
  paddleSolref: '0.012 1',
  /** reflected rotor inertia (kg m^2) of an ungeared Smart Motor output; scaled by ratio^2 for geared motors */
  motorArmature: 1.5e-4,
  /** max robots in one world (collision slots) */
  maxSlots: 7,
  /**
   * Intake scoop plates: any box whose lowest point sits below `below` (m) above the floor in the stowed pose. A rigid
   * bag can't climb onto a plate lying on a rigid floor (any convex lip presents a vertical face to the bag's edge).
   * Scoops therefore get a NEGATIVE contact margin: their contacts only push once the other geom is `inset` deep, so
   * the effective surface sits `inset` inside the box. A scoop box is authored `inset` proud of the surface bags slide
   * on and hangs into the floor by less than `inset`, so it neither drags on the floor nor presents a lip: a bag on the
   * floor slides straight onto it. (MuJoCo's `gap` attribute does not do this in 4.0; margins of both geoms add.)
   * Smooth plastic: low friction.
   */
  scoop: { below: 0.0025, inset: 0.004, friction: 0.3 },
  /** omni wheel rollers ('rollers' model): rows x rollers per row (5 per row made the contact pattern asymmetric and a
   *  parked robot crept round at ~1 deg/s; 6 doesn't), roller radius as a fraction of the wheel radius,
   *  rubber friction, share of the wheel mass in the rollers, roller hinge damping (N·m·s/rad) and armature.
   *  frictionloss (N·m): the rollers' own bearing friction / rolling resistance (a real omni's rollers don't spin
   *  freely: rolled sideways the wheel resists with ~0.3 N, so a robot doesn't keep sliding sideways after a turn);
   *  with frictionloss 0 the robot coasted and crept sideways on its rollers. */
  omni: { rows: 2, perRow: 6, rollerFrac: 0.22, friction: 1.0, rollerMassShare: 0.5, damping: 2e-5, armature: 2e-7, frictionloss: 2e-3 },
  /** joint damping (N·m·s/rad) of a roller with its own motor, and of one turned only by a coupling (a sprocket on the
   *  same chain: its damping is reflected through the coupling ratio^2 onto the driven roller) */
  rollerDamping: 0.0005, coupledRollerDamping: 0.00005,
  /** joint limit stiffness for mechanism slides (crisp end stops, e.g. a slingshot tray hitting its top stop) */
  slideSolrefLimit: '0.004 1',
  /** joint couplings (equality constraints) */
  couplingSolref: '0.004 1',
};

const n = (v: number) => (Math.abs(v) < 1e-12 ? '0' : Number(v.toFixed(6)).toString());
const v3 = (v: V3) => `${n(v[0])} ${n(v[1])} ${n(v[2])}`;
const SMART_FREE_RPM = 120;
const SMART_STALL = 0.414;
const DEG = Math.PI / 180;

/** contype/conaffinity bits for a robot slot. */
export function robotCollisionBits(slot = 0): { contype: number; conaffinity: number } {
  if (slot < 0 || slot >= ROBOT_MJCF.maxSlots) throw new Error(`robot slot ${slot} out of range`);
  const all = ((1 << ROBOT_MJCF.maxSlots) - 1) << 1; // bits 1..maxSlots
  const own = 2 << slot;
  return { contype: own, conaffinity: 1 | FIELD_TRIM_BIT | (all & ~own) };
}

const boxVolume = (b: BoxDef) => b.contactOnly ? 0 : 8 * b.half[0] * b.half[1] * b.half[2];

/** A body frame in the robot's start pose, in the XZ plane: origin (x, z) and pitch (radians about +Y). */
interface Frame2 { x: number; z: number; pitch: number }
const ROOT: Frame2 = { x: 0, z: 0, pitch: 0 };
/** Point (x, z) given in frame f -> robot frame (rotation about +Y by pitch: +X tips down for + pitch). */
const toRobot = (f: Frame2, x: number, z: number) => ({ x: f.x + x * Math.cos(f.pitch) + z * Math.sin(f.pitch), z: f.z - x * Math.sin(f.pitch) + z * Math.cos(f.pitch) });
const child = (f: Frame2, pos: V3, pitchDeg = 0): Frame2 => { const o = toRobot(f, pos[0], pos[2]); return { x: o.x, z: o.z, pitch: f.pitch + pitchDeg * DEG }; };

/** Lowest point of a box above the floor, for a body whose origin is `bodyZ` above the floor and unrotated (or in a
 *  given start-pose frame). */
export function boxBottomZ(b: BoxDef, bodyZ: number | Frame2 = 0): number {
  const f: Frame2 = typeof bodyZ === 'number' ? { x: 0, z: bodyZ, pitch: 0 } : bodyZ;
  const t = f.pitch + (b.pitch ?? 0) * DEG;
  const c = toRobot(f, b.pos[0], b.pos[2]);
  return c.z - (b.half[0] * Math.abs(Math.sin(t)) + b.half[2] * Math.abs(Math.cos(t)));
}

function boxGeoms(prefix: string, boxes: BoxDef[], mass: number, attrs: string, scoopAttrs: string, frame: Frame2): string {
  const vol = boxes.reduce((s, b) => s + boxVolume(b), 0) || 1;
  return boxes
    .map((b, k) => {
      const euler = b.pitch ? ` euler="0 ${n(b.pitch)} 0"` : '';
      const a = boxBottomZ(b, frame) < ROBOT_MJCF.scoop.below ? scoopAttrs : attrs;
      return `<geom name="${prefix}:${k}" type="box" pos="${v3(b.pos)}" size="${v3(b.half)}"${euler} mass="${n((mass * boxVolume(b)) / vol)}" ${a}/>`;
    })
    .join('\n      ');
}

/** Gear ratio of a motor relative to the bare Smart Motor (for reflected inertia). */
const ratioOf = (freeRpm: number) => SMART_FREE_RPM / freeRpm;
/** Reflected rotor inertia of a geared motor (counts ganged motors from its stall torque). */
export function motorArmature(m: MotorDef): number {
  const r = ratioOf(m.freeRpm);
  const motors = Math.max(1, Math.round(m.stallTorque / (SMART_STALL * r)));
  return ROBOT_MJCF.motorArmature * r * r * motors;
}

/** Omni roller layout for a wheel of radius R and width w (wheel frame; axle = Y): centre, tangent, semi-axes. */
export function omniRollers(R: number, w: number) {
  const o = ROBOT_MJCF.omni;
  const b = o.rollerFrac * R, a = Math.sqrt(b * R), rc = R - b;
  const out: { pos: V3; tangent: V3; b: number; a: number }[] = [];
  for (let row = 0; row < o.rows; row++) {
    const y = o.rows === 1 ? 0 : (row / (o.rows - 1) - 0.5) * (w - 2 * b);
    for (let k = 0; k < o.perRow; k++) {
      const phi = ((k + row / o.rows) / o.perRow) * 2 * Math.PI;
      out.push({ pos: [rc * Math.cos(phi), y, rc * Math.sin(phi)], tangent: [-Math.sin(phi), 0, Math.cos(phi)], b, a });
    }
  }
  return out;
}

/**
 * MJCF <body> for one robot, to go inside <worldbody>. Robot frame origin sits on the floor under the chassis centre.
 * `slot` selects the collision bits (one slot per robot in the world). Joint conventions: wheels and rollers turn about
 * +Y (wheel + = rolls forward, roller + = bottom surface moves back = intake); the arm hinge axis is -Y so its angle is
 * + when the front rises (0 = stowed). Mechanism joints use their own axes (default hinge axis -Y as well).
 */
export function robotXml(spec: RobotPhysicsSpec, pose: { x: number; y: number; yawDeg: number }, slot = 0): string {
  const id = spec.id;
  const p = `robot:${id}`;
  const { contype, conaffinity } = robotCollisionBits(slot);
  // wheels: everything, low field trim (FIELD_TRIM_BIT, the border beams) included, so they roll up over it
  const col = `contype="${contype}" conaffinity="${conaffinity}"`;
  // the rest of the robot skips the trim: a 0.3 in border passes under the chassis, and low intake parts (scoops, the
  // ramp foot) ride over it on the real robot; colliding, they dragged one side and steered a robot driving along it
  const bodyMask = (extra = 0) => `contype="${contype}" conaffinity="${(conaffinity & ~FIELD_TRIM_BIT) | extra}"`;
  const body = bodyMask();
  const structure = `${body} friction="${ROBOT_MJCF.friction} 0.005 0.0001" rgba="0.55 0.57 0.6 1"`;
  const plastic = (extra = 0) => `${bodyMask(extra)} priority="1" friction="${ROBOT_MJCF.plasticFriction} 0.005 0.0001" rgba="0.8 0.85 0.9 0.6"`;
  const slick = `${body} priority="1" friction="${ROBOT_MJCF.slickFriction} 0.005 0.0001" rgba="0.8 0.85 0.9 0.6"`;
  const pad = `${body} priority="1" friction="${ROBOT_MJCF.padFriction} 0.005 0.0001" solref="${ROBOT_MJCF.padSolref}" solimp="${ROBOT_MJCF.padSolimp}" rgba="0.9 0.3 0.3 1"`;
  const sc = ROBOT_MJCF.scoop;
  const scoop = `${body} priority="1" friction="${sc.friction} 0.005 0.0001" margin="${n(-sc.inset)}" rgba="0.75 0.75 0.78 1"`;
  const armature = (m: MotorDef) => n(motorArmature(m));

  const roller = (r: RollerDef) => {
    const arm = r.motor ? armature(r.motor) : '0';
    const mass = r.mass ?? ROBOT_MJCF.rollerMass;
    let geoms: string;
    if (r.paddles) {
      const { count, thick, hub } = r.paddles;
      const half = (r.radius - hub) / 2;
      const hubGeom = `<geom name="${p}:roller:${r.name}" type="cylinder" size="${n(hub)} ${n(r.length / 2)}" zaxis="0 1 0" mass="${n(mass * 0.4)}" contype="0" conaffinity="0" rgba="0.15 0.15 0.16 1"/>`;
      const flaps = Array.from({ length: count }, (_, k) => {
        const a = (360 * k) / count, t = a * DEG, rho = hub + half;
        return `<geom name="${p}:roller:${r.name}:${k}" type="box" pos="${n(rho * Math.cos(t))} 0 ${n(-rho * Math.sin(t))}" euler="0 ${n(a)} 0" size="${n(half)} ${n(r.length / 2)} ${n(thick / 2)}" mass="${n((mass * 0.6) / count)}"
          ${body} priority="2" friction="${ROBOT_MJCF.paddleFriction} 0.01 0.0001" solref="${ROBOT_MJCF.paddleSolref}" rgba="0.35 0.36 0.38 1"/>`;
      });
      geoms = [hubGeom, ...flaps].join('\n        ');
    } else {
      geoms = `<geom name="${p}:roller:${r.name}" type="cylinder" size="${n(r.radius)} ${n(r.length / 2)}" zaxis="0 1 0" mass="${n(mass)}"
          ${body} priority="2" friction="${ROBOT_MJCF.rollerFriction} 0.01 0.0001" solref="${r.soft ? ROBOT_MJCF.softRollerSolref : ROBOT_MJCF.rollerSolref}" solimp="${r.soft ? ROBOT_MJCF.softRollerSolimp : ROBOT_MJCF.rollerSolimp}" rgba="0.15 0.15 0.16 1"/>`;
    }
    return `
      <body name="${p}:roller:${r.name}" pos="${v3(r.pos)}">
        <joint name="${p}:roller:${r.name}" type="hinge" axis="0 1 0" armature="${arm}" damping="${r.motor ? ROBOT_MJCF.rollerDamping : ROBOT_MJCF.coupledRollerDamping}"/>
        ${geoms}
      </body>`;
  };

  const wheels = spec.wheels
    .map((w) => {
      const head = `
      <body name="${p}:wheel:${w.name}" pos="${v3(w.pos)}">
        <joint name="${p}:wheel:${w.name}" type="hinge" axis="0 1 0" armature="${armature(w.motor)}" damping="0.0005"/>`;
      if (w.omni && w.omniModel === 'rollers') {
        const o = ROBOT_MJCF.omni;
        const rollers = omniRollers(w.radius, w.width);
        const mr = (w.mass * o.rollerMassShare) / rollers.length;
        const hubR = w.radius - 2 * rollers[0].b;
        return `${head}
        <geom name="${p}:wheel:${w.name}" type="cylinder" size="${n(hubR)} ${n(w.width / 2)}" zaxis="0 1 0" mass="${n(w.mass * (1 - o.rollerMassShare))}" contype="0" conaffinity="0" rgba="0.2 0.4 0.8 1"/>${rollers
          .map((r, k) => `
        <body name="${p}:wheel:${w.name}:r${k}" pos="${v3(r.pos)}" zaxis="${v3(r.tangent)}">
          <joint name="${p}:wheel:${w.name}:r${k}" type="hinge" axis="0 0 1" damping="${o.damping}" armature="${o.armature}" frictionloss="${o.frictionloss}"/>
          <geom name="${p}:wheel:${w.name}:r${k}" type="ellipsoid" size="${n(r.b)} ${n(r.b)} ${n(r.a)}" mass="${n(mr)}"
            ${col} priority="1" friction="${o.friction} 0.005 0.0001" solref="${ROBOT_MJCF.tyreSolref}" rgba="0.1 0.1 0.1 1"/>
        </body>`).join('')}
      </body>`;
      }
      const mu = w.omni ? ROBOT_MJCF.omniFriction : ROBOT_MJCF.tyreFriction;
      const sol = w.omni ? '' : ` solref="${ROBOT_MJCF.tyreSolref}"`;
      return `${head}
        <geom name="${p}:wheel:${w.name}" type="cylinder" size="${n(w.radius)} ${n(w.width / 2)}" zaxis="0 1 0" mass="${n(w.mass)}"
          ${col} priority="1" friction="${mu} 0.005 0.0001"${sol} rgba="0.1 0.1 0.1 1"/>
      </body>`;
    })
    .join('');

  /** rollers and mechanism bodies mounted on body `parent` (frame = its start-pose frame) */
  const childrenOf = (parent: string, frame: Frame2): string => [
    ...spec.rollers.filter((r) => r.on === parent).map(roller),
    ...(spec.mechanisms ?? []).filter((b) => b.parent === parent).map((b) => mechBody(b, frame)),
  ].join('');

  const mechBody = (b: MechBodyDef, parentFrame: Frame2): string => {
    const frame = child(parentFrame, b.pos, b.pitch);
    const euler = b.pitch ? ` euler="0 ${n(b.pitch)} 0"` : '';
    let joint = '';
    if (b.joint) {
      const j = b.joint;
      const axis = j.axis ?? (j.type === 'hinge' ? [0, -1, 0] : undefined);
      if (!axis) throw new Error(`robotXml: slide joint ${b.name} needs an axis`);
      const winch = b.actuator?.kind === 'winch';
      const arm = (j.armature ?? 0) + (b.actuator && !winch ? motorArmature(b.actuator.motor) / (j.type === 'slide' ? (b.actuator.spool ?? 1) ** 2 : 1) : 0);
      const range = j.range ? ` limited="true" range="${n(j.range[0])} ${n(j.range[1])}"` : '';
      const spring = j.spring && !j.spring.slack ? ` stiffness="${n(j.spring.stiffness)}" springref="${n(j.spring.ref)}"` : '';
      const lim = j.solrefLimit ? ` solreflimit="${n(j.solrefLimit[0])} ${n(j.solrefLimit[1])}"`
        : j.type === 'slide' ? ` solreflimit="${ROBOT_MJCF.slideSolrefLimit}"` : '';
      joint = `
        <joint name="${p}:${b.name}" type="${j.type}" axis="${v3(axis as V3)}"${range}${spring}${lim} armature="${n(arm)}" damping="${n(j.damping ?? 0.005)}"/>`;
    }
    // The receiving basket is solid even before the pneumatic jaws open.
    const receiver = b.actuator?.kind === 'winch' && b.joint?.type === 'hinge';
    const attrs = b.surface === 'plastic' ? plastic(receiver ? HELD_BAG_BIT : 0)
      : b.surface === 'slick' ? slick : b.surface === 'pad' ? pad : structure;
    return `
      <body name="${p}:${b.name}" pos="${v3(b.pos)}"${euler}>${joint}
      ${boxGeoms(`${p}:${b.name}`, b.boxes, b.mass, attrs, scoop, frame)}
      ${childrenOf(b.name, frame)}
      </body>`;
  };

  let armXml = '';
  if (spec.arm) {
    const a = spec.arm;
    const frame = child(ROOT, a.pivot);
    const spring = a.spring ? ` stiffness="${n(a.spring.stiffness)}" springref="${n(a.spring.ref)}"` : '';
    // default axis -Y so that a positive angle raises the front (+X end) of the arm
    armXml = `
      <body name="${p}:arm" pos="${v3(a.pivot)}">
        <joint name="${p}:arm" type="hinge" axis="${v3(a.axis ?? [0, -1, 0])}" limited="true" range="${n(a.range[0])} ${n(a.range[1])}"${spring}
          armature="${armature(a.motor)}" damping="${n(a.damping ?? 0.01)}"/>
      ${boxGeoms(`${p}:arm`, a.boxes, a.mass, structure, scoop, frame)}
      ${childrenOf('arm', frame)}
      </body>`;
  }

  return `
    <body name="${p}:chassis" pos="${n(pose.x)} ${n(pose.y)} 0.0005" euler="0 0 ${n(pose.yawDeg)}">
      <freejoint name="${p}:chassis"/>
      ${boxGeoms(`${p}:chassis`, spec.chassis.boxes, spec.chassis.mass, structure, scoop, ROOT)}
      ${wheels}
      ${childrenOf('chassis', ROOT)}
      ${armXml}
    </body>`;
}

/** <equality> children: one joint coupling per spec.couplings entry (empty string if none). */
export function robotEqualityXml(spec: RobotPhysicsSpec): string {
  const p = `robot:${spec.id}`;
  return (spec.couplings ?? [])
    .map((c) => `<joint name="${p}:couple:${c.joint}" joint1="${p}:${c.joint}" joint2="${p}:${c.to}" polycoef="0 ${n(c.ratio)} ${(c.poly ?? [0, 0, 0]).map(n).join(' ')}" solref="${ROBOT_MJCF.couplingSolref}"/>`)
    .join('\n    ');
}

/** <actuator> children: one torque motor per driven joint, ctrl in N·m (N on slides) limited to ±stall. Joint
 *  couplings are emitted as an <equality> section in between (see header). */
export function robotActuatorsXml(spec: RobotPhysicsSpec): string {
  const p = `robot:${spec.id}`;
  const motor = (name: string, stall: number) =>
    `<motor name="${name}" joint="${name}" gear="1" ctrllimited="true" ctrlrange="${n(-stall)} ${n(stall)}"/>`;
  const motors = [
    ...spec.wheels.map((w) => motor(`${p}:wheel:${w.name}`, w.motor.stallTorque)),
    ...(spec.arm ? [motor(`${p}:arm`, spec.arm.motor.stallTorque)] : []),
    ...spec.rollers.filter((r) => r.motor).map((r) => motor(`${p}:roller:${r.name}`, r.motor!.stallTorque)),
    ...(spec.mechanisms ?? []).filter((b) => b.joint && b.actuator && b.actuator.kind !== 'winch')
      .map((b) => motor(`${p}:${b.name}`, b.actuator!.motor.stallTorque / (b.joint!.type === 'slide' ? b.actuator!.spool ?? 1 : 1))),
  ].join('\n    ');
  const eq = robotEqualityXml(spec);
  return eq ? `${motors}\n  </actuator>\n  <equality>\n    ${eq}\n  </equality>\n  <actuator>` : motors;
}
