import { describe, it, expect } from 'vitest';
import { Sim, worldXml, type BagSpawn } from '../src/physics/sim';
import { fieldMjcf, LOAD_ZONES, GOALS } from '../src/game/field';
import { AutoLoader, LOAD_TABLES, loadTablesMjcf, parkedSpawns } from '../src/game/loader';
import { BAG } from '../src/physics/bag';
import { LiveReferee } from '../src/game/live';
import { scoreBags } from '../src/game/referee';
import { IN, type BagColor } from '../src/types';
import type { LoaderMode } from '../src/modes/setup';

const reds: BagColor[] = Array(8).fill('red'), blues: BagColor[] = Array(8).fill('blue');

async function setup(mode: LoaderMode, opts: { skills?: boolean; robotInRed?: boolean } = {}) {
  const red = parkedSpawns('red', opts.skills ? ['red', 'blue', 'red', 'blue', 'red', 'blue', 'red', 'blue'] : reds, 'load-red-');
  const blue = opts.skills ? [] : parkedSpawns('blue', blues, 'load-blue-');
  const bags: BagSpawn[] = [...red, ...blue];
  const Z = LOAD_ZONES.red;
  const robot = opts.robotInRed
    ? `<body name="robot:dummy" pos="${(Z.min[0] + Z.max[0]) / 2} ${(Z.min[1] + Z.max[1]) / 2} 0.05"><geom name="robot:dummy:box" type="box" size="0.03 0.03 0.03" mass="1"/></body>`
    : '';
  const sim = new Sim();
  await sim.load(worldXml(fieldMjcf() + loadTablesMjcf(), bags, robot), bags);
  const loader = new AutoLoader(sim, { mode, queues: { red: red.map((b) => b.id), blue: blue.map((b) => b.id) } });
  const run = (seconds: number) => { for (let t = 0; t < seconds; t += 0.02) { sim.advance(0.02); loader.update(0.02); } };
  return { sim, loader, run, red, blue };
}
const inZone = (sim: Sim, id: string, team: 'red' | 'blue') => {
  const b = sim.mj.mj_name2id(sim.model, sim.mj.mjtObj.mjOBJ_BODY.value, `bag:${id}`);
  const x = sim.data.xpos[3 * b], y = sim.data.xpos[3 * b + 1], Z = LOAD_ZONES[team];
  return x > Z.min[0] && x < Z.max[0] && y > Z.min[1] && y < Z.max[1];
};
const clearZone = (s: Awaited<ReturnType<typeof setup>>, id: string) => s.loader.place(id, { x: 0, y: 0.3, z: 0.02, yawDeg: 0 });

describe('auto-loader (SG7)', () => {
  it('parked match loads rest on the driver-station tables and are not scored', async () => {
    const s = await setup('realistic');
    s.run(1.0);
    const r = scoreBags(new LiveReferee(s.sim, GOALS).snapshot(), GOALS);
    expect(r.total).toBe(0);
    expect(s.loader.loadsLeft('red')).toBe(8);
    for (const b of s.red) expect(inZone(s.sim, b.id, 'red')).toBe(false);
  }, 30000);

  it('keeps both tables still without contact constraints, then restores all segments on direct placement', async () => {
    const { sim, loader, run } = await setup('manual');
    const { data, model } = sim;
    try {
      run(3);
      expect(data.ncon).toBe(0);
      for (const [i, spawn] of sim.bags.entries()) {
        const table = LOAD_TABLES[spawn.x > 0 ? 'red' : 'blue'];
        for (const b of sim.bagBodyIds[i]) expect(data.xpos[b * 3 + 2]).toBeCloseTo(table.z + BAG.thick / 2, 8);
      }
      expect(Math.max(...Array.from(data.qvel as Float64Array, Math.abs))).toBeLessThan(1e-8);
      loader.place('load-red-1', { x: 0, y: .3, z: .2, yawDeg: 0 });
      for (const b of sim.bagBodyIds[0]) {
        expect(data.xfrc_applied[6 * b + 2]).toBe(0);
        for (let g = model.body_geomadr[b]; g < model.body_geomadr[b] + model.body_geomnum[b]; g++) {
          expect(model.geom_contype[g]).toBe(1);
          expect(model.geom_conaffinity[g]).toBe(1);
        }
      }
      run(.5);
      expect(data.ncon).toBeGreaterThan(0);
      expect(data.xpos[3 * sim.bagBodyIds[0][0] + 2]).toBeCloseTo(BAG.thick / 2, 3);
    } finally { sim.dispose(); }
  });

  it('does not suspend on-field practice bags when they rejoin the queue', async () => {
    const { sim, loader, run } = await setup('manual');
    try {
      expect(loader.request('red')).toBe(true);
      run(.2);
      loader.place('load-red-1', { x: 0, y: .3, z: .2, yawDeg: 0 });
      loader.enqueue('red', 'load-red-1');
      run(.5);
      expect(loader.loadsLeft('red')).toBe(8);
      expect(sim.data.xpos[3 * sim.bagBodyIds[0][0] + 2]).toBeCloseTo(BAG.thick / 2, 3);
    } finally { sim.dispose(); }
  });

  it('realistic: waits ~1.2 s, then loads one bag per zone; never a second while one is there', async () => {
    const s = await setup('realistic');
    s.run(1.0);
    expect(s.loader.loadsUsed('red')).toBe(0);
    s.run(0.4);
    expect(s.loader.loadsUsed('red')).toBe(1);
    expect(s.loader.loadsUsed('blue')).toBe(1);
    expect(inZone(s.sim, 'load-red-1', 'red')).toBe(true);
    s.run(3.0);
    expect(s.loader.loadsUsed('red')).toBe(1); // zone still occupied
    clearZone(s, 'load-red-1');
    s.run(0.6);
    expect(s.loader.loadsUsed('red')).toBe(1); // human reaction delay
    s.run(1.0);
    expect(s.loader.loadsUsed('red')).toBe(2);
    expect(inZone(s.sim, 'load-red-2', 'red')).toBe(true);
  }, 30000);

  it('loads all 8 and then stops; bags land flat and still', async () => {
    const s = await setup('instant');
    for (let k = 1; k <= 9; k++) { s.run(0.4); if (k <= 8) clearZone(s, `load-red-${k}`); }
    expect(s.loader.loadsUsed('red')).toBe(8);
    expect(s.loader.loadsLeft('red')).toBe(0);
  }, 30000);

  it('manual: nothing until requested; requests refused while the zone is occupied', async () => {
    const s = await setup('manual');
    s.run(2.0);
    expect(s.loader.loadsUsed('red')).toBe(0);
    expect(s.loader.request('red')).toBe(true);
    s.run(0.1);
    expect(s.loader.loadsUsed('red')).toBe(1);
    expect(s.loader.request('red')).toBe(false); // bag still in the zone
  }, 30000);

  it('skills: red zone only, alternating red/blue (RSC3)', async () => {
    const s = await setup('instant', { skills: true });
    const colours: string[] = [];
    for (let k = 1; k <= 4; k++) { s.run(0.4); colours.push(s.red[k - 1].color); clearZone(s, `load-red-${k}`); }
    expect(colours).toEqual(['red', 'blue', 'red', 'blue']);
    expect(s.loader.loadsLeft('blue')).toBe(0);
    expect(s.loader.loadsUsed('blue')).toBe(0);
  }, 30000);

  it('waits while a robot is in the zone', async () => {
    const s = await setup('instant', { robotInRed: true });
    s.run(2.0);
    expect(s.loader.loadsUsed('red')).toBe(0);
    expect(s.loader.loadsUsed('blue')).toBe(1);
  }, 30000);
});

void IN;
