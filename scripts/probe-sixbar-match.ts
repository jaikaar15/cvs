import { MatchRunner } from '../src/modes/runner';
import { defaultSetup, type ModeId } from '../src/modes/setup';
import { mapKeys, PLAYER1_KEYS } from '../src/input/keyboard';
const IN=.0254, fps=Number(process.env.FPS??60), side=Number(process.env.SIDE??1);
const mode:ModeId=side===1?'driving-skills':'teamwork-solo';
const runner=new MatchRunner(),setup=defaultSetup(mode);setup.robots[0].robot='sixbar';setup.loader='manual';
await runner.start(setup);const target=(side===1?'skills-':'')+(side===1?'yellow-4':'yellow-1');
const step=(seconds:number,codes:string[]=[])=>{for(let i=0;i<Math.round(seconds*fps);i++)runner.frame(1/fps,[mapKeys(new Set(codes),PLAYER1_KEYS)]);};
const pose=()=>runner.robotPose();const bag=()=>{const i=runner.bags.findIndex(b=>b.id===target),id=runner.sim.bagBodyIds[i][0];return Array.from(runner.sim.data.xpos.slice(id*3,id*3+3));};
const log=(phase:string)=>console.log(JSON.stringify({phase,time:runner.elapsed,pose:pose(),arm:runner.robots[0].ctrl.armAngle,bag:bag(),held:runner.live().held,score:runner.live().score.perBag[target]}));
const wrap=(x:number)=>Math.atan2(Math.sin(x),Math.cos(x));
function turn(deg:number,holding=false){for(let t=0;t<7;t+=1/fps){const e=wrap(deg*Math.PI/180-pose().heading);if(Math.abs(e)<.015)break;step(1/fps,['ShiftLeft',e>0?'KeyA':'KeyD',...(holding?['KeyQ']:[])]);}step(.2,holding?['KeyQ']:[]);log('turn '+deg);}
function until(test:()=>boolean,codes:string[],max=8){for(let t=0;t<max&&!test();t+=1/fps)step(1/fps,codes);if(!test())throw new Error('drive/lift target not reached');}
try{
 step(3.3);log('start');step(1,['KeyE']);step(.5);log('preload-out');
 until(()=>side*pose().y<=20*IN,['ShiftLeft','KeyW']);step(.2);
 turn(side===1?0:180);until(()=>side*pose().x>=12*IN,['ShiftLeft','KeyW']);step(.2);
 turn(-side*90);until(()=>side*(pose().y-bag()[1])<=10.5*IN,['ShiftLeft','KeyW','KeyQ']);step(.5,['KeyQ']);log('acquire');
 until(()=>side*pose().y>=22*IN,['ShiftLeft','KeyS','KeyQ']);
 until(()=>runner.robots[0].ctrl.armAngle>=.65,['KeyR','KeyQ']);step(.3,['KeyQ']);log('carry');
 turn(side===1?0:180,true);until(()=>side*pose().x>=18*IN,['ShiftLeft','KeyW','KeyQ']);step(.2,['KeyQ']);
 turn(-side*90,true);until(()=>runner.robots[0].ctrl.armAngle>=1.37,['KeyR','KeyQ']);step(.3,['KeyQ']);
 until(()=>side*pose().y<=13.2*IN,['ShiftLeft','KeyW','KeyQ']);step(.3,['KeyQ']);log('approach');
 step(1,['KeyE']);step(.5);step(1,['ShiftLeft','KeyS']);step(3);log('score');
 while(runner.phase!=='ended')step(1/fps);log('ended');
}finally{runner.sim.dispose();}
