import { emptyInput } from '../input/keyboard';
import { type BagColor, type DriverInput } from '../types';
import type { AiDifficulty } from '../modes/setup';
import { distance, route, type Point } from './navigation';
import trained from './flopPolicy.json';

export interface FlopPolicy {
  turnGain: number;
  speed: number;
  approach: number;
}
export interface PartnerBag {
  id: string;
  color: BagColor;
  position: Point;
  height: number;
  scored: boolean;
}
export interface PartnerState {
  position: Point;
  heading: number;
  partner: Point;
  bags: PartnerBag[];
  held: BagColor | undefined;
  armAngle: number;
  elapsed: number;
}
const profile = {
  rookie: { speed: 0.62, refresh: 0.75, candidates: 2 },
  regular: { speed: 0.80, refresh: 0.42, candidates: 5 },
  world: { speed: 1, refresh: 0.25, candidates: 8 },
};
const wrap = (r: number) => Math.atan2(Math.sin(r), Math.cos(r));
const clamp = (v: number, limit: number) => Math.max(-limit, Math.min(limit, v));
const angleTo = (a: Point, b: Point) => Math.atan2(b[1] - a[1], b[0] - a[0]);
const offset = (p: Point, yaw: number, d: number): Point => [p[0] + d * Math.cos(yaw), p[1] + d * Math.sin(yaw)];

export class FlopPartner {
  private target: string | undefined;
  private path: Point[] = [];
  private destination: Point | undefined;
  private refreshAt = 0;
  private releaseUntil = 0;
  private reverseUntil = 0;
  private lastMove: { point: Point; heading: number; time: number } | undefined;
  private skipped = new Map<string, number>();
  private claimUntil = 0;
  private nextLoadRequest = 0;
  private delivery: { point: Point; yaw: number; arm: number; points: number } | undefined;
  private atDelivery = false;
  private difficulty: typeof profile.regular;
  private policy: FlopPolicy;

  constructor(difficulty: AiDifficulty = 'regular', policy: FlopPolicy = trained) {
    this.difficulty = profile[difficulty];
    this.policy = policy;
  }

  private steer(input: DriverInput, error: number, speed: number) {
    input.leftX = -clamp(error * this.policy.turnGain, 0.85) * this.difficulty.speed;
    input.leftY = Math.abs(error) > 1.05 ? 0 : speed * Math.cos(error) ** 2 * this.difficulty.speed;
  }

  private navigate(input: DriverInput, s: PartnerState, destination: Point): boolean {
    if (distance(s.position, destination) < 1.8) return true;
    if (!this.destination || distance(this.destination, destination) > 2 || s.elapsed >= this.refreshAt) {
      this.path = route(s.position, destination, s.partner);
      this.destination = destination;
      this.refreshAt = s.elapsed + this.difficulty.refresh;
    }
    while (this.path.length > 1 && distance(s.position, this.path[0]) < 2.2) this.path.shift();
    if (this.path.length) {
      const next = this.path[Math.min(2, this.path.length - 1)];
      const remaining = distance(s.position, destination);
      this.steer(input, wrap(angleTo(s.position, next) - s.heading), Math.min(this.policy.speed, 0.22 + remaining / 20));
    }
    return false;
  }

  step(s: PartnerState): DriverInput {
    const input = emptyInput();
    if (distance(s.position, s.partner) < 15) return input;
    if (s.elapsed < this.releaseUntil) { input.lDown = true; return input; }
    if (s.elapsed < this.reverseUntil) { input.leftY = -0.28; return input; }

    if (s.held) {
      if (!this.atDelivery && s.armAngle > 0.05) { input.rDown = true; return input; }
      if (!this.delivery) {
        const signs = s.held === 'yellow' ? [-1, 1] : [s.held === 'red' ? -1 : 1];
        const candidates = signs.flatMap(sign => {
          const yaw = sign > 0 ? 0 : Math.PI;
          return [
            // A raised Flop cannot pass under the rail on the way to an L1 approach.
            ...(sign * s.position[0] > 15 && -sign * s.position[1] > 16
              ? [{ point: [sign * 19, -sign * 26] as Point, yaw, arm: 0.48, points: 3 }] : []),
            ...[-9, -2, 5, 12].map(y => ({ point: [sign * 34, y] as Point, yaw, arm: 0.29, points: 1 })),
          ];
        });
        const ranked = candidates.map(candidate => {
          const [x, y] = candidate.point;
          const traffic = s.bags.filter(b => b.height < 2 && Math.abs(b.position[1] - y) < 5
            && Math.abs(b.position[0] - x - Math.sign(x) * 6) < 7).length;
          const path = route(s.position, candidate.point, s.partner);
          const time = 4 + path.length / 12 + traffic * 2 + (candidate.points > 1 ? 1 : 0);
          return { candidate, utility: path.length || distance(s.position, candidate.point) < 2.6 ? candidate.points / time : 0 };
        }).sort((a, b) => b.utility - a.utility);
        this.delivery = ranked.find(r => r.utility > 0)?.candidate;
      }
      const delivery = this.delivery;
      if (!delivery) return input;
      this.atDelivery ||= distance(s.position, delivery.point) < (delivery.points > 1 ? 1.8 : 2.6) || this.navigate(input, s, delivery.point);
      if (this.atDelivery) {
        const error = wrap(delivery.yaw - s.heading);
        if (Math.abs(error) > 0.17) this.steer(input, error, 0);
        else if (s.armAngle < delivery.arm) input.rUp = true;
        else if (delivery.points > 1 && Math.abs(s.position[0]) < 21.5) input.leftY = 0.52;
        else {
          this.releaseUntil = s.elapsed + 0.65;
          this.reverseUntil = this.releaseUntil + 0.35;
          input.lDown = true;
          this.target = undefined;
        }
      }
    } else {
      this.delivery = undefined;
      this.atDelivery = false;
      if (s.armAngle > 0.025) { input.rDown = true; return input; }
      const eligible = (b: PartnerBag) => !b.scored && b.height < 1.6
        && Math.abs(b.position[0]) < 47 && Math.abs(b.position[1]) < 35
        && !(b.position[0] > 36 && b.position[1] > 13)
        && distance(b.position, s.partner) > 13 && (this.skipped.get(b.id) ?? 0) <= s.elapsed;
      let bag = s.bags.find(b => b.id === this.target && eligible(b));
      if (bag && s.elapsed > this.claimUntil) {
        this.skipped.set(bag.id, s.elapsed + 5);
        bag = undefined;
      }
      if (!bag) {
        const cost = (b: PartnerBag) => distance(s.position, b.position) + Math.abs((b.color === 'red' ? -34 : 34) - b.position[0]) * 0.42;
        const options = s.bags.filter(eligible).sort((a, b) => cost(a) - cost(b)).slice(0, this.difficulty.candidates);
        bag = options.find(b => {
          const heading = angleTo(s.position, b.position);
          return route(s.position, offset(b.position, heading, -9), s.partner).length;
        });
        this.target = bag?.id;
        this.claimUntil = s.elapsed + 7;
      }
      if (!bag) { input.matchLoad = true; return input; }
      const heading = angleTo(s.position, bag.position);
      const d = distance(s.position, bag.position);
      if (d < 14) {
        const error = wrap(heading - s.heading);
        this.steer(input, error, this.policy.approach);
        input.lUp = Math.abs(error) < 0.65;
      } else {
        this.navigate(input, s, offset(bag.position, heading, -9));
      }
      if (s.elapsed > this.nextLoadRequest) {
        input.matchLoad = true;
        this.nextLoadRequest = s.elapsed + 0.5;
      }
    }

    if (!this.lastMove || distance(s.position, this.lastMove.point) > 2 || Math.abs(wrap(s.heading - this.lastMove.heading)) > 0.3) {
      this.lastMove = { point: s.position, heading: s.heading, time: s.elapsed };
    } else if (s.elapsed - this.lastMove.time > 1.1 && Math.abs(input.leftY) + Math.abs(input.leftX) > 0.1) {
      this.reverseUntil = s.elapsed + 0.45;
      this.lastMove = undefined;
      this.destination = undefined;
      this.delivery = undefined;
      this.atDelivery = false;
      if (this.target && !s.held) {
        this.skipped.set(this.target, s.elapsed + 4);
        this.target = undefined;
      }
    }
    return input;
  }
}
