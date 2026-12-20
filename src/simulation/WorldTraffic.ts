import {roadVehicleView,roadTrafficScan,type RoadVehicle} from './roadTraffic';
import {BMX_MODELS} from '../vehicle/nativeVehicleAppearance';
import RAPIER from '@dimforge/rapier3d-compat';
import {canSeeGunshot,GUN_SHOT_SENSE_RANGE,gunshotWithinRange,type HeardGunshot} from '../ped/nativeGunshotSense';
import {nativePedType} from '../ped/nativeAcquaintance';
import type {Relationship} from '../ped/nativeDecisionMaker';
import {healthAfterFloat32,spendPedArmourFloat32} from '../ped/damage';
import type {ShotCreator} from '../weapons/WeaponSystem';
import {DIE_IN_CAR_OFFSET_MS,canPedStepOutCar} from '../vehicle/nativeDieInCar';
import {Matrix4,Quaternion,Vector3} from 'three';
import {openStaticWorld} from '../assets/staticWorldArchive';
import {worldPaths} from '../assets/worldPaths';
import type {PathArea} from '../assets/pathNodes';
import {pathDirection} from '../assets/pathDirection';
import {nativeShouldStopForBridge,nativeShouldStopForLight} from '../world/nativeSignalStop';
import {findTrafficRoute,joinCarWithRoadSystem,trafficJunctionLinks,trafficLinks,trafficSignalApproach,travelLink,type TrafficLink} from './trafficRoute';
import {generateCarCreationCoors2,newCarCreationCache} from './nativeCarCreationCoors';
import {approachesPlayer,trafficPlacement,laneCountAllows,nodeSpeedCode,randomCarCreationBearing,speedMultiplierFromNodes,stepRoadSpeedMultiplier,spawnProbabilityPasses} from '../vehicle/nativeRandomCarSpawn';
import {GAME_SPEED_TO_CARAI_SPEED,DISTANCE_TO_SCAN_FOR_DANGER,SWIRVE_STOP_WAIT_MS,TRY_NOT_TO_TURN_MODELS,carAIJam,forcedCarRouteRandom,initialLaneChangeCountdown,laneChangeCountdown,lanePoint,makeWayForCarWithSiren,nextLaneOnLink,pickNextNodeRandomly,
 RoadTrafficStandoff,blendTrafficSpeedLimit,newCarAIJamState,physicsLanePoint,shouldPickNextNode,slowCarDownForBarriers,slowCarDownForCars,slowCarDownForPeds,steerFollowPath,steerHeadingForTarget,tempActionPedals,weaveForTraffic,type CarAIJamState,type FollowPathCar,type TrafficDangerView,type NextCandidate,type RoadTrafficHazards,type TempAction,type WeaveTraffic} from '../vehicle/nativeCarCtrl';
import type {Simulation} from './Simulation';
import type {WorldFleet} from './WorldFleet';
import type {WorldCar} from './WorldCar';
import type {WorldBike} from './WorldBike';
import {playCarHorn} from './nativeCarHorn';
import {collisionDamageResponse,damageDriverResponse,gunShotDriverResponse,weaponDamageResponse,FLEE_SCENE_CRUISE_SPEED,RELATIONSHIP} from '../vehicle/nativeCollisionDecision';
import type {EscapeDriverKeep} from './WorldPedestrians';
import {EVENT,isKillTaskAppropriate,TASK,type SeatedVehicleEvent} from '../ped/nativeDecisionMaker';
import {calcSpeedScaleFactor,prepareCurve,railCurveTangent,sampleCurve} from '../vehicle/nativeCurves';
import {railCurveDuration,railCurveProgress,railSpeed,railSpeedRequest,retimeRailCurve,type RailCurveClock} from '../vehicle/nativeRailClock';
import {railCollisionLength,railVehiclePose,type RailGroundState} from '../vehicle/nativeRailPlacement';
import {RailGroundQuery,type RailGroundContact,type RailGroundPolygon,type RailGroundSources} from './railGroundQuery';
import {parkingKind,parkingOnApproachSide,parkingStep,type ParkingKind,type ParkingPhase} from '../vehicle/nativeParking';
import {PED_DANGER_SCAN_DISTANCE} from '../ped/nativeGetRunOver';
import {LAW_ENFORCEMENT_MODELS} from './nativeWanted';
import {scriptRiderShot,type ScriptRiderDamageState} from '../vehicle/scriptRiderShot';
import {COP_BIKE_MODEL,mellowChaseSpeed,policeCruiseSpeed} from './WorldPolice';
import {stepPoliceBikePursuit,type PoliceBikePursuit} from './nativePoliceBike';
/** A cruising car's CAutoPilot: the link it is heading for, the one after, a lane on each, and its cruise speed. */
/** How long a rammed driver's CTaskComplexCarDriveMissionKillPed chase lasts, and how far off the player ends it (authored:
 * the task is not reversed). */
const CHASE_SECONDS=30,CHASE_GIVE_UP_DISTANCE=120;
/** GenerateOneRandomCar's out-of-view circle (38 units) and its kinda-colliding clearance (8, 2D). The browser's own:
 * a hidden circle of 75 (the far edge of the band the port made cars in before) standing in, every other try, for the
 * executable's in-view one (160 × the generation multiplier, kept to 150 to 170 on screen), which is beyond the
 * browser's traffic budget; the tries a check; and the length it clamps by before the model is in. */
const RANDOM_CAR_OUT_OF_VIEW=38,RANDOM_CAR_FAR_HIDDEN=75,RANDOM_CAR_CLEARANCE=8,RANDOM_CAR_TRIES=32;
interface RoadDriver {
 current:TrafficLink;next?:TrafficLink;previous?:TrafficLink;currentLane:number;nextLane:number;cruiseSpeed:number;
 temp?:{action:TempAction;until:number;from:'siren'|'ped'|'jam'|'death'|'flipped'|'node'|'impact'};
 /** CAutoPilot's speed code (field_41) from the last node reached, and m_SpeedMult, which glides to its multiplier. */
 speedCode:number;speedMult:number;
 /** CAutoPilot's lane-change countdown (field_50). */
 laneCountdown:number;
 stopped:string|null;distance:number;last:{x:number;z:number};stalledReason?:string|null;stalledAt?:number;
}
interface MotorcycleDriver extends RoadDriver {bike:WorldBike;vitals:ScriptRiderDamageState;deathAccounted?:boolean;
 pursuit?:PoliceBikePursuit;route?:{goal:V3;at:number;links:TrafficLink[]};mountedShots?:number;fleeScene?:boolean}
interface Driver extends RoadDriver,CarAIJamState {/** The chase CTaskComplexCarDriveMissionKillPed runs after the player. */chase?:{until:number};/** Road rage waiting for the car to slow before he gets out. */rageWait?:boolean;car:WorldCar;
 /** DRIVINGSTYLE_AVOID_CARS once a jam has turned the car. */
 avoidCars:boolean;
 /** CAutoPilot::m_fMaxTrafficSpeed, the limit a car on rails eases towards, refreshed every 4th frame. */
 railsLimit?:number;gone?:boolean;fired?:boolean;raged?:boolean;fleeScene?:boolean;fled?:boolean;
 /** CPed health (100) under the player's bullets; CTaskComplexDieInCar's 2000 ms coast after the fatal one, then dead out of the door or in the seat. */
 health:number;armour?:number;dying?:{at:number};dead?:boolean;deadInSeat?:boolean;deathAccounted?:boolean;
 wreckDeath?:{retryAt?:number};
 escapeDriver?:EscapeDriverKeep;
 occupantDriving?:()=>boolean;
 parking?:{kind:ParkingKind;phase:ParkingPhase|'stopping'};
 /** STATUS_SIMPLE: m_nTimeEnteredCurve, m_nTimeToSpendOnCurrentCurve and m_fMaxTrafficSpeed, the curve from where the car
  * left physics to its current link (none once it reaches that link), and DragCarToPoint's heights. */
 rails?:Rails}
interface Rails extends RailCurveClock {entry?:{from:V2;dir:V2};length:number;ground:RailGroundState<RailGroundPolygon>;
 curve?:{path:ReturnType<typeof prepareCurve>;timingLength:number;keepVelocity:boolean}}
type V2={x:number;y:number};
type V3={x:number;y:number;z:number};
const toNative=(v:V3):V3=>({x:v.x,y:-v.z,z:v.y});
const unit=(v:V2):V2=>{const l=Math.hypot(v.x,v.y)||1;return {x:v.x/l,y:v.y/l};};
const travel=travelLink;
const lanes=(link:TrafficLink)=>pathDirection(link.from.address,link.to.address,link.navigation);
const sameNode=(a:TrafficLink['to'],b:TrafficLink['to'])=>a.address.area===b.address.area&&a.address.node===b.address.node;
const STOP_PARKING={steering:0,throttle:0,brake:1,handbrake:true,native:{steerAngle:0,gas:0,brake:1,handbrake:true}};
/** Traffic recovery (authored): terminal stops clear the car so a fresh one spawns
 * elsewhere. Lights and brief obstacle waits never recover; dead ends clear after
 * 8 s. Obstacle retirement allows the native jam actions to run first. */
export function recoveryLimit(stopped:string|null){
 if(stopped==='obstacle')return 31;
 if(stopped==='end of route'||stopped==='off route'||stopped==='unloaded road')return 8;
 return 0;
}
/** Small, physics-driven ambient traffic population. No direct pose driving. */
export class WorldTraffic {
 /** STATUS_SIMPLE while a distant driver follows its road curve on rails. */
 isOnRails(car:WorldCar){return this.drivers.some(driver=>driver.car===car&&!!driver.rails);}
  /** How near the player a random car drives under physics (its active radius); beyond, it drives on rails
   * (STATUS_SIMPLE), slowing for the traffic, the peds and the lights ahead. 100 units, or less on a phone, whose CPU
   * pays for each car's suspension, wheels and drive twice a frame: a car 60 units off is a few pixels on its screen. */
  physicsRadius=100;
  private paths?:ReturnType<typeof worldPaths>;
  private drivers:Driver[]=[];
  private motorcycleDrivers:MotorcycleDriver[]=[];
  holdMotorcycle?:(bike:WorldBike)=>boolean;
  policeBikeTarget?:()=>{wanted:number;chase:boolean;closeInZone?:boolean;position:V3;footSpeed:number;vehicle?:{speed:number;upsideDown:boolean}};
  policeBikeDriveBy?:(bike:WorldBike,dt:number,engaged:boolean,shooter?:import('../weapons/skinnedPedBulletLine').NpcBulletShooter)=>number;
  activePoliceBikes(){return this.motorcycleDrivers.filter(d=>!d.bike.disposed&&!d.bike.wrecked&&d.bike.ambientRider&&(d.pursuit?.mission==='far'||d.pursuit?.mission==='close')).length;}
  onMotorcyclistLeaves?:(bike:WorldBike,rider:{health:number;armour?:number;deathAccounted?:boolean},identity:object)=>void;
  onMotorcyclistKilled?:(bike:WorldBike,creator:ShotCreator)=>void;

  motorcyclistShot(bike:WorldBike,damage:number,weapon:number,creator:ShotCreator,forceDeath:boolean,source?:object,onLiveHit?:(result:'hit'|'killed')=>void){
   if(!bike.ambientRider)return undefined;
   const driver=this.motorcycleDrivers.find(d=>d.bike===bike);if(!driver)return undefined;
   const alive=driver.vitals.health>0;
   const result=scriptRiderShot(driver.vitals,damage,weapon,creator!=='remote',()=>{
    if(this.onMotorcyclistKilled){this.onMotorcyclistKilled(bike,creator);driver.deathAccounted=true;}
    bike.releaseAmbientRider();
   },{forceDeath,source:source&&{ped:source}});
   if(alive&&result)onLiveHit?.(result);
   return result;
  }
  private nextCheck=0;
  private busy=false;
  private disposed=false;
  private serial=0;
  private elapsed=0;
  /** CCarCtrl::GenerateCarCreationCoors2's statics, and the tries' stand-in for CTimer::m_FrameCounter. */
  private readonly creation=newCarCreationCache();private frameCounter=0;
  /** The road speed cap is sampled on game frames, independently of the physics substeps. */
  private lastTrafficFrame?:number;
  /** What GenerateOneRandomCar's bearing reads: TheCamera's forward height and its front across the ground (native),
   * and the player's vehicle's speed across the ground (units a frame) when he drives. */
  creationView:()=>{cameraForwardZ:number;cameraFront:{x:number;y:number};vehicleVelocity?:{x:number;y:number}}=()=>({cameraForwardZ:0,cameraFront:{x:0,y:1}});
  /** FindPlayerSpeed across the ground (native, units a frame). */
  playerVelocity:()=>{x:number;y:number}=()=>({x:0,y:0});
  /** CWorld::FindObjectsKindaColliding with a 2D vehicle check. */
  private vehicleNear(point:{x:number;y:number},radius:number){
  for(const car of this.fleet.cars){
    if(car.disposed)continue;
    const b=car.assets.collision.bounds,c=car.worldPoint({x:b.center[0],y:b.center[1],z:b.center[2]});
    if(Math.hypot(c.x-point.x,-c.z-point.y)<b.radius+radius)return true;
   }
   for(const bike of this.fleet.bikes){
    if(bike.disposed)continue;
    const p=bike.body.translation();if(Math.hypot(p.x-point.x,-p.z-point.y)<bike.assets.collision.bounds.radius+radius)return true;
   }
   return false;
  }
  /** Vehicle creation also checks pedestrians within the clearance circle. */
  private kindaColliding(point:{x:number;y:number},radius:number){
   if(this.vehicleNear(point,radius))return true;
   return (this.creationPeds?.()??[this.sim.player.position]).some(q=>Math.hypot(q.x-point.x,-q.z-point.y)<1+radius);
  }
  get simulationMs(){return this.elapsed*1000;}
  private error?:string;
  /** Cars sounding their siren (police pursuit, the player's siren), with their velocity: CCarAI::MakeWayForCarWithSiren. */
  sirens?:()=>{position:V3;velocity:V3}[];
  /** CCarCtrl::GenerateRandomCars stops while CGangWars::DontCreateCivilians (a war runs). */
  noSpawn:()=>boolean=()=>false;
  /** CEventVehicleOnFire: a cruising car that has just caught fire (health under 250); the host evicts its driver. */
  onFire?:(car:WorldCar)=>void;
  onDriverVehicleEvent?:(car:WorldCar,event:SeatedVehicleEvent)=>void;
  onWreckDriver?:(car:WorldCar,pedType:string|undefined)=>void;
  driverFireTask?:(car:WorldCar)=>number;
  driverForcedToDieInCar?:(car:WorldCar)=>boolean;
  /** CTaskComplexRoadRage: the rammed driver gets out to have it out with the player; the host evicts him. */
  onRoadRage?:(car:WorldCar)=>void;
  /** CTaskComplexLeaveCarAndFlee: the driver leaves at once and runs 60 units from where he was; the host evicts him. */
  onLeaveCarAndFlee?:(car:WorldCar)=>void;
  /** Parking completes with CTaskComplexLeaveAnyCar for the occupants. */
  onParked?:(car:WorldCar)=>void;
  scriptParkingActive?:()=>boolean;
  /** CTaskComplexLeaveCarAndDie: the shot driver's car has come to rest; the host plays his exit and lays him dead. */
  onDriverDiesOut?:(car:WorldCar,corpse?:{armour:number;accounted:boolean;scorched?:boolean})=>void;
  onDriverKilled?:(car:WorldCar,creator:ShotCreator)=>void;
  driverModel?:(car:WorldCar)=>number|string;
  driverStats?:(vehicle:WorldCar|WorldBike)=>{defend:number;pedType?:string}|undefined;
  driverGunshotRelationship?:(pedType:string|undefined,shot:HeardGunshot)=>Relationship|undefined;
  *populationVehicles(){
   for(const {car,gone} of this.drivers)if(!gone&&!car.disposed&&!car.wrecked&&!car.occupied&&!car.driverOut)yield car;
   for(const {bike} of this.motorcycleDrivers)if(!bike.disposed&&!bike.wrecked&&!bike.occupied&&bike.ambientRider)yield bike;
  }
  private driverRecord(car:WorldCar){return this.drivers.find(d=>d.car===car&&!d.gone);}
  hasDriver(car:WorldCar){return this.driverRecord(car)!==undefined;}
  driverOf(car:WorldCar){const d=this.driverRecord(car);return d&&{model:this.driverModel?.(car)??'MALE01',vitals:{health:d.health,armour:d.armour??0},dead:d.health<=0||!!d.dead,deathAccounted:!!d.deathAccounted};}
  /** A living ambient driver who can receive an occupant's copied damage event. */
  damageResponseDriver(car:WorldCar){
   const d=this.driverRecord(car);
   if(!d||car.disposed||car.wrecked||car.occupied||car.driverOut||d.health<=0||d.dying||d.dead)return;
   return {escapeDriver:d.escapeDriver,canRespond:!d.fled&&!d.fired&&!d.raged&&!d.chase&&!d.parking&&!d.occupantDriving&&!car.onFire&&!car.holdForEntry,
    active:()=>this.driverRecord(car)===d&&!car.disposed&&!car.occupied&&!car.driverOut&&!car.wrecked&&!car.onFire&&!car.holdForEntry&&d.health>0,
    yieldDriving:(driving:()=>boolean)=>{d.occupantDriving=driving;}};
  }
  escapeDriverInSeat(car:WorldCar){return this.scriptDriverInSeat(car)&&this.driverRecord(car)?.escapeDriver;}
  takeEscapeDriverKeep(car:WorldCar){
   const d=this.driverRecord(car),keep=d?.escapeDriver;
   if(!d||!keep)return;
   d.escapeDriver=undefined;
   return {...keep,health:d.health,armour:d.armour};
  }
  private escapeCarReady(car:WorldCar){
   return !this.disposed&&!!this.paths&&this.fleet.cars.has(car)&&car.assets.vehicle.type==='car'&&
    !car.disposed&&!car.wrecked&&!car.missionCar&&!car.controlled&&!car.playersVehicle&&!car.locked&&!car.frozen&&
    !car.driverLeaving&&!car.driverDead;
  }
  canTakeEscapeDriver(car:WorldCar){
   return this.escapeCarReady(car)&&!car.holdForEntry&&(!car.autopilot||car.driverOut)&&(!this.hasDriver(car)||car.driverOut);
  }
  canDragEscapeDriver(car:WorldCar){
   if(!this.escapeCarReady(car)||car.holdForEntry||car.driverOut||!car.autopilot)return false;
   const d=this.driverRecord(car);
   return !!d&&d.health>0&&!d.dying&&!d.dead;
  }
  escapeDriverDragInProgress(car:WorldCar){
   return this.escapeCarReady(car)&&car.driverOut&&car.holdForEntry;
  }
  takeEscapeDriver(car:WorldCar,ped:EscapeDriverKeep){
   const paths=this.paths;
   if(!paths||!this.canTakeEscapeDriver(car)||!car.canStepOut())return false;
   const body=car.car.body,p=body.translation(),r=body.rotation();
   const forward=toNative(new Vector3(0,0,-1).applyQuaternion(new Quaternion(r.x,r.y,r.z,r.w)));
   const link=joinCarWithRoadSystem(paths.areas,toNative(p),forward);
   if(!link)return false;
   const speedCode=nodeSpeedCode(link.to.flags),now=Math.floor(this.elapsed*1000)>>>0;
   const driver:Driver={...newCarAIJamState(now),car,current:link,currentLane:0,nextLane:0,speedCode,speedMult:1,
    cruiseSpeed:FLEE_SCENE_CRUISE_SPEED,stopped:null,distance:0,last:{x:p.x,z:p.z},health:ped.health,armour:ped.armour,
    avoidCars:true,laneCountdown:initialLaneChangeCountdown(()=>Math.floor(this.random()*32768)),
    fleeScene:true,escapeDriver:ped};
   this.pickNext(driver,link);
   if(!driver.next)return false;
   this.drivers=this.drivers.filter(d=>d.car!==car);
   this.drivers.push(driver);
   this.connectDriver(driver);
   car.driverOut=car.driverless=car.parkingBrake=false;car.engineRunning=!car.engineBroken;
   car.activeRadius=this.physicsRadius;car.autopilot=STOP_PARKING;
   return true;
  }
  private connectDriver(driver:Driver){
   const car=driver.car;
   car.onCollisionDamage=(raw,byPlayer)=>this.collisionEvent(driver,raw,byPlayer);
   car.onHeadOnCollision=()=>{
    if(driver.dead||driver.dying||driver.rails||driver.occupantDriving)return;
    driver.temp={action:'headOn',from:'impact',until:this.elapsed*1000+4000};
   };
   car.onTyreShot=shooter=>this.tyreShot(driver,shooter);car.onWeaponDamage=car.onTyreShot;
   car.onBlowUp=()=>this.driverVehicleDied(driver);
  }
  scriptDriverInSeat(car:WorldCar):Pick<Driver,'health'|'armour'>|undefined{
   if(car.disposed||car.occupied||car.driverOut)return;
   return this.driverRecord(car);
  }
  setScriptDriverHealth(car:WorldCar,health:number){
   const driver=this.driverRecord(car);if(!driver)return;
   const wasDead=driver.health<=0;
   driver.health=health;
   if(wasDead===(health<=0))return;
   driver.dead=driver.deadInSeat=car.driverDead=health<=0;
   driver.dying=undefined;
   driver.wreckDeath=undefined;
   this.onDriverDeadInSeat?.(car,driver.dead);
  }
  removeScriptDriver(car:WorldCar){
   const driver=this.driverRecord(car);if(!driver)return;
   driver.gone=true;car.driverOut=true;car.driverDead=false;car.autopilot=undefined;
   this.onDriverDeadInSeat?.(car,false);
  }
  private driverVehicleDied(driver:Driver){
   const car=driver.car;
   if(car.occupied||car.driverOut||driver.gone)return;
   this.onWreckDriver?.(car,driver.escapeDriver?.pedType);
   const scorched=driver.health>0;
   if(scorched)this.onDriverVehicleEvent?.(car,EVENT.vehicleDied);
   driver.health=0;driver.dying=undefined;driver.dead=driver.deadInSeat=car.driverDead=true;
   if(scorched)driver.wreckDeath={};
   this.onDriverDeadInSeat?.(car,true,scorched);
  }
  private stepWreckDeath(driver:Driver,now:number){
   const death=driver.wreckDeath,car=driver.car;
   if(!death)return;
   if(driver.gone||car.driverOut||this.driverForcedToDieInCar?.(car)){driver.wreckDeath=undefined;return;}
   if(death.retryAt!==undefined&&now<death.retryAt)return;
   if(car.canStepOut()){
    driver.wreckDeath=undefined;driver.deadInSeat=false;
    this.onDriverDiesOut?.(car,{armour:driver.armour??0,accounted:true,scorched:true});
   }else if(death.retryAt===undefined)death.retryAt=now+DIE_IN_CAR_OFFSET_MS;
   else driver.wreckDeath=undefined;
  }
  /** CEventVehicleOnFire affects a living occupant; a corpse must never take the live flee/exit bridge. */
  vehicleOnFire(car:WorldCar){
   const driver=this.driverRecord(car);
   if(!driver||driver.health<=0||driver.dead||driver.dying||driver.fired||car.occupied||car.driverOut)return;
   const task=this.driverFireTask?.(car)??TASK.none;
   if(task===TASK.none)return;
   this.onDriverVehicleEvent?.(car,EVENT.vehicleOnFire);
   if(car.wrecked||car.health<=0){
    driver.health=0;driver.deathAccounted=true;car.driverDead=true;
    if(this.driverForcedToDieInCar?.(car)){
     driver.dead=driver.deadInSeat=true;
     this.onDriverDeadInSeat?.(car);
    }else if(car.canStepOut()){
     driver.dead=true;
     this.onDriverDiesOut?.(car,{armour:driver.armour??0,accounted:!!driver.deathAccounted});
    }else this.prepareDriverDeath(driver);
    return;
   }
   if(task===TASK.leaveCarAndFlee&&this.onFire){driver.fired=true;this.onFire(car);}
  }
  /** CTaskSimpleDieInCar: the shot driver dies in his seat (CAR_dead_LHS) because the car is still moving. */
  onDriverDeadInSeat?:(car:WorldCar,dead?:boolean,scorched?:boolean)=>void;
  /** A bullet through the window (CWorld::ProcessLineOfSight against the seated ped): weapon damage to the driver.
   * Returns how the driver fared, or undefined when the car has no live NPC driver. */
  driverShot(car:WorldCar,damage:number,forceDeath=false,creator:ShotCreator='ped',weapon?:number,respondToWound?:()=>void):'hit'|'killed'|undefined{
   const driver=this.drivers.find(d=>d.car===car&&!d.gone);
   if(!driver||car.occupied||car.driverOut||car.wrecked||!car.autopilot||driver.dead||driver.fled||driver.raged)return undefined;
   if(driver.dying||driver.health<=0)return 'killed';
   this.onDriverVehicleEvent?.(car,EVENT.damage);
   let factor=Math.fround(Math.fround(damage)*Math.fround(this.driverStats?.(car)?.defend??1));
   if(driver.armour){
    const response=spendPedArmourFloat32(factor,driver.armour,weapon);
    driver.armour=response.armour;factor=response.damageHealth;
   }
   driver.health=forceDeath?0:healthAfterFloat32(driver.health,factor);
   if(driver.health>0){
    // CEventDamage in the car: ComputeDamageResponse sends a weapon hit on a ped in a vehicle straight to the personality
    // response. A driver already answering an event keeps to it.
    if(respondToWound)respondToWound();
    else if(!driver.fleeScene&&!driver.chase&&!driver.occupantDriving){
     const answer=damageDriverResponse(this.driverDecisionMaker?.(car),RELATIONSHIP.player,this.random);
     if(answer==='fleeScene'){driver.fleeScene=true;driver.cruiseSpeed=FLEE_SCENE_CRUISE_SPEED;driver.avoidCars=true;}
     else if(answer==='killPed'){driver.chase={until:this.elapsed+CHASE_SECONDS};driver.avoidCars=true;}
    }
    return 'hit';
   }
   // PreparePedVehicleForPedDeath: real physics, cruise speed zero, no mission, and TEMPACT_HANDBRAKESTRAIGHT for 2000 ms.
   this.prepareDriverDeath(driver);
   // His health is gone from the shot on: dragged out before CTaskComplexDieInCar has run its 2000 ms, he comes out a
   // corpse, not a live ped who runs or comes back for the car.
   car.driverDead=true;
   driver.deathAccounted=true;this.onDriverKilled?.(car,creator);
   return 'killed';
  }
  private prepareDriverDeath(driver:Driver){
   driver.dying={at:this.elapsed*1000};driver.cruiseSpeed=0;
   driver.temp={action:'handbrakeStraight',until:this.elapsed*1000+DIE_IN_CAR_OFFSET_MS,from:'death'};
  }
  private finishDriverDeath(driver:Driver,now:number){
   if(!driver.dying||now<driver.dying.at+DIE_IN_CAR_OFFSET_MS)return false;
   const car=driver.car;
   driver.dead=true;driver.dying=undefined;car.driverDead=true;
   if(car.canStepOut())this.onDriverDiesOut?.(car,{armour:driver.armour??0,accounted:!!driver.deathAccounted});
   else{driver.deadInSeat=true;this.onDriverDeadInSeat?.(car);}
   if(car.autopilot)car.autopilot={steering:0,throttle:0,brake:1,handbrake:true};
   return true;
  }
  /** The driver's pedstats decision maker (0 gang member, 1 cop, 2 normal, 3 tough, 4 weak) for the collision decision. */
  driverDecisionMaker?:(vehicle:WorldCar|WorldBike)=>number|undefined;
  /** The decision draw (CDecision::MakeDecision's random). */
  random:()=>number=Math.random;
  roadHazards?:()=>RoadTrafficHazards;
  /** Renderer-space pedestrian positions for the asynchronous population clearance check. */
  creationPeds?:()=>V3[];
  weaveTraffic?:()=>WeaveTraffic;
  roadStandoff=new RoadTrafficStandoff();
  /** A cruising patrol car for the police system to own (CCarAI MISSION_CRUISE law enforcer); undefined when none spawned. */
   spawnPatrol?:(position:V3,heading:number,speedCode:number,canPublish:()=>boolean)=>Promise<WorldCar|undefined>;
   patrolMotorcycle?:()=>number|undefined;
   patrolCarModel?:()=>number|undefined;
 private readonly railGround:RailGroundQuery;
 private readonly railMatrix=new Matrix4();
 private readonly railRotation=new Quaternion();
 private readonly railForward=new Vector3();
 private readonly parkingCenter=new Vector3();
 private readonly parkingRotation=new Quaternion();
 constructor(private sim:Simulation,private fleet:WorldFleet,base:string,private railGroundSources?:()=>RailGroundSources|undefined){
  this.railGround=new RailGroundQuery(sim.world);
  void openStaticWorld(base).then(source=>{if(!this.disposed)this.paths=worldPaths(source);}).catch(e=>{this.error=String(e);});
 }
 snapshot(){return {ready:!!this.paths,pending:this.busy,error:this.error??null,motorcycles:this.motorcycleDrivers.filter(d=>!d.bike.disposed&&d.bike.ambientRider).map(d=>({handle:d.bike.body.handle,modelId:d.bike.modelId,distance:d.distance,stopped:d.stopped,mission:d.pursuit?.mission??(d.fleeScene?'fleeScene':'cruise'),cruiseSpeed:d.cruiseSpeed,mountedShots:d.mountedShots??0,position:{...d.bike.body.translation()}})),cars:this.drivers.filter(d=>!d.car.disposed).map(d=>{
  const p=d.car.car.body.translation(),here=lanePoint(travel(d.current),d.currentLane),t=travel(d.current),n=toNative(p);
  const r=d.car.car.body.rotation(),f=toNative(new Vector3(0,0,-1).applyQuaternion(new Quaternion(r.x,r.y,r.z,r.w))),fl=Math.hypot(f.x,f.y)||1,tl=Math.hypot(t.forward.x,t.forward.y)||1;
  return {handle:d.car.car.body.handle,modelId:d.car.modelId,position:{...p},speed:Math.hypot(d.car.car.body.linvel().x,d.car.car.body.linvel().z),cruiseSpeed:d.cruiseSpeed,lane:d.currentLane,raged:!!d.raged,fleeScene:!!d.fleeScene,fled:!!d.fled,health:d.health,dying:!!d.dying,dead:!!d.dead,deadInSeat:!!d.deadInSeat,
   laneError:Math.abs((n.x-here.x)*t.forward.y-(n.y-here.y)*t.forward.x),
   /** Cosine between the car's heading and its link's direction of travel. */
   alignment:+((f.x*t.forward.x+f.y*t.forward.y)/(fl*tl)).toFixed(3),stopped:d.stopped,temp:d.temp?.action??null,avoidCars:d.avoidCars,honk:{car:d.car.honkAtCar,ped:d.car.honkAtPed,counter:d.car.horn.counter},
   distance:d.distance,active:!!d.car.autopilot,from:d.current.from.address,to:d.current.to.address,
   parking:d.parking?.phase??null,
   rails:d.rails?{speed:+d.rails.speed.toFixed(2),spendMs:d.rails.spendMs,at:+railCurveProgress(d.rails,(this.elapsed*1000)>>>0).toFixed(2),entry:!!d.rails.entry}:null};})};}
 update(now:number){
  if(this.disposed||this.busy||!this.paths||now<this.nextCheck)return;this.nextCheck=now+2000;
  const player=this.sim.worldFocus;
  this.drivers=this.drivers.filter(({car})=>{
   if(car.disposed)return false;
   if(car.occupied||car.pendingExplosion)return true;
   const p=car.car.body.translation();
   if(Math.hypot(p.x-player.x,p.z-player.z)<120&&p.y>player.y-25||this.fleet.keepConvoyVehicle?.(car)||!this.fleet.canChangePopulation(p,6))return true;
   this.fleet.removeTrafficCar(car);return false;
  });
  this.motorcycleDrivers=this.motorcycleDrivers.filter(({bike,pursuit})=>{
   if(bike.disposed||!bike.ambientRider)return false;
   const p=bike.body.translation(),range=pursuit&&pursuit.mission!=='cruise'?220:120;if(this.holdMotorcycle?.(bike)||Math.hypot(p.x-player.x,p.z-player.z)<range&&p.y>player.y-25||this.fleet.keepConvoyVehicle?.(bike)||!this.fleet.canChangePopulation(p,6))return true;
   this.fleet.removeVehicle(bike);return false;
  });
  const paths=this.paths;this.busy=true;
   void paths.loadAround(player.x,player.z).then(async()=>{
   // A mission can suspend traffic while the road, geometry or full model is loading.
   const hasRoom=()=>!this.disposed&&this.fleet.outside()&&!this.noSpawn()&&
    this.fleet.cars.size+this.motorcycleDrivers.length<9&&
    this.drivers.filter(d=>d.parking?.phase!=='parked').length+this.motorcycleDrivers.length<(this.fleet.trafficDrivers()??3);
   if(!hasRoom())return;
   const p=this.sim.worldFocus,centre=toNative(p),view=this.creationView(),rand=()=>Math.floor(Math.random()*0x80000000);
   // CCarCtrl::GenerateOneRandomCar's way to a place (two tries a frame there; a handful a check here, the browser's).
   for(let attempt=0;attempt<RANDOM_CAR_TRIES;attempt++){
    const bearing=randomCarCreationBearing({...view,frameCounter:this.frameCounter++});
    // Nothing is made in view here (see RANDOM_CAR_FAR_HIDDEN): the in-view circle is off, and every other try asks
    // the far hidden circle instead of the executable's 38.
    const hidden=attempt&1?RANDOM_CAR_FAR_HIDDEN:RANDOM_CAR_OUT_OF_VIEW;
    const hit=generateCarCreationCoors2(paths.areas,this.creation,{position:centre,...bearing,inViewDistance:0,outOfViewDistance:hidden,avoidSwitchedOff:true,noBoats:false},
     {nowMs:this.elapsed*1000,rand,sphereVisible:(q,r)=>!this.fleet.canChangePopulation({x:q.x,y:q.z,z:-q.y},r)});
    if(!hit||!spawnProbabilityPasses(rand(),hit.node1.spawnProbability,hit.node2.spawnProbability))continue;
    // A water start makes a boat there; the browser's traffic has none.
    if(hit.node1.water||this.kindaColliding(hit.position,RANDOM_CAR_CLEARANCE))continue;
    const link=trafficLinks(paths.areas,hit.node1).find(l=>l.to===hit.node2);if(!link)continue;
    const pick=this.fleet.trafficPick(),laneCount=lanes(link).lanes;
    if(pick.modelId===undefined)continue;
    const patrolDue=!!this.spawnPatrol&&this.fleet.patrolCarDue();
    const patrolBike=patrolDue?this.patrolMotorcycle?.():undefined;
    const patrolCar=patrolDue&&patrolBike===undefined?this.patrolCarModel?.():undefined;
    const modelId=patrolBike??patrolCar??pick.modelId,isBike=this.fleet.isTrafficMotorcycle(modelId);
    if(!laneCountAllows(laneCount,modelId,BMX_MODELS.has(modelId)))continue;
    // Read only geometry on a cold lookup. The same model and cruise draw must
    // be used for the approach test, the lane inset and the published driver.
    const bounds=await this.fleet.trafficCarBounds(modelId);
    if(!hasRoom())return;
    const lane=rand()%laneCount,from=hit.node1.position,to=hit.node2.position,nodeDistance=Math.hypot(to[0]-from[0],to[1]-from[1]);
    const {t,cruise}=trafficPlacement(modelId,bounds,hit.t,nodeDistance,rand()),route=travel(link);
    const along=lanePoint({...route,position:{x:from[0]+(to[0]-from[0])*t,y:from[1]+(to[1]-from[1])*t}},lane),x=along.x,z=-along.y;
    const way=unit({x:to[0]-from[0],y:to[1]-from[1]}),heading=Math.atan2(-way.x,way.y);
    // The car must be closing on the player: its speed (the cruise a car of its kind is given, by the next node's
    // speed code) less his.
    const speedCode=nodeSpeedCode(hit.node2.flags,false),speedMult=speedMultiplierFromNodes(speedCode);
    const speed=cruise*speedMult/GAME_SPEED_TO_CARAI_SPEED;
    const mine=this.playerVelocity();
    if(!approachesPlayer({x:way.x*speed,y:way.y*speed},mine,{x,y:-z},centre))continue;
    if(!this.fleet.canChangePopulation({x,y:link.from.position[2]+1,z},6))continue;
    const top=from[2]+(to[2]-from[2])*t+3,hit2=this.sim.world.castRayAndGetNormal(new RAPIER.Ray({x,y:top,z},{x:0,y:-1,z:0}),6,true,RAPIER.QueryFilterFlags.ONLY_FIXED);
    if(!hit2||hit2.normal.y<.8)continue;
    const foot=top-hit2.timeOfImpact,position={x,y:foot,z};
    if(this.fleet.trafficSpaceBlocked(position,heading,bounds))continue;
    // Check the final lane position, since the original search point precedes the lane inset.
    const canPublish=()=>hasRoom()&&this.fleet.canChangePopulation({x,y:foot+1,z},6)&&
     Math.hypot(x-this.sim.worldFocus.x,z-this.sim.worldFocus.z)<=100&&!this.kindaColliding({x,y:-z},RANDOM_CAR_CLEARANCE);
    if(patrolDue&&patrolBike===undefined){
     const patrol=await this.spawnPatrol?.(position,heading,speedCode,()=>canPublish()&&this.patrolCarModel?.()===patrolCar);
     if(patrol){this.serial++;break;}
     if(patrolCar!==undefined)continue;
    }
    const routeDriver={current:link,currentLane:lane,nextLane:lane,speedCode,speedMult,cruiseSpeed:cruise,stopped:null,distance:0,last:{x,z}};
    if(isBike){
     const bike=await this.fleet.spawnTrafficMotorcycle(modelId,position,heading,
      ()=>canPublish()&&(patrolBike===undefined||this.patrolMotorcycle?.()===patrolBike));if(!bike)continue;
     const driver:MotorcycleDriver={...routeDriver,bike,vitals:{health:100,invulnerable:false},laneCountdown:initialLaneChangeCountdown(rand)};this.pickNext(driver,link);driver.speedCode=speedCode;
     bike.onAmbientRiderLeave=()=>this.onMotorcyclistLeaves?.(bike,{...driver.vitals,deathAccounted:driver.deathAccounted},driver.vitals);
     bike.autopilot=STOP_PARKING;this.motorcycleDrivers.push(driver);this.error=undefined;this.serial++;break;
    }
    const car=await this.fleet.spawnTrafficCar(modelId,position,heading,canPublish);if(!car)continue;
    car.gang=pick.gang;
    const focus=this.sim.worldFocus;if(this.disposed||Math.hypot(x-focus.x,z-focus.z)>100){this.fleet.removeTrafficCar(car);return;}
    this.error=undefined;car.autopilot={throttle:0,brake:0,steering:0,handbrake:true};car.activeRadius=this.physicsRadius;
    const driver:Driver={...routeDriver,...newCarAIJamState(Math.floor(this.elapsed*1000)>>>0),car,health:100,avoidCars:false,laneCountdown:initialLaneChangeCountdown(rand)};
    this.connectDriver(driver);
    // GenerateOneRandomCar's speed code is the node ahead's, without the behaviour-type case.
    this.pickNext(driver,link);driver.speedCode=speedCode;this.drivers.push(driver);this.serial++;break;
   }
  }).catch(e=>{this.error=String(e);}).finally(()=>{this.busy=false;});
 }
 /** The timing calculation uses the authored tangents. Position and velocity use the per-vehicle tangents. */
 private curve(d:Driver){
  const rails=d.rails!;
  if(rails.curve)return rails.curve;
  const entry=rails.entry,current=travel(d.current),next=entry?current:travel(d.next!);
  const start=entry?.from??physicsLanePoint(current,d.currentLane),end=physicsLanePoint(next,entry?d.currentLane:d.nextLane);
  const startDir=entry?.dir??current.forward,endDir=next.forward,seed=d.car.randomSeed;
  const timingLength=calcSpeedScaleFactor(start,end,startDir.x,startDir.y,endDir.x,endDir.y);
  const path=prepareCurve(start,end,entry?startDir:railCurveTangent(startDir,current.navigationId,seed),railCurveTangent(endDir,next.navigationId,seed));
  return rails.curve={path,timingLength,keepVelocity:!entry&&current.navigationId===next.navigationId};
 }
 /** The node picker enforces a 10 ms minimum on a newly selected curve. */
 private startRailCurve(d:Driver){
  const r=d.rails!;
  r.spendMs=Math.max(10,railCurveDuration(this.curve(d).timingLength,r.speed));
 }
 private railHeading(rotation:{x:number;y:number;z:number;w:number}){
  return toNative(this.railForward.set(0,0,-1).applyQuaternion(this.railRotation.set(rotation.x,rotation.y,rotation.z,rotation.w)));
 }
 /** CCarCtrl::UpdateCarOnRails (iOS 0x10019310c):
  * - SlowCarOnRailsDownForTrafficAndLights eases m_fMaxTrafficSpeed toward the traffic limit, or to 0 at a light,
  *   by 0.05 up and 0.7 down per TimeStep.
  * - PickNextNodeAccordingStrategy runs once the curve's time is up.
  * - DragCarToPoint supports the car at two points using the model's collision length. */
 private stepRails(d:Driver,now:number,dt:number,trafficSpeed:number,stop:boolean,hold=false){
  const car=d.car,body=car.car.body,p=body.translation();
  if(!d.rails){
   const heading=unit(this.railHeading(body.rotation())),velocity=body.linvel(),bounds=car.assets.collision.bounds;
   const length=railCollisionLength(bounds.min[1],bounds.max[1]),halfLength=length*.5;
   // The curve carries the front support point. Start ahead of the existing center so taking over preserves the pose.
   const from={x:Math.fround(p.x+halfLength*heading.x),y:Math.fround(-p.z+halfLength*heading.y)};
   const front:RailGroundContact={height:Math.fround(p.y-car.car.roadPose.frontHeight)};
   this.railGround.sources=this.railGroundSources?.();
   front.height=this.railGround.world(front,p.x,-p.z,Math.fround(p.y+1.5),Math.fround(p.y-3))??front.height;
   d.rails={enteredMs:now,spendMs:0,speed:railSpeed(Math.hypot(velocity.x,velocity.z)),entry:{from,dir:heading},
    length,ground:{front,rear:{...front},framesSinceWorldHit:0}};
   this.startRailCurve(d);
  }
  const r=d.rails,limit=stop||!d.next?0:trafficSpeed;
  if(!d.next&&!r.entry){r.speed=0;car.car.placeOnRails({...p},{...body.rotation()},{x:0,y:0,z:0});return;}
  const requested=hold?0:railSpeedRequest(r.speed,limit,dt*50);
  if(requested!==undefined){
   const length=this.curve(d).timingLength;
   if(Math.fround(now)>=0x80000000){
    // Rebase the clock when the absolute timer no longer fits the executable's signed conversion.
    r.enteredMs=-((now-r.enteredMs)>>>0);
    retimeRailCurve(r,0,length,requested);
    r.enteredMs=(now+r.enteredMs)>>>0;
   }else{
    retimeRailCurve(r,now,length,requested);
    // On long sessions float32 rounding can put a new curve a few milliseconds ahead of this step.
    if(((now-r.enteredMs)|0)<0)r.enteredMs=now;
   }
   // A coincident link has zero duration. Give the browser's pose and velocity sampler a finite interval.
   r.spendMs=Math.max(1,r.spendMs);
  }
  if(hold){car.car.placeOnRails({...p},{...body.rotation()},{x:0,y:0,z:0});return;}
  for(let guard=0;d.next&&((now-r.enteredMs)>>>0)>=r.spendMs&&guard<8;guard++){
   r.enteredMs=(r.enteredMs+r.spendMs)>>>0;
   r.curve=undefined;
   if(r.entry)r.entry=undefined;
   else{
    d.previous=d.current;d.current=d.next;d.currentLane=d.nextLane;this.pickNext(d,d.current);
    if(d.parking)return;
    if(!d.next)break;
   }
   this.startRailCurve(d);
  }
  // The end of its road: the car stands where it is.
  if(!d.next&&!r.entry){r.speed=0;car.car.placeOnRails({...p},{...body.rotation()},{x:0,y:0,z:0});return;}
  const c=this.curve(d),t=railCurveProgress(r,now);
  const {point:target,speed}=sampleCurve(c.path,t,r.spendMs);
  this.railGround.sources=this.railGroundSources?.();
  const {position,right,up,forward}=railVehiclePose(toNative(p),this.railHeading(body.rotation()),target,r.length,car.car.roadPose.frontHeight,r.ground,this.railGround);
  const rotation=this.railRotation.setFromRotationMatrix(this.railMatrix.set(
   right.x,up.x,-forward.x,0,
   right.z,up.z,-forward.z,0,
   -right.y,-up.y,forward.y,0,
   0,0,0,1)).normalize();
  // The native controller writes the curve velocity only when the two navigation addresses differ.
  const velocity=c.keepVelocity?body.linvel():{x:speed.x,y:0,z:-speed.y};
  car.car.placeOnRails({x:position.x,y:position.z,z:-position.y},{x:rotation.x,y:rotation.y,z:rotation.z,w:rotation.w},velocity);
 }
 /** Back within the active radius the car takes physics again from where the rails left it (SwitchVehicleToRealPhysics):
  * past its current link, it heads for the next one. */
 private leaveRails(d:Driver,now:number){
  const entering=!!d.rails?.entry;d.rails=undefined;d.railsLimit=undefined;d.timeSwitchedToRealPhysics=now>>>0;
  // Picked under physics: no refusal of a sharp turn.
  if(!entering&&d.next){d.previous=d.current;d.current=d.next;d.currentLane=d.nextLane;this.pickNext(d,d.current);}
 }
 /** Parking has its own eligibility checks and can choose an authored dead-end stall. */
 private parkingAvailability(d:Driver,link:TrafficLink,kind:ParkingKind){
  const car=d.car;
  if(car.missionCar||d.chase||d.fleeScene||LAW_ENFORCEMENT_MODELS.has(car.modelId)||car.assets.vehicle.type==='boat'||
   this.scriptParkingActive?.()||this.drivers.some(other=>other.parking&&(other.parking.phase==='approach'||other.parking.phase==='final')&&!other.gone&&!other.car.disposed)){
   return {available:false,approachSide:false};
  }
  const spot=link.to.position,body=car.car.body,r=body.rotation();
  const right=toNative(this.parkingCenter.set(1,0,0).applyQuaternion(this.parkingRotation.set(r.x,r.y,r.z,r.w)));
  return {available:this.parkingSpotFree(spot),approachSide:parkingOnApproachSide(kind,link.from.position,spot,toNative(body.translation()),right)};
 }
 private parkingSpotFree([x,y]:readonly number[]){
  if(this.vehicleNear({x,y},5))return false;
  for(const set of [this.fleet.bikes,this.fleet.boats,this.fleet.planes,this.fleet.trains])for(const v of set){
   if(v.disposed)continue;
   const bounds=('assets' in v?v.assets:v.asset).collision?.bounds;
   if(!bounds)continue;
   const b=v.car.body,q=b.rotation(),p=b.translation(),[cx,cy,cz]=bounds.center;
   const offset=this.parkingCenter.set(cx,cz,-cy).applyQuaternion(this.parkingRotation.set(q.x,q.y,q.z,q.w));
   if(Math.hypot(p.x+offset.x-x,-p.z-offset.z-y)<5+bounds.radius)return false;
  }
  return true;
 }
 private beginParking(d:Driver,kind:ParkingKind,now:number){
  d.parking={kind,phase:'approach'};
  d.rails=undefined;d.railsLimit=undefined;d.temp=undefined;d.avoidCars=false;
  d.timeToStartMission=(now+2000)>>>0;d.timeSwitchedToRealPhysics=now>>>0;
  d.car.parkingManeuver=true;d.car.stoppedForLight=false;
 }
 private cancelParking(d:Driver){
  d.parking=undefined;d.car.parkingManeuver=false;d.car.parkingBrake=false;
 }
 private driveParking(d:Driver,state:FollowPathCar&{position:V3}){
  const parking=d.parking!,car=d.car,link=d.next,areas=this.paths?.areas;
  if(!link||!areas?.has(link.from.address.area)||!areas.has(link.to.address.area)){
   this.cancelParking(d);d.next=undefined;d.stopped='unloaded road';car.autopilot=STOP_PARKING;return;
  }
  if(car.waitingForCollision||this.sim.collisionLoaded?.(state.position.x,-state.position.y)===false)return;
  if(parking.phase==='stopping'){
   const w=car.car.body.angvel();
   if(!canPedStepOutCar(1,state.moveSpeed,toNative({x:w.x/50,y:w.y/50,z:w.z/50})))return;
   parking.phase='parked';d.stopped='parked';
   try{this.onParked?.(car);}finally{
    car.autopilot=undefined;car.driverOut=true;car.parkingBrake=false;
    if(!car.driverLeaving)car.parkingManeuver=false;
   }
   return;
  }
  if(parking.phase==='parked')return;
  const next=parkingStep(parking.kind,parking.phase,link.from.position,link.to.position,state.position);
  const pedals=steerHeadingForTarget(state,next.target,d.cruiseSpeed);
  d.cruiseSpeed=Math.min(8,d.cruiseSpeed);d.stopped=null;
  if(next.phase==='parked'){
   parking.phase='stopping';car.parkingBrake=true;car.engineRunning=false;car.lightsFlag=car.lightsOn=false;
   car.autopilot=STOP_PARKING;
  }else{
   parking.phase=next.phase;
   car.autopilot={steering:0,throttle:0,brake:0,handbrake:false,native:{steerAngle:pedals.swerve,gas:pedals.accel,brake:pedals.brake,handbrake:pedals.handbrake}};
  }
 }
 /** CCarCtrl::PickNextNodeRandomly: the link after `from`, and the lane on it. Switched-off and don't-wander roads are
  * among the candidates: the pick's own rules keep a random car off the first unless it is on one, and only mission
  * cars off the second. */
 private pickNext(d:Driver|MotorcycleDriver,from:TrafficLink){
  // PickNextNodeAccordingStrategy first takes the speed code of the node just reached.
  d.speedCode=nodeSpeedCode(from.from.flags);
  const areas=this.paths?.areas;if(!areas){d.next=undefined;return;}
  const carDriver='car' in d?d:undefined,vehicle='car' in d?d.car:d.bike;
  const seededRandom=forcedCarRouteRandom(vehicle.forcedRandomRouteSeed),rand=seededRandom??(()=>Math.floor(Math.random()*0x8000));
  const junction=from.to,onFrom=lanes(from),now=this.elapsed*1000;
  const candidates=trafficJunctionLinks(areas,junction).map((link):NextCandidate<TrafficLink>|undefined=>{
   if(!link)return;
   const l=lanes(link),kind=parkingKind(link.to.behaviour);
   return {value:link,node:{x:link.to.position[0],y:link.to.position[1]},uTurn:sameNode(link.to,from.from),deadEnd:link.to.deadEnd,switchedOff:link.to.switchedOff,
    water:link.to.water,dontWander:link.to.dontWander,behaviour:link.to.behaviour,lanes:l.lanes,oppositeLanes:l.reverseLanes,
    parking:kind&&carDriver?this.parkingAvailability(carDriver,link,kind):undefined};});
  const pick=pickNextNodeRandomly({previous:{x:from.from.position[0],y:from.from.position[1]},current:{x:junction.position[0],y:junction.position[1]},candidates,
   lanesOnCurrent:onFrom.lanes,onOneWayRoad:onFrom.reverseLanes===0,nextLane:d.nextLane,junction,previousSwitchedOff:from.from.switchedOff,
   vehicle:{tryNotToTurn:TRY_NOT_TO_TURN_MODELS.has(vehicle.modelId),onRails:!!carDriver?.rails,boundsMax:vehicle.nativeBody.boundsMax},random:count=>rand()%count,seededRandom});
  d.next=pick.choice?.value;
  if(!d.next)return;
  // A U-turn switches a car on rails to physics (SwitchVehicleToRealPhysics: no temporary action, 2 s before a jam
  // can count). The browser's rails are decided by distance, so only the clocks are kept.
  if(pick.uTurn&&carDriver?.rails){d.temp=undefined;carDriver.timeToStartMission=(now+2000)>>>0;carDriver.timeSwitchedToRealPhysics=now>>>0;}
  // Node behaviour types: the car waits (TEMPACT_WAIT) 10 s heading for a type-10 node, and 4.5 s at a type-9 junction.
  if(d.next.to.behaviour===10)d.temp={action:'wait',until:now+10000,from:'node'};
  if(junction.behaviour===9)d.temp={action:'wait',until:now+4500,from:'node'};
  const change=laneChangeCountdown(d.laneCountdown,d.next.length,rand);d.laneCountdown=change.countdown;
  d.nextLane=nextLaneOnLink(d.nextLane,lanes(d.next).lanes,change.change,change.right);
  const kind=parkingKind(d.next.to.behaviour);
  if(kind&&carDriver&&pick.choice?.parking?.available)this.beginParking(carDriver,kind,now);
 }
 private driveMotorcycle(d:MotorcycleDriver,own:ReturnType<typeof roadVehicleView>,others:Iterable<TrafficDangerView>,dt:number,now:number,signalMs:number){
  const {bike}=d,{position,forward,right,moveSpeed}=own;
  const speed=Math.hypot(moveSpeed.x,moveSpeed.y)*50;
  if(bike.wrecked||bike.onFire&&speed<2){bike.releaseAmbientRider();return;}
  if(this.holdMotorcycle?.(bike)||bike.onFire){
   if(d.pursuit)this.policeBikeDriveBy?.(bike,dt,false);
   bike.autopilot=STOP_PARKING;return;
  }
  d.distance+=Math.hypot(position.x-d.last.x,-position.y-d.last.z);d.last={x:position.x,z:-position.y};
  d.speedMult=stepRoadSpeedMultiplier(d.speedMult,d.speedCode,dt);
  const state={position,forward:unit(forward),forward3:forward,moveSpeed,bicycle:false};
  const target=bike.modelId===COP_BIKE_MODEL?this.policeBikeTarget?.():undefined;
  if(target){
   const previous=d.pursuit?.mission??'cruise',at=target.position,dx=at.x-position.x,dz=at.z+position.y;
   d.pursuit=stepPoliceBikePursuit(d.pursuit??{mission:'cruise',stoppedSeconds:0},dx,dz,dt,target.chase,target.vehicle,target.wanted>0&&target.closeInZone);
   const mission=d.pursuit.mission,areas=this.paths?.areas;
   const engaged=previous==='close'&&mission==='close';
   d.mountedShots=(d.mountedShots??0)+(this.policeBikeDriveBy?.(bike,dt,engaged,engaged?{
    pedType:'COP',damageSource:d.vitals,mountedPosition:()=>{
     if(bike.disposed||bike.wrecked||!bike.ambientRider||d.vitals.health<=0||!this.motorcycleDrivers.includes(d))return;
     const seat=bike.seat();if(seat)return bike.worldPoint(seat);
    },
   }:undefined)??0);
   if(mission!==previous){
    // CCarAI sounds the siren on the close approach and clears it on fallback or a low-wanted dismount.
    if(previous==='far'&&mission==='close')bike.siren=true;
    else if(mission==='cruise'||previous==='close'&&mission==='far'||mission==='dismount'&&!d.pursuit.zoneExit&&target.wanted<=1)bike.siren=false;
    d.temp=undefined;d.route=undefined;d.stopped=null;
    if(areas&&mission!=='close'&&mission!=='dismount'){
     const link=joinCarWithRoadSystem(areas,bike.body.translation(),forward);
     if(link){d.current=link;d.currentLane=0;d.nextLane=0;d.next=undefined;if(mission==='cruise')this.pickNext(d,link);}
    }
   }
   if(mission==='dismount'){
    if(speed<2&&bike.exitFoot()){bike.releaseAmbientRider();return;}
    bike.autopilot=STOP_PARKING;return;
   }
   if(mission!=='cruise'){
    let cruise=policeCruiseSpeed(target.wanted,bike.assets.handling.maxFlatVelocity,this.random);
    const aim={x:at.x,y:-at.z};
    const weaveTraffic=this.weaveTraffic,weave=weaveTraffic?(heading:number,current:number)=>
     weaveForTraffic(heading,current,{position,moveSpeed,halfWidth:own.halfWidth},weaveTraffic(),{vehicle:bike}):undefined;
    if(mission==='close'&&previous==='close')cruise=mellowChaseSpeed(target.wanted,Math.hypot(dx,dz,at.y-position.z),!!target.vehicle,target.vehicle?.speed??target.footSpeed,cruise);
    let pedals;
    if(mission==='far'&&areas){
     const refresh=()=>{d.route={goal:at,at:now,links:findTrafficRoute(areas,d.current.to,at,1500)??[]};};
     if(!d.route||now-d.route.at>3000||Math.hypot(d.route.goal.x-at.x,d.route.goal.z-at.z)>20)refresh();
     let next=d.route?.links[0];
     const advanced=!!next&&shouldPickNextNode(state,travel(d.current),d.currentLane,travel(next),0);
     if(advanced&&next){d.current=next;d.currentLane=0;d.route?.links.shift();next=d.route?.links[0];}
      if(next)pedals=steerFollowPath(state,travel(d.current),d.currentLane,travel(next),{cruiseSpeed:cruise,trafficSpeed:cruise,stop:false,weave,advanced});
    }
     pedals??=steerHeadingForTarget(state,aim,cruise,weave);
    bike.autopilot={steering:0,throttle:0,brake:0,handbrake:false,native:{steerAngle:pedals.swerve,gas:pedals.accel,brake:pedals.brake,handbrake:pedals.handbrake}};
    return;
   }
  }
  const advanced=!!d.next&&shouldPickNextNode(state,travel(d.current),d.currentLane,travel(d.next),d.nextLane);
  if(advanced&&d.next){d.previous=d.current;d.current=d.next;d.currentLane=d.nextLane;this.pickNext(d,d.current);}
  const areas=this.paths?.areas,current=trafficSignalApproach(areas,d.current),next=trafficSignalApproach(areas,d.next);
  const light=!d.fleeScene&&nativeShouldStopForLight({position:[position.x,position.y],appearance:'bike',physicsStatus:true,current,next,previous:trafficSignalApproach(areas,d.previous)},signalMs);
  const bridge=nativeShouldStopForBridge(current?.navigation,next?.navigation);
  const cur=Math.fround(d.cruiseSpeed*d.speedMult),cars=slowCarDownForCars(own,others,cur,cur),hazards=this.roadHazards?.();
  const danger={position,forward,right,moveSpeed,front:own.front,halfWidth:own.halfWidth,bike:true};
  const peds=slowCarDownForPeds(danger,hazards?.peds??[],cars.speed,cur);
  const trafficSpeed=slowCarDownForBarriers(danger,hazards?.barriers??[],peds.speed,cur);
  if(peds.action)d.temp={action:peds.action,until:now+4000,from:'ped'};
  if(d.temp&&now>d.temp.until)d.temp=undefined;
  const weaveTraffic=this.weaveTraffic,weave=d.fleeScene&&weaveTraffic?(target:number,heading:number)=>
   weaveForTraffic(target,heading,{position,moveSpeed,halfWidth:own.halfWidth},weaveTraffic(),{vehicle:bike}):undefined;
  const follow=d.next?steerFollowPath(state,travel(d.current),d.currentLane,travel(d.next),{cruiseSpeed:d.cruiseSpeed,trafficSpeed:d.fleeScene?d.cruiseSpeed:trafficSpeed,stop:light||bridge,weave,advanced}):{swerve:0,accel:0,brake:1,handbrake:speed<.3};
  const pedals=d.temp?tempActionPedals(d.temp.action,d.temp.until-now,{follow,forwardSpeed:moveSpeed.x*forward.x+moveSpeed.y*forward.y}):follow;
  d.stopped=!d.next?'end of route':bridge?'bridge':light?'traffic light':trafficSpeed===0||d.temp?'obstacle':null;
  const limit=recoveryLimit(d.stopped);
  if(limit>0){
   if(d.stalledReason!==d.stopped){d.stalledReason=d.stopped;d.stalledAt=now;}
   if(now-(d.stalledAt??now)>limit*1000&&!this.fleet.keepConvoyVehicle?.(bike)&&this.fleet.canChangePopulation(bike.body.translation(),6)){this.fleet.removeVehicle(bike);return;}
  }else d.stalledReason=undefined;
  bike.autopilot={steering:0,throttle:0,brake:0,handbrake:false,native:{steerAngle:pedals.swerve,gas:pedals.accel,brake:pedals.brake,handbrake:pedals.handbrake}};
 }
 beforeStep(dt:number,gameTimeMs?:number,gameFrame?:number){
  const previousNow=this.elapsed*1000;this.elapsed+=dt;const now=this.elapsed*1000,sirens=this.sirens?.()??[];
  const signalMs=(gameTimeMs??Math.floor(now))>>>0,localMs=now>>>0;
  const frame=gameFrame??Math.floor(this.elapsed*30+1e-8),newFrame=frame!==this.lastTrafficFrame;
  this.lastTrafficFrame=frame;
  const fleet=this.fleet;
  // Each vehicle's danger view, taken once a frame when first asked for (a car removed below is skipped as disposed).
  let drivers:Map<WorldCar,Driver>|undefined;const driverOf=()=>drivers??=new Map(this.drivers.map(d=>[d.car,d]));
  const views=new Map<RoadVehicle,ReturnType<typeof roadVehicleView>>();
  const view=(vehicle:RoadVehicle)=>{
   let v=views.get(vehicle);
   if(!v){
    v=roadVehicleView(vehicle);views.set(vehicle,v);
    const driver='motorbike' in vehicle?undefined:driverOf().get(vehicle);
    const clock=driver?(signalMs-((localMs-driver.timeSwitchedToRealPhysics)>>>0))>>>0:undefined;
    this.roadStandoff.observe(vehicle,v.moveSpeed,signalMs,clock);
   }
   return v;
  };
  const others=roadTrafficScan(fleet,view);
  for(const d of this.motorcycleDrivers)if(!d.bike.disposed&&d.bike.ambientRider)this.driveMotorcycle(d,view(d.bike),others(),dt,now,signalMs);
  for(const driver of this.drivers){
   const car=driver.car;if(car.disposed){driver.gone=true;continue;}car.honkAtCar=car.honkAtPed=false;car.pedDangerScan=undefined;
   if(car.wrecked){
    if(driver.parking)this.cancelParking(driver);
    if(!car.occupied&&!car.driverOut)this.finishDriverDeath(driver,now);
    this.stepWreckDeath(driver,now);continue;
   }
   if(driver.parking?.phase==='parked'){
    if(!car.driverLeaving)car.parkingManeuver=false;
    continue;
   }
   if(driver.parking&&(car.occupied||!car.autopilot||driver.chase||driver.fleeScene||driver.rageWait||driver.dying||driver.dead))this.cancelParking(driver);
   if(car.occupied)continue;
   // A dead driver: the car brakes and holds where it stopped (its status is no longer driven).
   if(driver.dead){if(car.autopilot){const v=car.car.body.linvel(),speed=Math.hypot(v.x,v.z);car.autopilot={steering:0,throttle:0,brake:1,handbrake:speed<.3};}continue;}
   // CTaskComplexDieInCar: 2000 ms after the fatal shot, out of the door and dead if the car can be stepped out of, else dead in the seat.
   if(this.finishDriverDeath(driver,now))continue;
   if(driver.occupantDriving){
    if(driver.occupantDriving()){
     if(driver.rails)this.leaveRails(driver,now);
     driver.stopped=driver.stalledReason=null;
     continue;
    }
    driver.occupantDriving=undefined;
    if(!car.driverOut&&!car.holdForEntry){
     const body=car.car.body,p=body.translation(),r=body.rotation(),paths=this.paths;
     const forward=toNative(new Vector3(0,0,-1).applyQuaternion(new Quaternion(r.x,r.y,r.z,r.w)));
     const link=paths&&joinCarWithRoadSystem(paths.areas,toNative(p),forward);
     if(link){
      driver.previous=undefined;driver.current=link;driver.currentLane=driver.nextLane=0;
      driver.speedCode=nodeSpeedCode(link.to.flags);this.pickNext(driver,link);
     }
     car.autopilot=STOP_PARKING;
    }
   }
   if(!car.autopilot)continue;
   if(driver.rageWait){
    const v=car.car.body.linvel(),w=car.car.body.angvel(),r=car.car.body.rotation(),upZ=1-2*(r.x*r.x+r.z*r.z);
    if(canPedStepOutCar(upZ,{x:v.x/50,y:-v.z/50,z:v.y/50},{x:w.x/50,y:-w.z/50,z:w.y/50})){driver.rageWait=false;this.onRoadRage?.(car);}
    else car.autopilot={steering:0,throttle:0,brake:1,handbrake:Math.hypot(v.x,v.z)<.3};
    continue;
   }
   if(car.holdForEntry){const v=car.car.body.linvel(),speed=Math.hypot(v.x,v.z);car.autopilot={steering:0,throttle:0,brake:1,handbrake:speed<.3};continue;}
   const body=car.car.body,p=body.translation(),r=body.rotation(),v=body.linvel(),speed=Math.hypot(v.x,v.z);
   driver.distance+=Math.hypot(p.x-driver.last.x,p.z-driver.last.z);driver.last={x:p.x,z:p.z};
   const q=new Quaternion(r.x,r.y,r.z,r.w),f3=toNative(new Vector3(0,0,-1).applyQuaternion(q)),right3=toNative(new Vector3(1,0,0).applyQuaternion(q));
   const position=toNative(p),move=toNative({x:v.x/50,y:v.y/50,z:v.z/50}),flat=Math.hypot(f3.x,f3.y)||1,forward={x:f3.x/flat,y:f3.y/flat};
   const state={position,forward,moveSpeed:move,forward3:f3,bicycle:BMX_MODELS.has(car.modelId)};
   // UpdateCarAI runs before the steering code records the speed code of a reached node.
   driver.speedMult=stepRoadSpeedMultiplier(driver.speedMult,driver.chase?undefined:driver.speedCode,dt);
   if(driver.temp?.action==='headOn'){
    const remaining=driver.temp.until-now;
    const pedals=tempActionPedals('headOn',remaining,{angle:car.steerAngle,dt});
    if(remaining<0)driver.temp=undefined;
    car.autopilot={steering:0,throttle:0,brake:0,handbrake:false,native:{steerAngle:pedals.swerve,gas:0,brake:pedals.brake,handbrake:false}};
    driver.stopped='obstacle';continue;
   }
   if(driver.chase){
    const target=toNative(this.sim.player.position);
    if(this.elapsed>driver.chase.until||this.sim.player.health<=0||Math.hypot(target.x-position.x,target.y-position.y)>CHASE_GIVE_UP_DISTANCE){driver.chase=undefined;driver.fleeScene=true;driver.cruiseSpeed=FLEE_SCENE_CRUISE_SPEED;}
    else{
     if(driver.rails)this.leaveRails(driver,now);
     car.obstructingEntity=undefined;
     const pedals=steerHeadingForTarget(state,{x:target.x,y:target.y},FLEE_SCENE_CRUISE_SPEED);
     car.autopilot={steering:0,throttle:0,brake:0,handbrake:false,native:{steerAngle:pedals.swerve,gas:pedals.accel,brake:pedals.brake,handbrake:pedals.handbrake}};driver.stopped=null;continue;
    }
   }
   // Beyond the car's active radius its body sleeps: it drives on rails (STATUS_SIMPLE) instead of freezing. A car
   // told to make way for a siren is put under physics (MakeWayForCarWithSiren sets STATUS_PHYSICS) while it does.
   const onRails=!driver.parking&&!car.inActiveRange()&&!(driver.temp?.from==='siren'&&now<driver.temp.until);
   if(!onRails)car.obstructingEntity=undefined;
   if(!onRails&&driver.rails)this.leaveRails(driver,now);
   // SteerAICarWithPhysicsFollowPath's node change, before steering.
   let advanced=false;
   if(!driver.parking&&!onRails&&driver.next&&shouldPickNextNode(state,travel(driver.current),driver.currentLane,travel(driver.next),driver.nextLane)){
    advanced=true;
    driver.previous=driver.current;driver.current=driver.next;driver.currentLane=driver.nextLane;this.pickNext(driver,driver.current);
   }
   if(driver.parking){this.driveParking(driver,state);continue;}
   // CCarAI::MakeWayForCarWithSiren, run by CAutomobile::ProcessControl of each car sounding its siren.
   // MakeWayForCarWithSiren skips big vehicles (and mad drivers, law cars and emergency vehicles on duty, none of
   // which are this browser's random traffic).
   const bigClass=this.fleet.vehicleClass(car.modelId)==='big';
   for(const siren of bigClass||driver.escapeDriver?.pedType==='CRIMINAL'?[]:sirens){
    if(siren.position.x===p.x&&siren.position.z===p.z)continue;
    const yielded=makeWayForCarWithSiren({position,moveSpeed:move,forward,current:driver.temp&&now<driver.temp.until?driver.temp.action:undefined},{position:toNative(siren.position),moveSpeed:toNative({x:siren.velocity.x/50,y:siren.velocity.y/50,z:siren.velocity.z/50})});
    if(yielded)driver.temp={action:yielded.action,until:now+yielded.ms,from:'siren'};
   }
   // FindMaximumSpeedForThisCarInTraffic applies the lowest cap from vehicles, pedestrians and barriers.
   // SlowCarOnRailsDownForTrafficAndLights refreshes a car on rails' limit only on frames where (frame + seed) & 3 is 0;
   // on the others ScanForPedDanger's ±11 ped check runs alone, for its temporary actions.
   const cur=Math.fround(driver.cruiseSpeed*driver.speedMult),b=car.nativeBody,scanFrame=!onRails||driver.railsLimit===undefined||(newFrame&&((frame+car.randomSeed)&3)===0);
   const signals=()=>{
    const areas=this.paths?.areas,current=trafficSignalApproach(areas,driver.current),next=trafficSignalApproach(areas,driver.next);
    const atSignal=(onRails||!driver.avoidCars)&&nativeShouldStopForLight({position:[position.x,position.y],appearance:'car',physicsStatus:!onRails,
     current,next,previous:onRails?undefined:trafficSignalApproach(areas,driver.previous)},signalMs);
    return {atSignal,atBridge:nativeShouldStopForBridge(current?.navigation,next?.navigation)};
   };
   // A red light or bridge short-circuits the on-rails refresh. The physics steering still scans hazards.
   const railsSignals=onRails&&scanFrame?signals():undefined;
   const danger={position,forward:f3,right:right3,moveSpeed:move,front:b.boundsMax.y,halfWidth:b.boundsMax.x};
   let trafficSpeed=cur,slowedByCars=false,slowedByPeds=false,barrierStop=false,escapedStandoff=false;
   if(!driver.avoidCars&&!scanFrame){
    const peds=this.roadHazards?.().peds??[];
    const inBox=peds.filter(q=>Math.abs(q.x-position.x)<PED_DANGER_SCAN_DISTANCE&&Math.abs(q.y-position.y)<PED_DANGER_SCAN_DISTANCE);
    const pedScan=slowCarDownForPeds(danger,inBox,driver.cruiseSpeed,driver.cruiseSpeed);
    if(pedScan.action)driver.temp={action:pedScan.action,until:now+4000,from:'ped'};
   }else if(!driver.avoidCars&&!railsSignals?.atSignal&&!railsSignals?.atBridge){
    car.pedDangerScan=DISTANCE_TO_SCAN_FOR_DANGER;
    const own=view(car),scan=slowCarDownForCars(own,others(),trafficSpeed,cur,(other,proximity,speed)=>{
     car.obstructingEntity=other.vehicle;
     if(other.vehicle.playersVehicle||!this.roadStandoff.canProceed(own,other,proximity,signalMs))return speed;
     driver.avoidCars=escapedStandoff=true;return Math.max(speed,Math.fround(cur*Math.fround(.2)));
    });
    trafficSpeed=scan.speed;slowedByCars=scan.honk;
    // CPlayerInfo::m_pLastTargetVehicle, which passes the player over, is only set while he falls off a car he was
    // getting into (CTaskComplexEnterCar's fall and get-up), which the browser's entry has not.
    const hazards=this.roadHazards?.();
    const pedScan=slowCarDownForPeds(danger,hazards?.peds??[],trafficSpeed,cur);
    trafficSpeed=slowCarDownForBarriers(danger,hazards?.barriers??[],pedScan.speed,cur);
    slowedByPeds=pedScan.honk;barrierStop=trafficSpeed===0&&pedScan.speed>0;
    if(escapedStandoff)trafficSpeed=blendTrafficSpeedLimit(trafficSpeed,cur);
    // TEMPACT_WAIT within 4 of the nose, TEMPACT_BRAKE within 2.5, for 4 s, over whatever the car was doing.
    if(pedScan.action)driver.temp={action:pedScan.action,until:now+4000,from:'ped'};
   }
   const signal=railsSignals??(!onRails?signals():undefined);
   const roadStop=!!(signal?.atBridge||signal?.atSignal);
   // CCarAI::CarHasReasonToStop: a car stopping for a signal is not stuck.
   if(roadStop)driver.timeToStartMission=localMs;
   // CCarAI::UpdateCarAI's jam handling, which a temporary action skips until the steering below clears it as it runs
   // out (restarting the jam clock), so the frame it ends is not a jam. A car on its roof (up.z under −0.7) skips it
   // and waits (TEMPACT_WAIT) for 1000 ms, refreshed (iOS 0x10018a620; gta-reversed reads a reverse).
   const flipped=toNative(new Vector3(0,1,0).applyQuaternion(q)).z<-.7;
   const jam=carAIJam(driver,{now:localMs,previousNow:previousNow>>>0,moveSpeed:move,collisionAgeMs:car.collisionAge*1000,
    seed:car.randomSeed,style:driver.avoidCars?2:0,createdBy:1,shortRecoveryAllowed:driver.cruiseSpeed>0,cruising:true,
    bridgeStop:signal?.atBridge??nativeShouldStopForBridge(driver.current.navigation,driver.next?.navigation),tempAction:flipped||!!driver.temp});
   if(jam){driver.temp={action:jam.action,until:now+jam.ms,from:'jam'};driver.avoidCars||=jam.avoidCars;if(jam.horn)playCarHorn(car);}
   if(flipped)driver.temp={action:'wait',until:now+1000,from:'flipped'};
   if(onRails){
    // UpdateCarOnRails: TEMPACT_WAIT and TEMPACT_BRAKE hold the car where it is (ModifySpeed(0)) until they run out,
    // which restarts both jam clocks.
    const hold=driver.temp&&(driver.temp.action==='wait'||driver.temp.action==='brake')?driver.temp:undefined;
    if(hold&&now>hold.until){driver.temp=undefined;driver.timeToStartMission=driver.timeSwitchedToRealPhysics=localMs;}
    // SlowCarOnRailsDownForTrafficAndLights stops a car on rails at signals and bridges regardless of style.
    if(scanFrame)driver.railsLimit=roadStop?0:trafficSpeed;
    this.stepRails(driver,localMs,dt,driver.railsLimit!,false,!!hold);
    if(driver.parking)continue;
    car.autopilot={steering:0,throttle:0,brake:0,handbrake:false};driver.stopped=null;continue;
   }
   // Only STOP_FOR_CARS drivers stop for lights and read the traffic speed on a physics path.
   const weaveTraffic=this.weaveTraffic,weave=driver.avoidCars&&!escapedStandoff&&weaveTraffic?(target:number,heading:number)=>weaveForTraffic(target,heading,{position,moveSpeed:move,halfWidth:b.boundsMax.x},weaveTraffic(),{vehicle:car}):undefined;
   const follow=driver.next?steerFollowPath(state,travel(driver.current),driver.currentLane,travel(driver.next),{cruiseSpeed:driver.cruiseSpeed,trafficSpeed:driver.avoidCars&&!escapedStandoff?driver.cruiseSpeed:trafficSpeed,stop:roadStop,weave,advanced})
     :{swerve:0,accel:0,brake:1,handbrake:speed<.3};
   let pedals=follow;
   if(driver.temp){
    const action=driver.temp,remaining=action.until-now;
    if(remaining>=0||action.from==='jam')pedals=tempActionPedals(action.action,Math.max(0,remaining),{follow,forwardSpeed:move.x*f3.x+move.y*f3.y+move.z*f3.z});
    if(remaining<0){
     // TEMPACT_WAIT and TEMPACT_BRAKE restart the jam clock as they end; BRAKE the moving one too.
     if(action.action==='wait'||action.action==='brake')driver.timeToStartMission=localMs;
     if(action.action==='brake')driver.timeSwitchedToRealPhysics=localMs;
     driver.temp=action.action==='swerveStop'?{action:'wait',until:now+SWIRVE_STOP_WAIT_MS,from:action.from}:undefined;
    }
   }
   // CAutoPilot::m_bSlowedDownBecauseOfCars and ...Peds, which PlayHornIfNecessary reads.
   car.honkAtCar=slowedByCars;car.honkAtPed=slowedByPeds;car.stoppedForLight=roadStop;
   const forwardSpeed=(move.x*f3.x+move.y*f3.y+move.z*f3.z)*GAME_SPEED_TO_CARAI_SPEED;
   const temp=driver.temp&&now<=driver.temp.until?driver.temp:undefined;
   driver.stopped=temp?.from==='siren'?'siren':temp?'obstacle':!this.paths?.areas.has(driver.current.to.address.area)?'unloaded road':!driver.next?'end of route':signal?.atBridge?'bridge':roadStop?'traffic light':barrierStop&&!driver.avoidCars?'barrier':(slowedByCars||slowedByPeds)&&forwardSpeed<1?'obstacle':null;
   const limit=recoveryLimit(driver.stopped);
   if(limit>0){
    if(driver.stalledReason!==driver.stopped){driver.stalledReason=driver.stopped;driver.stalledAt=this.elapsed;}
    if(this.elapsed-(driver.stalledAt??this.elapsed)>limit&&!this.fleet.keepConvoyVehicle?.(car)&&this.fleet.canChangePopulation(p,6)){this.fleet.removeTrafficCar(car);driver.gone=true;continue;}
   }else driver.stalledReason=undefined;
   car.autopilot={steering:0,throttle:0,brake:0,handbrake:false,native:{steerAngle:pedals.swerve,gas:pedals.accel,brake:pedals.brake,handbrake:pedals.handbrake}};
  }
  if(this.drivers.some(d=>d.gone))this.drivers=this.drivers.filter(d=>!d.gone);
 }
 /** CEventVehicleDamageCollision: a collision costing the driven car over 5 health (CAutomobile::VehicleDamage)
  * answered by the driver's decision maker (CEventHandler::ComputeVehicleDamageResponse): nothing,
  * CTaskComplexCarDriveMissionFleeScene (cruise at 40 avoiding cars) or CTaskComplexRoadRage. Only the player's car
  * is a source here: an AI-to-AI ram picks which driver hears it by the impact direction, not modelled. */
 private collisionEvent(driver:Driver,rawLoss:number,byPlayer:boolean){
  const car=driver.car;
  if(!byPlayer||rawLoss<=5||car.occupied||!car.autopilot||car.driverOut||car.wrecked||driver.raged||driver.health<=0)return;
  const response=collisionDamageResponse(this.driverDecisionMaker?.(car),RELATIONSHIP.player,this.random);
  if(response!=='none')this.onDriverVehicleEvent?.(car,EVENT.vehicleDamageCollision);
  if(driver.occupantDriving)return;
  const fleeScene=()=>{driver.fleeScene=true;driver.cruiseSpeed=FLEE_SCENE_CRUISE_SPEED;driver.avoidCars=true;};
  if(response==='fleeScene')fleeScene();
  // CTaskComplexRoadRage leaves the car through CTaskComplexLeaveCar with sensible set: CTaskSimpleCarWaitToSlowDown
  // holds him in the seat, braking, until the car can be stepped out of.
  else if(response==='roadRage'){driver.raged=true;driver.rageWait=true;}
  // TASK_COMPLEX_CAR_DRIVE_MISSION_KILL_PED (0x4C3111): a game driver the player rams during a mission flees the scene;
  // otherwise CTaskComplexCarDriveMissionKillPed goes after the player. That task is not reversed: the chase drives at
  // him, avoiding cars, for CHASE_SECONDS (authored) or until he is CHASE_GIVE_UP_DISTANCE away.
  else if(response==='killPed'){if(this.playerOnMission?.())fleeScene();else{driver.chase={until:this.elapsed+CHASE_SECONDS};driver.avoidCars=true;}}
 }
 /** CEventGunShot on the traffic drivers: CEventGunShot::AffectsPed excludes only a passenger whose car has a driver,
  * so a driver within 45 units of the shooter can hear it and answer from his decision maker. */
 gunShot(shot:HeardGunshot){
  const {muzzle,origin,silent,byPlayer,sourceBody,sourcePedType}=shot;
  const from=toNative(origin);
  const firingType=nativePedType(sourcePedType);
  const flees=(vehicle:WorldCar|WorldBike,body:RAPIER.RigidBody,position:V3,heading:number)=>{
   if(body.handle===sourceBody?.handle||!gunshotWithinRange(from,toNative(position),GUN_SHOT_SENSE_RANGE))return false;
   if(silent&&!canSeeGunshot(this.sim.world,position,heading,muzzle,body,sourceBody))return false;
   const pedType=this.driverStats?.(vehicle)?.pedType;
   const relationship=this.driverGunshotRelationship?.(pedType,shot)??(byPlayer?RELATIONSHIP.player:RELATIONSHIP.neutral);
   const sameType=firingType!==undefined&&firingType===nativePedType(pedType);
   return gunShotDriverResponse(this.driverDecisionMaker?.(vehicle),relationship,this.random,sameType)==='fleeScene';
  };
  for(const driver of this.drivers){
   const car=driver.car;
   if(driver.gone||car.disposed||car.occupied||!car.autopilot||car.driverOut||car.wrecked||driver.dead||driver.dying||driver.raged||driver.fled||driver.fleeScene||driver.chase||driver.occupantDriving)continue;
   const seat=car.seatPose('driver');
   if(flees(car,car.car.body,car.worldPoint(seat.local),car.heading()+(seat.headingOffset??0))){
    driver.fleeScene=true;driver.cruiseSpeed=FLEE_SCENE_CRUISE_SPEED;driver.avoidCars=true;
   }
  }
  for(const driver of this.motorcycleDrivers){
   const bike=driver.bike;
   if(bike.disposed||bike.occupied||bike.wrecked||bike.onFire||!bike.ambientRider||driver.vitals.health<=0||driver.fleeScene||bike.modelId===COP_BIKE_MODEL)continue;
   const seat=bike.seat(),body=bike.body;
   if(flees(bike,body,seat?bike.worldPoint(seat):body.translation(),bike.heading())){
    driver.fleeScene=true;driver.cruiseSpeed=FLEE_SCENE_CRUISE_SPEED;
   }
  }
 }
 /** CTheScripts::IsPlayerOnAMission, for the kill-ped answer to a ram. */
 playerOnMission?:()=>boolean;
 /** CEventVehicleDamageWeapon: a ped's bullet burst the car's tyre (CWeapon::DoBulletImpact), or a ped's weapon harmed
  * the car and left it health (CVehicle::InflictDamage, iOS 0x1004781b4). The driver's decision
  * maker draws nothing, the flee-scene drive, a kill on foot (IsKillTaskAppropriate: an unarmed driver never takes on a
  * gunman, so the driver flees the scene instead) or CTaskComplexLeaveCarAndFlee. Cops and gang members answer with
  * tasks that do not apply here (kill criminal, inform) so nothing happens. */
 private tyreShot(driver:Driver,shooter:'player'|'ped'){
  this.respondToVehicleWeaponEvent(driver,shooter==='player'?RELATIONSHIP.player:RELATIONSHIP.neutral);
 }
 /** FleeAnyMeans queues the weapon event without a bullet impact or vehicle damage. */
 fleeVehicleThreat(car:WorldCar,relationship:Relationship){
  const driver=this.driverRecord(car);
  if(driver&&driver.health>0&&!driver.dead)this.respondToVehicleWeaponEvent(driver,relationship);
 }
 private respondToVehicleWeaponEvent(driver:Driver,relationship:Relationship){
  const car=driver.car;
  if(car.occupied||!car.autopilot||car.driverOut||car.wrecked||driver.raged||driver.fled||driver.health<=0)return;
  const response=weaponDamageResponse(this.driverDecisionMaker?.(car),relationship,this.random);
  if(response!=='none')this.onDriverVehicleEvent?.(car,EVENT.vehicleDamageWeapon);
  if(driver.occupantDriving)return;
  const fleeScene=()=>{driver.fleeScene=true;driver.cruiseSpeed=FLEE_SCENE_CRUISE_SPEED;driver.avoidCars=true;};
  if(response==='fleeScene')fleeScene();
  else if(response==='killPedOnFoot'){if(!isKillTaskAppropriate({holdsGun:false,attackerHoldsGun:true}))fleeScene();}
  else if(response==='leaveCarAndFlee'){driver.fled=true;this.onLeaveCarAndFlee?.(car);}
 }
 /** Loaded land vehicle nodes within a horizontal radius, nearest first in browser coordinates. */
 roadNodesNear(point:{x:number;z:number},maxDistance:number,limit=Infinity){
  return this.paths?this.roadNodesWithin(this.paths.areas.values(),point,maxDistance,limit):[];
 }
 /** Resolve placement at a destination before traffic has followed the player there. */
 async loadRoadNodesNear(point:{x:number;z:number},maxDistance:number,limit:number){
  if(!this.paths)return [];
  const areas=await this.paths.readAreasNear(point.x,point.z,maxDistance);
  return this.disposed?[]:this.roadNodesWithin(areas,point,maxDistance,limit);
 }
 private roadNodesWithin(areas:Iterable<PathArea>,point:{x:number;z:number},maxDistance:number,limit:number){
  if(maxDistance<0||limit<1)return [];
  const nearby:{x:number;y:number;z:number;distanceSquared:number}[]=[];
  const byDistance=(a:typeof nearby[number],b:typeof nearby[number])=>a.distanceSquared-b.distanceSquared;
  let cutoff=maxDistance*maxDistance;
  for(const {nodes,vehicleCount} of areas)for(let i=0;i<vehicleCount;i++){
   const {position:[x,nativeY,y],water}=nodes[i];
   if(water)continue;
   const z=-nativeY,dx=x-point.x,dz=z-point.z,distanceSquared=dx*dx+dz*dz;
   if(!(distanceSquared<=cutoff))continue;
   nearby.push({x,y,z,distanceSquared});
   if(nearby.length>limit){
    nearby.sort(byDistance);nearby.pop();
    cutoff=nearby[nearby.length-1].distanceSquared;
   }
  }
  return nearby.sort(byDistance).map(({x,y,z,distanceSquared})=>({x,y,z,d:Math.sqrt(distanceSquared)}));
 }
 dispose(){this.disposed=true;for(const d of this.drivers)this.fleet.removeTrafficCar(d.car);this.drivers=[];for(const {bike} of this.motorcycleDrivers)if(!bike.disposed&&bike.ambientRider)this.fleet.removeVehicle(bike);this.motorcycleDrivers=[];}
}
