import type { DriverInput } from '../types';

export type ButtonKey = Exclude<keyof DriverInput, 'leftX' | 'leftY' | 'rightX' | 'rightY'>;

export function emptyInput(): DriverInput {
  return {
    leftX: 0, leftY: 0, rightX: 0, rightY: 0,
    lUp: false, lDown: false, rUp: false, rDown: false,
    eUp: false, eDown: false, fUp: false, fDown: false,
    matchLoad: false, reset: false, cameraNext: false,
  };
}

/** Key codes (KeyboardEvent.code) for one player. Axis entries are [negative, positive]. */
export interface KeyMap {
  leftX: [string, string]; leftY: [string, string];
  rightX: [string, string]; rightY: [string, string];
  buttons: Partial<Record<ButtonKey, string[]>>;
}

export const PLAYER1_KEYS: KeyMap = {
  leftX: ['KeyA', 'KeyD'], leftY: ['KeyS', 'KeyW'],
  rightX: ['ArrowLeft', 'ArrowRight'], rightY: ['ArrowDown', 'ArrowUp'],
  buttons: {
    lUp: ['KeyQ'], lDown: ['KeyE'], rUp: ['KeyR'], rDown: ['KeyF'],
    eUp: ['KeyZ'], eDown: ['KeyX'], fUp: ['KeyC'], fDown: ['KeyB'], // V is the camera hotkey
    matchLoad: ['Space'], reset: ['Backspace'], cameraNext: ['Tab'],
  },
};

export const PLAYER2_KEYS: KeyMap = {
  leftX: ['KeyJ', 'KeyL'], leftY: ['KeyK', 'KeyI'],
  rightX: ['Numpad4', 'Numpad6'], rightY: ['Numpad5', 'Numpad8'],
  buttons: {
    lUp: ['KeyU'], lDown: ['KeyO'], rUp: ['KeyP'], rDown: ['Semicolon'],
    eUp: ['BracketLeft'], eDown: ['BracketRight'], fUp: ['Comma'], fDown: ['Period'],
    matchLoad: ['Enter'], reset: [], cameraNext: [],
  },
};

export const DEFAULT_KEYMAPS: KeyMap[] = [PLAYER1_KEYS, PLAYER2_KEYS];

const BUTTON_KEYS: ButtonKey[] = [
  'lUp', 'lDown', 'rUp', 'rDown', 'eUp', 'eDown', 'fUp', 'fDown', 'matchLoad', 'reset', 'cameraNext',
];
const PRECISION_KEYS = ['ShiftLeft', 'ShiftRight'];
/** Slow keyboard driving for lining up an intake; analog controllers retain their full stick range. */
export const KEYBOARD_PRECISION = 0.22;

/** Pure: turn a set of held key codes into a DriverInput. */
export function mapKeys(down: ReadonlySet<string>, map: KeyMap): DriverInput {
  const axis = (p: [string, string]) => (down.has(p[1]) ? 1 : 0) - (down.has(p[0]) ? 1 : 0);
  const out = emptyInput();
  out.leftX = axis(map.leftX); out.leftY = axis(map.leftY);
  out.rightX = axis(map.rightX); out.rightY = axis(map.rightY);
  for (const k of BUTTON_KEYS) out[k] = (map.buttons[k] ?? []).some((c) => down.has(c));
  const assigned = [...map.leftX, ...map.leftY, ...map.rightX, ...map.rightY, ...Object.values(map.buttons).flat()];
  // Respect an existing custom Shift binding. The other Shift key can still provide precision drive.
  if (PRECISION_KEYS.some(code => down.has(code) && !assigned.includes(code))) {
    out.leftX *= KEYBOARD_PRECISION;
    out.leftY *= KEYBOARD_PRECISION;
  }
  return out;
}

export function allMappedCodes(maps: KeyMap[]): Set<string> {
  const s = new Set<string>(PRECISION_KEYS);
  for (const m of maps) {
    for (const p of [m.leftX, m.leftY, m.rightX, m.rightY]) { s.add(p[0]); s.add(p[1]); }
    for (const list of Object.values(m.buttons)) list?.forEach((c) => s.add(c));
  }
  return s;
}

function isTextTarget(t: EventTarget | null): boolean {
  const el = t as HTMLElement | null;
  if (!el || !el.tagName) return false;
  const tag = el.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable === true;
}

export class KeyboardDriver {
  private down = new Set<string>();
  private taps = new Set<string>();
  private codes: Set<string>;
  private target: Window | null = null;

  constructor(public maps: KeyMap[] = DEFAULT_KEYMAPS) {
    this.codes = allMappedCodes(maps);
  }

  private onKeyDown = (e: KeyboardEvent) => {
    if (isTextTarget(e.target) || e.metaKey || e.ctrlKey || e.altKey) return;
    if (!this.codes.has(e.code)) return;
    if (!e.repeat && !this.down.has(e.code)) this.taps.add(e.code);
    this.down.add(e.code);
    e.preventDefault();
  };
  private onKeyUp = (e: KeyboardEvent) => {
    this.down.delete(e.code);
  };
  private onBlur = () => this.clear();

  attach(target: Window = window): void {
    if (this.target) return;
    this.target = target;
    target.addEventListener('keydown', this.onKeyDown);
    target.addEventListener('keyup', this.onKeyUp);
    target.addEventListener('blur', this.onBlur);
  }

  detach(): void {
    if (!this.target) return;
    this.target.removeEventListener('keydown', this.onKeyDown);
    this.target.removeEventListener('keyup', this.onKeyUp);
    this.target.removeEventListener('blur', this.onBlur);
    this.target = null;
    this.clear();
  }

  /** Swap in new key maps (e.g. after rebinding in Settings). */
  setMaps(maps: KeyMap[]): void {
    this.maps = maps;
    this.codes = allMappedCodes(maps);
    this.clear();
  }

  clear() {
    this.down.clear();
    this.taps.clear();
  }

  /** Retain a short mechanism tap through the next poll of both players.
   * Steering axes always reflect the current state, never a delayed pulse. */
  finishPoll() { this.taps.clear(); }

  read(player: number): DriverInput {
    const m = this.maps[player];
    if (!m) return emptyInput();
    const input = mapKeys(this.down, m);
    if (this.taps.size) {
      for (const k of BUTTON_KEYS) {
        if (m.buttons[k]?.some(code => this.taps.has(code))) input[k] = true;
      }
    }
    return input;
  }
}

/** Apply per-action key overrides (from settings) to a base map. Axis actions: forward/back = leftY, turnLeft/turnRight = leftX. */
export function keymapWithOverrides(base: KeyMap, o: Partial<Record<ButtonKey | 'forward' | 'back' | 'turnLeft' | 'turnRight', string>>): KeyMap {
  const m: KeyMap = { leftX: [...base.leftX], leftY: [...base.leftY], rightX: [...base.rightX], rightY: [...base.rightY], buttons: { ...base.buttons } };
  if (o.forward) m.leftY[1] = o.forward;
  if (o.back) m.leftY[0] = o.back;
  if (o.turnLeft) m.leftX[0] = o.turnLeft;
  if (o.turnRight) m.leftX[1] = o.turnRight;
  for (const k of BUTTON_KEYS) if (o[k]) m.buttons[k] = [o[k]!];
  return m;
}
