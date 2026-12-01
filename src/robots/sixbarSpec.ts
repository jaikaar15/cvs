/** Generic six-bar prototype; not a measured competition build. Topology follows VEX's documented extended four-bar:
 * the long upper link also forms the lower link of the second parallelogram.
 * All lengths, masses, ratios and end effector here are simulator design assumptions.
 */
import { IN } from '../types';
import type { BoxDef, RobotPhysicsSpec, V3 } from './types';
export const SIXBAR = { halfLink: 9.75*IN, spacing: 2*IN, pitch: 30,
  pivot: [-7*IN,0,10.8*IN] as V3, side: 3*IN };
const {halfLink:L,spacing:D,pitch:B,pivot}=SIXBAR;
const rad=B*Math.PI/180;
// Translate the entire scoop, stop and roller assembly together; preserve their
// pickup geometry while reducing the front overhang by 0.7 inch.
const intakeOffset=-.7*IN;
const box=(pos:V3,half:V3,pitch=0):BoxDef=>({pos,half,pitch});
const rails=(length:number):BoxDef[]=>[-1,1].map(side=>box([length/2,side*SIXBAR.side,0],[length/2,.19*IN,.19*IN]));
const longRails=rails(2*L).map(b=>({...b,pos:[b.pos[0]*Math.cos(rad),b.pos[1],-b.pos[0]*Math.sin(rad)] as V3,pitch:B}));
export const SIXBAR_PHYSICS:RobotPhysicsSpec={
 id:'sixbar',
 chassis:{mass:1.25,boxes:[box([-2*IN,0,1.5*IN],[2*IN,1.5*IN,.65*IN]),
  ...[-1,1].flatMap(s=>[box([-2.5*IN,s*3.65*IN,1.3*IN],[4.8*IN,.25*IN,.25*IN]),
    box([pivot[0],s*SIXBAR.side,6*IN],[.3*IN,.3*IN,5*IN])]),box([-6*IN,0,1.5*IN],[.5*IN,3.5*IN,.5*IN])]},
 wheels:(['left','right'] as const).flatMap(side=>[-6,2.5].map((x,k)=>({name:`${side}-${k}`,side,
  pos:[x*IN,(side==='left'?4:-4)*IN,1.25*IN] as V3,radius:1.25*IN,width:.7*IN,mass:.05,omni:k===1,
  motor:k===0?{freeRpm:180,stallTorque:.276}:{freeRpm:180,stallTorque:.002}}))),
 arm:{pivot,range:[0,105],boxes:longRails,mass:.16,motor:{freeRpm:12,stallTorque:8.28},damping:.01},
 mechanisms:[
  {name:'lower',parent:'chassis',pos:[pivot[0],0,pivot[2]-D],pitch:B,mass:.08,
   joint:{type:'hinge',range:[-5,110],damping:.003},boxes:rails(L)},
  {name:'middle',parent:'lower',pos:[L,0,0],pitch:-B,mass:.055,
   joint:{type:'hinge',range:[-110,5],damping:.003},boxes:[-1,1].map(s=>box([0,s*SIXBAR.side,D],[.19*IN,.19*IN,D]))},
  {name:'upper',parent:'middle',pos:[0,0,2*D],pitch:B,mass:.08,
   joint:{type:'hinge',range:[-5,110],damping:.003},boxes:rails(L)},
  {name:'carrier',parent:'upper',pos:[L,0,0],pitch:-B,mass:.1,surface:'plastic',
   joint:{type:'hinge',range:[-110,5],damping:.003},boxes:[
    ...[-1,1].map(s=>box([0,s*SIXBAR.side,-D/2],[.19*IN,.19*IN,D/2])),
    // Continuous scoop: the former 16 mm leading edge struck the bag below the intake.
    // This assumed 18-degree plate reaches the floor; the existing compliant scoop material applies.
    box([1.25*IN+intakeOffset,0,-D-.3*IN],[2.25*IN,2.8*IN,.05*IN],18),
    box([-1*IN+intakeOffset,0,-D+.85*IN],[.1*IN,2.8*IN,1.0*IN])]},
 ],
 pinConnections:[{name:'lower-loop',body1:'middle',body2:'arm',anchor:[0,0,D]},
  {name:'upper-loop',body1:'carrier',body2:'arm',anchor:[0,0,-D]}],
 // Carrier clearance, not the long arm rail, determines these level-placement presets.
 armPresetsDeg:{stow:0,L1:12,L2:22,L3:32,top:80},
 couplings:[{joint:'roller:nose',to:'roller:intake',ratio:1}],
 rollers:[{name:'nose',on:'carrier',pos:[2.0*IN+intakeOffset,0,-D+1.25*IN],radius:.8*IN,length:5.2*IN,mass:.03,soft:true},
  {name:'intake',on:'carrier',pos:[.65*IN+intakeOffset,0,-D+1.8*IN],radius:.8*IN,length:5.2*IN,
   mass:.03,motor:{freeRpm:120,stallTorque:.414}}],
};
export const SIXBAR_PRELOAD={id:'research',color:'yellow' as const,
 x:pivot[0]+2*L*Math.cos(rad)+1.15*IN+intakeOffset,y:0,z:pivot[2]-2*L*Math.sin(rad)+.6*IN};
