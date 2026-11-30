import { afterEach, expect, it } from 'vitest';
import { MatchRunner } from '../src/modes/runner';
import { defaultSetup } from '../src/modes/setup';
import { emptyInput } from '../src/input/keyboard';
import { IN } from '../src/types';

afterEach(() => new Promise<void>(resolve => setTimeout(resolve, 0)));
const idle = emptyInput();

it.each([
  { delay: 0, frames: [1 / 60] },
  { delay: 1, frames: [1 / 60] },
  { delay: 0.1, frames: [1 / 30] },
  { delay: 0.5, frames: [1 / 120] },
  { delay: 1, frames: [0.014, 0.022, 0.011, 0.019] },
  { delay: 2, frames: [0.014, 0.022, 0.011, 0.019] },
])('L4 preload scores with different approach timing (%j)', async ({ delay, frames }) => {
  const r = new MatchRunner(), setup = defaultSetup('practice');
  setup.robots[0].robot = 'robohive'; setup.drill = 'l4';
  await r.start(setup);
  let frame = 0;
  const advance = (seconds: number, drive = 0) => {
    let elapsed = 0;
    while (elapsed < seconds - 1e-9) {
      const dt = Math.min(frames[frame++ % frames.length], seconds - elapsed);
      r.frame(dt, [{ ...idle, leftY: drive }]); elapsed += dt;
    }
  };
  try {
    while (r.phase === 'countdown') r.frame(frames[frame++ % frames.length], [idle]);
    advance(delay);
    advance(1.5, 0.3);
    advance(0.3);
    r.setArmPreset(0, 'top');
    advance(2.5);
    const before = r.live().score.perBag['preload-red'];
    // A bag resting on the platform can still touch the extended cradle.
    // Finish the physical release before judging; a held bag is not scored.
    r.setArmPreset(0, 'stow');
    advance(3);
    const { data, mj, model } = r.sim;
    const bag = mj.mj_name2id(model, mj.mjtObj.mjOBJ_BODY.value, 'bag:preload-red');
    console.log({ delay, frames, before, after: r.live().score.perBag['preload-red'], bag: Array.from(data.xpos.slice(3 * bag, 3 * bag + 3), v => Number(v) / IN) });
    expect(r.live().score.perBag['preload-red']).toEqual({ goal: 'L4-a', points: 16 });
  } finally { r.sim.dispose(); }
}, 30000);
