// Flop's 3D model, built part by part from FLOP_PARTS (src/robots/flopParts.ts), which lists every part placed in VEX's
// official 3D build instructions. VEX IQ parts come from VEX's own CAD (public/models/parts/<part-number>.glb); the few
// parts VEX does not publish CAD for (omni wheels, 2nd-gen Brain/battery, AI Vision Sensor) are simple procedural
// stand-ins shaped after the instruction renders ("proc:*" ids). Every group is authored in the frame of the physics
// body it rides on (src/robots/types.ts), so the renderer only has to copy body poses onto these groups.
import * as THREE from 'three';
import { IN } from '../types';
import { partCopy, preloadParts } from '../render/partLibrary';
import { mergeBodies } from '../render/meshOptimize';
import { FLOP_PHYSICS } from './flopSpec';
import { FLOP_MEASURED, FLOP_PARTS, type FlopPart } from './flopParts';

export interface RobotVisual {
  root: THREE.Group;
  chassis: THREE.Group;
  arm?: THREE.Group;
  wheels: Record<string, THREE.Group>;
  rollers: Record<string, THREE.Group>;
  /** Independent body groups copied directly from compiled physics poses (closed-loop prototypes). */
  mechanisms?: Record<string, THREE.Group>;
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
const mats = new Map<string, THREE.MeshStandardMaterial>();
const mat = (hex: string, roughness = 0.6) => {
  const k = `${hex}/${roughness}`;
  let m = mats.get(k);
  if (!m) { m = new THREE.MeshStandardMaterial({ color: hex, roughness, metalness: 0.02 }); mats.set(k, m); }
  return m;
};

function quatOf(rot: FlopPart['rot']): THREE.Quaternion {
  if (rot.length === 4) return new THREE.Quaternion(rot[0], rot[1], rot[2], rot[3]);
  const qx = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), rot[0] * D2R);
  const qy = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rot[1] * D2R);
  const qz = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), rot[2] * D2R);
  return qz.multiply(qy).multiply(qx);
}

/** Rounded box mesh (sizes in inches) used by the procedural stand-ins. */
function box(sx: number, sy: number, sz: number, colour: string, r = 0.08): THREE.Mesh {
  const g = new THREE.BoxGeometry(sx * IN, sy * IN, sz * IN, 1, 1, 1);
  void r;
  const m = new THREE.Mesh(g, mat(colour));
  m.castShadow = true; m.receiveShadow = true;
  return m;
}

/** 200 mm travel omni wheel (VEX publishes no CAD for it): grey hub, two staggered rows of black rollers. Axle = Y. */
function omniWheel(radius: number, width: number): THREE.Group {
  const g = new THREE.Group();
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.74, radius * 0.74, width * 0.8, 28), mat('#8f9399', 0.5));
  hub.castShadow = true;
  g.add(hub);
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.3, radius * 0.3, width * 0.95, 16), mat('#c9ccd0', 0.5));
  g.add(cap);
  const rollerR = radius * 0.2, rollerLen = radius * 0.55;
  const roll = new THREE.CapsuleGeometry(rollerR, rollerLen - 2 * rollerR, 4, 10);
  for (const [row, off] of [[-1, 0], [1, Math.PI / 8]] as const) {
    for (let k = 0; k < 8; k++) {
      const a = off + (k * Math.PI) / 4;
      const m = new THREE.Mesh(roll, mat('#1d1e20', 0.8));
      const rr = radius - rollerR;
      m.position.set(Math.cos(a) * rr, row * width * 0.24, Math.sin(a) * rr);
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(-Math.sin(a), 0, Math.cos(a)));
      m.castShadow = true;
      g.add(m);
    }
  }
  return g;
}

/** Procedural stand-ins, sized from the instruction renders (inches). Native axes like the VEX parts they replace. */
function procedural(id: string): THREE.Object3D {
  const g = new THREE.Group();
  switch (id) {
    case 'proc:omni200': return omniWheel(1.25 * IN, 0.85 * IN);
    case 'proc:brain2': { // IQ (2nd gen) Brain: dark body, lighter top with the screen strip; long X, screen up (+Z)
      g.add(box(4.6, 2.9, 1.25, '#3f4247'));
      const top = box(4.4, 2.7, 0.12, '#5a5e64'); top.position.z = 0.66 * IN; g.add(top);
      const screen = box(1.9, 0.55, 0.05, '#101215'); screen.position.set(0.4 * IN, 0.6 * IN, 0.74 * IN); g.add(screen);
      for (let k = 0; k < 6; k++) { // port ribs along both long sides
        for (const s of [-1, 1]) { const p = box(0.42, 0.06, 0.55, '#2a2c30'); p.position.set((-1.6 + k * 0.62) * IN, s * 1.46 * IN, -0.1 * IN); g.add(p); }
      }
      return g;
    }
    case 'proc:battery2': { // IQ (2nd gen) battery: dark slab with a lighter end cap; long X
      g.add(box(4.0, 2.3, 0.95, '#2c2e32'));
      const capEnd = box(0.3, 2.1, 0.8, '#55595f'); capEnd.position.x = 2.1 * IN; g.add(capEnd);
      return g;
    }
    case 'proc:aivision': { // AI Vision Sensor: dark body, lens forward (+Z native)
      g.add(box(2.3, 1.1, 1.0, '#3a3d42'));
      const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.26 * IN, 0.26 * IN, 0.12 * IN, 20), mat('#0b0c0e', 0.3));
      lens.rotation.x = Math.PI / 2; lens.position.z = 0.53 * IN; g.add(lens);
      return g;
    }
    case 'proc:motor2': { // IQ (2nd gen) Smart Motor: grey body, darker shaft face; footprint like the 1st-gen CAD
      g.add(box(2.24, 1.99, 0.99, '#6e7278'));
      const face = box(2.0, 1.8, 0.06, '#3b3e43'); face.position.z = 0.5 * IN; g.add(face);
      return g;
    }
    default: throw new Error(`unknown procedural part ${id}`);
  }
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
      obj = procedural(p.part);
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
