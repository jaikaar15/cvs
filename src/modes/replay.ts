import { Quaternion } from 'three';
import type { ViewFrame } from '../render/matchView';

// Keep physics snapshots in memory only. No callbacks, WASM views or contact
// arrays survive the step. A full timed match plus judging fits at 25 Hz.
export interface ReplayFrame extends ViewFrame {
  time: number;
  score: number;
  phase: string;
}
export class ReplayBuffer {
  private frames: ReplayFrame[] = [];
  private cursor = 0;
  private next = 0;
  constructor(private readonly capacity = 1650) {}

  capture(frame: ViewFrame, time: number, score: number, phase: string, force = false) {
    if (time < this.next - 1e-6 && !force) return;
    // Stay on the 25 Hz grid, but don't record a burst of catch-up samples
    // after a slow render or a suspended tab.
    this.next = time - this.next >= 0.04 ? time + 0.04 : this.next + 0.04;
    const saved: ReplayFrame = {
      time,
      score,
      phase,
      xpos: new Float32Array(frame.xpos),
      xquat: new Float32Array(frame.xquat),
      qpos: new Float32Array(frame.qpos),
    };
    this.frames[this.cursor] = saved;
    this.cursor = (this.cursor + 1) % this.capacity;
  }

  get length() {
    return this.frames.length;
  }
  recent(seconds = Infinity) {
    const ordered = this.frames.slice(this.cursor).concat(this.frames.slice(0, this.cursor));
    const start = (ordered.at(-1)?.time ?? 0) - seconds;
    return ordered.filter((f) => f.time >= start);
  }
}

export function frameAt(frames: ReplayFrame[], time: number) {
  let low = 0,
    high = frames.length;
  while (low < high) {
    const middle = (low + high) >>> 1;
    if (frames[middle].time <= time) low = middle + 1;
    else high = middle;
  }
  return Math.max(0, low - 1);
}

/** Only the poses are continuous. Keep score and phase at the last known
 * sample, including when scrubbing backwards through the end of a match. */
function poseSampler(first: ReplayFrame) {
  const xpos = new Float32Array(first.xpos.length);
  const xquat = new Float32Array(first.xquat.length);
  const qpos = new Float32Array(first.qpos.length);
  const pose = { ...first, xpos, xquat, qpos };
  const from = new Quaternion(),
    to = new Quaternion();

  return (a: ReplayFrame, b: ReplayFrame | undefined, time: number) => {
    if (!b || time <= a.time) return a;
    const interval = b.time - a.time;
    const t = (time - a.time) / interval;
    // A reset or a new load can move a bag metres in one step. Hold only
    // that body until its new pose arrives. Allow for fast shots and missed frames.
    const jumpSquared = Math.max(0.4, interval * 12) ** 2;
    for (let p = 0, q = 0; p < xpos.length; p += 3, q += 4) {
      const dx = b.xpos[p] - a.xpos[p];
      const dy = b.xpos[p + 1] - a.xpos[p + 1];
      const dz = b.xpos[p + 2] - a.xpos[p + 2];
      const jump = dx * dx + dy * dy + dz * dz > jumpSquared;
      const alpha = jump ? 0 : t;
      xpos[p] = a.xpos[p] + dx * alpha;
      xpos[p + 1] = a.xpos[p + 1] + dy * alpha;
      xpos[p + 2] = a.xpos[p + 2] + dz * alpha;
      // MuJoCo stores w first. A component permutation preserves the dot
      // product used by slerp, so we can read and write the same layout.
      from.fromArray(a.xquat, q);
      to.fromArray(b.xquat, q);
      if (!jump && !from.equals(to)) from.normalize().slerp(to.normalize(), t);
      from.toArray(xquat, q);
    }
    // MatchView reads scalar slide/hinge joints here. Wheel angles are
    // unwrapped, so a fast roller can turn more than half a revolution.
    for (let i = 0; i < qpos.length; i++) qpos[i] = a.qpos[i] + (b.qpos[i] - a.qpos[i]) * t;
    pose.time = time;
    pose.phase = a.phase;
    pose.score = a.score;
    return pose;
  };
}

/** The interpolated frame is scratch space, valid until the next tick.
 * Frames on the recording itself are never mutated. */
export class ReplayPlayer {
  readonly start: number;
  readonly end: number;
  private time: number;
  private seeking = true;
  private sample: ReturnType<typeof poseSampler>;
  private frame: ReplayFrame;
  private index = 0;
  playing = true;

  constructor(private frames: ReplayFrame[]) {
    this.frame = frames[0];
    this.start = this.time = this.frame.time;
    this.end = frames[frames.length - 1].time;
    this.sample = poseSampler(this.frame);
  }

  seek(time: number, play = false) {
    this.time = Math.min(this.end, Math.max(this.start, time));
    this.seeking = true;
    this.playing = play;
  }

  toggle() {
    if (this.time >= this.end) this.seek(this.start, true);
    else this.playing = !this.playing;
  }

  tick(dt: number) {
    const seek = this.seeking;
    if (seek || this.playing) {
      // Present the exact requested pose before advancing the playhead.
      if (!seek && dt > 0) this.time = Math.min(this.end, this.time + dt);
      if (this.time >= this.end) this.playing = false;
      this.index = frameAt(this.frames, this.time);
      this.frame = this.sample(this.frames[this.index], this.frames[this.index + 1], this.time);
      this.seeking = false;
    }
    return { frame: this.frame, index: this.index, seek, playing: this.playing };
  }
}
