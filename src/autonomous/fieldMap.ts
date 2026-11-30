import type { BoxDef } from '../robots/types';
import { FIELD, IN } from '../types';
import { BARRIER_OUTLINES, GOALS, LOAD_ZONES } from '../game/field';
import { robotEntry } from '../robots/registry';
import { BAG } from '../physics/bag';
import type { BagSpawn } from '../physics/sim';
import type { RobotPose } from './execution';
import type { Plan, Point, Robot } from './model';

const palette = { red: '#ef6369', blue: '#57bbff', yellow: '#f4ce59', none: '#be9bff' };
const width = 960, height = 720;
const scale = width / FIELD.length;
const screenX = (x: number) => width / 2 + x * scale;
const screenY = (y: number) => height / 2 - y * scale;
type Rect = { min: [number, number]; max: [number, number] };
const obstacles: Rect[] = [
  ...GOALS.filter(g => g.kind === 'L1' || g.kind === 'L4'), ...BARRIER_OUTLINES,
];

function footprint(robot: Robot) {
  const spec = robotEntry(robot).physics!;
  const boxes: BoxDef[] = [...spec.chassis.boxes, ...spec.wheels.map<BoxDef>(w => ({
    pos: w.pos, half: [w.radius, w.width / 2, w.radius],
  }))];
  if (spec.arm) {
    const { pivot } = spec.arm;
    boxes.push(...spec.arm.boxes.map<BoxDef>(box => ({
      ...box, pos: [box.pos[0] + pivot[0], box.pos[1] + pivot[1], box.pos[2] + pivot[2]],
    })));
  }
  return {
    minX: Math.min(...boxes.map(box => box.pos[0] - box.half[0])),
    maxX: Math.max(...boxes.map(box => box.pos[0] + box.half[0])),
    halfY: Math.max(...boxes.map(box => Math.abs(box.pos[1]) + box.half[1])),
  };
}

export function routeFeedback(plan: Plan, start: Point & { heading: number }) {
  const warnings: string[] = [];
  const shape = footprint(plan.robot);
  let seconds = 0, from = start;
  plan.waypoints.forEach((point, i) => {
    const length = Math.hypot(point.x - from.x, point.y - from.y);
    const heading = length < 0.0001 ? from.heading : Math.atan2(point.y - from.y, point.x - from.x);
    const cos = Math.cos(heading), sin = Math.sin(heading);
    const corners = [shape.minX, shape.maxX].flatMap(x => [-shape.halfY, shape.halfY].map(y => ({
      x: x * cos - y * sin, y: x * sin + y * cos,
    })));
    const bounds = (p: Point): Rect => ({
      min: [p.x + Math.min(...corners.map(c => c.x)), p.y + Math.min(...corners.map(c => c.y))],
      max: [p.x + Math.max(...corners.map(c => c.x)), p.y + Math.max(...corners.map(c => c.y))],
    });
    const intersects = (a: Rect, b: Rect) => a.min.every((min, k) => min <= b.max[k] && a.max[k] >= b.min[k]);
    const at = bounds(point);
    if (at.min[0] < -FIELD.length / 2 || at.max[0] > FIELD.length / 2 ||
        at.min[1] < -FIELD.width / 2 || at.max[1] > FIELD.width / 2) {
      warnings.push(`Waypoint ${i + 1} puts the robot footprint past the field edge.`);
    }
    const samples = Math.max(1, Math.ceil(length / IN));
    for (let j = 0; j <= samples; j++) {
      const sample = bounds({ x: from.x + (point.x - from.x) * j / samples, y: from.y + (point.y - from.y) * j / samples });
      if (obstacles.some(obstacle => intersects(sample, obstacle))) {
        warnings.push(`Leg ${i + 1} may intersect a pyramid, post or barrier rail.`);
        break;
      }
    }
    seconds += length / (14 * IN) + Math.abs(Math.atan2(Math.sin(heading - from.heading), Math.cos(heading - from.heading)));
    for (const action of point.actions) {
      if (action.kind === 'wait') seconds += action.seconds;
      if (action.kind === 'arm' || action.kind === 'possession' || action.kind === 'fire' || action.kind === 'wind' || action.kind === 'stm') seconds += action.timeout / 2;
    }
    from = { ...point, heading };
  });
  return { warnings, seconds };
}

export function mapPoint(canvas: HTMLCanvasElement, event: PointerEvent): Point {
  const rect = canvas.getBoundingClientRect();
  return {
    x: ((event.clientX - rect.left) / rect.width - 0.5) * FIELD.length,
    y: (0.5 - (event.clientY - rect.top) / rect.height) * FIELD.width,
  };
}

export function drawMap(canvas: HTMLCanvasElement, data: {
  robot: Robot; start: Point & { heading: number }; current?: RobotPose; bags: BagSpawn[];
  waypoints: Point[]; path: Point[]; selected: number;
}) {
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#20293a';
  ctx.fillRect(0, 0, width, height);
  ctx.strokeStyle = '#39445a';
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (let i = 0; i <= 8; i++) { ctx.moveTo(i * 120, 0); ctx.lineTo(i * 120, height); }
  for (let i = 0; i <= 6; i++) { ctx.moveTo(0, i * 120); ctx.lineTo(width, i * 120); }
  ctx.stroke();

  function rect(r: Rect, color: string, label?: string) {
    const x = screenX(r.min[0]), y = screenY(r.max[1]);
    const w = (r.max[0] - r.min[0]) * scale, h = (r.max[1] - r.min[1]) * scale;
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = color.slice(0, 7);
    ctx.lineWidth = 2;
    ctx.strokeRect(x, y, w, h);
    if (label) {
      ctx.font = 'bold 20px system-ui';
      ctx.fillStyle = '#fff';
      ctx.textAlign = 'center';
      ctx.fillText(label, x + w / 2, y + h / 2 + 7);
    }
  }
  for (const side of ['red', 'blue'] as const) rect(LOAD_ZONES[side], palette[side] + '50', 'Load');
  for (const goal of GOALS) rect(goal, palette[goal.color] + (goal.kind === 'floor' ? '35' : '55'), goal.kind === 'L4' ? 'L4' : undefined);
  for (const barrier of BARRIER_OUTLINES) rect(barrier, barrier.rail ? '#ebc14d99' : '#bbaf9fd0');
  for (const bag of data.bags) {
    ctx.save();
    ctx.translate(screenX(bag.x), screenY(bag.y));
    ctx.rotate(-(bag.yawDeg ?? 0) * Math.PI / 180);
    ctx.fillStyle = palette[bag.color];
    ctx.fillRect(-BAG.len * scale / 2, -BAG.wid * scale / 2, BAG.len * scale, BAG.wid * scale);
    ctx.restore();
  }

  function line(points: Point[], color: string, dashed: boolean) {
    ctx.strokeStyle = color;
    ctx.lineWidth = 5;
    ctx.setLineDash(dashed ? [11, 7] : []);
    ctx.beginPath();
    points.forEach(p => ctx.lineTo(screenX(p.x), screenY(p.y)));
    ctx.stroke();
    ctx.setLineDash([]);
  }
  line([data.start, ...data.waypoints], '#f4cf64', true);
  line(data.path, '#78f5d1', false);
  data.waypoints.forEach((p, i) => {
    const previous = i ? data.waypoints[i - 1] : data.start;
    const x = screenX(p.x), y = screenY(p.y);
    const angle = Math.atan2(screenY(p.y) - screenY(previous.y), x - screenX(previous.x));
    ctx.fillStyle = '#f4cf64';
    ctx.beginPath();
    ctx.moveTo(x - 20 * Math.cos(angle), y - 20 * Math.sin(angle));
    for (const side of [-1, 1]) {
      ctx.lineTo(x - 35 * Math.cos(angle + side * 0.3), y - 35 * Math.sin(angle + side * 0.3));
    }
    ctx.fill();
    ctx.beginPath();
    ctx.arc(x, y, i === data.selected ? 17 : 14, 0, 2 * Math.PI);
    ctx.fillStyle = i === data.selected ? '#fff' : '#f4cf64';
    ctx.fill();
    ctx.fillStyle = '#141d2b';
    ctx.font = 'bold 18px system-ui';
    ctx.textAlign = 'center';
    ctx.fillText(String(i + 1), x, y + 6);
  });
  const pose = data.current ?? data.start;
  const shape = footprint(data.robot);
  ctx.save();
  ctx.translate(screenX(pose.x), screenY(pose.y));
  ctx.rotate(-pose.heading);
  ctx.fillStyle = '#6ed7c549';
  ctx.strokeStyle = '#78f5d1';
  ctx.lineWidth = 3;
  ctx.fillRect(shape.minX * scale, -shape.halfY * scale, (shape.maxX - shape.minX) * scale, 2 * shape.halfY * scale);
  ctx.strokeRect(shape.minX * scale, -shape.halfY * scale, (shape.maxX - shape.minX) * scale, 2 * shape.halfY * scale);
  ctx.beginPath();
  ctx.moveTo(shape.maxX * scale - 9, 0);
  ctx.lineTo(2, -12);
  ctx.lineTo(2, 12);
  ctx.fillStyle = '#78f5d1';
  ctx.fill();
  ctx.restore();
}
