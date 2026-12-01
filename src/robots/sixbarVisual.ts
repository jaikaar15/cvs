// Deliberately simple prototype geometry, shared with the collision specification.
// Do not present these estimated boxes as measured VEX CAD or animate closed-loop angles.
import * as THREE from 'three';
import type { RobotVisual } from './flopVisual';
import type { BoxDef, V3 } from './types';
import { SIXBAR_PHYSICS as spec } from './sixbarSpec';

const structure = new THREE.MeshStandardMaterial({ color: 0x6099d9, roughness: .65 });
const rubber = new THREE.MeshStandardMaterial({ color: 0x333840, roughness: .9 });
const plate = new THREE.MeshStandardMaterial({ color: 0xb3c2d4, roughness: .6 });
const DEG = Math.PI / 180;

export async function buildSixbarVisual(): Promise<RobotVisual> {
  const root = new THREE.Group(), chassis = new THREE.Group();
  root.name = 'robot:sixbar'; root.add(chassis);
  const groups: Record<string, THREE.Group> = { chassis };
  const poses: { group: THREE.Group; joint: string; axis: THREE.Vector3; base: THREE.Quaternion }[] = [];
  function body(name: string, parent: string, pos: V3, pitch = 0, axis?: V3) {
    const g = new THREE.Group(); g.name = `sixbar:${name}`; g.position.set(...pos);
    g.rotation.y = pitch * DEG; groups[parent].add(g); groups[name] = g;
    if (axis) poses.push({ group: g, joint: name, axis: new THREE.Vector3(...axis), base: g.quaternion.clone() });
    return g;
  }
  function boxes(g: THREE.Group, definitions: BoxDef[], material = structure) {
    for (const b of definitions) {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(...b.half.map(n => n * 2) as V3), material);
      mesh.position.set(...b.pos); mesh.rotation.y = (b.pitch ?? 0) * DEG;
      mesh.castShadow = mesh.receiveShadow = true; g.add(mesh);
    }
  }
  boxes(chassis, spec.chassis.boxes);
  const a = spec.arm!;
  const arm = body('arm', 'chassis', a.pivot, 0, a.axis ?? [0, -1, 0]); boxes(arm, a.boxes);
  for (const m of spec.mechanisms!) {
    const g = body(m.name, m.parent, m.pos, m.pitch, m.joint?.axis ?? [0, -1, 0]);
    boxes(g, m.boxes, m.surface === 'plastic' ? plate : structure);
  }
  function cylinder(g: THREE.Group, radius: number, length: number) {
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, length, 24), rubber);
    mesh.castShadow = mesh.receiveShadow = true; g.add(mesh);
  }
  const wheels: RobotVisual['wheels'] = {}, rollers: RobotVisual['rollers'] = {};
  for (const w of spec.wheels) {
    const g = body(`wheel:${w.name}`, 'chassis', w.pos, 0, [0, 1, 0]);
    cylinder(g, w.radius, w.width); wheels[w.name] = g;
  }
  for (const r of spec.rollers) {
    const g = body(`roller:${r.name}`, r.on, r.pos, 0, [0, 1, 0]);
    cylinder(g, r.radius, r.length); rollers[r.name] = g;
  }
  const rotation = new THREE.Quaternion();
  const poseJoints = (q: Record<string, number>) => {
    for (const p of poses) p.group.quaternion.copy(p.base).multiply(rotation.setFromAxisAngle(p.axis, q[p.joint] ?? 0));
  };
  poseJoints({});
  return { root, chassis, arm, wheels, rollers, poseJoints };
}
