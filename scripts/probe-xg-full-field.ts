/** Research-only launch diagnostics; all original field bags and collision bodies remain.
 * Robot/preload pose is a labeled initial fixture, never a normal-match claim or live teleport.
 */
import {Sim} from '../src/physics/sim';
import {fieldMjcf,BAG_STARTS,GOALS} from '../src/game/field';
import {LiveReferee} from '../src/game/live';
import {scoreBags} from '../src/game/referee';
import {researchWorld} from '../research/xg/world';
import {XgResearchController} from '../research/xg/differential';
import {RESEARCH_PRELOAD} from '../research/xg/spec';
import {mapKeys,PLAYER1_KEYS} from '../src/input/keyboard';
import {commandFromInput} from '../src/physics/robotControl';
const IN=.0254,liftSeconds=Number(process.env.LIFT_SECONDS??0);
for(const side of [1,-1])for(const range of [22,24,26]){
 const pose={x:side*(12+range)*IN,y:side*6*IN,yawDeg:side===1?0:180};
 const bags=[...BAG_STARTS,{...RESEARCH_PRELOAD,x:pose.x+side*RESEARCH_PRELOAD.x,y:pose.y,yawDeg:pose.yawDeg}];
 const sim=new Sim();await sim.load(researchWorld(fieldMjcf(),bags,pose),bags);
 const {mj,model:m,data:d}=sim,rc=new XgResearchController(mj,m,d),ref=new LiveReferee(sim,GOALS);
 const bag=sim.bagBodyIds.at(-1)![0];let high=0;const path:{time:number,xyz:number[]}[]=[],hits=new Set<string>();
 const step=(seconds:number,keys:string[])=>{rc.setCommand(commandFromInput(mapKeys(new Set(keys),PLAYER1_KEYS)));for(let i=0;i<seconds/m.opt.timestep;i++){
  rc.applyStep();mj.mj_step(m,d);high=Math.max(high,d.xpos[bag*3+2]);
  if(i%25===0){path.push({time:d.time,xyz:Array.from(d.xpos.slice(bag*3,bag*3+3))});const b=ref.snapshot().find(b=>b.id==='research')!;b.goalContacts.forEach(g=>hits.add(g));}
 }};
 try{step(.5,[]);step(.8,['KeyQ']);if(liftSeconds)step(liftSeconds,['KeyR']);const preFireArm=rc.armAngle;step(1.5,['KeyX']);step(3,[]);
  console.log(JSON.stringify({side,range,liftSeconds,preFireArm,fixture:'original 20 field bags + one research preload; non-match robot pose',pose,shots:rc.shots,arm:rc.armAngle,high,goalContacts:[...hits],score:scoreBags(ref.snapshot(),GOALS).perBag.research,path}));
 }finally{sim.dispose();}
}
