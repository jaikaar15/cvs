// Pure display helpers shared by the HUD, menu and results screen (no DOM, so they run in node tests).
import { POINTS, type GoalKind, type ScoreBreakdown } from '../types';
import type { RuleWarning } from '../game/rules';
import { MODE_INFO, defaultSetup, type MatchLiveState, type ModeId, type Team } from '../modes/setup';

export const LEVELS: readonly GoalKind[] = ['floor', 'L1', 'L2', 'L3', 'L4'];
export const LEVEL_NAME: Record<GoalKind, string> = { floor: 'Floor', L1: 'L1', L2: 'L2', L3: 'L3', L4: 'L4' };
export const TEAM_NAME: Record<Team, string> = { red: 'Red', blue: 'Blue' };

/** Match clock text: whole seconds rounded up (59.2 s shows 1:00), never negative. */
export function formatClock(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '0:00';
  const c = Math.ceil(seconds - 1e-6);
  return `${Math.floor(c / 60)}:${String(c % 60).padStart(2, '0')}`;
}

/** Elapsed time counting up (Practice): whole seconds rounded down, m:ss (h:mm:ss after an hour). */
export function formatElapsed(seconds: number): string {
  const t = Number.isFinite(seconds) && seconds > 0 ? Math.floor(seconds + 1e-6) : 0;
  const hh = Math.floor(t / 3600), mm = Math.floor((t % 3600) / 60), ss = String(t % 60).padStart(2, '0');
  return hh ? `${hh}:${String(mm).padStart(2, '0')}:${ss}` : `${mm}:${ss}`;
}

export type ClockTone = 'idle' | 'countdown' | 'running' | 'urgent' | 'settling' | 'final' | 'practice';
export interface ClockView { text: string; sub: string; tone: ClockTone }

type ClockState = Pick<MatchLiveState, 'phase' | 'countdown' | 'timeRemaining'> & Partial<Pick<MatchLiveState, 'practice' | 'elapsed' | 'paused'>>;

/**
 * What the big HUD clock shows: 3-2-1, then 1:00 → 0:00, then "Judging…" while settling (SC1).
 * Practice has no clock: "∞ m:ss" counting up from the start.
 */
export function clockView(s: ClockState): ClockView {
  const v = clockViewInner(s);
  return s.paused && (s.phase === 'running' || s.phase === 'countdown') ? { ...v, sub: 'Paused' } : v;
}

function clockViewInner(s: ClockState): ClockView {
  if (s.practice && s.phase !== 'countdown') {
    return { text: `∞ ${formatElapsed(s.elapsed ?? 0)}`, sub: s.phase === 'idle' ? 'Ready' : 'Practice · no clock', tone: 'practice' };
  }
  switch (s.phase) {
    case 'countdown':
      return { text: String(Math.min(3, Math.max(1, Math.ceil(s.countdown - 1e-6)))), sub: 'Get ready', tone: 'countdown' };
    case 'running':
      return { text: formatClock(s.timeRemaining), sub: '', tone: s.timeRemaining <= 10 ? 'urgent' : 'running' };
    case 'settling':
      return { text: 'Judging…', sub: 'Scored once everything is at rest', tone: 'settling' };
    case 'ended':
      return { text: formatClock(s.timeRemaining), sub: 'Final', tone: 'final' };
    default:
      return { text: formatClock(s.timeRemaining > 0 ? s.timeRemaining : 60), sub: 'Ready', tone: 'idle' };
  }
}

export interface LevelRow { kind: GoalKind; name: string; count: number; each: number; points: number }

/** Per-level breakdown: bags scored (points ÷ points-per-bag), points each, subtotal. */
export function levelRows(score: Pick<ScoreBreakdown, 'byKind'>): LevelRow[] {
  return LEVELS.map((kind) => {
    const points = score.byKind?.[kind] ?? 0;
    return { kind, name: LEVEL_NAME[kind], count: Math.round(points / POINTS[kind]), each: POINTS[kind], points };
  });
}

export const isPractice = (mode: ModeId) => mode === 'practice';
export const isSkills = (mode: ModeId) => !MODE_INFO[mode].teamwork;
/** AI difficulty applies to Teamwork modes with an AI-driven teammate (not to coding skills). */
export const modeHasAi = (mode: ModeId) => MODE_INFO[mode].teamwork && defaultSetup(mode).robots.some((r) => r.driver === 'ai');

/**
 * Match loads available per Load Zone: Teamwork 8 + 8; Skills 8 (4 red + 4 blue) through the red zone only (RSC3);
 * Practice unlimited through both zones.
 */
export function loadTotals(mode: ModeId): Record<Team, number> {
  if (isPractice(mode)) return { red: Infinity, blue: Infinity };
  return MODE_INFO[mode].teamwork ? { red: 8, blue: 8 } : { red: 8, blue: 0 };
}

// ---- rule references for warnings ----

const LEGACY_RULES: Record<string, string> = {
  possession: 'SG6', plowing: 'SG6',
  'expansion-length': 'SG2', 'expansion-width': 'SG2', expansion: 'SG2',
  'out-of-field': 'SG4',
  'late-score': 'GG12',
  'swap-window': 'GG11', 'swap-missed': 'GG11',
  'stop-time': 'RSC8',
};

export const RULE_TITLE: Record<string, string> = {
  SG2: 'Expansion limit', SG4: 'Bag left the field', SG6: 'Possession / plowing', SG7: 'Match loads',
  GG11: 'Driver swap', GG12: 'Scoring after 0:00', RSC8: 'Stop Time',
};

/** Rule number for a RuleWarning code: codes may be the rule itself ('SG6', 'SG4:bag3') or a descriptive id. */
export function ruleForCode(code: string): string | null {
  const m = /^([A-Z]{1,4}\d{1,2})(?![a-z])/.exec(code);
  if (m) return m[1];
  if (LEGACY_RULES[code]) return LEGACY_RULES[code];
  const head = code.split(':')[0];
  return LEGACY_RULES[head] ?? null;
}

/** Drop a trailing "(SG6)" / "[SG6]" from a message when the rule is already shown as a badge. */
export function cleanMessage(message: string, rule: string | null): string {
  if (!rule) return message;
  return message.replace(new RegExp(`\\s*[([]${rule}[)\\]]\\s*$`), '').trim();
}

export interface WarningGroup { code: string; rule: string | null; title: string; message: string; count: number }

/** Group warnings by code (first message wins, count = occurrences), preserving first-seen order. */
export function groupWarnings(warnings: readonly RuleWarning[]): WarningGroup[] {
  const map = new Map<string, WarningGroup>();
  for (const w of warnings) {
    const g = map.get(w.code);
    if (g) { g.count++; continue; }
    const rule = ruleForCode(w.code);
    map.set(w.code, { code: w.code, rule, title: (rule && RULE_TITLE[rule]) || 'Rule warning', message: cleanMessage(w.message, rule), count: 1 });
  }
  return [...map.values()];
}

/**
 * Decides which live warnings become toasts: a code toasts when it becomes active, unless the same code toasted
 * within `cooldownMs` (so a flickering warning doesn't spam). Codes that stay active don't re-toast.
 */
export class WarningDeduper {
  private active = new Set<string>();
  private lastShown = new Map<string, number>();
  constructor(readonly cooldownMs = 5000) {}

  next(warnings: readonly RuleWarning[], now: number): RuleWarning[] {
    const out: RuleWarning[] = [];
    const cur = new Set<string>();
    for (const w of warnings) {
      if (cur.has(w.code)) continue;
      cur.add(w.code);
      if (this.active.has(w.code)) continue;
      const t = this.lastShown.get(w.code);
      if (t === undefined || now - t >= this.cooldownMs) {
        out.push(w);
        this.lastShown.set(w.code, now);
      }
    }
    this.active = cur;
    return out;
  }

  reset(): void { this.active.clear(); this.lastShown.clear(); }
}
