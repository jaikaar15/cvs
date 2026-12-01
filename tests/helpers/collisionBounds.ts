import type {Sim} from '../../src/physics/sim';
/** Exact support of compiled primitive collision geoms in the robot's yaw frame.
 * Keep world Z vertical (do not rotate away chassis roll/pitch); never use nominal spec dimensions.
 * Every supplied collision geom participates. Unsupported shapes fail instead of being omitted.
 */
export function collisionBounds(sim:Sim,geoms:Iterable<number>,chassis:number){
 const {model:m,data:d,mj}=sim,c=chassis*9,yaw=Math.atan2(d.xmat[c+3],d.xmat[c]);
 const axes=[[Math.cos(yaw),Math.sin(yaw),0],[-Math.sin(yaw),Math.cos(yaw),0],[0,0,1]];
 const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity],extremes=axes.map(()=>({min:'',max:''}));let count=0;
 const kind=(n:keyof typeof mj.mjtGeom)=>mj.mjtGeom[n].value;
 for(const g of geoms){
  if(!(m.geom_contype[g]||m.geom_conaffinity[g]))continue;
  const t=m.geom_type[g],s=Array.from(m.geom_size.slice(g*3,g*3+3)) as number[];
  const name=mj.mj_id2name(m,mj.mjtObj.mjOBJ_GEOM.value,g);count++;
  for(let a=0;a<3;a++){
   const n=axes[a],p=n.reduce((v,x,i)=>v+x*(d.geom_xpos[g*3+i]-d.xpos[chassis*3+i]),0);
   const local=[0,1,2].map(j=>n.reduce((v,x,i)=>v+x*d.geom_xmat[g*9+i*3+j],0));
   let radius:number;
   if(t===kind('mjGEOM_BOX'))radius=local.reduce((v,x,i)=>v+Math.abs(x)*s[i],0);
   else if(t===kind('mjGEOM_CYLINDER'))radius=s[0]*Math.hypot(local[0],local[1])+s[1]*Math.abs(local[2]);
   else if(t===kind('mjGEOM_CAPSULE'))radius=s[0]+s[1]*Math.abs(local[2]);
   else if(t===kind('mjGEOM_SPHERE'))radius=s[0];
   else if(t===kind('mjGEOM_ELLIPSOID'))radius=Math.hypot(...local.map((x,i)=>x*s[i]));
   else throw new Error(`Unsupported collision shape ${t}: ${name}`);
   if(p-radius<min[a]){min[a]=p-radius;extremes[a].min=name;}
   if(p+radius>max[a]){max[a]=p+radius;extremes[a].max=name;}
  }
 }
 if(!count)throw new Error('No robot collision geoms were measured');
 return {min,max,span:min.map((v,i)=>max[i]-v),count,extremes};
}
