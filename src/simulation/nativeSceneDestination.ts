import RAPIER from '@dimforge/rapier3d-compat';
import {Quaternion,Vector3} from 'three';
import type {ColModel} from '../assets/col';
import type {ScenePart} from '../assets/scene';
import {planSceneCollision} from '../assets/sceneCollision';
import {installNativeCollision,colliderReach,canQueryTerrainSupport} from './nativeCollision';
import {importedSpawn} from './importedSpawn';
import {requireAsset} from '../assets/binary';
import {swimEntry} from './nativeSwim';
import {CHARACTER_LIFT_LIMIT,findLiftedCharacterHeight,characterPlacementShift,RESTING_CONTACT_DEPTH,type PedPlacement} from './characterMovement';
/** Call after scene installation preflight, before retiring the old owner.
 * An isolated query world avoids stepping the live player or testing clearance
 * against the previous region's overlapping terrain. */
function queryDestination<T>(parts:ScenePart[],query:(world:RAPIER.World,handles:Set<number>,player:RAPIER.Collider)=>T):T{
 const world=new RAPIER.World({x:0,y:0,z:0});
 try{
  const plan=planSceneCollision(parts),handles=new Set<number>();
  for(const [index,part] of parts.entries())if(part.collision)for(const placement of plan.placements[index]){
   const installed=installNativeCollision(world,part.collision,placement);
   for(const handle of installed.sources.keys())handles.add(handle);
  }
  const player=world.createCollider(RAPIER.ColliderDesc.capsule(.55,.3).setTranslation(1e8,1e8,1e8));
  world.step();return query(world,handles,player);
 }finally{world.free();}
}
export function nativeSceneDestination(parts:ScenePart[],preferred?:{x:number;z:number}){
 return queryDestination(parts,(world,handles,player)=>importedSpawn(world,parts,handles,player,preferred));
}
type Position={x:number;y:number;z:number};
const UPRIGHT={x:0,y:0,z:0,w:1};
const WALKABLE_NORMAL_Y=Math.SQRT1_2;
const walkable=(hit:{normal:Position}|null)=>!!hit&&hit.normal.y>=WALKABLE_NORMAL_Y;
interface SupportQueries {
 supports?:(ray:RAPIER.Ray,length:number)=>boolean;
 blocked:(shape:RAPIER.Shape,center:Position)=>boolean;
}
/** Native water query at the retained on-foot position. A deep-water transfer can enter swimming on the next frame. */
export interface RetainedSceneWater {waterLevel?:number;swimming?:boolean}
/** Shared acceptance policy for isolated-reference and direct-collider queries. */
function supportedPosition(queries:SupportQueries,center:Position,crouched:boolean,water?:RetainedSceneWater){
 requireAsset([center.x,center.y,center.z].every(n=>Number.isFinite(n)&&Math.abs(n)<=1e7),'Invalid retained player position.');
 const halfHeight=crouched ? .35 : .6,radius=.3,foot={...center,y:center.y-halfHeight-radius};
 const level=water?.waterLevel,afloat=level!==undefined&&Number.isFinite(level)&&(swimEntry(foot.y,level)||water?.swimming===true&&foot.y<level);
 if(queries.supports&&!afloat){
  const ray=new RAPIER.Ray({x:foot.x,y:foot.y+.2,z:foot.z},{x:0,y:-1,z:0});
  requireAsset(queries.supports(ray,.4),'The new terrain does not support the current player position.');
 }
 requireAsset(!queries.blocked(new RAPIER.Capsule(halfHeight,radius),center),'The new terrain obstructs the current player position.');
 return foot;
}
/** Reference path for callers with decoded parts but no installed candidate. */
export function assertNativeSceneSupport(parts:ScenePart[],center:Position,crouched:boolean,water?:RetainedSceneWater){
 return queryDestination(parts,(world,handles,player)=>supportedPosition({
  supports:(ray,length)=>walkable(world.castRayAndGetNormal(ray,length,true,undefined,undefined,player,undefined,c=>handles.has(c.handle))),
  blocked:(shape,position)=>!!world.intersectionWithShape(position,{x:0,y:0,z:0,w:1},shape,undefined,undefined,player),
 },center,crouched,water));
}
/** Newly installed colliders have valid direct shape queries before the world's
 * broad phase sees them. Query only the candidate's handles; never step the live
 * world or include old-region/player colliders while validating replacement. */
function candidateColliders(world:RAPIER.World,handles:Iterable<number>,center:Position,extent:number){
 const colliders:RAPIER.Collider[]=[];
 let count=0;
 for(const handle of handles){
  requireAsset(++count<=20000,'Candidate support query exceeds the collider limit.');
  const reach=colliderReach(world,handle);
  if(reach&&Math.hypot(reach[0]-center.x,reach[1]-center.y,reach[2]-center.z)>reach[3]+extent)continue;
  const collider=world.getCollider(handle);
  requireAsset(collider,'Candidate collision is no longer available.');
  if(canQueryTerrainSupport(collider))colliders.push(collider);
 }
 return colliders;
}
export function assertInstalledSceneSupport(world:RAPIER.World,handles:Iterable<number>,center:Position,crouched:boolean,
 options?:RetainedSceneWater&{allowRestingGroundContact?:boolean;allowRaisedFloor?:boolean;previousSources?:{has(handle:number):boolean}}){
 // Both foot and capsule queries reach less than 2 m from the capsule centre.
 const colliders=candidateColliders(world,handles,center,2);
 let continuedSlope:RAPIER.Collider|undefined,newFloor:RAPIER.Collider|undefined,rise=0;
 const queries:SupportQueries={
  supports:(ray,length)=>{
   let closest:ReturnType<RAPIER.Collider['castRayAndGetNormal']>=null,ground:RAPIER.Collider|undefined;
   for(const collider of colliders){
    const hit=collider.castRayAndGetNormal(ray,closest?.timeOfImpact??length,true);
    if(hit&&(!closest||hit.timeOfImpact<closest.timeOfImpact)){closest=hit;ground=collider;}
   }
   if(walkable(closest)){
    if(options?.allowRaisedFloor&&ground&&options.previousSources&&!options.previousSources.has(ground.handle)
     &&ground.parent()?.isFixed()!==false&&!ground.isSensor())newFloor=ground;
    return true;
   }
   // Physics already handles sliding on this active surface. Its retained collider adds no geometry at this pose.
   if(closest&&closest.normal.y>0&&ground&&options?.previousSources?.has(ground.handle)&&ground.isEnabled()&&ground.parent()?.isFixed()!==false){
    continuedSlope=ground;
   }
   return continuedSlope!==undefined;
  },
  blocked:(shape,position)=>colliders.some(collider=>{
   if(collider===continuedSlope)return false;
   if(!collider.intersectsShape(shape,position,UPRIGHT))return false;
   if(!options?.allowRestingGroundContact)return true;
   // A streamed road mesh can overlap a standing capsule by the controller's contact allowance.
   const contact=collider.contactShape(shape,position,UPRIGHT,0);
   if(!contact||contact.normal1.y<WALKABLE_NORMAL_Y)return true;
   if(contact.distance>=-RESTING_CONTACT_DEPTH)return false;
   // Only resolve penetration into the incoming floor under the feet. The normal
   // projects penetration depth onto the vertical axis, including sloping ground.
   if(position!==center||collider!==newFloor)return true;
   rise=-contact.distance/contact.normal1.y;
   return rise>(crouched?.1:.2);
  }),
 };
 const foot=supportedPosition(queries,center,crouched,options);
 if(!rise)return foot;
 // Recheck the entire capsule at the corrected height, including overhead clearance.
 // No live body moves while a replacement is still being previewed.
 return supportedPosition(queries,{...center,y:center.y+rise},crouched,options);
}

function obstructsPose(collider:RAPIER.Collider,shape:RAPIER.Shape,position:Position,rotation:RAPIER.Rotation){
 // The controller resolves ordinary resting contacts. Reject overlaps that exceed its contact allowance.
 const contact=collider.contactShape(shape,position,rotation,0);
 return contact!==null&&contact.distance < -RESTING_CONTACT_DEPTH;
}

/** Teleport and in-air poses need room in the destination, with floor contact evaluated by physics on resume. */
export function assertInstalledPedClearance(world:RAPIER.World,handles:Iterable<number>,center:Position,crouched:boolean,placement?:PedPlacement){
 const recoverFromOverlap=placement==='origin';
 const extent=recoverFromOverlap?2+CHARACTER_LIFT_LIMIT:2;
 const colliders=candidateColliders(world,handles,center,extent).filter(collider=>!collider.isSensor());
 return supportedPosition({
  blocked:(shape,position)=>{
   const blocked=(at:Position)=>colliders.some(collider=>obstructsPose(collider,shape,at,UPRIGHT));
   if(!blocked(position))return false;
   const fixed=colliders.filter(collider=>collider.parent()?.isFixed()!==false);
   if(placement){
    const shift=characterPlacementShift(position,shape,UPRIGHT,fixed);
    if(shift&&!blocked(shift))return false;
   }
   if(!recoverFromOverlap)return true;
   // A script that places the ped by its origin can start inside the floor. Verify the pose that the
   // live controller will recover to after the swap, without moving the authored pose during script execution.
   const lifted=findLiftedCharacterHeight(position.y,y=>fixed.some(collider=>collider.intersectsShape(shape,{...position,y},UPRIGHT)));
   return lifted===undefined||blocked({...position,y:lifted});
  },
 },center,crouched);
}

type Bounds=Pick<ColModel['bounds'],'min'|'max'>;
const boundingBoxReach=(bounds:Bounds)=>Math.hypot(...bounds.max.map((max,i)=>Math.max(Math.abs(max),Math.abs(bounds.min[i]))));

/** A scripted vehicle placement may be above the ground until its suspension or hull settles. */
export function assertInstalledVehicleClearance(world:RAPIER.World,handles:Iterable<number>,body:RAPIER.RigidBody,bounds:Bounds){
 assertInstalledBodyClearance(world,handles,body,boundingBoxReach(bounds),'The new terrain obstructs the occupied vehicle.');
}

/** Buoyancy supports an occupied boat. Check its current hull against the incoming geometry. */
export function assertInstalledBoatClearance(world:RAPIER.World,handles:Iterable<number>,body:RAPIER.RigidBody,bounds:ColModel['bounds']){
 const extent=Math.max(boundingBoxReach(bounds),bounds.radius+Math.hypot(...bounds.center));
 assertInstalledBodyClearance(world,handles,body,extent,'The new terrain obstructs the occupied boat.');
}

function assertInstalledBodyClearance(world:RAPIER.World,handles:Iterable<number>,body:RAPIER.RigidBody,extent:number,message:string){
 const center=body.translation();
 const colliders=candidateColliders(world,handles,center,extent).filter(collider=>!collider.isSensor());
 if(!colliders.length)return;

 const orientation=new Quaternion().copy(body.rotation());
 for(let i=0;i<body.numColliders();i++){
  const hull=body.collider(i);
  if(!hull.isEnabled()||hull.isSensor())continue;
  // A scripted move can update the body before Rapier updates its attached colliders.
  const position=new Vector3().copy(hull.translationWrtParent()!).applyQuaternion(orientation).add(center);
  const rotation=new Quaternion().copy(hull.rotationWrtParent()!).premultiply(orientation);
  const shape=hull.shape;
  for(const collider of colliders)requireAsset(!obstructsPose(collider,shape,position,rotation),message);
 }
}
