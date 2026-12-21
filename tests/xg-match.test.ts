// XG Bot in complete matches through the runner and the driver's buttons: preload, the load macro (F-Up) at several
// frame rates, the fire guard, the L3 / L4 gate (F-Down), and real shots scored by the referee on both gate modes.
import { describe, expect, it, afterEach } from 'vitest';
import { MatchRunner } from '../src/modes/runner';
import { defaultSetup } from '../src/modes/setup';
import { drillTarget } from '../src/modes/practice';
import { IN, type DriverInput } from '../src/types';
import { XG_ARM_SWEEP, XG_PRELOAD } from '../src/robots/xgSpec';

const idle: DriverInput = {
  leftX: 0, leftY: 0, rightX: 0, rightY: 0, lUp: false, lDown: false, rUp: false, rDown: false,
  eUp: false, eDown: false, fUp: false, fDown: false, matchLoad: false, reset: false, cameraNext: false,
};
const DEG = 180 / Math.PI;

// Long synchronous sims: yield between tests so vitest's worker RPC doesn't time out (as in robohive-match).
afterEach(() => new Promise<void>(resolve => setTimeout(resolve, 0)));

async function xgMatch() {
  const r = new MatchRunner();
  const setup = defaultSetup('teamwork-solo');
  setup.robots[0].robot = 'xg';
  setup.loader = 'manual';
  await r.start(setup);
  const { model, data } = r.sim;
  const ctrl = r.robots[0].ctrl, ch = ctrl.bodies.chassis;
  const pose = model.jnt_qposadr[model.body_jntadr[ch]];
  const run = (input: DriverInput, seconds: number, dt = 1 / 60, until?: () => boolean) => {
    for (let k = 0; k < Math.ceil(seconds / dt); k++) { r.frame(dt, [input]); if (until?.()) return true; }
    return false;
  };
  /** move the robot (and its preload, which rides in the tray) to a pose, inches / degrees */
  const place = (x: number, y: number, yawDeg: number, preload = true) => {
    const t = yawDeg / DEG;
    data.qpos.set([x * IN, y * IN], pose);
    data.qpos.set([Math.cos(t / 2), 0, 0, Math.sin(t / 2)], pose + 3);
    const [px, py, pz] = XG_PRELOAD.pos;
    if (preload) r.loader.place('preload-red', { x: x * IN + px * Math.cos(t) - py * Math.sin(t), y: y * IN + px * Math.sin(t) + py * Math.cos(t), z: pz, yawDeg });
    else r.loader.place('preload-red', { x: 0.3, y: -0.7, z: 0.015, yawDeg: 0 });
  };
  const tap = (button: keyof DriverInput, dt = 1 / 60) => { run({ ...idle, [button]: true }, dt, dt); run(idle, dt, dt); };
  const message = () => r.live().stm?.[0] ?? '';
  return { r, ctrl, data, run, place, tap, message, armDeg: () => ctrl.armAngle * DEG, dispose: () => r.sim.dispose() };
}

describe('XG Bot in a match', () => {
  it.each([['red', 30], ['blue', 60], ['blue', 144]] as const)(
    'a single X tap scores the XG practice preload on %s L3 at %i FPS', async (side, fps) => {
      const r = new MatchRunner(), setup = defaultSetup('practice');
      setup.robots[0].robot = 'xg'; // solo uses the red station for either pyramid
      setup.drill = 'xg-l3';
      setup.drillSide = side;
      await r.start(setup);
      try {
        const tick = (input = idle) => r.frame(1 / fps, [input]);
        for (let i = 0; i < fps; i++) tick();
        expect(r.phase).toBe('countdown');
        expect(r.xgAim(0)).toMatchObject({ level: 'L3', good: false });
        while (r.phase === 'countdown') tick();
        for (let i = 0; i < fps / 2; i++) tick();
        const target = drillTarget(setup)!;
        expect(target).toEqual({ bag: 'preload-red', goal: side + '-L3' });
        expect(r.live().mechanisms?.[0].xg).toMatchObject({ level: 'L3', manual: false, color: 'yellow' });
        expect(r.xgAim(0)).toMatchObject({ level: 'L3', good: true });
        tick({ ...idle, eDown: true });
        for (let i = 0; i < fps * 2; i++) tick();
        expect(r.robots[0].ctrl.shots).toBe(1);
        expect(r.live().score.perBag[target.bag]).toEqual({ goal: target.goal, points: 12 });
      } finally { r.sim.dispose(); }
    }, 60000);

  it.each([['red', .22], ['blue', -.22]] as const)(
    'brakes for a single L3 shot at %s while the precision drive key stays held', async (side, drive) => {
      const m = await xgMatch();
      try {
        const sign = side === 'red' ? 1 : -1;
        const startRange = 34.5 - Math.sign(drive) * 4;
        m.place(-43.25 * sign, (31.75 - startRange) * sign, -90 * sign);
        m.run(idle, 3.2, 1 / 60, () => m.r.phase === 'running');
        m.run(idle, .5);
        const moving = { ...idle, leftY: drive };
        expect(m.run(moving, 1.2, 1 / 60, () => (31.75 - sign * m.r.robotPose().y / IN - 34.5) * drive >= 0)).toBe(true);
        expect(m.r.xgAim(0)).toMatchObject({ level: 'L3', good: false, moving: true });
        m.run({ ...moving, eDown: true }, 1 / 60);
        m.run(moving, .4);
        expect(m.r.robotPose().speed).toBeGreaterThan(.15);
        m.run(idle, 1.6);
        expect(m.ctrl.shots).toBe(1);
        expect(m.r.live().score.perBag['preload-red']).toEqual({ goal: side + '-L3', points: 12 });
      } finally { m.dispose(); }
    }, 60000);

  it('makes the moving marker amber and lets a driver explicitly select L3 with preset 3', async () => {
    const m = await xgMatch();
    try {
      m.place(43.6, -31.75 + 34.5, 90);
      m.run(idle, 3.6);
      expect(m.r.xgAim(0)).toMatchObject({ level: 'L3', good: true });
      m.tap('fDown');
      expect(m.r.live().mechanisms?.[0].xg).toMatchObject({ level: 'L4', manual: true });
      m.r.setArmPreset(0, 'L3');
      m.run(idle, 1);
      expect(m.r.live().mechanisms?.[0].xg).toMatchObject({ level: 'L3', manual: true });
      m.run({ ...idle, leftY: .22 }, .15);
      expect(m.r.xgAim(0)).toMatchObject({ level: 'L3', good: false, moving: true });
      m.tap('eDown');
      m.run(idle, 2);
      expect(m.ctrl.shots).toBe(1);
      expect(m.r.live().score.perBag['preload-red']).toEqual({ goal: 'blue-L3', points: 12 });
    } finally { m.dispose(); }
  }, 60000);

  it('starts folded with the preload in the cocked catapult', async () => {
    const m = await xgMatch();
    try {
      expect(m.r.robots[0].slot.robot).toBe('xg');
      m.run(idle, 1.5);
      expect(Math.abs(m.armDeg())).toBeLessThan(4);
      expect(m.ctrl.loadedSlingshot).toBe(true);
    } finally { m.dispose(); }
  }, 30000);

  for (const fps of [30, 60, 120]) {
    it(`F-Up macro grips a floor bag, flips it into the catapult and lowers the claw (${fps} FPS)`, async () => {
      const m = await xgMatch();
      try {
        const dt = 1 / fps;
        m.place(-6, -20, 0, false);                      // open floor (no field bags), no preload in the tray
        m.run(idle, 3.2, dt, () => m.r.phase === 'running');
        m.r.setArmPreset(0, 'L1');                       // claw down to the floor, jaws open
        m.run(idle, 1.5, dt);
        expect(m.armDeg()).toBeLessThan(-XG_ARM_SWEEP + 8);
        // a red bag between the open jaws, long side along the claw
        m.r.loader.place('red-1', { x: (-6 + 12.7) * IN, y: -20 * IN, z: 0.015, yawDeg: 0 });
        m.run(idle, 0.4, dt);
        m.tap('fUp', dt);
        expect(m.run(idle, 3, dt, () => m.message() === 'Dropping')).toBe(true);
        const drop = m.data.time;
        expect(m.run(idle, .25, dt, () => m.message() === 'Lowering the claw')).toBe(true);
        expect(m.ctrl.gripping).toBe(false);
        expect(m.ctrl.loadedSlingshot).toBe(true);
        const done = m.run(idle, 1, dt, () => !m.message().match(/Gripping|Cocking|Flipping|Dropping|Lowering/));
        expect(m.data.time - drop).toBeLessThan(.75);
        m.run(idle, 1.0, dt);
        console.log(`xg macro @${fps}: "${m.message()}", arm ${m.armDeg().toFixed(1)} deg, loaded ${m.ctrl.loadedSlingshot}`);
        expect(done).toBe(true);
        expect(m.message()).toBe('Loaded — E-Down fires');
        expect(m.ctrl.loadedSlingshot).toBe(true);
        expect(m.armDeg()).toBeLessThan(-XG_ARM_SWEEP + 10); // claw back down, out of the shot
      } finally { m.dispose(); }
    }, 60000);
  }

  // One button, the way a driver plays it: drive the open claw onto a bag, hold Q (L-Up) and let go; the robot grips,
  // flips, drops into the catapult and lowers the claw. Fire, the catapult winds itself back, and go again.
  for (const fps of [30, 60, 144]) {
    it(`Q alone: grab -> flip -> load, fire, auto re-arm, and a second cycle (${fps} FPS)`, async () => {
      const m = await xgMatch();
      try {
        const dt = 1 / fps;
        m.place(-4, -20, 180, false);                   // facing open floor (the floor barrier is just east of here)
        m.run(idle, 3.2, dt, () => m.r.phase === 'running');
        m.r.setArmPreset(0, 'L1');
        m.run(idle, 1.5, dt);
        const cycle = (n: number, bag: string, yawDeg: number) => {
          const p = m.r.sim.data.xpos, ch = 3 * m.ctrl.bodies.chassis;
          const cx = p[ch] / IN, cy = p[ch + 1] / IN;
          m.r.loader.place(bag, { x: (cx - 16) * IN, y: cy * IN, z: 0.015, yawDeg });
          m.run(idle, 0.4, dt);
          m.run({ ...idle, leftY: 0.3 }, 0.55, dt);            // creep onto it
          m.run(idle, 0.3, dt);
          m.run({ ...idle, lUp: true }, 0.5, dt);               // hold Q half a second
          const done = m.run(idle, 6, dt, () => !m.message().match(/Gripping|Cocking|Flipping|Dropping|Lowering/));
          m.run(idle, 0.8, dt);
          console.log(`xg Q cycle ${n} @${fps}: "${m.message()}", arm ${m.armDeg().toFixed(1)}, loaded ${m.ctrl.loadedSlingshot}`);
          expect(done).toBe(true);
          expect(m.message()).toBe('Loaded — E-Down fires');
          expect(m.ctrl.loadedSlingshot).toBe(true);
          m.run({ ...idle, eDown: true }, 0.15, dt);           // fire
          m.run(idle, 2.5, dt);                                 // ...and it re-arms by itself
          expect(m.ctrl.shots).toBe(n);
          expect(m.ctrl.slingshotState).not.toBe('winding');
          expect(m.ctrl.slingshotState).not.toBe('released');
        };
        cycle(1, 'red-1', 0);
        cycle(2, 'red-2', 60);
      } finally { m.dispose(); }
    }, 90000);
  }

  // On the low edge of the floor goal one pad can close much farther than
  // the other. Restoring pad collisions too soon snags the bag during release.
  it.each([0, 90])('Q picks up a red bag beside the floor trim and X scores L3 (bag yaw %i)', async yaw => {
    const m = await xgMatch();
    try {
      const x = -43.6, y = 31.75 - 34;
      m.place(x, y, -90, false);
      m.run(idle, 3.2, 1 / 60, () => m.r.phase === 'running');
      m.r.setArmPreset(0, 'L1');
      m.run(idle, 1.5);
      m.r.loader.place('red-1', { x: x * IN, y: y * IN - 12.7 * IN, z: .015, yawDeg: yaw - 90 });
      m.run(idle, .85);
      m.tap('lUp');
      expect(m.run(idle, 1, 1 / 60, () => m.ctrl.gripping)).toBe(true);
      expect(m.run(idle, 1.5, 1 / 60, () => !m.ctrl.gripping)).toBe(true);
      for (const pad of ['jawL', 'jawR']) expect(m.ctrl.joint(pad)).toBeGreaterThan(0);
      expect(m.run(idle, 1, 1 / 60, () => m.message() === 'Loaded — E-Down fires')).toBe(true);
      m.run(idle, .5);
      expect(m.r.xgAim(0)).toMatchObject({ level: 'L3', good: true });
      m.tap('eDown');
      m.run(idle, 2);
      expect(m.ctrl.shots).toBe(1);
      expect(m.r.live().score.perBag['red-1']).toEqual({ goal: 'red-L3', points: 12 });
    } finally { m.dispose(); }
  }, 60000);

  it('fires with the claw folded: the arm dips out of the way by itself and the shot scores L3', async () => {
    const m = await xgMatch();
    try {
      m.place(-43.6, 31.75 - 37, -90);                 // backed up to the red pyramid, 37 in out
      m.run(idle, 3.2, 1 / 60, () => m.r.phase === 'running');
      m.run(idle, 1.0);
      expect(m.armDeg()).toBeGreaterThan(-5);         // still folded over the catapult
      expect(m.ctrl.pneumatic('gate')).toBe(1);       // auto gate: aiming at L3 swung it clear
      expect(m.r.xgAim(0)).toMatchObject({ level: 'L3', good: true });
      m.run({ ...idle, eDown: true }, 0.1);           // one tap of fire
      m.run(idle, 3.0);
      console.log(`xg folded fire: arm ${m.armDeg().toFixed(0)} deg, shots ${m.ctrl.shots}, ${JSON.stringify(m.r.live().score.perBag['preload-red'])}`);
      expect(m.ctrl.shots).toBe(1);
      expect(m.armDeg()).toBeLessThan(-15);
      expect(m.armDeg()).toBeGreaterThan(-45);        // only dipped, not all the way down
      expect(m.r.live().score.perBag['preload-red']).toEqual({ goal: 'red-L3', points: 12 });
    } finally { m.dispose(); }
  }, 30000);

  it('one press fires through the folded-arm guard and rewinds even while the key stays down', async () => {
    const m = await xgMatch();
    try {
      m.run(idle, 3.2, .02, () => m.r.phase === 'running');
      const fire = { ...idle, eDown: true };
      m.run(fire, .02, .02);
      expect(m.ctrl.shots).toBe(0);
      expect(m.r.live().mechanisms?.[0].slingshot).toBe('queued');
      expect(m.run(fire, .5, .02, () => m.ctrl.shots === 1)).toBe(true);
      expect(m.armDeg()).toBeLessThan(-15);
      m.run(fire, 2.5, .02);
      expect(m.ctrl.shots).toBe(1);
      expect(m.ctrl.slingshotState).toBe('empty');
      m.run(idle, .02, .02);
      // One key press can end before the next 2 ms physics step.
      m.r.frame(.0005, [fire]);
      m.r.frame(.002, [idle]);
      expect(m.ctrl.shots).toBe(2);

      // A short wind assist must not disable the automatic recoil cycle.
      // A fresh trigger edge waits for full tension, never a partial shot.
      m.run(idle, .42, .02);
      m.run({ ...idle, eUp: true }, .06, .02);
      m.run(idle, .02, .02);
      expect(m.ctrl.slingshotState).toBe('winding');
      m.tap('eDown', .02);
      expect(m.ctrl.shots).toBe(2);
      expect(m.r.live().mechanisms?.[0].slingshot).toBe('queued');
      expect(m.run(idle, 2.5, .02, () => m.ctrl.shots === 3)).toBe(true);
    } finally { m.dispose(); }
  }, 30000);

  it('keeps a single fire tap during the load macro until the bag drops and the claw clears', async () => {
    const m = await xgMatch();
    try {
      m.place(-6, -20, 0, false);
      m.run(idle, 3.2, 1 / 60, () => m.r.phase === 'running');
      m.r.setArmPreset(0, 'L1');
      m.run(idle, 1.5);
      m.r.loader.place('red-1', { x: (-6 + 12.7) * IN, y: -20 * IN, z: .015, yawDeg: 0 });
      m.run(idle, .4);
      m.tap('lUp');
      expect(m.run(idle, 3, 1 / 60, () => m.message() === 'Flipping into the catapult')).toBe(true);
      m.tap('eDown');
      expect(m.ctrl.shots).toBe(0);
      expect(m.r.live().mechanisms?.[0].slingshot).toBe('queued');
      expect(m.run(idle, 3, 1 / 60, () => m.ctrl.shots === 1)).toBe(true);
      expect(m.armDeg()).toBeLessThan(-15);
      expect(m.message()).toMatch(/Fired/);
      m.run(idle, 2.5);
      expect(m.ctrl.shots).toBe(1);
      expect(m.ctrl.slingshotState).toBe('empty');
    } finally { m.dispose(); }
  }, 30000);

  it('F-Down overrides the auto gate until the next shot', async () => {
    const m = await xgMatch();
    try {
      m.place(-43.6, 31.75 - 37, -90);
      m.run(idle, 3.2, 1 / 60, () => m.r.phase === 'running');
      m.run(idle, 0.5);
      expect(m.ctrl.pneumatic('gate')).toBe(1);
      m.tap('fDown');
      m.run(idle, 0.5);
      expect(m.ctrl.pneumatic('gate')).toBe(-1);      // the driver's choice sticks
      expect(m.message()).toBe('Gate across · L4 shot');
    } finally { m.dispose(); }
  }, 30000);

  const shoot = async (gate: 'L3' | 'L4', x: number, y: number, yawDeg: number, backUp = 0) => {
    const m = await xgMatch();
    try {
      m.place(x, y, yawDeg);
      m.run(idle, 3.2, 1 / 60, () => m.r.phase === 'running');
      m.r.setArmPreset(0, 'L1');
      m.run(idle, 1.4);
      if (backUp) m.run({ ...idle, leftY: -0.25 }, backUp);
      m.run(idle, 1.0);
      const aim = m.r.xgAim(0);
      expect(aim?.level).toBe(gate);                  // the auto gate picked the right shot
      m.run({ ...idle, eDown: true }, 0.1);
      m.run(idle, 3.0);
      return { result: m.r.live().score.perBag['preload-red'], shots: m.ctrl.shots, good: aim?.good };
    } finally { m.dispose(); }
  };

  // L3 window from the lane south of the red pyramid: robot centre 31-38 in from L3's centre (39+ lands on L2)
  it.each([32, 37])('L3 mode: the preload lands on red L3 from the lane south of the pyramid, %i in out', async (dist) => {
    const shot = await shoot('L3', -43.6, 31.75 - dist, -90);
    expect(shot.shots).toBe(1);
    expect(shot.good).toBe(true);
    expect(shot.result).toEqual({ goal: 'red-L3', points: 12 });
  }, 30000);

  // L4: the aim marker (where the lob comes down) is green over the platform, and a green shot scores. Poses around
  // both posts, a little off-line and off-heading, at three frame rates.
  const l4Shot = async (post: 'a' | 'b', d: number, dy: number, dYaw: number, fps: number) => {
    const m = await xgMatch();
    try {
      const dt = 1 / fps, [px, py] = post === 'a' ? [12, 6] : [-12, -6], face = post === 'a' ? 0 : 180, f = face / DEG;
      m.place(px + Math.cos(f) * d - Math.sin(f) * dy, py + Math.sin(f) * d + Math.cos(f) * dy, face + dYaw);
      m.run(idle, 3.2, dt, () => m.r.phase === 'running');
      m.r.setArmPreset(0, 'L1');
      m.run(idle, 2.4, dt);
      const aim = m.r.xgAim(0);
      m.run({ ...idle, eDown: true }, 0.1, dt);
      m.run(idle, 3.0, dt);
      return { aim, result: m.r.live().score.perBag['preload-red'], shots: m.ctrl.shots };
    } finally { m.dispose(); }
  };
  it.each([
    ['a', 9, 0, 0, 60], ['a', 10, 1.5, 5, 60], ['a', 10, -2, -10, 30], ['a', 11, 0, 0, 144],
    ['b', 9, -1.5, 0, 60], ['b', 10, 1.5, 0, 144], ['b', 11, 0, 0, 30],
  ] as const)('L4: green aim marker at post %s (%f in out, %f in over, %f deg) scores (%i FPS)', async (post, d, dy, dYaw, fps) => {
    const shot = await l4Shot(post, d, dy, dYaw, fps);
    console.log(`xg L4 ${post} d ${d} dy ${dy} yaw ${dYaw} @${fps}: aim ${shot.aim?.good ? 'green' : shot.aim ? 'amber' : 'none'}, ${JSON.stringify(shot.result)}`);
    expect(shot.shots).toBe(1);
    expect(shot.aim?.good).toBe(true);
    expect(shot.result).toEqual({ goal: `L4-${post}`, points: 16 });
  }, 60000);

  it('L4: the aim marker is amber when the lob would land short, and hidden in L3 mode or far away', async () => {
    const m = await xgMatch();
    try {
      m.place(12 + 14, 6, 0);
      m.run(idle, 3.2, 1 / 60, () => m.r.phase === 'running');
      m.r.setArmPreset(0, 'L1');
      m.run(idle, 2.4);
      expect(m.r.xgAim(0)).toMatchObject({ level: 'L4', good: false }); // 5 in short of the post
      m.tap('fDown');                           // L3 mode: nothing in L3 reach here, no marker
      m.run(idle, 0.3);
      expect(m.r.xgAim(0)).toBeNull();
    } finally { m.dispose(); }
  }, 30000);
});
