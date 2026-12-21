// Full-duration integration test with custom starting poses. Use the normal
// match clock, referee, re-arm and settling logic all the way through judging.
// Keeping it separate from Vitest avoids putting a wall timeout on 60 s of physics.
import { MatchRunner } from '../src/modes/runner';
import { defaultSetup, type MatchResult } from '../src/modes/setup';
import { emptyInput } from '../src/input/keyboard';
import { ROBOHIVE_PRELOAD } from '../src/robots/robohiveSpec';
import { XG_PRELOAD } from '../src/robots/xgSpec';
import { IN } from '../src/types';
import assert from 'node:assert/strict';
const setup = defaultSetup('teamwork-local');
setup.robots[0].robot = 'xg';
setup.robots[1].robot = 'robohive';
setup.loader = 'manual';
const match = new MatchRunner();
await match.start(setup);
try {
  const { model, data } = match.sim;
  const start = (index: number, x: number, y: number, yawDeg: number) => {
    const chassis = match.robots[index].ctrl.bodies.chassis;
    const root = model.jnt_qposadr[model.body_jntadr[chassis]];
    const a = (yawDeg * Math.PI) / 180;
    const p = index ? ROBOHIVE_PRELOAD : XG_PRELOAD;
    const [px, py, pz] = p.pos;
    data.qpos.set([x * IN, y * IN], root);
    data.qpos.set([Math.cos(0.5 * a), 0, 0, Math.sin(0.5 * a)], root + 3);
    match.loader.place(index ? 'preload-blue' : 'preload-red', {
      x: x * IN + px * Math.cos(a) - py * Math.sin(a),
      y: y * IN + px * Math.sin(a) + py * Math.cos(a),
      z: pz,
      yawDeg: yawDeg + p.yawDeg,
    });
  };
  // Only the starting positions are customized. From countdown on, both drivers use the actual match input channels.
  start(0, -43.6, 31.75 - 32, -90);
  start(1, 12, 20.5, -90);
  const idle = emptyInput();
  let result: MatchResult | undefined;
  match.onEnd = (value) => {
    result = value;
  };
  while (match.phase === 'countdown') match.frame(1 / 60, [idle, idle]);
  match.setArmPreset(0, 'L1');
  for (let frame = 0; !result && frame < 4000; frame++) {
    if (frame === 108) match.setArmPreset(1, 'top');
    if (frame === 258) match.setArmPreset(1, 'stow');
    const s = match.frame(1 / 60, [
      { ...idle, eDown: frame >= 144 && frame < 150 },
      { ...idle, leftY: frame < 90 ? 0.3 : 0 },
    ]);
    if (frame % 600 === 599)
      console.log(
        'clock',
        Math.round(s.elapsed),
        'points',
        s.score.total,
        s.score.perBag['preload-red'],
        s.score.perBag['preload-blue']
      );
  }
  console.log(
    'End',
    match.phase,
    match.elapsed,
    result?.score.total,
    match.robots.map((r) => r.ctrl.shots)
  );
  assert.equal(match.elapsed, 60);
  assert.equal(match.phase, 'ended');
  assert.ok(result);
  assert.equal(result.score.perBag['preload-red'].goal, 'red-L3');
  assert.equal(result.score.perBag['preload-blue'].goal, 'L4-a');
  assert.equal(result.score.total, 28);
} finally {
  match.sim.dispose();
}
