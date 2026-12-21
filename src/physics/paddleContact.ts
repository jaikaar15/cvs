// Sweep of a flexible flap on a single chain around two parallel shafts.
// Distances in metres. All inputs are in the moving chassis frame.
import { BAG } from './bag';

export interface PaddleTrain {
  lower: [number, number];
  direction: [number, number];
  span: number;
  pitchRadius: number;
  /** First bar's distance from the lower tangent and distance between bars. */
  phase: number;
  spacing: number;
  reach: number;
  flapY: readonly number[];
  flapWidth: number;
  /** Working deflection in the bendable part of the flap. */
  flex: number;
}

const fraction = (value: number) => Math.max(0, Math.min(value, 1));

/**
 * Project a bag onto the straight run or either sprocket arc. On a bend a
 * paddle travels through a much larger arc than its mounting link. Use the
 * shaft phase, including when reversing, to find the nearest moving bar.
 * The envelope includes the footprint of a soft bag and the yielding flap.
 * Returns fractional bar engagement, not a change to the bag's pose or speed.
 */
export function paddleOverlap(p: PaddleTrain, q: number, x: number, y: number, z: number, lipOn = false) {
  const [ux, uz] = p.direction;
  const dx = x - p.lower[0], dz = z - p.lower[1];
  const u = dx * ux + dz * uz;
  const n = -dx * uz + dz * ux;
  const bend = u - Math.max(0, Math.min(u, p.span));
  const radius = Math.hypot(bend, n);
  // At the scoop a flat bag's leading edge reaches the turning flaps
  // before its centre enters the channel. On the ramp it lies parallel
  // to the chain, so only the bag thickness spans the gap.
  const nearest = bend < 0
    ? Math.hypot(Math.max(0, Math.abs(dx) - BAG.wid / 2), Math.max(0, Math.abs(dz) - BAG.thick / 2))
    : radius - BAG.thick / 2;
  const radial = fraction((p.reach + p.flex - nearest) / p.flex);
  if (!radial) return 0;

  const s = u - bend + Math.atan2(bend, n) * p.pitchRadius;
  const delta = s - p.phase - q * p.pitchRadius;
  const gap = Math.abs(delta - p.spacing * Math.round(delta / p.spacing));
  // The stowed cradle's lip supports the full length of the bag as it rides
  // over the top. Without that lip a flap rotating around the shaft loses
  // contact sooner, allowing the bag to fall into the tray.
  const freeBend = bend < 0 || (bend > 0 && !lipOn);
  const patch = freeBend ? Math.PI * p.pitchRadius / 2 : BAG.len / 2;
  const longitudinal = fraction((patch + p.flex * .4 - gap) / p.flex);
  if (!longitudinal) return 0;

  // Two engaged flaps supply the full drive. One grazing the bag at the edge
  // cannot pull with the same force as a square pickup.
  let flaps = 0;
  for (const offset of p.flapY) {
    flaps += fraction(((BAG.wid + p.flapWidth) / 2 - Math.abs(offset - y)) / p.flapWidth);
  }
  return radial * longitudinal * fraction(flaps / 2);
}
