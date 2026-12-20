import {MAP_Z_LOW_LIMIT,pointRoute,nodeRoute,nodeTarget,nodeLeg,reachedWaypoint,installRoutePlan,type PointRoute,type NodeRoute,type RoutePlan} from './scriptRoute';
import type {NodeRouteOptions} from './nativeFollowNodeRoute';
import type {PathNode} from '../assets/pathNodes';
import type {NativeAnimation} from '../assets/ifp';
import type {CarDoorRoute,V2} from '../ped/nativeWalkRoundCar';
import {PED_ORIGIN_HEIGHT} from './nativeSwim';
import {CAR_DOOR_SEEK_SECONDS,achieveHeadingStep,carDoorApproach,goToPointArrived,goToPointMoveState,nextRoutePoint,slideToCoordStep,SLIDE_DURATION,SLIDE_HEADING_TOLERANCE,type ScriptedPedOrder} from './nativeScriptedPedTasks';
import {NATIVE_PLAYER_HEADING_CHANGE_RATE} from './nativePlayerLocomotion';
import {npcBurstLength,npcBurstPause} from './npcGun';
import {createPartnerChat,stepPartnerChat,type PartnerChatState,type ChatPoint} from './nativePartnerChat';
/** The seek task's walk inside 2 units of its target, as a script ped's (WorldPedestrians). */
const GO_TO_PED_WALK_DISTANCE=2;

/* The tasks a script gives the player's own ped (scplayer): CPedIntelligence's primary task, run instead of
 * CTaskSimplePlayerOnFoot while it lasts. The missions mostly do this with SET_PLAYER_CONTROL off, walking CJ to a
 * mark, turning him, or playing a clip on him before a cut. The browser's player moves by the pad, so a running task
 * speaks for the pad: it names where the stick points and how hard, and the player's own movement does the rest. */

interface PlayerFall {
 active():boolean;
 abort():void;
}
type Running=
 |{kind:'chat';partner:number;task:PartnerChatState}
 |{kind:'jetpack'}
 |{kind:'standStill';remaining:number}
 |{kind:'duckFor';remaining:number}
 |{kind:'dive';phase:'loading'|'turning'|'diving'|'done';yaw:number;lie:number}
 |{kind:'fall';task:PlayerFall}
 |{kind:'jump';forceClimb:boolean;started:boolean}
 |{kind:'achieveHeading';heading:number}
 |{kind:'slideToCoord';x:number;z:number;heading:number;speed:number;remaining:number}
 |{kind:'goToPoint';x:number;z:number;y?:number;moveState:number;radius:number;moveStateRadius:number;remaining:number}
 |{kind:'playAnim';resume?:PointRoute;startedOnFoot:boolean;clip:string;loop:boolean;hold:boolean;release:boolean;remaining:number;phase:'loading'|'ready'|'playing';elapsed:number;uninterruptable:boolean}
 |PointRoute
 |{kind:'enterCar';vehicle:number;remaining:number;started:boolean}
 |{kind:'leaveCar';vehicle?:number;immediately:boolean;started:boolean}
 |{kind:'carTask';order:Extract<ScriptedPedOrder,{kind:'carTempAction'|'carDriveToCoord'}>;started:boolean}
 /** CTaskSimpleUseGun aiming at a point (renderer coordinates), or at a script ped where it stands each frame, for
  * the seconds left. */
 |{kind:'gunAt';point:{x:number;y:number;z:number};target?:number;remaining:number;fire:boolean;burstLeft:number;pause:number;thrown:boolean;started:boolean}
 /** CTaskComplexFollowNodeRoute: the planned points (renderer coordinates) one after another to the target. */
 |NodeRoute<PathNode>
 /** CTaskComplexSeekEntity on a script ped (TASK_GOTO_CHAR and its kin), as a script ped's gotoPed runs. */
 |{kind:'gotoPed';target:number;radius:number;remaining:number;offset?:{radius:number;angle:number};follow?:boolean;sprint?:boolean;giveUp?:number}
 /** CTaskComplexEnterCarAsPassenger: to the seat's door, then set in. */
 |{kind:'enterPassenger';vehicle:number;seat:number;remaining:number;seek:number;doorRoute?:CarDoorRoute}
 /** CTaskComplexUseMobilePhone as his primary task: on the call until TASK_USE_MOBILE_PHONE stops it. */
 |{kind:'mobilePhone'};

/** What the player's ped is and can do, in renderer terms (y up, the script's y is -z). */
export interface PlayerTaskBody{
 position:{x:number;y:number;z:number};
 heading:number;
 /** Ground speed, units a second. */
 speed:number;
 onFoot:boolean;
 view?:{
  hasReaction(name:string):boolean;
  installReactions(clips:Record<string,NativeAnimation>):void;
  playReaction(name:string,duration?:number,fitDuration?:boolean,startSeconds?:number,loop?:boolean):void;
  clearReaction():void;
  readonly reactionName:string|undefined;
  reactionDuration(name:string):number|undefined;
  /** The clip's time over its length, which SET_CHAR_ANIM_SPEED and SET_CHAR_ANIM_CURRENT_TIME move. */
  readonly reactionProgress:number|undefined;
 };
}
export interface PlayerTaskWorld{
 /** A clip from the script's animation block (PED is ped.ifp). */
 animation(file:string,name:string):Promise<NativeAnimation|undefined>;
 /** CTaskComplexEnterCarAsDriver on the player: his own walk to the door and get-in (CarEntry) for the car a script
  * handle names; false when it cannot begin. */
 enterCar?(vehicle:number):boolean;
 /** The path to a usable driver seat stalled after the approach began. */
 driverApproachBlocked?(vehicle:number):boolean;
 /** The Timed form out of time: set in at the wheel. */
 warpIntoCar?(vehicle:number):void;
 /** GetPositionToOpenCarDoor for a passenger seat of a script car (renderer coordinates), or none. */
 passengerSeat?(vehicle:number,requested:number,from?:PlayerTaskBody['position']):number|undefined;
 passengerDoor?(vehicle:number,seat:number):{x:number;y:number;z:number}|undefined;
 /** CPedGeometryAnalyser's route to the door when the car blocks the direct approach (renderer coordinates). */
 carDoorRoute?(vehicle:number,from:PlayerTaskBody['position'],door:V2,route?:CarDoorRoute):CarDoorRoute|undefined;
 /** CTaskSimpleCarSetPedInAsPassenger: he is set in the seat (0 the front right, 1 and 2 the rear); whether he is. */
 warpIntoCarAsPassenger?(vehicle:number,seat:number):boolean;
 /** CTaskComplexLeaveCar on the player: 'started' once he is getting out, 'wait' while the car is not yet still
  * enough to step out of (CTaskSimpleCarWaitToSlowDown; the immediate form does not wait), 'none' when he is in no
  * car or not the one named. */
 leaveCar?(vehicle:number|undefined,immediately:boolean):'started'|'wait'|'none';
 /** A driving task on the car he is in (the one named): its autopilot takes the wheel; false when he is in no such car. */
 startCarTask?(order:Extract<ScriptedPedOrder,{kind:'carTempAction'|'carDriveToCoord'}>):boolean;
 /** Whether that task still drives: the temporary action or the mission is not yet over. */
 carTaskRunning?():boolean;
 /** The pad has the car back. */
 endCarTask?():void;
 /** CTaskComplexUseMobilePhone on the player: the phone comes out (PlayerPhone), as TASK_USE_MOBILE_PHONE's own does. */
 mobilePhone?(start:boolean):void;
 /** CTaskComplexFollowNodeRoute's ComputePathNodes and ComputeRoute from his feet to the target (renderer
  * coordinates), as a script ped's route is planned; `currentNode` resumes past the last one reached. */
 planNodeRoute?(feet:{x:number;y:number;z:number},target:{x:number;y:number;z:number},options:NodeRouteOptions):RoutePlan<PathNode>|undefined;
 /** The ground's height under a point (renderer coordinates), looked for down from `top`. */
 groundUnder?(x:number,z:number,top:number):number|undefined;
 /** CTaskComplexWalkRoundCar's direction around a vehicle in the path to a scripted point. */
 roundCars?(feet:{x:number;y:number;z:number},target:{x:number;z:number}):{x:number;z:number}|undefined;
 /** The way a script ped's handle faces (the renderer's yaw); none once he is gone. */
 pedYaw?(handle:number):number|undefined;
 /** Where a script ped's handle stands (renderer coordinates), for a task aimed at him; none once he is gone. */
 pedPoint?(handle:number):{x:number;y:number;z:number}|undefined;
 /** TASK_AIM_GUN_AT_COORD on the player: his weapon aims at the point (renderer coordinates) until undefined. */
 aimAt?(point:{x:number;y:number;z:number}|undefined):void;
 /** The current weapon's native controller inputs. CPed's default shooting rate is 40. */
 gunInfo?():{clip:number;projectile:boolean;thrown:boolean;rate:number};
 /** Request an actual shot through the player's weapon system; false while it cannot fire. */
 fireAt?(point:{x:number;y:number;z:number}):boolean;
 throwing?():boolean;
 /** Only a reciprocal partner task is returned; a ped without one can still exist. Native axes. */
 chatPartner?(handle:number):{position:ChatPoint;task?:PartnerChatState}|undefined;
 /** Where the player is with cars: on foot, on his way into one, or in one. */
 carState?():'none'|'entering'|'seated';
 /** CTaskSimpleDuckToggle on the player: he crouches or stands. */
 duck?(crouch:boolean):void;
 /** CTaskSimpleTriggerLookAt at a point in the script's coordinates. */
 lookAtPoint?(x:number,y:number,z:number,seconds:number):void;
 /** CTaskComplexEvasiveDiveAndGetUp: the dive along a renderer yaw, the lie and the get-up; `diving` while it lasts. */
 dive?(yaw:number,lieSeconds:number):boolean;
 diving?():boolean;
 /** CTaskComplexFallAndGetUp: the clip and floor time supplied by the script. */
 fallAndGetUp?(clip:string,lieSeconds:number):PlayerFall|undefined;
 jumpState?():'ready'|'jumping'|'waiting'|'unavailable';
 cancelJump?():void;
 /** CTaskComplexDie: he dies. */
 die?():void;
 /** CTaskSimpleJetPack owns the task while its existing controller continues reading the player's pad. */
 startJetpack?():boolean;
 jetpackRunning?():boolean;
 endJetpack?():void;
 /** CTaskSimpleTriggerLookAt: the head looks at the ped a script handle names. */
 lookAt?(target:number,seconds:number):void;
 /** CTaskSimpleClearLookAt: the head lets go of what it looks at. */
 clearLookAt?():void;
 /** CPedPlacement::FindZCoorForPed and SetPosn: the feet on the ground under the point. */
 placeOnGround(x:number,z:number,originY?:number):void;
}
/** A running task can steer the pad, hold the player, or supply a world-space animation shift. */
export type PlayerTaskControl=
 |{kind:'move';yaw:number;walk:boolean;sprint:boolean}
 |{kind:'hold';facing?:number}
 |{kind:'jump';launch:boolean;forceClimb:boolean}
 |{kind:'slide';facing:number;shift:{x:number;z:number}};

export class PlayerScriptTasks{
 stayInSamePlace=false;
 private sequence?:{orders:ScriptedPedOrder[];at:number;repeat:boolean;sequence:boolean};
 private running?:Running;
 /** A clip left on its last frame, which the next task lets go. */
 private held?:string;
 /** A clip ending during physics stays visible through the next SCM step. */
 private finishedAnimation?:string;
 private generation=0;
 constructor(private world:PlayerTaskWorld){}
 /** The kinds the player can carry out; anything else the thread gives up on. */
 static runs(order:ScriptedPedOrder){return order.kind==='pickUpObject'||order.kind==='jetpack'||order.kind==='standStill'||order.kind==='achieveHeading'||order.kind==='slideToCoord'||order.kind==='goToPoint'||order.kind==='playAnim'||order.kind==='lookAt'||order.kind==='clearLookAt'||order.kind==='followRoute'||order.kind==='duck'||
  order.kind==='enterCar'||order.kind==='leaveCar'||order.kind==='carTempAction'||order.kind==='carDriveToCoord'||
  order.kind==='lookAtPoint'||order.kind==='die'||order.kind==='diveAndGetUp'||order.kind==='fallAndGetUp'||order.kind==='jump'||order.kind==='mobilePhone'||order.kind==='followNodeRoute'||order.kind==='gotoPed'||order.kind==='chat'||order.kind==='stayInSamePlace'||order.kind==='gunAt'&&(!!order.point||order.target!==undefined);}
 /** Only the task being executed, never a later step of the sequence. */
 get entryVehicle(){
  const order=this.running;
  return order?.kind==='enterPassenger'||order?.kind==='enterCar'?order.vehicle:undefined;
 }
 get chat(){return this.running?.kind==='chat'?this.running:undefined;}
 /** Whether a task of the script's runs on the player (GET_SCRIPT_TASK_STATUS). */
 get active(){return !!(this.running||this.sequence);}
 /** CanPlayerStartMission permits the simple driving task while a scripted primary task would block it. */
 get nonDrivePrimary(){return this.active&&this.running?.kind!=='carTask';}
 /** The named association the script owns, including a pose held after its task ends. */
 get animation(){return this.running?.kind==='playAnim'?this.running.clip:this.held??this.finishedAnimation;}
 releaseFinishedAnimation(view:PlayerTaskBody['view']){
  const clip=this.finishedAnimation;
  if(clip===undefined)return;
  this.finishedAnimation=undefined;
  if(view?.reactionName===clip)view.clearReaction();
 }
 /** A TASK_PLAY_ANIM_NON_INTERRUPTABLE clip runs on him: the in-air event's fall and landing do not take over. */
 get uninterruptable(){return this.running?.kind==='playAnim'&&this.running.uninterruptable;}
 give(order:ScriptedPedOrder,body:PlayerTaskBody){return this.giveSequence([order],false,body,false);}
 /** CTaskComplexSequence on the player: the tasks one after another, from `start` on the first pass (nested
  * sequences arrive run inline, so there can be more than the eight one sequence holds). */
 giveSequence(orders:readonly ScriptedPedOrder[],repeat:boolean,body:PlayerTaskBody,sequence=true,start=0){
  // CTaskSimpleJetPack::MakeAbortable refuses events below priority 63. A script command is 53, except a direct
  // looped named animation, die, swim or phone task (71). A complex sequence itself still has priority 53.
  const first=orders[start],highPriority=!sequence&&(first?.kind==='die'||first?.kind==='mobilePhone'||first?.kind==='playAnim'&&first.loop);
  if(this.world.jetpackRunning?.()&&!highPriority)return false;
  this.releaseFinishedAnimation(body.view);
  // CTaskSimpleAnim::MakeAbortable on the command event: the clip the old task plays blends out, a looped one too.
  if(this.running?.kind==='playAnim'&&body.view?.reactionName===this.running.clip)body.view.clearReaction();
  this.sequence={orders:[...orders],at:Math.min(Math.max(0,start),orders.length),repeat,sequence};
  this.next(body);
  return true;
 }
 /** TASK_USE_MOBILE_PHONE with 0 (iOS 0x1001f7e34): the phone task found in his primary task, a sequence's step
  * too, is told to stop, and the sequence goes on to its next task. */
 stopPhone(body:PlayerTaskBody){if(this.running?.kind==='mobilePhone')this.next(body);}
 /** The scripts use two placement holds across a control handoff. INTRO2
  * stops the player on foot with a zero-time standstill. HOODS5 and other
  * car scenes use a 2,000,000 ms straight handbrake while passengers board.
  * Preserve real timed stops (including 600 ms) and sequence steps. */
 resumeControl(body:PlayerTaskBody){
  const s=this.sequence;
  if(!s||s.sequence)return;
  const order=s.orders[s.at-1];
  if(this.running?.kind==='standStill'&&order?.kind==='standStill'&&order.untilControl)this.next(body);
  else if(this.running?.kind==='carTask'&&order?.kind==='carTempAction'&&order.action===6&&order.seconds===2000){
   this.endCarTask();
   this.next(body);
  }
 }
 /** GET_SEQUENCE_PROGRESS on the player: the index of the task his sequence is on, -1 without one. */
 get progress(){const s=this.sequence;return s?.sequence?s.at-1:-1;}
 /** CLEAR_CHAR_TASKS (and its immediate form) on the player: the task and any clip it ran go at once. */
 clear(body:PlayerTaskBody){
  if(this.running?.kind==='duckFor')this.world.duck?.(false);
  if(this.running?.kind==='chat'&&body.view?.reactionName==='idle_chat')body.view.clearReaction();
  if(this.running?.kind==='gunAt')this.world.aimAt?.(undefined);
  this.releaseFinishedAnimation(body.view);
  const clip=this.animation;
  if(clip!==undefined&&body.view?.reactionName===clip)body.view.clearReaction();
  this.endCarTask();
  this.endJetpackTask(true);
  if(this.running?.kind==='fall')this.running.task.abort();
  if(this.running?.kind==='jump'&&this.running.started)this.world.cancelJump?.();
  this.running=undefined;this.sequence=undefined;this.held=undefined;this.generation++;
 }
 private next(body:PlayerTaskBody){
  for(let step=0,steps=this.sequence?.orders.length??0;step<=steps;step++){
   const sequence=this.sequence;
   if(!sequence){this.running=undefined;return;}
   if(sequence.at>=sequence.orders.length){
    if(!sequence.repeat){this.endJetpackTask();this.sequence=undefined;this.running=undefined;return;}
    sequence.at=0;
   }
   this.apply(sequence.orders[sequence.at++],body);
   if(this.running)return;
  }
  this.sequence=undefined;this.running=undefined;
 }
 /** A driving task that had the car gives it back. */
 private endCarTask(){if(this.running?.kind==='carTask'&&this.running.started)this.world.endCarTask?.();}
 private endJetpackTask(all=false){if(this.running?.kind==='jetpack'||all&&this.world.jetpackRunning?.())this.world.endJetpack?.();}
 private apply(order:ScriptedPedOrder,body:PlayerTaskBody){
  if(this.running?.kind==='duckFor')this.world.duck?.(false);
  if(this.running?.kind==='chat'&&body.view?.reactionName==='idle_chat')body.view.clearReaction();
  this.endCarTask();
  this.endJetpackTask(true);
  if(this.running?.kind==='fall')this.running.task.abort();
  if(this.running?.kind==='jump'&&this.running.started)this.world.cancelJump?.();
  if(this.running?.kind==='gunAt')this.world.aimAt?.(undefined);
  this.running=undefined;this.generation++;
  if(this.held!==undefined){if(body.view?.reactionName===this.held)body.view.clearReaction();this.held=undefined;}
  switch(order.kind){
   case 'chat':{
    if(!this.world.chatPartner?.(order.partner))break;
    this.running={kind:'chat',partner:order.partner,task:createPartnerChat(order.chatter)};
    const generation=this.generation;
    if(!body.view?.hasReaction('idle_chat'))void this.world.animation('PED','IDLE_chat').then(animation=>{if(animation&&this.generation===generation)body.view?.installReactions({idle_chat:animation});});
    break;
   }
   case 'jetpack':if(this.world.startJetpack?.())this.running={kind:'jetpack'};break;
   case 'jump':if(body.onFoot)this.running={kind:'jump',forceClimb:order.forceClimb,started:false};break;
   case 'standStill':this.running={kind:'standStill',remaining:order.seconds};break;
   case 'pickUpObject':order.take();break;
   case 'stayInSamePlace':this.stayInSamePlace=order.state;break;
   // The script's degrees clockwise from north are the renderer's yaw plus half a turn.
   case 'achieveHeading':this.running={kind:'achieveHeading',heading:order.degrees*Math.PI/180+Math.PI};break;
   case 'slideToCoord':this.running={kind:'slideToCoord',x:order.x,z:-order.y,heading:order.degrees*Math.PI/180+Math.PI,speed:order.speed,remaining:SLIDE_DURATION};break;
   case 'goToPoint':this.running={kind:'goToPoint',x:order.x,z:-order.y,y:order.z>MAP_Z_LOW_LIMIT?order.z:undefined,moveState:order.moveState,
    radius:order.radius,moveStateRadius:order.moveStateRadius,remaining:order.seconds};break;
   case 'playAnim':{
    const clip=order.name.toLowerCase(),own:Running={kind:'playAnim',startedOnFoot:body.onFoot,clip,loop:order.loop,hold:order.keepLastFrame,release:!!order.release,remaining:order.seconds,phase:'loading',elapsed:0,uninterruptable:!!order.uninterruptable};
    this.running=own;
    const generation=this.generation;
    if(order.file.toLowerCase()==='ped'&&body.view?.hasReaction(clip)){own.phase='ready';break;}
    void this.world.animation(order.file,order.name).then(animation=>{
     if(this.generation!==generation||this.running!==own)return;
     if(!animation||!body.view){own.phase='playing';own.remaining=0;return;}
     body.view.installReactions({[clip]:animation});own.phase='ready';
    });
    break;
   }
   // TASK_GOTO_CHAR_OFFSET and its kin (TORENO2's opening walks CJ up to Toreno): a script ped's seek, followed each frame.
   case 'gotoPed':if(this.world.pedPoint?.(order.target))this.running={kind:'gotoPed',target:order.target,radius:order.radius,remaining:order.seconds,offset:order.offset,follow:order.follow,sprint:order.sprint,giveUp:order.giveUp};break;
   // TASK_FOLLOW_PATH_NODES_TO_COORD (CAT3 walks CJ to the tanker): the target a unit over the ground under it (a
   // point on the map's floor looked for from above him), the route planned as a script ped's.
   case 'followNodeRoute':{
    const q=body.position,target=nodeTarget(order,q,(x,z,top)=>this.world.groundUnder?.(x,z,top));
    const plan=this.world.planNodeRoute?.(q,target,{keepNodesHeadingAway:order.keepNodesHeadingAway??true});
    if(plan?.points[plan.resumeAt])this.running=nodeRoute(order,target,plan);
    break;
   }
   case 'followRoute':if(order.points.length)this.running=pointRoute(order,body.position);break;
   case 'duck':
    this.world.duck?.(order.crouch);
    if(order.seconds!==undefined)this.running={kind:'duckFor',remaining:order.seconds};
    break;
   case 'enterCar':
    // TASK_ENTER_CAR_AS_PASSENGER (WUZI5 walks CJ round to Woozie's passenger door): the walk to the seat's door and
    // the set-in, as a script ped boards. Resolve a free passenger seat before starting the approach.
    if(order.seat!=='driver'){this.running={kind:'enterPassenger',vehicle:order.vehicle,seat:order.seat,remaining:order.seconds,seek:CAR_DOOR_SEEK_SECONDS};break;}
    this.running={kind:'enterCar',vehicle:order.vehicle,remaining:order.seconds,started:false};break;
   case 'leaveCar':this.running={kind:'leaveCar',vehicle:order.vehicle,immediately:order.immediately,started:false};break;
   case 'carTempAction':case 'carDriveToCoord':this.running={kind:'carTask',order,started:false};break;
   // The trigger task starts the look and is over.
   case 'lookAt':this.world.lookAt?.(order.target,order.seconds);break;
   case 'clearLookAt':this.world.clearLookAt?.();break;
   case 'lookAtPoint':this.world.lookAtPoint?.(order.x,order.y,order.z,order.seconds);break;
   case 'die':this.world.die?.();break;
   // A sequence's TASK_USE_MOBILE_PHONE (LA1FIN2's: CJ walks to Sweet's door, waits, and takes the call): the phone
   // comes out and he stays on the call until the script's TASK_USE_MOBILE_PHONE with 0 stops it (stopPhone).
   case 'mobilePhone':this.world.mobilePhone?.(true);this.running={kind:'mobilePhone'};break;
   // TASK_AIM_GUN_AT_COORD (CAT2: CJ, frozen at the counter, holds the shotgun on the clerk for ten seconds), and
   // TASK_AIM_GUN_AT_CHAR, which follows the ped.
   case 'gunAt':{
    const point=order.point?{x:order.point.x,y:order.point.z,z:-order.point.y}:order.target!==undefined?this.world.pedPoint?.(order.target):undefined;
    if(point){this.running={kind:'gunAt',point,target:order.point?undefined:order.target,remaining:order.seconds,fire:order.fire,burstLeft:0,pause:0,thrown:!!order.fire&&!!this.world.gunInfo?.().thrown,started:false};this.world.aimAt?.(point);}
    break;
   }
   // The script's (x, y) way is the renderer's (x, -y); its yaw is atan2(x, z) there.
   case 'diveAndGetUp':{
    const own:Running={kind:'dive',phase:'loading',yaw:Math.atan2(order.x,-order.y),lie:order.seconds};this.running=own;
    const start=()=>{own.phase='turning';};
    if(body.view?.hasReaction('ev_dive')){start();break;}
    const generation=this.generation;
    void this.world.animation('ped','EV_dive').then(animation=>{
     if(this.generation!==generation||this.running!==own)return;
     if(animation&&body.view){body.view.installReactions({ev_dive:animation});start();}else own.phase='done';
    });
    break;
   }
   case 'fallAndGetUp':{
    const task=body.onFoot?this.world.fallAndGetUp?.(order.clip,order.lieMs/1000):undefined;
    if(task)this.running={kind:'fall',task};
    break;
   }
   default:break;
  }
 }
 /** One frame of the running task, and what it asks of the pad. Nothing when no task of the script's runs, or while
  * one runs that CarEntry moves him for (getting into or out of a car). */
 step(dt:number,body:PlayerTaskBody):PlayerTaskControl|undefined{
  const o=this.running;if(!o)return undefined;
  switch(o.kind){
   case 'jetpack':if(!this.world.jetpackRunning?.())this.next(body);return undefined;
   case 'jump':{
    const state=body.onFoot?this.world.jumpState?.():undefined;
    if(o.started&&state==='jumping')return {kind:'jump',launch:false,forceClimb:o.forceClimb};
    if(!o.started&&state==='ready'){o.started=true;return {kind:'jump',launch:true,forceClimb:o.forceClimb};}
    if(!o.started&&(state==='waiting'||state==='jumping'))return {kind:'hold'};
    this.running=undefined;this.next(body);return {kind:'hold'};
   }
   case 'enterCar':{
    const state=this.world.carState?.()??'none';
    if(!o.started){
     // Already in: nothing to do. Otherwise the walk to the door and the get-in begin, or the task is over.
     if(state==='seated'||!(o.started=!!this.world.enterCar?.(o.vehicle)))this.next(body);
     return undefined;
    }
    if(state!=='seated'&&o.remaining!==Number.POSITIVE_INFINITY){o.remaining-=dt;if(o.remaining<=0){this.world.warpIntoCar?.(o.vehicle);this.next(body);return undefined;}}
    // The short pathfinding stall limit can expire before the scripted
    // entry deadline. Retry the approach without restarting that clock.
    if(state==='none'&&Number.isFinite(o.remaining)&&this.world.driverApproachBlocked?.(o.vehicle)){
     this.world.enterCar?.(o.vehicle);
     return undefined;
    }
    if(state!=='entering')this.next(body);
    return undefined;
   }
   case 'carTask':{
    if(!o.started){if(!(o.started=!!this.world.startCarTask?.(o.order)))this.next(body);return undefined;}
    if(!this.world.carTaskRunning?.()){this.endCarTask();this.next(body);}
    return undefined;
   }
   case 'leaveCar':{
    if(!o.started){
     const began=this.world.leaveCar?.(o.vehicle,o.immediately)??'none';
     if(began==='started')o.started=true;else if(began==='none')this.next(body);
     return undefined;
    }
    if((this.world.carState?.()??'none')==='none')this.next(body);
    return undefined;
   }
   case 'duckFor':
    o.remaining-=dt;
    if(o.remaining<=0){
     this.world.duck?.(false);this.running=undefined;this.next(body);
    }
    return {kind:'hold'};
   case 'standStill':
    o.remaining-=dt;if(o.remaining<=0)this.next(body);
    return {kind:'hold'};
   case 'gunAt':{
    // A ped aimed at is followed; once he is gone the task is over.
    const point=o.target!==undefined?this.world.pedPoint?.(o.target):o.point;
    // TASK_SHOOT_AT_COORD selects ThrowControl for a thrown weapon, without passing its duration.
    if(!o.thrown)o.remaining-=dt;
    if(o.remaining<=0&&!o.thrown||!point||o.thrown&&o.started&&!this.world.throwing?.()){this.world.aimAt?.(undefined);this.next(body);return {kind:'hold'};}
    if(point!==o.point){o.point=point;this.world.aimAt?.(point);}
    if(o.fire){
     if(o.thrown){if(!o.started)o.started=!!this.world.fireAt?.(point);}
     else if(o.pause>0)o.pause=Math.max(0,o.pause-dt);
     else{
      const gun=this.world.gunInfo?.()??{clip:1,projectile:false,thrown:false,rate:40};
      if(o.burstLeft<=0)o.burstLeft=npcBurstLength(gun.clip,gun.rate);
      if(this.world.fireAt?.(point)&&--o.burstLeft<=0)o.pause=npcBurstPause(gun.projectile,gun.rate);
     }
    }
    return {kind:'hold',facing:Math.atan2(point.x-body.position.x,point.z-body.position.z)};
   }
   case 'chat':{
    const partner=this.world.chatPartner?.(o.partner),p=body.position,control=stepPartnerChat(o.task,partner?.task,{x:p.x,y:-p.z,z:p.y+PED_ORIGIN_HEIGHT},partner?.position,body.heading,body.speed,dt);
    if(control.kind==='chat'){
     if(body.view?.hasReaction('idle_chat')&&body.view.reactionName!=='idle_chat')body.view.playReaction('idle_chat',Infinity,false,0,true);
    }else if(body.view?.reactionName==='idle_chat')body.view.clearReaction();
    if(control.kind==='done'){this.next(body);return{kind:'hold'};}
    const point=control.point,facing=point&&Math.atan2(point.x-p.x,-point.y-p.z);
    return control.kind==='move'?{kind:'move',yaw:facing!,walk:true,sprint:false}:{kind:'hold',facing};
   }
   case 'mobilePhone':return {kind:'hold'};
   case 'enterPassenger':{
    // Seated (or the car gone): the task is over.
    if((this.world.carState?.()??'none')==='seated'){this.next(body);return undefined;}
    const q=body.position;
    const seat=this.world.passengerSeat?this.world.passengerSeat(o.vehicle,o.seat,o.remaining>dt?q:undefined):Math.max(0,o.seat);
    const door=seat===undefined?undefined:this.world.passengerDoor?.(o.vehicle,seat);
    if(seat===undefined||!door){this.next(body);return {kind:'hold'};}
    if(o.remaining!==Number.POSITIVE_INFINITY)o.remaining-=dt;
    o.seek-=dt;
    const gx=door.x-q.x,gz=door.z-q.z,distance=Math.hypot(gx,gz);
    const approach=carDoorApproach(distance,q.y+PED_ORIGIN_HEIGHT-door.y,body.speed*dt);
    // At the door, or out of time (the timed task sets him in): CTaskSimpleCarSetPedInAsPassenger.
    if(o.remaining<=0||approach==='reached'){if(!this.world.warpIntoCarAsPassenger?.(o.vehicle,seat))this.next(body);return {kind:'hold'};}
    if(o.seek<=0||approach==='missed'){this.next(body);return {kind:'hold'};}
    // Round the car first when it stands between him and the door, as a script ped goes.
    const route=o.doorRoute=this.world.carDoorRoute?.(o.vehicle,q,door,o.doorRoute);
    const via=route?.points[route.at]??door;
    return {kind:'move',yaw:Math.atan2(via.x-q.x,via.z-q.z),walk:distance<4,sprint:false};
   }
   case 'dive':{
    if(o.phase==='loading')return {kind:'hold'};
    // CTaskComplexEvasiveDiveAndGetUp starts AchieveHeading with rate 2.0 before the dive animation.
    if(o.phase==='turning'){
     const turned=achieveHeadingStep(body.heading,o.yaw,NATIVE_PLAYER_HEADING_CHANGE_RATE,dt,2);
     if(turned.done)o.phase=this.world.dive?.(turned.heading,o.lie)?'diving':'done';
     return {kind:'hold',facing:turned.heading};
    }
    if(o.phase==='done'||!this.world.diving?.())this.next(body);
    return undefined;
   }
   case 'fall':{
    if(o.task.active())return {kind:'hold'};
    this.next(body);
    return undefined;
   }
   case 'achieveHeading':{
    const turned=achieveHeadingStep(body.heading,o.heading,NATIVE_PLAYER_HEADING_CHANGE_RATE,dt);
    if(turned.done)this.next(body);
    return {kind:'hold',facing:turned.heading};
   }
   case 'slideToCoord':{
    const slide=slideToCoordStep(body.position,o,o.speed,dt);
    const {heading}=achieveHeadingStep(body.heading,o.heading,NATIVE_PLAYER_HEADING_CHANGE_RATE,dt);
    const difference=o.heading-heading,off=Math.abs(Math.atan2(Math.sin(difference),Math.cos(difference)));
    o.remaining-=dt;
    if(o.remaining<=0||slide.reached&&off<SLIDE_HEADING_TOLERANCE)this.next(body);
    return {kind:'slide',facing:heading,shift:slide.shift};
   }
   case 'goToPoint':{
    // The timed task starts its clock with the first subtask, including a vehicle exit.
    if(o.remaining!==Number.POSITIVE_INFINITY){o.remaining-=dt;if(o.remaining<=0){o.remaining=Number.POSITIVE_INFINITY;this.world.placeOnGround(o.x,o.z,o.y);return {kind:'hold'};}}
    // CTaskComplexGoToPointAndStandStill starts with LeaveCar while the ped is seated.
    const carState=this.world.carState?.()??'none';
    if(carState==='seated'){
     const exit=this.world.leaveCar?.(undefined,false)??'none';
     if(exit==='none'&&this.world.carState?.()==='seated')this.next(body);
     return {kind:'hold'};
    }
    if(carState==='entering')return {kind:'hold'};
    const q=body.position,gx=o.x-q.x,gz=o.z-q.z,distance=Math.hypot(gx,gz);
    if(goToPointArrived(distance,o.y===undefined?undefined:q.y+PED_ORIGIN_HEIGHT-o.y,o.radius,body.speed*dt)){this.next(body);return {kind:'hold'};}
    const moveState=goToPointMoveState(o.moveState,distance,o.moveStateRadius);
    const direction=this.world.roundCars?.(q,o)??{x:gx,z:gz};
    return {kind:'move',yaw:Math.atan2(direction.x,direction.z),walk:moveState<=5,sprint:moveState>=7};
   }
   case 'gotoPed':{
    const holder=this.world.pedPoint?.(o.target),yaw=this.world.pedYaw?.(o.target);
    if(o.remaining!==Number.POSITIVE_INFINITY)o.remaining-=dt;
    if(!holder||o.remaining<=0){this.next(body);return {kind:'hold'};}
    // The offset point (CEntitySeekPosCalculatorRadiusAngleOffset): out from the target at the angle from its facing.
    const a=(yaw??0)-Math.PI+(o.offset?.angle??0),target=o.offset?{x:holder.x-Math.sin(a)*o.offset.radius,z:holder.z-Math.cos(a)*o.offset.radius}:holder;
    const q=body.position,gx=target.x-q.x,gz=target.z-q.z,distance=Math.hypot(gx,gz);
    // Too far behind (CTaskComplexWalkAlongsidePed's give-up distance), the task is over.
    if(o.giveUp!==undefined&&distance>=o.giveUp){this.next(body);return {kind:'hold'};}
    // Following, he waits where he is until the target moves off again.
    if(distance<=o.radius&&o.follow)return {kind:'hold'};
    // There: CTaskComplexTurnToFaceEntityOrCoord (bFaceEntityWhenDone), then the task is over.
    if(distance<=o.radius){this.running={kind:'achieveHeading',heading:o.offset?Math.atan2(holder.x-q.x,holder.z-q.z):Math.atan2(gx,gz)};return {kind:'hold'};}
    return {kind:'move',yaw:Math.atan2(gx,gz),walk:!o.sprint&&(!!o.follow||goToPointMoveState(6,distance,GO_TO_PED_WALK_DISTANCE)<6),sprint:!!o.sprint};
   }
   case 'followNodeRoute':{
    // Out of time, the stand-still sub-task puts him on the target and the task is over.
    if(o.remaining!==Number.POSITIVE_INFINITY){o.remaining-=dt;if(o.remaining<=0){this.world.placeOnGround(o.target.x,o.target.z,o.target.y);this.next(body);return {kind:'hold'};}}
    const q=body.position;
    // The legs between nodes are CTaskSimpleGoToPoint at the task's move state; the last, to the target,
    // CTaskComplexGoToPointAndStandStill with the task's tolerance and slow-down distance. A plan run out is planned
    // again on from its last node.
    for(let legs=0;;legs++){
     // Several points reached at once: on to the next frame.
     if(legs===4)return {kind:'hold'};
     const point=o.points[o.at],leg=nodeLeg(o,q,body.speed*dt);
     if(typeof leg==='number')return {kind:'move',yaw:Math.atan2(point.x-q.x,point.z-q.z),walk:leg<=5,sprint:leg>=7};
     if(leg==='arrived')break;
     if(leg==='replan'){
      const plan=this.world.planNodeRoute?.(q,o.target,{keepNodesHeadingAway:o.keepNodesHeadingAway,currentNode:o.nodes[o.at-1]});
      if(!installRoutePlan(o,plan))break;
     }
    }
    this.next(body);return {kind:'hold'};
   }
   case 'followRoute':{
    const q=body.position,point=o.points[o.at];
    if(!reachedWaypoint(o,q,body.speed*dt))
     return {kind:'move',yaw:Math.atan2(point.x-q.x,point.z-q.z),walk:o.moveState<=5,sprint:o.moveState>=7};
    const anim=o.anims?.[o.at];
    if(anim){
     this.apply({kind:'playAnim',file:anim.file,name:anim.name,loop:false,keepLastFrame:false,seconds:Infinity},body);
     const clip=this.running as Running|undefined;
     if(clip?.kind==='playAnim'){clip.resume=o;return {kind:'hold'};}
    }
    if(!nextRoutePoint(o))this.next(body);
    return {kind:'hold'};
   }
   case 'playAnim':{
    // A looping seat pose belongs to the ride. A cutscene can put the
    // player outside without sending another task to replace the loop.
    const view=body.view;
    if(body.onFoot&&!o.startedOnFoot&&o.loop&&!o.uninterruptable){
     if(o.phase==='playing'&&view?.reactionName===o.clip)view.clearReaction();
     this.next(body);
     return undefined;
    }
    if(o.phase==='loading')return {kind:'hold'};
    if(o.phase==='ready'&&view){
     this.releaseFinishedAnimation(view);
     // Let the task observe the last frame, even when several physics slices run before SCM.
     view.playReaction(o.clip,Number.POSITIVE_INFINITY,false,0,o.loop);
     o.phase='playing';o.elapsed=0;
     return {kind:'hold'};
    }
    o.elapsed+=dt;o.remaining-=dt;
    // The clip ends when its own time does, which a script can stop or move; the task's time is the clock's.
    const replaced=view?.reactionName!==o.clip,ended=!o.loop&&!(o.hold&&o.release)&&(view?.reactionProgress??1)>=1;
    if(o.remaining<=0||replaced||ended){
     if(!replaced&&view){
      if(o.hold&&!o.release)this.held=o.clip;
      else if(ended)this.finishedAnimation=o.clip;
      else view.clearReaction();
     }
     if(o.resume&&nextRoutePoint(o.resume))this.running=o.resume;
     else this.next(body);
    }
    return {kind:'hold'};
   }
  }
 }
}
