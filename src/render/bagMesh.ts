// A flexible sewn shell around the three MuJoCo bodies. Indexed grids share
// normals across the fabric and sample the two hinges even when the bag bends.
import * as THREE from 'three';
import { BAG, SEG, BAG_RGB, BAG_LOGO } from '../physics/bag';
import type { BagColor } from '../types';

function fabricShell() {
  const positions: number[] = [], uv: number[] = [], indices: number[] = [];
  const nx = 16, ny = 12;
  for (const side of [1, -1]) {
    for (let row = 0; row <= ny; row++) for (let col = 0; col <= nx; col++) {
      // Cluster samples around the pinned seam. Each face meets the other
      // exactly there but has an independent outward-facing print.
      const u = Math.sin((col / nx - .5) * Math.PI);
      const v = Math.sin((row / ny - .5) * Math.PI);
      const corner = (u * v) ** 4;
      const fill = ((1 - u ** 4) * (1 - v ** 4)) ** .34;
      const creases = .022 * (v ** 4 * Math.sin(19 * u + v) + u ** 4 * Math.sin(14 * v - u));
      positions.push(
        BAG.len * .5 * u * (1 - .078 * corner),
        BAG.wid * .5 * v * (1 - .105 * corner),
        BAG.thick * .5 * side * fill * (1 + creases),
      );
      uv.push(.5 + side * u * .5, .5 + v * .5);
      if (row && col) {
        const d = positions.length / 3 - 1, b = d - nx - 1, a = b - 1, c = d - 1;
        if (side > 0) indices.push(a, b, d, a, d, c);
        else indices.push(a, d, b, a, c, d);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}
const base = fabricShell();
const rest = base.attributes.position.array as Float32Array;
const nVert = rest.length / 3;
const OFFS = [0, SEG, -SEG];
// Segment centres along local X: centre, + flap, - flap. Blend over ±SEG/4 around each hinge.
const weights = new Float32Array(nVert * 3);
for (let i = 0; i < rest.length; i += 3) {
  const h = SEG / 2, b = SEG / 4;
  const plus = THREE.MathUtils.smoothstep(rest[i], h - b, h + b);
  const minus = THREE.MathUtils.smoothstep(-rest[i], h - b, h + b);
  weights[i] = 1 - plus - minus;
  weights[i + 1] = plus;
  weights[i + 2] = minus;
}

const faceCache = new Map<BagColor, THREE.Texture>();
function faceTexture(color: BagColor): THREE.Texture | null {
  if (typeof document === 'undefined') return null;
  const cached = faceCache.get(color);
  if (cached) return cached;
  const canvas = document.createElement('canvas');
  canvas.width = 384; canvas.height = 288;
  const g = canvas.getContext('2d')!;
  g.fillStyle = '#' + BAG_RGB[color].toString(16).padStart(6, '0');
  g.fillRect(0, 0, canvas.width, canvas.height);
  // The thread pattern is stable between runs, including shared replays.
  for (let y = 0; y < canvas.height; y += 3) for (let x = 0; x < canvas.width; x += 3) {
    const horizontal = ((x + y) / 3) % 2;
    g.fillStyle = horizontal ? 'rgba(255,255,255,.052)' : 'rgba(7,17,31,.11)';
    g.fillRect(x, y, horizontal ? 3 : 2, horizontal ? 2 : 3);
  }
  // Reinforced hem, compressed channel and top stitching.
  g.save();
  g.strokeStyle = 'rgba(8,14,29,.22)'; g.lineWidth = 9;
  g.strokeRect(0, 0, canvas.width, canvas.height);
  g.beginPath(); g.roundRect(15, 15, 354, 258, 18);
  g.strokeStyle = 'rgba(14,27,44,.21)'; g.lineWidth = 4; g.stroke();
  g.strokeStyle = 'rgba(255,255,255,.54)'; g.lineWidth = 2;
  g.setLineDash([6, 4]); g.stroke();
  g.restore();
  g.fillStyle = BAG_LOGO[color];
  g.font = 'italic 900 68px "Arial Black", Arial, sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText('VEX', 191, 148);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  faceCache.set(color, texture);
  return texture;
}

let weave: THREE.DataTexture | null = null;
const rotation = new THREE.Quaternion();
const translation = new THREE.Vector3();
const scale = new THREE.Vector3(1, 1, 1);
const transforms = OFFS.map(() => new THREE.Matrix4());

export class BagMesh {
  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  private pos: THREE.BufferAttribute;
  private previous = new Float64Array(21).fill(Infinity);
  constructor(color: BagColor) {
    const geo = base.clone();
    this.pos = geo.attributes.position as THREE.BufferAttribute;
    this.pos.setUsage(THREE.DynamicDrawUsage);
    (geo.attributes.normal as THREE.BufferAttribute).setUsage(THREE.DynamicDrawUsage);
    const mat = new THREE.MeshStandardMaterial({ map: faceTexture(color), roughness: .91 });
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.name = 'bag:' + color;
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
  }

  setWeave(enabled: boolean) {
    const material = this.mesh.material;
    if (!!material.bumpMap === enabled) return;
    if (enabled && !weave) {
      const data = new Uint8Array(128 * 128);
      for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++) {
        const over = ((x >> 2) + (y >> 2)) % 2;
        data[y * 128 + x] = Math.round(128 + 72 * Math.cos((over ? x : y) * Math.PI / 2));
      }
      weave = new THREE.DataTexture(data, 128, 128, THREE.RedFormat);
      weave.wrapS = weave.wrapT = THREE.RepeatWrapping;
      weave.repeat.set(3, 2);
      weave.minFilter = THREE.LinearMipmapLinearFilter; weave.magFilter = THREE.LinearFilter;
      weave.generateMipmaps = true; weave.needsUpdate = true;
    }
    material.bumpMap = enabled ? weave : null;
    material.bumpScale = .00018;
    material.needsUpdate = true;
  }

  /** xpos/xquat: MuJoCo body arrays; ids: [centre, +flap, -flap] body ids. */
  update(xpos: ArrayLike<number>, xquat: ArrayLike<number>, ids: number[]) {
    // Skip the entire vertex update for parked bags and paused frames. Compare
    // with the last *rendered* pose so that small movements still accumulate.
    let changed = false;
    for (let s = 0; s < 3 && !changed; s++) {
      const id = ids[s];
      for (let k = 0; k < 3; k++) if (Math.abs(xpos[3 * id + k] - this.previous[7 * s + k]) > 2e-6) changed = true;
      for (let k = 0; k < 4; k++) if (Math.abs(xquat[4 * id + k] - this.previous[7 * s + 3 + k]) > 1e-5) changed = true;
    }
    if (!changed) return;
    for (let s = 0; s < 3; s++) {
      const id = ids[s];
      for (let k = 0; k < 3; k++) this.previous[7 * s + k] = xpos[3 * id + k];
      for (let k = 0; k < 4; k++) this.previous[7 * s + 3 + k] = xquat[4 * id + k];
      rotation.set(xquat[4 * id + 1], xquat[4 * id + 2], xquat[4 * id + 3], xquat[4 * id]);
      translation.fromArray(xpos, 3 * id);
      transforms[s].compose(translation, rotation, scale);
    }
    const a = this.pos.array;
    for (let i = 0; i < rest.length; i += 3) {
      let x = 0, y = 0, z = 0;
      for (let s = 0; s < 3; s++) {
        const w = weights[i + s];
        if (!w) continue;
        const m = transforms[s].elements, u = rest[i] - OFFS[s], v = rest[i + 1], h = rest[i + 2];
        x += w * (m[0] * u + m[4] * v + m[8] * h + m[12]);
        y += w * (m[1] * u + m[5] * v + m[9] * h + m[13]);
        z += w * (m[2] * u + m[6] * v + m[10] * h + m[14]);
      }
      a[i] = x; a[i + 1] = y; a[i + 2] = z;
    }
    this.pos.needsUpdate = true;
    this.mesh.geometry.computeVertexNormals();
  }
}
