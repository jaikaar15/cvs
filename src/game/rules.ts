import { IN } from '../types';

export interface RuleWarning {
  code: string;
  message: string;
}

export const MAX_HELD_BAGS = 1;
export const EXPANSION_MAX_LEN = 24 * IN;
export const EXPANSION_MAX_WID = 11 * IN;
export const START_LIMITS_IN = { length: 20, width: 11, height: 15 };
export const DRIVER_SWAP_WINDOW = { latest: 35, earliest: 25 }; // seconds remaining
export const MAX_DRIVER_TIME = 35;
const EPS = 1e-6;

/** Possession: a robot may control at most 1 bag at a time. */
export function checkPossession(heldBagIds: string[]): RuleWarning[] {
  const n = new Set(heldBagIds).size;
  if (n > MAX_HELD_BAGS) {
    return [{ code: 'possession', message: `Robot possesses ${n} bags (max ${MAX_HELD_BAGS}).` }];
  }
  return [];
}

/**
 * Expansion: the robot's horizontal footprint, rotated into the robot frame by -yaw
 * (points are world-frame XY, in metres), must fit within 24 in (robot x) by 11 in (robot y).
 * Lengths are measured as the bounding box in the robot frame.
 */
export function checkExpansion(
  footprintPoints: [number, number][],
  yawRad: number,
  maxLen = EXPANSION_MAX_LEN,
  maxWid = EXPANSION_MAX_WID,
): RuleWarning[] {
  if (footprintPoints.length === 0) return [];
  const c = Math.cos(-yawRad), s = Math.sin(-yawRad);
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const [x, y] of footprintPoints) {
    const rx = x * c - y * s;
    const ry = x * s + y * c;
    if (rx < minX) minX = rx;
    if (rx > maxX) maxX = rx;
    if (ry < minY) minY = ry;
    if (ry > maxY) maxY = ry;
  }
  const len = maxX - minX, wid = maxY - minY;
  const out: RuleWarning[] = [];
  if (len > maxLen + EPS) {
    out.push({ code: 'expansion-length', message: `Robot is ${(len / IN).toFixed(1)} in long (max ${(maxLen / IN).toFixed(0)} in).` });
  }
  if (wid > maxWid + EPS) {
    out.push({ code: 'expansion-width', message: `Robot is ${(wid / IN).toFixed(1)} in wide (max ${(maxWid / IN).toFixed(0)} in).` });
  }
  return out;
}

/** Starting size check, dimensions in inches: 11 W x 20 L x 15 H. */
export function checkStartSize(lengthIn: number, widthIn: number, heightIn: number): RuleWarning[] {
  const out: RuleWarning[] = [];
  if (lengthIn > START_LIMITS_IN.length + EPS) out.push({ code: 'start-length', message: `Start length ${lengthIn.toFixed(1)} in exceeds ${START_LIMITS_IN.length} in.` });
  if (widthIn > START_LIMITS_IN.width + EPS) out.push({ code: 'start-width', message: `Start width ${widthIn.toFixed(1)} in exceeds ${START_LIMITS_IN.width} in.` });
  if (heightIn > START_LIMITS_IN.height + EPS) out.push({ code: 'start-height', message: `Start height ${heightIn.toFixed(1)} in exceeds ${START_LIMITS_IN.height} in.` });
  return out;
}

/**
 * Driver swap (Teamwork/Driver Skills 60 s): swap allowed only with 35..25 s remaining,
 * no driver more than 35 s. `swapTimeRemaining` (optional) is when the swap happened.
 */
export function checkDriverSwap(
  timeRemaining: number,
  swapped: boolean,
  swapTimeRemaining?: number | null,
): RuleWarning[] {
  const out: RuleWarning[] = [];
  const { latest, earliest } = DRIVER_SWAP_WINDOW;
  if (swapped && swapTimeRemaining != null && (swapTimeRemaining > latest + EPS || swapTimeRemaining < earliest - EPS)) {
    out.push({ code: 'swap-window', message: 'Driver swap must happen between 0:35 and 0:25 remaining.' });
  }
  if (!swapped && timeRemaining < earliest - EPS) {
    out.push({ code: 'swap-missed', message: `First driver exceeded ${MAX_DRIVER_TIME} s without a swap.` });
  }
  return out;
}

/** True if a swap is currently permitted. */
export function canSwapDriver(timeRemaining: number, swapped: boolean): boolean {
  return !swapped && timeRemaining <= DRIVER_SWAP_WINDOW.latest + EPS && timeRemaining >= DRIVER_SWAP_WINDOW.earliest - EPS;
}
