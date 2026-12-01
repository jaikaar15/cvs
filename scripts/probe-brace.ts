import { MatchRunner } from '../src/modes/runner';
import { defaultSetup } from '../src/modes/setup';
import { emptyInput } from '../src/input/keyboard';
import { IN } from '../src/types';
const idle=emptyInput();
for(const lane of [30,31]){
 const r=new MatchRunner(),setup=defaultSetup('practice');setup.robots[0].robot='robohive';setup.drill='stm';await r.start(setup);
 try{
 const {mj,model,data}=r.sim,robot=r.robots[0],body=robot.ctrl.bodies.chassis,pose=model.jnt_qposadr[model.body_jntadr[body]];
 data.qpos.set([-1*IN,lane*IN],pose);mj.mj_forward(model,data);
 const names=Array.from({length:model.ngeom},(_,g)=>mj.mj_id2name(model,mj.mjtObj.mjOBJ_GEOM.value,g)??''),pairs=new Map<string,number>();
 const before=r.sim.beforeStep;r.sim.beforeStep=()=>{before?.();const list=data.contact;for(let i=0;i<list.size();i++){const q=list.get(i)!;if((/field:(wall-structure|barrier)/.test(names[q.geom1])&&robot.geoms.has(q.geom2))||(/field:(wall-structure|barrier)/.test(names[q.geom2])&&robot.geoms.has(q.geom1))){const key=names[q.geom1]+' / '+names[q.geom2];pairs.set(key,(pairs.get(key)??0)+1);}q.delete?.();}list.delete?.();};
 for(let i=0;i<240;i++)r.frame(1/60,[idle]);
 for(let i=0;i<120;i++)r.frame(1/60,[{...idle,leftY:-.18}]);
 console.log(JSON.stringify({lane,pose:r.robotPose(),contacts:[...pairs]}));
 }finally{r.sim.dispose();}await new Promise(resolve=>setTimeout(resolve,0));
}
