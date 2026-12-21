// Live referee bridge: turns MuJoCo state into BagState[] for scoreBags().
import type { Sim } from '../physics/sim';
import { HELD_BAG_BIT, type BagState, type GoalDef } from '../types';

type GeomRole = { kind: 'bag'; bag: number } | { kind: 'goal'; goal: string } | { kind: 'robot' } | { kind: 'outside' } | { kind: 'other' };

export class LiveReferee {
  private roles: GeomRole[] = [];
  private bagGeoms: number[][] = [];
  private goalZ = new Map<string, number>();

  constructor(private sim: Sim, private goals: GoalDef[]) {
    for (const g of goals) this.goalZ.set(g.id, g.z);
    const { mj, model } = sim;
    const bagIndex = new Map(sim.bags.map((b, i) => [b.id, i]));
    this.bagGeoms = sim.bags.map(() => []);
    for (let gi = 0; gi < model.ngeom; gi++) {
      const name: string = mj.mj_id2name(model, mj.mjtObj.mjOBJ_GEOM.value, gi) ?? '';
      let role: GeomRole = { kind: 'other' };
      if (name.startsWith('bag:')) {
        const id = name.slice(4, name.lastIndexOf(':'));
        const bi = bagIndex.get(id);
        if (bi !== undefined) { role = { kind: 'bag', bag: bi }; this.bagGeoms[bi].push(gi); }
      } else if (name.startsWith('goal:')) role = { kind: 'goal', goal: name.slice(5) };
      else if (name.startsWith('robot')) role = { kind: 'robot' };
      else if (name.startsWith('outside:')) role = { kind: 'outside' };
      this.roles.push(role);
    }
  }

  /** World-space corners of every segment box of a bag (24 points). */
  private bagPoints(bi: number): [number, number, number][] {
    const { model, data } = this.sim;
    const xp = data.geom_xpos, xm = data.geom_xmat, sz = model.geom_size;
    const pts: [number, number, number][] = [];
    for (const g of this.bagGeoms[bi]) {
      if (this.sim.model.geom_type[g] !== 6) continue; // boxes only (seam capsules sit inside the boxes' extent)
      const h = [sz[3 * g], sz[3 * g + 1], sz[3 * g + 2]];
      for (let c = 0; c < 8; c++) {
        const l = [(c & 1 ? 1 : -1) * h[0], (c & 2 ? 1 : -1) * h[1], (c & 4 ? 1 : -1) * h[2]];
        const p: [number, number, number] = [0, 0, 0];
        for (let r = 0; r < 3; r++) p[r] = xp[3 * g + r] + xm[9 * g + 3 * r] * l[0] + xm[9 * g + 3 * r + 1] * l[1] + xm[9 * g + 3 * r + 2] * l[2];
        pts.push(p);
      }
    }
    return pts;
  }

  snapshot(): BagState[] {
    const { sim } = this;
    const types = sim.model.geom_contype;
    const states: BagState[] = sim.bags.map((b, i) => ({
      id: b.id, color: b.color, points: this.bagPoints(i),
      // The grip spring replaces pad contact while the jaws carry a bag.
      touchingRobot: !!(types[this.bagGeoms[i][0]] & HELD_BAG_BIT),
      touchingOutside: false, goalContacts: [], bagContacts: [],
    }));
    const vec = sim.data.contact;
    const n = vec.size();
    for (let k = 0; k < n; k++) {
      const c = vec.get(k)!;
      const a = this.roles[c.geom1], b = this.roles[c.geom2];
      const nz = Math.abs(c.frame[2]), pz = c.pos[2];
      c.delete?.();
      if (!a || !b) continue;
      for (const [x, y] of [[a, b], [b, a]] as const) {
        if (x.kind !== 'bag') continue;
        const s = states[x.bag];
        if (y.kind === 'bag' && y.bag !== x.bag) { if (!s.bagContacts.includes(states[y.bag].id)) s.bagContacts.push(states[y.bag].id); }
        else if (y.kind === 'robot') s.touchingRobot = true;
        else if (y.kind === 'outside') s.touchingOutside = true;
        else if (y.kind === 'goal') {
          // Only resting contact on the horizontal scoring surface counts (pyramid tiers are nested slabs,
          // so a bag on L1 can brush the L2 slab's side; that must not count as L2).
          const gz = this.goalZ.get(y.goal) ?? 0;
          if (nz > 0.7 && Math.abs(pz - gz) < 0.015 && !s.goalContacts.includes(y.goal)) s.goalContacts.push(y.goal);
        }
      }
    }
    vec.delete();
    return states;
  }
}
