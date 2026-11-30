import type { DriverInput } from '../types';
import { KeyboardDriver, emptyInput, type ButtonKey } from './keyboard';
import { GamepadDriver } from './gamepad';

export * from './keyboard';
export * from './gamepad';
export * from './vexController';

export type DriveMode = 'arcade' | 'tank' | 'split';
export interface DriveCommand { left: number; right: number }

const clamp1 = (v: number) => Math.max(-1, Math.min(1, v));

/**
 * arcade: left stick Y = throttle, left stick X = turn.
 * tank: left Y = left side, right Y = right side.
 * split: left Y = throttle, right X = turn.
 */
export function driveMix(input: DriverInput, mode: DriveMode): DriveCommand {
  if (mode === 'tank') return { left: clamp1(input.leftY), right: clamp1(input.rightY) };
  const throttle = input.leftY;
  const turn = mode === 'arcade' ? input.leftX : input.rightX;
  let l = throttle + turn, r = throttle - turn;
  const m = Math.max(Math.abs(l), Math.abs(r), 1); // desaturate, keep ratio
  return { left: l / m, right: r / m };
}

const AXES = ['leftX', 'leftY', 'rightX', 'rightY'] as const;
const BUTTONS: ButtonKey[] = ['lUp', 'lDown', 'rUp', 'rDown', 'eUp', 'eDown', 'fUp', 'fDown', 'matchLoad', 'reset', 'cameraNext'];

export function hasActivity(i: DriverInput): boolean {
  return AXES.some((a) => i[a] !== 0) || BUTTONS.some((b) => i[b]);
}

/** Gamepad wins when it has any non-zero input; otherwise keyboard. */
export function mergeInputs(keyboard: DriverInput, gamepad: DriverInput | undefined): DriverInput {
  return gamepad && hasActivity(gamepad) ? gamepad : keyboard;
}

export class InputManager {
  readonly keyboard = new KeyboardDriver();
  readonly gamepad = new GamepadDriver();
  /** Number of players polled (keyboard has 2 maps; extra pads extend the count). */
  players = 2;
  private cur: DriverInput[] = [];
  private prev: DriverInput[] = [];

  attach(target: Window = window): void {
    this.keyboard.attach(target);
    this.gamepad.attach(target);
  }
  detach(): void {
    this.keyboard.detach();
    this.gamepad.detach();
  }

  /** Call once per frame. */
  poll(usbPlayerOne?: DriverInput | null): DriverInput[] {
    this.prev = this.cur;
    const pads = this.gamepad.read();
    if (usbPlayerOne) pads.unshift(usbPlayerOne);
    const n = Math.max(this.players, pads.length);
    const next: DriverInput[] = [];
    for (let p = 0; p < n; p++) next.push(mergeInputs(this.keyboard.read(p), pads[p]));
    this.cur = next;
    return next;
  }

  get(player: number): DriverInput { return this.cur[player] ?? emptyInput(); }
  /** True only on the frame the button went down. */
  pressed(player: number, key: ButtonKey): boolean {
    return !!this.cur[player]?.[key] && !this.prev[player]?.[key];
  }
  released(player: number, key: ButtonKey): boolean {
    return !this.cur[player]?.[key] && !!this.prev[player]?.[key];
  }
}
