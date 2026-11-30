import { describe, it, expect } from 'vitest';
import { scoreBags } from '../src/game/referee';
import type { BagState, GoalDef } from '../src/types';

const goals: GoalDef[] = [
  { id: 'red-floor', kind: 'floor', color: 'red', min: [-1, -1], max: [0, 0], z: 0 },
  { id: 'blue-floor', kind: 'floor', color: 'blue', min: [0, 0], max: [1, 1], z: 0 },
  { id: 'red-L1', kind: 'L1', color: 'red', min: [-1, -1], max: [0, 0], z: 0.1 },
  { id: 'red-L2', kind: 'L2', color: 'red', min: [-1, -1], max: [0, 0], z: 0.2 },
  { id: 'red-L3', kind: 'L3', color: 'red', min: [-1, -1], max: [0, 0], z: 0.3 },
  { id: 'blue-L2', kind: 'blue-L2' as never, color: 'blue', min: [0, 0], max: [1, 1], z: 0.2 },
  { id: 'L4-a', kind: 'L4', color: 'none', min: [-0.1, -0.1], max: [0.1, 0.1], z: 0.5 },
];
goals[5].kind = 'L2';

function bag(id: string, color: BagState['color'], o: Partial<BagState> & { z?: number; xy?: [number, number] } = {}): BagState {
  const [x, y] = o.xy ?? [-0.5, -0.5];
  const z = o.z ?? 0.05;
  return {
    id, color,
    points: o.points ?? [[x - 0.01, y - 0.01, z], [x + 0.01, y + 0.01, z]],
    touchingRobot: o.touchingRobot ?? false,
    touchingOutside: o.touchingOutside ?? false,
    goalContacts: o.goalContacts ?? [],
    bagContacts: o.bagContacts ?? [],
  };
}

describe('floor goal', () => {
  it('scores matching colour for 1', () => {
    const r = scoreBags([bag('a', 'red')], goals);
    expect(r.total).toBe(1);
    expect(r.perBag.a.goal).toBe('red-floor');
  });
  it('wrong colour floor = 0', () => {
    expect(scoreBags([bag('a', 'blue')], goals).total).toBe(0);
  });
  it('yellow scores in any floor goal', () => {
    expect(scoreBags([bag('a', 'yellow'), bag('b', 'yellow', { xy: [0.5, 0.5] })], goals).total).toBe(2);
  });
  it('partially out of the footprint = 0', () => {
    const b = bag('a', 'red', { points: [[-0.5, -0.5, 0.02], [0.05, -0.5, 0.02]] });
    expect(scoreBags([b], goals).total).toBe(0);
  });
  it('touching robot = 0', () => {
    expect(scoreBags([bag('a', 'red', { touchingRobot: true })], goals).total).toBe(0);
  });
});

describe('raised goals', () => {
  it('direct contact scores by level', () => {
    expect(scoreBags([bag('a', 'red', { goalContacts: ['red-L1'] })], goals).total).toBe(3);
    expect(scoreBags([bag('a', 'red', { goalContacts: ['red-L2'] })], goals).total).toBe(6);
    expect(scoreBags([bag('a', 'red', { goalContacts: ['red-L3'] })], goals).total).toBe(12);
  });
  it('wrong colour on a raised goal = 0 (falls back to nothing)', () => {
    const r = scoreBags([bag('a', 'blue', { goalContacts: ['red-L2'], xy: [5, 5] })], goals);
    expect(r.total).toBe(0);
  });
  it('yellow scores on any colour raised goal', () => {
    expect(scoreBags([bag('a', 'yellow', { goalContacts: ['blue-L2'], xy: [0.5, 0.5] })], goals).total).toBe(6);
  });
  it('highest level only', () => {
    const b = bag('a', 'red', { goalContacts: ['red-L1', 'red-L2'] });
    const r = scoreBags([b], goals);
    expect(r.total).toBe(6);
    expect(r.byKind.L1).toBe(0);
    expect(r.byKind.L2).toBe(6);
  });
  it('raised goal beats floor goal for the same bag', () => {
    const b = bag('a', 'red', { goalContacts: ['red-L1'] });
    expect(scoreBags([b], goals).perBag.a).toEqual({ goal: 'red-L1', points: 3 });
  });
  it('stack of 3 on L2 scores 18', () => {
    const a = bag('a', 'red', { z: 0.21, goalContacts: ['red-L2'], bagContacts: ['b'] });
    const b = bag('b', 'red', { z: 0.25, bagContacts: ['a', 'c'] });
    const c = bag('c', 'red', { z: 0.29, bagContacts: ['b'] });
    const r = scoreBags([a, b, c], goals);
    expect(r.total).toBe(18);
    expect(r.byKind.L2).toBe(18);
  });
  it('bottom bag touching robot fails, upper still counts', () => {
    const a = bag('a', 'red', { z: 0.21, goalContacts: ['red-L2'], bagContacts: ['b'], touchingRobot: true });
    const b = bag('b', 'red', { z: 0.25, bagContacts: ['a'] });
    const r = scoreBags([a, b], goals);
    expect(r.perBag.a.points).toBe(0);
    expect(r.perBag.b.points).toBe(6);
  });
  it('touching outside the field fails raised goal bag', () => {
    const a = bag('a', 'red', { goalContacts: ['red-L2'], touchingOutside: true, xy: [5, 5] });
    expect(scoreBags([a], goals).perBag.a.points).toBe(0);
  });
  it('bag on top of a lower bag NOT on the goal gets nothing', () => {
    const a = bag('a', 'red', { z: 0.05, xy: [5, 5], bagContacts: ['b'] });
    const b = bag('b', 'red', { z: 0.09, xy: [5, 5], bagContacts: ['a'] });
    expect(scoreBags([a, b], goals).total).toBe(0);
  });
  it('supporting bag must be lower (a higher bag does not support a lower one)', () => {
    const low = bag('low', 'red', { z: 0.1, xy: [5, 5], bagContacts: ['high'] });
    const high = bag('high', 'red', { z: 0.3, xy: [5, 5], goalContacts: ['red-L3'], bagContacts: ['low'] });
    const r = scoreBags([low, high], goals);
    expect(r.perBag.low.points).toBe(0);
    expect(r.perBag.high.points).toBe(12);
  });
  it('supporter of a different colour still supports', () => {
    const a = bag('a', 'blue', { z: 0.21, xy: [-0.5, -0.5], goalContacts: ['red-L2'], bagContacts: ['b'] });
    const b = bag('b', 'red', { z: 0.25, bagContacts: ['a'] });
    const r = scoreBags([a, b], goals);
    expect(r.perBag.a.points).toBe(0);
    expect(r.perBag.b.points).toBe(6);
  });
  it('cycle in the contact graph terminates', () => {
    const a = bag('a', 'red', { z: 0.2, xy: [5, 5], bagContacts: ['b'] });
    const b = bag('b', 'red', { z: 0.2, xy: [5, 5], bagContacts: ['c'] });
    const c = bag('c', 'red', { z: 0.2, xy: [5, 5], bagContacts: ['a'] });
    expect(scoreBags([a, b, c], goals).total).toBe(0);
  });
  it('unknown bag id in contacts is ignored', () => {
    const a = bag('a', 'red', { xy: [5, 5], bagContacts: ['ghost'] });
    expect(scoreBags([a], goals).total).toBe(0);
  });
});

describe('L4', () => {
  it('yellow on L4 scores 16', () => {
    expect(scoreBags([bag('y', 'yellow', { goalContacts: ['L4-a'], xy: [0, 0] })], goals).total).toBe(16);
  });
  it('red/blue on L4 = 0', () => {
    expect(scoreBags([bag('r', 'red', { goalContacts: ['L4-a'], xy: [5, 5] })], goals).total).toBe(0);
    expect(scoreBags([bag('b', 'blue', { goalContacts: ['L4-a'], xy: [5, 5] })], goals).total).toBe(0);
  });
  it('red bag on L4 can still score elsewhere (e.g. floor)', () => {
    const r = scoreBags([bag('r', 'red', { goalContacts: ['L4-a'] })], goals);
    expect(r.total).toBe(1);
  });
  it('yellow supported by a stack to L4', () => {
    const base = bag('r', 'red', { z: 0.51, xy: [5, 5], goalContacts: ['L4-a'], bagContacts: ['y'] });
    const y = bag('y', 'yellow', { z: 0.55, xy: [5, 5], bagContacts: ['r'] });
    const r = scoreBags([base, y], goals);
    expect(r.perBag.y.points).toBe(16);
    expect(r.perBag.r.points).toBe(0);
  });
  it('yellow on L4 touching robot = 0', () => {
    expect(scoreBags([bag('y', 'yellow', { goalContacts: ['L4-a'], touchingRobot: true, xy: [5, 5] })], goals).total).toBe(0);
  });
});

describe('breakdown', () => {
  it('sums by kind and total', () => {
    const r = scoreBags([
      bag('a', 'red'),
      bag('b', 'red', { goalContacts: ['red-L1'] }),
      bag('c', 'yellow', { goalContacts: ['L4-a'], xy: [0, 0] }),
    ], goals);
    expect(r.byKind).toEqual({ floor: 1, L1: 3, L2: 0, L3: 0, L4: 16 });
    expect(r.total).toBe(20);
  });
  it('empty input', () => {
    expect(scoreBags([], goals).total).toBe(0);
  });
});
