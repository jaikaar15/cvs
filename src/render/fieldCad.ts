// Field perimeter from VEX's CAD (public/models/field, built by scripts/field-model/build.mjs from 228-2550-000): the
// real straight wall pieces and corners, laid out for Level Up's 6 x 8 ft field (7 pieces along each long side, 5 along
// each short side, a corner piece covering the last 6 in of each side). They replace the plain boxes drawn for the
// perimeter; the collision boxes in field.ts sit where these walls' inner faces are. Merged into one mesh (one draw
// call, and a plain mesh so the native Metal field lighting traces it as an occluder). The floor stays the textured
// plane (the tile CAD's top is flat; its puzzle edges only show as the seams the texture already draws).
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { IN, FIELD } from '../types';
import { simplifyPart } from './meshOptimize';
import { modelDetail } from './partLibrary';

async function loadPiece(name: 'wall' | 'corner'): Promise<THREE.BufferGeometry> {
  const gltf = await new GLTFLoader().loadAsync(`${import.meta.env.BASE_URL}models/field/${name}.glb`);
  let mesh: THREE.Mesh | undefined;
  gltf.scene.traverse((o) => { if ((o as THREE.Mesh).isMesh && !mesh) mesh = o as THREE.Mesh; });
  if (!mesh) throw new Error(`models/field/${name}.glb has no mesh`);
  const detail = modelDetail();
  return simplifyPart(mesh.geometry, detail === 'full' ? 'full' : detail === 'low' ? 'medium' : 'high');
}

/** Perimeter piece placements: local frame (see build.mjs) -> field, as [x, y, rotation about Z] in inches / radians. */
export function perimeterLayout(): { wall: [number, number, number][]; corner: [number, number, number][] } {
  const HL = FIELD.length / 2 / IN, HW = FIELD.width / 2 / IN; // tile-area half sizes, inches
  const wall: [number, number, number][] = [];
  for (let x = -HL + 12; x <= HL - 12 + 1e-6; x += 12) wall.push([x, -HW, 0], [x, HW, Math.PI]);         // long sides
  for (let y = -HW + 12; y <= HW - 12 + 1e-6; y += 12) wall.push([-HL, y, -Math.PI / 2], [HL, y, Math.PI / 2]); // short sides
  const corner: [number, number, number][] = [[-HL, -HW, 0], [HL, -HW, Math.PI / 2], [HL, HW, Math.PI], [-HL, HW, -Math.PI / 2]];
  return { wall, corner };
}

/** Swap the field's box perimeter for the CAD walls. Resolves false (box walls stay) when the models are unavailable. */
export async function addFieldCad(field: THREE.Group): Promise<boolean> {
  if (import.meta.env.MODE === 'shared') return false; // the shared build ships without VEX CAD
  try {
    const [wall, corner] = await Promise.all([loadPiece('wall'), loadPiece('corner')]);
    const layout = perimeterLayout();
    const m = new THREE.Matrix4();
    const copy = (g: THREE.BufferGeometry, [x, y, rz]: [number, number, number]) => {
      const c = new THREE.BufferGeometry();
      c.setAttribute('position', g.getAttribute('position').clone());
      c.setAttribute('normal', g.getAttribute('normal').clone());
      c.setIndex(g.index!.clone());
      return c.applyMatrix4(m.makeRotationZ(rz).setPosition(x * IN, y * IN, 0));
    };
    const merged = mergeGeometries([...layout.wall.map((p) => copy(wall, p)), ...layout.corner.map((p) => copy(corner, p))], false);
    if (!merged) throw new Error('could not merge the perimeter pieces');
    const boxes = ['n', 's', 'e', 'w'].map((s) => field.getObjectByName(`field:perimeter-${s}`) as THREE.Mesh | undefined);
    const material = (boxes[0]?.material as THREE.Material | undefined) ?? new THREE.MeshStandardMaterial({ color: '#e4e6e8', roughness: 0.85 });
    const mesh = new THREE.Mesh(merged, material);
    mesh.name = 'field:perimeter-cad';
    mesh.castShadow = mesh.receiveShadow = true;
    field.add(mesh);
    for (const b of boxes) if (b) b.visible = false;
    return true;
  } catch (error) {
    console.warn('CVS: field CAD perimeter unavailable, keeping the simple walls.', error);
    return false;
  }
}
