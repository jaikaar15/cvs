// Node benchmark: how fast can MuJoCo WASM step N soft bean bags?
import loadMujoco from '@mujoco/mujoco';
const IN = 0.0254, r = 0.004;
const bag = (i, x, y, z) => `<flexcomp name="b${i}" type="grid" count="3 2 2" spacing="${(4*IN-2*r)/2} ${(3*IN-2*r)} ${1.1*IN-2*r}" dim="3" radius="${r}" mass="0.04" dof="trilinear" pos="${x} ${y} ${z}">
 <elasticity young="3e3" poisson="0.1" damping="0.01"/><contact condim="3" solref="0.005 1" friction="0.9" selfcollide="none"/></flexcomp>`;
const N = Number(process.argv[2] ?? 38);
let bags = '';
for (let i = 0; i < N; i++) bags += bag(i, (i % 7) * 0.15 - 0.45, Math.floor(i / 7) * 0.12 - 0.3, 0.05 + (i % 3) * 0.04);
const xml = `<mujoco><size memory="200M"/><option timestep="0.002" integrator="Euler"/><worldbody>
<geom type="plane" size="1 1.3 0.1" friction="0.9"/>${bags}</worldbody></mujoco>`;
const mj = await loadMujoco();
const model = mj.MjModel.from_xml_string(xml);
const data = new mj.MjData(model);
console.log('nbody', model.nbody, 'nv', model.nv, 'nflex', model.nflex);
const steps = 1000, t0 = performance.now();
for (let s = 0; s < steps; s++) mj.mj_step(model, data);
const ms = (performance.now() - t0) / steps;
console.log(`${N} bags: ${ms.toFixed(3)} ms/step -> ${(2 / ms).toFixed(2)}x real time at 2 ms timestep`);
const fv = data.flexvert_xpos; console.log('bag0 node z after 2 s:', Array.from(fv.slice(0, 24)).filter((_, k) => k % 3 === 2).map(v => v.toFixed(4)).join(' '));
