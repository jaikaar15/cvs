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

it('delivers an entire short mechanism press between polls once for either player, with no delayed steering', () => {
  const target = new EventTarget();
  const input = new InputManager();
  input.gamepad.read = () => [];
  input.keyboard.attach(target as Window);
  const tap = (code: string) => {
    for (const type of ['keydown', 'keyup']) target.dispatchEvent(Object.assign(new Event(type), { code }));
  };
  tap('KeyX');
  tap('BracketRight');
  tap('KeyW');
  input.poll();
  expect(input.pressed(0, 'eDown')).toBe(true);
  expect(input.pressed(1, 'eDown')).toBe(true);
  expect(input.get(0).leftY).toBe(0);
  input.poll();
  expect(input.get(0).eDown).toBe(false);
  expect(input.get(1).eDown).toBe(false);
  tap('KeyX');
  target.dispatchEvent(new Event('blur'));
  input.poll();
  expect(input.get(0).eDown).toBe(false);
  input.keyboard.detach();
});
