import {nativeDistanceSquared2D} from '../core/nativeDistance';
import RAPIER from '@dimforge/rapier3d-compat';
import {Quaternion,Vector3} from 'three';
import {healthAfterFloat32,spendPedArmour} from '../ped/damage';
import {EVENT,type SeatedVehicleEvent} from '../ped/nativeDecisionMaker';
import {vehicleBlocksPedTarget} from '../ped/nativeAttachedDive';
import type {PedVitals} from '../ped/nativeCopVitals';
import type {ShotCreator} from '../weapons/WeaponSystem';
import {DIE_IN_CAR_OFFSET_MS,canPedStepOutCar} from '../vehicle/nativeDieInCar';
import {pedEnteredVehicleLeaveDelay} from './nativePedEnteredVehicle';
import {openStaticWorld} from '../assets/staticWorldArchive';
import {worldPaths} from '../assets/worldPaths';
import {worldLevelAt,type WorldZones} from '../assets/worldZones';
import {VEHICLE_ANIM,VEHICLE_ANIM_SPECIAL,type DoorAnimKind} from '../assets/vehicleAnimGroups';
import type {VehicleAnimationLibrary} from '../assets/vehicleAnimations';
import type {NativeAnimation} from '../assets/ifp';
import {NativeAccidentManager,type Accident,type AccidentPed} from '../ped/nativeAccidents';
import {clipRootEnd,nativeDoorPoint,type PopulationScriptSeat} from './CarEntry';
import {DOOR,sitClip} from './nativeDoor';
import {generateCarCreationCoors2,newCarCreationCache} from './nativeCarCreationCoors';
import type {ScriptedPedOrder} from './nativeScriptedPedTasks';
import {PED_ORIGIN_HEIGHT} from './nativeSwim';
import {DRIVINGSTYLE,type ScriptCarMissions} from './ScriptCarMissions';
import type {Simulation} from './Simulation';
import type {WorldCar} from './WorldCar';
import type {WorldFleet} from './WorldFleet';

/* The emergency services that answer the dead in the street: CCarCtrl::GenerateEmergencyServicesCar's ambulance, with
 * AddAmbulanceOccupants' two medics on CTaskComplexMedicTreatInjuredPed.
 *
 * CCarCtrl::GenerateEmergencyServicesCar (0x42F9C0) and GenerateOneEmergencyServicesCar (0x42B7D0) are raw calls in
 * the reference; the dispatch is read from the iOS executable (0x10018fe74), which GenerateRandomCars runs whenever the
 * game clock crosses a 4096 ms boundary. Nothing is sent while SWITCH_EMERGENCY_SERVICES has it off, while CJ is
 * wasted or busted or a trip skip runs, above three stars, indoors, in the countryside (whose level has no ambulance,
 * medic, fire engine or fireman) or with the car count at its cap. With no ambulance on duty, two free accidents bring
 * one to the nearest of them, wherever it lies, 30 s after the last; with no fire engine on duty, three burning fires
 * not the script's bring one to the nearest fire, 35 s after the last. The car is made where a road crosses the
 * 160-unit circle round CJ (GenerateOneEmergencyServicesCar, see emergencyPlacement) and told to go there with its
 * siren on. CStreaming's default ambulance, medic, fire engine and fireman by level are the
 * executable's tables (0x100592cc0 to 0x100592d14).
 *
 * What the medics do is reversed (CarAI.cpp's AddAmbulanceOccupants, TaskComplexMedicTreatInjuredPed.cpp,
 * TaskComplexTreatAccident.cpp, TaskSimpleGiveCPR.cpp, EventHandler.cpp's ComputeReviveResponse):
 * - the driver drives to the accident at 30 under AVOID_CARS and, inside 10 units, both get out (the passenger when
 *   his partner has an accident within 10 units of the van);
 * - each runs to the next free accident (the driver to his own), walking inside 5 units, marks it treated, and within
 *   1 unit (2 up and down) turns to the body and gives CPR (MEDIC CPR); the body's death clock is reset as he starts,
 *   so it does not fade from under him;
 * - the CPR clip must finish, not merely leave the task queue, to revive the ped (health 100,
 *   CTaskComplexGetUpAndStandStill, then his own wander);
 * - with no free accident left a medic goes back to his seat (the passenger first stands for 10 s if he never had
 *   one), and with both aboard the van wanders at 30 under AVOID_CARS, turning for any new accident it hears of.
 * The browser stops the van before the crew gets out, falls back to the body origin when its bones are unavailable,
 * and switches the siren off once the crew is back aboard. */

export const MODEL_AMBULAN=416;
/** CStreaming::ms_aDefaultMedicModel by m_CurrLevel (countryside, Los Santos, San Fierro, Las Venturas), exe data the
 * reference only points at (0x8A5AC4; iOS 0x100592cc0: -1, 274, 276, 275). The countryside has none: the dispatch
 * sends nobody there. A script's car there (CREATE_EMERGENCY_SERVICES_CAR) takes Los Santos's crew, the browser's
 * own choice. */
export const DEFAULT_MEDIC_MODEL=[undefined,'laemt1','sfemt1','lvemt1'] as const;
/** CStreaming::ms_aDefaultAmbulanceModel by level (iOS 0x100592cd0: -1, 416, 416, 416). */
export const DEFAULT_AMBULANCE_MODEL=[undefined,416,416,416] as const;
/** CTaskComplexMedicTreatInjuredPed's distances: the van stops for the accident and the passenger joins inside 10
 * units (100 squared), the run turns to a walk inside 5 (25 squared), and treatment starts within 1 across and 2 up. */
export const MEDIC_LEAVE_CAR_DISTANCE=10,MEDIC_WALK_DISTANCE=5,MEDIC_TREAT_RADIUS=1,MEDIC_TREAT_HEIGHT=2;
const MEDIC_NEW_TARGET_RADIUS=.125,MEDIC_RETARGET_RADIUS=.5,MEDIC_SLOW_DOWN_DISTANCE=2;
/** CTaskSimpleStandStill(10000) for a passenger with nothing to treat. */
export const MEDIC_STAND_SECONDS=10;
/** CTaskComplexDriveToPoint and CTaskComplexCarDriveWander's cruise speed and style. */
export const MEDIC_CRUISE=30;
/** CCarCtrl::GenerateRandomCars (iOS 0x10018df80) runs the dispatch when (now ^ previous) >= 0x1000: the game clock has
 * crossed a 4096 ms boundary since the last frame. */
export function emergencyDispatchTick(previousMs:number,nowMs:number){return Math.floor(nowMs/4096)!==Math.floor(previousMs/4096);}
export const EMERGENCY_MAX_WANTED=3,AMBULANCE_MIN_FREE_ACCIDENTS=2,AMBULANCE_INTERVAL_MS=30000;
/** GenerateEmergencyServicesCar's opening gate (iOS 0x10018fe88 to 0x10018ff28), both halves behind it:
 * CCarCtrl::bAllowEmergencyServicesToBeCreated (SWITCH_EMERGENCY_SERVICES); 0x1001b2558, read as CGameLogic's GameState not
 * PLAYING or its SkipState SKIP_IN_PROGRESS (from the stores to the two words); CWanted's level no more than 3; CGame::currArea 0; CGame::currLevel not the countryside.
 * The car count against MaxNumberOfCarsInUse is the caller's (the browser's own budget). */
export function emergencyDispatchOpen(o:{enabled:boolean;gameLogicBusy:boolean;wanted:number;interior:boolean;level:number}){
 return o.enabled&&!o.gameLogicBusy&&o.wanted<=EMERGENCY_MAX_WANTED&&!o.interior&&o.level!==0;
}
/** The ambulance half: none on duty (CCarCtrl::NumAmbulancesOnDuty), at least two free accidents
 * (GetNumberOfFreeAccidents), a nearest free one to CJ (GetNearestFreeAccident(FindPlayerCoors, false), no reach), and
 * the clock past LastTimeAmbulanceCreated + 30 s. */
export function ambulanceDue(o:{onDuty:number;freeAccidents:number;nearest:boolean;nowMs:number;lastCreatedMs:number}){
 return o.onDuty===0&&o.freeAccidents>=AMBULANCE_MIN_FREE_ACCIDENTS&&o.nearest&&o.nowMs>o.lastCreatedMs+AMBULANCE_INTERVAL_MS;
}
/** CTaskComplexMedicTreatInjuredPed::CreateNextSubTask after TASK_COMPLEX_GO_TO_POINT_AND_STAND_STILL: close enough
 * to treat. */
export function medicCanTreat(medic:{x:number;y:number;z:number},target:{x:number;y:number;z:number}){
 return Math.hypot(medic.x-target.x,medic.y-target.y)<=MEDIC_TREAT_RADIUS&&Math.abs(medic.z-target.z)<=MEDIC_TREAT_HEIGHT;
}
/** ControlSubTask refreshes the target and switches from run to walk only inside this sphere. */
export function medicShouldWalk(medic:V3,target:V3){
 return Math.hypot(medic.x-target.x,medic.y-target.y,medic.z-target.z)<MEDIC_WALK_DISTANCE;
}

export const MODEL_FIRETRUK=407;
/** CStreaming::ms_aDefaultFiremanModel by level (0x8A5AE4; iOS 0x100592ce0: -1, 277, 279, 278), like the medics'. */
export const DEFAULT_FIREMAN_MODEL=[undefined,'lafd1','sffd1','lvfd1'] as const;
/** CStreaming::ms_aDefaultFireEngineModel by level (iOS 0x100592d08: -1, 407, 407, 407). */
export const DEFAULT_FIRE_ENGINE_MODEL=[undefined,407,407,407] as const;
/** The fire engine half: three fires burning that are not the script's (CFireManager::GetNumOfNonScriptFires, iOS
 * 0x10023bf88), a nearest one (FindNearestFire(FindPlayerCoors, true, true), no reach), and 35 s since the last. */
export const FIRETRUCK_MIN_FIRES=3,FIRETRUCK_INTERVAL_MS=35000;
/** CTaskComplexDriveFireTruck's CTaskComplexDriveToPoint: 30 under AVOID_CARS, done within 25 units, where the cannon
 * takes over; its wander is 10 under STOP_FOR_CARS. */
export const FIRETRUCK_CRUISE=30,FIRETRUCK_TARGET_RADIUS=25,FIRETRUCK_WANDER_CRUISE=10;
export function fireTruckAtTarget(truck:V3,target:V3){
 return Math.hypot(target.x-truck.x,target.y-truck.y,target.z-truck.z)<FIRETRUCK_TARGET_RADIUS;
}
export function fireTruckDue(o:{onDuty:number;nonScriptFires:number;nearest:boolean;nowMs:number;lastCreatedMs:number}){
 return o.onDuty===0&&o.nonScriptFires>=FIRETRUCK_MIN_FIRES&&o.nearest&&o.nowMs>o.lastCreatedMs+FIRETRUCK_INTERVAL_MS;
}
/** A fire as the fire engines see it (CFire): native position. */
export interface EmergencyFire {readonly active:boolean;readonly script:boolean;readonly beingExtinguished:boolean;readonly position:{x:number;y:number;z:number};readonly target?:{kind:string}}
/** CFireManager::FindNearestFire (0x538F40) with both checks, as CTaskComplexDriveFireTruck asks: active, not the
 * script's, not being put out, not on a ped; nearest in 2D. */
export function findNearestFire(fires:readonly EmergencyFire[],point:{x:number;y:number}){
 let best:EmergencyFire|undefined,min=Number.MAX_VALUE;
 for(const f of fires){
  if(!f.active||f.script||f.beingExtinguished||f.target&&(f.target.kind==='ped'||f.target.kind==='player'))continue;
  const d=nativeDistanceSquared2D(f.position,point);if(d<min){min=d;best=f;}
 }
 return best;
}
/** CAutomobile::FireTruckControl's branch for a truck the player is not driving (0x729B60, reversed): the nozzle's yaw
 * (m_fDoomVerticalRotation) turns at a hundredth of a time step toward the fire's bearing less the heading, both kept
 * within half a turn, and its pitch (m_fDoomHorizontalRotation) sways ±0.15 over 4096 ms. GetHeading is
 * atan2(−forward.x, forward.y). Native x, y. */
export function fireTruckAim(aim:{yaw:number;pitch:number},o:{fire:{x:number;y:number};car:{x:number;y:number};heading:number;timeStep:number;timeMs:number}){
 let shoot=Math.atan2(-(o.fire.x-o.car.x),o.fire.y-o.car.y);
 if(shoot>o.heading+Math.PI)shoot-=2*Math.PI;else if(shoot<o.heading-Math.PI)shoot+=2*Math.PI;
 let target=shoot-o.heading;
 if(target>aim.yaw+Math.PI)target-=2*Math.PI;else if(target<aim.yaw-Math.PI)target+=2*Math.PI;
 const diff=target-aim.yaw,step=o.timeStep/100;let yaw=aim.yaw;
 if(Math.abs(diff)>=step)yaw+=diff<=0?-step:step;
 return {yaw,pitch:Math.sin((o.timeMs%4096)*2*Math.PI/4096)*.15};
}
interface EmergencySeat extends PedVitals {dead?:boolean;accounted?:boolean;scorched?:boolean}
interface EmergencyVehicle {crewVitals?:EmergencySeat[];driverDying?:{at:number};driverDead?:boolean;scriptDriver?:PopulationScriptSeat;wreckDeath?:{seats:number[];retryAt?:number}}
interface TruckExit {key:string;animation:NativeAnimation;time:number;fleeFire:boolean}
interface Truck extends EmergencyVehicle {
 car:WorldCar;model:string;
 /** CTaskComplexDriveFireTruck's subtask: driving to a fire, its cannon on it, or wandering; or, made for a script,
  * driving to the script's point first. */
 mission:'toFire'|'cannon'|'cannonDone'|'wander'|'toPoint';
 fire?:EmergencyFire;aim:{yaw:number;pitch:number};goal?:V3;
 driverGone?:boolean;driverExit?:TruckExit;passenger?:'gone'|TruckExit;
 taken?:boolean;
}

type V3={x:number;y:number;z:number};
/** A dead ped as the accident manager holds it: the crowd's id and the questions CAccident asks. */
export interface Casualty extends AccidentPed {readonly id:number}
/** What the street population does for the emergency services. Positions are the renderer's. */
export interface EmergencyCrowd {
 /** The dead in the street now, by id. */
 dead():{id:number;position:V3;mission:boolean;allowMedics:boolean;submerged:boolean;headless:boolean;fading:boolean;treatmentPoint?:V3;facingPoint?:V3}[];
 /** Whether a ped is still in the world (alive or dead). */
 exists(id:number):boolean;
 /** A crew member stepping out of his vehicle, kept from the population manager while he belongs to it. */
 spawnCrew(model:string,position:V3,heading:number,crew:{unit:object;seat:number;car:WorldCar;fleeFire?:boolean},vitals?:PedVitals,scriptSeat?:PopulationScriptSeat):Promise<number|false>;
 /** A crew member's tasks, CTaskComplexSequence-style; an empty list leaves him idle. */
 orders(id:number,orders:ScriptedPedOrder[]):void;
 /** A crew member on foot: where he is, whether his tasks are still running, and whether he is alive and up. */
 crewState(id:number):{position:V3;busy:boolean;alive:boolean;down:boolean;health?:number;armour?:number}|undefined;
 lookAtCasualty(medic:number,casualty:number):void;
 setCrewHeading(id:number,heading:number):void;
 /** m_nDeathTimeMS = now on a body. */
 holdDead(id:number):void;
 /** ComputeReviveResponse on a body; false when it is gone or alive. */
 revive(id:number):boolean;
 /** The crew member reached his door: the street lets him go, the car's entry takes over. */
 board(id:number,scriptSeat?:()=>PopulationScriptSeat):boolean;
 /** The unit is gone: its crew on foot are ordinary peds from now on. */
 release(unit:object):void;
}

interface Medic {
 seat:number;
 /** In his seat, in a door clip, on foot, or dead or lost to the street. */
 state:'seated'|'leaving'|'foot'|'entering'|'gone';
 id?:number;
 /** The accident this medic deals with, and where he treats it. */
 accident?:Accident<Casualty>;target?:V3;walkingToAccident?:boolean;
 task?:'goTo'|'treat'|'stand'|'return';
 treatmentPhase?:'heading'|'cpr';
 /** Time on the current step, and the best distance to his door with how long it has not improved. */
 time:number;best:number;stall:number;
 clip?:{key:string;animation:NativeAnimation;phase:'getOut'|'align'|'open'|'getIn'|'closeInside';time:number;group:number;
  /** CTaskComplexLeaveCar's delay, seconds still to wait before the door (a passenger the player did not drag out). */
  wait?:number};
 leftOnce:boolean;fleeFire?:boolean;
}
interface Unit extends EmergencyVehicle {
 car:WorldCar;model:string;medics:Medic[];
 mission:'toAccident'|'stop'|'crewOut'|'wander'|'toPoint';
 /** The driver's accident while he drives to it. */
 accident?:Accident<Casualty>;goal?:V3;
 /** The player has climbed into the van: the medics aboard get out and nobody boards it again. */
 taken?:boolean;
}

const toNative=(v:V3)=>({x:v.x,y:-v.z,z:v.y});
const medicOrigin=(feet:V3)=>toNative({...feet,y:feet.y+PED_ORIGIN_HEIGHT});
const toRenderer=(v:V3)=>({x:v.x,y:v.z,z:-v.y});

export class WorldEmergency {
 readonly units:Unit[]=[];
 /** The fire engines on duty (AddFiretruckOccupants' two firemen stay in the cab). */
 readonly trucks:Truck[]=[];
 modelStats?:(model:string)=>{defend:number;pedType?:string}|undefined;
 onCrewKilled?:(car:WorldCar,seat:number,model:string,creator:ShotCreator,pedType:string)=>void;
 onCrewDiesOut?:(car:WorldCar,model:string,corpse:{armour:number;accounted:boolean})=>void;
 onSeatDiesAfterExit?:(car:WorldCar,model:string,position:V3,corpse:{armour:number;accounted:boolean;scorched?:boolean},scriptSeat?:PopulationScriptSeat)=>void;
 onCrewSeated?:(seat:PopulationScriptSeat)=>void;
 isSeatedGroupFollower?:(seat:PopulationScriptSeat)=>boolean;
 onSeatVehicleEvent?:(seat:PopulationScriptSeat,event:SeatedVehicleEvent)=>void;
 onWreckOccupant?:(model:string,pedType:string,seat?:PopulationScriptSeat)=>void;
 isSeatForcedToDieInCar?:(seat:PopulationScriptSeat)=>boolean;
 onDoorSound?:(source:object,level:number,origin:V3)=>void;
 private vitals(u:Unit|Truck,seat:number):EmergencySeat{return (u.crewVitals??=[])[seat]??={health:100,armour:0};}
 private owner(car:WorldCar){return this.units.find(u=>u.car===car)??this.trucks.find(t=>t.car===car);}
 private pedType(u:Unit|Truck){return this.modelStats?.(u.model)?.pedType??('medics' in u?'MEDIC':'FIREMAN');}
 private exposeDriver(u:Unit|Truck){
  if(u.scriptDriver)return u.scriptDriver;
  const {car,model}=u,state=this.vitals(u,0),driving=this.driving;
  const releaseAccident=()=>{if('medics' in u)this.releaseMedicAccident(u.medics[0]);};
  const ref:PopulationScriptSeat={car,model,seat:0,pedType:this.pedType(u),
   get health(){return state.health;},set health(health){
    if(u.scriptDriver!==ref)return;
    const changed=(state.health<=0)!==(health<=0);
    state.health=health;
    if(!changed)return;
    u.driverDying=undefined;state.dead=u.driverDead=car.driverDead=health<=0;
    if(state.dead){
     releaseAccident();
     car.siren=false;driving.forget(car);
    }
    else state.accounted=false;
   },
   get armour(){return state.armour;},set armour(armour){if(u.scriptDriver===ref)state.armour=armour;},
   exists:()=>u.scriptDriver===ref&&!car.disposed&&(!car.wrecked||state.dead===true)&&!car.driverOut,
   remove:()=>{
    if(u.scriptDriver!==ref)return;
    u.scriptDriver=undefined;u.driverDying=undefined;u.driverDead=false;
    if('medics' in u){const driver=u.medics[0];this.releaseMedicAccident(driver);driver.state='gone';driver.clip=undefined;}
    else u.driverGone=true;
    car.driverOut=true;car.driverDead=false;car.siren=false;car.autopilot=undefined;driving.forget(car);
   },
  };
  return u.scriptDriver=ref;
 }
 /** The medic retains his seat reference until he actually gets out. */
 scriptDriverInSeat(car:WorldCar){
  if(car.occupied||car.wrecked||car.disposed||car.driverOut)return;
  const u=this.owner(car);if(!u)return;
  if('medics' in u){const {state}=u.medics[0];if(state!=='seated'&&state!=='leaving')return;}
  else if(u.driverGone)return;
  return this.exposeDriver(u);
 }
 private seated(u:Unit|Truck,seat:number){
  if(u.car.occupied||u.car.wrecked||u.car.disposed||seat===0&&u.car.driverOut)return false;
  if('medics' in u)return u.medics.some(m=>m.seat===seat&&m.state==='seated'&&!m.clip);
  return seat===0?!u.driverGone&&!u.driverExit:seat===1&&!u.passenger;
 }
 crewSeats(bodyHandle?:number){
  const out:{car:WorldCar;seat:number;local:V3;model:string;pedType:string}[]=[];
  for(const u of [...this.units,...this.trucks]){
   if(bodyHandle!==undefined&&u.car.car.body.handle!==bodyHandle)continue;
   for(const seat of 'medics' in u?u.medics.map(m=>m.seat):[0,1]){
    if(!this.seated(u,seat)||this.vitals(u,seat).dead)continue;
    const frame=u.car.car.nativeFramePosition(seat<2?'ped_frontseat':'ped_backseat');if(!frame)continue;
    out.push({car:u.car,seat,local:{x:seat%2===0?-Math.abs(frame.x):Math.abs(frame.x),y:frame.y,z:frame.z},model:u.model,pedType:this.pedType(u)});
   }
  }
  return out;
 }
 crewShot(car:WorldCar,seat:number,damage:number,weapon=22,forceDeath=false,creator:ShotCreator='ped',onLiveHit?:()=>void):'hit'|'killed'|undefined{
  const u=this.owner(car);if(!u||!this.seated(u,seat))return undefined;const state=this.vitals(u,seat);if(state.dead)return undefined;if(state.health<=0)return 'killed';
  onLiveHit?.();
  if(seat===0&&u.scriptDriver)this.onSeatVehicleEvent?.(u.scriptDriver,EVENT.damage);
  const factor=Math.fround(Math.fround(damage)*Math.fround(this.modelStats?.(u.model)?.defend??1)),response=spendPedArmour(factor,state.armour,weapon);state.armour=response.armour;state.health=forceDeath?0:healthAfterFloat32(state.health,response.damageHealth);if(state.health>0)return 'hit';
  if(seat===0){
   if('medics' in u)this.releaseMedicAccident(u.medics[0]);
   u.driverDying={at:this.seconds};car.driverDead=true;car.siren=false;this.driving.forget(car);
  }else state.dead=true;
  state.accounted=true;this.onCrewKilled?.(car,seat,u.model,creator,this.pedType(u));return 'killed';
 }
 private description(u:Unit|Truck,seat:number){const v=this.vitals(u,seat);return {model:u.model,vitals:{health:v.health,armour:v.armour},dead:v.health<=0||!!v.dead,deathAccounted:!!v.accounted,populationSeat:seat===0?u.scriptDriver:undefined};}
 /** CTaskComplexDieInCar: stop the driving task, coast 2000 ms, then leave dead or hold the dead seat pose. */
 private stepDeadDriver(u:Unit|Truck){
  const state=this.vitals(u,0);if(state.health>0)return false;const car=u.car;
  // A drag-out owns the same dead ped from its start. Its completion must not also dispatch the coast's body.
  if(car.driverOut){u.driverDying=undefined;u.driverDead=true;state.dead=true;return false;}
  car.siren=false;
  if(u.driverDying){
   if(this.seconds>=u.driverDying.at+DIE_IN_CAR_OFFSET_MS/1000){
    u.driverDying=undefined;u.driverDead=true;state.dead=true;
    const v=car.car.body.linvel(),w=car.car.body.angvel(),r=car.car.body.rotation(),upZ=1-2*(r.x*r.x+r.z*r.z);
    if(canPedStepOutCar(upZ,{x:v.x/50,y:-v.z/50,z:v.y/50},{x:w.x/50,y:-w.z/50,z:w.y/50})){
     if('medics' in u)u.medics[0].state='gone';else u.driverGone=true;
     this.onCrewDiesOut?.(car,u.model,{armour:state.armour,accounted:!!state.accounted});u.scriptDriver=undefined;car.driverOut=true;
    }
   }
   if(!car.wrecked)car.autopilot={throttle:0,brake:0,steering:0,handbrake:false};return true;
  }
  const v=car.car.body.linvel();car.autopilot={throttle:0,brake:1,steering:0,handbrake:Math.hypot(v.x,v.z)<.3};return true;
 }
 /** CFireManager's pool. */
 fires?:{readonly fires:readonly EmergencyFire[]};
 /** CCarCtrl::LastTimeFireTruckCreated, 0 at Init. */
 private lastFireTruckMs=0;
 readonly accidents=new NativeAccidentManager<Casualty>();
 private readonly casualties=new Map<number,Casualty>();
 /** This frame's dead, by id. */
 private deadNow=new Map<number,ReturnType<EmergencyCrowd['dead']>[number]>();
 private paths?:ReturnType<typeof worldPaths>;private busy=false;private truckBusy=false;private disposed=false;
 /** The game clock here, and CCarCtrl::LastTimeAmbulanceCreated (0 at Init). */
 private seconds=0;private lastAmbulanceMs=0;
 zones?:WorldZones;
 /** CWanted::m_nWantedLevel. */
 wanted:()=>number=()=>0;
 /** Whether a point's sphere is out of the camera's sight, where a car may be made. */
 canSpawn:(point:V3,radius:number)=>boolean=()=>true;
 /** The peds and the player, renderer positions, for the placement's clearance. */
 peds:()=>readonly V3[]=()=>[this.sim.player.position];
 /** CJ's car when the fleet does not hold it. */
 playerCar:()=>WorldCar|undefined=()=>undefined;
 /** CCarCtrl::GenerateCarCreationCoors2's statics. */
 private readonly creation=newCarCreationCache();
 /** CGame::currArea is 0: no ambulance answers indoors. */
 outside:()=>boolean=()=>true;
 /** CCarCtrl::bAllowEmergencyServicesToBeCreated, which SWITCH_EMERGENCY_SERVICES sets. */
 enabled:()=>boolean=()=>true;
 /** iOS 0x1001b2558, read as CGameLogic's GameState not PLAYING (wasted or busted) or a trip skip in progress. */
 gameLogicBusy:()=>boolean=()=>false;
 crowd?:EmergencyCrowd;
 error?:string;
 constructor(private sim:Simulation,private fleet:WorldFleet,private clips:VehicleAnimationLibrary,private driving:ScriptCarMissions,base:string,private random:()=>number=Math.random){
  void openStaticWorld(base).then(source=>{if(!this.disposed)this.paths=worldPaths(source);}).catch(e=>{this.error=String(e);});
 }
 /** Duty belongs to the vehicle, not the crew task that can be dropped after CJ takes it. */
 private countOnDuty(modelId:number){
  let count=0;
  for(const car of this.fleet.cars)if(car.modelId===modelId&&car.emergencyOnDuty&&!car.disposed&&!car.wrecked)count++;
  return count;
 }
 get ambulancesOnDuty(){return this.countOnDuty(MODEL_AMBULAN);}
 private level(){const p=this.sim.player.position;return this.zones?worldLevelAt(this.zones,[p.x,-p.z,p.y]):1;}
 defaultOccupantModel(kind:'medic'|'fireman'){
  return (kind==='medic'?DEFAULT_MEDIC_MODEL:DEFAULT_FIREMAN_MODEL)[this.level()];
 }
 /** ReportAccident for the newly dead and CleanUpOldReference for the bodies gone from the world. */
 private refreshAccidents(){
  const crowd=this.crowd;if(!crowd)return;
  for(const [id,c] of this.casualties)if(!crowd.exists(id)){this.accidents.forget(c);this.casualties.delete(id);}
  this.deadNow=new Map(crowd.dead().map(d=>[d.id,d]));
  for(const d of this.deadNow.values()){
   if(this.casualties.has(d.id))continue;
   // A revived ped keeps his slot (m_bIsRevived) and is not reported again while it holds him.
   const last={...d.position};
   const c:Casualty={id:d.id,mission:d.mission,allowMedics:d.allowMedics,headless:d.headless,
    submerged:()=>this.deadNow.get(d.id)?.submerged??false,
    position:()=>{const at=this.deadNow.get(d.id)?.position;if(at){last.x=at.x;last.y=at.y;last.z=at.z;}return toNative(last);}};
   this.casualties.set(d.id,c);this.accidents.report(c);
  }
 }
 /** bFadeOut on an accident's body. */
 private fading(c:Casualty){return !!this.deadNow.get(c.id)?.fading;}
 private treatmentPoint(c:Casualty){return this.deadNow.get(c.id)?.treatmentPoint??toRenderer(c.position());}
 update(dt:number){
  if(this.disposed)return;
  const previousMs=this.seconds*1000;this.seconds+=dt;
  for(let i=this.units.length-1;i>=0;i--){const u=this.units[i];if(u.car.disposed||!u.car.car.body.isValid()){this.drop(i);continue;}}
  this.refreshAccidents();
  for(const u of this.units)this.stepUnit(u,dt);
  for(let i=this.trucks.length-1;i>=0;i--){const t=this.trucks[i];if(t.car.disposed||!t.car.car.body.isValid()){this.dropTruck(i);continue;}this.stepTruck(t,dt);}
  this.cull();
  if(emergencyDispatchTick(previousMs,this.seconds*1000))this.generate();
 }
 /** The browser's removal (CCarCtrl::RemoveDistantCars stands behind it): an ambulance out of sight beyond 120 units
  * once it is wandering, 250 while it is on its way to an accident or its crew is out (the road there can lead it
  * round the block first). */
 private cull(){
  const p=this.sim.player.position;
  for(let i=this.units.length-1;i>=0;i--){
   const u=this.units[i],c=u.car.car.body.translation();
   if(u.car.occupied){if(!u.car.wrecked&&!u.medics.some(m=>m.state==='leaving'))this.drop(i);continue;}
   const reach=u.mission==='wander'?120:250;
   if(Math.hypot(c.x-p.x,c.z-p.z)>reach&&this.canSpawn(c,6)){this.fleet.removeTrafficCar(u.car);this.drop(i);}
  }
  for(let i=this.trucks.length-1;i>=0;i--){
   const t=this.trucks[i],c=t.car.car.body.translation();
   if(t.car.occupied){if(!t.car.wrecked&&(!t.passenger||t.passenger==='gone'))this.dropTruck(i);continue;}
   const reach=t.mission==='wander'?120:250;
   if(Math.hypot(c.x-p.x,c.z-p.z)>reach&&this.canSpawn(c,6)){this.fleet.removeTrafficCar(t.car);this.dropTruck(i);}
  }
 }
 private addCrew(u:Unit|Truck){
  u.car.onBlowUp=()=>this.vehicleDied(u);
  if('medics' in u)this.units.push(u);
  else this.trucks.push(u);
 }
 private dropTruck(i:number){const t=this.trucks[i];this.trucks.splice(i,1);t.scriptDriver=undefined;t.car.onBlowUp=undefined;this.driving.forget(t.car);}
 private drop(i:number){const u=this.units[i];this.units.splice(i,1);u.scriptDriver=undefined;u.car.onBlowUp=undefined;for(const m of u.medics)this.releaseMedicAccident(m);this.driving.forget(u.car);this.crowd?.release(u);}
 /** GenerateEmergencyServicesCar's fire engine half (see fireTruckDue). */
 private generateFireTruck(){
  const paths=this.paths,fires=this.fires?.fires;if(!paths||!fires||this.truckBusy)return;
  const player=this.sim.player.position,at=toNative(player),nearest=findNearestFire(fires,at);
  const level=this.level() as 0|1|2|3,fireman=DEFAULT_FIREMAN_MODEL[level],engine=DEFAULT_FIRE_ENGINE_MODEL[level];if(!fireman||!engine)return;
  if(!nearest)return;
  const due=()=>fireTruckDue({onDuty:this.countOnDuty(MODEL_FIRETRUK),nonScriptFires:fires.filter(f=>f.active&&!f.script).length,nearest:nearest===findNearestFire(fires,toNative(this.sim.player.position)),nowMs:this.seconds*1000,lastCreatedMs:this.lastFireTruckMs});
  const current=(published=false)=>this.dispatchOpen(published)&&this.level()===level&&due();
  if(!due())return;
  this.truckBusy=true;
  void paths.loadAround(player.x,player.z).then(async()=>{
   if(!current())return;
   const place=this.emergencyPlacement(paths.areas,nearest.position);if(!place)return;
   const car=await this.fleet.spawnTrafficCar(engine,place.position,place.heading,()=>current());
   if(!car)return;if(!current(true)){this.fleet.removeTrafficCar(car);return;}
   car.emergencyOnDuty=true;
   this.lastFireTruckMs=this.seconds*1000;
   // bSirenOrAlarm from the start; the driver's task keeps it on only while there is a fire to go to.
   car.autopilot={throttle:0,brake:0,steering:0,handbrake:false};car.activeRadius=250;car.siren=true;
   const truck:Truck={car,model:fireman,mission:'wander',aim:{yaw:0,pitch:0}};
   void this.clips.load(car.animGroup).catch(e=>{this.error=String(e);});
   this.addCrew(truck);this.truckFindsFire(truck);
  }).catch(e=>{this.error=String(e);}).finally(()=>{this.truckBusy=false;});
 }
 /** CTaskComplexDriveFireTruck::CreateFirstSubTask for the driver: the nearest fire, or the wander. */
 private truckFindsFire(t:Truck){
  const fires=this.fires?.fires??[],c=t.car.car.body.translation(),fire=findNearestFire(fires,toNative(c));
  if(!fire){
   if(t.mission!=='wander'||!this.driving.driving(t.car))this.driving.wander(t.car,{cruise:FIRETRUCK_WANDER_CRUISE,style:DRIVINGSTYLE.stopForCars});
   t.mission='wander';t.fire=undefined;t.goal=undefined;t.car.siren=false;return;
  }
  t.car.siren=true;this.truckDriveToFire(t,fire);
 }
 private truckDriveToFire(t:Truck,fire:EmergencyFire){
  t.fire=fire;t.mission='toFire';t.goal=toRenderer(fire.position);
  this.driving.gotoCoords(t.car,t.goal,{cruise:FIRETRUCK_CRUISE,style:DRIVINGSTYLE.avoidCars});
 }
 private stepTruck(t:Truck,dt:number){
  const car=t.car;
  if(car.wrecked){
   car.siren=false;
   if(t.driverDying)this.stepDeadDriver(t);
   this.stepTruckExit(t,0,dt);this.stepTruckExit(t,1,dt);
   this.stepWreckDeath(t);
   return;
  }
  if(car.driverOut){t.driverGone=true;t.driverExit=undefined;t.scriptDriver=undefined;}
  this.stepTruckExit(t,1,dt);
  if(t.taken||car.occupied){car.siren=false;return;}
  if(t.driverExit){this.stepTruckExit(t,0,dt);return;}
  if(this.stepDeadDriver(t))return;
  if(t.driverGone){car.siren=false;return;}
  const fires=this.fires?.fires??[],c=toNative(car.car.body.translation());
  if(t.mission==='wander'){if(findNearestFire(fires,c))this.truckFindsFire(t);return;}
  if(t.mission==='toPoint'){const g=toNative(t.goal!);if(Math.hypot(g.x-c.x,g.y-c.y)<FIRETRUCK_TARGET_RADIUS||!this.driving.driving(car))this.truckFindsFire(t);return;}
  if(t.mission==='cannonDone'){this.truckFindsFire(t);return;}
  const fire=t.fire;
  if(t.mission==='cannon'&&(!fire?.active||!this.canUseCannon(t))){t.mission='cannonDone';return;}
  if(t.mission==='toFire'){
   // ControlSubTask replans for work in progress, not for an extinguished fire.
   if(fire?.beingExtinguished){
    const next=findNearestFire(fires,c);
    if(!next){this.truckFindsFire(t);return;}
    if(next!==fire){
     t.fire=next;t.goal=toRenderer(next.position);
     if(!fireTruckAtTarget(c,next.position))this.driving.retargetOrdinaryDrive(car,t.goal,{cruise:FIRETRUCK_CRUISE,style:DRIVINGSTYLE.avoidCars});
    }
   }
   if(t.goal&&fireTruckAtTarget(c,toNative(t.goal))){t.mission='cannon';this.driving.clear(car);}
   return;
  }
  if(!fire)return;
  // CTaskComplexUseWaterCannon: FireTruckControl every frame while the fire burns and the truck is under physics.
  const q=car.car.body.rotation(),fx=-2*(q.x*q.z+q.y*q.w),fz=-(1-2*(q.x*q.x+q.y*q.y)),forward={x:fx,y:-fz};
  t.aim=fireTruckAim(t.aim,{fire:fire.position,car:c,heading:Math.atan2(-forward.x,forward.y),timeStep:dt*50,timeMs:this.seconds*1000});
 }
 /** An enabled physics body stands in for STATUS_PHYSICS; rail-only traffic cannot operate a cannon. */
 private canUseCannon(t:Truck){
  const car=t.car;
  return !!t.fire?.active&&!t.taken&&!t.driverGone&&!t.driverExit&&!car.driverOut&&!car.occupied&&!car.wrecked&&!car.disposed&&
   this.vitals(t,0).health>0&&car.car.body.isEnabled()&&car.car.body.isDynamic();
 }
 /** The fire engines whose cannon is on (CTaskComplexUseWaterCannon), with FireTruckControl's aim. */
 cannons(){return this.trucks.filter(t=>t.mission==='cannon'&&this.canUseCannon(t)).map(t=>({car:t.car,aim:t.aim}));}
 /** CCarCtrl::GenerateEmergencyServicesCar (iOS 0x10018fe74): the gate, then the ambulance half and the fire engine's. */
 private dispatchOpen(published=false){
  // The sum of the car counts against MaxNumberOfCarsInUse: the browser's fleet budget stands in.
  return !this.disposed&&this.fleet.cars.size-(published?1:0)<12&&emergencyDispatchOpen({enabled:this.enabled(),gameLogicBusy:this.gameLogicBusy(),wanted:this.wanted(),interior:!this.outside(),level:this.level()});
 }
 private generate(){
  if(!this.dispatchOpen())return;
  this.generateAmbulance();this.generateFireTruck();
 }
 /** GenerateEmergencyServicesCar's ambulance half (see ambulanceDue). */
 private generateAmbulance(){
  const paths=this.paths;if(!paths||this.busy||!this.crowd)return;
  const player=this.sim.player.position,at=toNative(player),nearest=this.accidents.nearestFree(at,false);
  const level=this.level() as 0|1|2|3,medic=DEFAULT_MEDIC_MODEL[level],ambulance=DEFAULT_AMBULANCE_MODEL[level];if(!medic||!ambulance)return;
  if(!nearest)return;
  const casualty=nearest.ped;
  const due=()=>ambulanceDue({onDuty:this.ambulancesOnDuty,freeAccidents:this.accidents.numberOfFree(),nearest:nearest.ped===casualty&&nearest===this.accidents.nearestFree(toNative(this.sim.player.position),false),nowMs:this.seconds*1000,lastCreatedMs:this.lastAmbulanceMs});
  const current=(published=false)=>this.dispatchOpen(published)&&this.level()===level&&due();
  if(!due())return;
  this.busy=true;
  void paths.loadAround(player.x,player.z).then(async()=>{
   if(!current())return;
   const place=this.emergencyPlacement(paths.areas,casualty.position());if(!place)return;
   const car=await this.fleet.spawnTrafficCar(ambulance,place.position,place.heading,()=>current());
   if(!car)return;if(!current(true)){this.fleet.removeTrafficCar(car);return;}
   car.emergencyOnDuty=true;
   this.lastAmbulanceMs=this.seconds*1000;
   car.autopilot={throttle:0,brake:0,steering:0,handbrake:false};car.activeRadius=250;car.siren=true;void this.clips.load(car.animGroup).catch(()=>{});
   // AddAmbulanceOccupants: the driver and passenger seat 1, which is the rear left in this port's seat order.
   const unit:Unit={car,model:medic,mission:'wander',
    medics:[0,2].map(seat=>({seat,state:'seated',time:0,best:Infinity,stall:0,leftOnce:false}))};
   this.addCrew(unit);
   this.driverFindsAccident(unit);
  }).catch(e=>{this.error=String(e);}).finally(()=>{this.busy=false;});
 }
 /** CCarCtrl::ScriptGenerateOneEmergencyServicesCar (0x42FBC0, reversed) over GenerateOneEmergencyServicesCar, which
  * is unreversed and made here as the dispatch makes its own: a fire engine or an ambulance, crewed, where a road
  * crosses the 160-unit circle round CJ (nothing when every try misses), driving to the script's point (native
  * axes) with its siren on
  * (MISSION_GOTOCOORDINATES). There it takes up its own work: the fires about, or the accidents. Any other model
  * (the police cars DECON asks for as it raises the wanted level) is left to the wanted level's own dispatch. */
 scriptGenerate(modelId:number,goalNative:V3){
  const paths=this.paths;if(!paths||modelId!==MODEL_FIRETRUK&&modelId!==MODEL_AMBULAN)return false;
  const goal=toRenderer(goalNative),player=this.sim.player.position;
  void paths.loadAround(player.x,player.z).then(async()=>{
   if(this.disposed)return;
   const place=this.emergencyPlacement(paths.areas,goalNative);if(!place)return;
   const car=await this.fleet.spawnTrafficCar(modelId,place.position,place.heading,()=>!this.disposed).catch(()=>undefined);
   if(!car)return;if(this.disposed){this.fleet.removeTrafficCar(car);return;}
   car.emergencyOnDuty=true;
   car.autopilot={throttle:0,brake:0,steering:0,handbrake:false};car.activeRadius=250;car.siren=true;
   const level=Math.max(1,Math.min(3,this.level())) as 1|2|3;
   void this.clips.load(car.animGroup).catch(e=>{this.error=String(e);});
   if(modelId===MODEL_FIRETRUK){
    this.addCrew({car,model:DEFAULT_FIREMAN_MODEL[level],mission:'toPoint',aim:{yaw:0,pitch:0},goal});
    this.driving.gotoCoords(car,goal,{cruise:FIRETRUCK_CRUISE,style:DRIVINGSTYLE.avoidCars});
   }else{
    this.addCrew({car,model:DEFAULT_MEDIC_MODEL[level],mission:'toPoint',goal,medics:[0,2].map(seat=>({seat,state:'seated',time:0,best:Infinity,stall:0,leftOnce:false}))});
    this.driving.gotoCoords(car,goal,{cruise:MEDIC_CRUISE,style:DRIVINGSTYLE.avoidCars});
   }
    }).catch(e=>{this.error=String(e);});
    return true;
   }
   /** VehicleDied takes ownership of the seated crew, not medics treating patients outside. */
   private vehicleDied(u:Unit|Truck){
    const car=u.car;
    car.siren=false;
    this.driving.forget(car);
    const pending:number[]=[];
    const killOccupant=(seat:number)=>{
     if(seat===0&&(car.occupied||car.driverOut))return false;
     this.onWreckOccupant?.(u.model,this.pedType(u),seat===0?u.scriptDriver:undefined);
     const state=this.vitals(u,seat);
     if(state.health>0){
      if(seat===0&&u.scriptDriver)this.onSeatVehicleEvent?.(u.scriptDriver,EVENT.vehicleDied);
      state.scorched=true;pending.push(seat);
     }
     state.health=0;state.dead=true;
     if(seat===0){u.driverDying=undefined;u.driverDead=car.driverDead=true;}
     return true;
    };
    if('medics' in u){
     u.accident=undefined;
     for(const m of u.medics){
      this.releaseMedicAccident(m);
      if((m.state==='seated'||m.state==='leaving')&&killOccupant(m.seat)){
       m.state='seated';m.clip=undefined;m.fleeFire=false;
      }
     }
    }else{
     if(!u.driverGone&&killOccupant(0))u.driverExit=undefined;
     if(u.passenger!=='gone'&&killOccupant(1))u.passenger=undefined;
    }
    if(pending.length)u.wreckDeath={seats:pending};
   }
 private stepWreckDeath(u:Unit|Truck){
  const death=u.wreckDeath,car=u.car;
  if(!death)return;
  if(death.retryAt!==undefined&&this.seconds<death.retryAt)return;
  const canStepOut=car.canStepOut(),next:number[]=[];
  for(const seat of death.seats){
   const driver=seat===0;
   if(driver&&(car.driverOut||car.occupied||u.scriptDriver&&this.isSeatForcedToDieInCar?.(u.scriptDriver)))continue;
   if(this.vitals(u,seat).health>0)continue;
   if(!canStepOut){
    if(driver&&death.retryAt===undefined)next.push(seat);
    continue;
   }
   if('medics' in u){
    const medic=u.medics.find(m=>m.seat===seat&&m.state==='seated');
    if(medic)this.beginExit(u,medic,0,true);
   }else if(driver?!u.driverGone:!u.passenger)this.beginTruckExit(u,driver?0:1,false);
  }
  u.wreckDeath=next.length?{seats:next,retryAt:this.seconds+DIE_IN_CAR_OFFSET_MS/1000}:undefined;
 }
 /** GenerateOneEmergencyServicesCar's placement facing a native point, for a car another system crews (the gang war
  * attack wave's drive-by car), once the paths round CJ are in; nothing before the paths have loaded. */
 async placementToward(goalNative:V3){
  const paths=this.paths;if(!paths)return undefined;
  const player=this.sim.player.position;await paths.loadAround(player.x,player.z);
  return this.disposed?undefined:this.emergencyPlacement(paths.areas,goalNative);
 }
 /** GenerateOneEmergencyServicesCar's placement (iOS 0x1001a1398): GenerateCarCreationCoors2 from CJ for a crossing
  * of the 160-unit circle in any direction (in view or not, the two circles being one), on a land road with no
  * vehicle or ped kinda colliding within 10 units (2D, their bounding spheres), five tries; the executable counts
  * the fifth before it looks, so a place found on it is dropped. The car stands at the nodes' height there, facing
  * the goal across the ground (renderer axes and heading). The browser's ground probe is its own, and finds nothing
  * beyond the collision streamed in round CJ, where the executable would find the ground and the port does not. */
 private emergencyPlacement(areas:ReadonlyMap<number,import('../assets/pathNodes').PathArea>,goal:V3){
  const from=toNative(this.sim.player.position);
  for(let attempt=1;attempt<=5;attempt++){
   const hit=generateCarCreationCoors2(areas,this.creation,{position:from,dirX:.707,dirY:.707,minDot:-1,dotAbove:true,inViewDistance:160,outOfViewDistance:160,
    avoidSwitchedOff:false,noBoats:false},{nowMs:this.seconds*1000,rand:()=>Math.floor(this.random()*0x80000000),sphereVisible:(q,r)=>!this.canSpawn(toRenderer(q),r)});
   if(!hit||hit.node1.water||this.kindaColliding(hit.position,10))continue;
   if(attempt>4)return undefined;
   const z=(1-hit.t)*hit.node1.position[2]+hit.t*hit.node2.position[2];
   // CVector2D's heading of the way to the goal: atan2(-dx, dy).
   return {position:toRenderer({x:hit.position.x,y:hit.position.y,z}),heading:Math.atan2(-(goal.x-hit.position.x),goal.y-hit.position.y)};
  }
  return undefined;
 }
 /** CWorld::FindObjectsKindaColliding(point, radius, 2D, vehicles and peds): a car whose bounding sphere, or a ped
  * (CTempColModels' bounding radius 1), reaches within `radius` of the point across the ground (native point). */
 private kindaColliding(point:V3,radius:number){
  const own=this.playerCar();
  for(const car of own&&!this.fleet.cars.has(own)?[...this.fleet.cars,own]:this.fleet.cars){
   if(car.disposed)continue;
   const b=car.assets.collision.bounds,c=car.worldPoint({x:b.center[0],y:b.center[1],z:b.center[2]});
   if(Math.hypot(c.x-point.x,-c.z-point.y)<b.radius+radius)return true;
  }
  return this.peds().some(p=>Math.hypot(p.x-point.x,-p.z-point.y)<1+radius);
 }
 /** CTaskComplexMedicTreatInjuredPed::ControlSubTask under TASK_COMPLEX_CAR_DRIVE_WANDER: the nearest free accident
  * is taken (treated) and driven to. */
 private driverFindsAccident(u:Unit){
  const driver=u.medics[0];if(driver.state!=='seated')return;
  const car=u.car,position=car.worldPoint(car.seatPosition('driver'));
  const found=this.accidents.nearestFree(toNative(position),true);
  if(!found){if(u.mission!=='wander'){u.mission='wander';this.driving.wander(u.car,{cruise:MEDIC_CRUISE,style:DRIVINGSTYLE.avoidCars});}else if(!this.driving.driving(u.car))this.driving.wander(u.car,{cruise:MEDIC_CRUISE,style:DRIVINGSTYLE.avoidCars});u.car.siren=false;return;}
  found.treated=true;driver.accident=found;u.accident=found;
  const goal=this.treatmentPoint(found.ped);u.goal=goal;driver.target=goal;u.mission='toAccident';u.car.siren=true;
  this.driving.gotoCoords(u.car,goal,{cruise:MEDIC_CRUISE,style:DRIVINGSTYLE.avoidCars});
 }
 /** R_Norm.ped (medics) and Fireman.ped both select LeaveCarAndFlee for their burning vehicle. */
 vehicleOnFire(car:WorldCar){
  const u=this.owner(car);if(!u)return;
  const driverExempt=!!u.scriptDriver&&this.isSeatedGroupFollower?.(u.scriptDriver)===true;
  if(car.wrecked||car.health<=0){this.terminalFire(u,driverExempt);return;}
  if(!('medics' in u)){
   if(!driverExempt&&!car.occupied&&!car.driverOut&&!u.driverGone&&!u.driverExit&&this.vitals(u,0).health>0){
    if(u.scriptDriver)this.onSeatVehicleEvent?.(u.scriptDriver,EVENT.vehicleOnFire);
    this.driving.clear(car);car.siren=false;
    this.beginTruckExit(u,0,true);
   }
   if(u.passenger!=='gone'&&this.vitals(u,1).health>0){
    if(u.passenger)u.passenger.fleeFire=true;
    else this.beginTruckExit(u,1,true);
   }
   return;
  }
  const affected=u.medics.filter(m=>(m.state==='seated'||m.state==='leaving')&&!m.fleeFire&&
   (m.seat!==0||!driverExempt&&!car.occupied&&!car.driverOut)&&this.vitals(u,m.seat).health>0);
  if(!affected.length)return;
  if(!driverExempt){
   if(!car.occupied&&!u.driverDying)this.driving.clear(car);
   car.siren=false;u.mission='crewOut';u.accident=undefined;
  }
  for(const m of affected){
   if(m.seat===0&&u.scriptDriver)this.onSeatVehicleEvent?.(u.scriptDriver,EVENT.vehicleOnFire);
   this.releaseMedicAccident(m);m.fleeFire=true;
   if(m.state==='seated')this.beginExit(u,m);
   else if(m.clip)m.clip.wait=0;
  }
 }
 private terminalFire(u:Unit|Truck,driverExempt:boolean){
  const car=u.car;
  const crew='medics' in u?u.medics:[{seat:0},{seat:1}] as const;
  for(const member of crew){
   const seat=member.seat,medic='state' in member?member:undefined;
   if(seat===0&&(driverExempt||car.occupied||car.driverOut))continue;
   if(medic?(medic.state!=='seated'&&medic.state!=='leaving'):
    !('medics' in u)&&(seat===0?u.driverGone:u.passenger==='gone'))continue;
   const state=this.vitals(u,seat);
   if(state.health<=0||state.dead)continue;
   const scriptSeat=seat===0?u.scriptDriver:undefined;
   if(scriptSeat)this.onSeatVehicleEvent?.(scriptSeat,EVENT.vehicleOnFire);
   const forced=scriptSeat&&this.isSeatForcedToDieInCar?.(scriptSeat);
   const canExit=!forced&&car.canStepOut();
   if(medic){this.releaseMedicAccident(medic);medic.fleeFire=false;}
   if(seat===0){
    car.driverDead=true;car.siren=false;this.driving.forget(car);
    if('medics' in u)u.accident=undefined;
   }
   state.health=0;state.accounted=true;
   if(canExit){
    if('medics' in u&&medic){
     if(medic.state==='leaving'&&medic.clip)medic.clip.wait=0;
     else this.beginExit(u,medic,0,true);
    }else if(!('medics' in u)){
     const exit=seat===0?u.driverExit:u.passenger;
     if(exit&&exit!=='gone')exit.fleeFire=false;
     else this.beginTruckExit(u,seat===0?0:1,false);
    }
   }else{
    if(medic){medic.state='seated';medic.clip=undefined;}
    else if(!('medics' in u)){if(seat===0)u.driverExit=undefined;else u.passenger=undefined;}
    if(seat===0&&!forced)u.driverDying={at:this.seconds};
    else state.dead=true;
   }
  }
 }
 private stepUnit(u:Unit,dt:number){
  const car=u.car,c=car.car.body.translation();
  if(car.wrecked){
   car.siren=false;
   if(u.driverDying)this.stepDeadDriver(u);
   for(const m of u.medics){
    this.releaseMedicAccident(m);
    if(m.state==='leaving')this.stepMedic(u,m,dt);
   }
   this.stepWreckDeath(u);
   return;
  }
  // The player dragged the driver out (CreateDragPedOutSubTask): his seat is empty from then on.
  if(car.driverOut&&u.medics[0].state==='seated'){
   const driver=u.medics[0];this.releaseMedicAccident(driver);driver.state='gone';u.scriptDriver=undefined;
  }
  // A van the player took: only the medics getting out of it go on.
  if(u.taken||car.occupied){car.siren=false;for(const m of u.medics)if(m.state==='leaving')this.stepMedic(u,m,dt);return;}
  if(this.stepDeadDriver(u)){for(const m of u.medics)if(m.state==='leaving'||m.seat!==0&&!this.vitals(u,m.seat).dead)this.stepMedic(u,m,dt);return;}
  if(u.mission==='toPoint'&&(Math.hypot(u.goal!.x-c.x,u.goal!.z-c.z)<MEDIC_LEAVE_CAR_DISTANCE||!this.driving.driving(car)))this.driverFindsAccident(u);
  else if(u.mission==='wander')this.driverFindsAccident(u);
  if(u.mission==='toAccident'){
   const goal=u.goal!;
   // The accident's ped gone (removed): back to wandering.
   if(!u.accident?.ped){
    u.mission='wander';u.accident=undefined;car.siren=false;
    this.driving.wander(car,{cruise:MEDIC_CRUISE,style:DRIVINGSTYLE.avoidCars});
   }
   else if(Math.hypot(goal.x-c.x,goal.z-c.z,goal.y-c.y)<MEDIC_LEAVE_CAR_DISTANCE){u.mission='stop';this.driving.clear(car);}
  }
  // MISSION_NONE holds the van on half brake and the handbrake (ScriptCarMissions) while the crew is out.
  if(u.mission==='stop'){
   const v=car.car.body.linvel();
   if(Math.hypot(v.x,v.z)<.5){
    u.mission='crewOut';
    for(const m of u.medics)if(m.state==='seated'&&(m.seat===0||!m.leftOnce))this.beginExit(u,m);
   }
  }else if(u.mission==='crewOut'){
   const [driver,partner]=u.medics;
   // The driver's SIMPLE_CAR_DRIVE only switches back to wander once his partner is a passenger.
   if(driver.state==='seated'&&partner?.state==='seated')this.driverFindsAccident(u);
   else if(u.medics.every(m=>m.state==='seated'||m.state==='gone'))car.siren=false;
  }
  for(const m of u.medics)this.stepMedic(u,m,dt);
 }
 private exitSlot(seat:number){return [VEHICLE_ANIM.getoutLHS,VEHICLE_ANIM.getoutRHS,VEHICLE_ANIM.getoutRearLHS,VEHICLE_ANIM.getoutRearRHS][seat];}
 private door(seat:number){return [DOOR.leftFront,DOOR.rightFront,DOOR.leftRear,DOOR.rightRear][seat];}
 private doorPoint(car:WorldCar,seat:number){
  const getIn=this.clips.slot(car.animGroup,VEHICLE_ANIM.getinLHS),frame=car.car.nativeFramePosition(seat<2?'ped_frontseat':'ped_backseat');if(!getIn||!frame)return undefined;
  return nativeDoorPoint({x:frame.x,y:frame.y,z:frame.z},clipRootEnd(getIn.clip),car.assets.handling.values.seatOffset,seat%2===0?'left':'right',1);
 }
 private beginExit(u:Unit,m:Medic,wait=0,death=false){
  if(!death&&this.vitals(u,m.seat).health<=0)return;
  const found=this.clips.slot(u.car.animGroup,this.exitSlot(m.seat));
  m.leftOnce=true;
  if(!found){void this.finishExit(u,m);return;}
  m.state='leaving';m.clip={key:found.key,animation:found.clip,phase:'getOut',time:0,group:0,wait};
 }
 private async finishExit(u:Unit,m:Medic){
  m.state='foot';m.clip=undefined;m.time=0;
  const local=this.doorPoint(u.car,m.seat),t=u.car.car.body.translation();
  const world=local?u.car.worldPoint(local):new RAPIER.Vector3(t.x,t.y,t.z);
  const hit=this.sim.world.castRay(new RAPIER.Ray({x:world.x,y:world.y+1,z:world.z},{x:0,y:-1,z:0}),5,true,RAPIER.QueryFilterFlags.EXCLUDE_SENSORS,undefined,this.sim.playerCollider,u.car.car.body);
  const scriptSeat=m.seat===0?u.scriptDriver:undefined;
  if(scriptSeat)u.scriptDriver=undefined;
  const feet={x:world.x,y:(hit?world.y+1-hit.timeOfImpact:world.y-1)+.03,z:world.z};
  const state=this.vitals(u,m.seat);
  if(state.health<=0){
   m.state='gone';if(m.seat===0)u.car.driverOut=true;
   this.onSeatDiesAfterExit?.(u.car,u.model,feet,{armour:state.armour,accounted:!!state.accounted||!!state.scorched,scorched:state.scorched},scriptSeat);
   return;
  }
  const fleeFire=m.fleeFire;
  if(fleeFire&&m.seat===0)u.car.driverOut=true;
  const id=await this.crowd?.spawnCrew(u.model,feet,u.car.heading(),{unit:u,seat:m.seat,car:u.car,fleeFire},{...this.vitals(u,m.seat)},scriptSeat);
  if(fleeFire){m.state='gone';return;}
  if(id===undefined||id===false||this.disposed){this.releaseMedicAccident(m);m.state='gone';return;}
  m.id=id;
  // Out of a van the player took he is the van's no longer: an ordinary ped from here.
  if(u.taken){this.releaseMedicAccident(m);m.state='gone';this.crowd?.release(u);return;}
  // CreateNextSubTask after TASK_COMPLEX_LEAVE_CAR.
  if(m.seat===0&&m.accident?.ped&&m.accident.treated)this.goToAccident(m,m.accident);
  else{
   const position=this.crowd?.crewState(id)?.position??feet;
   const found=this.accidents.nearestFree(medicOrigin(position),true);
   if(found){found.treated=true;this.goToAccident(m,found);}
   else if(m.seat===0)this.returnToCar(u,m);
   else{m.task='stand';m.time=0;this.crowd?.orders(id,[{kind:'standStill',seconds:MEDIC_STAND_SECONDS}]);}
  }
 }
 /** TASK_COMPLEX_GO_TO_POINT_AND_STAND_STILL to the accident, run, turning to a walk inside 5 units. */
 private goToAccident(m:Medic,a:Accident<Casualty>,retarget=false){
  m.accident=a;m.task='goTo';m.treatmentPhase=undefined;m.time=0;
  this.approachAccident(m,this.treatmentPoint(a.ped!),false,retarget);
 }
 private approachAccident(m:Medic,target:V3,walk:boolean,retarget:boolean){
  m.target=target;m.walkingToAccident=walk;
  if(m.id!==undefined)this.crowd?.orders(m.id,[{kind:'goToPoint',x:target.x,y:-target.z,z:target.y,
   moveState:walk?4:6,radius:retarget?MEDIC_RETARGET_RADIUS:MEDIC_NEW_TARGET_RADIUS,moveStateRadius:MEDIC_SLOW_DOWN_DISTANCE,seconds:Infinity}]);
 }
 /** The stock medic's scanner admits the nearest 16 vehicles strictly within 15 units. Sample it at task handoff. */
 private accidentBlocked(medic:V3,target:V3){
  const fleet=this.fleet;
  const nearby=[...fleet.cars,...fleet.bikes,...fleet.boats,...fleet.planes].flatMap(vehicle=>{
   if(vehicle.disposed)return [];
   const body=vehicle.body,bounds=vehicle.assets.collision?.bounds;
   const position=toNative(body.translation()),distance=Math.hypot(position.x-medic.x,position.y-medic.y,position.z-medic.z);
   return bounds&&distance<15?[{body,bounds,position,distance}]:[];
  });
  nearby.sort((a,b)=>a.distance-b.distance);
  return nearby.slice(0,16).some(({body,bounds,position})=>{
   const rotation=new Quaternion().copy(body.rotation());
   const axis=(x:number,y:number,z:number)=>toNative(new Vector3(x,y,z).applyQuaternion(rotation));
   const [minX,minY,minZ]=bounds.min,[maxX,maxY,maxZ]=bounds.max;
   return vehicleBlocksPedTarget(target,{position,right:axis(1,0,0),forward:axis(0,0,-1),up:axis(0,1,0),
    bounds:{min:{x:minX,y:minY,z:minZ},max:{x:maxX,y:maxY,z:maxZ}}},bounds.radius,.125);
  });
 }
 /** CreateDealWithNextAccidentTask: the nearest other free accident, or back to the van. */
 private dealWithNext(u:Unit,m:Medic,except?:Accident<Casualty>){
  const s=m.id!==undefined?this.crowd?.crewState(m.id):undefined;if(!s)return;
  const found=this.accidents.nearestFreeExcept(medicOrigin(s.position),except,true);
  if(found?.ped){found.treated=true;this.goToAccident(m,found,m.task==='goTo');}
  else this.returnToCar(u,m);
 }
 /** CTaskComplexEnterCarAsDriver / AsPassenger: run to the seat's door. */
 private returnToCar(u:Unit,m:Medic){
  m.task='return';m.time=0;m.best=Infinity;m.stall=0;m.accident=undefined;
  this.walkToDoor(u,m);
 }
 private walkToDoor(u:Unit,m:Medic){
  const local=this.doorPoint(u.car,m.seat),world=local&&u.car.worldPoint(local);if(!world||m.id===undefined)return;
  this.crowd?.orders(m.id,[{kind:'goToPoint',x:world.x,y:-world.z,z:world.y,moveState:6,radius:.3,moveStateRadius:0,seconds:Infinity}]);
 }
 /** The medic task's destructor makes its unfinished accident available again. */
 private releaseMedicAccident(m:Medic){
  if(m.accident?.ped&&!m.accident.revived)m.accident.treated=false;
  m.accident=undefined;
 }
 private stepMedic(u:Unit,m:Medic,dt:number){
  m.time+=dt;
  const car=u.car;
  if(m.clip){
   const c=m.clip;
   if(c.phase!=='getOut'&&car.onFire){void this.finishExit(u,m);return;}
   if(c.wait&&c.wait>0){c.wait-=dt;return;}
   c.time+=dt;
   if(c.phase==='getOut')this.animateCrewDoor(u,m.seat,'getOut',c.time,0);
   else if(c.phase==='open'||c.phase==='closeInside')this.animateCrewDoor(u,m.seat,c.phase,c.time,c.group);
   if(c.time>=c.animation.duration){
    if(c.phase==='getOut')void this.finishExit(u,m);
    else this.afterEntryPhase(u,m,c.phase);
   }
   return;
  }
  if(m.state!=='foot'||m.id===undefined)return;
  const crowd=this.crowd!,s=crowd.crewState(m.id);
  if(!s||!s.alive){m.state='gone';m.id=undefined;this.releaseMedicAccident(m);return;}
  if(s.down)return;
  const p=medicOrigin(s.position);
  switch(m.task){
   case 'goTo':{
    const a=m.accident;
    if(!a?.ped||a.revived){this.dealWithNext(u,m);return;}
    const target=toNative(m.target!);
    if(!m.walkingToAccident&&medicShouldWalk(p,target)){
     if(this.accidentBlocked(p,target)){this.dealWithNext(u,m);return;}
     this.approachAccident(m,this.treatmentPoint(a.ped),true,true);
     return;
    }
    if(!s.busy){
     if(medicCanTreat(p,target))this.treat(m);
     else this.dealWithNext(u,m,a);
    }
    return;
   }
   case 'treat':{
    const a=m.accident;
    if(!s.busy){
     if(m.treatmentPhase==='heading'&&a?.ped&&!this.fading(a.ped)){
      const casualty=a.ped;
      m.treatmentPhase='cpr';
      crowd.holdDead(casualty.id);
      crowd.setCrewHeading(m.id,this.treatmentHeading(s.position,casualty));
      crowd.orders(m.id,[{kind:'playAnim',file:'MEDIC',name:'CPR',loop:false,keepLastFrame:false,finishFade:true,giveCPR:true,seconds:Infinity,onClipFinished:()=>{
       if(a.ped!==casualty||m.accident!==a)return;
       a.revived=true;
       if(!casualty.headless)crowd.revive(casualty.id);
      }}]);
      return;
     }
     if(m.treatmentPhase==='cpr'&&a&&!a.revived){
      this.releaseMedicAccident(m);
      this.dealWithNext(u,m,a);
      return;
     }
     // CreateNextSubTask after TASK_COMPLEX_TREAT_ACCIDENT: FindNearestAccident, or the seat.
     const found=this.accidents.nearestFree(p,true);
     if(found?.ped){found.treated=true;this.goToAccident(m,found);}
     else this.returnToCar(u,m);
    }
    return;
   }
   case 'stand':
    if(!s.busy)this.returnToCar(u,m);
    return;
   case 'return':{
    const local=this.doorPoint(car,m.seat),world=local&&car.worldPoint(local);
    if(!world||car.wrecked||car.disposed){crowd.release(u);m.state='gone';m.id=undefined;return;}
    if(car.onFire){if(s.busy)crowd.orders(m.id,[]);return;}
    const distance=Math.hypot(world.x-s.position.x,world.z-s.position.z);
    if(distance<m.best-.05){m.best=distance;m.stall=0;}else m.stall+=dt;
    if((distance<=.5||m.stall>1.2&&distance<1.2)&&crowd.board(m.id,m.seat===0?()=>this.exposeDriver(u):undefined)){const v=this.vitals(u,m.seat);v.health=s.health??v.health;v.armour=s.armour??v.armour;v.dead=v.accounted=false;m.id=undefined;this.enterPhase(u,m,'align');return;}
    if(!s.busy||m.time>1){m.time=0;this.walkToDoor(u,m);}
    return;
   }
  }
 }
 /** CTaskComplexTreatAccident: the body's death clock reset, CTaskSimpleAchieveHeading toward its middle, then
  * CTaskSimpleGiveCPR (MEDIC CPR). */
 private treat(m:Medic){
  const a=m.accident,crowd=this.crowd;if(!a?.ped||m.id===undefined||!crowd)return;
  // CreateFirstSubTask: a body already fading out gets TASK_NONE, which ends the treatment at once.
  m.task='treat';m.treatmentPhase=undefined;m.time=0;
  if(this.fading(a.ped)){crowd.orders(m.id,[]);return;}
  crowd.holdDead(a.ped.id);
  const s=crowd.crewState(m.id);if(!s)return;
  crowd.lookAtCasualty(m.id,a.ped.id);
  const yaw=this.treatmentHeading(s.position,a.ped);
  m.treatmentPhase='heading';
  crowd.orders(m.id,[{kind:'achieveHeading',degrees:(yaw-Math.PI)*180/Math.PI}]);
 }
 private treatmentHeading(position:V3,casualty:Casualty){
  const body=this.deadNow.get(casualty.id)?.facingPoint??this.treatmentPoint(casualty);
  return Math.atan2(body.x-position.x,body.z-position.z);
 }
 private entrySlot(seat:number,phase:'align'|'open'|'getIn'|'closeInside'){
  const left=seat%2===0,rear=seat>=2;
  switch(phase){
   case 'align':return left?VEHICLE_ANIM.alignLHS:VEHICLE_ANIM.alignRHS;
   case 'open':return rear?left?VEHICLE_ANIM.openRearLHS:VEHICLE_ANIM.openRearRHS:left?VEHICLE_ANIM.openLHS:VEHICLE_ANIM.openRHS;
   case 'getIn':return rear?left?VEHICLE_ANIM.getinRearLHS:VEHICLE_ANIM.getinRearRHS:left?VEHICLE_ANIM.getinLHS:VEHICLE_ANIM.getinRHS;
   case 'closeInside':return rear?left?VEHICLE_ANIM.closedoorRearLHS:VEHICLE_ANIM.closedoorRearRHS:left?VEHICLE_ANIM.closedoorLHS:VEHICLE_ANIM.closedoorRHS;
  }
 }
 private enterPhase(u:Unit,m:Medic,phase:'align'|'open'|'getIn'|'closeInside'){
  m.state='entering';
  const found=this.clips.slot(u.car.animGroup,this.entrySlot(m.seat,phase));
  if(found){m.clip={key:found.key,animation:found.clip,phase,time:0,group:found.group};return;}
  m.clip=undefined;this.afterEntryPhase(u,m,phase);
 }
 /** The CarEntry sequence the police crews use: open unless open or missing, close it from inside unless closed. */
 private afterEntryPhase(u:Unit,m:Medic,phase:'align'|'open'|'getIn'|'closeInside'|'getOut'){
  const car=u.car,door=this.door(m.seat);m.clip=undefined;
  if(phase==='align'){
   if(!car.doorMissing(door)&&!car.doorFullyOpen(door)){
    if(car.animGroup.special&VEHICLE_ANIM_SPECIAL.noOpenDoor){car.setDoorOpen(door);car.openDoor(door,1);}
    else if(this.clips.slot(car.animGroup,this.entrySlot(m.seat,'open'))){this.enterPhase(u,m,'open');return;}
    else car.openDoor(door,1);
   }
   this.enterPhase(u,m,'getIn');return;
  }
  if(phase==='open'){this.enterPhase(u,m,'getIn');return;}
  if(phase==='getIn'&&!car.doorMissing(door)&&!car.doors[door].closed){
   if(car.animGroup.special&VEHICLE_ANIM_SPECIAL.noCloseAfterIn)car.openDoor(door,0);
   else if(this.clips.slot(car.animGroup,this.entrySlot(m.seat,'closeInside'))){this.enterPhase(u,m,'closeInside');return;}
   else car.openDoor(door,0);
  }
  m.state='seated';m.task=undefined;
  if(m.seat===0&&u.scriptDriver)this.onCrewSeated?.(u.scriptDriver);
 }
 /** The medics in their seats, or in their door clips. */
 poses(){
  const out:{car:WorldCar;seat:number;model:string;local:V3;clip:string;seconds:number;animation?:NativeAnimation;renderWithVehicle?:boolean;insideVehicle?:boolean;scorched?:boolean}[]=[];
  for(const u of this.units){
   for(const m of u.medics){
    const state=this.vitals(u,m.seat);
    if(u.car.wrecked&&!state.dead)continue;
    // In a van the player has taken only the medics getting out are drawn.
    if(u.car.occupied&&m.state!=='leaving'&&(!u.car.wrecked||m.seat===0))continue;
    if(m.clip){const local=this.doorPoint(u.car,m.seat);if(local)out.push({car:u.car,seat:m.seat,model:u.model,local,clip:m.clip.key,seconds:m.clip.time,animation:m.clip.animation,renderWithVehicle:false,insideVehicle:m.state==='leaving',scorched:state.scorched});continue;}
    // A driver the player has started to drag out is drawn by the car entry from then on.
    if(m.state!=='seated'||m.seat===0&&u.car.driverOut)continue;
    const frame=u.car.car.nativeFramePosition(m.seat<2?'ped_frontseat':'ped_backseat');if(!frame)continue;
    out.push({car:u.car,seat:m.seat,model:u.model,local:{x:m.seat%2===0?-Math.abs(frame.x):Math.abs(frame.x),y:frame.y,z:frame.z},clip:state.dead?(m.seat%2===0?'car_dead_lhs':'car_dead_rhs'):sitClip(u.car.modelFlags,m.seat===0),seconds:state.dead?1e6:0,scorched:state.scorched});
   }
  }
  // AddFiretruckOccupants: the driver and the front passenger (seat 0), who stay in the cab.
  for(const t of this.trucks){
   for(const seat of [0,1] as const){
    const exit=seat===0?t.driverExit:t.passenger;
    if(exit&&exit!=='gone'){const local=this.doorPoint(t.car,seat);if(local)out.push({car:t.car,seat,model:t.model,local,clip:exit.key,seconds:exit.time,animation:exit.animation,renderWithVehicle:false,insideVehicle:true,scorched:this.vitals(t,seat).scorched});}
   }
   if(t.car.occupied&&!t.car.wrecked)continue;
   const frame=t.car.car.nativeFramePosition('ped_frontseat');if(!frame)continue;
   for(const seat of [0,1]){
    const state=this.vitals(t,seat);
    const aboard=seat===0?!t.car.occupied&&!t.car.driverOut&&!t.driverGone&&!t.driverExit:!t.passenger;
    if(!(t.car.wrecked?aboard&&state.dead:this.seated(t,seat)))continue;
    out.push({car:t.car,seat,model:t.model,local:{x:seat===0?-Math.abs(frame.x):Math.abs(frame.x),y:frame.y,z:frame.z},clip:state.dead?(seat===0?'car_dead_lhs':'car_dead_rhs'):sitClip(t.car.modelFlags,seat===0),seconds:state.dead?1e6:0,scorched:state.scorched});
   }
  }
  return out;
 }
 covers(car:WorldCar){return this.units.some(u=>u.car===car)||this.trucks.some(t=>t.car===car);}
 /** Whether a unit's driver is in his seat (an ambulance's is out treating a body while its van waits on its
  * brakes); undefined for any other car. */
 driverSeated(car:WorldCar){
  const u=this.units.find(u=>u.car===car);if(u)return u.medics[0].state==='seated';
  const t=this.trucks.find(t=>t.car===car);return t&&!t.driverGone&&!t.driverExit;
 }
 /** The second fireman in a fire engine's cab (AddFiretruckOccupants; an ambulance's second medic rides behind). */
 frontPassengerOf(car:WorldCar){const t=this.trucks.find(t=>t.car===car);return t&&!t.passenger?this.description(t,1):undefined;}
 /** The player is dragging him out: the car entry draws him from now on. */
 dragPassenger(car:WorldCar){const t=this.trucks.find(t=>t.car===car);if(t)t.passenger='gone';}
 /** CCarEnterExit::MakeUndraggedPassengerPedsLeaveCar (iOS 0x1003e9564; see WorldPolice.crewLeave): the crew still
  * aboard but the driver get out by their own doors after the leave task's 300 to 599 ms (the decision maker's choice
  * of leave task AUTHORED as for the police crews); a medic on his way back aboard steps out at the door. */
 crewLeave(car:WorldCar){
  const u=this.units.find(u=>u.car===car);
  if(u){
   u.taken=true;this.driving.forget(car);
   for(const m of u.medics){
    this.releaseMedicAccident(m);
    if(m.seat!==0&&m.state==='seated')this.beginExit(u,m,pedEnteredVehicleLeaveDelay(Math.floor(this.random()*65536)));
    else if(m.state==='entering'&&(m.seat!==0||u.scriptDriver))void this.finishExit(u,m);
    else if(m.state==='foot'){
     // Those on foot are let go with the unit; one on his way back to the van stops there.
     if(m.id!==undefined)this.crowd?.orders(m.id,[]);
     m.state='gone';
    }
   }
   this.crowd?.release(u);return;
  }
  const t=this.trucks.find(t=>t.car===car);if(!t)return;
  t.taken=true;this.driving.forget(car);
  if(!t.passenger&&this.vitals(t,1).health>0)this.beginTruckExit(t,1,false);
 }
 private beginTruckExit(t:Truck,seat:0|1,fleeFire:boolean){
  const found=this.clips.slot(t.car.animGroup,this.exitSlot(seat));
  if(!found){void this.finishTruckExit(t,seat,fleeFire);return;}
  const exit={key:found.key,animation:found.clip,time:0,fleeFire};
  if(seat===0)t.driverExit=exit;else t.passenger=exit;
 }
 private stepTruckExit(t:Truck,seat:0|1,dt:number){
  const exit=seat===0?t.driverExit:t.passenger;if(!exit||exit==='gone')return;
  exit.time+=dt;
  this.animateCrewDoor(t,seat,'getOut',exit.time,0);
  if(exit.time>=exit.animation.duration)void this.finishTruckExit(t,seat,exit.fleeFire);
 }
 private animateCrewDoor(u:Unit|Truck,seat:number,kind:DoorAnimKind,time:number,group:number){
  u.car.animatePedDoor(this.door(seat),kind,time,group,this.onDoorSound?level=>{
   const local=this.doorPoint(u.car,seat),source=(seat===0?u.scriptDriver:undefined)??this.vitals(u,seat);
   if(local)this.onDoorSound?.(source,level,u.car.worldPoint(local));
  }:undefined);
 }
 private async finishTruckExit(t:Truck,seat:0|1,fleeFire:boolean){
  const scriptSeat=seat===0?t.scriptDriver:undefined;
  if(seat===0){t.driverExit=undefined;t.driverGone=true;t.car.driverOut=true;t.scriptDriver=undefined;}
  else t.passenger='gone';
  const car=t.car,side=seat===0?'left':'right',bounds=car.assets.collision.bounds,position=car.seat(side);
  const local=this.doorPoint(car,seat)??{x:seat===0?bounds.min[0]-.6:bounds.max[0]+.6,y:position?.y??0,z:position?.z??0};
  const world=car.worldPoint(local);
  const hit=this.sim.world.castRay(new RAPIER.Ray({x:world.x,y:world.y+1,z:world.z},{x:0,y:-1,z:0}),5,true,RAPIER.QueryFilterFlags.EXCLUDE_SENSORS,undefined,this.sim.playerCollider,t.car.car.body);
  const feet={x:world.x,y:(hit?world.y+1-hit.timeOfImpact:world.y-1)+.03,z:world.z},state=this.vitals(t,seat);
  if(state.health<=0){
   this.onSeatDiesAfterExit?.(car,t.model,feet,{armour:state.armour,accounted:!!state.accounted||!!state.scorched,scorched:state.scorched},scriptSeat);
   return;
  }
  const id=await this.crowd?.spawnCrew(t.model,feet,car.heading(),{unit:t,seat,car:t.car,fleeFire},{...state},scriptSeat);
  if(!fleeFire&&id!==undefined&&id!==false)this.crowd?.release(t);
 }
 /** The medic or firefighter at the wheel of a unit's car, for the ped who leaves it or is dragged out. */
 driverOf(car:WorldCar){const u=this.owner(car);return u&&this.description(u,0);}
 snapshot(){return {ready:!!this.paths,error:this.error??null,lastAmbulanceMs:this.lastAmbulanceMs,
  accidents:this.accidents.accidents.filter(a=>a.ped).map(a=>({id:a.ped!.id,treated:a.treated,revived:a.revived})),
  units:this.units.map(u=>({handle:u.car.car.body.handle,modelId:u.car.modelId,mission:u.mission,siren:u.car.siren,position:{...u.car.car.body.translation()},
   speed:+Math.hypot(u.car.car.body.linvel().x,u.car.car.body.linvel().z).toFixed(1),goal:u.goal??null,drive:this.driving.mission(u.car)??null,
   link:(r=>r?[r.starting.position,r.current.position].map(q=>[Math.round(q[0]),Math.round(q[1])]):null)(this.driving.routeNodes(u.car)),
   medics:u.medics.map(m=>({seat:m.seat,state:m.state,task:m.task??null,treatmentPhase:m.task==='treat'?m.treatmentPhase??null:null,id:m.id??null,accident:m.accident?.ped?.id??null,target:m.target??null}))})),
  trucks:this.trucks.map(t=>({handle:t.car.car.body.handle,mission:t.mission,siren:t.car.siren,position:{...t.car.car.body.translation()},aim:{yaw:+t.aim.yaw.toFixed(3),pitch:+t.aim.pitch.toFixed(3)},fire:t.fire?{...t.fire.position,active:t.fire.active}:null})),
  seconds:+this.seconds.toFixed(1)};}
 dispose(){
  this.disposed=true;
  for(const member of [...this.units,...this.trucks]){member.scriptDriver=undefined;member.car.onBlowUp=undefined;this.driving.forget(member.car);this.fleet.removeTrafficCar(member.car);}
  this.units.length=0;this.trucks.length=0;
 }
}
