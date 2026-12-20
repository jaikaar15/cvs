import {Sim} from '../src/physics/sim';import {sixbarWorld} from '../research/sixbar/world';import {SIXBAR_RESEARCH,SIXBAR_PRELOAD} from '../research/sixbar/spec';import {fieldMjcf} from '../src/game/field';import {RobotController,commandFromInput} from '../src/physics/robotControl';import {mapKeys,PLAYER1_KEYS} from '../src/input/keyboard';
const floor=fieldMjcf().split('\n').filter(s=>s.includes('name="field:floor"')).join('\n');
for(const yaw of [0,90]){
 const bag={...SIXBAR_PRELOAD,x:15*.0254,z:.016,yawDeg:yaw},sim=new Sim();await sim.load(sixbarWorld(floor,[bag]),[bag]);
 const {model:m,data:d,mj}=sim,rc=new RobotController(mj,m,d,SIXBAR_RESEARCH);sim.beforeStep=()=>rc.applyStep();
 const name=(g:number)=>mj.mj_id2name(m,mj.mjtObj.mjOBJ_GEOM.value,g)??'';
 const contacts=()=>Array.from({length:d.ncon},(_,i)=>{const c=d.contact.get(i);return{a:name(c.geom1),b:name(c.geom2),pos:Array.from(c.pos),normal:Array.from(c.frame).slice(0,3),distance:c.dist};}).filter(c=>(c.a.startsWith('bag:')&&c.b.startsWith('robot:'))||(c.b.startsWith('bag:')&&c.a.startsWith('robot:')));
 const sample=(phase:string)=>console.log(JSON.stringify({yaw,phase,time:d.time,robot:Array.from(d.xpos.slice(rc.bodies.chassis*3,rc.bodies.chassis*3+3)),bag:Array.from(d.xpos.slice(sim.bagBodyIds[0][0]*3,sim.bagBodyIds[0][0]*3+3)),arm:rc.armAngle,rollerAngles:['intake','nose'].map(n=>{try{return rc.joint('roller:'+n);}catch{return null;}}),contacts:contacts()}));
 const step=(seconds:number,codes:string[],phase:string)=>{rc.setCommand(commandFromInput(mapKeys(new Set(codes),PLAYER1_KEYS)));for(let n=0;n<Math.round(seconds*60);n++){sim.advance(1/60);if(n%15===14)sample(phase);}sample(phase+'-end');};
 sample('start');step(.2,[],'settle');step(1,['ShiftLeft','KeyW','KeyQ'],'approach');step(.5,['KeyQ'],'intake');step(1,['KeyR','KeyQ'],'lift');step(.5,['KeyQ'],'hold');sim.dispose();
}
