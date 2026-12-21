// RoboHive in real MuJoCo (WASM, Node): omni drive, conveyor routing (cradle / slingshot tray), the L4 momentum throw,
// the L3 slingshot, the winch, start size, linkage vs the visual model's measurements, and step speed.
import { PERF_RUN } from './perf';
import { describe, it, expect, beforeAll } from 'vitest';
import loadMujoco from '@mujoco/mujoco';
import { IN } from '../src/types';
import { fieldMjcf, BAG_STARTS, ROBOT_STARTS, GOALS } from '../src/game/field';
import { worldXml, TIMESTEP, type BagSpawn, type Sim } from '../src/physics/sim';
import { robotXml, robotActuatorsXml } from '../src/physics/robotMjcf';
import { commandFromInput, RobotController } from '../src/physics/robotControl';
import { emptyInput } from '../src/input/keyboard';
import { LiveReferee } from '../src/game/live';
import { scoreBags } from '../src/game/referee';
import { ROBOHIVE_PHYSICS, ROBOHIVE_PRELOAD, ROBOHIVE_ROUTE, ROBOHIVE, robohiveArmPose } from '../src/robots/robohiveSpec';
import { ROBOHIVE_MEASURED } from '../src/robots/robohiveParts';
import type { RobotCommand } from '../src/robots/types';

type Mj = Awaited<ReturnType<typeof loadMujoco>>;
let mj: Mj;
beforeAll(async () => { mj = await loadMujoco(); });

const DEG = 180 / Math.PI;
const SPEC = ROBOHIVE_PHYSICS;
const P = `robot:${SPEC.id}`;
const FIELD_XML = fieldMjcf();
const FLOOR_XML = FIELD_XML.split('\n').filter((l) => l.includes('name="field:floor"')).join('\n');
/** floor, perimeter and the red pyramid only (no barriers in the way of a robot backed up to the pyramid) */
const PYRAMID_XML = FIELD_XML.split('\n').filter((l) => /field:floor|perimeter|goal:red-L|red-backstop/.test(l)).join('\n');
const cmd = (left = 0, right = 0, arm = 0, intake = 0, aux = 0): RobotCommand => ({ left, right, arm, intake, aux });
const unwrap = (a: number) => (a > 180 ? a - 360 : a < -180 ? a + 360 : a);
interface Pose { x: number; y: number; yawDeg: number }

function world(fieldXml: string, pose: Pose, bags: BagSpawn[] = []) {
  const xml = worldXml(fieldXml, bags, robotXml(SPEC, pose, 0), robotActuatorsXml(SPEC));
  const m = mj.MjModel.from_xml_string(xml);
  const d = new mj.MjData(m);
  mj.mj_forward(m, d);
  const rc = new RobotController(mj, m, d, SPEC);
  const ch = rc.bodies.chassis;
  let t = 0;
  const api = {
    m, d, rc,
    get t() { return t; },
    id: (type: 'BODY' | 'GEOM' | 'JOINT', name: string) => mj.mj_name2id(m, mj.mjtObj[`mjOBJ_${type}`].value, name),
    yaw: () => { const q = d.xquat; return Math.atan2(2 * (q[4 * ch] * q[4 * ch + 3] + q[4 * ch + 1] * q[4 * ch + 2]), 1 - 2 * (q[4 * ch + 2] ** 2 + q[4 * ch + 3] ** 2)) * DEG; },
    upZ: () => d.xmat[9 * ch + 8],
    pos: (b = ch): [number, number, number] => [d.xpos[3 * b], d.xpos[3 * b + 1], d.xpos[3 * b + 2]],
    /** position of body b in the chassis frame, inches */
    local: (b: number) => {
      const xp = d.xpos, xm = d.xmat; const dx = [0, 1, 2].map((k) => xp[3 * b + k] - xp[3 * ch + k]);
      return [0, 1, 2].map((r) => (xm[9 * ch + r] * dx[0] + xm[9 * ch + 3 + r] * dx[1] + xm[9 * ch + 6 + r] * dx[2]) / IN);
    },
    /** chassis-frame point (inches) -> world (metres) */
    world: (p: [number, number, number]) => [0, 1, 2].map((r) => d.xpos[3 * ch + r] + (d.xmat[9 * ch + 3 * r] * p[0] + d.xmat[9 * ch + 3 * r + 1] * p[1] + d.xmat[9 * ch + 3 * r + 2] * p[2]) * IN),
    step(c: RobotCommand, seconds: number, each?: () => boolean | void) {
      rc.setCommand(c);
      const n = Math.round(seconds / TIMESTEP);
      for (let i = 0; i < n; i++) { rc.applyStep(); mj.mj_step(m, d); t += TIMESTEP; if (each?.() === true) return; }
    },
    /** robot geoms a bag touches (names after `robot:<id>:`) */
    touches(bag: string): string[] {
      const v = d.contact, out = new Set<string>();
      for (let k = 0; k < v.size(); k++) {
        const c = v.get(k)!;
        const a: string = mj.mj_id2name(m, mj.mjtObj.mjOBJ_GEOM.value, c.geom1) ?? '', b: string = mj.mj_id2name(m, mj.mjtObj.mjOBJ_GEOM.value, c.geom2) ?? '';
        const other = a.startsWith(`bag:${bag}:`) ? b : b.startsWith(`bag:${bag}:`) ? a : null;
        if (other?.startsWith(`${P}:`)) out.add(other.slice(P.length + 1));
        c.delete?.();
      }
      v.delete?.();
      return [...out];
    },
    score(bags: BagSpawn[]) {
      const ref = new LiveReferee({ mj, model: m, data: d, bags } as unknown as Sim, GOALS);
      return scoreBags(ref.snapshot(), GOALS);
    },
    /** Teleport bag `id`'s free joint to a chassis-frame pose (inches) with the given quaternion relative to the robot. */
    placeBag(id: string, p: [number, number, number], qRel: [number, number, number, number]) {
      const b = api.id('BODY', `bag:${id}`), j = m.body_jntadr[b], qa = m.jnt_qposadr[j], va = m.jnt_dofadr[j];
      const yaw = api.yaw() / DEG, qy = [Math.cos(yaw / 2), 0, 0, Math.sin(yaw / 2)];
      const q = [qy[0] * qRel[0] - qy[3] * qRel[3], qy[0] * qRel[1] - qy[3] * qRel[2], qy[0] * qRel[2] + qy[3] * qRel[1], qy[0] * qRel[3] + qy[3] * qRel[0]];
      const wp = api.world(p);
      for (let k = 0; k < 3; k++) d.qpos[qa + k] = wp[k];
      for (let k = 0; k < 4; k++) d.qpos[qa + 3 + k] = q[k];
      for (let k = 0; k < 6; k++) d.qvel[va + k] = 0;
      mj.mj_forward(m, d);
    },
    dispose() { d.delete?.(); m.delete?.(); },
  };
  return api;
}

/** Bag lying on the floor `gap` inches in front of the robot's scoop, `yawDeg` relative to the robot (robot at the
 *  origin facing +X on the open floor). */
const floorBag = (pose: Pose, yawDeg: number, gap = 3): BagSpawn =>
  ({ id: 'b', color: 'red', x: pose.x + (ROBOHIVE.ramp.foot[0][0] + gap + 2) * IN, y: pose.y, yawDeg });

/** Drive into the bag for 1.2 s at 30 % (no buttons: the conveyor runs by itself), then wait; returns the bag's final
 *  chassis-frame position and the robot geoms it touches. */
function collect(w: ReturnType<typeof world>, seconds = 7) {
  const bag = w.id('BODY', 'bag:b');
  w.step(cmd(0.3, 0.3), 1.2);
  w.step(cmd(), seconds - 1.2);
  return { at: w.local(bag), touches: w.touches('b') };
}

describe('RoboHive drive (4 omni wheels, rollers model)', () => {
  it('drives forward >= 0.4 m/s straight and upright, and stays put when parked', () => {
    const w = world(FLOOR_XML, { x: -1, y: 0, yawDeg: 0 });
    w.step(cmd(), 2);
    const parkedYaw = w.yaw(), parkedXY = Math.hypot(w.pos()[0] + 1, w.pos()[1]);
    let minUp = 1, drift = 0, x1 = 0, t1 = 0;
    w.step(cmd(1, 1), 2, () => {
      minUp = Math.min(minUp, w.upZ()); drift = Math.max(drift, Math.abs(unwrap(w.yaw() - parkedYaw)));
      if (!t1 && w.t >= 3.6) { x1 = w.pos()[0]; t1 = w.t; }
    });
    const speed = (w.pos()[0] - x1) / (w.t - t1);
    console.log(`robohive forward ${speed.toFixed(3)} m/s, heading drift ${drift.toFixed(2)} deg, min up-z ${minUp.toFixed(4)}; parked 2 s: yaw ${parkedYaw.toFixed(2)} deg, moved ${(parkedXY / IN).toFixed(2)} in`);
    expect(speed).toBeGreaterThanOrEqual(0.4);
    expect(drift).toBeLessThan(10);
    expect(minUp).toBeGreaterThan(0.95);
    expect(Math.abs(parkedYaw)).toBeLessThan(0.5);
    expect(parkedXY).toBeLessThan(0.1 * IN);
    w.dispose();
  });

  it('holds a straight line over 1.5 m and brakes within 2 inches', () => {
    const w = world(FLOOR_XML, { x: -1, y: 0, yawDeg: 0 });
    w.step(cmd(), 0.5);
    const [x0, y0] = w.pos();
    const yaw0 = w.yaw();
    let drift = 0, lateral = 0;
    w.step(cmd(1, 1), 3, () => {
      drift = Math.max(drift, Math.abs(unwrap(w.yaw() - yaw0)));
      lateral = Math.max(lateral, Math.abs(w.pos()[1] - y0));
      return w.pos()[0] - x0 >= 1.5;
    });
    const [x1, y1] = w.pos();
    let coast = 0;
    w.step(cmd(), 3, () => {
      coast = Math.max(coast, Math.hypot(w.pos()[0] - x1, w.pos()[1] - y1));
    });
    console.log(`robohive over 1.5 m: ${drift.toFixed(2)} deg heading drift, ${(lateral / IN).toFixed(2)} in lateral drift, ${(coast / IN).toFixed(2)} in stopping distance`);
    w.dispose();
    expect(x1 - x0).toBeGreaterThanOrEqual(1.5);
    expect(drift).toBeLessThan(2);
    expect(lateral).toBeLessThan(IN);
    expect(coast).toBeLessThan(2 * IN);
  });

  it('limits full-stick turning while staying upright and near the centre', () => {
    const w = world(FLOOR_XML, { x: 0, y: 0, yawDeg: 0 });
    w.step(cmd(), 0.3);
    let yaw = 0, prev = w.yaw(), yaw1 = 0, maxZ = 0, minUp = 1, maxMove = 0;
    const turn = commandFromInput({ ...emptyInput(), leftX: 1 }, SPEC.steeringScale);
    w.step(turn, 2, () => {
      const y = w.yaw(); yaw += unwrap(y - prev); prev = y;
      if (Math.abs(w.t - 1.3) < TIMESTEP / 2 + 1e-9) yaw1 = yaw;
      maxZ = Math.max(maxZ, w.pos()[2]); minUp = Math.min(minUp, w.upZ()); maxMove = Math.max(maxMove, Math.hypot(w.pos()[0], w.pos()[1]));
    });
    const rate = Math.abs(yaw - yaw1) / 1.0;
    console.log(`robohive turn ${rate.toFixed(0)} deg/s, chassis wandered ${(maxMove / IN).toFixed(2)} in, max z ${(maxZ * 1000).toFixed(1)} mm`);
    expect(rate).toBeGreaterThanOrEqual(245);
    expect(rate).toBeLessThan(300);
    expect(maxMove).toBeLessThan(3 * IN); // turns about a point near the chassis centre
    expect(maxZ).toBeLessThan(0.003);
    expect(minUp).toBeGreaterThan(0.98);
    w.dispose();
  });

  it.each([['red Load Zone', 28, 27, 0, 42], ['red Floor Goal', -28, 0, 180, -42]] as const)('drives over the %s border beam', (_zone, x, y, yawDeg, beamX) => {
    const w = world(FIELD_XML, { x: x * IN, y: y * IN, yawDeg });
    w.step(cmd(), 0.3);
    w.step(cmd(0.8, 0.8), 1.5);
    const frontX = w.pos()[0] / IN + Math.sign(beamX) * ROBOHIVE_MEASURED.envelope.x[1];
    console.log(`robohive over the ${_zone} beam: front at x ${frontX.toFixed(1)} in (beam at ${beamX})`);
    expect(Math.sign(beamX) * (frontX - beamX)).toBeGreaterThan(3); // well past the beam, into the zone
    expect(w.upZ()).toBeGreaterThan(0.98);
    w.dispose();
  });

  it('omni wheels roll sideways freely (a small side push moves the robot)', () => {
    const w = world(FLOOR_XML, { x: 0, y: 0, yawDeg: 0 });
    w.step(cmd(), 0.5);
    const y0 = w.pos()[1];
    w.d.xfrc_applied[6 * w.rc.bodies.chassis + 1] = 3; // 3 N to the left
    w.step(cmd(), 0.5);
    w.d.xfrc_applied[6 * w.rc.bodies.chassis + 1] = 0;
    const moved = w.pos()[1] - y0;
    console.log(`robohive side push: 3 N for 0.5 s moved it ${(moved / IN).toFixed(2)} in sideways`);
    expect(moved).toBeGreaterThan(2 * IN);
    w.dispose();
  });
});

describe('RoboHive model', () => {
  it('fits the 11 x 20 x 15 in start box (stowed, settled)', () => {
    const w = world(FLOOR_XML, { x: 0, y: 0, yawDeg: 0 });
    w.step(cmd(), 0.5);
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    const { m, d } = w;
    for (let g = 0; g < m.ngeom; g++) {
      const nm = mj.mj_id2name(m, mj.mjtObj.mjOBJ_GEOM.value, g) ?? '';
      if (!nm.startsWith(`${P}:`)) continue;
      const s = [m.geom_size[3 * g], m.geom_size[3 * g + 1], m.geom_size[3 * g + 2]];
      const h = m.geom_type[g] === mj.mjtGeom.mjGEOM_CYLINDER.value ? [s[0], s[0], s[1]] : s; // box / ellipsoid: half sizes
      for (let r = 0; r < 3; r++) {
        let ext = 0;
        for (let c = 0; c < 3; c++) ext += Math.abs(d.geom_xmat[9 * g + 3 * r + c]) * h[c];
        lo[r] = Math.min(lo[r], d.geom_xpos[3 * g + r] - ext);
        hi[r] = Math.max(hi[r], d.geom_xpos[3 * g + r] + ext);
      }
    }
    const len = (hi[0] - lo[0]) / IN, wid = (hi[1] - lo[1]) / IN, tall = hi[2] / IN;
    console.log(`robohive stowed: ${len.toFixed(2)} long (x ${(lo[0] / IN).toFixed(2)}..${(hi[0] / IN).toFixed(2)}) x ${wid.toFixed(2)} wide x ${tall.toFixed(2)} tall (in)`);
    expect(len).toBeLessThanOrEqual(20);
    expect(wid).toBeLessThanOrEqual(11);
    expect(tall).toBeLessThanOrEqual(15);
    w.dispose();
  });

  it('arm linkage puts the cradle where the visual model does (ROBOHIVE_MEASURED.arm.table) and keeps it level', () => {
    const w = world(FLOOR_XML, { x: 0, y: 0, yawDeg: 0 });
    const q = (n: string) => w.m.jnt_qposadr[w.id('JOINT', `${P}:${n}`)];
    const cradle = w.rc.bodies.mech.cradle;
    let maxErr = 0;
    for (const row of ROBOHIVE_MEASURED.arm.table) {
      const a = row.arm;
      w.d.qpos[q('arm')] = a; w.d.qpos[q('arm:d')] = -a; w.d.qpos[q('arm:blue')] = a; w.d.qpos[q('arm:e')] = -a; w.d.qpos[q('cradle')] = 0;
      mj.mj_forward(w.m, w.d);
      const p = w.local(cradle), k = robohiveArmPose(a).cradlePivot;
      maxErr = Math.max(maxErr, Math.hypot(p[0] - row.cradlePivot[0], p[2] - row.cradlePivot[2]), Math.hypot(k[0] - row.cradlePivot[0], k[1] - row.cradlePivot[2]));
    }
    expect(maxErr).toBeLessThan(0.02);
    // driven: the couplings hold the linkage together and the cradle level until near the top
    w.step(cmd(), 0.3);
    let tilt = 0, err = 0;
    w.step(cmd(0, 0, 1), 1.5, () => {
      const a = w.rc.armAngle;
      if (a < 1.0) tilt = Math.max(tilt, Math.abs(w.rc.joint('cradle')) * DEG);
      const p = w.local(cradle), k = robohiveArmPose(a).cradlePivot;
      err = Math.max(err, Math.hypot(p[0] - k[0], p[2] - k[1]));
    });
    console.log(`robohive linkage: table error ${maxErr.toFixed(4)} in; driven: pivot error <= ${err.toFixed(3)} in, cradle tilt below 1 rad <= ${tilt.toFixed(2)} deg`);
    expect(err).toBeLessThan(0.1);
    expect(tilt).toBeLessThan(1.5);
    w.dispose();
  });

  it('arm: full up reaches the top stop within 1.5 s, holds there, and parks again when lowered', () => {
    const w = world(FLOOR_XML, { x: 0, y: 0, yawDeg: 0 });
    w.step(cmd(), 0.3);
    expect(Math.abs(w.rc.armAngle * DEG)).toBeLessThan(1);
    let tTop = -1; const t0 = w.t;
    w.step(cmd(0, 0, 1), 2, () => { if (tTop < 0 && w.rc.armAngle * DEG > ROBOHIVE_ROUTE.topDeg - 2) tTop = w.t - t0; });
    let lo = 999, minUp = 1;
    w.step(cmd(), 2, () => { lo = Math.min(lo, w.rc.armAngle * DEG); minUp = Math.min(minUp, w.upZ()); });
    w.step(cmd(0, 0, -1), 2.5);
    w.step(cmd(), 1);
    console.log(`robohive arm: top after ${tTop.toFixed(2)} s, held >= ${lo.toFixed(1)} deg (stop ${ROBOHIVE_ROUTE.topDeg.toFixed(1)}), lowered to ${(w.rc.armAngle * DEG).toFixed(2)} deg; min up-z ${minUp.toFixed(3)}`);
    expect(tTop).toBeGreaterThan(0);
    expect(tTop).toBeLessThanOrEqual(1.5);
    expect(lo).toBeGreaterThan(ROBOHIVE_ROUTE.topDeg - 5);
    expect(minUp).toBeGreaterThan(0.97);
    expect(Math.abs(w.rc.armAngle * DEG)).toBeLessThan(2);
    w.dispose();
  });
});

describe('RoboHive conveyor (always on) and bag routing', () => {
  const pose: Pose = { x: -0.5, y: 0, yawDeg: 0 };
  const inCradle = (at: number[], touches: string[]) =>
    touches.some((g) => g.startsWith('cradle:')) && at[0] > ROBOHIVE.cradle.floorX[0] && at[0] < ROBOHIVE.cradle.floorX[1] && Math.abs(at[2] - (ROBOHIVE.cradle.floorZ + 0.55)) < 0.4;
  const inTray = (touches: string[]) => touches.some((g) => g.startsWith('carriage:')) && !touches.some((g) => g.startsWith('cradle:') || g.startsWith('roller:'));

  it('applies intakeDefault while the intake command is 0 (L-Down still reverses it; off when autoIntake is off)', () => {
    const w = world(FLOOR_XML, pose);
    w.rc.setCommand(cmd());
    expect(w.rc.intakeCommand).toBe(SPEC.intakeDefault);
    w.rc.setCommand(cmd(0, 0, 0, -1));
    expect(w.rc.intakeCommand).toBe(-1);
    w.rc.autoIntake = false;
    w.rc.setCommand(cmd());
    expect(w.rc.intakeCommand).toBe(0);
    w.dispose();
  });

  it('loads the shaft and chassis under a bag, releases on stop and ejects on reverse', () => {
    const w = world(FLOOR_XML, pose, [floorBag(pose, 90)]);
    const bag = w.id('BODY', 'bag:b');
    const ch = w.rc.bodies.chassis;
    const shaft = w.m.body_dofadr[w.rc.bodies.rollers.c1];
    const xf = w.d.xfrc_applied;
    try {
      w.step(cmd(), 0.3);
      w.step(cmd(0.3, 0.3), 1.2, () => w.local(bag)[2] > 4 && xf[6 * bag + 2] > 0.1);
      expect(w.local(bag)[2]).toBeGreaterThan(4);
      expect(xf[6 * bag + 2]).toBeGreaterThan(0.1);
      expect(w.d.qfrc_applied[shaft]).toBeLessThan(0);
      for (let k = 0; k < 3; k++) expect(xf[6 * ch + k]).toBeCloseTo(-xf[6 * bag + k], 8);

      w.rc.autoIntake = false;
      w.step(cmd(), TIMESTEP);
      expect(w.d.qfrc_applied[shaft]).toBeCloseTo(0, 8);
      for (let k = 0; k < 3; k++) expect(xf[6 * bag + k]).toBeCloseTo(0, 8);

      w.step(cmd(0, 0, 0, -1), 1.5);
      const [x, , z] = w.local(bag);
      expect(x).toBeGreaterThan(ROBOHIVE.ramp.foot[0][0]);
      expect(z).toBeLessThan(1);
      expect(w.touches('b')).toEqual([]);
    } finally { w.dispose(); }
  });

  it.each([
    { offset: 0, running: false },
    { offset: 4, running: true },
  ])('cannot pull a floor bag up the ramp with offset=$offset in and running=$running', ({ offset, running }) => {
    const bag = floorBag(pose, 90);
    bag.y += offset * IN;
    const w = world(FLOOR_XML, pose, [bag]);
    try {
      w.rc.autoIntake = running;
      w.step(cmd(), 0.3);
      const { at, touches } = collect(w, 3.2);
      expect(at[2]).toBeLessThan(1.5);
      expect(touches.some(name => name.startsWith('cradle:'))).toBe(false);
    } finally { w.dispose(); }
  });

  for (const yawDeg of [90, 0, 45]) {
    it(`drive straight into a floor bag (yaw ${yawDeg}), no buttons: the bag ends in the stowed cradle`, () => {
      const w = world(FLOOR_XML, pose, [floorBag(pose, yawDeg)]);
      w.step(cmd(), 0.3);
      const { at, touches } = collect(w);
      console.log(`robohive intake (yaw ${yawDeg}) -> bag at ${at.map((v) => v.toFixed(2)).join(', ')} in, touching ${touches.join(' ')}`);
      expect(inCradle(at, touches)).toBe(true);
      expect(Math.abs(w.rc.armAngle * DEG)).toBeLessThan(1); // the bag didn't lift the arm
      w.dispose();
    });
  }

  it.each([-1.0, 1.0])('guides a yellow pickup offset %i inch into the cradle', offset => {
    const bag = floorBag(pose, 45);
    bag.color = 'yellow';
    bag.y += offset * IN;
    const w = world(FLOOR_XML, pose, [bag]);
    try {
      w.step(cmd(), 0.3);
      const { at, touches } = collect(w);
      expect(inCradle(at, touches)).toBe(true);
      expect(Math.abs(at[1])).toBeLessThan(0.9);
    } finally { w.dispose(); }
  });

  for (const [yawDeg, wound] of [[90, false], [0, false], [90, true], [0, true]] as const) {
    it(`with the arm raised (${ROBOHIVE_ROUTE.trayArmDeg} deg)${wound ? ' and the slingshot wound' : ''}, a bag (yaw ${yawDeg}) ends in the slingshot tray`, () => {
      const w = world(FLOOR_XML, pose, [floorBag(pose, yawDeg)]);
      w.step(cmd(), 0.3);
      if (wound) w.step(cmd(0, 0, 0, 0, 1), 2);
      w.step(cmd(0, 0, 1), 1.5, () => w.rc.armAngle * DEG >= ROBOHIVE_ROUTE.trayArmDeg);
      const { at, touches } = collect(w, 8);
      const carriage = w.rc.joint('carriage') / IN;
      console.log(`robohive intake, arm ${(w.rc.armAngle * DEG).toFixed(1)} deg, carriage ${carriage.toFixed(2)} in -> bag at ${at.map((v) => v.toFixed(2)).join(', ')} in, touching ${touches.join(' ')}`);
      expect(inTray(touches)).toBe(true);
      expect(at[2]).toBeLessThan(wound ? 6.5 : 9); // wound: down in the channel, under the conveyor exit
      expect(carriage).toBeCloseTo(wound ? ROBOHIVE.slide.travelM / IN : 0, 1);
      w.dispose();
    });
  }
});

describe('RoboHive scoring', () => {
  it('L4: from the stowed cradle, full arm up in front of an L4 goal throws the bag onto the platform (16 points)', () => {
    // L4-a at (12, 6) in; approach from +Y (open side), facing -Y; drive gently into the base, then arm up
    const pose: Pose = { x: 12 * IN, y: (6 + 14.5) * IN, yawDeg: -90 };
    const t = (pose.yawDeg * Math.PI) / 180, [px, py, pz] = ROBOHIVE_PRELOAD.pos;
    const bags: BagSpawn[] = [{ id: 'p', color: 'yellow', x: pose.x + px * Math.cos(t) - py * Math.sin(t), y: pose.y + px * Math.sin(t) + py * Math.cos(t), z: pz, yawDeg: pose.yawDeg + ROBOHIVE_PRELOAD.yawDeg }];
    const w = world(FIELD_XML, pose, bags);
    w.step(cmd(), 0.5);
    expect(w.touches('p').some((g) => g.startsWith('cradle:'))).toBe(true); // preload sits in the cradle
    w.step(cmd(0.3, 0.3), 1.5);
    w.step(cmd(), 0.3);
    const dist = w.pos()[1] / IN - 6;
    w.step(cmd(0, 0, 1), 1.5);
    w.step(cmd(), 0.5);
    const thrown = w.score(bags);
    w.step(cmd(0, 0, -1), 2.5);
    w.step(cmd(), 1);
    const s = w.score(bags);
    const b = w.pos(w.id('BODY', 'bag:p'));
    console.log(`robohive L4: robot centre ${dist.toFixed(2)} in from the pole; after the throw ${JSON.stringify(thrown.perBag.p)}, arm lowered: bag at z ${(b[2] / IN).toFixed(2)} in, ${JSON.stringify(s.perBag.p)}`);
    expect(thrown.perBag.p.goal).toBe('L4-a');
    expect(s.perBag.p.goal).toBe('L4-a');
    expect(s.byKind.L4).toBe(16);
    w.dispose();
  });

  it.each([-1, 1])('scores an off-centre floor pickup on L4 (offset %i inch)', offset => {
    const pose = { x: 12 * IN, y: 28 * IN, yawDeg: -90 };
    const bags: BagSpawn[] = [{ id: 'b', color: 'yellow', x: pose.x + offset * IN,
      y: pose.y - (ROBOHIVE.ramp.foot[0][0] + 4) * IN, yawDeg: -45 }];
    const w = world(FIELD_XML, pose, bags);
    try {
      w.step(cmd(), 0.3);
      w.step(cmd(0.3, 0.3), 2.5);
      w.step(cmd(), 1.5);
      expect(w.touches('b').some(name => name.startsWith('cradle:'))).toBe(true);
      w.step(cmd(0, 0, 1), 1.5);
      w.step(cmd(0, 0, -1), 2.5);
      w.step(cmd(), 1);
      expect(w.score(bags).perBag.b).toEqual({ goal: 'L4-a', points: 16 });
    } finally { w.dispose(); }
  });

  it('a bag gains speed through tray contact and a short draw gives a slower shot', () => {
    function shoot(draw: number) {
      const pose = { x: 0, y: 0, yawDeg: 0 };
      const w = world(FLOOR_XML, pose, [floorBag(pose, 90)]);
      try {
        w.step(cmd(), 0.3);
        w.step(cmd(0, 0, 0, 0, 1), 2, () => w.rc.joint('carriage') >= draw * ROBOHIVE.slide.travelM);
        w.step(cmd(0, 0, 1), 1.5, () => w.rc.armAngle * DEG >= ROBOHIVE_ROUTE.trayArmDeg);
        expect(collect(w, 3).touches).toContain('carriage:0');
        const dof = w.m.body_dofadr[w.id('BODY', 'bag:b')];
        const collision = w.m.geom_contype.slice();
        let lastContact = 0, peak = 0;
        w.rc.setCommand(cmd(0, 0, 0, 0, -1));
        for (let k = 0; k < 0.12 / TIMESTEP; k++) {
          if (k === 10) w.rc.setCommand(cmd());
          // The controller may unspool the string and apply drag. Only the physics solver
          // may move the bag, change its spin or bend the two articulated flaps.
          const q = w.d.qpos.slice(), v = w.d.qvel.slice();
          w.rc.applyStep();
          expect(w.d.qpos).toEqual(q);
          expect(w.d.qvel).toEqual(v);
          expect(w.m.geom_contype).toEqual(collision);
          mj.mj_step(w.m, w.d);
          if (w.rc.bagOn('carriage')) {
            peak = Math.max(peak, w.d.qvel[dof + 2]);
            lastContact = k * TIMESTEP;
          }
        }
        expect(lastContact).toBeGreaterThan(0.025);
        expect(lastContact).toBeLessThan(0.09);
        expect(w.d.qvel[dof]).toBeLessThan(-0.4); // backwards
        expect(w.d.qvel[dof + 2]).toBeGreaterThan(1); // still rising
        expect(w.d.qvel[dof + 2]).toBeLessThan(peak);
        return peak;
      } finally { w.dispose(); }
    }
    expect(shoot(1)).toBeGreaterThan(shoot(0.65) + 0.5);
  });

  it.each([50, 65])('slingshot scores L3 after a floor pickup with the arm at %i°', (fireAngle) => {
    const { envelope } = ROBOHIVE_MEASURED;
    const pose: Pose = { x: (4 - 27.5 - envelope.x[0]) * IN, y: 31 * IN, yawDeg: 0 };
    const bags = [floorBag(pose, 90)];
    const w = world(PYRAMID_XML, pose, bags);
    try {
      w.step(cmd(), 0.3);
      w.step(cmd(0, 0, 0, 0, 1), 2);
      expect(w.rc.joint('carriage')).toBeGreaterThan(0.95 * ROBOHIVE.slide.travelM);
      w.step(cmd(0, 0, 1), 1.5, () => w.rc.armAngle * DEG >= ROBOHIVE_ROUTE.trayArmDeg);
      const loaded = collect(w, 3);
      expect(loaded.touches).toContain('carriage:0');
      if (fireAngle > ROBOHIVE_ROUTE.trayArmDeg) {
        w.step(cmd(0, 0, 1), 1.5, () => w.rc.armAngle * DEG >= fireAngle);
      }
      w.step(cmd(), 0.3);
      const rearGap = () => w.pos()[0] / IN + 27.5 + envelope.x[0];
      // fire from where it picked the bag up: rear 10-18 in off L1 (the slingshot's range)
      console.log(`robohive slingshot (arm ${fireAngle}°): fired with the rear ${rearGap().toFixed(1)} in off L1`);
      expect(rearGap()).toBeGreaterThan(10);
      expect(rearGap()).toBeLessThan(18);

      w.step(cmd(0, 0, 0, 0, -1), 0.02);
      w.step(cmd(), 2.3);
      expect(w.rc.shots).toBe(1);
      expect(w.rc.joint('carriage')).toBeGreaterThan(0.95 * ROBOHIVE.slide.travelM); // re-armed by itself
      expect(w.score(bags).perBag.b).toEqual({ goal: 'red-L3', points: 12 });
    } finally { w.dispose(); }
  });

  it('winch: E-Up winds against the bands, released buttons hold it wound, E-Down fires the tray back to the top, then it re-arms by itself', () => {
    const w = world(FLOOR_XML, { x: 0, y: 0, yawDeg: 0 });
    w.step(cmd(), 0.3);
    expect(w.rc.joint('carriage')).toBeLessThan(0.001); // bands hold it up
    let tWound = -1; const t0 = w.t, travel = ROBOHIVE.slide.travelM;
    w.step(cmd(0, 0, 0, 0, 1), 3, () => { if (tWound < 0 && w.rc.joint('carriage') > 0.95 * travel) tWound = w.t - t0; });
    let lo = 1;
    w.step(cmd(), 2, () => { lo = Math.min(lo, w.rc.joint('carriage')); });
    let vmax = 0, tTop = -1; const t1 = w.t;
    const dof = w.m.jnt_dofadr[w.id('JOINT', `${P}:carriage`)];
    const probe = () => { vmax = Math.max(vmax, -w.d.qvel[dof]); if (tTop < 0 && w.rc.joint('carriage') < 0.002) tTop = w.t - t1; };
    w.step(cmd(0, 0, 0, 0, -1), 0.1, probe); // a short tap
    w.step(cmd(), 0.2, probe);
    const afterShot = w.rc.joint('carriage');
    let tRearmed = -1; const t2 = w.t;
    w.step(cmd(), 2.5, () => { if (tRearmed < 0 && w.rc.joint('carriage') > 0.95 * travel) tRearmed = w.t - t2; });
    console.log(`robohive winch: wound in ${tWound.toFixed(2)} s, held >= ${(lo / IN).toFixed(2)} in for 2 s, fired (tap) back to the top in ${(tTop * 1000).toFixed(0)} ms at up to ${vmax.toFixed(2)} m/s, re-armed ${(tRearmed + 0.3).toFixed(2)} s after the tap`);
    expect(tWound).toBeGreaterThan(0);
    expect(tWound).toBeLessThan(2);
    expect(lo).toBeGreaterThan(0.95 * travel);
    expect(tTop).toBeGreaterThan(0);
    expect(tTop).toBeLessThan(0.1);
    expect(vmax).toBeGreaterThan(2);
    expect(afterShot).toBeLessThan(0.003); // a tap fires it all the way (the string stays released through the shot)
    expect(w.rc.shots).toBe(1);
    expect(tRearmed).toBeGreaterThan(0); // then it winds itself back down, ready for the next bag
    expect(tRearmed + 0.3).toBeLessThan(2.5);
    w.dispose();
  });
});

describe('RoboHive performance', () => {
  it('steps RoboHive + full field + 20 bags at more than 3x real time', () => {
    const bags: BagSpawn[] = BAG_STARTS.map((b) => ({ id: b.id, color: b.color, x: b.x, y: b.y, yawDeg: b.yawDeg }));
    const w = world(FIELD_XML, ROBOT_STARTS.red, bags);
    w.step(cmd(), 0.2);
    const n = 2000;
    const t0 = performance.now();
    w.step(cmd(0.5, 0.5), 1.2);
    w.step(cmd(-0.5, 0.5, 0.5, 0, 1), n * TIMESTEP - 1.2);
    const ms = (performance.now() - t0) / n;
    const rtf = (TIMESTEP * 1000) / ms;
    console.log(`robohive performance: ${ms.toFixed(3)} ms/step (nbody ${w.m.nbody}, nv ${w.m.nv}, ncon ${w.d.ncon}) = ${rtf.toFixed(1)}x real time`);
    if (PERF_RUN) expect(rtf).toBeGreaterThan(3);
    w.dispose();
  });
});
