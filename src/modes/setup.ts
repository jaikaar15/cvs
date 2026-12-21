// Match setup + results contract shared by the match runner (src/modes/runner.ts), menus/HUD/results (src/ui/*),
// the AI (src/ai/*) and networking (src/net/*). Rules: VIQRC Level Up Game Manual v2.1.
import type { ScoreBreakdown } from '../types';
import type { RuleWarning } from '../game/rules';

export type ModeId =
  | 'teamwork-solo'    // 1 robot (Team 1, red station); all 16 match loads auto-loaded through both zones
  | 'teamwork-ai'      // you + AI partner
  | 'teamwork-local'   // 2 players, one computer
  | 'teamwork-online'  // host + guest over WebRTC
  | 'driving-skills'   // 1 robot by the red pyramid; 4 red + 4 blue loads through the red zone (RSC3)
  | 'auto-skills'      // (later) coding skills
  | 'practice';        // no clock, unlimited match loads through both zones, not ranked

export type Team = 'red' | 'blue';         // Team 1 uses the red driver station, Team 2 the blue one (GG1)
export type DriverKind = 'player1' | 'player2' | 'ai' | 'remote';
export type LoaderMode = 'realistic' | 'instant' | 'manual';
export type PracticeDrill = 'stm' | 'manual-l3' | 'l4' | 'xg-l3';
export const AI_PARTNER_ROBOT = 'flop';
export type AiDifficulty = 'rookie' | 'regular' | 'world';

export interface RobotSlot {
  team: Team;
  /** robot id from src/robots/registry.ts, e.g. 'flop' */
  robot: string;
  driver: DriverKind;
}

export interface MatchSetup {
  mode: ModeId;
  robots: RobotSlot[];
  loader: LoaderMode;
  aiDifficulty?: AiDifficulty;
  /** Skills only: team opted in to recording a Stop Time before the match (RSC8) */
  stopTimeOptIn?: boolean;
  /** Robot-specific practice starts, omitted for free driving and all matches. */
  drill?: PracticeDrill;
  /** Mirrored training lane and optional full conveyor pickup. Never applied to timed matches. */
  drillSide?: Team;
  floorPickup?: boolean;
  /** Local practice team; no tournament or online identity. */
  practiceTeam?: string;
}

export const MODE_INFO: Record<ModeId, { name: string; blurb: string; teamwork: boolean; available: boolean }> = {
  'teamwork-solo': { name: 'Teamwork – Solo', blurb: 'One robot, all 16 match loads auto-loaded.', teamwork: true, available: true },
  'teamwork-ai': { name: 'Teamwork – AI partner', blurb: 'Play alongside a Flop bot and share one alliance score.', teamwork: true, available: true },
  'teamwork-local': { name: 'Teamwork – 2 players', blurb: 'Two keyboards or controllers, one shared field.', teamwork: true, available: true },
  'teamwork-online': { name: 'Teamwork – Online', blurb: 'Host a match or join a friend by room code.', teamwork: true, available: true },
  'driving-skills': { name: 'Driving Skills', blurb: '60 s solo; 4 red + 4 blue loads through the red zone.', teamwork: false, available: true },
  'auto-skills': { name: 'Autonomous Coding Skills', blurb: 'Write commands or code, run for 60 s and keep a local record.', teamwork: false, available: true },
  practice: { name: 'Practice ∞', blurb: 'No clock, unlimited match loads, not ranked.', teamwork: true, available: true },
};

/** Default setups for each mode (UI starts from these and lets the player change robot/loader/etc.). */
export function defaultSetup(mode: ModeId): MatchSetup {
  const one = (team: Team, driver: DriverKind): RobotSlot => ({ team, robot: 'flop', driver });
  switch (mode) {
    case 'teamwork-solo': return { mode, robots: [one('red', 'player1')], loader: 'realistic' };
    case 'teamwork-ai': return { mode, robots: [one('red', 'player1'), { ...one('blue', 'ai'), robot: AI_PARTNER_ROBOT }], loader: 'realistic', aiDifficulty: 'regular' };
    case 'teamwork-local': return { mode, robots: [one('red', 'player1'), one('blue', 'player2')], loader: 'realistic' };
    case 'teamwork-online': return { mode, robots: [one('red', 'player1'), one('blue', 'remote')], loader: 'realistic' };
    case 'driving-skills': return { mode, robots: [one('red', 'player1')], loader: 'realistic', stopTimeOptIn: false };
    case 'auto-skills': return { mode, robots: [one('red', 'ai')], loader: 'realistic', stopTimeOptIn: false };
    case 'practice': return { mode, robots: [one('red', 'player1')], loader: 'instant' };
  }
}

/** Live state the runner publishes every frame for the HUD. */
export interface RobotLiveState {
  /** Selected XG gate and the rear shot alignment, also sent to the guest driver. */
  xg?: {
    level: 'L3' | 'L4';
    manual: boolean;
    color?: 'red' | 'blue' | 'yellow';
    aim?: { good: boolean; moving: boolean; rangeErrorIn: number; turnDeg: number };
  };
  /** Physical releases. Older LAN hosts omit this counter. */
  shots?: number;
  armAngleRad?: number;
  armRangeRad?: [number, number];
  intake: number;
  slingshot: 'ready' | 'settling' | 'queued' | 'winding' | 'released' | 'empty' | 'unavailable';
}

export interface MatchLiveState {
  setup: MatchSetup;
  phase: 'idle' | 'countdown' | 'running' | 'settling' | 'ended';
  countdown: number;       // seconds left in the 3 s countdown
  timeRemaining: number;   // match clock
  score: ScoreBreakdown;   // live (provisional) score
  loadsLeft: Record<Team, number>;      // match loads still waiting at each driver station
  loaderBusy: Record<Team, boolean>;    // a load is being placed / waiting for the zone to clear
  warnings: RuleWarning[];               // currently active rule warnings
  driverSwapWindow: boolean;             // 0:35–0:25 (GG11)
  /** Practice: no clock — timeRemaining is Infinity and `elapsed` counts up; loads never run out */
  practice: boolean;
  elapsed: number;
  paused: boolean;
  /** seconds left in the 3-2-1 resume countdown after un-pausing (0 = not resuming) */
  resumeIn: number;
  /** per robot slot (same order as setup.robots): is it controlling a bag right now? */
  held: boolean[];
  /** Driver-facing STM progress, per robot slot. Optional for older online peers. */
  stm?: string[];
  /** Physical mechanism state, also sent by the LAN host for the guest's display. */
  mechanisms?: RobotLiveState[];
  /** Instrumented drill feedback, measured from live MuJoCo bodies. */
  training?: { heightIn: number; cradle: boolean; shots: number; toStopIn: number; reversing: boolean };
}

export interface MatchResult {
  setup: MatchSetup;
  score: ScoreBreakdown;     // final score, judged after everything came to rest (SC1)
  warnings: RuleWarning[];   // every warning raised during the match (deduplicated by code)
  /** Skills: Stop Time in whole seconds (0 if not opted in or not stopped early) (RSC8) */
  stopTime: number;
  loadsUsed: Record<Team, number>;
  endedAt: number;           // Date.now()
}
