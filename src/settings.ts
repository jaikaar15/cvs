// Player settings shared by the engine (main.ts, input shaping, cameras, renderer) and the Settings UI (src/ui).
// Persisted in localStorage under 'cvs.settings.v1' (all access wrapped; works without storage).
import type { ButtonKey } from './input/keyboard';

export type GraphicsPreset = 'low' | 'fast' | 'nice' | 'ultra' | 'max';
export type StickResponse = 'normal' | 'precise';
export type CameraModeSetting = 'overview' | 'chase' | 'driver' | 'fpv' | 'top';

export interface CvsSettings {
  // General
  sound: boolean;
  masterVolume: number;
  robotVolume: number;
  fieldVolume: number;
  endgameCue: boolean;          // sound at 15 s left
  resumeCountdown: boolean;     // 3-2-1 after un-pausing
  showControlsCard: boolean;    // in-match controls card (H toggles)
  showStats: boolean;           // stats panel (held / FPS / loads / input)
  camera: CameraModeSetting;    // starting camera (V / Tab cycles in-match)
  cameraAngle: number;          // degrees above horizontal for chase/FPV-ish views, 15..75
  graphics: GraphicsPreset;
  // Driving feel
  stickResponse: StickResponse; // precise = gentle near centre (cubic blend), full at full stick
  speedCap: 1 | 0.75 | 0.5;     // top speed for every control
  mouseTurn: boolean;           // horizontal mouse movement turns the robot (pointer lock while driving)
  mouseSensitivity: number;     // 0.2..3
  // Rebinding: KeyboardEvent.code per action for player 1 / 2 (missing = default map)
  keys: { p1: Partial<Record<ButtonKey | AxisAction, string>>; p2: Partial<Record<ButtonKey | AxisAction, string>> };
  // Gamepad button index per action (standard mapping), missing = default
  padButtons: Partial<Record<PadAction, number>>;
}

/** Stick directions that can be rebound as keys. */
export type AxisAction = 'forward' | 'back' | 'turnLeft' | 'turnRight';
/** Extra in-match actions (keyboard defaults: Esc pause, H card, M mute, V camera, 1-4 arm presets, 0 stow). */
export type HotkeyAction = 'pause' | 'toggleCard' | 'mute' | 'camera' | 'preset1' | 'preset2' | 'preset3' | 'preset4' | 'stow';
export type PadAction = ButtonKey | HotkeyAction;

export const DEFAULT_HOTKEYS: Record<HotkeyAction, string> = {
  pause: 'Escape', toggleCard: 'KeyH', mute: 'KeyM', camera: 'KeyV',
  preset1: 'Digit1', preset2: 'Digit2', preset3: 'Digit3', preset4: 'Digit4', stow: 'Digit0',
};

export const DEFAULT_SETTINGS: CvsSettings = {
  sound: true, masterVolume: 75, robotVolume: 65, fieldVolume: 80, endgameCue: true, resumeCountdown: true, showControlsCard: false, showStats: true,
  camera: 'overview', cameraAngle: 35, graphics: 'nice',
  stickResponse: 'normal', speedCap: 1, mouseTurn: false, mouseSensitivity: 1,
  keys: { p1: {}, p2: {} }, padButtons: {},
};

const KEY = 'cvs.settings.v1';
let current: CvsSettings = load();
const listeners = new Set<(s: CvsSettings) => void>();

function normalizeVolumes(settings: CvsSettings) {
  for (const key of ['masterVolume', 'robotVolume', 'fieldVolume'] as const) {
    const value = settings[key];
    settings[key] = Number.isFinite(value) ? Math.max(0, Math.min(100, value)) : DEFAULT_SETTINGS[key];
  }
  return settings;
}

function load(): CvsSettings {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(KEY) : null;
    if (raw) {
      const saved = JSON.parse(raw);
      return normalizeVolumes({ ...DEFAULT_SETTINGS, ...saved, keys: { ...DEFAULT_SETTINGS.keys, ...saved.keys } });
    }
  } catch { /* storage blocked or corrupt */ }
  return structuredClone(DEFAULT_SETTINGS);
}

export function getSettings(): Readonly<CvsSettings> { return current; }

export function updateSettings(patch: Partial<CvsSettings>) {
  current = normalizeVolumes({ ...current, ...patch });
  try { localStorage.setItem(KEY, JSON.stringify(current)); } catch { /* ignore */ }
  for (const fn of listeners) fn(current);
}

export function resetSettings() { updateSettings(structuredClone(DEFAULT_SETTINGS)); }

export function onSettings(fn: (s: CvsSettings) => void): () => void { listeners.add(fn); return () => listeners.delete(fn); }

/** Stick shaping used by the engine: precise = 30 % linear + 70 % cubic; then the top-speed cap. */
export function shapeAxis(v: number, s: Pick<CvsSettings, 'stickResponse' | 'speedCap'> = current): number {
  const c = Math.max(-1, Math.min(1, v));
  const shaped = s.stickResponse === 'precise' ? 0.3 * c + 0.7 * c * c * c : c;
  return shaped * s.speedCap;
}
