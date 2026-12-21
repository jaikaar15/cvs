import type { MatchLiveState } from '../modes/setup';
import type { RuleWarning } from '../game/rules';
import type { Cue } from './sound';
import { WarningDeduper } from './format';

/** Debounce both edges. A brief loss of contact must not re-arm a cue. */
class StableValue {
  private pending = 0;
  private since = 0;
  value = 0;

  constructor(private rise: number, private fall: number) {}

  seed(value: number) { this.value = this.pending = value; }

  rose(value: number, now: number): boolean {
    if (value !== this.pending) {
      this.pending = value;
      this.since = now;
    }
    if (value === this.value) return false;
    const rising = value > this.value;
    if (now - this.since < (rising ? this.rise : this.fall)) return false;
    this.value = value;
    return rising;
  }
}

interface Output {
  cue(cue: Cue): void;
  flash(text: string): void;
  count(text: string): void;
  toast(warning: RuleWarning): void;
}

/** One instance per match. Use simulation seconds so pause, replay and time
 * spent rendering a frozen snapshot cannot advance a pending contact. */
export class HudFeedback {
  private warnings = new WarningDeduper();
  private phase?: MatchLiveState['phase'];
  private lastCount = '';
  private lastTime?: number;
  private red = Infinity;
  private blue = Infinity;
  private nextLoad = 0;
  private nextWarning = 0;
  private nextScore = 0;
  private score = new StableValue(.18, .4);
  private goal = new StableValue(.18, .18);
  // The rules monitor samples possession every 250 ms. Wait for a second
  // sample in each direction to reject a single bad reading.
  private possession = new StableValue(.28, .35);

  constructor(private out: Output) {}

  get scored() { return !!this.goal.value; }

  update(s: MatchLiveState, slot: number, clockText: string, onTarget: boolean) {
    const { phase, elapsed: now, timeRemaining, loadsLeft } = s;
    const resuming = s.resumeIn > 0;
    const running = phase === 'running' && !s.paused && !resuming;
    const count = phase === 'countdown' ? clockText
      : resuming ? String(Math.min(3, Math.max(1, Math.ceil(s.resumeIn - 1e-6)))) : '';
    if (count !== this.lastCount) {
      this.out.count(count);
      if (count && !s.paused) this.out.cue('countdown');
      else if (!count && running) {
        this.out.flash('GO!');
        this.out.cue('go');
      }
      this.lastCount = count;
    }
    if (phase === 'settling' && this.phase === 'running') {
      this.out.flash(timeRemaining <= .05 ? 'TIME!' : 'STOPPED');
      this.out.cue('end');
    }

    const held = Number(!!s.held?.[slot]);
    const score = s.score?.total ?? 0;
    if (!this.phase || phase === 'countdown' || phase === 'idle') this.score.seed(score);
    if (!running || !this.phase) this.possession.seed(held);
    if (running) {
      if (!s.practice && this.lastTime !== undefined && this.lastTime > 15 && timeRemaining <= 15 && timeRemaining > 0) {
        this.out.cue('endgame');
      }
      this.lastTime = timeRemaining;
      this.goal.rose(Number(onTarget), now);
      if (this.score.rose(score, now) && now >= this.nextScore) {
        this.out.cue('score');
        this.nextScore = now + .5;
      }
      // The first monitor sample establishes any preloaded bag.
      if (now < .35) this.possession.seed(held);
      if (this.possession.rose(held, now)) this.out.cue('pickup');

      if (this.phase && (loadsLeft.red < this.red || loadsLeft.blue < this.blue) && now >= this.nextLoad) {
        this.out.cue('load');
        this.nextLoad = now + .12;
      }
      const warnings = this.warnings.next(s.warnings, now * 1000);
      for (const warning of warnings) this.out.toast(warning);
      if (warnings.length && now >= this.nextWarning) {
        this.out.cue('warning');
        this.nextWarning = now + .65;
      }
    }
    this.red = loadsLeft.red;
    this.blue = loadsLeft.blue;
    this.phase = phase;
  }
}
