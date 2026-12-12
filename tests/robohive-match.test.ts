import { afterEach, expect, it } from 'vitest';
import { MatchRunner } from '../src/modes/runner';
import { defaultSetup } from '../src/modes/setup';
import { IN, FIELD, type DriverInput } from '../src/types';
import { PERIMETER } from '../src/game/field';
import { ROBOHIVE, ROBOHIVE_ROUTE } from '../src/robots/robohiveSpec';
import { ROBOHIVE_MEASURED } from '../src/robots/robohiveParts';

// Let Vitest deliver progress between long synchronous physics simulations.
// Without a poll turn, a whole file can starve worker RPC on slower CI Macs.
afterEach(() => new Promise<void>(resolve => setTimeout(resolve, 0)));

const idle: DriverInput = {
  leftX: 0, leftY: 0, rightX: 0, rightY: 0,
  lUp: false, lDown: false, rUp: false, rDown: false,
  eUp: false, eDown: false, fUp: false, fDown: false,
  matchLoad: false, reset: false, cameraNext: false,
};

it.each([4, 5, 6])('RoboHive auto-loads and scores L3 in Teamwork Solo from setup %i', async (initialRearGap) => {
  const r = new MatchRunner();
  const setup = defaultSetup('teamwork-solo');
  setup.robots[0].robot = 'robohive';
  await r.start(setup);
  const { model, data, mj } = r.sim;
  const ctrl = r.robots[0].ctrl;
  const chassis = ctrl.bodies.chassis;
  const robotPose = model.jnt_qposadr[model.body_jntadr[chassis]];
  const x = -40.5, facingDeg = -84;
  const yaw = facingDeg * Math.PI / 180;
  const l1FaceY = 15.5, rearX = ROBOHIVE_MEASURED.envelope.x[0];
  const y = l1FaceY + rearX - initialRearGap;
  const target = 'red-1';
  const advance = (input: DriverInput, seconds: number, until?: () => boolean) => {
    for (let i = 0; i < Math.ceil(seconds / 0.02); i++) {
      r.frame(0.02, [input]);
      if (until?.()) break;
    }
  };

  try {
    // Stage an open approach just east of the floor-goal divider, angled toward the red pyramid.
    data.qpos[robotPose] = x * IN;
    data.qpos[robotPose + 1] = y * IN;
    data.qpos.set([Math.cos(yaw / 2), 0, 0, Math.sin(yaw / 2)], robotPose + 3);
    r.loader.place('preload-red', { x: -0.55, y: 0.75, z: 0.015, yawDeg: 0 });
    r.loader.place('blue-1', { x: 0.3, y: 0.5, z: 0.015, yawDeg: 0 });
    r.loader.place('blue-2', { x: 0.4, y: 0.5, z: 0.015, yawDeg: 0 });
    const bagOffset = ROBOHIVE.ramp.foot[0][0] + 5;
    r.loader.place(target, {
      x: (x + bagOffset * Math.cos(yaw)) * IN,
      y: (y + bagOffset * Math.sin(yaw)) * IN,
      z: 0.015, yawDeg: facingDeg + 90,
    });
    const bag = mj.mj_name2id(model, mj.mjtObj.mjOBJ_BODY.value, `bag:${target}`);

    advance(idle, 3.2, () => r.phase === 'running');
    expect(r.phase).toBe('running');
    expect(r.setArmPreset(0, 'L3')).toBe(true);
    advance(idle, 1.9);
    expect(ctrl.armAngle * 180 / Math.PI).toBeGreaterThan(ROBOHIVE_ROUTE.trayArmDeg);
    expect(ctrl.joint('carriage')).toBeGreaterThan(0.95 * ROBOHIVE.slide.travelM);
    advance({ ...idle, leftY: 0.3 }, 1.2);
    advance(idle, 1.8);
    const gap = () => l1FaceY - data.xpos[3 * chassis + 1] / IN + rearX;
    // fire from where it picked the bag up: rear 10-18 in off L1 (the slingshot's range)
    console.log(`robohive match setup ${initialRearGap}: fired with the rear ${gap().toFixed(1)} in off L1`);
    expect(gap()).toBeGreaterThan(10);
    expect(gap()).toBeLessThan(18);
    expect(ctrl.joint('carriage')).toBeGreaterThan(0.95 * ROBOHIVE.slide.travelM);
    expect(data.xpos[3 * bag + 2] / IN).toBeGreaterThan(3);
    expect(r.referee.snapshot().find(({ id }) => id === target)?.touchingRobot).toBe(true);

    advance({ ...idle, eDown: true }, 0.04);
    advance(idle, 0.06);
    expect(ctrl.joint('carriage')).toBeLessThan(0.002);
    advance(idle, 2.7);
    expect(ctrl.joint('carriage')).toBeGreaterThan(0.95 * ROBOHIVE.slide.travelM);
    expect(r.live().score.perBag[target]).toEqual({ goal: 'red-L3', points: 12 });
  } finally {
    r.sim.dispose();
  }
}, 15000);

// The slingshot from the lane south of the red pyramid (the floor-goal lane, robot against the wall, rear toward the
// pyramid): the bag must land on L3 however it sat in the tray and from 12 to 16 in off the pyramid. The bag is picked up
// in open field, then robot + bag are moved together to the shooting spot (a stand-in for driving there).
const quat = (yawDeg: number) => [Math.cos(yawDeg * Math.PI / 360), 0, 0, Math.sin(yawDeg * Math.PI / 360)];
const qmul = (a: number[], b: number[]) => [
  a[0] * b[0] - a[1] * b[1] - a[2] * b[2] - a[3] * b[3], a[0] * b[1] + a[1] * b[0] + a[2] * b[3] - a[3] * b[2],
  a[0] * b[2] - a[1] * b[3] + a[2] * b[0] + a[3] * b[1], a[0] * b[3] + a[1] * b[2] - a[2] * b[1] + a[3] * b[0],
];
async function laneShot(bagYawDeg: number, rearGap: number, headingOffDeg = 0) {
  const r = new MatchRunner();
  const setup = defaultSetup('teamwork-solo');
  setup.robots[0].robot = 'robohive';
  setup.loader = 'manual';
  await r.start(setup);
  const { model, data, mj } = r.sim;
  const ctrl = r.robots[0].ctrl;
  const chassis = ctrl.bodies.chassis;
  const pose = model.jnt_qposadr[model.body_jntadr[chassis]];
  const advance = (input: DriverInput, seconds: number) => { for (let i = 0; i < Math.ceil(seconds / 0.02); i++) r.frame(0.02, [input]); };
  try {
    const x = -0.70, y = -0.60; // open floor, facing +Y
    data.qpos.set([x, y], pose);
    data.qpos.set(quat(90), pose + 3);
    r.loader.place('preload-red', { x: 0.3, y: -0.75, z: 0.015, yawDeg: 0 });
    r.loader.place('red-1', { x, y: y + (ROBOHIVE.ramp.foot[0][0] + 5) * IN, z: 0.015, yawDeg: 90 + bagYawDeg });
    const bag = mj.mj_name2id(model, mj.mjtObj.mjOBJ_BODY.value, 'bag:red-1');
    const bagPose = model.jnt_qposadr[model.body_jntadr[bag]];
    advance(idle, 3.2);
    expect(r.phase).toBe('running');
    expect(r.setArmPreset(0, 'L3')).toBe(true); // arm up out of the launch path, winds the slingshot
    advance(idle, 2.0);
    advance({ ...idle, leftY: 0.3 }, 1.0);
    advance(idle, 1.4);
    expect(data.xpos[3 * bag + 2] / IN).toBeGreaterThan(3); // up in the tray
    expect(ctrl.joint('carriage')).toBeGreaterThan(0.95 * ROBOHIVE.slide.travelM);

    // move robot + bag rigidly: rear 'rearGap' in off the south face of red L1, its side 0.3 in off the west wall's face
    // (driven along the wall, as a driver lines up the shot)
    const laneX = -(FIELD.length / 2 + PERIMETER.gap) / IN + ROBOHIVE_MEASURED.envelope.y[1] + 0.3;
    const yaw = -90 + headingOffDeg, t = yaw * Math.PI / 180, rear = -ROBOHIVE_MEASURED.envelope.x[0];
    const to = [(laneX + rear * Math.cos(t)) * IN, (15.5 - rearGap + rear * Math.sin(t)) * IN];
    const turn = (yaw - 90) * Math.PI / 180;
    const dx = data.qpos[bagPose] - data.qpos[pose], dy = data.qpos[bagPose + 1] - data.qpos[pose + 1];
    data.qpos[bagPose] = to[0] + dx * Math.cos(turn) - dy * Math.sin(turn);
    data.qpos[bagPose + 1] = to[1] + dx * Math.sin(turn) + dy * Math.cos(turn);
    data.qpos.set(qmul(quat(yaw - 90), Array.from(data.qpos.slice(bagPose + 3, bagPose + 7))), bagPose + 3);
    data.qpos.set(to, pose);
    data.qpos.set(quat(yaw), pose + 3);
    data.qvel.fill(0);
    mj.mj_forward(model, data);
    advance(idle, 0.6);

    advance({ ...idle, eDown: true }, 0.04); // X: fire
    advance(idle, 2.0);
    return { result: r.live().score.perBag['red-1'], shots: ctrl.shots, carriage: ctrl.joint('carriage') };
  } finally {
    r.sim.dispose();
  }
}

it.each([0, 45, 90, 135])('the slingshot lands on L3 with the bag at %i° in the tray, and re-arms itself', async (bagYawDeg) => {
  const shot = await laneShot(bagYawDeg, 14);
  expect(shot.result).toEqual({ goal: 'red-L3', points: 12 });
  expect(shot.shots).toBe(1);
  expect(shot.carriage).toBeGreaterThan(0.95 * ROBOHIVE.slide.travelM);
}, 20000);

it.each([[12, 0], [16, 0], [14, -5], [14, 5]])('the slingshot lands on L3 from %i in off the pyramid, heading off by %i°', async (gap, heading) => {
  expect((await laneShot(45, gap, heading)).result).toEqual({ goal: 'red-L3', points: 12 });
}, 20000);

it('after any shot (no arm preset) the slingshot winds itself back down', async () => {
  const r = new MatchRunner();
  const setup = defaultSetup('teamwork-solo');
  setup.robots[0].robot = 'robohive';
  await r.start(setup);
  const ctrl = r.robots[0].ctrl;
  const advance = (input: DriverInput, seconds: number) => { for (let i = 0; i < Math.ceil(seconds / 0.02); i++) r.frame(0.02, [input]); };
  try {
    advance(idle, 3.2);
    advance({ ...idle, eUp: true }, 1.6); // Z: wind by hand
    expect(ctrl.joint('carriage')).toBeGreaterThan(0.95 * ROBOHIVE.slide.travelM);
    advance({ ...idle, eDown: true }, 0.04); // X: fire
    advance(idle, 0.1);
    expect(ctrl.joint('carriage')).toBeLessThan(0.002);
    expect(ctrl.shots).toBe(1);
    advance(idle, 2.0);
    expect(ctrl.joint('carriage')).toBeGreaterThan(0.95 * ROBOHIVE.slide.travelM);
  } finally {
    r.sim.dispose();
  }
}, 20000);

it.each([
  ...[30, 60, 120].flatMap(fps => [1, -1].map(sign => ({ sign, fps, lane: 29, turn: 0 }))),
  ...[1, -1].map(sign => ({ sign, fps: 60, lane: 24, turn: 0 })),
  ...[1, -1].flatMap(sign => [-5, 5].map(turn => ({ sign, fps: 60, lane: 29, turn }))),
])('STM fires promptly and scores without touching the bar (%j)', async ({ sign, fps, lane, turn }) => {
  const r = new MatchRunner(), setup = defaultSetup('teamwork-solo');
  setup.robots[0].robot = 'robohive';
  setup.loader = 'manual';
  await r.start(setup);
  try {
    const { model, data, mj } = r.sim, robot = r.robots[0], ch = robot.ctrl.bodies.chassis;
    const pose = model.jnt_qposadr[model.body_jntadr[ch]];
    data.qpos.set([sign * 25 * IN, sign * lane * IN], pose);
    data.qpos.set(quat(sign === 1 ? 0 : 180), pose + 3);
    const target = sign === 1 ? 'red-1' : 'blue-1';
    r.loader.place('preload-red', { x: -.7, y: -.22, z: .02, yawDeg: 0 });
    r.loader.place('preload-blue', { x: .65, y: -.1, z: .02, yawDeg: 0 });
    r.loader.place(target, { x: sign * 42 * IN, y: sign * lane * IN, z: .015, yawDeg: 90 });
    const bars = new Set<number>();
    for (let g=0; g<model.ngeom; g++) if ((mj.mj_id2name(model,mj.mjtObj.mjOBJ_GEOM.value,g) ?? '').match(/^field:(barrier-|wall-structure-)/)) bars.add(g);
    while (r.phase === 'countdown') r.frame(.02,[idle]);
    r.setArmPreset(0,'L3');
    for (let i=0;i<100;i++) r.frame(.02,[idle]);
    for (let i=0;i<150 && sign*data.xpos[3*ch]/IN<34;i++) r.frame(.02,[{...idle,leftY:.22}]);
    for (let i=0;i<120;i++) r.frame(.02,[idle]);
    expect(robot.ctrl.loadedSlingshot).toBe(true);
    if (turn) {
      for (let n = 0; n < 15; n++) r.frame(.02, [{ ...idle, leftX: Math.sign(turn) * .22 }]);
      for (let n = 0; n < 15; n++) r.frame(.02, [idle]);
    }
    r.frame(.02,[{...idle,fUp:true}]);
    let contacts=0; let firedAt: number | undefined; let fireX: number | undefined;
    const started = r.elapsed;
    for(let i=0;i<6*fps;i++){
      r.frame(1/fps,[idle]);
      if (firedAt === undefined && robot.ctrl.shots) { firedAt = r.elapsed - started; fireX = sign * data.xpos[3*ch] / IN; }
      const list=data.contact;
      for(let k=0;k<list.size();k++){
        const c=list.get(k)!;
        if ((bars.has(c.geom1)&&robot.geoms.has(c.geom2))||(bars.has(c.geom2)&&robot.geoms.has(c.geom1))) contacts++;
        c.delete?.();
      }
      list.delete?.();
    }
    const bag=mj.mj_name2id(model,mj.mjtObj.mjOBJ_BODY.value,'bag:'+target);
    console.log('STM time',firedAt,'fire x',fireX);
    console.log('STM',sign,'robot',data.xpos[3*ch]/IN,data.xpos[3*ch+1]/IN,'bag',Array.from(data.xpos.slice(3*bag,3*bag+3),v=>Number(v)/IN),'shots',robot.ctrl.shots,'bar',contacts);
    expect(contacts).toBe(0);
    expect(firedAt).toBeDefined();
    expect(firedAt!).toBeLessThan(1.7);
    // Chassis is still on the loading side of field centre when it fires; the rail is at -12 in.
    expect(fireX!).toBeGreaterThan(0);
    expect(robot.ctrl.shots).toBe(1);
    expect(r.live().score.perBag[target]).toEqual({goal:(sign===1?'red':'blue')+'-L3',points:12});
  } finally {r.sim.dispose();}
},30000);
