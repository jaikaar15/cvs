// Robots available to matches. Each entry pairs the physics spec with its VEX-part 3D model and where its
// yellow preload starts (robot frame, inches — must touch exactly this robot, SG5).
import { IN } from '../types';
import type { RobotPhysicsSpec } from './types';
import type { RobotControlLabels } from '../ui/settingsModel';
import { FLOP_PHYSICS, FLOP_PRELOAD } from './flopSpec';
import { buildFlopVisual, type RobotVisual } from './flopVisual';
import { ROBOHIVE_PHYSICS, ROBOHIVE_PRELOAD } from './robohiveSpec';
import { buildRobohiveVisual } from './robohiveVisual';
import { XG_PHYSICS, XG_PRELOAD } from './xgSpec';
import { buildXgVisual } from './xgVisual';

export interface RobotEntry {
  id: string;
  name: string;
  available: boolean;
  physics?: RobotPhysicsSpec;
  buildVisual?: () => Promise<RobotVisual>;
  /** preload bag centre in the robot frame (metres) and yaw relative to the robot */
  preload?: { pos: [number, number, number]; yawDeg: number };
  /** wording for the in-match controls card (defaults suit Flop) */
  controls?: RobotControlLabels;
}

export const ROBOTS: RobotEntry[] = [
  {
    id: 'flop', name: 'Flop (hero bot)', available: true, physics: FLOP_PHYSICS, buildVisual: buildFlopVisual,
    // lying lengthwise on the sloped intake tray, pinched by the roller (flopSpec FLOP_PRELOAD)
    preload: FLOP_PRELOAD,
  },
  { id: 'catapult', name: 'Catapult bot', available: false },
  { id: 'sixbar', name: 'Six-bar L4 bot', available: false },
  {
    // the user's Blender build (xgbotvexiq): pneumatic claw on a flip arm, differential PTO, banded catapult
    id: 'xg', name: 'XG Bot', available: true, physics: XG_PHYSICS, buildVisual: buildXgVisual, preload: XG_PRELOAD,
    controls: {
      intake: 'Grab → flip → load / open claw', arm: 'Flip arm up / down', aux: 'Wind / tap to fire · auto rewind',
      stm: 'Load macro (same as close)', fDown: 'Override auto gate · L3 / L4', presets: '1–2 claw down · 3 L3 + down · 4 L4 + fold',
    },
  },
  {
    // physics + model from the user's build instructions (Quasar-3722U)
    id: 'robohive', name: 'RoboHive', available: true, physics: ROBOHIVE_PHYSICS, buildVisual: buildRobohiveVisual, preload: ROBOHIVE_PRELOAD,
    controls: { stm: 'STM · back up and shoot L3', intake: 'Conveyor (always on) · reverse', arm: 'Arm up / down', aux: 'Wind / fire (re-winds itself)', presets: '3 slingshot (arm up + wind) · 4 L4 throw' },
  },
];

export const robotEntry = (id: string) => ROBOTS.find((r) => r.id === id && r.available) ?? ROBOTS[0];

/** Physics spec with a per-slot id so two copies of the same robot get distinct MuJoCo names. */
export function slotSpec(spec: RobotPhysicsSpec, team: string): RobotPhysicsSpec {
  return { ...spec, id: `${spec.id}-${team}` };
}
