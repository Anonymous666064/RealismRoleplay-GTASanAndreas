import {TASK,RELATIONSHIP,makeDecision,type DecisionChoice,type DecisionMaker,type Relationship} from '../ped/nativeDecisionMaker';
/* CEventVehicleDamageCollision (event 73) as the default decision makers answer it, from data/decision/allowed
 * (GangMbr, Cop, R_Norm, R_Tough, R_Weak.ped; read with CDecisionMakerTypesFileLoader::LoadDecisionMaker's layout).
 * Every choice is an in-vehicle one; chances are by the source's relationship: friend, threat, player, neutral. */
const row=(task:number,chances:readonly [number,number,number,number]):DecisionChoice=>({task,chances,inVehicle:true,onFoot:false});
export const VEHICLE_DAMAGE_COLLISION_EVENT=73;
/** Indexed by pedstats' default decision maker: 0 gang member, 1 cop, 2 normal, 3 tough, 4 weak. */
export const COLLISION_DECISION_ROWS:readonly (readonly DecisionChoice[])[]=[
 [row(TASK.informGroup,[0,100,100,100])],
 [row(TASK.none,[0,0,50,0]),row(TASK.killCriminal,[0,100,0,100])],
 [row(TASK.none,[100,50,50,50]),row(TASK.carDriveMissionFleeScene,[0,25,25,25]),row(TASK.roadRage,[0,25,25,25]),row(TASK.carDriveMissionKillPed,[0,0,25,0])],
 [row(TASK.none,[100,50,50,50]),row(TASK.roadRage,[0,50,50,50]),row(TASK.carDriveMissionKillPed,[0,0,150,0])],
 [row(TASK.none,[100,0,50,90]),row(TASK.carDriveMissionFleeScene,[0,100,50,10])],
];
const makers:DecisionMaker[]=COLLISION_DECISION_ROWS.map(choices=>new Map([[VEHICLE_DAMAGE_COLLISION_EVENT,choices]]));
export type CollisionResponse='none'|'fleeScene'|'roadRage'|'killPed'|'killCriminal';
/* CEventVehicleDamageWeapon (event 41): CWeapon::DoBulletImpact raises it on a car's occupants when a ped's bullet
 * bursts a tyre (a body hit only inflicts damage). The same files' in-vehicle rows. */
export const VEHICLE_DAMAGE_WEAPON_EVENT=41;
export const WEAPON_DECISION_ROWS:readonly (readonly DecisionChoice[])[]=[
 [row(TASK.informGroup,[0,100,100,100])],
 [row(TASK.killCriminal,[0,100,0,100]),row(TASK.informRespectedFriends,[0,100,0,100])],
 [row(TASK.carDriveMissionFleeScene,[100,100,75,75]),row(TASK.none,[0,0,25,25]),row(TASK.carDriveMissionKillPed,[0,20,0,0])],
 [row(TASK.none,[100,50,50,80]),row(TASK.killPedOnFoot,[100,50,50,20]),row(TASK.carDriveMissionKillPed,[0,50,0,0])],
 [row(TASK.none,[0,30,30,80]),row(TASK.carDriveMissionFleeScene,[100,35,35,10]),row(TASK.leaveCarAndFlee,[0,35,35,10])],
];
const weaponMakers:DecisionMaker[]=WEAPON_DECISION_ROWS.map(choices=>new Map([[VEHICLE_DAMAGE_WEAPON_EVENT,choices]]));
export type WeaponDamageResponse=CollisionResponse|'killPedOnFoot'|'leaveCarAndFlee';
/** The shot driver's answer (CEventHandler::ComputeVehicleDamageResponse maps the drawn task; KILL_PED_ON_FOOT is
 * subject to IsKillTaskAppropriate, which the caller applies). */
export function weaponDamageResponse(decisionMaker:number|undefined,relationship:Relationship,random:()=>number):WeaponDamageResponse{
 const dm=weaponMakers[decisionMaker??2]??weaponMakers[2];
 switch(makeDecision(dm,VEHICLE_DAMAGE_WEAPON_EVENT,relationship,true,random)){
  case TASK.carDriveMissionFleeScene:return 'fleeScene';
  case TASK.killPedOnFoot:return 'killPedOnFoot';
  case TASK.leaveCarAndFlee:return 'leaveCarAndFlee';
  case TASK.carDriveMissionKillPed:return 'killPed';
  case TASK.killCriminal:return 'killCriminal';
  default:return 'none';
 }
}
/* CEventGunShot (event 15) as a driver hears it: the in-vehicle rows of the same files. Gang members and cops have
 * none; normal and weak drivers flee the scene or not at even odds against the player or a threat. */
export const GUN_SHOT_EVENT=15;
export const GUN_SHOT_DRIVER_ROWS:readonly (readonly DecisionChoice[])[]=[
 [],
 [],
 [row(TASK.carDriveMissionFleeScene,[0,100,100,0]),row(TASK.none,[0,100,100,0])],
 [{task:TASK.killPedOnFoot,chances:[0,30,30,30],inVehicle:true,onFoot:true}],
 [row(TASK.carDriveMissionFleeScene,[0,100,100,0]),row(TASK.none,[0,100,100,0])],
];
const gunShotMakers:DecisionMaker[]=GUN_SHOT_DRIVER_ROWS.map(choices=>new Map([[GUN_SHOT_EVENT,choices]]));
/** Ambient drivers flee instead of taking an unsuitable kill task, but drop that task outright for their own ped type. */
export function gunShotDriverResponse(decisionMaker:number|undefined,relationship:Relationship,random:()=>number,sameType=false):'none'|'fleeScene'{
 const dm=gunShotMakers[decisionMaker??2]??gunShotMakers[2];
 const task=makeDecision(dm,GUN_SHOT_EVENT,relationship,true,random);
 return task===TASK.carDriveMissionFleeScene||task===TASK.killPedOnFoot&&!sameType?'fleeScene':'none';
}
/* CEventDamage (event 9) on a driver shot by the player: the in-vehicle rows, answered by
 * ComputePersonalityResponseToDamage (CEventHandler 0x4BF9B0). */
export const DAMAGE_EVENT=9;
export const DAMAGE_DRIVER_ROWS:readonly (readonly DecisionChoice[])[]=[
 [],
 [{task:TASK.informRespectedFriends,chances:[0,100,0,100],inVehicle:true,onFoot:true}],
 [{task:TASK.smartFleeEntity,chances:[20,40,40,40],inVehicle:true,onFoot:true},row(TASK.carDriveMissionFleeScene,[0,100,100,0])],
 [{task:TASK.killPedOnFoot,chances:[20,100,100,100],inVehicle:true,onFoot:true},row(TASK.carDriveMissionFleeScene,[0,0,50,50])],
 [row(TASK.carDriveMissionFleeScene,[0,100,100,100])],
];
const damageMakers:DecisionMaker[]=DAMAGE_DRIVER_ROWS.map(choices=>new Map([[DAMAGE_EVENT,choices]]));
/** The wounded driver's answer. ComputePersonalityResponseToDamage turns CAR_DRIVE_MISSION_FLEE_SCENE into
 * CTaskComplexCarDriveMissionKillPed for a ped in a vehicle (0x4BF9DD), and KILL_PED_ON_FOOT that is not appropriate
 * (no gun against a gunman) into the flee-scene drive for a driver. SMART_FLEE_ENTITY's in-car course is not reversed
 * and is left as no answer. */
export function damageDriverResponse(decisionMaker:number|undefined,relationship:Relationship,random:()=>number):'none'|'fleeScene'|'killPed'{
 const dm=damageMakers[decisionMaker??2]??damageMakers[2];
 switch(makeDecision(dm,DAMAGE_EVENT,relationship,true,random)){
  case TASK.carDriveMissionFleeScene:return 'killPed';
  case TASK.killPedOnFoot:return 'fleeScene';
  default:return 'none';
 }
}
/** CTaskComplexCarDriveMissionFleeScene: MISSION_CRUISE, DRIVING_STYLE_AVOID_CARS, cruise speed 40. */
export const FLEE_SCENE_CRUISE_SPEED=40;
/** The rammed driver's answer (CEventHandler::ComputeVehicleDamageResponse maps the drawn task). */
export function collisionDamageResponse(decisionMaker:number|undefined,relationship:Relationship,random:()=>number):CollisionResponse{
 const dm=makers[decisionMaker??2]??makers[2];
 switch(makeDecision(dm,VEHICLE_DAMAGE_COLLISION_EVENT,relationship,true,random)){
  case TASK.carDriveMissionFleeScene:return 'fleeScene';
  case TASK.roadRage:return 'roadRage';
  case TASK.carDriveMissionKillPed:return 'killPed';
  case TASK.killCriminal:return 'killCriminal';
  default:return 'none';
 }
}
export {RELATIONSHIP};
