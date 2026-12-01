import { worldXml, type BagSpawn } from '../../src/physics/sim';
import { robotXml, robotActuatorsXml } from '../../src/physics/robotMjcf';
import { XG_RESEARCH } from './spec';
/** Brake compliance is an explicit research assumption; no production model is changed. */
export function researchWorld(field: string, bags: BagSpawn[]) {
  return worldXml(field,bags,robotXml(XG_RESEARCH,{x:0,y:0,yawDeg:0}),robotActuatorsXml(XG_RESEARCH))
    .replace('<worldbody>','<default><joint solreffriction="0.004 1" solimpfriction="0.999 0.999 0.001"/></default><worldbody>');
}
