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
  function body(name: string, pos: V3, pitch = 0) {
    const g = new THREE.Group(); g.name = `sixbar:${name}`; g.position.set(...pos);
    g.rotation.y = pitch * DEG; root.add(g); groups[name] = g;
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
  const arm = body('arm', a.pivot); boxes(arm, a.boxes);
  for (const m of spec.mechanisms!) {
    const g = body(m.name, m.pos, m.pitch);
    boxes(g, m.boxes, m.surface === 'plastic' ? plate : structure);
  }
  function cylinder(g: THREE.Group, radius: number, length: number) {
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, length, 24), rubber);
    mesh.castShadow = mesh.receiveShadow = true; g.add(mesh);
  }
  const wheels: RobotVisual['wheels'] = {}, rollers: RobotVisual['rollers'] = {};
  for (const w of spec.wheels) {
    const g = body(`wheel:${w.name}`, w.pos);
    cylinder(g, w.radius, w.width); wheels[w.name] = g;
  }
  for (const r of spec.rollers) {
    const g = body(`roller:${r.name}`, r.pos);
    cylinder(g, r.radius, r.length); rollers[r.name] = g;
  }
  const mechanisms = Object.fromEntries(spec.mechanisms!.map(m => [m.name, groups[m.name]]));
  return { root, chassis, arm, wheels, rollers, mechanisms };
}
