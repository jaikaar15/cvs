// Normal-input diagnostic. Optional lane fixtures change only the initial robot
// and target-bag positions, before countdown; they are not normal UI evidence.
import { mkdirSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { MatchRunner } from '../src/modes/runner';
import { defaultSetup } from '../src/modes/setup';
import { emptyInput, mapKeys, PLAYER1_KEYS } from '../src/input/keyboard';
import { IN } from '../src/types';

interface Trial {
  name: string; fps?: number; frames?: number[]; pre?: number;
  pickup?: number; x?: number; wait: number; lane?: number; startX?: number;
  beforeTrigger?: { seconds: number; keys: string[] }[];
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
  const r = new MatchRunner(), setup = defaultSetup('practice');
  setup.robots[0].robot = 'robohive'; setup.drill = 'stm';
  await r.start(setup);
  try {
    const { model, data, mj } = r.sim, robot = r.robots[0], ctrl = robot.ctrl;
    if (trial.lane !== undefined) {
      const pose = model.jnt_qposadr[model.body_jntadr[ctrl.bodies.chassis]];
      data.qpos[pose + 1] = trial.lane * IN;
      if (trial.startX !== undefined) data.qpos[pose] = trial.startX * IN;
      r.loader.place('red-1', { x: 42 * IN, y: trial.lane * IN, z: .015, yawDeg: 90 });
      mj.mj_forward(model, data);
    }
    const bag = mj.mj_name2id(model, mj.mjtObj.mjOBJ_BODY.value, 'bag:red-1');
    const names = Array.from({ length: model.ngeom }, (_, g) => mj.mj_id2name(model, mj.mjtObj.mjOBJ_GEOM.value, g) ?? '');
    const warnings = new Set<string>();
    const contacts = new Map<string, { first: number; last: number; minimumDistance: number; samples: number }>();
    const messages: unknown[] = [], series: unknown[] = [];
    let frame = 0, lastMessage = '', lastShot = 0;
    const snapshot = () => ({ time: r.elapsed, physicsTime: data.time, pose: r.robotPose(),
      bagXYZ: Array.from(data.xpos.slice(bag * 3, bag * 3 + 3)), state: ctrl.slingshotState,
      ready: ctrl.readySlingshot, shots: ctrl.shots, score: r.live().score.perBag['red-1'] });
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
      for (let n = 0; n < 300 && r.robotPose().x / IN < trial.x; n++) step(drive);
    } else advance(trial.pickup!, drive);
    const afterPickup = snapshot();
    advance(trial.wait);
    for (const segment of trial.beforeTrigger ?? []) advance(segment.seconds, mapKeys(new Set(segment.keys), PLAYER1_KEYS));
    const beforeStm = snapshot();
    advance(.25, trigger); advance(10);
    const result = { ...trial, afterPickup, beforeStm, final: snapshot(), warnings: [...warnings],
      contacts: Object.fromEntries(contacts), messages, series };
    results.push(result);
    console.log(JSON.stringify({ ...trial, afterPickup, beforeStm, final: result.final, warnings: result.warnings, messages }));
    writeFileSync(out + '/results.json', JSON.stringify({ sourceCommit,
      input: 'held keyboard mapping; optional lane is a pre-countdown fixture; no native event timing captured', results }, null, 2));
  } finally { r.sim.dispose(); }
  await new Promise(resolve => setTimeout(resolve, 0));
}
