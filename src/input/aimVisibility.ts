import RAPIER from '@dimforge/rapier3d-compat';
import type {AimCandidate} from './aimAssist';

/** The camera should release a target behind a car. Ignore the target's own
 * vehicle so a targetable passenger can still be acquired through a window. */
export function aimVisible(world:RAPIER.World,origin:RAPIER.Vector,target:AimCandidate,isVehicle:(handle:number)=>boolean){
 const p=target.position,x=p.x-origin.x,y=p.y-origin.y,z=p.z-origin.z,d=Math.hypot(x,y,z);
 if(d<.5)return true;
 const ray=new RAPIER.Ray(origin,{x:x/d,y:y/d,z:z/d});
 return !world.castRay(ray,d-.3,true,RAPIER.QueryFilterFlags.EXCLUDE_SENSORS,undefined,undefined,undefined,collider=>{
  const body=collider.parent();
  if(!body)return true;
  return body.handle!==target.vehicleBody&&(body.isFixed()||isVehicle(body.handle));
 });
}
