import { beforeAll, describe, expect, it } from 'vitest';
import loadMujoco from '@mujoco/mujoco';
import { XgResearchController, differentialTorque, PTO } from '../research/xg/differential';
import { RESEARCH_PRELOAD } from '../research/xg/spec';
import { TIMESTEP } from '../src/physics/sim';
import { researchWorld } from '../research/xg/world';
import { fieldMjcf } from '../src/game/field';
import { commandFromInput } from '../src/physics/robotControl';
import { mapKeys, PLAYER1_KEYS } from '../src/input/keyboard';
import { ROBOTS } from '../src/robots/registry';
import type { RobotCommand } from '../src/robots/types';
let mj: Awaited<ReturnType<typeof loadMujoco>>;
beforeAll(async()=>{mj=await loadMujoco();});
const stop:RobotCommand={left:0,right:0,arm:0,intake:0};
const floor=fieldMjcf().split('\n').filter(s=>s.includes('name="field:floor"')).join('\n');
function world(spawn = RESEARCH_PRELOAD) {
  const model=mj.MjModel.from_xml_string(researchWorld(floor,[spawn]));
  const data=new mj.MjData(model); mj.mj_forward(model,data);
  const rc=new XgResearchController(mj,model,data);
  const bag=mj.mj_name2id(model,mj.mjtObj.mjOBJ_BODY.value,'bag:research');
  return {model,data,rc,bag,
    step(seconds:number,cmd:Partial<RobotCommand>={},each?:()=>void){rc.setCommand({...stop,...cmd});for(let n=0;n<Math.round(seconds/TIMESTEP);n++){rc.applyStep();mj.mj_step(model,data);each?.();}},
    dispose(){data.delete();model.delete();}};
}
describe('disabled XG differential research',()=>{
  it('does not enable an unverified robot',()=>{expect(ROBOTS.find(r=>r.id==='xg')?.available).toBe(false);});
  it('shares one bounded input torque and conserves shaft power for both moving outputs',()=>{
    for(const cmd of [-1,0,.5,1]) for(const arm of [-5,0,4]) for(const claw of [-7,0,3]) {
      const t=differentialTorque(cmd,arm,claw);
      expect(Math.abs(t.input)).toBeLessThanOrEqual(PTO.motor.stallTorque);
      expect(t.arm*arm+t.claw*claw).toBeCloseTo(t.input*t.speed,10);
    }
  });
  it('physically opens, closes, fires and rewinds without writing bag state',()=>{
    const w=world();
    try {
      w.step(.5);
      expect(Math.abs(w.rc.armAngle)).toBeLessThan(.04);
      w.step(.8,{intake:1});
      expect(Math.abs(w.rc.armAngle)).toBeLessThan(.04);
      const closed=w.rc.joint('claw-left');
      expect(closed).toBeGreaterThan(.25);
      expect(Math.abs(w.rc.joint('claw-right')-closed)).toBeLessThan(.02);
      const held=w.rc.armAngle;
      w.step(.3);
      expect(Math.abs(w.rc.armAngle-held)).toBeLessThan(.04);
      let high=0, minX=10;
      w.step(1.5,{aux:-1},()=>{high=Math.max(high,w.data.xpos[w.bag*3+2]);minX=Math.min(minX,w.data.xpos[w.bag*3]);});
      console.log(JSON.stringify({closed,phase:w.rc.phase,shots:w.rc.shots,high,minX,arm:w.rc.armAngle}));
      expect(w.rc.shots).toBe(1);
      expect(high).toBeGreaterThan(.4);
      expect(w.rc.armAngle).toBeGreaterThan(1);
      w.step(3,{aux:1});
      expect(Math.abs(w.rc.armAngle)).toBeLessThan(.04);
      expect(Array.from(w.data.qpos).every(Number.isFinite)).toBe(true);
    } finally {w.dispose();}
  });
  it.each([0,90])('picks up a floor bag at yaw %i through ordinary drive/claw commands',yaw=>{
    const w=world({...RESEARCH_PRELOAD,x:.2794,z:.016,yawDeg:yaw} as typeof RESEARCH_PRELOAD);
    try {
      w.step(.2);
      w.step(.8,{left:.3,right:.3});
      w.step(.8,{intake:1,left:.12,right:.12});
      w.step(.4,{arm:.5});
      w.step(.5);
      const z=w.data.xpos[3*w.bag+2],x=w.data.xpos[3*w.bag];
      console.log({yaw,z,x,arm:w.rc.armAngle,claw:w.rc.joint('claw-left')});
      expect(z).toBeGreaterThan(.07);
    } finally {w.dispose();}
  });

  it('refuses to fire when the claw cannot physically open',()=>{
    const w=world();
    try {
      w.step(.8,{intake:1});
      const j=mj.mj_name2id(w.model,mj.mjtObj.mjOBJ_JOINT.value,'robot:xg-research:claw-left');
      // Fault injection: an output hard stop represents an obstructed claw. No bag/joint teleport.
      w.model.jnt_range[2*j]=.3;
      const held=w.rc.armAngle;
      w.step(2,{aux:-1});
      expect(w.rc.phase).toBe('jammed');expect(w.rc.shots).toBe(0);
      expect(Math.abs(w.rc.armAngle-held)).toBeLessThan(.04);
    } finally {w.dispose();}
  });
  it.each([30,60,120])('runs a keyboard close/fire/wind sequence at %i FPS',fps=>{
    const w=world();
    const keys=(codes:string[],seconds:number)=>{
      const cmd=commandFromInput(mapKeys(new Set(codes),PLAYER1_KEYS));
      let remainder=0;
      for(let frame=0;frame<Math.round(seconds*fps);frame++){
        remainder+=1/fps;const ticks=Math.floor((remainder+1e-12)/TIMESTEP);remainder-=ticks*TIMESTEP;
        w.step(ticks*TIMESTEP,cmd);
      }
    };
    try {
      keys([], .5);keys(['KeyQ'],1);expect(w.rc.joint('claw-left')).toBeGreaterThan(.2);
      keys(['KeyX'],2);expect(w.rc.shots).toBe(1);expect(w.rc.armAngle).toBeGreaterThan(1);
      keys(['KeyZ'],3);expect(Math.abs(w.rc.armAngle)).toBeLessThan(.04);
      keys([], .2);keys(['KeyX'],2);expect(w.rc.shots).toBe(2);
    } finally {w.dispose();}
  });

});
