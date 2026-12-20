import {worldXml,type BagSpawn} from '../../src/physics/sim';
import {robotXml,robotActuatorsXml} from '../../src/physics/robotMjcf';
import {SIXBAR,SIXBAR_RESEARCH} from './spec';
/** Two actual pin-loop closures. Bodies remain dynamic; no position-pose animation,
 * joint-angle driver, gear equality, bag attachment or success override closes the loops. */
export function sixbarWorld(field:string,bags:BagSpawn[],pose={x:0,y:0,yawDeg:0}) {
 const p='robot:sixbar-research',D=SIXBAR.spacing;
 const xml=worldXml(field,bags,robotXml(SIXBAR_RESEARCH,pose),robotActuatorsXml(SIXBAR_RESEARCH));
 return xml.replace('</mujoco>',`<equality>
  <connect name="${p}:lower-loop" body1="${p}:middle" body2="${p}:arm" anchor="0 0 ${D}" solref="0.004 1"/>
  <connect name="${p}:upper-loop" body1="${p}:carrier" body2="${p}:arm" anchor="0 0 ${-D}" solref="0.004 1"/>
 </equality></mujoco>`);
}
