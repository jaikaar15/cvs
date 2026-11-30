export type MatchMode = 'teamwork' | 'driverSkills' | 'autoSkills';
export type MatchPhase = 'idle' | 'countdown' | 'running' | 'ended';
export type LoadZone = 'red' | 'blue';

export const MATCH_DURATION = 60;
export const COUNTDOWN_DURATION = 3;

/** Match loads allowed per zone. Skills: 8 bags (4 red + 4 blue) through the red zone only. Teamwork: 8 per own zone. */
export function loadLimits(mode: MatchMode): Record<LoadZone, number> {
  return mode === 'teamwork' ? { red: 8, blue: 8 } : { red: 8, blue: 0 };
}

export interface MatchEvents {
  onPhase?: (phase: MatchPhase, match: Match) => void;
  onEnd?: (match: Match) => void;
}

export class Match {
  phase: MatchPhase = 'idle';
  paused = false;
  /** seconds of countdown left (while phase === 'countdown') */
  countdownLeft = COUNTDOWN_DURATION;
  /** seconds elapsed in the running phase */
  elapsed = 0;
  readonly duration = MATCH_DURATION;
  loads: Record<LoadZone, number> = { red: 0, blue: 0 };
  private phaseListeners: ((p: MatchPhase, m: Match) => void)[] = [];
  private endListeners: ((m: Match) => void)[] = [];

  constructor(public mode: MatchMode = 'teamwork', events: MatchEvents = {}) {
    if (events.onPhase) this.phaseListeners.push(events.onPhase);
    if (events.onEnd) this.endListeners.push(events.onEnd);
  }

  onPhase(fn: (p: MatchPhase, m: Match) => void): void { this.phaseListeners.push(fn); }
  onEnd(fn: (m: Match) => void): void { this.endListeners.push(fn); }

  get timeRemaining(): number { return Math.max(0, this.duration - this.elapsed); }
  get isRunning(): boolean { return this.phase === 'running' && !this.paused; }

  private setPhase(p: MatchPhase): void {
    this.phase = p;
    for (const fn of this.phaseListeners) fn(p, this);
    if (p === 'ended') for (const fn of this.endListeners) fn(this);
  }

  /** idle -> countdown. No-op in other phases. */
  start(): void {
    if (this.phase !== 'idle') return;
    this.countdownLeft = COUNTDOWN_DURATION;
    this.setPhase('countdown');
  }

  pause(): void { if (this.phase === 'countdown' || this.phase === 'running') this.paused = true; }
  resume(): void { this.paused = false; }

  reset(mode: MatchMode = this.mode): void {
    this.mode = mode;
    this.paused = false;
    this.elapsed = 0;
    this.countdownLeft = COUNTDOWN_DURATION;
    this.loads = { red: 0, blue: 0 };
    this.setPhase('idle');
  }

  tick(dt: number): void {
    if (this.paused || dt <= 0) return;
    if (this.phase === 'countdown') {
      this.countdownLeft -= dt;
      if (this.countdownLeft <= 0) {
        const carry = -this.countdownLeft;
        this.countdownLeft = 0;
        this.elapsed = 0;
        this.setPhase('running');
        if (carry > 0) this.tick(carry);
      }
    } else if (this.phase === 'running') {
      this.elapsed += dt;
      if (this.elapsed >= this.duration) {
        this.elapsed = this.duration;
        this.setPhase('ended');
      }
    }
  }

  loadsRemaining(zone: LoadZone): number {
    return Math.max(0, loadLimits(this.mode)[zone] - this.loads[zone]);
  }

  /** Only one bag may be in a load zone at a time; matches only load while running. */
  canLoad(zoneBusy: boolean, zone: LoadZone = 'red'): boolean {
    return this.isRunning && !zoneBusy && this.loadsRemaining(zone) > 0;
  }

  /** Consumes a match load if allowed. Returns true on success. */
  tryLoad(zone: LoadZone, zoneBusy: boolean): boolean {
    if (!this.canLoad(zoneBusy, zone)) return false;
    this.loads[zone]++;
    return true;
  }

  /** Colour of the next bag to load (skills: alternates red/blue starting red; teamwork: zone colour). */
  nextLoadColor(zone: LoadZone): 'red' | 'blue' {
    if (this.mode === 'teamwork') return zone;
    return this.loads[zone] % 2 === 0 ? 'red' : 'blue';
  }
}
