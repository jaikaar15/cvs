import {worldXml,type BagSpawn} from '../../src/physics/sim';
import {robotXml,robotActuatorsXml} from '../../src/physics/robotMjcf';
import {SIXBAR_RESEARCH} from './spec';
/** The same world pipeline used by MatchRunner, including the two physical pin loops. */
export function sixbarWorld(field:string,bags:BagSpawn[],pose={x:0,y:0,yawDeg:0}) {
 return worldXml(field,bags,robotXml(SIXBAR_RESEARCH,pose),robotActuatorsXml(SIXBAR_RESEARCH));
}
