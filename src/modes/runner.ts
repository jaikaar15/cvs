import { FlopPartner, type FlopPolicy } from '../ai/flopPartner';
// Headless match runner: builds the MuJoCo world for a MatchSetup (field, bags, parked match loads, preloads,
// robots), runs the match clock, auto-loader and rule monitor, and judges the final score once everything is at
// rest (SC1). No three.js here, so it runs in tests and (later) as the online host.
import type { DriverInput } from '../types';
import { IN, FIELD, type BagColor } from '../types';
import { Sim, worldXml, type BagSpawn } from '../physics/sim';
import * as Field from '../game/field';
import { AutoLoader, loadTablesMjcf, parkedSpawns, zoneDropPose } from '../game/loader';
import { LiveReferee } from '../game/live';
import { scoreBags } from '../game/referee';
import { checkExpansion, type RuleWarning } from '../game/rules';
import { robotXml, robotActuatorsXml } from '../physics/robotMjcf';
import { RobotController, commandFromInput } from '../physics/robotControl';
import { robotEntry, slotSpec } from '../robots/registry';
import type { RobotPhysicsSpec, RobotCommand } from '../robots/types';
import { armPresetAngles, presetCommand, type ArmPreset } from './assist';
import { Execution, NEUTRAL, type RobotPose } from '../autonomous/execution';
import { scenarioSetup, validateRoutine, type Routine, type Scenario } from '../autonomous/model';
import { ROBOHIVE } from '../robots/robohiveSpec';
import { XG_ARM_SWEEP, XG_L3_THROW_IN, XG_L4_THROW_IN } from '../robots/xgSpec';
import { practiceDrill, drillTarget } from './practice';
import { AI_PARTNER_ROBOT, defaultSetup, MODE_INFO, type MatchLiveState, type MatchResult, type MatchSetup, type LoaderMode, type RobotSlot, type Team } from './setup';

/** The full L3 stroke needs the claw nearly through its initial dip so that
 * the arm's acceleration no longer rocks the chassis as the ratchet opens. */
export const XG_FIRE_CLEAR_DEG = -15;
export const XG_L3_CLEAR_DEG = -25;
export const XG_FIRE_DIP_DEG = -28;
export const MATCH_SECONDS = 60, COUNTDOWN_SECONDS = 3, SETTLE_MAX = 4;
const ZERO: RobotCommand = { left: 0, right: 0, arm: 0, intake: 0 };

export interface RunnerRobot {
  slot: RobotSlot;
  spec: RobotPhysicsSpec;
  ctrl: RobotController;
  /** geom ids belonging to this robot */
  geoms: Set<number>;
}

type Pose = { x: number; y: number; yawDeg: number };

export function startPose(setup: MatchSetup, team: Team, scenario?: Scenario): Pose {
  const drill = scenario === 'pickup' ? 'stm' : practiceDrill(setup);
  if (drill) {
    const sign = setup.drillSide === 'blue' ? -1 : 1;
    const pose = (x: number, y: number, yaw: number): Pose =>
      ({ x: sign*x*IN, y: sign*y*IN, yawDeg: yaw + (sign < 0 ? 180 : 0) });
    if (drill === 'stm') return pose(25, 29, 0);
    if (drill === 'xg-l3') return pose(-43.6, 31.75 - XG_L3_THROW_IN, -90);
    if (drill === 'manual-l3') return pose(-43, 4.2, -90);
    return pose(12, setup.floorPickup ? 28 : 20.5, -90);
  }
  if (!MODE_INFO[setup.mode].teamwork) return Field.SKILLS_ROBOT_START; // by the red pyramid (RSC3)
  return Field.ROBOT_STARTS[team]; // red = Team 1 (wall shared with the blue pyramid), blue = Team 2 (SG1)
}

export function scenarioBags(setup: MatchSetup, scenario?: Scenario): BagSpawn[] {
  const source = MODE_INFO[setup.mode].teamwork ? Field.BAG_STARTS : Field.SKILLS_BAG_STARTS;
  const bags: BagSpawn[] = source.map(bag => ({ ...bag }));
  const drill = scenario === 'pickup' ? 'stm' : practiceDrill(setup);
  const blue = setup.drillSide === 'blue', sign = blue ? -1 : 1;
  const place = (id: string, x: number, y: number, yaw: number) => {
    Object.assign(bags.find(bag => bag.id === id)!, { x: x*sign*IN, y: y*sign*IN, z:.015, yawDeg:yaw + (blue ? 180 : 0) });
  };
  const target = blue ? 'blue-1' : 'red-1';
  if (drill === 'stm') place(target, 42, 29, 90);
  if (drill === 'manual-l3') place(target, -43, 4.2 - ROBOHIVE.ramp.foot[0][0] - 5, 0);
  if (drill === 'l4' && setup.floorPickup) {
    // The standard corner bag at (18,30) overlaps a rear wheel in this start.
    // Move it outside the approach corridor before compiling the world.
    place(blue ? 'blue-5' : 'red-7', 23, 30, 90);
    place('yellow-1', 12, 28 - ROBOHIVE.ramp.foot[0][0] - 4, -45);
  }
  return bags;
}

export class MatchRunner {
  sim = new Sim();
  private partner?: FlopPartner;

  constructor(private readonly partnerPolicy?: FlopPolicy) {}
  setup!: MatchSetup;
  robots: RunnerRobot[] = [];
  loader!: AutoLoader;
  referee!: LiveReferee;
  bags: BagSpawn[] = [];
  phase: MatchLiveState['phase'] = 'idle';
  countdown = COUNTDOWN_SECONDS;
  elapsed = 0;
  stopTime = 0;
  private settle = 0;
  private warnings = new Map<string, RuleWarning>();
  private active: RuleWarning[] = [];
  private monitorT = 0;
  /** per bag: distance travelled while touching a robot (resets when contact ends) — SG6 plowing is ~1 tile */
  private carried = new Map<string, { robot: string; last: [number, number]; dist: number }>();
  private outOfField = new Set<string>();
  private parked = new Set<string>();
  private lastScore = scoreBags([], []);
  onEnd?: (r: MatchResult) => void;
  paused = false;
  resumeIn = 0;
  private heldFlags: boolean[] = [];
  private partnerBagColor?: BagColor;
  private recycleT = 0;
  /** per robot: arm preset target angle (rad) while moving to it */
  private armTargets: (number | null)[] = [];
  private stm = new Map<number, { sign: number; started: number; reversing: boolean; lastLoaded: number; firedAt?: number }>();
  private stmPressed: boolean[] = [];
  /** XG load macro (F-Up) per robot, L3 / L4 gate valve state (F-Down toggles; -1 = across = L4) */
  private xgRun = new Map<number, { phase: 'grip' | 'wind' | 'flip' | 'drop' | 'return'; at: number; started: number }>();
  private xgGate: (1 | -1)[] = [];
  private xgFDown: boolean[] = [];
  private xgLUp: boolean[] = [];
  /** A trigger edge owns one release, until a physics step actually advances the ratchet. */
  private xgFirePending = new Map<number, { at: number; shots: number; loading: boolean; brakingAt?: number }>();
  private xgBrakeUntil: number[] = [];
  private xgTrigger: boolean[] = [];
  /** XG: shot count when the driver last set the gate by hand (auto gate stays off until the next shot) */
  private xgGateManual: (number | undefined)[] = [];
  private pendingManualFire = new Set<number>();
  private stmManual: RobotCommand[] = [];
  private stmFeedback = new Map<number, { text: string; until: number }>();

  private stmMessage(i: number, text: string) {
    this.stmFeedback.set(i, { text, until: this.sim.data.time + 4 });
  }

  get practice() { return this.setup?.mode === 'practice'; }

  execution?: Execution;
  private skillsStarted = false;
  get codingSkills() { return this.setup?.mode === 'auto-skills' && !!this.execution; }
  private bagRoots = new Map<number, number>();
  routineHasBag(): boolean {
    const { data } = this.sim;
    const carried = this.robots[0].ctrl.grippedRoot;
    if (carried !== undefined && data.xpos[3 * carried + 2] > 1.6 * IN) return true;
    const contacts = data.contact;
    let held = false;
    for (let i = 0; i < contacts.size() && !held; i++) {
      const c = contacts.get(i)!;
      const geoms = this.robots[0].geoms;
      const root = this.bagRoots.get(geoms.has(c.geom1) ? c.geom2 : geoms.has(c.geom2) ? c.geom1 : -1);
      c.delete();
      held = root !== undefined && data.xpos[3 * root + 2] > 1.6 * IN;
    }
    contacts.delete();
    return held;
  }

  robotPose(i = 0): RobotPose {
    const { data, model } = this.sim;
    const body = this.robots[i].ctrl.bodies.chassis;
    const dof = model.jnt_dofadr[model.body_jntadr[body]];
    return {
      x: data.xpos[3 * body], y: data.xpos[3 * body + 1],
      heading: Math.atan2(data.xmat[9 * body + 3], data.xmat[9 * body]),
      speed: Math.hypot(data.qvel[dof], data.qvel[dof + 1]), spin: data.qvel[dof + 5],
    };
  }

  async startRoutine(routine: Routine, variation?: number, signal?: AbortSignal, skillsLoader: LoaderMode = 'realistic') {
    routine = validateRoutine(routine);
    const setup = scenarioSetup(routine);
    if (routine.scenario === 'skills') setup.loader = skillsLoader;
    await this.start(setup, routine.scenario, variation);
    // Settle the scenario before starting the command clock at a fixed physics tick.
    for (let i = 0; i < 60; i++) {
      if (signal && i % 6 === 0) {
        await new Promise<void>(resolve => setTimeout(resolve, 0));
        signal.throwIfAborted();
      }
      this.sim.advance(0.05);
    }
    this.phase = 'running';
    this.countdown = 0;
    this.lastScore = this.judge();
    this.execution = new Execution(routine, this.robots[0].spec);
    const { model } = this.sim;
    this.bagRoots.clear();
    for (const [root, ...flaps] of this.sim.bagBodyIds) {
      for (const body of [root, ...flaps]) {
        for (let i = 0; i < model.body_geomnum[body]; i++) this.bagRoots.set(model.body_geomadr[body] + i, root);
      }
    }
  }

  bagPositions() {
    const { xpos, xmat } = this.sim.data;
    return this.bags.flatMap((bag, i) => {
      const [body] = this.sim.bagBodyIds[i];
      return this.parked.has(bag.id) ? [] : [{ ...bag, x: xpos[3 * body], y: xpos[3 * body + 1],
        yawDeg: Math.atan2(xmat[9 * body + 3], xmat[9 * body]) * 180 / Math.PI }];
    });
  }

  stopRoutine() {
    if (!this.execution) return;
    this.execution.stop();
    this.pendingManualFire.clear();
    this.stm.clear();
    this.armTargets[0] = null;
    const { ctrl } = this.robots[0];
    ctrl.autoLoad = false;
    ctrl.setCommand(NEUTRAL);
  }

  async start(setup: MatchSetup, autonomous?: Scenario, variation?: number) {
    this.execution = undefined;
    this.pendingManualFire.clear();
    this.skillsStarted = false;
    this.paused = false;
    this.resumeIn = 0;
    this.parked.clear();
    this.outOfField.clear();
    this.armTargets = [];
    this.heldFlags = [];
    this.carried.clear();
    this.warnings.clear();
    this.active = [];
    this.monitorT = this.recycleT = this.settle = this.stopTime = 0;
    if (setup.mode === 'teamwork-ai') {
      const slots = defaultSetup('teamwork-ai').robots;
      slots[0].robot = setup.robots[0]?.robot ?? slots[0].robot;
      setup = { ...setup, robots: slots };
    }
    this.stm.clear();
    this.stmPressed = [];
    this.stmManual = [];
    this.stmFeedback.clear();
    this.xgRun.clear();
    this.xgGate = [];
    this.xgFDown = [];
    this.xgLUp = [];
    this.xgFirePending.clear();
    this.xgBrakeUntil = [];
    this.xgTrigger = [];
    this.xgGateManual = [];
    const drill = autonomous === 'pickup' ? 'stm' : practiceDrill(setup);
    if (drill) setup = { ...setup, loader: 'manual' };
    this.setup = setup;
    this.partnerBagColor = setup.mode === 'teamwork-ai' ? 'yellow' : undefined;
    this.partner = setup.mode === 'teamwork-ai' ? new FlopPartner(setup.aiDifficulty, this.partnerPolicy) : undefined;
    const skills = !MODE_INFO[setup.mode].teamwork;
    const fieldBags = scenarioBags(setup, autonomous);

    // match loads parked at the driver stations
    const redColours: BagColor[] = skills ? ['red', 'blue', 'red', 'blue', 'red', 'blue', 'red', 'blue'] : Array(8).fill('red');
    const redLoads = parkedSpawns('red', redColours, 'load-red-');
    const blueLoads = skills ? [] : parkedSpawns('blue', Array(8).fill('blue'), 'load-blue-');
    for (const b of [...redLoads, ...blueLoads]) this.parked.add(b.id);

    // robots + preloads (SG5). An absent teammate's preload goes into that team's Load Zone.
    const robotXmls: string[] = [], actXmls: string[] = [];
    const preloads: BagSpawn[] = [];
    const slots = setup.robots;
    slots.forEach((slot, i) => {
      const entry = robotEntry(slot.robot);
      const spec = slotSpec(entry.physics!, slot.team);
      const pose = { ...startPose(setup, slot.team, autonomous) };
      if (variation !== undefined) {
        let seed = variation >>> 0;
        const offset = () => {
          seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
          return seed / 0xffffffff * 2 - 1;
        };
        pose.x += offset() * 0.4 * IN;
        pose.y += offset() * 0.4 * IN;
        pose.yawDeg += offset() * 2;
      }
      robotXmls.push(robotXml(spec, pose, i));
      actXmls.push(robotActuatorsXml(spec));
      if (entry.preload && (!drill || drill === 'xg-l3' || (drill === 'l4' && !setup.floorPickup))) {
        const t = (pose.yawDeg * Math.PI) / 180, [px, py, pz] = entry.preload.pos;
        preloads.push({ id: `preload-${slot.team}`, color: 'yellow', x: pose.x + px * Math.cos(t) - py * Math.sin(t), y: pose.y + px * Math.sin(t) + py * Math.cos(t), z: pz, yawDeg: pose.yawDeg + entry.preload.yawDeg });
      }
    });
    if (!skills) {
      for (const team of ['red', 'blue'] as Team[]) {
        if (!slots.some((s) => s.team === team)) {
          // Leave the active training lane clear, including in the mirrored STM exercise.
          const p = zoneDropPose(drill && setup.drillSide === 'blue' ? 'red' : team);
          preloads.push({ id: `preload-${team}`, color: 'yellow', x: p.x, y: p.y, z: p.z + 0.001, yawDeg: p.yawDeg });
        }
      }
    }

    this.bags = [...fieldBags, ...preloads, ...redLoads, ...blueLoads];
    const xml = worldXml(Field.fieldMjcf() + loadTablesMjcf(), this.bags, robotXmls.join('\n'), actXmls.join('\n'));
    await this.sim.load(xml, this.bags);

    const { mj, model, data } = this.sim;
    this.robots = slots.map((slot) => {
      const spec = slotSpec(robotEntry(slot.robot).physics!, slot.team);
      const geoms = new Set<number>();
      for (let g = 0; g < model.ngeom; g++) {
        const n: string = mj.mj_id2name(model, mj.mjtObj.mjOBJ_GEOM.value, g) ?? '';
        if (n.startsWith(`robot:${spec.id}:`)) geoms.add(g);
      }
      return { slot, spec, ctrl: new RobotController(mj, model, data, spec), geoms };
    });
    this.sim.beforeStep = () => {
      this.robots.forEach((r, i) => {
        // A shot must not wait for the next rendered frame. Run STM at the physics
        // cadence so low FPS cannot carry the robot past its firing/braking window.
        if (this.execution && i === 0 && this.phase === 'running') {
          const command = this.execution.tick({
            time: data.time, pose: this.robotPose(), arm: r.ctrl.armAngle,
            shots: r.ctrl.shots, loaded: () => r.ctrl.readySlingshot, held: () => this.routineHasBag(),
            wound: () => {
              const state = r.ctrl.slingshotState;
              return state === 'empty' || state === 'ready';
            },
            stm: start => {
              const command = this.applyArmTarget(i, this.stmCommand(i, start, ZERO));
              const assist = this.stm.get(i);
              return {
                command: assist && !assist.reversing ? { ...command, aux: 1 } : command,
                active: !!assist, message: this.stmFeedback.get(i)?.text ?? '',
              };
            },
          }, model.opt.timestep);
          if (this.execution.terminal) this.stopRoutine();
          else r.ctrl.setCommand(command);
        } else if (this.execution) {
          r.ctrl.setCommand(NEUTRAL);
        } else if (this.phase === 'running' && this.stm.has(i)) {
          r.ctrl.setCommand(this.applyArmTarget(i, this.stmCommand(i, false, this.stmManual[i] ?? ZERO)));
        }
        r.ctrl.applyStep();
      });
    };
    this.loader = new AutoLoader(this.sim, { mode: drill ? 'manual' : setup.loader, queues: { red: redLoads.map((b) => b.id), blue: blueLoads.map((b) => b.id) } });
    this.referee = new LiveReferee(this.sim, Field.GOALS);
    this.phase = 'countdown';
    this.countdown = COUNTDOWN_SECONDS;
    this.elapsed = 0;
    if ((drill === 'stm' || drill === 'manual-l3') && !autonomous) this.setArmPreset(0, 'L3');
    if (autonomous) this.robots[0].ctrl.autoIntake = false;
    this.lastScore = this.judge();
  }

  get timeRemaining() { return this.practice ? Infinity : Math.max(0, MATCH_SECONDS - this.elapsed); }

  /** Pause the match (physics frozen). */
  pause() {
    if (this.codingSkills) this.paused = true;
    else if (this.execution) this.execution.pause();
    else if (this.phase === 'countdown' || this.phase === 'running') this.paused = true;
  }
  /** Resume, optionally after a 3-2-1 countdown during which nothing moves. */
  resume(countdown = true) {
    if (this.execution?.state === 'paused') this.execution.run();
    if (!this.paused) return;
    this.paused = false;
    this.resumeIn = countdown ? 3 : 0;
  }

  /**
   * Advance one rendered frame. `inputs[i]` drives robots[i] when its driver is a local player;
   * AI / remote drivers pass their commands in `commands` instead.
   */
  frame(dt: number, inputs: (DriverInput | undefined)[], commands: (RobotCommand | undefined)[] = []): MatchLiveState {
    // The wall clock, loader, referee and physics share a frame budget. A tab
    // stall must never consume match time in which no dynamics were integrated.
    if (!Number.isFinite(dt) || dt <= 0) return this.live();
    dt = Math.min(.05, dt);
    if (this.codingSkills) return this.skillsFrame(dt);
    if (this.execution) {
      const execution = this.execution;
      if (execution.state === 'running') {
        this.sim.advance(dt, () => execution.state === 'running');
        this.lastScore = this.judge();
      }
      return this.live();
    }
    if (this.paused) return this.live();
    if (this.resumeIn > 0) { this.resumeIn = Math.max(0, this.resumeIn - dt); return this.live(); }
    const running = this.phase === 'running';
    this.robots.forEach((r, i) => {
      const auto = running && this.partner && r.slot.driver === 'ai' && r.slot.robot === AI_PARTNER_ROBOT;
      const input = auto ? this.partnerInput(r) : inputs[i];
      let cmd = running ? (auto ? undefined : commands[i]) ?? (input ? commandFromInput(input, r.spec.steeringScale) : ZERO) : ZERO; // GG12: no input outside the match
      this.stmManual[i] = cmd;
      const tapped = !!input?.fUp && !this.stmPressed[i];
      this.stmPressed[i] = !!input?.fUp;
      if (running && input && r.slot.robot === 'robohive') {
        cmd = this.stmCommand(i, tapped, cmd);
      } else this.stm.delete(i);
      if (r.slot.robot === 'xg') cmd = this.xgCommand(i, running ? input : undefined, tapped, cmd);
      // arm preset: manual arm input cancels it; otherwise steer toward the target until the hold takes over
      const target = this.armTargets[i];
      if (Math.abs(cmd.arm) >= 0.05) {
        this.armTargets[i] = null;
        r.ctrl.autoLoad = false;
      } else if (target != null && running) {
        const a = presetCommand(target, r.ctrl.armAngle, r.spec.arm);
        if (a === null) this.armTargets[i] = null; else cmd = { ...cmd, arm: a };
      }
      if (r.slot.robot === 'robohive') {
        // The flexible bag must settle on the sliding tray. XG uses a separate hinged ratchet.
        if (!running || this.stm.has(i) || (cmd.aux ?? 0) > .05 || !r.ctrl.loadedSlingshot) this.pendingManualFire.delete(i);
        if (running && !this.stm.has(i) && (cmd.aux ?? 0) < -.05 && r.ctrl.loadedSlingshot && !r.ctrl.readySlingshot) this.pendingManualFire.add(i);
        if (this.pendingManualFire.has(i)) {
          cmd = { ...cmd, aux: r.ctrl.readySlingshot ? -1 : 0 };
          if (r.ctrl.readySlingshot) this.pendingManualFire.delete(i);
        }
      }
      r.ctrl.autoIntake = running; // always-on intakes (RoboHive's conveyor) only run during the match
      r.ctrl.setCommand(cmd);
    });

    if (this.phase === 'countdown') {
      this.countdown -= dt;
      if (this.countdown <= 0) { this.phase = 'running'; this.countdown = 0; }
      this.sim.advance(dt); // robots stationary until the timer starts (SG1)
    } else if (running) {
      dt = Math.min(dt, this.timeRemaining);
      this.sim.advance(dt);
      for (const [i, request] of this.xgFirePending) {
        if (this.robots[i].ctrl.shots > request.shots) {
          this.xgFirePending.delete(i);
          this.stmMessage(i, 'Fired · automatic rewind');
        }
      }
      this.elapsed += dt;
      if (this.practice) this.recycleLoads(dt);
      for (const id of this.loader.update(dt)) this.parked.delete(id);
      this.monitor(dt);
      if (!this.practice && this.elapsed >= MATCH_SECONDS - 1e-9) { this.elapsed = MATCH_SECONDS; this.beginSettling(); }
    } else if (this.phase === 'settling') {
      this.sim.advance(dt);
      this.settle += dt;
      if ((this.settle > 0.5 && this.atRest()) || this.settle > SETTLE_MAX) this.finish();
    } else {
      this.sim.advance(dt);
    }
    if (this.phase !== 'ended') this.lastScore = this.judge();
    return this.live();
  }

  private skillsFrame(dt: number): MatchLiveState {
    const execution = this.execution!;
    if (execution.state === 'running') this.skillsStarted = true;
    if (!this.skillsStarted || execution.state === 'paused' || this.paused || this.phase === 'ended') return this.live();
    const start = this.sim.data.time;
    this.sim.advance(this.phase === 'running' ? Math.min(dt, this.timeRemaining) : dt);
    const elapsed = this.sim.data.time - start;
    if (this.phase === 'running') {
      this.elapsed = Math.min(MATCH_SECONDS, this.elapsed + elapsed);
      for (const id of this.loader.update(elapsed)) this.parked.delete(id);
      this.monitor(elapsed);
      if (this.elapsed >= MATCH_SECONDS - 1e-8) { this.stopRoutine(); this.beginSettling(); }
    } else if (this.phase === 'settling') {
      this.settle += elapsed;
      if ((this.settle > .5 && this.atRest()) || this.settle >= SETTLE_MAX) this.finish();
    }
    this.lastScore = this.judge();
    return this.live();
  }

  /** RSC5: put the robot back at its starting pose and remove any possessed bag; the clock keeps running. */
  resetSkillsRobot(): boolean {
    if (!this.codingSkills || this.phase !== 'running' || !this.skillsStarted) return false;
    const { model, data, mj } = this.sim, body = this.robots[0].ctrl.bodies.chassis;
    for (const bag of this.referee.snapshot().filter(bag => bag.touchingRobot)) {
      this.loader.place(bag.id, { x: 3, y: 0, z: .02, yawDeg: 0 });
      this.outOfField.add(bag.id);
    }
    this.robots[0].ctrl.clearPossession();
    this.heldFlags[0] = false;
    const pose = startPose(this.setup, this.setup.robots[0].team), address = model.jnt_qposadr[model.body_jntadr[body]];
    data.qpos.set([pose.x, pose.y, 0, Math.cos(pose.yawDeg * Math.PI / 360), 0, 0, Math.sin(pose.yawDeg * Math.PI / 360)], address);
    for (let b = 1; b < model.nbody; b++) {
      let ancestor = b;
      while (ancestor && ancestor !== body) ancestor = model.body_parentid[ancestor];
      if (ancestor !== body) continue;
      for (let j = model.body_jntadr[b]; j < model.body_jntadr[b] + model.body_jntnum[b]; j++) {
        const from = model.jnt_dofadr[j], to = j + 1 < model.njnt ? model.jnt_dofadr[j + 1] : model.nv;
        data.qvel.fill(0, from, to);
      }
    }
    const routine = this.execution!.routine;
    this.stopRoutine();
    this.execution = new Execution(routine, this.robots[0].spec);
    this.execution.run();
    mj.mj_forward(model, data);
    return true;
  }

  private applyArmTarget(i: number, command: RobotCommand) {
    const target = this.armTargets[i];
    if (target == null || Math.abs(command.arm) >= 0.05) return command;
    const { ctrl, spec } = this.robots[i];
    const arm = presetCommand(target, ctrl.armAngle, spec.arm);
    if (arm !== null) return { ...command, arm };
    this.armTargets[i] = null;
    return command;
  }

  private stmCommand(i: number, tapped: boolean, manual: RobotCommand): RobotCommand {
    const r = this.robots[i], body = r.ctrl.bodies.chassis, d = this.sim.data;
    const x = d.xpos[3 * body] / IN, y = d.xpos[3 * body + 1] / IN;
    const heading = Math.atan2(d.xmat[9 * body + 3], d.xmat[9 * body]);
    const now = d.time;
    let run = this.stm.get(i);
    if (run && (tapped || Math.abs(manual.left) > 0.2 || Math.abs(manual.right) > 0.2 ||
        manual.arm || manual.aux || now - run.started > 8)) {
      this.stm.delete(i);
      this.stmMessage(i, now - run.started > 8 ? 'Timed out — check the bag and alignment' : 'Cancelled — manual control');
      return manual;
    }
    if (!run && tapped) {
      // The scoop, rather than the chassis centre, reaches into the six-inch-deep load zone.
      const noseX = (x + 10.6 * Math.cos(heading)) * IN, noseY = (y + 10.6 * Math.sin(heading)) * IN;
      const team = noseX > 0 ? 'red' : 'blue', zone = Field.LOAD_ZONES[team];
      const sign = team === 'red' ? 1 : -1;
      if (noseX < zone.min[0] - IN || noseX > zone.max[0] + IN || noseY < zone.min[1] || noseY > zone.max[1] ||
          sign * Math.cos(heading) < 0.8) {
        this.stmMessage(i, 'Face into a load zone to start STM');
        return manual;
      }
      run = { sign, started: now, reversing: false, lastLoaded: -Infinity };
      this.setArmPreset(i, 'L3');
      this.stm.set(i, run);
    }
    if (!run) return manual;
    const loaded = r.ctrl.loadedSlingshot;
    if (loaded) run.lastLoaded = now;
    if (run.firedAt !== undefined) {
      // The input frame and the first physics substep can sample the same
      // instant. Hold the release until the winch has actually stepped.
      if (now === run.firedAt) return { ...ZERO, aux: -1 };
      if (now - run.firedAt > 0.3) {
        this.stm.delete(i);
        this.stmMessage(i, 'Shot released — manual control');
      }
      return ZERO;
    }
    if (!run.reversing) {
      if (!loaded || r.ctrl.armAngle < 50 * Math.PI / 180) {
        this.stmMessage(i, loaded ? 'Raising arm' : 'Waiting for the bag and slingshot');
        return ZERO;
      }
      run.reversing = true;
    }
    const sign = run.sign;
    // Aim the rear at L3 while reversing; mirror the maneuver for the other load zone.
    const target = Math.atan2(y - sign * 33, x + sign * 43);
    const error = Math.atan2(Math.sin(target - heading), Math.cos(target - heading));
    const dof = this.sim.model.body_dofadr[body];
    // Correct a large heading error before building up speed. Otherwise the
    // rear corner can sweep a floor bag under the chassis and spin the robot.
    const aimTolerance = 0.12; // radians
    const excess = Math.max(0, Math.abs(error) - aimTolerance);
    const reverse = 0.92 - Math.min(0.72, 4 * excess);
    const steering = 0.7 * error - 0.06 * d.qvel[dof + 5] + Math.sign(error) * excess * 1.5;
    const turn = Math.max(-0.36, Math.min(0.36, steering));
    const speed = Math.max(0, -sign * d.qvel[dof]);
    // Empirical release window includes the moving launch and braking stroke. Higher
    // reverse speed needs an earlier release; full-match tests cover both lanes and FPS.
    const fireX = -3.4 + 1.6 * (speed / IN - 22);
    const rearExtent = 6.5 * Math.abs(Math.cos(heading)) + 5.5 * Math.abs(Math.sin(heading));
    const railGap = sign * x + 11.58 - rearExtent;
    const stoppingDistance = (speed * speed / (2 * 3) + speed * 0.06) / IN;
    const brake = railGap <= stoppingDistance + 1.5;
    const inWindow = sign * x <= fireX;
    // A bouncing bag may lose a contact for one frame while it is still in the tray.
    // Keep aiming if the shot isn't ready; never discard the macro at the firing boundary.
    if ((inWindow || brake) && Math.abs(error) < aimTolerance && now - run.lastLoaded < 0.15) {
      run.firedAt = now;
      this.stmMessage(i, 'Firing at L3');
      return { ...ZERO, aux: -1 };
    }
    if (brake) {
      this.stm.delete(i);
      this.stmMessage(i, 'Stopped clear of bar — check bag and aim');
      return ZERO;
    }
    this.stmMessage(i, 'Backing up · aiming at L3');
    return { ...ZERO, left: -reverse - turn, right: -reverse + turn };
  }

  private xgBagColor(i: number) {
    const root = this.robots[i].ctrl.loadedBagRoot;
    if (root === undefined) return;
    return this.bags[this.sim.bagBodyIds.findIndex(ids => ids[0] === root)]?.color;
  }

  /** Project along the rear of the chassis. The gate and the guide use the
   * same eligible goals as the referee, independent of the driver station. */
  private xgTargets(i: number) {
    const color = this.xgBagColor(i);
    const pose = this.robotPose(i);
    const bx = -Math.cos(pose.heading), by = -Math.sin(pose.heading);
    const moving = pose.speed > .07 || Math.abs(pose.spin) > .18;
    const near = (level: 'L3' | 'L4', range: number) => {
      if (!color || (level === 'L4' && color !== 'yellow')) return null;
      const x = pose.x + bx * range * IN, y = pose.y + by * range * IN;
      let best: { dx: number; dy: number; z: number; miss: number } | undefined;
      for (const g of Field.GOALS) {
        if (g.kind !== level || (color !== 'yellow' && g.color !== color)) continue;
        const dx = ((g.min[0] + g.max[0]) / 2 - x) / IN, dy = ((g.min[1] + g.max[1]) / 2 - y) / IN;
        const miss = Math.hypot(dx, dy);
        if (!best || miss < best.miss) best = { dx, dy, z: g.z, miss };
      }
      if (!best || best.miss >= (level === 'L3' ? 14 : 9)) return null;
      const { dx, dy, z, miss } = best;
      const along = range + dx * bx + dy * by, across = bx * dy - by * dx;
      // A shot inherits chassis velocity. While driving, show where to stop
      // without turning the stationary projection green.
      const good = this.phase === 'running' && !moving && (level === 'L3' ? miss < 3 && Math.abs(across) < 2.5 : miss < 2.8);
      return { x, y, z: z + .02, good, moving, miss, level,
        rangeErrorIn: Math.hypot(along, across) - range, turnDeg: Math.atan2(across, along) * 180 / Math.PI };
    };
    return { color, L3: near('L3', XG_L3_THROW_IN), L4: near('L4', XG_L4_THROW_IN) };
  }

  xgAim(i: number) {
    if (this.robots[i]?.slot.robot !== 'xg') return null;
    const level = (this.xgGate[i] ?? -1) > 0 ? 'L3' : 'L4';
    return this.xgTargets(i)[level];
  }

  private xgReadout(i: number) {
    const level = (this.xgGate[i] ?? -1) > 0 ? 'L3' as const : 'L4' as const;
    const targets = this.xgTargets(i), shot = targets[level];
    return { level, manual: this.xgGateManual[i] === this.robots[i].ctrl.shots, color: targets.color,
      aim: shot ? { good: shot.good, moving: shot.moving, rangeErrorIn: shot.rangeErrorIn, turnDeg: shot.turnDeg } : undefined };
  }

  /**
   * XG Bot extras on top of the driver's command:
   *  - F-Down toggles the L3 / L4 gate valve (aux2: -1 = gate across = L4, the start state; +1 = swung clear = L3).
   *  - F-Up runs the load macro: grip the bag in the claw, wind the catapult if it isn't cocked, flip the arm up over
   *    the basket, open, and flip the claw back down to the floor. Driving stays live; F-Up again or any manual
   *    claw / arm / winch input cancels it.
   *  - Fire with the claw folded: the shot would hit it, so the arm dips to clear the selected shot first and the shot
   *    fires by itself as soon as it's clear (any other arm angle fires straight away).
   */
  private xgCommand(i: number, input: DriverInput | undefined, tapped: boolean, manual: RobotCommand): RobotCommand {
    const r = this.robots[i], ctrl = r.ctrl, now = this.sim.data.time;
    const gateTap = !!input?.fDown && !this.xgFDown[i];
    this.xgFDown[i] = !!input?.fDown;
    if (gateTap) {
      this.xgGate[i] = (this.xgGate[i] ?? -1) > 0 ? -1 : 1;
      this.xgGateManual[i] = ctrl.shots; // the driver's choice holds until the next shot
      this.stmMessage(i, this.xgGate[i] > 0 ? 'Gate clear · L3 shot' : 'Gate across · L4 shot');
    } else if (this.xgGateManual[i] !== ctrl.shots && ['ready', 'settling'].includes(ctrl.slingshotState)) {
      // A coloured load belongs on its pyramid. For a yellow load, favour
      // the better aligned target when both launch paths are in range.
      const t = this.xgTargets(i);
      const want = (t.color && t.color !== 'yellow') || (t.L3 && (!t.L4 || t.L3.miss <= t.L4.miss))
        ? 1 : t.L4 ? -1 : undefined;
      if (want !== undefined && want !== (this.xgGate[i] ?? -1)) {
        this.xgGate[i] = want;
        this.stmMessage(i, want > 0 ? 'Auto gate · L3 shot' : 'Auto gate · L4 lob');
      }
    }
    let cmd: RobotCommand = { ...manual, aux2: this.xgGate[i] ?? -1 };
    if (!input) {
      this.xgRun.delete(i);
      this.xgFirePending.delete(i);
      this.xgTrigger[i] = false;
      return cmd;
    }
    // XG's ratchet releases on a tap. Holding X must not keep the spring
    // released or continually reset its post-shot auto-wind delay.
    const trigger = (manual.aux ?? 0) <= -.05;
    const fire = trigger && !this.xgTrigger[i];
    this.xgTrigger[i] = trigger;
    if (trigger) cmd.aux = 0;
    // one button: L-Up (claw close) runs the whole grab -> flip -> drop -> lower sequence, like F-Up
    const closeTap = !!input.lUp && !this.xgLUp[i];
    this.xgLUp[i] = !!input.lUp;
    tapped ||= closeTap && !this.xgRun.has(i);
    const armDeg = ctrl.armAngle * 180 / Math.PI;
    let run = this.xgRun.get(i);
    // L-Up held after starting the sequence is part of it; L-Down (open), arm or winch input takes over
    const manualMech = Math.abs(manual.arm) >= .05 || manual.intake <= -.05 || (manual.aux ?? 0) >= .05;
    if (run && (tapped || manualMech || now - run.started > 6)) {
      this.xgRun.delete(i);
      this.xgFirePending.delete(i);
      this.armTargets[i] = null;
      this.stmMessage(i, now - run.started > 6 ? 'Timed out — check the bag' : 'Cancelled — manual control');
      run = undefined;
      tapped = false;
    }
    if (!run && tapped) {
      run = { phase: 'grip', at: now, started: now };
      this.xgRun.set(i, run);
    }
    if (fire && !this.xgFirePending.has(i)) {
      this.xgFirePending.set(i, { at: now, shots: ctrl.shots, loading: !!run });
    }
    if (run) cmd = this.xgStep(i, run, cmd, armDeg);
    if (now < this.xgBrakeUntil[i]) cmd = { ...cmd, left: 0, right: 0 };
    const pending = this.xgFirePending.get(i);
    if (!pending) return cmd;

    // Let the load macro finish its grip and drop instead of cancelling it
    // and firing an empty basket when the driver taps early.
    if (run && this.xgRun.has(i)) return cmd;
    if (pending.loading && !ctrl.loadedSlingshot) {
      this.xgFirePending.delete(i);
      this.stmMessage(i, 'Shot cancelled · no bag in the catapult');
      return cmd;
    }
    if (manual.arm > .05 || (manual.aux ?? 0) > .05 || now - pending.at > (pending.loading ? 6 : 2.5)) {
      this.xgFirePending.delete(i);
      this.stmMessage(i, 'Shot cancelled · check claw and winch');
      return cmd;
    }
    // At pickup speed the chassis travels another 6–7 inches during flight.
    // Brake a lined-up L3 shot through the swing, then return drive control.
    // The arm and bag still move entirely under the normal motor and contact forces.
    const aim = cmd.aux2 === 1 ? this.xgAim(i) : null;
    if (aim && aim.miss < 6 && (aim.moving || Math.max(Math.abs(cmd.left), Math.abs(cmd.right)) >= .02)) {
      pending.brakingAt ??= now;
    }
    if (pending.brakingAt !== undefined) cmd = { ...cmd, left: 0, right: 0 };
    const clearDeg = cmd.aux2 === 1 ? XG_L3_CLEAR_DEG : XG_FIRE_CLEAR_DEG;
    if (armDeg > clearDeg) {
      // Preserve an existing floor preset while the claw is already descending.
      if ((this.armTargets[i] ?? 0) > clearDeg * Math.PI / 180) {
        this.armTargets[i] = XG_FIRE_DIP_DEG * Math.PI / 180;
      }
      this.stmMessage(i, 'Shot queued · clearing the claw');
      return cmd;
    }
    if (!ctrl.winchWound) {
      this.stmMessage(i, 'Shot queued · rewinding');
      return cmd;
    }
    if (pending.brakingAt !== undefined) {
      if (aim?.moving && now - pending.brakingAt < .22) {
        this.stmMessage(i, 'Shot queued · braking');
        return cmd;
      }
      this.xgBrakeUntil[i] = now + .11;
    }
    return { ...cmd, aux: -1 };
  }

  private xgStep(i: number, run: { phase: 'grip' | 'wind' | 'flip' | 'drop' | 'return'; at: number; started: number }, cmd: RobotCommand, armDeg: number): RobotCommand {
    const ctrl = this.robots[i].ctrl, now = this.sim.data.time, since = now - run.at;
    const next = (phase: typeof run.phase) => { run.phase = phase; run.at = now; };
    const DEG = Math.PI / 180;
    switch (run.phase) {
      case 'grip':
        this.stmMessage(i, 'Gripping');
        // Close at pickup height so the pads straddle a bag lying flat.
        this.armTargets[i] = -XG_ARM_SWEEP * DEG;
        if (since < 0.3 || (since < 0.6 && !ctrl.gripping)) return { ...cmd, intake: 1, arm: 0 };
        if (!ctrl.gripping && !(ctrl.bagOn('jawL') && ctrl.bagOn('jawR'))) {
          this.xgRun.delete(i);
          this.stmMessage(i, 'No bag in the claw');
          return { ...cmd, intake: -1 };
        }
        next(['winding', 'released'].includes(ctrl.slingshotState) ? 'wind' : 'flip');
        return { ...cmd, intake: 0 };
      case 'wind':
        this.stmMessage(i, 'Cocking the catapult');
        if (['winding', 'released'].includes(ctrl.slingshotState)) return { ...cmd, aux: 1, intake: 0 };
        next('flip');
        return { ...cmd, intake: 0 };
      case 'flip':
        this.stmMessage(i, 'Flipping into the catapult');
        this.armTargets[i] = 0;
        if (armDeg > -5) next('drop');
        return { ...cmd, arm: 0, intake: 0 };
      case 'drop':
      case 'return':
        if (run.phase === 'drop') {
          // Start back once both pads are open and the bag is on the basket.
          // A missed or bouncing bag still gets the full drop window.
          const clear = since >= .16 && ctrl.joint('jawL') > 22 * DEG && ctrl.joint('jawR') > 22 * DEG
            && ctrl.bagOn('cata');
          if (!clear && since < .35) {
            this.stmMessage(i, 'Dropping');
            return { ...cmd, intake: -1 };
          }
          next('return');
        }
        this.stmMessage(i, 'Lowering the claw');
        this.armTargets[i] = -XG_ARM_SWEEP * DEG;
        if (armDeg < -XG_ARM_SWEEP + 8 || now - run.at > 1.2) {
          this.xgRun.delete(i);
          // Keep the pickup preset until the driver moves the arm.
          this.stmMessage(i, ctrl.loadedSlingshot ? 'Loaded — E-Down fires' : 'Dropped — check the catapult');
        }
        return { ...cmd, arm: 0, intake: -1 };
    }
  }

  private partnerInput(robot: RunnerRobot): DriverInput {
    const { data, bagBodyIds } = this.sim;
    const position = (body: number): [number, number] => [data.xpos[body * 3] / IN, data.xpos[body * 3 + 1] / IN];
    const body = robot.ctrl.bodies.chassis;
    const human = this.robots.find(r => r.slot.driver === 'player1')!;
    const input = this.partner!.step({
      position: position(body), heading: Math.atan2(data.xmat[9 * body + 3], data.xmat[9 * body]),
      partner: position(human.ctrl.bodies.chassis), elapsed: this.elapsed,
      held: this.partnerBagColor, armAngle: robot.ctrl.armAngle,
      bags: this.bags.flatMap((bag, i) => {
        if (this.outOfField.has(bag.id) || this.parked.has(bag.id)) return [];
        const b = bagBodyIds[i][0];
        return [{ id: bag.id, color: bag.color, position: position(b), height: data.xpos[3 * b + 2] / IN,
          scored: (this.lastScore.perBag[bag.id]?.points ?? 0) > 0 }];
      }),
    });
    if (input.matchLoad && this.setup.loader === 'manual') this.loader.request(robot.slot.team);
    return input;
  }

  /** Skills: stop early (RSC8). Records the Stop Time only if the team opted in before the match. */
  endEarly() {
    if (this.phase !== 'running') return;
    if (this.execution && !this.codingSkills) { this.stopRoutine(); return; }
    if (this.codingSkills) { this.stopRoutine(); this.paused = false; }
    if (this.setup.stopTimeOptIn) this.stopTime = Math.floor(this.timeRemaining); // whole seconds of time left
    this.beginSettling();
  }

  /** One-button arm heights (keys 1-4, 0). Returns false if the robot has no arm. */
  setArmPreset(robotIndex: number, preset: ArmPreset): boolean {
    const r = this.robots[robotIndex];
    const angles = r && armPresetAngles(r.spec);
    if (!angles) return false;
    if (this.stm.delete(robotIndex)) this.stmMessage(robotIndex, 'Cancelled — arm preset selected');
    if (r.slot.robot === 'xg' && (preset === 'L3' || preset === 'top')) {
      this.xgGate[robotIndex] = preset === 'L3' ? 1 : -1;
      this.xgGateManual[robotIndex] = r.ctrl.shots;
      this.stmMessage(robotIndex, preset === 'L3' ? 'Gate clear · L3 shot' : 'Gate across · L4 shot');
    }
    this.armTargets[robotIndex] = angles[preset];
    r.ctrl.autoLoad = preset === 'L3' && r.spec.autoLoadDwell !== undefined;
    return true;
  }

  requestLoad(team: Team) { return (!this.execution || this.codingSkills) && this.phase === 'running' && !this.paused && !this.resumeIn && this.loader.request(team); }

  private beginSettling() { this.phase = 'settling'; this.settle = 0; }

  /**
   * Practice: loads never run out. When a zone's table is empty, the next load is a bag of that colour lying loose
   * on the floor (not scored, not near a robot, not already in a zone) — it's "picked up and handed to the loader".
   */
  private recycleLoads(dt: number) {
    this.recycleT += dt;
    if (this.recycleT < 0.5) return;
    this.recycleT = 0;
    const scored = this.lastScore.perBag;
    const { mj, model, data } = this.sim;
    for (const team of ['red', 'blue'] as Team[]) {
      if (this.loader.loadsLeft(team) > 0) continue;
      const pick = this.bags.find((b) => {
        if (b.color !== team || scored[b.id]?.goal) return false;
        const bi = mj.mj_name2id(model, mj.mjtObj.mjOBJ_BODY.value, `bag:${b.id}`);
        const x = data.xpos[3 * bi], y = data.xpos[3 * bi + 1], z = data.xpos[3 * bi + 2];
        if (z > 1.2 * IN || Math.abs(x) > FIELD.length / 2 - 7 * IN) return false; // on the floor, not in a zone/table
        return this.robots.every((r) => {
          const c = r.ctrl.bodies.chassis;
          return Math.hypot(data.xpos[3 * c] - x, data.xpos[3 * c + 1] - y) > 0.45;
        });
      });
      if (pick) this.loader.enqueue(team, pick.id);
    }
  }

  private finish() {
    this.phase = 'ended';
    this.lastScore = this.judge();
    const result: MatchResult = {
      setup: this.setup, score: this.lastScore, warnings: [...this.warnings.values()], stopTime: this.stopTime,
      loadsUsed: { red: this.loader.loadsUsed('red'), blue: this.loader.loadsUsed('blue') }, endedAt: Date.now(),
    };
    this.onEnd?.(result);
  }

  private judge() { return this.referee ? scoreBags(this.referee.snapshot(), Field.GOALS) : this.lastScore; }

  private atRest() {
    const v = this.sim.data.qvel;
    for (let k = 0; k < this.sim.model.nv; k++) if (Math.abs(v[k]) > 0.05) return false;
    return true;
  }

  /** Rule monitor, 4x a second: SG6 (more than one bag), SG2 (11 x 24 footprint), SG4 (bags leaving the field). */
  private monitor(dt: number) {
    this.monitorT += dt;
    if (this.monitorT < 0.25) return;
    const step = this.monitorT;
    this.monitorT = 0;
    const active: RuleWarning[] = [];
    const { model, data, mj } = this.sim;

    // bags in contact with each robot
    const touching = new Map<RunnerRobot, Set<string>>();
    for (const r of this.robots) {
      const root = r.ctrl.grippedRoot;
      if (root === undefined) continue;
      const index = this.sim.bagBodyIds.findIndex(ids => ids[0] === root);
      if (index >= 0) touching.set(r, new Set([this.bags[index].id]));
    }
    const bagOfGeom = (g: number) => { const n: string = mj.mj_id2name(model, mj.mjtObj.mjOBJ_GEOM.value, g) ?? ''; return n.startsWith('bag:') ? n.slice(4, n.lastIndexOf(':')) : null; };
    const vec = data.contact; const nc = vec.size();
    for (let k = 0; k < nc; k++) {
      const c = vec.get(k)!; const g1 = c.geom1, g2 = c.geom2; c.delete?.();
      for (const r of this.robots) {
        const other = r.geoms.has(g1) ? g2 : r.geoms.has(g2) ? g1 : -1;
        const bag = other >= 0 ? bagOfGeom(other) : null;
        if (!bag) continue;
        if (!touching.has(r)) touching.set(r, new Set());
        touching.get(r)!.add(bag);
      }
    }
    vec.delete();
    // SG6: a bag counts as controlled by a robot once it's lifted off the floor or carried/pushed more than ~1 tile
    const seen = new Set<string>();
    for (const r of this.robots) {
      let controlled = 0;
      const isPartner = this.partner && r.slot.driver === 'ai';
      if (isPartner) this.partnerBagColor = undefined;
      for (const bag of touching.get(r) ?? []) {
        seen.add(bag);
        const bi = mj.mj_name2id(model, mj.mjtObj.mjOBJ_BODY.value, `bag:${bag}`);
        const p: [number, number] = [data.xpos[3 * bi], data.xpos[3 * bi + 1]];
        const c = this.carried.get(bag);
        if (!c || c.robot !== r.spec.id) this.carried.set(bag, { robot: r.spec.id, last: p, dist: 0 });
        else { c.dist += Math.hypot(p[0] - c.last[0], p[1] - c.last[1]); c.last = p; }
        const lifted = data.xpos[3 * bi + 2] > 1.6 * IN;
        if (lifted || this.carried.get(bag)!.dist > 12 * IN || bag === `preload-${r.slot.team}`) {
          controlled++;
          if (isPartner) this.partnerBagColor ??= this.bags.find(b => b.id === bag)?.color;
        }
      }
      this.heldFlags[this.robots.indexOf(r)] = controlled > 0;
      if (controlled > 1) active.push({ code: 'SG6', message: `${r.slot.team === 'red' ? 'Red' : 'Blue'} robot is controlling ${controlled} bags — max 1 (SG6)` });

      // footprint: chassis-frame extent of the robot's geoms (bounding spheres), must fit 11 x 24 in (SG2)
      // each geom's local bounding box (geom_aabb: centre + half sizes) transformed to world, corners only
      const pts: [number, number][] = [];
      const ab = model.geom_aabb, gx = data.geom_xpos, gm = data.geom_xmat;
      for (const g of r.geoms) {
        for (let c = 0; c < 8; c++) {
          const l = [0, 1, 2].map((a) => ab[6 * g + a] + ((c >> a) & 1 ? 1 : -1) * ab[6 * g + 3 + a]);
          pts.push([
            gx[3 * g] + gm[9 * g] * l[0] + gm[9 * g + 1] * l[1] + gm[9 * g + 2] * l[2],
            gx[3 * g + 1] + gm[9 * g + 3] * l[0] + gm[9 * g + 4] * l[1] + gm[9 * g + 5] * l[2],
          ]);
        }
      }
      const q = data.xquat, b = r.ctrl.bodies.chassis;
      const yaw = Math.atan2(2 * (q[4 * b] * q[4 * b + 3] + q[4 * b + 1] * q[4 * b + 2]), 1 - 2 * (q[4 * b + 2] ** 2 + q[4 * b + 3] ** 2));
      for (const w of checkExpansion(pts, yaw)) active.push({ ...w, message: `${r.slot.team === 'red' ? 'Red' : 'Blue'}: ${w.message}` });
    }

    // bags out of the field (not re-introduced; SG4)
    for (const bag of this.bags) {
      if (this.parked.has(bag.id) && this.loader.loadsLeft('red') + this.loader.loadsLeft('blue') > 0 && this.isOnTable(bag.id)) continue;
      const bi = mj.mj_name2id(model, mj.mjtObj.mjOBJ_BODY.value, `bag:${bag.id}`);
      const x = data.xpos[3 * bi], y = data.xpos[3 * bi + 1];
      if ((Math.abs(x) > FIELD.length / 2 + 1 * IN || Math.abs(y) > FIELD.width / 2 + 1 * IN) && !this.outOfField.has(bag.id)) {
        this.outOfField.add(bag.id);
        this.warnings.set(`SG4:${bag.id}`, { code: 'SG4', message: `A ${bag.color} bag left the field and can't be re-introduced (SG4)` });
      }
    }
    for (const w of active) this.warnings.set(w.code, w);
    this.active = active;
  }

  private isOnTable(id: string) {
    const { mj, model, data } = this.sim;
    const bi = mj.mj_name2id(model, mj.mjtObj.mjOBJ_BODY.value, `bag:${id}`);
    return Math.abs(data.xpos[3 * bi]) > FIELD.length / 2 + 1 * IN;
  }

  private trainingReadout() {
    const target = drillTarget(this.setup);
    if (!target) return;
    const index = this.bags.findIndex(b => b.id === target.bag);
    const id = this.sim.bagBodyIds[index]?.[0];
    if (id === undefined) return;
    const ctrl = this.robots[0].ctrl, pos = this.sim.data.xpos;
    const sign = this.setup.drillSide === 'blue' ? -1 : 1;
    const ch = 3 * ctrl.bodies.chassis;
    // Along-track distance to the drill's starting shot. Only drives the coach.
    // The arm reaches L4 with the scoop against the base. At the manual mark
    // the robot's rear is about 15 in from L1. STM starts in the load zone.
    const x = sign * pos[ch] / IN, y = sign * pos[ch + 1] / IN;
    const toStopIn = this.setup.drill === 'l4' ? Math.hypot(x - 12, y - 6) - 12.65
      : this.setup.drill === 'stm' ? 34 - x
      : this.setup.drill === 'xg-l3' ? y - (31.75 - XG_L3_THROW_IN) : y + 6.5;
    return {
      heightIn: pos[3*id+2]/IN,
      cradle: ctrl.bagOn('cradle'),
      shots: ctrl.shots,
      toStopIn, reversing: !!this.stm.get(0)?.reversing,
    };
  }

  live(): MatchLiveState {
    const t = this.timeRemaining;
    return {
      setup: this.setup,
      phase: this.phase,
      countdown: this.countdown,
      timeRemaining: t,
      score: this.lastScore,
      loadsLeft: { red: this.loader?.loadsLeft('red') ?? 0, blue: this.loader?.loadsLeft('blue') ?? 0 },
      loaderBusy: { red: this.loader?.busy('red') ?? false, blue: this.loader?.busy('blue') ?? false },
      warnings: this.active,
      driverSwapWindow: !this.practice && MODE_INFO[this.setup.mode].teamwork && this.phase === 'running' && t <= 35 && t >= 25,
      practice: this.practice,
      elapsed: this.elapsed,
      paused: this.paused,
      resumeIn: this.resumeIn,
      held: this.robots.map((_, i) => !!this.heldFlags[i]),
      training: this.trainingReadout(),
      mechanisms: this.robots.map((r, i) => ({
        shots: r.ctrl.shots,
        xg: r.slot.robot === 'xg' ? this.xgReadout(i) : undefined,
        armAngleRad: r.spec.arm ? r.ctrl.armAngle : undefined,
        armRangeRad: r.spec.arm ? [r.spec.arm.range[0] * Math.PI / 180, r.spec.arm.range[1] * Math.PI / 180] : undefined,
        intake: this.phase === 'running' ? r.ctrl.intakeCommand : 0,
        slingshot: this.pendingManualFire.has(i) || this.xgFirePending.has(i) ? 'queued' : r.ctrl.slingshotState,
      })),
      stm: this.robots.map((_, i) => {
        const message = this.stmFeedback.get(i);
        return message && message.until > this.sim.data.time ? message.text : '';
      }),
    };
  }
}
