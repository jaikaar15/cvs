import { MatchRunner } from '../src/modes/runner';
import { defaultSetup } from '../src/modes/setup';
import { emptyInput, mapKeys, PLAYER1_KEYS } from '../src/input/keyboard';
const idle=emptyInput(),drive=mapKeys(new Set(['ShiftLeft','KeyW']),PLAYER1_KEYS),fire=mapKeys(new Set(['KeyX']),PLAYER1_KEYS);
for(const fps of [20,30,60]) for(const driveTime of [1.6,1.65,1.7]) {
 const r=new MatchRunner(),setup=defaultSetup('practice');setup.robots[0].robot='robohive';setup.drill='manual-l3';await r.start(setup);
 try {
 const step=(s:number,input=idle)=>{for(let i=0;i<Math.ceil(s*fps);i++)r.frame(1/fps,[input]);};
 while(r.phase==='countdown')step(1/fps);step(2);step(driveTime,drive);
 const ctrl=r.robots[0].ctrl;for(let i=0;i<4*fps&&!ctrl.readySlingshot;i++)step(1/fps);
 const before={pose:r.robotPose(),elapsed:r.elapsed,ready:ctrl.readySlingshot};
 step(1/fps,fire);step(6);
 console.log(JSON.stringify({fps,driveTime,before,goal:r.live().score.perBag['red-1']}));
 }finally{r.sim.dispose();}await new Promise(resolve=>setTimeout(resolve,0));
}
