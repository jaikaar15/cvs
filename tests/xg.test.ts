// XG Bot in real MuJoCo (WASM, Node): start size, drive, the flip arm, the pneumatic claw gripping and carrying a bag
// into the catapult, the winch + bands shot to each gate stop, and the differential PTO sharing.
import { describe, it, expect, beforeAll } from 'vitest';
import loadMujoco from '@mujoco/mujoco';
import { HELD_BAG_BIT, IN } from '../src/types';
import { fieldMjcf } from '../src/game/field';
import { presetCommand } from '../src/modes/assist';
import { worldXml, TIMESTEP, type BagSpawn } from '../src/physics/sim';
import { robotXml, robotActuatorsXml, robotCollisionBits } from '../src/physics/robotMjcf';
import { RobotController } from '../src/physics/robotControl';
import { XG_PHYSICS, XG_PRELOAD, XG_ARM_SWEEP, XG_CATA } from '../src/robots/xgSpec';
import type { RobotCommand } from '../src/robots/types';

type Mj = Awaited<ReturnType<typeof loadMujoco>>;
let mj: Mj;
beforeAll(async () => { mj = await loadMujoco(); });

const DEG = 180 / Math.PI;
const SPEC = XG_PHYSICS;
const P = `robot:${SPEC.id}`;
const FLOOR_XML = fieldMjcf().split('\n').filter((l) => l.includes('name="field:floor"')).join('\n');
const cmd = (left = 0, right = 0, arm = 0, intake = 0, aux = 0, aux2 = 0): RobotCommand => ({ left, right, arm, intake, aux, aux2 });
interface Pose { x: number; y: number; yawDeg: number }

function world(pose: Pose, bags: BagSpawn[] = [], fieldXml = FLOOR_XML) {
  const xml = worldXml(fieldXml, bags, robotXml(SPEC, pose, 0), robotActuatorsXml(SPEC));
  const m = mj.MjModel.from_xml_string(xml);
  const d = new mj.MjData(m);
  mj.mj_forward(m, d);
  const rc = new RobotController(mj, m, d, SPEC);
  const ch = rc.bodies.chassis;
  const api = {
    m, d, rc,
    id: (type: 'BODY' | 'GEOM' | 'JOINT', name: string) => mj.mj_name2id(m, mj.mjtObj[`mjOBJ_${type}`].value, name),
    pos: (b = ch): [number, number, number] => [d.xpos[3 * b], d.xpos[3 * b + 1], d.xpos[3 * b + 2]],
    yaw: () => { const q = d.xquat; return Math.atan2(2 * (q[4 * ch] * q[4 * ch + 3] + q[4 * ch + 1] * q[4 * ch + 2]), 1 - 2 * (q[4 * ch + 2] ** 2 + q[4 * ch + 3] ** 2)) * DEG; },
    upZ: () => d.xmat[9 * ch + 8],
    /** body position in the chassis frame, inches */
    local: (b: number) => {
      const xp = d.xpos, xm = d.xmat; const dx = [0, 1, 2].map((k) => xp[3 * b + k] - xp[3 * ch + k]);
      return [0, 1, 2].map((r) => (xm[9 * ch + r] * dx[0] + xm[9 * ch + 3 + r] * dx[1] + xm[9 * ch + 6 + r] * dx[2]) / IN);
    },
    deg: (name: string) => rc.joint(name) * DEG,
    step(c: RobotCommand, seconds: number, each?: () => boolean | void) {
      rc.setCommand(c);
      const n = Math.round(seconds / TIMESTEP);
      for (let k = 0; k < n; k++) { rc.applyStep(); mj.mj_step(m, d); if (each?.() === true) return; }
    },
    touches(bag: string): string[] {
      const v = d.contact, out = new Set<string>();
      for (let k = 0; k < v.size(); k++) {
        const c = v.get(k)!;
        const a: string = mj.mj_id2name(m, mj.mjtObj.mjOBJ_GEOM.value, c.geom1) ?? '', b: string = mj.mj_id2name(m, mj.mjtObj.mjOBJ_GEOM.value, c.geom2) ?? '';
        const other = a.startsWith(`bag:${bag}:`) ? b : b.startsWith(`bag:${bag}:`) ? a : null;
        if (other?.startsWith(`${P}:`)) out.add(other.slice(P.length + 1).replace(/:\d+$/, ''));
        c.delete?.();
      }
      v.delete?.();
      return [...out].sort();
    },
    dispose() { d.delete?.(); m.delete?.(); },
  };
  return api;
}

/** a bag on the floor in front of the claw, long side across the jaws' opening direction (robot at the origin, +X) */
const clawBag = (x = 12.7): BagSpawn => ({ id: 'b', color: 'red', x: x * IN, y: 0, yawDeg: 0 });

describe('XG Bot', () => {
  it('fits the 11 x 20 x 15 in start box folded up, and starts cocked with the arm at the drop pose', () => {
    const w = world({ x: 0, y: 0, yawDeg: 0 });
    w.step(cmd(), 0.5);
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (let g = 0; g < w.m.ngeom; g++) {
      const name: string = mj.mj_id2name(w.m, mj.mjtObj.mjOBJ_GEOM.value, g) ?? '';
      if (!name.startsWith(P) || w.m.geom_type[g] !== 6) continue; // boxes
      for (let c = 0; c < 8; c++) {
        const l = [0, 1, 2].map((a) => ((c >> a) & 1 ? 1 : -1) * w.m.geom_size[3 * g + a]);
        for (let r = 0; r < 3; r++) {
          const v = w.d.geom_xpos[3 * g + r] + w.d.geom_xmat[9 * g + 3 * r] * l[0] + w.d.geom_xmat[9 * g + 3 * r + 1] * l[1] + w.d.geom_xmat[9 * g + 3 * r + 2] * l[2];
          lo[r] = Math.min(lo[r], v); hi[r] = Math.max(hi[r], v);
        }
      }
    }
    const size = [0, 1, 2].map((a) => (hi[a] - lo[a]) / IN);
    console.log(`xg start box ${size.map((v) => v.toFixed(2)).join(' x ')} in, arm ${w.deg('arm').toFixed(1)} deg, cata ${w.deg('cata').toFixed(1)} deg`);
    expect(size[0]).toBeLessThanOrEqual(20);
    expect(size[1]).toBeLessThanOrEqual(11);
    expect(size[2]).toBeLessThanOrEqual(15);
    expect(Math.abs(w.deg('arm'))).toBeLessThan(2);
    expect(Math.abs(w.deg('cata'))).toBeLessThan(1); // held cocked by the winch
    w.dispose();
  });

  it('drives fast and straight, and turns in place', () => {
    const w = world({ x: -1, y: 0, yawDeg: 0 });
    w.step(cmd(), 0.5);
    const x0 = w.pos()[0];
    w.step(cmd(1, 1), 1.0);
    const x1 = w.pos()[0];
    w.step(cmd(1, 1), 0.5);
    const v = (w.pos()[0] - x1) / 0.5;
    const drift = Math.abs(w.yaw());
    w.step(cmd(), 1);
    let yaw = 0, prev = w.yaw();
    w.step(cmd(-1, 1), 1, () => { const y = w.yaw(); let dy = y - prev; if (dy > 180) dy -= 360; if (dy < -180) dy += 360; yaw += dy; prev = y; });
    console.log(`xg drive ${v.toFixed(2)} m/s (moved ${((x1 - x0) / IN).toFixed(1)} in in 1 s), heading drift ${drift.toFixed(1)} deg, turn ${yaw.toFixed(0)} deg/s, up ${w.upZ().toFixed(3)}`);
    expect(v).toBeGreaterThan(0.6);
    expect(drift).toBeLessThan(4);
    expect(Math.abs(yaw)).toBeGreaterThan(200);
    expect(w.upZ()).toBeGreaterThan(0.97);
    w.dispose();
  });

  it.each([1, -1])('keeps moving as the claw descends with a loaded basket (drive %i)', dir => {
    const x = -.76 * dir;
    const [px, y, z] = XG_PRELOAD.pos;
    const w = world({ x, y: 0, yawDeg: 0 }, [{ id: 'p', color: 'yellow', x: x + px, y, z, yawDeg: 0 }]);
    try {
      w.step(cmd(), .8);
      w.step(cmd(dir, dir), .5);
      const dof = w.m.jnt_dofadr[w.m.body_jntadr[w.rc.bodies.chassis]];
      const initial = dir * w.d.qvel[dof];
      let slowest = initial;
      w.step(cmd(dir, dir, -1), .6, () => { slowest = Math.min(slowest, dir * w.d.qvel[dof]); });
      expect(w.deg('arm')).toBeLessThan(-XG_ARM_SWEEP + 2);
      expect(initial).toBeGreaterThan(1);
      expect(slowest).toBeGreaterThan(initial * .85);
      expect(dir * w.d.qvel[dof]).toBeGreaterThan(initial * .95);
      expect(w.rc.loadedSlingshot).toBe(true);
    } finally { w.dispose(); }
  });

  it.each([false, true])('keeps drive and steering with the claw down (lower button held = %s)', held => {
    const w = world({ x: -.6, y: 0, yawDeg: 0 });
    try {
      const arm = held ? -1 : 0;
      w.step(cmd(0, 0, -1), 1.2);
      w.step(cmd(0, 0, arm), .3);
      expect(w.deg('arm')).toBeLessThan(-XG_ARM_SWEEP + 2);
      for (const dir of [1, -1]) {
        w.step(cmd(dir, dir, arm), .3);
        const start = w.pos()[0];
        w.step(cmd(dir, dir, arm), .45);
        expect(dir * (w.pos()[0] - start) / .45).toBeGreaterThan(1);
        w.step(cmd(0, 0, arm), .3);
      }
      const turn = SPEC.steeringScale!;
      w.step(cmd(-turn, turn, arm), .25);
      const yaw = w.yaw();
      w.step(cmd(-turn, turn, arm), .4);
      const delta = (w.yaw() - yaw) / DEG;
      expect(Math.abs(Math.atan2(Math.sin(delta), Math.cos(delta))) * DEG / .4).toBeGreaterThan(160);
    } finally { w.dispose(); }
  });

  it('flips the claw arm down to the floor and back up to the drop pose in under a second each way', () => {
    const w = world({ x: 0, y: 0, yawDeg: 0 });
    w.step(cmd(), 0.3);
    let tDown = -1, t = 0;
    w.step(cmd(0, 0, -1), 1.5, () => { t += TIMESTEP; if (tDown < 0 && w.deg('arm') < -XG_ARM_SWEEP + 3) tDown = t; });
    w.step(cmd(), 0.5);
    const floor = w.deg('arm');
    let tUp = -1; t = 0;
    w.step(cmd(0, 0, 1), 2, () => { t += TIMESTEP; if (w.deg('arm') > -3) { tUp = t; return true; } });
    w.step(cmd(), 0.5);
    console.log(`xg arm: down in ${tDown.toFixed(2)} s, rests at ${floor.toFixed(1)} deg, up in ${tUp.toFixed(2)} s, holds ${w.deg('arm').toFixed(1)} deg`);
    expect(tDown).toBeGreaterThan(0); expect(tDown).toBeLessThan(1);
    expect(floor).toBeLessThan(-XG_ARM_SWEEP + 3);
    expect(tUp).toBeGreaterThan(0); expect(tUp).toBeLessThan(1);
    expect(w.deg('arm')).toBeGreaterThan(-4);
    w.dispose();
  });

  it('grips a floor bag with the claw, flips it over and drops it into the cocked catapult', () => {
    const w = world({ x: 0, y: 0, yawDeg: 0 }, [clawBag()]);
    w.step(cmd(), 0.3);
    w.step(cmd(0, 0, -1), 1.2);                    // arm down, jaws open (start state)
    w.step(cmd(), 0.5);
    const atFloor = w.touches('b');
    w.step(cmd(0, 0, 0, 1), 0.4);                  // L-Up: close
    const gripped = w.touches('b'), held = w.rc.gripping;
    const jaws = [w.deg('jawL'), w.deg('jawR')];
    w.step(cmd(0, 0, 1), 1.5);                     // flip up to the drop pose, still gripping
    const carried = w.rc.gripping ? ['held'] : w.touches('b');
    const bag = w.id('BODY', 'bag:b');
    const high = w.local(bag);
    expect(w.rc.grippedRoot).toBe(bag);
    expect(w.rc.loadedSlingshot).toBe(false);
    const types = () => [0, 1, 2].map(i => w.m.geom_contype[w.id('GEOM', 'bag:b:' + i)]);
    expect(types()).toEqual(Array(3).fill(robotCollisionBits().contype | HELD_BAG_BIT));
    w.step(cmd(0, 0, 0, -1), 0.6);                 // open over the basket
    expect(types()).toEqual([1, 1, 1]);
    w.step(cmd(0, 0, -1), 1.2);                    // back down, out of the way
    w.step(cmd(), 0.8);
    const tray = w.touches('b');
    console.log(`xg claw: at floor [${atFloor}], gripped [${gripped}] jaws ${jaws.map((v) => v.toFixed(1)).join(' / ')} deg, carried [${carried}] bag at ${high.map((v) => v.toFixed(1)).join(', ')} in, after drop [${tray}] bag at ${w.local(bag).map((v) => v.toFixed(1)).join(', ')} in, loaded ${w.rc.loadedSlingshot}`);
    // the pads stop on the bag (they don't close through it) and it is held
    expect(held || gripped.some((g) => g.startsWith('jawL'))).toBe(true);
    for (const j of jaws) expect(j).toBeGreaterThan(-16); // soft pads sink ~11° into the bag, never closing through (-37)
    expect(carried).toEqual(['held']); // squeezed into the claw (grip assist) all the way over
    expect(tray).toContain('cata');
    expect(w.rc.loadedSlingshot).toBe(true);
    w.dispose();
  });

  // A trapped end flap still reports "loaded". Measure the lowest corner of
  // each segment relative to the moving sheet throughout the Q handoff.
  it.each([[60, 0, 0], [144, 90, 0.8]])('keeps both flaps above the catapult sheet at %i FPS (yaw %i, offset %f)', (fps, yawDeg, offset) => {
    const w = world({ x: 0, y: 0, yawDeg: 0 }, [{ ...clawBag(15), yawDeg, y: offset * IN }]);
    try {
      const floor = w.id('GEOM', `${P}:cata:2`);
      const pieces = ['0', '1', '2'].map(k => w.id('GEOM', 'bag:b:' + k));
      const clearance = () => {
        const R = w.d.geom_xmat, p = w.d.geom_xpos, size = w.m.geom_size;
        const n = 9 * floor + 2; // local Z axis, the sheet's top normal
        const dot = (v: ArrayLike<number>, i: number, stride = 1) =>
          R[n] * v[i] + R[n + 3] * v[i + stride] + R[n + 6] * v[i + 2 * stride];
        const top = dot(p, 3 * floor) + size[3 * floor + 2];
        return Math.min(...pieces.map(g => {
          let bottom = dot(p, 3 * g);
          for (let j = 0; j < 3; j++) bottom -= size[3 * g + j] * Math.abs(dot(R, 9 * g + j, 3));
          return (bottom - top) / IN;
        }));
      };
      w.step(cmd(0, 0, -1), 1.2);
      w.step(cmd(.25, .25), .6);
      w.step(cmd(), .3);
      w.step(cmd(0, 0, 0, 1), .35);
      expect(w.rc.gripping).toBe(true);
      let worst = Infinity, elapsed = 0;
      const inspect = () => { if (w.deg('arm') > -20) worst = Math.min(worst, clearance()); };
      // The preset switches to opening on the frame after crossing -5°.
      for (let frame = 1; frame <= fps * 2; frame++) {
        const drop = w.deg('arm') > -5;
        const ticks = Math.floor(frame / fps / TIMESTEP + 1e-9);
        w.step(cmd(0, 0, presetCommand(0, w.rc.armAngle, SPEC.arm) ?? 0), (ticks - elapsed) * TIMESTEP, inspect);
        elapsed = ticks;
        if (drop) break;
      }
      w.step(cmd(0, 0, 0, -1), .35, inspect);
      w.step(cmd(0, 0, -1), 1.2);
      expect(w.rc.loadedSlingshot).toBe(true);
      expect(worst).toBeGreaterThan(-.17);
      expect(clearance()).toBeGreaterThan(-.03);
    } finally { w.dispose(); }
  });

  // driving the open claw onto a floor bag, the way a driver picks up: several bag angles and off-centre spots
  for (const [yawDeg, dy] of [[0, 0], [0, 0.8], [45, 0], [45, -0.8], [90, 0], [90, 0.8], [135, 0.4]] as const) {
    it(`drives onto a floor bag (yaw ${yawDeg}, ${dy} in off-centre), grips it and drops it in the catapult`, () => {
      const w = world({ x: 0, y: 0, yawDeg: 0 }, [{ id: 'b', color: 'red', x: 15.0 * IN, y: dy * IN, yawDeg }]);
      w.step(cmd(0, 0, -1), 1.2);                     // claw down, jaws open
      w.step(cmd(0.25, 0.25), 0.6);                   // creep onto the bag
      w.step(cmd(), 0.3);
      w.step(cmd(0, 0, 0, 1), 0.35);                  // close
      const gripped = w.rc.gripping;
      w.step(cmd(0, 0, 1), 1.4);                      // flip over
      const carried = w.rc.gripping;
      w.step(cmd(0, 0, 0, -1), 0.5);                  // open over the basket
      w.step(cmd(0, 0, -1), 1.2);
      w.step(cmd(), 0.6);
      console.log(`xg pickup yaw ${yawDeg} dy ${dy}: gripped ${gripped}, carried ${carried}, loaded ${w.rc.loadedSlingshot}, touches [${w.touches('b')}]`);
      expect(gripped).toBe(true);
      expect(carried).toBe(true);
      expect(w.rc.loadedSlingshot).toBe(true);
      w.dispose();
    });
  }

  for (const gate of ['L4', 'L3'] as const) {
    it(`fires the catapult to the ${gate} stop and winds it back`, () => {
      const w = world({ x: 0, y: 0, yawDeg: 0 });
      w.step(cmd(0, 0, -1, 0, 0, gate === 'L3' ? 1 : -1), 1.2); // claw down out of the catapult's swing
      let lo = 0;
      w.step(cmd(0, 0, 0, 0, -1, gate === 'L3' ? 1 : -1), 0.05);
      w.step(cmd(0, 0, 0, 0, 0, gate === 'L3' ? 1 : -1), 0.6, () => { lo = Math.min(lo, w.deg('cata')); });
      const rest = w.deg('cata');
      let t = 0;
      console.log(`xg cata ${gate}: fired to ${lo.toFixed(1)} deg, then ${rest.toFixed(1)} deg, shots ${w.rc.shots}`);
      const stop = gate === 'L3' ? XG_CATA.l3 : XG_CATA.level;
      // the emptied arm settles instead of rocking: after its first swing back it stays within a few degrees
      if (gate === 'L3') {
        const seen: number[] = [];
        w.step(cmd(0, 0, 0, 0, 0, 1), 0.25);
        w.step(cmd(0, 0, 0, 0, 0, 1), 0.25, () => { seen.push(w.deg('cata')); });
        console.log(`xg cata L3 settle: ${Math.min(...seen).toFixed(1)}..${Math.max(...seen).toFixed(1)} deg`);
        expect(Math.max(...seen) - Math.min(...seen)).toBeLessThan(8);
      }
      // it swings to the stop, then winds itself back down (auto reload) without any input
      expect(Math.abs(lo - stop)).toBeLessThan(2);
      let back = -1; t = 0;
      w.step(cmd(0, 0, 0, 0, 0, gate === 'L3' ? 1 : -1), 4, () => { t += TIMESTEP; if (w.deg('cata') > -1.5) { back = t; return true; } });
      console.log(`xg cata ${gate}: re-armed by itself ${back.toFixed(2)} s later`);
      expect(back).toBeGreaterThan(0);
      expect(w.rc.shots).toBe(1);
      w.dispose();
    });
  }

  it('starts with the preload resting in the catapult tray', () => {
    const w = world({ x: 0, y: 0, yawDeg: 0 }, [{ id: 'p', color: 'yellow', x: XG_PRELOAD.pos[0], y: XG_PRELOAD.pos[1], z: XG_PRELOAD.pos[2], yawDeg: XG_PRELOAD.yawDeg }]);
    w.step(cmd(), 1.0);
    console.log(`xg preload touches [${w.touches('p')}], at ${w.local(w.id('BODY', 'bag:p')).map((v) => v.toFixed(1)).join(', ')} in, loaded ${w.rc.loadedSlingshot}`);
    expect(w.touches('p')).toContain('cata');
    expect(w.rc.loadedSlingshot).toBe(true);
    w.dispose();
  });

  it('a bag in a teammate’s grip can touch this tray without making it ready', () => {
    const [x, y, z] = XG_PRELOAD.pos;
    const w = world({ x: 0, y: 0, yawDeg: 0 }, [{ id: 'p', color: 'yellow', x, y, z, yawDeg: 0 }]);
    try {
      for (let g = 0; g < w.m.ngeom; g++) {
        const name = mj.mj_id2name(w.m, mj.mjtObj.mjOBJ_GEOM.value, g);
        if (name?.startsWith('bag:p:')) w.m.geom_contype[g] = robotCollisionBits(1).contype | HELD_BAG_BIT;
      }
      w.step(cmd(), 1);
      expect(w.touches('p')).toContain('cata');
      expect(w.rc.loadedSlingshot).toBe(false);
    } finally { w.dispose(); }
  });
});
