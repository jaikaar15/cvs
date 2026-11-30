// Stability + speed test for the 3-segment hinged bean bag. Drops 38 bags in a pile, steps 4 s.
// Usage: node scripts/stab.mjs '<json overrides>'
import loadMujoco from '@mujoco/mujoco';
const o = { ts: 0.002, stiff: 0.02, damp: 0.002, range: 70, solref: '0.004 1', integ: 'implicitfast', ...JSON.parse(process.argv[2] ?? '{}') };
const IN = 0.0254, L = 4 * IN, W = 3 * IN, T = 1.1 * IN, seg = L / 3;
let bags = '';
for (let i = 0; i < 38; i++) {
  const layer = Math.floor(i / 12), k = i % 12;
  const x = ((k % 4) - 1.5) * 4.6 * IN + (layer % 2) * 1.5 * IN, y = (Math.floor(k / 4) - 1) * 3.6 * IN + (layer % 2) * 1.2 * IN;
  const g = `type="box" size="${seg / 2 * 0.98} ${W / 2} ${T / 2}" mass="${0.04 / 3}" friction="0.9" solref="${o.solref}"`;
  const j = `type="hinge" axis="0 1 0" stiffness="${o.stiff}" damping="${o.damp}" armature="${o.arm ?? 0}" range="-${o.range} ${o.range}" limited="true"`;
  bags += `<body name="b${i}" pos="${x} ${y} ${0.03 + layer * 0.045}" euler="0 0 ${(layer % 2) * 20}"><freejoint/><geom ${g}/>
    <body pos="${seg} 0 0"><joint pos="${-seg / 2} 0 0" ${j}/><geom ${g}/></body>
    <body pos="${-seg} 0 0"><joint pos="${seg / 2} 0 0" ${j}/><geom ${g}/></body></body>`;
}
const xml = `<mujoco><size memory="128M"/><option timestep="${o.ts}" integrator="${o.integ}" cone="pyramidal"/>
<default><geom condim="3"/></default><worldbody><geom type="plane" size="1.3 1 .1" friction="0.9"/>
<geom type="box" pos="0 0 -0.01" size="0.05 0.3 0.04" euler="0 0 0"/>${bags}</worldbody></mujoco>`;
const mj = await loadMujoco();
const m = mj.MjModel.from_xml_string(xml), d = new mj.MjData(m);
const steps = Math.round(4 / o.ts);
let worst = 0; const t0 = performance.now();
for (let s = 0; s < steps; s++) { mj.mj_step(m, d); const qv = d.qvel; for (let i = 0; i < m.nv; i++) worst = Math.max(worst, Math.abs(qv[i])); }
const ms = (performance.now() - t0) / steps;
const xp = d.xpos; let minZ = 9, maxZ = -9; for (let b = 1; b < m.nbody; b++) { minZ = Math.min(minZ, xp[3 * b + 2]); maxZ = Math.max(maxZ, xp[3 * b + 2]); }
// final kinetic check: velocities should have settled
let settled = 0; for (let i = 0; i < m.nv; i++) settled = Math.max(settled, Math.abs(d.qvel[i]));
const ok = worst < 40 && minZ > 0 && settled < 0.5;
console.log(`${ok ? 'STABLE ' : 'EXPLODE'} ${process.argv[2] ?? '{}'}: worst |qvel| ${worst.toFixed(2)}, final ${settled.toFixed(3)}, body z ${minZ.toFixed(3)}..${maxZ.toFixed(3)}, ncon ${d.ncon}, ${ms.toFixed(3)} ms/step = ${(2 / ms * o.ts / 0.002).toFixed(1)}x real time`);
