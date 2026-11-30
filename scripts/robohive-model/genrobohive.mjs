// Generator for src/robots/robohiveParts.ts: RoboHive (Quasar-3722U, VEX IQ Level Up) built part by part from the
// step-by-step CAD instructions rendered in cad/robohive-pages/ (see docs/robohive-build-sheet.md for the page map).
//
//   scripts/robohive-model/build.sh        (or: node scripts/robohive-model/genrobohive.mjs src/robots/robohiveParts.ts)
//
// Units: inches. Robot frame: origin on the floor under the chassis centre, +X forward (conveyor / intake / scoring
// face), +Y left, +Z up. Every part is authored in CHASSIS coordinates with the robot in its stowed start pose (arm
// down, slingshot carriage relaxed at the top of the slide). Moving parts carry a `body` tag; robohiveVisual.ts moves
// each body with the linkage / slide / chain kinematics using the geometry exported in ROBOHIVE_MEASURED.
// Exceptions: wheel bodies are authored at the wheel centre (axle = Y); 'chain' and 'paddle:<k>' parts are authored in
// the chain-loop frame (x = direction of travel, y = Y, z = outward from the loop) and carry their loop position `s`.
//
// Native part axes (as converted by scripts/step-to-glb.mjs): beams/plates long X, width Y, holes Z; gears, sprockets,
// pulleys, wheels: axle Z; shafts/standoffs long Z; plastic sheets and sloped panels lie in their XZ plane; Smart Motor
// 2.24 (X) x 1.99 (Y) x 0.99 (Z = shaft axis).
import fs from 'node:fs';

const OUT = process.argv[2] ?? 'src/robots/robohiveParts.ts';
const D2R = Math.PI / 180;

// ---------- small linear algebra (same conventions as scripts/flop-model) ----------
const V = (x, y, z) => [x, y, z];
const add = (...vs) => vs.reduce((a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]);
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const scale = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const norm = (a) => scale(a, 1 / len(a));
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const AX = { '+x': V(1, 0, 0), '-x': V(-1, 0, 0), '+y': V(0, 1, 0), '-y': V(0, -1, 0), '+z': V(0, 0, 1), '-z': V(0, 0, -1) };
const vec = (d) => (typeof d === 'string' ? AX[d] : d);
const fromCols = (cx, cy, cz) => [[cx[0], cy[0], cz[0]], [cx[1], cy[1], cz[1]], [cx[2], cy[2], cz[2]]];
/** orientation: native X -> `long`, native Z -> `face` (holes / axle / shaft axis), native Y = Z x X */
function orient(long, face) { const x = norm(vec(long)), z = norm(vec(face)); return fromCols(x, cross(z, x), z); }
/** orientation from the images of native X and native Y (native Z = X x Y) */
function orientXY(xd, yd) { const x = norm(vec(xd)), y = norm(vec(yd)); return fromCols(x, y, cross(x, y)); }
function euler(R) {
  const b = Math.asin(Math.max(-1, Math.min(1, -R[2][0])));
  let a, c;
  if (Math.abs(Math.cos(b)) > 1e-6) { a = Math.atan2(R[2][1], R[2][2]); c = Math.atan2(R[1][0], R[0][0]); }
  else { a = Math.atan2(-R[1][2], R[1][1]); c = 0; }
  const r = (v) => { let d = Math.round((v / D2R) * 100) / 100; if (Object.is(d, -0)) d = 0; if (d === -180) d = 180; return d; };
  return [r(a), r(b), r(c)];
}
const r3 = (v) => v.map((x) => { const t = Math.round(x * 1000) / 1000; return Object.is(t, -0) ? 0 : t; });
const deg = (rad) => Math.round((rad / D2R) * 100) / 100;

// ---------- part catalogue (VEX part numbers; GLBs in public/models/parts) ----------
const P = {
  b1x3: '228-2500-002', b1x4: '228-2500-003', b1x5: '228-2500-004', b1x6: '228-2500-005', b1x8: '228-2500-007', b1x10: '228-2500-009',
  b1x11: '228-2500-010', b1x12: '228-2500-011', b1x13: '228-2500-012', b1x14: '228-2500-013', b1x16: '228-2500-014', b1x18: '228-2500-015',
  b1x20: '228-2500-016', b2x4: '228-2500-019', b2x5: '228-2500-020', b2x6: '228-2500-021', b2x7: '228-2500-022', b2x8: '228-2500-023',
  b2x9: '228-2500-024', b2x10: '228-2500-025', b2x12: '228-2500-026', b2x14: '228-2500-027', b2x16: '228-2500-028', b2x18: '228-2500-029',
  b2x20: '228-2500-030', p3x4: '228-2500-032', p4x16: '228-2500-046',
  ra3x3: '228-2500-146', ra3x5: '228-2500-150', tee3x4: '228-2500-144', ang30: '228-2500-147',
  g12: '228-2500-213', g24: '228-2500-227', g36: '228-2500-214', g48: '228-2500-228', g60: '228-2500-215', spr16: '228-2500-233',
  tread: '228-2500-231', flap: '228-2500-242',
  sh3: '228-2500-119', sh4: '228-2500-120', sh5: '228-2500-121', sh6: '228-2500-122', sh14: '228-2500-264', sh18: '228-2500-266',
  so1: '228-2500-065', so2: '228-2500-067', so3: '228-2500-069', so4: '228-2500-070', so6: '228-2500-072', so8: '228-2500-1061',
  collar: '228-2500-143', washer: '228-2500-112', pin1x2: '228-2500-061',
  cc2x2: '228-2500-134', cc2x3: '228-2500-137', dcc2x2: '228-2500-220', cc1x2: '228-2500-128', cc1x2s: '228-2500-279',
  truck: '228-2500-217', bracket: '228-2500-1470', pulley: '228-2500-164', bandAnchor: '228-2500-157',
  slope4: '228-2500-1704', slope2: '228-2500-1702',
  motor: '228-2560', touchLed: '228-3010',
};
// CAD colours (docs/robohive-build-sheet.md section 6), sampled from the instruction renders
const C = {
  red: '#d8262c', dk: '#55585d', lt: '#b9bcc0', blue: '#5f9be0', gearBlue: '#4a8fe0', orange: '#f28a2e', white: '#f1f2f3',
  black: '#222326', purple: '#8a4fc0', shaft: '#d4d6d9', yellow: '#f2d23a', tread: '#4a4c50', flap: '#8e9196',
};

const parts = [];
/** one part; R = rotation matrix (columns = images of native axes); extra = { s, size } */
function put(step, part, body, pos, R, colour, extra = {}) {
  parts.push({ step, part, body, pos: r3(pos), rot: euler(R), ...(colour ? { colour } : {}), ...extra });
}
const poly = (step, body, pos, R, size) => put(step, 'proc:poly', body, pos, R, undefined, { size: r3(size) });
const slim = (step, body, pos, R, size) => put(step, 'proc:slim', body, pos, R, C.white, { size: r3(size) });
/** Smart Motor with its output shaft at `shaft`, shaft axis `axis` (unit, pointing out of the motor face toward what it
 *  drives), body hanging toward `up` from the shaft (0.5 in) and toward `along` (0.37 in). Body sits behind the face. */
function motor(step, body, shaft, axis, up, along, faceGap = 0) {
  const z = norm(vec(axis)), y = norm(vec(up)), x = cross(y, z);
  const sg = Math.sign(dot(x, vec(along))) || 1;
  put(step, P.motor, body, add(shaft, scale(x, 0.37 * sg), scale(y, 0.5), scale(z, -(0.5 + faceGap))), fromCols(x, y, z));
}

// =====================================================================================================================
// KEY GEOMETRY (inches). Read off the instruction views; anything not fixed by a hole count is an estimate (est.).
// =====================================================================================================================
const G = {
  // drive: 2x20 rails 10 in long; wheel shafts 11 holes apart (p017), gear train 24T-48T-36T-24T-24T fills it exactly
  wheelX: 2.75, wheelY: 4.0, axleZ: 1.25, wheelR: 1.25, wheelW: 0.85,
  innerY: 2.95, gearY: 3.2, redY: 3.45, outerY: 4.55, railZ: 1.5,
  blueX: 0.5, blueY: 3.7, blueZ: [1.0, 9.0], // 4x16 tower plates on the red rails, beside the front wheel (p025/p039)
  // conveyor (p205/p206): 16T sprockets, 10 in apart, upper one just above the blue tower plates
  lowSpr: V(7.4, 0, 2.75), upSpr: V(0.5, 0, 10.0), sprR: 0.637, strandY: 1.4, treadPitch: 0.5, paddleReach: 2.46,
  rampOffset: 2.5, rampW: 5.25,
  // arm (pages 237-256): towers (1x20) on the front columns; parallelogram chain, all couplers stay vertical
  // towerBot (est.): the 1x20 towers sit on the 2x18 front columns with their bottom 2 in up (p231/p237)
  towerX: 9.55, towerY: 3.5, towerBot: 2.0, // tower holes at z = towerBot + 0.25 + 0.5 i
  crankHole: 14, pivotHole: 18, crank: 3.5, red1Len: 6.0, red1D: 3.5, dSpan: 2.0, dTop: 5.0, lBlue: 3.0, lTop: 5.5,
  red2Len: 6.0, eSpan: 2.5, eFoot: 4.0, cradleFloorStowed: 9.25,
  // the polycarbonate cradle lies on the blue 3x3 L-beams, which sit on black 2x2 corner connectors on top of the red
  // L-beam's foot (p253/p257): its floor is cradleOnFoot above the foot's pin line
  cradleOnFoot: 0.75,
  // top stop (est.): the arm swings the cradle up and past the links-vertical (highest) point, forward over an L4
  // platform in front of the robot; it stops topPastVertical deg beyond vertical
  topPastVertical: 10,
  // slingshot slide (steps 108-145, p144-p159): red 2x20 rails (10 in), bottom at mid chassis by the rear wheels,
  // leaning back 65 deg toward the rear uprights (p156/p157). Two rows of slim linear-slide rails cover holes 1-17
  // (slide d 0.5..8.5 in); the top end block (steps 110-117) and the 2x16 crossbar sit above them. Carriage: two decks
  // of 2x14 plates (2 in along the slide) on 8 trucks; d = its lower edge. Relaxed (top stop) at dRelaxed: the carriage
  // sits ~2.5-3 in below the top band pulleys (p159) and the stowed cradle is right above the tray wall; wound down
  // until its lower edge reaches the bottom of the slim rails (dWound): 5.0 in of travel.
  // Approximate mount from p147/p159. The inclined rails sit behind the conveyor ramp.
  slideB: V(-2.75, 0, 1.25), slideDeg: 70, slideLen: 10, slideRailY: 3.75, slimRails: [0.5, 8.5], dRelaxed: 5.75, dWound: 0.75,
  // L-tray (p144, p147): one clear sheet 10 holes wide, folded at the red 1x10 bar: the floor on the fingers is 4 holes
  // (2.15 in) deep, the wall on the deck 6 holes (2.8 in) tall; fingers (1x6 / 2x6 / 1x6) stick 3.2 in out
  trayW: 5.6, trayFloor: 2.15, trayWall: 2.8, fingerLen: 3.0,
};
const T = V(G.towerX, 0, G.towerBot + 0.25 + 0.5 * G.pivotHole);   // red 1x13 pivot on the tower (2nd hole from top)
const S = V(G.towerX, 0, G.towerBot + 0.25 + 0.5 * G.crankHole);   // 18-long crank shaft (60T gears)
// stowed link angle: links point back (-X) and slightly down so the cradle floor sits just above the blue tower plates
// cradle floor = T.z + 12 sin(theta) + lTop - eFoot + cradleOnFoot
const th0 = Math.asin((G.cradleFloorStowed - (T[2] + G.lTop - G.eFoot + G.cradleOnFoot)) / (G.red1Len + G.red2Len));
const dir = (th) => V(-Math.cos(th), 0, Math.sin(th)); // link direction (pointing back at th = 0, raised for th > 0)
function armPose(th) {
  const u = dir(th);
  const D0 = add(S, scale(u, G.crank));
  const D4 = add(T, scale(u, G.red1D));
  const D10 = add(D0, V(0, 0, G.dTop));
  const L0 = add(T, scale(u, G.red1Len));
  const L6 = add(L0, V(0, 0, G.lBlue));
  const L11 = add(L0, V(0, 0, G.lTop));
  const Etop = add(L11, scale(u, G.red2Len));
  const Eblue = add(Etop, V(0, 0, -G.eSpan));
  const foot = add(Etop, V(0, 0, -G.eFoot));
  return { u, D0, D4, D10, L0, L6, L11, Etop, Eblue, foot, floorZ: foot[2] + G.cradleOnFoot };
}
const A0 = armPose(th0);

// conveyor frame: a = up the conveyor (lower -> upper sprocket), nc = conveyor normal pointing up/forward, nr = -nc
const cA = norm(sub(G.upSpr, G.lowSpr));
const cN = V(cA[2], 0, -cA[0]); // (cA points up and back, so this points up and forward)
const cNr = scale(cN, -1);
const convLen = len(sub(G.upSpr, G.lowSpr));
const convMid = scale(add(G.upSpr, G.lowSpr), 0.5);
// ramp: plane parallel to the conveyor, rampOffset below its centreline (paddle tips just clear it), lip on the floor
const rampLine0 = add(G.lowSpr, scale(cNr, G.rampOffset));
const lipT = (rampLine0[2] - 0.3) / cA[2];
const rampLip = sub(rampLine0, scale(cA, lipT));
const rampTop = add(rampLip, scale(cA, 10));
// slide frame: s = up the slide, n = slide normal toward the front/up (the side the tray opens to)
const sS = V(-Math.cos(G.slideDeg * D2R), 0, Math.sin(G.slideDeg * D2R));
const sN = V(Math.sin(G.slideDeg * D2R), 0, Math.cos(G.slideDeg * D2R));
const slideAt = (d, n = 0, y = 0) => add(G.slideB, scale(sS, d), scale(sN, n), V(0, y, 0));
const slideTop = slideAt(G.slideLen);

const sides = [{ s: -1, side: 'r' }, { s: 1, side: 'l' }];

// =====================================================================================================================
// DRIVE RAILS: steps 1-31 (side 1 = right, y < 0) and 32-62 (side 2 = left, mirror)
// =====================================================================================================================
for (const { s, side } of sides) {
  const k = s < 0 ? 0 : 31; // step offset for the mirrored rail
  const out = s > 0 ? '+y' : '-y', inn = s > 0 ? '-y' : '+y';
  put(1 + k, P.b2x18, 'chassis', V(0, s * G.innerY, G.railZ), orient('+x', '+y'), C.dk);                // inner rail
  // gear train between the inner rail and the red 2x20: rear 24T - 48T (motor) - 36T - 24T - front 24T
  const gy = s * G.gearY;
  const train = [[3, P.g24, -G.wheelX], [9, P.g48, -1.25], [5, P.g36, 0.5], [7, P.g24, 1.75], [7, P.g24, G.wheelX]];
  for (const [st, g, x] of train) put(st + k, g, 'chassis', V(x, gy, G.axleZ), orient('+x', '+y'), C.gearBlue);
  for (const x of [0.5, 1.75]) put(5 + k, P.sh3, 'chassis', V(x, gy, G.axleZ), orient('+x', '+y'), C.shaft);   // idler shafts
  put(9 + k, P.sh3, 'chassis', V(-1.25, s * 2.7, G.axleZ), orient('+x', '+y'), C.red);                     // motor shaft
  for (const x of [-G.wheelX, G.wheelX]) {                                                                  // wheel shafts
    put(5 + k, P.sh5, 'chassis', V(x, s * 3.55, G.axleZ), orient('+x', '+y'), C.shaft);
    put(9 + k, P.collar, 'chassis', V(x, s * 2.65, G.axleZ), orient('+x', '+y'), C.black);
  }
  put(4 + k, P.b2x20, 'chassis', V(0, s * G.redY, G.railZ), orient('+x', '+y'), C.red);                   // red 2x20
  // omni wheels (steps 14-16): own bodies, authored at the wheel centre
  for (const [nm, x] of [['f', G.wheelX], ['r', -G.wheelX]]) put(15 + k, 'proc:omni200', `wheel:${side}${nm}`, V(0, 0, 0), orient('+x', '+z'));
  put(17 + k, P.p4x16, 'chassis', V(G.blueX, s * G.blueY, (G.blueZ[0] + G.blueZ[1]) / 2), orient('+z', '+y'), C.blue); // blue tower
  put(19 + k, P.b2x9, 'chassis', V(6.0, s * G.gearY, G.railZ), orient('+x', '+y'), C.lt);                  // front plate
  put(20 + k, P.cc2x2, 'chassis', V(8.0, s * (G.gearY + 0.55), G.railZ), orient('+x', out), C.orange);     // orange cube
  put(21 + k, P.cc2x3, 'chassis', V(-4.9, s * 2.55, G.railZ), orient('-x', inn), C.white);                 // rear corner
  put(23 + k, P.dcc2x2, 'chassis', V(4.9, s * 2.55, G.railZ), orient('+x', inn), C.black);                 // front corner
  put(25 + k, P.so2, 'chassis', V(-4.5, s * 3.85, G.railZ + 0.25), orient('+x', '+y'), C.black);           // rail standoffs
  put(25 + k, P.so2, 'chassis', V(4.5, s * 3.85, G.railZ + 0.25), orient('+x', '+y'), C.black);
  put(27 + k, P.b2x14, 'chassis', V(-4.75, s * 3.7, 4.5), orient('+z', '+y'), C.dk);                   // rear upright
  // drive motor (step 31 / 62): inboard of the inner rail, output on the 48T
  motor(31 + k, 'chassis', V(-1.25, s * (G.innerY - 0.125), G.axleZ), V(0, s, 0), '+z', s > 0 ? '+x' : '-x');
  // outer red 2x20 outboard of the wheels (steps 55/58 per the build sheet: added once both rails are built)
  put(s < 0 ? 55 : 58, P.b2x20, 'chassis', V(0, s * G.outerY, G.railZ), orient('+x', '+y'), C.red);
  for (const x of [-4.5, 4.5]) put(s < 0 ? 55 : 58, P.so3, 'chassis', V(x, s * 4.0, G.railZ - 0.25), orient('+x', '+y'), C.black);
}
// chassis cross members (steps 63-65): dark 2x12 at the rear between the inner rails, 2x12 at the front (ramp clears it)
put(63, P.b2x12, 'chassis', V(-3.9, 0, G.railZ + 1.0), orient('+y', '+x'), C.dk);
put(65, P.b2x12, 'chassis', V(4.5, 0, G.railZ), orient('+y', '+x'), C.dk);
for (const { s } of sides) put(64, P.dcc2x2, 'chassis', V(-3.9, s * 2.6, G.railZ + 1.0), orient('+x', '+z'), C.black);

// =====================================================================================================================
// SPINE + WINCH (steps 66-91): red double 2x20 spine, paired 36T gears, double-48T string spool, 2 motors sharing a shaft
// =====================================================================================================================
for (const y of [0.375, -0.375]) put(y > 0 ? 66 : 68, P.b2x20, 'chassis', V(-0.75, y, G.railZ), orient('+x', '+y'), C.red);
for (const x of [-5.25, 3.75]) put(67, P.cc2x2, 'chassis', V(x, 0, G.railZ + 0.9), orient('+x', '+z'), C.orange);
const spoolX = -0.75, wz = 1.25;
const idlerX = 1.0, motorX = 2.5;
for (const y of [0.375, -0.375]) put(80, P.g48, 'winch:spool', V(spoolX, y, wz), orient('+x', '+y'), C.gearBlue);
for (const a of [45, 135, 225, 315]) put(80, P.so1, 'winch:spool', V(spoolX + 0.4 * Math.cos(a * D2R), 0, wz + 0.4 * Math.sin(a * D2R)), orient('+x', '+y'), C.black);
put(81, P.sh4, 'winch:spool', V(spoolX, 0, wz), orient('+x', '+y'), C.shaft);
for (const [step, body, x] of [[74, 'winch:idler', idlerX], [72, 'winch:drive', motorX]]) {
  for (const y of [0.375, -0.375]) put(step, P.g36, body, V(x, y, wz), orient('+x', '+y'), C.gearBlue);
  put(step, P.sh4, body, V(x, 0, wz), orient('+x', '+y'), C.shaft);
}
for (const y of [0.125, -0.125]) put(70, P.p3x4, 'chassis', V((idlerX + motorX) / 2, y, wz + 0.5), orient('+x', '+y'), C.dk);
// Step 78 shows a short brake band hooked over the two capped pins.
for (const x of [1.25, 2.25]) put(78, P.pin1x2, 'chassis', V(x, 0, wz + 1.35), orient('+x', '+z'), C.white);
for (const { s } of sides) motor(86, 'chassis', V(motorX, s * 0.625, wz), V(0, -s, 0), '+z', s > 0 ? '-x' : '+x');
for (const { s } of sides) put(87, P.so4, 'chassis', V(-4.5, s * 1.66, G.railZ), orient('+x', '+y'), C.black); // spine ties

// =====================================================================================================================
// END FRAMES (steps 92-107): rear end plates + bumper spacers, grey 1x14 joining the blue towers
// =====================================================================================================================
for (const { s } of sides) {
  put(93, P.b2x6, 'chassis', V(-5.15, s * 3.45, 2.5), orient('+z', '+x'), C.lt);
  put(95, P.dcc2x2, 'chassis', V(-4.75, s * 3.0, 8.0), orient('+x', '+z'), C.black);
  put(97, P.washer, 'chassis', V(-5.35, s * 4.6, G.railZ), orient('+x', '+y'), C.white);
}
put(107, P.b1x14, 'chassis', V(G.blueX + 0.75, 0, G.blueZ[1] - 0.75), orient('+y', '+x'), C.lt);

// =====================================================================================================================
// SLINGSHOT SLIDE (steps 108-145). Rails + frame on the chassis; the carriage is its own body ('carriage'), authored
// relaxed (top). Bands from the frame-top pulleys to the carriage pulleys lift it; the winch string pulls it down.
// =====================================================================================================================
for (const { s } of sides) {
  const st = s < 0 ? 108 : 116;
  put(st, P.b2x20, 'chassis', slideAt(G.slideLen / 2, -0.25, s * G.slideRailY), orient(sS, '+y'), C.red);
  const [r0, r1] = G.slimRails;
  for (const n of [-0.5, 0.0]) for (const [a, b] of [[r0, (r0 + r1) / 2], [(r0 + r1) / 2, r1]]) {
    slim(st + (a === r0 ? 0 : 1), 'chassis', slideAt((a + b) / 2, n, s * (G.slideRailY - 0.2)), orient(sS, '+y'), [b - a - 0.02, 0.3, 0.16]);
  }
  const sk = (k) => (s < 0 ? 108 + k : 116); // side 2 is "make an identical one" (step 116)
  put(sk(29), P.cc2x3, 'chassis', slideAt(0.25, -0.25, s * (G.slideRailY - 0.35)), orient(sS, '+y'), C.white);  // bottom corner (137)
  put(sk(3), P.cc2x2, 'chassis', slideAt(9.0, -0.25, s * (G.slideRailY - 0.35)), orient(sS, '+y'), C.dk);         // top end block
  put(sk(3), P.dcc2x2, 'chassis', slideAt(9.6, -0.25, s * (G.slideRailY - 0.35)), orient(sS, '+y'), C.black);
  put(159, P.pulley, 'chassis', slideAt(9.4, -0.35, s * (G.slideRailY + 0.3)), orient('+x', '+y'), C.blue);       // band top pulley
  put(159, P.sh3, 'chassis', slideAt(9.4, -0.35, s * (G.slideRailY + 0.1)), orient('+x', '+y'), C.shaft);
  put(144, P.b2x7, 'chassis', slideAt(4.0, -1.0, s * (G.slideRailY + 0.25)), orient(sS, '+y'), C.dk);             // doubler
  put(145, P.b1x6, 'chassis', V(-4.6, s * (G.slideRailY + 0.25), 7.4), orient('+x', '+y'), C.lt);                  // to upright
}
put(117, P.b2x16, 'chassis', slideAt(9.3, -0.7, 0), orientXY('+y', sS), C.lt);     // top crossbar (step 117)
put(139, P.b2x14, 'chassis', slideAt(2.6, -1.4, 0), orientXY('+y', sS), C.dk);     // bottom crossbar (behind the carriage)
put(143, P.b2x7, 'chassis', slideAt(2.6, -1.65, 0), orientXY('+y', sS), C.dk);
for (const y of [1.0, -1.0]) put(143, P.so4, 'chassis', slideAt(1.2, -2.4, y), orient('+y', sN), C.black);

// carriage (steps 118-135), relaxed at slide distance dRelaxed. Local helper: (along-slide d, normal n, y)
const car = (d, n, y) => slideAt(G.dRelaxed + d, n, y);
/** tray: the wall's face is TRAY_N0 in front of the slide plane, the floor's top face TRAY_D0 up the slide from the
 *  carriage's lower edge (on the fingers); band pulleys at the deck's upper corners */
const TRAY_N0 = 0.32, TRAY_D0 = 0.42, CAR_PULLEY_D = 1.75;
for (const [st, n] of [[118, -0.55], [124, 0.0]]) {                                    // two decks of 2x14 plates
  for (const d of [0.5, 1.5]) put(st, P.b2x14, 'carriage', car(d, n, 0), orientXY('+y', sS), C.dk);
}
for (const y of [-3.15, 3.15]) for (const d of [0.5, 1.5]) for (const n of [-0.3, 0.2]) {   // 8 linear-slide trucks
  put(121, P.truck, 'carriage', car(d, n - 0.25, y), orientXY(sS, sN), C.white);
}
// fingers: 1x6 at both edges + a 2x6 in the centre, standing out along the slide normal from the lower edge
for (const [y, b] of [[-2.75, P.b1x6], [0, P.b2x6], [2.75, P.b1x6]]) put(128, b, 'carriage', car(0.25, 1.7, y), orientXY(sN, '+y'), C.lt);
put(130, P.b1x10, 'carriage', car(0.05, 0.6, 0), orientXY('+y', sN), C.red);          // red 1x10 front bar
// Steps 131–135: side links, red cheek plates, and three supports for the clear back wall.
for (const { s } of sides) {
  for (const d of [0.25, 1.75]) put(131, P.b1x3, 'carriage', car(d, 0.65, s * 3.05), orient(sN, '+y'), C.dk);
  put(132, P.b2x4, 'carriage', car(1.0, 0.91, s * 3.0), orient(sS, '+y'), C.red);
  put(134, P.ra3x5, 'carriage', car(1.25, 0.27, s * 2.5), orientXY(sS, sN), C.red);
}
put(134, P.b2x6, 'carriage', car(1.48, 0.15, 0), orientXY(sS, '+y'), C.lt);
for (const y of [-2.5, 0, 2.5]) put(135, P.b2x4, 'carriage', car(0.9, -0.1, y), orientXY(sS, '+y'), C.lt);
// clear polycarbonate L-tray (p144/p147), folded at the red 1x10 bar: wall on the deck (in the slide plane), floor on
// the fingers' upper face (along the slide normal)
poly(135, 'carriage', car(G.trayWall / 2, TRAY_N0, 0), orientXY(sS, '+y'), [G.trayWall, G.trayW, 0.04]);
poly(135, 'carriage', car(TRAY_D0, TRAY_N0 + G.trayFloor / 2, 0), orientXY(sN, '+y'), [G.trayFloor, G.trayW, 0.04]);
for (const y of [-4.05, 4.05]) {                                                      // band pulleys on the carriage (p158)
  put(136, P.pulley, 'carriage', car(CAR_PULLEY_D, -0.35, y), orient('+x', '+y'), C.blue);
  put(136, P.sh3, 'carriage', car(CAR_PULLEY_D, -0.35, y * 0.93), orient('+x', '+y'), C.shaft);
}
put(137, P.collar, 'carriage', car(0.0, -0.75, 0), orient('+x', sS), C.black);       // string tie point

// =====================================================================================================================
// FRONT EXTENSION (steps 146-150) and FRONT COLUMNS (212-219)
// =====================================================================================================================
for (const { s } of sides) {
  put(146, P.b2x12, 'chassis', V(7.75, s * G.innerY, G.railZ), orient('+x', '+y'), C.lt);
  put(150, P.cc2x2, 'chassis', V(10.35, s * 3.45, G.railZ), orient('+x', '+z'), C.orange);
  put(214, P.b2x18, 'chassis', V(G.towerX, s * 3.25, 5.25), orient('+z', '+y'), C.lt);   // front column (2x18)
  put(216, P.b2x10, 'chassis', V(G.towerX, s * 3.0, 3.25), orient('+z', '+y'), C.lt);    // doubled at the bottom (2x10)
  put(217, P.b2x4, 'chassis', V(G.towerX, s * 3.25, 0.9), orient('+x', '+z'), C.dk);
  // 1x16 brace from the column back to the blue tower plate (steps 215/219)
  const a = V(G.towerX - 0.25, s * 3.95, 7.25), b = V(G.blueX + 1.25, s * 3.95, 5.5);
  put(215, P.b1x16, 'chassis', add(a, scale(norm(sub(b, a)), 3.75)), orient(norm(sub(b, a)), '+y'), C.lt);
}

// =====================================================================================================================
// RAMP (steps 151-169): polycarbonate panel in a 1x20 frame, scoop lip at the floor, pivot pins at the top
// =====================================================================================================================
const rN = cN; // ramp normal (toward the conveyor)
const rampAt = (t, n = 0, y = 0) => add(rampLip, scale(cA, t), scale(rN, n), V(0, y, 0));
poly(151, 'chassis', rampAt(5.0, 0.0, 0), orientXY(cA, '+y'), [10.0, G.rampW, 0.04]);
for (const { s } of sides) {
  put(153, P.b1x20, 'chassis', rampAt(5.0, -0.15, s * 2.45), orientXY(cA, '+y'), C.lt);
  put(154, P.b1x20, 'chassis', rampAt(5.0, -0.4, s * 2.45), orientXY(cA, '+y'), C.dk);
  put(156, P.b1x16, 'chassis', rampAt(5.5, -0.4, s * 1.9), orientXY(cA, '+y'), C.dk);
  put(166, P.dcc2x2, 'chassis', rampAt(9.8, -0.4, s * 2.45), orient(cA, '+y'), C.black);   // top pivot blocks
  put(167, P.b1x3, 'chassis', rampAt(9.9, -0.75, s * 2.8), orientXY(cA, '+y'), C.purple);
  put(167, P.sh4, 'chassis', rampAt(9.9, -0.4, s * 2.7), orient('+x', '+y'), C.shaft);
  put(162, P.slope2, 'chassis', rampAt(0.2, 0.1, s * 2.4), orientXY('+y', cN), C.blue);     // blue corner hooks
}
for (const t of [3.5, 7.0]) put(158, P.b1x12, 'chassis', rampAt(t, -0.4, 0), orientXY('+y', cA), C.dk);
put(160, P.b1x12, 'chassis', rampAt(9.5, -0.15, 0), orientXY('+y', cA), C.lt);
// scoop lip: 4 ribbed sloped panels across the bottom, clamped by a white slim rail
for (const y of [-2.0, -0.7, 0.7, 2.0]) put(164, P.slope4, 'chassis', rampAt(0.35, 0.05, y), orientXY('+y', cN), C.orange);
slim(165, 'chassis', rampAt(1.1, 0.12, 0), orientXY('+y', cA), [5.0, 0.3, 0.16]);

// =====================================================================================================================
// CONVEYOR (steps 170-190): side plates, two tread strands on 16T sprockets, motor inside the loop, 6 paddle bars
// =====================================================================================================================
for (const { s } of sides) {
  put(170, P.b2x20, 'chassis', add(convMid, V(0, s * 3.05, 0)), orientXY(cA, '+y'), C.red);         // red side plates
  put(172, P.b1x20, 'chassis', add(convMid, V(0, s * 2.2, 0)), orientXY(cA, '+y'), C.dk);           // dark 1x20 frame
  for (const [st, c] of [[175, G.lowSpr], [176, G.upSpr]]) put(st, P.collar, 'chassis', add(c, V(0, s * 3.4, 0)), orient('+x', '+y'), C.black);
}
put(174, P.sh14, 'roller:c1', V(0, 0, 0), orient('+x', '+y'), C.shaft);
put(174, P.sh14, 'roller:c2', V(0, 0, 0), orient('+x', '+y'), C.shaft);
for (const y of [-G.strandY, G.strandY]) {
  put(177, P.spr16, 'roller:c1', V(0, y, 0), orient('+x', '+y'), C.gearBlue);
  put(178, P.spr16, 'roller:c2', V(0, y, 0), orient('+x', '+y'), C.gearBlue);
}
// conveyor motor (step 183) inside the loop below the upper sprocket, 24T on the motor -> 36T on the upper shaft (184)
const cmShaft = add(G.upSpr, scale(cA, -1.25));
put(183, P.motor, 'chassis', add(cmShaft, scale(cA, -0.37)), orientXY(scale(cA, -1), cN), undefined);
put(184, P.g36, 'chassis', add(cmShaft, V(0, 0.65, 0)), orient('+x', '+y'), C.gearBlue);   // 36T on the motor shaft
put(184, P.sh3, 'chassis', add(cmShaft, V(0, 0.45, 0)), orient('+x', '+y'), C.shaft);
put(184, P.g24, 'roller:c2', V(0, 0.65, 0), orient('+x', '+y'), C.gearBlue);  // 24T on the sprocket shaft (1.5x up)

// chain loop: stadium around the two sprocket pitch circles, travelling up the ramp side (s = 0 at the lower sprocket's
// ramp-side tangent point), round the upper sprocket, back down the top side and round the lower sprocket.
const loopLen = 2 * convLen + 2 * Math.PI * G.sprR;
const nLinks = Math.round(loopLen / G.treadPitch);
for (const y of [-G.strandY, G.strandY]) {
  for (let i = 0; i < nLinks; i++) {
    put(180, P.tread, 'chain', V(0, y, 0.18), orientXY('-y', '+x'), C.tread, { s: r3([i * (loopLen / nLinks)])[0] });
  }
}
// 6 paddle sets evenly spaced (step 189: 6组均匀安装): light-grey 1x10 bar on the tread, 4 long flaps, black standoff
const paddleS = [];
for (let k = 0; k < 6; k++) {
  const sk = r3([(k + 0.5) * (loopLen / 6)])[0];
  paddleS.push(sk);
  const b = `paddle:${k}`;
  put(187, P.b1x10, b, V(0, 0, 0.55), orientXY('+y', '+x'), C.lt, { s: sk });
  for (const y of [-2.0, -1.0, 1.0, 2.0]) put(188, P.flap, b, V(0, y, 1.3), orientXY('+y', '+z'), C.flap, { s: sk });
  put(189, P.so2, b, V(0, 0, 1.4), orient('+x', '+z'), C.black, { s: sk });
}

// =====================================================================================================================
// UPPER BRACING (steps 191-208)
// =====================================================================================================================
for (const { s } of sides) {
  const a = V(-4.6, s * 3.95, 7.9), b = V(G.blueX - 0.5, s * 3.95, 4.0);
  put(191, P.b1x18, 'chassis', add(a, scale(norm(sub(b, a)), 4.25)), orient(norm(sub(b, a)), '+y'), C.red);
  put(193, P.b1x14, 'chassis', add(G.upSpr, V(0.9, s * 3.45, -1.6)), orient(norm(V(0.75, 0, -1)), '+y'), C.red);
  put(194, P.b1x3, 'chassis', add(G.upSpr, V(0.2, s * 3.65, -1.0)), orient('+z', '+y'), C.purple);
  put(196, P.slope2, 'chassis', V(8.6, s * 2.75, 0.55), orientXY('+x', '+y'), C.blue);     // ribbed guide plates
  put(201, P.pulley, 'chassis', V(G.towerX - 0.45, s * 2.75, 4.6), orient('+x', '+y'), C.blue);     // ramp-band hub
  put(203, P.so3, 'chassis', V(G.towerX - 0.45, s * 2.75, 1.35), orient('+x', '+z'), C.dk);        // band standoff
}
put(198, P.b2x14, 'chassis', V(-4.75, 0, 8.15), orient('+y', '+z'), C.dk);                 // rear deck over the uprights

// =====================================================================================================================
// ELECTRONICS (steps 209-211): Brain upright at the rear, screen facing back; Touch LED at the rear right corner
// =====================================================================================================================
put(209, 'proc:brain2', 'chassis', V(-5.65, 0, 4.5), orientXY('-y', '+z'));
for (const y of [-1.5, 1.5]) put(210, P.so2, 'chassis', V(-4.85, y, 4.5), orient('+y', '+x'), C.black);
put(211, P.touchLed, 'chassis', V(-5.45, -3.6, 2.55), orient('+x', '+z'));
put(211, P.ra3x3, 'chassis', V(-5.4, -3.6, 1.95), orient('+x', '+z'), C.red);

// =====================================================================================================================
// LIFT ARM (steps 220-248). Parallelogram chain: tower | crank (1x8) + red 1x13 | dark 1x11 coupler D | blue 1x20 +
// red 1x13 | light 1x12 coupler L | red 1x13 + blue | far coupler E (light 1x4 + red 3x5 L) | cradle on E's feet.
// Side layers (outboard +): red plate 4.25, 60T 4.0, crank 3.75, tower 3.5, column 3.25, red1/red2 3.25, D/L/E 3.0, blue 2.75.
// =====================================================================================================================
const mid = (a, b) => scale(add(a, b), 0.5);
for (const { s } of sides) {
  put(220, P.b1x20, 'chassis', V(G.towerX, s * G.towerY, G.towerBot + 5), orient('+z', '+y'), C.lt);     // tower
  put(221, P.b1x8, 'arm:crank', add(mid(S, A0.D0), V(0, s * 3.75, 0)), orientXY(A0.u, '+y'), C.lt);     // crank
  put(222, P.g60, 'arm:crank', add(S, V(0, s * 4.0, 0)), orient('+x', '+y'), C.gearBlue);
  put(222, P.collar, 'arm:crank', add(S, V(0, s * 4.4, 0)), orient('+x', '+y'), C.black);
  put(223, P.b1x13, 'arm:red1', add(T, scale(A0.u, 3.0), V(0, s * 3.25, 0)), orientXY(A0.u, '+y'), C.red); // red1
  put(224, P.dcc2x2, 'chassis', V(G.towerX + 0.25, s * 3.15, G.towerBot + 10.25), orient('+x', '+z'), C.white);
  put(224, P.cc2x2, 'chassis', V(G.towerX, s * 3.3, G.towerBot + 0.4), orient('+x', '+z'), C.black);
  put(225, P.b2x10, 'chassis', V(G.towerX, s * 4.25, S[2] + 0.25), orient('+z', '+y'), C.red);           // red tall plate
  put(226, P.b1x11, 'arm:d', add(A0.D0, V(0, s * 3.0, 2.5)), orient('+z', '+y'), C.dk);                   // coupler D
  put(227, P.b1x20, 'arm:blue', add(A0.D10, scale(A0.u, 4.5), V(0, s * 2.75, 0)), orientXY(A0.u, '+y'), C.blue);
  put(228, P.b1x12, 'arm:l', add(A0.L0, V(0, s * 3.0, 2.75)), orient('+z', '+y'), C.lt);                  // coupler L
  put(229, P.b1x13, 'arm:red2', add(A0.L11, scale(A0.u, 3.0), V(0, s * 3.25, 0)), orientXY(A0.u, '+y'), C.red);
  // far coupler E (steps 230-232): light 1x4 on top of a red 3x5 L-beam, spliced with a white slim rail; foot points back
  put(230, P.b1x4, 'arm:e', add(A0.Etop, V(0, s * 3.0, -0.75)), orient('+z', '+y'), C.lt);
  put(230, P.ra3x5, 'arm:e', add(A0.foot, V(-0.45, s * 3.0, 0.95)), orientXY('-z', '-x'), C.red);
  slim(230, 'arm:e', add(A0.Etop, V(0.3, s * 2.88, -2.0)), orient('+z', '+y'), [3.5, 0.3, 0.16]);
  // pins at every joint (white capped / blue 1x2 connector pins)
  for (const p of [T, A0.D4, A0.L0, A0.L11]) put(223, P.pin1x2, p === T ? 'chassis' : p === A0.D4 ? 'arm:d' : 'arm:l', add(p, V(0, s * 3.15, 0)), orient('+x', '+y'), C.white);
  put(226, P.pin1x2, 'arm:d', add(A0.D0, V(0, s * 3.4, 0)), orient('+x', '+y'), C.white);
  put(227, P.pin1x2, 'arm:d', add(A0.D10, V(0, s * 2.9, 0)), orient('+x', '+y'), C.white);
  put(228, P.pin1x2, 'arm:l', add(A0.L6, V(0, s * 2.9, 0)), orient('+x', '+y'), C.white);
  put(231, P.pin1x2, 'arm:e', add(A0.Etop, V(0, s * 3.15, 0)), orient('+x', '+y'), C.white);
  put(231, P.pin1x2, 'arm:e', add(A0.Eblue, V(0, s * 2.9, 0)), orient('+x', '+y'), C.white);
}
put(220, P.sh18, 'arm:crank', S, orient('+x', '+y'), C.shaft);                                            // 18-long shaft
// end effector / cradle (steps 233-239): blue 3x3 L-beams on E's feet, white slim crossbar + dark 1x6, black 2x2 pivot
// blocks, clear polycarbonate floor with a short back lip, small yellow spacer on top
const cradleFront = A0.foot[0], fz = A0.floorZ;
for (const { s } of sides) {
  put(234, P.ra3x3, 'cradle', V(cradleFront - 0.75, s * 2.4, fz - 0.2), orientXY('-x', V(0, -s, 0)), C.blue);
  put(237, P.b1x3, 'cradle', V(cradleFront - 0.5, s * 2.75, fz - 0.05), orient('-x', '+z'), C.dk);
  put(239, P.cc2x2, 'cradle', V(cradleFront - 0.2, s * 3.3, fz - 0.35), orient('-x', V(0, s, 0)), C.black);
  put(238, P.b1x6, 'cradle', V(cradleFront - 2.6, s * 2.6, fz - 0.2), orient('-x', '+z'), C.lt);
}
slim(235, 'cradle', V(cradleFront + 0.05, 0, fz - 0.3), orient('+y', '+x'), [6.0, 0.3, 0.16]);
put(235, P.b1x6, 'cradle', V(cradleFront + 0.2, 0, fz - 0.3), orient('+y', '+z'), C.dk);
poly(236, 'cradle', V(cradleFront - 2.0, 0, fz), orient('-x', '+z'), [4.0, 5.6, 0.04]);
poly(236, 'cradle', V(cradleFront - 4.0, 0, fz + 0.45), orient('+z', '+x'), [0.9, 5.6, 0.04]);
put(239, P.washer, 'cradle', V(cradleFront - 4.0, 0, fz + 0.95), orient('+x', '+z'), C.yellow);
// tower bracing and arm drive (steps 240-248): red 1x13 + grey 1x12 cross bars on white L connectors, 12T on a short
// shaft meshing the left 60T (5:1), arm motor on the inboard face of the left column
put(240, P.b1x13, 'chassis', V(G.towerX + 0.5, 0, G.towerBot + 9.25), orient('+y', '+x'), C.red);
put(242, P.b1x12, 'chassis', V(G.towerX + 0.5, 0, G.towerBot + 4.75), orient('+y', '+x'), C.lt);
for (const { s } of sides) for (const z of [9.25, 4.75]) put(241, P.cc1x2, 'chassis', V(G.towerX + 0.5, s * 3.05, G.towerBot + z), orient('+y', '+x'), C.white);
const g12 = add(S, V(-0.9, 0, -1.2));
put(243, P.g12, 'chassis', add(g12, V(0, 4.0, 0)), orient('+x', '+y'), C.gearBlue);
put(243, P.sh4, 'chassis', add(g12, V(0, 3.55, 0)), orient('+x', '+y'), C.shaft);
put(244, P.collar, 'chassis', add(g12, V(0, 4.35, 0)), orient('+x', '+y'), C.black);
motor(246, 'chassis', add(g12, V(0, 3.125, 0)), V(0, 1, 0), '+z', '+x');
for (const { s } of sides) put(248, P.b1x3, 'chassis', add(G.upSpr, V(-0.2, s * 3.3, 0.55)), orient(norm(V(-1, 0, 1)), '+y'), s > 0 ? C.lt : C.dk);

// =====================================================================================================================
// FRONT GUARD (steps 249-258): light 1x12 with two orange 30-degree beams under a red 1x16, hung on 3-long shafts in front
// of the lower sprocket; blue T-beams standing at the front corners
// =====================================================================================================================
put(249, P.b1x12, 'chassis', V(10.15, 0, 0.75), orient('+y', '+x'), C.lt);
for (const y of [-1.6, 1.6]) put(251, P.ang30, 'chassis', V(10.25, y, 1.0), orient('+y', '+x'), C.orange);
put(253, P.b1x16, 'chassis', V(10.4, 0, 1.25), orient('+y', '+x'), C.red);
for (const { s } of sides) {
  put(255, P.sh3, 'chassis', V(10.0, s * 4.0, 1.25), orient('+y', '+x'), C.shaft);
  put(256, P.b1x3, 'chassis', V(10.15, s * 4.15, 1.0), orient('+z', '+y'), s > 0 ? C.lt : C.dk);
  put(256, P.washer, 'chassis', V(10.15, s * 3.6, 1.25), orient('+x', '+y'), C.white);
  put(258, P.tee3x4, 'chassis', V(10.2, s * 4.45, 2.0), orientXY('+z', '+x'), C.blue);
}

// =====================================================================================================================
// RUBBER BANDS + WINCH STRING (drawn by the visual between two anchors; anchors in their bodies' authoring frame)
// =====================================================================================================================
const bands = [];
for (const { s } of sides) {
  for (const dy of [-0.08, 0.08]) {
    // slide: 4 thin orange bands (2 per side, top and bottom of the pulley), frame-top pulley -> carriage pulley
    bands.push({ name: `slide${s > 0 ? 'L' : 'R'}${dy > 0 ? 'a' : 'b'}`, kind: 'slide', a: { body: 'chassis', pos: r3(add(slideAt(9.4, -0.35, s * (G.slideRailY + 0.3 + dy)))) }, b: { body: 'carriage', pos: r3(car(CAR_PULLEY_D, -0.35, s * (4.05 + dy))) }, r: 0.035, colour: C.orange });
  }
  // arm lift-assist bands: red 1x13 (upper link, near L) -> blue 1x20 (lower link, near E)
  for (const k of [0, 1]) {
    bands.push({ name: `arm${s > 0 ? 'L' : 'R'}${k}`, kind: 'arm', a: { body: 'arm:red2', pos: r3(add(A0.L11, scale(A0.u, 1.0 + 0.5 * k), V(0, s * 3.1, 0))) }, b: { body: 'arm:blue', pos: r3(add(A0.Eblue, scale(A0.u, -1.0 - 0.5 * k), V(0, s * 2.9, 0))) }, r: 0.04, colour: C.orange });
  }
  // ramp / scoop hold-down: thick band from the hub to the chassis standoff (step 206)
  bands.push({ name: `ramp${s > 0 ? 'L' : 'R'}`, kind: 'ramp', a: { body: 'chassis', pos: r3(V(G.towerX - 0.45, s * 2.75, 4.6)) }, b: { body: 'chassis', pos: r3(V(G.towerX - 0.45, s * 2.75, 1.4)) }, r: 0.07, colour: C.orange });
}
bands.push({ name: 'brake', kind: 'brake', a: { body: 'chassis', pos: r3(V(1.25, 0, wz + 1.6)) }, b: { body: 'chassis', pos: r3(V(2.25, 0, wz + 1.6)) }, r: 0.03, colour: C.orange });
bands.push({ name: 'string', kind: 'string', a: { body: 'chassis', pos: r3(V(spoolX, 0, wz + 0.45)) }, b: { body: 'carriage', pos: r3(car(0.0, -0.75, 0)) }, r: 0.02, colour: '#111214' });

// =====================================================================================================================
// MEASURED GEOMETRY for physics + visual rig
// =====================================================================================================================
const armTable = [];
const armMax = Math.PI / 2 + G.topPastVertical * D2R - th0; // top stop: links topPastVertical deg past vertical
for (let i = 0; i <= 20; i++) {
  const q = (armMax * i) / 20, p = armPose(th0 + q);
  armTable.push({ arm: Math.round(q * 1000) / 1000, cradlePivot: r3(p.foot), cradleFloorCentre: r3(V(p.foot[0] - 2.0, 0, p.floorZ)) });
}
const wheels = {};
for (const { s, side } of sides) for (const [nm, x] of [['f', G.wheelX], ['r', -G.wheelX]]) wheels[`${side}${nm}`] = r3(V(x, s * G.wheelY, G.axleZ));
const stowedCradle = V(A0.foot[0] - 2.0, 0, A0.floorZ);
const raised = armPose(Math.PI / 2);
const trayFloor = (d) => r3(slideAt(d + TRAY_D0, TRAY_N0 + G.trayFloor / 2, 0));
const top = armPose(th0 + armMax);

const ROBOHIVE_MEASURED = {
  note: 'inches, robot frame (+X forward = conveyor/intake/scoring face, +Y left, +Z up, origin on the floor under the chassis centre). (est.) = estimated from the instruction views; everything else follows hole counts.',
  envelope: { x: [-6.3, 10.6], y: [-4.7, 4.7], z: [0, 15.0], liftedTopZ: r3([raised.Etop[2] + 0.25])[0], note: 'stowed start pose; front = front guard / tower plates, rear = Brain + cradle back lip (est.)' },
  wheels, wheelRadius: G.wheelR, wheelWidth: G.wheelW, wheelbase: 2 * G.wheelX, track: 2 * G.wheelY,
  driveRails: { x: [-5, 5], innerY: G.innerY, gearPlaneY: G.gearY, redY: G.redY, outerY: G.outerY, z: [1.0, 2.0], gearTrain: 'rear 24T - 48T (motor) - 36T - 24T - front 24T per side: 48T on the motor, 24T on each wheel: wheels turn 2x motor speed (est. which shaft the motor drives)' },
  arm: {
    crankShaft: r3(S), crankShaftY: [-4.5, 4.5], towerPivot: r3(T), towerX: G.towerX, towerY: G.towerY,
    drive: '12T on the arm motor -> 60T on the crank shaft: 5:1',
    links: {
      crank: { from: 'crankShaft', length: G.crank, part: 'light 1x8 (holes 0 and 7)' },
      red1: { from: 'towerPivot', toD: G.red1D, toL: G.red1Len, part: 'red 1x13: tower hole 0, coupler D hole 7, coupler L hole 12' },
      couplerD: { crankToRed1: G.dSpan, crankToBlue: G.dTop, part: 'dark 1x11 (holes 0, 4, 10)' },
      blue: { DtoL: G.red1Len - G.red1D, DtoE: G.red1Len - G.red1D + G.red2Len, part: 'blue 1x20 (holes 0, 5, 17)' },
      couplerL: { red1ToBlue: G.lBlue, red1ToRed2: G.lTop, part: 'light 1x12 (holes 0, 6, 11)' },
      red2: { length: G.red2Len, part: 'red 1x13 (holes 0 and 12)' },
      couplerE: { red2ToBlue: G.eSpan, red2ToFoot: G.eFoot, part: 'light 1x4 + red 3x5 L-beam (foot points back)' },
    },
    kinematics: 'three parallelograms (tower-crank-red1-D, D-red1-blue-L, L-blue-red2-E): every link turns by the arm angle about +Y, couplers D/L/E stay vertical, so the cradle stays level. Link direction u(th) = (-cos th, 0, sin th), th = stowedLinkDeg + arm. Pivots: D0 = crankShaft + 3.5u; L0 = towerPivot + 6u; Etop = L0 + 5.5z + 6u; cradlePivot = Etop - 4z; cradle floor = cradlePivot + 0.75z (on the blue L-beams).',
    stowedLinkDeg: deg(th0), armRange: [0, Math.round(armMax * 1000) / 1000], armRangeDeg: [0, deg(armMax)],
    rangeNote: `top stop (est.) ${G.topPastVertical} deg past links vertical: the cradle passes its highest point (links vertical, floor cradleFloorRaisedZ) and stops forward over an L4 platform in front of the robot (floor cradleFloorTopZ)`,
    cradleFloorStowedZ: r3([A0.floorZ])[0], cradleFloorRaisedZ: r3([raised.floorZ])[0], cradleRaisedCentre: r3(V(raised.foot[0] - 2.0, 0, raised.floorZ)),
    cradleFloorTopZ: r3([top.floorZ])[0], cradleTopFloorX: [r3([top.foot[0] - 4.0])[0], r3([top.foot[0]])[0]],
    stowedPivots: { D0: r3(A0.D0), D4: r3(A0.D4), D10: r3(A0.D10), L0: r3(A0.L0), L6: r3(A0.L6), L11: r3(A0.L11), Etop: r3(A0.Etop), Eblue: r3(A0.Eblue), cradlePivot: r3(A0.foot) },
    linkY: { tower: G.towerY, crank: 3.75, gear60: 4.0, redPlate: 4.25, red1: 3.25, red2: 3.25, couplers: 3.0, blue: 2.75 },
    table: armTable,
  },
  cradle: {
    size: [4.0, 5.6], floorThickness: 0.04, backLip: 0.9, pivot: 'on far coupler E feet (black 2x2 corner connectors), axis Y',
    pivotStowed: r3(A0.foot), floorCentreStowed: r3(stowedCradle), floorX: [r3([A0.foot[0] - 4.0])[0], r3([A0.foot[0]])[0]], floorZStowed: r3([A0.floorZ])[0],
    vsUpperSprocket: `front edge ${r3([A0.foot[0] - G.upSpr[0]])[0]} in from the upper sprocket centre (behind it), floor ${r3([A0.floorZ - G.upSpr[2]])[0]} in relative to it; just clear of the paddle sweep (radius ${G.paddleReach})`,
    cradleJoint: "'cradle' = extra tilt about +Y at the pivot (positive lifts the back lip, tipping toward the front)",
  },
  conveyor: {
    lowerSprocket: r3(G.lowSpr), upperSprocket: r3(G.upSpr), sprocketPitchRadius: G.sprR, sprocketCentres: r3([convLen])[0], angleDeg: deg(Math.atan2(G.upSpr[2] - G.lowSpr[2], G.lowSpr[0] - G.upSpr[0])),
    direction: r3(cA), normalUp: r3(cN), strandsY: [-G.strandY, G.strandY], treadPitch: G.treadPitch, linksPerStrand: nLinks, loopLength: r3([loopLen])[0],
    loopNote: "stadium around both sprocket pitch circles; s = 0 at the lower sprocket's ramp-side tangent point, increasing up the ramp side. 'roller:c1' > 0 = intake: chain advances s by roller:c1 x pitch radius.",
    paddles: { count: 6, s: paddleS, width: 5.0, barZ: 0.55, flapReach: G.paddleReach, flapY: [-2.0, -1.0, 1.0, 2.0], note: 'flap tips are flapReach from the sprocket centres; bar 1x10 light grey, 4 long intake flaps each' },
    exit: { point: r3(add(G.upSpr, V(-1.6, 0, 1.4))), towards: r3(norm(V(-1, 0, -0.35))), note: 'bags are carried over the upper sprocket by the paddles and dropped behind it: into the stowed cradle, or (arm raised) down onto the wound-down slingshot tray (est.)' },
    motor: r3(cmShaft), gears: '36T on the motor shaft -> 24T on the upper sprocket shaft (step 184, p200): 1.5:1 speed-up, sprockets 180 rpm, chain 12 in/s',
  },
  ramp: {
    lip: r3(rampLip), top: r3(rampTop), width: G.rampW, frameWidth: 5.4, normal: r3(rN), offsetBelowConveyor: G.rampOffset,
    pivot: r3(rampAt(9.9, -0.4, 0)), note: 'clear polycarbonate on a 1x20 frame; ribbed scoop lip on the floor; pivots at its top, held down by the thick band',
  },
  slide: {
    bottom: r3(G.slideB), top: r3(slideTop), angleDeg: G.slideDeg, axis: r3(sS), normal: r3(sN), railY: G.slideRailY,
    carriageTravel: r3([G.dRelaxed - G.dWound])[0], carriageTravelM: Math.round((G.dRelaxed - G.dWound) * 0.0254 * 10000) / 10000,
    relaxedOrigin: r3(slideAt(G.dRelaxed)), woundOrigin: r3(slideAt(G.dWound)),
    carriageJoint: "'carriage' metres along the slide: 0 = relaxed (top, bands short), + = wound down toward the bottom (max carriageTravelM)",
    slimRails: G.slimRails, carriageLength: 2.0,
    tray: { width: G.trayW, floorDepth: G.trayFloor, wallHeight: G.trayWall, fingerLength: G.fingerLen, wallOffset: TRAY_N0, floorOffset: TRAY_D0, floorCentreRelaxed: trayFloor(G.dRelaxed), floorCentreWound: trayFloor(G.dWound), note: 'L-tray (p144/p147): one sheet folded at the red 1x10 bar; wall on the carriage deck (in the slide plane, 6 holes), floor on the fingers (along the slide normal, 25 deg above horizontal, 4 holes; the 3 fingers stick out to fingerLength); launch direction = slide axis (up and back)' },
    decks: '2 decks x 2 dark 2x14 plates, 8 linear-slide trucks',
  },
  bands: {
    slide: { count: 4, frameAnchors: r3(slideAt(9.4, -0.35, G.slideRailY + 0.3)), carriageAnchorsRelaxed: r3(car(CAR_PULLEY_D, -0.35, 4.05)), note: 'mirror in Y; band length relaxed vs wound differs by carriageTravel' },
    armAssist: { count: 4, from: 'red 1x13 (red2) 1.0-1.5 in from coupler L', to: 'blue 1x20 1.0-1.5 in from coupler E', stowedA: r3(add(A0.L11, scale(A0.u, 1.0))), stowedB: r3(add(A0.Eblue, scale(A0.u, -1.0))) },
    ramp: { count: 2, top: r3(V(G.towerX - 0.45, 2.75, 4.6)), bottom: r3(V(G.towerX - 0.45, 2.75, 1.4)), note: 'thick band, mirror in Y (est.)' },
    winchString: { spool: r3(V(spoolX, 0, wz)), spoolRadius: 0.45, carriageTie: r3(car(0.0, -0.75, 0)) },
  },
  motors: {
    driveRight: r3(V(-1.25, -G.innerY, G.axleZ)), driveLeft: r3(V(-1.25, G.innerY, G.axleZ)),
    winchA: r3(V(motorX, 0.625, wz)), winchB: r3(V(motorX, -0.625, wz)),
    winchDriveAxis: r3(V(motorX, 0, wz)), winchIdlerAxis: r3(V(idlerX, 0, wz)),
    winchGears: 'two motors on one shaft, paired 36T drives and idlers, double 48T spool (spool:motor 3:4)',
    conveyor: r3(cmShaft), arm: r3(g12),
  },
  brain: r3(V(-5.65, 0, 4.5)), touchLed: r3(V(-5.45, -3.6, 2.55)),
};

// ---------------------------------------------------------------------------------------------------------------------
const fmt = (o) => JSON.stringify(o, null, 2).replace(/"(\w+)":/g, '$1:');
const body = parts.map((p) => `  ${JSON.stringify(p)},`).join('\n').replace(/"(\w+)":/g, '$1: ');
const bandsTs = bands.map((b) => `  ${JSON.stringify(b)},`).join('\n').replace(/"(\w+)":/g, '$1: ');
const ts = `// GENERATED by scripts/robohive-model/genrobohive.mjs from the RoboHive step-by-step CAD instructions
// (cad/robohive-pages, docs/robohive-build-sheet.md). Do not edit by hand: edit the generator and rerun build.sh.
// Each entry is one VEX IQ part: VEX part number (or a procedural 'proc:*' stand-in), the body it rides on, its centre
// (inches) and orientation (degrees, X applied first, then Y, then Z; native axes: beams/plates long X, holes Z; gears,
// sprockets, pulleys axle Z; shafts/standoffs long Z). Parts are authored in chassis coordinates in the stowed pose,
// except wheel bodies (at the wheel centre) and 'chain' / 'paddle:<k>' parts (chain-loop frame at loop position \`s\`).
export type RobohiveBody =
  | 'chassis' | \`wheel:\${string}\` | 'roller:c1' | 'roller:c2' | 'arm:crank' | 'arm:red1' | 'arm:d' | 'arm:blue' | 'arm:l'
  | 'arm:red2' | 'arm:e' | 'cradle' | 'carriage' | 'winch:spool' | 'winch:idler' | 'winch:drive' | 'chain' | \`paddle:\${number}\`;
export interface RobohivePart {
  step: number;
  part: string;
  body: RobohiveBody;
  pos: [number, number, number];
  rot: [number, number, number];
  colour?: string;
  /** loop position (inches) for 'chain' / 'paddle:<k>' parts */
  s?: number;
  /** box size (inches) for procedural sheets / slim rails */
  size?: [number, number, number];
}
export interface RobohiveBand {
  name: string;
  kind: 'slide' | 'arm' | 'ramp' | 'brake' | 'string';
  a: { body: RobohiveBody; pos: [number, number, number] };
  b: { body: RobohiveBody; pos: [number, number, number] };
  r: number;
  colour: string;
}

/** Geometry for physics and the visual rig (inches, robot frame unless noted). */
export const ROBOHIVE_MEASURED = ${fmt(ROBOHIVE_MEASURED)} as const;

export const ROBOHIVE_PARTS: RobohivePart[] = [
${body}
];

export const ROBOHIVE_BANDS: RobohiveBand[] = [
${bandsTs}
];
`;
fs.writeFileSync(OUT, ts);
const counts = {};
for (const p of parts) counts[p.body.split(':')[0]] = (counts[p.body.split(':')[0]] ?? 0) + 1;
console.log(`${parts.length} parts, ${bands.length} bands -> ${OUT}`, counts);
console.log('stowed link deg', deg(th0), 'cradle floor', A0.floorZ.toFixed(2), 'raised floor', raised.floorZ.toFixed(2), 'L11 top', (A0.L11[2] + 0.25).toFixed(2), 'Etop', A0.Etop.map((v) => v.toFixed(2)).join(','));
console.log('ramp lip', rampLip.map((v) => v.toFixed(2)).join(','), 'top', rampTop.map((v) => v.toFixed(2)).join(','), 'loop', loopLen.toFixed(2), nLinks);
