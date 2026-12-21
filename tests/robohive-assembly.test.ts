import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { IN } from '../src/types';
import { robohiveGuide } from '../src/robots/robohiveGuide';
import { ROBOHIVE_MEASURED as M, ROBOHIVE_PARTS as parts } from '../src/robots/robohiveParts';
import { buildRobohivePreview } from '../src/robots/robohiveVisual';
import { procedural } from '../src/robots/iqHardware';
import { FLOP_PARTS } from '../src/robots/flopParts';

const count = (id: string) => parts.filter(p => p.part === id).length;

describe('RoboHive assembly', () => {
  it('covers every instruction page, including the supplemental photographs', () => {
    expect(robohiveGuide.map(e => e.page)).toEqual(Array.from({ length: 269 }, (_, i) => i + 9));
    expect([...new Set(robohiveGuide.map(e => e.step))]).toEqual(Array.from({ length: 258 }, (_, i) => i + 1));
    expect(parts.every(p => [...p.pos, ...p.rot].every(Number.isFinite))).toBe(true);
    expect(count('228-2560')).toBe(6);
    expect(count('proc:omni200')).toBe(4);
    expect(count('228-2500-217')).toBe(8); // two decks of four trucks
  });

  it('matches the printed gears and straight beam quantities across subassemblies', () => {
    const inventory = {
      // 12T, 24T, 36T, 48T, 60T
      '213': 1, '227': 7, '214': 7, '228': 4, '215': 2,
      // Single-row beams 1×4 through 1×20
      '003': 8, '004': 4, '005': 5, '007': 2, '009': 7, '010': 2,
      '011': 7, '012': 6, '013': 2, '014': 5, '015': 2, '016': 8,
      // Double-row beams 2×4 through 2×20 and blue 4×16 plates
      '019': 5, '020': 6, '021': 6, '022': 5, '023': 1, '024': 2, '025': 4,
      '026': 3, '027': 9, '028': 1, '029': 6, '030': 10, '046': 2,
    };
    for (const [id, qty] of Object.entries(inventory)) {
      expect(count('228-2500-' + id), 'Part ' + id).toBe(qty);
    }
  });

  it('places both 24/36/24/48/24 gear trains on the pitch circles', () => {
    const teeth = [24, 36, 24, 48, 24];
    for (const side of ['r', 'l'] as const) {
      const gears = M.driveGears.filter(g => g.wheel === 'wheel:' + side + 'f').sort((a, b) => a.pivot[0] - b.pivot[0]);
      expect(gears.map(g => g.ratio)).toEqual([-24 / 36, 1, -24 / 48]);
      const centers = [M.wheels[`${side}r`], ...gears.map(g => g.pivot), M.wheels[`${side}f`]];
      for (let i = 1; i < centers.length; i++) {
        const [x, , z] = centers[i], [prevX, , prevZ] = centers[i - 1];
        expect(Math.hypot(x - prevX, z - prevZ)).toBeCloseTo((teeth[i - 1] + teeth[i]) / 48);
      }
    }
  });

  it('seats one 96-link chain on two sprockets with four flaps every 16 links', () => {
    expect(count('228-2500-233')).toBe(2);
    const chain = parts.filter(p => p.body === 'chain');
    expect(chain.length).toBe(96);
    const pitch = M.conveyor.loopLength / chain.length;
    expect(pitch).toBeCloseTo(.25, 3);
    chain.forEach(({pos, s}, i) => {
      expect(pos[1]).toBe(0);
      expect(s).toBeCloseTo(i * pitch, 2);
    });
    for (let i = 0; i < 6; i++) {
      const flaps = parts.filter(p => p.body === 'paddle:' + i && p.part === '228-2500-242');
      expect(flaps.map(p => p.pos[1])).toEqual([-2, -1, 1, 2]);
      for (const flap of flaps) {
        expect(flap.s).toBe(chain[i * 16 + 8].s);
        expect(M.conveyor.sprocketPitchRadius + flap.pos[2] + 1.23 / 2).toBeCloseTo(M.conveyor.paddles.flapReach, 3);
      }
    }
  });
});

describe('Instruction preview with the shared-edition dimensions', () => {
  let visual: Awaited<ReturnType<typeof buildRobohivePreview>>;
  beforeAll(async () => {
    vi.stubEnv('MODE', 'shared');
    visual = await buildRobohivePreview();
  });
  afterAll(() => vi.unstubAllEnvs());

  it('can seek in both directions and actually keeps all the chain instances', () => {
    const chain = visual.chassis.getObjectByName('robohive:chain') as THREE.InstancedMesh;
    for (let step = 1; step <= 258; step++) {
      expect(visual.stepCenter(step)?.toArray().every(Number.isFinite), 'Step ' + step).toBe(true);
    }
    visual.setBuildStep(179);
    expect(chain.visible).toBe(false);
    visual.setBuildStep(180);
    expect(chain.visible).toBe(true);
    expect(chain.count).toBe(96);
    expect(chain.position.y).toBeLessThan(0);
    visual.setBuildStep(181);
    expect(chain.position.y).toBe(0);
    visual.setBuildStep(0);
    const visible: string[] = [];
    visual.root.traverseVisible(o => { if ((o as THREE.Mesh).isMesh) visible.push(o.name); });
    expect(visible).toHaveLength(0);
    visual.setBuildStep(258);
    expect(chain.visible).toBe(true);
    const bounds = new THREE.Box3().setFromObject(visual.root);
    const size = bounds.getSize(new THREE.Vector3()).divideScalar(IN);
    expect(size.x).toBeLessThan(20);
    expect(size.y).toBeLessThan(11);
    expect(bounds.max.z / IN).toBeLessThan(15);
  });

  it('drives the conveyor, its pinion, the wheel gears and the lift in the proper directions', () => {
    const body = (id: string) => visual.chassis.getObjectByName('robohive:' + id)!.matrix;
    const phi = (id: string) => Math.atan2(body(id).elements[8], body(id).elements[0]);
    const p = (id: string) => new THREE.Vector3().setFromMatrixPosition(body(id));
    const before = p('paddle:0');
    visual.poseJoints!({ 'wheel:lf': .4, 'roller:c1': .3, 'roller:c2': .3, arm: .2 });
    const along = p('paddle:0').sub(before).dot(new THREE.Vector3(...M.conveyor.direction)) / IN;
    expect(along).toBeCloseTo(.3 * M.conveyor.sprocketPitchRadius);
    expect(phi('roller:c1')).toBeCloseTo(.3);
    expect(phi('roller:c2')).toBeCloseTo(.3);
    expect(phi('conveyor:drive')).toBeCloseTo(-.2);
    expect(phi('arm:pinion')).toBeCloseTo(-1);
    for (const gear of M.driveGears.filter(g => g.wheel === 'wheel:lf')) {
      expect(phi(gear.body)).toBeCloseTo(.4 * gear.ratio);
    }
    visual.poseJoints!({});
  });

  it('moves the reconstructed linkage through every sampled position of the measured rig', () => {
    const inChassis = (id: string, point: readonly number[]) =>
      new THREE.Vector3(...point).multiplyScalar(IN)
        .applyMatrix4(visual.chassis.getObjectByName('robohive:' + id)!.matrix).divideScalar(IN);
    for (const { arm, cradlePivot } of M.arm.table) {
      visual.poseJoints!({ arm });
      const { D0, D10, Eblue } = M.arm.stowedPivots;
      expect(inChassis('arm:crank', D0).distanceTo(inChassis('arm:d', D0))).toBeLessThan(.003);
      expect(inChassis('arm:d', D10).distanceTo(inChassis('arm:blue', D10))).toBeLessThan(.003);
      expect(inChassis('arm:blue', Eblue).distanceTo(inChassis('arm:e', Eblue))).toBeLessThan(.003);
      expect(inChassis('cradle', M.cradle.pivotStowed).distanceTo(new THREE.Vector3(...cradlePivot))).toBeLessThan(.01);
    }
    visual.poseJoints!({});
  });
});

it('builds the Flop electronics and keeps the 200 mm omni on the same axle', () => {
  const ids = new Set(FLOP_PARTS.map(p => p.part).filter(id => id.startsWith('proc:')));
  for (const part of ids) {
    const obj = procedural({part});
    const bounds = new THREE.Box3().setFromObject(obj, true).getSize(new THREE.Vector3()).divideScalar(IN);
    expect(bounds.toArray().every(n => n > 0)).toBe(true);
    if (part === 'proc:omni200') {
      expect(bounds.x).toBeCloseTo(2.5, 1);
      expect(bounds.z).toBeCloseTo(2.5, 1);
      expect(bounds.y).toBeCloseTo(.85, 1);
    }
  }
});
