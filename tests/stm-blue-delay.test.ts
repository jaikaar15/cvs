import { afterEach, expect, it } from 'vitest';
import { MatchRunner } from '../src/modes/runner';
import { defaultSetup } from '../src/modes/setup';
import { mapKeys, PLAYER1_KEYS } from '../src/input/keyboard';
import { BAG_STARTS } from '../src/game/field';
import { IN } from '../src/types';

afterEach(() => new Promise<void>(resolve => setTimeout(resolve, 0)));

// The normal picker has a red STM drill. This is an explicitly staged blue
// approach before countdown, retaining all unrelated original field bags.
it.each([20, 30, 60, 120].flatMap(fps => [5, 25].map(wait => ({ fps, wait }))))(
  'blue STM releases once and retains L3 after $wait s at $fps FPS', async ({ fps, wait }) => {
    const r = new MatchRunner(), setup = defaultSetup('practice');
    setup.robots[0] = { team: 'blue', robot: 'robohive', driver: 'player1' };
    setup.drill = 'stm';
    await r.start(setup);
    try {
      const { model, data, mj } = r.sim, ctrl = r.robots[0].ctrl;
      const qa = model.jnt_qposadr[model.body_jntadr[ctrl.bodies.chassis]];
      data.qpos.set([-23 * IN, -20 * IN], qa);
      data.qpos.set([0, 0, 0, 1], qa + 3);
      r.loader.place('red-1', { ...BAG_STARTS.find(b => b.id === 'red-1')!, z: .015 });
      r.loader.place('blue-1', { x: -42 * IN, y: -20 * IN, z: .015, yawDeg: 90 });
      mj.mj_forward(model, data);
      const step = (seconds: number, keys: string[] = []) => {
        const input = mapKeys(new Set(keys), PLAYER1_KEYS);
        for (let i = 0; i < Math.ceil(seconds * fps); i++) r.frame(1 / fps, [input]);
      };
      while (r.phase === 'countdown') step(1 / fps);
      step(4);
      step(fps === 20 ? 1.65 : 1.6, ['ShiftLeft', 'KeyW']);
      step(wait);
      expect(ctrl.readySlingshot).toBe(true);
      step(.25, ['KeyC']);
      step(3);
      expect(ctrl.shots).toBe(1);
      expect(r.live().score.perBag['blue-1']).toEqual({ goal: 'blue-L3', points: 12 });
      step(7);
      expect(ctrl.shots).toBe(1);
      expect(r.live().score.perBag['blue-1']).toEqual({ goal: 'blue-L3', points: 12 });
    } finally { r.sim.dispose(); }
  }, 30000);
