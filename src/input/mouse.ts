// Optional mouse turning (Settings > Controls): while the pointer is locked to the 3D view, horizontal mouse
// movement turns the robot. Movement is turned into a stick value that decays quickly when the mouse stops.
export class MouseTurn {
  enabled = false;
  sensitivity = 1;
  private acc = 0;
  private value = 0;
  constructor(private el: HTMLElement) {
    el.addEventListener('click', () => { if (this.enabled && document.pointerLockElement !== el) el.requestPointerLock?.(); });
    document.addEventListener('mousemove', (e) => { if (this.locked()) this.acc += e.movementX; });
  }
  locked() { return this.enabled && document.pointerLockElement === this.el; }
  release() { if (document.pointerLockElement === this.el) document.exitPointerLock?.(); }
  /** Stick-like turn value in [-1, 1] for this frame. */
  read(dt: number): number {
    if (!this.locked()) { this.acc = 0; this.value = 0; return 0; }
    const target = Math.max(-1, Math.min(1, (this.acc / Math.max(dt, 1 / 240)) * 0.0025 * this.sensitivity));
    this.acc = 0;
    this.value += (target - this.value) * Math.min(1, dt * 18);
    return Math.abs(this.value) < 0.02 ? 0 : this.value;
  }
}
