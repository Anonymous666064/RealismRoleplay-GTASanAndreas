import RAPIER from '@dimforge/rapier3d-compat';

export const GROUND_Z_FALLBACK=20;

/** CWorld::FindGroundZForCoord (iOS 0x100275120) searches the full column for buildings and dummies. */
export function findGroundZForCoord(world:RAPIER.World,x:number,z:number,isGround?:(collider:RAPIER.Collider)=>boolean){
 return groundHeight(world,x,z,isGround)??GROUND_Z_FALLBACK;
}

function groundHeight(world:RAPIER.World,x:number,z:number,isGround?:(collider:RAPIER.Collider)=>boolean){
 const hit=world.castRay(new RAPIER.Ray({x,y:1000,z},{x:0,y:-1,z:0}),2000,true,
  RAPIER.QueryFilterFlags.ONLY_FIXED|RAPIER.QueryFilterFlags.EXCLUDE_SENSORS,undefined,undefined,undefined,isGround);
 return hit?1000-hit.timeOfImpact:undefined;
}

/** One authored ground lookup in renderer axes, shared by a leader and its teleported group. */
export interface DeferredScriptGround{
 readonly x:number;readonly z:number;readonly offset:number;
 height?:number;
}

export interface ScriptGroundPosition{
 x:number;y:number;z:number;
 /** Resolve the destination height when collision is available. */
 groundPending?:DeferredScriptGround;
}

export function resolveDeferredScriptGround(world:RAPIER.World,destination:DeferredScriptGround){
 if(destination.height===undefined){
  const floor=groundHeight(world,destination.x,destination.z);
  if(floor!==undefined)destination.height=floor+destination.offset;
 }
 return destination.height;
}

/** Query installed terrain before Rapier's next broad-phase update. Scene
 * transfers happen while paused; stepping physics just to refresh a spawn
 * query would also advance every existing vehicle. */
export function fixedGroundDistance(world:RAPIER.World,x:number,z:number,top=1000,maxDistance=2000){
 const ray=new RAPIER.Ray({x,y:top,z},{x:0,y:-1,z:0});
 let nearest=Infinity;
 world.forEachCollider(collider=>{
  const body=collider.parent();
  if(!collider.isEnabled()||collider.isSensor()||body&&(!body.isFixed()||!body.isEnabled()))return;
  const hit=collider.castRayAndGetNormal(ray,Math.min(maxDistance,nearest),true);
  if(hit)nearest=Math.min(nearest,hit.timeOfImpact);
 });
 return Number.isFinite(nearest)?nearest:undefined;
}
