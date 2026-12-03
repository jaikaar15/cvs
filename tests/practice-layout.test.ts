import { expect, it } from 'vitest';
import { scenarioBags, startPose } from '../src/modes/runner';
import { defaultSetup } from '../src/modes/setup';
import { BAG_STARTS } from '../src/game/field';
import { IN } from '../src/types';

it('the STM practice correction retains every unrelated field bag', () => {
  const setup = defaultSetup('practice');
  setup.robots[0].robot = 'robohive'; setup.drill = 'stm';
  const bags = scenarioBags(setup);
  expect(bags).toHaveLength(BAG_STARTS.length);
  expect(bags.filter(b => b.id !== 'red-1')).toEqual(BAG_STARTS.filter(b => b.id !== 'red-1'));
});

it('saved Autonomous Lab pickup scenarios keep their original start and target', () => {
  const setup = defaultSetup('practice');
  setup.robots[0].robot = 'robohive'; setup.drill = 'stm';
  expect(startPose(setup, 'red', 'pickup')).toEqual({ x: 25 * IN, y: 29 * IN, yawDeg: 0 });
  expect(scenarioBags(setup, 'pickup').find(b => b.id === 'red-1')).toMatchObject({ x: 42 * IN, y: 29 * IN, yawDeg: 90 });
});
