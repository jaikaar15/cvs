// A workshop model is scrubbed in both directions. We cannot use the match renderer's
// permanent body merges here, or clone thousands of geometries every time the slider moves.
import * as THREE from 'three';
import { IN } from '../types';
import type { RobotVisual } from './flopVisual';

export interface RobohivePreview extends RobotVisual {
  /** 0 = empty rig, 1–258 = cumulative numbered instructions, 258 = complete. */
  setBuildStep(step: number): void;
  /** Centroid of this step's additions in the current pose, in chassis-local metres. */
  stepCenter(step: number): THREE.Vector3 | undefined;
}

interface Instance {
  step: number;
  matrix: THREE.Matrix4;
}

/** Batch repeated CAD meshes on their own rigid bodies. Each batch is sorted by instruction,
 *  so showing an earlier assembly is one count change per mesh, with no GPU uploads. */
export function previewControls(
  chassis: THREE.Group, bodies: THREE.Group[], chain: THREE.InstancedMesh[], bands: THREE.Mesh[],
): Pick<RobohivePreview, 'setBuildStep' | 'stepCenter'> {
  const batches: { mesh: THREE.InstancedMesh; entries: Instance[] }[] = [];
  const centers = new Map<number, { body: THREE.Group; pos: THREE.Vector3 }[]>();
  const register = (step: number, body: THREE.Group, pos: THREE.Vector3) => {
    let entries = centers.get(step);
    if (!entries) { entries = []; centers.set(step, entries); }
    entries.push({ body, pos });
  };
  chassis.updateMatrixWorld(true);
  for (const body of [chassis, ...bodies]) {
    const buckets = new Map<string, { source: THREE.Mesh; entries: Instance[] }>();
    const inv = body.matrixWorld.clone().invert();
    for (const obj of [...body.children]) {
      const step = obj.userData.step;
      if (!step || !obj.matrixAutoUpdate || chain.includes(obj as THREE.InstancedMesh)) continue;
      register(step, body, obj.position.clone());
      obj.traverse((node) => {
        const source = node as THREE.Mesh;
        if (!source.isMesh) return;
        const material = Array.isArray(source.material) ? source.material : [source.material];
        const key = [source.geometry.uuid, ...material.map(m => m.uuid)].join('/');
        let bucket = buckets.get(key);
        if (!bucket) { bucket = { source, entries: [] }; buckets.set(key, bucket); }
        bucket.entries.push({ step, matrix: inv.clone().multiply(source.matrixWorld) });
      });
      obj.removeFromParent();
    }
    for (const { source, entries } of buckets.values()) {
      entries.sort((a, b) => a.step - b.step);
      const mesh = new THREE.InstancedMesh(source.geometry, source.material, entries.length);
      entries.forEach(({ matrix }, i) => mesh.setMatrixAt(i, matrix));
      mesh.name = body.name + ':preview';
      mesh.receiveShadow = true;
      mesh.castShadow = source.castShadow;
      // A partial count after seeking cannot invalidate the complete bounds.
      mesh.computeBoundingSphere();
      mesh.computeBoundingBox();
      body.add(mesh);
      batches.push({ mesh, entries });
    }
  }
  const chainStep = chain[0]?.userData.step;
  // On p196 the chain is assembled by itself. Page 197 seats the loop
  // between the rails. These are the same links, with a temporary offset.
  const stagedOffset = -4.25 * IN;
  if (chainStep) {
    const frame = new THREE.Matrix4();
    for (let i = 0; i < chain[0].count; i++) {
      chain[0].getMatrixAt(i, frame);
      const pos = new THREE.Vector3().setFromMatrixPosition(frame);
      register(chainStep + 1, chassis, pos);
      const staged = pos.clone();
      staged.y += stagedOffset;
      register(chainStep, chassis, staged);
    }
  }
  for (const band of bands) register(band.userData.step, chassis, new THREE.Vector3().setFromMatrixPosition(band.matrix));
  return {
    setBuildStep(step) {
      const through = Math.max(0, Math.min(258, Math.floor(step)));
      for (const { mesh, entries } of batches) {
        let count = 0;
        while (count < entries.length && entries[count].step <= through) count++;
        mesh.count = count;
        mesh.visible = count > 0;
      }
      for (const mesh of chain) {
        mesh.visible = through >= chainStep;
        mesh.position.y = through === chainStep ? stagedOffset : 0;
      }
      for (const band of bands) band.visible = through >= band.userData.step;
    },
    stepCenter(step) {
      const entries = centers.get(step);
      if (!entries) return undefined;
      const center = new THREE.Vector3();
      for (const { body, pos } of entries) center.add(body === chassis ? pos : pos.clone().applyMatrix4(body.matrix));
      return center.divideScalar(entries.length);
    },
  };
}
