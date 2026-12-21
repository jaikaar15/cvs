import { Line2 } from 'three/examples/jsm/lines/Line2.js';
import { LineGeometry } from 'three/examples/jsm/lines/LineGeometry.js';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import type { ReplayFrame } from '../modes/replay';

// Follow the centre segment from the recorded poses. The stroke stays readable
// against the white tiles and dark towers as the camera zooms.
export function shotTrail(frames: ReplayFrame[], body: number) {
  const points = new Float32Array(3 * frames.length);
  const i = 3 * body;
  frames.forEach(({ xpos }, index) => {
    points[index * 3] = xpos[i];
    points[index * 3 + 1] = xpos[i + 1];
    points[index * 3 + 2] = xpos[i + 2];
  });
  const geometry = new LineGeometry().setPositions(points);
  const stroke = (color: number, linewidth: number, order: number) => {
    const material = new LineMaterial({
      color,
      linewidth,
      transparent: true,
      opacity: 0.9,
      toneMapped: false,
      depthWrite: false,
      depthTest: false,
    });
    const path = new Line2(geometry, material);
    path.renderOrder = order;
    return path;
  };
  const line = stroke(0x003955, 5, 50);
  const center = stroke(0x4ceaff, 2.5, 51);
  line.add(center);
  return {
    line,
    show(index: number) {
      geometry.instanceCount = index;
    },
    dispose() {
      line.removeFromParent();
      geometry.dispose();
      center.material.dispose();
      line.material.dispose();
    },
  };
}
