// Camera modes: free overview (orbit controls), chase cam behind the player's robot, and the driver-station view
// (eye height behind the team's wall, like a real driver).
import * as THREE from 'three';
import type { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { FIELD } from '../types';
import type { Team } from '../modes/setup';

export type CameraMode = 'overview' | 'chase' | 'driver' | 'fpv';
export const CAMERA_MODES: CameraMode[] = ['overview', 'chase', 'driver', 'fpv'];
export const CAMERA_LABEL: Record<CameraMode, string> = { overview: 'Field overview', chase: 'Chase cam', driver: 'Driver station', fpv: 'Robot view' };

export class CameraRig {
  mode: CameraMode = 'overview';
  private chasePos = new THREE.Vector3();
  private chaseLook = new THREE.Vector3();
  private snap = true;
  /** degrees above horizontal for the chase camera (Settings > camera angle) */
  angleDeg = 35;

  constructor(private camera: THREE.PerspectiveCamera, private controls: OrbitControls) {}

  set(mode: CameraMode) {
    this.mode = mode;
    this.snap = true;
    this.controls.enabled = mode === 'overview';
    if (mode === 'overview') {
      this.camera.position.set(-1.9, -2.3, 2.0);
      this.controls.target.set(0, 0, 0.1);
      this.controls.update();
    }
  }

  next() { this.set(CAMERA_MODES[(CAMERA_MODES.indexOf(this.mode) + 1) % CAMERA_MODES.length]); return this.mode; }

  /** call every frame; `robot` is the followed robot's pose, `team` the player's driver station side */
  update(dt: number, robot: { pos: THREE.Vector3; yaw: number } | null, team: Team) {
    if (this.mode === 'overview') { this.controls.update(); return; }
    if (this.mode === 'driver') {
      // Team 1 (red) robot starts on the -Y wall, so its drivers stand beyond it; Team 2 the opposite side
      const s = team === 'red' ? -1 : 1;
      const target = robot ? new THREE.Vector3(robot.pos.x * 0.6, robot.pos.y * 0.6, 0.1) : new THREE.Vector3(0, 0, 0.1);
      this.camera.position.lerp(new THREE.Vector3(0, s * (FIELD.width / 2 + 1.1), 1.35), this.snap ? 1 : 1 - Math.exp(-dt * 4));
      this.chaseLook.lerp(target, this.snap ? 1 : 1 - Math.exp(-dt * 3));
      this.camera.lookAt(this.chaseLook);
      this.snap = false;
      return;
    }
    if (!robot) return;
    const fwd = new THREE.Vector3(Math.cos(robot.yaw), Math.sin(robot.yaw), 0);
    if (this.mode === 'fpv') {
      // on top of the robot, just behind the arm pivot, looking down the intake
      const eye = robot.pos.clone().addScaledVector(fwd, -0.06).add(new THREE.Vector3(0, 0, 0.19));
      this.camera.position.copy(eye);
      this.camera.lookAt(eye.clone().addScaledVector(fwd, 1).add(new THREE.Vector3(0, 0, -0.32)));
      this.snap = false;
      return;
    }
    const back = fwd.clone().negate();
    const a = (Math.max(10, Math.min(80, this.angleDeg)) * Math.PI) / 180, dist = 0.75;
    const want = robot.pos.clone().addScaledVector(back, dist * Math.cos(a)).add(new THREE.Vector3(0, 0, 0.08 + dist * Math.sin(a)));
    const look = robot.pos.clone().addScaledVector(back, -0.35).add(new THREE.Vector3(0, 0, 0.08));
    const k = this.snap ? 1 : 1 - Math.exp(-dt * 6);
    this.chasePos.lerp(want, k);
    this.chaseLook.lerp(look, k);
    this.camera.position.copy(this.chasePos);
    this.camera.lookAt(this.chaseLook);
    this.snap = false;
  }
}
