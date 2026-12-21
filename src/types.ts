// CVS shared contract. Every module uses these conventions.
// World: MuJoCo units (metres, kg, seconds), Z UP. Origin = centre of the field floor (top of tiles, z = 0).
// +X runs along the 8 ft (96 in) length, +Y along the 6 ft (72 in) width.
// three.js renders in the same Z-up frame (camera.up = (0,0,1)), so no axis conversion is needed.
export const IN = 0.0254;
/** Collision bit for low field trim (the Load Zone / Floor Goal border beams): it touches bags and robot wheels only;
 *  the rest of a robot passes over it (src/physics/robotMjcf.ts). Field and bag geoms use bit 1, robots bits 1..7. */
export const FIELD_TRIM_BIT = 1 << 8;
/** A claw carrying a bag can touch its own receiving tray without fighting the grip spring. */
export const HELD_BAG_BIT = 1 << 9;
export const FIELD = { length: 96 * IN, width: 72 * IN, tile: 12 * IN };

export type BagColor = 'red' | 'blue' | 'yellow';
export type GoalColor = 'red' | 'blue' | 'none';
export type GoalKind = 'floor' | 'L1' | 'L2' | 'L3' | 'L4';
export const POINTS: Record<GoalKind, number> = { floor: 1, L1: 3, L2: 6, L3: 12, L4: 16 };

/** A scoring surface or volume. MuJoCo geom names for surfaces follow `goal:<id>` (e.g. goal:red-L2). */
export interface GoalDef {
  id: string;            // e.g. 'red-L1', 'blue-floor', 'L4-a'
  kind: GoalKind;
  color: GoalColor;
  /** floor goals: axis-aligned footprint (infinitely tall). Others: the horizontal scoring surface's footprint + height. */
  min: [number, number];
  max: [number, number];
  z: number;             // surface height (0 for floor goals)
}

/** Snapshot the referee scores, built from MuJoCo state at the buzzer (or live). */
export interface BagState {
  id: string;
  color: BagColor;
  /** world-space positions of the bag's nodes/vertices */
  points: [number, number, number][];
  touchingRobot: boolean;
  touchingOutside: boolean;       // contacts anything outside the field perimeter
  /** goal surface geoms this bag directly contacts (GoalDef ids) */
  goalContacts: string[];
  /** other bag ids this bag is in contact with */
  bagContacts: string[];
}

export interface ScoreBreakdown {
  total: number;
  byKind: Record<GoalKind, number>;   // points per kind
  perBag: Record<string, { goal: string | null; points: number }>;
}

/** Normalised driver input, produced by src/input, consumed by robots. Sticks in [-1, 1], +Y = forward. */
export interface DriverInput {
  leftX: number; leftY: number; rightX: number; rightY: number;
  // VEX IQ controller layout: L-Up/L-Down, R-Up/R-Down, E-Up/E-Down, F-Up/F-Down shoulder/face buttons
  lUp: boolean; lDown: boolean; rUp: boolean; rDown: boolean;
  eUp: boolean; eDown: boolean; fUp: boolean; fDown: boolean;
  /** meta actions */
  matchLoad: boolean; reset: boolean; cameraNext: boolean;
}
