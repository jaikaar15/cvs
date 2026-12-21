import { describe, expect, it } from 'vitest';
import { defaultSetup, type MatchLiveState } from '../src/modes/setup';
import { HudFeedback } from '../src/ui/hudFeedback';
import { clockView } from '../src/ui/format';

function session(slot = 0) {
  const s: MatchLiveState = {
    setup: defaultSetup('teamwork-local'), phase: 'running', countdown: 0, timeRemaining: 60,
    score: { total: 0, byKind: { floor: 0, L1: 0, L2: 0, L3: 0, L4: 0 }, perBag: {} },
    loadsLeft: { red: 8, blue: 8 }, loaderBusy: { red: false, blue: false }, warnings: [],
    driverSwapWindow: false, practice: false, elapsed: 0, paused: false, resumeIn: 0, held: [false, false],
  };
  const cues: string[] = [], counts: string[] = [], flashes: string[] = [], warnings: string[] = [];
  const feedback = new HudFeedback({
    cue: cue => cues.push(cue), count: text => counts.push(text),
    flash: text => flashes.push(text), toast: warning => warnings.push(warning.code),
  });
  function frame(elapsed: number, patch: Partial<MatchLiveState> = {}, onTarget = false) {
    Object.assign(s, { elapsed, timeRemaining: 60 - elapsed }, patch);
    feedback.update(s, slot, clockView(s).text, onTarget);
  }
  return { s, frame, cues, counts, flashes, warnings, feedback };
}

describe('match HUD events', () => {
  it('shows one countdown and GO per start or resume, including a paused countdown', () => {
    const { frame, counts, cues, flashes } = session();
    frame(0, { phase: 'countdown', countdown: 3 });
    frame(0, { paused: true });
    frame(0, { paused: false });
    frame(0, { countdown: 1.9 });
    frame(0, { countdown: .1 });
    frame(0, { phase: 'running' });
    frame(1, { paused: true });
    frame(1, { paused: false, resumeIn: 2.9 });
    frame(1, { resumeIn: 2.1 });
    frame(1, { resumeIn: 1.9 });
    frame(1, { resumeIn: .9 });
    frame(1, { resumeIn: 0 });
    frame(1);
    expect(counts).toEqual(['3', '2', '1', '', '3', '2', '1', '']);
    expect(flashes).toEqual(['GO!', 'GO!']);
    expect(cues).toEqual(['countdown', 'countdown', 'countdown', 'go', 'countdown', 'countdown', 'countdown', 'go']);
  });

  it('waits for stable goals and ignores a briefly lost score or a replayed snapshot', () => {
    const { s, frame, cues, feedback } = session();
    frame(0);
    s.score.total = 10;
    frame(1, {}, true);
    frame(1.1, {}, true);
    expect(feedback.scored).toBe(false);
    s.score.total = 0;
    frame(1.15);
    expect(cues).toEqual([]);
    s.score.total = 10;
    frame(2, {}, true);
    frame(2.2, {}, true);
    frame(2.2, {}, true);
    expect(feedback.scored).toBe(true);
    s.score.total = 0;
    frame(3);
    s.score.total = 10;
    frame(3.1, {}, true);
    frame(3.4, {}, true);
    expect(cues).toEqual(['score']);
    s.score.total = 0;
    frame(4);
    frame(4.5);
    expect(feedback.scored).toBe(false);
    s.score.total = 10;
    frame(5);
    frame(5.2);
    expect(cues).toEqual(['score', 'score']);
  });

  it('filters a preload, a single bad possession sample and stale pickups on resume for blue', () => {
    const { frame, cues } = session(1);
    frame(0);
    frame(.26, { held: [false, true] });
    frame(.6);
    frame(.8, { held: [true, false] });
    frame(1.3);
    frame(1.5, { held: [true, true] });
    frame(1.76, { held: [true, false] });
    frame(2);
    frame(2.3, { held: [true, true] });
    frame(2.35, { paused: true });
    frame(2.35, { paused: false });
    frame(2.7);
    expect(cues).toEqual([]);
    frame(3, { held: [true, false] });
    frame(3.5);
    frame(4, { held: [true, true] });
    frame(4.3);
    frame(4.5, { held: [true, false] });
    frame(4.75, { held: [true, true] });
    frame(5.2);
    expect(cues).toEqual(['pickup']);
  });

  it('keeps distinct warnings visible and coalesces adjacent loads and alerts', () => {
    const { frame, warnings, cues } = session();
    const a = { code: 'SG2', message: 'Size' }, b = { code: 'SG6', message: 'Possession' };
    frame(0);
    frame(1, { warnings: [a, a, b], loadsLeft: { red: 7, blue: 7 } });
    frame(1.05, { warnings: [{ code: 'SG4', message: 'Out' }], loadsLeft: { red: 6, blue: 7 } });
    frame(1.1, { warnings: [a, b] });
    frame(2, { loadsLeft: { red: 6, blue: 6 } });
    expect(warnings).toEqual(['SG2', 'SG6', 'SG4']);
    expect(cues).toEqual(['load', 'warning', 'load']);
  });

  it('emits endgame and the buzzer once each, including repeated settling frames', () => {
    const { frame, cues, flashes } = session();
    frame(44);
    frame(45);
    frame(45);
    frame(60, { phase: 'settling' });
    frame(60);
    expect(cues).toEqual(['endgame', 'end']);
    expect(flashes).toEqual(['TIME!']);
  });
});
