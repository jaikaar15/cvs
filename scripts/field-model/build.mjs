// Field perimeter + tiles from VEX's CAD (228-2550-000 VIQC Full Field Perimeter and Tiles, STEP, personal/educational
// use) -> public/models/field/{tile,wall,corner}.glb, each in a fixed local frame the renderer instances:
//
//   node scripts/field-model/build.mjs [path/to/228-2550-000.STEP]   (default: cad/field-perimeter/228-2550-000.STEP)
//
// The assembly is the older 4 x 8 ft field (32 tiles); Level Up uses the same tiles and perimeter pieces on a 6 x 8 ft
// layout, so only one reference instance of each part is taken. CAD axes are Y-up with the tiles' underside at y = 0;
// sim axes are Z-up with the playing surface (tile top, y = 0.492 in in the CAD) at z = 0. Local frames (inches):
//   tile:   centred on the tile, X/Y along its edges, top face at Z = 0
//   wall:   one 12 in straight piece, run along X centred at 0, field side +Y, Y = 0 at the tile edge (the wall face is
//           ~0.6 in further out, a ledge at tile-top height fills the gap)
//   corner: the field corner (tile-area corner) at the origin, field interior in +X +Y
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const SRC = path.resolve(process.argv[2] ?? path.join(ROOT, 'cad', 'field-perimeter', '228-2550-000.STEP'));
const OUT = path.join(ROOT, 'public', 'models', 'field');
const IN = 25.4; // mm
const TILE_TOP = 0.492 * IN;

const occt = await require('occt-import-js')();
const res = occt.ReadStepFile(new Uint8Array(fs.readFileSync(SRC)), {
  linearUnit: 'millimeter', linearDeflectionType: 'absolute_value', linearDeflection: 0.08, angularDeflection: 0.35,
});
if (!res.success) throw new Error(`could not read ${SRC}`);

const extent = (m) => {
  const p = m.attributes.position.array, lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < p.length; i += 3) for (let a = 0; a < 3; a++) { lo[a] = Math.min(lo[a], p[i + a]); hi[a] = Math.max(hi[a], p[i + a]); }
  return { lo, hi, c: lo.map((v, a) => (v + hi[a]) / 2) };
};
const pick = (part, test) => {
  const m = res.meshes.find((mesh) => mesh.name.startsWith(part) && test(extent(mesh)));
  if (!m) throw new Error(`no ${part} matching the reference instance`);
  return m;
};
// reference instances (see the inspection notes in docs/field-cad.md)
const tile = pick('228-2550-001', () => true);
const wall = pick('228-2550-003', (e) => e.hi[0] - e.lo[0] < 3 * IN && e.c[0] < 0); // a -X side piece: run along CAD Z
const corner = pick('228-2550-004', (e) => e.c[0] < 0 && e.c[2] < 0);              // the -X -Z corner

// CAD (x, y, z) -> local (X, Y, Z) in metres. All three maps are the cyclic permutation (z, x, y) plus an offset, so
// they are proper rotations (no mirroring).
const te = extent(tile);
const maps = {
  tile: (x, y, z) => [z - te.c[2], x - te.c[0], y - TILE_TOP],
  wall: (x, y, z) => [z - extent(wall).c[2], x + 24 * IN, y - TILE_TOP],
  corner: (x, y, z) => [z + 48 * IN, x + 24 * IN, y - TILE_TOP],
};

fs.mkdirSync(OUT, { recursive: true });
const summary = {};
for (const [name, mesh] of Object.entries({ tile, wall, corner })) {
  const p = mesh.attributes.position.array, n = mesh.attributes.normal?.array;
  const pos = new Float32Array(p.length), nor = n ? new Float32Array(n.length) : null;
  for (let i = 0; i < p.length; i += 3) {
    const v = maps[name](p[i], p[i + 1], p[i + 2]);
    for (let a = 0; a < 3; a++) pos[i + a] = v[a] / 1000;
    if (n) { nor[i] = n[i + 2]; nor[i + 1] = n[i]; nor[i + 2] = n[i + 1]; } // same permutation, no offset
  }
  const idx = Uint32Array.from(mesh.index.array);
  const bytes = glb(pos, nor, idx, mesh.color ?? [0.95, 0.95, 0.95], name);
  fs.writeFileSync(path.join(OUT, `${name}.glb`), bytes);
  const lo = [0, 1, 2].map((a) => Math.min(...Array.from({ length: pos.length / 3 }, (_, i) => pos[3 * i + a])));
  const hi = [0, 1, 2].map((a) => Math.max(...Array.from({ length: pos.length / 3 }, (_, i) => pos[3 * i + a])));
  summary[name] = { tris: idx.length / 3, kb: Math.round(bytes.length / 1024), fromIn: lo.map((v) => +(v / 0.0254).toFixed(3)), toIn: hi.map((v) => +(v / 0.0254).toFixed(3)) };
  console.log(name, JSON.stringify(summary[name]));
}
fs.writeFileSync(path.join(OUT, 'index.json'), JSON.stringify({ source: path.basename(SRC), note: 'VEX CAD, personal/educational use', parts: summary }, null, 1));

/** Minimal single-mesh GLB: float32 positions/normals, uint32 indices, one material. */
function glb(pos, nor, idx, colour, name) {
  const chunks = []; let offset = 0;
  const views = [], accessors = [];
  const push = (typed, target) => {
    const b = new Uint8Array(typed.buffer, typed.byteOffset, typed.byteLength), pad = (4 - (b.length % 4)) % 4;
    chunks.push(b, new Uint8Array(pad)); views.push({ buffer: 0, byteOffset: offset, byteLength: b.length, target }); offset += b.length + pad;
    return views.length - 1;
  };
  const lo = [0, 1, 2].map((a) => { let m = Infinity; for (let i = a; i < pos.length; i += 3) m = Math.min(m, pos[i]); return m; });
  const hi = [0, 1, 2].map((a) => { let m = -Infinity; for (let i = a; i < pos.length; i += 3) m = Math.max(m, pos[i]); return m; });
  accessors.push({ bufferView: push(pos, 34962), componentType: 5126, count: pos.length / 3, type: 'VEC3', min: lo, max: hi });
  const attributes = { POSITION: 0 };
  if (nor) { accessors.push({ bufferView: push(nor, 34962), componentType: 5126, count: nor.length / 3, type: 'VEC3' }); attributes.NORMAL = 1; }
  accessors.push({ bufferView: push(idx, 34963), componentType: 5125, count: idx.length, type: 'SCALAR' });
  const bin = new Uint8Array(offset); let o = 0; for (const c of chunks) { bin.set(c, o); o += c.length; }
  const json = {
    asset: { version: '2.0', generator: 'CVS field-model (VEX IQ CAD, personal/educational use)' },
    scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0, name }],
    meshes: [{ name, primitives: [{ attributes, indices: accessors.length - 1, material: 0 }] }],
    materials: [{ pbrMetallicRoughness: { baseColorFactor: [...colour, 1], metallicFactor: 0, roughnessFactor: 0.7 } }],
    accessors, bufferViews: views, buffers: [{ byteLength: bin.length }],
  };
  let jb = new TextEncoder().encode(JSON.stringify(json));
  jb = Uint8Array.from([...jb, ...new Array((4 - (jb.length % 4)) % 4).fill(0x20)]);
  const total = 12 + 8 + jb.length + 8 + bin.length, out = new Uint8Array(total), dv = new DataView(out.buffer);
  dv.setUint32(0, 0x46546c67, true); dv.setUint32(4, 2, true); dv.setUint32(8, total, true);
  dv.setUint32(12, jb.length, true); dv.setUint32(16, 0x4e4f534a, true); out.set(jb, 20);
  dv.setUint32(20 + jb.length, bin.length, true); dv.setUint32(24 + jb.length, 0x004e4942, true); out.set(bin, 28 + jb.length);
  return out;
}
