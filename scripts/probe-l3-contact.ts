// Compare real floor pickup / release with only the keyboard event stream varied.
// Blue is the existing test's mirrored start fixture, staged before countdown.
import { writeFileSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { MatchRunner } from '../src/modes/runner';
import { defaultSetup } from '../src/modes/setup';
import { KeyboardDriver, PLAYER1_KEYS } from '../src/input/keyboard';
import { BAG_STARTS } from '../src/game/field';
import { ROBOHIVE } from '../src/robots/robohiveSpec';
import { IN } from '../src/types';

const out = process.env.CVS_ARTIFACTS ?? 'artifacts/native-input/contact';
mkdirSync(out, { recursive: true });
const sourceCommit = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
const results: unknown[] = [];
const cases = JSON.parse(process.env.CVS_CASES ?? '[{"side":"red","seconds":1.6},{"side":"blue","seconds":1.6},{"side":"red","seconds":1.2},{"side":"blue","seconds":1.2}]');
for (const config of cases) {
  const r = new MatchRunner(), setup = defaultSetup('practice');
  setup.robots[0] = { team: config.side, robot: 'robohive', driver: 'player1' };
  setup.drill = 'manual-l3';
  await r.start(setup);
  const target = new EventTarget(), keyboard = new KeyboardDriver([PLAYER1_KEYS]);
  keyboard.attach(target as unknown as Window);
  const key = (type: string, code: string, shiftKey = false) => {
    const event = new Event(type, { cancelable: true });
    Object.assign(event, { code, shiftKey }); target.dispatchEvent(event);
  };
  try {
    const { model, data, mj } = r.sim, robot = r.robots[0], id = config.side === 'red' ? 'red-1' : 'blue-1';
    if (config.side === 'blue') {
      const qa = model.jnt_qposadr[model.body_jntadr[robot.ctrl.bodies.chassis]];
      data.qpos.set([43 * IN, -4.2 * IN], qa);
      data.qpos.set([Math.SQRT1_2, 0, 0, Math.SQRT1_2], qa + 3);
      const blueStart = BAG_STARTS.find(b => b.id === 'blue-1')!;
      r.loader.place('red-1', { x: blueStart.x, y: blueStart.y, z: .015, yawDeg: blueStart.yawDeg });
      r.loader.place('blue-1', { x: 43 * IN, y: (-4.2 + ROBOHIVE.ramp.foot[0][0] + 5) * IN, z: .015, yawDeg: 180 });
      mj.mj_forward(model, data);
    }
    if (config.lateralIn) {
      const dx = (config.side === 'red' ? 1 : -1) * config.lateralIn * IN;
      for (const b of [robot.ctrl.bodies.chassis, mj.mj_name2id(model, mj.mjtObj.mjOBJ_BODY.value, `bag:${id}`)]) {
        data.qpos[model.jnt_qposadr[model.body_jntadr[b]]] += dx;
      }
      mj.mj_forward(model, data);
    }
    const names = Array.from({ length: model.ngeom }, (_, g) => mj.mj_id2name(model, mj.mjtObj.mjOBJ_GEOM.value, g) ?? '');
    const body = mj.mj_name2id(model, mj.mjtObj.mjOBJ_BODY.value, `bag:${id}`);
    const dof = model.jnt_dofadr[model.body_jntadr[body]];
    const contacts = new Map<string, { first: number; last: number; samples: number; maxNormalZ: number }>();
    const robotBrace = new Set<string>(), series: unknown[] = [], warnings = new Set<string>();
    const before = r.sim.beforeStep;
    let contactStep = 0;
    r.sim.beforeStep = () => {
      before?.();
      if (++contactStep % (config.contactEverySteps ?? 1) !== 0) return;
      const list = data.contact;
      for (let i = 0; i < list.size(); i++) {
        const c = list.get(i)!, a = names[c.geom1], b = names[c.geom2];
        if ((robot.geoms.has(c.geom1) && /field:(wall-structure|barrier)/.test(b)) || (robot.geoms.has(c.geom2) && /field:(wall-structure|barrier)/.test(a))) robotBrace.add(`${a} / ${b}`);
        const other = a.startsWith(`bag:${id}:`) ? b : b.startsWith(`bag:${id}:`) ? a : '';
        if (other && !other.startsWith(`bag:${id}:`)) {
          const entry = contacts.get(other) ?? { first: data.time, last: data.time, samples: 0, maxNormalZ: 0 };
          entry.last = data.time; entry.samples++; entry.maxNormalZ = Math.max(entry.maxNormalZ, Math.abs(c.frame[2])); contacts.set(other, entry);
        }
        c.delete?.();
      }
      list.delete?.();
    };
    let frame = 0;
    const step = () => {
      r.frame(1 / 60, [keyboard.read(0)]);
      if (++frame % 3 === 0 && r.phase !== 'countdown') {
        const live = r.live();
        live.warnings.forEach(w => warnings.add(w.message));
        series.push({ t: r.elapsed, physicsTime: data.time, pose: r.robotPose(), bagXYZ: Array.from(data.xpos.slice(3 * body, 3 * body + 3)), bagQuat: Array.from(data.xquat.slice(4 * body, 4 * body + 4)), bagVelocity: Array.from(data.qvel.slice(dof, dof + 6)), arm: live.mechanisms?.[0]?.armAngleRad, shots: robot.ctrl.shots, state: robot.ctrl.slingshotState, score: live.score.perBag[id] });
      }
    };
    const advance = (s: number) => { for (let n = 0; n < Math.ceil(s * 60); n++) step(); };
    while (r.phase === 'countdown') step();
    advance(2);
    key('keydown', 'KeyW', true); const delivered = keyboard.read(0); advance(config.seconds); key('keyup', 'KeyW');
    const afterPickup = r.robotPose();
    for (let n = 0; n < 360 && !robot.ctrl.readySlingshot; n++) step();
    if (config.loadedMoveSeconds) {
      const code = config.loadedMoveSeconds > 0 ? 'KeyW' : 'KeyS';
      key('keydown', code, true); advance(Math.abs(config.loadedMoveSeconds)); key('keyup', code);
      advance(config.settleAfterMove ?? 0);
    }
    const atFire = { time: r.elapsed, pose: r.robotPose(), ready: robot.ctrl.readySlingshot, held: robot.ctrl.loadedSlingshot };
    key('keydown', 'KeyX'); advance(.04); key('keyup', 'KeyX'); advance(9);
    const result = { ...config, delivered, afterPickup, atFire, score: r.live().score.perBag[id], total: r.live().score.total, robotBrace: [...robotBrace], warnings: [...warnings], bagContacts: Object.fromEntries(contacts), series };
    results.push(result); console.log(JSON.stringify({ ...config, delivered: delivered.leftY, afterPickup, atFire, score: result.score, robotBrace: result.robotBrace, warnings: result.warnings }));
    writeFileSync(`${out}/results.json`, JSON.stringify({ sourceCommit, input: 'W keydown with shiftKey=true and no separate Shift keydown', fixture: 'normal red manual drill; existing mirrored blue pre-countdown fixture; no relocation after start, real contact/scoring', results }, null, 2));
  } finally { keyboard.detach(); r.sim.dispose(); }
}
