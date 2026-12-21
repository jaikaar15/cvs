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
import { HELD_BAG_BIT, type DriverInput } from '../types';
import type { CommandChannel, MechActuatorDef, MotorDef, RobotCommand, RobotPhysicsSpec } from '../robots/types';
import { driveMix } from '../input';
import { paddleOverlap, type PaddleTrain } from './paddleContact';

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
export const WINCH = { deadband: 0.05, lead: 0.003, hingeLead: 0.02 };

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
 * A paddle chain follows the drive joint's actual angle. The envelope of
 * each flexible paddle determines when the bag can be pushed. The guide
 * plates, bag articulation, friction and release are MuJoCo contacts.
 * All lengths in metres in the chassis frame.
 */
export interface ConveyorDrive {
  roller: string;
  paddles: PaddleTrain;
  path: [number, number][];
  lip?: { points: [number, number][]; armBelow: number };
  /** How far the paddles push past the ramp edge before a bag drops into the tray. */
  trayReleaseOverrun?: number;
  band: [number, number];
  halfWidth: number;
  gain: number;
  maxForce: number;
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
interface Winch { name: string; jnt: number; dof: number; qadr: number; motor: MotorDef; spool: number; lo0: number; hi: number; stop: number; channel: CommandChannel; body: number; hinge: boolean;
  /** how close to the wound stop counts as wound (a loaded hinge sits a little into its soft limit) */
  tol: number; emptyDamping: number;
  slideRelease?: MechActuatorDef['slideRelease'] & { payingOut: boolean; drag: number } }
/** A pneumatic cylinder on a valve (MechActuatorDef kind 'pneumatic'). */
interface Pneumatic { name: string; act: number; channel: CommandChannel; torque: number; sign: number; state: 1 | -1 }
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
  private pneus: Pneumatic[] = [];
  /** slack rubber-band springs (JointSpringDef.slack), applied as joint forces each step */
  private slackSprings: { dof: number; qadr: number; k: number; ref: number; jnt: number }[] = [];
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
  /** XG's hinged ratchet is ready once the winch and basket reach the cocked stop.
   * The sliding tray also needs the bag to settle relative to the carriage. */
  get winchWound(): boolean {
    const w = this.winches[0];
    return !!w && this.data.qpos[w.qadr] >= w.hi - w.tol && (!w.hinge || w.stop >= w.hi - 1e-3);
  }

  get readySlingshot() { return (this.winches[0]?.hinge || this.trayReady) && this.loadedSlingshot; }

  private sampleTray(w: Winch) {
    this.traySample += this.dt;
    if (this.traySample < .01 - 1e-9) return;
    const sample = this.traySample; this.traySample = 0;
    const bag = this.data.qpos[w.qadr] >= w.hi - w.tol ? [...this.bagsOnBody(w.body)][0] : undefined;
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
    return this.winchWound && this.trayHasBag(winch.body);
  }
  /** a bag rests on the tray; a resting bag's contacts can blink out for a step or two, so this holds 0.2 s */
  private trayTouchAt = -1;
  private lastTrayRoot?: number;
  /** Keep the same bag identity across the brief contact gaps covered by the tray sensor. */
  get loadedBagRoot() { return this.loadedSlingshot ? this.lastTrayRoot : undefined; }
  private trayHasBag(body: number): boolean {
    const t = this.data.time;
    const bag = this.bagsOnBody(body).values().next().value;
    if (bag) {
      this.lastTrayRoot = bag.root;
      this.trayTouchAt = t;
      return true;
    }
    return this.trayTouchAt >= 0 && t - this.trayTouchAt >= 0 && t - this.trayTouchAt < 0.2;
  }

  /** Read-only mechanism feedback; "ready" requires both a wound carriage and a bag. */
  get slingshotState(): 'ready' | 'settling' | 'winding' | 'released' | 'empty' | 'unavailable' {
    const w = this.winches[0];
    if (!w) return 'unavailable';
    if (this.winchWound) return this.trayHasBag(w.body) ? (w.hinge || this.trayReady ? 'ready' : 'settling') : 'empty';
    const manual = this.value(w.channel);
    const winding = manual >= WINCH.deadband || (this.autoIntake && (this.autoLoad || this.rearm)
      && this.releaseDwell === 0 && Math.abs(manual) < WINCH.deadband);
    return winding ? 'winding' : 'released';
  }

  // Reading MuJoCo's contact list crosses the WASM boundary. Index it once
  // per physics step, lazily, for all jaws, launchers and HUD queries.
  private contactTime = -1;
  private mechanismContacts = new Map<number, Set<BagTree>>();
  private carried(bag: BagTree) {
    return (this.model.geom_contype[this.model.body_geomadr[bag.root]] & HELD_BAG_BIT) !== 0;
  }
  private bagsOnBody(body: number): ReadonlySet<BagTree> {
    const t = this.data.time;
    if (this.contactTime !== t) {
      this.contactTime = t;
      for (const set of this.mechanismContacts.values()) set.clear();
      const bodyIds = this.model.geom_bodyid, vec = this.data.contact;
      const n = vec.size();
      for (let k = 0; k < n; k++) {
        const c = vec.get(k)!;
        const g1 = c.geom1, g2 = c.geom2;
        c.delete?.();
        const mechanism = this.mechanismContacts.get(bodyIds[g1]) ?? this.mechanismContacts.get(bodyIds[g2]);
        if (!mechanism) continue;
        const bag = this.geomBag.get(g1) ?? this.geomBag.get(g2);
        // A carried bag can brush either robot's basket before release.
        if (bag && !this.carried(bag)) mechanism.add(bag);
      }
      vec.delete?.();
    }
    return this.mechanismContacts.get(body)!;
  }

  /** XG's hinged catapult tracks the bags riding the arm, the anchor and the last angular velocity. */
  private launch?: { bags: Set<BagTree>; v: [number, number, number]; since?: number;
    spin?: { w: [number, number, number]; at: [number, number, number] } };
  private bagTrees: BagTree[] = [];
  private geomBag = new Map<number, BagTree>();
  /** spec.gripAssist: the held bag, its pose in the holder's frame, last target (for its velocity), forces applied */
  private grip?: { bag: BagTree; rel: number[]; relQ: number[]; target?: number[]; vt?: number[]; lost: number };
  private gripApplied: { body: number; v: number[] }[] = [];
  /** a bag is held by spec.gripAssist */
  get gripping(): boolean { return !!this.grip; }
  get grippedRoot() { return this.grip?.bag.root; }

  /** Skills removes possessed bags without advancing the physics clock. */
  clearPossession() {
    this.releaseGrip();
    this.gripClosedFor = 0;
    this.contactTime = this.trayTouchAt = -1;
    this.lastTrayRoot = undefined;
    this.trayStableFor = this.traySample = 0;
    this.trayBag = this.launch = undefined;
    this.trayReady = false;
  }
  /** shots fired (counts releases); lets UIs and tests see a shot happened */
  shots = 0;
  private dt: number;
  private jointAdr = new Map<string, number>();
  private conv?: { cfg: ConveyorDrive; qadr: number; dof: number; segs: ConveyorSeg[]; bags: { body: number; dof: number; mass: number }[]; applied: Map<number, number> };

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
      if (b.joint?.spring?.slack) {
        const j = id('JOINT', `${p}:${b.name}`), hinge = b.joint.type === 'hinge';
        this.slackSprings.push({ dof: model.jnt_dofadr[j], qadr: model.jnt_qposadr[j], jnt: j, k: b.joint.spring.stiffness, ref: b.joint.spring.ref * (hinge ? DEG : 1) });
      }
      if (!b.joint || !b.actuator) continue;
      const a = b.actuator, name = `${p}:${b.name}`;
      const spool = b.joint.type === 'slide' || a.kind === 'winch' ? a.spool ?? 1 : 1;
      if (a.kind === 'winch') {
        const j = id('JOINT', name), hinge = b.joint.type === 'hinge';
        const toUnits = hinge ? DEG : 1; // spec ranges: degrees on hinges, metres on slides
        const lo0 = b.joint.range ? b.joint.range[0] * toUnits : -1, hi = b.joint.range ? b.joint.range[1] * toUnits : 1;
        const stop = a.startWound ? hi : lo0;
        range[2 * j] = stop; // a reloaded model may carry a moved stop
        this.winches.push({ name: b.name, jnt: j, dof: model.jnt_dofadr[j], qadr: model.jnt_qposadr[j], motor: a.motor, spool, lo0, hi, stop, channel: a.channel, body: id('BODY', name), hinge, tol: hinge ? 0.02 : 0.002,
          emptyDamping: b.joint.emptyDamping ?? 0,
          slideRelease: a.slideRelease && { ...a.slideRelease, payingOut: false, drag: 0 } });
        continue;
      }
      if (a.kind === 'pneumatic') {
        this.pneus.push({ name: b.name, act: id('ACTUATOR', name), channel: a.channel, torque: a.motor.stallTorque, sign: a.sign ?? 1, state: a.startState ?? -1 });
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
    for (const body of Object.values(this.bodies.mech)) this.mechanismContacts.set(body, new Set());
    if (this.winches.length || spec.gripAssist) {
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
      const joint = id('JOINT', `${p}:roller:${cv.roller}`);
      this.conv = { cfg: cv, qadr: model.jnt_qposadr[joint], dof: model.jnt_dofadr[joint], segs, bags, applied: new Map() };
    }
  }

  setCommand(cmd: RobotCommand) {
    this.cmd = { left: clamp1(cmd.left), right: clamp1(cmd.right), arm: clamp1(cmd.arm), intake: clamp1(cmd.intake) };
    if (cmd.aux !== undefined) this.cmd.aux = clamp1(cmd.aux);
    if (cmd.aux2 !== undefined) this.cmd.aux2 = clamp1(cmd.aux2);
    if (this.spec.differentialPto) {
      // two motors through the differentials (spec.differentialPto): each output gets the average of its motor pair
      const arm = this.cmd.arm, aux = this.cmd.aux ?? 0;
      const A = clamp1(arm - aux), B = clamp1(arm + aux);
      this.cmd.arm = (A + B) / 2;
      this.cmd.aux = (B - A) / 2;
    }
  }

  /** Is any bag touching mechanism body `name` (e.g. XG's 'jawL')? */
  bagOn(name: string): boolean {
    const b = this.bodies.mech[name];
    return b !== undefined && this.bagsOnBody(b).size > 0;
  }

  /** Valve state of a pneumatic cylinder (+1 extended, -1 retracted), e.g. XG's claw ('jawL'). */
  pneumatic(name: string): 1 | -1 { return this.pneus.find((c) => c.name === name)?.state ?? -1; }

  /** Move a winch's release stop (where a fired mechanism comes to rest, joint units), e.g. XG's L3 / L4 gate. */
  setWinchFloor(name: string, value: number) {
    const w = this.winches.find((x) => x.name === name);
    if (!w) return;
    const next = Math.min(value, w.hi);
    if (Math.abs(next - w.lo0) < 1e-9) return;
    const released = w.stop <= w.lo0 + 1e-6;
    w.lo0 = next;
    // released: the stop sits on the floor; a floor moved in over an arm already past it (gate closed after an L3
    // shot) can't push the arm back, so the stop stays at the arm until the winch winds it past the new floor
    if (released) w.stop = Math.min(w.lo0, this.data.qpos[w.qadr]);
    this.model.jnt_range[2 * w.jnt] = w.stop;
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
    for (const sp of this.slackSprings) {
      // bands pull back toward ref while stretched past it (q > ref) and go slack beyond
      this.data.qfrc_applied[sp.dof] = -sp.k * Math.max(0, this.data.qpos[sp.qadr] - sp.ref);
    }
    for (const pc of this.pneus) {
      const v = this.value(pc.channel);
      if (v >= 0.05) pc.state = 1; else if (v <= -0.05) pc.state = -1;
      ctrl[pc.act] = pc.state * pc.sign * pc.torque;
    }
    this.gripStep();
    if (this.launchGhosts.length) {
      const now = this.data.time;
      for (const gh of this.launchGhosts) if (now >= gh.until) for (const [geom, ct] of gh.saved) this.model.geom_contype[geom] = ct;
      this.launchGhosts = this.launchGhosts.filter((gh) => now < gh.until);
    }
    const gate = this.spec.winchGate;
    if (gate) this.setWinchFloor(gate.winch, (this.pneumatic(gate.gate) > 0 ? gate.extendedDeg : gate.retractedDeg) * DEG);
    if (this.conv) this.conveyorStep();
    if (this.winches.length) {
      const range = this.model.jnt_range;
      const dwell = this.spec.autoLoadDwell ?? 0;
      this.releaseDwell = c.aux !== undefined && c.aux <= -WINCH.deadband
        ? dwell
        : Math.max(0, this.releaseDwell - this.dt);
      for (const w of this.winches) {
        if (!w.hinge) this.sampleTray(w);
        // The empty-arm damper arrests the released basket. Once the ratchet
        // holds it against the cocked stop there is no swing left to damp.
        if (w.emptyDamping && w.stop < w.hi - 1e-3 && !this.bagsOnBody(w.body).size) {
          this.data.qfrc_applied[w.dof] -= w.emptyDamping * this.data.qvel[w.dof];
        }
        const manual = this.value(w.channel);
        const q = this.data.qpos[w.qadr];
        // XG keeps winding after a brief manual assist. Stopping partway
        // would leave its ratchet stuck between released and cocked.
        if ((!w.hinge && manual >= WINCH.deadband) || (q >= w.hi - w.tol && w.stop >= w.hi - 1e-3)) this.rearm = false;
        const auto = this.autoIntake && (this.autoLoad || this.rearm) && this.releaseDwell === 0 && Math.abs(manual) < WINCH.deadband;
        const v = auto ? 1 : manual;
        if (this.spec.cleanLaunch && w.hinge) this.launchStep(w, q);
        if (v >= WINCH.deadband) {
          if (w.slideRelease) w.slideRelease.payingOut = false;
          // reel in at the motor's speed for the present string tension (the band spring's pull)
          const slack = this.slackSprings.find((sp) => sp.jnt === w.jnt);
          const tension = slack ? slack.k * Math.max(0, q - slack.ref)
            : Math.max(0, this.model.jnt_stiffness[w.jnt] * (q - this.model.qpos_spring[w.qadr]));
          const fStall = w.motor.stallTorque / w.spool, vFree = w.motor.freeRpm * RPM * w.spool;
          const speed = v * vFree * clamp(1 - tension / fStall, 0, 1);
          // the string leads the joint by at most WINCH.lead (a hinge: WINCH.hingeLead rad; a loaded hinge rests a
          // little into its soft limit, further than the slide's few millimetres)
          w.stop = clamp(Math.min(w.stop + speed * this.dt, q + (w.hinge ? WINCH.hingeLead : WINCH.lead)), w.lo0, w.hi);
        } else if (v <= -WINCH.deadband) {
          if (w.stop > w.lo0 + 1e-3) {
            this.shots++;
            this.trayTouchAt = -1;
            if (w.slideRelease) w.slideRelease.payingOut = true;
            if (dwell > 0) this.rearm = true; // re-arm by itself after the shot (autoLoadDwell)
            if (this.spec.cleanLaunch && w.hinge) this.launch = { bags: new Set(), v: [0, 0, 0] };
          }
          w.stop = w.lo0; // string released: the bands fire the mechanism
        }
        range[2 * w.jnt] = w.stop;
        const slide = w.slideRelease;
        if (slide) {
          // The thin folded tray back can flex as the carriage comes to a stop. Increase the
          // allowance over the first half of the stop zone. The rigid floor remains load-bearing.
          const wall = this.model.body_geomadr[w.body] + slide.wallBox;
          const flex = clamp(2 * (1 - (q - w.lo0) / slide.stopZone), 0, 1);
          this.model.geom_margin[wall] = slide.payingOut ? -slide.flex * flex : 0;
          // Applied forces persist between steps. Replace just this spool's contribution.
          const forces = this.data.qfrc_applied;
          forces[w.dof] -= slide.drag;
          slide.drag = slide.payingOut ? -slide.payoutDrag * this.data.qvel[w.dof] : 0;
          forces[w.dof] += slide.drag;
        }
      }
    }
  }

  /** XG's hinged catapult retains its seat-based estimate of release velocity. */
  private launchStep(w: Winch, q: number) {
    const L = this.launch;
    if (!L) return;
    const d = this.data, m = this.model;
    const qd = d.qvel[w.dof]; // + = winding down; the stroke runs toward -
    const touching = this.bagsOnBody(w.body);
    if (L.since === undefined) {
      for (const b of touching) L.bags.add(b);
      if (q > w.lo0 + 0.002 && qd < -0.05) {
        // Each bag's speed depends on how far out it rides on the swinging arm.
        const ax = d.xaxis, cd = m.jnt_dofadr[m.body_jntadr[this.bodies.chassis]];
        L.v = [d.qvel[cd], d.qvel[cd + 1], d.qvel[cd + 2]];
        L.spin = { w: [0, 1, 2].map((r) => ax[3 * w.jnt + r] * qd) as [number, number, number],
          at: [0, 1, 2].map((r) => d.xanchor[3 * w.jnt + r]) as [number, number, number] };
        return;
      }
      L.since = 0; // at the stop (or the stroke stalled)
    } else L.since += this.dt;
    const g = this.model.opt?.gravity?.[2] ?? -9.81;
    const gate = this.spec.winchGate;
    // On a full swing the bag leaves at the mechanical stop. A flexible
    // corner can still touch the tray as it recoils, well after that impulse.
    const atStop = L.since === 0 && gate?.winch === w.name && Math.abs(w.lo0 - gate.extendedDeg * DEG) < 1e-6
      && q <= w.lo0 + .002;
    for (const bag of L.bags) {
      if (this.carried(bag)) { L.bags.delete(bag); continue; }
      // A folded bag hanging past the sheet still has to clear the lip.
      // For that case use the actual separation time and angle.
      const R = d.xmat, o = 9 * w.body;
      const rel = [0, 1, 2].map(k => d.xpos[3 * bag.root + k] - d.xpos[3 * w.body + k]);
      const local = [0, 1, 2].map(c => R[o + c] * rel[0] + R[o + 3 + c] * rel[1] + R[o + 6 + c] * rel[2]);
      const fullSwing = atStop && (gate.sheetEnd === undefined || local[0] <= gate.sheetEnd);
      if (!fullSwing && touching.has(bag) && L.since < 0.05) continue;
      for (const k of bag.dofs) d.qvel[k] = 0;
      const v = [...L.v];
      if (L.spin) { // v = w x r for the bag's spot on the swinging arm
        let r = [0, 1, 2].map((k) => d.xpos[3 * bag.root + k] - L.spin!.at[k]);
        const sw = L.spin.w, seat = this.spec.launchSeat;
        if (seat !== undefined) {
          // Measured from the tray, not from where the bag's rigid plates bounced to, and in the robot's own level
          // frame: a real bag leaves flat on the tray, and the jolt of firing rocking the chassis a degree or two
          // shouldn't move a steep lob's landing by inches.
          const bo = [0, 1, 2].map((k) => d.xpos[3 * w.body + k] - L.spin!.at[k]);
          // A flap can rebound over the end plate after the stop. It cannot
          // lengthen the lever that accelerated the bag before that impact.
          const inset = fullSwing ? gate.extendedSeatInset ?? 0 : 0;
          if (this.spec.maxLaunchRadius !== undefined) local[0] = Math.min(local[0], this.spec.maxLaunchRadius - inset);
          local[2] = seat;
          r = [0, 1, 2].map((k) => bo[k] + R[o + 3 * k] * local[0] + R[o + 3 * k + 1] * local[1] + R[o + 3 * k + 2] * local[2]);
          const c = 9 * this.bodies.chassis, toChassis = (u: number[]) => [0, 1, 2].map((col) => R[c + col] * u[0] + R[c + 3 + col] * u[1] + R[c + 6 + col] * u[2]);
          const rc = toChassis(r), wc = toChassis(sw);
          if (fullSwing) {
            // The retracted gate is level. Use the angle between the two
            // stops rather than the sampled angle partway through a rebound.
            const pitch = (gate.retractedDeg - gate.extendedDeg) * DEG;
            const cos = Math.cos(pitch), sin = Math.sin(pitch);
            rc[0] = cos * local[0] - sin * seat;
            rc[2] = sin * local[0] + cos * seat;
          }
          const vc = cross3(wc, rc);
          const yaw = Math.atan2(R[c + 3], R[c]), cy = Math.cos(yaw), sy = Math.sin(yaw);
          v[0] = L.v[0] + cy * vc[0] - sy * vc[1]; v[1] = L.v[1] + sy * vc[0] + cy * vc[1]; v[2] = vc[2];
        } else {
          v[0] += sw[1] * r[2] - sw[2] * r[1]; v[1] += sw[2] * r[0] - sw[0] * r[2]; v[2] += sw[0] * r[1] - sw[1] * r[0];
        }
      }
      d.qvel[bag.freeDof] = v[0]; d.qvel[bag.freeDof + 1] = v[1]; d.qvel[bag.freeDof + 2] = v[2] + g * L.since;
      L.bags.delete(bag);
      // a thrown bag leaves the tray cleanly: for its first moments it passes through its own robot, so a bag still
      // bouncing on the tray at the stop isn't knocked about by the tray or the frame on its way out
      if (this.spec.launchSeat !== undefined) {
        const saved = [...bag.geoms].map((geom) => [geom, this.model.geom_contype[geom]] as [number, number]);
        for (const [geom] of saved) this.model.geom_contype[geom] = 0;
        this.launchGhosts.push({ saved, until: d.time + 0.15 });
      }
    }
    if (!L.bags.size) this.launch = undefined;
  }

  /** spec.gripAssist (see RobotPhysicsSpec): hold a gripped bag at its gripped pose relative to the holder body. */
  private gripStep() {
    const ga = this.spec.gripAssist;
    if (!ga) return;
    const d = this.data, xf: Float64Array = d.xfrc_applied;
    for (const a of this.gripApplied) for (let k = 0; k < 6; k++) xf[6 * a.body + k] -= a.v[k]; // undo last step's
    this.gripApplied = [];
    const holder = ga.holder === 'arm' ? this.bodies.arm : this.bodies.mech[ga.holder];
    if (holder === undefined) return;
    const closed = ga.jaws.every((j) => this.pneumatic(j) > 0);
    this.gripClosedFor = closed ? this.gripClosedFor + this.dt : 0;
    // The pneumatic valve changes before the pads move. Restoring contacts
    // immediately can leave one pad inside a folded bag and wedge it against
    // the tray. Wait for both pads to clear, bounded if a jaw is obstructed.
    this.openingFor = !closed && this.grip ? this.openingFor + this.dt : 0;
    const releasing = this.openingFor > 0 && this.openingFor < .1 && ga.releaseDeg !== undefined
      && ga.jaws.some(j => this.joint(j) < ga.releaseDeg! * DEG);
    if (!closed && !releasing) {
      // jaws opening: the bag drops out with the claw's own motion, not with whatever its squeeze had stored
      const g = this.grip;
      if (g) {
        for (const k of g.bag.dofs) d.qvel[k] = 0;
        if (g.target && g.vt) for (let k = 0; k < 3; k++) d.qvel[g.bag.freeDof + k] = g.vt[k];
      }
      this.releaseGrip();
      return;
    }
    // A latched grip deliberately excludes pad contacts until the valve opens.
    if (!this.grip && this.gripClosedFor < .12) return;
    const touching = this.gripContype ? [] : ga.jaws.map((j) => this.bagsOnBody(this.bodies.mech[j]));
    const hp = [0, 1, 2].map((k) => d.xpos[3 * holder + k]), hq = [0, 1, 2, 3].map((k) => d.xquat[4 * holder + k]);
    if (!this.grip) {
      // A teammate may have closed its jaws after this step's contact scan.
      const bag = [...touching[0]].find((b) => touching.every((t) => t.has(b)) && !this.carried(b));
      if (!bag) return;
      // latch once the pads have come to rest on the bag (still swinging = not squeezing yet)
      const swinging = ga.jaws.some((j) => Math.abs(d.qvel[this.model.jnt_dofadr[this.model.body_jntadr[this.bodies.mech[j]]]]) > 0.5);
      if (swinging) return;
      const bp = [0, 1, 2].map((k) => d.xpos[3 * bag.root + k]), bq = [0, 1, 2, 3].map((k) => d.xquat[4 * bag.root + k]);
      this.grip = { bag, rel: qrot(qconj(hq), sub3(bp, hp)), relQ: qmul(qconj(hq), bq), lost: 0 };
      // While held, use the carrier's collision group plus the tray bit. This
      // lets the pads compress without losing contact with the receiving tray,
      // other robots, the field or loose bags. Opening restores the original mask.
      if (ga.seat) {
        this.gripContype = [...bag.geoms].map((geom) => [geom, this.model.geom_contype[geom]] as [number, number]);
        const own = this.model.geom_contype[this.model.body_geomadr[this.bodies.chassis]];
        for (const [geom] of this.gripContype) this.model.geom_contype[geom] = own | HELD_BAG_BIT;
        // ...so the pads stop where they met the bag (they squeeze 2 deg further) instead of closing through it
        const range = this.model.jnt_range;
        this.gripJawStops = ga.jaws.map((j) => {
          const jnt = this.model.body_jntadr[this.bodies.mech[j]], q = d.qpos[this.model.jnt_qposadr[jnt]];
          const lo = range[2 * jnt];
          range[2 * jnt] = Math.max(lo, q - 2 * DEG);
          return [jnt, lo] as [number, number];
        });
      }
    }
    const g = this.grip;
    g.lost = this.gripContype || touching.some((t) => t.has(g.bag)) ? 0 : g.lost + this.dt;
    if (g.lost > 0.3) { this.releaseGrip(); return; }
    if (ga.seat) {
      // ease the held pose toward the seat (0.3 m/s, 8 rad/s); the bag is symmetric end-to-end and side-to-side
      const step = 0.3 * this.dt, dp = sub3(ga.seat.pos, g.rel), dl = Math.hypot(...dp);
      g.rel = dl <= step ? [...ga.seat.pos] : add3(g.rel, dp.map((v) => (v * step) / dl));
      const s0 = ga.seat.quat, flips = [[1, 0, 0, 0], [0, 0, 0, 1], [0, 1, 0, 0], [0, 0, 1, 0]];
      const seat = flips.map((f) => qmul(s0, f)).reduce((best, q) => (Math.abs(qdot(q, g.relQ)) > Math.abs(qdot(best, g.relQ)) ? q : best));
      g.relQ = qslerpToward(g.relQ, seat, 8 * this.dt);
    }
    const b = g.bag.root, bp = [0, 1, 2].map((k) => d.xpos[3 * b + k]), bq = [0, 1, 2, 3].map((k) => d.xquat[4 * b + k]);
    const target = add3(hp, qrot(hq, g.rel));
    if (Math.hypot(...sub3(target, bp)) > 0.06) { this.releaseGrip(); return; } // torn out of the claw
    const vt = g.target ? sub3(target, g.target).map((v) => v / this.dt) : [0, 0, 0];
    g.target = target;
    g.vt = vt;
    const vb = [0, 1, 2].map((k) => d.qvel[g.bag.freeDof + k]);
    let F = [0, 1, 2].map((k) => ga.stiffness * (target[k] - bp[k]) + ga.damping * (vt[k] - vb[k]));
    const fn = Math.hypot(...F);
    if (fn > ga.maxForce) F = F.map((v) => (v * ga.maxForce) / fn);
    // orientation: rotate toward the gripped attitude (axis-angle of target * bag^-1), damped by the bag's spin
    const qe = qmul(qmul(hq, g.relQ), qconj(bq));
    const s = Math.sign(qe[0]) || 1, sinH = Math.hypot(qe[1], qe[2], qe[3]);
    const ang = 2 * Math.atan2(sinH, Math.abs(qe[0])), axis = sinH > 1e-9 ? [qe[1] * s / sinH, qe[2] * s / sinH, qe[3] * s / sinH] : [0, 0, 0];
    // the bag's angular velocity (world): free-joint angular dofs are in the body frame
    const wl = [3, 4, 5].map((k) => d.qvel[g.bag.freeDof + k]), wb = qrot(bq, wl);
    const kr = ga.stiffness * 0.0004, cr = ga.damping * 0.0004, tmax = ga.maxForce * 0.03;
    let T = [0, 1, 2].map((k) => kr * ang * axis[k] - cr * wb[k]);
    const tn = Math.hypot(...T);
    if (tn > tmax) T = T.map((v) => (v * tmax) / tn);
    const ci = [0, 1, 2].map((k) => d.xipos[3 * b + k]);
    const r = sub3(bp, ci), Tc = add3(T, cross3(r, F)); // force at the root's origin -> about its centre of mass
    const hi = [0, 1, 2].map((k) => d.xipos[3 * holder + k]), rh = sub3(bp, hi);
    const reaction = [...F.map((v) => -v), ...add3(T.map((v) => -v), cross3(rh, F.map((v) => -v)))];
    for (const [body, v] of [[b, [...F, ...Tc]], [holder, reaction]] as [number, number[]][]) {
      for (let k = 0; k < 6; k++) xf[6 * body + k] += v[k];
      this.gripApplied.push({ body, v });
    }
  }

  private gripContype?: [number, number][];
  /** bags just thrown, passing through the robot until `until` (sim time) */
  private launchGhosts: { saved: [number, number][]; until: number }[] = [];
  private gripJawStops?: [number, number][];
  private gripClosedFor = 0;
  private openingFor = 0;
  private releaseGrip() {
    for (const [geom, ct] of this.gripContype ?? []) this.model.geom_contype[geom] = ct;
    for (const [jnt, lo] of this.gripJawStops ?? []) this.model.jnt_range[2 * jnt] = lo;
    this.gripContype = this.gripJawStops = undefined;
    this.grip = undefined;
  }

  /** ConveyorDrive: push bags in the paddles' channel along the path at chain speed (see ConveyorDrive). */
  private conveyorStep() {
    const { cfg, qadr, dof, segs, bags, applied } = this.conv!;
    const d = this.data, xf: Float64Array = d.xfrc_applied, qf: Float64Array = d.qfrc_applied;
    for (const [k, v] of applied) xf[k] -= v; // undo last step's pushes (keeps anyone else's applied forces)
    applied.clear();
    const add = (k: number, v: number) => { xf[k] += v; applied.set(k, (applied.get(k) ?? 0) + v); };
    const ch = this.bodies.chassis, xp = d.xpos, xm = d.xmat;
    const cx = xp[3 * ch], cy = xp[3 * ch + 1], cz = xp[3 * ch + 2];
    const R = (r: number, c: number) => xm[9 * ch + 3 * r + c];
    const v = d.qvel, p = cfg.paddles;
    const shaft = d.qpos[qadr], omega = v[dof], chainV = omega * p.pitchRadius;
    if (Math.abs(chainV) < .001 || !this.intakeCommand) {
      qf[dof] += this.convLoad ?? 0;
      this.convLoad = 0;
      return;
    }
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
      const traction = paddleOverlap(p, shaft, lx, ly, lz, lipOn);
      if (!traction) continue;
      // The rounded lower flaps sweep a longer arc than the chain. The
      // reaction on the motor must use the same moment arm as the feed.
      const rho = Math.hypot(lx - p.lower[0], lz - p.lower[1]);
      let radius = lx >= p.lower[0] || rho < p.reach + p.flex
        ? clamp(rho, p.pitchRadius, p.reach) : p.pitchRadius;
      if (lipOn) {
        const upper = Math.hypot(lx - p.lower[0] - p.direction[0] * p.span, lz - p.lower[1] - p.direction[1] * p.span);
        // The upper flaps bend against the stowed cradle's lip. Only a
        // fraction of their extra tip speed is transmitted to the bag.
        if (upper < p.reach + p.flex) radius += 0.18 * (clamp(upper, p.pitchRadius, p.reach) - p.pitchRadius);
      }
      const target = omega * radius;
      // Velocity relative to the chassis at the bag, including rotation.
      // MuJoCo's free-joint angular velocity is in the body frame.
      const vx = v[bag.dof] - v[cdof], vy = v[bag.dof + 1] - v[cdof + 1], vz = v[bag.dof + 2] - v[cdof + 2];
      const rxVel = R(0, 0) * vx + R(1, 0) * vy + R(2, 0) * vz - (v[cdof + 4] * lz - v[cdof + 5] * ly);
      const ryVel = R(0, 1) * vx + R(1, 1) * vy + R(2, 1) * vz - (v[cdof + 5] * lx - v[cdof + 3] * lz);
      const rzVel = R(0, 2) * vx + R(1, 2) * vy + R(2, 2) * vz - (v[cdof + 3] * ly - v[cdof + 4] * lx);
      const vRel = rxVel * seg.dx + rzVel * seg.dz;
      const wx = R(0, 0) * seg.dx + R(0, 2) * seg.dz, wy = R(1, 0) * seg.dx + R(1, 2) * seg.dz, wz = R(2, 0) * seg.dx + R(2, 2) * seg.dz;
      // A flap only pushes. A faster bag coasts free, also in reverse.
      const demand = cfg.gain * (target - vRel) + bag.mass * 9.81 * wz;
      const f = traction * (target > 0 ? clamp(demand, 0, cfg.maxForce) : clamp(demand, -cfg.maxForce, 0));
      // Side guides have finite grip and release as soon as the motor reverses.
      const guide = chainV > 0.02 && Math.abs(ly) > 0.009
        ? clamp(-bag.mass * (85 * ly + 12 * ryVel), -0.3 * Math.abs(f), 0.3 * Math.abs(f))
        : 0;
      const pushX = f * wx + guide * R(0, 1), pushY = f * wy + guide * R(1, 1), pushZ = f * wz + guide * R(2, 1);
      add(6 * b, pushX); add(6 * b + 1, pushY); add(6 * b + 2, pushZ);
      // reaction on the chassis at the bag's position: force + moment about the chassis CoM
      const ip = d.xipos, rx = xp[3 * b] - ip[3 * ch], ry = xp[3 * b + 1] - ip[3 * ch + 1], rz = xp[3 * b + 2] - ip[3 * ch + 2];
      const fx = -pushX, fy = -pushY, fz = -pushZ;
      add(6 * ch, fx); add(6 * ch + 1, fy); add(6 * ch + 2, fz);
      add(6 * ch + 3, ry * fz - rz * fy); add(6 * ch + 4, rz * fx - rx * fz); add(6 * ch + 5, rx * fy - ry * fx);
      reaction += f * radius;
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

// small vector / quaternion helpers (MuJoCo quaternions: w, x, y, z)
const sub3 = (a: number[], b: number[]) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add3 = (a: number[], b: number[]) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const cross3 = (a: number[], b: number[]) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const qconj = (q: number[]) => [q[0], -q[1], -q[2], -q[3]];
const qmul = (a: number[], b: number[]) => [
  a[0] * b[0] - a[1] * b[1] - a[2] * b[2] - a[3] * b[3], a[0] * b[1] + a[1] * b[0] + a[2] * b[3] - a[3] * b[2],
  a[0] * b[2] - a[1] * b[3] + a[2] * b[0] + a[3] * b[1], a[0] * b[3] + a[1] * b[2] - a[2] * b[1] + a[3] * b[0],
];
/** rotate vector v by unit quaternion q */
const qrot = (q: number[], v: number[]) => qmul(qmul(q, [0, v[0], v[1], v[2]]), qconj(q)).slice(1);
const qdot = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
/** rotate unit quaternion a toward b by at most `maxAngle` rad (shortest way) */
function qslerpToward(a: number[], b: number[], maxAngle: number): number[] {
  let d = qdot(a, b);
  const bb = d < 0 ? b.map((v) => -v) : b;
  d = Math.abs(d);
  const angle = 2 * Math.acos(Math.min(1, d));
  if (angle <= maxAngle || angle < 1e-6) return [...bb];
  const t = maxAngle / angle, th = Math.acos(Math.min(1, d)), s = Math.sin(th);
  const wa = Math.sin((1 - t) * th) / s, wb = Math.sin(t * th) / s;
  const q = a.map((v, k) => wa * v + wb * bb[k]), n = Math.hypot(...q);
  return q.map((v) => v / n);
}
