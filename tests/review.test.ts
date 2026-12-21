import { describe, expect, it } from 'vitest';
import { frameAt, ReplayBuffer } from '../src/modes/replay';
import { defaultSetup, type MatchResult } from '../src/modes/setup';
import { memoryStorage } from '../src/ui/storage';
import { readHistory, recordFinish } from '../src/ui/history';
import { robohiveGuide } from '../src/robots/robohiveGuide';
import { scoreBags } from '../src/game/referee';
import { drillTarget } from '../src/modes/practice';
import { parseSetup, serializeSetup } from '../src/ui/setupStore';

describe('instant replay', () => {
  it('copies mutable physics arrays, orders after wrap and seeks to the nearest earlier sample', () => {
    const tape = new ReplayBuffer(4);
    const data = { xpos: new Float64Array([1, 0, 0]), xquat: [1, 0, 0, 0], qpos: [0] };
    for (let t = 0; t <= 5; t++) {
      data.xpos[0] = t;
      tape.capture(data, t, t * 3, 'practice');
    }
    data.xpos[0] = 99;
    const frames = tape.recent();
    expect(frames.map((f) => f.xpos[0])).toEqual([2, 3, 4, 5]);
    expect(frameAt(frames, 3.8)).toBe(1);
    expect(frameAt(frames, -5)).toBe(0);
    expect(frameAt(frames, 15)).toBe(3);
    expect(tape.recent(1).map((f) => f.score)).toEqual([12, 15]);
  });

  it('bounds recording frequency but keeps the final judged frame', () => {
    const tape = new ReplayBuffer();
    for (let i = 0; i < 120 * 60; i++) tape.capture({ xpos: [], xquat: [], qpos: [] }, i / 120, 0, '');
    tape.capture({ xpos: [], xquat: [], qpos: [] }, 60, 16, '', true);
    expect(tape.length).toBe(1501);
    expect(tape.recent().at(-1)?.score).toBe(16);
  });
});

it('records only timed runs, once, and compares like lineups', () => {
  const store = memoryStorage();
  const result: MatchResult = {
    setup: defaultSetup('teamwork-solo'),
    endedAt: 100,
    score: scoreBags([], []),
    warnings: [],
    loadsUsed: { red: 0, blue: 0 },
    stopTime: 0,
  };
  recordFinish(result, store);
  recordFinish(result, store);
  expect(readHistory(store)).toHaveLength(1);
  expect(recordFinish({ ...result, endedAt: 200 }, store)?.best).toBe(0);
  expect(recordFinish({ ...result, endedAt: 300, setup: defaultSetup('driving-skills') }, store)?.best).toBeUndefined();
  expect(recordFinish({ ...result, setup: defaultSetup('practice') }, store)).toBeUndefined();
  for (let i = 1; i <= 110; i++) recordFinish({ ...result, endedAt: i + 300 }, store);
  expect(readHistory(store)).toHaveLength(100);
  expect(readHistory(store)[0].time).toBe(410);
  expect(readHistory(null)).toEqual([]);
});

it('indexes every page after the parts list, including extra views', () => {
  expect(robohiveGuide.map((x) => x.page)).toEqual(Array.from({ length: 269 }, (_, i) => 9 + i));
  expect([...new Set(robohiveGuide.map((x) => x.step))]).toEqual(Array.from({ length: 258 }, (_, i) => 1 + i));
  expect(robohiveGuide.every((x) => x.section && x.instruction)).toBe(true);
});

it('never leaks mirrored starts into scored matches', () => {
  const s = defaultSetup('teamwork-solo');
  s.robots[0].robot = 'robohive';
  s.drill = 'l4';
  s.floorPickup = true;
  s.drillSide = 'blue';
  expect(drillTarget(s)).toBeUndefined();
  const clean = parseSetup(serializeSetup(s))!;
  expect([clean.drill, clean.floorPickup, clean.drillSide]).toEqual([undefined, undefined, undefined]);
});
