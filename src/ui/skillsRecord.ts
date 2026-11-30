// Local Skills record (VIQRC Level Up Game Manual v2.1).
//  T15: each team gets 3 Driving Skills + 3 Autonomous Coding Skills attempts per event. A "session" here is one
//       event: the first 3 attempts of each type count; extra runs are kept as practice. resetSession() starts a
//       new event.
//  T17: Skills ranking — (1) best Auto + best Driving, then (2) best Auto, (3) 2nd-best Auto, (4) 2nd-best Driving,
//       (5) sum of the Stop Times of the matches used in (1), (6) Stop Time of the best Auto. Higher is better at
//       every step (a higher Stop Time means more time left on the clock, RSC8).
// Pure functions over a SkillsStore + a thin localStorage wrapper (falls back to memory when storage is blocked).
import type { MatchResult, ModeId } from '../modes/setup';
import { readKey, safeStorage, writeKey, type StorageLike } from './storage';

export type SkillsKind = 'driving' | 'auto';
export const SKILLS_KINDS: readonly SkillsKind[] = ['driving', 'auto'];
export const ATTEMPTS_PER_KIND = 3; // T15
export const SKILLS_KEY = 'cvs.skillsRecord.v1';
const MAX_HISTORY = 300;

/** The minimum a ranking needs; `counted: false` marks a practice run that doesn't rank. */
export interface SkillsRun { kind: SkillsKind; score: number; stopTime: number; counted?: boolean }

export interface SkillsAttempt extends SkillsRun {
  counted: boolean;
  /** attempt number for its kind within the session (1–3 when counted; 4+ for practice runs) */
  n: number;
  /** MatchResult.endedAt */
  at: number;
  robot: string;
  session: number;
}

export interface SkillsStore { v: 1; session: number; attempts: SkillsAttempt[] }

export function skillsKind(mode: ModeId): SkillsKind | null {
  return mode === 'driving-skills' ? 'driving' : mode === 'auto-skills' ? 'auto' : null;
}

export function emptyStore(now = Date.now()): SkillsStore {
  return { v: 1, session: now, attempts: [] };
}

/** Counted runs of one kind, best first: score, then higher Stop Time, then the earlier run. */
export function bestRuns<T extends SkillsRun>(runs: readonly T[], kind: SkillsKind): T[] {
  return runs
    .filter((r) => r.kind === kind && r.counted !== false)
    .map((r, i) => ({ r, i }))
    .sort((a, b) => b.r.score - a.r.score || b.r.stopTime - a.r.stopTime || a.i - b.i)
    .map((x) => x.r);
}

export interface SkillsRankKey {
  combined: number;        // (1) best Auto + best Driving
  bestAuto: number;        // (2)
  secondAuto: number;      // (3)
  secondDriving: number;   // (4)
  stopTimeSum: number;     // (5) Stop Times of the two matches in (1)
  bestAutoStopTime: number; // (6)
}

export const T17_ORDER: readonly (keyof SkillsRankKey)[] = [
  'combined', 'bestAuto', 'secondAuto', 'secondDriving', 'stopTimeSum', 'bestAutoStopTime',
];

export function rankKey(runs: readonly SkillsRun[]): SkillsRankKey {
  const d = bestRuns(runs, 'driving'), a = bestRuns(runs, 'auto');
  const sc = (r?: SkillsRun) => r?.score ?? 0, st = (r?: SkillsRun) => r?.stopTime ?? 0;
  return {
    combined: sc(a[0]) + sc(d[0]),
    bestAuto: sc(a[0]),
    secondAuto: sc(a[1]),
    secondDriving: sc(d[1]),
    stopTimeSum: st(a[0]) + st(d[0]),
    bestAutoStopTime: st(a[0]),
  };
}

/**
 * Sort comparator for Skills rankings (T17): negative when `a` ranks above `b`, 0 when tied on every step.
 * Accepts a team's runs or a precomputed rank key, so `teams.sort((x, y) => compareSkills(x.runs, y.runs))`
 * puts the best team first.
 */
export function compareSkills(a: readonly SkillsRun[] | SkillsRankKey, b: readonly SkillsRun[] | SkillsRankKey): number {
  const ka = Array.isArray(a) ? rankKey(a) : (a as SkillsRankKey);
  const kb = Array.isArray(b) ? rankKey(b) : (b as SkillsRankKey);
  for (const k of T17_ORDER) if (ka[k] !== kb[k]) return kb[k] - ka[k];
  return 0;
}

export interface AddResult { store: SkillsStore; attempt: SkillsAttempt | null; duplicate: boolean }

/** Pure: append a Skills result to the store. Non-Skills results are ignored; the same result twice is a no-op. */
export function recordAttempt(store: SkillsStore, result: MatchResult): AddResult {
  const kind = skillsKind(result.setup.mode);
  if (!kind) return { store, attempt: null, duplicate: false };
  const score = Math.max(0, Math.round(result.score?.total ?? 0));
  const dup = store.attempts.find((a) => a.at === result.endedAt && a.kind === kind && a.score === score);
  if (dup) return { store, attempt: dup, duplicate: true };
  const inSession = store.attempts.filter((a) => a.session === store.session && a.kind === kind);
  const used = inSession.filter((a) => a.counted).length;
  const attempt: SkillsAttempt = {
    kind, score,
    stopTime: result.setup.stopTimeOptIn ? Math.max(0, Math.floor(result.stopTime || 0)) : 0,
    counted: used < ATTEMPTS_PER_KIND,
    n: inSession.length + 1,
    at: result.endedAt,
    robot: result.setup.robots[0]?.robot ?? '',
    session: store.session,
  };
  const attempts = [...store.attempts, attempt];
  // keep the history bounded, never dropping the current session
  while (attempts.length > MAX_HISTORY && attempts[0].session !== store.session) attempts.shift();
  return { store: { ...store, attempts }, attempt, duplicate: false };
}

/** Pure: start a new event (a fresh 3 + 3 attempts); history is kept. */
export function newSession(store: SkillsStore, now = Date.now()): SkillsStore {
  return { ...store, session: Math.max(now, store.session + 1) };
}

export interface SkillsSummary {
  session: number;
  bestDriving: SkillsAttempt | null;
  bestAuto: SkillsAttempt | null;
  /** T17 (1): best Auto + best Driving this session */
  combined: number;
  used: Record<SkillsKind, number>;
  attemptsLeft: Record<SkillsKind, number>;
  /** this session's runs, oldest first (practice runs included, flagged counted: false) */
  attempts: SkillsAttempt[];
  key: SkillsRankKey;
  /** best counted score of each kind across every session */
  allTimeBest: Record<SkillsKind, number>;
}

export function summarize(store: SkillsStore): SkillsSummary {
  const attempts = store.attempts.filter((a) => a.session === store.session);
  const used = { driving: 0, auto: 0 } as Record<SkillsKind, number>;
  for (const a of attempts) if (a.counted) used[a.kind]++;
  const allTimeBest = { driving: 0, auto: 0 } as Record<SkillsKind, number>;
  for (const a of store.attempts) if (a.counted && a.score > allTimeBest[a.kind]) allTimeBest[a.kind] = a.score;
  const key = rankKey(attempts);
  return {
    session: store.session,
    bestDriving: bestRuns(attempts, 'driving')[0] ?? null,
    bestAuto: bestRuns(attempts, 'auto')[0] ?? null,
    combined: key.combined,
    used,
    attemptsLeft: {
      driving: Math.max(0, ATTEMPTS_PER_KIND - used.driving),
      auto: Math.max(0, ATTEMPTS_PER_KIND - used.auto),
    },
    attempts,
    key,
    allTimeBest,
  };
}

/** Parse a stored record; anything malformed is dropped (a corrupt store becomes an empty one). */
export function parseStore(raw: string | null | undefined, now = Date.now()): SkillsStore {
  if (!raw) return emptyStore(now);
  try {
    const d = JSON.parse(raw) as Partial<SkillsStore>;
    if (!d || d.v !== 1 || !Number.isFinite(d.session) || !Array.isArray(d.attempts)) return emptyStore(now);
    const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
    const attempts: SkillsAttempt[] = d.attempts
      .filter((a): a is SkillsAttempt => !!a && (a.kind === 'driving' || a.kind === 'auto'))
      .map((a) => ({
        kind: a.kind, score: num(a.score), stopTime: num(a.stopTime), counted: a.counted !== false,
        n: num(a.n) || 1, at: num(a.at), robot: typeof a.robot === 'string' ? a.robot : '', session: num(a.session),
      }));
    return { v: 1, session: d.session as number, attempts };
  } catch {
    return emptyStore(now);
  }
}

export interface SkillsRecord {
  addAttempt(result: MatchResult): AddResult;
  summary(): SkillsSummary;
  resetSession(): SkillsSummary;
  /** forget everything */
  clear(): void;
  store(): SkillsStore;
}

/** Storage-backed record. When writes fail (blocked storage) it keeps working in memory for the page's lifetime. */
export function createSkillsRecord(storage: StorageLike | null = safeStorage()): SkillsRecord {
  let mem: SkillsStore | null = null;
  let storageOk = !!storage;
  const read = (): SkillsStore => {
    if (storageOk) {
      const raw = readKey(storage, SKILLS_KEY);
      if (raw != null) return (mem = parseStore(raw));
    }
    return mem ?? (mem = emptyStore());
  };
  const write = (s: SkillsStore) => {
    mem = s;
    if (storageOk) storageOk = writeKey(storage, SKILLS_KEY, JSON.stringify(s));
  };
  return {
    addAttempt(result) {
      const r = recordAttempt(read(), result);
      if (r.attempt && !r.duplicate) write(r.store);
      return r;
    },
    summary: () => summarize(read()),
    resetSession() {
      const s = newSession(read());
      write(s);
      return summarize(s);
    },
    clear() { write(emptyStore()); },
    store: read,
  };
}

let shared: SkillsRecord | null = null;
const record = () => (shared ??= createSkillsRecord());

/** Record a finished Skills match (ignores Teamwork results and repeats of the same result). */
export const addAttempt = (result: MatchResult): AddResult => record().addAttempt(result);
export const summary = (): SkillsSummary => record().summary();
export const resetSession = (): SkillsSummary => record().resetSession();
