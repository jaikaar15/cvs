import { describe, it, expect } from 'vitest';
import { checkPossession, checkExpansion, checkStartSize, checkDriverSwap, canSwapDriver } from '../src/game/rules';
import { IN } from '../src/types';

const rect = (l: number, w: number): [number, number][] => [[-l / 2, -w / 2], [l / 2, -w / 2], [l / 2, w / 2], [-l / 2, w / 2]];
const rot = (pts: [number, number][], a: number): [number, number][] =>
  pts.map(([x, y]) => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)]);

describe('possession', () => {
  it('0 or 1 ok', () => {
    expect(checkPossession([])).toEqual([]);
    expect(checkPossession(['a'])).toEqual([]);
    expect(checkPossession(['a', 'a'])).toEqual([]);
  });
  it('2+ warns', () => {
    expect(checkPossession(['a', 'b'])).toHaveLength(1);
  });
});

describe('expansion', () => {
  it('24x11 fits', () => {
    expect(checkExpansion(rect(24 * IN, 11 * IN), 0)).toEqual([]);
  });
  it('rotated robot, correct yaw, still fits', () => {
    const yaw = 0.7;
    expect(checkExpansion(rot(rect(24 * IN, 11 * IN), yaw), yaw)).toEqual([]);
  });
  it('rotated robot with wrong yaw fails', () => {
    expect(checkExpansion(rot(rect(24 * IN, 11 * IN), 0.7), 0).length).toBeGreaterThan(0);
  });
  it('too long', () => {
    const w = checkExpansion(rect(25 * IN, 11 * IN), 0);
    expect(w.map((x) => x.code)).toEqual(['expansion-length']);
  });
  it('too wide', () => {
    const w = checkExpansion(rect(24 * IN, 12 * IN), 0);
    expect(w.map((x) => x.code)).toEqual(['expansion-width']);
  });
  it('empty footprint', () => {
    expect(checkExpansion([], 0)).toEqual([]);
  });
  it('start size', () => {
    expect(checkStartSize(20, 11, 15)).toEqual([]);
    expect(checkStartSize(21, 12, 16)).toHaveLength(3);
  });
});

describe('driver swap', () => {
  it('no warning in normal play', () => {
    expect(checkDriverSwap(50, false)).toEqual([]);
    expect(checkDriverSwap(30, false)).toEqual([]);
    expect(checkDriverSwap(10, true, 30)).toEqual([]);
  });
  it('missed swap after 25 s remaining', () => {
    expect(checkDriverSwap(24, false)).toHaveLength(1);
  });
  it('swap outside window', () => {
    expect(checkDriverSwap(40, true, 40)).toHaveLength(1);
    expect(checkDriverSwap(20, true, 20)).toHaveLength(1);
  });
  it('canSwapDriver window', () => {
    expect(canSwapDriver(36, false)).toBe(false);
    expect(canSwapDriver(35, false)).toBe(true);
    expect(canSwapDriver(25, false)).toBe(true);
    expect(canSwapDriver(24, false)).toBe(false);
    expect(canSwapDriver(30, true)).toBe(false);
  });
});
