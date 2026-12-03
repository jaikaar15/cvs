import { afterEach, expect, it } from 'vitest';
import { MatchRunner } from '../src/modes/runner';
import { defaultSetup, type PracticeDrill } from '../src/modes/setup';
import { emptyInput, mapKeys, PLAYER1_KEYS } from '../src/input/keyboard';
import { IN, type DriverInput } from '../src/types';

const idle = emptyInput();
afterEach(() => new Promise<void>(resolve => setTimeout(resolve, 0)));
const advance = (r: MatchRunner, seconds: number, input: DriverInput = idle) => {
  for (let i = 0; i < Math.ceil(seconds * 60); i++) r.frame(1 / 60, [input]);
};
async function drill(kind: PracticeDrill, fps = 60) {
  const r = new MatchRunner(), setup = defaultSetup('practice');
  setup.robots[0].robot = 'robohive';
  setup.drill = kind;
  await r.start(setup);
  while (r.phase === 'countdown') r.frame(1 / fps, [idle]);
  return r;
}

it('L4 practice scores the real preload using the top preset in the complete field', async () => {
  const r = await drill('l4');
  try {
    advance(r, 1.5, { ...idle, leftY: 0.3 });
    advance(r, 0.3);
    r.setArmPreset(0, 'top');
    advance(r, 2);
    expect(r.live().score.perBag['preload-red']).toEqual({ goal: 'L4-a', points: 16 });
    r.setArmPreset(0, 'stow');
    advance(r, 3);
    expect(r.live().score.perBag['preload-red']).toEqual({ goal: 'L4-a', points: 16 });
  } finally { r.sim.dispose(); }
}, 20000);

it('STM practice accepts precision keyboard pickup, reports progress and scores L3', async () => {
  const r = await drill('stm');
  try {
    const ctrl = r.robots[0].ctrl;
    advance(r, 2);
    for (let i = 0; i < 180 && r.sim.data.xpos[3 * ctrl.bodies.chassis] / IN < 34; i++) {
      r.frame(1 / 60, [mapKeys(new Set(['ShiftLeft', 'KeyW']), PLAYER1_KEYS)]);
    }
    advance(r, 2.4);
    expect(ctrl.loadedSlingshot).toBe(true);
    expect(r.live().mechanisms?.[0]).toMatchObject({ slingshot: 'ready', intake: 1 });
    r.frame(1 / 60, [mapKeys(new Set(['KeyC']), PLAYER1_KEYS)]);
    expect(r.live().stm?.[0]).toContain('Backing up');
    advance(r, 2);
    expect(ctrl.shots).toBe(1);
    expect(r.live().mechanisms?.[0].slingshot).toBe('winding');
    expect(r.live().stm?.[0]).toContain('Shot released');
    advance(r, 3);
    expect(r.live().mechanisms?.[0].slingshot).toBe('empty');
    expect(r.live().score.perBag['red-1']).toEqual({ goal: 'red-L3', points: 12 });
  } finally { r.sim.dispose(); }
}, 20000);

it.each([20, 30, 60, 120])('STM physically releases once and retains L3 after timed keyboard pickup at %i FPS', async fps => {
  const r = await drill('stm', fps);
  const step = (seconds: number, keys: string[] = []) => {
    for (let i = 0; i < Math.ceil(seconds * fps); i++) r.frame(1 / fps, [mapKeys(new Set(keys), PLAYER1_KEYS)]);
  };
  try {
    step(2);
    step(1.6, ['ShiftLeft', 'KeyW']);
    step(5);
    expect(r.robots[0].ctrl.readySlingshot).toBe(true);
    // Fire can be requested by frame() immediately before beforeStep recomputes
    // STM. The real controller must receive it before completion is reported.
    step(.25, ['KeyC']);
    step(2);
    expect(r.robots[0].ctrl.shots).toBe(1);
    expect(r.live().stm?.[0]).toContain('Shot released');
    step(4);
    expect(r.live().score.perBag['red-1']).toEqual({ goal: 'red-L3', points: 12 });
    step(3);
    expect(r.robots[0].ctrl.shots).toBe(1);
    expect(r.live().score.perBag['red-1']).toEqual({ goal: 'red-L3', points: 12 });
  } finally { r.sim.dispose(); }
}, 30000);

it.each([
  ...[30, 60, 120].map(fps => ({ fps, pickup: 1.6 })),
  // The browser's capped 50 ms frames delivered 1.65 s for a 1.6 s key hold.
  { fps: 20, pickup: 1.65 },
])('STM practice starts clear of other floor bags and holds L3 after a 25 s wait at $fps FPS ($pickup s pickup)', async ({ fps, pickup }) => {
  const r = await drill('stm', fps);
  const warnings = new Set<string>();
  const otherBagContacts = new Set<string>();
  const { model, data, mj } = r.sim, robot = r.robots[0];
  const names = Array.from({ length: model.ngeom }, (_, g) => mj.mj_id2name(model, mj.mjtObj.mjOBJ_GEOM.value, g) ?? '');
  const step = (seconds: number, keys: string[] = []) => {
    for (let i = 0; i < Math.ceil(seconds * fps); i++) {
      r.frame(1 / fps, [mapKeys(new Set(keys), PLAYER1_KEYS)]).warnings.forEach(w => warnings.add(w.message));
      const contacts = data.contact;
      for (let j = 0; j < contacts.size(); j++) {
        const c = contacts.get(j)!;
        const other = robot.geoms.has(c.geom1) ? names[c.geom2] : robot.geoms.has(c.geom2) ? names[c.geom1] : '';
        if (other.startsWith('bag:') && !other.startsWith('bag:red-1:')) otherBagContacts.add(other);
        c.delete();
      }
      contacts.delete();
    }
  };
  try {
    step(4);
    step(pickup, ['ShiftLeft', 'KeyW']);
    step(25);
    expect(robot.ctrl.readySlingshot).toBe(true);
    step(.25, ['KeyC']);
    step(10);
    expect(otherBagContacts).toEqual(new Set());
    expect(warnings).toEqual(new Set());
    expect(robot.ctrl.shots).toBe(1);
    expect(r.live().score.perBag['red-1']).toEqual({ goal: 'red-L3', points: 12 });
  } finally { r.sim.dispose(); }
}, 30000);

it('STM explains an invalid start, waits for a bag, cancels on manual input and times out safely', async () => {
  const r = await drill('stm');
  try {
    const ctrl = r.robots[0].ctrl, { model, data, mj } = r.sim;
    r.frame(1 / 60, [{ ...idle, fUp: true }]);
    expect(r.live().stm?.[0]).toContain('Face into');
    advance(r, 0.1);
    // Empty tray at a legitimate load-zone position; the bag stays away on the floor.
    r.loader.place('red-1', { x: 0.4, y: -0.3, z: 0.015, yawDeg: 0 });
    const pose = model.jnt_qposadr[model.body_jntadr[ctrl.bodies.chassis]];
    data.qpos[pose] = 34 * IN;
    data.qvel.fill(0);
    mj.mj_forward(model, data);
    r.frame(1 / 60, [{ ...idle, fUp: true }]);
    advance(r, 0.1);
    expect(r.live().stm?.[0]).toContain('Waiting');
    r.frame(1 / 60, [{ ...idle, leftY: -0.3 }]);
    expect(r.live().stm?.[0]).toContain('Cancelled');
    advance(r, 0.1);
    r.frame(1 / 60, [{ ...idle, fUp: true }]);
    r.setArmPreset(0, 'stow');
    expect(r.live().stm?.[0]).toContain('arm preset');
    advance(r, 0.1);
    r.frame(1 / 60, [{ ...idle, fUp: true }]);
    advance(r, 8.2);
    expect(r.live().stm?.[0]).toContain('Timed out');
    expect(ctrl.shots).toBe(0);
    expect(data.xpos[3 * ctrl.bodies.chassis] / IN).toBeGreaterThan(30);
  } finally { r.sim.dispose(); }
}, 20000);

it.each([30, 60, 120, 60])('manual L3 practice picks up, fires with X and holds L3 at %i FPS', async fps => {
  const r = await drill('manual-l3');
  const step = (seconds: number, keys: string[] = []) => {
    for (let i = 0; i < Math.ceil(seconds * fps); i++) r.frame(1 / fps, [mapKeys(new Set(keys), PLAYER1_KEYS)]);
  };
  try {
    step(2);
    step(1.6, ['ShiftLeft', 'KeyW']);
    step(1.8);
    expect(r.robots[0].ctrl.loadedSlingshot).toBe(true);
    step(.04, ['KeyX']);
    step(3);
    expect(r.robots[0].ctrl.shots).toBe(1);
    expect(r.live().score.perBag['red-1']).toEqual({ goal: 'red-L3', points: 12 });
    step(3);
    expect(r.live().score.perBag['red-1']).toEqual({ goal: 'red-L3', points: 12 });
  } finally { r.sim.dispose(); }
}, 30000);

it.each([{ fps: 60, pickup: 1.6 }, { fps: 20, pickup: 1.65 }])('manual fire waits for the flexible bag to settle at $fps FPS after $pickup s pickup', async ({ fps, pickup }) => {
  const r = await drill('manual-l3', fps);
  try {
    const ctrl = r.robots[0].ctrl;
    for (let i = 0; i < 2 * fps; i++) r.frame(1 / fps, [idle]);
    for (let i = 0; i < Math.ceil(pickup * fps); i++) r.frame(1 / fps, [mapKeys(new Set(['ShiftLeft', 'KeyW']), PLAYER1_KEYS)]);
    for (let i = 0; i < 180 && !ctrl.loadedSlingshot; i++) r.frame(1 / 60, [idle]);
    expect(ctrl.loadedSlingshot).toBe(true);
    expect(ctrl.slingshotState).toBe('settling');
    r.frame(1 / 60, [mapKeys(new Set(['KeyX']), PLAYER1_KEYS)]);
    expect(ctrl.shots).toBe(0);
    expect(r.live().mechanisms?.[0].slingshot).toBe('queued');
    for (let i = 0; i < 240 && !ctrl.shots; i++) r.frame(1 / 60, [idle]);
    expect(ctrl.shots).toBe(1);
    advance(r, 6);
    expect(r.live().score.perBag['red-1']).toEqual({ goal: 'red-L3', points: 12 });
  } finally { r.sim.dispose(); }
}, 30000);
