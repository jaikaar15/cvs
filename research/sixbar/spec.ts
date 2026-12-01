/** Disabled six-bar research. Topology follows VEX's documented extended four-bar:
 * the long upper link also forms the lower link of the second parallelogram.
 * All lengths, masses, ratios and end effector here are simulator design assumptions.
 */
import { IN } from '../../src/types';
import type { BoxDef, RobotPhysicsSpec, V3 } from '../../src/robots/types';
export const SIXBAR = { halfLink: 9.75*IN, spacing: 2*IN, pitch: 30,
  pivot: [-7*IN,0,10.8*IN] as V3, side: 2.6*IN };
const {halfLink:L,spacing:D,pitch:B,pivot}=SIXBAR;
const rad=B*Math.PI/180;
const box=(pos:V3,half:V3,pitch=0):BoxDef=>({pos,half,pitch});
const rails=(length:number):BoxDef[]=>[-1,1].map(side=>box([length/2,side*SIXBAR.side,0],[length/2,.19*IN,.19*IN]));
const longRails=rails(2*L).map(b=>({...b,pos:[b.pos[0]*Math.cos(rad),b.pos[1],-b.pos[0]*Math.sin(rad)] as V3,pitch:B}));
export const SIXBAR_RESEARCH:RobotPhysicsSpec={
 id:'sixbar-research',
 chassis:{mass:1.25,boxes:[box([-2*IN,0,1.5*IN],[2*IN,1.5*IN,.65*IN]),
  ...[-1,1].flatMap(s=>[box([-2.5*IN,s*4*IN,1.3*IN],[5.2*IN,.25*IN,.25*IN]),
    box([pivot[0],s*SIXBAR.side,6*IN],[.3*IN,.3*IN,5*IN])]),box([-6*IN,0,1.5*IN],[.5*IN,3.5*IN,.5*IN])]},
 wheels:(['left','right'] as const).flatMap(side=>[-6,2.5].map((x,k)=>({name:`${side}-${k}`,side,
  pos:[x*IN,(side==='left'?4.35:-4.35)*IN,1.25*IN] as V3,radius:1.25*IN,width:.7*IN,mass:.05,omni:k===1,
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
    box([.7*IN,0,-D-.1*IN],[1.7*IN,2.3*IN,.05*IN],12),
    box([-1*IN,0,-D+.4*IN],[.1*IN,2.3*IN,.5*IN])]},
 ],
 rollers:[{name:'intake',on:'carrier',pos:[.65*IN,0,-D+1.8*IN],radius:.8*IN,length:4*IN,
   mass:.03,motor:{freeRpm:120,stallTorque:.414}}],
};
export const SIXBAR_PRELOAD={id:'research',color:'yellow' as const,
 x:pivot[0]+2*L*Math.cos(rad)+.45*IN,y:0,z:pivot[2]-2*L*Math.sin(rad)+.6*IN};
