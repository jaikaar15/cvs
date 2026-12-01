import { MatchRunner } from '../src/modes/runner';
import { defaultSetup, type ModeId } from '../src/modes/setup';
import { mapKeys, PLAYER1_KEYS } from '../src/input/keyboard';
const IN=.0254, fps=Number(process.env.FPS??60), side=Number(process.env.SIDE??1);
const mode:ModeId=side===1?'driving-skills':'teamwork-solo';
const runner=new MatchRunner(),setup=defaultSetup(mode);setup.robots[0].robot='sixbar';setup.loader='manual';
await runner.start(setup);const target=(side===1?'skills-':'')+(side===1?'yellow-4':'yellow-1');
let phase='settle';
const trace=()=>{
 const {mj,model:m,data:d}=runner.sim,rr=runner.robots[0],names=(g:number)=>mj.mj_id2name(m,mj.mjtObj.mjOBJ_GEOM.value,g)??'';
 const contacts:Array<{names:string[],pos:number[],normal:number[]}> = [],touching=new Set<string>();
 const vec=d.contact;
 for(let i=0;i<vec.size();i++){
  const c=vec.get(i),n=[names(c.geom1),names(c.geom2)];
  if(n.some(x=>x.startsWith('bag:'))){
   contacts.push({names:n,pos:Array.from(c.pos),normal:Array.from(c.frame).slice(0,3)});
   const other=rr.geoms.has(c.geom1)?n[1]:rr.geoms.has(c.geom2)?n[0]:'';
   if(other.startsWith('bag:'))touching.add(other.slice(4,other.lastIndexOf(':')));
  }c.delete();
 }vec.delete();
 const bags=runner.bags.map((b,i)=>{const bi=runner.sim.bagBodyIds[i][0],position=Array.from(d.xpos.slice(bi*3,bi*3+3));const history=(runner as any).carried.get(b.id);
  return {id:b.id,position,touching:touching.has(b.id),history:history?{...history}:null,counted:touching.has(b.id)&&(position[2]>1.6*IN||(history?.dist??0)>12*IN||b.id===`preload-${rr.slot.team}`)};
 });
 console.log(JSON.stringify({type:'monitor',phase,time:runner.elapsed,physicsTime:d.time,pose:runner.robotPose(),arm:rr.ctrl.armAngle,warnings:runner.live().warnings,bags,contacts:contacts.filter(c=>c.names.some(n=>n.startsWith('robot:'))||c.names.some(n=>[...touching].some(b=>n.startsWith(`bag:${b}:`))))}));
};
const step=(seconds:number,codes:string[]=[])=>{for(let i=0;i<Math.round(seconds*fps);i++){const before=(runner as any).monitorT;runner.frame(1/fps,[mapKeys(new Set(codes),PLAYER1_KEYS)]);if((runner as any).monitorT<before)trace();}};
const pose=()=>runner.robotPose();const bag=()=>{const i=runner.bags.findIndex(b=>b.id===target),id=runner.sim.bagBodyIds[i][0];return Array.from(runner.sim.data.xpos.slice(id*3,id*3+3));};
const log=(label:string)=>{phase=label;console.log(JSON.stringify({type:'phase',phase,time:runner.elapsed,pose:pose(),arm:runner.robots[0].ctrl.armAngle,bag:bag(),held:runner.live().held,score:runner.live().score.perBag[target]}));};
const wrap=(x:number)=>Math.atan2(Math.sin(x),Math.cos(x));
function turn(deg:number,holding=false){phase='turn '+deg;for(let t=0;t<7;t+=1/fps){const e=wrap(deg*Math.PI/180-pose().heading);if(Math.abs(e)<.015)break;step(1/fps,['ShiftLeft',e>0?'KeyA':'KeyD',...(holding?['KeyQ']:[])]);}step(.2,holding?['KeyQ']:[]);log('turn '+deg);}
function until(test:()=>boolean,codes:string[],max=8){for(let t=0;t<max&&!test();t+=1/fps)step(1/fps,codes);if(!test())throw new Error('drive/lift target not reached');}
try{
 step(3.3);log('start');phase='eject-preload';step(1,['KeyE']);step(.5);log('preload-out');
 phase='approach';until(()=>side*pose().y<=Number(process.env.APPROACH_Y??20)*IN,['ShiftLeft','KeyW']);step(.2);
 turn(side===1?0:180);phase='pickup-lane';until(()=>side*pose().x>=Number(process.env.PICKUP_X??12)*IN,['ShiftLeft','KeyW']);step(.2);
 turn(-side*90);phase='intake';until(()=>side*(pose().y-bag()[1])<=10.5*IN,['ShiftLeft','KeyW','KeyQ']);step(.5,['KeyQ']);log('acquire');
 phase='retreat';until(()=>side*pose().y>=Number(process.env.RETREAT_Y??24)*IN,['ShiftLeft','KeyS','KeyQ']);
 phase='lift';until(()=>runner.robots[0].ctrl.armAngle>=.65,['KeyR','KeyQ']);step(.3,['KeyQ']);log('carry');
 turn(side===1?0:180,true);until(()=>side*pose().x>=18*IN,['ShiftLeft','KeyW','KeyQ']);step(.2,['KeyQ']);
 turn(-side*90,true);until(()=>runner.robots[0].ctrl.armAngle>=1.37,['KeyR','KeyQ']);step(.3,['KeyQ']);
 until(()=>side*pose().y<=13.2*IN,['ShiftLeft','KeyW','KeyQ']);step(.3,['KeyQ']);log('approach');
 step(1,['KeyE']);step(.5);step(1,['ShiftLeft','KeyS']);step(3);log('score');
 while(runner.phase!=='ended')step(1/fps);log('ended');
}finally{runner.sim.dispose();}
