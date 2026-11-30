// Pure: human-readable control bindings for the menu's Controls panel, generated from the real key/gamepad maps
// in src/input so the panel can't drift from what the input layer does.
import type { KeyMap, ButtonKey } from '../input/keyboard';
import { BTN, GAMEPAD_BUTTON_MAP } from '../input/gamepad';

const NAMED: Record<string, string> = {
  ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→',
  Space: 'Space', Enter: 'Enter', Backspace: 'Backspace', Tab: 'Tab', Escape: 'Esc',
  Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/', Backslash: '\\',
  BracketLeft: '[', BracketRight: ']', Minus: '-', Equal: '=', Backquote: '`',
  ShiftLeft: 'L Shift', ShiftRight: 'R Shift',
};

/** KeyboardEvent.code → keycap label ('KeyW' → 'W', 'Numpad8' → 'Num 8', 'ArrowUp' → '↑'). */
export function keyLabel(code: string): string {
  if (NAMED[code]) return NAMED[code];
  let m = /^Key([A-Z])$/.exec(code);
  if (m) return m[1];
  m = /^Digit(\d)$/.exec(code);
  if (m) return m[1];
  m = /^Numpad(\d)$/.exec(code);
  if (m) return `Num ${m[1]}`;
  return code;
}

export interface ControlRow { action: string; hint: string; keys: string[][] }

const BUTTON_ROWS: { pair: [ButtonKey, ButtonKey] | [ButtonKey]; action: string; hint: string }[] = [
  { pair: ['lUp', 'lDown'], action: 'L-Up / L-Down', hint: 'intake in / out' },
  { pair: ['rUp', 'rDown'], action: 'R-Up / R-Down', hint: 'arm up / down' },
  { pair: ['eUp', 'eDown'], action: 'E-Up / E-Down', hint: 'spare' },
  { pair: ['fUp', 'fDown'], action: 'F-Up / F-Down', hint: 'F-Up: RoboHive STM (load zone → L3)' },
  { pair: ['matchLoad'], action: 'Match load', hint: 'manual loader' },
  { pair: ['reset'], action: 'Reset', hint: '' },
  { pair: ['cameraNext'], action: 'Camera', hint: 'next view' },
];

/**
 * Rows for one player's keyboard map. `keys` is a list of key groups: sticks give one group of four
 * (up, left, down, right), button pairs give one group per button.
 */
export function keyboardRows(map: KeyMap, matchLoadHint = 'manual loader'): ControlRow[] {
  const stick = (y: [string, string], x: [string, string]) => [[y[1], x[0], y[0], x[1]].map(keyLabel)];
  const rows: ControlRow[] = [
    { action: 'Left stick', hint: 'drive (arcade)', keys: stick(map.leftY, map.leftX) },
    { action: 'Right stick', hint: '', keys: stick(map.rightY, map.rightX) },
  ];
  for (const r of BUTTON_ROWS) {
    const groups = r.pair.map((b) => (map.buttons[b] ?? []).map(keyLabel));
    if (groups.every((g) => g.length === 0)) continue;
    rows.push({ action: r.action, hint: r.pair[0] === 'matchLoad' ? matchLoadHint : r.hint, keys: groups.filter((g) => g.length) });
  }
  return rows;
}

const BTN_NAME: Record<number, string> = {
  [BTN.A]: 'A', [BTN.B]: 'B', [BTN.X]: 'X', [BTN.Y]: 'Y', [BTN.LB]: 'LB', [BTN.RB]: 'RB', [BTN.LT]: 'LT', [BTN.RT]: 'RT',
  [BTN.BACK]: 'Back', [BTN.START]: 'Start', [BTN.LS]: 'L3', [BTN.RS]: 'R3',
  [BTN.UP]: 'D-pad ↑', [BTN.DOWN]: 'D-pad ↓', [BTN.LEFT]: 'D-pad ←', [BTN.RIGHT]: 'D-pad →',
};

/** Rows for a standard-mapping gamepad (Xbox/PlayStation layout names), with optional per-action overrides. */
export function gamepadRows(padButtons?: Partial<Record<string, number>>): ControlRow[] {
  const pad = (b: ButtonKey) => {
    const o = padButtons?.[b];
    const idx = o !== undefined ? [o] : (GAMEPAD_BUTTON_MAP as Record<string, readonly number[]>)[b] ?? [];
    return idx.map((i) => BTN_NAME[i] ?? `#${i}`);
  };
  const rows: ControlRow[] = [
    { action: 'Left stick', hint: 'drive (arcade)', keys: [['Left stick']] },
    { action: 'Right stick', hint: '', keys: [['Right stick']] },
  ];
  for (const r of BUTTON_ROWS) {
    const groups = r.pair.map(pad).filter((g) => g.length);
    if (groups.length) rows.push({ action: r.action, hint: r.hint, keys: groups });
  }
  return rows;
}
