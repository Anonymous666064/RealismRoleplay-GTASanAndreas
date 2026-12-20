import {BicycleEscort} from './BicycleEscort';
import {BMX_MODELS} from '../vehicle/nativeVehicleAppearance';
import {Quaternion,Vector3} from 'three';
import type {NavigationNode,PathArea} from '../assets/pathNodes';
import {pathDirection} from '../assets/pathDirection';
import {roadRecoveryAreasLoaded} from '../assets/worldPaths';
import {nativeShouldStopForBridge,nativeShouldStopForLight} from '../world/nativeSignalStop';
import {WEATHER_REGION} from '../world/weatherRegion';
import type {RecordedPathSteering} from '../engine/carRecordingPlayback';
import {DISTANCE_TO_NEXT_NODE_TO_SELECT_NEW,SWIRVE_STOP_WAIT_MS,TRY_NOT_TO_TURN_MODELS,carRouteTurnRight,forcedCarRouteRandom,initialLaneChangeCountdown,swirvePedals,laneChangeCountdown,lanePoint,nextLaneOnLink,pickNextNodeRandomly,type NextCandidate,ramPlayerCloseTarget,shouldPickNextNode,steerFollowPath,steerHeadingForTarget,tempActionPedals,turnPedals,type Pedals} from '../vehicle/nativeCarCtrl';
import {RoadTrafficStandoff,blendTrafficSpeedLimit,carAIJam,newCarAIJamState,slowCarDownForBarriers,slowCarDownForCars,slowCarDownForPeds,steerInEscort,weaveForTraffic,type CarAIJamState,type FollowPathCar,type RoadTrafficHazards,type SteeringHeading,type TrafficDangerView,type WeaveTraffic} from '../vehicle/nativeCarCtrl';
import {nodeSpeedCode,stepRoadSpeedMultiplier} from '../vehicle/nativeRandomCarSpawn';
import {shouldPickNextRacingLink,steerRacingPath,type RacingLink} from '../vehicle/nativeRacingCarCtrl';
import {parkingStep} from '../vehicle/nativeParking';
import {canPedStepOutCar} from '../vehicle/nativeDieInCar';
import {chaseRoadContinuation,findCoordinateTrafficJoin,findRuralChaseRoute,findTrafficRoute,findTrafficRouteFromPosition,ghostRoadHeight,joinCarWithRoadSystem,resolveTrafficNavigation,trafficApproachLink,trafficJunctionLinks,trafficLinks,trafficSignalApproach,travelLink as travel,type TrafficLink} from './trafficRoute';
import type {WorldCar} from './WorldCar';
import {NATIVE_SIREN_MODELS} from '../audio/native/nativeHornInput';
interface ScriptVehicleBody{readonly car:{body:import('@dimforge/rapier3d-compat').RigidBody}}
/** What CAutoPilot drives: a car, or a bike, whose rider takes the same pedals (CBike::ProcessControlInputs). */
export interface ScriptDrivable extends ScriptVehicleBody {
 readonly wrecked:boolean;readonly disposed:boolean;readonly occupied:boolean;readonly missionCar?:boolean;readonly frozen?:boolean;scriptDriven?:boolean;
 readonly nativeBody:{boundsMin:{x:number;y:number;z:number};boundsMax:{x:number;y:number;z:number}};
 readonly modelId?:number;readonly collisionAge:number;readonly randomSeed:number;readonly trafficOrigin?:boolean;
 readonly lawEnforcer?:boolean;
 readonly partOfConvoy?:boolean;readonly forcedRandomRouteSeed?:number;
 readonly isBike?:boolean;readonly steerAngle?:number;
 hasBodyContact(other:ScriptVehicleBody):boolean;
 readonly frontBlocked?:boolean;
 reverseClear?(distance:number):boolean;
 playCarHorn?():void;
 readonly horn?:{counter:number};
 siren?:boolean;
 needsGhostRoad?():boolean;
 scriptGhostRoad?:number;
 parkingManeuver?:boolean;parkingBrake?:boolean;readonly waitingForCollision?:boolean;
 engineRunning?:boolean;readonly engineBroken?:boolean;lightsFlag?:boolean;lightsOn?:boolean;
 autopilot?:WorldCar['autopilot'];
 obstructingEntity?:object;
 honkAtPed?:boolean;stoppedForLight?:boolean;
 autopilotFields?:{cruiseSpeed?:number;drivingStyle?:number;stayInSlowLane?:number;stayInFastLane?:number};
}

/* CCarAI's coordinate missions for the cars a script drives (TASK_CAR_DRIVE_TO_COORD's CTaskComplexDriveToPoint).
 *
 * CCarAI::GetCarToGoToCoors(Accurate/StraightLine) and UpdateCarAI's switching are reversed (CarAI.cpp):
 * - GOTOCOORDINATES follows the road toward the target and turns to STRAIGHTLINE inside FindSwitchDistanceClose, the
 *   autopilot's m_nStraightLineDistance (20 unless SET_CAR_STRAIGHT_LINE_DISTANCE says otherwise).
 * - STRAIGHTLINE heads for the target and clears the mission inside 3 units (1 for the accurate pair). Past the
 *   straight-line distance + 5 it rejoins the road, checked every eighth frame. Both clear the temporary action.
 * - JoinCarWithRoadSystemGotoCoors searches from the coordinate endpoints and answers "go straight" when fewer
 *   than two route nodes remain after RemoveBadStartNode.
 * The jam clock and temporary-drive actions run over the selected mission. */

/** eCarMission, the ones a script's drive asks for. */
export type ScriptCarMissionKind='gotoCoords'|'gotoCoordsStraight'|'gotoCoordsAccurate'|'gotoCoordsStraightAccurate'|'gotoCoordsRacing'|'parkPerpendicular'|'cruise'|'none'
 |'ramPlayerFar'|'ramPlayerClose'|'blockPlayerFar'|'blockPlayerClose'|'blockPlayerStop'
 |'ramCarFar'|'ramCarClose'|'blockCarFar'|'blockCarClose'|'blockCarStop'
 |'killPedFar'|'killPedClose'
 |'emergencyStop'|'stopForever'|'escort'|'escortFar'|'driveByFar'|'driveByClose'|'followCarFar'|'followCarClose'|'recordedPath';
/** eCarMission's numbers for TASK_CAR_MISSION, and the kind each starts as. */
export const CAR_MISSION:Readonly<Record<number,ScriptCarMissionKind>>={0:'none',1:'cruise',2:'ramPlayerFar',3:'ramPlayerClose',4:'blockPlayerFar',
 5:'blockPlayerClose',6:'blockPlayerStop',10:'emergencyStop',11:'stopForever',15:'ramCarFar',16:'ramCarClose',17:'blockCarFar',18:'blockCarClose',
 19:'blockCarStop',29:'escort',30:'escort',31:'escort',32:'escort',52:'followCarFar',53:'followCarClose',60:'driveByClose',61:'driveByFar',65:'escortFar',66:'escortFar',67:'escortFar',68:'escortFar'};
/** MISSION_ESCORT_LEFT, _RIGHT, _REAR and _FRONT (29-32) and their FARAWAY forms (65-68; 57-60 are the plane and heli
 * crash-and-burn missions, the police plane's attack and DO_DRIVEBY_CLOSE). */
export type EscortSide='left'|'right'|'rear'|'front';
export const escortSide=(mission:number):EscortSide|undefined=>(['left','right','rear','front'] as const)[mission>=65?mission-65:mission-29];
/** The kinds that follow the road toward a goal (SteerAICarWithPhysicsFollowPath), a moving one for the FARAWAY missions. */
const ROAD_KINDS:ReadonlySet<ScriptCarMissionKind>=new Set(['gotoCoords','gotoCoordsAccurate','gotoCoordsRacing','ramPlayerFar','blockPlayerFar','ramCarFar','blockCarFar','escortFar','driveByFar','followCarFar','killPedFar']);
const RACING_PATH_NODES=8;
const RACING_LOOKAHEAD_LINKS=5;
function racingLink(link:TrafficLink,navigation=link.navigation):RacingLink{
 const {sameLanes,oppositeLanes,width}=navigation;
 return {...travel(link,navigation),sameLanes,oppositeLanes,width};
}
type RacingRoadWindow=readonly [RacingLink,RacingLink,...RacingLink[]];
const racingRoadWindows=new WeakMap<readonly TrafficLink[],{current:TrafficLink;next:TrafficLink;navigation:NavigationNode;count:number;links:RacingRoadWindow}>();
function racingRoadWindow(current:TrafficLink,next:TrafficLink,route:readonly TrafficLink[],navigation:NavigationNode):RacingRoadWindow{
 const cached=racingRoadWindows.get(route);
 // A route refill supplies a new array. Advancing within one consumes its first entry.
 if(cached?.current===current&&cached.next===next&&cached.navigation===navigation&&cached.count===route.length)return cached.links;
 const links:[RacingLink,RacingLink,...RacingLink[]]=[racingLink(current,navigation),racingLink(next)];
 for(let i=1;i<Math.min(route.length,RACING_LOOKAHEAD_LINKS);i++)links.push(racingLink(route[i]));
 racingRoadWindows.set(route,{current,next,navigation,count:route.length,links});
 return links;
}
const PURSUIT_CLOSE_MISSION:Partial<Record<ScriptCarMissionKind,ScriptCarMissionKind>>={
 ramPlayerFar:'ramPlayerClose',blockPlayerFar:'blockPlayerClose',ramCarFar:'ramCarClose',blockCarFar:'blockCarClose',escortFar:'escort',
};
// The supported missions in the iOS UpdateCarAI exclusion masks at 0x10018a548 and 0x10018a6ec.
const JAM_EXEMPT_MISSIONS:ReadonlySet<ScriptCarMissionKind>=new Set(['none','blockPlayerStop','stopForever','escort','followCarClose']);
/** MISSION_FOLLOWCAR_CLOSE (iOS 0x1001997d0): headed for the car it follows as any close mission is, and inside the
 * follow distance + 10 its own pedals from the gap and the two speeds (60 x the move speed in 2-D): the gap past the
 * follow distance doubled (five times when short of it), plus the leader's speed less its own; under 0 no gas and a
 * brake of a tenth of it, at most 1, else a twentieth of it as gas, at most 1, and no brake. `distance` is 3-D. */
export function followCarClosePedals(base:Pedals,distance:number,followDistance:number,leaderSpeed:number,ownSpeed:number):Pedals{
 if(distance>=followDistance+10)return base;
 const gap=distance-followDistance,s=gap*(gap<0?5:2)+leaderSpeed*60-ownSpeed*60;
 return s<0?{...base,accel:0,brake:Math.min(-s/10,1)}:{...base,accel:Math.min(s/20,1),brake:0};
}
/** VC's SteerAICarWithPhysicsTryingToBlockTarget: the target's speed counted up to 0.13 a frame, and the handbrake stop
 * inside 5 units, back to blocking past 10. */
export const MAX_SPEED_TO_ACCOUNT_IN_INTERCEPTING=.13,DISTANCE_TO_SWITCH_FROM_BLOCK_TO_STOP=5,DISTANCE_TO_SWITCH_FROM_STOP_TO_BLOCK=10;
/** Where a blocking car heads: the target's position plus its speed (capped) times GAME_SPEED_TO_CARAI_SPEED, native 2-D. */
export function blockTargetPoint(target:{x:number;y:number},speed:{x:number;y:number}){
 const length=Math.hypot(speed.x,speed.y),k=length>MAX_SPEED_TO_ACCOUNT_IN_INTERCEPTING?MAX_SPEED_TO_ACCOUNT_IN_INTERCEPTING/length:1;
 return {x:target.x+speed.x*k*60,y:target.y+speed.y*k*60};
}
/** Escort offsets in the lead car's basis, projected onto the ground and advanced by one frame (iOS 0x100199430). */
export function escortStation(side:EscortSide,target:{position:{x:number;y:number};right:{x:number;y:number};forward:{x:number;y:number};
 moveSpeed:{x:number;y:number};halfWidth:number;halfLength:number},own:{halfWidth:number;halfLength:number}){
 const lateral=side==='left'||side==='right';
 const direction=lateral?target.right:target.forward;
 const f=Math.fround;
 const gap=lateral?f(f(f(target.halfWidth)+f(own.halfWidth))+2):f(f(f(target.halfLength)+f(own.halfLength))+7);
 const offset=(side==='left'||side==='rear')?-gap:gap;
 // Multiply by the matrix, add the world origin, then advance with the
 // target's speed. Each addition rounds separately on the mobile build.
 return {
  x:f(f(f(target.position.x)+f(f(direction.x)*offset))+f(target.moveSpeed.x)),
  y:f(f(f(target.position.y)+f(f(direction.y)*offset))+f(target.moveSpeed.y)),
 };
}
interface PursuitVehicle extends ScriptVehicleBody {
 readonly modelId?:number;readonly gasPedal?:number;
 readonly pedalPressures?:{accelerate:number;reverse:number};readonly brake?:boolean;
 readonly nativeBody?:Pick<ScriptDrivable['nativeBody'],'boundsMax'>;
 readonly assets?:{collision?:{bounds:{max:readonly number[]}}};
}
export interface ScriptVehicleTarget extends PursuitVehicle {readonly disposed:boolean}
/** The player's position and facing, or the vehicle he is in, with speed in renderer units per second. */
export interface ScriptCarPlayer{position:{x:number;y:number;z:number};heading?:number;vehicle?:PursuitVehicle;velocity:{x:number;y:number;z:number}}

type RoadView=TrafficDangerView&{bicycle?:boolean};
type RiderState=FollowPathCar&{position:RoadView['position']};
/** Project the two bicycles into the following rider's lane. Road scans use
 * native axes and move speed per 1/50 s, the prediction uses metres per second. */
function catchingBicycle(own:{x:number;y:number},state:RiderState,leader:Pick<RoadView,'position'|'moveSpeed'|'front'|'halfWidth'>){
 const {position:p,forward:f,moveSpeed:v}=state,at=leader.position;
 const dx=at.x-p.x,dy=at.y-p.y,along=dx*f.x+dy*f.y;
 if(along<=0||along>20||Math.abs(at.z-p.z)>1.5)return false;
 const velocity=leader.moveSpeed,leadSpeed=(velocity.x*f.x+velocity.y*f.y)*50;
 const closing=(v.x*f.x+v.y*f.y)*50-leadSpeed;
 // Leave parked bikes, oncoming traffic and riders pulling away to ordinary steering.
 if(leadSpeed<1||closing<=0)return false;
 const gap=along-own.y-leader.front-.65;
 if(gap>closing*.65)return false;
 const across=dy*f.x-dx*f.y;
 const lateral=((velocity.y-v.y)*f.x-(velocity.x-v.x)*f.y)*50;
 return Math.abs(across+lateral*Math.max(0,gap/closing))<own.x+leader.halfWidth+.55;
}
/** SteerAICarWithPhysics_OnlyMission's MISSION_NONE (VC): no swerve or gas, half brake, the handbrake on. */
/** The last-resort unstick: seconds without headway, and how near the player it never happens. */
export const UNSTICK_SECONDS=8,UNSTICK_NEAR=15;
const UNSTICK_MAX_ROAD_DISTANCE=50;
export const HOLD:Pedals={swerve:0,accel:0,brake:.5,handbrake:true};
const COAST:Pedals={swerve:0,accel:0,brake:0,handbrake:false};
const WAIT_FOR_ROAD:Pedals={...COAST,brake:Math.fround(.2)};
function nativeAutopilot(pedals:Pedals,bmxPedalBurst?:Pedals['bmxPedalBurst']){
 const native:NonNullable<NonNullable<WorldCar['autopilot']>['native']>={steerAngle:pedals.swerve,gas:pedals.accel,brake:pedals.brake,handbrake:pedals.handbrake};
 if(bmxPedalBurst!==undefined)native.bmxPedalBurst=bmxPedalBurst;
 return {steering:0,throttle:0,brake:0,handbrake:false,native};
}
/** eCarDrivingStyle. */
export const DRIVINGSTYLE={stopForCars:0,slowDownForCars:1,avoidCars:2,ploughThrough:3,stopForCarsIgnoreLights:4,avoidCarsObeyLights:5,avoidCarsStopForPedsObeyLights:6} as const;
/** CCarCtrl::CreateCarForScript's cruise speed. */
export const CREATED_CRUISE_SPEED=13;

interface Mission{
 bicycleEscort?:BicycleEscort;
 kind:ScriptCarMissionKind;
 /** m_vecDestinationCoors, renderer space. */
 goal:{x:number;y:number;z:number};
 cruise:number;style:number;straightLineDistance:number;
 /** The occupant's temporary event response, superseded by any new vehicle mission. */
 occupantResponse?:{active:()=>boolean;previous?:Mission;pedTarget?:()=>Mission['goal']|undefined;policeSpeed?:()=>number};
 /** CAutoPilot's road speed code and smoothed multiplier, retained when a new mission takes over. */
 speedCode?:number;speedMult?:number;
 link?:TrafficLink;previousLink?:TrafficLink;lane:number;nextLane:number;route:TrafficLink[];cruiseNext?:TrafficLink;joinedAt:number;
 waitingForApproach?:boolean;
 parking?:{link:TrafficLink;phase:'approach'|'final'|'stopping'};
 parked?:true;
 roadControl?:{signalMs:number;light:boolean;bridge:boolean;trafficSpeed:number};
 /** The active recording slot supplies live path steering until it stops. */
 recordedPath?:RecordedPathSteering;
 /** CAutoPilot's lane-change countdown (field_50), which PickNextNodeRandomly runs down. */
 laneCountdown?:number;
 jam?:CarAIJamState;
 /** Seconds without headway, for the last-resort unstick. */
 jammed?:number;
 /** m_nTempAction and its deadline in simulation seconds (m_nTempActionTime). */
 temp?:{action:number;until:number;recoveryMode?:number};
 /** m_TargetEntity. Null is a missing named vehicle, undefined is for a mission aimed at the player. */
 target?:ScriptVehicleTarget|null;
 escort?:EscortSide;
 /** When the moving goal's route was last worked out, and for where. */
 routeAt?:number;routeGoal?:{x:number;y:number;z:number};
 /** m_nCarFollowDist (+0x50e), SET_CAR_FOLLOW_CAR's distance in its byte. */
 followDistance?:number;
}
// Only count time when physics can move the vehicle. Preserve explicit task actions.
function resetRoadRecovery(m:Mission){
 m.jam=undefined;m.jammed=0;
 if(m.temp?.recoveryMode!==undefined)m.temp=undefined;
}
function deferRoadApproach(m:Mission){
 m.waitingForApproach=true;resetRoadRecovery(m);
 return COAST;
}
export interface CoordinateDriveTaskOptions{throughPoint?:boolean;mode:number;cruise:number;style:number;driverSeated?:()=>boolean;targetBlocked?:(goal:Mission['goal'])=>boolean}
export interface ScriptCarTaskHandle{running():boolean;cancel():void}
type CoordinateDriveTask=Omit<CoordinateDriveTaskOptions,'cruise'>&{
 goal:Mission['goal'];cruiseByte:number;original:Pick<Mission,'kind'|'cruise'|'style'>;
};
/** eAutoPilotTempAction, the ones the scripts use. */
export const TEMPACT={wait:1,reverse:3,handbrakeTurnLeft:4,handbrakeTurnRight:5,handbrakeStraight:6,turnLeft:7,turnRight:8,goForward:9,
 swirveLeft:10,swirveRight:11,reverseLeft:13,reverseRight:14,headOn:19,swirveLeftStop:20,swirveRightStop:21,reverseStraight:22,brake:24} as const;
/** CCarCtrl::SteerAICarWithPhysics for a temporary action. */
export function scriptTempActionPedals(action:number,remainingMs:number,o:{follow?:Pedals;forwardSpeed:number;angle?:number;dt?:number}):Pedals|undefined{
 const rolling=o.forwardSpeed>.04,back=(swerve:number):Pedals=>({swerve,accel:rolling?0:-.5,brake:rolling?.5:0,handbrake:false});
 switch(action){
  case TEMPACT.headOn:return tempActionPedals('headOn',remainingMs,o);
  case TEMPACT.wait:return tempActionPedals('wait',remainingMs);
  case TEMPACT.reverse:return tempActionPedals('reverse',remainingMs,o);
  case TEMPACT.handbrakeTurnLeft:return {swerve:1,accel:0,brake:0,handbrake:true};
  case TEMPACT.handbrakeTurnRight:return {swerve:-1,accel:0,brake:0,handbrake:true};
  case TEMPACT.handbrakeStraight:return tempActionPedals('handbrakeStraight',remainingMs);
  case TEMPACT.turnLeft:return turnPedals('left');
  case TEMPACT.turnRight:return turnPedals('right');
  case TEMPACT.goForward:return {swerve:0,accel:.5,brake:0,handbrake:false};
  case TEMPACT.swirveLeft:case TEMPACT.swirveLeftStop:return swirvePedals(false,remainingMs);
  case TEMPACT.swirveRight:case TEMPACT.swirveRightStop:return swirvePedals(true,remainingMs);
  case TEMPACT.reverseLeft:return tempActionPedals('reverseLeft',remainingMs,o);
  case TEMPACT.reverseRight:return tempActionPedals('reverseRight',remainingMs,o);
  case TEMPACT.reverseStraight:return back(0);
  case TEMPACT.brake:return {swerve:0,accel:0,brake:1,handbrake:false};
  default:return undefined;
 }
}
type PathFocus={x:number;z:number};
export type ScriptCarPaths={areas:ReadonlyMap<number,PathArea>;hasArea?(x:number,z:number):boolean;
 loadAround(x:number,z:number,missionVehicles?:readonly PathFocus[]):Promise<void>};
type Paths=ScriptCarPaths;

const toNative=(v:{x:number;y:number;z:number})=>({x:v.x,y:-v.z,z:v.y});
const moveSpeedMagnitude=(car:ScriptVehicleBody)=>{const v=car.car.body.linvel();return Math.hypot(v.x,v.y,v.z)/50;};

export class ScriptCarMissions{
 /** A seated rider coasts past a finished task before HOLD can stop the bike.
  * Budget 10 m/s² on the final straight, below the measured dry braking
  * rate. Only brake for speed toward the destination, leaving turns alone. */
 private brakeForDestination(car:ScriptDrivable,m:Mission,p:Mission['goal'],v:{x:number;z:number}){
  if(m.kind!=='gotoCoordsStraight'&&m.kind!=='gotoCoordsStraightAccurate')return false;
  const task=this.coordinateTasks.get(car);
  if(!task||task.throughPoint)return false;
  const dx=task.goal.x-p.x,dz=task.goal.z-p.z,distance=Math.hypot(dx,dz);
  const closing=(v.x*dx+v.z*dz)/(distance||1);
  return closing>Math.sqrt(2*10*distance);
 }

 private missions=new Map<ScriptDrivable,Mission>();
 private coordinateTasks=new WeakMap<ScriptDrivable,CoordinateDriveTask>();
 private playerHandoffs=new WeakSet<ScriptDrivable>();
 private seconds=0;private gameTimeMs=0;private frame=0;private lastLoad=-Infinity;
 /** The player, for the missions against him; with none, those missions hold the car still. */
 player?:()=>ScriptCarPlayer;
 weatherRegion?:()=>number;
 /** The loaded collision under a renderer (x, z), looking down from height `from`, or undefined where none is
  * streamed in. */
 ground?:(x:number,z:number,from:number)=>number|undefined;
 /** Shared road scan, including the rider and all other live bicycles. */
 traffic?:()=>Iterable<RoadView>;
 readonly roadStandoff=new RoadTrafficStandoff();
 private trafficSample?:{views:RoadView[];byVehicle:Map<object,RoadView>};
 roadHazards?:()=>RoadTrafficHazards;
 weaveTraffic?:()=>WeaveTraffic;
 onParked?:(car:ScriptDrivable)=>void;
 constructor(private paths:()=>Paths|undefined,private random:()=>number=Math.random){}
 /** TASK_CAR_MISSION: CTaskComplexCarDriveMission sets the autopilot's mission, target, cruise speed and style.
  * Missions the browser does not drive give nothing back. */
 carMission(car:ScriptDrivable,o:{mission:number;target?:ScriptDrivable;cruise:number;style:number;
  /** m_TargetEntity is the player (CGangWars::CreateAttackWave's drive-by car); a drive-by with neither clears. */
  targetPlayer?:boolean}){
  const kind=CAR_MISSION[o.mission];if(kind===undefined)return false;
  if(kind.startsWith('driveBy')&&!o.target&&!o.targetPlayer)return false;
  if(kind==='cruise'){this.wander(car,o);return true;}
  const needsCar=kind.startsWith('ramCar')||kind.startsWith('blockCar')||kind.startsWith('escort')||kind.startsWith('followCar');
  if(needsCar&&!o.target)return false;
  const existing=this.missions.get(car),m:Mission={...this.idle(car,existing?.straightLineDistance),kind,cruise:o.cruise,style:o.style,target:needsCar||kind.startsWith('driveBy')?o.target:undefined,
   escort:kind.startsWith('escort')?escortSide(o.mission):undefined};
  this.startDrivingMission(car,m);
  if(ROAD_KINDS.has(kind)){const goal=this.targetPosition(m);if(goal)this.routeToTarget(car,m,goal);}
  return true;
 }
 /** SET_CAR_FOLLOW_CAR (iOS 0x1001fbf90): CCarAI::TellCarToFollowOtherCar (0x10018c710) makes the leader the target,
  * joins the road system, sets MISSION_FOLLOWCAR_FARAWAY, the engine (the host's), a cruise speed of at least 6 and the
  * follow distance truncated into its byte. */
 followCar(car:ScriptDrivable,leader:ScriptVehicleTarget|undefined,distance:number){
  const m=this.missions.get(car)??this.idle(car);
  m.occupantResponse=undefined;
  m.kind='followCarFar';m.target=leader??null;m.cruise=Math.max(m.cruise,6);m.followDistance=Math.trunc(distance)&255;
  this.activate(car,m);
  m.joinedAt=this.seconds;
  const goal=this.targetPosition(m);
  if(goal)this.routeToTarget(car,m,goal);
  else this.route(car,m);
 }
 /** CVehicleRecording assigns MISSION_FOLLOW_RECORDED_PATH to the car's autopilot. */
 followRecordedPath(car:ScriptDrivable,drive:RecordedPathSteering){
  const m=this.missions.get(car)??this.idle(car);
  m.occupantResponse=undefined;
  m.kind='recordedPath';m.recordedPath=drive;
  this.activate(car,m);
 }
 /** The four SET_CAR_ESCORT_CAR commands write the target and mission, leaving the other autopilot fields alone. */
 escortCar(car:ScriptDrivable,leader:ScriptDrivable|undefined,side:EscortSide){
  const m=this.missions.get(car)??this.idle(car);
  m.occupantResponse=undefined;
  if(m.target!==leader||m.escort!==side){m.bicycleEscort=undefined;}
  m.kind='escort';m.target=leader??null;m.escort=side;
  this.activate(car,m);
 }
 /** SET_CAR_CRUISE_SPEED and SET_CAR_DRIVING_STYLE write CAutoPilot's own fields, which its steering reads each frame:
  * a mission already under way takes the new value. */
 setAutopilotField(car:ScriptDrivable,field:'cruise'|'style',value:number){const m=this.missions.get(car);if(m)m[field]=value;}
 autopilotSettings(car:ScriptDrivable){
  const m=this.missions.get(car);
  return m?{cruiseSpeed:m.cruise,drivingStyle:m.style}:car.autopilotFields;
 }
 /** Where the mission's target is: the target car, or the player (FindPlayerCoors). */
 private targetPosition(m:Mission,player?:ScriptCarPlayer){
  if(m.target===null)return;
  if(m.target)return m.target.disposed?undefined:{...m.target.car.body.translation()};
  player??=this.player?.();return player?{...(player.vehicle?player.vehicle.car.body.translation():player.position)}:undefined;
 }
 /** Whether the car's autopilot has a mission, independent of the driver task. */
 driving(car:ScriptDrivable){const m=this.missions.get(car);return !!m&&m.kind!=='none';}
 hasActiveParking(){
  for(const [car,m] of this.missions)if(m.kind==='parkPerpendicular'&&!car.disposed)return true;
  return false;
 }
 carTaskRunning(car:ScriptDrivable){return this.coordinateTasks.has(car)||this.driving(car)||this.inTempAction(car);}
 /** Whether a temporary action still runs on the car (TASK_CAR_TEMP_ACTION's CTaskSimpleCarDrive). */
 inTempAction(car:ScriptDrivable){return !!this.missions.get(car)?.temp;}
 /** TASK_CAR_TEMP_ACTION: CAutoPilot::SetTempAction for the task's time, over whatever mission the car has. */
 tempAction(car:ScriptDrivable,action:number,seconds:number):ScriptCarTaskHandle{
  const m=this.missions.get(car)??this.idle(car);
  m.temp={action,until:this.seconds+seconds};
  this.activate(car,m);
  return {running:()=>this.inTempAction(car),cancel:()=>{const live=this.missions.get(car);if(live)live.temp=undefined;}};
 }
 /** TASK_CAR_DRIVE_WANDER's MISSION_CRUISE: along the roads, picking where to go at each junction. */
 wander(car:ScriptDrivable,o:{cruise:number;style:number}){
  const existing=this.missions.get(car),m:Mission={...this.idle(car,existing?.straightLineDistance),kind:'cruise',cruise:o.cruise,style:o.style};
  this.startDrivingMission(car,m);
  const paths=this.paths();
  if(paths)m.link=joinCarWithRoadSystem(paths.areas,toNative(car.car.body.translation()),this.forward(car));
  return m;
 }
 /** The seated first subtask of CTaskComplexFleeAnyMeans. */
 fleeByCar(car:ScriptDrivable,responseActive:()=>boolean){
  return this.occupantDrive(car,responseActive);
 }
 /** The unarmed driver's fallback when a KillPedOnFoot decision is unsuitable. */
 fleeSceneByCar(car:ScriptDrivable,responseActive:()=>boolean){
  return this.occupantDrive(car,responseActive,undefined,undefined,DRIVINGSTYLE.avoidCars);
 }
 /** CTaskComplexCarDriveMissionKillPed uses the actual ped, not the vehicle they may be riding. */
 pursuePedByCar(car:ScriptDrivable,responseActive:()=>boolean,pedTarget:()=>Mission['goal']|undefined,policeSpeed:()=>number){
  return this.occupantDrive(car,responseActive,pedTarget,policeSpeed);
 }
 private occupantDrive(car:ScriptDrivable,active:()=>boolean,pedTarget?:()=>Mission['goal']|undefined,policeSpeed?:()=>number,style:number=DRIVINGSTYLE.ploughThrough){
  if(this.carTaskRunning(car))return false;
  const goal=pedTarget?.();
  if(pedTarget&&!goal)return false;
  const previous=this.missions.get(car);
  const m:Mission={...this.idle(car,previous?.straightLineDistance),
   kind:goal?'killPedFar':'cruise',cruise:40,style,occupantResponse:{active,previous,pedTarget,policeSpeed}};
  this.activate(car,m);
  if(goal)this.routeToTarget(car,m,goal);
  else {
   const paths=this.paths();
   if(paths)m.link=joinCarWithRoadSystem(paths.areas,toNative(car.car.body.translation()),this.forward(car));
  }
  car.engineRunning=!car.engineBroken;
  return true;
 }
 mission(car:ScriptDrivable){return this.missions.get(car)?.kind;}
 /** PossiblyRemoveVehicle keeps a convoy vehicle while its autopilot has a live target. */
 keepsConvoyVehicle(car:ScriptDrivable){
  const target=car.partOfConvoy?this.missions.get(car)?.target:undefined;
  return !!target&&!target.disposed;
 }
 weaveEscortTarget(car:ScriptDrivable){const m=this.missions.get(car);return m?.kind==='escort'?m.target??undefined:undefined;}
 /** One-shot assignment to the car's autopilot, not the driver's CTaskComplexDriveToPoint. */
 /** `racing`: MISSION_GOTOCOORDINATES_RACING, which UpdateCarAI never turns straight however near the point. CCarAI::
  * GetCarToGoToCoorsRacing (TASK_CAR_DRIVE_TO_COORD's mode 3) sets it 'always'; CAR_GOTO_COORDINATES_RACING (iOS
  * 0x1001f23f0) goes STRAIGHTLINE when JoinCarWithRoadSystemGotoCoors finds no road route ('orStraight'). */
 gotoCoords(car:ScriptDrivable,goal:{x:number;y:number;z:number},o:{accurate?:boolean;straight?:boolean;racing?:'always'|'orStraight';cruise:number;style:number;straightLineDistance?:number}){
  const existing=this.missions.get(car),road=!o.straight||o.racing?this.coordinateRoad(car,goal,undefined,!!o.racing):undefined;
  const kind:ScriptCarMissionKind=o.racing?(o.racing==='orStraight'&&!road?.found?'gotoCoordsStraight':'gotoCoordsRacing')
   :road?.found?(o.accurate?'gotoCoordsAccurate':'gotoCoords'):(o.accurate?'gotoCoordsStraightAccurate':'gotoCoordsStraight');
  const route=road?.route??existing?.route??[];
  const m:Mission={kind,goal:{...goal},cruise:o.cruise,style:o.style,straightLineDistance:o.straightLineDistance??existing?.straightLineDistance??20,
   lane:0,nextLane:0,route,link:road?road.link:existing?.link,joinedAt:-Infinity,
   target:existing?.target,escort:existing?.escort,followDistance:existing?.followDistance};
  this.activate(car,m);
  if(m.jam)m.jam.timeToStartMission=this.gameTimeMs;
  return m;
 }
 /** GetCarToGoToCoors keeps the active route for destinations within five units on both horizontal axes. */
 private keepsCoordinateRoute(m:Mission,goal:Mission['goal']){
  return (m.kind==='gotoCoords'||m.kind==='gotoCoordsStraight')&&Math.abs(goal.x-m.goal.x)<=5&&Math.abs(goal.z-m.goal.z)<=5;
 }
 retargetOrdinaryDrive(car:ScriptDrivable,goal:Mission['goal'],o:{cruise:number;style:number}){
  const m=this.missions.get(car);
  if(m&&this.keepsCoordinateRoute(m,goal))return m;
  return this.gotoCoords(car,goal,{...o,cruise:m?.cruise||o.cruise});
 }
 startCoordinateTask(car:ScriptDrivable,goal:Mission['goal'],o:CoordinateDriveTaskOptions):ScriptCarTaskHandle{
  this.finishCoordinateTask(car);
  const m=this.missions.get(car)??this.idle(car),cruiseByte=o.cruise&255;
  // Parking switched the engine off. A new driving task can move the parked car again.
  if(m.parked&&car.engineRunning===false&&!car.engineBroken&&!car.wrecked)car.engineRunning=true;
  const task:CoordinateDriveTask={throughPoint:o.throughPoint,mode:o.mode,style:o.style,driverSeated:o.driverSeated,targetBlocked:o.targetBlocked,goal:{...goal},cruiseByte,
   original:{kind:m.kind,cruise:m.cruise,style:m.style}};
  if(o.cruise>0)m.cruise=cruiseByte;
  m.style=o.style;
  this.activate(car,m);
  this.coordinateTasks.set(car,task);
  const running=()=>this.coordinateTasks.get(car)===task;
  return {running,cancel:()=>{if(running())this.finishCoordinateTask(car);}};
 }
 /** CTaskComplexCarDrive restores the three saved fields, not the current destination or route. */
 private finishCoordinateTask(car:ScriptDrivable){
  const task=this.coordinateTasks.get(car);if(!task)return false;
  this.coordinateTasks.delete(car);
  const m=this.missions.get(car);
  if(m&&!car.disposed){this.clearParking(car,m);Object.assign(m,task.original);}
  return true;
 }
 /** CTaskComplexDriveToPoint::Drive, and the per-mode CCarAI helpers it calls with setCruiseSpeed=false. */
 private updateCoordinateTask(car:ScriptDrivable,m:Mission,p:Mission['goal']){
  const task=this.coordinateTasks.get(car);if(!task)return m;
  if(task.driverSeated?.()===false){this.finishCoordinateTask(car);return m;}
  const {goal,mode,style}=task;
  // GetCarToGoToCoors (iOS 0x10018bad8) accepts parking as an active mission.
  // Once the bay is reached, the queued leave task takes over after braking.
  if(m.parking?.phase==='stopping'||mode===0&&m.kind==='parkPerpendicular')return m;
  // Both SCM drive-to-point forms use radius -1. Their arrival gate uses 3D distance, not UpdateCarAI's XY stop.
  if(m.kind==='none'&&Math.hypot(goal.x-p.x,goal.y-p.y,goal.z-p.z)<3){this.finishCoordinateTask(car);return m;}
  // The recurring Drive refills a zero byte even when the supplied speed was nonpositive at setup.
  m.cruise=(m.cruise&255)||task.cruiseByte;
  if(task.targetBlocked?.(goal)){this.finishCoordinateTask(car);return m;}
  const accurate=m.kind==='gotoCoordsAccurate'||m.kind==='gotoCoordsStraightAccurate';
  const straight=m.kind==='gotoCoordsStraight';
  const far=(threshold:number)=>Math.abs(goal.x-m.goal.x)>threshold||Math.abs(goal.z-m.goal.z)>threshold;
  if(mode===0&&this.keepsCoordinateRoute(m,goal))return m;
  if(mode===1&&accurate||mode===2&&straight||mode===3&&(straight||m.kind==='gotoCoordsRacing')){
   if(far(2))m.goal={...goal};
   return m;
  }
  if(mode!==0&&mode!==1&&mode!==2&&mode!==3)return m;
  return this.gotoCoords(car,goal,{cruise:m.cruise,style,accurate:mode===1,straight:mode===2,racing:mode===3?'always':undefined});
 }
 /** SET_CAR_STRAIGHT_LINE_DISTANCE: m_nStraightLineDistance (a byte). */
 setStraightLineDistance(car:ScriptDrivable,distance:number){const m=this.missions.get(car);if(m)m.straightLineDistance=distance&255;else this.missions.set(car,this.idle(car,distance&255));}
 /** Only the autopilot mission clears here. A seated coordinate task can dispatch it again. */
 clear(car:ScriptDrivable){const m=this.missions.get(car);if(m){this.clearParking(car,m);m.kind='none';m.occupantResponse=undefined;}}
 cancelCarTask(car:ScriptDrivable){if(!this.finishCoordinateTask(car))this.clear(car);}
 /** The restored autopilot can keep its fields without driving while CJ has the controls. */
 releasePlayerCar(car:ScriptDrivable){
  car.scriptDriven=false;
  car.autopilot=undefined;
  if(car.honkAtPed!==undefined)car.honkAtPed=false;
  if(car.stoppedForLight!==undefined)car.stoppedForLight=false;
  if(car.disposed){this.forget(car);return;}
  const m=this.missions.get(car);if(m){this.clearParking(car,m);m.roadControl=undefined;}
  this.playerHandoffs.add(car);
 }
 forget(car:ScriptDrivable){const m=this.missions.get(car);if(m)this.clearParking(car,m);this.coordinateTasks.delete(car);this.playerHandoffs.delete(car);this.missions.delete(car);if(car.needsGhostRoad)car.scriptGhostRoad=undefined;}
 /** CTaskComplexCarDriveMission and CTaskComplexCarDriveWander both set the
  * cruise byte, restart the engine and reset the short wait on assignment.
  * Keep the separate time since switching to physics for the 30 s check. */
 private startDrivingMission(car:ScriptDrivable,m:Mission){
  m.cruise=Math.trunc(m.cruise)&255;
  this.activate(car,m);
  if(m.jam)m.jam.timeToStartMission=this.gameTimeMs;
  if(car.engineRunning!==undefined)car.engineRunning=!car.engineBroken&&!car.wrecked;
 }
 private activate(car:ScriptDrivable,m:Mission){
  const previous=this.missions.get(car);
  m.parked=undefined;
  if(previous&&(previous!==m||m.kind!=='parkPerpendicular'&&m.kind!=='stopForever'))this.clearParking(car,previous);
  if(previous&&previous!==m){m.speedCode=previous.speedCode;m.speedMult=previous.speedMult;m.jam=previous.jam;}
  this.playerHandoffs.delete(car);this.missions.set(car,m);
 }
 private clearParking(car:ScriptDrivable,m:Mission){
  m.parked=undefined;
  if(!m.parking)return;
  m.parking=undefined;
  if(car.parkingManeuver!==undefined)car.parkingManeuver=false;
  if(car.parkingBrake!==undefined)car.parkingBrake=false;
 }
 private beginParking(car:ScriptDrivable,m:Mission,link:TrafficLink,now:number){
  m.kind='parkPerpendicular';m.parking={link,phase:'approach'};
  m.temp=undefined;m.jammed=0;
  const jam=m.jam??=newCarAIJamState(now);
  jam.timeToStartMission=(now+2000)>>>0;jam.timeSwitchedToRealPhysics=now;
  if(car.parkingManeuver!==undefined)car.parkingManeuver=true;
 }
 private finishParking(car:ScriptDrivable,m:Mission){
  const body=car.car.body,v=body.linvel(),w=body.angvel();
  if(!canPedStepOutCar(1,toNative({x:v.x/50,y:v.y/50,z:v.z/50}),toNative({x:w.x/50,y:w.y/50,z:w.z/50})))return;
  this.finishCoordinateTask(car);
  this.clearParking(car,m);
  try{this.onParked?.(car);}finally{
   m.kind='stopForever';m.parked=true;car.autopilot=undefined;
  }
 }
 private idle(car:ScriptDrivable,straightLineDistance=20):Mission{
  const cruise=(car.autopilotFields?.cruiseSpeed??(car.missionCar?CREATED_CRUISE_SPEED:10))&255;
  return {kind:'none',goal:{x:0,y:0,z:0},cruise,style:car.autopilotFields?.drivingStyle??0,straightLineDistance,lane:0,nextLane:0,route:[],joinedAt:-Infinity};
 }
 private coordinateRoad(car:ScriptDrivable,goal:Mission['goal'],fallback?:TrafficLink,racing=false):{found:boolean;link?:TrafficLink;route:TrafficLink[]}{
  const paths=this.paths();if(!paths)return {found:false,link:fallback,route:[]};
  const at=car.car.body.translation();
  if(paths.hasArea?.(at.x,at.z)===false)return {found:false,link:fallback,route:[]};
  const position=toNative(at),entry=findCoordinateTrafficJoin(paths.areas,position,toNative(goal),racing?RACING_PATH_NODES-1:undefined);
  if(entry)return {found:true,...entry};
  const link=fallback??joinCarWithRoadSystem(paths.areas,position,this.forward(car));
  // JoinCarWithRoadSystem keeps a current and next navigation link even when the racing path buffer is empty.
  if(racing&&link)return {found:false,link:trafficApproachLink(paths.areas,link,position),route:[link]};
  return {found:false,link,route:[]};
 }
 /** JoinCarWithRoadSystemGotoCoors (iOS 0x10019838c) installs the approach from the car's current position.
  * A route rejected by RemoveBadStartNode leaves the close mission active and falls back to its local road link. */
 private rejoinPursuitRoad(car:ScriptDrivable,m:Mission,goal:Mission['goal'],kind:ScriptCarMissionKind){
  const {found,link,route}=this.coordinateRoad(car,goal);
  m.link=link;m.route=route;m.previousLink=m.cruiseNext=undefined;m.lane=m.nextLane=0;
  if(!found)return;
  m.kind=kind;m.joinedAt=m.routeAt=this.seconds;m.routeGoal={...goal};
  if(kind==='ramPlayerFar'||kind==='blockPlayerFar'){
   this.stopPursuitSiren(car);
  }
 }
 private startPursuitSiren(car:ScriptDrivable){
  if(car.siren!==undefined&&car.modelId!==undefined&&NATIVE_SIREN_MODELS.has(car.modelId))car.siren=true;
 }
 private stopPursuitSiren(car:ScriptDrivable){
  if(car.horn)car.horn.counter=0;
  if(car.siren!==undefined)car.siren=false;
 }
 private routeToTarget(car:ScriptDrivable,m:Mission,goal:Mission['goal'],keepCurrentLink=false,position?:Mission['goal']){
  m.goal=m.routeGoal=goal;m.routeAt=this.seconds;
  this.route(car,m,keepCurrentLink,position);
 }
 private route(car:ScriptDrivable,m:Mission,keepCurrentLink=false,position?:Mission['goal']){
  const paths=this.paths();if(!paths)return;
  const link=m.link;
  // PickNextNodeToChaseCar starts from the node the car is already heading for. Moving the goal does not rejoin
  // the road from the car's position, which can select the last node again and send the car back through a turn.
  if(keepCurrentLink&&link&&[link.from,link.to].every(node=>paths.areas.get(node.address.area)?.nodes[node.address.node]===node)){
   m.route=findTrafficRoute(paths.areas,link.to,m.goal)??[];
   m.cruiseNext=undefined;
   return;
  }
  m.lane=m.nextLane=0;m.cruiseNext=m.previousLink=undefined;
  if(m.kind.startsWith('gotoCoords')){
   const {link,route}=this.coordinateRoad(car,m.goal,undefined,m.kind==='gotoCoordsRacing');
   m.link=link;m.route=route;return;
  }
  m.link=joinCarWithRoadSystem(paths.areas,toNative(position??car.car.body.translation()),this.forward(car));
  m.route=m.link&&m.target!==null?findTrafficRoute(paths.areas,m.link.to,m.goal)??[]:[];
 }
 private nextRoadLink(m:Mission,areas:Paths['areas'],link:TrafficLink,position:FollowPathCar['position'],goal:FollowPathCar['position']){
  const planned=m.route[0];
  if(planned||m.kind.startsWith('gotoCoords'))return planned;
  if(m.cruiseNext?.from!==link.to)m.cruiseNext=chaseRoadContinuation(areas,link,position,goal);
  return m.cruiseNext;
 }
 /** The physics driver can leave its road at a node decision (iOS 0x10019a8d0). Ghost cars still travel by links. */
 private selectRuralPursuitRoad(m:Mission,areas:Paths['areas'],state:FollowPathCar){
  const close=PURSUIT_CLOSE_MISSION[m.kind],link=m.link;
  if(!close||!link)return false;
  const region=this.weatherRegion?.();
  if(region!==WEATHER_REGION.default&&region!==WEATHER_REGION.desert)return false;
  const navigation=link.approachReference?resolveTrafficNavigation(areas,link):link.navigation;
  if(!navigation)return false;
  const goal=toNative(m.goal),next=this.nextRoadLink(m,areas,link,state.position,goal),current=travel(link,navigation);
  const point=lanePoint(current,m.lane);
  const atNode=next?shouldPickNextNode(state,current,m.lane,travel(next),m.nextLane):
   Math.hypot(state.position.x-point.x,state.position.y-point.y)<DISTANCE_TO_NEXT_NODE_TO_SELECT_NEW;
  if(!atNode)return false;
  const route=findRuralChaseRoute(areas,link.to,state.position,goal);
  m.route=route??[];m.cruiseNext=undefined;
  if(!route)m.kind=close;
  return route!==undefined;
 }
 /** SteerAICarWithPhysics_OnlyMission's close missions, or nothing for the others. */
 private closePedals(car:ScriptDrivable,m:Mission,state:FollowPathCar&{position:{z:number}},weave?:SteeringHeading):Pedals|undefined{
  const speedOf=(c:ScriptVehicleBody)=>{const v=c.car.body.linvel();return {x:v.x/50,y:-v.z/50};};
  const targetNative=(player?:ScriptCarPlayer)=>{
   if(m.target)return {at:toNative(m.target.car.body.translation()),speed:speedOf(m.target)};
   player??=this.player?.();
   if(!player)return undefined;
   if(player.vehicle)return {at:toNative(player.vehicle.car.body.translation()),speed:speedOf(player.vehicle)};
   return {at:toNative(player.position),speed:{x:player.velocity.x/50,y:-player.velocity.z/50}};
  };
  switch(m.kind){
   case 'ramPlayerClose':{
    const player=this.player?.(),t=targetNative(player);if(!t)return {swerve:0,accel:0,brake:1,handbrake:false};
    const v=player?.vehicle,vr=v?.car.body.rotation(),vq=vr&&new Quaternion(vr.x,vr.y,vr.z,vr.w),speed=v?.car.body.linvel();
    const vf=vq&&toNative(new Vector3(0,0,-1).applyQuaternion(vq)),vright=vq&&toNative(new Vector3(1,0,0).applyQuaternion(vq));
    const halfWidth=v?.nativeBody?.boundsMax.x??v?.assets?.collision?.bounds.max[0];
    const ram=ramPlayerCloseTarget({seed:car.randomSeed,player:t.at,car:{position:state.position,forward:state.forward3,halfWidth:car.nativeBody.boundsMax.x,moveSpeed:state.moveSpeed},
     playerVehicle:vf&&vright&&speed&&halfWidth!==undefined?{forward:vf,right:vright,halfWidth,moveSpeed:{x:speed.x/50,y:-speed.z/50,z:speed.y/50}}:undefined});
    if(ram.turn&&!m.temp)m.temp={action:ram.turn==='left'?TEMPACT.turnLeft:TEMPACT.turnRight,until:this.seconds+.25};
    return steerHeadingForTarget(state,ram.target,m.cruise,weave);
   }
   case 'ramCarClose':{const t=targetNative();return t?steerHeadingForTarget(state,t.at,m.cruise,weave):undefined;}
   case 'killPedClose':return steerHeadingForTarget(state,toNative(m.goal),m.cruise,weave);
   case 'followCarClose':{
    if(!m.target)return undefined;
    const a=state.position,b=toNative(m.goal),speed=speedOf(m.target);
    return followCarClosePedals(steerHeadingForTarget(state,b,m.cruise,weave),Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z),m.followDistance??0,Math.hypot(speed.x,speed.y),Math.hypot(state.moveSpeed.x,state.moveSpeed.y));
   }
   // MISSION_DO_DRIVEBY_CLOSE (iOS 0x100199968): heading for the point 10 units off the target square to the line from
   // the car (CVector::Normalise, x 1 when there is no line), on the side the low bit of the car's seed picks.
   case 'driveByClose':{
    const t=targetNative();if(!t)return {swerve:0,accel:0,brake:1,handbrake:false};
    let sx=t.at.y-state.position.y,sy=state.position.x-t.at.x;const l=Math.hypot(sx,sy);
    if(l>0){sx/=l;sy/=l;}else{sx=1;sy=0;}
    const side=car.randomSeed&1?-10:10;
    return steerHeadingForTarget(state,{x:t.at.x+sx*side,y:t.at.y+sy*side},m.cruise,weave);
   }
   case 'blockPlayerClose':case 'blockCarClose':{
    const t=targetNative();if(!t)return {swerve:0,accel:0,brake:1,handbrake:false};
    // DRIVINGSTYLE_AVOID_CARS for the block, and the handbrake stop once it is in front.
    m.style=DRIVINGSTYLE.avoidCars;
    const aim=blockTargetPoint(t.at,t.speed);
    const pedals=steerHeadingForTarget(state,aim,m.cruise,weave);
    if((aim.x-state.position.x)**2+(aim.y-state.position.y)**2<DISTANCE_TO_SWITCH_FROM_BLOCK_TO_STOP**2)m.kind=m.kind==='blockCarClose'?'blockCarStop':'blockPlayerStop';
    return pedals;
   }
   case 'blockPlayerStop':case 'blockCarStop':{
    const t=targetNative();
    if(t&&(t.at.x-state.position.x)**2+(t.at.y-state.position.y)**2>DISTANCE_TO_SWITCH_FROM_STOP_TO_BLOCK**2)m.kind=m.kind==='blockCarStop'?'blockCarClose':'blockPlayerClose';
    return {swerve:0,accel:0,brake:1,handbrake:true};
   }
   case 'escort':{
    const target=m.target;if(!target?.nativeBody)return undefined;
    const body=target.car.body,p=m.goal,r=body.rotation(),v=body.linvel();
    const q=new Quaternion(r.x,r.y,r.z,r.w),forward=toNative(new Vector3(0,0,-1).applyQuaternion(q));
    const right=toNative(new Vector3(1,0,0).applyQuaternion(q)),moveSpeed={x:v.x/50,y:-v.z/50,z:v.y/50};
    const b=target.nativeBody.boundsMax,o=car.nativeBody.boundsMax;
    const bicycle=!m.temp&&BMX_MODELS.has(target.modelId??-1);
    if(!bicycle)m.bicycleEscort=undefined;
    const escort=bicycle?(m.bicycleEscort??=new BicycleEscort()):undefined;
    const side=m.escort??'rear';
    const rider=escort&&{bike:target,pedals:target.pedalPressures,position:p,velocity:v,moveSpeed,forward,right,bounds:b};
    if(escort&&rider){
     const avoid=escort.avoid(state,o,rider,side,this.seconds);
     // Both braking and steering away interrupt a pending reverse.
     if(avoid){escort.resetRecovery();return avoid;}
    }
    const station=escortStation(side,{position:{x:p.x,y:-p.z},right,forward,moveSpeed,halfWidth:b.x,halfLength:b.y},{halfWidth:o.x,halfLength:o.y});
    const pedals=steerInEscort(state,station,forward,moveSpeed,weave);
    if(!escort||!rider)return pedals;
    if(m.cruise<=0||this.player?.().vehicle!==target||car.frozen||car.waitingForCollision){
     escort.resetRecovery();
     return pedals;
    }
    return escort.recover(car,state,rider,side,this.seconds,pedals);
   }
  }
  return undefined;
 }
 private forward3(car:ScriptVehicleBody){const q=car.car.body.rotation();return toNative(new Vector3(0,0,-1).applyQuaternion(new Quaternion(q.x,q.y,q.z,q.w)));}
 private forward(car:ScriptDrivable){const f=this.forward3(car),l=Math.hypot(f.x,f.y)||1;return {x:f.x/l,y:f.y/l};}
 /** A car SET_CAR_COORDINATES moved: JoinCarWithRoadSystem for a cruise from where it now stands, and the road route
  * worked out again for the missions that drive to a point or at the player. */
 rejoinRoads(car:ScriptDrivable){
  const m=this.missions.get(car);if(!m)return;
  m.link=m.previousLink=undefined;m.cruiseNext=undefined;m.route=[];m.waitingForApproach=undefined;
  if(m.kind!=='cruise'&&ROAD_KINDS.has(m.kind))this.route(car,m);
 }
 /** CAutoPilot's m_startingRouteNode and m_currentAddress for a car on a mission: the ends of the link it drives. */
 routeNodes(car:ScriptDrivable){const link=this.missions.get(car)?.link;return link&&{starting:link.from,current:link.to};}
 /** The loaded car path areas the script's node questions search (CPathFind searches only the areas it has loaded),
  * kept streaming round `around` as the missions keep them. Nothing until the first load has finished. */
 pathAreas(around?:PathFocus){
  const paths=this.paths();
  this.loadPathNeighborhood(paths,around);
  return paths?.areas;
 }
 private loadPathNeighborhood(paths:ScriptCarPaths|undefined,around:PathFocus|undefined){
  if(!paths||!around||this.seconds-this.lastLoad<=2)return;
  this.lastLoad=this.seconds;
  const vehicles:PathFocus[]=[];
  for(const car of this.missions.keys())if(car.missionCar&&!car.disposed&&!car.wrecked)vehicles.push(car.car.body.translation());
  void paths.loadAround(around.x,around.z,vehicles).catch(()=>{});
 }
 /** One frame for every car a script is driving: UpdateCarAI's mission switching, then the steering. */
 step(dt:number,around?:{x:number;z:number},gameTimeMs?:number){
  this.seconds+=dt;this.frame++;
  this.trafficSample=undefined;
  const previousMs=this.gameTimeMs,signalMs=this.gameTimeMs=(gameTimeMs??Math.floor(this.seconds*1000))>>>0;
  if(!this.missions.size)return;
  const paths=this.paths();
  this.loadPathNeighborhood(paths,around);
  for(let [car,current] of this.missions){
   if(car.disposed){this.forget(car);continue;}
   const response=current.occupantResponse;
   const pedTarget=response?.pedTarget?.();
   if(response&&(!response.active()||response.pedTarget&&!pedTarget)){
    if(!response.previous){
     this.forget(car);
     car.autopilot=undefined;
     continue;
    }
    current=response.previous;
    this.missions.set(car,current);
   }
   if(car.needsGhostRoad)car.scriptGhostRoad=undefined;
   current.roadControl=undefined;
   if(current.parked&&!car.occupied&&!car.wrecked){car.autopilot=undefined;continue;}
   if(!car.wrecked&&this.playerHandoffs.has(car))continue;
   // The player's own car drives on its mission only while a script's driving task has it (scriptDriven).
   if(car.wrecked||car.occupied&&!car.scriptDriven){
    this.finishCoordinateTask(car);
    this.clearParking(car,current);
    current.kind='none';current.temp=undefined;
    continue;
   }
   const p=car.car.body.translation();
   const assigned=this.updateCoordinateTask(car,current,p);
   const m=this.switchTargetMission(car,assigned,p,pedTarget)??assigned;
   if(m.kind!=='escort'||m.temp){m.bicycleEscort=undefined;}
   if(m.kind==='cruise'||m.speedMult!==undefined&&m.speedMult!==1){
    m.speedMult=stepRoadSpeedMultiplier(m.speedMult??1,m.kind==='cruise'?m.speedCode??0:undefined,dt);
   }
   const gx=m.goal.x-p.x,gz=m.goal.z-p.z,distSq=gx*gx+gz*gz;
   switch(m.kind){
    case 'gotoCoords':if(distSq<m.straightLineDistance**2)m.kind='gotoCoordsStraight';break;
    case 'gotoCoordsAccurate':if(distSq<m.straightLineDistance**2)m.kind='gotoCoordsStraightAccurate';break;
    case 'gotoCoordsStraight':case 'gotoCoordsStraightAccurate':{
     const accurate=m.kind==='gotoCoordsStraightAccurate';
     if(distSq<(accurate?1:9)){m.kind='none';m.temp=undefined;break;}
     if(distSq>(m.straightLineDistance+5)**2&&this.frame%8===0){
      m.temp=undefined;
      // Keep the last road height when the destination route falls outside the streamed path areas.
      const {found,link,route}=this.coordinateRoad(car,m.goal,m.link);
      m.link=link;m.previousLink=m.cruiseNext=undefined;m.route=route;m.lane=m.nextLane=0;
      if(found)m.kind=accurate?'gotoCoordsAccurate':'gotoCoords';
     }
     break;
    }
   }
   const remote=m.kind!=='none'&&m.kind!=='recordedPath'&&car.needsGhostRoad?.()===true;
   // A straight drive may be within its switch distance before its spawn area finishes loading.
   if(remote&&!m.link&&(m.kind==='gotoCoordsStraight'||m.kind==='gotoCoordsStraightAccurate')&&paths&&paths.hasArea?.(p.x,p.z)!==false){
    m.link=joinCarWithRoadSystem(paths.areas,toNative(p),this.forward(car));
   }
   const ghost=remote&&!!m.link;
   car.autopilot=this.drive(car,m,p,dt,signalMs,previousMs,ghost);
   const parking=m.parking;
   if(parking&&!car.waitingForCollision&&car.needsGhostRoad?.()!==true){
    if(parking.phase==='stopping')this.finishParking(car,m);
   }else if(ghost&&m.link)car.scriptGhostRoad=ghostRoadHeight(m.link,p);
  }
 }
 /** CCarAI::UpdateCarAI for the missions against a target (CarAI.cpp, reversed), with the moving goal kept up for the
  * FARAWAY ones: their route is worked out again every 3 s, or once the target has moved 20 units. */
 private switchTargetMission(car:ScriptDrivable,m:Mission,p:Mission['goal'],pedTarget?:Mission['goal']){
  if(m.kind==='none'||m.kind==='cruise'||m.kind.startsWith('gotoCoords')||m.kind==='parkPerpendicular'||m.kind==='emergencyStop'||m.kind==='stopForever'||m.kind==='recordedPath')return;
  // A target car that is gone ends the mission (RAMCAR_CLOSE's ends in cruising instead).
  if(m.target===null||m.target?.disposed){
   if(m.kind==='ramCarClose')return this.wander(car,m);
   m.kind='none';
   return;
  }
  const escort=m.kind==='escort'||m.kind==='escortFar';
  const player=!pedTarget&&(!m.target||escort)?this.player?.():undefined;
  const response=m.occupantResponse;
  const target=pedTarget??this.targetPosition(m,player);
  if(!target){m.kind='none';return;}
  // Steering and the near/far test share this tick's Rapier read when
  // the player rides the leader. A separate player vehicle can be elsewhere.
  const reference=escort&&player&&player.vehicle!==m.target
   ?player.vehicle?.car.body.translation()??player.position:target;
  const d2=(reference.x-p.x)**2+(reference.z-p.z)**2,close=m.straightLineDistance,far=car.lawEnforcer?50:close+5;
  let rejoin=false;
  switch(m.kind){
   // UpdateCarAI (iOS 0x100189180 and 0x100189250) checks the close distance, or a head-on approach inside 40 units.
   case 'ramPlayerFar':case 'blockPlayerFar':
    if(d2<close**2||d2<40**2&&this.headOn(car,player,p,target)){
     m.kind=m.kind==='ramPlayerFar'?'ramPlayerClose':'blockPlayerClose';
     this.startPursuitSiren(car);
    }
    break;
   case 'ramPlayerClose':{
    const vehicle=player?.vehicle,action=m.temp?.action;
    if(d2>far**2)this.rejoinPursuitRoad(car,m,target,'ramPlayerFar');
    else if(vehicle&&action!==TEMPACT.turnLeft&&action!==TEMPACT.turnRight&&car.hasBodyContact(vehicle)){
     m.temp={action:TEMPACT.reverse,until:this.seconds+(moveSpeedMagnitude(vehicle)<.05?.8:.05)};
    }
    break;
   }
   // The iOS dispatch returns MISSION_BLOCKPLAYER_CLOSE to MISSION_BLOCKPLAYER_FARAWAY (0x100189d60).
   case 'blockPlayerClose':if(d2>far**2)this.rejoinPursuitRoad(car,m,target,'blockPlayerFar');break;
   case 'ramCarFar':if(d2<close**2)m.kind='ramCarClose';break;
   case 'ramCarClose':
    if(d2>far**2){m.kind='ramCarFar';rejoin=true;}
    else if(m.target&&car.hasBodyContact(m.target)&&moveSpeedMagnitude(car)<.04)m.temp={action:TEMPACT.reverse,until:this.seconds+.8};
    break;
   // BLOCKCAR mirrors the siren lifecycle of BLOCKPLAYER, but rejoins its local road link (iOS 0x10018a220).
   case 'blockCarFar':if(d2<close**2){m.kind='blockCarClose';this.startPursuitSiren(car);}break;
   case 'blockCarClose':if(d2>far**2){m.kind='blockCarFar';this.stopPursuitSiren(car);rejoin=true;}break;
   // The escort's switching measures the player, not the car it escorts; a straight-line distance of 240 or more
   // holds it close.
   case 'escort':if(close<240&&d2>far**2)this.rejoinPursuitRoad(car,m,reference,'escortFar');break;
   case 'escortFar':if(d2<close**2)m.kind='escort';break;
   // Follow and drive-by missions rejoin their local road link beyond FindSwitchDistanceFar (iOS 0x10018a2fc).
   case 'driveByFar':if(d2<close**2)m.kind='driveByClose';break;
   case 'driveByClose':if(d2>far**2){m.kind='driveByFar';rejoin=true;}break;
   case 'followCarFar':if(d2<close**2)m.kind='followCarClose';break;
   case 'followCarClose':if(d2>far**2){m.kind='followCarFar';rejoin=true;}break;
   case 'killPedFar':case 'killPedClose':
    if(car.lawEnforcer&&response?.policeSpeed)m.cruise=response.policeSpeed()&255;
    m.goal=target;
    // Both PC cases use >= FindSwitchDistanceFar, so outside the boundary they alternate on successive updates.
    if(d2>=far**2){
     rejoin=m.kind==='killPedClose';
     m.kind=rejoin?'killPedFar':'killPedClose';
    }
    break;
  }
  // Close followers also steer at the current leader. Refresh on
  // every tick, including the one that leaves the far road mission.
  if(m.kind==='escort'||m.kind==='followCarClose')m.goal=target;
  if(ROAD_KINDS.has(m.kind)){
   m.goal=target;
   if(rejoin)m.joinedAt=this.seconds;
   if(rejoin||this.seconds-(m.routeAt??-Infinity)>3||!m.routeGoal||(m.routeGoal.x-target.x)**2+(m.routeGoal.z-target.z)**2>20**2){
    this.routeToTarget(car,m,target,!rejoin,p);
   }
  }
 }
 /** AUTHORED last resort: a car or bike a script drives that has made no headway for UNSTICK_SECONDS
  * is set down on its route a few units on, facing along it. Native recovery backs and turns out
  * of most jams, but a bike wedged on a kerb or against another rider stays put, and a homie who never arrives leaves
  * the mission waiting for good (INTRO1's ride to Grove Street: Smoke on the slope at 1345,-1227, Sweet and Ryder
  * against each other). The original never shows this happen; it is kept out of sight of the player, beyond
  * UNSTICK_NEAR units of him. */
 private unstick(car:ScriptDrivable,m:Mission,dt:number,speed:number){
  const moving=ROAD_KINDS.has(m.kind)||m.kind.startsWith('gotoCoords')||m.kind==='cruise';
  if(!moving||speed>.5){m.jammed=0;return false;}
  m.jammed=(m.jammed??0)+dt;if(m.jammed<UNSTICK_SECONDS)return false;
  const p=car.car.body.translation(),player=this.player?.();
  if(player&&Math.hypot(player.position.x-p.x,player.position.z-p.z)<UNSTICK_NEAR)return false;
  const next=m.route[0]??m.link;if(!next)return false;
  const t=travel(next),at=lanePoint(t,m.lane);
  // With the local path area absent, the nearest loaded link can be across town.
  if((at.x-p.x)**2+(at.y+p.z)**2>UNSTICK_MAX_ROAD_DISTANCE**2){m.jammed=0;return false;}
  // Only onto collision that is there: a car set down past the streamed window fell through the world.
  const road=Math.max(next.from.position[2],next.to.position[2]),ground=this.ground?this.ground(at.x,-at.y,road+4):road;
  if(ground===undefined){m.jammed=0;return false;}
  const z=ground+1;
  const yaw=Math.atan2(-t.forward.x,t.forward.y);
  car.car.body.setTranslation({x:at.x,y:z,z:-at.y},true);car.car.body.setRotation({x:0,y:Math.sin(yaw/2),z:0,w:Math.cos(yaw/2)},true);
  car.car.body.setLinvel({x:0,y:0,z:0},true);car.car.body.setAngvel({x:0,y:0,z:0},true);
  this.trafficSample=undefined;
  m.jammed=0;m.jam=newCarAIJamState(this.gameTimeMs);
  if(m.route[0]===next){m.route.shift();m.link=next;}
  m.previousLink=undefined;
  this.unstuck++;
  return true;
 }
 /** How many times unstick has set a car down (a dev count). */
 unstuck=0;
 /** CCarAI::EntitiesGoHeadOn(player, car) compares their forward vectors to the line between both entities. */
 private headOn(car:ScriptDrivable,player:ScriptCarPlayer|undefined,position:Mission['goal'],target:Mission['goal']){
  if(!player)return false;
  const theirs=player.vehicle?this.forward3(player.vehicle):player.heading===undefined?undefined:
   {x:Math.sin(player.heading),y:-Math.cos(player.heading),z:0};
  if(!theirs)return false;
  const dx=target.x-position.x,dy=position.z-target.z,dz=target.y-position.y,length=Math.hypot(dx,dy,dz);
  if(!length)return false;
  const alignment=(forward:{x:number;y:number;z:number})=>Math.fround((forward.x*dx+forward.y*dy+forward.z*dz)/length);
  const facing=Math.fround(.8);
  return alignment(theirs)<=-facing&&alignment(this.forward3(car))>=facing;
 }
 private roadViews(now:number){
  if(!this.trafficSample){
   const traffic=this.traffic?.(),views:Array<RoadView>=Array.isArray(traffic)?traffic:[...traffic??[]];
   const byVehicle=new Map<object,RoadView>();
   for(const view of views){
    byVehicle.set(view.vehicle,view);
    this.roadStandoff.observe(view.vehicle,view.moveSpeed,now);
   }
   this.trafficSample={views,byVehicle};
  }
  return this.trafficSample;
 }
 private closingOnRider(car:ScriptDrivable,state:RiderState,now:number){
  const own=car.nativeBody.boundsMax;
  if(this.traffic){
   for(const view of this.roadViews(now).views){
    if(view.bicycle&&view.vehicle!==car&&catchingBicycle(own,state,view))return true;
   }
   return false;
  }
  // Standalone simulations can supply a player without a fleet.
  const lead=this.player?.()?.vehicle;
  if(!lead?.nativeBody||lead===car||!BMX_MODELS.has(lead.modelId??-1))return false;
  const body=lead.car.body,v=body.linvel(),bounds=lead.nativeBody.boundsMax;
  return catchingBicycle(own,state,{position:toNative(body.translation()),moveSpeed:{x:v.x/50,y:-v.z/50},front:bounds.y,halfWidth:bounds.x});
 }
 private vehicleSpeedLimit(car:ScriptDrivable,m:Mission,now:number,curSpeed:number){
  const {views,byVehicle}=this.roadViews(now),own=byVehicle.get(car);
  if(!own)return curSpeed;
  return slowCarDownForCars(own,views,curSpeed,curSpeed,(other,proximity,speed)=>{
   car.obstructingEntity=other.vehicle;
   if(!this.roadStandoff.canProceed(own,other,proximity,now)||other.vehicle===this.player?.()?.vehicle)return speed;
   m.style=DRIVINGSTYLE.avoidCars;
   return Math.max(speed,Math.fround(curSpeed*Math.fround(.2)));
  }).speed;
 }
 private recoverJam(car:ScriptDrivable,m:Mission,moveSpeed:{x:number;y:number},now:number,previousNow:number){
  const clock=m.jam??=newCarAIJamState(now),cruising=m.kind==='cruise';
  const recovery=carAIJam(clock,{now,previousNow,moveSpeed,collisionAgeMs:car.collisionAge*1000,
   seed:car.randomSeed,style:m.style,createdBy:car.missionCar!==false?2:car.trafficOrigin?1:3,
   shortRecoveryAllowed:m.cruise>0&&!JAM_EXEMPT_MISSIONS.has(m.kind),cruising,tempAction:!!m.temp,
   bridgeStop:cruising&&nativeShouldStopForBridge(m.link?.navigation,m.cruiseNext?.navigation)});
  if(!recovery)return;
  if(recovery.avoidCars)m.style=DRIVINGSTYLE.avoidCars;
  m.temp={action:TEMPACT[recovery.action],until:this.seconds+recovery.ms/1000,recoveryMode:clock.recoveryMode};
  if(recovery.horn)car.playCarHorn?.();
 }
 private drive(car:ScriptDrivable,m:Mission,p:Mission['goal'],dt:number,signalMs:number,previousMs:number,ghost:boolean):WorldCar['autopilot']{
  // SteerAICarWithPhysics clears the old reference before dispatching the mission (iOS 0x100198534).
  car.obstructingEntity=undefined;
  if(car.honkAtPed!==undefined)car.honkAtPed=false;
  if(car.stoppedForLight!==undefined)car.stoppedForLight=false;
  if(m.parking?.phase==='stopping')return nativeAutopilot(HOLD);
  const v=car.car.body.linvel(),forward3=this.forward3(car),l=Math.hypot(forward3.x,forward3.y)||1;
  const f={x:forward3.x/l,y:forward3.y/l};
  const bicycle=car.modelId!==undefined&&BMX_MODELS.has(car.modelId);
  const state={position:toNative(p),forward:f,moveSpeed:{x:v.x/50,y:-v.z/50,z:v.y/50},forward3,bicycle};
  // An invalid approach sets the flag inside road following. Subsequent physics frames wait before dispatching any action.
  if(m.waitingForApproach&&ROAD_KINDS.has(m.kind)){
   const areas=this.paths()?.areas;
   if(areas&&roadRecoveryAreasLoaded(areas,p.x,p.z)){
    m.waitingForApproach=undefined;
    this.route(car,m);
   }
   return nativeAutopilot(WAIT_FOR_ROAD);
  }
  m.waitingForApproach=undefined;
  // A position hold suspends motion, not the script's task or its steering.
  // Only physical obstructions should start the reverse and relocation clocks.
  const recoveryEnabled=!ghost&&!car.frozen&&!car.waitingForCollision;
  this.roadStandoff.observe(car,state.moveSpeed,signalMs,recoveryEnabled?undefined:signalMs);
  if(recoveryEnabled)this.recoverJam(car,m,state.moveSpeed,signalMs,previousMs);
  else resetRoadRecovery(m);
  const temp=m.temp,reversing=temp?.action===TEMPACT.reverse,remaining=(temp?.until??this.seconds)-this.seconds;
  const forwardSpeed=state.moveSpeed.x*forward3.x+state.moveSpeed.y*forward3.y+state.moveSpeed.z*forward3.z;
  const native=(pedals:Pedals):WorldCar['autopilot']=>{
   const burst=pedals.bmxPedalBurst;
   if(reversing){
    if(remaining<0&&m.temp===temp)m.temp=undefined;
    m.roadControl=undefined;
    pedals=tempActionPedals('reverse',0,{follow:pedals,forwardSpeed});
   }
   return nativeAutopilot(pedals,burst);
  };
  if(temp&&!reversing){
   // The swerves to a stop wait 4 s as they run out.
   const waiting=temp.action===TEMPACT.wait||temp.action===TEMPACT.brake;
   if(waiting||temp.action===TEMPACT.headOn||temp.recoveryMode!==undefined?remaining<0:remaining<=0){
    m.temp=temp.action===TEMPACT.swirveLeftStop||temp.action===TEMPACT.swirveRightStop?{action:TEMPACT.wait,until:this.seconds+SWIRVE_STOP_WAIT_MS/1000}:undefined;
    if(waiting&&m.jam){
     m.jam.timeToStartMission=signalMs;
     if(temp.action===TEMPACT.brake)m.jam.timeSwitchedToRealPhysics=signalMs;
    }
   }
   const pedals=scriptTempActionPedals(temp.action,remaining*1000,{forwardSpeed,angle:car.steerAngle,dt});
   if(pedals){if(waiting)m.jammed=0;return native(pedals);}
  }
  // MISSION_NONE: no gas, half brake and the handbrake, as the car's own pedals (the pad's brake at a standstill
  // would put it in reverse).
  if(m.kind==='none')return native(HOLD);
  // EMERGENCYVEHICLE_STOP and STOP_FOREVER: half brake with the handbrake on.
  if(m.kind==='emergencyStop'||m.kind==='stopForever')return native({swerve:0,accel:0,brake:.5,handbrake:true});
  if(m.kind==='recordedPath'){
   const traffic=this.weaveTraffic;
   const weave=traffic?(target:number,heading:number)=>weaveForTraffic(target,heading,
    {position:state.position,moveSpeed:state.moveSpeed,halfWidth:car.nativeBody.boundsMax.x},traffic(),{vehicle:car,rangeScale:2}):undefined;
   const pedals=m.recordedPath?.(state,weave);
   if(pedals)return native(pedals);
   m.kind='stopForever';m.recordedPath=undefined;
   return nativeAutopilot(COAST);
  }
  const paths=this.paths(),areas=paths?.areas;
  if(m.parking){
   const {link,phase}=m.parking;
   if(!areas?.has(link.from.address.area)||!areas.has(link.to.address.area)){
    this.clearParking(car,m);m.kind='stopForever';return nativeAutopilot(COAST);
   }
   if(ghost||car.waitingForCollision)return native(HOLD);
   const result=parkingStep('perpendicular',phase,link.from.position,link.to.position,state.position);
   const pedals=steerHeadingForTarget(state,result.target,m.cruise);
   m.cruise=Math.min(8,m.cruise);
   if(result.phase!=='parked'){m.parking.phase=result.phase;return native(pedals);}
   m.kind='stopForever';m.parking.phase='stopping';m.temp=undefined;
   if(car.parkingBrake!==undefined)car.parkingBrake=true;
   if(car.engineRunning!==undefined)car.engineRunning=false;
   if(car.lightsFlag!==undefined)car.lightsFlag=false;
   if(car.lightsOn!==undefined)car.lightsOn=false;
   return nativeAutopilot(HOLD);
  }
  const advanceRuralRoute=!ghost&&!!areas&&this.selectRuralPursuitRoad(m,areas,state);
  const weaveTraffic=this.weaveTraffic,ramPlayer=m.kind==='ramPlayerClose',racing=m.kind==='gotoCoordsRacing';
  const style=m.kind==='blockPlayerClose'||m.kind==='blockCarClose'?DRIVINGSTYLE.avoidCars:m.style;
  const ignorePeds=m.kind!=='escort'&&style===DRIVINGSTYLE.avoidCarsStopForPedsObeyLights;
  const weaves=m.kind==='escort'||style===DRIVINGSTYLE.avoidCars||style===DRIVINGSTYLE.avoidCarsObeyLights||ignorePeds;
  const ignoreVehicle=m.kind==='ramCarClose'||m.kind==='followCarClose'?m.target??undefined:undefined;
  const weave=weaveTraffic&&weaves?(target:number,forward:number)=>
   weaveForTraffic(target,forward,{position:state.position,moveSpeed:state.moveSpeed,halfWidth:car.nativeBody.boundsMax.x},weaveTraffic(),{vehicle:car,ignoreVehicle,ignorePlayer:ramPlayer,ignorePeds}):undefined;
  const close=this.closePedals(car,m,state,weave);
  if(close)return native(close);
  const goal={x:m.goal.x,y:-m.goal.z};
  let roadStop=false,barrierStop=false;
  let advanced=false;
  const follow=(link:TrafficLink,next:TrafficLink,navigation=link.navigation)=>{
   const scanCars=!racing&&(style===DRIVINGSTYLE.stopForCars||style===DRIVINGSTYLE.slowDownForCars||style===DRIVINGSTYLE.stopForCarsIgnoreLights);
   const scanRoad=!racing&&(scanCars||ignorePeds),curSpeed=Math.fround(m.cruise*(m.speedMult??1));
   let trafficSpeed=scanCars?this.vehicleSpeedLimit(car,m,signalMs,curSpeed):scanRoad?curSpeed:m.cruise;
   const hazards=scanRoad&&this.roadHazards?.();
   if(hazards){
    const b=car.nativeBody.boundsMax,q=car.car.body.rotation(),right=toNative(new Vector3(1,0,0).applyQuaternion(new Quaternion(q.x,q.y,q.z,q.w)));
    const scan={position:state.position,forward:forward3,right,moveSpeed:state.moveSpeed,front:b.y,halfWidth:b.x,bike:car.isBike};
    const peds=slowCarDownForPeds(scan,hazards.peds,trafficSpeed,curSpeed);
    if(car.honkAtPed!==undefined)car.honkAtPed=peds.honk;
    // Physics dispatch has already selected this frame's action, even when reverse calls back into road following.
    if(peds.action)m.temp={action:peds.action==='brake'?TEMPACT.brake:TEMPACT.wait,until:this.seconds+4};
    trafficSpeed=slowCarDownForBarriers(scan,hazards.barriers,peds.speed,curSpeed);
    barrierStop=(m.style===DRIVINGSTYLE.stopForCars||m.style===DRIVINGSTYLE.stopForCarsIgnoreLights)&&trafficSpeed===0&&peds.speed>0;
   }
   // The traffic scan can select AVOID_CARS. The limit and light test read the style after that change.
   if(scanRoad&&m.style!==DRIVINGSTYLE.stopForCars&&m.style!==DRIVINGSTYLE.stopForCarsIgnoreLights)trafficSpeed=blendTrafficSpeedLimit(trafficSpeed,curSpeed);
   const obeyLights=!racing&&(m.style===DRIVINGSTYLE.stopForCars||m.style===DRIVINGSTYLE.slowDownForCars||m.style===DRIVINGSTYLE.avoidCarsObeyLights||ignorePeds);
   const current=trafficSignalApproach(areas,link),ahead=trafficSignalApproach(areas,next);
   const light=obeyLights&&nativeShouldStopForLight({position:[state.position.x,state.position.y],appearance:'car',physicsStatus:true,
    current,next:ahead,previous:trafficSignalApproach(areas,m.previousLink)},signalMs);
   const bridge=nativeShouldStopForBridge(current?.navigation,ahead?.navigation);
   m.roadControl={signalMs,light,bridge,trafficSpeed};
   roadStop=light||bridge;
   if(roadStop&&m.jam)m.jam.timeToStartMission=signalMs;
   if(car.stoppedForLight!==undefined)car.stoppedForLight=roadStop;
   if(racing){
    const scan=weaveTraffic?(target:number,forward:number)=>weaveForTraffic(target,forward,
     {position:state.position,moveSpeed:state.moveSpeed,halfWidth:car.nativeBody.boundsMax.x},weaveTraffic(),{vehicle:car,ignorePeds,rangeScale:2}):undefined;
    return steerRacingPath(state,racingRoadWindow(link,next,m.route,navigation),
     {cruiseSpeed:m.cruise,stop:roadStop,bicycle,weave:scan});
   }
   return steerFollowPath(state,travel(link,navigation),m.lane,travel(next),{cruiseSpeed:m.cruise,trafficSpeed,stop:roadStop,weave,advanced});
  };
  let pedals:Pedals|undefined;
  if(m.kind==='cruise'){
   if(!paths)return native(HOLD);
   if(!m.link){m.previousLink=undefined;m.link=joinCarWithRoadSystem(paths.areas,state.position,f);}
   const link=m.link;if(!link)return native(HOLD);
   // CCarCtrl::PickNextNodeRandomly, one continuation per node change, as the traffic controller runs it, for a
   // mission car cruising (kept off don't-wander roads it is not on). Switched-off and don't-wander roads are among
   // the candidates: a car that joined the road system on one (Grove Street's) found no link at all from its end.
   // (Filtering the way back out and drawing from the rest left a car at a dead end with nothing, circling the end
   // of its last link: an ambulance wandering off from Grove Street's turning circle ran down the people there.)
   let seededRandom:ReturnType<typeof forcedCarRouteRandom>;
   const pick=(from:TrafficLink)=>{
    seededRandom=forcedCarRouteRandom(car.forcedRandomRouteSeed);
    const onFrom=pathDirection(from.from.address,from.to.address,from.navigation);
    const candidates=trafficJunctionLinks(paths.areas,from.to).map((link):NextCandidate<TrafficLink>|undefined=>{
     if(!link)return;
     const l=pathDirection(link.from.address,link.to.address,link.navigation);
     return {value:link,node:{x:link.to.position[0],y:link.to.position[1]},uTurn:link.to.address.area===from.from.address.area&&link.to.address.node===from.from.address.node,
      deadEnd:link.to.deadEnd,switchedOff:link.to.switchedOff,water:link.to.water,dontWander:link.to.dontWander,behaviour:link.to.behaviour,lanes:l.lanes,oppositeLanes:l.reverseLanes};});
    const chosen=pickNextNodeRandomly({previous:{x:from.from.position[0],y:from.from.position[1]},current:{x:from.to.position[0],y:from.to.position[1]},candidates,
     lanesOnCurrent:onFrom.lanes,onOneWayRoad:onFrom.reverseLanes===0,nextLane:m.nextLane,junction:from.to,previousSwitchedOff:from.from.switchedOff,
     vehicle:{tryNotToTurn:car.modelId!==undefined&&TRY_NOT_TO_TURN_MODELS.has(car.modelId),missionCruiser:true,boundsMax:car.nativeBody.boundsMax},random:count=>Math.floor(this.random()*count),seededRandom}).choice?.value;
    // A type-10 node ahead holds any car 10 s (TEMPACT_WAIT); a type-9 junction's 4.5 s is for random cars only.
    if(chosen?.to.behaviour===10)m.temp={action:TEMPACT.wait,until:this.seconds+10};
    return chosen;
   };
   if(!m.cruiseNext||m.cruiseNext.from!==link.to)m.cruiseNext=pick(link);
   let next=m.cruiseNext;
   if(next&&shouldPickNextNode(state,travel(link),m.lane,travel(next),m.nextLane)){
    advanced=true;
    m.speedCode=nodeSpeedCode(link.to.flags);
    m.previousLink=link;m.link=next;m.lane=m.nextLane;m.cruiseNext=pick(next);next=m.cruiseNext;
    if(next){
     const random=()=>Math.floor(this.random()*0x8000);
     const change=laneChangeCountdown(m.laneCountdown??=initialLaneChangeCountdown(random),next.length,seededRandom??random);m.laneCountdown=change.countdown;
     m.nextLane=nextLaneOnLink(m.lane,pathDirection(next.from.address,next.to.address,next.navigation).lanes,change.change,change.right,car.autopilotFields?.stayInSlowLane===1,car.autopilotFields?.stayInFastLane===1);
    }
   }
   const at=m.link;
   if(next&&at)pedals=follow(at,next);
   else if(at){const end=travel(at).position;pedals=steerHeadingForTarget(state,end,m.cruise,weave);}
  }
  if(racing){
   // A task may select racing before its path has streamed in.
   if(!m.route[0]&&areas&&this.frame%8===0){
    const road=this.coordinateRoad(car,m.goal,m.link,true);
    if(road.link&&road.route.length){m.link=road.link;m.route=road.route;}
   }
   const link=m.link,next=m.route[0];
   if(!link||!next||!areas||!areas.has(link.to.address.area)||!areas.has(next.to.address.area))return native(HOLD);
   const navigation=resolveTrafficNavigation(areas,link);
   if(!navigation)return native(link.approachReference?deferRoadApproach(m):HOLD);
   if(!resolveTrafficNavigation(areas,next))return native(HOLD);
   const [currentNav,nextNav]=racingRoadWindow(link,next,m.route,navigation);
   if(shouldPickNextRacingLink(state.position,currentNav.position,nextNav.position,currentNav.navigationId===nextNav.navigationId)){
    // DoPathSearch receives the staged next node as the origin hint and the car's point as its fallback.
    // The controller consumes the origin and any repeat of the already-staged node from the eight-node result.
    let tail=m.route.slice(1);
    if(m.route.length<5){
     const address=next.to.address,origin=areas.get(address.area)?.nodes[address.node];
     const refill=findTrafficRouteFromPosition(areas,state.position,toNative(m.goal),RACING_PATH_NODES-1,origin);
     if(!refill?.length)tail=[];
     else if(refill[0].to===origin)tail=refill.slice(1);
     else if(refill[0].from===origin)tail=refill;
     else{
      const outgoing=trafficLinks(areas,origin??next.to,true).find(candidate=>candidate.to===refill[0].to);
      if(outgoing)tail=[outgoing,...refill.slice(1)];
     }
    }
    m.route=tail;
    if(!tail.length){
     m.kind='gotoCoordsStraight';
     pedals=steerHeadingForTarget(state,goal,m.cruise,weave);
    }else{
     m.previousLink=link;m.link=next;
     pedals=follow(next,tail[0]);
    }
   }else pedals=follow(link,next,navigation);
  }else if(ROAD_KINDS.has(m.kind)&&paths&&m.link){
   const coordinate=m.kind==='gotoCoords'||m.kind==='gotoCoordsAccurate';
   let link=m.link,next=this.nextRoadLink(m,paths.areas,link,state.position,goal);
   // The approach's navigation record can be loaded even when the far endpoint has streamed out.
   let navigation=link.approachReference?resolveTrafficNavigation(areas,link):link.navigation;
   if(!navigation)return native(deferRoadApproach(m));
   if(next&&next.from===link.to&&(advanceRuralRoute||shouldPickNextNode(state,travel(link,navigation),m.lane,travel(next),m.nextLane))){
    advanced=true;
    m.speedCode=nodeSpeedCode(link.to.flags);
    if(m.route[0]===next)m.route.shift();
    m.previousLink=link;m.link=link=next;m.lane=m.nextLane;
    navigation=link.navigation;
    next=this.nextRoadLink(m,paths.areas,link,state.position,goal);
    if(next){
     const planned=m.route[0]===next;
     let change=false,right=false;
     if(planned){
      if(coordinate){
       // PickNextNodeToFollowPath (iOS 0x1001976a0): navigation anchors more than 16 units apart
       // permit a one-in-four lane change. Draw the direction only when a change was selected.
       const [x,y]=link.navigation.position,[nx,ny]=next.navigation.position;
       const random=forcedCarRouteRandom(car.forcedRandomRouteSeed);
       change=(nx-x)**2+(ny-y)**2>256&&(random?(random()&0x600)===0:this.random()<.25);
       right=change&&(random?carRouteTurnRight(random()):this.random()<.5);
      }else{
       change=this.random()<.25&&next.length>=14;
       right=this.random()<.5;
      }
     }
     m.nextLane=nextLaneOnLink(m.lane,pathDirection(next.from.address,next.to.address,next.navigation).lanes,
      change,right,car.autopilotFields?.stayInSlowLane===1,car.autopilotFields?.stayInFastLane===1);
     // PickNextNodeToFollowPath (iOS 0x100197974) checks the newly queued node after advancing the current link.
     const {area,node}=next.to.address;
     if(coordinate&&paths.areas.get(area)?.nodes[node]?.behaviour===2)this.beginParking(car,m,next,signalMs);
    }
   }
   // Coordinate missions advance from the stored link in SteerAICarWithPhysicsFollowPath (iOS 0x10019a584).
   // Joining the closest road after lateral contact can put their target behind the car again.
   if(!coordinate&&this.seconds-m.joinedAt>2){
    const t=travel(link,navigation),here=lanePoint(t,m.lane),roadZ=(link.from.position[2]+link.to.position[2])/2;
    const offRoute=Math.abs((state.position.x-here.x)*t.forward.y-(state.position.y-here.y)*t.forward.x)>12
     ||Math.abs(p.y-roadZ)>3;
    if(offRoute){
     m.joinedAt=this.seconds;this.route(car,m);link=m.link??link;
     navigation=link.navigation;
     next=this.nextRoadLink(m,paths.areas,link,state.position,goal);
    }
   }
   if(next&&next.from===link.to)pedals=follow(link,next,navigation);
   else if(!next&&coordinate){
    // SteerAICarWithPhysicsFollowPath (VC): with the path search spent (PickNextNodeToFollowPath finds under two
    // nodes), the go-to missions turn straight for the point, the accurate one staying accurate.
    m.kind=m.kind==='gotoCoordsAccurate'?'gotoCoordsStraightAccurate':'gotoCoordsStraight';
    pedals=steerHeadingForTarget(state,goal,m.cruise,weave);
   }
  }
  pedals??=steerHeadingForTarget(state,goal,m.cruise,weave);
  if(reversing)return native(pedals);
  if(!recoveryEnabled)return native(pedals);
  if(bicycle&&!m.temp&&m.kind.startsWith('gotoCoords')&&
   (this.brakeForDestination(car,m,p,v)||this.closingOnRider(car,state,signalMs))){
   m.jammed=0;
   return native({...COAST,swerve:pedals.swerve,brake:1});
  }
  if(roadStop||barrierStop||m.temp?.action===TEMPACT.wait||m.temp?.action===TEMPACT.brake)m.jammed=0;
  else if(this.unstick(car,m,dt,Math.hypot(v.x,v.z))){m.roadControl=undefined;return native(HOLD);}
  return native(pedals);
 }
}
