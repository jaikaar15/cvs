import { FIELD, IN } from '../types';
import { robotEntry } from '../robots/registry';
import type { ArmPreset } from '../modes/assist';
import { defaultSetup, type MatchSetup } from '../modes/setup';

export const DEG = Math.PI / 180;
export const MAX_COMMANDS = 128;
export const MAX_SECONDS = 90;
export const SCENARIOS = {
  skills: 'Autonomous Coding Skills · 60 seconds',
  basic: 'Basic drive and turn',
  pickup: 'Approach and intake a bag',
  stm: 'RoboHive L3 shooting',
  l4: 'RoboHive yellow-bag L4 placement',
} as const;
export type Scenario = keyof typeof SCENARIOS;
export type Robot = 'flop' | 'robohive';
export type Outcome = 'possession' | 'score' | 'motion';
export const PRESETS: ArmPreset[] = ['stow', 'L1', 'L2', 'L3', 'top'];
export const COMMANDS = {
  drive: 'Drive distance', turn: 'Turn to heading', speed: 'Set drive speed',
  intake: 'Set intake', arm: 'Move arm', wait: 'Wait', possession: 'Wait for bag', fire: 'Fire slingshot', wind: 'Wind slingshot', stm: 'Reverse and shoot (STM)',
} as const;

export type Action =
  | { kind: 'intake'; direction: -1 | 0 | 1 }
  | { kind: 'arm'; preset: ArmPreset; timeout: number }
  | { kind: 'wait'; seconds: number }
  | { kind: 'possession' | 'fire' | 'wind' | 'stm'; timeout: number };
export type Command = Action
  | { kind: 'drive'; inches: number; timeout: number }
  | { kind: 'turn'; degrees: number; timeout: number }
  | { kind: 'speed'; fraction: number };
export interface Point { x: number; y: number }
export interface Waypoint extends Point { actions: Action[] }
interface Metadata {
  version: 1;
  name: string;
  robot: Robot;
  scenario: Scenario;
  outcome: Outcome;
}
export type Plan = Metadata & { kind: 'plan'; waypoints: Waypoint[] };
export type Routine = Metadata & { kind: 'routine'; commands: Command[] };
export type Project = Plan | Routine;

export function supports(kind: Command['kind'], robot: Robot) {
  const spec = robotEntry(robot).physics!;
  if (kind === 'stm') return robot === 'robohive';
  if (kind === 'fire' || kind === 'wind') return !!spec.mechanisms?.some(m => m.actuator?.kind === 'winch');
  if (kind === 'arm') return !!spec.arm;
  if (kind === 'intake') return spec.rollers.some(r => r.motor && (!r.channel || r.channel === 'intake'));
  return true;
}

export function scenarioSetup(project: Project): MatchSetup {
  const setup = defaultSetup(project.scenario === 'skills' ? 'auto-skills' : 'practice');
  setup.robots[0].robot = project.robot;
  setup.loader = project.scenario === 'skills' ? 'realistic' : 'manual';
  if (project.scenario === 'stm' || project.scenario === 'l4') setup.drill = project.scenario;
  return setup;
}

export function numberIn(value: unknown, low: number, high: number, label: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < low || value > high) {
    throw new Error(`${label} must be between ${low} and ${high}.`);
  }
  return value;
}

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Expected a JSON object.');
  return value as Record<string, unknown>;
}

function choice<T extends string>(value: unknown, options: readonly T[], label: string): T {
  const match = options.find(option => option === value);
  if (!match) throw new Error(`Unknown ${label}.`);
  return match;
}

function list(value: unknown, max: number, label: string): unknown[] {
  if (!Array.isArray(value) || value.length > max) throw new Error(`${label} must be a list with at most ${max} entries.`);
  return value;
}

const kinds = Object.keys(COMMANDS) as Command['kind'][];

function command(value: unknown, robot: Robot, actionOnly = false): Command {
  const c = record(value);
  const kind = choice(c.kind, kinds, 'command');
  if (!supports(kind, robot)) throw new Error(`${COMMANDS[kind]} is unavailable on ${robotEntry(robot).name}.`);
  if (actionOnly && (kind === 'drive' || kind === 'turn' || kind === 'speed')) {
    throw new Error('Drive, turn and speed commands belong in a routine.');
  }
  const timeout = () => numberIn(c.timeout, 0.1, 20, 'Timeout (seconds)');
  switch (kind) {
    case 'drive': return { kind, inches: numberIn(c.inches, -144, 144, 'Distance (inches)'), timeout: timeout() };
    case 'turn': return { kind, degrees: numberIn(c.degrees, -360, 360, 'Heading (degrees)'), timeout: timeout() };
    case 'speed': return { kind, fraction: numberIn(c.fraction, 0.2, 1, 'Speed fraction') };
    case 'intake': {
      if (c.direction !== -1 && c.direction !== 0 && c.direction !== 1) throw new Error('Choose inward, stopped or outward intake.');
      return { kind, direction: c.direction };
    }
    case 'arm': return { kind, preset: choice(c.preset, PRESETS, 'arm preset'), timeout: timeout() };
    case 'wait': return { kind, seconds: numberIn(c.seconds, 0, 20, 'Wait (seconds)') };
    case 'possession':
    case 'fire':
    case 'wind':
    case 'stm': return { kind, timeout: timeout() };
  }
}

function at<T>(label: string, read: () => T): T {
  try { return read(); }
  catch (error) { throw new Error(`${label}: ${(error as Error).message}`); }
}

/** Strict boundary for imports and anything that will generate or execute commands. */
export function parseProject(json: string): Project { return readProject(json, true); }

/** Preserve version-1 drafts accepted by older builds so they can be repaired. Never execute this result directly. */
export function parseEditableProject(json: string): Project { return readProject(json, false); }

function readProject(json: string, runnable: boolean): Project {
  if (json.length > 64_000) throw new Error('File exceeds the 64 KB limit.');
  const obj = record(JSON.parse(json));
  if (obj.version !== 1) throw new Error('This file uses an unsupported schema version.');
  const robot = choice(obj.robot, ['flop', 'robohive'], 'robot');
  const scenario = choice(obj.scenario, Object.keys(SCENARIOS) as Scenario[], 'scenario');
  if (robot !== 'robohive' && (scenario === 'stm' || scenario === 'l4')) throw new Error('This scenario requires RoboHive.');
  if (typeof obj.name !== 'string' || !obj.name.trim() || obj.name.length > 80) throw new Error('Enter a name of 1–80 characters.');
  const outcome = choice(obj.outcome, ['motion', 'possession', 'score'], 'success condition');
  const base: Metadata = { version: 1, name: obj.name.trim(), robot, scenario, outcome };
  if (obj.kind === 'plan') {
    const waypoints = list(obj.waypoints, 32, 'Waypoints').map((value, i) => at(`Waypoint ${i + 1}`, () => {
      const p = record(value);
      return {
        x: numberIn(p.x, -FIELD.length / (runnable ? 2 : 1), FIELD.length / (runnable ? 2 : 1), 'X (metres)'),
        y: numberIn(p.y, -FIELD.width / (runnable ? 2 : 1), FIELD.width / (runnable ? 2 : 1), 'Y (metres)'),
        actions: list(p.actions, 8, 'Actions').map((entry, j) => at(`Action ${j + 1}`, () => command(entry, robot, true) as Action)),
      };
    }));
    return { ...base, kind: 'plan', waypoints };
  }
  if (obj.kind !== 'routine') throw new Error('Choose a Strategy Board plan or an Autonomous Lab routine.');
  return {
    ...base, kind: 'routine',
    commands: list(obj.commands, MAX_COMMANDS, 'Commands').map((entry, i) => at(`Command ${i + 1}`, () => command(entry, robot))),
  };
}

export function compilePlan(plan: Plan, start: Point): Routine {
  const validated = parseProject(JSON.stringify(plan));
  if (validated.kind !== 'plan') throw new Error('Expected a Strategy Board plan.');
  numberIn(start.x, -FIELD.length / 2, FIELD.length / 2, 'Start X');
  numberIn(start.y, -FIELD.width / 2, FIELD.width / 2, 'Start Y');
  const { waypoints, ...metadata } = validated;
  const commands: Command[] = [];
  let from = start;
  for (const p of waypoints) {
    const distance = Math.hypot(p.x - from.x, p.y - from.y) / IN;
    if (distance > 0.01) commands.push(
      { kind: 'turn', degrees: Math.atan2(p.y - from.y, p.x - from.x) / DEG, timeout: 5 },
      { kind: 'drive', inches: distance, timeout: Math.min(20, 4 + distance / 6) },
    );
    commands.push(...p.actions);
    from = p;
  }
  return parseProject(JSON.stringify({ ...metadata, kind: 'routine', commands })) as Routine;
}

export function exampleRoutine(scenario: Scenario): Routine {
  const base = { version: 1, kind: 'routine', name: SCENARIOS[scenario], scenario } as const;
  switch (scenario) {
    case 'skills': return { ...base, robot: 'flop', outcome: 'motion', commands: [
      { kind: 'intake', direction: 1 }, { kind: 'drive', inches: 8, timeout: 5 }, { kind: 'wait', seconds: 1 },
    ] };
    case 'basic': return { ...base, robot: 'robohive', outcome: 'motion', commands: [
      { kind: 'drive', inches: 8, timeout: 5 }, { kind: 'turn', degrees: 90, timeout: 5 },
      { kind: 'drive', inches: -4, timeout: 5 },
    ] };
    case 'pickup': return { ...base, robot: 'robohive', outcome: 'possession', commands: [
      { kind: 'speed', fraction: 0.35 }, { kind: 'intake', direction: 1 },
      { kind: 'drive', inches: 9, timeout: 6 }, { kind: 'possession', timeout: 3 },
    ] };
    case 'stm': return { ...base, robot: 'robohive', outcome: 'score', commands: [
      { kind: 'arm', preset: 'L3', timeout: 4 }, { kind: 'wind', timeout: 4 },
      // Use the practice approach speed so the bag slides flat onto the
      // wound tray. A faster pickup can leave one end on a side bracket.
      { kind: 'speed', fraction: 0.22 }, { kind: 'intake', direction: 1 },
      { kind: 'drive', inches: 9.3, timeout: 6 }, { kind: 'possession', timeout: 3 },
      { kind: 'wait', seconds: 0.6 }, { kind: 'stm', timeout: 8 },
    ] };
    case 'l4': return { ...base, robot: 'robohive', outcome: 'score', commands: [
      { kind: 'speed', fraction: 0.35 }, { kind: 'drive', inches: 1.5, timeout: 5 },
      { kind: 'arm', preset: 'top', timeout: 5 }, { kind: 'wait', seconds: 0.5 },
      { kind: 'arm', preset: 'stow', timeout: 5 },
    ] };
  }
}

/** Validate before preparing physics and snapshot caller-owned data. */
export function validateRoutine(routine: Routine): Routine {
  const validated = parseProject(JSON.stringify(routine));
  if (validated.kind !== 'routine') throw new Error('Generate a valid routine before execution.');
  return validated;
}

export function planError(plan: Plan): string {
  try { parseProject(JSON.stringify(plan)); return ''; }
  catch (error) {
    return `${(error as Error).message} Keep waypoint centers within X ±${FIELD.length / (2 * IN)} in and Y ±${FIELD.width / (2 * IN)} in. Edit the coordinates before generating or testing.`;
  }
}
