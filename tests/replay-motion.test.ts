import { describe, expect, it } from 'vitest';
import { PerspectiveCamera, Vector3 } from 'three';
import type { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { ReplayBuffer, ReplayPlayer, type ReplayFrame } from '../src/modes/replay';
import { CameraRig, type CameraMode } from '../src/render/cameras';

function pose(time: number, x: number, yaw = 0, score = 0): ReplayFrame {
  return {
    time,
    score,
    phase: score ? 'judged' : 'practice',
    xpos: [x, 0, 0],
    xquat: [Math.cos(yaw / 2), 0, 0, Math.sin(yaw / 2)],
    qpos: [x * 100],
  };
}

describe('continuous replay', () => {
  it('blends real sample times, preserves full roller turns and takes the short arc across ±π', () => {
    const a = pose(3, 0, Math.PI - 0.1);
    const b = pose(3.05, 0.2, -Math.PI + 0.1, 10);
    const player = new ReplayPlayer([a, b]);
    expect(player.tick(1).frame).toBe(a);
    const middle = player.tick(0.025);
    expect(middle.frame.xpos[0]).toBeCloseTo(0.1);
    expect(middle.frame.qpos[0]).toBeCloseTo(10);
    expect(middle.frame.xquat[0]).toBeCloseTo(0);
    expect(middle.frame.xquat[3]).toBeCloseTo(1);
    expect(middle.frame.score).toBe(0);
    expect(middle.frame.phase).toBe('practice');
    expect(player.tick(0.01).frame).toBe(middle.frame);
    expect(a.xpos[0]).toBe(0);
    expect(b.qpos[0]).toBe(20);
    expect(player.tick(1)).toMatchObject({ index: 1, frame: b, playing: false });
  });

  it('handles a sign-flipped quaternion and holds a teleported body without freezing other poses', () => {
    const a = pose(0, 0);
    const b = pose(0.04, 0.2, 2 * Math.PI);
    a.xpos = [...Array.from(a.xpos), -1, 0, 0];
    a.xquat = [...Array.from(a.xquat), 1, 0, 0, 0];
    b.xpos = [...Array.from(b.xpos), 1, 0, 0];
    b.xquat = [...Array.from(b.xquat), 0, 1, 0, 0];
    const player = new ReplayPlayer([a, b]);
    player.seek(0.02);
    const { frame } = player.tick(0);
    expect(frame.xpos[0]).toBeCloseTo(0.1);
    expect(frame.xquat[0]).toBeCloseTo(1);
    expect(frame.xpos[3]).toBe(-1);
    expect(frame.xquat[4]).toBe(1);
    player.seek(1);
    expect(player.tick(0).frame).toBe(b);
  });

  it('holds on pause and seek, resolves coincident final scores and restarts at the first exact frame', () => {
    const frames = [pose(5, 0), pose(5.04, 0.1), pose(5.04, 0.1, 0, 5)];
    const player = new ReplayPlayer(frames);
    player.seek(99);
    expect(player.tick(1).frame).toBe(frames[2]);
    player.toggle();
    expect(player.tick(1)).toEqual({ frame: frames[0], index: 0, playing: true, seek: true });
    player.tick(0.015);
    player.toggle();
    expect(player.tick(1)).toMatchObject({ frame: { time: 5.015 }, playing: false, seek: false });
    player.seek(5.01);
    expect(player.tick(2)).toMatchObject({ frame: { time: 5.01 }, playing: false, seek: true });
    expect(player.tick(2).seek).toBe(false);
    player.seek(-1);
    expect(player.tick(0).frame).toBe(frames[0]);
  });

  it('avoids a burst of catch-up snapshots after a slow frame', () => {
    const tape = new ReplayBuffer();
    for (const time of [0, 0.21, 0.22, 0.23, 0.24, 0.25]) tape.capture(pose(time, 0), time, 0, 'practice');
    expect(tape.recent().map((f) => f.time)).toEqual([0, 0.21, 0.25]);
  });
});

function follow(mode: CameraMode) {
  const camera = new PerspectiveCamera();
  camera.up.set(0, 0, 1);
  const controls = { target: new Vector3(), update() {} } as unknown as OrbitControls;
  const rig = new CameraRig(camera, controls);
  rig.set(mode);
  return { rig, camera };
}

describe('camera motion', () => {
  const a = { pos: new Vector3(0, 0, 0.05), yaw: Math.PI - 0.05 };
  const b = { pos: new Vector3(0.25, -0.2, 0.1), yaw: -Math.PI + 0.05 };

  it.each(['red', 'blue'] as const)('keeps the XG basket, flight and %s L3 in the drill view', side => {
    const camera = new PerspectiveCamera(45, 1.6);
    camera.up.set(0, 0, 1);
    const target = new Vector3();
    const controls = { target, update: () => camera.lookAt(target) } as unknown as OrbitControls;
    const rig = new CameraRig(camera, controls);
    rig.set('overview', side);
    const sign = side === 'red' ? 1 : -1;
    for (const aspect of [1.6, 1.2, .75]) {
      camera.aspect = aspect;
      rig.update(1 / 60, null, side);
      camera.updateMatrixWorld();
      for (const [y, height] of [[-2.75, 10], [14, 25], [31.75, 8.5]]) {
        const screen = new Vector3(-43.6 * sign, y * sign, height).multiplyScalar(.0254).project(camera);
        expect(Math.abs(screen.x)).toBeLessThan(.7);
        expect(Math.abs(screen.y)).toBeLessThan(.8);
      }
    }
    rig.set('overview');
    const normal = follow('overview');
    normal.camera.aspect = camera.aspect;
    normal.rig.set('overview');
    expect(camera.position.distanceTo(normal.camera.position)).toBeLessThan(1e-9);
    expect(camera.fov).toBeCloseTo(normal.camera.fov);
  });

  it.each(['driver', 'fpv', 'chase'] as const)(
    'keeps a paused %s shot still and discards stale tracking on seek',
    (mode) => {
      const { rig, camera } = follow(mode);
      rig.update(0, a, 'red');
      rig.update(0.01, b, 'red');
      const before = camera.matrix.clone().compose(camera.position, camera.quaternion, camera.scale);
      rig.update(0, b, 'red');
      camera.updateMatrix();
      expect(camera.matrix.equals(before)).toBe(true);
      rig.update(0, b, 'red', true);
      const fresh = follow(mode);
      fresh.rig.update(0, b, 'red');
      expect(camera.position.distanceTo(fresh.camera.position)).toBeLessThan(1e-9);
      expect(camera.quaternion.angleTo(fresh.camera.quaternion)).toBeLessThan(1e-6);
    }
  );

  it('follows through the yaw wrap without swinging around the robot', () => {
    const { rig, camera } = follow('chase');
    rig.update(0, a, 'red');
    const before = camera.position.clone();
    rig.update(1 / 60, { ...a, yaw: b.yaw }, 'red');
    expect(camera.position.distanceTo(before)).toBeLessThan(0.05);
  });
});
