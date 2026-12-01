// Diagnostic only. Run serially on a quiet host. None of these XML variants changes application code.
// Static-body layout preserves shapes but can change contact order/trajectories; the plane also changes the outer floor boundary.
import loadMujoco from '@mujoco/mujoco';
import { execFileSync } from 'node:child_process';
import { cpus, hostname } from 'node:os';
import { resolve } from 'node:path';
import { writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const mainRoot = resolve(process.env.CVS_MAIN ?? '.');
const coreRoot = resolve(process.env.CVS_CORE ?? '.');
async function source(root: string) {
  return {
    field: await import(`${root}/src/game/field.ts`),
    sim: await import(`${root}/src/physics/sim.ts`),
    robot: await import(`${root}/src/physics/robotMjcf.ts`),
    control: await import(`${root}/src/physics/robotControl.ts`),
    spec: await import(`${root}/src/robots/robohiveSpec.ts`),
  };
}
const main = await source(mainRoot), core = await source(coreRoot);
const beforeRoot = process.env.CVS_BEFORE ? resolve(process.env.CVS_BEFORE) : undefined;
const before = beforeRoot ? await source(beforeRoot) : undefined;
const mj = await loadMujoco();
const frame = (s: typeof main) => s.field.fieldMjcf().split('\n').filter((l: string) => l.includes('name="field:wall-structure-'));
const oldFrame = frame(main);
const variants = [
  { name: 'main', source: main, field: main.field.fieldMjcf() },
  { name: 'core', source: core, field: core.field.fieldMjcf() },
  { name: 'core-old-brace-diagnostic', source: core, field: core.field.fieldMjcf().split('\n').filter((l: string) => !l.includes('name="field:wall-structure-')).concat(oldFrame).join('\n') },
  { name: 'core-floor-body', source: core, field: core.field.fieldMjcf().replace(/(<geom[^\n]*name="field:floor"[^\n]*\/>)/g, '<body name="static:floor">$1</body>') },
  { name: 'core-static-bodies', source: core, field: core.field.fieldMjcf().replace(/<geom[^\n]*\/>/g, (geom: string) => '<body name="static:' + geom.match(/name="([^"]+)"/)![1] + '">' + geom + '</body>') },
  { name: 'core-floor-plane', source: core, field: core.field.fieldMjcf().replace(/(<geom[^\n]*name="field:floor"[^\n]*)type="box" pos="[^"]+" size="[^"]+"/, '$1type="plane" pos="0 0 0" size="3 3 .1"') },
  { name: 'core-robot-first', source: core, field: core.field.fieldMjcf() },
  { name: 'core-no-midphase', source: core, field: core.field.fieldMjcf() },
  { name: 'core-dense', source: core, field: core.field.fieldMjcf() },
  { name: 'core-sparse', source: core, field: core.field.fieldMjcf() },
  ...(before ? [{ name: 'before', source: before, field: before.field.fieldMjcf() }] : []),
].filter(v => (process.env.CVS_VARIANTS ?? 'core,core-floor-body,core-static-bodies,core-floor-plane,core-no-midphase').split(',').includes(v.name));
const command = (left=0,right=0,arm=0,intake=0,aux=0) => ({left,right,arm,intake,aux});
const steps = 2000, repeats = Number(process.env.CVS_REPEATS ?? 7);
const samples: any[] = [];
function run(v: typeof variants[number], iteration: number) {
  const s=v.source, spec=s.spec.ROBOHIVE_PHYSICS;
  const bags=s.field.BAG_STARTS.map(({id,color,x,y,yawDeg}: any)=>({id,color,x,y,yawDeg}));
  const robot=s.robot.robotXml(spec,s.field.ROBOT_STARTS.red,0);
  let xml=s.sim.worldXml(v.field,bags,robot,s.robot.robotActuatorsXml(spec));
  if(v.name==='core-robot-first')xml=xml.replace(robot,'').replace('<worldbody>','<worldbody>'+robot);
  if(v.name==='core-no-midphase')xml=xml.replace('cone="pyramidal"/>','cone="pyramidal"><flag midphase="disable"/></option>');
  if(v.name==='core-dense')xml=xml.replace('<option ','<option jacobian="dense" ');
  if(v.name==='core-sparse')xml=xml.replace('<option ','<option jacobian="sparse" ');
  const m=mj.MjModel.from_xml_string(xml),d=new mj.MjData(m);
  mj.mj_forward(m,d);
  const rc=new s.control.RobotController(mj,m,d,spec);
  const advance=(n:number,c:any)=>{rc.setCommand(c);for(let i=0;i<n;i++){rc.applyStep();mj.mj_step(m,d);}};
  advance(100,command());
  let controllerMs=0,physicsMs=0;
  const start=performance.now();
  for(let i=0;i<steps;i++) {
    if(i===0)rc.setCommand(command(.5,.5));
    if(i===600)rc.setCommand(command(-.5,.5,.5,0,1));
    const a=performance.now();rc.applyStep();const b=performance.now();mj.mj_step(m,d);const c=performance.now();
    controllerMs+=b-a;physicsMs+=c-b;
  }
  const msPerStep=(performance.now()-start)/steps;
  // Freeze the resulting pose and time collision detection alone. No integration,
  // controller calls, solver or score work; this separates added brace broadphase cost.
  for(let i=0;i<100;i++)mj.mj_collision(m,d);
  const collisionStart=performance.now();
  for(let i=0;i<1000;i++)mj.mj_collision(m,d);
  const collisionMsPerCall=(performance.now()-collisionStart)/1000;
  const result={variant:v.name,iteration,msPerStep,realTimeFactor:s.sim.TIMESTEP*1000/msPerStep,controllerMsPerStep:controllerMs/steps,physicsMsPerStep:physicsMs/steps,collisionMsPerCall,ngeom:m.ngeom,nbody:m.nbody,nv:m.nv,ncon:d.ncon,qpos:Array.from(d.qpos),qvel:Array.from(d.qvel)};
  d.delete();m.delete();
  return result;
}
// Discard one full run of every variant to warm WASM/JS compilation consistently.
for(const v of variants)run(v,-1);
for(let i=0;i<repeats;i++) {
  const order=i%2===0?variants:[...variants].reverse();
  for(const v of order){const r=run(v,i);samples.push(r);console.log(JSON.stringify({...r,qpos:undefined,qvel:undefined}));}
}
const median=(a:number[])=>{const b=[...a].sort((x,y)=>x-y);return b[Math.floor(b.length/2)];};
const summary=variants.map(v=>({variant:v.name,...Object.fromEntries(['msPerStep','realTimeFactor','controllerMsPerStep','physicsMsPerStep','collisionMsPerCall'].map(k=>[k,median(samples.filter(s=>s.variant===v.name).map(s=>s[k]))]))}));
if(before && variants.some(v=>v.name==='before') && variants.some(v=>v.name==='core')) {
  for(let i=0;i<repeats;i++) {
    const a=samples.find(s=>s.variant==='before'&&s.iteration===i),b=samples.find(s=>s.variant==='core'&&s.iteration===i);
    assert.deepEqual(b.qpos,a.qpos,'The controller optimization changed final positions');
    assert.deepEqual(b.qvel,a.qvel,'The controller optimization changed final velocities');
  }
}
const sha=(cwd:string)=>execFileSync('git',['rev-parse','HEAD'],{cwd,encoding:'utf8'}).trim();
const data={date:new Date().toISOString(),host:hostname(),cpu:cpus()[0].model,node:process.version,mainCommit:sha(mainRoot),coreCommit:sha(coreRoot),coreDiff:execFileSync('git',['diff','--','src'],{cwd:coreRoot,encoding:'utf8'}),beforeCommit:beforeRoot?sha(beforeRoot):undefined,steps,repeats,warmup:'one discarded full run per variant; 100 idle steps per measured world',order:'alternating forward/reverse; no parallel benchmark',diagnostic:'In-memory XML diagnostics only. Static body layouts can change numerical trajectories; the plane changes the outer floor boundary. Never applied to application source.',summary,samples};
writeFileSync(process.env.CVS_PROFILE_OUT??'/tmp/cvs-physics-profile.json',JSON.stringify(data,null,2)+'\n');
console.log(JSON.stringify(summary,null,2));
