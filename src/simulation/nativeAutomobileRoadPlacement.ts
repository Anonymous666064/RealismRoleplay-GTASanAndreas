import RAPIER from '@dimforge/rapier3d-compat';
import {Euler,Quaternion,Vector3} from 'three';

interface AutomobileRoadPose {frontY:number;rearY:number;frontHeight:number;rearHeight:number}

/** CAutomobile::PlaceOnRoadProperly (iOS 0x10044ded8), shared by cars and quads. */
export function placeAutomobileOnRoad(world:RAPIER.World,body:RAPIER.RigidBody,pose:AutomobileRoadPose,building?:(collider:RAPIER.Collider)=>boolean){
 const p=body.translation(),q=new Quaternion().copy(body.rotation());
 const forward=new Vector3(0,0,-1).applyQuaternion(q),flat=Math.hypot(forward.x,forward.z)||1;
 const fx=forward.x/flat,fz=forward.z/flat;
 const ground=(x:number,z:number)=>{
  let best:number|undefined;
  for(const dir of [1,-1]){
   const hit=world.castRay(new RAPIER.Ray({x,y:p.y,z},{x:0,y:dir,z:0}),5,true,
    RAPIER.QueryFilterFlags.ONLY_FIXED|RAPIER.QueryFilterFlags.EXCLUDE_SENSORS,undefined,undefined,undefined,building);
   if(hit&&(best===undefined||hit.timeOfImpact<Math.abs(best-p.y)))best=p.y+dir*hit.timeOfImpact;
  }
  return best??p.y;
 };
 const front=ground(p.x+fx*pose.frontY,p.z+fz*pose.frontY)+pose.frontHeight;
 const rear=ground(p.x-fx*pose.rearY,p.z-fz*pose.rearY)+pose.rearHeight;
 const length=pose.frontY+pose.rearY,pitch=Math.atan2(front-rear,length),yaw=Math.atan2(-fx,-fz);
 q.setFromEuler(new Euler(pitch,yaw,0,'YXZ'));
 body.setRotation(q,true);
 body.setTranslation({x:p.x,y:(front*pose.rearY+rear*pose.frontY)/length,z:p.z},true);
}
