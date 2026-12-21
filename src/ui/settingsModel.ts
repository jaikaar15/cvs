// Pure model for the Settings screen and the in-match controls card: binding tables (keyboard per player, gamepad,
// hotkeys), conflict detection, override edits, gamepad-press detection and hex formatting for VEX diagnostics.
// No DOM, so it runs in node tests.
import { PLAYER1_KEYS, PLAYER2_KEYS, keymapWithOverrides, type ButtonKey, type KeyMap } from '../input/keyboard';
import { BTN, GAMEPAD_BUTTON_MAP, type PadLike } from '../input/gamepad';
import {
  DEFAULT_HOTKEYS,
  type AxisAction, type CameraModeSetting, type CvsSettings, type GraphicsPreset, type HotkeyAction, type PadAction, type StickResponse,
} from '../settings';
import { keyLabel } from './controls';

export type KeyAction = AxisAction | ButtonKey;
export type Player = 0 | 1;
type KeyOverrides = CvsSettings['keys']['p1'];

export const GRAPHICS_INFO: Record<GraphicsPreset, { name: string; line: string }> = {
  low: { name: 'Low', line: 'No shadows, simple lighting, reduced resolution. For older laptops.' },
  fast: { name: 'Fast', line: 'No shadows, full resolution. Smooth on most computers.' },
  nice: { name: 'Nice', line: 'Soft shadows and room lighting. The default.' },
  max: { name: 'Max', line: 'Arena reflections, polished highlights, and Metal soft shadows and contact shading.' },
  ultra: { name: 'Ultra', line: 'Sharpest shadows and full pixel density. Needs a strong GPU.' },
};

export const CAMERA_INFO: Record<CameraModeSetting, { name: string; line: string }> = {
  overview: { name: 'Overview', line: 'Whole field from above the corner.' },
  chase: { name: 'Chase', line: 'Follows behind your robot.' },
  driver: { name: 'Driver station', line: 'Where a real driver stands, behind the field wall.' },
  fpv: { name: 'Robot view', line: 'First-person, from the robot itself.' },
  top: { name: 'Tactical', line: 'Straight down over the whole field.' },
};

export const STICK_INFO: Record<StickResponse, { name: string; line: string }> = {
  normal: { name: 'Normal', line: 'Linear: half stick is half speed.' },
  precise: { name: 'Precise', line: 'Gentle near the centre for fine lining-up; full stick is still full speed.' },
};

export const SPEED_CAPS: readonly CvsSettings['speedCap'][] = [1, 0.75, 0.5];

export const KEY_ACTIONS: readonly { action: KeyAction; name: string; hint: string }[] = [
  { action: 'forward', name: 'Drive forward', hint: 'left stick ↑' },
  { action: 'back', name: 'Drive back', hint: 'left stick ↓' },
  { action: 'turnLeft', name: 'Turn left', hint: 'left stick ←' },
  { action: 'turnRight', name: 'Turn right', hint: 'left stick →' },
  { action: 'lUp', name: 'L-Up', hint: 'intake in' },
  { action: 'lDown', name: 'L-Down', hint: 'intake out' },
  { action: 'rUp', name: 'R-Up', hint: 'arm up' },
  { action: 'rDown', name: 'R-Down', hint: 'arm down' },
  { action: 'eUp', name: 'E-Up', hint: '' },
  { action: 'eDown', name: 'E-Down', hint: '' },
  { action: 'fUp', name: 'F-Up', hint: 'RoboHive STM' },
  { action: 'fDown', name: 'F-Down', hint: '' },
  { action: 'matchLoad', name: 'Match load', hint: 'manual loader' },
  { action: 'reset', name: 'Restart', hint: '' },
  { action: 'cameraNext', name: 'Camera', hint: 'next view' },
];

export const HOTKEY_ACTIONS: readonly { action: HotkeyAction; name: string }[] = [
  { action: 'pause', name: 'Pause' },
  { action: 'toggleCard', name: 'Show / hide controls card' },
  { action: 'mute', name: 'Mute' },
  { action: 'camera', name: 'Camera' },
  { action: 'preset1', name: 'Arm preset L1' },
  { action: 'preset2', name: 'Arm preset L2' },
  { action: 'preset3', name: 'Arm preset L3' },
  { action: 'preset4', name: 'Arm preset L4' },
  { action: 'stow', name: 'Arm stow' },
];

export const PAD_ACTIONS: readonly { action: PadAction; name: string; hint: string }[] = [
  ...KEY_ACTIONS.filter((a) => !['forward', 'back', 'turnLeft', 'turnRight'].includes(a.action)) as { action: ButtonKey; name: string; hint: string }[],
  ...HOTKEY_ACTIONS.map((h) => ({ ...h, hint: '' })),
];

const BASE: Record<Player, KeyMap> = { 0: PLAYER1_KEYS, 1: PLAYER2_KEYS };
const AXIS: Record<AxisAction, (m: KeyMap) => string> = {
  forward: (m) => m.leftY[1], back: (m) => m.leftY[0], turnLeft: (m) => m.leftX[0], turnRight: (m) => m.leftX[1],
};

const overridesFor = (keys: CvsSettings['keys'] | undefined, p: Player): KeyOverrides => (p === 0 ? keys?.p1 : keys?.p2) ?? {};

/** The code an action uses in a key map ('' when unbound). */
export function codeIn(map: KeyMap, action: KeyAction): string {
  if (action in AXIS) return AXIS[action as AxisAction](map) ?? '';
  return map.buttons[action as ButtonKey]?.[0] ?? '';
}

export const defaultKeyFor = (p: Player, action: KeyAction): string => codeIn(BASE[p], action);

/** Player p's key map with their saved overrides applied (what the engine should drive with). */
export function effectiveKeymap(p: Player, keys?: CvsSettings['keys']): KeyMap {
  return keymapWithOverrides(BASE[p], overridesFor(keys, p));
}

export interface KeyRow {
  action: KeyAction; name: string; hint: string;
  code: string; label: string;
  isDefault: boolean;
  /** other bindings using the same key (e.g. "P2 Drive back", "Mute hotkey") */
  conflicts: string[];
}

/** Rows for the keyboard remapping table of one player. */
export function keyRows(p: Player, keys?: CvsSettings['keys']): KeyRow[] {
  const maps: Record<Player, KeyMap> = { 0: effectiveKeymap(0, keys), 1: effectiveKeymap(1, keys) };
  const users = new Map<string, string[]>();
  const use = (code: string, who: string) => { if (code) users.set(code, [...(users.get(code) ?? []), who]); };
  for (const pl of [0, 1] as Player[]) {
    for (const a of KEY_ACTIONS) use(codeIn(maps[pl], a.action), `P${pl + 1} ${a.name}`);
    const m = maps[pl];
    use(m.rightY[1], `P${pl + 1} Right stick ↑`); use(m.rightY[0], `P${pl + 1} Right stick ↓`);
    use(m.rightX[0], `P${pl + 1} Right stick ←`); use(m.rightX[1], `P${pl + 1} Right stick →`);
  }
  for (const h of HOTKEY_ACTIONS) use(DEFAULT_HOTKEYS[h.action], `${h.name} hotkey`);
  return KEY_ACTIONS.map((a) => {
    const code = codeIn(maps[p], a.action);
    const me = `P${p + 1} ${a.name}`;
    return {
      ...a, code, label: code ? keyLabel(code) : '–',
      isDefault: code === defaultKeyFor(p, a.action),
      conflicts: code ? (users.get(code) ?? []).filter((w) => w !== me) : [],
    };
  });
}

/** Pure: new `keys` with one action rebound. Binding back to the default removes the override. */
export function withKey(keys: CvsSettings['keys'] | undefined, p: Player, action: KeyAction, code: string): CvsSettings['keys'] {
  const next = { p1: { ...(keys?.p1 ?? {}) }, p2: { ...(keys?.p2 ?? {}) } };
  const o = p === 0 ? next.p1 : next.p2;
  if (code === defaultKeyFor(p, action)) delete o[action];
  else o[action] = code;
  return next;
}

/** Codes that can't be bound: Escape cancels capture; system modifiers are ignored by the keyboard driver. */
export function isBindableCode(code: string): boolean {
  return !!code && code !== 'Escape' && !/^(Meta|Control|Alt|OS)(Left|Right)?$/.test(code) && code !== 'Unidentified';
}

// ---- gamepad ----

export const PAD_BUTTON_NAMES: Record<number, string> = {
  [BTN.A]: 'A', [BTN.B]: 'B', [BTN.X]: 'X', [BTN.Y]: 'Y', [BTN.LB]: 'LB', [BTN.RB]: 'RB', [BTN.LT]: 'LT', [BTN.RT]: 'RT',
  [BTN.BACK]: 'Back', [BTN.START]: 'Start', [BTN.LS]: 'L-stick press', [BTN.RS]: 'R-stick press',
  [BTN.UP]: 'D-pad ↑', [BTN.DOWN]: 'D-pad ↓', [BTN.LEFT]: 'D-pad ←', [BTN.RIGHT]: 'D-pad →', 16: 'Home',
};
export const padButtonLabel = (i: number | null | undefined) => (i == null || i < 0 ? '–' : PAD_BUTTON_NAMES[i] ?? `Button ${i}`);

export function defaultPadButton(action: PadAction): number | null {
  const list = (GAMEPAD_BUTTON_MAP as Record<string, readonly number[]>)[action];
  return list?.length ? list[0] : null;
}

export interface PadRow { action: PadAction; name: string; hint: string; button: number | null; label: string; isDefault: boolean; conflicts: string[] }

export function padRows(padButtons?: CvsSettings['padButtons']): PadRow[] {
  const cur = (a: PadAction) => (padButtons?.[a] ?? defaultPadButton(a));
  const users = new Map<number, string[]>();
  for (const a of PAD_ACTIONS) { const b = cur(a.action); if (b != null) users.set(b, [...(users.get(b) ?? []), a.name]); }
  return PAD_ACTIONS.map((a) => {
    const button = cur(a.action);
    return {
      ...a, button, label: padButtonLabel(button),
      isDefault: padButtons?.[a.action] === undefined || padButtons[a.action] === defaultPadButton(a.action),
      conflicts: button == null ? [] : (users.get(button) ?? []).filter((n) => n !== a.name),
    };
  });
}

export function withPadButton(padButtons: CvsSettings['padButtons'] | undefined, action: PadAction, button: number): CvsSettings['padButtons'] {
  const next = { ...(padButtons ?? {}) };
  if (button === defaultPadButton(action)) delete next[action];
  else next[action] = button;
  return next;
}

/** Indices of pressed buttons, as "pad:button" keys. */
export function pressedButtons(pads: readonly (Pick<PadLike, 'index' | 'buttons'> | null)[]): Set<string> {
  const out = new Set<string>();
  for (const p of pads) {
    if (!p) continue;
    p.buttons.forEach((b, i) => { if (b && (b.pressed || b.value > 0.5)) out.add(`${p.index}:${i}`); });
  }
  return out;
}

/** First button pressed now that wasn't already held when capture began (so a held trigger isn't grabbed). */
export function newPress(pads: readonly (Pick<PadLike, 'index' | 'buttons'> | null)[], heldAtStart: ReadonlySet<string>): number | null {
  for (const k of pressedButtons(pads)) if (!heldAtStart.has(k)) return Number(k.split(':')[1]);
  return null;
}

// ---- VEX diagnostics ----

export function toHex(bytes: Uint8Array, max = 48): string {
  const n = Math.min(bytes.length, max);
  let s = '';
  for (let i = 0; i < n; i++) s += (i ? ' ' : '') + bytes[i].toString(16).padStart(2, '0');
  return bytes.length > max ? `${s} … (+${bytes.length - max})` : s;
}

/** Append a line, keeping the last `keep`. */
export function pushLine(lines: readonly string[], line: string, keep = 20): string[] {
  const next = [...lines, line];
  return next.length > keep ? next.slice(next.length - keep) : next;
}

// ---- in-match controls card ----

export interface CardRow { label: string; keys: string[][] }

/** Robot-specific wording for the controls card (defaults suit Flop). `aux` adds an E-Up / E-Down row. */
export interface RobotControlLabels { intake?: string; arm?: string; aux?: string; stm?: string; presets?: string; fDown?: string }

/** Rows for the in-match controls card, from player 1's effective keys plus the hotkeys. */
export function controlsCardRows(keys?: CvsSettings['keys'], labels: RobotControlLabels = {}, online?: 'host' | 'guest'): CardRow[] {
  const m1 = effectiveKeymap(0, keys), m2 = effectiveKeymap(1, keys);
  const k = (code: string) => (code ? keyLabel(code) : '–');
  const hot = (a: HotkeyAction) => keyLabel(DEFAULT_HOTKEYS[a]);
  const btn = (m: KeyMap, b: ButtonKey) => (m.buttons[b] ?? []).map(keyLabel);
  const rows: CardRow[] = [
    { label: 'Drive', keys: [[k(m1.leftY[1]), k(m1.leftX[0]), k(m1.leftY[0]), k(m1.leftX[1])]] },
    { label: 'Precision drive (hold)', keys: [['Shift']] },
    { label: labels.intake ?? 'Intake in / out', keys: [btn(m1, 'lUp'), btn(m1, 'lDown')] },
    { label: labels.arm ?? 'Arm up / down', keys: [btn(m1, 'rUp'), btn(m1, 'rDown')] },
    ...(labels.aux ? [{ label: labels.aux, keys: [btn(m1, 'eUp'), btn(m1, 'eDown')] }] : []),
    ...(labels.stm ? [{ label: labels.stm, keys: [btn(m1, 'fUp')] }] : []),
    ...(labels.fDown ? [{ label: labels.fDown, keys: [btn(m1, 'fDown')] }] : []),
    { label: labels.presets ?? 'Arm presets L1–L4', keys: [[hot('preset1'), hot('preset2'), hot('preset3'), hot('preset4')]] },
    { label: 'Arm stow', keys: [[hot('stow')]] },
    { label: online ? `Load ${online === 'host' ? 'red' : 'blue'} zone` : 'Load red / blue zone',
      keys: online ? [btn(m1, 'matchLoad')] : [btn(m1, 'matchLoad'), btn(m2, 'matchLoad')] },
    { label: 'Camera', keys: [[hot('camera')], btn(m1, 'cameraNext')] },
    ...(!online ? [{ label: 'Restart', keys: [btn(m1, 'reset')] }] : []),
    ...(online !== 'guest' ? [{ label: 'Pause', keys: [[hot('pause')]] }] : []),
    { label: 'Hide this card', keys: [[hot('toggleCard')]] },
    { label: 'Mute', keys: [[hot('mute')]] },
  ];
  return rows.map((r) => ({ ...r, keys: r.keys.filter((g) => g.length) })).filter((r) => r.keys.length);
}
