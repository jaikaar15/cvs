// Convert VEX IQ STEP parts into compact .glb files for the simulator.
//
//   node scripts/step-to-glb.mjs [--quality draft|normal|fine] <regex> [<regex> ...]
//
// Each regex is matched (case-insensitive) against STEP paths under cad/ (all-parts zip in cad/vex-iq-step/,
// electronics in cad/vex-iq-control/). Matching parts are written to
// public/models/parts/<part-number>.glb (e.g. 228-2500-215.glb), plus public/models/parts/index.json listing
// name, part number, size and triangle count. The STEP files are VEX's official CAD (personal/educational use).
//
// Output units: metres. Axes: kept exactly as in the CAD file (VEX parts are modelled Z-up in mm). The simulator
// renders Z-up too, so no rotation is applied; generic glTF viewers will show parts lying on their side.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const occtimportjs = require('occt-import-js');

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(ROOT, 'cad');
const OUT = path.join(ROOT, 'public', 'models', 'parts');

const args = process.argv.slice(2);
let quality = 'normal';
const patterns = [];
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--quality') quality = args[++i];
  else patterns.push(new RegExp(args[i], 'i'));
}
if (!patterns.length) {
  console.error('usage: node scripts/step-to-glb.mjs [--quality draft|normal|fine] <regex> ...');
  process.exit(1);
}
// Tessellation: linear deflection in mm (max chord error), angular in radians.
const TESS = { draft: [0.25, 0.6], normal: [0.08, 0.35], fine: [0.03, 0.2] }[quality];
if (!TESS) throw new Error(`unknown quality ${quality}`);

const files = fs.readdirSync(SRC, { recursive: true })
  .filter((f) => /\.(step|stp)$/i.test(f) && patterns.some((p) => p.test(f)));
if (!files.length) { console.error('no STEP files matched'); process.exit(1); }
fs.mkdirSync(OUT, { recursive: true });

const indexPath = path.join(OUT, 'index.json');
const index = fs.existsSync(indexPath) ? JSON.parse(fs.readFileSync(indexPath, 'utf8')) : {};
const occt = await occtimportjs();

for (const file of files) {
  const base = path.basename(file);
  const m = /\(([\d-]+)\)/.exec(base) ?? /(\d{3}-\d{4}(?:-\d+)?)/.exec(base);
  const partNo = m ? m[1] : base.replace(/\.(step|stp)$/i, '').replace(/[^\w-]+/g, '_');
  // all-parts files are "Name (part-no).step"; electronics are "<folder: part-no Name>/<part-no>.STEP"
  const name = /\(/.test(base)
    ? base.replace(/\s*\([\d-]+\)\s*/, ' ').replace(/\.(step|stp)$/i, '').trim()
    : path.basename(path.dirname(file)).replace(/^[\d -]+/, '').trim() || partNo;
  const buf = fs.readFileSync(path.join(SRC, file));
  const res = occt.ReadStepFile(new Uint8Array(buf), {
    linearUnit: 'millimeter', linearDeflectionType: 'absolute_value',
    linearDeflection: TESS[0], angularDeflection: TESS[1],
  });
  if (!res.success || !res.meshes.length) { console.warn(`skip ${file}: no geometry`); continue; }
  const glb = toGlb(res.meshes, name);
  fs.writeFileSync(path.join(OUT, `${partNo}.glb`), glb.bytes);
  index[partNo] = { name, file, tris: glb.tris, sizeIn: glb.sizeIn, bytes: glb.bytes.length };
  console.log(`${partNo}  ${name}  ${glb.tris} tris  ${glb.sizeIn.join(' x ')} in  ${(glb.bytes.length / 1024).toFixed(0)} KB`);
}
fs.writeFileSync(indexPath, JSON.stringify(index, null, 1));

/** Minimal GLB writer: one node + mesh per STEP body, float32 positions/normals, uint32 indices, per-body colour. */
function toGlb(meshes, name) {
  const MM = 0.001;
  const chunks = [];
  let offset = 0;
  const bufferViews = [], accessors = [], gltfMeshes = [], nodes = [], materials = [];
  const matIndex = new Map();
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  let tris = 0;
  const pushView = (typed, target) => {
    const bytes = new Uint8Array(typed.buffer, typed.byteOffset, typed.byteLength);
    const pad = (4 - (bytes.length % 4)) % 4;
    chunks.push(bytes, new Uint8Array(pad));
    bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: bytes.length, target });
    offset += bytes.length + pad;
    return bufferViews.length - 1;
  };
  for (const mesh of meshes) {
    const p = Float32Array.from(mesh.attributes.position.array, (v) => v * MM);
    const n = mesh.attributes.normal ? Float32Array.from(mesh.attributes.normal.array) : null;
    const idx = Uint32Array.from(mesh.index.array);
    tris += idx.length / 3;
    const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < p.length; i += 3) for (let a = 0; a < 3; a++) { mn[a] = Math.min(mn[a], p[i + a]); mx[a] = Math.max(mx[a], p[i + a]); }
    for (let a = 0; a < 3; a++) { lo[a] = Math.min(lo[a], mn[a]); hi[a] = Math.max(hi[a], mx[a]); }
    const attributes = {};
    accessors.push({ bufferView: pushView(p, 34962), componentType: 5126, count: p.length / 3, type: 'VEC3', min: mn, max: mx });
    attributes.POSITION = accessors.length - 1;
    if (n) { accessors.push({ bufferView: pushView(n, 34962), componentType: 5126, count: n.length / 3, type: 'VEC3' }); attributes.NORMAL = accessors.length - 1; }
    accessors.push({ bufferView: pushView(idx, 34963), componentType: 5125, count: idx.length, type: 'SCALAR' });
    const indices = accessors.length - 1;
    const c = mesh.color ?? [0.6, 0.62, 0.65];
    const key = c.map((v) => v.toFixed(3)).join(',');
    if (!matIndex.has(key)) {
      matIndex.set(key, materials.length);
      materials.push({ pbrMetallicRoughness: { baseColorFactor: [...c, 1], metallicFactor: 0, roughnessFactor: 0.55 } });
    }
    gltfMeshes.push({ name: mesh.name || name, primitives: [{ attributes, indices, material: matIndex.get(key) }] });
    nodes.push({ mesh: gltfMeshes.length - 1, name: mesh.name || name });
  }
  const bin = new Uint8Array(offset);
  let o = 0;
  for (const ch of chunks) { bin.set(ch, o); o += ch.length; }
  const json = {
    asset: { version: '2.0', generator: 'CVS step-to-glb (VEX IQ CAD, personal/educational use)' },
    scene: 0, scenes: [{ nodes: nodes.map((_, i) => i), name }], nodes, meshes: gltfMeshes, materials,
    accessors, bufferViews, buffers: [{ byteLength: bin.length }],
  };
  let jsonBytes = new TextEncoder().encode(JSON.stringify(json));
  const jpad = (4 - (jsonBytes.length % 4)) % 4;
  jsonBytes = Uint8Array.from([...jsonBytes, ...new Array(jpad).fill(0x20)]);
  const total = 12 + 8 + jsonBytes.length + 8 + bin.length;
  const out = new Uint8Array(total);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, 0x46546c67, true); dv.setUint32(4, 2, true); dv.setUint32(8, total, true);
  dv.setUint32(12, jsonBytes.length, true); dv.setUint32(16, 0x4e4f534a, true); out.set(jsonBytes, 20);
  const b = 20 + jsonBytes.length;
  dv.setUint32(b, bin.length, true); dv.setUint32(b + 4, 0x004e4942, true); out.set(bin, b + 8);
  const sizeIn = [0, 1, 2].map((a) => +((hi[a] - lo[a]) / 0.0254).toFixed(2));
  return { bytes: out, tris, sizeIn };
}
