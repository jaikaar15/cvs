import { expect, it } from 'vitest';
import { MatchRunner } from '../src/modes/runner';
import { defaultSetup, type PracticeDrill, type Team } from '../src/modes/setup';
import { emptyInput } from '../src/input/keyboard';
import { drillTarget } from '../src/modes/practice';
import { IN } from '../src/types';
import { parseSetup, serializeSetup } from '../src/ui/setupStore';

const trials: [PracticeDrill, Team, boolean, number][] = [
  ['l4', 'red', true, 30],
  ['l4', 'blue', true, 60],
  ['l4', 'blue', false, 120],
  ['manual-l3', 'blue', false, 60],
  ['stm', 'blue', false, 30],
];

it.each(trials)(
  'drives %s on %s from floor=%s at %i FPS without repositioning the robot or bag',
  async (drill, side, floor, fps) => {
    const setup = defaultSetup('practice');
    setup.robots[0].robot = 'robohive';
    setup.drill = drill;
    setup.drillSide = side;
    setup.floorPickup = floor;
    const r = new MatchRunner();
    const target = drillTarget(setup)!;
    const step = (s: number, drive = 0) => {
      for (let k = 0; k < Math.round(s * fps); k++) r.frame(1 / fps, [{ ...emptyInput(), leftY: drive }]);
    };
    try {
      await r.start(parseSetup(serializeSetup(setup))!);
      const ctrl = r.robots[0].ctrl;
      while (r.phase === 'countdown') step(1 / fps);
      expect(r.live().training!.toStopIn).toBeGreaterThan(1);
      if (drill === 'l4') {
        if (floor) {
          expect(ctrl.bagOn('cradle')).toBe(false);
          step(0.3);
          step(2.5, 0.3);
          step(1.5);
        } else {
          step(1.5, 0.3);
          step(0.3);
        }
        expect(Math.abs(r.live().training!.toStopIn)).toBeLessThan(.5);
        expect(ctrl.bagOn('cradle')).toBe(true);
        expect(r.live().score.perBag[target.bag].goal).toBeFalsy();
        r.setArmPreset(0, 'top');
        step(2);
        r.setArmPreset(0, 'stow');
        step(3);
        expect(ctrl.shots).toBe(0);
      } else {
        step(2);
        if (drill === 'stm') {
          for (let k = 0; k < fps * 3 && Math.abs(r.robotPose().x) < 34 * IN; k++) step(1 / fps, 0.22);
        } else step(1.6, 0.22);
        step(2.4);
        expect(Math.abs(r.live().training!.toStopIn)).toBeLessThan(1);
        expect(ctrl.loadedSlingshot).toBe(true);
        r.frame(1 / fps, [{ ...emptyInput(), fUp: drill === 'stm', eDown: drill === 'manual-l3' }]);
        step(5);
        expect(ctrl.shots).toBe(1);
      }
      expect(r.live().score.perBag[target.bag]).toEqual({ goal: target.goal, points: drill === 'l4' ? 16 : 12 });
    } finally {
      r.sim.dispose();
    }
  },
  30000
);
