// Level Up (2026-27) field description, per Game Manual v2.1 (Appendix A figures + Game section).
//
// Frame (see types.ts): metres, Z up, origin = field centre at tile top. +X = 96 in length, +Y = 72 in width.
// Orientation: the Appendix A figures are portrait (blue pyramid bottom-left, red top-right). We rotate them 90 deg
// CCW so the field is landscape like the manual's Figure SG-1:
//     world x = -(figY - 48.5) in,   world y = (figX - 36.5) in      (figX in 0..73, figY in 0..97)
// giving: RED pyramid in the top-left corner (-X, +Y), BLUE pyramid bottom-right (+X, -Y).
// Blue robot starts top-centre (+Y wall, next to the red pyramid), red robot bottom-centre (-Y wall).
//
// Confirmed from Appendix A: pyramid 20.5/14.5/8.5 in squares at heights 2.5/5.0/8.0 in, backstop 6.25 in wide to 10 in;
// L4 top 24 in, 7 in octagon; barrier tube 0.84 in dia, 6.25 in tall; barrier floor strip 3 in wide, ~26 in long;
// all 24 starting bag coordinates (38 total bags); barrier / L4 post positions.
// Everything else is marked `UNVERIFIED:`.
import * as THREE from 'three';
import { IN, FIELD, FIELD_TRIM_BIT, type BagColor, type GoalDef } from '../types';

const HL = FIELD.length / 2; // 48 in, half length (X)
const HW = FIELD.width / 2; // 36 in, half width (Y)

// ---------------------------------------------------------------------------------------------------------------------
// Static data
// ---------------------------------------------------------------------------------------------------------------------

// Pyramid tiers (nested squares sharing the field corner). L1 outer/low ... L3 inner/high.
export const TIERS = [
  { kind: 'L1' as const, size: 20.5, z0: 0, z1: 2.5 },
  { kind: 'L2' as const, size: 14.5, z0: 2.5, z1: 5.0 },
  { kind: 'L3' as const, size: 8.5, z0: 5.0, z1: 8.0 },
];
const BACKSTOP = { len: 6.25, top: 10.0, bottom: 8.0, thick: 0.4 }; // UNVERIFIED: thickness (~0.3-0.4 in from top-view figure)

// Perimeter, measured from VEX's field CAD (228-2550-000, docs/field-cad.md): the wall stands 2.5 in above the
// playing surface (tile top); its inner face is 0.6 in outside the tile edge (a ledge at tile height fills the gap, so
// the walls enclose ~97.2 x 73.2 in, the manual's 97 x 73 outline) and it is ~1 in thick.
export const PERIMETER = { gap: 0.6 * IN, thick: 0.98 * IN, height: 2.5 * IN };
const WALL_H = PERIMETER.height;
/** outer face of the perimeter, measured from the field centre along X (the long axis) */
export const PERIMETER_OUT_X = 48 * IN + PERIMETER.gap + PERIMETER.thick;

// UNVERIFIED: floor goals are 6 in (half tile) wide x 36 in (3 tiles) strips on the short walls, starting at the pyramid edge;
// Load zones are 18 in ("a tile and a half") strips from the corner: Figure RSC3-1 / SG-1 show the tape colour change at
// |y| ≈ 18 in on both short walls. Each floor goal runs from there to the vertical face of its pyramid's L1 (y = ±15.5 in).

const rect = (x0: number, y0: number, x1: number, y1: number) => ({
  min: [x0 * IN, y0 * IN] as [number, number],
  max: [x1 * IN, y1 * IN] as [number, number],
});

/** inch rectangles */
const redFloor = rect(-48, -18, -42, 15.5);
const blueFloor = rect(42, -15.5, 48, 18);
const redLoad = rect(42, 18, 48, 36);
const blueLoad = rect(-48, -36, -42, -18);

export const LOAD_ZONES: Record<'red' | 'blue', { min: [number, number]; max: [number, number] }> = {
  red: redLoad,
  blue: blueLoad,
};

// L4 goals (uncoloured) and the barrier posts that sit on the same disc-shaped platforms. Positions in inches.
const L4_POS = { a: [12, 6] as const, b: [-12, -6] as const };
const L4_TOP_Z = 24 * IN;
const L4_HALF = 3.5 * IN; // 7 in across flats
// Barriers: tube runs from the long wall to a post platform. A comes from +Y wall at x=-12, B from -Y wall at x=+12.
const BARRIERS = [
  { id: 'A', x: -12, wallY: 36, dir: -1, postY: 6, stripX: [-13.3, -10.7] as const },
  { id: 'B', x: 12, wallY: -36, dir: 1, postY: -6, stripX: [10.7, 13.3] as const },
];
const TUBE_R = 0.42 * IN;
// Appendix A "Wall Structure and Floor Barrier": the 6.25 in dimension runs from the floor to the CENTRE of the 0.84 in
// rail, so its underside is ~5.83 in (low robots like Flop drive under it). The floor barrier under the rail is a low
// ramp (~1.8 in wide, ~0.4 in tall, 16.5° sides) — the 0.75 in on that drawing is the floor tile thickness.
const TUBE_CENTRE = 6.25 * IN;
const TUBE_TOP = TUBE_CENTRE + 0.42 * IN;
// Physics: a low rounded hump (cylinder segment, R 3 in, 0.3 in tall, ~2.6 in wide, ~26° edges) so wheels and
// low intakes ride over it the way they ride up the real 16.5° ramp; a square box stopped Flop's intake dead.
const STRIP = { width: 2.6 * IN, height: 0.3 * IN, humpR: 3 * IN };
// Shapes read off the reveal video (UNVERIFIED sizes): flanged grey bases, fat yellow posts, L4 sleeve/pole/wedge.
const FLANGE = { r: 3.25 * IN, h: 1.3 * IN };
const POST_R = 1.25 * IN;
const BARRIER_POST_TOP = 7.0 * IN;
const L4_SLEEVE_TOP = 3.5 * IN; // grey collar above the flange
const L4_POLE_R = 0.8 * IN;
const L4_SLAB = 0.75 * IN;
// Flat inverted-triangle support plate under the platform (reveal video), plus a perpendicular yellow gusset.
const L4_WEDGE = { z0: 16.0 * IN, z1: 24 * IN - 0.75 * IN, top: 7.0 * IN, thick: 0.25 * IN };
// Beam dimensions remain estimates from the reveal; use the same open frame for rendering and contact.
const AFRAME = { halfW: 3.2 * IN, depth: 1.0 * IN };

export const GOALS: GoalDef[] = [];
for (const [color, sx, sy] of [
  ['red', -1, 1],
  ['blue', 1, -1],
] as const) {
  for (const t of TIERS) {
    const xa = sx * 48, xb = sx * (48 - t.size);
    const ya = sy * 36, yb = sy * (36 - t.size);
    GOALS.push({
      id: `${color}-${t.kind}`,
      kind: t.kind,
      color,
      min: [Math.min(xa, xb) * IN, Math.min(ya, yb) * IN],
      max: [Math.max(xa, xb) * IN, Math.max(ya, yb) * IN],
      z: t.z1 * IN,
    });
  }
}
GOALS.push({ id: 'red-floor', kind: 'floor', color: 'red', ...redFloor, z: 0 });
GOALS.push({ id: 'blue-floor', kind: 'floor', color: 'blue', ...blueFloor, z: 0 });
for (const [id, p] of [['L4-a', L4_POS.a], ['L4-b', L4_POS.b]] as const) {
  GOALS.push({
    id,
    kind: 'L4',
    color: 'none',
    min: [p[0] * IN - L4_HALF, p[1] * IN - L4_HALF],
    max: [p[0] * IN + L4_HALF, p[1] * IN + L4_HALF],
    z: L4_TOP_Z,
  });
}

/** Field bags at match start (Appendix A coordinates, converted). Bag long axis (4 in) lies along world Y at yawDeg 90;
 *  yaw 0 = long axis along +X. */
export const BAG_STARTS: { id: string; color: BagColor; x: number; y: number; yawDeg: number }[] = (() => {
  // figure (figX, figY) inches
  const fig: Record<BagColor, [number, number][]> = {
    blue: [[24.5, 84.5], [36.5, 84.5], [48.5, 84.5], [6.5, 78.5], [6.5, 66.5], [36.5, 66.5], [66.5, 66.5], [42.5, 48.5]],
    red: [[24.5, 12.5], [36.5, 12.5], [48.5, 12.5], [66.5, 18.5], [6.5, 30.5], [36.5, 30.5], [66.5, 30.5], [30.5, 48.5]],
    yellow: [[30.5, 54.5], [42.5, 54.5], [30.5, 42.5], [42.5, 42.5]],
  };
  const out: { id: string; color: BagColor; x: number; y: number; yawDeg: number }[] = [];
  (Object.keys(fig) as BagColor[]).forEach((color) => {
    fig[color].forEach(([fx, fy], i) => {
      out.push({ id: `${color}-${i + 1}`, color, x: -(fy - 48.5) * IN, y: (fx - 36.5) * IN, yawDeg: 90 });
    });
  });
  return out;
})();

/** Robot start poses. Footprint 11 in wide (local Y) x 20 in long (local X = forward) x 15 in tall.
 *  Robots sit against their wall at the centre (Figure SG-1); red at -Y wall facing +Y, blue at +Y wall facing -Y. */
export const ROBOT_STARTS: Record<'red' | 'blue', { x: number; y: number; yawDeg: number; size: [number, number] }> = {
  red: { x: 0, y: -(36 - 10) * IN + 0.0005, yawDeg: 90, size: [20 * IN, 11 * IN] },
  blue: { x: 0, y: (36 - 10) * IN - 0.0005, yawDeg: -90, size: [20 * IN, 11 * IN] },
};

// ---------------------------------------------------------------------------------------------------------------------
// Robot Skills setup (RSC3, Figure RSC3-1)
// ---------------------------------------------------------------------------------------------------------------------
// Figure RSC3-1 (RSC3-1Anno.jpg) is an undimensioned top-down render, already landscape in our world orientation (red
// pyramid top-left). Positions were measured in pixels: the printed lines on the tiles calibrate it at 12.75 px/in, and
// all 16 red/blue bag centres fall within 0.1 in of the values below. They are written in Appendix A figure coordinates
// and converted exactly like BAG_STARTS. The result is the same 20 positions as the Teamwork layout (Appendix A
// "Bean Bag Locations", Figure FO-1 and Figure SG-1). In Skills, the only differences are the Driver Station contents and
// the single robot.

/** Field bags at the start of a Robot Skills Match (Figure RSC3-1): 8 red, 8 blue, 4 yellow, the same spots as Teamwork. */
export const SKILLS_BAG_STARTS: { id: string; color: BagColor; x: number; y: number; yawDeg: number }[] = (() => {
  // figure (figX, figY) inches, Appendix A frame. Order matches BAG_STARTS, so skills-<color>-i sits where <color>-i does.
  const fig: Record<BagColor, [number, number][]> = {
    blue: [[24.5, 84.5], [36.5, 84.5], [48.5, 84.5], [6.5, 78.5], [6.5, 66.5], [36.5, 66.5], [66.5, 66.5], [42.5, 48.5]],
    red: [[24.5, 12.5], [36.5, 12.5], [48.5, 12.5], [66.5, 18.5], [6.5, 30.5], [36.5, 30.5], [66.5, 30.5], [30.5, 48.5]],
    // UNVERIFIED (to about 1 in): the printed logo splits the yellow bags' colour blobs, so these were confirmed by eye
    // plus partial blobs within about 1 in. They sit on the same four tile-line crossings as in Teamwork.
    yellow: [[30.5, 54.5], [42.5, 54.5], [30.5, 42.5], [42.5, 42.5]],
  };
  const out: { id: string; color: BagColor; x: number; y: number; yawDeg: number }[] = [];
  (Object.keys(fig) as BagColor[]).forEach((color) => {
    fig[color].forEach(([fx, fy], i) => {
      // Bags render 3.06 x 4.0 in, long axis vertical in the figure (= world Y), hence yaw 90 as in Teamwork.
      out.push({ id: `skills-${color}-${i + 1}`, color, x: -(fy - 48.5) * IN, y: (fx - 36.5) * IN, yawDeg: 90 });
    });
  });
  return out;
})();

/** Robot Skills start pose (RSC3): the position that shares a wall with the RED pyramid, i.e. the +Y wall centre, which
 *  is Team 2's (ROBOT_STARTS.blue) Teamwork spot. Figure RSC3-1's highlighted robot measures x -5.4..5.5 in and
 *  y 16.4..36.6 in (11 x 20 in against the +Y wall). */
export const SKILLS_ROBOT_START: { x: number; y: number; yawDeg: number; size: [number, number] } = {
  x: 0,
  y: (36 - 10) * IN - 0.0005,
  yawDeg: -90, // UNVERIFIED: facing into the field (-Y), as Team 2 in Teamwork; the figure does not show which way it faces
  size: [20 * IN, 11 * IN],
};

/** Bags off the field at the start of a Robot Skills Match. Figure RSC3-1 shows them inside the red Driver Station
 *  outline, to the right of the field (+X), near the red Load Zone corner. */
export const SKILLS_OFF_FIELD = {
  driverStation: 'red' as const,
  /** RSC3: four red and four blue, all loaded through the red Load Zone (RSC4). The blue station and zone are unused. */
  matchLoads: { red: 4, blue: 4 },
  /** UNVERIFIED (inferred): the single yellow bag in the red Driver Station is the robot's Preload (SG5). RSC3's text does
   *  not mention it, but RSC5 says a reset robot "does not get a new Preload". Teamwork's Figure FO-1 shows each team's
   *  yellow preload in its Driver Station the same way. A yellow bag also could not be a Match Load (SG7: Loads match
   *  the zone colour). */
  preload: { color: 'yellow' as const, count: 1 },
};

export const SKILLS_NOTES = [
  'Robot Skills field setup (Game Manual v2.1, RSC3 and Figure RSC3-1).',
  'On the field: 20 bean bags (8 red, 8 blue, 4 yellow) in exactly the Teamwork positions. Pixel measurements of',
  'Figure RSC3-1 match Appendix A "Bean Bag Locations", Figure FO-1 and Figure SG-1 to within 0.1 in. None start on a goal.',
  'Off the field: the red Driver Station holds 4 red + 4 blue Match Loads (RSC3), all loaded through the red Load Zone',
  '(RSC4). The blue Driver Station and blue Load Zone are unused. There is also 1 yellow bag in the red Driver Station',
  '(the "1 yellow outside the Field, upper right" in the alt text).',
  'UNVERIFIED: that yellow bag is taken to be the robot\'s Preload (SG5). The rule text never says so, but RSC5 refers',
  'to a Skills Preload, and a yellow bag cannot be a Match Load.',
  'Skills total: 29 of the 38 bags (12 red, 12 blue, 5 yellow).',
  'Robot: one robot, 11 x 20 in, centred on the +Y wall shared with the red pyramid (= ROBOT_STARTS.blue).',
  'UNVERIFIED: facing -Y.',
  'Where RSC3 says the Skills layout "differs from" Teamwork, the figure only shows Driver Station contents and robot count',
  'differing. The field bags do not change.',
].join(' ');

// ---------------------------------------------------------------------------------------------------------------------
// Shared static-part list (drives both MJCF and meshes)
// ---------------------------------------------------------------------------------------------------------------------
type V3 = [number, number, number];
interface Part {
  name: string;
  shape: 'box' | 'cyl' | 'capsule';
  /** cyl, physics only: collide as the L4 octagon prism (7 in across flats, L4_HALF) instead of a cylinder.
   *  MuJoCo's cylinder-vs-box contact flings a bean bag that lands tilted on a thin flat cylinder (the L4 top) at
   *  several m/s; a convex mesh doesn't. */
  octagon?: boolean;
  /** physics only: collide as a horizontal cylinder along a->b with radius r instead of `shape` (used for ramps) */
  hump?: { a: V3; b: V3; r: number };
  /** box: centre + half sizes; cyl: centre + [r, halfHeight(Z)]; capsule: a/b endpoints + [r] */
  c?: V3;
  h?: V3;
  /** box rotation about world Y; shared by MuJoCo and the rendered beam. */
  pitch?: number;
  r?: number;
  hh?: number;
  a?: V3;
  b?: V3;
  rgba: [number, number, number, number];
  /** box only: distinct top colour (for pyramid tiers). */
  top?: [number, number, number, number];
  /** visual only: skip in MJCF */
  visualOnly?: boolean;
  /** low trim (FIELD_TRIM_BIT): collides with bags and robot wheels only */
  trim?: boolean;
  metal?: boolean;
}
const RED: Part['rgba'] = [0.78, 0.1, 0.14, 1];
const BLUE: Part['rgba'] = [0.1, 0.38, 0.8, 1];
const YEL: Part['rgba'] = [0.95, 0.82, 0.1, 1];
const GREY_SURF: Part['rgba'] = [0.3, 0.32, 0.34, 1];
const WALL_GREY: Part['rgba'] = [0.78, 0.79, 0.8, 1];
const PVC: Part['rgba'] = [0.93, 0.93, 0.9, 1];
const BEAM_GREY: Part['rgba'] = [0.45, 0.46, 0.48, 1];
const DARK: Part['rgba'] = [0.12, 0.12, 0.13, 1];
const PURPLE: Part['rgba'] = [0.45, 0.2, 0.6, 1];

function boxFromMinMax(name: string, x0: number, y0: number, x1: number, y1: number, z0: number, z1: number,
  rgba: Part['rgba'], extra: Partial<Part> = {}): Part {
  return {
    name, shape: 'box', rgba,
    c: [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2],
    h: [(x1 - x0) / 2, (y1 - y0) / 2, (z1 - z0) / 2],
    ...extra,
  };
}

function buildParts(): Part[] {
  const P: Part[] = [];
  // floor (physics only; the meshes draw tiles instead)
  P.push({ name: 'field:floor', shape: 'box', c: [0, 0, -0.05], h: [3, 3, 0.05], rgba: [0.78, 0.78, 0.8, 1], visualOnly: false });

  // perimeter
  const ix = HL + PERIMETER.gap, iy = HW + PERIMETER.gap, ox = ix + PERIMETER.thick, oy = iy + PERIMETER.thick;
  P.push(boxFromMinMax('field:perimeter-n', -ox, iy, ox, oy, 0, WALL_H, WALL_GREY));
  P.push(boxFromMinMax('field:perimeter-s', -ox, -oy, ox, -iy, 0, WALL_H, WALL_GREY));
  P.push(boxFromMinMax('field:perimeter-w', -ox, -iy, -ix, iy, 0, WALL_H, WALL_GREY));
  P.push(boxFromMinMax('field:perimeter-e', ix, -iy, ox, iy, 0, WALL_H, WALL_GREY));

  // pyramids: nested slabs; each tier's slab top is the scoring surface `goal:<color>-<tier>`
  for (const [color, sx, sy, rgba] of [['red', -1, 1, RED], ['blue', 1, -1, BLUE]] as const) {
    for (const t of TIERS) {
      const xa = sx * HL, xb = sx * (HL - t.size * IN);
      const ya = sy * HW, yb = sy * (HW - t.size * IN);
      P.push(boxFromMinMax(`goal:${color}-${t.kind}`, Math.min(xa, xb), Math.min(ya, yb), Math.max(xa, xb), Math.max(ya, yb),
        0, t.z1 * IN, rgba, { top: GREY_SURF }));
    }
    // backstop along the long wall (+Y wall for red, -Y wall for blue), 8..10 in high, in the pyramid corner
    const bx0 = sx > 0 ? HL - BACKSTOP.len * IN : -HL;
    const bx1 = sx > 0 ? HL : -HL + BACKSTOP.len * IN;
    const by0 = sy > 0 ? HW - BACKSTOP.thick * IN : -HW;
    const by1 = sy > 0 ? HW : -HW + BACKSTOP.thick * IN;
    P.push(boxFromMinMax(`field:${color}-backstop`, bx0, by0, bx1, by1, BACKSTOP.bottom * IN, BACKSTOP.top * IN, DARK));
  }

  // L4 goals (shape from the reveal video): flanged base, thick yellow sleeve, thinner pole, an inverted grey
  // wedge printed "VEX IQ ROBOTICS COMPETITION", and the octagon platform on top (scoring surface at 24 in).
  for (const [id, p] of [['a', L4_POS.a], ['b', L4_POS.b]] as const) {
    const cx = p[0] * IN, cy = p[1] * IN;
    P.push({ name: `field:L4-${id}-base`, shape: 'cyl', c: [cx, cy, FLANGE.h / 2], r: FLANGE.r, hh: FLANGE.h / 2, rgba: DARK });
    P.push({ name: `field:L4-${id}-sleeve`, shape: 'cyl', c: [cx, cy, (FLANGE.h + L4_SLEEVE_TOP) / 2], r: POST_R, hh: (L4_SLEEVE_TOP - FLANGE.h) / 2, rgba: YEL });
    P.push({ name: `field:L4-${id}-post`, shape: 'cyl', c: [cx, cy, (L4_SLEEVE_TOP + L4_WEDGE.z0) / 2], r: L4_POLE_R, hh: (L4_WEDGE.z0 - L4_SLEEVE_TOP) / 2, rgba: YEL });
    // UNVERIFIED: plate proportions read off the reveal video; collision covers the wide upper half of the triangle.
    P.push(boxFromMinMax(`field:L4-${id}-wedge`, cx - L4_WEDGE.top / 4, cy - L4_WEDGE.thick / 2, cx + L4_WEDGE.top / 4, cy + L4_WEDGE.thick / 2,
      (L4_WEDGE.z0 + L4_WEDGE.z1) / 2, L4_WEDGE.z1, DARK));
    // the 7 in octagon (across flats); drawn as a 3.6 in cylinder, collides as the octagon itself (see Part.octagon)
    P.push({ name: `goal:L4-${id}`, shape: 'cyl', c: [cx, cy, L4_TOP_Z - L4_SLAB / 2], r: 3.6 * IN, hh: L4_SLAB / 2, rgba: PURPLE, octagon: true });
  }

  // Barriers (reveal video): grey A-frame "wall structure" at the wall, a 0.84 in yellow rail at 6.25 in running to a
  // fat yellow post on a flanged base, and a bevelled 0.75 in yellow floor strip underneath. No solid wall.
  for (const b of BARRIERS) {
    const x = b.x * IN;
    const wy = b.wallY * IN;
    const inward = -Math.sign(b.wallY);
    const py = b.postY * IN;
    // A solid footprint here used to create invisible collisions beside and inside the A-frame.
    // Individual oriented boxes retain contact on the visible legs, braces, foot and hub.
    const frameY = wy + inward * AFRAME.depth / 2;
    const beam = (id: string, x0: number, z0: number, x1: number, z1: number, width = .5 * IN) => {
      P.push({ name: `field:wall-structure-${b.id}-${id}`, shape: 'box', rgba: DARK,
        c: [x + (x0 + x1) / 2, frameY, (z0 + z1) / 2],
        h: [Math.hypot(x1 - x0, z1 - z0) / 2, .125 * IN, width / 2],
        pitch: -Math.atan2(z1 - z0, x1 - x0) });
    };
    const hw = AFRAME.halfW, top = TUBE_CENTRE;
    beam('left', -hw + .3 * IN, .25 * IN, -.35 * IN, top);
    beam('right', hw - .3 * IN, .25 * IN, .35 * IN, top);
    beam('cross', -hw * .72, 1.8 * IN, hw * .72, 1.8 * IN);
    beam('centre', 0, .25 * IN, 0, top - .2 * IN, .4 * IN);
    beam('foot', -hw, .25 * IN, hw, .25 * IN);
    P.push({ name: `field:wall-structure-${b.id}-hub`, shape: 'box', rgba: DARK,
      c: [x, frameY, top], h: [.6 * IN, .3 * IN, .55 * IN] });
    // rail: from the A-frame apex, through the barrier post, on to the L4 pole on the same line (reveal video)
    const l4y = (b.id === 'A' ? L4_POS.b : L4_POS.a)[1] * IN;
    P.push({ name: `field:barrier-${b.id}-tube`, shape: 'capsule', a: [x, wy + inward * AFRAME.depth / 2, TUBE_TOP - TUBE_R],
      b: [x, l4y - inward * L4_POLE_R, TUBE_TOP - TUBE_R], r: TUBE_R, rgba: YEL });
    // floor strip: 3 in wide, 0.75 in tall, 26 in long from the wall
    const sy0 = b.wallY > 0 ? b.wallY - 26 : b.wallY;
    const sy1 = b.wallY > 0 ? b.wallY : b.wallY + 26;
    const zc = STRIP.height - STRIP.humpR;
    P.push(boxFromMinMax(`field:barrier-${b.id}-strip`, b.stripX[0] * IN, sy0 * IN, b.stripX[1] * IN, sy1 * IN, 0, STRIP.height, YEL,
      { hump: { a: [x, sy0 * IN, zc], b: [x, sy1 * IN, zc], r: STRIP.humpR } }));
    // post on a flanged base
    P.push({ name: `field:barrier-${b.id}-base`, shape: 'cyl', c: [x, py, FLANGE.h / 2], r: FLANGE.r, hh: FLANGE.h / 2, rgba: DARK });
    P.push({ name: `field:barrier-${b.id}-post`, shape: 'cyl', c: [x, py, (FLANGE.h + BARRIER_POST_TOP) / 2], r: POST_R, hh: (BARRIER_POST_TOP - FLANGE.h) / 2, rgba: YEL });
  }

  // beams (UNVERIFIED: 0.5 in wide x 0.3 in tall)
  const BW = 0.25 * IN, BH = 0.3 * IN;
  // Physics: a low rounded hump of the same height with 30° edges (~2.2 in wide), so wheels and RoboHive's floor-level
  // scoop ride over the border into the Load Zone / Floor Goal instead of stopping dead on a square step. Kept narrow:
  // a wider hump tilted a robot driving along the border enough to lift its scoop off the floor.
  const BEAM_R = BH / (1 - Math.cos(30 * Math.PI / 180));
  const beam = (name: string, x0: number, y0: number, x1: number, y1: number, rgba: Part['rgba']) =>
    P.push(boxFromMinMax(name, x0 - (x0 === x1 ? BW : 0), y0 - (y0 === y1 ? BW : 0), x1 + (x0 === x1 ? BW : 0), y1 + (y0 === y1 ? BW : 0), 0, BH, rgba,
      { trim: true, hump: { a: [x0, y0, BH - BEAM_R], b: [x1, y1, BH - BEAM_R], r: BEAM_R } }));
  const f = (v: number) => v * IN;
  beam('field:beam-red-floor-inner', f(-42), f(-18), f(-42), f(15.5), RED);
  beam('field:beam-red-floor-end', f(-48), f(-18), f(-42), f(-18), BEAM_GREY);
  beam('field:beam-blue-floor-inner', f(42), f(-15.5), f(42), f(18), BLUE);
  beam('field:beam-blue-floor-end', f(42), f(18), f(48), f(18), BEAM_GREY);
  beam('field:beam-blue-load-inner', f(-42), f(-36), f(-42), f(-18), BLUE);
  beam('field:beam-red-load-inner', f(42), f(18), f(42), f(36), RED);
  return P;
}

const PARTS = buildParts();

/** Overlay geometry for the strategy map, projected from the same arena as the simulation. */
export const BARRIER_OUTLINES = PARTS.filter(part => /barrier-.*-(tube|base)$/.test(part.name)).map(part => {
  const radius = part.r!;
  const a = part.a ?? part.c!;
  const b = part.b ?? a;
  return {
    min: [Math.min(a[0], b[0]) - radius, Math.min(a[1], b[1]) - radius] as [number, number],
    max: [Math.max(a[0], b[0]) + radius, Math.max(a[1], b[1]) + radius] as [number, number],
    rail: part.shape === 'capsule',
  };
});


// ---------------------------------------------------------------------------------------------------------------------
// MJCF
// ---------------------------------------------------------------------------------------------------------------------
const n = (v: number) => (Math.abs(v) < 1e-9 ? 0 : v).toFixed(5);
const v3 = (v: V3) => `${n(v[0])} ${n(v[1])} ${n(v[2])}`;
const rgbaStr = (c: Part['rgba']) => c.map((x) => x.toFixed(3)).join(' ');

/** <worldbody> children: all static collision geometry (floor, perimeter, pyramids, L4, barriers, beams). */
/** fieldMjcf() as a stand-alone model wrapper needs it: its <asset> blocks (top level) and its worldbody geoms. */
export function fieldMjcfParts(): { assets: string; body: string } {
  const assets: string[] = [];
  const body = fieldMjcf().replace(/<asset>[\s\S]*?<\/asset>/g, (a) => { assets.push(a); return ''; });
  return { assets: assets.join('\n'), body };
}

export function fieldMjcf(): string {
  const lines: string[] = [];
  for (const p of PARTS) {
    if (p.visualOnly) continue;
    const base = `name="${p.name}" rgba="${rgbaStr(p.rgba)}" friction="0.9"${p.trim ? ` contype="${FIELD_TRIM_BIT}" conaffinity="${1 | FIELD_TRIM_BIT}"` : ''}`;
    if (p.hump) {
      lines.push(`<geom ${base} type="cylinder" fromto="${v3(p.hump.a)} ${v3(p.hump.b)}" size="${n(p.hump.r)}"/>`);
    } else if (p.shape === 'box') {
      lines.push(`<geom ${base} type="box" pos="${v3(p.c!)}" size="${v3(p.h!)}"${p.pitch === undefined ? '' : ` quat="${n(Math.cos(p.pitch / 2))} 0 ${n(Math.sin(p.pitch / 2))} 0"`}/>`);
    } else if (p.shape === 'cyl') {
      const hh = p.hh!, c = p.c!;
      if (p.octagon) {
        const mesh = `${p.name.replace(/[^a-z0-9]+/gi, '-')}-oct`, R = p.octagon === true ? L4_HALF / Math.cos(Math.PI / 8) : 0, verts: number[] = [];
        for (let i = 0; i < 8; i++) {
          const a = Math.PI / 8 + (i * Math.PI) / 4;
          verts.push(R * Math.cos(a), R * Math.sin(a), hh, R * Math.cos(a), R * Math.sin(a), -hh);
        }
        lines.push(`<asset><mesh name="${mesh}" vertex="${verts.map(n).join(' ')}"/></asset>`);
        lines.push(`<geom ${base} type="mesh" mesh="${mesh}" pos="${v3(c)}"/>`);
      } else lines.push(`<geom ${base} type="cylinder" pos="${v3(c)}" size="${n(p.r!)} ${n(hh)}"/>`);
    } else {
      lines.push(`<geom ${base} type="capsule" fromto="${v3(p.a!)} ${v3(p.b!)}" size="${n(p.r!)}"/>`);
    }
  }
  return lines.join('\n');
}

// ---------------------------------------------------------------------------------------------------------------------
// three.js meshes (styled after the official Level Up reveal; all graphics are procedural canvas textures)
// ---------------------------------------------------------------------------------------------------------------------
const VIS = {
  red: '#d42a2a',
  blue: '#18a6df',
  yellow: '#f2d23c',
  tileWhite: '#e8eaec',
  wall: '#e4e6e8',
  top: '#444950',
  l4: '#555d66',
  flange: '#6b6f75',
  truss: '#5d6168',
  dark: '#2c2f33',
};

type Ctx = CanvasRenderingContext2D;
/** Canvas textures need a DOM; under node (tests) we return null and fall back to flat colours. */
function canvasTex(w: number, h: number, draw: (c: Ctx, w: number, h: number) => void, repeat = false): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  const c = cv.getContext('2d');
  if (!c) return null;
  draw(c, w, h);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
const stdMat = (color: string, rough = 0.6, map?: THREE.Texture | null, extra: THREE.MeshStandardMaterialParameters = {}) =>
  new THREE.MeshStandardMaterial({ color: map ? 0xffffff : new THREE.Color(color), roughness: rough, map: map ?? null, ...extra });

/** one 12 in foam tile: light foam, dot-pair holes, black seam strips (0.3 in per tile edge) with white dot pairs. */
function tileTexture(): THREE.CanvasTexture | null {
  return canvasTex(512, 512, (c, w, h) => {
    c.fillStyle = VIS.tileWhite;
    c.fillRect(0, 0, w, h);
    // Fine, fixed foam grain softens the broad white tile at close range.
    let seed = 9137;
    for (let i = 0; i < 8000; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      c.fillStyle = seed & 1 ? 'rgba(62,70,79,.065)' : 'rgba(255,255,255,.19)';
      c.fillRect((seed >>> 8) % w, (seed >>> 18) % h, 2, 1);
    }
    const pitch = 32;
    c.fillStyle = '#c4c8cd';
    for (let y = 48; y < h - 24; y += pitch)
      for (let x = 48; x < w - 24; x += pitch) {
        c.beginPath(); c.arc(x, y, 2.3, 0, 7); c.arc(x + 9, y, 2.3, 0, 7); c.fill();
      }
    const s = 13; // 0.3 in of 12 in * 512
    c.fillStyle = '#101113';
    c.fillRect(0, 0, w, s); c.fillRect(0, h - s, w, s); c.fillRect(0, 0, s, h); c.fillRect(w - s, 0, s, h);
    c.fillStyle = '#f4f5f6';
    for (let p = 32; p < w; p += 64) {
      for (const [x, y] of [[p, s / 2], [p, h - s / 2], [s / 2, p], [w - s / 2, p]] as const) {
        const hz = y === s / 2 || y === h - s / 2;
        for (const o of [-5, 5]) { c.beginPath(); c.arc(hz ? x + o : x, hz ? y : y + o, 1.9, 0, 7); c.fill(); }
      }
    }
  }, true);
}

// ---- graphics helpers ------------------------------------------------------------------------------------------------
const physMat = (color: string, map: THREE.Texture | null, rough = 0.42, clearcoat = 0.6) =>
  new THREE.MeshPhysicalMaterial({ color: map ? 0xffffff : new THREE.Color(color), map, roughness: rough, metalness: 0, clearcoat, clearcoatRoughness: 0.22 });

/** White face print traced in normalized coordinates from the reveal's pyramid close-up.
 * The raised E joins at the left, while the v and x share a lower cap line. */
function drawVexIQ(c: Ctx, cx: number, cy: number, h: number, color = '#fff') {
  c.save();
  c.translate(cx, cy);
  c.scale(h / 100, h / 100);
  c.translate(-213, -50);
  c.fillStyle = color;
  const glyphs = [
    'M0 34 H16 L46 83 L77 34 H93 L53 100 H39 Z',
    'M102 0 H156 Q163 0 163 7 V16 H115 Q108 16 108 22 V35 H154 V50 H108 V76 Q108 83 115 83 H163 V99 H108 Q93 99 93 84 V17 Q93 0 102 0 Z',
    'M171 33 H191 L218 55 L245 33 H265 L228 65 L268 99 H247 L218 75 L189 99 H167 L207 65 Z',
    'M292 31 H322 L320 42 H313 L307 86 H314 L312 98 H280 L282 86 H289 L296 42 H290 Z',
    'M345 30 H398 Q409 30 407 42 L401 84 Q400 91 394 94 L401 100 H381 L378 97 H337 Q326 97 328 84 L334 43 Q336 30 345 30 Z M353 44 L347 83 H373 L368 75 H383 L388 44 Z',
  ];
  for (const glyph of glyphs) c.fill(new Path2D(glyph), 'evenodd');
  c.restore();
}

// White modules on the alliance-coloured substrate, sampled from the two
// marked faces and checked against tagCircle21h7 codewords 0 and 1.
const PYRAMID_TAGS = [
  ['000101000','000000000','001111100','001011100','001111101','101010101','001111100','000000000','000000000'],
  ['000001000','000000000','001111100','101001100','001001101','101000101','001111100','000000000','000011000'],
];
function drawAprilTag(c: Ctx, id: number, cx: number, cy: number, size: number) {
  const cell = size / 9;
  c.fillStyle = '#f6f6f1';
  PYRAMID_TAGS[id].forEach((row,y) => [...row].forEach((bit,x) => {
    if (bit === '1') c.fillRect(Math.round(cx+(x-4.5)*cell),Math.round(cy+(y-4.5)*cell),
      Math.round(cx+(x-3.5)*cell)-Math.round(cx+(x-4.5)*cell),
      Math.round(cy+(y-3.5)*cell)-Math.round(cy+(y-4.5)*cell));
  }));
}

function tierFaceTexture(hex: string, wIn: number, hIn: number, tier: number, variant: number): THREE.CanvasTexture | null {
  const ppi = 56;
  return canvasTex(Math.round(wIn * ppi), Math.round(hIn * ppi), (c, w, h) => {
    const g = c.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, hex); g.addColorStop(1, shade(hex, -0.12));
    c.fillStyle = g; c.fillRect(0, 0, w, h);
    c.fillStyle = 'rgba(255,255,255,0.5)'; c.fillRect(0, 0, w, ppi * 0.06);
    c.fillStyle = 'rgba(0,0,0,0.16)'; c.fillRect(0, h - ppi * 0.1, w, ppi * 0.1);
    // bolt pairs near both bottom corners
    c.fillStyle = 'rgba(255,255,255,0.9)';
    for (const x of [ppi * 0.55, w - ppi * 0.55]) for (const o of [-0.17, 0.17]) { c.beginPath(); c.arc(x + o * ppi, h - ppi * 0.42, ppi * 0.14, 0, 7); c.fill(); }
    if (tier === 1) {
      drawVexIQ(c, w * 0.5, h * 0.5, h * 0.55);
    } else if (tier === 2) {
      const s = h * .89, cx = w * .50, cy = h * .51;
      drawAprilTag(c, variant, cx, cy, s);
      c.fillStyle = '#fff';
      c.font = `700 ${Math.round(h * 0.11)}px "Helvetica Neue", Arial, sans-serif`;
      c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText(String(variant), cx - s * 0.45, cy - s * 0.44);
    }
  });
}

function shade(hex: string, k: number): string {
  const n = parseInt(hex.slice(1), 16);
  const f = (v: number) => Math.max(0, Math.min(255, Math.round(v + (k < 0 ? v * k : (255 - v) * k))));
  return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`;
}

/** Tier top. Drawn in the pyramid's corner frame: canvas (0,0) = field corner, +x along the wall, +y away from the
 *  other wall; S = this tier's size, S2 = next tier's size (0 for L3). */
function tierTopTexture(label: string, S: number, S2: number): THREE.CanvasTexture | null {
  const ppi = 64;
  return canvasTex(Math.round(S*ppi), Math.round(S*ppi), c => {
    c.scale(ppi,ppi);
    c.fillStyle = VIS.top; c.fillRect(0,0,S,S);
    const yellow = '#f3e88a';
    // Artwork is measured from the two visible outside edges. The yellow line
    // follows the inner step; the white lanes meet a double diagonal rivet seam.
    const lane = S2 ? 1.40 : 1.13;
    const outer = S-.48, inner = outer-lane;
    const labelWidth = S2 ? 3.50 : 2.65;
    const start = labelWidth+.88;
    function laneArtwork() {
      c.save();
      c.beginPath(); c.moveTo(start,inner); c.lineTo(inner-.74,inner);
      c.lineTo(outer-.74,outer); c.lineTo(start,outer); c.closePath(); c.clip();
      c.fillStyle='#f4f4ee';
      const pitch=S2 ? .60 : .48;
      for(let x=start-lane; x<S; x+=pitch) {
        c.beginPath(); c.moveTo(x,outer); c.lineTo(x+.53*pitch,outer);
        c.lineTo(x+.53*pitch+lane,inner); c.lineTo(x+lane,inner); c.fill();
      }
      c.restore();
      c.fillStyle='#e4e6e2';
      for(const x of [.35,.72,S*.48,S*.48+.37,S-.88,S-.50]) {
        c.beginPath();c.arc(x,S-.21,.11,0,2*Math.PI);c.fill();
      }
      // The corner fastening rows run diagonally between the upper riser and the lip.
      for(let t=S2+.5;t<S-.48;t+=.38) {
        if(!S2 && t<S-2.1) continue;
        c.beginPath();c.arc(t-.21,t+.14,.095,0,2*Math.PI);c.fill();
      }
    }
    laneArtwork();
    c.save();c.transform(0,1,1,0,0,0);laneArtwork();c.restore();
    for(const second of [false,true]) {
      c.save();
      const along=.60+labelWidth/2, across=(inner+outer)/2;
      c.translate(second?across:along,second?along:across);
      if(second)c.rotate(-Math.PI/2);
      levelMark(c,label.slice(1),labelWidth,lane);c.restore();
    }
    c.strokeStyle=yellow;c.lineWidth=.065;c.lineJoin='miter';
    if (S2) {
      const inset=S2+1.30, bevel=1.10;
      c.beginPath();c.moveTo(.55,S2+.35);c.lineTo(1.55,inset);
      c.lineTo(inset-bevel,inset);c.lineTo(inset,inset-bevel);
      c.lineTo(inset,1.55);c.lineTo(S2+.35,.55);c.stroke();
      for(const second of [false,true]){
        c.save();if(second)c.transform(0,1,1,0,0,0);
        c.beginPath();c.moveTo(.7,inner-.25);c.lineTo(start-.25,inner-.25);
        c.lineTo(start+.05,inner-.50);c.lineTo(inner-.85,inner-.50);c.stroke();
        c.restore();
      }
    } else {
      // The L3 bullseye is a filled clipped square inside a larger chamfered
      // outline, offset towards the backstop to leave room for both L3 labels.
      const center=S*.40;
      for(const [half,cut,filled] of [[2.44,.97,false],[1.34,.55,true]] as const){
        const a=center-half,b=center+half;
        const points=[[a+cut,a],[b-cut,a],[b,a+cut],[b,b-cut],
          [b-cut,b],[a+cut,b],[a,b-cut],[a,a+cut]];
        c.beginPath();points.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));
        c.closePath();c.fillStyle=yellow;if(filled)c.fill();else c.stroke();
      }
    }
  });
}

// Intersect the deck's reflected view ray with the two printed panels directly
// above it. Sampling the actual panel artwork keeps the AprilTags, wordmark and
// fasteners in register as the camera moves, without rendering extra scene passes.
function reflectRiser(deck: THREE.MeshPhysicalMaterial, faceX: THREE.Mesh, faceY: THREE.Mesh, size: number, height: number, sx: number, sy: number) {
  deck.onBeforeCompile = shader => {
    shader.uniforms.panelX = {value:(faceX.material as THREE.MeshPhysicalMaterial).map};
    shader.uniforms.panelY = {value:(faceY.material as THREE.MeshPhysicalMaterial).map};
    shader.uniforms.panelOrigin = {value:new THREE.Vector3(faceX.position.x,faceY.position.y,faceX.position.z-height/2)};
    shader.uniforms.panelSize = {value:new THREE.Vector2(size,height)};
    shader.uniforms.cornerSide = {value:new THREE.Vector2(sx,sy)};
    shader.vertexShader = 'varying vec3 deckWorld;\n'+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\ndeckWorld=(modelMatrix*vec4(transformed,1.)).xyz;');
    shader.fragmentShader = `varying vec3 deckWorld;
uniform sampler2D panelX, panelY;
uniform vec3 panelOrigin;
uniform vec2 panelSize, cornerSide;
` + shader.fragmentShader.replace('#include <opaque_fragment>', `
vec3 rayDir=reflect(normalize(deckWorld-cameraPosition),vec3(0.,0.,1.));
vec3 delta=deckWorld-panelOrigin;
vec3 panelColor=vec3(0.);
float weight=0.;
for(int axis=0;axis<2;axis++){
  float d=axis==0?rayDir.x:rayDir.y;
  if(abs(d)<0.00001)continue;
  float t=-(axis==0?delta.x:delta.y)/d;
  if(t<=0.)continue;
  vec3 hit=delta+t*rayDir;
  float u=axis==0?(-cornerSide.x*hit.y/panelSize.x + .5*(1.+cornerSide.x*cornerSide.y)):
                    (cornerSide.y*hit.x/panelSize.x + .5*(1.-cornerSide.x*cornerSide.y));
  vec2 uv=vec2(u,hit.z/panelSize.y);
  if(any(lessThan(uv,vec2(0.)))||any(greaterThan(uv,vec2(1.))))continue;
  panelColor=axis==0?texture2D(panelX,uv).rgb:texture2D(panelY,uv).rgb;
  weight=.28+.35*pow(1.-clamp(rayDir.z,0.,1.),2.);
  break;
}
outgoingLight=mix(outgoingLight,panelColor,weight);
#include <opaque_fragment>`);
  };
}

// Broad, angular screen-printed numerals, sized independently of system fonts.
function levelMark(c: Ctx, digit:string, width:number,height:number) {
  c.save();c.scale(width/2,height);c.translate(-1,-.5);
  c.fillStyle='#f5f5f1';
  function polygon(points:number[][]) {
    c.beginPath();points.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));c.closePath();c.fill();
  }
  polygon([[0,0],[.23,0],[.23,.77],[.88,.77],[.88,1],[0,1]]);
  if(digit==='4') {
    polygon([[1.53,0],[1.82,0],[1.82,.60],[2,.60],[2,.79],[1.82,.79],[1.82,1],[1.58,1],[1.58,.79],[.98,.79],[.98,.58],[1.53,0],[1.56,.22],[1.22,.60],[1.58,.60],[1.58,.22]]);
  } else if(digit==='1') polygon([[1.22,.17],[1.48,0],[1.70,0],[1.70,1],[1.45,1],[1.45,.28],[1.22,.40]]);
  else if(digit==='2') polygon([[1.02,0],[1.83,0],[1.98,.14],[1.98,.49],[1.83,.62],[1.25,.62],[1.25,.78],[1.98,.78],[1.98,1],[1.02,1],[1.02,.54],[1.16,.41],[1.73,.41],[1.73,.22],[1.02,.22]]);
  else polygon([[1.02,0],[1.83,0],[1.98,.14],[1.98,.41],[1.85,.50],[1.98,.59],[1.98,.86],[1.83,1],[1.02,1],[1.02,.78],[1.73,.78],[1.73,.60],[1.24,.60],[1.24,.40],[1.73,.40],[1.73,.22],[1.02,.22]]);
  c.restore();
}

/** perforated dark plate (backstop face) */
function perfTexture(wIn: number, hIn: number): THREE.CanvasTexture | null {
  const ppi = 40;
  return canvasTex(Math.round(wIn * ppi), Math.round(hIn * ppi), (c, w, h) => {
    c.fillStyle = '#3f4348';
    c.fillRect(0, 0, w, h);
    c.fillStyle = '#121315';
    for (let y = 7; y < h; y += 12) for (let x = 7 + ((y / 12) % 2) * 6; x < w; x += 12) { c.beginPath(); c.arc(x, y, 3.4, 0, 7); c.fill(); }
  });
}

/** L4 octagon top (matches the reveal): dark plate, chunky white hazard stripes per side, "L4" on two opposite sides,
 *  thin yellow inner octagon. Canvas covers [-R, R]^2 inches (R = circumradius); flats face the axes. */
function l4Texture(R: number): THREE.CanvasTexture | null {
  const size = 1024, k = size / (2 * R);
  return canvasTex(size, size, (c, w) => {
    c.translate(w / 2, w / 2);
    c.scale(k, -k); // +y up, like the world
    const A = 3.5; // apothem
    const oct = (apothem: number) => {
      const r = apothem / Math.cos(Math.PI / 8);
      c.beginPath();
      for (let i = 0; i < 8; i++) {
        const a = Math.PI / 8 + (i * Math.PI) / 4;
        c[i ? 'lineTo' : 'moveTo'](r * Math.cos(a), r * Math.sin(a));
      }
      c.closePath();
    };
    oct(A); c.fillStyle = VIS.l4; c.fill();
    c.strokeStyle = '#7b8087'; c.lineWidth = 0.06; oct(A - 0.05); c.stroke();
    // per-side hazard stripes in the band between apothem 2.45 and 3.2; sides 0 and 4 (normals +x / -x) carry "L4"
    for (let side = 0; side < 8; side++) {
      const th = (side * Math.PI) / 4;
      c.save();
      c.rotate(th); // side normal now +x
      if (side % 4 === 0) {
        c.fillStyle = '#fff';
        c.translate(2.68, 0); c.rotate(Math.PI / 2); c.scale(1,-1);
        levelMark(c,'4',2.27,.9);
      } else {
        c.beginPath(); // trapezoid of this side's band
        const t0 = Math.tan(Math.PI / 8);
        c.moveTo(2.45, -2.45 * t0); c.lineTo(3.2, -3.2 * t0); c.lineTo(3.2, 3.2 * t0); c.lineTo(2.45, 2.45 * t0); c.closePath();
        c.clip();
        c.fillStyle = 'rgba(255,255,255,0.92)';
        for (let y = -1.6; y < 1.6; y += 0.5) {
          c.beginPath(); c.moveTo(2.4, y); c.lineTo(2.4, y + 0.24); c.lineTo(3.3, y + 0.24 + 0.9); c.lineTo(3.3, y + 0.9); c.closePath(); c.fill();
        }
      }
      c.restore();
    }
    c.strokeStyle = '#f2e88a'; c.lineWidth = 0.032; oct(1.98); c.stroke();
    c.lineWidth = 0.032; oct(1.61); c.stroke();
  });
}

/** L4's visible support ends at the pole collar. Dimensions in inches,
 * estimated by projecting the deck and both pole centres into the reveal at 2:16. */
const L4_BRACKET = { width: 6.35, height: 4.80, plate: .115, spacing: .92 };

function wedgeTexture(): THREE.CanvasTexture | null {
  const { width, height } = L4_BRACKET, ppi = 112;
  return canvasTex(Math.round(width * ppi), Math.round(height * ppi), (c,w,h) => {
    const base = c.createLinearGradient(0,0,w,h);
    base.addColorStop(0,'#55585a'); base.addColorStop(.62,'#41464a'); base.addColorStop(1,'#3a3e41');
    c.fillStyle=base; c.fillRect(0,0,w,h);
    drawVexIQ(c,w*.5,ppi*.94,ppi*.88,'#eeefeb');
    c.textAlign='center'; c.textBaseline='middle'; c.fillStyle='#efefea';
    c.font='500 '+(ppi*.29)+'px Helvetica, Arial, sans-serif';
    c.fillText('R O B O T I C S',w*.5,ppi*1.56);
    c.font='bold '+(ppi*.45)+'px Helvetica, Arial, sans-serif';
    c.fillText('C O M P E T I T I O N',w*.5,ppi*2.01,ppi*4.18);
  });
}

function l4Support(): THREE.Group {
  const group = new THREE.Group();
  // Build in inches about the bottom of the support and place it beneath the slab.
  group.scale.setScalar(IN);
  const {width,height,plate,spacing} = L4_BRACKET;
  const shape = new THREE.Shape(), half = width/2;
  shape.moveTo(-half+.12,height); shape.lineTo(half-.12,height);
  shape.quadraticCurveTo(half,height,half,height-.13); shape.lineTo(half-.04,height-.48);
  shape.lineTo(.78,.24); shape.quadraticCurveTo(.62,0,.45,0); shape.lineTo(-.45,0);
  shape.quadraticCurveTo(-.62,0,-.78,.24); shape.lineTo(-half+.04,height-.48);
  shape.lineTo(-half,height-.13); shape.quadraticCurveTo(-half,height,-half+.12,height);
  const geom = new THREE.ExtrudeGeometry(shape,{depth:plate,bevelEnabled:false,curveSegments:5});
  const pos=geom.attributes.position,uv=geom.attributes.uv;
  for(let i=0;i<pos.count;i++) {
    const side=pos.getZ(i)<plate/2?-1:1;
    uv.setXY(i,.5+side*pos.getX(i)/width,pos.getY(i)/height);
  }
  geom.translate(0,0,-plate/2); geom.rotateX(Math.PI/2);
  const faces=[physMat('#55585a',wedgeTexture(),.48,.18),stdMat('#373b3e',.52)];
  const pinMat=stdMat('#caccc8',.38,null,{metalness:.22});
  const cap=new THREE.CylinderGeometry(.145,.155,.056,16);
  const hubs=new THREE.InstancedMesh(cap,pinMat,8);
  const pose=new THREE.Object3D(); let pin=0;
  for(const side of [-1,1]){
    const panel=new THREE.Mesh(geom,faces);panel.position.y=side*spacing/2;
    panel.updateMatrix(); panel.matrix.elements[9]=side*.34; panel.matrixAutoUpdate=false;
    group.add(panel);
    for(const [x,z] of [[-2.72,height-.48],[2.72,height-.48],[-.32,.50],[.32,.50]]){
      pose.position.set(x,side*(spacing/2+plate/2+.023+.34*z),z);
      pose.rotation.z=side<0?Math.PI:0;pose.updateMatrix();hubs.setMatrixAt(pin++,pose.matrix);
    }
  }
  group.add(hubs);
  // Two yellow perforated arms form a V across the open sides of the bracket.
  const yellow=physMat('#e7cb2c',null,.39,.26);
  for(const side of [-1,1]){
    const run=half-.46,rise=height-.32,length=Math.hypot(run,rise),direction=Math.atan2(run,rise);
    const arm=new THREE.Shape(),r=.29;
    arm.moveTo(-r,0);arm.absarc(0,0,r,Math.PI,2*Math.PI,false);arm.lineTo(r,length);
    arm.absarc(0,length,r,0,Math.PI,false);arm.closePath();
    for(let z=.26;z<length;z+=.48){
      const hole=new THREE.Path();hole.absarc(0,z,.108,0,Math.PI*2,true);arm.holes.push(hole);
    }
    const brace=new THREE.ExtrudeGeometry(arm,{depth:.34,bevelEnabled:true,bevelSize:.025,bevelThickness:.025,bevelSegments:1,curveSegments:5});
    brace.translate(0,0,-.17);brace.rotateX(Math.PI/2);brace.rotateY(side*direction);
    const mesh=new THREE.Mesh(brace,yellow);mesh.position.z=.14;group.add(mesh);
    const topBlock=new THREE.Mesh(new THREE.BoxGeometry(.78,.70,.28),yellow);
    topBlock.position.set(side*run,0,height-.12);group.add(topBlock);
  }
  const collar=new THREE.Mesh(new THREE.CylinderGeometry(.70,.72,.57,24),stdMat('#303437',.46));
  collar.rotation.x=Math.PI/2;collar.position.z=.16;group.add(collar);
  return group;
}

/** Grey flanged base (lathe), Z up. */
function flangeGeometry(): THREE.BufferGeometry {
  const pts = [[0, 0], [3.25, 0], [3.25, 0.18], [3.0, 0.3], [1.95, 0.72], [1.6, 1.05], [1.5, 1.3], [0, 1.3]]
    .map(([r, z]) => new THREE.Vector2(r * IN, z * IN));
  const g = new THREE.LatheGeometry(pts, 40);
  g.rotateX(Math.PI / 2);
  return g;
}

/** Plane facing `normal` (world), up = +Z, centred at `c`. */
function facePanel(w: number, h: number, c: THREE.Vector3, normal: THREE.Vector3, mat: THREE.Material): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  const up = new THREE.Vector3(0, 0, 1);
  const right = up.clone().cross(normal);
  m.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(right, up, normal));
  m.position.copy(c);
  return m;
}

export function buildFieldMeshes(): THREE.Group {
  const g = new THREE.Group();
  g.name = 'field';
  const zUp = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1));
  const add = (m: THREE.Object3D, name: string) => { m.name = name; g.add(m); return m; };
  const EPS = 0.0004;

  // --- floor: one plane, repeating tile texture (white foam, black dashed seams) ---
  const tt = tileTexture();
  if (tt) tt.repeat.set(FIELD.length / FIELD.tile, FIELD.width / FIELD.tile);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(FIELD.length, FIELD.width), stdMat(VIS.tileWhite, 0.92, tt));
  floor.name = 'field:floor-visual';
  floor.receiveShadow = true;
  g.add(floor);

  const yellowMat = new THREE.MeshPhysicalMaterial({ color: VIS.yellow, roughness: 0.38, clearcoat: 0.5, clearcoatRoughness: 0.3 });
  const flangeMat = stdMat(VIS.flange, 0.42, null, { metalness: 0.25 });
  const flangeGeo = flangeGeometry();
  const boltSpots: THREE.Vector3[] = [];
  const topArt = new Map<string, THREE.Texture | null>();
  const decks = new Map<string, THREE.MeshPhysicalMaterial>();

  for (const p of PARTS) {
    if (p.name === 'field:floor') continue;
    const nm = p.name;
    let mesh: THREE.Object3D | null = null;

    // ---- pyramid tiers: plain glossy slab + separately oriented graphic panels on the two exposed faces ----
    const tm = /^goal:(red|blue)-(L[123])$/.exec(nm);
    if (tm) {
      const color = tm[1] as 'red' | 'blue';
      const ti = TIERS.findIndex((t) => t.kind === tm[2]);
      const t = TIERS[ti];
      const S2 = ti + 1 < TIERS.length ? TIERS[ti + 1].size : 0;
      const slab = new THREE.Mesh(new THREE.BoxGeometry(p.h![0] * 2, p.h![1] * 2, p.h![2] * 2), physMat(VIS[color], null, 0.40, 0.42));
      slab.position.set(...p.c!);
      add(slab, nm);
      const sx = color === 'red' ? -1 : 1, sy = color === 'red' ? 1 : -1;
      const S = t.size * IN, hz = (t.z1 - t.z0) * IN, zc = (t.z0 + t.z1) / 2 * IN;
      const faceMat = (v: number) => physMat(VIS[color], tierFaceTexture(VIS[color], t.size, t.z1 - t.z0, ti, v), 0.40, 0.42);
      // face perpendicular to Y: plane at y = sy*(HW - S), normal -sy*Y; face perpendicular to X likewise
      add(facePanel(S, hz, new THREE.Vector3(sx * (HL - S / 2), sy * (HW - S) - sy * EPS, zc), new THREE.Vector3(0, -sy, 0), faceMat(0)), `${nm}-face-y`);
      add(facePanel(S, hz, new THREE.Vector3(sx * (HL - S) - sx * EPS, sy * (HW - S / 2), zc), new THREE.Vector3(-sx, 0, 0), faceMat(1)), `${nm}-face-x`);
      // top decal: corner frame (canvas x along the wall at x, canvas y away from the y-wall); red = identity, blue = 180°
      const key = `${t.kind}`;
      if (!topArt.has(key)) topArt.set(key,tierTopTexture(t.kind,t.size,S2));
      const topMat=physMat(VIS.top,topArt.get(key) ?? null,.29,.48);
      decks.set(nm,topMat);
      if(ti>0) {
        const lower=decks.get(`goal:${color}-${TIERS[ti-1].kind}`)!;
        reflectRiser(lower,g.getObjectByName(nm+'-face-x') as THREE.Mesh,
          g.getObjectByName(nm+'-face-y') as THREE.Mesh,S,hz,sx,sy);
      }
      const top = new THREE.Mesh(new THREE.PlaneGeometry(S, S), topMat);
      top.position.set(sx * (HL - S / 2), sy * (HW - S / 2), t.z1 * IN + EPS);
      if (color === 'blue') top.rotation.z = Math.PI;
      top.receiveShadow = true;
      add(top, `${nm}-top`);
      continue;
    }
    // ---- backstop: perforated dark plate ----
    if (nm.endsWith('-backstop')) {
      const plain = stdMat('#3f4348', 0.55);
      const perf = stdMat('#3f4348', 0.55, perfTexture(BACKSTOP.len, BACKSTOP.top - BACKSTOP.bottom));
      mesh = new THREE.Mesh(new THREE.BoxGeometry(p.h![0] * 2, p.h![1] * 2, p.h![2] * 2), [plain, plain, perf, perf, plain, plain]);
      mesh.position.set(...p.c!);
    }
    // ---- L4 platform: octagon slab, decal, raised bolt caps ----
    else if (/^goal:L4-/.test(nm)) {
      const id = nm.slice(-1);
      const R = 3.5 / Math.cos(Math.PI / 8) * IN;
      const rimHeight = 0.34 * IN;
      const geo = new THREE.CylinderGeometry(R, R * 0.97, rimHeight, 8);
      geo.rotateY(Math.PI / 8);
      mesh = new THREE.Mesh(geo, physMat('#5b6066', null, 0.5, 0.3));
      mesh.quaternion.copy(zUp);
      mesh.position.set(p.c![0], p.c![1], L4_TOP_Z - rimHeight / 2);
      const decal = new THREE.Mesh(
        new THREE.PlaneGeometry(2 * R, 2 * R),
        new THREE.MeshPhysicalMaterial({ map: l4Texture(3.5 / Math.cos(Math.PI / 8)), transparent: true, roughness: 0.5, clearcoat: 0.4, clearcoatRoughness: 0.3, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
      );
      decal.position.set(p.c![0], p.c![1], L4_TOP_Z + EPS);
      decal.receiveShadow = true;
      add(decal, `field:L4-${id}-decal`);
      const capGeo = new THREE.CylinderGeometry(0.24 * IN, 0.26 * IN, 0.12 * IN, 16);
      capGeo.rotateX(Math.PI / 2);
      const capMat = stdMat('#e9ebee', 0.35);
      for (let i = 0; i < 8; i++) {
        const a = Math.PI / 8 + (i * Math.PI) / 4, r = R - 0.42 * IN;
        const cap = new THREE.Mesh(capGeo, capMat);
        cap.position.set(p.c![0] + r * Math.cos(a), p.c![1] + r * Math.sin(a), L4_TOP_Z + 0.06 * IN);
        add(cap, `field:L4-${id}-cap-${i}`);
      }
    }
    // Printed cheeks, exposed braces and pole collar below the L4 deck.
    else if (/-wedge$/.test(nm)) {
      mesh=l4Support();
      mesh.rotation.z = -Math.PI / 6;
      const bottom=L4_TOP_Z-.34*IN-L4_BRACKET.height*IN;
      mesh.position.set(p.c![0],p.c![1],bottom);
      const extension=new THREE.Mesh(new THREE.CylinderGeometry(.46*IN,.46*IN,bottom-L4_WEDGE.z0,32),yellowMat);
      extension.rotation.x=Math.PI/2;
      extension.position.set(p.c![0],p.c![1],(bottom+L4_WEDGE.z0)/2);
      add(extension,nm+'-pole-extension');
    }
    // ---- flanged bases ----
    else if (nm.endsWith('-base')) {
      mesh = new THREE.Mesh(flangeGeo, flangeMat);
      mesh.position.set(p.c![0], p.c![1], 0);
      boltSpots.push(new THREE.Vector3(p.c![0], p.c![1], 0));
    }
    // ---- bevelled floor strip ----
    else if (nm.endsWith('-strip')) {
      const L = p.h![1] * 2, wb = p.h![0], wt = Math.max(0.05 * IN, p.h![0] - p.h![2] * 2 / Math.tan(16.5 * Math.PI / 180)), ht = p.h![2] * 2; // 16.5° ramp sides
      const sh = new THREE.Shape();
      sh.moveTo(-wb, 0); sh.lineTo(wb, 0); sh.lineTo(wt, ht); sh.lineTo(-wt, ht); sh.closePath();
      const geo = new THREE.ExtrudeGeometry(sh, { depth: L, bevelEnabled: false });
      geo.rotateX(Math.PI / 2); // shape y -> world z, extrude -> world -y
      mesh = new THREE.Mesh(geo, yellowMat);
      mesh.position.set(p.c![0], p.c![1] + L / 2, 0);
    }
    // ---- generic parts ----
    else {
      let mat: THREE.Material;
      if (nm.includes('wall-structure')) mat = stdMat(VIS.truss, .5, null, { metalness: .2 });
      else if (nm.includes('perimeter')) mat = stdMat(VIS.wall, 0.85);
      else if (/-sleeve$/.test(nm)) mat = yellowMat;
      else if (/-(post|tube)$/.test(nm)) mat = yellowMat;
      else if (nm.includes('beam-red')) mat = stdMat(VIS.red, 0.5);
      else if (nm.includes('beam-blue')) mat = stdMat(VIS.blue, 0.5);
      else if (nm.includes('beam')) mat = stdMat('#8a8e94', 0.5);
      else mat = stdMat(VIS.dark, 0.5);
      if (p.shape === 'box') {
        mesh = new THREE.Mesh(new THREE.BoxGeometry(p.h![0] * 2, p.h![1] * 2, p.h![2] * 2), mat);
        mesh.position.set(...p.c!);
        mesh.rotation.y = p.pitch ?? 0;
      } else if (p.shape === 'cyl') {
        // rounded top edge on posts/sleeves
        const r = /^field:L4-[ab]-post$/.test(nm) ? .46*IN : p.r!, hh = p.hh!, ch = Math.min(0.12 * IN, r * 0.2);
        const prof = [[0, -hh], [r, -hh], [r, hh - ch], [r - ch * 0.3, hh - ch * 0.3], [r - ch, hh], [0, hh]].map(([a, b]) => new THREE.Vector2(a, b));
        const geo = new THREE.LatheGeometry(prof, 32);
        mesh = new THREE.Mesh(geo, mat);
        mesh.quaternion.copy(zUp);
        mesh.position.set(...p.c!);
      } else {
        const a = new THREE.Vector3(...p.a!), b = new THREE.Vector3(...p.b!);
        mesh = new THREE.Mesh(new THREE.CapsuleGeometry(p.r!, a.distanceTo(b), 6, 20), mat);
        mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
        mesh.position.copy(a.clone().add(b).multiplyScalar(0.5));
      }
    }
    if (mesh) add(mesh, nm);
  }

  // --- bolts on the flanged bases (one instanced draw call) ---
  const bolts = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.16 * IN, 0.16 * IN, 0.14 * IN, 10), stdMat('#9ea2a8', 0.3, null, { metalness: 0.6 }), boltSpots.length * 6);
  const o = new THREE.Object3D();
  let bi = 0;
  for (const b of boltSpots) {
    for (let k = 0; k < 6; k++) {
      const a = (k * Math.PI) / 3 + Math.PI / 6;
      o.position.set(b.x + Math.cos(a) * 2.75 * IN, b.y + Math.sin(a) * 2.75 * IN, 0.3 * IN);
      o.quaternion.copy(zUp);
      o.updateMatrix();
      bolts.setMatrixAt(bi++, o.matrix);
    }
  }
  add(bolts, 'field:base-bolts');
  return g;
}
