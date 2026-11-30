import { GOALS, LOAD_ZONES } from '../game/field';
import { IN } from '../types';

export type Point = readonly [number, number];
export const distance = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const WIDTH = 83, HEIGHT = 59;
const index = (p: Point) =>
  Math.max(0, Math.min(WIDTH - 1, Math.round(p[0]) + 41))
  + WIDTH * Math.max(0, Math.min(HEIGHT - 1, Math.round(p[1]) + 29));
const point = (i: number): Point => [i % WIDTH - 41, Math.floor(i / WIDTH) - 29];
const steps = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]] as const;

const obstacles = [...GOALS.filter(g => g.kind === 'L1'), LOAD_ZONES.red];
const fixed = Uint8Array.from({ length: WIDTH * HEIGHT }, (_, i) => {
  const [x, y] = point(i);
  return Number(obstacles.some(({ min, max }) =>
    x >= min[0] / IN - 7 && x <= max[0] / IN + 7 && y >= min[1] / IN - 7 && y <= max[1] / IN + 7)
    || [[12, 6], [-12, -6], [-12, 35], [12, -35], [-12, 6], [12, -6]].some(p => Math.hypot(x - p[0], y - p[1]) < 9));
});

export function route(start: Point, end: Point, partner: Point): Point[] {
  const from = index(start), to = index(end);
  const blocked = (i: number) => i !== from && (fixed[i] || distance(point(i), partner) < 13);
  if (blocked(to)) return [];
  // A turn or contact can carry the chassis inside the inflated clearance.
  // Rejoin the grid at the nearest clear cell before resuming the route.
  if (fixed[from]) {
    let exit: Point | undefined;
    let nearest = Infinity;
    for (let i = 0; i < fixed.length; i++) {
      if (blocked(i)) continue;
      const p = point(i), d = distance(start, p);
      if (d < nearest) { exit = p; nearest = d; }
    }
    return exit ? [exit] : [];
  }
  const scores = new Float64Array(fixed.length).fill(Infinity);
  const cameFrom = new Int32Array(fixed.length).fill(-1);
  const closed = new Uint8Array(fixed.length);
  const queue = [{ i: from, cost: 0 }];
  scores[from] = 0;
  while (queue.length) {
    let best = 0;
    for (let i = 1; i < queue.length; i++) if (queue[i].cost < queue[best].cost) best = i;
    const at = queue[best].i;
    queue[best] = queue[queue.length - 1];
    queue.pop();
    if (closed[at]) continue;
    if (at === to) {
      const path: Point[] = [point(to)];
      for (let n = cameFrom[to]; n !== -1 && n !== from; n = cameFrom[n]) path.push(point(n));
      return path.reverse();
    }
    closed[at] = 1;
    const p = point(at);
    for (const [dx, dy] of steps) {
      const next: Point = [p[0] + dx, p[1] + dy];
      if (next[0] < -41 || next[0] > 41 || next[1] < -29 || next[1] > 29) continue;
      const n = index(next);
      if (closed[n] || blocked(n)) continue;
      if (dx && dy && (blocked(index([next[0], p[1]])) || blocked(index([p[0], next[1]])))) continue;
      const score = scores[at] + Math.hypot(dx, dy);
      if (score >= scores[n]) continue;
      scores[n] = score;
      cameFrom[n] = at;
      queue.push({ i: n, cost: score + distance(next, point(to)) });
    }
  }
  return [];
}
