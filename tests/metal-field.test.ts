import * as THREE from 'three';
import { expect, it, vi } from 'vitest';
import { MetalField } from '../src/render/metalField';

it('reuses the native packet while following rigid, deformed and hidden geometry', async () => {
  const field = new THREE.Group(), moving = new THREE.Group();
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.MeshStandardMaterial());
  floor.name = 'field:floor-visual';
  field.add(floor);
  const panel = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  panel.name = 'arm:shadow';
  const bag = new THREE.Mesh(panel.geometry.clone());
  const position = bag.geometry.attributes.position as THREE.BufferAttribute;
  position.setUsage(THREE.DynamicDrawUsage);
  moving.add(panel, bag);
  const packets: Uint8Array[] = [];
  const contents: number[][] = [];
  vi.stubGlobal('fetch', async (_url: string, request: RequestInit) => {
    const body = request.body as Uint8Array;
    packets.push(body);
    contents.push(Array.from(new Float32Array(body.buffer, body.byteOffset, body.byteLength / 4)));
    return new Response(new Uint8Array(384 * 288));
  });
  try {
    const lighting = new MetalField(field, message => { throw Error(message); });
    lighting.enable(true);
    await lighting.update(0, moving);
    panel.position.x = 3;
    position.setZ(0, .25);
    moving.updateMatrixWorld(true);
    await lighting.update(100, moving);
    panel.visible = false;
    await lighting.update(200, moving);
    expect(packets[2].buffer).toBe(packets[0].buffer);
    expect(contents[0]).toHaveLength(36);
    expect(contents[1][0]).toBe(contents[0][0] + 3);
    expect(contents[1][20]).toBe(.25);
    expect(contents[2]).toEqual(contents[1].slice(18));
  } finally {
    vi.unstubAllGlobals();
  }
});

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
