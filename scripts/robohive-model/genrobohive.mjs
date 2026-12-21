// Generator for src/robots/robohiveParts.ts: RoboHive (Quasar-3722U, VEX IQ Level Up) built part by part from the
// 277-page step-by-step guide (see src/robots/robohiveGuide.ts for the page map).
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
// 2.24 (X) x 1.99 (Y = shaft axis) x 0.99 (Z).
import fs from 'node:fs';

const OUT = process.argv[2] ?? 'src/robots/robohiveParts.ts';
const D2R = Math.PI / 180;

// ---------- small linear algebra (same conventions as scripts/flop-model) ----------
const V = (x, y, z) => [x, y, z];
const add = (...vs) => vs.reduce((a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]);
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const scale = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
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
  pin: '228-2500-060', sheetPin: '228-2500-099', spacer: 'proc:spacer',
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
// CAD colours, sampled from the instruction renders
const C = {
  red: '#d8262c', dk: '#55585d', lt: '#b9bcc0', blue: '#5f9be0', gearBlue: '#4a8fe0', orange: '#f28a2e', white: '#f1f2f3',
  black: '#222326', purple: '#8a4fc0', shaft: '#d4d6d9', yellow: '#f2d23a', tread: '#4a4c50', flap: '#8e9196',
};

const parts = [];
/** one part; R = rotation matrix (columns = images of native axes); extra = { s, size } */
function put(step, part, body, pos, R, colour, extra = {}) {
  if (!part || !Number.isInteger(step) || step < 1 || step > 258 || ![...pos, ...R.flat()].every(Number.isFinite)) {
    throw new Error('Invalid part placement on step ' + step + ' (' + body + ')');
  }
  // The collar bore lies on native Y. All other shaft hardware expects Z.
  if (part === P.collar) R = R.map(([x, y, z]) => [x, z, -y]);
  parts.push({ step, part, body, pos: r3(pos), rot: euler(R), ...(colour ? { colour } : {}), ...extra });
}
const poly = (step, body, pos, R, size) => put(step, 'proc:poly', body, pos, R, undefined, { size: r3(size) });
const slim = (step, body, pos, R, size) => put(step, 'proc:slim', body, pos, R, C.white, { size: r3(size) });
// Motor output on the +Y face at X = -0.375 in the supplied motor mesh.
function motor(step, body, shaft, axis, up) {
  const y = norm(vec(axis)), x = norm(vec(up));
  put(step, P.motor, body, add(shaft, scale(x, .375), scale(y, -.995)), orientXY(x,y));
}

// =====================================================================================================================
// KEY GEOMETRY (inches). Read off the instruction views; anything not fixed by a hole count is an estimate (est.).
// =====================================================================================================================
const G = {
  // drive: 2x20 rails 10 in long; wheel shafts 11 holes apart (p017), gear train 24T-36T-24T-48T-24T fills it exactly
  wheelX: 2.75, wheelY: 4.0, axleZ: 1.25, wheelR: 1.25, wheelW: 0.85,
  innerY: 2.95, gearY: 3.2, redY: 3.45, outerY: 4.55, railZ: 1.5,
  blueX: 0.5, blueY: 3.7, blueZ: [1.0, 9.0], // 4x16 tower plates on the red rails, beside the front wheel (p025/p039)
  // conveyor (p205/p206): 16T sprockets, 10 in apart, upper one just above the blue tower plates
  lowSpr: V(7.4, 0, 2.75), upSpr: V(0.5, 0, 10.0), sprR: 0.637, treadPitch: 0.25, paddleReach: 2.46,
  rampOffset: 2.5, rampW: 5.25,
  // arm (pages 237-256): towers (2x10 and 2x18) on the front columns; parallelogram chain, all couplers stay vertical
  // towerBot is the datum used for shaft and pivot hole indexing (p231/p237)
  towerX: 9.55, towerY: 3.5, towerBot: 2.0, // tower holes at z = towerBot + 0.25 + 0.5 i
  crankHole: 14, pivotHole: 18, crank: 3.5, red1Len: 6.0, red1D: 3.5, dSpan: 2.0, dTop: 5.0, lBlue: 3.0, lTop: 5.5,
  red2Len: 6.0, eSpan: 2.5, eFoot: 4.0, cradleFloorStowed: 9.25,
  // the polycarbonate cradle lies on the blue 3x3 L-beams, which sit on black 2x2 corner connectors on top of the red
  // L-beam's foot (p253/p257): its floor is cradleOnFoot above the foot's pin line
  cradleOnFoot: 0.75,
  // top stop (est.): the arm swings the cradle up and past the links-vertical (highest) point, forward over an L4
  // platform in front of the robot; it stops topPastVertical deg beyond vertical
  topPastVertical: 24,
  // slingshot slide (steps 108-145, p144-p159): red 2x20 rails (10 in), bottom at mid chassis by the rear wheels,
  // leaning back 70 deg toward the rear uprights (p156/p157). Two rows of slim linear-slide rails cover the slide
  // (slide d 0.5..7.5 in); the top end block (steps 110-117) and the 2x16 crossbar sit above them. Carriage: two decks
  // of 2x14 plates (2 in along the slide) on 8 trucks; d = its lower edge. Relaxed (top stop) at dRelaxed: the carriage
  // sits ~2.5-3 in below the top band pulleys (p159) and the stowed cradle is right above the tray wall; wound down
  // until its lower edge reaches the bottom of the slim rails (dWound): 5.0 in of travel.
  // Approximate mount from p147/p159. The inclined rails sit behind the conveyor ramp.
  slideB: V(-2.75, 0, 1.25), slideDeg: 70, slideLen: 10, slideRailY: 3.75, slimRails: [0.5, 7.5], dRelaxed: 5.75, dWound: 0.75,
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
// The inertia approximation retains 3.5 + 8.5 in. The drawn 3 + 9 in
// split gives the same endpoint, with the crank on hole 1 (PDF p237).
const CAD_CRANK = 3;
function armPose(th) {
  const u = dir(th);
  const D0 = add(S, scale(u, CAD_CRANK));
  const D4 = add(T, scale(u, CAD_CRANK));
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
// Drive rails, steps 1–31 and mirror 32–62. Wheel-local parts share the physics axle.
// The three intermediate gears use the measured hole spacing, with signed speed ratios
// relative to their side's wheel. All hardware below is positioned in inches.
const YAX = orient('+x', '+y'), XAX = orient('+y', '+x'), ZAX = orient('+x', '+z');
const pin = (st, pos, axis = YAX, color = C.blue, part = P.pin, body = 'chassis') =>
  put(st, part, body, pos, axis, color);
const driveGears = [];
const driveX = 1.25;
for (const { s, side } of sides) {
  const k = s < 0 ? 0 : 31;
  const out = s > 0 ? '+y' : '-y', inn = s > 0 ? '-y' : '+y';
  const rail = (x, y, z = G.railZ) => V(x, s * y, z);
  const part = (step, id, x, y, z, color, rot = YAX) => put(k + step, id, 'chassis', rail(x, y, z), rot, color);
  const fasten = (st, x, y, z, color, part) => pin(k + st, rail(x, y, z), YAX, color, part);
  part(1, P.b2x18, 0, G.innerY, G.railZ, C.dk);
  for (const [x,z] of [[4.25,1.25],[4.25,1.75],[-3.25,1.25]]) fasten(1, x, 3.2, z, C.black, P.pin1x2);
  part(2, P.dcc2x2, -4.25, 3.2, G.railZ, C.black, XAX);
  for (const [x,z] of [[-4.25,1.25],[-4.25,1.75],[-3.75,1.75]]) fasten(2, x, 3.27, z, C.blue, x===-3.75?P.pin:P.pin1x2);
  for (const [st,gear,x,z,ratio] of [[3,P.g24,-0.25,1.25,1],[3,P.g36,-1.5,1.25,-24/36],[9,P.g48,driveX,1.25,-24/48]]) {
    const pivot = rail(x, G.gearY, z), body = 'drive:' + side + ':' + gear;
    driveGears.push({ body, pivot: r3(pivot), wheel: 'wheel:' + side + 'f', ratio });
    put(st + k, gear, body, pivot, YAX, C.gearBlue);
    put(st + k, P.sh3, body, rail(x, 3.04, z), YAX, C.red);
  }
  part(4, P.b2x20, 0, G.redY, G.railZ, C.red);
  for (const [nm,x,st,wheel] of [['f',G.wheelX,5,10],['r',-G.wheelX,7,13]]) {
    const body = 'wheel:' + side + nm;
    const at = (d) => V(0, s * d, 0);
    put(k + st, P.g24, body, at(G.gearY - G.wheelY), YAX, C.gearBlue);
    put(k + st, P.sh5, body, at(-0.33), YAX, C.shaft);
    put(k + st + 1, P.washer, body, at(-0.405), YAX, C.black);
    put(k + st + 1, P.collar, body, at(-0.32), YAX, C.black);
    put(k + wheel, 'proc:omni200', body, at(0), ZAX);
    put(k + wheel + 1, P.collar, body, at(0.16), YAX, C.black);
    for (const [dx,dz] of [[-0.35,0],[0.35,0],[0,0.35],[0,-0.35]]) {
      pin(k + wheel + 1, V(dx, s * 0.14, dz), YAX, C.blue, P.pin, body);
    }
    put(k + wheel + 2, P.pulley, body, at(0.285), YAX, C.blue);
    put(k + 23, P.washer, body, at(0.407), YAX, C.black);
    part(24, 'proc:plate2', x, 4.425, 1.5, C.dk);
    for (const dx of [-0.25,0.25]) for (const z of [1.25,1.75]) fasten(24, x+dx, 4.49, z);
  }
  for (let i = 0; i < 4; i++) for (const z of [1.25,1.75]) fasten(16, G.blueX-0.75+0.5*i, 3.575, z);
  part(17, P.p4x16, G.blueX, G.blueY, (G.blueZ[0]+G.blueZ[1])/2, C.blue, orient('+z','+y'));
  part(18, P.b2x9, 5.5, G.gearY, G.railZ, C.lt);
  for (const [x,z] of [[3.75,1.75],[4.25,1.25],[4.75,1.75]]) fasten(18, x, 3.33, z);
  for (const z of [1.25,1.75]) fasten(19, 4.25, 3.7, z, C.black, P.pin1x2);
  part(20, P.cc2x2, 4.5, 4, 1.5, C.orange, ZAX);
  part(21, P.cc2x3, -4.25, 4, 1.5, C.white, orient('-x', inn));
  part(22, P.so2, -1.25, 4, 1.75, C.black);
  for (const z of [1.25,1.75]) fasten(22, -1.25, 4.4, z, C.black);
  part(25, P.b2x20, 0, G.outerY, G.railZ, C.red);
  for (const z of [1.25,1.75]) fasten(26, -4.75, 3.575, z, C.blue, !k && z === 1.25 ? P.pin1x2 : P.pin);
  part(27, P.b2x14, -4.75, 3.7, 4.5, C.dk, orient('+z','+y'));
  part(28, P.cc1x2, -4.73, 2.8, 1.5, C.white, XAX);
  part(29, P.cc2x2, 4.5, 2.55, 1.5, C.orange, ZAX);
  for (const z of [1.25,1.75]) fasten(29, 4.25, 2.94, z, C.black);
  part(30, P.cc2x2, 1, 3.2, 2.75, C.black, orient('+x',out));
  for (const x of [0.75,1.75]) for (const z of [1.25,1.75]) fasten(30, x, 2.825, z);
  motor(31+k, 'chassis', rail(driveX, G.innerY-0.125, G.axleZ), V(0,s,0), '+z');
}
// The front frame has two thin 1×20 beams. The wider 2×12 is at the rear (p71–73).
for (const z of [0.89,2.11]) put(63, P.b1x20, 'chassis', V(4.5,0,z), orient('+y','+z'), C.dk);
for (const { s } of sides) for (const [y,z] of [[2.25,1.25],[2.75,1.25],[2.75,1.75]]) pin(64,V(-5,s*y,z),XAX);
put(65, P.b2x12, 'chassis', V(-5.125,0,G.railZ), XAX, C.dk);

// Spine and winch, steps 66–91. The red rails are outside the double spool.
for (const s of [-1,1]) put(s < 0 ? 66 : 67, P.b2x20, 'chassis', V(-0.25,s*0.625,G.railZ), YAX, C.red);
for (const x of [-4.75,4.25]) put(66,P.cc2x2,'chassis',V(x,0,G.railZ),ZAX,C.orange);
put(66,P.so1,'chassis',V(0.25,0,G.railZ),YAX,C.black);
for (const { s } of sides) {
  for (const z of [1.25,1.75]) pin(68,V(-4.5,s*0.7,z),YAX,C.black,P.pin1x2);
  put(69,P.cc2x2,'chassis',V(-4.75,s*1.05,1.5),YAX,C.black);
}
const spoolX = -0.75, wz = 1.25;
const idlerX = 1.0, motorX = 2.5;
for (const y of [0.125,-0.125]) put(y < 0 ? 70 : 71,P.p3x4,'chassis',V((idlerX+motorX)/2,y,wz+0.5),YAX,C.dk);
for (const [x,z] of [[1,2.25],[1.5,2.25],[2,2.25],[2.5,2.25],[1.5,1.75]]) pin(70,V(x,0,z));
for (const [st,body,x] of [[72,'winch:idler',idlerX],[74,'winch:drive',motorX]]) {
  for (const s of [-1,1]) {
    const step = st === 72 && s > 0 ? 73 : st;
    put(step,P.g36,body,V(x,0.375*s,wz),YAX,C.gearBlue);
    if (st===72) put(step,P.collar,body,V(x,s*0.555,wz),YAX,C.black);
  }
  put(st,st===72?P.sh3:P.sh4,body,V(x,0,wz),YAX,C.shaft);
}
put(75,P.sh3,'chassis',V(1.75,0,2.25),YAX,C.shaft);
for (const { s } of sides) {
  put(s < 0 ? 75 : 76,P.washer,'chassis',V(1.75,s*0.275,2.25),YAX,C.orange);
  put(s < 0 ? 75 : 77,P.bracket,'chassis',V(1.75,s*0.47,2.46),orient('+x','+z'),C.lt);
  put(s < 0 ? 75 : 77,P.collar,'chassis',V(1.75,s*0.65,2.25),YAX,C.black);
  pin(78,V(1.75,s*0.47,2.85),ZAX,C.white,P.pin1x2);
}
put(78,P.sh5,'chassis',V(2.48,0,1.97),YAX,C.shaft);
for (const {s} of sides) put(79,P.washer,'chassis',V(2.48,s*0.76,1.97),YAX,C.white);
for (const s of [-1,1]) {
  put(s < 0 ? 80 : 82,P.g48,'winch:spool',V(spoolX,s*0.375,wz),YAX,C.gearBlue);
  put(83,P.washer,'winch:spool',V(spoolX,s*0.515,wz),YAX,C.orange);
  put(84,P.collar,'winch:spool',V(spoolX,s*0.8,wz),YAX,C.black);
}
for (const a of [45,135,225,315]) put(80,P.so1,'winch:spool',V(spoolX+0.4*Math.cos(a*D2R),0,wz+0.4*Math.sin(a*D2R)),YAX,C.black);
put(81,P.sh5,'winch:spool',V(spoolX,0,wz),YAX,C.shaft);
for (const {s} of sides) {
  for (const x of [2,3]) for (const z of [1.25,1.75]) pin(85,V(x,s*0.75,z));
  motor(86,'chassis',V(motorX,s*0.75,wz),V(0,-s,0),'+z');
  put(87,P.so4,'chassis',V(-1.25,s*1.77,1.75),YAX,C.black);
  put(88,P.cc2x3,'chassis',V(3.65,s*1.52,1.5),YAX,C.white);
  for (const z of [1.25,1.75]) {
    put(89,P.bracket,'chassis',V(3.74,s*2.38,z),YAX,C.lt);
    pin(90,V(3.75,s*2.63,z));
    pin(91,V(4.25,s*2.63,z),YAX,C.black);
  }
}

// Rear frame, steps 92–107. Only one corner gets the three rollers (p105).
for (const {s} of sides) {
  for (const z of [1.25,1.75]) for (const y of [1.75,2.25]) pin(92,V(-5.25,s*y,z),XAX,C.white);
  const first = s < 0;
  for (const z of [1.25,1.75]) for (const x of [-4.25,-4.75]) pin(first?93:102,V(x,s*4.39,z),YAX,C.blue,P.pin1x2);
  put(first?94:102,P.cc2x2,'chassis',V(-4.75,s*4.25,1.5),XAX,C.black);
  put(first?95:103,first?'proc:elbow':'proc:plate3','chassis',V(-4.75,s*3.93,1.5),orient('+z','+y'),C.dk);
  put(first?96:104,P.so1,'chassis',V(-4.75,s*3.45,1.75),YAX,C.black);
  if (first) {
    put(97,P.sh4,'chassis',V(-4.75,s*3.63,1.25),YAX,C.shaft);
    for (const y of [3.1,3.35,3.6]) put(97,P.spacer,'chassis',V(-4.75,s*y,1.25),YAX,C.lt);
    put(97,P.collar,'chassis',V(-4.75,s*4.35,1.25),YAX,C.black);
    pin(98,V(-5.25,s*3.3,1.25),XAX,C.blue);
  } else put(101,P.bracket,'chassis',V(-4.72,s*4,1.25),ZAX,C.dk);
  put(first?99:105,first?P.b2x6:P.b2x7,'chassis',V(-5.375,s*3,1.5),XAX,C.lt);
  for (const z of [1.25,1.75]) pin(first?100:106,V(-5.26,s*2.25,z),XAX,C.white);
  put(107,P.cc2x2,'chassis',V(G.blueX+0.75,s*3.42,6),YAX,C.black);
}
put(107,P.b1x14,'chassis',V(G.blueX+0.75,0,6),XAX,C.lt);


// Steps 108–117. Step 116 duplicates the complete first rail. The white rows
// each have a length-8 track and a length-6 extension per p119–120.
for (const { s } of sides) {
  const st = n => s < 0 ? n : 116;
  const at = (d,n,y=0) => slideAt(d,n,s*(G.slideRailY+y));
  const rail = (step,id,d,n,y,colour,rot=orient(sS,'+y')) => put(st(step),id,'chassis',at(d,n,y),rot,colour);
  rail(108,P.b2x20,5,-0.25,0,C.red);
  const [r0,r1] = G.slimRails;
  for (const n of [-0.5,0.0]) {
    for (const [step,a,b] of [[108,r0,r0+4],[109,r0+4,r1]]) {
      slim(st(step),'chassis',at((a+b)/2,n,-0.2),orient(sS,'+y'),[b-a-0.02,0.3,0.16]);
      for (let d=a+0.25;d<b;d++) pin(st(step),at(d,n,-0.125));
    }
    for (const d of [8.25,8.75,9.25,9.75]) pin(st(110),at(d,n,-0.125),YAX,C.blue,P.pin1x2);
    for (const d of [9.25,9.75]) pin(st(113),at(d,n,-0.6));
    for (const d of [8.25,8.75]) pin(st(115),at(d,n,-0.6),YAX,C.white);
  }
  rail(111,'proc:plate2',8.5,-0.25,-0.25,C.dk);
  rail(111,P.cc2x2,9.5,-0.25,-0.35,C.black);
  for (const n of [-0.6,0.1]) {
    rail(112,P.b1x3,9.5,n,0.25,n>0?C.dk:C.lt);
    rail(114,P.b2x5,9.25,n,-0.625,C.lt);
  }
  rail(114,P.cc2x2,10,-0.25,0.2,C.black);
  put(117,P.cc2x3,'chassis',at(9.5,-0.65,-0.3),orient(sS,'+y'),C.white);
  for (const d of [9.25,9.75]) pin(117,at(d,-0.65,-0.2),YAX,C.black);
}
put(117,P.b2x16,'chassis',slideAt(9.3,-0.8),orientXY('+y',sS),C.lt);

// Two-deck carriage, steps 118–136. Both stacks of four trucks move with it.
// d is along the slide, n is the outward normal, y is lateral.
const car = (d,n,y) => slideAt(G.dRelaxed+d,n,y);
const TRAY_N0 = 0.32, TRAY_D0 = 0.42, CAR_PULLEY_D = 1.75;
const deckFace = orientXY('+y',sS);
const carPin = (st,d,n,y,axis=deckFace,c=C.blue,part=P.pin) => pin(st,car(d,n,y),axis,c,part,'carriage');
for (const [st,n] of [[118,-1.18],[126,0]]) {
  for (const d of [0.5,1.5]) put(st,P.b2x14,'carriage',car(d,n,0),deckFace,C.dk);
}
for (const {s} of sides) {
  put(118,'proc:plate2','carriage',car(1,-0.94,s*2),deckFace,C.black);
  for (const d of [0.75,1.25]) for (const y of [1.75,2.25]) carPin(118,d,-1.05,s*y);
  for (const d of [0.25,0.75,1.25,1.75]) {
    carPin(d < 1 ? 119 : 120,d,-1.05,s*3.15);
    carPin(122,d,-0.59,s*3.15);
    carPin(124,d,-0.12,s*3.15,deckFace,C.blue,d<1?P.pin:P.pin1x2);
    carPin(127,d,0.125,s*2.25);
  }
  for (const d of [0.5,1.5]) for (const [step,n] of [[121,-0.82],[123,-0.36]]) {
    put(step,P.truck,'carriage',car(d,n,s*3.07),orientXY(sS,sN),C.white,{ scale:[1,0.46,1] });
  }
  put(127,P.b2x4,'carriage',car(1,0.245,s*2.24),orientXY(sS,'+y'),C.lt);
}
for (const y of [-2.25,0,2.25]) {
  put(125,P.cc2x2,'carriage',car(0.2,-0.56,y),orientXY(sN,'+y'),C.black);
  const st = y===0?128:129;
  put(st,y===0?P.b2x6:P.b1x6,'carriage',car(0.25,1.35,y),orientXY(sN,'+y'),C.lt);
  for (const dy of y===0?[-0.25,0.25]:[0]) carPin(st,0.18,-0.05,y+dy,orientXY(sN,'+y'),C.white);
}
put(130,P.b1x10,'carriage',car(0.02,0.6,0),orientXY('+y',sN),C.red);
for (const y of [-2.25,-0.25,0.25,2.25]) carPin(130,0.14,0.6,y,orientXY('+y',sN),C.blue,P.pin1x2);
for (const {s} of sides) {
  for (const d of [0.25,1.75]) {
    put(131,P.b1x3,'carriage',car(d,0.62,s*3.02),orient(sN,'+y'),d>1?C.lt:C.dk);
    carPin(132,d,0.96,s*2.98,YAX,C.white);
  }
  put(132,P.slope4,'carriage',car(1,0.87,s*2.87),orientXY(sS,'+y'),C.red);
  put(133,P.ra3x5,'carriage',car(1.25,0.18,s*1.75),orientXY(V(0,s,0),scale(sS,-1)),C.red);
  for (const d of [0.25,1.75]) carPin(134,d,0.92,s*2.71,YAX,C.white);
}
put(133,P.b2x6,'carriage',car(1.44,0.16,0),orientXY(sS,'+y'),C.lt);
put(135,P.b2x4,'carriage',car(.97,-1.42,0),orientXY(sS,'+y'),C.lt);
for (const [d,y] of [[.25,-.25],[.25,.25],[.75,0]]) carPin(135,d,-1.18,y,deckFace,C.blue,P.pin1x2);
for (const y of [-.25,.25]) carPin(135,1.75,-1.3,y,deckFace,C.white);
// Bent clear sheet from the two photo checks (p144 & p147).
poly(133,'carriage',car(G.trayWall/2,TRAY_N0,0),orientXY(sS,'+y'),[G.trayWall,G.trayW,0.04]);
poly(135,'carriage',car(TRAY_D0,TRAY_N0+G.trayFloor/2,0),orientXY(sN,'+y'),[G.trayFloor,G.trayW,0.04]);

// Steps 136–145. Install the carriage, box in the bottom, pin to the base and
// fit the two return pulleys per side visible in the p158–159 photographs.
for (const {s} of sides) {
  const at = (d,n,y=0) => slideAt(d,n,s*(G.slideRailY+y));
  put(136,P.pulley,'carriage',car(CAR_PULLEY_D,-0.35,s*4.05),YAX,C.blue);
  put(136,P.sh3,'carriage',car(CAR_PULLEY_D,-0.35,s*3.75),YAX,C.shaft);
  for(const d of [.25,.75]) for(const n of [-.5,0]) {
    pin(137,at(d,n,-.125));
    pin(139,at(d,n,-.75));
  }
  pin(138,at(1.25,0,-.54),YAX,C.black);
  put(137,P.cc2x3,'chassis',at(0.35,-0.25,-0.32),orient(sS,'+y'),C.white);
  put(138,P.b2x5,'chassis',at(0.75,-0.25,-0.64),orient(sS,'+y'),C.lt);
  put(139,P.cc2x3,'chassis',at(0.35,-0.25,-0.94),orient(sS,'+y'),C.white);
  put(143,P.b2x7,'chassis',at(2.3,-0.23,0.25),orient(sS,'+y'),C.dk);
  for (const d of [1.25,1.75,2.25]) pin(144,at(d,-0.5,0.125),YAX,C.white);
  for (const d of [1.25,2.25,3.25]) pin(143,at(d,0,.125));
  put(145,P.b1x5,'chassis',V(-4.25,s*4.25,4.25),YAX,C.lt);
  for (const x of [-5.25,-3.25]) pin(145,V(x,s*4.05,4.25),YAX,C.white,P.pin1x2);
  put(145,P.pulley,'chassis',at(9.4,-0.35,0.3),YAX,C.blue);
  put(145,P.sh3,'chassis',at(9.4,-0.35,0.1),YAX,C.shaft);
}
put(140,P.b2x14,'chassis',slideAt(0.3,-1.3),deckFace,C.dk);
for (const y of [-0.25,0.25]) put(141,P.so3,'chassis',slideAt(0.3,-0.35,y),orient('+y',sN),C.black);
for (const y of [-.25,.25]) for(const n of [-1.18,.48]) pin(141,slideAt(.3,n,y),orient('+y',sN),C.black);
put(142,P.b2x14,'chassis',slideAt(0.3,0.6),deckFace,C.dk);
put(145,P.collar,'carriage',car(0,-0.75,0),orient('+y',sS),C.black);

// Front extensions, steps 146–150. Side columns aren't installed until 212.
for (const {s} of sides) {
  put(146,P.b2x6,'chassis',V(5.75,s*G.outerY,1.5),YAX,C.dk);
  for (const [x,z] of [[4.75,1.25],[4.75,1.75],[4.25,1.5]]) pin(146,V(x,s*4.45,z),YAX,C.white);
  put(146,P.cc2x3,'chassis',V(6.75,s*3.74,1.5),XAX,C.white);
  for (const x of [5.75,6.25]) for (const z of [1.25,1.75]) pin(147,V(x,s*3.08,z));
  put(148,P.b2x12,'chassis',V(7.75,s*G.innerY,G.railZ),YAX,C.lt);
  for (const z of [1.25,1.75]) pin(149,V(7.25,s*3.08,z),YAX,C.white);
  put(150,'proc:plate3','chassis',V(6.75,s*2.7,1),YAX,C.dk);
  for (const dx of [-.5,.5]) pin(150,V(6.75+dx,s*2.83,1.25),YAX,dx>0?C.blue:C.white);
}


// Ramp, steps 151–169. The two 1×16 stiffeners sit on the 1×20s. Three
// 1×12 beams span the underside, as shown in the unnumbered photo on p184.
const rN = cN;
const rampAt = (t, n = 0, y = 0) => add(rampLip, scale(cA,t), scale(rN,n), V(0,y,0));
const rPanel = orientXY('+y', cA), rPin = orient('+y', cN);
for (const s of [-1,1]) {
  put(151,P.slope4,'chassis',rampAt(.44,.08,s),orientXY('+y',cN),C.orange);
  for (const y of [.25,.75,1.25]) pin(151,rampAt(.65,.17,s*y),rPin);
}
slim(151,'chassis',rampAt(.65,.25),rPanel,[4,.3,.16]);
poly(151,'chassis',rampAt(5,0),orientXY(cA,'+y'),[10,G.rampW,.04]);
for (const { s } of sides) {
  const k = s < 0 ? 0 : 5, tone = k ? C.lt : C.dk;
  const at = (t,n,y=2.6) => rampAt(t,n,s*y);
  put(152+k,'proc:elbow','chassis',at(.55,.2),orient(cA,'+y'),tone);
  for (const t of [.35,.85]) pin(152+k,at(t,.2),rPin,C.blue,P.pin1x2);
  put(153+k,P.b1x20,'chassis',at(5,.23),orientXY(cA,'+y'),C.lt);
  put(154+k,P.b1x3,'chassis',at(1.0,.48),orientXY(cA,'+y'),tone);
  put(155+k,'proc:fork','chassis',at(.27,.1),orientXY('-x','+z'),C.blue);
  for (const h of [.2,.5]) pin(155+k,at(.32,h,2.43),YAX);
  put(156+k,P.b1x16,'chassis',at(6,.48),orientXY(cA,'+y'),C.dk);
  for (const t of [2.25,9.75]) pin(156+k,at(t,.35),rPin,C.black);
  for (const t of [2.25,4.25,6.25,8.25]) pin(162,at(t,.06),rPin,C.white,P.sheetPin);
  for (const t of [1.75,5.25,8.75]) {
    pin(163,at(t,.02),rPin,C.white,t===1.75?P.pin:P.pin1x2);
  }
  for (const t of [.65,1.75]) {
    put(164,P.bracket,'chassis',at(t,-.17,1.5),orientXY(cA,'+y'),C.blue);
    pin(164,at(t,-.1,1.5),rPin);
  }
  put(164,P.so1,'chassis',at(1.2,-.27,1.5),orient('+y',cA),C.black);
  put(k?168:165,'proc:link2','chassis',at(9.55,-.68),orient(cA,'+y'),C.purple);
  pin(k?168:165,at(9.8,-.68,2.9),YAX,C.white,P.pin1x2);
  put(k?168:166,P.cc2x2,'chassis',at(9.47,-.31),orient(cA,cN),C.black);
  for (const t of [9.25,9.75]) pin(k?168:166,at(t,-.15),rPin);
  pin(k?168:167,at(9.55,.04),rPin,C.blue,P.pin1x2);
  pin(169,at(9.8,-.68,3.3),YAX,C.white);
}
for (const t of [1.75,5.25,8.75]) put(163,P.b1x12,'chassis',rampAt(t,-.145),rPanel,C.dk);

// Conveyor, steps 170–190. One centred chain between two inner rails,
// a single sprocket on each shaft and a gear reduction outside the red rail.
const convAt = (t,y=0,n=0) => add(G.lowSpr,scale(cA,t),V(0,y,0),scale(cN,n));
const anglePlate = orient(cA,'+y');
const inner = .9, outer = 3.03;
for (const {s} of sides) {
  const st = s<0?170:172;
  put(st,P.b1x20,'chassis',convAt(convLen-4.75,s*inner),anglePlate,C.dk);
  put(st,P.b1x4,'chassis',convAt(.75,s*(inner-.25)),anglePlate,C.lt);
  for (const d of [.5,1]) pin(st,convAt(d,s*(inner-.125)));
  for (const t of [1.5,4.5,9]) {
    put(176,P.so4,'chassis',convAt(t,s*(inner+outer)/2),YAX,C.black);
  }
  for (const t of [1.5,9]) pin(176,convAt(t,s*outer),YAX,C.black);
  put(177,P.b2x20,'chassis',convAt(convLen-4.75,s*outer,-.25),anglePlate,C.red);
  put(178,P.b2x7,'chassis',convAt(.93,s*(outer+.25),-.25),anglePlate,C.lt);
  for (const [t,n] of [[.5,-.5],[1,0],[1.5,-.5],[2,0],[2,-.5]]) {
    pin(178,convAt(t,s*(outer+.125),n),YAX,C.blue,t===.5?P.pin1x2:P.pin);
  }
  for (const y of [outer+.46,outer+.61]) put(179,P.spacer,'chassis',convAt(.5,s*y,-.5),YAX,C.orange);
  for (const [st,shaft] of [[173,'roller:c2'],[174,'roller:c1']]) {
    put(st,P.collar,shaft,V(0,s*.29,0),YAX,C.black);
    if(st===173) put(st,P.washer,shaft,V(0,s*.48,0),YAX,C.orange);
  }
  put(175,P.washer,'roller:c1',V(0,s*.8,0),YAX,C.orange);
  put(175,P.collar,'roller:c1',V(0,s*1.02,0),YAX,C.black);
}
for (const t of [1.5,4.5,9]) put(171,P.so3,'chassis',convAt(t),YAX,C.black);
for (const [step,body] of [[173,'roller:c2'],[174,'roller:c1']]) {
  put(step,P.sh14,body,V(0,0,0),YAX,C.shaft);
  put(step,P.spr16,body,V(0,0,0),YAX,C.gearBlue);
}
// p196 shows 96 attachment links, p197 the loop fitted to both sprockets.
// Part spacing follows the measured tangencies, with no gap at the join.
const loopLen = 2*convLen + 2*Math.PI*G.sprR, nLinks = 96;
for (let i=0; i<nLinks; i++) {
  put(180,P.tread,'chain',V(0,0,.11),orientXY('+y','+x'),C.tread,{s:r3([i*loopLen/nLinks])[0]});
}
const cmShaft = convAt(convLen-1.25,outer-.125);
const gearY = outer+.25;
for (const t of [convLen-1.75,convLen-2.25]) {
  for (const n of [0,-.5]) pin(182,convAt(t,outer-.12,n));
}
pin(182,convAt(convLen-1.25,outer-.12,-.5));
put(182,P.sh3,'conveyor:drive',convAt(convLen-1.25,gearY-.15),YAX,C.red);
motor(183,'chassis',cmShaft,'+y',scale(cA,-1));
put(184,P.g36,'conveyor:drive',convAt(convLen-1.25,gearY),YAX,C.gearBlue);
put(184,P.g24,'roller:c2',V(0,gearY,0),YAX,C.gearBlue);
for (const t of [convLen-2.5,convLen+.25]) for(const n of [0,-.5]) pin(184,convAt(t,gearY,n),YAX,C.black,P.pin1x2);
put(185,P.b2x8,'chassis',convAt(convLen-1,gearY+.25,-.25),anglePlate,C.lt);
pin(185,convAt(convLen-1.75,gearY+.125,-.5));
put(186,P.so1,'chassis',convAt(convLen-1.25,-outer-.37),YAX,C.black);
// Keys in each paddle's local frame: x = tangent, y = lateral, z = outward.
// The 1.23-inch flap and 0.24-inch bar overlap at the flap's two push-in pins.
const paddleS = [], flapY = [-2,-1,1,2], flapCentre = G.paddleReach-G.sprR-1.23/2;
for (let k=0;k<6;k++) {
  const sk = r3([(k+.5)*(loopLen/6)])[0];
  paddleS.push(sk);
  const b = 'paddle:'+k, st = k ? 189 : 187;
  put(st,P.b1x10,b,V(0,0,.55),orientXY('+y','+x'),C.lt,{s:sk});
  for (const y of flapY) put(st,P.flap,b,V(0,y,flapCentre),orientXY('+y','+z'),C.flap,{s:sk});
  put(st,P.so2,b,V(0,0,1.14),ZAX,C.black,{s:sk});
  for(const y of [-.25,.25]) put(k?189:188,P.pin,b,V(0,y,.35),ZAX,C.blue,{s:sk});
}
for(const {s} of sides) {
  put(190,P.collar,'roller:c2',V(0,s*3.64,0),YAX,C.black);
  // Rubber loop shown on p207, between the outriggers and the lower pickup.
  put(190,P.pulley,'chassis',convAt(.5,s*3.72,-.5),YAX,C.blue);
  pin(190,V(7.25,s*3.72,1.25),YAX,C.black,P.pin1x2);
}

// Rear tie bars, upper deck and latch (steps 191–206).
const bridgeX = -6, bridgeZ = 6.53;
for (const {s} of sides) {
  const at = (x,y,z) => V(x,s*y,z);
  const rear = at(-6,4,10.25), front = at(1.25,4,7.25);
  put(191,P.b1x18,'chassis',scale(add(rear,front),.5),orient(sub(front,rear),'+y'),C.red);
  for (const v of [rear,front]) pin(191,v,YAX,C.black,P.pin1x2);
  put(192,P.b2x18,'chassis',at(-3.25,3.95,6),YAX,C.lt);
  for (const [x,z] of [[-5,6.25],[-5,5.75],[-4.5,6.25],[.5,5.75],[1,6.25]]) pin(192,at(x,3.82,z),YAX,C.white);
  put(193,'proc:link2','chassis',at(-1,3.7,6),orient('+z','+y'),C.purple);
  for (const z of [5.75,6.25]) pin(193,at(-1,3.82,z));
  put(194,P.so8,'chassis',at(-1,1.84,6.25),YAX,C.black,{scale:[1,1,.82]});
  pin(195,at(-1,3.61,6.25),YAX,C.black);
  put(196,P.slope2,'chassis',at(-1,3.43,6.62),YAX,C.blue);
  for(const x of [-1.25,-.75]) pin(196,at(x,3.46,6.32),ZAX);
  put(197,P.cc2x2,'chassis',at(bridgeX,3.4,5.98),XAX,C.black);
  for(const x of [-.25,.25]) for(const y of [2.75,3.25]) pin(197,at(bridgeX+x,y,6.4),ZAX);
  put(198,'proc:link2','chassis',at(bridgeX,2.25,6.27),ZAX,C.purple);
  for (const x of [-.25,.25]) pin(198,at(bridgeX+x,2.25,6.4),ZAX);
  put(200,P.cc2x3,'chassis',at(-7.1,3.3,6.1),XAX,C.white);
  put(201,P.spacer,'chassis',at(-7.1,3.25,6.69),ZAX,C.orange);
  pin(201,at(-7.1,3.25,6.6),ZAX);
}
pin(194,V(-1,0,6.25));
put(199,P.b2x14,'chassis',V(bridgeX,0,bridgeZ),orient('+y','+z'),C.dk);
put(201,P.spacer,'chassis',V(-6.25,-2.25,6.74),ZAX,C.orange);
pin(201,V(-6.25,-2.25,6.64),ZAX);
for (const x of [-7.5,-5.5]) for(const z of [5.75,6.25]) pin(202,V(x,-4.2,z),YAX,C.black,P.pin1x2);
put(203,P.b2x6,'chassis',V(-6.5,-4.45,6),YAX,C.dk);
slim(204,'chassis',V(-7,-4.2,5.5),orient('+z','+y'),[3.5,.3,.16]);
put(204,P.sh3,'chassis',V(-7,-4.15,5.75),YAX,C.shaft);
put(205,P.collar,'chassis',V(-7,-3.65,5.75),YAX,C.black);
const latchA = V(-7,-4.44,4), latchB = V(-1.5,-4.44,5.75);
for (const p of [latchA,latchB,V(-1.5,-4.44,6.25)]) {
  put(206,P.bandAnchor,'chassis',p,YAX,C.black);
  pin(206,add(p,V(0,.17,0)),YAX,p===latchA?C.lt:C.blue,P.pin1x2);
}
pin(206,V(-7,-4.25,4.5),YAX,C.lt);

// Rear-facing electronics, steps 207–211.
const brain = V(-5.65,0,4.5), led = V(-5.63,-3,3.34);
for (const {s} of sides) {
  put(207,P.cc2x3,'chassis',V(-5.28,s*3.35,2.48),YAX,C.white);
  put(207,P.b1x6,'chassis',V(-5.25,s*3,2.51),ZAX,C.dk);
  for (const x of [-4.75,-5.25,-5.75,-6.25]) pin(207,V(x,s*3,2.62),ZAX,x===-4.75?C.white:C.blue);
  pin(208,V(-5.75,s*1.75,2.99),ZAX);
  put(210,P.so1,'chassis',V(-5.75,s*1.75,6.17),ZAX,C.black);
  pin(210,V(-5.75,s*1.75,6.39),ZAX,C.black);
}
put(207,P.b1x14,'chassis',V(-5.75,0,2.76),orient('+y','+z'),C.red);
put(209,'proc:brain2','chassis',brain,orientXY('-y','+z'));
put(211,P.touchLed,'chassis',led,orientXY('+x','+z'));
for(const y of [-2.75,-3.25]) pin(211,V(-5.75,y,2.92),ZAX);

// Lift columns. Each uses two overlapping beams and a separate foot.
const towerX = G.towerX+.25, vertical = orient('+z','+y');
for (const {s} of sides) {
  const k = s<0?0:4;
  const at = (x,y,z) => V(x,s*y,z);
  put(212+k,P.b2x10,'chassis',at(towerX,3.25,3.5),vertical,C.lt);
  put(212+k,P.b2x18,'chassis',at(towerX,3.5,7.5),vertical,C.lt);
  for (const x of [G.towerX,G.towerX+.5]) {
    for (const z of [3.25,5.75]) pin(212+k,at(x,3.375,z));
    for (const z of [2.25,3.75]) pin(213+k,at(x,3.13,z));
    pin(214+k,at(x,3.1,1.75),YAX,C.white);
  }
  put(213+k,P.b2x4,'chassis',at(towerX,3,3),vertical,C.dk);
  // Bridge the gap from blue plate to main tower at the estimated chassis spacing.
  put(215+k,P.b1x16,'chassis',at(5.15,3.95,8.25),YAX,C.lt,{scale:[1.28,1,1]});
  for (const x of [.25,.75,1.25]) pin(215+k,at(x,3.82,8.25));
  for (const x of [G.towerX,G.towerX+.5]) pin(215+k,at(x,3.72,8.25),YAX,C.black,P.pin1x2);
}

// Crankshaft, links and hanger. The 1×8 pivots on hole 1 and ends on
// hole 7. The blue 1×20 continues one hole past the upper pivot on D.
put(220,P.sh18,'arm:crank',S,YAX,C.shaft);
for (const {s} of sides) {
  const offset = (p,y,d=0,z=0) => add(p,V(0,s*y,z),scale(A0.u,d));
  const joint = (st,p,body,y) => pin(st,offset(p,y),YAX,C.white,P.pin1x2,body);
  const link = orient(A0.u,'+y');
  put(220,P.b1x8,'arm:crank',offset(S,3.75,1.25),link,C.lt);
  put(221,P.g60,'arm:crank',offset(S,4),YAX,C.gearBlue);
  for (const d of [-.5,.5]) pin(221,offset(S,3.87,d),YAX,C.white,P.pin,'arm:crank');
  put(222,P.collar,'arm:crank',offset(S,4.39),YAX,C.black);
  put(223,P.b1x13,'arm:red1',offset(T,3.25,3),link,C.red);
  joint(223,T,'chassis',3.37);
  put(224,P.dcc2x2,'chassis',offset(S,3.88,0,2),XAX,C.white);
  put(224,P.cc2x2,'chassis',offset(S,3.88,0,-2),XAX,C.black);
  put(225,P.b2x10,'chassis',offset(S,4.25,0,.25),vertical,C.red);
  put(226,P.b1x11,'arm:d',offset(A0.D0,3,0,2.5),vertical,C.dk);
  joint(226,A0.D0,'arm:d',3.38);
  joint(226,A0.D4,'arm:d',3.13);
  put(227,P.b1x20,'arm:blue',offset(A0.D10,2.75,4.25),link,C.blue);
  joint(227,A0.D10,'arm:d',2.87);
  put(228,P.b1x12,'arm:l',offset(A0.L0,3,0,2.75),vertical,C.lt);
  joint(228,A0.L0,'arm:l',3.13);
  joint(228,A0.L6,'arm:l',2.87);
  put(229,P.b1x13,'arm:red2',offset(A0.L11,3.25,3),link,C.red);
  joint(229,A0.L11,'arm:l',3.13);
  const st = s<0?230:232;
  put(st,P.b1x4,'arm:e',offset(A0.Etop,3,0,-.75),vertical,C.lt);
  put(st,P.ra3x5,'arm:e',add(A0.foot,V(-.5,s*3,1)),orientXY('+x','-z'),C.red);
  slim(st,'arm:e',offset(A0.Etop,3.22,0,-2),vertical,[3.5,.3,.16]);
  for(const z of [-.5,-1,-1.5,-2,-3]) pin(st,offset(A0.Etop,3.1,0,z),YAX,C.blue,P.pin,'arm:e');
  joint(s<0?231:232,A0.Etop,'arm:e',3.13);
  joint(s<0?231:232,A0.Eblue,'arm:e',2.87);
}

// Cradle, steps 233–239 and two photo checks, p257–258.
const cradleFront = A0.foot[0], fz = A0.floorZ;
const tray = (x,y,z) => V(cradleFront+x,y,fz+z);
for (const {s} of sides) {
  const at = (x,y,z) => tray(x,s*y,z);
  const fix = (step,x,y,z,col=C.blue,id=P.pin) => pin(step,at(x,y,z),ZAX,col,id,'cradle');
  put(233,P.cc2x2,'cradle',at(-.5,2.52,-.66),YAX,C.black);
  for (const dx of [-.25,-.75]) fix(233,dx,2.5,-.28,C.white);
  put(234,P.ra3x3,'cradle',at(-.75,2,-.26),orientXY('-x',V(0,-s,0)),C.blue);
  slim(235,'cradle',at(-1.5,1.5,-.5),orient('+y','+z'),[3,.3,.16]);
  for (const y of [.25,1.25]) fix(235,-1.5,y,-.38);
  fix(236,-1.5,2.5,-.25,C.white,P.pin1x2);
  put(237,P.b1x4,'cradle',at(-.95,2.5,-.13),ZAX,C.dk);
  put(238,P.b1x5,'cradle',at(-2.5,2,-.15),ZAX,C.lt);
  fix(238,-1.5,2,-.19);
  put(239,P.cc2x2,'cradle',at(-3.35,2,.08),YAX,C.black);
  poly(239,'cradle',at(-2,2.8,.25),YAX,[4,.5,.04]);
}
put(235,P.b1x6,'cradle',tray(-1.5,0,-.27),orient('+y','+z'),C.dk);
poly(239,'cradle',tray(-2,0,0),ZAX,[4,5.6,.04]);
poly(239,'cradle',tray(-4,0,.45),XAX,[5.6,.9,.04]);
put(239,'proc:link2','cradle',tray(-4,0,.95),XAX,C.yellow);

// The crossbars in steps 241 and 242 travel with the lift.
for(const [st,body,p,id,col,y] of [
  [240,'chassis',add(S,V(0,0,1)),P.b1x13,C.red,3.12],
  [241,'arm:red1',add(T,scale(A0.u,2)),P.b1x12,C.lt,2.95],
  [242,'arm:l',add(A0.L11,V(0,0,-.5)),P.b1x13,C.red,2.76],
]) {
  put(st,id,body,p,st===241?orientXY('+y',A0.u):XAX,col);
  for (const {s} of sides) put(st,P.cc1x2,body,add(p,V(0,s*y,0)),YAX,C.white);
}
const g12 = add(S,V(0,0,-1.5));
for (const [id,y,col] of [[P.g12,4,C.gearBlue],[P.sh3,3.8,C.blue],[P.spacer,3.75,C.black],[P.collar,4.38,C.black]]) {
  put(243,id,'arm:pinion',add(g12,V(0,y,0)),YAX,col);
}
put(244,'proc:plate2','chassis',add(g12,V(.25,4.5,.25)),YAX,C.dk);
for (const d of [0,.5]) pin(244,add(g12,V(d,4.38,.5-d)));
for (const [x,z] of [[.5,0],[.5,-.5],[0,-.5],[0,-1],[.5,-1]]) pin(245,add(g12,V(x,3.38,z)));
motor(246,'chassis',add(g12,V(0,3.375,0)),'+y','-z');
for (const {s} of sides) {
  put(247,P.sh4,'chassis',add(S,V(0,s*3.75,1.5)),YAX,C.shaft);
  put(247,P.collar,'chassis',add(S,V(0,s*4.45,1.5)),YAX,C.black);
  for (const dy of [0,.25]) {
    put(248,'proc:elbow','chassis',add(G.upSpr,V(0,s*(3.5+dy),-.73)),vertical,dy?C.lt:C.dk);
    pin(248,add(G.upSpr,V(0,s*(3.36+dy),-1.25)),YAX,C.lt);
  }
}

// Guard, steps 249–258. The two orange beams and the white end brackets
// fit between the grey lower beam and red upper beam.
const guardX = 10.25;
const guard = (x,y,z) => V(guardX+x,y,z);
put(250,P.b1x12,'chassis',guard(0,0,.85),orient('+y','+z'),C.lt);
put(255,P.b1x16,'chassis',guard(0,0,1.35),orient('+y','+z'),C.red);
for (const {s} of sides) {
  const at = (x,y,z) => guard(x,y*s,z), tone = s<0?C.lt:C.dk;
  pin(249,at(0,2.83,1.25),YAX,C.black);
  for(const y of [.25,.75,1.25,2.25,2.75]) pin(250,at(0,y,1.1),ZAX,C.blue,P.pin1x2);
  put(251,P.ang30,'chassis',at(.25,1.17,1.1),orientXY(V(0,-s,0),'+x'),C.orange);
  put(252,'proc:elbow','chassis',at(-.25,2.5,1.1),orientXY(V(0,s,0),'-x'),tone);
  put(253,P.b1x4,'chassis',at(-.25,3,1.1),YAX,C.lt);
  pin(253,at(-.5,2.87,1.1),YAX);
  put(254,P.cc1x2,'chassis',at(0,3.37,1.1),ZAX,C.white);
  put(256,'proc:elbow','chassis',at(0,3.75,1.38),YAX,tone);
  for(const dx of [-.25,.25]) pin(256,at(dx,3.55,1.35));
  put(257,P.sh3,'chassis',at(0,3.4,1.25),YAX,C.shaft);
  put(257,P.spacer,'chassis',at(0,3.1,1.25),YAX,C.white);
  put(257,P.collar,'chassis',at(0,3.95,1.25),YAX,C.black);
  put(258,P.tee3x4,'chassis',at(-.35,3.82,2),orientXY('+x','-z'),C.blue);
  for(const [dx,z] of [[-.85,1.25],[-.35,1.25],[.15,1.25],[-.35,1.75]]) pin(258,at(dx,3.72,z),YAX,C.white);
}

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
  // Hold-down loop to the front extension (photo p207).
  bands.push({ name: `ramp${s > 0 ? 'L' : 'R'}`, kind: 'ramp', a: { body: 'chassis', pos: r3(convAt(.5,s*3.72,-.5)) }, b: { body: 'chassis', pos: r3(V(7.25,s*3.72,1.25)) }, r: 0.07, colour: C.orange });
}
for (const {s,side} of sides) {
  bands.push({ name: 'brace' + side, kind: 'brace', a: { body: 'chassis', pos: V(2.48,s*.34,1.97) }, b: { body: 'chassis', pos: V(G.blueX+.75,s*.04,6.22) }, r: .027, colour: C.orange });
  bands.push({ name: 'brake' + side, kind: 'brake', a: { body: 'chassis', pos: V(1.75,s*.47,2.85) }, b: { body: 'chassis', pos: V(2.48,s*.47,1.97) }, r: .03, colour: C.orange });
}
bands.push({ name: 'latch', kind: 'latch', a: { body: 'chassis', pos: latchA }, b: { body: 'chassis', pos: latchB }, r: .063, colour: C.orange });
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
  envelope: { x: [-8, 11], y: [-5, 5], z: [0, 15.0], liftedTopZ: r3([raised.Etop[2] + 0.25])[0], note: 'stowed start pose; front = front guard / tower plates, rear = upper frame and latch (est.)' },
  wheels, wheelRadius: G.wheelR, wheelWidth: G.wheelW, wheelbase: 2 * G.wheelX, track: 2 * G.wheelY,
  driveGears,
  driveRails: { x: [-5, 5], innerY: G.innerY, gearPlaneY: G.gearY, redY: G.redY, outerY: G.outerY, z: [1.0, 2.0], gearTrain: 'rear 24T - 36T - 24T - 48T (motor) - front 24T on each side. Wheels turn at twice motor speed.' },
  arm: {
    cad: { crank: CAD_CRANK, blue: G.red1Len + G.red2Len - CAD_CRANK },
    crankShaft: r3(S), crankShaftY: [-4.5, 4.5], towerPivot: r3(T), towerX: G.towerX, towerY: G.towerY,
    drive: '12T on the arm motor -> 60T on the crank shaft: 5:1',
    links: {
      crank: { from: 'crankShaft', length: G.crank, part: 'light 1x8 (effective inertia length)' },
      red1: { from: 'towerPivot', toD: G.red1D, toL: G.red1Len, part: 'red 1x13 (holes 0, 6, 12)' },
      couplerD: { crankToRed1: G.dSpan, crankToBlue: G.dTop, part: 'dark 1x11 (holes 0, 4, 10)' },
      blue: { DtoL: G.red1Len - G.red1D, DtoE: G.red1Len - G.red1D + G.red2Len, part: 'blue 1x20 (holes 1, 7, 19)' },
      couplerL: { red1ToBlue: G.lBlue, red1ToRed2: G.lTop, part: 'light 1x12 (holes 0, 6, 11)' },
      red2: { length: G.red2Len, part: 'red 1x13 (holes 0 and 12)' },
      couplerE: { red2ToBlue: G.eSpan, red2ToFoot: G.eFoot, part: 'light 1x4 + red 3x5 L-beam (foot points back)' },
    },
    kinematics: 'three parallelograms (tower-crank-red1-D, D-red1-blue-L, L-blue-red2-E): every link turns by the arm angle about +Y, couplers D/L/E stay vertical, so the cradle stays level. Link direction u(th) = (-cos th, 0, sin th), th = stowedLinkDeg + arm. Pivots: D0 = crankShaft + 3u; L0 = towerPivot + 6u; Etop = L0 + 5.5z + 6u; cradlePivot = Etop - 4z; cradle floor = cradlePivot + 0.75z (on the blue L-beams).',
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
    direction: r3(cA), normalUp: r3(cN), strandsY: [0], treadPitch: G.treadPitch, linksPerStrand: nLinks, loopLength: r3([loopLen])[0],
    loopNote: "stadium around both sprocket pitch circles; s = 0 at the lower sprocket's ramp-side tangent point, increasing up the ramp side. 'roller:c1' > 0 = intake: chain advances s by roller:c1 x pitch radius.",
    paddles: { count: 6, s: paddleS, width: 5.0, barZ: 0.55, flapReach: G.paddleReach, flapWidth: 0.74, flapY, note: 'flap tips are flapReach from the sprocket centres; bar 1x10 light grey, 4 long intake flaps each' },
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
    tray: { width: G.trayW, floorDepth: G.trayFloor, wallHeight: G.trayWall, fingerLength: G.fingerLen, wallOffset: TRAY_N0, floorOffset: TRAY_D0, floorCentreRelaxed: trayFloor(G.dRelaxed), floorCentreWound: trayFloor(G.dWound), note: 'L-tray (p144/p147): one sheet folded at the red 1x10 bar; wall on the carriage deck (in the slide plane, 6 holes), floor on the fingers (along the slide normal, 20 deg above horizontal, 4 holes; the 3 fingers stick out to fingerLength); launch direction = slide axis (up and back)' },
    decks: '2 decks x 2 dark 2x14 plates, 8 linear-slide trucks',
  },
  bands: {
    slide: { count: 4, frameAnchors: r3(slideAt(9.4, -0.35, G.slideRailY + 0.3)), carriageAnchorsRelaxed: r3(car(CAR_PULLEY_D, -0.35, 4.05)), note: 'mirror in Y; band length relaxed vs wound differs by carriageTravel' },
    armAssist: { count: 4, from: 'red 1x13 (red2) 1.0-1.5 in from coupler L', to: 'blue 1x20 1.0-1.5 in from coupler E', stowedA: r3(add(A0.L11, scale(A0.u, 1.0))), stowedB: r3(add(A0.Eblue, scale(A0.u, -1.0))) },
    ramp: { count: 2, top: r3(convAt(.5,3.72,-.5)), bottom: r3(V(7.25,3.72,1.25)), note: 'thick band, mirror in Y (est.)' },
    winchString: { spool: r3(V(spoolX, 0, wz)), spoolRadius: 0.45, carriageTie: r3(car(0.0, -0.75, 0)) },
  },
  motors: {
    driveRight: r3(V(driveX, -G.innerY, G.axleZ)), driveLeft: r3(V(driveX, G.innerY, G.axleZ)),
    winchA: r3(V(motorX, 0.75, wz)), winchB: r3(V(motorX, -0.75, wz)),
    winchDriveAxis: r3(V(motorX, 0, wz)), winchIdlerAxis: r3(V(idlerX, 0, wz)),
    winchGears: 'two motors on one shaft, paired 36T drives and idlers, double 48T spool (spool:motor 3:4)',
    conveyor: r3(cmShaft), arm: r3(g12),
  },
  brain: r3(brain), touchLed: r3(led),
};

// ---------------------------------------------------------------------------------------------------------------------
const fmt = (o) => JSON.stringify(o, null, 2).replace(/"(\w+)":/g, '$1:');
parts.sort((a,b) => a.step - b.step);
const body = parts.map((p) => `  ${JSON.stringify(p)},`).join('\n').replace(/"(\w+)":/g, '$1: ');
const bandsTs = bands.map((b) => `  ${JSON.stringify(b)},`).join('\n').replace(/"(\w+)":/g, '$1: ');
const ts = `// GENERATED by scripts/robohive-model/genrobohive.mjs from the RoboHive step-by-step CAD instructions
// (src/robots/robohiveGuide.ts, docs/robohive-build-sheet.md). Do not edit by hand: edit the generator and rerun build.sh.
// Each entry is one VEX IQ part: VEX part number (or a procedural 'proc:*' stand-in), the body it rides on, its centre
// (inches) and orientation (degrees, X applied first, then Y, then Z; native axes: beams/plates long X, holes Z; gears,
// sprockets, pulleys axle Z; shafts/standoffs long Z). Parts are authored in chassis coordinates in the stowed pose,
// except wheel bodies (at the wheel centre) and 'chain' / 'paddle:<k>' parts (chain-loop frame at loop position \`s\`).
export type RobohiveBody =
  | 'chassis' | \`wheel:\${string}\` | 'roller:c1' | 'roller:c2' | 'arm:crank' | 'arm:red1' | 'arm:d' | 'arm:blue' | 'arm:l'
  | 'arm:pinion' | 'conveyor:drive' | \`drive:\${string}\`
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
  scale?: [number, number, number];
}
export interface RobohiveBand {
  name: string;
  kind: 'slide' | 'arm' | 'ramp' | 'latch' | 'brace' | 'brake' | 'string';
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
