// The research fixture now shares the app prototype geometry and physical pin constraints.
import { SIXBAR_PHYSICS } from '../../src/robots/sixbarSpec';
export { SIXBAR, SIXBAR_PRELOAD } from '../../src/robots/sixbarSpec';
export const SIXBAR_RESEARCH = { ...SIXBAR_PHYSICS, id: 'sixbar-research' };
