import { describe, it, expect } from 'vitest';
import { deadzone, mapGamepad, BTN } from '../src/input/gamepad';
import { KeyboardDriver, mapKeys, PLAYER1_KEYS, PLAYER2_KEYS, emptyInput, KEYBOARD_PRECISION, allMappedCodes, keymapWithOverrides } from '../src/input/keyboard';
import { driveMix, mergeInputs, hasActivity } from '../src/input/index';

const btns = (...on: number[]) => Array.from({ length: 17 }, (_, i) => ({ pressed: on.includes(i), value: on.includes(i) ? 1 : 0 }));

describe('KeyboardDriver modifier delivery', () => {
  function fixture(map = PLAYER1_KEYS) {
    const target = new EventTarget(), driver = new KeyboardDriver([map]);
    driver.attach(target as unknown as Window);
    const key = (type: string, code: string, shiftKey = false) => {
      const event = new Event(type, { cancelable: true });
      Object.assign(event, { code, shiftKey });
      target.dispatchEvent(event);
    };
    return { target, driver, key };
  }

  it('uses the Shift flag when focus missed the physical Shift keydown', () => {
    const { driver, key } = fixture();
    key('keydown', 'KeyW', true);
    expect(driver.read(0).leftY).toBe(KEYBOARD_PRECISION);
    key('keyup', 'KeyW', true);
    expect(driver.read(0).leftY).toBe(0);
    key('keydown', 'KeyW', false);
    expect(driver.read(0).leftY).toBe(1);
    driver.detach();
  });

  it('does not invent a side-specific custom Shift action from the modifier flag', () => {
    const { driver, key } = fixture(keymapWithOverrides(PLAYER1_KEYS, { rUp: 'ShiftLeft' }));
    key('keydown', 'KeyW', true);
    expect(driver.read(0)).toMatchObject({ leftY: 1, rUp: false });
    key('keydown', 'ShiftRight', true);
    expect(driver.read(0)).toMatchObject({ leftY: KEYBOARD_PRECISION, rUp: false });
    key('keyup', 'ShiftRight', false);
    key('keydown', 'ShiftLeft', true);
    expect(driver.read(0)).toMatchObject({ leftY: 1, rUp: true });
    driver.detach();
  });

  it('clears modifier state and held inputs on blur or map changes', () => {
    const { driver, target, key } = fixture();
    key('keydown', 'KeyW', true);
    expect(driver.read(0).leftY).toBe(KEYBOARD_PRECISION);
    target.dispatchEvent(new Event('blur'));
    expect(driver.read(0)).toEqual(emptyInput());
    key('keydown', 'KeyW');
    expect(driver.read(0).leftY).toBe(1);
    driver.setMaps([PLAYER1_KEYS]);
    expect(driver.read(0)).toEqual(emptyInput());
    driver.detach();
  });
});

describe('deadzone', () => {
  it('zeroes small values and rescales', () => {
    expect(deadzone(0.05)).toBe(0);
    expect(deadzone(-0.08)).toBe(0);
    expect(deadzone(1)).toBe(1);
    expect(deadzone(-1)).toBe(-1);
    expect(deadzone(0.54)).toBeCloseTo(0.5, 5);
  });
  it('handles NaN', () => expect(deadzone(NaN)).toBe(0));
});

describe('mapGamepad', () => {
  it('inverts Y so up is +1', () => {
    const i = mapGamepad({ axes: [0, -1, 0.5, 1], buttons: btns() });
    expect(i.leftY).toBe(1);
    expect(i.rightY).toBe(-1);
    expect(i.rightX).toBeGreaterThan(0);
  });
  it('maps buttons', () => {
    const i = mapGamepad({ axes: [0, 0, 0, 0], buttons: btns(BTN.LB, BTN.RT, BTN.Y, BTN.START, BTN.BACK) });
    expect(i.lUp && i.rDown && i.matchLoad && i.reset && i.cameraNext).toBe(true);
    expect(i.lDown || i.rUp || i.eUp).toBe(false);
  });
  it('returns +0 not -0 at rest', () => {
    expect(Object.is(mapGamepad({ axes: [0, 0, 0, 0], buttons: [] }).leftY, 0)).toBe(true);
  });
});

describe('mapKeys', () => {
  it('player 1 sticks and buttons', () => {
    const i = mapKeys(new Set(['KeyW', 'KeyD', 'ArrowDown', 'Space', 'KeyQ']), PLAYER1_KEYS);
    expect(i).toMatchObject({ leftY: 1, leftX: 1, rightY: -1, rightX: 0, matchLoad: true, lUp: true, lDown: false });
  });
  it('opposite keys cancel', () => {
    expect(mapKeys(new Set(['KeyW', 'KeyS']), PLAYER1_KEYS).leftY).toBe(0);
  });
  it('players are independent', () => {
    const down = new Set(['KeyI', 'KeyW']);
    expect(mapKeys(down, PLAYER2_KEYS).leftY).toBe(1);
    expect(mapKeys(new Set(['KeyI']), PLAYER1_KEYS).leftY).toBe(0);
  });
  it('Shift gives precision driving without slowing mechanisms or analog input', () => {
    for (const shift of ['ShiftLeft', 'ShiftRight']) {
      const precise = mapKeys(new Set(['KeyW', 'KeyD', 'KeyR', shift]), PLAYER1_KEYS);
      expect(precise).toMatchObject({ leftX: KEYBOARD_PRECISION, leftY: KEYBOARD_PRECISION, rUp: true });
      const analog = { ...emptyInput(), leftY: 0.8 };
      expect(mergeInputs(precise, analog).leftY).toBe(0.8);
      expect(allMappedCodes([PLAYER1_KEYS]).has(shift)).toBe(true);
    }
    expect(mapKeys(new Set(['KeyW']), PLAYER1_KEYS).leftY).toBe(1);
  });
  it('keeps custom Shift bindings and uses the other Shift for precision', () => {
    const map = keymapWithOverrides(PLAYER1_KEYS, { rUp: 'ShiftLeft' });
    expect(mapKeys(new Set(['KeyW', 'ShiftLeft']), map)).toMatchObject({ leftY: 1, rUp: true });
    expect(mapKeys(new Set(['KeyW', 'ShiftRight']), map).leftY).toBe(KEYBOARD_PRECISION);
  });
});

describe('driveMix', () => {
  const inp = (o: Partial<ReturnType<typeof emptyInput>>) => ({ ...emptyInput(), ...o });
  it('tank passes sticks through', () => {
    expect(driveMix(inp({ leftY: 0.5, rightY: -1 }), 'tank')).toEqual({ left: 0.5, right: -1 });
  });
  it('arcade forward + turn right desaturates', () => {
    const c = driveMix(inp({ leftY: 1, leftX: 1 }), 'arcade');
    expect(c.left).toBe(1);
    expect(c.right).toBe(0);
  });
  it('arcade pivot', () => {
    expect(driveMix(inp({ leftX: 1 }), 'arcade')).toEqual({ left: 1, right: -1 });
  });
  it('split uses right X for turn', () => {
    expect(driveMix(inp({ leftY: 0.5, rightX: -0.5, leftX: 1 }), 'split')).toEqual({ left: 0, right: 1 });
  });
});

describe('mergeInputs', () => {
  it('gamepad overrides only when active', () => {
    const kb = { ...emptyInput(), leftY: 1 };
    const idle = emptyInput();
    const gp = { ...emptyInput(), rightX: 0.3 };
    expect(mergeInputs(kb, idle)).toBe(kb);
    expect(mergeInputs(kb, undefined)).toBe(kb);
    expect(mergeInputs(kb, gp)).toBe(gp);
    expect(hasActivity(idle)).toBe(false);
  });
});
