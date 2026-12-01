import { expect, it, vi } from 'vitest';
import { compilePlan, exampleRoutine, parseProject, type Plan } from '../src/autonomous/model';
import { MatchRunner } from '../src/modes/runner';
import { IN } from '../src/types';

const plan = (x: number, y: number): Plan => ({ ...exampleRoutine('basic'), kind: 'plan', waypoints: [{ x: x * IN, y: y * IN, actions: [] }] });

it.each([[48.1, 0], [-48.1, 0], [0, 36.1], [0, -36.1]])('rejects off-field waypoint (%s, %s) on import and direct compilation', (x, y) => {
  const p = plan(x, y);
  expect(() => parseProject(JSON.stringify(p))).toThrow(/Waypoint 1/);
  expect(() => compilePlan(p, { x: 0, y: 0 })).toThrow(/Waypoint 1/);
});

it('requires 100 continuous milliseconds of possession through the actual runner loop', async () => {
  const runner = new MatchRunner();
  try {
    await runner.startRoutine({ ...exampleRoutine('pickup'), commands: [{ kind: 'possession', timeout: 2 }] });
    // Replace only the sensor, keeping physics beforeStep, dt and execution scheduling intact.
    const sensor = vi.spyOn(runner, 'routineHasBag').mockReturnValue(true);
    const exec = runner.execution!;
    exec.run();
    runner.frame(0.05, []);
    runner.frame(0.03, []);
    expect(exec.index).toBe(0);
    sensor.mockReturnValue(false);
    runner.frame(0.01, []);
    sensor.mockReturnValue(true);
    runner.frame(0.05, []);
    expect(exec.index).toBe(0);
    runner.frame(0.04, []);
    expect(exec.index).toBe(0);
    runner.frame(0.01, []);
    expect(exec.index).toBe(1);
    runner.frame(0.01, []);
    expect(exec.state).toBe('complete');
  } finally { vi.restoreAllMocks(); runner.sim.dispose(); }
}, 20000);

it.each([[48, 36], [-48, -36]])('accepts exact field edges (%s, %s)', (x, y) => {
  expect(parseProject(JSON.stringify(plan(x, y))).kind).toBe('plan');
  expect(compilePlan(plan(x, y), { x: 0, y: 0 }).commands.length).toBe(2);
});

it('validates direct runner input before replacing an existing session', async () => {
  const runner = new MatchRunner();
  const start = vi.spyOn(runner, 'start');
  await expect(runner.startRoutine(plan(60, 0) as never)).rejects.toThrow(/Waypoint 1/);
  await expect(runner.startRoutine(plan(10, 0) as never)).rejects.toThrow(/routine/);
  expect(start).not.toHaveBeenCalled();
});
