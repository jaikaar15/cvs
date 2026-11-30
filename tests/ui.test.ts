import { describe, it, expect } from 'vitest';
import { defaultSetup, type MatchResult, type MatchSetup, type ModeId } from '../src/modes/setup';
import {
  ATTEMPTS_PER_KIND, compareSkills, createSkillsRecord, emptyStore, newSession, parseStore, rankKey, recordAttempt,
  summarize, type SkillsRun,
} from '../src/ui/skillsRecord';
import { memoryStorage, type StorageLike } from '../src/ui/storage';
import { SETUP_KEY, loadLastSetup, mergeRobots, parseSetup, saveLastSetup, serializeSetup, setupForMode } from '../src/ui/setupStore';
import { WarningDeduper, clockView, cleanMessage, formatClock, groupWarnings, levelRows, loadTotals, modeHasAi, ruleForCode } from '../src/ui/format';
import { keyLabel, keyboardRows, gamepadRows } from '../src/ui/controls';
import { PLAYER1_KEYS, PLAYER2_KEYS } from '../src/input/keyboard';

const empty = { floor: 0, L1: 0, L2: 0, L3: 0, L4: 0 };
let clock = 1_000;
function result(mode: ModeId, total: number, stopTime = 0, optIn = stopTime > 0): MatchResult {
  const setup = { ...defaultSetup(mode), stopTimeOptIn: optIn };
  return { setup, score: { total, byKind: { ...empty, floor: total }, perBag: {} }, warnings: [], stopTime, loadsUsed: { red: 0, blue: 0 }, endedAt: clock++ };
}
const run = (kind: 'driving' | 'auto', score: number, stopTime = 0): SkillsRun => ({ kind, score, stopTime });

describe('clock formatting', () => {
  it('rounds up to whole seconds and never goes negative', () => {
    expect(formatClock(60)).toBe('1:00');
    expect(formatClock(59.2)).toBe('1:00');
    expect(formatClock(59)).toBe('0:59');
    expect(formatClock(9.01)).toBe('0:10');
    expect(formatClock(0.3)).toBe('0:01');
    expect(formatClock(0)).toBe('0:00');
    expect(formatClock(-3)).toBe('0:00');
    expect(formatClock(NaN)).toBe('0:00');
    expect(formatClock(60.0000001)).toBe('1:00');
  });
  it('shows 3-2-1, then the match clock, then Judging… while settling', () => {
    expect(clockView({ phase: 'countdown', countdown: 3, timeRemaining: 60 }).text).toBe('3');
    expect(clockView({ phase: 'countdown', countdown: 2.4, timeRemaining: 60 }).text).toBe('3');
    expect(clockView({ phase: 'countdown', countdown: 0.2, timeRemaining: 60 }).text).toBe('1');
    expect(clockView({ phase: 'countdown', countdown: 0, timeRemaining: 60 }).text).toBe('1');
    expect(clockView({ phase: 'running', countdown: 0, timeRemaining: 42.5 })).toMatchObject({ text: '0:43', tone: 'running' });
    expect(clockView({ phase: 'running', countdown: 0, timeRemaining: 8 }).tone).toBe('urgent');
    expect(clockView({ phase: 'settling', countdown: 0, timeRemaining: 0 }).text).toBe('Judging…');
    expect(clockView({ phase: 'ended', countdown: 0, timeRemaining: 0 }).text).toBe('0:00');
    expect(clockView({ phase: 'idle', countdown: 3, timeRemaining: 60 }).text).toBe('1:00');
  });
});

describe('score + warnings display', () => {
  it('turns points per level into bag counts', () => {
    const rows = levelRows({ byKind: { floor: 3, L1: 6, L2: 0, L3: 12, L4: 32 } });
    expect(rows.map((r) => [r.kind, r.count, r.each, r.points])).toEqual([
      ['floor', 3, 1, 3], ['L1', 2, 3, 6], ['L2', 0, 6, 0], ['L3', 1, 12, 12], ['L4', 2, 16, 32],
    ]);
  });
  it('maps warning codes to rule numbers', () => {
    expect(ruleForCode('SG6')).toBe('SG6');
    expect(ruleForCode('SG4:bag-3')).toBe('SG4');
    expect(ruleForCode('GG12')).toBe('GG12');
    expect(ruleForCode('possession')).toBe('SG6');
    expect(ruleForCode('expansion-width')).toBe('SG2');
    expect(ruleForCode('swap-window')).toBe('GG11');
    expect(ruleForCode('something-else')).toBeNull();
    expect(cleanMessage('Red robot is controlling 2 bags — max 1 (SG6)', 'SG6')).toBe('Red robot is controlling 2 bags — max 1');
  });
  it('groups results warnings by code', () => {
    const g = groupWarnings([{ code: 'SG4', message: 'a (SG4)' }, { code: 'SG6', message: 'b' }, { code: 'SG4', message: 'c (SG4)' }]);
    expect(g.map((w) => [w.code, w.rule, w.count, w.message])).toEqual([['SG4', 'SG4', 2, 'a'], ['SG6', 'SG6', 1, 'b']]);
  });
  it('toasts a warning once when it becomes active, with a cooldown', () => {
    const d = new WarningDeduper(5000);
    const w = { code: 'SG6', message: 'x' };
    expect(d.next([w, w], 0)).toHaveLength(1);
    expect(d.next([w], 100)).toHaveLength(0);          // still active
    expect(d.next([], 200)).toHaveLength(0);
    expect(d.next([w], 1000)).toHaveLength(0);         // flicker inside the cooldown
    expect(d.next([], 2000)).toHaveLength(0);
    expect(d.next([w], 6000)).toHaveLength(1);         // re-raised after the cooldown
    d.reset();
    expect(d.next([w], 6001)).toHaveLength(1);
  });
  it('knows load totals and AI modes', () => {
    expect(loadTotals('teamwork-solo')).toEqual({ red: 8, blue: 8 });
    expect(loadTotals('driving-skills')).toEqual({ red: 8, blue: 0 });
    expect(modeHasAi('teamwork-ai')).toBe(true);
    expect(modeHasAi('teamwork-solo')).toBe(false);
    expect(modeHasAi('auto-skills')).toBe(false);
  });
});

describe('controls panel', () => {
  it('labels key codes', () => {
    expect(keyLabel('KeyW')).toBe('W');
    expect(keyLabel('ArrowUp')).toBe('↑');
    expect(keyLabel('Numpad8')).toBe('Num 8');
    expect(keyLabel('Semicolon')).toBe(';');
    expect(keyLabel('Space')).toBe('Space');
  });
  it('builds rows from the real key maps', () => {
    const p1 = keyboardRows(PLAYER1_KEYS);
    expect(p1[0]).toMatchObject({ action: 'Left stick', keys: [['W', 'A', 'S', 'D']] });
    expect(p1.find((r) => r.action === 'Match load')!.keys).toEqual([['Space']]);
    const p2 = keyboardRows(PLAYER2_KEYS);
    expect(p2[0].keys).toEqual([['I', 'J', 'K', 'L']]);
    expect(p2.find((r) => r.action === 'Match load')!.keys).toEqual([['Enter']]);
    expect(p2.some((r) => r.action === 'Reset')).toBe(false); // player 2 has no reset key
    expect(gamepadRows().find((r) => r.action === 'Match load')!.keys).toEqual([['Y']]);
  });
});

describe('setup persistence', () => {
  const robots = [{ id: 'flop', name: 'Flop', available: true }, { id: 'catapult', name: 'Catapult', available: false }];

  it('round-trips a setup', () => {
    const s: MatchSetup = { ...defaultSetup('driving-skills'), loader: 'manual', stopTimeOptIn: true };
    expect(parseSetup(serializeSetup(s))).toEqual(s);
  });
  it('rejects corrupt or unknown data', () => {
    expect(parseSetup(null)).toBeNull();
    expect(parseSetup('{nope')).toBeNull();
    expect(parseSetup(JSON.stringify({ v: 2, setup: defaultSetup('teamwork-solo') }))).toBeNull();
    expect(parseSetup(JSON.stringify({ v: 1, setup: { mode: 'chess' } }))).toBeNull();
  });
  it('repairs bad fields from the mode defaults', () => {
    const raw = JSON.stringify({ v: 1, setup: { mode: 'teamwork-ai', loader: 'warp', aiDifficulty: 'god', robots: [{ robot: 'catapult', team: 'blue', driver: 'ai' }] } });
    const s = parseSetup(raw, robots)!;
    expect(s.loader).toBe('realistic');
    expect(s.aiDifficulty).toBe('regular');
    expect(s.robots).toEqual(defaultSetup('teamwork-ai').robots); // unavailable robot -> flop; slots from defaults
  });
  it('carries choices across modes', () => {
    const skills = setupForMode('driving-skills', { ...defaultSetup('teamwork-solo'), loader: 'instant' });
    expect(skills).toMatchObject({ mode: 'driving-skills', loader: 'instant', stopTimeOptIn: false });
    const back = setupForMode('teamwork-solo', { ...skills, stopTimeOptIn: true });
    expect(back.stopTimeOptIn).toBeUndefined();
    expect(back.loader).toBe('instant');
  });
  it('remembers RoboHive drills only in compatible practice setups', () => {
    const s: MatchSetup = { ...defaultSetup('practice'), robots: [{ team: 'red', driver: 'player1', robot: 'robohive' }], drill: 'l4' };
    expect(parseSetup(serializeSetup(s))?.drill).toBe('l4');
    expect(setupForMode('driving-skills', s).drill).toBeUndefined();
    expect(setupForMode('practice', { ...s, robots: defaultSetup('practice').robots }).drill).toBeUndefined();
    expect(parseSetup(serializeSetup({ ...s, drill: 'unknown' as any }))?.drill).toBeUndefined();
  });
  it('loads and saves through storage, falling back when storage is missing or broken', () => {
    const st = memoryStorage();
    expect(loadLastSetup(robots, st).mode).toBe('teamwork-solo');
    saveLastSetup({ ...defaultSetup('driving-skills'), loader: 'manual', stopTimeOptIn: true }, st);
    expect(loadLastSetup(robots, st)).toMatchObject({ mode: 'driving-skills', loader: 'manual', stopTimeOptIn: true });
    // An online setup can be reopened directly.
    st.setItem(SETUP_KEY, serializeSetup({ ...defaultSetup('teamwork-online'), loader: 'instant' }));
    expect(loadLastSetup(robots, st)).toMatchObject({ mode: 'teamwork-online', loader: 'instant' });
    const broken: StorageLike = { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); }, removeItem: () => {} };
    expect(loadLastSetup(robots, broken).mode).toBe('teamwork-solo');
    expect(saveLastSetup(defaultSetup('teamwork-solo'), broken)).toBe(false);
    expect(loadLastSetup(robots, null).mode).toBe('teamwork-solo');
  });
  it('lists planned robots as coming soon', () => {
    const list = mergeRobots([{ id: 'flop', name: 'Flop (hero bot)', available: true }, { id: 'catapult', name: 'Catapult bot', available: false }]);
    expect(list.map((r) => r.id)).toEqual(['flop', 'catapult', 'sixbar', 'xg', 'robohive']);
    expect(list.filter((r) => r.available).map((r) => r.id)).toEqual(['flop']);
    expect(mergeRobots([])[0]).toMatchObject({ id: 'flop', available: true });
  });
});

describe('Skills record: attempts (T15)', () => {
  it('counts 3 attempts per type, then records practice runs', () => {
    let s = emptyStore(1);
    for (let i = 0; i < 4; i++) s = recordAttempt(s, result('driving-skills', 10 + i)).store;
    const sum = summarize(s);
    expect(sum.used.driving).toBe(ATTEMPTS_PER_KIND);
    expect(sum.attemptsLeft).toEqual({ driving: 0, auto: 3 });
    expect(sum.attempts.map((a) => [a.n, a.counted])).toEqual([[1, true], [2, true], [3, true], [4, false]]);
    expect(sum.bestDriving!.score).toBe(12); // the 13-point practice run doesn't count
  });
  it('ignores Teamwork results and duplicate results', () => {
    let s = emptyStore(1);
    expect(recordAttempt(s, result('teamwork-solo', 30)).attempt).toBeNull();
    const r = result('driving-skills', 20, 5);
    s = recordAttempt(s, r).store;
    const again = recordAttempt(s, r);
    expect(again.duplicate).toBe(true);
    expect(again.store.attempts).toHaveLength(1);
  });
  it('only keeps a Stop Time when the team opted in (RSC8)', () => {
    let s = emptyStore(1);
    s = recordAttempt(s, result('driving-skills', 20, 7, false)).store;
    s = recordAttempt(s, result('driving-skills', 20, 7.9, true)).store;
    expect(s.attempts.map((a) => a.stopTime)).toEqual([0, 7]);
  });
  it('a new session gives a fresh 3 + 3 and keeps history', () => {
    let s = emptyStore(1);
    for (let i = 0; i < 3; i++) s = recordAttempt(s, result('driving-skills', 40)).store;
    s = newSession(s, 1); // session ids always increase, even with a stale clock
    expect(s.session).toBe(2);
    const sum = summarize(s);
    expect(sum.attemptsLeft.driving).toBe(3);
    expect(sum.attempts).toHaveLength(0);
    expect(sum.bestDriving).toBeNull();
    expect(sum.allTimeBest.driving).toBe(40);
  });
});

describe('Skills ranking (T17)', () => {
  it('(1) ranks by best Auto + best Driving', () => {
    expect(compareSkills([run('driving', 50), run('auto', 20)], [run('driving', 60)])).toBeLessThan(0);
    expect(rankKey([run('driving', 50), run('driving', 55), run('auto', 20)]).combined).toBe(75);
  });
  it('(2) then best Auto', () => {
    const a = [run('driving', 40), run('auto', 30)], b = [run('driving', 50), run('auto', 20)];
    expect(compareSkills(a, b)).toBeLessThan(0);
  });
  it('(3) then 2nd-best Auto', () => {
    const a = [run('driving', 40), run('auto', 30), run('auto', 10)], b = [run('driving', 40), run('auto', 30), run('auto', 5)];
    expect(compareSkills(a, b)).toBeLessThan(0);
    expect(compareSkills(b, a)).toBeGreaterThan(0);
  });
  it('(4) then 2nd-best Driving', () => {
    const a = [run('driving', 40), run('driving', 39), run('auto', 30)], b = [run('driving', 40), run('driving', 12), run('auto', 30)];
    expect(compareSkills(a, b)).toBeLessThan(0);
  });
  it('(5) then the sum of Stop Times of the matches in (1)', () => {
    const a = [run('driving', 40, 6), run('auto', 30, 3)], b = [run('driving', 40, 4), run('auto', 30, 4)];
    expect(rankKey(a).stopTimeSum).toBe(9);
    expect(compareSkills(a, b)).toBeLessThan(0);
  });
  it('(6) then the Stop Time of the best Auto', () => {
    const a = [run('driving', 40, 2), run('auto', 30, 8)], b = [run('driving', 40, 6), run('auto', 30, 4)];
    expect(rankKey(a).stopTimeSum).toBe(rankKey(b).stopTimeSum);
    expect(compareSkills(a, b)).toBeLessThan(0);
  });
  it('is 0 for a full tie, and sorts best first', () => {
    expect(compareSkills([run('driving', 10, 1)], [run('driving', 10, 1)])).toBe(0);
    const teams = [
      { t: 'C', runs: [run('driving', 30)] },
      { t: 'A', runs: [run('driving', 40), run('auto', 30)] },
      { t: 'B', runs: [run('driving', 50), run('auto', 20)] },
    ];
    expect(teams.sort((x, y) => compareSkills(x.runs, y.runs)).map((x) => x.t)).toEqual(['A', 'B', 'C']);
  });
  it('uses the higher Stop Time when two runs tie for best, and ignores practice runs', () => {
    expect(rankKey([run('driving', 40, 2), run('driving', 40, 9)]).stopTimeSum).toBe(9);
    expect(rankKey([run('driving', 40), { ...run('driving', 90), counted: false }]).combined).toBe(40);
  });
  it('accepts precomputed rank keys', () => {
    const a = rankKey([run('driving', 40), run('auto', 30)]);
    expect(compareSkills(a, [run('driving', 69)])).toBeLessThan(0);
  });
});

describe('Skills record storage', () => {
  it('persists across instances and survives corrupt data', () => {
    const st = memoryStorage();
    const rec = createSkillsRecord(st);
    rec.addAttempt(result('driving-skills', 33, 4));
    rec.addAttempt(result('auto-skills', 12));
    const again = createSkillsRecord(st).summary();
    expect(again.combined).toBe(45);
    expect(again.bestDriving!.stopTime).toBe(4);
    expect(again.attemptsLeft).toEqual({ driving: 2, auto: 2 });
    expect(createSkillsRecord(st).resetSession().attemptsLeft).toEqual({ driving: 3, auto: 3 });
    expect(parseStore('garbage').attempts).toEqual([]);
    expect(parseStore(JSON.stringify({ v: 1, session: 5, attempts: [{ kind: 'nope' }, { kind: 'auto', score: 7 }] })).attempts.map((a) => a.score)).toEqual([7]);
  });
  it('keeps working in memory when storage throws', () => {
    const broken: StorageLike = { getItem: () => { throw new Error('x'); }, setItem: () => { throw new Error('x'); }, removeItem: () => {} };
    const rec = createSkillsRecord(broken);
    rec.addAttempt(result('driving-skills', 21));
    rec.addAttempt(result('driving-skills', 25));
    expect(rec.summary()).toMatchObject({ combined: 25, used: { driving: 2, auto: 0 } });
    const none = createSkillsRecord(null);
    none.addAttempt(result('auto-skills', 9));
    expect(none.summary().bestAuto!.score).toBe(9);
  });
});

// ---------------------------------------------------------------------------------------------------------------
// Settings screen model, controls card, sound gating, Practice display
import { DEFAULT_HOTKEYS } from '../src/settings';
import {
  controlsCardRows, defaultKeyFor, defaultPadButton, effectiveKeymap, isBindableCode, keyRows, newPress, padButtonLabel,
  padRows, pressedButtons, pushLine, toHex, withKey, withPadButton,
} from '../src/ui/settingsModel';
import { cueAllowed } from '../src/ui/sound';
import { formatElapsed } from '../src/ui/format';

describe('settings: keyboard table', () => {
  it('lists every action with the default keys', () => {
    const rows = keyRows(0, { p1: {}, p2: {} });
    expect(rows.map((r) => r.action)).toEqual(['forward', 'back', 'turnLeft', 'turnRight', 'lUp', 'lDown', 'rUp', 'rDown', 'eUp', 'eDown', 'fUp', 'fDown', 'matchLoad', 'reset', 'cameraNext']);
    expect(rows.slice(0, 4).map((r) => r.label)).toEqual(['W', 'S', 'A', 'D']);
    expect(rows.every((r) => r.isDefault)).toBe(true);
    expect(rows.find((r) => r.action === 'fDown')!.label).toBe('B'); // V is the camera hotkey
    const p2 = keyRows(1, { p1: {}, p2: {} });
    expect(p2.slice(0, 4).map((r) => r.label)).toEqual(['I', 'K', 'J', 'L']);
    expect(p2.find((r) => r.action === 'reset')!.label).toBe('–');
  });
  it('applies overrides and flags conflicts across players and hotkeys', () => {
    const keys = { p1: { forward: 'ArrowUp', lUp: 'KeyM' }, p2: {} };
    const rows = keyRows(0, keys);
    const fwd = rows.find((r) => r.action === 'forward')!;
    expect(fwd).toMatchObject({ label: '↑', isDefault: false });
    expect(fwd.conflicts).toEqual(['P1 Right stick ↑']);
    expect(rows.find((r) => r.action === 'lUp')!.conflicts).toEqual(['Mute hotkey']);
    expect(keyRows(0, { p1: { lUp: 'KeyI' }, p2: {} }).find((r) => r.action === 'lUp')!.conflicts).toEqual(['P2 Drive forward']);
    expect(effectiveKeymap(0, keys).leftY).toEqual(['KeyS', 'ArrowUp']);
  });
  it('edits overrides without mutating, and dropping back to the default clears the override', () => {
    const k0 = { p1: {}, p2: {} };
    const k1 = withKey(k0, 0, 'forward', 'KeyT');
    expect(k1.p1).toEqual({ forward: 'KeyT' });
    expect(k0.p1).toEqual({});
    expect(withKey(k1, 0, 'forward', defaultKeyFor(0, 'forward')).p1).toEqual({});
    expect(withKey(k1, 1, 'matchLoad', 'Numpad0').p2).toEqual({ matchLoad: 'Numpad0' });
    expect(withKey(undefined, 1, 'reset', 'Delete').p2).toEqual({ reset: 'Delete' });
  });
  it('refuses Escape and system modifiers as bindings', () => {
    expect(isBindableCode('KeyG')).toBe(true);
    expect(isBindableCode('ShiftLeft')).toBe(true);
    expect(isBindableCode('Escape')).toBe(false);
    expect(isBindableCode('MetaLeft')).toBe(false);
    expect(isBindableCode('ControlRight')).toBe(false);
    expect(isBindableCode('')).toBe(false);
  });
});

describe('settings: gamepad table', () => {
  it('shows defaults from the standard mapping and hotkeys unassigned', () => {
    const rows = padRows({});
    expect(rows.find((r) => r.action === 'matchLoad')).toMatchObject({ button: 3, label: 'Y', isDefault: true });
    expect(rows.find((r) => r.action === 'lUp')!.label).toBe('LB');
    expect(rows.find((r) => r.action === 'pause')).toMatchObject({ button: null, label: '–' });
    expect(rows.some((r) => (r.action as string) === 'forward')).toBe(false); // driving stays on the sticks
  });
  it('overrides a button and flags the clash', () => {
    const pb = withPadButton({}, 'pause', 9);
    expect(pb).toEqual({ pause: 9 });
    const rows = padRows(pb);
    expect(rows.find((r) => r.action === 'pause')).toMatchObject({ label: 'Start', isDefault: false, conflicts: ['Restart'] });
    expect(withPadButton(pb, 'matchLoad', defaultPadButton('matchLoad')!)).toEqual({ pause: 9 });
    expect(padButtonLabel(20)).toBe('Button 20');
    expect(gamepadRows({ matchLoad: 0 }).find((r) => r.action === 'Match load')!.keys).toEqual([['A']]);
  });
  it('detects a new press but not a button already held when capture began', () => {
    const pad = (index: number, pressed: number[]) => ({ index, buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: pressed.includes(i), value: pressed.includes(i) ? 1 : 0 })) });
    const held = pressedButtons([pad(0, [6])]);
    expect(newPress([pad(0, [6])], held)).toBeNull();
    expect(newPress([pad(0, [6, 2])], held)).toBe(2);
    expect(newPress([null, pad(1, [6])], held)).toBe(6); // same index on another pad is a new press
  });
});

describe('VEX diagnostics formatting', () => {
  it('formats bytes as hex and keeps the last lines', () => {
    expect(toHex(new Uint8Array([0, 15, 255, 16]))).toBe('00 0f ff 10');
    expect(toHex(new Uint8Array(60), 4)).toBe('00 00 00 00 … (+56)');
    let lines: string[] = [];
    for (let i = 0; i < 25; i++) lines = pushLine(lines, `l${i}`);
    expect(lines).toHaveLength(20);
    expect(lines[0]).toBe('l5');
    expect(lines[19]).toBe('l24');
  });
});

describe('in-match controls card', () => {
  it('lists the current bindings, presets and hotkeys', () => {
    const rows = controlsCardRows({ p1: { lUp: 'KeyG' }, p2: {} });
    const get = (l: string) => rows.find((r) => r.label === l)!.keys;
    expect(get('Drive')).toEqual([['W', 'A', 'S', 'D']]);
    expect(get('Intake in / out')).toEqual([['G'], ['E']]);
    expect(get('Arm presets L1–L4')).toEqual([['1', '2', '3', '4']]);
    expect(get('Arm stow')).toEqual([['0']]);
    expect(get('Load red / blue zone')).toEqual([['Space'], ['Enter']]);
    expect(get('Pause')).toEqual([['Esc']]);
    expect(get('Camera')).toEqual([['V'], ['Tab']]);
    expect(get('Restart')).toEqual([['Backspace']]);
    expect(DEFAULT_HOTKEYS.toggleCard).toBe('KeyH');
  });
});

describe('sound cue gating', () => {
  const on = { sound: true, endgameCue: true };
  it('plays when sound is on and not muted', () => {
    expect(cueAllowed('go', on, false)).toBe(true);
    expect(cueAllowed('click', on, false)).toBe(true);
  });
  it('is silent when muted or sound is off', () => {
    expect(cueAllowed('go', on, true)).toBe(false);
    expect(cueAllowed('countdown', { sound: false, endgameCue: true }, false)).toBe(false);
  });
  it('needs the endgame setting for the endgame cue only', () => {
    expect(cueAllowed('endgame', { sound: true, endgameCue: false }, false)).toBe(false);
    expect(cueAllowed('end', { sound: true, endgameCue: false }, false)).toBe(true);
    expect(cueAllowed('endgame', on, false)).toBe(true);
  });
});

describe('Practice display', () => {
  it('counts up with an infinity sign and has unlimited loads', () => {
    expect(formatElapsed(0)).toBe('0:00');
    expect(formatElapsed(59.9)).toBe('0:59');
    expect(formatElapsed(61)).toBe('1:01');
    expect(formatElapsed(3725)).toBe('1:02:05');
    expect(clockView({ phase: 'running', countdown: 0, timeRemaining: Infinity, practice: true, elapsed: 75.4 })).toMatchObject({ text: '∞ 1:15', tone: 'practice' });
    expect(clockView({ phase: 'countdown', countdown: 2.5, timeRemaining: Infinity, practice: true, elapsed: 0 }).text).toBe('3');
    expect(clockView({ phase: 'running', countdown: 0, timeRemaining: 40, paused: true }).sub).toBe('Paused');
    expect(loadTotals('practice')).toEqual({ red: Infinity, blue: Infinity });
  });
});
