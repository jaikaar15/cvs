import type { MatchSetup, PracticeDrill } from './setup';

export const PRACTICE_DRILLS = {
  stm: { robot: 'robohive', name: 'STM → L3', description: 'Pick up a load, then back away and shoot with STM.' },
  'manual-l3': { robot: 'robohive', name: 'Manual catapult → L3', description: 'Pick up a bag, stop in the shooting lane and fire with X.' },
  l4: { robot: 'robohive', name: 'Yellow bag → L4', description: 'Approach the L4 post with a preload and practice the arm throw.' },
  'xg-l3': { robot: 'xg', name: 'XG catapult → L3', description: 'Start with a yellow bag in the catapult and the rear aimed at L3.' },
} satisfies Record<PracticeDrill, { robot: string; name: string; description: string }>;

export function supportsDrill(robot: string, drill: unknown): drill is PracticeDrill {
  return typeof drill === 'string' && Object.hasOwn(PRACTICE_DRILLS, drill)
    && PRACTICE_DRILLS[drill as PracticeDrill].robot === robot;
}

/** Ignore stray drill preferences in ranked/online modes or on another robot. */
export function practiceDrill(setup: MatchSetup): PracticeDrill | undefined {
  return setup.mode === 'practice' &&
    setup.robots.length === 1 &&
    supportsDrill(setup.robots[0].robot, setup.drill)
    ? setup.drill
    : undefined;
}

/** Same physical bag and goal for training, shot trails and the live referee readout. */
export function drillTarget(setup: MatchSetup) {
  const drill = practiceDrill(setup);
  if (!drill) return;
  const side = setup.drillSide === 'blue' ? 'blue' : 'red';
  if (drill === 'xg-l3') return { bag: 'preload-' + setup.robots[0].team, goal: side + '-L3' };
  return drill === 'l4'
    ? { bag: setup.floorPickup ? 'yellow-1' : 'preload-' + setup.robots[0].team, goal: side === 'red' ? 'L4-a' : 'L4-b' }
    : { bag: side + '-1', goal: side + '-L3' };
}
