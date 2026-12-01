/** Research diagnostics only: real contacts/scoring, no body/state writes or parameter tuning. */
import { Sim } from '../src/physics/sim';
import { fieldMjcf, BAG_STARTS, GOALS } from '../src/game/field';
import { LiveReferee } from '../src/game/live';
import { scoreBags } from '../src/game/referee';
import { researchWorld } from '../research/xg/world';
import { XgResearchController } from '../research/xg/differential';
import { RESEARCH_PRELOAD } from '../research/xg/spec';
import { mapKeys, PLAYER1_KEYS } from '../src/input/keyboard';
import { commandFromInput } from '../src/physics/robotControl';
const IN=.0254;
const ranges=(process.env.RANGES??'22,24,26').split(',').map(Number);
const sides=(process.env.SIDES??'1,-1').split(',').map(Number);
const route=process.env.ROUTE??'stationary',repeat=Number(process.env.REPEATS??1);
const liftSeconds=Number(process.env.LIFT_SECONDS??0),driveSeconds=Number(process.env.DRIVE_SECONDS??.25);
for (const side of sides) for (const range of ranges) for(let trial=1;trial<=repeat;trial++) {
 const pose={x:side*(12+range)*IN,y:side*6*IN,yawDeg:side===1?0:180};
 const bags=[...BAG_STARTS,{...RESEARCH_PRELOAD,x:pose.x+side*RESEARCH_PRELOAD.x,y:pose.y,yawDeg:pose.yawDeg}];
 const sim=new Sim();await sim.load(researchWorld(fieldMjcf(),bags,pose),bags);
 const {mj,model:m,data:d}=sim,rc=new XgResearchController(mj,m,d),ref=new LiveReferee(sim,GOALS),body=sim.bagBodyIds.at(-1)![0];
 const names=Array.from({length:m.ngeom},(_,g)=>mj.mj_id2name(m,mj.mjtObj.mjOBJ_GEOM.value,g)??'');
 const target=`L4-${side===1?'a':'b'}`,center=[side*12*IN,side*6*IN];
 const samples:any[]=[],events:any[]=[];const fieldBagContacts=new Map<string,{first:number,last:number}>();
 let previous=Array.from(d.xpos.slice(body*3,body*3+3)),tick=0,lastKey='',high=0,maxScore=0,scoreTime=0,contactTime=0,firstGoal:any,lastGoal:any;
 function sample(){
  const xyz=Array.from(d.xpos.slice(body*3,body*3+3)),velocity=xyz.map((v,i)=>(v-previous[i])/m.opt.timestep);previous=xyz;
  const contacts:any[]=[],vec=d.contact;
  for(let i=0;i<vec.size();i++){
   const c=vec.get(i),pair=[names[c.geom1],names[c.geom2]];
   if(pair.some(n=>n.startsWith('bag:research:'))) contacts.push({names:pair,pos:Array.from(c.pos),normal:Array.from(c.frame).slice(0,3),distance:c.dist});
   if(pair.some(n=>n.startsWith('robot:'))&&pair.some(n=>n.startsWith('bag:')&&!n.startsWith('bag:research:'))){const key=pair.join(' / '),old=fieldBagContacts.get(key);fieldBagContacts.set(key,{first:old?.first??d.time,last:d.time});}
   c.delete();
  }vec.delete();
  const all=ref.snapshot(),state=all.at(-1)!,score=scoreBags(all,GOALS).perBag.research;
  const rawGoal=contacts.filter(c=>c.names.includes(`goal:${target}`));
  high=Math.max(high,xyz[2]);maxScore=Math.max(maxScore,score.points);if(score.points===16)scoreTime+=m.opt.timestep;if(rawGoal.length)contactTime+=m.opt.timestep;
  const row={time:d.time,xyz,velocity,goalOffset:[side*(xyz[0]-center[0]),side*(xyz[1]-center[1])],arm:rc.armAngle,claw:rc.joint('claw-left'),phase:rc.phase,touchingRobot:state.touchingRobot,goalContacts:state.goalContacts,score,contacts};
  if(rawGoal.length){firstGoal??=row;lastGoal=row;}
  const key=JSON.stringify({contacts:[...new Set(contacts.flatMap(c=>c.names.filter((n:string)=>!n.startsWith('bag:research:'))))].sort(),goal:state.goalContacts,score:score.points,phase:rc.phase});
  if(key!==lastKey){events.push(row);lastKey=key;}
  if(tick++%5===0)samples.push(row);
 }
 const keys=(seconds:number,codes:string[])=>{rc.setCommand(commandFromInput(mapKeys(new Set(codes),PLAYER1_KEYS)));for(let i=0;i<Math.round(seconds/m.opt.timestep);i++){rc.applyStep();mj.mj_step(m,d);sample();}};
 try {
  keys(.5,[]);keys(.8,['KeyQ']);
  // Ordinary player controls: move away from the target while holding the claw,
  // stop before firing, or keep forward velocity to reduce rearward launch speed.
  if(route==='drive-stop'){keys(driveSeconds,['ShiftLeft','KeyW','KeyQ']);keys(.3,['KeyQ']);}
  if(liftSeconds)keys(liftSeconds,['KeyR']);
  const preFire={time:d.time,bag:Array.from(d.xpos.slice(body*3,body*3+3)),arm:rc.armAngle};
  keys(1.5,route==='moving-shot'?['ShiftLeft','KeyW','KeyX']:['KeyX']);keys(4,[]);
  const all=ref.snapshot();
  console.log(JSON.stringify({side,range,trial,route,driveSeconds,liftSeconds,fixture:'20 original field bags plus research preload; non-match initial pose',preFire,shots:rc.shots,high,maxScore,scoreTime,contactTime,firstGoal,lastGoal,finalScore:scoreBags(all,GOALS).perBag.research,finalState:samples.at(-1),fieldBagContacts:[...fieldBagContacts].map(([pair,t])=>({pair,...t})),events,samples}));
 }finally{sim.dispose();}
}
