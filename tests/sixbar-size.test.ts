import {expect,it} from 'vitest';
import {MatchRunner} from '../src/modes/runner';
import {defaultSetup} from '../src/modes/setup';
import {checkStartSize,START_LIMITS_IN} from '../src/game/rules';
import {Sim,worldXml} from '../src/physics/sim';
import {collisionBounds} from './helpers/collisionBounds';
const IN=.0254;
it.each(['driving-skills','teamwork-solo'] as const)('compiled collision geometry fits every start limit in %s',async mode=>{
 const r=new MatchRunner(),s=defaultSetup(mode);s.robots[0].robot='sixbar';s.loader='manual';
 try{
  await r.start(s);
  for(const phase of ['spawn','settled']){
   if(phase==='settled')for(let i=0;i<198;i++)r.frame(1/60,[]);
   const robot=r.robots[0],b=collisionBounds(r.sim,robot.geoms,robot.ctrl.bodies.chassis),inches=b.span.map(v=>v/IN);
   expect(b.count).toBe(robot.geoms.size);expect(b.count).toBe(24);
   expect(inches[0]).toBeLessThanOrEqual(START_LIMITS_IN.length);expect(inches[1]).toBeLessThanOrEqual(START_LIMITS_IN.width);expect(inches[2]).toBeLessThanOrEqual(START_LIMITS_IN.height);
   expect(checkStartSize(inches[0],inches[1],inches[2])).toEqual([]);
   console.log({mode,phase,inches,geoms:b.count,extremes:b.extremes});
  }
 }finally{r.sim.dispose();}
},20000);
it('measures an oversized rotated collision box and preserves the start warning',async()=>{
 const sim=new Sim();
 try{
  await sim.load(worldXml('',[],`<body name="robot:oversize" pos="0 0 .0254" euler="0 0 45"><geom name="robot:oversize:box" type="box" size="${10.05*IN} ${IN} ${IN}"/></body>`),[]);
  const {mj,model:m}=sim,b=mj.mj_name2id(m,mj.mjtObj.mjOBJ_BODY.value,'robot:oversize'),g=mj.mj_name2id(m,mj.mjtObj.mjOBJ_GEOM.value,'robot:oversize:box');
  const bounds=collisionBounds(sim,[g],b),inches=bounds.span.map(v=>v/IN);
  expect(inches[0]).toBeCloseTo(20.1,10);expect(inches[1]).toBeCloseTo(2,10);expect(inches[2]).toBeCloseTo(2,10);
  expect(checkStartSize(...inches as [number,number,number])).toEqual([{code:'start-length',message:'Start length 20.1 in exceeds 20 in.'}]);
 }finally{sim.dispose();}
});
