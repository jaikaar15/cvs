import { expect, it } from 'vitest';
import { memoryStorage } from '../src/ui/storage';
import { parseTeam, saveTeam, teamSetup, TEAM_KEY } from '../src/ui/team';
import { parseSetup, serializeSetup, setupForMode } from '../src/ui/setupStore';
import { drillTarget } from '../src/modes/practice';

it('saves a team, reloads its selected robot/drill and preserves that setup for Retry', () => {
  const storage = memoryStorage();
  saveTeam({ version: 1, name: '  Quasar practice  ', robot: 'robohive', drill: 'manual-l3' }, storage);
  const team = parseTeam(storage.getItem(TEAM_KEY))!;
  expect(team.name).toBe('Quasar practice');
  const setup = teamSetup(team);
  expect(setup).toMatchObject({ mode: 'practice', drill: 'manual-l3', practiceTeam: 'Quasar practice', robots: [{ robot: 'robohive', driver: 'player1' }] });
  expect(parseSetup(serializeSetup(setup))).toEqual(setup);
});

it.each(['red', 'blue'] as const)('XG saves the %s pyramid and tracks the actual slot preload', side => {
  const storage = memoryStorage();
  saveTeam({ version: 1, name: 'XG', robot: 'xg', drill: 'xg-l3', drillSide: side }, storage);
  const setup = teamSetup(parseTeam(storage.getItem(TEAM_KEY))!);
  expect(setup).toMatchObject({ mode: 'practice', drill: 'xg-l3', drillSide: side });
  const restored = parseSetup(serializeSetup({ ...setup, floorPickup: true }))!;
  expect(restored).toEqual(setup);
  expect(restored.floorPickup).toBeUndefined();
  expect(drillTarget(restored)).toEqual({ bag: 'preload-red', goal: side + '-L3' });
  restored.robots[0].team = 'blue';
  expect(drillTarget(restored)).toEqual({ bag: 'preload-blue', goal: side + '-L3' });
});

it('ignores incompatible drills, timed starts and stray side choices', () => {
  const team = { version: 1 as const, name: 'XG', robot: 'xg', drill: 'xg-l3' as const, drillSide: 'blue' as const };
  const setup = teamSetup(team);
  expect(parseTeam(JSON.stringify({ ...team, robot: 'robohive' }))).toBeNull();
  expect(parseTeam(JSON.stringify({ ...team, drill: 'manual-l3' }))).toBeNull();
  expect(teamSetup({ ...team, drill: 'stm' }).drill).toBeUndefined();
  for (const start of [
    setupForMode('teamwork-solo', setup),
    setupForMode('practice', { ...setup, drill: undefined }),
    setupForMode('practice', { ...setup, drill: 'manual-l3' }),
    setupForMode('practice', setup, [{ id: 'robohive', available: true }]),
  ]) {
    expect(start.drill).toBeUndefined();
    expect(start.drillSide).toBeUndefined();
    expect(drillTarget(start)).toBeUndefined();
  }
});

it('reports failed saves and leaves an existing profile intact on validation failure', () => {
  const storage = memoryStorage();
  const team = { version: 1 as const, name: 'Team', robot: 'flop' };
  saveTeam(team, storage);
  expect(() => saveTeam({ ...team, name: ' ' }, storage)).toThrow(/team name/);
  expect(parseTeam(storage.getItem(TEAM_KEY))).toEqual(team);
  expect(() => saveTeam(team, { ...storage, setItem() { throw new Error('quota'); } })).toThrow(/Could not save/);
  expect(teamSetup({ ...team, drill: 'stm' }).drill).toBeUndefined();
  expect(parseTeam('{')).toBeNull();
  expect(parseTeam(JSON.stringify({ ...team, version: 1, drill: 'constructor' }))).toBeNull();
});
