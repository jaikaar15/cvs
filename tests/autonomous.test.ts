import { expect, it } from 'vitest';
import { MatchRunner, startPose } from '../src/modes/runner';
import { compilePlan, exampleRoutine, parseProject, scenarioSetup } from '../src/autonomous/model';
import { headingError } from '../src/autonomous/execution';
import { IN } from '../src/types';
import { armPresetAngles } from '../src/modes/assist';

it('validates imports and translates waypoint geometry and actions in order', () => {
  const base = exampleRoutine('basic');
  expect(() => parseProject(JSON.stringify({ ...base, version: 2 }))).toThrow(/version/);
  expect(() => parseProject(JSON.stringify({ ...base, robot: 'flop', commands: [{ kind: 'fire', timeout: 5 }] }))).toThrow(/unavailable/);
  expect(() => parseProject(JSON.stringify({ ...base, commands: [{ kind: 'wait', seconds: Infinity }] }))).toThrow(/seconds/);
  expect(() => parseProject(JSON.stringify({ ...base, commands: Array(129).fill({ kind: 'wait', seconds: 1 }) }))).toThrow(/128/);
  const start = startPose(scenarioSetup(base), 'red', 'basic');
  const routine = compilePlan({ ...base, kind: 'plan', waypoints: [
    { x: start.x, y: start.y + 6 * IN, actions: [{ kind: 'intake', direction: 1 }] },
  ] }, start);
  expect(routine.commands.map(c => c.kind)).toEqual(['turn', 'drive', 'intake']);
  expect(routine.commands[1]).toMatchObject({ inches: expect.closeTo(6) });
  expect(headingError(-179 * Math.PI / 180, 179 * Math.PI / 180)).toBeCloseTo(2 * Math.PI / 180);
});

it.each([30, 120])('executes a waypoint L3 arm action with the normal preload at %i FPS', async hz => {
  const runner = new MatchRunner(), base = exampleRoutine('basic');
  const start = startPose(scenarioSetup(base), 'red', 'basic');
  const routine = compilePlan({ ...base, kind: 'plan', waypoints: [{
    x: start.x, y: start.y + 6 * IN,
    actions: [{ kind: 'arm', preset: 'L3', timeout: 5 }, { kind: 'wait', seconds: 1 }],
  }] }, start);
  try {
    await runner.startRoutine(routine);
    const exec = runner.execution!;
    exec.run();
    for (let i = 0; !exec.terminal && i < 12 * hz; i++) runner.frame(1 / hz, []);
    expect(exec.message).toBe('Commands complete.');
    const robot = runner.robots[0], target = armPresetAngles(robot.spec)!.L3;
    expect(Math.abs(robot.ctrl.armAngle - target)).toBeLessThan(2 * Math.PI / 180);
    expect(runner.routineHasBag()).toBe(true);
  } finally { runner.sim.dispose(); }
}, 20000);

it('still reports a real arm timeout when the allowed time is insufficient', async () => {
  const runner = new MatchRunner(), routine = exampleRoutine('basic');
  routine.commands = [{ kind: 'arm', preset: 'L3', timeout: .1 }];
  try {
    await runner.startRoutine(routine);
    runner.execution!.run();
    for (let i = 0; !runner.execution!.terminal && i < 60; i++) runner.frame(1 / 60, []);
    expect(runner.execution!.state).toBe('failed');
    expect(runner.execution!.message).toContain('Command 1 (Move arm) timed out');
    expect(runner.robots[0].ctrl.command.arm).toBe(0);
  } finally { runner.sim.dispose(); }
}, 10000);

async function simulate(scenario: 'basic' | 'pickup' | 'stm' | 'l4', hz: number, seed?: number) {
  const runner = new MatchRunner();
  try {
    await runner.startRoutine(exampleRoutine(scenario), seed);
    const exec = runner.execution!;
    exec.run();
    for (let i = 0; !exec.terminal && i < 100 * hz; i++) runner.frame(1 / hz, []);
    return { exec, pose: runner.robotPose(), score: runner.live().score, shots: runner.robots[0].ctrl.shots };
  } finally { runner.sim.dispose(); }
}

it('runs forward, turns and reverses deterministically across render rates', async () => {
  const slow = await simulate('basic', 30, 42);
  const fast = await simulate('basic', 120, 42);
  expect(slow.exec.message).toBe('Commands complete.');
  expect(slow.pose).toEqual(fast.pose);
  expect(slow.exec.elapsed).toEqual(fast.exec.elapsed);
  expect(slow.exec.path.at(-1)!.y - slow.exec.path[0].y).toBeCloseTo(4 * IN, 1);
}, 20000);

it('picks up a real field bag from the controlled starting scenario', async () => {
  const result = await simulate('pickup', 60);
  expect(result.exec.message).toBe('Commands complete.');
}, 20000);

it('freezes simulation on pause, executes a single command and clears controls on stop and reset', async () => {
  const runner = new MatchRunner(), routine = exampleRoutine('basic');
  try {
    await runner.startRoutine(routine);
    const initial = runner.robotPose();
    const exec = runner.execution!;
    exec.run();
    runner.frame(0.05, []);
    exec.pause();
    const time = runner.sim.data.time;
    runner.frame(0.05, []);
    expect(runner.sim.data.time).toBe(time);
    exec.run(true);
    for (let i = 0; exec.state === 'running' && i < 120; i++) runner.frame(0.05, []);
    expect(exec.state).toBe('paused');
    expect(exec.index).toBe(1);
    runner.stopRoutine();
    expect(exec.state).toBe('stopped');
    expect(runner.robots[0].ctrl.intakeCommand).toBe(0);
    await runner.startRoutine(routine);
    expect(runner.execution?.state).toBe('ready');
    expect(runner.robotPose()).toEqual(initial);
    await runner.start(scenarioSetup(routine));
    expect(runner.execution).toBeUndefined();
  } finally { runner.sim.dispose(); }
}, 20000);

it.each([
  ['stm', 'red-1', 'red-L3', 12],
  ['l4', 'preload-red', 'L4-a', 16],
] as const)('scores the real bag in the %s scenario', async (scenario, bag, goal, points) => {
  const result = await simulate(scenario, 60);
  expect(result.exec.state).toBe('complete');
  expect(result.score.perBag[bag]).toEqual({ goal, points });
  if (scenario === 'stm') expect(result.shots).toBe(1);
}, 20000);

it('times out an unmet possession condition with a command-specific reason', async () => {
  const runner = new MatchRunner();
  try {
    const routine = exampleRoutine('pickup');
    routine.commands = [{ kind: 'possession', timeout: 0.25 }];
    await runner.startRoutine(routine);
    const exec = runner.execution!;
    exec.run();
    for (let i = 0; !exec.terminal && i < 12; i++) runner.frame(0.05, []);
    expect(exec.state).toBe('failed');
    expect(exec.message).toMatch(/Command 1 .*timed out/);
    expect(exec.elapsed).toBeCloseTo(0.25, 2);
  } finally { runner.sim.dispose(); }
}, 10000);

it('turns Flop across the heading boundary and reverses along the new heading', async () => {
  const runner = new MatchRunner();
  try {
    const routine = exampleRoutine('basic');
    routine.robot = 'flop';
    routine.commands = [
      { kind: 'drive', inches: 10, timeout: 6 },
      { kind: 'turn', degrees: 178, timeout: 6 },
      { kind: 'turn', degrees: -172, timeout: 4 },
      { kind: 'drive', inches: -4, timeout: 5 },
    ];
    await runner.startRoutine(routine);
    const exec = runner.execution!;
    exec.run();
    let reverseStart: number | undefined;
    for (let i = 0; !exec.terminal && i < 420; i++) {
      runner.frame(0.05, []);
      if (exec.index === 3) reverseStart ??= runner.robotPose().x;
    }
    expect(exec.message).toBe('Commands complete.');
    expect(headingError(-172 * Math.PI / 180, runner.robotPose().heading)).toBeCloseTo(0, 1);
    expect(reverseStart).toBeDefined();
    expect(runner.robotPose().x - reverseStart!).toBeGreaterThan(3 * IN);
  } finally { runner.sim.dispose(); }
}, 15000);
