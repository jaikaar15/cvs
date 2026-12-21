// All camera positions are in metres, Z up. The tactical view uses the same
// field orientation as the Strategy Board (red pyramid on the upper left).
import * as THREE from 'three';
import type { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { FIELD, IN } from '../types';
import type { Team } from '../modes/setup';
import { LOAD_TABLES } from '../game/loader';
import { PERIMETER } from '../game/field';

export type CameraMode = 'overview' | 'chase' | 'driver' | 'fpv' | 'top';
export const CAMERA_MODES: CameraMode[] = ['overview', 'chase', 'driver', 'fpv', 'top'];
export const CAMERA_LABEL: Record<CameraMode, string> = {
  overview: 'Field overview', chase: 'Chase cam', driver: 'Driver station', fpv: 'Robot view', top: 'Tactical overhead',
};

type Target = { pos: THREE.Vector3; yaw: number; robot?: string };
const Z = new THREE.Vector3(0, 0, 1);
const deg = THREE.MathUtils.degToRad;

// Include the outside edges of both load tables, the tall backstops, and
// the perimeter. A circle enclosing the arena wastes space on wider screens.
const limits: THREE.Vector3[] = [];
const edge = PERIMETER.thick + PERIMETER.gap;
for (const sign of [-1, 1]) {
  for (const end of [-1, 1]) {
    const x = sign * (FIELD.length / 2 + edge), y = end * (FIELD.width / 2 + edge);
    limits.push(new THREE.Vector3(x, y, 0), new THREE.Vector3(x, y, sign === -end ? 10 * IN : PERIMETER.height));
  }
  const table = LOAD_TABLES[sign < 0 ? 'blue' : 'red'];
  for (const x of [table.min[0], table.max[0]]) for (const y of [table.min[1], table.max[1]]) {
    limits.push(new THREE.Vector3(x, y, 0), new THREE.Vector3(x, y, table.z + 1.1 * IN));
  }
}

/** Fit the perspective frustum around the field. Shift the gaze toward the near
 * edge to centre the projected outline. Keeping the eye below the lighting rig
 * also avoids trusses across the top of the view on portrait screens. */
function frameField(camera: THREE.PerspectiveCamera, controls: OrbitControls, top: boolean) {
  const aspect = camera.aspect;
  const pitch = deg(top ? 90 : 43);
  const yaw = deg(top ? 0 : aspect < .94 ? 84 : 17);
  const right = new THREE.Vector3(Math.cos(yaw), -Math.sin(yaw), 0);
  const behind = new THREE.Vector3(-Math.sin(yaw) * Math.cos(pitch), -Math.cos(yaw) * Math.cos(pitch), Math.sin(pitch));
  const up = new THREE.Vector3().crossVectors(behind, right);
  const distance = top ? 3.65 : 3.8;
  // For projected slope k, a centre c fits point p if |p - c| <= k * depth.
  // Each pair supplies a lower bound on k. Evaluate only on mode/size changes.
  function fit(axis: THREE.Vector3, margin: number) {
    const points = limits.map(p => ({ value: p.dot(axis), depth: distance - p.dot(behind) }));
    let slope = 0, centre = 0;
    for (const a of points) for (const b of points) {
      const k = (a.value - b.value) / (a.depth + b.depth);
      if (k > slope) { slope = k; centre = a.value - k * a.depth; }
    }
    return { centre, slope: slope / margin };
  }
  const horizontal = fit(right, aspect < 1.1 ? .92 : .87);
  const vertical = fit(up, .79);
  const scale = Math.max(horizontal.slope / aspect, vertical.slope);
  camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(scale));
  const target = controls.target.copy(right).multiplyScalar(horizontal.centre).addScaledVector(up, vertical.centre);
  camera.position.copy(target).addScaledVector(behind, distance);
  // Place the pivot near the playing surface so orbiting keeps it in view.
  target.addScaledVector(behind, (.07 - target.z) / behind.z);
  if (top) {
    camera.quaternion.identity();
  } else {
    controls.update();
  }
  camera.updateProjectionMatrix();
}

export class CameraRig {
  mode: CameraMode = 'overview';
  private focus = new THREE.Vector3();
  private point = new THREE.Vector3();
  private forward = new THREE.Vector3();
  private heading = 0;
  private snap = true;
  private aspect = -1;
  private xgLane?: Team;
  /** Degrees above horizontal for the chase camera (Settings > Camera angle). */
  angleDeg = 35;

  constructor(private camera: THREE.PerspectiveCamera, private controls: OrbitControls) {
    controls.minDistance = .14;
    controls.maxTargetRadius = 1.8;
    controls.screenSpacePanning = false;
  }

  set(mode: CameraMode, xgLane?: Team) {
    // Discard outstanding pan/orbit inertia before resetting to the home pose.
    if (this.mode === 'overview' && this.controls.enableDamping) {
      this.controls.enableDamping = false;
      this.controls.update();
      this.controls.enableDamping = true;
    }
    this.mode = mode;
    this.xgLane = xgLane;
    this.snap = true;
    this.controls.enabled = mode === 'overview';
    this.fit();
  }

  private fit() {
    this.aspect = this.camera.aspect;
    // Frame the whole shot in the dedicated drill. The field overview puts
    // the red goal under the coach. Orbit and Home still work normally.
    if (this.mode === 'overview' && this.xgLane) {
      const side = this.xgLane === 'red' ? 1 : -1;
      this.controls.target.set(-43.6 * IN * side, 12 * IN * side, .22);
      this.camera.position.set(-1.38 * side, -.79 * side, 1.14).add(this.controls.target);
      this.camera.fov = Math.min(95, Math.max(38, THREE.MathUtils.radToDeg(2 * Math.atan(.47 / this.aspect))));
      this.camera.updateProjectionMatrix();
      this.controls.update();
      return;
    }
    if (this.mode === 'overview' || this.mode === 'top') {
      frameField(this.camera, this.controls, this.mode === 'top');
      return;
    }
    // Keep a usable horizontal viewing angle even on a narrow display.
    const fov = this.mode === 'driver' ? 56 : this.mode === 'chase' ? 54 : 76;
    this.camera.fov = Math.min(102, Math.max(fov, THREE.MathUtils.radToDeg(2 * Math.atan(.64 / this.aspect))));
    this.camera.updateProjectionMatrix();
  }

  next() {
    this.set(CAMERA_MODES[(CAMERA_MODES.indexOf(this.mode) + 1) % CAMERA_MODES.length]);
    return this.mode;
  }

  update(dt: number, robot: Target | null, team: Team, seek = false) {
    if (this.aspect !== this.camera.aspect) this.fit();
    if (this.mode === 'overview') {
      // OrbitControls applies damping per update, even on high-refresh displays.
      // Keep manual inspection available while the replay clock is stopped.
      const damping = this.controls.dampingFactor;
      if (dt > 0 && this.controls.enableDamping) this.controls.dampingFactor = 1 - (1 - damping) ** (dt * 60);
      this.controls.update(dt);
      this.controls.dampingFactor = damping;
      return;
    }
    if (this.mode === 'top') return;
    // A seek, reset, or long stall invalidates the previous follow target.
    // With dt=0 an ordinary pause keeps the composition exactly still.
    if (seek || dt > .25) this.snap = true;
    const { camera, point, forward, focus } = this;
    if (this.mode === 'driver') {
      // Drivers stand at a fixed eye height. Let their gaze follow the robot.
      camera.position.set(0, (team === 'red' ? -1 : 1) * (FIELD.width / 2 + 1.1), 1.35);
      point.set((robot?.pos.x ?? 0) * .57, (robot?.pos.y ?? 0) * .57, .1);
      focus.lerp(point, this.snap ? 1 : 1 - Math.exp(-dt * 4));
      camera.lookAt(focus);
    } else if (robot) {
      if (this.mode === 'fpv') {
        // Individual virtual mounts clear the stowed arm and conveyor.
        const height = robot.robot === 'flop' ? .19 : robot.robot === 'xg' ? .43 : .415;
        const offset = robot.robot === 'flop' ? -.055 : .106;
        forward.set(Math.cos(robot.yaw), Math.sin(robot.yaw), 0);
        // Isolate small wheel/contact vibrations without adding yaw or input lag.
        focus.z += (robot.pos.z - focus.z) * (this.snap ? 1 : 1 - Math.exp(-dt * 22));
        camera.position.set(robot.pos.x, robot.pos.y, focus.z + height).addScaledVector(forward, offset);
        camera.lookAt(point.copy(camera.position).add(forward).addScaledVector(Z, -.51));
      } else {
        // Interpolate the heading on the circle. Blending Cartesian eye
        // positions would pull the camera through the chassis on fast turns.
        const snap = this.snap || focus.distanceToSquared(robot.pos) > .36;
        const turn = robot.yaw - this.heading;
        const delta = Math.atan2(Math.sin(turn), Math.cos(turn));
        // Catch up faster through rapid spins, with gentle damping near centre.
        const response = 9 + 13 * Math.abs(delta);
        this.heading = snap ? robot.yaw : this.heading + delta * (1 - Math.exp(-dt * response));
        focus.lerp(robot.pos, snap ? 1 : 1 - Math.exp(-dt * 14));
        forward.set(Math.cos(this.heading), Math.sin(this.heading), 0);
        const angle = deg(THREE.MathUtils.clamp(this.angleDeg, 10, 80));
        const distance = robot.robot === 'flop' ? .81 : .96;
        camera.position.copy(focus).addScaledVector(forward, -distance * Math.cos(angle))
          .addScaledVector(Z, .103 + distance * Math.sin(angle));
        camera.lookAt(point.copy(focus).addScaledVector(forward, .29).addScaledVector(Z, .103));
      }
    } else return;
    this.snap = false;
  }
}
