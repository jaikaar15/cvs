// Render-cost reductions for the robot models built from VEX's CAD parts:
//  - simplifyPart: fewer triangles per part (meshoptimizer), with an absolute error budget sized to stay below a pixel
//    at match viewing distances (the STEP tessellation keeps every hole rim and gear tooth at CAD resolution).
//  - mergeBodies: one mesh per material per moving body instead of one per part (hundreds of draw calls -> tens).
import * as THREE from 'three';
import { MeshoptSimplifier } from 'meshoptimizer';
import { mergeGeometries, mergeVertices, toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** Model detail: 'full' keeps the CAD tessellation; the others simplify each part to this absolute error (metres). */
export type ModelDetail = 'full' | 'high' | 'medium' | 'low';
const MAX_ERROR: Record<Exclude<ModelDetail, 'full'>, number> = {
  high: 0.0001,  // 0.1 mm: invisible even in the robot-view camera
  medium: 0.00025, // 0.25 mm: about half a pixel at chase-cam distance on a 1500 px tall view
  low: 0.0006,   // 0.6 mm: hole rims become octagons, small fillets go flat
};
/** Render layer seen only by the shadow camera (main.ts enables it on the sun's shadow camera): shadow proxies. */
export const SHADOW_LAYER = 1;
/** Shadow proxies: each body's shadow comes from one coarse copy (1.5 mm error, tiny bits pruned), not the full model. */
const SHADOW_ERROR = 0.0015;
/** Edges sharper than this keep a hard crease after simplification (CAD parts are mostly flat faces and cylinders). */
const CREASE = (35 * Math.PI) / 180;

/** A simplified copy of one CAD part geometry (non-destructive). Returns the input when nothing would be gained. */
export async function simplifyPart(geometry: THREE.BufferGeometry, detail: ModelDetail): Promise<THREE.BufferGeometry> {
  if (detail === 'full' || !geometry.index || geometry.index.count < 300) return geometry;
  await MeshoptSimplifier.ready;
  // weld by position only (the STEP export splits vertices along every face edge), so the simplifier sees one surface
  const positionOnly = new THREE.BufferGeometry();
  positionOnly.setAttribute('position', geometry.getAttribute('position'));
  positionOnly.setIndex(geometry.index);
  const welded = mergeVertices(positionOnly, 1e-6);
  const positions = welded.getAttribute('position').array as Float32Array;
  const indices = Uint32Array.from(welded.index!.array);
  const [kept] = MeshoptSimplifier.simplify(indices, positions, 3, 0, MAX_ERROR[detail], ['ErrorAbsolute']);
  if (kept.length > 0.9 * indices.length) return geometry;
  const simplified = new THREE.BufferGeometry();
  simplified.setAttribute('position', welded.getAttribute('position'));
  simplified.setIndex(new THREE.BufferAttribute(kept, 1));
  // shading: smooth across gentle curves (cylinders), hard along real edges; re-index for a compact vertex buffer
  const creased = toCreasedNormals(simplified, CREASE);
  return mergeVertices(creased, 1e-7);
}

/**
 * Merge every mesh that moves rigidly with a body into one mesh per material on that body. `bodies` are the nodes the
 * renderer poses every frame (the chassis, arm, wheel and roller groups, ...): meshes are merged into their nearest body
 * ancestor; anything inside a nested body stays with that body. Meshes that move on their own (matrixAutoUpdate off,
 * e.g. rubber bands) and nodes listed in `keep` are left alone. The shadow of everything merged on a body comes from
 * one coarse proxy on SHADOW_LAYER (the shadow pass otherwise drew every triangle a second time).
 */
export async function mergeBodies(bodies: Iterable<THREE.Object3D>, keep: Set<THREE.Object3D> = new Set()) {
  await MeshoptSimplifier.ready;
  const bodySet = new Set(bodies);
  const inv = new THREE.Matrix4();
  for (const body of bodySet) {
    body.updateMatrixWorld(true);
    inv.copy(body.matrixWorld).invert();
    const buckets = new Map<string, { material: THREE.Material; castShadow: boolean; parts: THREE.BufferGeometry[] }>();
    const merged: THREE.Mesh[] = [];
    const visit = (node: THREE.Object3D) => {
      for (const child of node.children) {
        if (bodySet.has(child) || keep.has(child)) continue;
        const mesh = child as THREE.Mesh;
        if (mesh.isMesh && !Array.isArray(mesh.material) && child.matrixAutoUpdate && !(child as THREE.InstancedMesh).isInstancedMesh) {
          const material = mesh.material as THREE.Material;
          const key = `${material.uuid}/${mesh.castShadow}`;
          let b = buckets.get(key);
          if (!b) { b = { material, castShadow: mesh.castShadow, parts: [] }; buckets.set(key, b); }
          // copies: part geometry is shared by every copy of that part (applyMatrix4 below rewrites the attributes)
          const src = mesh.geometry;
          if (!src.getAttribute('normal')) src.computeVertexNormals();
          const g = new THREE.BufferGeometry();
          g.setAttribute('position', src.getAttribute('position').clone());
          g.setAttribute('normal', src.getAttribute('normal').clone());
          g.setIndex(src.index ? src.index.clone() : new THREE.BufferAttribute(Uint32Array.from({ length: src.getAttribute('position').count }, (_, i) => i), 1));
          b.parts.push(g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, mesh.matrixWorld)));
          merged.push(mesh);
        }
        if (child.matrixAutoUpdate) visit(child);
      }
    };
    visit(body);
    if (!merged.length) continue;
    for (const m of merged) m.removeFromParent();
    const casters: THREE.BufferGeometry[] = [];
    for (const { material, castShadow, parts } of buckets.values()) {
      const geometry = mergeGeometries(parts, false);
      if (!geometry) throw new Error(`mergeBodies: could not merge ${parts.length} meshes on ${body.name}`);
      const mesh = new THREE.Mesh(geometry, material);
      mesh.castShadow = false; mesh.receiveShadow = true;
      mesh.name = `${body.name}:merged`;
      body.add(mesh);
      if (castShadow) casters.push(geometry);
    }
    if (casters.length) {
      const proxy = new THREE.Mesh(shadowProxy(casters), shadowMaterial);
      proxy.castShadow = true; proxy.receiveShadow = false;
      proxy.layers.set(SHADOW_LAYER);
      proxy.name = `${body.name}:shadow`;
      body.add(proxy);
    }
    pruneEmpty(body, bodySet, keep);
  }
}

const shadowMaterial = new THREE.MeshBasicMaterial({ colorWrite: false });

// Match mergeVertices(positionOnly, 1e-6) in first-index order. A full CAD
// robot can have millions of indices. Walk the material batches directly and
// avoid building both a duplicate merged mesh and a string per index.
export function weldShadowPositions(geometries: THREE.BufferGeometry[]) {
  let vertices = 0, corners = 0;
  for (const g of geometries) {
    vertices += g.attributes.position.count;
    corners += g.index?.count ?? g.attributes.position.count;
  }
  const positions = new Float32Array(vertices * 3);
  const indices = new Uint32Array(corners);
  const slots = new Uint32Array(2 ** Math.ceil(Math.log2(Math.max(2, vertices * 2))));
  const mask = slots.length - 1;
  const cell = (v: number) => Math.trunc(v * 1e6 + .5);
  let count = 0, cursor = 0;
  for (const g of geometries) {
    const pos = g.attributes.position, index = g.index;
    for (let i = 0, n = index?.count ?? pos.count; i < n; ++i) {
      const j = index ? index.getX(i) : i;
      const x = pos.getX(j), y = pos.getY(j), z = pos.getZ(j);
      const a = cell(x), b = cell(y), c = cell(z);
      let slot = (Math.imul(a, 73856093) ^ Math.imul(b, 19349663) ^ Math.imul(c, 83492791)) & mask;
      // A hash collision never merges unrelated points.
      while (slots[slot]) {
        const p = (slots[slot] - 1) * 3;
        if (cell(positions[p]) === a && cell(positions[p + 1]) === b && cell(positions[p + 2]) === c) break;
        slot = (slot + 1) & mask;
      }
      if (!slots[slot]) {
        const p = count * 3;
        positions[p] = x; positions[p + 1] = y; positions[p + 2] = z;
        slots[slot] = ++count;
      }
      indices[cursor++] = slots[slot] - 1;
    }
  }
  return { positions: positions.subarray(0, count * 3), indices };
}

/** One coarse position-only copy of a body's shadow-casting geometry. */
function shadowProxy(geometries: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const { positions, indices } = weldShadowPositions(geometries);
  const [kept] = MeshoptSimplifier.simplify(indices, positions, 3, 0, SHADOW_ERROR, ['ErrorAbsolute', 'Prune']);
  // drop the vertices the coarse copy no longer uses (compactMesh renumbers `kept` in place, remap: old -> new)
  const [remap, count] = MeshoptSimplifier.compactMesh(kept);
  const compact = new Float32Array(count * 3);
  for (let v = 0; v < remap.length; v++) {
    const n = remap[v];
    if (n !== 0xffffffff) compact.set(positions.subarray(3 * v, 3 * v + 3), 3 * n);
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(compact, 3));
  out.setIndex(new THREE.BufferAttribute(kept, 1));
  return out;
}

/** Drop groups left empty after their meshes were merged away (never bodies or kept nodes). */
function pruneEmpty(node: THREE.Object3D, bodies: Set<THREE.Object3D>, keep: Set<THREE.Object3D>): boolean {
  for (const child of [...node.children]) if (pruneEmpty(child, bodies, keep)) child.removeFromParent();
  return !bodies.has(node) && !keep.has(node) && !(node as THREE.Mesh).isMesh && node.children.length === 0;
}
