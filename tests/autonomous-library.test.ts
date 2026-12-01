import { expect, it } from 'vitest';
import { compilePlan, exampleRoutine, type Plan } from '../src/autonomous/model';
import { LIBRARY_KEY, readLibrary, saveProject, deleteProject } from '../src/autonomous/library';
import { memoryStorage } from '../src/ui/storage';
import { IN } from '../src/types';

it('retains legacy drafts and unknown saved entries while saving and deleting other projects', () => {
  const storage = memoryStorage();
  const { commands, ...metadata } = exampleRoutine('basic');
  const valid: Plan = { ...metadata, kind: 'plan', name: 'valid', waypoints: [{ x: 0, y: 0, actions: [] }] };
  const legacy: Plan = { ...valid, name: 'legacy', waypoints: [{ x: 60 * IN, y: 0, actions: [] }] };
  const unknown = { version: 2, name: 'future project', payload: [1, 2, 3] };
  const routine = exampleRoutine('basic');
  storage.setItem(LIBRARY_KEY, JSON.stringify([valid, legacy, routine, unknown]));
  expect(readLibrary(storage).projects).toHaveLength(3);
  saveProject(storage, { ...valid, name: 'another' });
  expect(JSON.parse(storage.getItem(LIBRARY_KEY)!)).toEqual([valid, legacy, routine, unknown, { ...valid, name: 'another' }]);
  const loaded = readLibrary(storage).projects.find(p => p.name === 'legacy') as Plan;
  expect(() => compilePlan(loaded, { x: 0, y: 0 })).toThrow(/Waypoint/);
  loaded.waypoints[0].x = 10 * IN;
  saveProject(storage, loaded);
  expect(compilePlan(loaded, { x: 0, y: 0 }).commands).toHaveLength(2);
  deleteProject(storage, valid);
  expect(JSON.parse(storage.getItem(LIBRARY_KEY)!)).toContainEqual(unknown);
  expect(readLibrary(storage).projects).toHaveLength(3);
});

it.each(['broken JSON', '{"not":"a library"}'])('does not overwrite an unreadable library', raw => {
  const storage = memoryStorage();
  storage.setItem(LIBRARY_KEY, raw);
  expect(() => saveProject(storage, exampleRoutine('basic'))).toThrow();
  expect(storage.getItem(LIBRARY_KEY)).toBe(raw);
});
