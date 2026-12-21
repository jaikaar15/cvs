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
    this.next = Math.max(this.next + 0.04, time + 0.001);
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
