// Remembers the last MatchSetup the player started (or edited) in the menu. Pure parse/serialise + a thin
// storage wrapper; anything stored that no longer fits the contract is repaired from defaultSetup().
import {
  MODE_INFO, defaultSetup,
  type AiDifficulty, type LoaderMode, type MatchSetup, type ModeId,
} from '../modes/setup';
import { readKey, safeStorage, writeKey, type StorageLike } from './storage';
import { practiceDrill } from '../modes/practice';

export const SETUP_KEY = 'cvs.lastSetup.v1';
export const LOADERS: readonly LoaderMode[] = ['realistic', 'instant', 'manual'];
export const DIFFICULTIES: readonly AiDifficulty[] = ['rookie', 'regular', 'world'];
export const MODE_IDS = Object.keys(MODE_INFO) as ModeId[];

export interface RobotChoice { id: string; available: boolean }
export interface MenuRobot extends RobotChoice { name: string }

/** Robots planned for CVS; listed in the picker as "coming soon" until the caller reports them available. */
export const PLANNED_ROBOTS: readonly MenuRobot[] = [
  { id: 'flop', name: 'Flop', available: true },
  { id: 'catapult', name: 'Catapult', available: false },
  { id: 'sixbar', name: 'Six-bar L4', available: false },
  { id: 'xg', name: 'XG Bot', available: false },
  { id: 'robohive', name: 'RoboHive', available: false },
];

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

/** The caller's robots first, then any planned robot it doesn't already list (matched by id or name). */
export function mergeRobots(given: readonly MenuRobot[] | null | undefined): MenuRobot[] {
  const out = (given ?? []).filter((r) => r && typeof r.id === 'string').map((r) => ({ ...r, name: r.name || r.id }));
  for (const p of PLANNED_ROBOTS) {
    const sameName = (r: MenuRobot) => { const a = slug(r.name), b = slug(p.name); return !!a && (a.includes(b) || b.includes(a)); };
    const dup = out.some((r) => r.id === p.id || sameName(r));
    if (!dup) out.push({ ...p, available: out.length === 0 ? p.available : false });
  }
  return out;
}

const isMode = (v: unknown): v is ModeId => typeof v === 'string' && v in MODE_INFO;
const isLoader = (v: unknown): v is LoaderMode => LOADERS.includes(v as LoaderMode);
const isDifficulty = (v: unknown): v is AiDifficulty => DIFFICULTIES.includes(v as AiDifficulty);

/**
 * The setup for `mode`, carrying over the player's choices from `prefs` (usually the setup of the previously
 * selected mode): loader, robot per slot, AI difficulty and Stop Time opt-in where the mode uses them. Slot teams
 * and drivers always come from defaultSetup(mode). With `robots`, an unavailable robot falls back to the first
 * available one.
 */
export function setupForMode(mode: ModeId, prefs?: Partial<MatchSetup> | null, robots?: readonly RobotChoice[]): MatchSetup {
  const base = defaultSetup(mode);
  const p = prefs ?? {};
  const prefRobots = Array.isArray(p.robots) ? p.robots : [];
  const firstAvailable = robots?.find((r) => r.available)?.id;
  const ok = (id: unknown): id is string =>
    typeof id === 'string' && id.length > 0 && (!robots || robots.some((r) => r.id === id && r.available));
  const out: MatchSetup = {
    mode,
    robots: base.robots.map((slot, i) => {
      if (mode === 'teamwork-ai' && slot.driver === 'ai') return slot;
      const want = prefRobots[i]?.robot;
      return { ...slot, robot: ok(want) ? want : ok(slot.robot) ? slot.robot : firstAvailable ?? slot.robot };
    }),
    loader: isLoader(p.loader) ? p.loader : base.loader,
  };
  if (base.aiDifficulty !== undefined) out.aiDifficulty = isDifficulty(p.aiDifficulty) ? p.aiDifficulty : base.aiDifficulty;
  if (base.stopTimeOptIn !== undefined) out.stopTimeOptIn = typeof p.stopTimeOptIn === 'boolean' ? p.stopTimeOptIn : base.stopTimeOptIn;
  const drill = practiceDrill({ ...out, drill: p.drill });
  if (drill) {
    out.drill = drill;
    if (p.drillSide === 'blue' || p.drillSide === 'red') out.drillSide = p.drillSide;
    if (drill === 'l4' && p.floorPickup === true) out.floorPickup = true;
  }
  if (mode === 'practice' && typeof p.practiceTeam === 'string' && p.practiceTeam.trim()) out.practiceTeam = p.practiceTeam.trim().slice(0, 50);
  return out;
}

export function serializeSetup(setup: MatchSetup): string {
  return JSON.stringify({ v: 1, setup });
}

/** Parse a stored setup; null when missing, corrupt or for an unknown mode. The result is always contract-valid. */
export function parseSetup(raw: string | null | undefined, robots?: readonly RobotChoice[]): MatchSetup | null {
  if (!raw) return null;
  let data: unknown;
  try { data = JSON.parse(raw); } catch { return null; }
  if (!data || typeof data !== 'object' || (data as { v?: unknown }).v !== 1) return null;
  const s = (data as { setup?: unknown }).setup as Partial<MatchSetup> | undefined;
  if (!s || typeof s !== 'object' || !isMode(s.mode)) return null;
  return setupForMode(s.mode, s, robots);
}

/** Last setup, adjusted so the mode is playable now (an unavailable mode falls back to the first available one). */
export function loadLastSetup(robots?: readonly RobotChoice[], storage: StorageLike | null = safeStorage()): MatchSetup {
  const stored = parseSetup(readKey(storage, SETUP_KEY), robots);
  const fallbackMode = MODE_IDS.find((m) => MODE_INFO[m].available) ?? 'teamwork-solo';
  if (!stored) return setupForMode(fallbackMode, null, robots);
  if (!MODE_INFO[stored.mode].available) return setupForMode(fallbackMode, stored, robots);
  return stored;
}

export function saveLastSetup(setup: MatchSetup, storage: StorageLike | null = safeStorage()): boolean {
  return writeKey(storage, SETUP_KEY, serializeSetup(setup));
}
