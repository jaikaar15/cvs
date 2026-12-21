import * as THREE from 'three';
import { FIELD } from '../types';

// Only the bundled app injects this after the native tracer compiles its pipeline.
export function hasMetalField() { return typeof document !== 'undefined' && document.documentElement.dataset.metal === 'ready'; }

// Keep a centimetre-scale silhouette of each existing CAD shadow mesh. Store vertex
// indices so flexible bags still use their current deformed positions every frame.
const silhouettes = new WeakMap<THREE.BufferGeometry, Uint32Array>();
function silhouette(geometry: THREE.BufferGeometry) {
  const cached = silhouettes.get(geometry);
  if (cached) return cached;
  const pos = geometry.attributes.position, cells = new Map<string,number>();
  const indices = new Uint32Array(pos.count);
  for (let i=0; i<pos.count; i++) {
    const cell = Math.round(pos.getX(i)*100) + ',' + Math.round(pos.getY(i)*100) + ',' + Math.round(pos.getZ(i)*100);
    const representative = cells.get(cell) ?? i;
    cells.set(cell,representative); indices[i] = representative;
  }
  const result:number[] = [], seen = new Set<number|string>();
  const index = geometry.index;
  for (let i=0;i<(index?.count ?? pos.count);i+=3) {
    const a=indices[index ? index.getX(i) : i], b=indices[index ? index.getX(i+1) : i+1], c=indices[index ? index.getX(i+2) : i+2];
    if (a===b || b===c || a===c) continue;
    const lo = Math.min(a,b,c), hi = Math.max(a,b,c), mid = a + b + c - lo - hi;
    const key = pos.count <= 131072 ? (lo * pos.count + mid) * pos.count + hi : lo + ',' + mid + ',' + hi;
    if (!seen.has(key)) { seen.add(key); result.push(a,b,c); }
  }
  const triangles=Uint32Array.from(result);
  silhouettes.set(geometry,triangles);
  return triangles;
}

function writeWorldTriangles(mesh: THREE.Mesh, indices: Uint32Array, data: Float32Array, end: number) {
  const m = mesh.matrixWorld.elements, pos = mesh.geometry.attributes.position;
  for (let i = 0; i < indices.length; ++i) {
    const index = indices[i];
    const x = pos.getX(index), y = pos.getY(index), z = pos.getZ(index);
    data[end++] = m[0]*x + m[4]*y + m[8]*z + m[12];
    data[end++] = m[1]*x + m[5]*y + m[9]*z + m[13];
    data[end++] = m[2]*x + m[6]*y + m[10]*z + m[14];
  }
  return end;
}

function fieldTriangles(group: THREE.Group): Float32Array {
  group.updateMatrixWorld(true);
  const points: number[] = [];
  const v = new THREE.Vector3();
  group.traverse(object => {
    const mesh = object as THREE.Mesh;
    if (!mesh.isMesh || !mesh.castShadow || (mesh as THREE.InstancedMesh).isInstancedMesh || mesh.geometry.type === 'PlaneGeometry') return;
    // The visible CAD perimeter alone contains 688,800 triangles on Max.
    // Its four hidden box walls already describe the same occluder. Traverse
    // those boxes even after fieldCad hides them, keeping the frame below 16 MiB.
    if (mesh.name === 'field:perimeter-cad') return;
    const pos = mesh.geometry.attributes.position, index = mesh.geometry.index;
    for (let i = 0; i < (index?.count ?? pos.count); ++i) {
      v.fromBufferAttribute(pos, index ? index.getX(i) : i).applyMatrix4(mesh.matrixWorld);
      points.push(v.x,v.y,v.z);
    }
  });
  return Float32Array.from(points);
}

export class MetalField {
  private readonly floor: THREE.Mesh<THREE.BufferGeometry,THREE.MeshStandardMaterial>;
  private readonly map = new THREE.DataTexture(new Uint8Array(384*288).fill(255),384,288,THREE.RedFormat);
  private fixed?: Float32Array;
  private staging = new Float32Array(0);
  private sentScene = false;
  private pending = false;
  private next = 0;
  private active = false;
  private applied = false;
  constructor(private field: THREE.Group, private fail: (message:string) => void) {
    this.floor = field.getObjectByName('field:floor-visual') as typeof this.floor;
    this.map.minFilter = this.map.magFilter = THREE.LinearFilter;
    this.map.needsUpdate = true;
  }
  private useMap(apply:boolean) {
    if (apply === this.applied) return;
    this.applied = apply;
    const mat = this.floor.material;
    this.floor.receiveShadow = !apply;
    mat.customProgramCacheKey = () => apply ? 'metal-field' : '';
    mat.onBeforeCompile = shader => {
      if (!apply) return;
      shader.uniforms.fieldVisibility = {value:this.map};
      shader.vertexShader = 'varying vec2 fieldUv;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nfieldUv = uv;');
      shader.fragmentShader = 'uniform sampler2D fieldVisibility; varying vec2 fieldUv;\n' + shader.fragmentShader.replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.directDiffuse *= texture2D(fieldVisibility,fieldUv).r;');
    };
    mat.needsUpdate = true;
  }
  enable(active:boolean) {
    this.active = active;
    if (!active) this.useMap(false);
  }
  // Only one request can be in flight. Write world coordinates directly into
  // its reusable packet, including static occluders only on the initial send.
  private packet(fixed?: Float32Array, group?: THREE.Group) {
    let data = this.staging;
    let end = fixed?.length ?? 0;
    if (data.length < end) data = new Float32Array(end);
    if (fixed) data.set(fixed);
    group?.traverseVisible(obj => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      const pos = mesh.geometry.attributes.position;
      const bag = 'usage' in pos && pos.usage === THREE.DynamicDrawUsage;
      if (!bag && !mesh.name.endsWith(':shadow')) return;
      const indices = silhouette(mesh.geometry);
      const needed = end + indices.length * 3;
      if (needed > data.length) {
        const larger = new Float32Array(Math.max(needed, data.length * 2));
        larger.set(data);
        data = larger;
      }
      end = writeWorldTriangles(mesh, indices, data, end);
    });
    this.staging = data;
    return new Uint8Array(data.buffer, 0, end * Float32Array.BYTES_PER_ELEMENT);
  }
  async update(now:number, moving?:THREE.Group) {
    if (!this.active || this.pending || now < this.next) return;
    this.pending = true; this.next = now + 65;
    try {
      this.fixed ??= fieldTriangles(this.field);
      const fixed = this.sentScene ? undefined : this.fixed;
      const bytes = this.packet(fixed, moving);
      const res = await fetch('/api/native/field', {method:'POST',headers:{
        'Content-Type':'application/octet-stream','X-Static-Bytes':String(fixed?.byteLength ?? 0),
        'X-Field-Size':FIELD.length+' '+FIELD.width
      },body:bytes,signal:AbortSignal.timeout(6000)});
      if (!res.ok) throw Error('Metal lighting service returned '+res.status);
      const pixels = new Uint8Array(await res.arrayBuffer());
      if (pixels.length !== 384*288) throw Error('Incomplete Metal light map');
      this.sentScene = true;
      if (this.active) {
        this.map.image.data!.set(pixels); this.map.needsUpdate = true; this.useMap(true);
      }
    } catch (error) {
      this.sentScene = false;
      if (this.active) { this.enable(false); this.fail(String(error)); }
    } finally { this.pending=false; }
  }
}
