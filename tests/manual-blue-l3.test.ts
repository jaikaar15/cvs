import { afterEach, expect, it } from 'vitest';
import { MatchRunner } from '../src/modes/runner';
import { defaultSetup } from '../src/modes/setup';
import { mapKeys, PLAYER1_KEYS } from '../src/input/keyboard';
import { BAG_STARTS } from '../src/game/field';
import { ROBOHIVE } from '../src/robots/robohiveSpec';
import { IN } from '../src/types';

afterEach(() => new Promise<void>(resolve => setTimeout(resolve, 0)));

// The shipped manual drill starts on red. Stage its mirrored blue approach before
// simulation starts, then use only normal controls for physical pickup and release.
it.each([30, 60, 120])('manual catapult picks up and holds blue L3 at %i FPS', async fps => {
  const r = new MatchRunner(), setup = defaultSetup('practice');
  setup.robots[0] = { team: 'blue', robot: 'robohive', driver: 'player1' };
  setup.drill = 'manual-l3';
  await r.start(setup);
  try {
    const { model, data, mj } = r.sim, robot = r.robots[0];
    const qa = model.jnt_qposadr[model.body_jntadr[robot.ctrl.bodies.chassis]];
    data.qpos.set([43 * IN, -4.2 * IN], qa);
    data.qpos.set([Math.SQRT1_2, 0, 0, Math.SQRT1_2], qa + 3);
    const blueStart = BAG_STARTS.find(b => b.id === 'blue-1')!;
    r.loader.place('red-1', { x: blueStart.x, y: blueStart.y, z: .015, yawDeg: blueStart.yawDeg });
    r.loader.place('blue-1', { x: 43 * IN, y: (-4.2 + ROBOHIVE.ramp.foot[0][0] + 5) * IN, z: .015, yawDeg: 180 });
    mj.mj_forward(model, data);
    const step = (seconds: number, keys: string[] = []) => {
      const input = mapKeys(new Set(keys), PLAYER1_KEYS);
      for (let i = 0; i < Math.ceil(seconds * fps); i++) r.frame(1 / fps, [input]);
    };
    while (r.phase === 'countdown') step(1 / fps);
    step(2);
    step(1.6, ['ShiftLeft', 'KeyW']);
    step(1.8);
    expect(robot.ctrl.loadedSlingshot).toBe(true);
    step(.04, ['KeyX']);
    step(3);
    expect(robot.ctrl.shots).toBe(1);
    expect(r.live().score.perBag['blue-1']).toEqual({ goal: 'blue-L3', points: 12 });
    step(3);
    expect(r.live().score.perBag['blue-1']).toEqual({ goal: 'blue-L3', points: 12 });
  } finally { r.sim.dispose(); }
}, 30000);
