// MuJoCo world: wraps model build, stepping and state reads. Z up, metres.
import loadMujoco from '@mujoco/mujoco';
import { bagXml, BAG, bagBodies } from './bag';
import type { BagColor } from '../types';

export interface BagSpawn { id: string; color: BagColor; x: number; y: number; z?: number; yawDeg?: number }

type Mj = Awaited<ReturnType<typeof loadMujoco>>;
let mjPromise: Promise<Mj> | null = null;
export const getMujoco = () => (mjPromise ??= loadMujoco());

export const TIMESTEP = 0.002;

export function worldXml(fieldXml: string, bags: BagSpawn[], extraXml = '', actuatorXml = ''): string {
  const bagBodies = bags.map((b) => bagXml(b.id, b.x, b.y, b.z ?? BAG.thick / 2 + 0.002, b.yawDeg ?? 0)).join('');
  // <asset> blocks inside the field / extra XML (e.g. the L4 octagon mesh) belong at the top level
  const assets: string[] = [];
  const lift = (x: string) => x.replace(/<asset>[\s\S]*?<\/asset>/g, (a) => { assets.push(a); return ''; });
  fieldXml = lift(fieldXml); extraXml = lift(extraXml);
  return `<mujoco model="cvs">
  <size memory="128M"/>
  <option timestep="${TIMESTEP}" integrator="implicitfast" cone="pyramidal"/>
  <visual><global offwidth="64" offheight="64"/></visual>${assets.length ? `
  ${assets.join('\n  ')}` : ''}
  <worldbody>
    ${fieldXml}
    ${bagBodies}
    ${extraXml}
  </worldbody>${actuatorXml ? `
  <actuator>
    ${actuatorXml}
  </actuator>` : ''}
</mujoco>`;
}

export class Sim {
  mj!: Mj;
  model: any;
  data: any;
  bags: BagSpawn[] = [];
  /** per bag: body ids of [centre, +flap, -flap] */
  bagBodyIds: number[][] = [];
  /** wall-clock ms spent in mj_step during the last frame */
  lastStepMs = 0;
  private stepRemainder = 0;
  /** called before every mj_step inside advance() (e.g. RobotController.applyStep) */
  beforeStep?: () => void;

  async load(xml: string, bags: BagSpawn[]) {
    this.mj = await getMujoco();
    this.dispose();
    this.model = this.mj.MjModel.from_xml_string(xml);
    this.data = new this.mj.MjData(this.model);
    this.bags = bags;
    this.bagBodyIds = bags.map((b) => bagBodies(b.id).map((n) => this.mj.mj_name2id(this.model, this.mj.mjtObj.mjOBJ_BODY.value, n)));
    this.mj.mj_forward(this.model, this.data);
  }

  /** Advance by dt seconds of sim time (capped so a slow frame can't spiral). */
  advance(dt: number, keepStepping?: () => boolean) {
    const t0 = performance.now();
    if (!Number.isFinite(dt) || dt <= 0) { this.lastStepMs = 0; return 0; }
    // Carry fractional steps into the next frame. Rounding every frame caused
    // a 4% slowdown at 60/120 FPS and a 2% speedup at 30 FPS.
    this.stepRemainder += Math.min(dt, 25 * TIMESTEP);
    const n = Math.min(Math.floor((this.stepRemainder + 1e-12) / TIMESTEP), 25);
    this.stepRemainder = Math.max(0, this.stepRemainder - n * TIMESTEP);
    let steps = 0;
    for (; steps < n && (!keepStepping || keepStepping()); steps++) {
      this.beforeStep?.();
      this.mj.mj_step(this.model, this.data);
    }
    this.lastStepMs = performance.now() - t0;
    return steps;
  }

  /** Live views of body world positions (xyz) and orientations (wxyz quaternions). */
  xpos(): Float64Array { return this.data.xpos; }
  xquat(): Float64Array { return this.data.xquat; }

  dispose() {
    this.stepRemainder = 0;
    this.data?.delete?.();
    this.model?.delete?.();
    this.data = this.model = null;
  }
}
