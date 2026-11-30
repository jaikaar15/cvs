// Bean bag physics: does a simulated bag behave like a real 40 g, ~4x3x1.1 in pellet-filled fabric bag?
// Real-world expectations (from handling VEX bean bags and the reveal video): they barely bounce, they stop almost
// where they land, they stack stably on goal surfaces, they drape over edges, and they stay put on gentle slopes.
import { PERF_RUN } from './perf';
import { describe, it, expect, beforeAll } from 'vitest';
import { Sim, worldXml, type BagSpawn } from '../src/physics/sim';
import { BAG, bagBodies } from '../src/physics/bag';
import { fieldMjcf, GOALS } from '../src/game/field';
import { scoreBags } from '../src/game/referee';
import { IN } from '../src/types';

const G = Object.fromEntries(GOALS.map((g) => [g.id, g]));
let sim: Sim;

async function world(bags: BagSpawn[], extra = '') {
  sim = new Sim();
  await sim.load(worldXml(fieldMjcf(), bags, extra), bags);
  return sim;
}
const mj = () => sim.mj;
const bodyId = (name: string) => mj().mj_name2id(sim.model, mj().mjtObj.mjOBJ_BODY.value, name);
const pos = (id: string) => { const b = bodyId(`bag:${id}`); const p = sim.data.xpos; return [p[3 * b], p[3 * b + 1], p[3 * b + 2]]; };
const freeAdr = (id: string) => { const b = bodyId(`bag:${id}`); const j = sim.model.body_jntadr[b]; return { q: sim.model.jnt_qposadr[j], v: sim.model.jnt_dofadr[j] }; };
const setVel = (id: string, vx: number, vy: number, vz: number) => { const { v } = freeAdr(id); sim.data.qvel[v] = vx; sim.data.qvel[v + 1] = vy; sim.data.qvel[v + 2] = vz; };
const speed = (id: string) => { const { v } = freeAdr(id); const q = sim.data.qvel; return Math.hypot(q[v], q[v + 1], q[v + 2]); };
const step = (seconds: number, each?: () => void) => { const n = Math.round(seconds / 0.002); for (let k = 0; k < n; k++) { mj().mj_step(sim.model, sim.data); each?.(); } };
/** angle (deg) of a flap hinge */
const hingeDeg = (id: string, which: '+' | '-') => { const b = bodyId(`bag:${id}:${which}`); const j = sim.model.body_jntadr[b]; return (sim.data.qpos[sim.model.jnt_qposadr[j]] * 180) / Math.PI; };

beforeAll(async () => { await world([]); }, 30000);

describe('bean bag physics', () => {
  it('weighs 40 g and is about 4 x 3 x 1.1 in', async () => {
    await world([{ id: 'a', color: 'red', x: 0, y: 0.3 }]);
    const mass = bagBodies('a').reduce((s, n) => s + sim.model.body_mass[bodyId(n)], 0);
    expect(mass).toBeCloseTo(0.04, 3);
    expect(BAG.len / IN).toBeCloseTo(4, 5);
    expect(BAG.wid / IN).toBeCloseTo(3, 5);
  });

  it('barely bounces when dropped from 12 in, and settles flat within 1.5 s', async () => {
    await world([{ id: 'a', color: 'red', x: 0, y: 0.3, z: 12 * IN }]);
    let landed = false, minZ = 1, rebound = 0;
    step(2.0, () => {
      const z = pos('a')[2];
      if (!landed && z < BAG.thick / 2 + 0.004) landed = true;
      if (landed) { minZ = Math.min(minZ, z); rebound = Math.max(rebound, z - minZ); }
    });
    expect(landed).toBe(true);
    expect(rebound / IN).toBeLessThan(0.5);
    expect(speed('a')).toBeLessThan(0.01);
    expect(Math.abs(pos('a')[2] - BAG.thick / 2) / IN).toBeLessThan(0.15);
  });

  it('stops close to where it lands (thrown at 1.5 m/s, lands from 8 in)', async () => {
    await world([{ id: 'a', color: 'red', x: -0.3, y: 0.3, z: 8 * IN }]);
    setVel('a', 1.5, 0, 0);
    let touchX: number | null = null;
    step(2.5, () => { const p = pos('a'); if (touchX === null && p[2] < BAG.thick / 2 + 0.006) touchX = p[0]; });
    expect(touchX).not.toBeNull();
    const slide = (pos('a')[0] - touchX!) / IN;
    console.log(`  slide after landing: ${slide.toFixed(2)} in`);
    expect(slide).toBeLessThan(3);
  });

  it('stays on a 20° slope and slides off a 50° one', async () => {
    const incline = (name: string, deg: number, y: number) => {
      const half = [6 * IN, 4 * IN, 0.25 * IN];
      const zc = half[0] * Math.sin((deg * Math.PI) / 180) + 0.5 * IN;
      return { xml: `<geom name="${name}" type="box" pos="0 ${y} ${zc}" size="${half.join(' ')}" euler="0 ${-deg} 0" friction="0.9"/>`, zc };
    };
    const a = incline('test:slope20', 20, 0.45), b = incline('test:slope50', 50, -0.45);
    // bag resting on each slope's surface, long axis down the slope
    const onSlope = (deg: number, y: number, zc: number): BagSpawn => {
      const t = (deg * Math.PI) / 180, n = [-Math.sin(t), 0, Math.cos(t)];
      const off = 0.25 * IN + BAG.thick / 2 + 0.002;
      return { id: `s${deg}`, color: 'blue', x: n[0] * off, y, z: zc + n[2] * off };
    };
    const bags = [onSlope(20, 0.45, a.zc), onSlope(50, -0.45, b.zc)];
    await world(bags, a.xml + b.xml);
    // tilt the bags to lie on the slopes (rotate about Y)
    for (const [id, deg] of [['s20', 20], ['s50', 50]] as const) {
      const { q } = freeAdr(id); const h = (-deg * Math.PI) / 360;
      sim.data.qpos[q + 3] = Math.cos(h); sim.data.qpos[q + 4] = 0; sim.data.qpos[q + 5] = Math.sin(h); sim.data.qpos[q + 6] = 0;
    }
    mj().mj_forward(sim.model, sim.data);
    const start20 = pos('s20'), start50 = pos('s50');
    step(2.0);
    const moved = (p0: number[], id: string) => Math.hypot(pos(id)[0] - p0[0], pos(id)[2] - p0[2]) / IN;
    console.log(`  20°: moved ${moved(start20, 's20').toFixed(2)} in, 50°: moved ${moved(start50, 's50').toFixed(2)} in`);
    expect(moved(start20, 's20')).toBeLessThan(0.5);
    expect(moved(start50, 's50')).toBeGreaterThan(3);
  });

  it('a stack of 4 on L2 stays put and scores 24', async () => {
    const g = G['red-L2'];
    // L2 band (outside L3): near the band's outer corner
    const x = g.max[0] - 2.2 * IN, y = g.min[1] + 2.2 * IN;
    const bags: BagSpawn[] = [0, 1, 2, 3].map((k) => ({ id: `t${k}`, color: 'red', x, y, z: g.z + BAG.thick * (k + 0.5) + 0.003 * (k + 1), yawDeg: k * 25 }));
    await world(bags);
    const p0 = bags.map((b) => pos(b.id));
    step(4.0);
    for (let k = 0; k < 4; k++) {
      const p = pos(`t${k}`);
      expect(Math.hypot(p[0] - p0[k][0], p[1] - p0[k][1]) / IN).toBeLessThan(1.0);
    }
    const { LiveReferee } = await import('../src/game/live');
    const r = scoreBags(new LiveReferee(sim, GOALS).snapshot(), GOALS);
    expect(r.byKind.L2).toBe(24);
  });

  it('drapes over an edge: stays with 40 % overhanging, falls with 75 %', async () => {
    const g = G['red-L1']; // outer edge of red L1 faces +X at x = g.max[0]
    const edge = g.max[0], y = g.min[1] + 3 * IN;
    const at = (frac: number, id: string, dy: number): BagSpawn => ({ id, color: 'red', x: edge - BAG.len / 2 + frac * BAG.len, y: y + dy, z: g.z + BAG.thick / 2 + 0.002 });
    await world([at(0.4, 'd40', 0), at(0.75, 'd75', 5 * IN)]);
    step(3.0);
    console.log(`  40% overhang: z ${(pos('d40')[2] / IN).toFixed(2)} in, flap ${hingeDeg('d40', '+').toFixed(0)}°; 75%: z ${(pos('d75')[2] / IN).toFixed(2)} in`);
    expect(pos('d40')[2]).toBeGreaterThan(g.z);                // still on L1
    expect(Math.abs(hingeDeg("d40", "+"))).toBeGreaterThan(18); // overhanging flap folds over the edge
    expect(pos('d75')[2]).toBeLessThan(g.z - 0.5 * IN);        // fell off
  });

  it('a 38-bag pile dropped from 6 in settles without explosions, faster than real time', async () => {
    const bags: BagSpawn[] = Array.from({ length: 38 }, (_, k) => {
      const layer = Math.floor(k / 12), j = k % 12;
      return { id: `p${k}`, color: (['red', 'blue', 'yellow'] as const)[k % 3], x: ((j % 4) - 1.5) * 4.6 * IN + (layer % 2) * 1.5 * IN, y: 0.35 + (Math.floor(j / 4) - 1) * 3.6 * IN, z: 6 * IN + layer * 0.045 };
    });
    await world(bags);
    let worst = 0;
    const t0 = performance.now();
    step(4.0, () => { for (let k = 0; k < sim.model.nv; k++) worst = Math.max(worst, Math.abs(sim.data.qvel[k])); });
    const rt = 4.0 / ((performance.now() - t0) / 1000);
    const maxSpeed = Math.max(...bags.map((b) => speed(b.id)));
    console.log(`  pile: worst |qvel| ${worst.toFixed(1)}, final max speed ${maxSpeed.toFixed(3)} m/s, ${rt.toFixed(1)}x real time`);
    expect(worst).toBeLessThan(40);
    expect(maxSpeed).toBeLessThan(0.05);
    if (PERF_RUN) expect(rt).toBeGreaterThan(1);
  });
});
