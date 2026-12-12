// XG Bot's 3D model: the user's Blender build (xgbotvexiq/blender/xgbot_robot.blend, VEX IQ CAD parts) exported by
// scripts/xg-model/export.py to public/models/xg/xgbot.glb, rigged from the same joint data as the physics
// (xgModel.json). The glTF keeps the build's `body_<name>` nodes (all at identity = the build pose: claw on the floor
// at rest, catapult cocked, gate across), each part parented to its body; every body is posed here as a rotation
// about its own pivot (or a slide along its axis) relative to its parent, exactly like the build's kit.
//
// poseJoints(q) keys (physics joints after `robot:<id>:`): wheel:lf/lb/rf/rb, arm, jawL, jawR, cata, gate.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { IN } from '../types';
import { simplifyPart, mergeBodies } from '../render/meshOptimize';
import { modelDetail } from '../render/partLibrary';
import type { RobotVisual } from './flopVisual';
import XG from './xgModel.json';
import { XG_ARM_SWEEP, xgGateAngle } from './xgSpec';

type Body = { parent: string | null; joint: string; origin: number[]; axis: number[] };
const BODIES = XG.bodies as Record<string, Body>;
const D2R = Math.PI / 180;
const v3 = (p: readonly number[], s = 1) => new THREE.Vector3(p[0] * s, p[1] * s, p[2] * s);

let template: Promise<THREE.Group> | undefined;
let templateDetail = '';

/** Load + convert to metres + simplify once per detail level; each robot gets a clone. */
async function load(): Promise<THREE.Group> {
  const detail = modelDetail();
  if (!template || templateDetail !== detail) {
    templateDetail = detail;
    template = new GLTFLoader().loadAsync(`${import.meta.env.BASE_URL}models/xg/xgbot.glb`).then(async (gltf) => {
      const root = gltf.scene;
      // the export keeps Blender units (inches): scale every node position and each shared geometry once
      root.traverse((o) => o.position.multiplyScalar(IN));
      const done = new Map<THREE.BufferGeometry, THREE.BufferGeometry>();
      const meshes: THREE.Mesh[] = [];
      root.traverse((o) => { if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh); });
      for (const m of meshes) {
        let g = done.get(m.geometry);
        if (!g) {
          const src = m.geometry;
          src.scale(IN, IN, IN);
          g = await simplifyPart(src, detail);
          done.set(src, g);
        }
        m.geometry = g;
        m.castShadow = m.receiveShadow = true;
      }
      return root;
    });
  }
  return (await template).clone(true);
}

/** pivot matrix: translate(origin) * R(axis, angle) * translate(-origin), metres */
function hinge(out: THREE.Matrix4, origin: THREE.Vector3, axis: THREE.Vector3, angle: number) {
  const r = new THREE.Matrix4().makeRotationAxis(axis, angle);
  return out.makeTranslation(origin.x, origin.y, origin.z).multiply(r).multiply(new THREE.Matrix4().makeTranslation(-origin.x, -origin.y, -origin.z));
}

export async function buildXgVisual(): Promise<RobotVisual> {
  const model = await load();
  const root = new THREE.Group(); root.name = 'robot:xg';
  const chassis = new THREE.Group(); chassis.name = 'xg:chassis';
  root.add(chassis);
  const nodes = new Map<string, THREE.Object3D>();
  model.traverse((o) => { if (o.name.startsWith('body_')) nodes.set(o.name.slice(5), o); });
  const top = nodes.get('chassis');
  if (!top) throw new Error('xgbot.glb: no body_chassis node');
  chassis.add(top);
  for (const n of nodes.values()) n.matrixAutoUpdate = false;

  // rubber bands (tail on the catapult -> anchor under the pivot) and the winch rope, stretched each frame
  const bandMat = new THREE.MeshStandardMaterial({ color: '#e0702a', roughness: 0.7 });
  const ropeMat = new THREE.MeshStandardMaterial({ color: '#f2f2ee', roughness: 0.8 });
  const unit = new THREE.CylinderGeometry(1, 1, 1, 8, 1);
  const strand = (mat: THREE.Material, r: number) => {
    const mesh = new THREE.Mesh(unit, mat); mesh.matrixAutoUpdate = false; mesh.castShadow = true; top.add(mesh);
    return { mesh, r };
  };
  const bands = [0.55, -0.55].map((y) => ({ ...strand(bandMat, 0.05 * IN), y }));
  const rope = strand(ropeMat, 0.035 * IN);

  // merge each body's parts into one mesh per material (bands/rope stay separate)
  await mergeBodies([...nodes.values()], new Set([...bands.map((b) => b.mesh), rope.mesh]));

  // joint data in metres
  const body = (n: string) => ({ node: nodes.get(n), o: v3(BODIES[n].origin, IN), a: v3(BODIES[n].axis) });
  const B = Object.fromEntries(Object.keys(BODIES).map((n) => [n, body(n)]));
  const claw = XG.claw, gate = XG.gate, cata = XG.cata;
  const m = v3(claw.m);
  const linkage = Object.fromEntries((['L', 'R'] as const).map((side) => {
    const g = claw.geo[side];
    return [side, { s: g.s, L0: v3(g.L0), Bp: v3(g.B), R0: v3(g.R), w0: v3(g.w0), e0: g.e0 }];
  })) as Record<'L' | 'R', { s: number; L0: THREE.Vector3; Bp: THREE.Vector3; R0: THREE.Vector3; w0: THREE.Vector3; e0: number }>;
  const tmp = new THREE.Vector3(), tmp2 = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), qb = new THREE.Quaternion(), sc = new THREE.Vector3();
  const tail = v3(cata.tail, IN), anchor = v3(cata.bandAnchor, IN), attach = v3(cata.ropeAttach, IN), spool = v3(cata.winch, IN);

  const set = (name: string, angle: number) => {
    const b = B[name];
    if (!b?.node) return;
    if (BODIES[name].joint === 'prismatic') b.node.matrix.makeTranslation(b.a.x * angle, b.a.y * angle, b.a.z * angle);
    else hinge(b.node.matrix, b.o, b.a, angle);
  };
  const stretch = (mesh: THREE.Mesh, a: THREE.Vector3, c: THREE.Vector3, r: number) => {
    tmp.subVectors(c, a);
    const l = Math.max(tmp.length(), 1e-6);
    qb.setFromUnitVectors(up, tmp.multiplyScalar(1 / l));
    mesh.matrix.compose(tmp2.addVectors(a, c).multiplyScalar(0.5), qb, sc.set(r, l, r));
  };

  function poseJoints(q: Record<string, number>) {
    const j = (k: string) => q[k] ?? 0;
    // wheels (+ = forward about +Y in the build) and their 12T -> 36T motor gears
    for (const n of ['LF', 'LB', 'RF', 'RB']) {
      const w = j(`wheel:${n.toLowerCase()}`);
      set(`wheel_${n}`, w);
      set(`drivemotor_${n}`, -w / 3);
    }
    // claw flip arm: physics 0 = drop pose (design 145), -190 = floor (design -45, the build pose)
    const armBuild = -(j('arm') + XG_ARM_SWEEP * D2R); // build value: rotation about +Y = design-rest minus angle
    set('clawarm', armBuild);
    // PTO: diff-1 drives the arm through 36T:36T and 16T -> 32T chain; housings, motors and the output follow along
    const out = 2 * armBuild;
    set('clawout', out); set('house1', -out); set('motorA', -out); set('motorB', -out);
    // jaws + their cylinders (the build's claw_mode linkage)
    for (const side of ['L', 'R'] as const) {
      const g = linkage[side], phi = j(`jaw${side}`);
      set(`jaw${side}`, phi);
      tmp.copy(g.R0).sub(g.L0).applyAxisAngle(tmp2.copy(m).multiplyScalar(g.s), phi).add(g.L0); // rod end R
      const w = tmp.clone().sub(g.Bp);
      const len = w.length(); w.normalize();
      const ang = Math.atan2(tmp2.crossVectors(g.w0, w).dot(m), g.w0.dot(w));
      set(`clawcyl${side}`, ang);
      set(`clawrod${side}`, (len - 2.0 - g.e0) * IN);
    }
    // catapult: physics 0 = cocked (the build pose); + about +Y in both
    const c = j('cata');
    set('cata', c);
    // winch spool pays out as the catapult rises; diff-2 housing and clutch follow
    const wind = -c * 7.2 / cata.spoolR * (36 / 48);
    set('winch', wind); set('house2', -wind); set('clutchS', wind); set('d2L', -wind); set('d2R', -wind);
    // gate (joint 0 = across) and its cylinder
    const gphi = j('gate') - Math.PI / 2; // build: phi = -90 deg across
    set('gate', j('gate'));
    const G0 = v3(gate.G0), Bc = v3(gate.B);
    const Q = new THREE.Vector3(G0.x - Math.cos(gphi), G0.y - Math.sin(gphi), 0);
    const wq = Q.clone().sub(Bc);
    set('blkcyl', Math.atan2(wq.y, wq.x) - gate.psi0);
    set('blkrod', (wq.length() - 2.0 - gate.e0) * IN);
    // bands + rope in the chassis frame (the catapult turns about its pivot)
    const cataM = B.cata.node!.matrix;
    for (const band of bands) {
      stretch(band.mesh, tmp.copy(tail).setY(band.y * IN).applyMatrix4(cataM).clone(), tmp2.copy(anchor).setY(band.y * IN).clone(), band.r);
    }
    stretch(rope.mesh, attach.clone().applyMatrix4(cataM), spool.clone().setZ(spool.z + cata.spoolR * IN), rope.r);
    for (const n of nodes.values()) n.matrixWorldNeedsUpdate = true;
    for (const s of [...bands.map((b) => b.mesh), rope.mesh]) s.matrixWorldNeedsUpdate = true;
  }
  poseJoints({});
  void xgGateAngle; // the physics gate range comes from the same linkage
  return { root, chassis, wheels: {}, rollers: {}, poseJoints };
}
