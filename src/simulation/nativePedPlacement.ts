import RAPIER from '@dimforge/rapier3d-compat';
import {PED_SOLVER_GROUPS} from './solverGroups';

/** CPedPlacement::FindZCoorForPed uses two vertical probes and retains the higher valid ground. */
export function pedPlacementGround(world:RAPIER.World,origin:RAPIER.Vector3,player:RAPIER.Collider,
 isSurface?:(collider:RAPIER.Collider)=>boolean){
 const top=origin.y+.5;
 let ground=-Infinity;
 for(const [x,z] of [[origin.x,origin.z],[origin.x+.1,origin.z-.1]]){
  const hit=world.castRay(new RAPIER.Ray({x,y:top,z},{x:0,y:-1,z:0}),100.5,true,RAPIER.QueryFilterFlags.EXCLUDE_SENSORS,
   undefined,player,undefined,c=>c.solverGroups()!==PED_SOLVER_GROUPS&&isSurface?.(c)!==false);
  if(hit)ground=Math.max(ground,top-hit.timeOfImpact);
 }
 return ground>=-99?ground:undefined;
}
