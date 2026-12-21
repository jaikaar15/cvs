import { expect, it, afterEach } from 'vitest';
import { MatchRunner } from '../src/modes/runner';
import { exampleRoutine } from '../src/autonomous/model';
import { emptyInput } from '../src/input/keyboard';
import { SKILLS_ROBOT_START } from '../src/game/field';
import type { MatchResult } from '../src/modes/setup';
const idle = emptyInput();
afterEach(() => new Promise<void>(resolve => setTimeout(resolve, 0)));

it('runs coding skills on the real Skills field, ignores driver input and cuts commands at 60 seconds', async () => {
  const r = new MatchRunner();
  await r.startRoutine({ ...exampleRoutine('skills'), commands: [
    { kind: 'wait', seconds: 20 }, { kind: 'wait', seconds: 20 }, { kind: 'wait', seconds: 20 },
    { kind: 'drive', inches: 24, timeout: 8 },
  ] });
  try {
    expect(r.setup.mode).toBe('auto-skills');
    expect(r.bags.filter(b => b.id.startsWith('skills-'))).toHaveLength(20);
    expect(r.loader.loadsLeft('red')).toBe(8); expect(r.loader.loadsLeft('blue')).toBe(0);
    const start = r.robotPose(); let result: MatchResult | undefined;
    r.onEnd = value => { result = value; }; r.execution!.run();
    for (let i = 0; i < 3300 && r.phase !== 'ended'; i++) r.frame(.02, [{ ...idle, leftY: 1, rUp: true }]);
    expect(r.phase).toBe('ended'); expect(r.elapsed).toBeCloseTo(60, 6);
    expect(Math.hypot(r.robotPose().x - start.x, r.robotPose().y - start.y)).toBeLessThan(.02);
    expect(r.execution!.index).toBeLessThanOrEqual(3);
    expect(result?.setup.mode).toBe('auto-skills'); expect(result?.score.total).toBeGreaterThanOrEqual(0);
  } finally { r.sim.dispose(); }
}, 120000);

it('RSC5 clears RoboHive cradle contact immediately, even with a cached contact at the same time', async () => {
  const r = new MatchRunner();
  await r.startRoutine({ ...exampleRoutine('skills'), robot: 'robohive', commands: [{ kind: 'wait', seconds: 20 }] });
  try {
    r.execution!.run();
    r.frame(.02, [idle]);
    const ctrl = r.robots[0].ctrl;
    expect(ctrl.bagOn('cradle')).toBe(true);
    expect(r.resetSkillsRobot()).toBe(true);
    expect(ctrl.bagOn('cradle')).toBe(false);
  } finally { r.sim.dispose(); }
}, 30000);

it('RSC5 reset removes a carried preload, restarts code and preserves clock; Stop Time ends and judges the attempt', async () => {
  const r = new MatchRunner();
  await r.startRoutine({ ...exampleRoutine('skills'), commands: [{ kind: 'wait', seconds: 20 }] });
  try {
    r.setup.stopTimeOptIn = true; r.execution!.run();
    for (let i = 0; i < 25; i++) r.frame(.02, [idle]);
    const clock = r.elapsed;
    expect(r.resetSkillsRobot()).toBe(true);
    expect(r.elapsed).toBe(clock);
    expect(r.robotPose().x).toBeCloseTo(SKILLS_ROBOT_START.x, 4);
    expect(r.robotPose().y).toBeCloseTo(SKILLS_ROBOT_START.y, 4);
    expect(r.bagPositions().find(b => b.id === 'preload-red')!.x).toBeGreaterThan(2);
    r.pause(); r.frame(.02, [idle]); expect(r.elapsed).toBe(clock);
    r.resume(false); r.frame(.02, [idle]); expect(r.elapsed).toBeGreaterThan(clock);
    let result: MatchResult | undefined; r.onEnd = value => { result = value; };
    r.pause(); // Stop must finish even when the attempt is currently paused.
    r.endEarly(); expect(r.phase).toBe('settling');
    for (let i = 0; i < 220 && r.phase !== 'ended'; i++) r.frame(.02, [idle]);
    expect(result?.stopTime).toBe(59); expect(result?.setup.mode).toBe('auto-skills');
  } finally { r.sim.dispose(); }
}, 30000);
