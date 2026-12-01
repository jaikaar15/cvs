import { MatchRunner } from '../src/modes/runner';
import { defaultSetup } from '../src/modes/setup';
import { emptyInput, mapKeys, PLAYER1_KEYS } from '../src/input/keyboard';
const idle=emptyInput(),drive=mapKeys(new Set(['ShiftLeft','KeyW']),PLAYER1_KEYS),fire=mapKeys(new Set(['KeyX']),PLAYER1_KEYS);
for(const delay of [0, .5, 1]) { const fps=20,driveTime=1.65;
 const r=new MatchRunner(),setup=defaultSetup('practice');setup.robots[0].robot='robohive';setup.drill='manual-l3';await r.start(setup);
 try {
 const step=(s:number,input=idle)=>{for(let i=0;i<Math.ceil(s*fps);i++)r.frame(1/fps,[input]);};
 while(r.phase==='countdown')step(1/fps);step(2);step(driveTime,drive);
 const ctrl=r.robots[0].ctrl;for(let i=0;i<4*fps&&!ctrl.readySlingshot;i++)step(1/fps);
 step(delay);
 const before={pose:r.robotPose(),elapsed:r.elapsed,ready:ctrl.readySlingshot};
 const old=(ctrl as any).launchStep.bind(ctrl);let launch;
 (ctrl as any).launchStep=(...args:any[])=>{old(...args);if((ctrl as any).launch?.since!==undefined)launch=JSON.parse(JSON.stringify((ctrl as any).launch));};
 step(1/fps,fire);step(6);
 console.log(JSON.stringify({fps,driveTime,delay,before,launch,goal:r.live().score.perBag['red-1']}));
 }finally{r.sim.dispose();}await new Promise(resolve=>setTimeout(resolve,0));
}
