import { expect, it } from 'vitest';
import { MatchRunner } from '../src/modes/runner';
import { defaultSetup, MODE_INFO } from '../src/modes/setup';
import { mapKeys, PLAYER1_KEYS, PLAYER2_KEYS } from '../src/input/keyboard';

it('local teamwork independently drives both keyboard players and pauses both robots', async () => {
  expect(MODE_INFO['teamwork-local'].available).toBe(true);
  const runner = new MatchRunner();
  await runner.start(defaultSetup('teamwork-local'));
  const frame = (keys: string[], seconds: number) => {
    const down = new Set(keys);
    for (let i = 0; i < Math.ceil(seconds * 50); i++) runner.frame(.02, [mapKeys(down, PLAYER1_KEYS), mapKeys(down, PLAYER2_KEYS)]);
  };
  const positions = () => runner.robots.map(r => Array.from(runner.sim.data.xpos.slice(3 * r.ctrl.bodies.chassis, 3 * r.ctrl.bodies.chassis + 2)) as number[]);
  const distance = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  try {
    frame([], 3.3);
    const first = positions();
    frame(['ShiftLeft', 'KeyW'], 1);
    const second = positions();
    expect(distance(first[0], second[0])).toBeGreaterThan(.05);
    expect(distance(first[1], second[1])).toBeLessThan(.01);
    frame([], .3);
    const third = positions();
    frame(['ShiftLeft', 'KeyI'], 1);
    const fourth = positions();
    expect(distance(third[0], fourth[0])).toBeLessThan(.01);
    expect(distance(third[1], fourth[1])).toBeGreaterThan(.05);
    runner.pause(); const time = runner.elapsed;
    frame(['KeyW', 'KeyI'], .5);
    expect(positions()).toEqual(fourth);
    expect(runner.elapsed).toBe(time);
    runner.resume(false); frame([], .1);
    expect(runner.elapsed).toBeGreaterThan(time);
    expect(runner.live().score.total).toBeGreaterThanOrEqual(0);
  } finally { runner.sim.dispose(); }
}, 30000);
