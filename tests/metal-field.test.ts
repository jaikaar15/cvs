import * as THREE from 'three';
import { expect, it, vi } from 'vitest';
import { MetalField } from '../src/render/metalField';

it('sends the four perimeter shadows once even when full CAD loaded before the first match', async () => {
  const group = new THREE.Group();
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.MeshStandardMaterial());
  floor.name = 'field:floor-visual';
  group.add(floor);
  for (const part of ['n', 's', 'e', 'w', 'cad']) {
    const wall = new THREE.Mesh(new THREE.BoxGeometry());
    wall.name = 'field:perimeter-' + part;
    wall.castShadow = true;
    wall.visible = part === 'cad';
    group.add(wall);
  }
  const sizes: number[] = [];
  const fail = vi.fn();
  vi.stubGlobal('fetch', async (_url: string, request: RequestInit) => {
    sizes.push((request.body as Uint8Array).byteLength);
    return new Response(new Uint8Array(384 * 288));
  });
  try {
    const lighting = new MetalField(group, fail);
    lighting.enable(true);
    await lighting.update(0);
    await lighting.update(100);
    expect(fail).not.toHaveBeenCalled();
    expect(sizes).toEqual([4 * 12 * 3 * 3 * 4, 0]);
  } finally {
    vi.unstubAllGlobals();
  }
});
