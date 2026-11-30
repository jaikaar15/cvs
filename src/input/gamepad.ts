import type { DriverInput } from '../types';
import { emptyInput } from './keyboard';

export const DEADZONE = 0.08;

/** Radial-free per-axis deadzone with rescale so output ramps smoothly from 0 at the edge. */
export function deadzone(v: number, dz = DEADZONE): number {
  const a = Math.abs(v);
  if (!Number.isFinite(v) || a <= dz) return 0;
  const s = Math.min(1, (a - dz) / (1 - dz));
  return v < 0 ? -s : s;
}

export interface PadButton { pressed: boolean; value: number }
export interface PadLike {
  index: number; id: string; connected: boolean; mapping?: string;
  axes: readonly number[]; buttons: readonly PadButton[];
}

/** Standard-mapping button indices. */
export const BTN = {
  A: 0, B: 1, X: 2, Y: 3, LB: 4, RB: 5, LT: 6, RT: 7,
  BACK: 8, START: 9, LS: 10, RS: 11, UP: 12, DOWN: 13, LEFT: 14, RIGHT: 15,
} as const;

/** DriverInput button -> standard-mapping button indices that trigger it. */
export const GAMEPAD_BUTTON_MAP = {
  lUp: [BTN.LB], lDown: [BTN.LT], rUp: [BTN.RB], rDown: [BTN.RT],
  eUp: [BTN.X], eDown: [BTN.A], fUp: [BTN.B, BTN.UP], fDown: [BTN.DOWN],
  matchLoad: [BTN.Y], reset: [BTN.START], cameraNext: [BTN.BACK],
} as const;

function held(b: PadButton | undefined): boolean {
  return !!b && (b.pressed || b.value > 0.5);
}

/** Pure: map a standard-layout pad to DriverInput. Y axes inverted so up = +1. */
export function mapGamepad(pad: Pick<PadLike, 'axes' | 'buttons'>, dz = DEADZONE, overrides: Partial<Record<keyof typeof GAMEPAD_BUTTON_MAP, number>> = {}): DriverInput {
  const out = emptyInput();
  const ax = (i: number) => deadzone(pad.axes[i] ?? 0, dz);
  out.leftX = ax(0); out.leftY = -ax(1) || 0;
  out.rightX = ax(2); out.rightY = -ax(3) || 0;
  for (const [k, idxs] of Object.entries(GAMEPAD_BUTTON_MAP) as [keyof typeof GAMEPAD_BUTTON_MAP, readonly number[]][]) {
    const o = overrides[k];
    out[k] = o !== undefined ? held(pad.buttons[o]) : idxs.some((i) => held(pad.buttons[i]));
  }
  return out;
}

export class GamepadDriver {
  private connectedIdx = new Set<number>();
  private target: Window | null = null;
  onChange?: () => void;
  /** button index overrides per action (from Settings > Controls) */
  overrides: Partial<Record<keyof typeof GAMEPAD_BUTTON_MAP, number>> = {};

  private onConnect = (e: Event) => { this.connectedIdx.add((e as GamepadEvent).gamepad.index); this.onChange?.(); };
  private onDisconnect = (e: Event) => { this.connectedIdx.delete((e as GamepadEvent).gamepad.index); this.onChange?.(); };

  attach(target: Window = window): void {
    if (this.target) return;
    this.target = target;
    target.addEventListener('gamepadconnected', this.onConnect);
    target.addEventListener('gamepaddisconnected', this.onDisconnect);
  }
  detach(): void {
    if (!this.target) return;
    this.target.removeEventListener('gamepadconnected', this.onConnect);
    this.target.removeEventListener('gamepaddisconnected', this.onDisconnect);
    this.target = null;
  }

  /** Connected pads ordered by index; array position = player index. */
  pads(): Gamepad[] {
    if (typeof navigator === 'undefined' || !navigator.getGamepads) return [];
    return Array.from(navigator.getGamepads()).filter((g): g is Gamepad => !!g && g.connected);
  }

  /** One DriverInput per connected pad (player order). */
  read(): DriverInput[] {
    return this.pads().map((p) => mapGamepad(p, DEADZONE, this.overrides));
  }
}
