import RAPIER from '@dimforge/rapier3d-compat';
import {Quaternion,Vector3,type Matrix4} from 'three';
import {ANIM_GROUP} from '../assets/vehicleAnimGroups';
import {npcShotEnd} from './npcGun';
import {bulletTyreHit,pushShotVehicle} from '../weapons/bulletVehicle';
import type {SeatedShot} from '../vehicle/nativeDieInCar';
import type {NpcBulletShooter} from '../weapons/skinnedPedBulletLine';
import type {NativeWeaponInfo} from '../weapons/weaponData';
import type {Vec3} from '../core/math';
import type {Simulation} from './Simulation';
import type {WorldCar} from './WorldCar';
import type {WorldBike} from './WorldBike';
/* CTaskSimpleGangDriveBy's range, direction, sight and burst timing. Renderer coordinates throughout. */
export type DriveByEntityTarget={kind:'ped'|'vehicle';handle:number;offset:Vec3};
type DriveByEntityState={position:Vec3;health:number;rayRangeMultiplier?:1|3;targetSpeed?:number};
export type DriveByTarget={kind:'point';x:number;y:number;z:number}|DriveByEntityTarget
 /** A threat the group picked (a street ped, a rider in another car): its feet where it is now, renderer coordinates. */
 |{kind:'live';position:()=>{x:number;y:number;z:number}|undefined};
type DriveByShooter=NpcBulletShooter&{accuracy?:number;health?:number;seat?:'driver'|number};
type DriveBySide='left'|'right';
type DriveByFace=DriveBySide|'front'|'back';
const pillionClips=['pass_driveby_fwd','pass_driveby_lhs','pass_driveby_bwd','pass_driveby_rhs'] as const;
type PillionDriveByClip=typeof pillionClips[number];
type DriveByFirePose={matrix:Matrix4;boundsMin:Vec3;boundsMax:Vec3};
type PillionFirePose=DriveByFirePose&{clip:PillionDriveByClip};
type DriveByGun={rounds:number;reload:number;burstLeft:number;toShot?:number};
export interface ScriptDriveBy {
 target:DriveByTarget;radius:number;fireRate:number;style:number;
 /** The seat flag and the independently selected firing face. */
 side:DriveBySide;aimSide?:DriveByFace;carAim?:Vec3;gun:DriveByGun;gunType?:number;seconds:number;aimPoint?:{x:number;y:number;z:number};shots:number;shotAge?:number;shotThisStep:boolean;
 /** Seconds within the seated animation, independent of the task lifetime. */
 poseSeconds:number;
 reachedAbortRange:boolean;finished:boolean;
 sight?:{checkAfterMs:number;clear:boolean};
 /** Whether the burst the gun is in (or about to start) was taken, by the fire rate. */
 firing:boolean;
}
export interface ScriptDriveByWorld {
 sim:Simulation;cars:()=>Iterable<WorldCar>;
 /** The transformed aim point, health and hitscan reach; null is a cleared reference, undefined is still loading. */
 entityTarget:(target:DriveByEntityTarget)=>DriveByEntityState|null|undefined;
 /** BONE_SPINE1 for an instant-hit round at a ped without an explicit aim offset. */
 pedShotPosition?:(handle:number)=>Vec3|undefined;
 riderPosition?:(shooter:DriveByShooter|undefined)=>Vec3|undefined;
 pillionFirePose?:(shooter:DriveByShooter|undefined)=>PillionFirePose|undefined;
 carFirePose?:(shooter:DriveByShooter|undefined,clip:string)=>DriveByFirePose|undefined;
 buildingSightClear:(from:Vec3,to:Vec3)=>boolean;
 hitPed:(collider:number,damage:number,weapon:number,direction:{x:number;z:number},end:Vector3,piece?:number,shooter?:NonNullable<Parameters<SeatedShot>[5]>['shooter'])=>boolean;
 /** CEventDamage's raw ped-source guards for CJ, including script/player group membership. */
 canDamagePlayer?:(shooter:NonNullable<Parameters<SeatedShot>[5]>['shooter'],weapon:number)=>boolean;
 friendlyWithPlayer?:(shooter:NonNullable<Parameters<SeatedShot>[5]>['shooter'])=>boolean;
 bulletLine?:import('../weapons/skinnedPedBulletLine').NpcBulletLine;
 prepareBulletImpact?:import('../weapons/skinnedPedBulletLine').NpcBulletImpact;
 onShot?:(from:Vector3,to:Vector3,weapon:number,hit:boolean)=>void;
 /** CheckForShootingVehicleOccupant for a line whose first hit is `hitBody`: the occupant of that car whose head sphere
  * the line enters within `range`, how far along, and the hit to apply to it. `own` is the shooter's car. */
 seatedShot?:SeatedShot;
 random:()=>number;
}
/** CTaskSimpleGangDriveBy's clip for a bike's pillion (iOS 0x1003b7830): the target's heading against the bike's
 * (CVector::Heading, atan2(-x, y) in the native plane), wrapped, turned an eighth on and cut into quarters, picks
 * BIKE_DBZ's Pass_Driveby_FWD, _LHS, _BWD or _RHS; the angle that lands on a fifth quarter picks none. */
export function pillionDriveByClip(bikeHeading:number,targetHeading:number):PillionDriveByClip|undefined{
 let d=targetHeading-bikeHeading;
 if(d>Math.PI)d-=Math.PI*2;else if(d<-Math.PI)d+=Math.PI*2;
 d+=Math.PI/4;if(d<0)d+=Math.PI*2;
 return pillionClips[Math.trunc(d/(Math.PI/2))];
}
export function isPillionDriveByClip(clip:string):clip is PillionDriveByClip{
 return pillionClips.some(name=>name===clip);
}
const copBikeClips=['cop_dvby_ft','cop_dvby_l','cop_dvby_b','cop_dvby_r'] as const;
/** The same four aim quadrants as the pillion, with the cop driver's animation bank. */
export function copBikeDriveByClip(bikeHeading:number,targetHeading:number){
 const pillion=pillionDriveByClip(bikeHeading,targetHeading);
 return pillion&&copBikeClips[pillionClips.indexOf(pillion)];
}
/** FireGun (PC 0x627CC0) supplies FireInstantHit a separate ray origin from the animation's vehicle face. */
function driveByRayOrigin(muzzle:Vector3,aim:Vec3,position:Vec3,rotation:{x:number;y:number;z:number;w:number},pose:DriveByFirePose,lateral:boolean,negative:boolean){
 const axis=new Vector3(lateral?1:0,0,lateral?0:-1).applyQuaternion(new Quaternion(rotation.x,rotation.y,rotation.z,rotation.w));
 const direction=new Vector3(aim.x,aim.y,aim.z).sub(muzzle).normalize();
 const sign=negative?-1:1,forward=sign*direction.dot(axis);
 if(forward<=Math.fround(.1))return muzzle;
 const bounds=negative?pose.boundsMin:pose.boundsMax,face=lateral?bounds.x:bounds.y;
 const offset=muzzle.clone().sub(position).dot(axis);
 // The PC test and divisor use the outward dot, but the face and margin retain their signed coordinates.
 return muzzle.clone().addScaledVector(direction,(face-offset+sign*Math.fround(.2))/forward);
}
export function scriptDriveByCarClip(d:ScriptDriveBy){
 const seat=d.side==='left'?'lhs':'rhs';
 if(d.aimSide==='front'||d.aimSide==='back')return `gang_driveby${seat}_${d.aimSide==='front'?'fwd':'bwd'}`;
 return `gang_driveby${d.aimSide&&d.aimSide!==d.side?'top_':''}${seat}`;
}
/** The task as given; its magazine fills at the first step, once the weapon is known. */
export function newScriptDriveBy(target:DriveByTarget,radius:number,fireRate:number,rightSide:boolean,style=8):ScriptDriveBy{
 return {target,radius,fireRate:Math.max(0,Math.min(100,fireRate)),style,side:rightSide?'right':'left',gun:{rounds:0,reload:0,burstLeft:0},seconds:0,shots:0,shotThisStep:false,firing:false,
  poseSeconds:0,reachedAbortRange:false,finished:false};
}
// CTaskSimpleGangDriveBy::ProcessPed stops the entry at the aim frame.
// A marker starts the short action loop. Playing the whole clip repeatedly
// would include the return to the seat even while the actor is waiting.
const POSE_HOLD=.2667,POSE_MARKER=.3,POSE_END=.4333;
export function stepPassengerPose(seconds:number,dt:number,marker:boolean){
 if(marker)return POSE_MARKER;
 const next=seconds+dt;
 if(seconds<=POSE_HOLD)return Math.min(next,POSE_HOLD);
 return next>=POSE_END?POSE_HOLD:next;
}
/** The attack style selects the allowed sectors relative to the vehicle's forward axis. */
function driveByWithinArc(style:number,angle:number){
 if(style===8)return true;
 const angleFromFront=Math.abs(angle),side=angleFromFront>=Math.PI/4&&angleFromFront<=3*Math.PI/4;
 switch(style){
 case 0:return side&&angle>0;
 case 1:return side&&angle<0;
 case 2:case 3:case 4:return side;
 case 5:return angleFromFront<=Math.PI/4;
 case 6:return angleFromFront>=3*Math.PI/4;
 case 7:return !side;
 default:return false;
 }
}
/** The drive-by pose's fire marker is one frame into its five-frame loop at 30 Hz. Frequency sets the attack delay. */
function stepDriveByBurst(gun:DriveByGun,clip:number,frequency:number,reloadSeconds:number,dt:number,ready:boolean,random:()=>number){
 const attackDelay=()=>.2+((100-frequency)*.1-.2)*random();
 if(gun.reload>0){
  gun.reload=Math.max(0,gun.reload-dt);
  if(!gun.reload)gun.rounds=clip;
  return false;
 }
 if(!ready||!frequency){
  if(gun.burstLeft){gun.burstLeft=0;gun.toShot=undefined;}
  return false;
 }
 gun.toShot??=attackDelay()+1/30;
 gun.toShot-=dt;
 if(gun.toShot>1e-8)return false;
 if(!gun.burstLeft)gun.burstLeft=2+Math.floor(random()*Math.max(0,Math.floor(clip/2)-1));
 gun.burstLeft--;
 if(--gun.rounds<=0){
  gun.reload=Math.max(reloadSeconds,2);
  gun.burstLeft=0;
 }
 gun.toShot+=gun.burstLeft?1/6:attackDelay()+1/30;
 return true;
}
/** One frame of the drive-by from `car`. */
/** CVehicle::CanPedLeanOut. Script rider indices start at zero for the front passenger. */
function canLeanOut(car:WorldCar|WorldBike,seat:DriveByShooter['seat']){
 const group=car.assets?.handling?.values?.animationGroup;
 if(group===ANIM_GROUP.van)return seat==='driver'||seat===0;
 if(group>=ANIM_GROUP.rustler&&group<=ANIM_GROUP.kart)return false;
 return true;
}
export function stepScriptDriveBy(d:ScriptDriveBy,car:WorldCar|WorldBike,info:NativeWeaponInfo,reloadSeconds:number,dt:number,world:ScriptDriveByWorld,shooter?:DriveByShooter,weapon?:{ammo:number}){
 d.seconds+=dt;
 if(d.shotAge!==undefined)d.shotAge+=dt;
 d.shotThisStep=false;
 if(d.finished)return;
 const body=car.car.body;
 // CTaskSimpleGangDriveBy::ProcessPed ends the task before target resolution or burst timing.
 if(info.fire!=='instant'||(shooter?.health??100)<1||car.disposed||!body.isValid()||!canLeanOut(car,shooter?.seat)){
  d.firing=false;
  d.finished=true;
  return;
 }
 if(d.gunType!==info.type){
  d.gunType=info.type;
  d.gun={rounds:Math.min(info.clip,weapon?.ammo??info.clip),reload:0,burstLeft:0};
 }
 let aim:Vec3,entity:DriveByEntityState|undefined;
 if(d.target.kind==='live'){
  const at=d.target.position();if(!at)return;
  aim={...at,y:at.y+1};
 }else if(d.target.kind==='point')aim=d.target;
 else{
  const target=world.entityTarget(d.target);if(target===undefined)return;
  if(target===null){
   // The cleared entity reference leaves the original script coordinates as a world point.
   const {x,y,z}=d.target.offset;
   d.target={kind:'point',x,y:z,z:-y};
   aim=d.target;
  }else{
   entity=target;aim=target.position;
  }
 }
 const p=body.translation(),q=body.rotation();
 const heading=Math.atan2(2*(q.w*q.y+q.x*q.z),1-2*(q.x*q.x+q.y*q.y));
 const right={x:Math.cos(heading),z:-Math.sin(heading)},side=d.side==='right'?1:-1;
 const window=new Vector3(p.x+right.x*side,p.y+.75,p.z+right.z*side);
 const live=d.target.kind==='live',origin=live?window:world.riderPosition?.(shooter)??p;
 const f=Math.fround,dx=aim.x-origin.x,dy=aim.y-origin.y,dz=aim.z-origin.z;
 const dist=live?Math.hypot(dx,dy,dz):f(Math.hypot(f(dx),f(dy),f(dz)));
 let clear=true;
 if(!live){
  // AITarget (0x627600): abort range is only an exit test after the ped has been strictly inside it.
  if(dist<d.radius)d.reachedAbortRange=true;
  else if(d.reachedAbortRange&&dist>d.radius){d.finished=true;return;}
  if(entity&&entity.health<=0){d.finished=true;return;}
  // HasClearLineOfSight (0x621B10): only entity targets cast a building ray; keep the answer until the next check.
  const drawMs=(span:number)=>Math.floor(Math.floor(world.random()*32768)*span/32768);
  const now=Math.floor(d.seconds*1000),sight=d.sight??={checkAfterMs:Math.floor((d.seconds-dt)*1000)+drawMs(1000),clear:false};
  if(now>sight.checkAfterMs){
   sight.clear=!entity||world.buildingSightClear({...origin,y:f(origin.y+.5)},aim);
   sight.checkAfterMs=now+1750+drawMs(500);
  }
  clear=sight.clear;
 }
 const angle=Math.atan2(-(dx*right.x+dz*right.z),dx*right.z-dz*right.x);
 let inArc=clear&&driveByWithinArc(d.style,angle);
 // SetupStaticAnimForNPC chooses a window independently of the seat.
 // In a blind sector keep the last pose, but never fire through it.
 if(clear){
  const sector=Math.floor(((angle+Math.PI/4+2*Math.PI)%(2*Math.PI))/(Math.PI/2));
  const face=(['front','left','back','right'] as const)[sector];
  const lateral=face==='left'||face==='right';
  const abs=Math.abs(angle);
  let chosen:DriveByFace|undefined;
  switch(d.style){
   case 0:chosen='left';break;
   case 1:chosen='right';break;
   case 2:case 3:chosen=d.aimSide?(lateral?face:undefined):(d.style===2?'left':'right');break;
   case 4:chosen=d.aimSide?(lateral?face:undefined)
    :abs>Math.PI/12&&abs<11*Math.PI/12?(angle>0?'left':'right'):undefined;break;
   case 5:chosen='front';break;
   case 6:chosen='back';break;
   case 7:chosen=d.aimSide?(!lateral?face:undefined):abs<5*Math.PI/12?'front':undefined;break;
   case 8:chosen=face;break;
  }
  if(chosen){
   if(d.aimSide&&d.aimSide!==chosen)d.poseSeconds=POSE_HOLD;
   d.aimSide=chosen;
   // Track the moving target between bursts. Bike passengers have their
   // own clip selector gated by the first firing command.
   d.carAim={...aim};
  }
  inArc&&=chosen!==undefined;
 }
 const inRange=(weapon?.ammo??1)>0&&inArc
  &&(live?dist<=Math.min(d.radius,info.weaponRange):dist<info.weaponRange);
 const fire=stepDriveByBurst(d.gun,info.clip,d.fireRate,reloadSeconds,dt,inRange,world.random);
 if(d.style!==4&&d.style!==7||d.aimSide)d.poseSeconds=stepPassengerPose(d.poseSeconds,dt,fire);
 d.firing=inRange&&(fire||d.gun.burstLeft>0);
 if(d.firing)d.aimPoint={...aim};
 if(fire){
  if(weapon&&weapon.ammo<25000)weapon.ammo--;
  d.shotThisStep=true;d.shotAge=0;
  // CWeapon::FireInstantHit uses the firing ped's accuracy, including SET_CHAR_ACCURACY.
  const target=d.target,shotAim=target.kind==='ped'&&target.offset.x===0&&target.offset.y===0&&target.offset.z===0
   ?world.pedShotPosition?.(target.handle)??aim:aim;
  const pillion=world.pillionFirePose?.(shooter),carPose=!pillion&&d.aimSide?world.carFirePose?.(shooter,scriptDriveByCarClip(d)):undefined;
  const pose=pillion||carPose,lateral=d.aimSide==='left'||d.aimSide==='right',shotSide=d.aimSide==='left'?-1:1;
  const muzzle=pose?new Vector3(...info.fireOffset).applyMatrix4(pose.matrix):lateral&&d.style===4
   ?new Vector3(p.x+right.x*shotSide,p.y+.75,p.z+right.z*shotSide):window;
  const source=pillion?driveByRayOrigin(muzzle,aim,p,q,pillion,pillion.clip==='pass_driveby_lhs'||pillion.clip==='pass_driveby_rhs',
   pillion.clip==='pass_driveby_lhs'||pillion.clip==='pass_driveby_bwd')
   :carPose?driveByRayOrigin(muzzle,aim,p,q,carPose,lateral,d.aimSide==='left'||d.aimSide==='back'):muzzle;
  const targetSpeed=entity?.targetSpeed;
  const endPoint=npcShotEnd(source,shotAim,info,shooter?.accuracy??60,{
   rangeMultiplier:entity?.rayRangeMultiplier,targetIsPlayer:targetSpeed!==undefined,targetSpeed,
  },world.random);
  const direction=new Vector3(endPoint.x,endPoint.y,endPoint.z).sub(source),lineLength=direction.length();direction.divideScalar(lineLength||1);
  const shot:import('../weapons/skinnedPedBulletLine').PedBulletIntersection|null|undefined=world.bulletLine?world.bulletLine(source,direction,lineLength,body):world.sim.world.castRayAndGetNormal(new RAPIER.Ray(source,direction),lineLength,true,RAPIER.QueryFilterFlags.EXCLUDE_SENSORS,undefined,undefined,body);
  const cars=[...world.cars()].filter(c=>c!==car);
  const reach=shot?.timeOfImpact??lineLength,tyre=bulletTyreHit(cars,source,direction,reach);
  // A line whose first hit is a car may hand the hit on to one of its occupants, along the whole line.
  const seated=world.seatedShot?.(source,direction,lineLength,car,shot?.collider.parent(),{distance:tyre?.t??reach,tyre:!!tyre,shooter});
  if(seated&&seated.t<=lineLength){
   const at=source.clone().addScaledVector(direction,seated.t);d.shots++;world.onShot?.(muzzle,at,info.type,true);seated.hit(info.damage,info.type);
   return;
  }
  const end=source.clone().addScaledVector(direction,tyre?tyre.t:reach);d.shots++;
  world.onShot?.(muzzle,end,info.type,!!shot||!!tyre);
  const finish=shot&&!tyre?world.prepareBulletImpact?.(shot,end,info.type,direction,shooter):undefined;let accepted=false;
  if(tyre)tyre.car.burstTyre(tyre.wheel,true,'ped');
  else if(shot?.collider.handle===world.sim.playerCollider.handle)accepted=world.canDamagePlayer?.(shooter,info.type)!==false&&world.sim.damagePlayer(info.damage,false,{weapon:info.type,from:{x:muzzle.x,z:muzzle.z},piece:shot.pedPiece,friendly:world.friendlyWithPlayer?.(shooter)});
  else if(shot){
   const hitCar=cars.find(c=>shot.collider.parent()?.handle===c.car.body.handle);
   if(hitCar){
    pushShotVehicle(hitCar,shot.normal,end,info.type);
    if(!hitCar.onlyDamagedByPlayer)hitCar.damage(info.damage,undefined,false,undefined,{weapon:info.type,by:shooter&&{ped:shooter.damageSource??shooter}});
   }
   else accepted=world.hitPed(shot.collider.handle,info.damage,info.type,{x:direction.x,z:direction.z},end,shot.pedPiece,shooter);
  }
  finish?.(accepted);
 }
}
