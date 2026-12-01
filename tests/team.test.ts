import { expect, it } from 'vitest';
import { memoryStorage } from '../src/ui/storage';
import { parseTeam, saveTeam, teamSetup, TEAM_KEY } from '../src/ui/team';
import { parseSetup, serializeSetup } from '../src/ui/setupStore';

it('saves a team, reloads its selected robot/drill and preserves that setup for Retry', () => {
  const storage = memoryStorage();
  saveTeam({ version: 1, name: '  Quasar practice  ', robot: 'robohive', drill: 'manual-l3' }, storage);
  const team = parseTeam(storage.getItem(TEAM_KEY))!;
  expect(team.name).toBe('Quasar practice');
  const setup = teamSetup(team);
  expect(setup).toMatchObject({ mode: 'practice', drill: 'manual-l3', practiceTeam: 'Quasar practice', robots: [{ robot: 'robohive', driver: 'player1' }] });
  expect(parseSetup(serializeSetup(setup))).toEqual(setup);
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
