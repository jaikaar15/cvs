import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Sim } from '../../src/physics/sim';
import { fieldMjcf, BAG_STARTS, GOALS } from '../../src/game/field';
import { KeyboardDriver } from '../../src/input/keyboard';
import { commandFromInput } from '../../src/physics/robotControl';
import { XgResearchController } from './differential';
import { RESEARCH_PRELOAD } from './spec';
import { researchWorld } from './world';
import { LiveReferee } from '../../src/game/live';
import { scoreBags } from '../../src/game/referee';
const sim=new Sim(),scene=new THREE.Scene();scene.background=new THREE.Color('#111823');
const camera=new THREE.PerspectiveCamera(45,innerWidth/innerHeight,.01,30);camera.up.set(0,0,1);camera.position.set(1.2,-1.5,1.25);
const renderer=new THREE.WebGLRenderer({antialias:true});renderer.setSize(innerWidth,innerHeight);document.body.append(renderer.domElement);
const orbit=new OrbitControls(camera,renderer.domElement);orbit.target.set(0,0,.12);orbit.update();
scene.add(new THREE.HemisphereLight(0xffffff,0x8390a2,2.3));const light=new THREE.DirectionalLight(0xffffff,2);light.position.set(1,-1,3);scene.add(light);
const keyboard=new KeyboardDriver();keyboard.attach();let rc:XgResearchController,meshes:THREE.Mesh[]=[];let ready=false;
const state=document.querySelector('output')!;
let referee:LiveReferee,bagIndex=0,fixture='isolated preload',goal:string|undefined,apex=0;const goalContacts=new Set<string>();
async function restart(floor=false,side=0){
 ready=false;meshes.forEach(m=>{scene.remove(m);m.geometry.dispose();(m.material as THREE.Material).dispose();});meshes=[];
 const range=Number((document.querySelector('#range') as HTMLSelectElement).value);
 const pose=side?{x:side*(12+range)*.0254,y:side*6*.0254,yawDeg:side===1?0:180}:{x:0,y:0,yawDeg:0};
 const bag=side?{...RESEARCH_PRELOAD,x:pose.x+side*RESEARCH_PRELOAD.x,y:pose.y,yawDeg:pose.yawDeg}:floor?{...RESEARCH_PRELOAD,x:.2794,z:.016}:RESEARCH_PRELOAD;
 const bags=side?[...BAG_STARTS,bag]:[bag];bagIndex=bags.length-1;goal=side?`L4-${side===1?'a':'b'}`:undefined;
 fixture=side?`20 original field bags + research preload · non-match pose · range ${range} in`:floor?'isolated floor pickup':'isolated preload';apex=0;goalContacts.clear();
 await sim.load(researchWorld(fieldMjcf(),bags,pose),bags);rc=new XgResearchController(sim.mj,sim.model,sim.data);referee=new LiveReferee(sim,GOALS);sim.beforeStep=()=>rc.applyStep();
 camera.position.set(...(side?[2.4,-2.8,2.7]:[1.2,-1.5,1.25]) as [number,number,number]);orbit.target.set(0,0,.12);orbit.update();
 const {model:m,mj}=sim;
 for(let g=0;g<m.ngeom;g++){
  const [x,y,z]=Array.from(m.geom_size.slice(g*3,g*3+3)) as number[];let geo:THREE.BufferGeometry;
  switch(m.geom_type[g]){
   case 0:geo=new THREE.PlaneGeometry(6,6);break;
   case 2:geo=new THREE.SphereGeometry(x,16,10);break;
   case 3:geo=new THREE.CapsuleGeometry(x,2*y,5,12);geo.rotateX(Math.PI/2);break;
   case 4:geo=new THREE.SphereGeometry(1,16,10);geo.scale(x,y,z);break;
   case 5:geo=new THREE.CylinderGeometry(x,x,2*y,20);geo.rotateX(Math.PI/2);break;
   case 7:{
    const id=m.geom_dataid[g],v=m.mesh_vertadr[id],n=m.mesh_vertnum[id],f=m.mesh_faceadr[id],nf=m.mesh_facenum[id];
    geo=new THREE.BufferGeometry();
    geo.setAttribute('position',new THREE.BufferAttribute(new Float32Array(m.mesh_vert.slice(3*v,3*(v+n))),3));
    geo.setIndex(new THREE.BufferAttribute(new Uint32Array(m.mesh_face.slice(3*f,3*(f+nf))),1));
    geo.computeVertexNormals();break;
   }
   default:geo=new THREE.BoxGeometry(x*2,y*2,z*2);
  }
  const name=mj.mj_id2name(m,mj.mjtObj.mjOBJ_GEOM.value,g)??'';
  const rgba=m.geom_rgba;
  const color=name.includes('claw')?new THREE.Color(0xe56c8c):name.startsWith('robot:')?new THREE.Color(0x79aff8):new THREE.Color(rgba[4*g],rgba[4*g+1],rgba[4*g+2]);
  const mesh=new THREE.Mesh(geo,new THREE.MeshStandardMaterial({color,roughness:.7}));scene.add(mesh);meshes.push(mesh);
 }
 ready=true;
}
document.querySelector('#preload')!.addEventListener('click',()=>void restart());document.querySelector('#floor')!.addEventListener('click',()=>void restart(true));
document.querySelector('#field-a')!.addEventListener('click',()=>void restart(false,1));document.querySelector('#field-b')!.addEventListener('click',()=>void restart(false,-1));
const matrix=new THREE.Matrix4();let last=performance.now();
function frame(now:number){requestAnimationFrame(frame);const dt=Math.min((now-last)/1000,.05);last=now;if(!ready)return;
 rc.setCommand(commandFromInput(keyboard.read(0)));sim.advance(dt);
 const {data:d}=sim;
 meshes.forEach((mesh,g)=>{const o=9*g,a=d.geom_xmat;matrix.set(a[o],a[o+1],a[o+2],0,a[o+3],a[o+4],a[o+5],0,a[o+6],a[o+7],a[o+8],0,0,0,0,1);mesh.quaternion.setFromRotationMatrix(matrix);mesh.position.set(d.geom_xpos[3*g],d.geom_xpos[3*g+1],d.geom_xpos[3*g+2]);});
 const bag=sim.bagBodyIds[bagIndex][0];apex=Math.max(apex,d.xpos[bag*3+2]);const states=referee.snapshot(),target=states[bagIndex];target.goalContacts.forEach(g=>goalContacts.add(g));const score=scoreBags(states,GOALS).perBag.research,other=states.filter(b=>b.id!=='research'&&b.touchingRobot).map(b=>b.id);state.textContent=`Simulation ${d.time.toFixed(2)} s\nPTO ${rc.phase} · releases ${rc.shots}\nArm ${(rc.armAngle*180/Math.PI).toFixed(1)}°\nClaw ${(rc.joint('claw-left')*180/Math.PI).toFixed(1)}°\nBag height ${(d.xpos[bag*3+2]*100).toFixed(1)} cm\n${fixture}\nOther bags touching robot: ${other.join(',')||'none'}\nTarget ${goal??'none'} · current score ${score.points}\nApex ${(apex*100).toFixed(1)} cm · goal contact ${[...goalContacts].join(',')||'none'}`;
 renderer.render(scene,camera);
}
addEventListener('resize',()=>{camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();renderer.setSize(innerWidth,innerHeight);});
// Read-only observations for reproducible browser QA; this page is not a production build entry.
Object.defineProperty(window,'xgResearch',{get:()=>ready?{time:sim.data.time,phase:rc.phase,shots:rc.shots,arm:rc.armAngle,claw:rc.joint('claw-left'),bag:Array.from(sim.data.xpos.slice(sim.bagBodyIds[bagIndex][0]*3,sim.bagBodyIds[bagIndex][0]*3+3)),fixture,bagCount:sim.bags.length,otherBagsTouching:referee.snapshot().filter(b=>b.id!=='research'&&b.touchingRobot).map(b=>b.id),goal,apex,goalContacts:[...goalContacts],score:scoreBags(referee.snapshot(),GOALS).perBag.research}:null});
await restart();requestAnimationFrame(frame);
