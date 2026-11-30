import { expect, it } from 'vitest';
import { Sim, worldXml } from '../src/physics/sim';

it.each([30, 60, 120, 144])('physics time follows elapsed time at %i FPS without rounding drift', async fps => {
  const sim = new Sim();
  await sim.load(worldXml('', []), []);
  try {
    for (let i = 0; i < fps * 6; i++) sim.advance(1 / fps);
    expect(sim.data.time).toBeCloseTo(6, 8);
    const before = sim.data.time;
    sim.advance(2); // a stalled renderer cannot cause an unbounded catch-up
    expect(sim.data.time - before).toBeCloseTo(0.05, 8);
  } finally { sim.dispose(); }
});
