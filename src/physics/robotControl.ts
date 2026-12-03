// Robot motor control: turns a RobotCommand into actuator torques every physics step.
//
// Each VEX IQ Smart Motor is modelled as a current-limited DC motor at its (geared) output:
//     torque = clamp(stall * (cmd - w / wFree), -stall, +stall)
// i.e. full stall torque at zero speed, zero torque at free speed, and back-EMF braking (a shorted motor) at cmd = 0.
// Gear ratios are already folded into each MotorDef. On top of that, like the real motor's closed-loop velocity
// control, a backdriven motor can't run faster than its commanded speed (|cmd| * wFree, or wFree at cmd = 0): any
// excess speed in the commanded direction gets an extra braking torque proportional to the excess, still capped at
// stall. Without it gravity would drive the lowering arm to ~1.5x free speed.
// The arm uses the Smart Motor's hold mode when its buttons are released: a PD loop on the angle captured at release
// plus a small integral (removes the gravity droop, like the motor's built-in hold), output capped at stall torque. It
// holds on either side of vertical (Flop's arm flips over the back to 170 deg); a driven arm slows down near both ends
// of its range like a programmed soft limit (per spec: ArmDef.softZoneDeg). Mechanism motors on the 'arm' channel get
// the same hold.
//
// Command channels: wheels follow left/right, rollers with motors follow intake (or RollerDef.channel), the arm follows
// arm, mechanism actuators follow their MechActuatorDef.channel (e.g. RoboHive's slingshot winch on aux). While the
// driver's intake command is 0, spec.intakeDefault is used instead (RoboHive's conveyor always runs) as long as
// `autoIntake` is on (the match runner can switch it off outside the running match).
//
// Winch (MechActuatorDef.kind 'winch', a string on a spool pulling a slide joint toward +): the string is a one-sided
// stop on the joint, at `stop` (the joint's lower range limit, moved at runtime through model.jnt_range): the joint
// can't go below the stop (string taut), but can move above it (string slack). Channel > 0 reels the string in at the
// geared motor's speed for the current string tension (band spring force), leading the joint by at most WINCH.lead,
// so a jammed mechanism stalls instead of being crushed. 0 = motor brake: the stop stays put (holds the mechanism
// wound). < 0 releases: the stop drops to the bottom of the range and the springs fire the mechanism.
//
// Usage: const rc = new RobotController(sim.mj, sim.model, sim.data, spec); sim.beforeStep = () => rc.applyStep();
// then rc.setCommand(commandFromInput(input)) each frame. Build a new controller whenever the model is reloaded.
import type { DriverInput } from '../types';
import type { CommandChannel, MotorDef, RobotCommand, RobotPhysicsSpec } from '../robots/types';
import { driveMix } from '../input';

const RPM = (2 * Math.PI) / 60;
const DEG = Math.PI / 180;
const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
const clamp1 = (v: number) => clamp(Number.isFinite(v) ? v : 0, -1, 1);

/** Arm hold tuning: output torque gains (kp N·m/rad, ki N·m/(rad·s), kd N·m·s/rad), stick deadband.
 *  parkedBand: hold angles within this of the bottom stop (rad) count as parked; parkedPush: max downward torque
 *  there, as a fraction of stall (gravity alone keeps the arm on the stop). softZone: within this of either end of
 *  the range (rad) a driven arm slows down (to softMin of the command at the stop), like a programmed soft limit, so
 *  it doesn't slam the hard stops (a flipped arm slamming the top stop rocked the robot onto its back wheels). */
export const ARM_HOLD = { deadband: 0.05, kp: 100, ki: 600, kd: 4, parkedBand: 0.03, parkedPush: 0.05, softZone: 0.26, softMin: 0.15 };

/** Speed limiter: extra braking gain as a multiple of the DC back-EMF gain (stall / wFree), and the stability cap on
 *  the total explicit velocity gain as a fraction of joint inertia / timestep. */
export const SPEED_LIMIT = { gain: 20, maxGainDt: 0.6 };

/** Winch: channel deadband, and how far (m) the string may lead its joint while reeling in. */
export const WINCH = { deadband: 0.05, lead: 0.003 };

/**
 * Opt-in drive control (a spec field `drive`, see DriveSpec): the Smart Motor's own closed-loop modes on the drive
 * wheels instead of the plain DC model.
 *  - velocity: the motor tracks |cmd| x free speed with a P loop of `velocityGain` x the DC back-EMF gain (capped
 *    for stability like SPEED_LIMIT), so both sides run at the commanded speed whatever their load (a plain DC
 *    motor slows down under load, and an all-omni robot then curves).
 *  - brake: with the stick released (|cmd| < deadband) the motor actively stops the wheel (Smart Motor brake mode):
 *    braking torque `brakeGain` x the back-EMF gain (same stability cap), up to stall. Plain back-EMF braking let
 *    RoboHive coast ~4 in after a full-speed stop and spin on ~70 deg after a turn.
 */
export interface DriveControl {
  velocityGain: number; velocityI: number; brakeGain: number; deadband: number;
  /** Maximum commanded wheel speed as a fraction of the motor’s free speed. */
  maxSpeed?: number;
  /** wheel speed (rad/s) below which a released wheel holds its angle, and the hold stiffness (stall torques per rad) */
  holdBelow: number; holdStiffness: number;
}

/**
 * Opt-in paddle conveyor (a spec field `conveyor`): MuJoCo has no chains, and friction rollers standing in for
 * paddles let a bag slip (RoboHive's bags crawled up at ~half chain speed and stalled at the bends). Real paddles
 * PUSH the bag: any bag whose centre lies in the paddles' channel (within `band` above the path the bags ride on, and
 * |y| <= halfWidth) is driven along that path at the chain speed (roller joint speed x pitchRadius) by a force on the
 * bag (velocity loop `gain` N/(m/s) plus the bag's weight along the path, capped at `maxForce` N). The reaction goes
 * onto the chassis and, as torque, onto the conveyor motor's roller joint, so a loaded chain slows down like the real
 * one. `lip` extends the path while the arm is below `lip.armBelow` rad (RoboHive's stowed cradle lip).
 * All lengths in metres, robot frame (x, z).
 */
export interface ConveyorDrive {
  roller: string;
  pitchRadius: number;
  path: [number, number][];
  lip?: { points: [number, number][]; armBelow: number };
  /** How far the paddles push past the ramp edge before a bag drops into the tray. */
  trayReleaseOverrun?: number;
  band: [number, number];
  halfWidth: number;
  gain: number;
  maxForce: number;
  /** sprocket axes (x, z) and the paddles' reach: a bag centre within `reach` of an axis is swept along by the paddles
   *  rounding that sprocket at their speed there (sprocket speed x its distance from the axis), not the chain's */
  sprockets?: { centres: [number, number][]; reach: number };
}
/** A spec that opts into DriveControl / ConveyorDrive. */
export type DriveSpec = RobotPhysicsSpec & { drive?: DriveControl; conveyor?: ConveyorDrive };

interface ConveyorSeg { ax: number; az: number; dx: number; dz: number; len: number; lip: boolean }

/** DC motor torque at the output shaft (no speed limiter). */
export function dcMotorTorque(motor: MotorDef, cmd: number, omega: number): number {
  const wFree = motor.freeRpm * RPM;
  return clamp(motor.stallTorque * (cmd - omega / wFree), -motor.stallTorque, motor.stallTorque);
}

/**
 * Smart Motor torque: DC motor plus the built-in speed limit. `limitGain` (N·m·s/rad) brakes any speed beyond
 * |cmd| * wFree in the commanded direction (beyond wFree either way when cmd = 0).
 */
export function smartMotorTorque(motor: MotorDef, cmd: number, omega: number, limitGain: number): number {
  const wFree = motor.freeRpm * RPM;
  const s = motor.stallTorque;
  let tau = clamp(s * (cmd - omega / wFree), -s, s);
  const dir = cmd !== 0 ? Math.sign(cmd) : Math.sign(omega);
  const excess = dir * omega - (cmd !== 0 ? Math.abs(cmd) : 1) * wFree;
  if (excess > 0) tau = clamp(tau - dir * limitGain * excess, -s, s);
  return tau;
}

/** A motor-driven joint. `spool` converts a slide's metres to motor radians (1 for hinges). */
interface Channel { act: number; dof: number; qadr: number; motor: MotorDef; limitGain: number; spool: number }
/** Hold-mode state of one arm-channel joint. */
interface Hold { hold: number | null; holdI: number; lo: number; hi: number; soft: [number, number] }
interface Winch { name: string; jnt: number; dof: number; qadr: number; motor: MotorDef; spool: number; lo0: number; hi: number; stop: number; channel: CommandChannel; body: number }
/** A bag: the free-jointed centre segment (`root`), the dofs of its whole tree, and the bodies/geoms of its segments. */
interface BagTree { root: number; freeDof: number; dofs: number[]; geoms: Set<number> }

export class RobotController {
  readonly bodies: { chassis: number; arm?: number; wheels: Record<string, number>; rollers: Record<string, number>; mech: Record<string, number> };
  private cmd: RobotCommand = { left: 0, right: 0, arm: 0, intake: 0 };
  private wheels: (Channel & { side: 'left' | 'right'; hold: number | null; vi: number })[] = [];
  private arm?: Channel & Hold;
  private rollers: (Channel & { channel: CommandChannel })[] = [];
  private mechMotors: (Channel & { channel: CommandChannel; hold?: Hold })[] = [];
  private winches: Winch[] = [];
  /** apply spec.intakeDefault while the intake command is 0 (switch off when the robot is disabled) */
  autoIntake = true;
  /** Wind the slingshot whenever the L3 preset is active and the release dwell has elapsed. */
  autoLoad = false;
  private releaseDwell = 0;
  /** after a release: wind back down by itself once the dwell has elapsed (spec.autoLoadDwell), until fully wound */
  private rearm = false;
  private trayBag?: BagTree;
  private trayStableFor = 0;
  private trayReady = false;
  private traySample = 0;
  /** Bag has settled relative to the wound carriage; first contact alone is not a safe shot. */
  get readySlingshot() { return this.trayReady && this.loadedSlingshot; }

  private sampleTray(w: Winch) {
    if (!this.spec.cleanLaunch) return;
    this.traySample += this.dt;
    if (this.traySample < .01 - 1e-9) return;
    const sample = this.traySample; this.traySample = 0;
    const bag = this.data.qpos[w.qadr] >= w.hi - .002 ? [...this.bagsOnBody(w.body)][0] : undefined;
    if (bag !== this.trayBag || !bag) {
      this.trayBag = bag; this.trayStableFor = 0; this.trayReady = false;
    }
    if (!bag || this.trayReady) return;
    const d = this.data, chassis = this.model.jnt_dofadr[this.model.body_jntadr[this.bodies.chassis]];
    const relativeSpeed = Math.hypot(...[0, 1, 2].map(k => d.qvel[bag.freeDof + k] - d.qvel[chassis + k]));
    const spin = Math.hypot(...[3, 4, 5].map(k => d.qvel[bag.freeDof + k]));
    // The root can stop while the flexible ends are still folding into the tray.
    const flexSpeed = Math.max(0, ...bag.dofs.filter(k => k >= bag.freeDof + 6).map(k => Math.abs(d.qvel[k])));
    this.trayStableFor = relativeSpeed < .08 && spin < 1 && flexSpeed < .5 ? this.trayStableFor + sample : 0;
    this.trayReady = this.trayStableFor >= .75 - 1e-9;
  }
  get loadedSlingshot(): boolean {
    const winch = this.winches[0];
    return !!winch && this.data.qpos[winch.qadr] >= winch.hi - 0.002 && this.bagsOnBody(winch.body).size > 0;
  }

  /** Read-only mechanism feedback; "ready" requires both a wound carriage and a bag. */
  get slingshotState(): 'ready' | 'settling' | 'winding' | 'released' | 'empty' | 'unavailable' {
    const w = this.winches[0];
    if (!w) return 'unavailable';
    const wound = this.data.qpos[w.qadr] >= w.hi - 0.002;
    if (wound) return this.bagsOnBody(w.body).size > 0 ? (this.trayReady ? 'ready' : 'settling') : 'empty';
    const manual = this.value(w.channel);
    const winding = manual >= WINCH.deadband || (this.autoIntake && (this.autoLoad || this.rearm)
      && this.releaseDwell === 0 && Math.abs(manual) < WINCH.deadband);
    return winding ? 'winding' : 'released';
  }

  private bagsOnBody(body: number): Set<BagTree> {
    const touching = new Set<BagTree>();
    // Acquire the WASM-backed view once for this scan, not twice per contact.
    const bodyIds = this.model.geom_bodyid, vec = this.data.contact;
    const n = vec.size();
    for (let k = 0; k < n; k++) {
      const c = vec.get(k)!;
      const g1 = c.geom1, g2 = c.geom2;
      c.delete?.();
      const bag = bodyIds[g1] === body ? this.geomBag.get(g2) : bodyIds[g2] === body ? this.geomBag.get(g1) : undefined;
      if (bag) touching.add(bag);
    }
    vec.delete?.();
    return touching;
  }

  /** spec.cleanLaunch: the stroke in progress (bags seen on the carriage, last velocity before the stop) */
  private launch?: { bags: Set<BagTree>; v: [number, number, number]; since?: number; corrected: Set<BagTree> };
  private bagTrees: BagTree[] = [];
  private geomBag = new Map<number, BagTree>();
  /** shots fired (counts releases); lets UIs and tests see a shot happened */
  shots = 0;
  private dt: number;
  private jointAdr = new Map<string, number>();
  private conv?: { cfg: ConveyorDrive; dof: number; segs: ConveyorSeg[]; bags: { body: number; dof: number; mass: number }[]; applied: Map<number, number> };

  constructor(private mj: any, private model: any, private data: any, readonly spec: RobotPhysicsSpec) {
    const p = `robot:${spec.id}`;
    const id = (type: 'BODY' | 'JOINT' | 'ACTUATOR', name: string) => {
      const objType = mj.mjtObj[`mjOBJ_${type}`].value;
      const i = mj.mj_name2id(model, objType, name);
      if (i < 0) throw new Error(`RobotController: no ${type.toLowerCase()} "${name}" in model`);
      return i;
    };
    const channel = (name: string, motor: MotorDef, spool = 1): Channel => {
      const j = id('JOINT', name);
      return { act: id('ACTUATOR', name), dof: model.jnt_dofadr[j], qadr: model.jnt_qposadr[j], motor, limitGain: -1, spool };
    };
    const mechs = spec.mechanisms ?? [];
    this.bodies = {
      chassis: id('BODY', `${p}:chassis`),
      arm: spec.arm ? id('BODY', `${p}:arm`) : undefined,
      wheels: Object.fromEntries(spec.wheels.map((w) => [w.name, id('BODY', `${p}:wheel:${w.name}`)])),
      rollers: Object.fromEntries(spec.rollers.map((r) => [r.name, id('BODY', `${p}:roller:${r.name}`)])),
      mech: Object.fromEntries(mechs.map((b) => [b.name, id('BODY', `${p}:${b.name}`)])),
    };
    this.wheels = spec.wheels.map((w) => ({ ...channel(`${p}:wheel:${w.name}`, w.motor), side: w.side, hold: null, vi: 0 }));
    const range = model.jnt_range; // radians / metres after compile
    const soft = (deg?: [number, number]): [number, number] => (deg ? [deg[0] * DEG, deg[1] * DEG] : [ARM_HOLD.softZone, ARM_HOLD.softZone]);
    if (spec.arm) {
      const j = id('JOINT', `${p}:arm`);
      this.arm = { ...channel(`${p}:arm`, spec.arm.motor), hold: null, holdI: 0, lo: range[2 * j], hi: range[2 * j + 1], soft: soft(spec.arm.softZoneDeg) };
    }
    this.rollers = spec.rollers.filter((r) => r.motor).map((r) => ({ ...channel(`${p}:roller:${r.name}`, r.motor!), channel: r.channel ?? 'intake' }));
    for (const b of mechs) {
      if (!b.joint || !b.actuator) continue;
      const a = b.actuator, name = `${p}:${b.name}`;
      const spool = b.joint.type === 'slide' ? a.spool ?? 1 : 1;
      if (a.kind === 'winch') {
        if (b.joint.type !== 'slide') throw new Error(`RobotController: winch ${b.name} must drive a slide joint`);
        const j = id('JOINT', name);
        const lo0 = b.joint.range ? b.joint.range[0] : -1, hi = b.joint.range ? b.joint.range[1] : 1;
        range[2 * j] = lo0; // a reloaded model may carry a moved stop
        this.winches.push({ name: b.name, jnt: j, dof: model.jnt_dofadr[j], qadr: model.jnt_qposadr[j], motor: a.motor, spool, lo0, hi, stop: lo0, channel: a.channel, body: id('BODY', name) });
        continue;
      }
      const ch = channel(name, a.motor, spool);
      let hold: Hold | undefined;
      if (a.channel === 'arm') {
        const j = id('JOINT', name);
        hold = { hold: null, holdI: 0, lo: range[2 * j], hi: range[2 * j + 1], soft: soft() };
      }
      this.mechMotors.push({ ...ch, channel: a.channel, hold });
    }
    for (let j = 0; j < model.njnt; j++) {
      const nm: string = mj.mj_id2name(model, mj.mjtObj.mjOBJ_JOINT.value, j) ?? '';
      if (nm.startsWith(`${p}:`)) this.jointAdr.set(nm.slice(p.length + 1), model.jnt_qposadr[j]);
    }
    this.dt = model.opt?.timestep ?? 0.002;
    if (spec.cleanLaunch) {
      const byRoot = new Map<number, BagTree>();
      for (let b = 0; b < model.nbody; b++) {
        const nm: string = mj.mj_id2name(model, mj.mjtObj.mjOBJ_BODY.value, b) ?? '';
        if (!nm.startsWith('bag:')) continue;
        let r = b;
        while (model.body_parentid[r] !== 0 && (mj.mj_id2name(model, mj.mjtObj.mjOBJ_BODY.value, model.body_parentid[r]) ?? '').startsWith('bag:')) r = model.body_parentid[r];
        let t = byRoot.get(r);
        if (!t) { const j = model.body_jntadr[r]; t = { root: r, freeDof: model.jnt_dofadr[j], dofs: [], geoms: new Set() }; byRoot.set(r, t); }
        for (let k = 0; k < model.body_dofnum[b]; k++) t.dofs.push(model.body_dofadr[b] + k);
        for (let g = 0; g < model.body_geomnum[b]; g++) { t.geoms.add(model.body_geomadr[b] + g); this.geomBag.set(model.body_geomadr[b] + g, t); }
      }
      this.bagTrees = [...byRoot.values()];
    }
    const cv = (spec as DriveSpec).conveyor;
    if (cv) {
      const segs: ConveyorSeg[] = [];
      const addPath = (pts: [number, number][], lip: boolean) => {
        for (let k = 0; k + 1 < pts.length; k++) {
          const [a, b] = [pts[k], pts[k + 1]], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
          segs.push({ ax: a[0], az: a[1], dx: (b[0] - a[0]) / len, dz: (b[1] - a[1]) / len, len, lip });
        }
      };
      addPath(cv.path, false);
      if (cv.lip) addPath([cv.path[cv.path.length - 1], ...cv.lip.points], true);
      const bags: { body: number; dof: number; mass: number }[] = [];
      for (let b = 0; b < model.nbody; b++) {
        const nm: string = mj.mj_id2name(model, mj.mjtObj.mjOBJ_BODY.value, b) ?? '';
        if (!/^bag:[^:]+$/.test(nm)) continue;
        const j = model.body_jntadr[b];
        if (j < 0 || model.jnt_type[j] !== 0) continue; // free joint on the bag's centre segment
        bags.push({ body: b, dof: model.jnt_dofadr[j], mass: model.body_subtreemass[b] });
      }
      this.conv = { cfg: cv, dof: model.jnt_dofadr[id('JOINT', `${p}:roller:${cv.roller}`)], segs, bags, applied: new Map() };
    }
  }

  setCommand(cmd: RobotCommand) {
    this.cmd = { left: clamp1(cmd.left), right: clamp1(cmd.right), arm: clamp1(cmd.arm), intake: clamp1(cmd.intake) };
    if (cmd.aux !== undefined) this.cmd.aux = clamp1(cmd.aux);
  }

  get command(): Readonly<RobotCommand> { return this.cmd; }

  /** Intake command actually applied (the driver's, or spec.intakeDefault while that is 0 and autoIntake is on). */
  get intakeCommand(): number {
    return this.cmd.intake !== 0 ? this.cmd.intake : this.autoIntake ? clamp1(this.spec.intakeDefault ?? 0) : 0;
  }

  /** Arm angle in radians (0 = stowed, + = raised). */
  get armAngle(): number { return this.arm ? this.data.qpos[this.arm.qadr] : 0; }

  /** Position of a robot joint by its name after `robot:<id>:` (radians / metres), e.g. 'carriage', 'cradle'. */
  joint(name: string): number {
    const a = this.jointAdr.get(name);
    if (a === undefined) throw new Error(`RobotController: no joint "${name}"`);
    return this.data.qpos[a];
  }

  /** Current string stop of a winch (m along its slide), e.g. how far RoboHive's slingshot is wound. */
  winchStop(name: string): number { return this.winches.find((w) => w.name === name)?.stop ?? 0; }

  private value(ch: CommandChannel): number {
    return ch === 'intake' ? this.intakeCommand : this.cmd[ch] ?? 0;
  }

  /**
   * Speed-limiter gain for a joint: SPEED_LIMIT.gain x the DC back-EMF gain, capped so the total explicit velocity
   * feedback stays well inside the integrator's stability limit for that joint's inertia (D from the LDL factor of
   * the mass matrix, valid after mj_forward / mj_step; falls back to the joint armature). Motor units (N·m·s/rad).
   */
  private limitGain(ch: Channel): number {
    if (ch.limitGain >= 0) return ch.limitGain;
    const b = ch.motor.stallTorque / (ch.motor.freeRpm * RPM);
    const dinv = this.data.qLDiagInv?.[ch.dof];
    const known = dinv > 0 && Number.isFinite(dinv); // mass matrix factored yet?
    const inertia = (known ? 1 / dinv : this.model.dof_armature[ch.dof]) * ch.spool * ch.spool;
    const k = Math.max(0, Math.min(SPEED_LIMIT.gain * b, (SPEED_LIMIT.maxGainDt * inertia) / this.dt - b));
    if (known) ch.limitGain = k; // joint inertias don't change with pose here, so compute once
    return k;
  }

  /** Smart Motor output on a channel's joint (N·m, or N for a slide). */
  private motorOut(ch: Channel, cmd: number): number {
    return smartMotorTorque(ch.motor, cmd, this.data.qvel[ch.dof] / ch.spool, this.limitGain(ch)) / ch.spool;
  }

  /** Drive wheel with DriveControl: velocity loop while driven, brake + hold when released (see DriveControl). */
  private driveOut(ch: Channel & { hold: number | null; vi: number }, cmd: number, dc: DriveControl): number {
    const s = ch.motor.stallTorque, wFree = ch.motor.freeRpm * RPM, b = s / wFree;
    const omega = this.data.qvel[ch.dof], q = this.data.qpos[ch.qadr];
    const cap = this.limitGain(ch) + b; // total explicit velocity gain the integrator tolerates for this joint
    if (Math.abs(cmd) < dc.deadband) {
      ch.vi = 0;
      // brake; once the wheel has (nearly) stopped, hold that angle so nothing creeps
      if (Math.abs(omega) > dc.holdBelow) { ch.hold = null; return clamp(-Math.min(dc.brakeGain * b, cap) * omega, -s, s); }
      if (ch.hold === null) ch.hold = q;
      return clamp(-Math.min(dc.brakeGain * b, cap) * omega - dc.holdStiffness * s * (q - (ch.hold ?? q)), -s, s);
    }
    ch.hold = null;
    const err = clamp(cmd, -(dc.maxSpeed ?? 1), dc.maxSpeed ?? 1) * wFree - omega;
    const k = Math.min(dc.velocityGain * b, cap);
    ch.vi = clamp(ch.vi + dc.velocityI * b * err * this.dt, -s, s); // integral: no steady-state speed error
    return clamp(k * err + ch.vi, -s, s);
  }

  /** Arm-channel joint: driven with a soft limit near the stops, or hold mode when released. */
  private armOut(ch: Channel, h: Hold, cmd: number): number {
    const q = this.data.qpos[ch.qadr], qd = this.data.qvel[ch.dof];
    if (Math.abs(cmd) >= ARM_HOLD.deadband) {
      h.hold = null;
      const room = cmd > 0 ? h.hi - q : q - h.lo;
      const zone = cmd > 0 ? h.soft[1] : h.soft[0];
      const c = zone > 0 ? cmd * clamp(room / zone, ARM_HOLD.softMin, 1) : cmd;
      return this.motorOut(ch, c);
    }
    const s = ch.motor.stallTorque;
    if (h.hold === null) { h.hold = clamp(q, h.lo, h.hi); h.holdI = 0; }
    const e = h.hold - q;
    h.holdI = clamp(h.holdI + ARM_HOLD.ki * e * this.dt, -s, s); // anti-windup: never more than stall
    // Parked on the bottom stop: rest on it under gravity instead of driving down into it. Pushing a stowed
    // floor-level scoop into the tiles lifted the front wheels and dragged the scoop (halved drive speed, slow turns).
    const parked = h.hold <= h.lo + ARM_HOLD.parkedBand;
    if (parked) h.holdI = Math.max(h.holdI, 0);
    return clamp(ARM_HOLD.kp * e + h.holdI - ARM_HOLD.kd * qd, parked ? -ARM_HOLD.parkedPush * s : -s, s);
  }

  /** Set actuator torques for the next mj_step. */
  applyStep() {
    const ctrl = this.data.ctrl;
    const c = this.cmd;
    const dc = (this.spec as DriveSpec).drive;
    for (const w of this.wheels) {
      const v = w.side === 'left' ? c.left : c.right;
      ctrl[w.act] = dc ? this.driveOut(w, v, dc) : this.motorOut(w, v);
    }
    for (const r of this.rollers) ctrl[r.act] = this.motorOut(r, this.value(r.channel));
    if (this.arm) ctrl[this.arm.act] = this.armOut(this.arm, this.arm, c.arm);
    for (const m of this.mechMotors) ctrl[m.act] = m.hold ? this.armOut(m, m.hold, this.value(m.channel)) : this.motorOut(m, this.value(m.channel));
    if (this.conv) this.conveyorStep();
    if (this.winches.length) {
      const range = this.model.jnt_range;
      const dwell = this.spec.autoLoadDwell ?? 0;
      this.releaseDwell = c.aux !== undefined && c.aux <= -WINCH.deadband
        ? dwell
        : Math.max(0, this.releaseDwell - this.dt);
      for (const w of this.winches) {
        this.sampleTray(w);
        const manual = this.value(w.channel);
        const q = this.data.qpos[w.qadr];
        if (manual >= WINCH.deadband || (q >= w.hi - 1e-3 && w.stop >= w.hi - 1e-3)) this.rearm = false; // the driver took over, or wound back
        const auto = this.autoIntake && (this.autoLoad || this.rearm) && this.releaseDwell === 0 && Math.abs(manual) < WINCH.deadband;
        const v = auto ? 1 : manual;
        if (this.spec.cleanLaunch) this.launchStep(w, q);
        if (v >= WINCH.deadband) {
          // reel in at the motor's speed for the present string tension (the band spring's pull)
          const tension = Math.max(0, this.model.jnt_stiffness[w.jnt] * (q - this.model.qpos_spring[w.qadr]));
          const fStall = w.motor.stallTorque / w.spool, vFree = w.motor.freeRpm * RPM * w.spool;
          const speed = v * vFree * clamp(1 - tension / fStall, 0, 1);
          w.stop = clamp(Math.min(w.stop + speed * this.dt, q + WINCH.lead), w.lo0, w.hi);
        } else if (v <= -WINCH.deadband) {
          if (w.stop > w.lo0 + 1e-3) {
            this.shots++;
            if (dwell > 0) this.rearm = true; // re-arm by itself after the shot (autoLoadDwell)
            if (this.spec.cleanLaunch) this.launch = { bags: new Set(), v: [0, 0, 0], corrected: new Set() };
          }
          w.stop = w.lo0; // string released: the bands fire the mechanism
        }
        range[2 * w.jnt] = w.stop;
      }
    }
  }

  /** spec.cleanLaunch, during a released stroke: note the bags riding the carriage and its velocity. Once it reaches
   *  the top stop, each of those bags leaves with that velocity (less the gravity since the stop) as soon as it is clear
   *  of the carriage, rigidly (no spin, segments in line). Setting it while the bag still touches the tray let the
   *  soft contact undo it in the same step. */
  private launchStep(w: Winch, q: number) {
    const L = this.launch;
    if (!L) return;
    const d = this.data, m = this.model;
    const qd = d.qvel[w.dof]; // + = winding down; the stroke runs toward -
    const touching = this.bagsOnBody(w.body);
    if (L.since === undefined) {
      for (const b of touching) L.bags.add(b);
      if (q > w.lo0 + 0.002 && qd < -0.05) {
        // the carriage's world velocity: slide axis (world) x joint speed + the chassis' own velocity
        const ax = d.xaxis, cd = m.jnt_dofadr[m.body_jntadr[this.bodies.chassis]];
        L.v = [0, 1, 2].map((r) => ax[3 * w.jnt + r] * qd + d.qvel[cd + r]) as [number, number, number];
        return;
      }
      L.since = 0; // at the stop (or the stroke stalled)
    } else L.since += this.dt;
    const g = this.model.opt?.gravity?.[2] ?? -9.81;
    for (const bag of L.bags) {
      if (touching.has(bag) && L.since < 0.05) {
        L.corrected.delete(bag);
        continue;
      }
      // Preserve first-clear-step timing, but keep watching the same carriage
      // for the existing 50 ms stroke-clearance window. Flexible ends can touch
      // the rim again after several clear samples. Only such a re-contact makes
      // the correction pending again; uninterrupted flight gets no new impulse.
      if (!L.corrected.has(bag)) {
        for (const k of bag.dofs) d.qvel[k] = 0;
        d.qvel[bag.freeDof] = L.v[0]; d.qvel[bag.freeDof + 1] = L.v[1]; d.qvel[bag.freeDof + 2] = L.v[2] + g * L.since;
        L.corrected.add(bag);
      }
      if (L.since >= 0.05) {
        L.bags.delete(bag);
        L.corrected.delete(bag);
      }
    }
    if (!L.bags.size) this.launch = undefined;
  }

  /** ConveyorDrive: push bags in the paddles' channel along the path at chain speed (see ConveyorDrive). */
  private conveyorStep() {
    const { cfg, dof, segs, bags, applied } = this.conv!;
    const d = this.data, xf: Float64Array = d.xfrc_applied, qf: Float64Array = d.qfrc_applied;
    for (const [k, v] of applied) xf[k] -= v; // undo last step's pushes (keeps anyone else's applied forces)
    applied.clear();
    const add = (k: number, v: number) => { xf[k] += v; applied.set(k, (applied.get(k) ?? 0) + v); };
    const ch = this.bodies.chassis, xp = d.xpos, xm = d.xmat;
    const cx = xp[3 * ch], cy = xp[3 * ch + 1], cz = xp[3 * ch + 2];
    const R = (r: number, c: number) => xm[9 * ch + 3 * r + c];
    const chainV = d.qvel[dof] * cfg.pitchRadius;
    const lipOn = cfg.lip ? this.armAngle < cfg.lip.armBelow : false;
    const cdof = this.model.body_dofadr[ch];
    let reaction = 0;
    const pad = cfg.band[1] / 2;
    for (const bag of bags) {
      const b = bag.body, px = xp[3 * b] - cx, py = xp[3 * b + 1] - cy, pz = xp[3 * b + 2] - cz;
      const lx = R(0, 0) * px + R(1, 0) * py + R(2, 0) * pz, ly = R(0, 1) * px + R(1, 1) * py + R(2, 1) * pz, lz = R(0, 2) * px + R(1, 2) * py + R(2, 2) * pz;
      if (Math.abs(ly) > cfg.halfWidth) continue;
      let seg: ConveyorSeg | null = null;
      for (const sg of segs) {
        if (sg.lip && !lipOn) continue;
        const t = (lx - sg.ax) * sg.dx + (lz - sg.az) * sg.dz;
        // Pad the path at bends, but release earlier if there is no cradle lip to catch the bag.
        const overrun = !lipOn && sg === segs[cfg.path.length - 2] ? cfg.trayReleaseOverrun ?? pad : pad;
        if (t < -pad || t > sg.len + overrun) continue;
        // offset along the segment's up normal (bags ride on the upper side of the path)
        const nx = sg.dx <= 0 ? sg.dz : -sg.dz, nz = sg.dx <= 0 ? -sg.dx : sg.dx;
        const h = (lx - sg.ax) * nx + (lz - sg.az) * nz;
        if (h >= cfg.band[0] && h <= cfg.band[1]) { seg = sg; break; }
      }
      if (!seg) continue;
      let target = lipOn && chainV > 0 ? 0.98 * chainV : chainV;
      if (cfg.sprockets) {
        for (const [sx, sz] of cfg.sprockets.centres) {
          const rho = Math.hypot(lx - sx, lz - sz);
          if (rho <= cfg.sprockets.reach && Math.abs(d.qvel[dof] * rho) > Math.abs(target)) target = d.qvel[dof] * rho;
        }
      }
      // path direction in the world, bag velocity relative to the chassis
      const wx = R(0, 0) * seg.dx + R(0, 2) * seg.dz, wy = R(1, 0) * seg.dx + R(1, 2) * seg.dz, wz = R(2, 0) * seg.dx + R(2, 2) * seg.dz;
      const v = d.qvel, vRel = (v[bag.dof] - v[cdof]) * wx + (v[bag.dof + 1] - v[cdof + 1]) * wy + (v[bag.dof + 2] - v[cdof + 2]) * wz;
      // paddles only push (a bag running ahead of its paddle just slides until the paddle catches up)
      const f = clamp(cfg.gain * (target - vRel) + bag.mass * 9.81 * wz, target >= 0 ? 0 : -cfg.maxForce, cfg.maxForce);
      // The stowed intake guides an off-centre bag inward while the paddles carry it up the ramp.
      // Limit the lateral force to the available paddle traction; reversing releases the bag.
      const lateralSpeed = (v[bag.dof] - v[cdof]) * R(0, 1)
        + (v[bag.dof + 1] - v[cdof + 1]) * R(1, 1) + (v[bag.dof + 2] - v[cdof + 2]) * R(2, 1);
      const guide = lipOn && chainV > 0.02 && Math.abs(ly) > 0.009
        ? clamp(-bag.mass * (85 * ly + 12 * lateralSpeed), -0.3 * Math.abs(f), 0.3 * Math.abs(f))
        : 0;
      const pushX = f * wx + guide * R(0, 1), pushY = f * wy + guide * R(1, 1), pushZ = f * wz + guide * R(2, 1);
      add(6 * b, pushX); add(6 * b + 1, pushY); add(6 * b + 2, pushZ);
      // reaction on the chassis at the bag's position: force + moment about the chassis CoM
      const ip = d.xipos, rx = xp[3 * b] - ip[3 * ch], ry = xp[3 * b + 1] - ip[3 * ch + 1], rz = xp[3 * b + 2] - ip[3 * ch + 2];
      const fx = -pushX, fy = -pushY, fz = -pushZ;
      add(6 * ch, fx); add(6 * ch + 1, fy); add(6 * ch + 2, fz);
      add(6 * ch + 3, ry * fz - rz * fy); add(6 * ch + 4, rz * fx - rx * fz); add(6 * ch + 5, rx * fy - ry * fx);
      reaction += f * cfg.pitchRadius;
    }
    // the chain's load on the conveyor motor (replaces last step's)
    qf[dof] += (this.convLoad ?? 0) - reaction;
    this.convLoad = reaction;
  }
  private convLoad?: number;

  /** Forget the captured arm hold angle (e.g. after a reset); the next hold step captures the current angle. */
  resetHold() {
    if (this.arm) this.arm.hold = null;
    for (const m of this.mechMotors) if (m.hold) m.hold.hold = null;
  }
}

/** Driver mapping: arcade drive on the left stick, R-Up/R-Down = arm up/down, L-Up/L-Down = intake in/out,
 *  E-Up/E-Down = aux (+1 / -1). */
export function commandFromInput(input: DriverInput, steeringScale?: number): RobotCommand {
  const turn = input.leftX;
  const d = driveMix(steeringScale === undefined ? input : {
    ...input,
    leftX: turn * steeringScale * (0.55 + 0.45 * Math.abs(turn)),
  }, 'arcade');
  return {
    left: d.left,
    right: d.right,
    arm: (input.rUp ? 1 : 0) - (input.rDown ? 1 : 0),
    intake: (input.lUp ? 1 : 0) - (input.lDown ? 1 : 0),
    aux: (input.eUp ? 1 : 0) - (input.eDown ? 1 : 0),
  };
}
