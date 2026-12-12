import { describe, it, expect } from 'vitest';
import loadMujoco from '@mujoco/mujoco';
import { IN, FIELD } from '../src/types';
import { GOALS, BAG_STARTS, LOAD_ZONES, ROBOT_STARTS, fieldMjcfParts, buildFieldMeshes } from '../src/game/field';
import { SKILLS_BAG_STARTS, SKILLS_ROBOT_START, SKILLS_OFF_FIELD, SKILLS_NOTES } from '../src/game/field';

const HL = FIELD.length / 2 + 1e-6;
const HW = FIELD.width / 2 + 1e-6;
const inside = (x: number, y: number) => Math.abs(x) <= HL && Math.abs(y) <= HW;

describe('field geometry', () => {
  it('has all goals inside the field', () => {
    for (const g of GOALS) {
      expect(inside(g.min[0], g.min[1]), g.id).toBe(true);
      expect(inside(g.max[0], g.max[1]), g.id).toBe(true);
      expect(g.max[0]).toBeGreaterThan(g.min[0]);
      expect(g.max[1]).toBeGreaterThan(g.min[1]);
    }
  });

  it('has 2 of each goal kind with sensible colours', () => {
    const count = (k: string, c?: string) => GOALS.filter((g) => g.kind === k && (!c || g.color === c)).length;
    for (const k of ['floor', 'L1', 'L2', 'L3']) {
      expect(count(k), k).toBe(2);
      expect(count(k, 'red'), k + ' red').toBe(1);
      expect(count(k, 'blue'), k + ' blue').toBe(1);
    }
    expect(count('L4')).toBe(2);
    expect(count('L4', 'none')).toBe(2);
    expect(new Set(GOALS.map((g) => g.id)).size).toBe(GOALS.length);
  });

  it('puts L4 tops at 24 in and tier heights per Appendix A', () => {
    for (const g of GOALS.filter((g) => g.kind === 'L4')) expect(g.z).toBeCloseTo(24 * IN, 6);
    const z = (id: string) => GOALS.find((g) => g.id === id)!.z / IN;
    expect(z('red-L1')).toBeCloseTo(2.5);
    expect(z('red-L2')).toBeCloseTo(5);
    expect(z('blue-L3')).toBeCloseTo(8);
  });

  it('has the right bag counts and all on the field', () => {
    const c = (col: string) => BAG_STARTS.filter((b) => b.color === col).length;
    expect(c('red')).toBe(8);
    expect(c('blue')).toBe(8);
    expect(c('yellow')).toBe(4);
    expect(new Set(BAG_STARTS.map((b) => b.id)).size).toBe(20);
    for (const b of BAG_STARTS) expect(inside(Math.abs(b.x) + 2 * IN, Math.abs(b.y) + 2 * IN), b.id).toBe(true);
  });

  it('keeps load zones, robot starts inside the field', () => {
    for (const z of Object.values(LOAD_ZONES)) {
      expect(inside(z.min[0], z.min[1]) && inside(z.max[0], z.max[1])).toBe(true);
    }
    for (const r of Object.values(ROBOT_STARTS)) {
      const hx = r.size[1] / 2, hy = r.size[0] / 2; // yaw is +-90
      expect(inside(r.x - hx, r.y - hy) && inside(r.x + hx, r.y + hy)).toBe(true);
    }
  });

  it('builds three.js meshes', () => {
    const g = buildFieldMeshes();
    expect(g.children.length).toBeGreaterThan(30);
    expect(g.getObjectByName('goal:red-L2')).toBeTruthy();
  });
});

describe('Robot Skills setup (RSC3, Figure RSC3-1)', () => {
  // Bag footprint 4 x 3 in. At yaw 90 the 4 in long axis lies along world Y.
  const bagRect = (b: { x: number; y: number; yawDeg: number }) => {
    const along = Math.abs(Math.cos((b.yawDeg * Math.PI) / 180)) > 0.5;
    const hx = (along ? 2 : 1.5) * IN, hy = (along ? 1.5 : 2) * IN;
    return { min: [b.x - hx, b.y - hy], max: [b.x + hx, b.y + hy] };
  };
  const overlap = (a: { min: number[]; max: number[] }, b: { min: number[]; max: number[] }) =>
    a.min[0] < b.max[0] && b.min[0] < a.max[0] && a.min[1] < b.max[1] && b.min[1] < a.max[1];

  it('has 8 red, 8 blue, 4 yellow field bags with unique skills ids', () => {
    const c = (col: string) => SKILLS_BAG_STARTS.filter((b) => b.color === col).length;
    expect(c('red')).toBe(8);
    expect(c('blue')).toBe(8);
    expect(c('yellow')).toBe(4);
    expect(SKILLS_BAG_STARTS.length).toBe(20);
    expect(new Set(SKILLS_BAG_STARTS.map((b) => b.id)).size).toBe(20);
    for (const b of SKILLS_BAG_STARTS) expect(b.id).toMatch(/^skills-(red|blue|yellow)-\d+$/);
  });

  it('puts every skills bag fully inside the field', () => {
    for (const b of SKILLS_BAG_STARTS) {
      const r = bagRect(b);
      expect(inside(r.min[0], r.min[1]) && inside(r.max[0], r.max[1]), b.id).toBe(true);
    }
  });

  it('starts no bag on a goal (the figure shows none on goals)', () => {
    for (const b of SKILLS_BAG_STARTS) {
      for (const g of GOALS) expect(overlap(bagRect(b), g), `${b.id} vs ${g.id}`).toBe(false);
    }
  });

  it('matches the Teamwork positions (figure cross-check) at 1 in grid points', () => {
    for (const s of SKILLS_BAG_STARTS) {
      const t = BAG_STARTS.find((b) => b.id === s.id.replace(/^skills-/, ''))!;
      expect(t, s.id).toBeTruthy();
      expect(t.color).toBe(s.color);
      expect(s.x).toBeCloseTo(t.x, 9);
      expect(s.y).toBeCloseTo(t.y, 9);
      expect(s.yawDeg).toBe(t.yawDeg);
      expect(Math.abs(s.x / IN - Math.round(s.x / IN))).toBeLessThan(1e-9);
      expect(Math.abs(s.y / IN - Math.round(s.y / IN))).toBeLessThan(1e-9);
    }
  });

  it('records 4 red + 4 blue loads and a yellow preload in the red Driver Station', () => {
    expect(SKILLS_OFF_FIELD.driverStation).toBe('red');
    expect(SKILLS_OFF_FIELD.matchLoads).toEqual({ red: 4, blue: 4 });
    expect(SKILLS_OFF_FIELD.preload).toEqual({ color: 'yellow', count: 1 });
    expect(SKILLS_NOTES).toMatch(/RSC3/);
    expect(SKILLS_NOTES).toMatch(/UNVERIFIED/);
  });

  it('starts the robot inside the field, 11 x 20 in, on the wall shared with the red pyramid', () => {
    const r = SKILLS_ROBOT_START;
    expect(r.size[0]).toBeLessThanOrEqual(20 * IN + 1e-9);
    expect(r.size[1]).toBeLessThanOrEqual(11 * IN + 1e-9);
    const rad = (r.yawDeg * Math.PI) / 180;
    const hx = (Math.abs(Math.cos(rad)) * r.size[0] + Math.abs(Math.sin(rad)) * r.size[1]) / 2;
    const hy = (Math.abs(Math.sin(rad)) * r.size[0] + Math.abs(Math.cos(rad)) * r.size[1]) / 2;
    const fp = { min: [r.x - hx, r.y - hy], max: [r.x + hx, r.y + hy] };
    expect(inside(fp.min[0], fp.min[1]) && inside(fp.max[0], fp.max[1])).toBe(true);
    // touches the +Y wall, which is the wall the red pyramid sits on
    const redL1 = GOALS.find((g) => g.id === 'red-L1')!;
    expect(redL1.max[1]).toBeCloseTo(FIELD.width / 2, 9);
    expect(fp.max[1]).toBeGreaterThan(FIELD.width / 2 - 0.01);
    // same spot as Team 2 in Teamwork, and clear of every starting bag and goal
    expect(r.x).toBeCloseTo(ROBOT_STARTS.blue.x, 9);
    expect(r.y).toBeCloseTo(ROBOT_STARTS.blue.y, 9);
    for (const b of SKILLS_BAG_STARTS) expect(overlap(bagRect(b), fp), b.id).toBe(false);
    for (const g of GOALS) expect(overlap(g, fp), g.id).toBe(false);
  });
});

describe('fieldMjcf', () => {
  it('compiles in MuJoCo with goal geoms named goal:<id>', async () => {
    const mj = await loadMujoco();
    const { assets, body } = fieldMjcfParts();
    const xml = `<mujoco>${assets}<worldbody>\n${body}\n</worldbody></mujoco>`;
    const model = mj.MjModel.from_xml_string(xml);
    expect(model.ngeom).toBeGreaterThan(30);
    for (const g of GOALS.filter((g) => g.kind !== 'floor')) {
      expect(xml, g.id).toContain(`name="goal:${g.id}"`);
    }
    model.delete();
  });
});

it('leaves A-frame openings clear but retains real beam and hub contacts on both walls', async () => {
  const mj = await loadMujoco();
  const { assets, body } = fieldMjcfParts();
  const model = mj.MjModel.from_xml_string(`<mujoco>${assets}<worldbody>${body}
    <body name="probe"><freejoint/><geom name="probe" type="sphere" size="${.1 * IN}" mass=".01"/></body>
    </worldbody></mujoco>`);
  const data = new mj.MjData(model);
  try {
    for (const sign of [1, -1]) {
      const contactAt = (x: number, z: number) => {
        data.qpos.set([sign * (-12 + x) * IN, sign * 35.5 * IN, z * IN, 1, 0, 0, 0]);
        mj.mj_forward(model, data);
        const names: string[] = [], list = data.contact;
        for (let i = 0; i < list.size(); i++) {
          const c = list.get(i)!;
          for (const id of [c.geom1, c.geom2]) {
            const name = mj.mj_id2name(model, mj.mjtObj.mjOBJ_GEOM.value, id) ?? '';
            if (name.includes('wall-structure')) names.push(name);
          }
          c.delete?.();
        }
        list.delete?.();
        return names;
      };
      expect(contactAt(2.8, 4), 'outside the sloping leg').toEqual([]);
      expect(contactAt(.8, 3), 'open space between leg and centre brace').toEqual([]);
      expect(contactAt(1.625, 3.25), 'diagonal leg').not.toEqual([]);
      expect(contactAt(0, 3), 'centre brace').not.toEqual([]);
      expect(contactAt(.4, 6.25), 'rail hub').not.toEqual([]);
    }
  } finally { data.delete(); model.delete(); }
});

describe('perimeter from the VEX field CAD (228-2550-000)', () => {
  it('lays 24 straight pieces and 4 corners around 96 x 72 in of tiles with no gaps or overlaps', async () => {
    const { perimeterLayout } = await import('../src/render/fieldCad');
    const { wall, corner } = perimeterLayout();
    expect(wall).toHaveLength(2 * 7 + 2 * 5);
    expect(corner).toHaveLength(4);
    // every 1 in station along each side is covered by exactly one piece (a wall covers +-6 in of its run, a corner
    // the last 6 in of both sides it meets)
    const L = FIELD.length / IN, W = FIELD.width / IN;
    const sides = [{ fixed: 'y', at: -W / 2, run: L }, { fixed: 'y', at: W / 2, run: L }, { fixed: 'x', at: -L / 2, run: W }, { fixed: 'x', at: L / 2, run: W }] as const;
    for (const s of sides) {
      for (let t = -s.run / 2 + 0.5; t < s.run / 2; t += 1) {
        const onSide = (x: number, y: number) => (s.fixed === 'y' ? Math.abs(y - s.at) < 1e-6 && Math.abs(t - x) < 6 : Math.abs(x - s.at) < 1e-6 && Math.abs(t - y) < 6);
        const walls = wall.filter(([x, y]) => onSide(x, y)).length;
        const corners = corner.filter(([x, y]) => (s.fixed === 'y' ? Math.abs(y - s.at) < 1e-6 && Math.abs(x - t) < 6 : Math.abs(x - s.at) < 1e-6 && Math.abs(y - t) < 6)).length;
        expect(walls + corners).toBe(1);
      }
    }
  });

  it('puts the collision walls where the CAD walls stand: inner face 0.6 in past the tiles, 2.5 in tall', async () => {
    const mj = await loadMujoco();
    const { assets, body } = fieldMjcfParts();
    const model = mj.MjModel.from_xml_string(`<mujoco>${assets}<worldbody>${body}</worldbody></mujoco>`);
    try {
      const g = (n: string) => mj.mj_name2id(model, mj.mjtObj.mjOBJ_GEOM.value, n);
      const e = g('field:perimeter-e'), n = g('field:perimeter-n');
      const inner = (geom: number, axis: number) => model.geom_pos[3 * geom + axis] - model.geom_size[3 * geom + axis];
      expect(inner(e, 0) / IN).toBeCloseTo(FIELD.length / 2 / IN + 0.6, 3);
      expect(inner(n, 1) / IN).toBeCloseTo(FIELD.width / 2 / IN + 0.6, 3);
      expect(2 * model.geom_size[3 * e + 2] / IN).toBeCloseTo(2.5, 3);
    } finally { model.delete(); }
  });
});
