import { MatchRunner } from '../src/modes/runner';
import { exampleRoutine } from '../src/autonomous/model';
const r=new MatchRunner();await r.startRoutine(exampleRoutine('stm'));r.execution!.run();let last='';
try {for(let i=0;i<6000&&!r.execution!.terminal;i++) {r.frame(1/60,[]); const marker=[r.execution!.index,r.robots[0].ctrl.shots,r.robots[0].ctrl.slingshotState,r.live().stm?.[0]].join(':');if(marker!==last){last=marker;console.log(JSON.stringify({marker,time:r.sim.data.time,pose:r.robotPose(),bag:r.bagPositions().find(b=>b.id==='red-1'),score:r.live().score.perBag['red-1']}));}}console.log('END',r.execution!.state,r.live().score.perBag['red-1']);for(let i=0;i<180;i++)r.sim.advance(1/60);console.log('SETTLED',r.referee.snapshot().find(b=>b.id==='red-1'));}finally{r.sim.dispose();}
