// Loads converted VEX IQ part models (public/models/parts/<part-number>.glb), recentred on their bounding box,
// and stamps out lightweight copies (shared geometry, shared material per colour).
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

import sharedSizes from './sharedPartSizes.json';
import { simplifyPart, type ModelDetail } from './meshOptimize';

const loader = new GLTFLoader();
const templates = new Map<string, Promise<THREE.Group>>();
const colourMats = new Map<string, THREE.MeshStandardMaterial>();

/** Part mesh detail for models built from now on (Settings > Graphics); 'full' = the CAD tessellation as converted. */
let detail: ModelDetail = 'high';
let polished = false;
export function setModelDetail(d: ModelDetail) { detail = d; }
export function modelDetail(): ModelDetail { return detail; }

function load(id: string): Promise<THREE.Group> {
  const key = `${id}@${detail}`, d = detail;
  let p = templates.get(key);
  if (!p) {
    if (import.meta.env.MODE === 'shared') {
      const inches = (sharedSizes as Record<string, number[]>)[id];
      if (!inches) throw new Error('Missing dimensions for ' + id);
      const size = new THREE.Vector3().fromArray(inches).multiplyScalar(0.0254);
      const group = new THREE.Group();
      group.add(new THREE.Mesh(new THREE.BoxGeometry(size.x, size.y, size.z), colourMat('#555962')));
      group.userData.size = size;
      p = Promise.resolve(group);
    } else p = loader.loadAsync(`${import.meta.env.BASE_URL}models/parts/${id}.glb`).then(async (g) => {
      const meshes: THREE.Mesh[] = [];
      g.scene.traverse((o) => { if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh); });
      await Promise.all(meshes.map(async (m) => { m.geometry = await simplifyPart(m.geometry, d); }));
      const root = new THREE.Group();
      root.add(g.scene);
      const box = new THREE.Box3().setFromObject(g.scene);
      g.scene.position.sub(box.getCenter(new THREE.Vector3()));
      root.userData.size = box.getSize(new THREE.Vector3());
      return root;
    });
    templates.set(key, p);
  }
  return p;
}

export async function preloadParts(ids: string[]) { await Promise.all([...new Set(ids)].map(load)); }

function colourMat(hex: string): THREE.MeshStandardMaterial {
  let m = colourMats.get(hex);
  if (!m) { m = new THREE.MeshStandardMaterial({ color: hex, roughness: polished ? .33 : .40, metalness: 0 }); colourMats.set(hex, m); }
  return m;
}

// Pitch shaft part numbers (the similarly named rubber collars keep their CAD finish).
const shafts = new Set(['119', '120', '121', '122', '263', '264', '265', '266'].map(n => '228-2500-' + n));
const steel = new THREE.MeshStandardMaterial({ color: 0xa7acb3, metalness: 0.82, roughness: 0.32 });

export function setPartFinish(enabled:boolean) {
  polished = enabled;
  steel.roughness = enabled ? .21 : .32;
  for(const material of colourMats.values()) material.roughness = enabled ? .33 : .40;
}

const D2R = Math.PI / 180;
/** Rotation applied about X first, then Y, then Z (degrees, body axes). */
export function rotQuat(rx = 0, ry = 0, rz = 0): THREE.Quaternion {
  const qx = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), rx * D2R);
  const qy = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ry * D2R);
  const qz = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), rz * D2R);
  return qz.multiply(qy).multiply(qx);
}

/**
 * Copy of a loaded part, centred at `pos` (metres, parent frame), rotated by `rot` (degrees, X then Y then Z).
 * `colour` overrides the part's own materials (structural STEP files have none); omit it to keep CAD colours.
 */
export async function partCopy(id: string, pos: [number, number, number], rot: [number, number, number] | THREE.Quaternion = [0, 0, 0], colour?: string): Promise<THREE.Object3D> {
  const tpl = await load(id);
  const copy = tpl.clone(true);
  if (colour || shafts.has(id)) {
    const mat = shafts.has(id) ? steel : colourMat(colour!);
    copy.traverse((o) => { if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).material = mat; });
  }
  copy.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  copy.position.set(...pos);
  copy.quaternion.copy(rot instanceof THREE.Quaternion ? rot : rotQuat(...rot));
  copy.name = `part:${id}`;
  return copy;
}
