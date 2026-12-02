// Contact-only diagnostic, not evidence of a successful robot route.
// Shot-like downward speed comes from probe-l3-contact; tilt/offset are labeled variations.
import { writeFileSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { Sim, worldXml } from '../src/physics/sim';
import { fieldMjcf, GOALS } from '../src/game/field';
import { IN } from '../src/types';

const out = process.env.CVS_ARTIFACTS ?? 'artifacts/native-input/landing-replay';
const sourceCommit = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
mkdirSync(out, { recursive: true });
const results = [];
for (const damping of [1, 2]) for (const xIn of [-43, -40.5]) for (const pitchDeg of [0, 30, 60, 90]) {
  const sim = new Sim();
  const bags = [{ id: 'probe', color: 'red' as const, x: xIn * IN, y: 28 * IN, z: 14 * IN }];
  let xml = worldXml(fieldMjcf(), bags);
  // Experimental material parameter only. Field, geometry, mass and friction stay fixed.
  if (damping !== 1) xml = xml.replaceAll('solref="0.008 1"', `solref="0.008 ${damping}"`);
  try {
    await sim.load(xml, bags);
    const { model, data, mj } = sim;
    const b = sim.bagBodyIds[0][0], j = model.body_jntadr[b], q = model.jnt_qposadr[j], v = model.jnt_dofadr[j];
    const angle = pitchDeg * Math.PI / 360;
    data.qpos.set([Math.cos(angle), 0, Math.sin(angle), 0], q + 3);
    data.qvel.set([0, 1.21, -3.09], v);
    mj.mj_forward(model, data);
    const goal = mj.mj_name2id(model, mj.mjtObj.mjOBJ_GEOM.value, 'goal:red-L3');
    let firstContact: number | undefined, minZ = Infinity, rebound = 0, maxUp = 0;
    const series = [];
    for (let k = 0; k < 1000; k++) {
      mj.mj_step(model, data);
      const contacts = data.contact;
      for (let i = 0; i < contacts.size(); i++) {
        const c = contacts.get(i)!;
        if (c.geom1 === goal || c.geom2 === goal) firstContact ??= data.time;
        c.delete?.();
      }
      contacts.delete?.();
      const z = data.xpos[3 * b + 2];
      if (firstContact !== undefined && data.time < firstContact + .35) {
        minZ = Math.min(minZ, z); rebound = Math.max(rebound, z - minZ); maxUp = Math.max(maxUp, data.qvel[v + 2]);
      }
      if (k % 5 === 0) series.push({ t: data.time, xyz: Array.from(data.xpos.slice(3 * b, 3 * b + 3)), velocity: Array.from(data.qvel.slice(v, v + 3)) });
    }
    const { LiveReferee } = await import('../src/game/live');
    const { scoreBags } = await import('../src/game/referee');
    const score = scoreBags(new LiveReferee(sim, GOALS).snapshot(), GOALS).perBag.probe;
    const row = { damping, xIn, pitchDeg, firstContact, reboundIn: rebound / IN, maxUp, score, series };
    results.push(row); console.log(JSON.stringify({ ...row, series: undefined }));
    writeFileSync(`${out}/results.json`, JSON.stringify({ sourceCommit, fixture: 'isolated L3 impact, physical shot-like velocity; tilt/offset variations assumed, no robot', metricNote: 'Root rise includes recovery from contact penetration; damping=2 is an XML-only experiment, not production code.', results }, null, 2));
  } finally { sim.dispose(); }
}
