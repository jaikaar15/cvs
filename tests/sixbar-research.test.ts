import {beforeAll,describe,it,expect} from 'vitest';
import loadMujoco from '@mujoco/mujoco';
import {sixbarWorld} from '../research/sixbar/world';
import {SIXBAR_RESEARCH,SIXBAR_PRELOAD} from '../research/sixbar/spec';
import {RobotController} from '../src/physics/robotControl';
import {fieldMjcf} from '../src/game/field';
import {TIMESTEP} from '../src/physics/sim';
import {ROBOTS} from '../src/robots/registry';
let mj:Awaited<ReturnType<typeof loadMujoco>>;
beforeAll(async()=>{mj=await loadMujoco();});
const floor=fieldMjcf().split('\n').filter(s=>s.includes('name="field:floor"')).join('\n');
describe('disabled six-bar research',()=>{
 it('labels the integrated generic robot as a prototype',()=>{ const r=ROBOTS.find(r=>r.id==='sixbar')!;expect(r.name).toContain('(prototype)');expect(r.description).toContain('not a measured competition build'); });
 it('lifts a real bag with two closed pin loops and a level carrier',()=>{
  const m=mj.MjModel.from_xml_string(sixbarWorld(floor,[SIXBAR_PRELOAD]));const d=new mj.MjData(m);mj.mj_forward(m,d);
  const rc=new RobotController(mj,m,d,SIXBAR_RESEARCH);const bag=mj.mj_name2id(m,mj.mjtObj.mjOBJ_BODY.value,'bag:research');
  const step=(seconds:number,arm=0,intake=0)=>{rc.setCommand({left:0,right:0,arm,intake});for(let i=0;i<seconds/TIMESTEP;i++){rc.applyStep();mj.mj_step(m,d);}};
  try{
   expect(m.neq).toBe(3);step(.5,0,1);const start=d.xpos[3*bag+2];for(let t=0;t<5 && rc.armAngle<1.32;t+=.02) step(.02,.65,1);step(.5,0,1);
   const c=rc.bodies.mech.carrier,z=d.xpos[3*bag+2],up=d.xmat[9*c+8];
   console.log({start,z,up,arm:rc.armAngle,joints:['lower','middle','upper','carrier'].map(n=>rc.joint(n))});
   expect(z).toBeGreaterThan(.61);expect(up).toBeGreaterThan(.99);
   expect(Math.abs(rc.joint('lower')-rc.armAngle)).toBeLessThan(.02);
   expect(Math.abs(rc.joint('middle')+rc.armAngle)).toBeLessThan(.02);
   expect(Math.abs(rc.joint('upper')-rc.armAngle)).toBeLessThan(.02);
   expect(Math.abs(rc.joint('carrier')+rc.armAngle)).toBeLessThan(.02);
   expect(Array.from(d.qpos).every(Number.isFinite)).toBe(true);
  }finally{d.delete();m.delete();}
 });
});

it.each([30,60,120].flatMap(fps=>['a','b'].map(goal=>({fps,goal}))))('physically places and holds L4-$goal at $fps FPS',async({fps,goal})=>{
 const {Sim}=await import('../src/physics/sim');const {LiveReferee}=await import('../src/game/live');
 const {GOALS}=await import('../src/game/field');const {scoreBags}=await import('../src/game/referee');
 const {mapKeys,PLAYER1_KEYS}=await import('../src/input/keyboard');const {commandFromInput}=await import('../src/physics/robotControl');
 const IN=.0254,side=goal==='a'?1:-1,pose={x:side*12*IN,y:side*24*IN,yawDeg:side*-90};
 const bag={...SIXBAR_PRELOAD,x:pose.x,y:pose.y-side*SIXBAR_PRELOAD.x,yawDeg:pose.yawDeg};
 const sim=new Sim();await sim.load(sixbarWorld(fieldMjcf(),[bag],pose),[bag]);
 const rc=new RobotController(sim.mj,sim.model,sim.data,SIXBAR_RESEARCH);sim.beforeStep=()=>rc.applyStep();
 const judge=new LiveReferee(sim,GOALS),ch=rc.bodies.chassis;
 const step=(seconds:number,codes:string[])=>{rc.setCommand(commandFromInput(mapKeys(new Set(codes),PLAYER1_KEYS)));for(let i=0;i<Math.round(seconds*fps);i++)sim.advance(1/fps);};
 try{
  step(.5,['KeyQ']);
  for(let t=0;t<5 && rc.armAngle<1.37;t+=1/fps)step(1/fps,['KeyR','KeyQ']);
  step(.3,['KeyQ']);
  for(let t=0;t<6 && side*sim.data.xpos[3*ch+1]>13.5*IN;t+=1/fps)step(1/fps,['ShiftLeft','KeyW','KeyQ']);
  step(.3,['KeyQ']);step(1,['KeyE']);step(.5,[]);step(.7,['ShiftLeft','KeyS']);step(3,[]);
  const score=scoreBags(judge.snapshot(),GOALS),b=sim.bagBodyIds[0][0];
  console.log('L4 placement',{fps,goal,pose:Array.from(sim.data.xpos.slice(ch*3,ch*3+3)),arm:rc.armAngle,bag:Array.from(sim.data.xpos.slice(b*3,b*3+3)),points:score.total,contacts:score.total?undefined:Array.from({length:sim.data.ncon},(_,i)=>{const c=sim.data.contact.get(i);return[sim.mj.mj_id2name(sim.model,sim.mj.mjtObj.mjOBJ_GEOM.value,c.geom1),sim.mj.mj_id2name(sim.model,sim.mj.mjtObj.mjOBJ_GEOM.value,c.geom2)];}).filter(c=>c.some(n=>n?.startsWith('bag:')))});
  expect(score.perBag.research.goal).toBe(`L4-${goal}`);expect(score.perBag.research.points).toBe(16);
  step(3,[]);expect(scoreBags(judge.snapshot(),GOALS).perBag.research.goal).toBe(`L4-${goal}`);
 }finally{sim.dispose();}
},20000);

it.each([0,90])('picks a floor bag at yaw %i with normal drive/intake/lift commands',async(yaw)=>{
 const {Sim}=await import('../src/physics/sim');const {mapKeys,PLAYER1_KEYS}=await import('../src/input/keyboard');
 const {commandFromInput}=await import('../src/physics/robotControl');
 const bag={...SIXBAR_PRELOAD,x:15*.0254,z:.016,yawDeg:yaw};
 const sim=new Sim();await sim.load(sixbarWorld(floor,[bag]),[bag]);
 const rc=new RobotController(sim.mj,sim.model,sim.data,SIXBAR_RESEARCH);sim.beforeStep=()=>rc.applyStep();
 const step=(seconds:number,codes:string[])=>{rc.setCommand(commandFromInput(mapKeys(new Set(codes),PLAYER1_KEYS)));for(let i=0;i<Math.round(seconds*60);i++)sim.advance(1/60);};
 try{
  step(.2,[]);step(1,['ShiftLeft','KeyW','KeyQ']);step(.5,['KeyQ']);
  step(1,['KeyR','KeyQ']);step(.5,['KeyQ']);
  const z=sim.data.xpos[sim.bagBodyIds[0][0]*3+2];console.log('floor pickup',{yaw,z});expect(z).toBeGreaterThan(.1);
 }finally{sim.dispose();}
});
