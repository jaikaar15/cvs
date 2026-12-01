import {afterEach,expect,it} from 'vitest';
import * as THREE from 'three';
import {MatchRunner} from '../src/modes/runner';
import {defaultSetup,type MatchResult} from '../src/modes/setup';
import {mapKeys,PLAYER1_KEYS} from '../src/input/keyboard';
import {buildSixbarVisual} from '../src/robots/sixbarVisual';
import {poseRobotBodies} from '../src/render/matchView';
import {validateRoutine,supports,type Routine} from '../src/autonomous/model';
import {parseTeam,saveTeam,teamSetup,TEAM_KEY} from '../src/ui/team';
import {memoryStorage} from '../src/ui/storage';
const IN=.0254;
afterEach(()=>new Promise<void>(resolve=>setTimeout(resolve,0)));

const routes=[
 ...[30,60,120].flatMap(fps=>[1,-1].map(side=>({fps,side,retreat:22,plows:false}))),
 ...[21.5,22.5].flatMap(retreat=>[1,-1].map(side=>({fps:60,side,retreat,plows:false}))),
 // Positive rule control: the old 24-inch route transports blue-5 while carrying yellow-1.
 {fps:60,side:-1,retreat:24,plows:true},
];
it.each(routes)('normal match floor bag → L4, finish/reset: side $side / $fps FPS / retreat $retreat / SG6 $plows',async({fps,side,retreat,plows})=>{
 const r=new MatchRunner(),setup=defaultSetup(side===1?'driving-skills':'teamwork-solo');setup.robots[0].robot='sixbar';setup.loader='manual';
 const target=side===1?'skills-yellow-4':'yellow-1',goal=side===1?'L4-a':'L4-b';let result:MatchResult|undefined;r.onEnd=value=>{result=value;};
 const step=(seconds:number,codes:string[]=[])=>{for(let i=0;i<Math.round(seconds*fps);i++)r.frame(1/fps,[mapKeys(new Set(codes),PLAYER1_KEYS)]);};
 const pose=()=>r.robotPose(),wrap=(x:number)=>Math.atan2(Math.sin(x),Math.cos(x));
 const until=(test:()=>boolean,keys:string[],max=8)=>{for(let t=0;t<max&&!test();t+=1/fps)step(1/fps,keys);expect(test()).toBe(true);};
 const turn=(deg:number,hold=false)=>{for(let t=0;t<7;t+=1/fps){const e=wrap(deg*Math.PI/180-pose().heading);if(Math.abs(e)<.015)break;step(1/fps,['ShiftLeft',e>0?'KeyA':'KeyD',...(hold?['KeyQ']:[])]);}step(.2,hold?['KeyQ']:[]);};
 const bagY=()=>r.sim.data.xpos[r.sim.bagBodyIds[r.bags.findIndex(b=>b.id===target)][0]*3+1];
 const bagZ=()=>r.sim.data.xpos[r.sim.bagBodyIds[r.bags.findIndex(b=>b.id===target)][0]*3+2];
 try{
  await r.start(setup);expect(r.bags).toHaveLength(side===1?29:38);expect(r.bags.find(b=>b.id===target)).toMatchObject({x:side*6*IN,y:side*6*IN});
  step(3.3);expect(Math.abs(pose().x)).toBeLessThan(.01);expect(Math.abs(pose().y-side*26*IN)).toBeLessThan(.015);expect(bagZ()).toBeLessThan(.03);
  step(1,['KeyE']);step(.5);until(()=>side*pose().y<=20*IN,['ShiftLeft','KeyW']);step(.2);
  turn(side===1?0:180);until(()=>side*pose().x>=12*IN,['ShiftLeft','KeyW']);step(.2);
  turn(-side*90);until(()=>side*(pose().y-bagY())<=10.5*IN,['ShiftLeft','KeyW','KeyQ']);step(.5,['KeyQ']);
  until(()=>side*pose().y>=retreat*IN,['ShiftLeft','KeyS','KeyQ']);until(()=>r.robots[0].ctrl.armAngle>=.65,['KeyR','KeyQ']);step(.3,['KeyQ']);
  expect(bagZ()).toBeGreaterThan(.15);expect(r.referee.snapshot().find(b=>b.id===target)?.touchingRobot).toBe(true);
  turn(side===1?0:180,true);until(()=>side*pose().x>=18*IN,['ShiftLeft','KeyW','KeyQ']);step(.2,['KeyQ']);
  turn(-side*90,true);until(()=>r.robots[0].ctrl.armAngle>=1.37,['KeyR','KeyQ']);step(.3,['KeyQ']);
  until(()=>side*pose().y<=13.2*IN,['ShiftLeft','KeyW','KeyQ']);step(.3,['KeyQ']);step(1,['KeyE']);step(.5);step(1,['ShiftLeft','KeyS']);step(3);
  expect(r.live().score.perBag[target]).toEqual({goal,points:16});expect(r.referee.snapshot().find(b=>b.id===target)?.touchingRobot).toBe(false);
  for(let t=0;t<65&&r.phase!=='ended';t+=1/fps)step(1/fps);
  expect(r.phase).toBe('ended');expect(result?.score.perBag[target]).toEqual({goal,points:16});expect(r.elapsed).toBeGreaterThanOrEqual(60);
  step(3);expect(bagZ()).toBeGreaterThan(.61);expect(r.live().score.perBag[target].points).toBe(16);
  if(plows)expect(result?.warnings.some(w=>w.code==='SG6')).toBe(true);
  else expect(result?.warnings).toEqual([]);
  console.log({fps,side,retreat,plows,target,goal,score:result?.score.perBag[target],elapsed:r.elapsed,warnings:result?.warnings});
  await r.start(setup);step(3.2);expect(r.elapsed).toBeLessThan(.3);expect(r.live().score.perBag[target].points).toBe(0);expect(bagZ()).toBeLessThan(.03);expect(r.robots[0].slot.robot).toBe('sixbar');
 }finally{r.sim.dispose();}
},120000);

it('names both sets of physical pin loops separately and matches visual joints to compiled bodies',async()=>{
 const r=new MatchRunner(),s=defaultSetup('teamwork-local');s.robots.forEach(x=>x.robot='sixbar');s.loader='manual';
 try{
  await r.start(s);expect(r.sim.model.neq).toBe(6);
  for(let i=0;i<220;i++)r.frame(.02,[mapKeys(new Set(['KeyR','KeyQ']),PLAYER1_KEYS)]);
  expect(r.robots[0].ctrl.armAngle).toBeGreaterThan(.5);expect(r.robots[1].ctrl.armAngle).toBeLessThan(.02);
  const v=await buildSixbarVisual(),{model:m,data:d,mj}=r.sim,rr=r.robots[0],p=`robot:${rr.spec.id}:`,b=rr.ctrl.bodies.chassis;
  poseRobotBodies(v,rr.ctrl.bodies,d);v.root.updateMatrixWorld(true);
  for(const name of ['arm','lower','middle','upper','carrier','roller:nose','roller:intake']){
   const id=mj.mj_name2id(m,mj.mjtObj.mjOBJ_BODY.value,p+name),g=v.root.getObjectByName('sixbar:'+name)!;
   const actual=g.getWorldPosition(new THREE.Vector3()),expected=new THREE.Vector3().fromArray(Array.from(d.xpos.slice(id*3,id*3+3)));
   expect(actual.distanceTo(expected)).toBeLessThan(.00002);
   const rot=g.getWorldQuaternion(new THREE.Quaternion()),physical=new THREE.Quaternion(d.xquat[id*4+1],d.xquat[id*4+2],d.xquat[id*4+3],d.xquat[id*4]);expect(Math.abs(rot.dot(physical))).toBeGreaterThan(.999999);
  }
 }finally{r.sim.dispose();}
},30000);

it('preserves team selection, cancels lift presets manually and supports cancellable autonomous control without STM',async()=>{
 const storage=memoryStorage();saveTeam({version:1,name:'Prototype practice',robot:'sixbar'},storage);const setup=teamSetup(parseTeam(storage.getItem(TEAM_KEY))!);expect(setup.robots[0].robot).toBe('sixbar');
 const r=new MatchRunner();const step=(s:number,keys:string[]=[])=>{for(let i=0;i<Math.round(s*60);i++)r.frame(1/60,[mapKeys(new Set(keys),PLAYER1_KEYS)]);};
 try{
  await r.start(setup);step(3.3);r.setArmPreset(0,'top');step(.5);step(.4,['KeyF']);const angle=r.robots[0].ctrl.armAngle;step(.5);expect(Math.abs(r.robots[0].ctrl.armAngle-angle)).toBeLessThan(.05);expect(angle).toBeLessThan(1);
  r.pause();const time=r.elapsed;step(.5,['KeyW']);expect(r.elapsed).toBe(time);r.resume(false);step(.1);expect(r.elapsed).toBeGreaterThan(time);
  expect(supports('stm','sixbar')).toBe(false);expect(supports('fire','sixbar')).toBe(false);expect(supports('wind','sixbar')).toBe(false);
  const routine:Routine={version:1,kind:'routine',name:'Six-bar motion',robot:'sixbar',scenario:'basic',outcome:'motion',commands:[{kind:'drive',inches:4,timeout:5},{kind:'wait',seconds:20}]};
  expect(validateRoutine(routine).robot).toBe('sixbar');await r.startRoutine(routine);r.execution!.run();step(.3);r.pause();const t=r.sim.data.time;step(.3);expect(r.sim.data.time).toBe(t);r.resume(false);step(.3);expect(r.sim.data.time).toBeGreaterThan(t);r.stopRoutine();expect(r.execution!.terminal).toBe(true);
 }finally{r.sim.dispose();}
},30000);
