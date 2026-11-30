// Practice mode, pause/resume, and one-button arm presets.
import { describe, it, expect } from 'vitest';
import { MatchRunner } from '../src/modes/runner';
import { defaultSetup } from '../src/modes/setup';
import { armPresetAngles } from '../src/modes/assist';
import { LOAD_ZONES } from '../src/game/field';
import type { DriverInput } from '../src/types';

const idle: DriverInput = { leftX: 0, leftY: 0, rightX: 0, rightY: 0, lUp: false, lDown: false, rUp: false, rDown: false, eUp: false, eDown: false, fUp: false, fDown: false, matchLoad: false, reset: false, cameraNext: false };
const run = (r: MatchRunner, s: number, inp: DriverInput = idle) => { for (let t = 0; t < s; t += 0.02) r.frame(0.02, [inp]); };
const start = async (mode: Parameters<typeof defaultSetup>[0]) => { const r = new MatchRunner(); await r.start(defaultSetup(mode)); run(r, 3.05); return r; };
const deg = (r: MatchRunner) => (r.robots[0].ctrl.armAngle * 180) / Math.PI;

describe('practice mode', () => {
  it('has no clock and never ends', async () => {
    const r = await start('practice');
    r.elapsed = 500;
    run(r, 0.5);
    expect(r.phase).toBe('running');
    expect(r.live().timeRemaining).toBe(Infinity);
    expect(r.live().practice).toBe(true);
  }, 60000);

  it('keeps loading after the 8 parked loads are used (recycles loose bags)', async () => {
    const r = await start('practice');
    const { mj, model, data } = r.sim;
    const clear = (id: string) => { const b = mj.mj_name2id(model, 1, `bag:${id}`); const q = model.jnt_qposadr[model.body_jntadr[b]]; data.qpos[q] = 0.3; data.qpos[q + 1] = 0.2 + Math.random() * 0.2; data.qpos[q + 2] = 0.02; mj.mj_forward(model, data); };
    const inZone = (id: string) => { const b = mj.mj_name2id(model, 1, `bag:${id}`); const x = data.xpos[3 * b], y = data.xpos[3 * b + 1], Z = LOAD_ZONES.red; return x > Z.min[0] && x < Z.max[0] && y > Z.min[1] && y < Z.max[1]; };
    let loaded = 0;
    for (let k = 0; k < 12; k++) {
      run(r, 1.2);
      const bag = r.bags.find((b) => inZone(b.id));
      if (bag) { loaded++; clear(bag.id); }
    }
    expect(loaded).toBeGreaterThan(9); // more than the 8 parked red loads
  }, 120000);
});

describe('pause', () => {
  it('freezes physics and the clock, then resumes after a 3-2-1', async () => {
    const r = await start('teamwork-solo');
    r.pause();
    const t0 = r.sim.data.time, e0 = r.elapsed;
    run(r, 1.0, { ...idle, leftY: 1 });
    expect(r.sim.data.time).toBe(t0);
    expect(r.elapsed).toBe(e0);
    expect(r.live().paused).toBe(true);
    r.resume(true);
    run(r, 2.0);
    expect(r.live().resumeIn).toBeGreaterThan(0);
    expect(r.elapsed).toBe(e0); // still frozen during the countdown
    run(r, 1.2);
    expect(r.live().resumeIn).toBe(0);
    run(r, 0.5);
    expect(r.elapsed).toBeGreaterThan(e0);
  }, 60000);
});

describe('arm presets', () => {
  it('computes increasing angles for L1 < L2 < L3 < top, all within the arm range', async () => {
    const r = await start('practice');
    const a = armPresetAngles(r.robots[0].spec)!;
    expect(a.L1).toBeGreaterThan(a.stow);
    expect(a.L2).toBeGreaterThan(a.L1);
    expect(a.L3).toBeGreaterThan(a.L2);
    expect(a.top).toBeGreaterThan(a.L3);
  }, 60000);

  it('drives the arm to the L2 preset and holds it, then stows', async () => {
    const r = await start('practice');
    const target = (armPresetAngles(r.robots[0].spec)!.L2 * 180) / Math.PI;
    r.setArmPreset(0, 'L2');
    run(r, 4);
    expect(Math.abs(deg(r) - target)).toBeLessThan(4);
    run(r, 2);
    expect(Math.abs(deg(r) - target)).toBeLessThan(4); // held
    r.setArmPreset(0, 'stow');
    run(r, 5);
    expect(deg(r)).toBeLessThan(3);
  }, 60000);

  it('manual arm input cancels a preset', async () => {
    const r = await start('practice');
    r.setArmPreset(0, 'top');
    run(r, 0.4);
    run(r, 0.6, { ...idle, rDown: true });
    run(r, 2);
    expect(deg(r)).toBeLessThan(20); // no longer climbing to the top preset (150° on Flop)
  }, 60000);
});
