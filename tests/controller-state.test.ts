import { expect, it } from 'vitest';
import { InputManager, emptyInput } from '../src/input';

it('controller display follows input priority and returns to keyboard after USB disconnects', () => {
  const input = new InputManager();
  let keyboard = emptyInput();
  input.keyboard.read = () => keyboard;
  input.gamepad.read = () => [];
  input.poll({ ...emptyInput(), rightX: 0.7 });
  expect(input.source(0)).toBe('usb');
  expect(input.get(0).rightX).toBe(0.7);

  keyboard = { ...emptyInput(), leftY: 0.22 };
  input.poll(emptyInput());
  expect(input.source(0)).toBe('keyboard');
  expect(input.get(0).leftY).toBe(0.22);

  keyboard = emptyInput();
  input.poll(null);
  expect(input.source(0)).toBe('keyboard');
  expect(input.get(0)).toEqual(emptyInput());

  input.gamepad.read = () => [{ ...emptyInput(), eDown: true }];
  input.poll();
  expect(input.source(0)).toBe('gamepad');
  expect(input.get(0).eDown).toBe(true);
});
