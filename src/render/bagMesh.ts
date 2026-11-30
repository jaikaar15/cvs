// Bean bag rendering: one rounded fabric box, bent smoothly by the 3 physics segments
// (each vertex blends the transforms of the segments it lies over, so the hinges read as folds).
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { BAG, SEG, BAG_RGB, BAG_LOGO } from '../physics/bag';
import type { BagColor } from '../types';

const base = new RoundedBoxGeometry(BAG.len, BAG.wid, BAG.thick, 4, BAG.thick * 0.45);
// Puff the middle up a little so it reads as a filled bag rather than a brick.
{
  const p = base.attributes.position.array as Float32Array;
  for (let i = 0; i < p.length; i += 3) {
    const fx = 1 - (2 * p[i] / BAG.len) ** 2, fy = 1 - (2 * p[i + 1] / BAG.wid) ** 2;
    p[i + 2] *= 0.85 + 0.25 * Math.max(0, fx * fy);
  }
}
const rest = base.attributes.position.array as Float32Array;
const nVert = rest.length / 3;
{
  const uv = new Float32Array(nVert * 2);
  for (let v = 0; v < nVert; v++) { uv[2 * v] = 0.5 - rest[3 * v] / BAG.len; uv[2 * v + 1] = rest[3 * v + 1] / BAG.wid + 0.5; } // u flipped so the logo isn't mirrored
  base.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}
// Segment centres along local X: centre (0), + flap (+SEG), - flap (-SEG). Blend over ±SEG/4 around each hinge.
const W = new Float32Array(nVert * 3);
for (let v = 0; v < nVert; v++) {
  const x = rest[3 * v], h = SEG / 2, b = SEG / 4;
  const sPlus = THREE.MathUtils.smoothstep(x, h - b, h + b);
  const sMinus = THREE.MathUtils.smoothstep(-x, h - b, h + b);
  W[3 * v] = 1 - sPlus - sMinus; W[3 * v + 1] = sPlus; W[3 * v + 2] = sMinus;
}
const OFFS = [0, SEG, -SEG];

/** Fabric face: bag colour, canvas weave and a VEX wordmark (as printed on the real bags). */
const faceCache = new Map<BagColor, THREE.Texture>();
function faceTexture(color: BagColor): THREE.Texture {
  let t = faceCache.get(color);
  if (t) return t;
  const c = document.createElement('canvas'); c.width = 256; c.height = 192;
  const g = c.getContext('2d')!;
  g.fillStyle = '#' + BAG_RGB[color].toString(16).padStart(6, '0');
  g.fillRect(0, 0, 256, 192);
  for (let y = 0; y < 192; y += 3) for (let x = 0; x < 256; x += 3) {
    g.fillStyle = `rgba(0,0,0,${0.03 + (((x + y) / 3) % 2) * 0.05 + Math.random() * 0.03})`;
    g.fillRect(x, y, 3, 3);
  }
  g.fillStyle = BAG_LOGO[color];
  g.font = 'italic 900 40px "Arial Black", Arial, sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText('VEX', 128, 100);
  t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  faceCache.set(color, t);
  return t;
}
const q = new THREE.Quaternion(), tmp = new THREE.Vector3(), acc = new THREE.Vector3();

let weave: THREE.DataTexture | null = null;

export class BagMesh {
  mesh: THREE.Mesh;
  private pos: THREE.BufferAttribute;
  constructor(color: BagColor) {
    const geo = base.clone();
    this.pos = geo.attributes.position as THREE.BufferAttribute;
    this.pos.setUsage(THREE.DynamicDrawUsage);
    const mat = new THREE.MeshStandardMaterial({ map: faceTexture(color), roughness: 0.9, metalness: 0 });
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
  }

  setWeave(enabled: boolean) {
    const material = this.mesh.material as THREE.MeshStandardMaterial;
    if (!!material.bumpMap === enabled) return;
    if (enabled && !weave) {
      const data = new Uint8Array(128*128);
      for (let y=0;y<128;y++) for(let x=0;x<128;x++) {
        const over=((x>>2)+(y>>2))%2;
        data[y*128+x]=Math.round(128+72*Math.cos((over?x:y)*Math.PI/2));
      }
      weave=new THREE.DataTexture(data,128,128,THREE.RedFormat);
      weave.wrapS=weave.wrapT=THREE.RepeatWrapping; weave.repeat.set(3,2);
      weave.minFilter=THREE.LinearMipmapLinearFilter; weave.magFilter=THREE.LinearFilter;
      weave.generateMipmaps=true; weave.needsUpdate=true;
    }
    material.bumpMap=enabled?weave:null; material.bumpScale=.00018;
    material.needsUpdate=true;
  }

  /** xpos/xquat: MuJoCo body arrays; ids: [centre, +flap, -flap] body ids. */
  update(xpos: ArrayLike<number>, xquat: ArrayLike<number>, ids: number[]) {
    const a = this.pos.array as Float32Array;
    const quats = ids.map((id) => new THREE.Quaternion(xquat[4 * id + 1], xquat[4 * id + 2], xquat[4 * id + 3], xquat[4 * id]));
    for (let v = 0; v < nVert; v++) {
      acc.set(0, 0, 0);
      for (let s = 0; s < 3; s++) {
        const w = W[3 * v + s];
        if (w === 0) continue;
        const id = ids[s];
        tmp.set(rest[3 * v] - OFFS[s], rest[3 * v + 1], rest[3 * v + 2]).applyQuaternion(q.copy(quats[s]));
        acc.x += w * (tmp.x + xpos[3 * id]); acc.y += w * (tmp.y + xpos[3 * id + 1]); acc.z += w * (tmp.z + xpos[3 * id + 2]);
      }
      a[3 * v] = acc.x; a[3 * v + 1] = acc.y; a[3 * v + 2] = acc.z;
    }
    this.pos.needsUpdate = true;
    this.mesh.geometry.computeVertexNormals();
  }
}
