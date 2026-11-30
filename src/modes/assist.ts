// Driver assists: one-button arm heights (keys 1-4, 0 = stow), computed from each robot's own arm geometry.
import { IN } from '../types';
import type { RobotPhysicsSpec } from '../robots/types';

export type ArmPreset = 'stow' | 'L1' | 'L2' | 'L3' | 'top';
export const PRESET_KEYS: Record<'preset1' | 'preset2' | 'preset3' | 'preset4' | 'stow', ArmPreset> = {
  preset1: 'L1', preset2: 'L2', preset3: 'L3', preset4: 'top', stow: 'stow',
};
/** Goal surface heights (Game Manual v2.1 Appendix A) */
const LEVEL_Z: Record<'L1' | 'L2' | 'L3', number> = { L1: 2.5 * IN, L2: 5.0 * IN, L3: 8.0 * IN };
const CLEARANCE = 1.4 * IN; // lift the intake's front-bottom edge this far above the surface (a bag is 1.1 in thick)

/** Arm angles (radians) for each preset, from the arm's lowest box (the intake scoop) front-bottom corner. */
export function armPresetAngles(spec: RobotPhysicsSpec): Record<ArmPreset, number> | null {
  const arm = spec.arm;
  if (!arm) return null;
  // robots that declare their own preset angles (e.g. RoboHive's linkage arm) use those
  if (spec.armPresetsDeg) {
    const d = spec.armPresetsDeg, top = d.top ?? arm.range[1];
    const r = (v: number | undefined) => ((v ?? top) * Math.PI) / 180;
    return { stow: r(d.stow ?? arm.range[0]), L1: r(d.L1), L2: r(d.L2), L3: r(d.L3), top: r(d.top) };
  }
  const lo = (arm.range[0] * Math.PI) / 180, hi = (arm.range[1] * Math.PI) / 180;
  // front-bottom corner of every arm box in the arm frame (pitch ignored: presets only need to be close)
  let tip = { x: 0, z: 0 };
  for (const b of arm.boxes) {
    const x = b.pos[0] + b.half[0], z = b.pos[2] - b.half[2];
    if (z < tip.z || (z === tip.z && x > tip.x)) tip = { x, z };
  }
  const heightAt = (th: number) => arm.pivot[2] + tip.x * Math.sin(th) + tip.z * Math.cos(th);
  const solve = (target: number) => {
    for (let th = lo; th <= hi; th += 0.002) if (heightAt(th) >= target) return th;
    return hi;
  };
  return {
    stow: lo,
    L1: solve(LEVEL_Z.L1 + CLEARANCE),
    L2: solve(LEVEL_Z.L2 + CLEARANCE),
    L3: solve(LEVEL_Z.L3 + CLEARANCE),
    // flipped over the back: 150° keeps Flop inside the 11 x 24 in footprint (SG2); 160° measures 24.4 in long
    top: Math.min(hi, (150 * Math.PI) / 180),
  };
}

/** Drive toward a preset angle, then return null so the motor's hold takes over. */
export function presetCommand(target: number, angle: number, arm?: RobotPhysicsSpec['arm']): number | null {
  // A momentum throw needs the same uninterrupted approach to the upper stop as manual arm-up.
  if (arm?.softZoneDeg?.[1] === 0 && target === (arm.range[1] * Math.PI) / 180) {
    return angle >= target - (0.25 * Math.PI) / 180 ? null : 1;
  }
  const e = target - angle;
  if (Math.abs(e) < (1 * Math.PI) / 180) return null;
  return Math.max(-1, Math.min(1, e * 4));
}
