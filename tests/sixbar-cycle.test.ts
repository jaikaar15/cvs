import {describe,it,expect,afterEach} from 'vitest';
import {Sim} from '../src/physics/sim';
import {fieldMjcf,GOALS,BAG_STARTS} from '../src/game/field';
import {LiveReferee} from '../src/game/live';
import {scoreBags} from '../src/game/referee';
import {RobotController,commandFromInput} from '../src/physics/robotControl';
import {mapKeys,PLAYER1_KEYS} from '../src/input/keyboard';
import {SIXBAR_RESEARCH} from '../research/sixbar/spec';
import {sixbarWorld} from '../research/sixbar/world';
const IN=.0254;
const cases=[30,60,120].flatMap(fps=>['a','b'].flatMap(goal=>[0,90].flatMap(yaw=>[-.5,0,.5].map(offset=>({fps,goal,yaw,offset})))));
// Let Vitest's worker RPC process completed test updates between CPU-bound physics cases.
// This does not change simulation time, frame input, assertions or test timeouts.
afterEach(()=>new Promise<void>(resolve=>setTimeout(resolve,0)));
describe('six-bar research floor-to-L4 cycle',()=>{
 it.each(cases)('acquires, carries and scores L4-$goal at $fps FPS, bag yaw $yaw, offset $offset in',async({fps,goal,yaw,offset})=>{
  const side=goal==='a'?1:-1,pose={x:side*12*IN,y:side*28*IN,yawDeg:-side*90};
  const bag={id:'research',color:'yellow' as const,x:pose.x+offset*IN,y:pose.y-side*16*IN,z:.016,yawDeg:pose.yawDeg+yaw};
  const bags=[...BAG_STARTS,bag],sim=new Sim();await sim.load(sixbarWorld(fieldMjcf(),bags,pose),bags);
  const rc=new RobotController(sim.mj,sim.model,sim.data,SIXBAR_RESEARCH);sim.beforeStep=()=>rc.applyStep();
  const judge=new LiveReferee(sim,GOALS),ch=rc.bodies.chassis,b=sim.bagBodyIds.at(-1)![0];
  const pos=()=>Array.from(sim.data.xpos.slice(b*3,b*3+3));
  const step=(seconds:number,codes:string[])=>{rc.setCommand(commandFromInput(mapKeys(new Set(codes),PLAYER1_KEYS)));for(let n=0;n<Math.round(seconds*fps);n++)sim.advance(1/fps);};
  const lift=(angle:number)=>{for(let t=0;t<5&&rc.armAngle<angle;t+=1/fps)step(1/fps,['KeyR','KeyQ']);expect(rc.armAngle).toBeGreaterThanOrEqual(angle);step(.3,['KeyQ']);};
  try{
   step(.2,[]);step(1.4,['ShiftLeft','KeyW','KeyQ']);step(.5,['KeyQ']);step(.8,['ShiftLeft','KeyS','KeyQ']);
   lift(.65);step(.4,['ShiftLeft','KeyS','KeyQ']);step(.4,['ShiftLeft','KeyW','KeyQ']);step(.5,['KeyQ']);
   const carried=pos();console.log('carry',{fps,goal,yaw,carried});expect(carried[2]).toBeGreaterThan(.15);expect(judge.snapshot().find(b=>b.id==='research')?.touchingRobot).toBe(true);
   lift(1.37);
   for(let t=0;t<8&&side*sim.data.xpos[ch*3+1]>13.5*IN;t+=1/fps)step(1/fps,['ShiftLeft','KeyW','KeyQ']);
   step(.3,['KeyQ']);step(1,['KeyE']);step(.5,[]);step(1,['ShiftLeft','KeyS']);step(3,[]);
   const score=scoreBags(judge.snapshot(),GOALS);console.log('floor-to-L4',{fps,goal,yaw,bag:pos(),score:score.perBag.research,time:sim.data.time});
   expect(score.perBag.research.goal).toBe(`L4-${goal}`);expect(score.perBag.research.points).toBe(16);
   step(3,[]);expect(scoreBags(judge.snapshot(),GOALS).perBag.research.goal).toBe(`L4-${goal}`);
   expect(sim.bags).toHaveLength(21);expect(Array.from(sim.data.qpos).every(Number.isFinite)).toBe(true);
  }finally{sim.dispose();}
 },20000);
});
