// Match loads (Game Manual v2.1 SG7, RSC3/RSC4).
// MuJoCo can't add bodies mid-match, so every match-load bag exists from the start, parked on a table outside the
// field beside its driver station. The loader moves the next one into the Load Zone when the rules allow:
//   - only one bag may touch a Load Zone at a time (SG7.c)
//   - the bag is placed on the Floor, entirely inside the zone, and stationary (SG7.b, SG7.g)
//   - we also wait for robots to be clear of the zone so a bag never lands on a robot
// A bag that leaves the field is never re-introduced (SG4): only parked bags are in the queues.
import { IN, type BagColor } from '../types';
import { BAG, bagBodies } from '../physics/bag';
import type { BagSpawn, Sim } from '../physics/sim';
import { LOAD_ZONES, PERIMETER_OUT_X } from './field';
import type { LoaderMode, Team } from '../modes/setup';

const PERIM_OUT = PERIMETER_OUT_X;
/** Driver-station tables just outside the short walls, next to each Load Zone. */
export const LOAD_TABLES: Record<Team, { min: [number, number]; max: [number, number]; z: number }> = {
  red: { min: [PERIM_OUT + 1.5 * IN, 12 * IN], max: [PERIM_OUT + 9.5 * IN, 35 * IN], z: 3 * IN },
  blue: { min: [-PERIM_OUT - 9.5 * IN, -35 * IN], max: [-PERIM_OUT - 1.5 * IN, -12 * IN], z: 3 * IN },
};

/** MJCF for the two tables. Named `outside:` so a bag touching them counts as outside the field. */
export function loadTablesMjcf(): string {
  return (['red', 'blue'] as Team[]).map((t) => {
    const T = LOAD_TABLES[t];
    const cx = (T.min[0] + T.max[0]) / 2, cy = (T.min[1] + T.max[1]) / 2;
    const hx = (T.max[0] - T.min[0]) / 2, hy = (T.max[1] - T.min[1]) / 2;
    return `<geom name="outside:table-${t}" type="box" pos="${cx} ${cy} ${T.z / 2}" size="${hx} ${hy} ${T.z / 2}" rgba=".2 .21 .23 1" friction="0.9"/>`;
  }).join('\n');
}

/** Parking spots on a table, with the bag's long axis along X. */
export function parkedSpawns(team: Team, colours: BagColor[], idPrefix: string): BagSpawn[] {
  const T = LOAD_TABLES[team];
  const cols = 2, dx = (T.max[0] - T.min[0]) / cols, dy = 3.7 * IN;
  return colours.map((color, k) => {
    const c = k % cols, r = Math.floor(k / cols);
    const y = team === 'red' ? T.max[1] - 2.2 * IN - r * dy : T.min[1] + 2.2 * IN + r * dy;
    return { id: `${idPrefix}${k + 1}`, color, x: T.min[0] + dx * (c + 0.5), y, z: T.z + BAG.thick / 2, yawDeg: 0 };
  });
}

/** Where the loader puts a bag: centred in the zone, long axis along the zone's long side (Y). */
export function zoneDropPose(team: Team) {
  const Z = LOAD_ZONES[team];
  return { x: (Z.min[0] + Z.max[0]) / 2, y: (Z.min[1] + Z.max[1]) / 2, z: BAG.thick / 2 + 0.001, yawDeg: 90 };
}

const DELAY: Record<LoaderMode, number> = { realistic: 1.2, instant: 0.15, manual: 0 };

export interface LoaderOptions {
  mode: LoaderMode;
  /** bag ids in loading order per zone (empty = zone unused) */
  queues: Record<Team, string[]>;
}

export class AutoLoader {
  readonly mode: LoaderMode;
  private queues: Record<Team, string[]>;
  private used: Record<Team, number> = { red: 0, blue: 0 };
  private clearFor: Record<Team, number> = { red: 0, blue: 0 };
  private manualRequest: Record<Team, boolean> = { red: false, blue: false };
  private bagGeoms = new Map<string, number[]>();
  private robotGeoms: number[] = [];
  private parked = new Map<string, { masks: [number, number, number][]; supports: [number, number][] }>();

  constructor(private sim: Sim, opts: LoaderOptions) {
    this.mode = opts.mode;
    this.queues = { red: [...opts.queues.red], blue: [...opts.queues.blue] };
    const { mj, model } = sim;
    for (let g = 0; g < model.ngeom; g++) {
      const name: string = mj.mj_id2name(model, mj.mjtObj.mjOBJ_GEOM.value, g) ?? '';
      if (name.startsWith('bag:')) {
        const id = name.slice(4, name.lastIndexOf(':'));
        if (!this.bagGeoms.has(id)) this.bagGeoms.set(id, []);
        this.bagGeoms.get(id)!.push(g);
      } else if (name.startsWith('robot')) this.robotGeoms.push(g);
    }
    // Off-field reserves have no dynamics until the loader places them. Support
    // each segment's weight at its centre of mass instead of solving hundreds
    // of contacts on the two driver tables at every 2 ms physics step.
    const gravity = model.opt.gravity[2];
    for (const team of ['red', 'blue'] as const) {
      const table = LOAD_TABLES[team];
      for (const id of this.queues[team]) {
        const index = sim.bags.findIndex(bag => bag.id === id);
        const bodies = sim.bagBodyIds[index];
        if (!bodies || this.parked.has(id)) continue;
        const p = 3 * bodies[0], pos = sim.data.xpos;
        if (pos[p] < table.min[0] || pos[p] > table.max[0] || pos[p + 1] < table.min[1] || pos[p + 1] > table.max[1]
            || Math.abs(pos[p + 2] - table.z - BAG.thick / 2) > 1e-6) continue;
        const masks: [number, number, number][] = [];
        for (const g of this.bagGeoms.get(id)!) {
          masks.push([g, model.geom_contype[g], model.geom_conaffinity[g]]);
          model.geom_contype[g] = model.geom_conaffinity[g] = 0;
        }
        const supports: [number, number][] = [];
        for (const b of bodies) {
          const weight = -gravity * model.body_mass[b];
          sim.data.xfrc_applied[6 * b + 2] += weight;
          supports.push([6 * b + 2, weight]);
        }
        this.parked.set(id, { masks, supports });
      }
    }
    if (this.parked.size) mj.mj_forward(model, sim.data);
  }

  loadsLeft(team: Team) { return this.queues[team].length; }
  /** Practice: hand the loader another bag for this zone. */
  enqueue(team: Team, id: string) { if (!this.queues[team].includes(id)) this.queues[team].push(id); }
  loadsUsed(team: Team) { return this.used[team]; }
  /** a zone with loads left is "busy" while waiting for it to clear or for the loader's hand */
  busy(team: Team) { return this.queues[team].length > 0 && (this.zoneHasBag(team) || this.zoneHasRobot(team)); }
  /** Manual mode: load into this zone now (if allowed). Returns false if the zone isn't clear / nothing left. */
  request(team: Team): boolean {
    if (!this.queues[team].length || this.zoneHasBag(team) || this.zoneHasRobot(team)) return false;
    this.manualRequest[team] = true;
    return true;
  }

  /** Call once per frame while the match is running. Returns ids of bags loaded this frame. */
  update(dt: number): string[] {
    const loaded: string[] = [];
    for (const team of ['red', 'blue'] as Team[]) {
      if (!this.queues[team].length) continue;
      const clear = !this.zoneHasBag(team) && !this.zoneHasRobot(team);
      this.clearFor[team] = clear ? this.clearFor[team] + dt : 0;
      const ready = this.mode === 'manual' ? this.manualRequest[team] && clear : clear && this.clearFor[team] >= DELAY[this.mode];
      if (!ready) continue;
      this.manualRequest[team] = false;
      this.clearFor[team] = 0;
      const id = this.queues[team].shift()!;
      this.place(id, zoneDropPose(team));
      this.used[team]++;
      loaded.push(id);
    }
    return loaded;
  }

  /** Teleport a bag to a pose, flat and at rest. */
  place(id: string, pose: { x: number; y: number; z: number; yawDeg: number }) {
    const { mj, model, data } = this.sim;
    const parked = this.parked.get(id);
    if (parked) {
      for (const [g, type, affinity] of parked.masks) {
        model.geom_contype[g] = type;
        model.geom_conaffinity[g] = affinity;
      }
      for (const [k, weight] of parked.supports) data.xfrc_applied[k] -= weight;
      this.parked.delete(id);
    }
    const [centre, plus, minus] = bagBodies(id).map((n) => mj.mj_name2id(model, mj.mjtObj.mjOBJ_BODY.value, n));
    const j = model.body_jntadr[centre];
    const q = model.jnt_qposadr[j], v = model.jnt_dofadr[j];
    const h = (pose.yawDeg * Math.PI) / 360;
    data.qpos.set([pose.x, pose.y, pose.z, Math.cos(h), 0, 0, Math.sin(h)], q);
    data.qvel.fill(0, v, v + 6);
    for (const b of [plus, minus]) {
      const jj = model.body_jntadr[b];
      data.qpos[model.jnt_qposadr[jj]] = 0;
      data.qvel[model.jnt_dofadr[jj]] = 0;
    }
    mj.mj_forward(model, data);
  }

  /** Any bag geom (other than parked ones) overlapping the zone's footprint, up to 6 in high. SG7.c */
  zoneHasBag(team: Team): boolean {
    const Z = LOAD_ZONES[team];
    const { model, data } = this.sim;
    const positions = data.geom_xpos, radii = model.geom_rbound;
    for (const [id, geoms] of this.bagGeoms) {
      if (this.parked.has(id)) continue;
      for (const g of geoms) {
        const x = positions[3 * g], y = positions[3 * g + 1], z = positions[3 * g + 2];
        const r = radii[g] * 0.6;
        if (z < 6 * IN && x + r > Z.min[0] && x - r < Z.max[0] && y + r > Z.min[1] && y - r < Z.max[1]) return true;
      }
    }
    return false;
  }

  /** Any robot geom's bounding sphere overlapping the zone footprint. */
  zoneHasRobot(team: Team): boolean {
    const Z = LOAD_ZONES[team];
    const { model, data } = this.sim;
    const positions = data.geom_xpos, radii = model.geom_rbound;
    for (const g of this.robotGeoms) {
      const x = positions[3 * g], y = positions[3 * g + 1];
      const r = radii[g];
      if (x + r > Z.min[0] && x - r < Z.max[0] && y + r > Z.min[1] && y - r < Z.max[1]) return true;
    }
    return false;
  }
}
