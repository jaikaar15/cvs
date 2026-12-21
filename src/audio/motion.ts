export interface AudioPose {
  robot: string;
  time: number;
  shots?: number;
  left: number;
  right: number;
  arm: number;
  carriage: number;
}

function level(speed: number, deadband: number, full: number) {
  if (!Number.isFinite(speed)) return 0;
  return Math.min(1, Math.max(0, (speed - deadband) / (full - deadband)));
}

// Measure over simulation seconds. Rendering the same network packet twice,
// or slowing practice to half speed, must not modulate the motor pitch.
export class MotionTracker {
  private previous?: AudioPose;
  reset() {
    this.previous = undefined;
  }
  sample(pose: AudioPose) {
    const prev = this.previous;
    const dt = pose.time - (prev?.time ?? 0);
    if (!prev || pose.robot !== prev.robot || dt < 0 || dt > 0.25 || !Number.isFinite(dt)) {
      this.previous = pose;
      return { drive: 0, lift: 0, winch: 0, fire: false };
    }
    const fire = pose.shots !== undefined && prev.shots !== undefined && pose.shots > prev.shots;
    if (dt < 0.016 && !fire) return;
    this.previous = pose;
    const hinge = pose.robot === 'xg';
    const drive = ((Math.abs(pose.left - prev.left) + Math.abs(pose.right - prev.right)) * 0.5) / dt;
    // Older LAN hosts have no release counter. Only a large outward stroke
    // counts. Rebound and a slow rewind are deliberately silent on release.
    const travel = (pose.carriage - prev.carriage) / dt;
    return {
      drive: level(drive, 0.65, hinge ? 36 : 24),
      lift: level(Math.abs(pose.arm - prev.arm) / dt, 0.095, hinge ? 10 : 2.3),
      winch: hinge ? level(travel, 0.055, 0.68) : level(travel, 0.008, 0.105),
      fire: fire || (pose.shots === undefined && travel < (hinge ? -3 : -0.32)),
    };
  }
}
