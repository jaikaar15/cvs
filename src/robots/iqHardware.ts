// IQ pieces absent from the shared STEP catalogue. Dimensions below are in inches.
// Build each geometry once so a workshop preview can instance repeated hardware.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { IN } from '../types';
interface HardwarePart {
  part: string;
  size?: [number, number, number];
  colour?: string;
}

const mats = new Map<string, THREE.MeshStandardMaterial>();
export function mat(hex: string, roughness = .52) {
  const key = hex + '/' + roughness;
  let m = mats.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color: hex, roughness, metalness: .02 });
    mats.set(key, m);
  }
  return m;
}
const clear = new THREE.MeshStandardMaterial({
  color: '#cdedfc', roughness: .1, metalness: 0, transparent: true,
  opacity: .32, depthWrite: false, side: THREE.DoubleSide,
});
const geometryCache = new Map<string, THREE.BufferGeometry>();
function shape(key: string, make: () => THREE.BufferGeometry, material: THREE.Material) {
  let geometry = geometryCache.get(key);
  if (!geometry) {
    geometry = make().scale(IN, IN, IN);
    geometryCache.set(key, geometry);
  }
  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = material !== clear;
  mesh.receiveShadow = true;
  return mesh;
}
function box(x: number, y: number, z: number, material: THREE.Material, radius = 0) {
  return shape(`box/${x}/${y}/${z}/${radius}`, () => radius
    ? new RoundedBoxGeometry(x, y, z, 2, radius)
    : new THREE.BoxGeometry(x, y, z), material);
}
function on(group: THREE.Group, mesh: THREE.Mesh, x: number, y: number, z: number) {
  mesh.position.set(x * IN, y * IN, z * IN);
  group.add(mesh);
  return mesh;
}
function hole(profile: THREE.Shape, x: number, y: number, r: number) {
  const path = new THREE.Path();
  path.absarc(x, y, r, 0, Math.PI * 2, true);
  profile.holes.push(path);
}
function extrude(profile: THREE.Shape, depth: number) {
  return new THREE.ExtrudeGeometry(profile, {
    depth, bevelEnabled: false, curveSegments: 6,
  }).translate(0, 0, -depth / 2);
}
function beam(x: number, y: number, z: number, material: THREE.Material) {
  return shape(`beam/${x}/${y}/${z}`, () => {
    const profile = new THREE.Shape();
    const a = x / 2, b = y / 2, r = Math.min(.11, b);
    profile.moveTo(-a + r, -b);
    profile.lineTo(a - r, -b);
    profile.quadraticCurveTo(a, -b, a, -b + r);
    profile.lineTo(a, b - r);
    profile.quadraticCurveTo(a, b, a - r, b);
    profile.lineTo(-a + r, b);
    profile.quadraticCurveTo(-a, b, -a, b - r);
    profile.lineTo(-a, -b + r);
    profile.quadraticCurveTo(-a, -b, -a + r, -b);
    const cols = Math.round(2 * x), rows = Math.max(1, Math.round(2 * y));
    for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
      hole(profile, (i - (cols - 1) / 2) / 2, (j - (rows - 1) / 2) / 2, .099);
    }
    return extrude(profile, z);
  }, material);
}
function ring(r: number, bore: number, width: number, material: THREE.Material) {
  return shape(`ring/${r}/${bore}/${width}`, () => {
    const profile = new THREE.Shape();
    profile.absarc(0, 0, r, 0, Math.PI * 2, false);
    hole(profile, 0, 0, bore);
    return extrude(profile, width);
  }, material);
}

/** 200 mm travel omni. Two staggered rows of rollers around a spoked hub on Y. */
function omniWheel() {
  const g = new THREE.Group(), r = 1.25, width = .85;
  const hub = mat('#8a919a'), tyre = mat('#202126', .76);
  const rollerR = width / 4, rr = r - rollerR;
  on(g, ring(.38, .098, width * .82, hub), 0, 0, 0).rotation.x = Math.PI / 2;
  on(g, ring(.89, .75, .18, hub), 0, 0, 0).rotation.x = Math.PI / 2;
  for (const s of [-1, 1]) {
    const y = s * rollerR;
    on(g, ring(.81, .68, .11, hub), 0, y, 0).rotation.x = Math.PI / 2;
    for (let k = 0; k < 8; k++) {
      const a = (k + (s > 0 ? .5 : 0)) * Math.PI / 4;
      const x = Math.cos(a), z = Math.sin(a);
      const spoke = box(.5, .12, .12, hub);
      on(g, spoke, x * .55, y, z * .55).rotation.y = -a;
      const m = shape('roller', () => new THREE.CapsuleGeometry(rollerR, .23, 3, 10), tyre);
      on(g, m, x * rr, y, z * rr);
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(-z, 0, x));
    }
  }
  return g;
}

/** Upright Brain with the display on +Z and six ports along each edge (p226). */
function brain() {
  const g = new THREE.Group(), shell = mat('#555960'), trim = mat('#252931');
  g.add(box(4.6, 2.9, 1.25, shell, .13));
  on(g, box(4.52, 2.77, .25, mat('#40454b'), .095), 0, 0, .57);
  on(g, box(2.5, 1.89, .105, trim, .05), -.24, 0, .71);
  on(g, box(2.18, 1.58, .025, mat('#608dc3', .2)), -.24, 0, .77);
  for (let i = 0; i < 6; i++) for (const s of [-1, 1]) {
    const x = (i - 2.5) * .66;
    on(g, box(.49, .1, .52, trim, .04), x, s * 1.43, -.1);
    on(g, box(.37, .02, .29, mat('#10151d')), x, s * 1.49, -.1);
  }
  for (const [x, y, color] of [[-1.87, 0, '#db4b42'], [1.6, .53, '#838892'], [1.6, 0, '#58bf71'], [1.6, -.53, '#838892']] as const) {
    on(g, box(.42, .39, .12, trim, .06), x, y, .71);
    on(g, box(.28, .26, .066, mat(color), .03), x, y, .79);
  }
  return g;
}

function battery() {
  const g = new THREE.Group(), black = mat('#242831'), trim = mat('#55595f');
  g.add(box(4, 2.3, .95, mat('#34373d'), .1));
  on(g, box(.3, 2.1, .8, trim, .06), 2.1, 0, 0);
  on(g, box(.08, 1.2, .48, black, .03), 2.21, 0, 0);
  for (let i = -3; i <= 3; i++) on(g, box(.03, .064, .39, trim), 2.233, i * .14, 0);
  for (const s of [-1, 1]) {
    for (let i = 0; i < 6; i++) on(g, box(.066, .034, .47, black), .8 + i * .14, s * 1.14, 0);
  }
  return g;
}

function visionSensor() {
  const g = new THREE.Group(), dark = mat('#1c2026'), bezel = mat('#535a64');
  g.add(box(2.3, 1.1, 1, mat('#363b41'), .12));
  on(g, box(2.19, .99, .16, dark, .074), 0, 0, .43);
  on(g, ring(.32, .246, .11, bezel), 0, 0, .53);
  on(g, ring(.24, .181, .09, dark), 0, 0, .54);
  const glass = shape('lens', () => new THREE.SphereGeometry(.175, 16, 8), mat('#1b3658', .12));
  glass.scale.z = .38;
  on(g, glass, 0, 0, .52);
  for (const s of [-1, 1]) {
    on(g, box(.25, .32, .045, mat('#f6f0d5'), .022), s * .64, 0, .52);
    for (const y of [-.31, .31]) on(g, ring(.09, .044, .055, bezel), s * .92, y, .52);
  }
  return g;
}

function smartMotor() {
  const g = new THREE.Group(), trim = mat('#363a41'), gray = mat('#727780');
  g.add(box(2.24, 1.99, .99, gray, .115));
  on(g, box(2.17, 1.92, .14, trim, .065), 0, 0, .427);
  on(g, ring(.342, .11, .067, mat('#b1b6bd')), -.375, 0, .497);
  for (const x of [-.875, -.375, .125, .625]) {
    for (const y of [-.5, .5]) on(g, ring(.134, .086, .036, gray), x, y, .5);
  }
  for (const s of [-1, 1]) {
    on(g, box(.56, .02, .43, trim, .01), .57, s * .985, 0);
    on(g, box(.39, .01, .31, mat('#14161a')), .57, s * .993, 0);
    for (let i = 0; i < 4; i++) on(g, box(.067, .02, .38, trim), -.8 + .14 * i, s * .988, 0);
  }
  return g;
}

export function procedural(p: HardwarePart): THREE.Object3D {
  const material = mat(p.colour ?? '#f1f2f3', .45);
  switch (p.part) {
    case 'proc:omni200': return omniWheel();
    case 'proc:brain2': return brain();
    case 'proc:battery2': return battery();
    case 'proc:aivision': return visionSensor();
    case 'proc:motor2': return smartMotor();
    case 'proc:plate3': return beam(1.49, .99, .24, material);
    case 'proc:plate2': return beam(.99, .99, .24, material);
    case 'proc:link2': return beam(.99, .49, .24, material);
    case 'proc:spacer': return ring(.226, .092, .15, material);
    case 'proc:poly': return box(...p.size!, clear);
    case 'proc:slim': return beam(...p.size!, material);
    case 'proc:elbow': {
      const g = new THREE.Group();
      on(g, beam(.99, .49, .24, material), 0, -.25, 0);
      on(g, beam(.49, .49, .24, material), .25, .24, 0);
      return g;
    }
    case 'proc:fork': {
      const g = new THREE.Group();
      on(g, beam(.99, .49, .24, material), .25, 0, 0);
      for (const k of [-1, 1]) {
        const tine = shape('tine', () => {
          const profile = new THREE.Shape();
          profile.moveTo(-.78, -.18);
          profile.lineTo(.1, -.2);
          profile.lineTo(.1, .19);
          profile.closePath();
          return extrude(profile, .115);
        }, material);
        on(g, tine, 0, 0, k * .17);
      }
      return g;
    }
    default: throw new Error(`Unknown procedural part ${p.part}`);
  }
}
