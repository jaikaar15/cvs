import {MatchRunner} from '../src/modes/runner';
import {defaultSetup} from '../src/modes/setup';
import {collisionBounds} from '../tests/helpers/collisionBounds';
import {checkStartSize} from '../src/game/rules';
const r=new MatchRunner(),s=defaultSetup('teamwork-solo');s.robots[0].robot='sixbar';s.loader='manual';
try{await r.start(s);for(const seconds of [0,3.3]){
 for(let i=0;i<Math.round(seconds*60);i++)r.frame(1/60,[]);
 const b=collisionBounds(r.sim,r.robots[0].geoms,r.robots[0].ctrl.bodies.chassis),inches=b.span.map(v=>v/.0254);
 console.log(JSON.stringify({time:r.elapsed,arm:r.robots[0].ctrl.armAngle,...b,inches,warnings:checkStartSize(inches[0],inches[1],inches[2])}));
}}finally{r.sim.dispose();}
