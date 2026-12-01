/** Research-only ideal differential. All values below the input shaft are assumptions,
 * not measurements of Lemon's XG V2. Virtual work: wIn = a*wArm+b*wClaw and
 * tauArm=a*tauIn, tauClaw=b*tauIn. Both outputs share ONE motor power budget.
 * Output selectors use bounded passive dry-friction constraints, not position teleports.
 */
import type { MotorDef } from '../../src/robots/types';
import { RobotController, dcMotorTorque } from '../../src/physics/robotControl';
import { XG_RESEARCH } from './spec';

export const PTO = { motor: { freeRpm: 120, stallTorque: 0.828 } satisfies MotorDef,
  armRatio: 8, clawRatio: 2, armBrake: 12, clawBrake: 3, openAngle: 0.025,
  openingTimeout: 1.5, fireDwell: 0.65 };
export function differentialTorque(command: number, armSpeed: number, clawSpeed: number) {
  const speed = PTO.armRatio * armSpeed + PTO.clawRatio * clawSpeed;
  const input = dcMotorTorque(PTO.motor, command, speed);
  return { input, speed, arm: PTO.armRatio * input, claw: PTO.clawRatio * input };
}

type Phase = 'hold' | 'opening' | 'firing' | 'jammed';
export class XgResearchController extends RobotController {
  phase: Phase = 'hold';
  private age = 0;
  private lastFire = false;
  private armPort: { q: number; v: number; act: number };
  private clawPort: { q: number; v: number; act: number };
  constructor(mj: any, private m: any, private d: any) {
    super(mj, m, d, XG_RESEARCH);
    const port = (name: string) => {
      const joint = mj.mj_name2id(m, mj.mjtObj.mjOBJ_JOINT.value, `robot:xg-research:${name}`);
      const act = mj.mj_name2id(m, mj.mjtObj.mjOBJ_ACTUATOR.value, `robot:xg-research:${name}`);
      return { q: m.jnt_qposadr[joint], v: m.jnt_dofadr[joint], act };
    };
    this.armPort = port('arm'); this.clawPort = port('claw-left');
  }
  override applyStep() {
    super.applyStep(); // ordinary drivetrain; replace both mechanism outputs below with the shared motor
    const c = this.command, a = this.armPort, j = this.clawPort;
    const fire = (c.aux ?? 0) < -0.05;
    if (fire && !this.lastFire && this.phase !== 'firing') { this.phase = 'opening'; this.age = 0; }
    this.lastFire = fire;
    this.age += this.m.opt.timestep;
    if (this.phase === 'opening') {
      if (this.d.qpos[j.q] <= PTO.openAngle) { this.phase = 'firing'; this.age = 0; this.shots++; }
      else if (this.age >= PTO.openingTimeout) this.phase = 'jammed';
    }
    if (this.phase === 'firing' && this.age >= PTO.fireDwell) this.phase = 'hold';
    if ((c.aux ?? 0) > 0.05 || Math.abs(c.arm) > 0.05 || c.intake < -0.05) {
      if (this.phase !== 'firing') this.phase = 'hold';
    }
    let input = 0, armBrake = PTO.armBrake, clawBrake = PTO.clawBrake;
    if (this.phase === 'firing') { armBrake = 0; }
    else if (this.phase === 'opening') { input = -1; clawBrake = 0; }
    else if (this.phase === 'hold') {
      if (Math.abs(c.intake) > 0.05) { input = c.intake; clawBrake = 0; }
      else if ((c.aux ?? 0) > 0.05 || Math.abs(c.arm) > 0.05) {
        input = (c.aux ?? 0) > 0.05 ? -c.aux! : c.arm; armBrake = 0;
      }
    }
    this.m.dof_frictionloss[a.v] = armBrake;
    this.m.dof_frictionloss[j.v] = clawBrake;
    const t = differentialTorque(input, this.d.qvel[a.v], this.d.qvel[j.v]);
    // Released input shaft coasts. The spring and normal bag/tray contacts supply all launch energy.
    this.d.ctrl[a.act] = this.phase === 'firing' ? 0 : t.arm;
    this.d.ctrl[j.act] = this.phase === 'firing' ? 0 : t.claw;
  }
}
