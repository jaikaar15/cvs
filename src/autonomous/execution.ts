import { IN } from '../types';
import type { RobotCommand, RobotPhysicsSpec } from '../robots/types';
import { armPresetAngles, presetCommand } from '../modes/assist';
import { COMMANDS, DEG, MAX_SECONDS, validateRoutine, type Point, type Routine } from './model';

export type RobotPose = Point & { heading: number; speed: number; spin: number };
export const NEUTRAL: RobotCommand = { left: 0, right: 0, arm: 0, intake: 0, aux: 0 };
export const headingError = (target: number, current: number) => Math.atan2(Math.sin(target - current), Math.cos(target - current));
export type ExecutionState = 'ready' | 'running' | 'paused' | 'stopped' | 'complete' | 'failed';

export interface Feedback {
  time: number;
  pose: RobotPose;
  arm: number;
  held(): boolean;
  loaded(): boolean;
  wound(): boolean;
  shots: number;
  stm(start: boolean): { command: RobotCommand; active: boolean; message: string };
}

function motor(error: number, gain: number, limit: number, minimum: number) {
  return Math.sign(error) * Math.min(limit, Math.max(minimum, Math.abs(error) * gain));
}

export class Execution {
  state: ExecutionState = 'ready';
  index = 0;
  elapsed = 0;
  progress = '';
  message = '';
  readonly path: RobotPose[] = [];
  private time = 0;
  private origin?: RobotPose;
  private speed = 0.55;
  private intake = 0;
  private initialShots = 0;
  private single = false;
  private lastPath = -1;
  private verifiedPossession = false;
  private heldFor = 0;
  private armIntegral = 0;
  private outcomeSince?: number;
  private readonly presets;

  constructor(readonly routine: Routine, readonly spec: RobotPhysicsSpec) {
    this.routine = validateRoutine(routine);
    this.presets = armPresetAngles(spec);
  }

  run(single = false) {
    if (this.state !== 'ready' && this.state !== 'paused') return;
    this.single = single;
    this.state = 'running';
  }

  pause() { if (this.state === 'running') this.state = 'paused'; }

  stop() {
    if (!['ready', 'running', 'paused'].includes(this.state)) return;
    this.state = 'stopped';
    this.message = 'Stopped by player.';
    this.intake = 0;
  }

  get terminal() { return ['complete', 'failed', 'stopped'].includes(this.state); }

  private fail(message: string) {
    this.state = 'failed';
    this.message = message;
    this.intake = 0;
    return NEUTRAL;
  }

  private measurePossession(f: Feedback, dt: number) {
    // Continuous confirmation: any lost detection resets the full 100 ms window.
    this.heldFor = f.held() ? this.heldFor + dt : 0;
    return this.heldFor >= 0.1 - 1e-9;
  }

  tick(f: Feedback, dt: number): RobotCommand {
    if (this.state !== 'running') return NEUTRAL;
    if (this.elapsed - this.lastPath >= 0.05) {
      this.path.push(f.pose);
      this.lastPath = this.elapsed;
    }
    this.elapsed += dt;
    if (this.elapsed > MAX_SECONDS) return this.fail('Run exceeded the 90-second limit.');
    const command = this.routine.commands[this.index];
    if (!command) {
      this.outcomeSince ??= this.elapsed;
      if (this.routine.outcome === 'score' && this.elapsed - this.outcomeSince < 1.5) {
        this.progress = 'Waiting for the bags to settle';
        return NEUTRAL;
      }
      if (this.routine.outcome === 'possession' && !this.verifiedPossession && !this.measurePossession(f, dt)) {
        if (this.elapsed - this.outcomeSince < 0.6) {
          this.progress = 'Verifying bag possession';
          return { ...NEUTRAL, intake: this.intake };
        }
        return this.fail('The robot did not establish bag possession.');
      }
      this.state = 'complete';
      this.message = 'Commands complete.';
      this.path.push(f.pose);
      return NEUTRAL;
    }
    const firstTick = !this.origin;
    if (!this.origin) {
      this.origin = f.pose;
      this.time = f.time;
      this.initialShots = f.shots;
      this.progress = '';
      this.heldFor = 0;
      this.armIntegral = 0;
    }
    const age = f.time - this.time;
    const next = { ...NEUTRAL, intake: this.intake };
    if ('timeout' in command && age >= command.timeout) {
      return this.fail(`Command ${this.index + 1} (${COMMANDS[command.kind]}) timed out. ${this.progress}`);
    }
    let reached = false;
    switch (command.kind) {
      case 'drive': {
        const { x, y, heading } = this.origin;
        const traveled = (f.pose.x - x) * Math.cos(heading) + (f.pose.y - y) * Math.sin(heading);
        const error = command.inches * IN - traveled;
        reached = Math.abs(error) < 0.45 * IN && f.pose.speed < 0.07;
        const throttle = Math.abs(error) < 0.3 * IN ? 0 : motor(error, 4, this.speed, 0.14);
        const steer = motor(headingError(heading, f.pose.heading), 0.9, 0.28, 0);
        next.left = throttle - steer;
        next.right = throttle + steer;
        this.progress = `${(traveled / IN).toFixed(1)} / ${command.inches.toFixed(1)} in`;
        break;
      }
      case 'turn': {
        const error = headingError(command.degrees * DEG, f.pose.heading);
        reached = Math.abs(error) < 2.5 * DEG && Math.abs(f.pose.spin) < 0.19;
        const steer = Math.abs(error) < 1.3 * DEG ? 0 : motor(error, 0.85, this.speed, 0.17);
        next.left = -steer;
        next.right = steer;
        this.progress = `${(error / DEG).toFixed(1)}° remaining`;
        break;
      }
      case 'speed': this.speed = command.fraction; reached = true; break;
      case 'intake': next.intake = this.intake = command.direction; reached = true; break;
      case 'arm': {
        if (!this.presets) return this.fail('This robot has no arm preset.');
        const drive = presetCommand(this.presets[command.preset], f.arm, this.spec.arm);
        reached = drive === null || (command.preset !== 'top' && Math.abs(this.presets[command.preset] - f.arm) < 2 * DEG);
        // A proportional command can balance gravity below the target with a bag
        // aboard. Integrate remaining error through the normal bounded motor input.
        // Leave the continuous top/L4 momentum throw unchanged.
        if (!reached && command.preset !== 'top' && drive !== null && Math.abs(drive) < 1) {
          this.armIntegral = Math.max(-0.25, Math.min(0.25,
            this.armIntegral + (this.presets[command.preset] - f.arm) * dt));
        }
        next.arm = drive === null ? 0 : Math.max(-1, Math.min(1,
          Math.sign(drive) * Math.max(Math.abs(drive), 0.08) + this.armIntegral));
        this.progress = `${(f.arm / DEG).toFixed(1)}° / ${(this.presets[command.preset] / DEG).toFixed(1)}°`;
        break;
      }
      case 'wait':
        this.progress = `${age.toFixed(1)} / ${command.seconds.toFixed(1)} s`;
        reached = age >= command.seconds - 1e-9;
        break;
      case 'possession':
        this.progress = 'Checking for a lifted bag in contact with the robot';
        reached = this.measurePossession(f, dt);
        this.verifiedPossession ||= reached;
        break;
      case 'stm': {
        const assist = f.stm(firstTick);
        this.progress = assist.message;
        if (assist.active) return { ...assist.command, intake: this.intake };
        if (f.shots === this.initialShots) return this.fail(assist.message || 'STM stopped before the bag was released.');
        reached = true;
        break;
      }
      case 'wind':
        reached = f.wound();
        next.aux = reached ? 0 : 1;
        this.progress = 'Winding slingshot';
        break;
      case 'fire':
        reached = f.shots > this.initialShots;
        next.aux = reached ? 0 : f.loaded() ? -1 : 1;
        this.progress = next.aux === 1 ? 'Winding and checking for a loaded bag' : 'Releasing slingshot';
        break;
    }
    if (!reached) return next;
    this.index++;
    this.origin = undefined;
    if (this.single) this.state = 'paused';
    return { ...NEUTRAL, intake: this.intake };
  }
}
