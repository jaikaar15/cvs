// Flop in real MuJoCo (WASM, Node): drive, turn, arm (incl. the flip over the back), intake, barrier-rail clearance,
// match-like driving with a held preload, start size, motor model and step speed.
import { PERF_RUN } from './perf';
import { describe, it, expect, beforeAll } from 'vitest';
import loadMujoco from '@mujoco/mujoco';
import { IN } from '../src/types';
import { fieldMjcf, BAG_STARTS, ROBOT_STARTS } from '../src/game/field';
import { worldXml, TIMESTEP, type BagSpawn } from '../src/physics/sim';
import { robotXml, robotActuatorsXml } from '../src/physics/robotMjcf';
import { RobotController, commandFromInput, dcMotorTorque, smartMotorTorque } from '../src/physics/robotControl';
import { FLOP, FLOP_PHYSICS, SMART_MOTOR, FLOP_INTAKE, FLOP_PRELOAD, FLOP_ARM_PART_BOXES, FLOP_MAX_STOWED_TOP } from '../src/robots/flopSpec';
import { MatchRunner } from '../src/modes/runner';
import { defaultSetup } from '../src/modes/setup';
import { robotEntry } from '../src/robots/registry';
import { emptyInput } from '../src/input/keyboard';
import type { BoxDef, RobotCommand, RobotPhysicsSpec } from '../src/robots/types';
import type { DriverInput } from '../src/types';

type Mj = Awaited<ReturnType<typeof loadMujoco>>;
let mj: Mj;
beforeAll(async () => { mj = await loadMujoco(); });

const DEG = 180 / Math.PI;
const FIELD_XML = fieldMjcf();
/** Just the field floor (same geom, friction and height as the full field) for manoeuvres that need open space. */
const FLOOR_XML = FIELD_XML.split('\n').filter((l) => l.includes('name="field:floor"')).join('\n');
const REAR = FLOP_PHYSICS.wheels.find((w) => w.name === 'left-rear')!;
const REAR_FREE_SPEED = REAR.motor.freeRpm * (2 * Math.PI / 60) * FLOP.rear.r; // 2:1 chain drive: ≈ 0.80 m/s

interface Pose { x: number; y: number; yawDeg: number }

function world(fieldXml: string, pose: Pose, bags: BagSpawn[] = [], robots: { spec: RobotPhysicsSpec; pose: Pose }[] = []) {
  const all = [{ spec: FLOP_PHYSICS, pose }, ...robots];
  const xml = worldXml(fieldXml, bags, all.map((r, k) => robotXml(r.spec, r.pose, k)).join(''),
    all.map((r) => robotActuatorsXml(r.spec)).join('\n'));
  const m = mj.MjModel.from_xml_string(xml);
  const d = new mj.MjData(m);
  mj.mj_forward(m, d);
  const rcs = all.map((r) => new RobotController(mj, m, d, r.spec));
  const rc = rcs[0];
  const ch = rc.bodies.chassis;
  let t = 0;
  const api = {
    m, d, rc, rcs,
    get t() { return t; },
    id: (type: 'BODY' | 'GEOM', name: string) => mj.mj_name2id(m, mj.mjtObj[`mjOBJ_${type}`].value, name),
    /** chassis heading (deg, unwrapped by the caller) and up-vector z */
    yaw: () => { const q = d.xquat; const [w, x, y, z] = [q[4 * ch], q[4 * ch + 1], q[4 * ch + 2], q[4 * ch + 3]]; return Math.atan2(2 * (w * z + x * y), 1 - 2 * (y * y + z * z)) * DEG; },
    upZ: () => d.xmat[9 * ch + 8],
    pos: (b = ch): [number, number, number] => [d.xpos[3 * b], d.xpos[3 * b + 1], d.xpos[3 * b + 2]],
    /** world point of a chassis-frame point */
    chassisPoint: (p: [number, number, number]) => {
      const xm = d.xmat, o = 9 * ch;
      return [0, 1, 2].map((r) => d.xpos[3 * ch + r] + xm[o + 3 * r] * p[0] + xm[o + 3 * r + 1] * p[1] + xm[o + 3 * r + 2] * p[2]);
    },
    /** position of body b in the frame of body f */
    local: (b: number, f: number) => {
      const xp = d.xpos, xm = d.xmat; const dx = [0, 1, 2].map((k) => xp[3 * b + k] - xp[3 * f + k]);
      return [0, 1, 2].map((r) => xm[9 * f + r] * dx[0] + xm[9 * f + 3 + r] * dx[1] + xm[9 * f + 6 + r] * dx[2]);
    },
    step(cmd: RobotCommand, seconds: number, each?: () => boolean | void) {
      rc.setCommand(cmd);
      const n = Math.round(seconds / TIMESTEP);
      for (let i = 0; i < n; i++) {
        for (const c of rcs) c.applyStep();
        mj.mj_step(m, d);
        t += TIMESTEP;
        if (each?.() === true) return;
      }
    },
    dispose() { d.delete?.(); m.delete?.(); },
  };
  return api;
}

const STOP: RobotCommand = { left: 0, right: 0, arm: 0, intake: 0 };
const unwrap = (a: number) => (a > 180 ? a - 360 : a < -180 ? a + 360 : a);
const ARM = (v: number): RobotCommand => ({ left: 0, right: 0, arm: v, intake: 0 });

/** Contacts of the bag `bagPrefix` (geom name prefix, e.g. 'bag:t:'): with any robot geom, with the robot's arm or
 *  roller, and the total normal force (N) it gets from the field floor. */
function bagContacts(m: any, d: any, bagPrefix: string, M: Mj = mj) {
  // contact normal force = sum of its pyramid-edge forces in efc_force (mj_contactForce can't write into a JS array)
  const normal = (c: any) => {
    if (c.efc_address < 0) return 0;
    let f = 0;
    for (let q = 0; q < Math.max(1, 2 * (c.dim - 1)); q++) f += d.efc_force[c.efc_address + q];
    return f;
  };
  const v = d.contact;
  let robot = false, arm = false, floorN = 0, floorF = 0;
  for (let k = 0; k < v.size(); k++) {
    const c = v.get(k)!;
    const a: string = M.mj_id2name(m, M.mjtObj.mjOBJ_GEOM.value, c.geom1) ?? '';
    const b: string = M.mj_id2name(m, M.mjtObj.mjOBJ_GEOM.value, c.geom2) ?? '';
    const other = a.startsWith(bagPrefix) ? b : b.startsWith(bagPrefix) ? a : null;
    if (other !== null) {
      if (other.startsWith('robot:')) { robot = true; if (/^robot:[^:]+:(arm|roller)/.test(other)) arm = true; }
      if (other === 'field:floor') { floorN++; floorF += normal(c); }
    }
    c.delete?.();
  }
  v.delete?.();
  return { robot, arm, floorN, floorF };
}

describe('Flop drive', () => {
  it('drives forward at 60-100 % of rear-wheel free speed, straight and upright', () => {
    const w = world(FLOOR_XML, { x: -0.6, y: 0, yawDeg: 0 });
    w.step(STOP, 0.3);
    const yaw0 = w.yaw();
    let minUp = 1, maxDrift = 0, x1 = 0, t1 = 0;
    w.step({ left: 1, right: 1, arm: 0, intake: 0 }, 2, () => {
      minUp = Math.min(minUp, w.upZ());
      maxDrift = Math.max(maxDrift, Math.abs(unwrap(w.yaw() - yaw0)));
      if (!t1 && w.t >= 1.8) { x1 = w.pos()[0]; t1 = w.t; }
    });
    const speed = (w.pos()[0] - x1) / (w.t - t1);
    console.log(`forward: ${speed.toFixed(3)} m/s = ${(100 * speed / REAR_FREE_SPEED).toFixed(0)} % of ${REAR_FREE_SPEED.toFixed(3)} m/s, drift ${maxDrift.toFixed(2)} deg, min up-z ${minUp.toFixed(4)}`);
    expect(speed).toBeGreaterThan(0.65);
    expect(speed).toBeLessThan(1.0 * REAR_FREE_SPEED);
    expect(maxDrift).toBeLessThan(10);
    expect(minUp).toBeGreaterThan(0.9);
    w.dispose();
  });

  it('turns in place fast (arcade stick right) about the traction axle without hopping', () => {
    const w = world(FLOOR_XML, { x: 0, y: 0, yawDeg: 0 });
    w.step(STOP, 0.3);
    // Front omnis slide sideways, so the robot spins about the midpoint of the rear (traction) axle: that point is
    // the turn centre. The chassis origin, 5 in ahead of it, orbits it on a 5 in radius circle.
    const axle: [number, number, number] = [FLOP.rear.x, 0, 0];
    const p0 = w.chassisPoint(axle), o0 = w.pos();
    let yaw = 0, prev = w.yaw(), maxPivot = 0, maxOrigin = 0, minUp = 1, maxZ = 0, yaw1 = 0;
    w.step(commandFromInput({ ...emptyInput(), leftX: 1 }), 2, () => {
      const y = w.yaw(); yaw += unwrap(y - prev); prev = y;
      if (Math.abs(w.t - 1.3) < 1e-6 + TIMESTEP / 2) yaw1 = yaw;
      const p = w.chassisPoint(axle), o = w.pos();
      maxPivot = Math.max(maxPivot, Math.hypot(p[0] - p0[0], p[1] - p0[1]));
      maxOrigin = Math.max(maxOrigin, Math.hypot(o[0] - o0[0], o[1] - o0[1]));
      minUp = Math.min(minUp, w.upZ()); maxZ = Math.max(maxZ, o[2]);
    });
    const steady = Math.abs(yaw - yaw1) / 1.0; // deg/s over the last second
    console.log(`turn: ${Math.abs(yaw).toFixed(0)} deg in 2 s, steady ${steady.toFixed(0)} deg/s, turn centre (rear axle) moved ≤ ${maxPivot.toFixed(3)} m, chassis origin ≤ ${maxOrigin.toFixed(3)} m, max chassis z ${(maxZ * 1000).toFixed(1)} mm`);
    expect(steady).toBeGreaterThan(250);
    expect(maxPivot).toBeLessThan(0.15);
    expect(maxOrigin).toBeLessThan(2 * Math.abs(FLOP.rear.x) + 0.05);
    expect(minUp).toBeGreaterThan(0.98);
    expect(maxZ).toBeLessThan(0.003); // no hopping
    w.dispose();
  });

  it('keeps a free-spinning wheel stable at its free speed (motor model + armature)', () => {
    const w = world(FLOOR_XML, { x: 0, y: 0, yawDeg: 0 });
    w.m.opt.gravity[2] = 0; // float: wheels spin in the air
    w.d.qpos[2] = 0.05;
    w.step({ left: 1, right: -1, arm: 0, intake: 1 }, 1);
    // only motor-driven wheels (the front omnis roll freely; see DRIVE_RATIO in flopSpec.ts)
    for (const wd of FLOP_PHYSICS.wheels.filter((w) => w.motor.stallTorque > 0.01)) {
      const wFree = wd.motor.freeRpm * 2 * Math.PI / 60;
      const j = mj.mj_name2id(w.m, mj.mjtObj.mjOBJ_JOINT.value, `robot:flop:wheel:${wd.name}`);
      const v = w.d.qvel[w.m.jnt_dofadr[j]] * (wd.side === 'left' ? 1 : -1);
      expect(v / wFree, wd.name).toBeGreaterThan(0.9);
      expect(v / wFree, wd.name).toBeLessThan(1.001);
    }
    w.dispose();
  });
});

describe('Flop arm (10:1, flips over the back)', () => {
  it('full up reaches 70 deg within 2 s and 160 deg within 3 s', () => {
    const w = world(FLOOR_XML, { x: 0, y: 0, yawDeg: 0 });
    w.step(STOP, 0.3);
    expect(Math.abs(w.rc.armAngle * DEG)).toBeLessThan(1); // stowed
    let t70 = -1, t160 = -1; const t0 = w.t;
    w.step(ARM(1), 3.5, () => {
      const a = w.rc.armAngle * DEG;
      if (t70 < 0 && a >= 70) t70 = w.t - t0;
      if (t160 < 0 && a >= 160) t160 = w.t - t0;
    });
    console.log(`arm: 70 deg after ${t70.toFixed(2)} s, 160 deg after ${t160.toFixed(2)} s, ${(w.rc.armAngle * DEG).toFixed(1)} deg after 3.5 s (stop 170)`);
    expect(t70).toBeGreaterThan(0);
    expect(t70).toBeLessThanOrEqual(2);
    expect(t160).toBeGreaterThan(0);
    expect(t160).toBeLessThanOrEqual(3);
    expect(w.rc.armAngle * DEG).toBeLessThan(171);
    w.dispose();
  });

  for (const target of [45, 120, 160]) {
    it(`holds within 5 deg for 2 s when released at ${target} deg, without rocking the robot`, () => {
      const w = world(FLOOR_XML, { x: 0, y: 0, yawDeg: 0 });
      w.step(STOP, 0.3);
      w.step(ARM(1), 4, () => w.rc.armAngle * DEG >= target);
      let lo = 999, hi = -999, minUp = 1, maxZ = 0;
      w.step(STOP, 2, () => {
        const a = w.rc.armAngle * DEG; lo = Math.min(lo, a); hi = Math.max(hi, a);
        minUp = Math.min(minUp, w.upZ()); maxZ = Math.max(maxZ, w.pos()[2]);
      });
      console.log(`arm: released at ${target} deg, held within ${lo.toFixed(2)}..${hi.toFixed(2)} deg; robot min up-z ${minUp.toFixed(3)}, max chassis z ${(maxZ * 1000).toFixed(1)} mm`);
      expect(lo).toBeGreaterThan(target - 5);
      expect(hi).toBeLessThan(target + 5);
      expect(minUp).toBeGreaterThan(0.97);
      expect(maxZ).toBeLessThan(0.008);
      w.dispose();
    });
  }

  it('lowers at no more than the commanded speed and stops within 5 deg of the release angle', () => {
    // Smart Motor speed limiting: gravity can't backdrive the arm past its free speed at full down command.
    const w = world(FLOOR_XML, { x: 0, y: 0, yawDeg: 0 });
    w.step(STOP, 0.3);
    w.step(ARM(1), 3, () => w.rc.armAngle * DEG >= 70);
    w.step(STOP, 0.5);
    w.step(ARM(-1), 3, () => w.rc.armAngle * DEG <= 30);
    const wFree = FLOP_PHYSICS.arm!.motor.freeRpm * 2 * Math.PI / 60;
    const armDof = w.m.jnt_dofadr[mj.mj_name2id(w.m, mj.mjtObj.mjOBJ_JOINT.value, 'robot:flop:arm')];
    const speed = -w.d.qvel[armDof];
    const released = w.rc.armAngle * DEG;
    let lo = 99;
    w.step(STOP, 2, () => { lo = Math.min(lo, w.rc.armAngle * DEG); });
    const final = w.rc.armAngle * DEG;
    console.log(`arm: lowering at ${speed.toFixed(2)} rad/s (free ${wFree.toFixed(2)}), released at ${released.toFixed(1)} deg, ` +
      `overshoot ${(released - lo).toFixed(1)} deg, settled at ${final.toFixed(2)} deg`);
    expect(speed).toBeLessThan(1.05 * wFree);
    expect(released - lo).toBeLessThan(5);
    expect(Math.abs(final - 30)).toBeLessThan(5);
    w.dispose();
  });
});

describe('Flop intake', () => {
  // the intake's 2x7 side beams leave a 3.5 in channel: bags go in lengthwise (3 in side across)
  const lipX = FLOP_INTAKE.lipX * IN;

  it('collects a bag from the floor, carries it clear of the floor, holds it at 45 deg and ejects it', () => {
    // Clear lane on the full field: x = 21 in, facing +Y, bag 3 in in front of the intake lip.
    const pose = { x: 21 * IN, y: -22 * IN, yawDeg: 90 };
    const w = world(FIELD_XML, pose, [{ id: 't', color: 'red', x: pose.x, y: pose.y + lipX + 3 * IN + 2 * IN, yawDeg: 90 }]);
    const bag = w.id('BODY', 'bag:t');
    const arm = w.rc.bodies.arm!, roller = w.rc.bodies.rollers.low;
    const state = () => bagContacts(w.m, w.d, 'bag:t:');
    // "held" = touching the robot and further into the intake than the roller (arm frame)
    const held = () => state().robot && w.local(bag, arm)[0] < w.local(roller, arm)[0] + 0.3 * IN;

    w.step(STOP, 0.3);
    let tCollect = -1; const t0 = w.t;
    w.step({ left: 0.3, right: 0.3, arm: 0, intake: 1 }, 1.0, () => { if (tCollect < 0 && held()) tCollect = w.t - t0; });
    w.step({ left: 0, right: 0, arm: 0, intake: 1 }, 3 - (w.t - t0), () => { if (tCollect < 0 && held()) tCollect = w.t - t0; });
    expect(tCollect).toBeGreaterThan(0);
    expect(tCollect).toBeLessThanOrEqual(3);
    // carried clear of the floor: drive with it
    let floorF = 0, floorN = 0;
    w.step({ left: 0.6, right: 0.6, arm: 0, intake: 0 }, 0.6, () => { const s = state(); floorF = Math.max(floorF, s.floorF); floorN = Math.max(floorN, s.floorN); });
    w.step(STOP, 0.3);
    console.log(`intake: collected after ${tCollect.toFixed(2)} s; carried with ${floorN} floor contacts, max floor force ${floorF.toFixed(3)} N`);
    expect(held()).toBe(true);
    expect(floorF).toBeLessThan(0.05); // bag weight is 0.39 N

    let alwaysHeld = true;
    w.step(ARM(1), 3, () => { if (!held()) alwaysHeld = false; return w.rc.armAngle * DEG >= 45; });
    w.step(STOP, 1, () => { if (!held()) alwaysHeld = false; });
    const bagZ = w.pos(bag)[2];
    console.log(`intake: arm ${(w.rc.armAngle * DEG).toFixed(1)} deg, bag held at z = ${(bagZ / IN).toFixed(1)} in`);
    expect(alwaysHeld).toBe(true);
    expect(bagZ).toBeGreaterThan(6 * IN);

    // reverse the rollers: the bag leaves the intake and falls
    let tOut = -1; const t1 = w.t;
    w.step({ left: 0, right: 0, arm: 0, intake: -1 }, 2, () => { if (tOut < 0 && !state().arm) tOut = w.t - t1; });
    console.log(`intake: ejected after ${tOut.toFixed(2)} s, bag at z = ${(w.pos(bag)[2] / IN).toFixed(2)} in`);
    expect(tOut).toBeGreaterThan(0);
    expect(state().arm).toBe(false);
    expect(w.pos(bag)[2]).toBeLessThan(3 * IN);
    w.dispose();
  });

  it('keeps a bag through the flip over the back and throws it out behind the robot at 160 deg', () => {
    const w = world(FLOOR_XML, { x: 0, y: 0, yawDeg: 0 }, [{ id: 't', color: 'yellow', x: lipX + 2 * IN + 2 * IN, y: 0, yawDeg: 0 }]);
    const bag = w.id('BODY', 'bag:t');
    const ch = w.rc.bodies.chassis;
    w.step(STOP, 0.3);
    w.step({ left: 0.3, right: 0.3, arm: 0, intake: 1 }, 1.0);
    w.step({ left: 0, right: 0, arm: 0, intake: 1 }, 1.0);
    expect(bagContacts(w.m, w.d, 'bag:t:').arm).toBe(true);
    let kept = true, minUp = 1;
    w.step(ARM(1), 4, () => { if (!bagContacts(w.m, w.d, 'bag:t:').arm) kept = false; minUp = Math.min(minUp, w.upZ()); return w.rc.armAngle * DEG >= 160; });
    w.step(STOP, 1, () => { if (!bagContacts(w.m, w.d, 'bag:t:').arm) kept = false; minUp = Math.min(minUp, w.upZ()); });
    const flipped = w.rc.armAngle * DEG;
    let tOut = -1; const t1 = w.t;
    w.step({ left: 0, right: 0, arm: 0, intake: -1 }, 2.5, () => { if (tOut < 0 && !bagContacts(w.m, w.d, 'bag:t:').arm) tOut = w.t - t1; });
    const behind = w.local(bag, ch)[0] / IN;
    console.log(`flip: bag kept through the flip to ${flipped.toFixed(1)} deg (robot min up-z ${minUp.toFixed(3)}), ejected after ${tOut.toFixed(2)} s, landed ${(-behind).toFixed(1)} in behind the chassis centre`);
    expect(kept).toBe(true);
    expect(flipped).toBeGreaterThan(155);
    expect(minUp).toBeGreaterThan(0.95);
    expect(tOut).toBeGreaterThan(0);
    expect(behind).toBeLessThan(-8.5); // behind the robot's rear (x -8.5 in)
    expect(w.pos(bag)[2]).toBeLessThan(2 * IN);
    w.dispose();
  });
});

describe('barrier rail clearance', () => {
  const tube = FIELD_XML.split('\n').find((l) => l.includes('barrier-A-tube'))!;
  const railR = Number(/size="([\d.]+)"/.exec(tube)![1]);
  const railZ = Number(/fromto="[-\d.]+ [-\d.]+ ([-\d.]+)/.exec(tube)![1]);
  const pivot = FLOP_PHYSICS.arm!.pivot;

  /** First arm angle (deg) at which any of `boxes` (arm frame) touches a rail along Y at chassis (x, railZ). */
  function firstRailHit(boxes: BoxDef[], x: number): number {
    for (let a = 0; a <= 170; a += 0.25) {
      const th = a / DEG;
      for (const b of boxes) {
        const c = [pivot[0] + b.pos[0] * Math.cos(th) - b.pos[2] * Math.sin(th), pivot[2] + b.pos[0] * Math.sin(th) + b.pos[2] * Math.cos(th)];
        const phi = th - ((b.pitch ?? 0) / DEG);
        const ex = [Math.cos(phi), Math.sin(phi)], ez = [-Math.sin(phi), Math.cos(phi)], dl = [x - c[0], railZ - c[1]];
        const u = Math.max(-b.half[0], Math.min(b.half[0], dl[0] * ex[0] + dl[1] * ex[1]));
        const v = Math.max(-b.half[2], Math.min(b.half[2], dl[0] * ez[0] + dl[1] * ez[1]));
        if (Math.hypot(dl[0] - u * ex[0] - v * ez[0], dl[1] - u * ex[1] - v * ez[1]) < railR) return a;
      }
    }
    return 999;
  }

  it('stowed: every robot geom is under 5.25 in and fits the 11 x 20 x 15 in start box', () => {
    const w = world(FLOOR_XML, { x: 0, y: 0, yawDeg: 0 });
    w.step(STOP, 0.3);
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    const { m, d } = w;
    for (let g = 0; g < m.ngeom; g++) {
      const nm = mj.mj_id2name(m, mj.mjtObj.mjOBJ_GEOM.value, g) ?? '';
      if (!nm.startsWith('robot:flop:')) continue;
      const s = [m.geom_size[3 * g], m.geom_size[3 * g + 1], m.geom_size[3 * g + 2]];
      // local half extents: box = size, cylinder = (r, r, half length)
      const h = m.geom_type[g] === mj.mjtGeom.mjGEOM_CYLINDER.value ? [s[0], s[0], s[1]] : s;
      for (let r = 0; r < 3; r++) {
        let ext = 0;
        for (let c = 0; c < 3; c++) ext += Math.abs(d.geom_xmat[9 * g + 3 * r + c]) * h[c];
        lo[r] = Math.min(lo[r], d.geom_xpos[3 * g + r] - ext);
        hi[r] = Math.max(hi[r], d.geom_xpos[3 * g + r] + ext);
      }
    }
    const len = (hi[0] - lo[0]) / IN, wid = (hi[1] - lo[1]) / IN, tall = hi[2] / IN;
    console.log(`stowed size: ${len.toFixed(2)} long x ${wid.toFixed(2)} wide x ${tall.toFixed(2)} tall (in); rail underside ${((railZ - railR) / IN).toFixed(2)} in`);
    expect(len).toBeLessThanOrEqual(20);
    expect(wid).toBeLessThanOrEqual(11);
    expect(tall).toBeLessThanOrEqual(FLOP_MAX_STOWED_TOP + 0.01);
    expect(tall).toBeLessThan((railZ - railR) / IN - 0.1);
    w.dispose();
  });

  for (const [label, xIn] of [['the chassis centre', 0], ['the rear axle', FLOP.rear.x / IN], ['ahead of the intake', 9]] as const) {
    it(`raising the arm under a rail above ${label} goes as far as the real arm parts allow`, () => {
      const rx = xIn * IN;
      const rail = `<geom name="field:rail" type="capsule" fromto="${rx} -0.4 ${railZ} ${rx} 0.4 ${railZ}" size="${railR}"/>`;
      const w = world(FLOOR_XML + '\n' + rail, { x: 0, y: 0, yawDeg: 0 });
      w.step(STOP, 0.3);
      let reached = 0;
      w.step(ARM(1), 4, () => { reached = Math.max(reached, w.rc.armAngle * DEG); });
      const parts = firstRailHit(FLOP_ARM_PART_BOXES, rx);
      console.log(`rail above ${label} (x ${xIn} in): arm reached ${reached.toFixed(1)} deg; real parts touch it at ${parts === 999 ? 'never' : parts.toFixed(1) + ' deg'}`);
      if (parts === 999) expect(reached).toBeGreaterThanOrEqual(160);
      else expect(reached).toBeGreaterThan(parts - 1.5);
      w.dispose();
    });
  }

  it('drives under barrier A stowed (rail and floor hump)', () => {
    // east of barrier A (x -12 in, rail y 6..36 in), facing -X, driving under it toward the red pyramid
    const w = world(FIELD_XML, { x: -3 * IN, y: 16 * IN, yawDeg: 180 });
    w.step(STOP, 0.3);
    let crossed = -1; const t0 = w.t;
    w.step({ left: 0.6, right: 0.6, arm: 0, intake: 0 }, 3, () => { if (w.pos()[0] < -20 * IN) { crossed = w.t - t0; return true; } });
    console.log(`barrier A: chassis passed under the rail after ${crossed.toFixed(2)} s`);
    expect(crossed).toBeGreaterThan(0);
    w.dispose();
  });
});

describe('match: Flop with its preload', () => {
  const idle: DriverInput = { ...emptyInput() };

  it('carries the preload clear of the floor, drives >= 0.65 m/s and turns >= 250 deg/s', async () => {
    const entry = robotEntry('flop');
    const saved = entry.preload;
    entry.preload = FLOP_PRELOAD; // sits on the tray against the back stop (registry.ts should use this too)
    try {
      const r = new MatchRunner();
      await r.start(defaultSetup('teamwork-solo'));
      const { mj: M, model: m, data: d } = r.sim;
      const ch = r.robots[0].ctrl.bodies.chassis;
      const prefix = 'bag:preload-red:';
      const yaw = () => { const q = d.xquat; return Math.atan2(2 * (q[4 * ch] * q[4 * ch + 3] + q[4 * ch + 1] * q[4 * ch + 2]), 1 - 2 * (q[4 * ch + 2] ** 2 + q[4 * ch + 3] ** 2)) * DEG; };
      for (let t = 0; t < 3.05; t += 0.02) r.frame(0.02, [idle]);
      expect(r.phase).toBe('running');
      let s = bagContacts(m, d, prefix, M);
      expect(s.robot).toBe(true);
      expect(s.floorN).toBe(0);

      // forward 8 in from the start (then there's a field bag ahead)
      let vmax = 0, floorF = 0; const y0 = d.xpos[3 * ch + 1];
      for (let k = 0; k < 100 && d.xpos[3 * ch + 1] - y0 < 8 * IN; k++) {
        const p = [d.xpos[3 * ch], d.xpos[3 * ch + 1]];
        r.frame(0.02, [{ ...idle, leftY: 1 }]);
        vmax = Math.max(vmax, Math.hypot(d.xpos[3 * ch] - p[0], d.xpos[3 * ch + 1] - p[1]) / 0.02);
        floorF = Math.max(floorF, bagContacts(m, d, prefix, M).floorF);
      }
      for (let t = 0; t < 0.4; t += 0.02) r.frame(0.02, [idle]);

      // turn in place, stick right; rate over 0.8 .. 1.4 s
      let prev = yaw(), turned = 0, yawA = 0;
      for (let k = 1; k <= 70; k++) {
        r.frame(0.02, [{ ...idle, leftX: 1 }]);
        const y = yaw(); turned += unwrap(y - prev); prev = y;
        if (k === 40) yawA = turned;
        floorF = Math.max(floorF, bagContacts(m, d, prefix, M).floorF);
      }
      const rate = Math.abs(turned - yawA) / 0.6;
      s = bagContacts(m, d, prefix, M);
      console.log(`match: preload held (max floor force while driving ${floorF.toFixed(3)} N); forward peak ${vmax.toFixed(3)} m/s; turn ${rate.toFixed(0)} deg/s`);
      expect(vmax).toBeGreaterThanOrEqual(0.65);
      expect(rate).toBeGreaterThanOrEqual(250);
      expect(s.robot).toBe(true);
      expect(floorF).toBeLessThan(0.05);
    } finally {
      entry.preload = saved;
    }
  }, 60000);
});

describe('Flop model', () => {
  it('collides with another robot (but not with itself)', () => {
    const other = { ...FLOP_PHYSICS, id: 'flop2' };
    const w = world(FLOOR_XML, { x: -0.3, y: 0, yawDeg: 0 }, [], [{ spec: other, pose: { x: 0.3, y: 0, yawDeg: 180 } }]);
    w.rcs[1].setCommand({ left: 1, right: 1, arm: 0, intake: 0 });
    w.step({ left: 1, right: 1, arm: 0, intake: 0 }, 2);
    const a = w.pos()[0], b = w.pos(w.rcs[1].bodies.chassis)[0];
    expect(b - a).toBeGreaterThan(0.3); // pushing against each other, not passing through (each is ~0.39 m long)
    w.dispose();
  });

  it('maps driver input: arcade drive, R-Up/Down arm, L-Up/Down intake, E-Up/Down aux', () => {
    expect(commandFromInput({ ...emptyInput(), leftY: 1 })).toEqual({ left: 1, right: 1, arm: 0, intake: 0, aux: 0 });
    expect(commandFromInput({ ...emptyInput(), leftX: 1 })).toEqual({ left: 1, right: -1, arm: 0, intake: 0, aux: 0 });
    expect(commandFromInput({ ...emptyInput(), eUp: true })).toMatchObject({ aux: 1 });
    expect(commandFromInput({ ...emptyInput(), eDown: true })).toMatchObject({ aux: -1 });
    expect(commandFromInput({ ...emptyInput(), rUp: true, lUp: true })).toMatchObject({ arm: 1, intake: 1 });
    expect(commandFromInput({ ...emptyInput(), rDown: true, lDown: true })).toMatchObject({ arm: -1, intake: -1 });
    expect(dcMotorTorque(SMART_MOTOR, 1, 0)).toBeCloseTo(SMART_MOTOR.stallTorque);
    expect(dcMotorTorque(SMART_MOTOR, 1, SMART_MOTOR.freeRpm * Math.PI / 30)).toBeCloseTo(0);
    expect(dcMotorTorque(SMART_MOTOR, -1, 10)).toBeCloseTo(-SMART_MOTOR.stallTorque); // current-limited
    // speed limit: backdriven past the commanded speed -> extra braking, capped at stall
    const wf = SMART_MOTOR.freeRpm * Math.PI / 30;
    expect(smartMotorTorque(SMART_MOTOR, 1, 0.5 * wf, 5)).toBeCloseTo(dcMotorTorque(SMART_MOTOR, 1, 0.5 * wf));
    expect(smartMotorTorque(SMART_MOTOR, 0.5, 0.6 * wf, 5)).toBeLessThan(dcMotorTorque(SMART_MOTOR, 0.5, 0.6 * wf));
    expect(smartMotorTorque(SMART_MOTOR, -1, -1.5 * wf, 50)).toBeCloseTo(SMART_MOTOR.stallTorque);
    expect(smartMotorTorque(SMART_MOTOR, 0, 1.2 * wf, 5)).toBeCloseTo(-SMART_MOTOR.stallTorque); // coasting past free speed
  });
});

describe('performance', () => {
  it('steps Flop + full field + 20 bags faster than real time', () => {
    const bags: BagSpawn[] = BAG_STARTS.map((b) => ({ id: b.id, color: b.color, x: b.x, y: b.y, yawDeg: b.yawDeg }));
    const w = world(FIELD_XML, ROBOT_STARTS.red, bags);
    w.step(STOP, 0.2);
    const n = 2000;
    const t0 = performance.now();
    w.step({ left: 0.5, right: 0.5, arm: 0, intake: 1 }, 1.2);
    w.step({ left: -0.5, right: 0.5, arm: 0.5, intake: 1 }, n * TIMESTEP - 1.2);
    const ms = (performance.now() - t0) / n;
    const rtf = (TIMESTEP * 1000) / ms;
    console.log(`performance: ${ms.toFixed(3)} ms/step (Flop + field + ${bags.length} bags, nbody ${w.m.nbody}, ncon ${w.d.ncon}) = ${rtf.toFixed(1)}x real time`);
    if (PERF_RUN) expect(rtf).toBeGreaterThan(1.5);
    w.dispose();
  });
});
