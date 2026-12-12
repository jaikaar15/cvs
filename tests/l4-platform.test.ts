// The L4 top is a 7 in octagon at 24 in. Bags arrive steeply (a lob) and often a little tilted; they must settle on it,
// not be flung off by a contact glitch (MuJoCo's cylinder-vs-box contact did exactly that to tilted bags).
import { describe, expect, it } from 'vitest';
import loadMujoco from '@mujoco/mujoco';
import { fieldMjcf } from '../src/game/field';
import { worldXml, TIMESTEP } from '../src/physics/sim';
import { IN } from '../src/types';

describe('L4 platform', () => {
  it('bags landing flat or tilted, centred or off-centre, stay on it', async () => {
    const mj = await loadMujoco();
    const m = mj.MjModel.from_xml_string(worldXml(fieldMjcf(), [{ id: 'p', color: 'yellow', x: 12 * IN, y: 6 * IN, z: 27 * IN }]));
    const b = mj.mj_name2id(m, mj.mjtObj.mjOBJ_BODY.value, 'bag:p'), fd = m.jnt_dofadr[m.body_jntadr[b]], qa = m.jnt_qposadr[m.body_jntadr[b]];
    const off: string[] = [];
    for (const yaw of [0, 30, 60, 90]) for (const dx of [-1.5, 0, 1.5]) for (const vx of [-0.37, 0.37]) for (const tilt of [0, 0.15, 0.3]) {
      const d = new mj.MjData(m);
      const h = yaw / 57.2958 / 2;
      d.qpos.set([(12 + dx) * IN, 6 * IN, 25.2 * IN], qa);
      d.qpos.set([Math.cos(h) * Math.cos(tilt / 2), Math.cos(h) * Math.sin(tilt / 2), Math.sin(h) * Math.sin(tilt / 2), Math.sin(h) * Math.cos(tilt / 2)], qa + 3);
      mj.mj_forward(m, d);
      d.qvel[fd] = vx; d.qvel[fd + 2] = -1.4; // a lob's arrival speed
      for (let k = 0; k < Math.round(1.5 / TIMESTEP); k++) mj.mj_step(m, d);
      if (d.xpos[3 * b + 2] < 23 * IN) off.push(`yaw ${yaw} dx ${dx} vx ${vx} tilt ${tilt}`);
      d.delete();
    }
    expect(off).toEqual([]);
    m.delete();
  }, 120000);
});
