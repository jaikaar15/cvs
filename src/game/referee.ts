import { POINTS, type BagState, type GoalDef, type GoalKind, type ScoreBreakdown } from './../types';

function meanZ(b: BagState): number {
  if (b.points.length === 0) return 0;
  let s = 0;
  for (const p of b.points) s += p[2];
  return s / b.points.length;
}

function colorOk(bag: BagState, goal: GoalDef): boolean {
  if (bag.color === 'yellow') return true;
  if (goal.kind === 'L4') return false; // red/blue never score on L4
  return goal.color === 'none' || goal.color === bag.color;
}

function entirelyInFootprint(bag: BagState, g: GoalDef): boolean {
  if (bag.points.length === 0) return false;
  return bag.points.every(
    (p) => p[0] >= g.min[0] && p[0] <= g.max[0] && p[1] >= g.min[1] && p[1] <= g.max[1],
  );
}

/**
 * Is `bag` in contact with goal surface `goalId`, directly or through a chain of
 * strictly lower bags (mean z) that ends at a bag touching the surface? Cycle-safe.
 * The supporting bags themselves need not satisfy robot/colour conditions.
 */
function supported(
  bag: BagState,
  goalId: string,
  byId: Map<string, BagState>,
  zCache: Map<string, number>,
  visited: Set<string>,
): boolean {
  if (visited.has(bag.id)) return false;
  visited.add(bag.id);
  if (bag.goalContacts.includes(goalId)) return true;
  const z = zCache.get(bag.id)!;
  for (const oid of bag.bagContacts) {
    const other = byId.get(oid);
    if (!other || visited.has(oid)) continue;
    if (zCache.get(oid)! < z && supported(other, goalId, byId, zCache, visited)) return true;
  }
  return false;
}

export function scoreBags(bags: BagState[], goals: GoalDef[]): ScoreBreakdown {
  const byKind: Record<GoalKind, number> = { floor: 0, L1: 0, L2: 0, L3: 0, L4: 0 };
  const perBag: ScoreBreakdown['perBag'] = {};
  const byId = new Map<string, BagState>();
  const zCache = new Map<string, number>();
  for (const b of bags) {
    byId.set(b.id, b);
    zCache.set(b.id, meanZ(b));
  }

  for (const bag of bags) {
    let best: { goal: string; kind: GoalKind; pts: number } | null = null;
    if (!bag.touchingRobot) {
      for (const g of goals) {
        const pts = POINTS[g.kind];
        if (best && pts <= best.pts) continue;
        if (!colorOk(bag, g)) continue;
        let ok: boolean;
        if (g.kind === 'floor') ok = entirelyInFootprint(bag, g);
        else if (g.kind === 'L4') ok = !bag.touchingOutside && supported(bag, g.id, byId, zCache, new Set());
        else ok = !bag.touchingOutside && supported(bag, g.id, byId, zCache, new Set());
        if (ok) best = { goal: g.id, kind: g.kind, pts };
      }
    }
    if (best) {
      byKind[best.kind] += best.pts;
      perBag[bag.id] = { goal: best.goal, points: best.pts };
    } else {
      perBag[bag.id] = { goal: null, points: 0 };
    }
  }
  const total = byKind.floor + byKind.L1 + byKind.L2 + byKind.L3 + byKind.L4;
  return { total, byKind, perBag };
}
