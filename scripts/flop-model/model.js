// =====================================================================================================================
// Key geometry (inches), read off the instruction views (see FLOP_MEASURED in the output for the report numbers).
// =====================================================================================================================
const G = {
  rearAxleX: -5.0, frontAxleX: 2.0, axleZ: 1.25, wheelR: 1.25, wheelY: 4.25,
  innerRailY: 3.25, outerRailY: 5.0,
  pivot: V(-6.4, 0, 4.0), armSlope: 6.0,
};
const railCx = G.rearAxleX + (4.75 - 1.5); // rear axle runs in column 3 of the 2x20 inner rail
const railCz = G.axleZ + 0.25;              // axles run in the lower row of the rail
const railRear = railCx - 5, railFront = railCx + 5;
const col = (c) => railRear + 0.25 + 0.5 * c; // x of column c of a drive rail

/** chain loop: walk the convex hull of the sprocket pitch circles at a fixed pitch */
function chainLoop(circles, pitch) {
  const pts = [];
  for (const [x, z, r] of circles) for (let k = 0; k < 72; k++) { const a = (k / 72) * 2 * Math.PI; pts.push([x + r * Math.cos(a), z + r * Math.sin(a)]); }
  pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const crs = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower = [], upper = [];
  for (const p of pts) { while (lower.length >= 2 && crs(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop(); lower.push(p); }
  for (const p of [...pts].reverse()) { while (upper.length >= 2 && crs(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop(); upper.push(p); }
  const hull = lower.slice(0, -1).concat(upper.slice(0, -1));
  hull.push(hull[0]);
  const seg = []; let total = 0;
  for (let i = 0; i + 1 < hull.length; i++) { const l = Math.hypot(hull[i + 1][0] - hull[i][0], hull[i + 1][1] - hull[i][1]); seg.push(l); total += l; }
  const n = Math.round(total / pitch), out = [];
  for (let k = 0; k < n; k++) {
    let d = (k * total) / n, i = 0;
    while (d > seg[i]) { d -= seg[i]; i++; }
    const a = hull[i], b = hull[i + 1], t = d / seg[i];
    out.push({ x: a[0] + (b[0] - a[0]) * t, z: a[1] + (b[1] - a[1]) * t, ang: Math.atan2(b[1] - a[1], b[0] - a[0]) });
  }
  return { links: out, length: total };
}

// =====================================================================================================================
// DRIVE MODULES: steps 91-107 (right, y<0) and 118-135 (left, y>0)
// =====================================================================================================================
let chainLen = 0;
for (const s of [-1, 1]) {
  const st = s < 0 ? 91 : 118;
  const out = s > 0 ? '+y' : '-y', inn = s > 0 ? '-y' : '+y';
  const yIn = s * G.innerRailY, yOut = s * G.outerRailY;
  put(st, P.beam2x20, 'chassis', V(railCx, yIn, railCz), orient('+x', '+y'), C.beam); // inner rail
  // drive motor on the inboard face, output (16T sprocket) in column 6; body hangs above the axle line
  const motorX = col(6);
  put(st, 'proc:motor2', 'chassis', V(motorX + 0.37, s * (G.innerRailY - 0.125 - 0.5), G.axleZ + 0.5), orient('+x', inn));
  put(st, P.shaft4, 'chassis', V(motorX, s * (G.innerRailY + 0.1), G.axleZ), orient('+x', '+y'), C.shaft);
  // sprockets on the outboard face of the inner rail
  const ySpr = s * (G.innerRailY + 0.125 + 0.15);
  put(st + 5, P.spr8, 'chassis', V(G.rearAxleX, ySpr, G.axleZ), orient('+x', out), C.orange);
  put(st + 4, P.spr16, 'chassis', V(motorX, ySpr, G.axleZ), orient('+x', out), C.orange);
  put(st + 6, P.spr8, 'chassis', V(G.frontAxleX, ySpr, G.axleZ), orient('+x', out), C.orange);
  put(st + 4, P.collar, 'chassis', V(motorX, s * (G.innerRailY + 0.5), G.axleZ), orient('+x', '+y'), C.black);
  // 3x3 plate (dark) on the inboard face at the front end; white double-offset corner connector at the back end;
  // white double 2x2 corner connector half way along (holds the base); 2x pitch standoff below it
  put(st + 6, P.plate3x3, 'chassis', V(col(18), s * (G.innerRailY - 0.25), railCz - 0.25), orient('+x', '+y'), C.charcoal);
  put(st + 1, P.dconnOff, 'chassis', V(railRear - 0.25, s * (G.innerRailY - 0.25), railCz), orient('-x', inn), C.white);
  put(st + 3, P.dconn2x2, 'chassis', V(col(12), s * (G.innerRailY - 0.62), railCz + 0.25), orient('+x', inn), C.white);
  put(st + 2, P.standoff2, 'chassis', V(col(9), s * (G.innerRailY - 0.6), G.axleZ), orient('+x', inn), C.black);
  // orange 3x3 30-degree angle beam skid ahead of the front wheel (outboard of the 3x3 plate)
  put(st + 7, P.angle30, 'chassis', V(G.frontAxleX + 1.45, s * (G.innerRailY - 0.5), G.axleZ - 0.15), mul(orient('+x', '+y'), rotZ(0)), C.orange);
  // axles: wheel shafts through both rails
  put(st + 10, P.shaft6, 'chassis', V(G.rearAxleX, s * (G.innerRailY + 1.0), G.axleZ), orient('+x', '+y'), C.shaft);
  put(st + 11, P.shaft6, 'chassis', V(G.frontAxleX, s * (G.innerRailY + 1.0), G.axleZ), orient('+x', '+y'), C.shaft);
  // chain around 8T (rear wheel) - 16T (motor) - 8T (front wheel)
  const ch = chainLoop([[G.rearAxleX, G.axleZ, 0.325], [motorX, G.axleZ, 0.65], [G.frontAxleX, G.axleZ, 0.325]], 0.25);
  chainLen = ch.length;
  for (const l of ch.links) put(st + 9, P.chain, 'chassis', V(l.x, ySpr, l.z), orient(V(Math.cos(l.ang), 0, Math.sin(l.ang)), '+y'), C.chain);
  // outer layer (outboard of the wheels, steps 105-107 / 132-135): 2x4 beam over the rear axle, 2x11 beam over the
  // front axle (omni axle in its column 9), 3x3 plate at the front, white 2x2 + double-offset corner connectors behind
  put(st + 15, P.beam2x4, 'chassis', V(G.rearAxleX, yOut, railCz), orient('+x', '+y'), C.beam);
  put(st + 15, P.beam2x11, 'chassis', V(G.frontAxleX - 4.5 + 2.75, yOut, railCz), orient('+x', '+y'), C.beam);
  put(st + 15, P.plate3x3, 'chassis', V(col(18), s * (G.outerRailY - 0.25), railCz - 0.25), orient('+x', '+y'), C.charcoal);
  put(st + 14, P.dconnOff, 'chassis', V(G.rearAxleX - 1.75, yOut, railCz), orient('-x', out), C.white);
  put(st + 14, P.conn2x2, 'chassis', V(G.rearAxleX - 3.0, yOut, railCz), orient('-x', out), C.white);
  // 4x pitch standoffs tying inner and outer rails together (clear of the wheels)
  for (const c of [1, 9, 18]) put(st + 15, P.standoff4, 'chassis', V(col(c), s * (G.innerRailY + G.outerRailY) / 2, railCz + 0.25), orient('+x', '+y'), C.black);
}

// =====================================================================================================================
// BASE: cross members, tower with the arm gear train, Brain on its 1x18 beam, battery, AI Vision Sensor
// =====================================================================================================================
const zTop = railCz + 0.5;
put(66, P.beam2x20, 'chassis', V(-2.5, 0, zTop + 0.125), orient('+y', '+z'), C.beam);           // full-width cross beam
put(68, P.beam2x20, 'chassis', V(railRear - 0.5, 0, railCz), orient('+y', '+x'), C.beam);       // rear cross beam (on edge)
put(108, P.beam1x16, 'chassis', V(2.25, 0, zTop + 0.125), orient('+y', '+z'), C.beam);          // front cross beam
// tower base: two 2x12 beams running fore-aft under the tower (step 45-46, 61)
for (const y of [0.875, -0.875]) put(61, P.beam2x12, 'chassis', V(-4.75, y, G.axleZ), orient('+x', '+y'), C.beam);
// tower: two 2x9 beams standing up either side of the arm spine; pivot in the top hole of the rear column
const tz = G.pivot[2] - 1.0, tx = G.pivot[0] + 0.25; // pivot in the 7th of 9 rows
for (const y of [0.625, -0.625]) put(y > 0 ? 48 : 54, P.beam2x9, 'chassis', V(tx, y, tz), orient('+z', '+y'), C.beam);
// arm motor on the left of the tower driving 24T -> 48T (compound with 2x 12T) -> arm 60T pair: 10:1
const midZ = G.pivot[2] - 1.5, lowZ = G.pivot[2] - 3.0;
put(47, 'proc:motor2', 'chassis', V(G.pivot[0] - 0.37, -1.35, lowZ + 0.5), orient('-x', '+y'));
put(58, P.gear24, 'chassis', V(G.pivot[0], 0.95, lowZ), orient('+x', '+y'), C.gearBlue);
put(59, P.gear48, 'chassis', V(G.pivot[0], 0.95, midZ), orient('+x', '+y'), C.gearBlue);
for (const y of [0.125, -0.125]) put(51, P.gear12, 'chassis', V(G.pivot[0], y, midZ), orient('+x', '+y'), C.gearBlue);
put(52, P.shaft4, 'chassis', V(G.pivot[0], 0, midZ), orient('+x', '+y'), C.shaft);
put(52, P.shaft4, 'chassis', V(G.pivot[0], 0, lowZ), orient('+x', '+y'), C.shaft);
put(53, P.shaft4, 'chassis', V(G.pivot[0], 0, G.pivot[2]), orient('+x', '+y'), C.shaft);
// diagonal 1x18 beams from the tower down to the front cross beam; the Brain rides on them, screen up
const dA = V(G.pivot[0] + 0.5, 0, G.pivot[2] - 0.5), dB = add(dA, scale(V(Math.cos(17 * D2R), 0, -Math.sin(17 * D2R)), 8.5));
const dv = [dB[0] - dA[0], 0, dB[2] - dA[2]], dl = Math.hypot(dv[0], dv[2]), du = [dv[0] / dl, 0, dv[2] / dl];
const brainTilt = Math.atan2(-du[2], du[0]) / D2R;
for (const y of [1.25, -1.25]) put(71, P.beam1x18, 'chassis', add(scale(add(dA, dB), 0.5), V(0, y, 0)), orient(du, '+y'), C.beam);
const nrm = V(-du[2], 0, du[0]); // up-normal of the diagonal
put(76, 'proc:brain2', 'chassis', add(add(scale(add(dA, dB), 0.5), scale(du, 1.0)), scale(nrm, 0.72)), orient(du, nrm));
put(152, 'proc:battery2', 'chassis', add(add(scale(add(dA, dB), 0.5), scale(du, 1.0)), scale(nrm, -0.15)), orient(du, nrm));
// AI Vision Sensor on white mounts at the back, above the tower, looking forward
put(88, 'proc:aivision', 'chassis', V(G.pivot[0] - 1.2, 0, G.pivot[2] + 0.6), orient('+y', '-x'));
put(88, P.dconn2x2, 'chassis', V(G.pivot[0] - 1.0, 0.5, G.pivot[2] - 0.3), orient('+x', '+z'), C.white);
put(88, P.dconn2x2, 'chassis', V(G.pivot[0] - 1.0, -0.5, G.pivot[2] - 0.3), orient('+x', '+z'), C.white);
// rear bars (steps 82-87): 1x8 beams running back from the tower top with long black standoffs and white connectors
for (const y of [1.25, -1.25]) {
  put(85, P.beam1x8, 'chassis', V(G.pivot[0] + 0.4, y, G.pivot[2] - 0.75), orient('+x', '+y'), C.beam);
  put(83, P.conn2x3, 'chassis', V(G.pivot[0] - 1.2, y, G.pivot[2] - 1.75), orient('+x', '+y'), C.white);
}
put(82, P.standoff8, 'chassis', V(G.pivot[0] - 1.2, 0, G.pivot[2] - 0.75), orient('+x', '+y'), C.black);
put(82, P.standoff8, 'chassis', V(G.pivot[0] - 1.2, 0, G.pivot[2] - 2.25), orient('+x', '+y'), C.black);

// =====================================================================================================================
// ARM (steps 1-44, attached 53, stowed 80-81). Authored in spine coordinates (u along the spine toward the intake,
// v = Y, w perpendicular "up"), origin at the pivot; RA tilts it to the stowed slope.
// =====================================================================================================================
const RA = rotY(G.armSlope);
const armPut = (step, part, p, Rloc, colour) => put(step, part, 'arm', mulv(RA, p), mul(RA, Rloc), colour);
const U = '+x', W = '+z';
// spine: two 2x20 beams 0.75 apart (1x pitch standoffs), pivot in the end hole of the lower row, 60T pair between them
for (const v of [0.375, -0.375]) armPut(v > 0 ? 1 : 4, P.beam2x20, V(4.75, v, 0.25), orient(U, '+y'), C.beam);
for (const v of [0.125, -0.125]) armPut(v > 0 ? 1 : 3, P.gear60, V(0, v, 0), orient(U, '+y'), C.gearBlue);
for (const c of [4, 9, 14]) armPut(4, P.standoff1, V(0.5 * c, 0, c % 2 ? 0 : 0.5), orient(U, '+y'), C.black);
// outer rails (2x20) start at spine column 11 and run 10 in forward past the spine
const railU0 = 2.5, railV = 2.125; // rails start at spine column 5 (step 8 standoffs)
const plateU = railU0 + 9.25, plateV = railV + 0.25, plateW = 0.0;

for (const s of [-1, 1]) {
  armPut(s < 0 ? 13 : 35, P.beam2x20, V(railU0 + 4.75, s * railV, 0.25), orient(U, '+y'), C.beam);
  // spine -> rail standoffs (1x1 pin, mini standoff connector, 2x pitch standoff) at the rails' back end
  for (const [u, w] of [[railU0, 0.5], [railU0 + 0.5, 0]]) {
    armPut(s < 0 ? 5 : 8, P.standoff2, V(u, s * 1.3, w), orient(U, '+y'), C.black);
    armPut(s < 0 ? 5 : 8, P.miniSO, V(u, s * 0.7, w), orient(U, '+y'), C.blue);
  }
  // white connectors and 2x pitch standoffs at the spine's front end (steps 6-10)
  armPut(s < 0 ? 6 : 9, P.dconn2x2, V(9.0, s * 0.75, 0.25), orient(U, s > 0 ? '+y' : '-y'), C.white);
  armPut(s < 0 ? 7 : 10, P.dconn2x2, V(9.0, s * 1.75, 0.25), orient(U, s > 0 ? '+y' : '-y'), C.white);
  for (const w of [0.0, 0.5]) armPut(s < 0 ? 7 : 10, P.standoff2, V(9.25, s * 1.25, w), orient(U, '+y'), C.black);
}
// 2x10 beams across the spine front end, below and above (steps 11-12)
armPut(12, P.beam2x10, V(9.0, 0, 0.875), orient('+y', W), C.beam);
armPut(11, P.beam2x10, V(9.0, 0, -0.375), orient('+y', W), C.beam);
// front cross member between the rails behind the intake plates (steps 19-21): dark 2x10 + white connectors
armPut(21, P.beam2x10, V(plateU - 1.0, 0, 0.875), orient('+y', W), C.charcoal);
for (const s of [-1, 1]) armPut(20, P.dconn2x2, V(plateU - 1.0, s * 1.5, 0.25), orient(U, s > 0 ? '+y' : '-y'), C.white);
// intake side plates (3x10, perpendicular to the rails, outboard of them) with the dark 2x beams behind them
for (const s of [-1, 1]) {
  armPut(s < 0 ? 14 : 36, P.plate3x10, V(plateU, s * plateV, plateW), orient(W, '+y'), C.charcoal);
  armPut(s < 0 ? 17 : 37, P.beam2x7, V(plateU - 0.75, s * (railV - 0.25), plateW - 0.5), orient(W, '+y'), C.charcoal);
}
// 8x pitch standoffs across the top of the intake (steps 22-23)
for (const [u, w] of [[plateU, 0.75], [plateU - 0.25, -0.25]]) armPut(22, P.standoff8, V(u, 0, w), orient(U, '+y'), C.black);
// intake motor outside the right plate, driving the roller shaft
const rollerLocal = V(plateU, 0, plateW + 2.5 - 3.07); // 3.07 in below the plate tops (front view)
armPut(16, 'proc:motor2', V(plateU + 0.1, -(plateV + 0.125 + 0.5), rollerLocal[2] + 0.4), orient(W, '-y'));
// tray (steps 40-44): 6x12 + 6x6 PET sheets on 1x beams, hanging under the intake
const RT = rotY(-G.armSlope); // tray sits level when stowed
const trayW = plateW - 2.4;
armPut(40, P.sheet6x12, V(plateU - 0.75, 0, trayW), fromCols(V(0, 1, 0), V(0, 0, 1), V(1, 0, 0)), C.sheet);
armPut(40, P.sheet6x6, V(plateU - 3.75, 0, trayW + 0.02), fromCols(V(0, 1, 0), V(0, 0, 1), V(1, 0, 0)), C.sheet);
for (const s of [-1, 1]) armPut(41, P.beam1x12, V(plateU - 2.75, s * 1.25, trayW - 0.14), orient(U, W), C.beam);

// =====================================================================================================================
// WHEELS (frames at wheel centres, axle = Y) and the intake ROLLER (frame at roller centre, axle = Y)
// =====================================================================================================================
const wheelPos = {};
for (const side of ['left', 'right']) {
  const s = side === 'left' ? 1 : -1;
  wheelPos[`${side}-rear`] = [G.rearAxleX, s * G.wheelY, G.axleZ];
  wheelPos[`${side}-front`] = [G.frontAxleX, s * G.wheelY, G.axleZ];
  const st = s < 0 ? 101 : 128;
  put(st, P.hub64, `wheel:${side}-rear`, V(0, 0, 0), orient('+x', '+y'), '#c3c6ca');
  put(st, P.tire200, `wheel:${side}-rear`, V(0, 0, 0), orient('+x', '+y'), '#1f2022');
  put(st + 1, 'proc:omni200', `wheel:${side}-front`, V(0, 0, 0), I3);
}
const rollerArm = mulv(RA, rollerLocal);
function roller(name, step) {
  const b = `roller:${name}`;
  put(step - 5, P.shaft16, b, V(0, -0.6, 0), orient('+x', '+y'), C.shaft);
  for (const y of [-1.0, 1.0]) {
    for (let k = 0; k < 4; k++) {
      const a = (k * 90 + 45) * D2R, r = V(Math.cos(a), 0, Math.sin(a));
      const R = fromCols(V(0, 1, 0), r, V(Math.sin(a), 0, -Math.cos(a)));
      put(step - 7, P.flapLong, b, add(scale(r, 1.0), V(0, y, 0)), R, C.plateDk);
      const t = (k * 90) * D2R, rt = V(Math.cos(t), 0, Math.sin(t));
      put(step - 9, P.tread, b, add(scale(rt, 0.4), V(0, y, 0)), fromCols(V(Math.sin(t), 0, -Math.cos(t)), V(0, 1, 0), rt), C.plateDk);
    }
  }
  for (const y of [-0.45, 0, 0.45]) put(step - 3, P.collar, b, V(0, y, 0), orient('+x', '+y'), C.white);
  for (const y of [-2.2, 2.2]) put(step - 1, P.collar, b, V(0, y, 0), orient('+x', '+y'), C.black);
}
roller('low', 33);

const FLOP_MEASURED = {
  wheels: wheelPos,
  wheelRadius: G.wheelR,
  wheelbase: G.frontAxleX - G.rearAxleX,
  innerRailY: G.innerRailY, outerRailY: G.outerRailY,
  pivot: G.pivot,
  armSlopeDeg: G.armSlope,
  rollers: { low: { pos: r3(rollerArm), r: 1.6 } },
  chainLoopIn: Math.round(chainLen * 100) / 100, // 65 links of 0.25 in per side, matching the instructions' 65x
  arm: {
    spine: '2x20 pair, 0.75 in apart, pivot in the end hole; 60T pair between them',
    outerRails: { startU: railU0, endU: railU0 + 10, y: railV },
    intakePlates: { u: plateU, y: plateV, zRange: [0.3, 5.4], frontFaceX: 6.1 },
    trayZ: [0.1, 0.9],
  },
  armGearTrain: 'motor 24T -> 48T (compound with 2x 12T) -> 2x 60T on the arm = 10:1',
  envelope: { x: [-8.5, 6.5], y: [-5.25, 5.25], z: [0, 5.4] },
};

