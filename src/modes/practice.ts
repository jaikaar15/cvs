import type { MatchSetup, PracticeDrill } from './setup';

export const PRACTICE_DRILLS = {
  stm: { name: 'STM → L3', description: 'Pick up a load, then back away and shoot with STM.' },
  'manual-l3': { name: 'Manual catapult → L3', description: 'Pick up a bag, stop in the shooting lane and fire with X.' },
  l4: { name: 'Yellow bag → L4', description: 'Approach the L4 post with a preload and practice the arm throw.' },
} satisfies Record<PracticeDrill, { name: string; description: string }>;

/** Ignore stray drill preferences in ranked/online modes or on another robot. */
export function practiceDrill(setup: MatchSetup): PracticeDrill | undefined {
  return setup.mode === 'practice' && setup.robots.length === 1 && setup.robots[0].robot === 'robohive'
    && (setup.drill === 'stm' || setup.drill === 'manual-l3' || setup.drill === 'l4') ? setup.drill : undefined;
}
