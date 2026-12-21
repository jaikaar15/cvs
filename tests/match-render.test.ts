import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { expect, it, vi } from 'vitest';
import { MatchView, type ViewLayout } from '../src/render/matchView';
import { weldShadowPositions } from '../src/render/meshOptimize';
import { modelDetail, setModelDetail } from '../src/render/partLibrary';
import { robotEntry, type RobotEntry } from '../src/robots/registry';

it('preserves the exact shadow weld across material batches, seams and negative coordinates', () => {
  const batches = [new THREE.BoxGeometry(), new THREE.BoxGeometry().translate(2e-7, 0, 0),
    new THREE.CylinderGeometry(.07, .23, .5, 40, 3).translate(-.08, .13, -.4)];
  for (const mesh of batches) mesh.deleteAttribute('uv').deleteAttribute('normal');
  const reference = mergeVertices(mergeGeometries(batches)!, 1e-6);
  const result = weldShadowPositions(batches);
  expect(result.indices).toEqual(Uint32Array.from(reference.index!.array));
  expect(result.positions).toEqual(reference.attributes.position.array);
});

it('reuses retired rigs only, with independent driver poses and fresh meshes after a quality change', async () => {
  const detail = modelDetail();
  const dispose = vi.fn();
  const entry = robotEntry('robohive') as Required<Pick<RobotEntry, 'buildVisual' | 'physics'>>;
  const build = vi.spyOn(entry, 'buildVisual').mockImplementation(async () => {
    const root = new THREE.Group(), chassis = new THREE.Group();
    const mesh = new THREE.Mesh(new THREE.BoxGeometry());
    mesh.geometry.addEventListener('dispose', dispose);
    root.add(chassis);
    chassis.add(mesh);
    return { root, chassis, wheels: {}, rollers: {} };
  });
  vi.stubGlobal('document', { createElement: () => ({
    getContext: () => ({ createRadialGradient: () => ({ addColorStop() {} }), fillRect() {} }),
  }) });
  const layout: ViewLayout = {
    bags: [],
    robots: [0, 1].map(chassis => ({
      robot: 'robohive',
      ids: { chassis, wheels: Object.fromEntries(entry.physics.wheels.map(w => [w.name, chassis])), rollers: {} },
      q: { wheels: {}, rollers: {} }, joints: {},
    })),
  };
  try {
    const first = new MatchView(), retry = new MatchView(), lower = new MatchView();
    await first.build(layout);
    first.dispose();
    first.dispose();
    await retry.build(layout);
    expect(build).toHaveBeenCalledTimes(2);
    expect(dispose).not.toHaveBeenCalled();
    retry.sync({ xpos: [1, 0, 0, 2, 0, 0], xquat: [1, 0, 0, 0, 1, 0, 0, 0], qpos: [] });
    expect(retry.robotPose(0)?.pos.x).toBe(1);
    expect(retry.robotPose(1)?.pos.x).toBe(2);
    retry.dispose();
    setModelDetail('low');
    await lower.build(layout);
    expect(build).toHaveBeenCalledTimes(4);
    expect(dispose).toHaveBeenCalledTimes(2);
    lower.dispose();
  } finally {
    setModelDetail(detail);
    build.mockRestore();
    vi.unstubAllGlobals();
  }
});
