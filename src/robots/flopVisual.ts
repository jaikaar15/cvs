// Flop's 3D model, built part by part from FLOP_PARTS (src/robots/flopParts.ts), which lists every part placed in VEX's
// official 3D build instructions. VEX IQ parts come from VEX's own CAD (public/models/parts/<part-number>.glb); the few
// parts VEX does not publish CAD for (omni wheels, 2nd-gen Brain/battery, AI Vision Sensor) are procedural
// stand-ins shaped after the instruction renders ("proc:*" ids). Every group is authored in the frame of the physics
// body it rides on (src/robots/types.ts), so the renderer only has to copy body poses onto these groups.
import * as THREE from 'three';
import { IN } from '../types';
import { procedural } from './iqHardware';
import { partCopy, preloadParts, rotQuat } from '../render/partLibrary';
import { mergeBodies } from '../render/meshOptimize';
import { FLOP_PHYSICS } from './flopSpec';
import { FLOP_MEASURED, FLOP_PARTS, type FlopPart } from './flopParts';

export interface RobotVisual {
  root: THREE.Group;
  chassis: THREE.Group;
  arm?: THREE.Group;
  wheels: Record<string, THREE.Group>;
  rollers: Record<string, THREE.Group>;
  /**
   * Where each moving part mounts on the real robot (metres, from the instructions). When present, the renderer
   * poses the model from the chassis pose + joint angles using these mounts, so the model always holds together
   * even if the physics geometry differs slightly.
   */
  /**
   * Generic rig (robots with linkages/slides/conveyors): called every frame with every robot joint's position keyed
   * by its name after `robot:<id>:` (e.g. 'arm', 'cradle', 'carriage', 'wheel:lf', 'roller:c1'); the visual poses its
   * own groups relative to `chassis`. The renderer still places `chassis` from the physics body pose.
   */
  poseJoints?(q: Record<string, number>): void;
  mounts?: {
    pivot: THREE.Vector3;                                   // arm axle, chassis frame
    wheels: Record<string, THREE.Vector3>;                  // wheel centres, chassis frame
    rollers: Record<string, { on: 'arm' | 'chassis'; pos: THREE.Vector3 }>;
  };
}

const D2R = Math.PI / 180;
function quatOf(rot: FlopPart['rot']): THREE.Quaternion {
  return rot.length === 4 ? new THREE.Quaternion(...rot) : rotQuat(...rot);
}

export async function buildFlopVisual(): Promise<RobotVisual> {
  await preloadParts(FLOP_PARTS.filter((p) => !p.part.startsWith('proc:')).map((p) => p.part));
  const root = new THREE.Group();
  root.name = 'robot:flop';
  const chassis = new THREE.Group(); chassis.name = 'flop:chassis';
  const arm = new THREE.Group(); arm.name = 'flop:arm';
  root.add(chassis, arm);
  const wheels: Record<string, THREE.Group> = {};
  const rollers: Record<string, THREE.Group> = {};
  for (const w of FLOP_PHYSICS.wheels) { const g = new THREE.Group(); g.name = `flop:wheel:${w.name}`; root.add(g); wheels[w.name] = g; }
  for (const r of FLOP_PHYSICS.rollers) { const g = new THREE.Group(); g.name = `flop:roller:${r.name}`; root.add(g); rollers[r.name] = g; }

  const groupFor = (body: FlopPart['body']): THREE.Group => {
    if (body === 'chassis') return chassis;
    if (body === 'arm') return arm;
    const [kind, name] = body.split(':');
    const rec = kind === 'wheel' ? wheels : rollers;
    if (!rec[name]) { const g = new THREE.Group(); g.name = `flop:${body}`; root.add(g); rec[name] = g; }
    return rec[name];
  };

  await Promise.all(FLOP_PARTS.map(async (p) => {
    const pos: [number, number, number] = [p.pos[0] * IN, p.pos[1] * IN, p.pos[2] * IN];
    const q = quatOf(p.rot);
    let obj: THREE.Object3D;
    if (p.part.startsWith('proc:')) {
      obj = procedural(p);
      obj.position.set(...pos);
      obj.quaternion.copy(q);
      obj.name = `part:${p.part}`;
    } else {
      obj = await partCopy(p.part, pos, q, p.colour);
    }
    obj.userData.step = p.step;
    groupFor(p.body).add(obj);
  }));

  await mergeBodies([chassis, arm, ...Object.values(wheels), ...Object.values(rollers)]);
  const mounts: NonNullable<RobotVisual['mounts']> = {
    pivot: v3(FLOP_MEASURED.pivot),
    wheels: Object.fromEntries(Object.entries(FLOP_MEASURED.wheels).map(([n, p]) => [n, v3(p)])),
    rollers: Object.fromEntries(Object.entries(FLOP_MEASURED.rollers).map(([n, r]) => [n, { on: 'arm' as const, pos: v3(r.pos) }])),
  };
  return { root, chassis, arm, wheels, rollers, mounts };
}

const M = FLOP_MEASURED;
const v3 = (p: readonly number[]) => new THREE.Vector3(p[0] * IN, p[1] * IN, p[2] * IN);

/**
 * Place a robot visual in its stowed pose (no physics): chassis at (x, y, yaw), arm and rollers at angle 0.
 * Uses the geometry measured from the instructions (FLOP_MEASURED), so the stowed model matches the build exactly.
 */
export function placeStowed(v: RobotVisual, x: number, y: number, yawDeg: number) {
  const base = new THREE.Matrix4().compose(new THREE.Vector3(x, y, 0), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), yawDeg * D2R), new THREE.Vector3(1, 1, 1));
  const put = (g: THREE.Object3D, local: THREE.Matrix4) => { g.matrixAutoUpdate = true; local.premultiply(base).decompose(g.position, g.quaternion, g.scale); };
  put(v.chassis, new THREE.Matrix4());
  const pivot = new THREE.Matrix4().setPosition(v3(M.pivot));
  if (v.arm) put(v.arm, pivot.clone());
  for (const [name, g] of Object.entries(v.wheels)) {
    const w = M.wheels[name as keyof typeof M.wheels];
    if (w) put(g, new THREE.Matrix4().setPosition(v3(w)));
  }
  for (const [name, g] of Object.entries(v.rollers)) {
    const r = M.rollers[name as keyof typeof M.rollers];
    if (r) put(g, pivot.clone().multiply(new THREE.Matrix4().setPosition(v3(r.pos))));
    else g.visible = false;
  }
}
