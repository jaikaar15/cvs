// The shared build omits public/. Keep XG's original hierarchy, pivots and colours,
// replacing each part with an independently generated solid from its bounding box.
// Read only glTF metadata. No CAD triangle data is copied into the shared site.
import { open, mkdir, writeFile } from 'node:fs/promises';
import { BoxGeometry, CylinderGeometry } from 'three';

async function readMetadata(path) {
  const file = await open(path);
  try {
    const header = Buffer.alloc(20);
    await file.read(header, 0, header.length, 0);
    if (header.toString('ascii', 0, 4) !== 'glTF' || header.toString('ascii', 16, 20) !== 'JSON') {
      throw new Error('Expected a binary glTF with a JSON first chunk');
    }
    const bytes = Buffer.alloc(header.readUInt32LE(12));
    await file.read(bytes, 0, bytes.length, 20);
    return JSON.parse(bytes.toString());
  } finally {
    await file.close();
  }
}

const source = await readMetadata('public/models/xg/xgbot.glb');
const { nodes, scene, scenes, materials, extensionsUsed } = source;
const bufferViews = [],
  accessors = [],
  binary = [];
let offset = 0;
function attribute(values, bounds = {}) {
  const bytes = Buffer.from(values.buffer, values.byteOffset, values.byteLength);
  binary.push(bytes);
  const bufferView = bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: bytes.length, target: 34962 }) - 1;
  offset += bytes.length;
  return accessors.push({ bufferView, componentType: 5126, type: 'VEC3', count: values.length / 3, ...bounds }) - 1;
}

const meshes = source.meshes.map(({ primitives, name, extras }) => {
  const spans = primitives.map((p) => source.accessors[p.attributes.POSITION]);
  const min = [0, 1, 2].map((i) => Math.min(...spans.map((s) => s.min[i])));
  const max = [0, 1, 2].map((i) => Math.max(...spans.map((s) => s.max[i])));
  const dims = max.map((v, i) => Math.max(0.001, v - min[i]));
  const mid = max.map((v, i) => (v + min[i]) / 2);
  const kind = extras?.part_name ?? name;
  const round = /wheel|shaft|spacer|sprocket|gear|pin\b|cyl_rod|barrel|air tank|standoff|spool/i.test(kind);
  const shape = round ? new CylinderGeometry(0.5, 0.5, 1, 16) : new BoxGeometry();
  if (round) {
    // The circular face spans the two most nearly equal extents.
    const errors = dims.map((_, i) => Math.abs(Math.log(dims[(i + 1) % 3] / dims[(i + 2) % 3])));
    const axis = errors.indexOf(Math.min(...errors));
    if (!axis) shape.rotateZ(Math.PI / 2);
    if (axis === 2) shape.rotateX(Math.PI / 2);
  }
  const geom = shape
    .scale(...dims)
    .translate(...mid)
    .toNonIndexed();
  geom.computeBoundingBox();
  const bounds = { min: geom.boundingBox.min.toArray(), max: geom.boundingBox.max.toArray() };
  const attributes = {
    POSITION: attribute(geom.attributes.position.array, bounds),
    NORMAL: attribute(geom.attributes.normal.array),
  };
  return { name, primitives: [{ attributes, material: primitives[0].material }] };
});
const doc = {
  asset: { version: '2.0', generator: 'CVS shared model' },
  nodes,
  scene,
  scenes,
  materials,
  extensionsUsed,
  meshes,
  accessors,
  bufferViews,
  buffers: [{ byteLength: offset }],
};
const json = Buffer.from(JSON.stringify(doc));
const pad = Buffer.alloc((4 - (json.length % 4)) % 4, 32);
const head = Buffer.alloc(20),
  bin = Buffer.alloc(8);
head.write('glTF');
head.writeUInt32LE(2, 4);
head.writeUInt32LE(28 + json.length + pad.length + offset, 8);
head.writeUInt32LE(json.length + pad.length, 12);
head.write('JSON', 16);
bin.writeUInt32LE(offset);
bin.write('BIN', 4);
await mkdir('dist-shared/models/xg', { recursive: true });
await writeFile('dist-shared/models/xg/xgbot.glb', Buffer.concat([head, json, pad, bin, ...binary]));
