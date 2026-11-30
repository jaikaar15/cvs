import { describe, it, expect } from 'vitest';
import { MatchRunner, MATCH_SECONDS } from '../src/modes/runner';
import { defaultSetup, type MatchResult } from '../src/modes/setup';
import { ROBOHIVE_MEASURED } from '../src/robots/robohiveParts';
import { ROBOHIVE } from '../src/robots/robohiveSpec';
import { GOALS, LOAD_ZONES } from '../src/game/field';
import { IN, type DriverInput } from '../src/types';

const idle: DriverInput = { leftX: 0, leftY: 0, rightX: 0, rightY: 0, lUp: false, lDown: false, rUp: false, rDown: false, eUp: false, eDown: false, fUp: false, fDown: false, matchLoad: false, reset: false, cameraNext: false };
const fwd: DriverInput = { ...idle, leftY: 1 };

function bagXY(r: MatchRunner, id: string) {
  const { mj, model, data } = r.sim;
  const b = mj.mj_name2id(model, mj.mjtObj.mjOBJ_BODY.value, `bag:${id}`);
  return [data.xpos[3 * b], data.xpos[3 * b + 1], data.xpos[3 * b + 2]];
}
const inZone = (p: number[], team: 'red' | 'blue') => { const Z = LOAD_ZONES[team]; return p[0] > Z.min[0] && p[0] < Z.max[0] && p[1] > Z.min[1] && p[1] < Z.max[1]; };
function chassisXY(r: MatchRunner) { const b = r.robots[0].ctrl.bodies.chassis; const p = r.sim.data.xpos; return [p[3 * b], p[3 * b + 1]]; }

describe('match runner', () => {
  it('plays Teamwork with one fixed Flop partner and adds its score to the alliance', async () => {
    const r = new MatchRunner();
    const setup = defaultSetup('teamwork-ai');
    setup.robots[0].robot = 'robohive';
    setup.robots[1].robot = 'robohive'; // stale or edited preferences cannot change the bot
    setup.loader = 'manual';
    await r.start(setup);
    try {
      expect(r.robots.map(({ slot }) => [slot.driver, slot.robot])).toEqual([['player1', 'robohive'], ['ai', 'flop']]);
      const bot = r.robots[1].ctrl.bodies.chassis;
      const before = r.sim.data.xpos.slice(3 * bot, 3 * bot + 2);
      const humanBefore = chassisXY(r);
      for (let i = 0; i < 150; i++) r.frame(1 / 60, [idle]);
      expect(r.phase).toBe('countdown');
      expect(Math.hypot(r.sim.data.xpos[3 * bot] - before[0], r.sim.data.xpos[3 * bot + 1] - before[1])).toBeLessThan(IN);
      while (r.elapsed < 12 && !r.live().score.perBag['preload-blue']?.points) r.frame(1 / 60, [idle]);
      expect(r.live().score.perBag['preload-blue'].points).toBeGreaterThan(0);
      expect(r.live().score.total).toBeGreaterThan(0);
      expect(Math.hypot(chassisXY(r)[0] - humanBefore[0], chassisXY(r)[1] - humanBefore[1])).toBeLessThan(IN);
    } finally { r.sim.dispose(); }
  }, 60000);

  it('teamwork solo: robot + preload in the intake, partner preload in the blue zone, 16 loads waiting', async () => {
    const r = new MatchRunner();
    await r.start(defaultSetup('teamwork-solo'));
    expect(r.robots).toHaveLength(1);
    expect(r.bags.filter((b) => b.id.startsWith('load-red-'))).toHaveLength(8);
    expect(r.bags.filter((b) => b.id.startsWith('load-blue-'))).toHaveLength(8);
    for (let t = 0; t < 2.0; t += 0.02) r.frame(0.02, [idle]);
    expect(inZone(bagXY(r, 'preload-blue'), 'blue')).toBe(true);
    // our preload is resting on/in the robot (touching a robot geom)
    const snap = r.referee.snapshot();
    expect(snap.find((b) => b.id === 'preload-red')!.touchingRobot).toBe(true);
    expect(r.live().loadsLeft).toEqual({ red: 8, blue: 8 });
  }, 60000);

  it('robots can\'t move during the countdown; the clock runs and inputs work once it starts', async () => {
    const r = new MatchRunner();
    await r.start(defaultSetup('teamwork-solo'));
    const p0 = chassisXY(r);
    for (let t = 0; t < 2.5; t += 0.02) r.frame(0.02, [fwd]);
    expect(r.phase).toBe('countdown');
    expect(Math.hypot(chassisXY(r)[0] - p0[0], chassisXY(r)[1] - p0[1])).toBeLessThan(0.005);
    for (let t = 0; t < 1.5; t += 0.02) r.frame(0.02, [fwd]);
    expect(r.phase).toBe('running');
    expect(Math.hypot(chassisXY(r)[0] - p0[0], chassisXY(r)[1] - p0[1])).toBeGreaterThan(0.1);
    // red zone gets its first load while the blue zone still holds the partner's preload
    for (let t = 0; t < 1.5; t += 0.02) r.frame(0.02, [idle]);
    expect(r.live().loadsLeft.red).toBe(7);
    expect(r.live().loadsLeft.blue).toBe(8);
  }, 60000);

  it('no false footprint (SG2) or possession (SG6) warnings for a stowed robot holding its preload', async () => {
    const r = new MatchRunner();
    await r.start(defaultSetup('teamwork-solo'));
    let warned: string[] = [];
    for (let t = 0; t < 6; t += 0.02) warned = warned.concat(r.frame(0.02, [idle]).warnings.map((w) => w.code));
    expect(warned).toEqual([]);
  }, 60000);

  it.each([0, 45, 90])('RoboHive seats a floor bag in 1.5 s after contact at yaw %i°', async (yawDeg) => {
    const r = new MatchRunner();
    const setup = defaultSetup('teamwork-solo');
    setup.robots[0].robot = 'robohive';
    await r.start(setup);
    try {
      const { model, data, mj } = r.sim;
      const chassis = r.robots[0].ctrl.bodies.chassis;
      const joint = model.body_jntadr[chassis];
      const pose = model.jnt_qposadr[joint], robotVelocity = model.jnt_dofadr[joint];
      // Start in open floor with the cradle empty and a single bag ahead of the intake.
      const x = -0.70, y = -0.60, target = 'red-1';
      data.qpos.set([x, y], pose);
      data.qpos.set([Math.SQRT1_2, 0, 0, Math.SQRT1_2], pose + 3);
      r.loader.place('preload-red', { x: -0.85, y: 0.75, z: 0.015, yawDeg: 0 });
      r.loader.place(target, { x, y: y + (ROBOHIVE.ramp.foot[0][0] + 5) * IN, z: 0.015, yawDeg: yawDeg + 90 });
      const bag = mj.mj_name2id(model, mj.mjtObj.mjOBJ_BODY.value, `bag:${target}`);
      const bagVelocity = model.jnt_dofadr[model.body_jntadr[bag]];
      while (r.phase === 'countdown') r.frame(0.02, [idle]);

      let firstContact: number | undefined;
      let stableSince: number | undefined;
      for (let frame = 0; frame < 150; frame++) {
        r.frame(0.02, [frame < 60 ? { ...idle, leftY: 0.3 } : idle]);
        const touching = r.referee.snapshot().find((b) => b.id === target)!.touchingRobot;
        if (touching) firstContact ??= r.elapsed;
        const localX = (data.xpos[3 * bag + 1] - data.xpos[3 * chassis + 1]) / IN;
        const localZ = (data.xpos[3 * bag + 2] - data.xpos[3 * chassis + 2]) / IN;
        const { floorX, floorZ } = ROBOHIVE.cradle;
        const inside = localX > floorX[0] && localX < floorX[1] && Math.abs(localZ - floorZ - 0.55) < 0.3;
        const speed = Math.hypot(...[0, 1, 2].map((axis) => data.qvel[bagVelocity + axis] - data.qvel[robotVelocity + axis]));
        if (touching && inside && speed < 0.025) {
          stableSince ??= r.elapsed;
          if (r.elapsed - stableSince >= 0.15) break;
        } else stableSince = undefined;
      }
      expect(firstContact).toBeDefined();
      expect(stableSince).toBeDefined();
      expect(r.elapsed - stableSince!).toBeGreaterThanOrEqual(0.15);
      expect(stableSince! - firstContact!).toBeLessThanOrEqual(1.5);
    } finally { r.sim.dispose(); }
  }, 60000);

  it('RoboHive top preset reaches its modeled stop with the cradle clear of L4', async () => {
    const r = new MatchRunner();
    const setup = defaultSetup('teamwork-solo');
    setup.robots[0].robot = 'robohive';
    await r.start(setup);
    try {
      for (let frame = 0; frame < 175; frame++) r.frame(0.02, [idle]);
      expect(r.phase).toBe('running');
      expect(r.setArmPreset(0, 'top')).toBe(true);
      for (let frame = 0; frame < 100; frame++) r.frame(0.02, [idle]);

      const robot = r.robots[0];
      const { mj, model, data } = r.sim;
      const floor = mj.mj_name2id(model, mj.mjtObj.mjOBJ_GEOM.value, `robot:${robot.spec.id}:cradle:0`);
      const bottom = data.geom_xpos[3 * floor + 2] - [0, 1, 2].reduce(
        (depth, axis) => depth + Math.abs(data.geom_xmat[9 * floor + 6 + axis]) * model.geom_size[3 * floor + axis], 0,
      );
      const l4 = GOALS.find((goal) => goal.id === 'L4-a')!;
      expect(robot.ctrl.armAngle * 180 / Math.PI).toBeCloseTo(ROBOHIVE_MEASURED.arm.armRangeDeg[1], 0);
      // The forward stop passes the highest point of the arc, trading height
      // for reach. Its lowest corner must still clear the L4 platform.
      expect(bottom - l4.z).toBeGreaterThan(0.25 * IN);
      const chassis = robot.ctrl.bodies.chassis;
      const dx = data.geom_xpos[3 * floor] - data.xpos[3 * chassis];
      const dy = data.geom_xpos[3 * floor + 1] - data.xpos[3 * chassis + 1];
      const forward = dx * data.xmat[9 * chassis] + dy * data.xmat[9 * chassis + 3];
      expect(forward / IN).toBeGreaterThan(12);
    } finally {
      r.sim.dispose();
    }
  }, 60000);

  it('skills: red zone only, 4 red + 4 blue, robot starts by the red pyramid', async () => {
    const r = new MatchRunner();
    await r.start(defaultSetup('driving-skills'));
    const loads = r.bags.filter((b) => b.id.startsWith('load-'));
    expect(loads.map((b) => b.color)).toEqual(['red', 'blue', 'red', 'blue', 'red', 'blue', 'red', 'blue']);
    expect(r.live().loadsLeft).toEqual({ red: 8, blue: 0 });
    const [, y] = chassisXY(r);
    expect(y).toBeGreaterThan(0); // +Y wall = the wall shared with the red pyramid
  }, 60000);

  it('ends at 0:00, cuts inputs, judges after everything settles, and reports a result', async () => {
    const r = new MatchRunner();
    await r.start(defaultSetup('teamwork-solo'));
    let result: MatchResult | null = null;
    r.onEnd = (res) => { result = res; };
    for (let t = 0; t < 3.1; t += 0.02) r.frame(0.02, [idle]);
    r.elapsed = MATCH_SECONDS - 0.5; // fast-forward
    for (let t = 0; t < 6 && !result; t += 0.02) r.frame(0.02, [fwd]);
    expect(r.phase).toBe('ended');
    expect(result).not.toBeNull();
    expect(result!.score.total).toBeGreaterThanOrEqual(0);
    expect(r.robots[0].ctrl.command).toEqual({ left: 0, right: 0, arm: 0, intake: 0 });
  }, 60000);

  it('skills Stop Time: only recorded when opted in', async () => {
    for (const optIn of [false, true]) {
      const r = new MatchRunner();
      await r.start({ ...defaultSetup('driving-skills'), stopTimeOptIn: optIn });
      let result: MatchResult | null = null;
      r.onEnd = (res) => { result = res; };
      for (let t = 0; t < 3.1; t += 0.02) r.frame(0.02, [idle]);
      r.elapsed = 18.2;
      r.endEarly();
      for (let t = 0; t < 6 && !result; t += 0.02) r.frame(0.02, [idle]);
      expect(result!.stopTime).toBe(optIn ? 41 : 0);
    }
  }, 60000);
});
