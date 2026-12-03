// Normal-input diagnostic. Optional lane fixtures change only the initial robot
// and target-bag positions, before countdown; they are not normal UI evidence.
import { mkdirSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { MatchRunner } from '../src/modes/runner';
import { defaultSetup } from '../src/modes/setup';
import { emptyInput, mapKeys, PLAYER1_KEYS } from '../src/input/keyboard';
import { IN } from '../src/types';
import { BAG_STARTS } from '../src/game/field';

interface Trial {
  name: string; fps?: number; frames?: number[]; pre?: number;
  pickup?: number; x?: number; wait: number; lane?: number; startX?: number;
  beforeTrigger?: { seconds: number; keys: string[] }[];
  side?: 'red' | 'blue';
  traceLanding?: boolean;
}
const sourceCommit = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
const out = process.env.CVS_ARTIFACTS ?? 'artifacts/stm-route';
mkdirSync(out, { recursive: true });
const trials: Trial[] = JSON.parse(process.env.CVS_CASES ?? JSON.stringify([
  { name: 'timed-60', fps: 60, pickup: 1.6, wait: 5 },
  { name: 'long-settle', fps: 60, pre: 4, pickup: 1.6, wait: 25 },
  { name: 'jitter', frames: [.017, .043, .025, .05, .016], pickup: 1.6, wait: 5 },
]));
const idle = emptyInput();
const drive = mapKeys(new Set(['ShiftLeft', 'KeyW']), PLAYER1_KEYS);
const trigger = mapKeys(new Set(['KeyC']), PLAYER1_KEYS);
const results: unknown[] = [];
for (const trial of trials) {
  const wallStarted = performance.now();
  const side = trial.side ?? 'red', sign = side === 'red' ? 1 : -1;
  const target = `${side}-1`;
  const r = new MatchRunner(), setup = defaultSetup('practice');
  setup.robots[0].robot = 'robohive'; setup.drill = 'stm';
  setup.robots[0].team = side;
  await r.start(setup);
  try {
    const { model, data, mj } = r.sim, robot = r.robots[0], ctrl = robot.ctrl;
    // Blue is an explicit pre-countdown diagnostic fixture, not a shipped drill.
    // Restore the red drill target to its original field pose, and move only the
    // blue target plus robot to the equivalent approach. No mid-run relocation.
    if (side === 'blue') {
      const pose = model.jnt_qposadr[model.body_jntadr[ctrl.bodies.chassis]];
      data.qpos[pose] *= -1; data.qpos[pose + 1] *= -1;
      data.qpos.set([0, 0, 0, 1], pose + 3);
      r.loader.place('red-1', { ...BAG_STARTS.find(b => b.id === 'red-1')!, z: .015 });
      r.loader.place(target, { x: -42 * IN, y: -20 * IN, z: .015, yawDeg: 90 });
      mj.mj_forward(model, data);
    }
    if (trial.lane !== undefined) {
      const pose = model.jnt_qposadr[model.body_jntadr[ctrl.bodies.chassis]];
      data.qpos[pose + 1] = sign * trial.lane * IN;
      if (trial.startX !== undefined) data.qpos[pose] = sign * trial.startX * IN;
      r.loader.place(target, { x: sign * 42 * IN, y: sign * trial.lane * IN, z: .015, yawDeg: 90 });
      mj.mj_forward(model, data);
    }
    const bag = mj.mj_name2id(model, mj.mjtObj.mjOBJ_BODY.value, 'bag:' + target);
    const names = Array.from({ length: model.ngeom }, (_, g) => mj.mj_id2name(model, mj.mjtObj.mjOBJ_GEOM.value, g) ?? '');
    const warnings = new Set<string>();
    const landing: unknown[] = [];
    let firstShotPhysics: number | undefined;
    if (trial.traceLanding) {
      const previous = r.sim.beforeStep;
      r.sim.beforeStep = () => {
        previous?.();
        if (!ctrl.shots) return;
        firstShotPhysics ??= data.time;
        if (data.time - firstShotPhysics > 2.5) return;
        const list = data.contact, touches: unknown[] = [];
        for (let k = 0; k < list.size(); k++) {
          const c = list.get(k)!;
          const a = names[c.geom1], b = names[c.geom2];
          if (a.startsWith(`bag:${target}:`) !== b.startsWith(`bag:${target}:`)) {
            touches.push({ a, b, distance: c.dist, point: Array.from(c.pos), normal: Array.from(c.frame).slice(0, 3) });
          }
          c.delete();
        }
        list.delete();
        const dof = model.jnt_dofadr[model.body_jntadr[bag]];
        const launch = (ctrl as any).launch;
        landing.push({ physicsTime: data.time, sinceShot: data.time - firstShotPhysics,
          bagXYZ: Array.from(data.xpos.slice(3 * bag, 3 * bag + 3)),
          velocity: Array.from(data.qvel.slice(dof, dof + 6)), armAngle: ctrl.armAngle,
          launch: launch ? { v: [...launch.v], since: launch.since, bags: launch.bags.size, clearFor: [...(launch.clearFor?.values() ?? [])], corrected: launch.corrected?.size } : null, touches });
      };
    }
    const contacts = new Map<string, { first: number; last: number; minimumDistance: number; samples: number }>();
    const messages: unknown[] = [], series: unknown[] = [];
    let frame = 0, lastMessage = '', lastShot = 0;
    const snapshot = () => ({ time: r.elapsed, physicsTime: data.time, pose: r.robotPose(),
      bagXYZ: Array.from(data.xpos.slice(bag * 3, bag * 3 + 3)), state: ctrl.slingshotState,
      ready: ctrl.readySlingshot, shots: ctrl.shots, score: r.live().score.perBag[target] });
    const step = (input = idle) => {
      const dt = trial.frames ? trial.frames[frame % trial.frames.length] : 1 / trial.fps!;
      frame++;
      const live = r.frame(dt, [input]);
      live.warnings.forEach(w => warnings.add(w.message));
      const message = live.stm?.[0] ?? '';
      if (message !== lastMessage) { messages.push({ message, ...snapshot() }); lastMessage = message; }
      if (ctrl.shots !== lastShot) { series.push({ event: 'shot', ...snapshot() }); lastShot = ctrl.shots; }
      if (frame % 3 === 0) series.push(snapshot());
      const list = data.contact;
      for (let k = 0; k < list.size(); k++) {
        const p = list.get(k)!;
        const aRobot = robot.geoms.has(p.geom1), bRobot = robot.geoms.has(p.geom2);
        if (aRobot !== bRobot) {
          const a = names[p.geom1], b = names[p.geom2], other = aRobot ? b : a;
          if (/field:(wall-structure|barrier)|bag:/.test(other)) {
            const key = a + ' / ' + b, prior = contacts.get(key);
            contacts.set(key, { first: prior?.first ?? r.elapsed, last: r.elapsed,
              minimumDistance: Math.min(prior?.minimumDistance ?? Infinity, p.dist), samples: (prior?.samples ?? 0) + 1 });
          }
        }
        p.delete?.();
      }
      list.delete?.();
      return dt;
    };
    const advance = (seconds: number, input = idle) => {
      let t = 0; while (t < seconds - 1e-9) t += step(input);
    };
    while (r.phase === 'countdown') step();
    advance(trial.pre ?? 2);
    if (trial.x !== undefined) {
      for (let n = 0; n < 300 && sign * r.robotPose().x / IN < trial.x; n++) step(drive);
    } else advance(trial.pickup!, drive);
    const afterPickup = snapshot();
    advance(trial.wait);
    for (const segment of trial.beforeTrigger ?? []) advance(segment.seconds, mapKeys(new Set(segment.keys), PLAYER1_KEYS));
    const beforeStm = snapshot();
    advance(.25, trigger); advance(10);
    const final = snapshot();
    const passed = ctrl.shots === 1 && final.score?.goal === `${side}-L3` && final.score.points === 12;
    if (process.env.CVS_ASSERT_L3 === '1' && !passed) process.exitCode = 1;
    const result = { ...trial, side, target, passed, wallSeconds: (performance.now() - wallStarted) / 1000, afterPickup, beforeStm, final, warnings: [...warnings],
      contacts: Object.fromEntries(contacts), messages, series, landing };
    results.push(result);
    console.log(JSON.stringify({ ...trial, side, passed, wallSeconds: result.wallSeconds, afterPickup, beforeStm, final: result.final, warnings: result.warnings, messages }));
    writeFileSync(out + '/results.json', JSON.stringify({ sourceCommit,
      input: 'held keyboard mapping; blue side and optional lane are pre-countdown fixtures; all other field bags retain original positions; no native event timing captured', results }, null, 2));
  } finally { r.sim.dispose(); }
  await new Promise(resolve => setTimeout(resolve, 0));
}
