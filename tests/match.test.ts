import { describe, it, expect, vi } from 'vitest';
import { Match } from '../src/game/match';

describe('Match timing', () => {
  it('starts idle and does nothing on tick', () => {
    const m = new Match('teamwork');
    m.tick(10);
    expect(m.phase).toBe('idle');
  });
  it('idle -> countdown(3s) -> running -> ended(60s)', () => {
    const m = new Match('teamwork');
    const phases: string[] = [];
    m.onPhase((p) => phases.push(p));
    const end = vi.fn();
    m.onEnd(end);
    m.start();
    m.tick(2.9);
    expect(m.phase).toBe('countdown');
    m.tick(0.2);
    expect(m.phase).toBe('running');
    expect(m.elapsed).toBeCloseTo(0.1);
    m.tick(59.8);
    expect(m.phase).toBe('running');
    expect(m.timeRemaining).toBeCloseTo(0.1);
    m.tick(0.2);
    expect(m.phase).toBe('ended');
    expect(m.timeRemaining).toBe(0);
    expect(phases).toEqual(['countdown', 'running', 'ended']);
    expect(end).toHaveBeenCalledTimes(1);
    m.tick(5);
    expect(end).toHaveBeenCalledTimes(1);
  });
  it('pause and resume freeze the clock', () => {
    const m = new Match('driverSkills');
    m.start(); m.tick(3.0);
    m.tick(10);
    m.pause();
    m.tick(20);
    expect(m.elapsed).toBeCloseTo(10);
    m.resume();
    m.tick(1);
    expect(m.elapsed).toBeCloseTo(11);
  });
  it('pause during countdown', () => {
    const m = new Match('teamwork');
    m.start(); m.pause(); m.tick(5);
    expect(m.phase).toBe('countdown');
    m.resume(); m.tick(3);
    expect(m.phase).toBe('running');
  });
  it('reset returns to idle and clears loads', () => {
    const m = new Match('teamwork');
    m.start(); m.tick(3); m.tryLoad('red', false);
    m.reset();
    expect(m.phase).toBe('idle');
    expect(m.elapsed).toBe(0);
    expect(m.loads).toEqual({ red: 0, blue: 0 });
    m.reset('autoSkills');
    expect(m.mode).toBe('autoSkills');
  });
  it('start only works from idle', () => {
    const m = new Match();
    m.start(); m.tick(3.5);
    m.start();
    expect(m.phase).toBe('running');
  });
});

describe('match loads', () => {
  it('cannot load before running or while busy', () => {
    const m = new Match('teamwork');
    expect(m.canLoad(false, 'red')).toBe(false);
    m.start(); m.tick(3);
    expect(m.canLoad(false, 'red')).toBe(true);
    expect(m.canLoad(true, 'red')).toBe(false);
  });
  it('teamwork: 8 per zone', () => {
    const m = new Match('teamwork');
    m.start(); m.tick(3);
    for (let i = 0; i < 8; i++) expect(m.tryLoad('red', false)).toBe(true);
    expect(m.tryLoad('red', false)).toBe(false);
    expect(m.loadsRemaining('blue')).toBe(8);
    expect(m.tryLoad('blue', false)).toBe(true);
    expect(m.nextLoadColor('blue')).toBe('blue');
  });
  it('skills: 8 through the red zone only, alternating colours', () => {
    const m = new Match('driverSkills');
    m.start(); m.tick(3);
    expect(m.tryLoad('blue', false)).toBe(false);
    const colors: string[] = [];
    for (let i = 0; i < 8; i++) { colors.push(m.nextLoadColor('red')); expect(m.tryLoad('red', false)).toBe(true); }
    expect(colors.filter((c) => c === 'red')).toHaveLength(4);
    expect(colors.filter((c) => c === 'blue')).toHaveLength(4);
    expect(m.tryLoad('red', false)).toBe(false);
  });
  it('paused match cannot load; busy zone does not consume', () => {
    const m = new Match('teamwork');
    m.start(); m.tick(3);
    m.tryLoad('red', true);
    expect(m.loads.red).toBe(0);
    m.pause();
    expect(m.tryLoad('red', false)).toBe(false);
  });
});
