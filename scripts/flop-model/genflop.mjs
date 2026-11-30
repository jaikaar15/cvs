// Generator for src/robots/flopParts.ts (Flop hero bot part list), authored from VEX's 3D build instructions.
// Units: inches. Robot frame: +X forward (intake), +Y left, +Z up, origin on the floor; arm frame: origin at the
// pivot, axes = chassis axes in the stowed pose; wheel/roller frames: centre, axis Y.
// Native part axes (as converted): beams/plates long X, width Y, holes Z; gears/wheels axis Z; shafts/standoffs long Z.
import fs from 'node:fs';

const OUT = process.argv[2];
const D2R = Math.PI / 180;

// ---------- small linear algebra ----------
const V = (x, y, z) => [x, y, z];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const scale = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const AX = { '+x': V(1, 0, 0), '-x': V(-1, 0, 0), '+y': V(0, 1, 0), '-y': V(0, -1, 0), '+z': V(0, 0, 1), '-z': V(0, 0, -1) };
// rotation matrix (rows) whose columns are images of native X, Y, Z
const fromCols = (cx, cy, cz) => [[cx[0], cy[0], cz[0]], [cx[1], cy[1], cz[1]], [cx[2], cy[2], cz[2]]];
const mul = (A, B) => A.map((r) => [0, 1, 2].map((j) => r[0] * B[0][j] + r[1] * B[1][j] + r[2] * B[2][j]));
const mulv = (A, v) => A.map((r) => r[0] * v[0] + r[1] * v[1] + r[2] * v[2]);
const rotX = (d) => { const c = Math.cos(d * D2R), s = Math.sin(d * D2R); return [[1, 0, 0], [0, c, -s], [0, s, c]]; };
const rotY = (d) => { const c = Math.cos(d * D2R), s = Math.sin(d * D2R); return [[c, 0, s], [0, 1, 0], [-s, 0, c]]; };
const rotZ = (d) => { const c = Math.cos(d * D2R), s = Math.sin(d * D2R); return [[c, -s, 0], [s, c, 0], [0, 0, 1]]; };
const I3 = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
/** orientation: native X -> `long`, native Z -> `face` (axis of holes / gear axle / shaft) */
function orient(long, face) {
  const x = typeof long === 'string' ? AX[long] : long, z = typeof face === 'string' ? AX[face] : face;
  return fromCols(x, cross(z, x), z);
}
/** Euler XYZ (deg) for R = Rz*Ry*Rx (partLibrary.rotQuat convention: X applied first) */
function euler(R) {
  const b = Math.asin(Math.max(-1, Math.min(1, -R[2][0])));
  let a, c;
  if (Math.abs(Math.cos(b)) > 1e-6) { a = Math.atan2(R[2][1], R[2][2]); c = Math.atan2(R[1][0], R[0][0]); }
  else { a = Math.atan2(-R[1][2], R[1][1]); c = 0; }
  const r = (v) => { let d = Math.round((v / D2R) * 100) / 100; if (Object.is(d, -0)) d = 0; if (d === -180) d = 180; return d; };
  return [r(a), r(b), r(c)];
}
const r3 = (v) => v.map((x) => { const t = Math.round(x * 1000) / 1000; return Object.is(t, -0) ? 0 : t; });

// ---------- part catalogue ----------
const P = {
  beam2x20: '228-2500-030', beam2x16: '228-2500-028', beam2x12: '228-2500-026', beam2x11: '228-2500-206', beam2x10: '228-2500-025',
  beam2x8: '228-2500-023', beam2x6: '228-2500-021', beam1x20: '228-2500-016', beam1x16: '228-2500-014', beam1x12: '228-2500-011',
  beam1x10: '228-2500-009', beam1x8: '228-2500-007', beam1x6: '228-2500-005',
  plate3x3: '228-2500-031', plate3x10: '228-2500-036', plate3x12: '228-2500-037', plate4x8: '228-2500-043', plate4x12: '228-2500-045',
  girder3x12: '228-2500-1600', sheet6x12: '228-2500-2712', sheet6x6: '228-2500-2711',
  gear60: '228-2500-215', gear36: '228-2500-214', gear12: '228-2500-213', spr8: '228-2500-232', spr16: '228-2500-233', chain: '228-2500-230',
  hub64: '228-2500-211', tire200: '228-2500-209', flapLong: '228-2500-242', tread: '228-2500-231',
  shaft12: '228-2500-263', shaft16: '228-2500-265', collar: '228-2500-143',
  standoff1: '228-2500-065', standoff2: '228-2500-067', standoff8: '228-2500-1061', miniSO: '228-2500-170',
  pin1x1: '228-2500-060', pin1x2: '228-2500-061', pin2x2: '228-2500-062',
  conn2x2: '228-2500-134', conn2x3: '228-2500-137', dconn2x2: '228-2500-220', dconnOff: '228-2500-277', angle30: '228-2500-147',
  motor: '228-2560', beam1x18: '228-2500-015', beam2x9: '228-2500-024', beam2x14: '228-2500-027', beam2x7: '228-2500-022', beam2x4: '228-2500-019', shaft4: '228-2500-120', shaft6: '228-2500-122',
  gear48: '228-2500-228', gear24: '228-2500-227', standoff4: '228-2500-070', standoff3: '228-2500-069', standoff6: '228-2500-072', sheetPin: '228-2500-099',
};
// colours sampled from the instruction renders
const C = {
  beam: '#b9bcc0', beamDk: '#8e9297', plateDk: '#4a4d52', charcoal: '#3d4045', blue: '#1d73d8', pin: '#2f86e8', black: '#222326',
  shaft: '#c9ccd0', white: '#f1f2f3', orange: '#f26b21', chain: '#3a3c40', sheet: '#eef0f2', gearBlue: '#1f74da',
};

const parts = [];
function put(step, part, body, pos, R, colour) {
  parts.push({ step, part, body, pos: r3(pos), rot: euler(R), ...(colour ? { colour } : {}) });
}

//@MODEL@
// ---------------------------------------------------------------------------------------------------------------------
const body = parts.map((p) => `  ${JSON.stringify(p)},`).join('\n').replace(/"(\w+)":/g, '$1: ');
const ts = `// GENERATED from VEX's official Flop 3D build instructions (instructions.online, 4063-2026-2027_viqrc_herobot_flop).
// Each entry is one VEX IQ part: VEX part number, the body it rides on, its centre (inches, in that body's frame) and its
// orientation (degrees, X applied first, then Y, then Z, about the body axes; native part axes: beams/plates long X,
// holes Z; gears/wheels/sprockets axle Z; shafts/standoffs long Z). See flopVisual.ts for how they are instanced.
export type FlopBody = 'chassis' | 'arm' | \`wheel:\${string}\` | \`roller:\${string}\`;
export interface FlopPart {
  step: number;
  part: string;
  body: FlopBody;
  pos: [number, number, number];
  rot: [number, number, number] | [number, number, number, number];
  colour?: string;
}

/** Key dimensions read off the instructions (inches; pivot in robot frame). */
export const FLOP_MEASURED = ${JSON.stringify(FLOP_MEASURED, null, 2).replace(/"(\w+)":/g, '$1:')} as const;

export const FLOP_PARTS: FlopPart[] = [
${body}
];
`;
fs.writeFileSync(OUT, ts);
console.log(`${parts.length} parts -> ${OUT}`);
