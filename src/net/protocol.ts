import { emptyInput } from '../input/keyboard';
import type { MatchLiveState, MatchResult, MatchSetup } from '../modes/setup';
import type { ArmPreset } from '../modes/assist';
import type { ViewFrame, ViewLayout } from '../render/matchView';
import type { DriverInput } from '../types';

export type ClientPacket =
  | { type: 'input'; input: DriverInput }
  | { type: 'ready' }
  | { type: 'load' }
  | { type: 'preset'; preset: ArmPreset };

export type HostPacket =
  | { type: 'setup'; setup: MatchSetup; layout: ViewLayout }
  | { type: 'state'; live: MatchLiveState; view: ViewFrame }
  | { type: 'result'; result: MatchResult };

export function remoteInput(value: unknown): DriverInput {
  const raw = value && typeof value === 'object' ? value as Record<string, unknown> : {};
  const out = emptyInput();
  for (const key of ['leftX', 'leftY'] as const) {
    const v = raw[key];
    if (typeof v === 'number' && Number.isFinite(v)) out[key] = Math.max(-1, Math.min(1, v));
  }
  for (const key of ['lUp', 'lDown', 'rUp', 'rDown', 'eUp', 'eDown', 'fUp', 'fDown'] as const) out[key] = raw[key] === true;
  return out;
}

export function snapshot(frame: ViewFrame): ViewFrame {
  const pack = (values: ArrayLike<number>) => Array.from(values, value => Math.round(value * 100_000) / 100_000);
  return { xpos: pack(frame.xpos), xquat: pack(frame.xquat), qpos: pack(frame.qpos) };
}
