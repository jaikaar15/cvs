import { describe, expect, it } from 'vitest';
import { BAG } from '../src/physics/bag';
import { paddleOverlap } from '../src/physics/paddleContact';
import { ROBOHIVE_PHYSICS } from '../src/robots/robohiveSpec';
import { IN } from '../src/types';

const p = ROBOHIVE_PHYSICS.conveyor!.paddles;
const [ux, uz] = p.direction;
const pitch = p.spacing / p.pitchRadius;

// Follow the normal out from the first bar on the ramp side of the chain.
function overlap(q: number, y = 0, distance = 1.9 * IN) {
  const x = p.lower[0] + p.phase * ux - distance * uz;
  const z = p.lower[1] + p.phase * uz + distance * ux;
  return paddleOverlap(p, q, x, y, z);
}

describe('RoboHive paddle sweep', () => {
  it('presents another bar every 16 links in either direction', () => {
    expect(p.spacing / IN).toBeCloseTo(16 * 0.25, 2);
    expect(overlap(0)).toBe(1);
    expect(overlap(pitch)).toBe(1);
    expect(overlap(-pitch)).toBe(1);
    expect(overlap(pitch / 2)).toBeLessThan(0.5);
  });

  it('loses traction at the edges of the four flaps and outside their reach', () => {
    const edge = overlap(0, 2.6 * IN);
    expect(edge).toBeGreaterThan(0);
    expect(edge).toBeLessThan(overlap(0));
    expect(overlap(0, -2.6 * IN)).toBeCloseTo(edge);
    expect(overlap(0, 4 * IN)).toBe(0);
    expect(overlap(0, 0, p.reach + BAG.thick / 2 + 2 * p.flex)).toBe(0);
  });

  it('engages at the lower bend only as a bar swings past the scoop', () => {
    const x = p.lower[0] - ux * p.reach;
    const z = p.lower[1] - uz * p.reach;
    const q = -Math.PI / 2 - p.phase / p.pitchRadius;
    expect(paddleOverlap(p, q, x, 0, z)).toBe(1);
    expect(paddleOverlap(p, q + pitch / 2, x, 0, z)).toBe(0);
    expect(paddleOverlap(p, q - pitch / 2, x, 0, z)).toBe(0);
  });

  it('supports a bag over the top bend only while the cradle lip bridges the ramp', () => {
    const x = p.lower[0] + ux * (p.span + 1.5 * IN) - uz * 1.5 * IN;
    const z = p.lower[1] + uz * (p.span + 1.5 * IN) + ux * 1.5 * IN;
    const q = (p.span - p.phase - 1.5 * IN) / p.pitchRadius + Math.PI / 4;
    expect(paddleOverlap(p, q, x, 0, z, true)).toBeGreaterThan(0);
    expect(paddleOverlap(p, q, x, 0, z, false)).toBe(0);
  });
});
