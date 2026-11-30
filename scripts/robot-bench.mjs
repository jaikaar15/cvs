// Robot physics bench: drive/turn numbers, an intake robustness sweep and a full-field speed test for Flop.
// Usage: node scripts/robot-bench.mjs [intakeTrials=20] [seed=1]
// Loads the TypeScript sources through Vite's SSR loader, so it always benches the current src/.
import { createServer } from 'vite';
import loadMujoco from '@mujoco/mujoco';

const TRIALS = Number(process.argv[2] ?? 20);
let seed = Number(process.argv[3] ?? 1);
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

const vite = await createServer({ logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false }, optimizeDeps: { noDiscovery: true } });
const load = (p) => vite.ssrLoadModule(p);
const { IN } = await load('/src/types.ts');
const { fieldMjcf, BAG_STARTS, ROBOT_STARTS } = await load('/src/game/field.ts');
const { worldXml, TIMESTEP } = await load('/src/physics/sim.ts');
const { robotXml, robotActuatorsXml } = await load('/src/physics/robotMjcf.ts');
const { RobotController } = await load('/src/physics/robotControl.ts');
const { FLOP_PHYSICS, FLOP_INTAKE } = await load('/src/robots/flopSpec.ts');
const mj = await loadMujoco();

const FIELD = fieldMjcf();
const FLOOR = FIELD.split('\n').filter((l) => l.includes('name="field:floor"')).join('\n');
const DEG = 180 / Math.PI;

function world(fieldXml, robots, bags = []) {
  const xml = worldXml(fieldXml, bags, robots.map((r, k) => robotXml(r.spec, r.pose, k)).join(''), robots.map((r) => robotActuatorsXml(r.spec)).join('\n'));
  const m = mj.MjModel.from_xml_string(xml), d = new mj.MjData(m);
  mj.mj_forward(m, d);
  const rcs = robots.map((r) => new RobotController(mj, m, d, r.spec));
  const step = () => { for (const rc of rcs) rc.applyStep(); mj.mj_step(m, d); };
  return { m, d, rcs, step, free() { d.delete?.(); m.delete?.(); } };
}
const yawOf = (d, b) => { const q = d.xquat; const [w, x, y, z] = [q[4 * b], q[4 * b + 1], q[4 * b + 2], q[4 * b + 3]]; return Math.atan2(2 * (w * z + x * y), 1 - 2 * (y * y + z * z)) * DEG; };
const local = (d, b, f) => { const xp = d.xpos, xm = d.xmat; const dx = [0, 1, 2].map((k) => xp[3 * b + k] - xp[3 * f + k]); return [0, 1, 2].map((r) => xm[9 * f + r] * dx[0] + xm[9 * f + 3 + r] * dx[1] + xm[9 * f + 6 + r] * dx[2]); };

// 1. drive and turn on an open floor
{
  const w = world(FLOOR, [{ spec: FLOP_PHYSICS, pose: { x: -0.6, y: 0, yawDeg: 0 } }]);
  const rc = w.rcs[0], ch = rc.bodies.chassis;
  for (let i = 0; i < 150; i++) w.step();
  rc.setCommand({ left: 1, right: 1, arm: 0, intake: 0 });
  for (let i = 0; i < 750; i++) w.step();
  const x0 = w.d.xpos[3 * ch];
  for (let i = 0; i < 250; i++) w.step();
  const v = (w.d.xpos[3 * ch] - x0) / (250 * TIMESTEP);
  rc.setCommand({ left: 0, right: 0, arm: 0, intake: 0 });
  for (let i = 0; i < 500; i++) w.step();
  rc.setCommand({ left: 1, right: -1, arm: 0, intake: 0 });
  let yaw = 0, prev = yawOf(w.d, ch);
  for (let i = 0; i < 1000; i++) { w.step(); const y = yawOf(w.d, ch); let dy = y - prev; dy -= 360 * Math.round(dy / 360); yaw += dy; prev = y; }
  rc.setCommand({ left: 0, right: 0, arm: 0, intake: 0 });
  for (let i = 0; i < 500; i++) w.step();
  rc.setCommand({ left: 0, right: 0, arm: 1, intake: 0 });
  let t160 = -1;
  for (let i = 0; i < 2500 && t160 < 0; i++) { w.step(); if (rc.armAngle * DEG >= 160) t160 = (i + 1) * TIMESTEP; }
  console.log(`drive: ${v.toFixed(3)} m/s forward, ${Math.abs(yaw).toFixed(0)} deg turned in 2 s from rest, arm 0->160 deg in ${t160.toFixed(2)} s`);
  w.free();
}

// 2. intake sweep: random lengthwise-ish bag (the intake channel is 3.5 in wide), lateral offset and distance; drive in
//    slowly with the intake on, then lift to 45 deg or flip to 160 deg, hold, eject
{
  let ok = 0;
  for (let k = 0; k < TRIALS; k++) {
    const yawDeg = (rnd() - 0.5) * 16, off = (rnd() - 0.5) * 0.4, gap = 0.5 + rnd() * 3, drive = 0.25 + rnd() * 0.35, flip = rnd() < 0.5;
    const w = world(FLOOR, [{ spec: FLOP_PHYSICS, pose: { x: 0, y: 0, yawDeg: 0 } }], [{ id: 't', color: 'red', x: (FLOP_INTAKE.lipX + gap + 2) * IN, y: off * IN, yawDeg }]);
    const rc = w.rcs[0], arm = rc.bodies.arm, roller = rc.bodies.rollers.low;
    const bag = mj.mj_name2id(w.m, mj.mjtObj.mjOBJ_BODY.value, 'bag:t');
    const name = Array.from({ length: w.m.ngeom }, (_, g) => mj.mj_id2name(w.m, mj.mjtObj.mjOBJ_GEOM.value, g) ?? '');
    const touch = () => { const v = w.d.contact; let robot = false, armHit = false, floor = 0; for (let i = 0; i < v.size(); i++) { const c = v.get(i); const a = name[c.geom1], b = name[c.geom2]; const o = a.startsWith('bag:t:') ? b : b.startsWith('bag:t:') ? a : null; if (o?.startsWith('robot:')) { robot = true; if (/:(arm|roller)/.test(o)) armHit = true; } if (o === 'field:floor' && c.efc_address >= 0) for (let q = 0; q < 4; q++) floor += w.d.efc_force[c.efc_address + q]; c.delete?.(); } v.delete?.(); return { robot, armHit, floor }; };
    const held = () => touch().robot && local(w.d, bag, arm)[0] < local(w.d, roller, arm)[0] + 0.3 * IN;
    const run = (cmd, s, stop) => { rc.setCommand(cmd); for (let i = 0; i < Math.round(s / TIMESTEP); i++) { w.step(); if (stop?.()) return true; } return false; };
    run({ left: 0, right: 0, arm: 0, intake: 0 }, 0.3);
    run({ left: drive, right: drive, arm: 0, intake: 1 }, 1.3);
    run({ left: 0, right: 0, arm: 0, intake: 1 }, 1.2);
    const collected = held();
    let clear = touch().floor < 0.05, kept = collected;
    const target = flip ? 160 : 45;
    run({ left: 0, right: 0, arm: 1, intake: 0 }, 4, () => { if (!touch().armHit) kept = false; return rc.armAngle * DEG >= target; });
    run({ left: 0, right: 0, arm: 0, intake: 0 }, 1, () => { if (!touch().armHit) kept = false; });
    run({ left: 0, right: 0, arm: 0, intake: -1 }, 2.5);
    const ejected = !touch().armHit && w.d.xpos[3 * bag + 2] < 3 * IN;
    const good = collected && clear && kept && ejected;
    ok += good ? 1 : 0;
    if (!good) console.log(`  intake FAIL yaw ${yawDeg.toFixed(0)} off ${off.toFixed(2)} in gap ${gap.toFixed(2)} in drive ${drive.toFixed(2)} ${flip ? 'flip' : '45'}: collected ${collected} clear ${clear} held ${kept} ejected ${ejected}`);
    w.free();
  }
  console.log(`intake: ${ok}/${TRIALS} random bags collected, carried clear of the floor, held at 45 / 160 deg and ejected`);
}

// 3. speed: two Flops driving randomly on the full field with all 20 field bags
{
  const bags = BAG_STARTS.map((b) => ({ ...b }));
  const w = world(FIELD, [{ spec: FLOP_PHYSICS, pose: ROBOT_STARTS.red }, { spec: { ...FLOP_PHYSICS, id: 'flop2' }, pose: ROBOT_STARTS.blue }], bags);
  const N = 5000;
  const t0 = performance.now();
  for (let i = 0; i < N; i++) {
    if (i % 250 === 0) for (const rc of w.rcs) { const a = rnd() * 2 - 1, b = rnd() * 2 - 1; rc.setCommand({ left: a + b, right: a - b, arm: rnd() < 0.3 ? rnd() * 2 - 1 : 0, intake: rnd() < 0.7 ? 1 : -1 }); }
    w.step();
  }
  const ms = (performance.now() - t0) / N;
  console.log(`speed: ${ms.toFixed(3)} ms/step with 2 robots + field + ${bags.length} bags (nbody ${w.m.nbody}) = ${((TIMESTEP * 1000) / ms).toFixed(1)}x real time`);
  w.free();
}
await vite.close();
