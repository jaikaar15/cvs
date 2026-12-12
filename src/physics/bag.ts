// Bean bag: 3 rigid fabric segments joined by 2 springy hinges across the bag's width.
// Real bag ~4 x 3 x 1.1 in, ~40 g (Game Manual v2.1, Appendix A). Soft-body (flexcomp) bags were tried first:
// a 38-bag pile made ~13k contacts, ran at 0.07x real time and blew up, so bags are articulated rigid bodies.
// Tuned with scripts/stab.mjs and tests/bags.test.ts: no bounce, ~0.4 in slide on landing, stable stacks, a flap
// hanging over an edge folds ~24°, and a 38-bag pile settles at ~3.5x real time.
import { IN, type BagColor } from '../types';

export const BAG = { len: 4 * IN, wid: 3 * IN, thick: 1.1 * IN, mass: 0.04 };
export const SEG = BAG.len / 3;
/** How the bag feels: the hinge spring (N·m/rad) and damping between its segments (a flap over an edge folds ~24°).
 *  Floppier bags (0.0012: ~50°) drape more like the real thing but need RoboHive's cradle and slingshot retuned: the
 *  bag folds over the cradle edges and stops resting on the tray. Contact stays firm (claw pads are soft instead). */
export const BAG_FEEL = { hingeStiffness: 0.004, hingeDamping: 0.003 };
// Colours from the official reveal video: blue bags are a light sky blue, logos white (black on yellow).
export const BAG_RGB: Record<BagColor, number> = { red: 0xd42a2a, blue: 0x18a6df, yellow: 0xf2cc1a };
export const BAG_LOGO: Record<BagColor, string> = { red: '#ffffff', blue: '#ffffff', yellow: '#1a1a1a' };

/** Body names for a bag: the centre segment carries the free joint; +/- are the end flaps. */
export const bagBodies = (id: string) => [`bag:${id}`, `bag:${id}:+`, `bag:${id}:-`];

/** Long axis = local +X. yawDeg rotates about Z.
 *  Each end flap = a rounded "seam" capsule centred on its hinge axis (so the flap can fold over an edge without
 *  its corner jamming — a square block there stopped droop at ~18°) + a box for the rest of the flap. */
export function bagXml(id: string, x: number, y: number, z: number, yawDeg = 0): string {
  const r = (BAG.thick / 2) * 0.98, hw = BAG.wid / 2, ht = BAG.thick / 2;
  const mFlap = BAG.mass / 3, mSeam = mFlap * 0.4;
  const contact = ` solref="0.008 1"`;
  const box = (k: string, hx: number, ox: number, mass: number) =>
    `<geom name="bag:${id}:${k}" type="box" pos="${ox} 0 0" size="${hx} ${hw} ${ht}" mass="${mass}" friction="0.9"${contact} condim="3"/>`;
  const seam = (k: string, hx: number) =>
    `<geom name="bag:${id}:${k}" type="capsule" fromto="${hx} ${-hw + r} 0 ${hx} ${hw - r} 0" size="${r}" mass="${mSeam}" friction="0.9"${contact} condim="3"/>`;
  const j = `type="hinge" axis="0 1 0" stiffness="${BAG_FEEL.hingeStiffness}" damping="${BAG_FEEL.hingeDamping}" armature="0.0003" range="-70 70" limited="true"`;
  const flapBoxHalf = (SEG - r) / 2 * 0.98;
  return `
    <body name="bag:${id}" pos="${x} ${y} ${z}" euler="0 0 ${yawDeg}"><freejoint/>${box('0', (SEG / 2) * 0.98, 0, mFlap)}
      <body name="bag:${id}:+" pos="${SEG} 0 0"><joint pos="${-SEG / 2} 0 0" ${j}/>${seam('1s', -SEG / 2)}${box('1', flapBoxHalf, r / 2, mFlap - mSeam)}</body>
      <body name="bag:${id}:-" pos="${-SEG} 0 0"><joint pos="${SEG / 2} 0 0" ${j}/>${seam('2s', SEG / 2)}${box('2', flapBoxHalf, -r / 2, mFlap - mSeam)}</body>
    </body>`;
}
