/** Disabled research specimen, NOT a measured XG V2 replica. Only the shared gear
 * differential claw/catapult mechanism is source-confirmed. Every dimension, mass,
 * ratio, band, selector brake and drive layout here is a simulator assumption.
 * Never register this as available until visual fidelity and full match QA pass.
 */
import { IN } from '../../src/types';
import type { BoxDef, RobotPhysicsSpec, V3 } from '../../src/robots/types';
const p = (x: number, y: number, z: number): V3 => [x * IN, y * IN, z * IN];
const box = (x: number,y: number,z: number,hx: number,hy: number,hz: number,pitch = 0): BoxDef => ({pos:p(x,y,z),half:p(hx,hy,hz),pitch});
export const XG_RESEARCH: RobotPhysicsSpec = {
  id:'xg-research',
  chassis:{mass:1.05,boxes:[box(-2,3.8,1.3,4.5,.3,.3),box(-2,-3.8,1.3,4.5,.3,.3),
    box(-5,0,1.4,1,3.5,.4),box(-2,0,1.7,2,1.5,.65),box(-6,0,3,0.4,2.5,1)]},
  wheels:(['left','right'] as const).flatMap(side=>[-5,1.5].map((x,k)=>({name:`${side}-${k}`,side,
    pos:p(x,side==='left'?4.35:-4.35,1.25),radius:1.25*IN,width:.7*IN,mass:.05,omni:k===1,
    motor:k===0?{freeRpm:180,stallTorque:.276}:{freeRpm:180,stallTorque:.002}}))),
  arm:{pivot:p(-6,0,4),range:[0,65],mass:.14,motor:{freeRpm:15,stallTorque:6.624},
    spring:{stiffness:2.6,ref:100},damping:.003,softZoneDeg:[0,0],
    boxes:[box(9.8,0,-3.65,3.2,2.5,.045,7),box(7,0,-3.05,.1,2.5,.5),
      box(5,2.65,-1.5,5,.2,.2,17),box(5,-2.65,-1.5,5,.2,.2,17)]},
  rollers:[],
  mechanisms:([-1,1] as const).map(side=>({name:side===1?'claw-left':'claw-right',parent:'arm',pos:p(7,3.2*side,-2.9),
    mass:.035,joint:{type:'hinge',axis:[0,0,-side] as V3,range:[0,40],damping:.003,armature:.0001},
    boxes:[box(2.6,0,0,2.6,.18,.35),box(5,-.35*side,0,.18,.5,.35)],
    ...(side===1?{actuator:{channel:'intake' as const,motor:{freeRpm:60,stallTorque:1.656}}}:{})})),
  couplings:[{joint:'claw-right',to:'claw-left',ratio:1}],
};
export const RESEARCH_PRELOAD = {id:'research',color:'yellow' as const,x:3.4*IN,y:0,z:1.15*IN};
