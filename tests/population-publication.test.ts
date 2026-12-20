import {expect,test,vi} from 'vitest';
import {WorldPedestrians} from '../src/simulation/WorldPedestrians';
import {PED_ATTRACTOR} from '../src/assets/twoDEffect';
import {dealerStreamingSlot} from '../src/assets/populationCycle';
import {PerspectiveCamera} from 'three';
import {populationOutsideView} from '../src/render/populationVisibility';
import {AttractorQueue} from '../src/simulation/nativeAttractors';
import {ZonePedRoster,GangPedRoster,PED_STREAM_INTERVAL_FRAMES} from '../src/simulation/nativePedRoster';
import {ACQUAINTANCE_LIKE,NativeAcquaintance,nativePedType} from '../src/ped/nativeAcquaintance';
import {startLookAt} from '../src/simulation/nativeIkLookAt';
import {DEFAULT_DECISION_MAKER_FILES,EVENT,readDecisionMaker,TASK} from '../src/ped/nativeDecisionMaker';
import {readFileSync} from 'node:fs';

function population(){
 const position={x:20,y:0,z:0};
 const createPed=vi.fn((_config:{dealer?:boolean})=>({id:1,actor:{player:{position,heading:0}}}));
 const crowd=Object.assign(Object.create(WorldPedestrians.prototype),{
  people:[],disposed:false,clock:0,pendingPanic:new Set(),dealerRetryAt:new Map(),sim:{player:{position:{x:0,y:0,z:0},heading:0},timeMinutes:600,world:{castRay:()=>({timeOfImpact:2})}},
  catalog:{dealers:[],gangs:[['gang']],onFoot:()=>true,hasModel:()=>true,
   character:async()=>({}),characterSpeeds:async()=>({walk:1}),characterStats:async()=>({}),loadedCharacter:()=>undefined,characterRequested:()=>false,animGroupOf:()=> 'man'},
  limits:()=>({civilians:3,total:5}),noCivilians:()=>false,pcdm:()=>1,canSpawn:()=>true,
  populationSpawnPosition:()=>position,nearestNode:()=>({}),createPed,armForCheats:vi.fn(),
  rainSkip:()=>undefined,roster:{choose:()=> 'civilian'},attractorQueues:new Map(),
 });
 return {crowd,createPed,position};
}

test('a displaced street cop waits before rejoining but a blocked candidate does not start the retry clock',()=>{
 const {crowd}=population(),cop=(x:number)=>({actor:{player:{position:{x,y:0,z:0}}},officer:true,health:100,pursuitRetry:undefined});
 const incumbent=cop(8),blocked=cop(10),replacement=cop(2);
 crowd.people=[incumbent,blocked,replacement];crowd.pursuers=new Set([incumbent]);
 crowd.law={level:1,native:{maxCopsInPursuit:1}};
 crowd.playerVehicleVelocity=()=>({x:50,y:0,z:0});
 crowd.stepPursuitRoster();
 expect([...crowd.pursuers]).toEqual([replacement]);
 expect(incumbent.pursuitRetry).toBe(3);expect(blocked.pursuitRetry).toBeUndefined();
 crowd.playerVehicleVelocity=()=>undefined;
 replacement.actor.player.position.x=12;
 crowd.clock=2.99;crowd.stepPursuitRoster();
 expect([...crowd.pursuers]).toEqual([blocked]);
 crowd.clock=3;crowd.stepPursuitRoster();
 expect([...crowd.pursuers]).toEqual([incumbent]);
});

test('a foot pursuer only holds a post in a no-police zone after a collision and can rejoin after the player leaves',()=>{
 const {crowd}=population(),cop={actor:{player:{position:{x:3,y:0,z:0}}},officer:true,health:100,copWeapon:'nightstick',
  pursuitHitObstacle:false,cullZoneGuard:undefined};
 crowd.people=[cop];crowd.pursuers=new Set([cop]);crowd.law={level:1,native:{maxCopsInPursuit:1}};
 let noPolice=true;
 crowd.noPoliceZone=()=>noPolice;
 crowd.stepPursuitRoster();
 expect(crowd.pursuers.has(cop)).toBe(true);
 cop.pursuitHitObstacle=true;
 crowd.stepPursuitRoster();
 expect(crowd.pursuers.has(cop)).toBe(false);
 expect(cop).toMatchObject({cullZoneGuard:true,copWeapon:'pistol'});
 crowd.stepPursuitRoster();
 expect(crowd.pursuers.has(cop)).toBe(false);
 noPolice=false;
 crowd.stepPursuitRoster();
 expect(cop.cullZoneGuard).toBeUndefined();
 expect(crowd.pursuers.has(cop)).toBe(false);
 crowd.stepPursuitRoster();
 expect(crowd.pursuers.has(cop)).toBe(true);
});

test('a displaced cruiser officer keeps the arrest task outside five units without keeping a roster slot',()=>{
 const {crowd}=population(),unit={};
 const player=crowd.sim.player;
 player.health=100;
 const position={x:12,y:0,z:0},vehiclePosition={x:12,y:5.01,z:0};
 const driver={id:1,actor:{player:{position}},officer:true,health:100,crew:{unit,seat:0},
  lastVehicle:{body:{isValid:()=>true,translation:()=>vehiclePosition},boundRadius:2,disposed:false}};
 const closer={id:2,actor:{player:{position:{x:2,y:0,z:0}}},officer:true,health:100};
 crowd.people=[driver,closer];crowd.pursuers=new Set([driver]);crowd.law={level:1,native:{maxCopsInPursuit:1}};
 crowd.stepPursuitRoster();
 expect([...crowd.pursuers]).toEqual([closer]);
 expect(crowd.footCrew(unit)).toMatchObject([{id:1,pursuing:true}]);
 crowd.clock=4;closer.health=0;crowd.stepPursuitRoster();
 expect(crowd.pursuers.size).toBe(0);
 expect(crowd.footCrew(unit)).toMatchObject([{id:1,pursuing:true}]);
 vehiclePosition.y=5;crowd.stepPursuitRoster();
 expect(crowd.footCrew(unit)).toMatchObject([{id:1,pursuing:false,seekingFormerCar:true}]);
 expect(driver).toMatchObject({pursuitCarSeek:{point:vehiclePosition,seconds:50}});
 crowd.law.level=0;crowd.stepPursuitRoster();
 expect(crowd.footCrew(unit)).toMatchObject([{id:1,pursuing:false,seekingFormerCar:true}]);
 driver.lastVehicle.disposed=true;crowd.stepPursuitRoster();
 expect(crowd.footCrew(unit)).toMatchObject([{id:1,pursuing:false,seekingFormerCar:false}]);
 expect(crowd.pursuers.size).toBe(0);
});

test('flee-by-any-means warns only the cached nearest vehicle ahead and beyond the strict 3D threat boundary',()=>{
 const {crowd}=population(),origin={x:0,y:0,z:0},vehicle=(x:number,z:number)=>({disposed:false,car:{body:{translation:()=>({x,y:0,z})}}});
 const ahead=vehicle(0,5),behind=vehicle(0,-2),side=vehicle(2,0);
 const ped={actor:{player:{position:origin,heading:0}},vehicleScanner:{entities:[behind,ahead]}},shooting={shotsLeft:0};
 const notify=crowd.onFleeVehicleThreat=vi.fn();
 const step=()=>crowd.warnFleeVehicleOccupants(ped,shooting);
 crowd.sim.player.position={x:0,y:21,z:0};
 step();expect(notify).not.toHaveBeenCalled();
 ped.vehicleScanner.entities=[side,ahead];
 step();expect(notify).not.toHaveBeenCalled();
 ped.vehicleScanner.entities=[ahead];
 crowd.sim.player.position.y=20;
 step();expect(notify).not.toHaveBeenCalled();
 crowd.sim.player.position.y=20.01;
 step();step();
 expect(notify).toHaveBeenCalledExactlyOnceWith(ahead,ped);
 ahead.disposed=true;
 ped.vehicleScanner.entities=[ahead,behind];
 step();expect(notify).toHaveBeenCalledTimes(1);
});

test('panic witnesses receive a deferred event only inside the 3D radius and do not inherit the runner’s threat',()=>{
 const {crowd}=population();
 const ped=(y:number,event?:{type:number})=>({actor:{player:{position:{x:0,y,z:0}}},view:{inVehiclePose:false},decisionMaker:2,
  flee:0,event,highestEvent:undefined});
 const runner=ped(0,{type:EVENT.gunAimedAt}),near=ped(9.99),edge=ped(10),busy=ped(5,{type:EVENT.damage});
 busy.flee=2;
 crowd.people=[runner,near,edge,busy];
 crowd.sim.player.position={x:0,y:0,z:5};
 crowd.relationshipTo=()=>3;crowd.damageRandom={next:()=>0};
 crowd.catalog.decisionMakers=DEFAULT_DECISION_MAKER_FILES.map(file=>readDecisionMaker(readFileSync(`public/play/world/files/data/decision/allowed/${file}`,'utf8')));
 crowd.startTrackedPlayerFlee(runner,60);
 const step=()=>{const flee=Reflect.get(runner,'fleePlayer');crowd.stepTrackedFlee(runner,flee,flee.tracked,1);};
 crowd.sim.player.position.z+=.99;
 step();crowd.deliverSeenPanickedPeds();
 expect(near.highestEvent).toBeUndefined();
 crowd.sim.player.position.z=6;
 step();
 expect(near.highestEvent).toBeUndefined();
 crowd.deliverSeenPanickedPeds();
 expect(near).toMatchObject({highestEvent:{type:EVENT.seenPanickedPed,priority:13},flee:0,event:undefined});
 expect(edge.highestEvent).toBeUndefined();
 expect(runner.highestEvent).toBeUndefined();
 expect(busy).toMatchObject({flee:2,event:{type:EVENT.damage}});
 near.highestEvent=undefined;runner.event={type:EVENT.vehicleOnFire};
 crowd.sim.player.position.z++;
 step();crowd.deliverSeenPanickedPeds();
 expect(near.highestEvent).toBeUndefined();
});

test.each([TASK.duckForever,TASK.fleeEntity,TASK.smartFleeEntity])('panic task %s uses the witness’s own lower-priority live source',task=>{
 const {crowd}=population();
 const ped=(x:number)=>({actor:{player:{position:{x,y:0,z:0}}},view:{inVehiclePose:false},decisionMaker:2,health:100,flee:0});
 const runner={...ped(0),flee:2,event:{type:EVENT.damage,playerSource:true}},threat=ped(40);
 const witness={...ped(4),flee:2,event:{type:EVENT.soundQuiet,source:threat},look:{}};
 const unoccupied=ped(5),busy={...ped(6),flee:2,event:{type:EVENT.damage,source:threat}};
 const removed={...ped(7),flee:2,event:{type:EVENT.soundQuiet,source:ped(42)}};
 const dead={...ped(8),health:0};
 crowd.people=[runner,witness,unoccupied,busy,removed,dead,threat];
 crowd.sim.player.position={x:-10,y:0,z:0};
 crowd.relationshipTo=()=>3;crowd.damageRandom={next:()=>0};crowd.onFlee=vi.fn();
 crowd.scriptDecisionMaker=()=>new Map([[EVENT.seenPanickedPed,[{task,chances:[1,1,1,1],onFoot:true,inVehicle:false}]]]);
 crowd.pendingPanic.add(runner);crowd.deliverSeenPanickedPeds();
 expect(witness.event).toEqual({type:EVENT.seenPanickedPed,source:runner});
 if(task===TASK.duckForever)expect(witness).toMatchObject({duckTimer:57.599,flee:0});
 else expect(witness).toMatchObject({fleeFrom:{x:40,z:0},fleePlayer:{safe:45}});
 expect(crowd.onFlee).toHaveBeenCalledTimes(task===TASK.fleeEntity?1:0);
 expect(unoccupied.flee).toBe(0);expect(busy.event.type).toBe(EVENT.damage);
 expect(removed.event.type).toBe(EVENT.soundQuiet);expect(Reflect.get(dead,'highestEvent')).toBeUndefined();
});

test('quiet sound starts an investigation only with a live source and a configured response',()=>{
 const {crowd}=population(),q={x:0,y:0,z:0},player={position:q,heading:0,crouched:false};
 const listener={actor:{player},view:{inVehiclePose:false},decisionMaker:2,health:100,down:0,runSpeed:3,walkSpeed:1,headingChange:7.5};
 crowd.people=[listener];crowd.sim.player.position={x:0,y:0,z:9};
 crowd.relationshipTo=()=>2;
 crowd.catalog.decisionMakers=DEFAULT_DECISION_MAKER_FILES.map(file=>readDecisionMaker(readFileSync(`public/play/world/files/data/decision/allowed/${file}`,'utf8')));
 const sound={source:'player',level:55,position:{x:0,y:-3,z:1}};
 crowd.hearSoundQuiet(sound);
 expect(listener).toMatchObject({highestEvent:{type:EVENT.soundQuiet,priority:8}});
 expect(Reflect.get(listener,'event')).toBeUndefined();
 crowd.decide=()=>TASK.investigateDisturbance;
 crowd.hearSoundQuiet({...sound,source:null});
 expect(Reflect.get(listener,'disturbance')).toBeUndefined();
 crowd.hearSoundQuiet(sound);
 expect(listener).toMatchObject({event:{type:EVENT.soundQuiet,playerSource:true},disturbance:{phase:'face',target:{x:0,y:1,z:3},duckUntil:5}});
 crowd.stepDisturbance(listener,.1);
 expect(player.crouched).toBe(true);
 expect(crowd.stepDisturbance(listener,.1)).toEqual({x:0,z:3,speed:3});
 crowd.sim.player.position.z=20;
 expect(crowd.stepDisturbance(listener,.1)).toEqual({x:0,z:3,speed:3});
 Reflect.set(listener,'event',{type:EVENT.seenPanickedPed});
 expect(crowd.stepDisturbance(listener,.1)).toBeUndefined();
 expect(player.crouched).toBe(false);
 const cross=crowd.playRoadCross=vi.fn(()=>.5),scratch=crowd.playScratchHead=vi.fn(()=>.75);
 crowd.hearSoundQuiet(sound);
 crowd.stepDisturbance(listener,.1);
 q.z=2.9;
 crowd.stepDisturbance(listener,.1);
 expect(cross).toHaveBeenCalledExactlyOnceWith(listener);
 crowd.stepDisturbance(listener,.5);
 expect(scratch).toHaveBeenCalledExactlyOnceWith(listener);
 crowd.stepDisturbance(listener,.75);
 expect(Reflect.get(listener,'disturbance')).toBeUndefined();
});

test('nearby aircraft scare idle peds without displacing an active rival-gang fight',()=>{
 const {crowd}=population(),origin={x:0,y:0,z:0},pilot=()=>origin;
 const person=()=>({health:100,actor:{player:{position:{...origin}}},view:{inVehiclePose:false},retaliate:0,flee:0});
 const idle=person(),rival=person(),fighting={...person(),retaliate:5,event:{type:EVENT.acquaintancePedHate,source:rival}};
 crowd.people=[idle,fighting,rival];
 crowd.decide=()=>TASK.smartFleeEntity;
 crowd.danger(pilot,10,undefined);
 expect(idle).toMatchObject({event:{type:EVENT.danger},fleePlayer:{tracked:{position:pilot}}});
 expect(fighting).toMatchObject({retaliate:5,event:{type:EVENT.acquaintancePedHate,source:rival},flee:0});
});

test.each([true,false])('aircraft flight notifies panic witnesses only while the source still exists (%s)',stillPresent=>{
 const {crowd}=population(),plane={x:0,y:5,z:0};
 let present=true;
 const position=()=>present?plane:undefined;
 const person=(x:number)=>({actor:{player:{position:{x,y:0,z:0}}},view:{inVehiclePose:false},decisionMaker:2,health:100,flee:0});
 const runner=person(0),witness=person(4);
 crowd.people=[runner,witness];
 crowd.decide=()=>TASK.smartFleeEntity;
 crowd.relationshipTo=()=>3;crowd.damageRandom={next:()=>0};
 crowd.catalog.decisionMakers=DEFAULT_DECISION_MAKER_FILES.map(file=>readDecisionMaker(readFileSync(`public/play/world/files/data/decision/allowed/${file}`,'utf8')));
 crowd.danger(position,1,undefined);
 plane.x=1;
 const flee=Reflect.get(runner,'fleePlayer');
 crowd.stepTrackedFlee(runner,flee,flee.tracked,1);
 present=stillPresent;
 crowd.deliverSeenPanickedPeds();
 expect(Reflect.get(witness,'highestEvent')?.type).toBe(stillPresent?EVENT.seenPanickedPed:undefined);
 expect(witness.flee).toBe(0);
});

test('ambient gang recruitment uses cached order, native ped type, and the retail wander timer',()=>{
 const {crowd}=population(),gang=()=>({health:100,pedType:'GANG2',decisionMaker:4,loiter:true,view:{installReactions:vi.fn()}});
 const leader={...gang(),hangout:{phase:'wander',joinAfter:5},party:{members:[{}]},pedScanner:{entities:[] as object[]}};
 const recruit=gang(),later=gang();
 leader.pedScanner.entities=[{...gang(),pedType:'GANG3'},{...gang(),mission:true},{...gang(),follow:true},recruit,later];
 crowd.gangScanRandom=()=>.20;crowd.clock=4.999;
 crowd.scanGangLeader(leader);
 expect(leader.party.members).toHaveLength(1);
 crowd.clock=5;crowd.gangScanRandom=()=>.21;
 crowd.scanGangLeader(leader);
 expect(leader.party.members).toHaveLength(1);
 crowd.gangScanRandom=()=>.20;crowd.scanGangLeader(leader);
 expect(Reflect.get(recruit,'party')).toBe(leader.party);
 expect(recruit).toMatchObject({decisionMaker:0,decisionMakerInGroup:4,loiter:false});
 expect(later.decisionMaker).toBe(4);
 crowd.clock=14.999;crowd.scanGangLeader(leader);
 expect(later.decisionMaker).toBe(4);
 crowd.clock=15;crowd.scanGangLeader(leader);
 expect(later.decisionMaker).toBe(0);
});

test('an eligible grouped candidate or a full party consumes the gang scan without a transfer',()=>{
 const {crowd}=population(),grouped={health:100,pedType:'GANG2'},unaffiliated={...grouped,decisionMaker:4,view:{installReactions:vi.fn()}};
 const leader={...grouped,hangout:{phase:'stand'},party:{members:[{}]},pedScanner:{entities:[grouped,unaffiliated]}};
 crowd.scriptGroupFollowers=(p:object)=>p===grouped?0:undefined;
 crowd.gangScanRandom=()=>.20;crowd.scanGangLeader(leader);
 expect(leader.hangout).toMatchObject({scanAt:10});
 expect(leader.party.members).toHaveLength(1);
 leader.party.members.push(...Array.from({length:7},()=>({})));
 leader.pedScanner.entities=[unaffiliated];crowd.clock=10;crowd.scanGangLeader(leader);
 expect(leader.hangout).toMatchObject({scanAt:20});
 expect(leader.party.members).toHaveLength(8);
 expect(unaffiliated.decisionMaker).toBe(4);
});

test('ambient recruitment fills the first vacant follower slot, including a slot freed by promotion',()=>{
 const {crowd}=population(),gang=()=>({health:100,pedType:'GANG2',decisionMaker:4,view:{installReactions:vi.fn()}});
 const leader={...gang(),hangout:{phase:'stand'},pedScanner:{entities:[] as object[]}};
 const group={leader,members:[leader]};
 Object.assign(leader,{party:group});
 const first=gang(),second=gang(),replacement=gang(),next=gang();
 crowd.hangoutRandom=()=>.5;crowd.gangScanRandom=()=>.20;
 crowd.addPartyFollower(group,first);crowd.addPartyFollower(group,second);
 crowd.leaveParty(first);
 leader.pedScanner.entities=[replacement];
 crowd.scanGangLeader(leader);
 expect(group.members).toEqual([leader,replacement,second]);
 crowd.leaveParty(leader);
 expect(group.leader).toBe(replacement);
 expect(replacement).toMatchObject({decisionMaker:0,partyFollowerSlot:undefined});
 Object.assign(replacement,{hangout:{phase:'stand'},pedScanner:{entities:[next]}});
 crowd.scanGangLeader(replacement);
 expect(group.members).toEqual([replacement,next,second]);
 crowd.leaveParty(replacement);
 expect(group.leader).toBe(next);
});

test('group avoidance tracks the selected member and leaves both 3D origins before ending',()=>{
 const {crowd}=population(),at=(x:number,y=0)=>({x,y,z:0});
 const candidate={health:100,actor:{player:{position:at(3,4)}},party:{members:[{},{}]}};
 const ped={actor:{player:{position:at(5)}},target:{position:[0,0,0]},flee:0,pedScanner:{entities:[candidate]}};
 crowd.people=[ped,candidate];crowd.wanderPoint=()=>at(0);crowd.noteEvent=vi.fn();crowd.onFlee=vi.fn();
 expect(crowd.noticeWanderGroup(ped)).toBe(false); // Exactly five units from the next path target.
 candidate.actor.player.position.y=3.99;
 expect(crowd.noticeWanderGroup(ped)).toBe(true);
 const flee=Reflect.get(ped,'fleePlayer');
 expect(flee).toMatchObject({safe:60,tracked:{origin:at(3,4.99),start:at(5,1),duration:1000}});
 expect(crowd.onFlee).not.toHaveBeenCalled();
 candidate.actor.player.position=at(3,5);
 const step=()=>crowd.stepTrackedFlee(ped,flee,flee.tracked,1);
 step();
 expect(flee.tracked.origin).toEqual(at(3,6));
 ped.actor.player.position=at(65);
 step();expect(ped.flee).toBeGreaterThan(0);
 ped.actor.player.position.x+=.01;
 step();expect(ped.flee).toBe(0);
 crowd.noticeWanderGroup(ped);
 crowd.people=[ped];
 ped.flee=1000;
 step();expect(ped.flee).toBe(0);
});

test('tracked smart flee samples an eight-way heading only at the start and on an accepted retarget',()=>{
 const {crowd}=population(),position={x:0,y:0,z:0},ped={actor:{player:{position}}};
 let threat={x:0,y:1,z:5};
 crowd.startTrackedFlee(ped,60,threat,()=>threat);
 const flee=Reflect.get(ped,'fleePlayer'),{tracked}=flee;
 expect(tracked.direction).toBe(0); // Browser -Z is native +Y.
 position.x=5;
 threat={...threat,z:4.5};
 crowd.stepTrackedFlee(ped,flee,tracked,1);
 expect(tracked.direction).toBe(0);
 threat={...threat,y:2};
 crowd.stepTrackedFlee(ped,flee,tracked,.5);
 expect(tracked.direction).toBe(0);
 crowd.stepTrackedFlee(ped,flee,tracked,.5,true);
 expect(tracked.direction).toBe(1);
 expect(Reflect.get(ped,'flee')).toBe(1000); // An accepted retarget wins over expiry that frame.
});

test.each(['distance','timeout','source removed'] as const)('smart flee hands the active path back to wander on %s only if it finishes normally',end=>{
 const {crowd}=population(),position={x:0,y:0,z:0};
 const node=(id:number,y:number)=>({address:{area:0,node:id},position:[0,y,0],baseLink:0,linkCount:1,kind:'pedestrian'});
 const start=node(0,0),next=node(1,8);
 crowd.catalog.areas=new Map([[0,{nodes:[start,next],links:[next.address]}]]);
 const ped={actor:{player:{position}},target:start,previousNode:undefined,wanderDir:4,blocked:0,allNodesBlocked:true};
 let threat:{x:number;y:number;z:number}|undefined={x:0,y:1,z:5};
 crowd.startTrackedFlee(ped,60,threat,()=>threat);
 const flee=Reflect.get(ped,'fleePlayer'),{tracked}=flee;
 expect(crowd.fleeNode(ped,0,-1,tracked.path)).toEqual({x:0,z:-8});
 expect(ped).toMatchObject({target:start,previousNode:undefined,wanderDir:4});
 if(end==='distance')position.z=-60.01;
 if(end==='source removed')threat=undefined;
 crowd.stepTrackedFlee(ped,flee,tracked,0,end==='timeout');
 expect(Reflect.get(ped,'flee')).toBe(0);
 if(end==='source removed')expect(ped).toMatchObject({target:start,previousNode:undefined,wanderDir:4});
 else expect(ped).toMatchObject({target:next,previousNode:start,wanderDir:0,allNodesBlocked:false});
});

test('gunshot decisions track the shooter and scream only for the explicit smart-flee response',()=>{
 const {crowd}=population(),ped={health:100,pedType:'CIVMALE',actor:{player:{position:{x:0,y:0,z:0}}}},
  shooter={health:100,pedType:'GANG2',actor:{player:{position:{x:0,y:0,z:8}}}};
 crowd.people=[ped,shooter];crowd.informPartyEvent=()=>false;crowd.onFlee=vi.fn();
 crowd.decide=()=>TASK.killPedOnFoot;
 expect(crowd.shotFiredResponse(ped,shooter)).toBe(true);
 const flee=Reflect.get(ped,'fleePlayer');
 expect(flee).toMatchObject({safe:60,tracked:{origin:{x:0,y:1,z:8}}});
 expect(crowd.onFlee).not.toHaveBeenCalled();
 crowd.decide=()=>TASK.smartFleeEntity;
 expect(crowd.shotFiredResponse(ped,shooter)).toBe(true);
 expect(crowd.onFlee).toHaveBeenCalledOnce();
});

test('smart flee starts one moving three-second gaze without overriding an existing look',()=>{
 const {crowd}=population(),ped={actor:{player:{position:{x:0,y:0,z:0}}}},
  threat={actor:{player:{position:{x:0,y:0,z:8}}},view:{headPosition:()=>({x:0,y:1.8,z:threat.actor.player.position.z})}};
 crowd.clock=4;crowd.people=[ped,threat];
 const prior=startLookAt(3900,5000);
 Object.assign(ped,{look:prior});
 crowd.startTrackedPedFlee(ped,threat,60);
 expect(Reflect.get(ped,'look')).toBe(prior);
 expect(Reflect.get(ped,'trackedLook')).toBeUndefined();
 Object.assign(ped,{look:undefined});
 crowd.startTrackedPedFlee(ped,threat,60);
 const glance=Reflect.get(ped,'trackedLook');
 expect(glance.task).toMatchObject({endTime:7000,blendMs:500});
 expect(glance.position()).toEqual({x:0,y:1.8,z:8});
 threat.actor.player.position.z=9;
 expect(glance.position()).toEqual({x:0,y:1.8,z:9});
 crowd.people=[ped];
 expect(glance.position()).toBeUndefined();
});

test('a corpse investigator holds the 3D approach point until it moves more than one unit',()=>{
 const {crowd}=population(),body={x:0,y:0,z:0},target=crowd.corpseApproach({x:3,y:4,z:0},body,undefined);
 expect(target).toEqual({x:expect.closeTo(1.2),y:expect.closeTo(1.6),z:0});
 expect(crowd.corpseApproach({x:3,y:5,z:0},{...body,y:1},target)).toBe(target);
 expect(crowd.corpseApproach({x:3,y:5.01,z:0},{...body,y:1.01},target).y).toBeCloseTo(2.61);
});

const fireDecision=(index:number)=>readDecisionMaker(readFileSync(new URL(`../public/play/world/files/data/decision/allowed/${DEFAULT_DECISION_MAKER_FILES[index]}`,import.meta.url),'utf8'));

test('a burning car admits on-foot responses at the inclusive 3D range but does not supply the flee source',()=>{
 const {crowd}=population();
 const car={body:{translation:()=>({x:14,y:0,z:0})}};
 const ped=(x:number,y:number,decisionMaker=0)=>({
  health:100,retaliate:0,flee:0,decisionMaker,lastVehicle:car,actor:{player:{position:{x,y,z:0}}}});
 const edge=ped(6,7),outside=ped(6,7.01),upstairs=ped(0,12),cop=ped(6,0,1),civilian=ped(6,0,2);
 const neverDrove={...ped(6,0),lastVehicle:undefined};
 const fighting={...ped(6,0,1),retaliate:1,event:{type:EVENT.damage}};
 crowd.people=[edge,outside,upstairs,cop,civilian,neverDrove,fighting];
 crowd.catalog.decisionMakers=[0,1,2].map(fireDecision);
 crowd.damageRandom={next:()=>0};
 crowd.vehicleOnFire({x:0,y:0,z:0});
 for(const actor of [edge,cop])expect(actor).toMatchObject({fleePlayer:{safe:15,point:{x:14,z:0}}});
 expect([outside,upstairs,civilian,neverDrove,fighting].map(p=>p.flee)).toEqual([0,0,0,0,0]);
 expect(fighting.retaliate).toBe(1);
});

test('a fire response tracks the previous vehicle each second and requires leaving both origins',()=>{
 const {crowd}=population();
 let car:{x:number;y:number;z:number}|undefined={x:0,y:1,z:0};
 const ped={health:100,flee:0,decisionMaker:1,lastVehicle:{get disposed(){return !car;},body:{translation:()=>car}},
  actor:{player:{position:{x:6,y:0,z:0}}}};
 crowd.people=[ped];crowd.catalog.decisionMakers=[undefined,fireDecision(1)];crowd.damageRandom={next:()=>0};
 crowd.vehicleOnFire({x:6,y:1,z:0});
 const step=(dt:number)=>{const flee=Reflect.get(ped,'fleePlayer');crowd.stepTrackedFlee(ped,flee,flee.tracked,dt);return flee.tracked.origin.x;};
 car.x=-.99;
 expect(step(1)).toBe(0);
 car.x=-1;
 expect(step(.5)).toBe(0);
 expect(step(.5)).toBe(-1);
 ped.actor.player.position.x=21;
 step(.1);expect(ped.flee).toBeGreaterThan(0);
 ped.actor.player.position.x=21.01;
 step(.1);expect(ped.flee).toBe(0);
 ped.actor.player.position.x=6;
 crowd.vehicleOnFire({x:6,y:1,z:0});
 car=undefined;
 step(.1);expect(ped.flee).toBe(0);
});

test('a fire flee-entity decision follows the burning vehicle rather than the last ride or CJ',()=>{
 const {crowd}=population();
 const ped={health:100,flee:0,decisionMaker:1,lastVehicle:{body:{translation:()=>({x:40,y:1,z:0})}},
  actor:{player:{position:{x:6,y:0,z:0}}}};
 crowd.people=[ped];crowd.decide=()=>TASK.fleeEntity;
 let burning={x:0,y:1,z:0};
 crowd.vehicleOnFire(burning,()=>burning);
 const flee=Reflect.get(ped,'fleePlayer'),direct=flee.direct;
 expect(flee.safe).toBe(15);
 expect(direct.origin).toEqual(burning);
 expect(direct.target.x).toBeGreaterThan(6);
 burning={x:0,y:1.99,z:0};
 crowd.stepDirectFlee(ped,flee,direct,1,false);
 expect(direct.origin.y).toBe(1);
 burning={x:0,y:2,z:0};
 crowd.stepDirectFlee(ped,flee,direct,1,false);
 expect(direct.origin).toEqual(burning);
});

test('a driver fleeing after weapon damage must clear both the seated point and the exit point',()=>{
 const {crowd}=population(),ped={flee:0,actor:{player:{position:{x:2,y:0,z:0}}}};
 crowd.fleeCar(ped,{from:{x:0,y:1,z:0},safe:60});
 const flee=Reflect.get(ped,'fleePlayer'),step=()=>crowd.stepTrackedFlee(ped,flee,flee.tracked,1);
 ped.actor.player.position.x=62;
 step();expect(ped.flee).toBeGreaterThan(0);
 ped.actor.player.position.x=-59;
 step();expect(ped.flee).toBeGreaterThan(0);
 ped.actor.player.position.x=62.01;
 step();expect(ped.flee).toBe(0);
});

test('a seated step user plays the looping idle for the native default task time before standing',()=>{
 const {crowd}=population(),playReaction=vi.fn();
 const ped={actor:{player:{heading:0}},view:{hasReaction:()=>true,playReaction,reactionDuration:()=>1}};
 const random=vi.spyOn(Math,'random').mockReturnValue(.5);
 try{
  crowd.beginAttractor(ped,'steps',PED_ATTRACTOR.step,0);
  crowd.stepAttractor(ped,.1);
  crowd.stepAttractor(ped,1);
  expect(playReaction).toHaveBeenLastCalledWith('stepsit_loop',9999.999,false,0,true,1.2);
  crowd.stepAttractor(ped,9999);
  expect(ped).toMatchObject({attract:{phase:'idle'}});
  crowd.stepAttractor(ped,1);
  expect(playReaction).toHaveBeenLastCalledWith('stepsit_out');
 }finally{random.mockRestore();}
});

test('startup keeps retiring distant pedestrians while waiting for the fifth game frame to populate',async()=>{
 const {crowd}=population();
 const far={health:100,actor:{player:{position:{x:80,y:0,z:0}}},neededUntil:0,alpha:255};
 const loadAround=vi.fn(async()=>{});
 Object.assign(crowd.catalog,{loadAround,hasArea:()=>false,areas:new Map()});
 Object.assign(crowd,{
  people:[far],nextCheck:0,framesUntilInitialPopulation:5,initialPopulationPending:true,
  remove:vi.fn(),requestAmbientDealer:vi.fn(),spawnAtAttractor:vi.fn(async()=>true),
  roster:{update:vi.fn()},gangRoster:{update:vi.fn()},
 });

 crowd.update(70,2);
 expect(crowd.remove).toHaveBeenCalledExactlyOnceWith(far);
 crowd.update(70,0);
 crowd.update(140,2);
 expect(loadAround).not.toHaveBeenCalled();
 crowd.update(170,1);
 await vi.waitFor(()=>expect(crowd.spawnAtAttractor).toHaveBeenCalledOnce());
 expect(loadAround).toHaveBeenCalledOnce();
 expect(crowd.error).toBeUndefined();
});

test('a full streaming roster retains models referenced by corpses, seated peds, and vehicle exits',async()=>{
 const {crowd}=population(),names=Array.from({length:12},(_,i)=>`worker${i}`);
 const roster=new ZonePedRoster([[names]],()=>0);
 const zone={zoneType:0,city:0 as const,groups:[100]},interval=PED_STREAM_INTERVAL_FRAMES+2;
 const unused=()=>0;
 roster.update(zone,1,unused);
 roster.update(zone,4*interval,unused);
 roster.update(zone,interval-1,unused);
 const full=[...roster.loaded];
 const corpse={health:0,modelRef:full[0].toUpperCase(),actor:{player:{position:{x:0,y:0,z:0}}},alpha:255};
 const release=crowd.holdVehiclePedInCensus({modelRef:full[2]});
 Object.assign(crowd,{
  people:[corpse],roster,pedZone:()=>zone,seatedPopulation:()=>[{modelRef:0}],
  nextCheck:0,gangRoster:{update:vi.fn()},requestAmbientDealer:vi.fn(),
 });
 Object.assign(crowd.catalog,{modelNames:[full[1]],loadAround:async()=>{},areas:new Map()});
 crowd.update(1000);
 await vi.waitFor(()=>expect(crowd.busy).toBe(false));
 expect(crowd.error).toBeUndefined();
 expect(roster.loaded).toEqual(full.map((model,i)=>i===3?names[9]:model));
 release();
});

test('civilian drivers prefer the lowest eligible reference tier and reject models used four times',()=>{
 const {crowd}=population();
 crowd.roster.loaded=['worker1','worker2','worker3','worker4'];
 crowd.roster.acceptable=(name:string)=>name!=='worker3';
 crowd.catalog.canDrive=(name:string,vehicleClass:string)=>vehicleClass==='normal'&&name!=='worker4';
 const seated=Array.from({length:3},()=>({modelRef:'worker1'}));
 crowd.seatedPopulation=vi.fn(()=>seated);
 const release=crowd.holdVehiclePedInCensus({modelRef:'worker1'});
 expect(crowd.rosterDriver('normal')).toBe('worker2');
 const second=Array.from({length:4},()=>({modelRef:'worker2'}));
 seated.push(...second);
 expect(crowd.rosterDriver('normal')).toBe('male01');
 release();
 expect(crowd.rosterDriver('normal')).toBe('worker1');
 seated.splice(0);
 expect(crowd.rosterDriver('normal')).toBe('worker1');
 seated.push({modelRef:'worker2'});
 expect(crowd.rosterDriver('normal',new Set(['worker1']))).toBe('worker2');
 expect(crowd.rosterDriver('normal',new Set(['worker1','worker2']))).toBe('worker1');
 expect(crowd.rosterDriver('motorbike')).toBe('male01');
 expect(crowd.seatedPopulation.mock.calls.every(([assignedOnly]:[boolean])=>assignedOnly)).toBe(true);
});

test('gang-rated traffic uses MALE01 unless its selected gang model has a render object',()=>{
 const {crowd}=population();
 const roster=new GangPedRoster([['gang']],()=>0);
 crowd.gangRoster=roster;
 crowd.catalog.character=vi.fn(async()=>({}));
 expect(crowd.gangDriver(0)).toBe('male01');
 expect(crowd.catalog.character).not.toHaveBeenCalled();
 roster.update(1,1);
 expect(crowd.gangDriver(0)).toBe('male01');
 expect(crowd.catalog.character).toHaveBeenCalledExactlyOnceWith('gang');
 crowd.catalog.loadedCharacter=()=>({});
 expect(crowd.gangDriver(0)).toBe('gang');
 roster.update(0,1);
 expect(crowd.gangDriver(0)).toBe('male01');
});

test('street occupation uses retained model references rather than just living foot pedestrians',()=>{
 const {crowd}=population(),roster=new ZonePedRoster([]);
 roster.slots.splice(0,4,'first','second','unused','fourth');
 crowd.roster=roster;
 crowd.people=[{modelRef:'FIRST',health:0}];
 crowd.catalog.modelNames=['second'];
 crowd.seatedPopulation=vi.fn(()=>[{modelRef:0},{modelRef:'fourth'},{modelRef:'fourth'}]);
 const release=crowd.holdVehiclePedInCensus({modelRef:'fourth'});
 expect(crowd.rosterCivilian()).toBe('second');
 crowd.rainSkip=()=>((name:string)=>name==='second');
 expect(crowd.rosterCivilian()).toBe('fourth');
 release();
 expect(crowd.rosterCivilian()).toBeUndefined();
});

test('civilian queries indoors ignore the exterior race mask but still reject ineligible models',()=>{
 const {crowd}=population(),roster=new ZonePedRoster([]);
 roster.update({zoneType:0,city:0,groups:[],races:1},0,()=>0);
 roster.slots[0]='wmyjg';
 crowd.roster=roster;
 let area=0;
 crowd.visibleArea=()=>area;
 crowd.catalog.pedModelStats=()=>({pedType:'CIVMALE'});
 expect(crowd.rosterCivilian()).toBeUndefined();
 area=1;
 expect(crowd.rosterCivilian()).toBe('wmyjg');
 crowd.catalog.pedModelStats=()=>({pedType:'CRIMINAL'});
 expect(crowd.rosterCivilian()).toBeUndefined();
 expect(crowd.scriptCivilianModel()).toBe('male01');
 crowd.catalog.hasModel=()=>false;
 expect(crowd.scriptCivilianModel()).toBeUndefined();
});

test('streaming advances on exterior game frames even while a spawn pass is pending',()=>{
 const {crowd}=population(),zone={zoneType:0,city:0 as const,groups:[100]};
 const civilian=vi.fn(),gang=vi.fn();
 let outside=true,cutscene=false,streamingBlocked=false;
 Object.assign(crowd,{
  busy:true,pedZone:()=>zone,roster:{update:civilian},gangRoster:{update:gang},gangsNeeded:()=>2,
  populationOutside:()=>outside,ambientCreationBlocked:()=>cutscene,populationStreamingBlocked:()=>streamingBlocked,
 });
 crowd.update(1000,0);
 crowd.update(1034,2);
 outside=false;crowd.update(1200,5);
 outside=true;cutscene=true;crowd.update(1400,6);
 cutscene=false;streamingBlocked=true;crowd.update(1434,3);
 streamingBlocked=false;crowd.update(1534,1);
 expect(civilian.mock.calls.map(([selection,frames])=>[selection,frames])).toEqual([[zone,2],[zone,1]]);
 expect(gang.mock.calls).toEqual([[2,0],[undefined,2],[2,0],[undefined,1]]);
});

test('six pending model loads hold ordinary population streaming without holding gang demand',()=>{
 const {crowd}=population(),zone={zoneType:0,city:0 as const,groups:[100]};
 const civilian=vi.fn(),gang=new GangPedRoster([['first','second','third'],['other']]);
 const streamGangCars=vi.fn(),dealer=vi.spyOn(crowd,'requestAmbientDealer').mockResolvedValue(undefined);
 let wanted=1,pendingCars=4;
 Object.assign(crowd,{
  busy:true,pedZone:()=>zone,roster:{update:civilian},gangRoster:gang,gangsNeeded:()=>wanted,streamGangCars,
  pendingVehicleModels:()=>pendingCars,
 });
 crowd.catalog.pendingCharacterModels=()=>2;
 crowd.update(1000,2);
 expect(gang.resident(0)).toEqual(['first','second']);
 wanted=3;crowd.update(1034,2);
 expect(gang.resident(1)).toEqual(['other']);
 expect(streamGangCars.mock.calls).toEqual([[1],[3]]);
 expect(civilian).not.toHaveBeenCalled();
 expect(dealer).not.toHaveBeenCalled();
 pendingCars=3;crowd.update(1068,2);
 expect(gang.resident(0)).toEqual(['second','third']);
 expect(civilian).toHaveBeenCalledOnce();
 expect(dealer).toHaveBeenCalledOnce();
});

test('flight holds the gang mask without pausing its model rotation or civilian streaming',()=>{
 const {crowd}=population(),zone={zoneType:0,city:0 as const,groups:[100]};
 const gangRoster=new GangPedRoster([['first','second','third'],['other']]);
 const civilian=vi.fn(),gangsNeeded=vi.fn(()=>1),streamGangCars=vi.fn();
 let flying=false;
 Object.assign(crowd,{
  busy:true,pedZone:()=>zone,roster:{update:civilian},gangRoster,gangsNeeded,streamGangCars,gangResidencyBlocked:()=>flying,
 });
 crowd.update(1000,1);
 expect(gangRoster.resident(0)).toEqual(['first','second']);
 flying=true;gangsNeeded.mockReturnValue(2);
 crowd.update(1034,1);
 expect(gangRoster.resident(0)).toEqual(['second','third']);
 expect(gangRoster.resident(1)).toEqual([]);
 expect(civilian).toHaveBeenCalledTimes(2);
 expect(gangsNeeded).toHaveBeenCalledOnce();
 expect(streamGangCars.mock.calls).toEqual([[1]]);
 flying=false;crowd.update(1068,1);
 expect(gangRoster.resident(0)).toEqual([]);
 expect(gangRoster.resident(1)).toEqual(['other']);
 expect(streamGangCars.mock.calls).toEqual([[1],[2]]);
});

test('a wanderer admires the first healthy high-value vehicle strictly in front and within five units',()=>{
  const {crowd}=population();
  const vehicle=(x:number,z:number,value=50000,health=1000)=>({
   health,assets:{handling:{values:{monetaryValue:value}}},car:{body:{translation:()=>({x,y:1,z})}},
  });
  const blocked=vehicle(0,2),first=vehicle(0,4),closer=vehicle(0,3);
  const ped={
   look:{...startLookAt(0,1000),blend:.6,blendingOut:true},lookAt:{x:1,y:2,z:3},
   actor:{player:{position:{x:0,y:0,z:0},heading:0}},vehicleScanner:{entities:[
    undefined,vehicle(0,1,40000),vehicle(0,1,50000,500),vehicle(0,5),vehicle(1,0),vehicle(0,-1),blocked,first,closer,
   ]},
  };
  crowd.sim.world.castRay=vi.fn((_ray:unknown,distance:number)=>distance===2?{}:null);
  crowd.clock=0;crowd.elapsed=0;crowd.scanStandardWander(ped);
  expect(crowd.sim.world.castRay).not.toHaveBeenCalled();
  crowd.clock=.05;crowd.elapsed=.05;crowd.scanStandardWander(ped);
  expect(ped).toMatchObject({
   admiredVehicle:{vehicle:first,until:5.05,look:ped.look},standardScanAt:100.05,
   look:{blend:.6,targetBlend:1,blendingOut:false,endTime:5050},lookAt:undefined,
  });
  expect(crowd.sim.world.castRay.mock.calls.map(([,distance]:[unknown,number])=>distance)).toEqual([2,4]);
  crowd.sim.world.castRay.mockClear();
  crowd.elapsed=100;crowd.scanStandardWander(ped);
  expect(crowd.sim.world.castRay).not.toHaveBeenCalled();
  crowd.elapsed=100.05;crowd.scanStandardWander(ped);
  expect(crowd.sim.world.castRay).toHaveBeenCalledTimes(2);
});

test('standard wander prioritizes reciprocal pavement chat and holds both scanners',()=>{
 const {crowd}=population();
 const ped=(z:number,heading:number)=>({
  actor:{player:{position:{x:0,y:0,z},heading,grounded:true}},health:100,down:0,retaliate:0,stagger:0,flee:0,scratch:0,
  walkSpeed:1,gait:1,pedType:'CIVMALE',seed:0,target:{position:[0,-12,0],width:0},view:{hasReaction:()=>true},
 });
 const lead=ped(0,0),far=ped(10,Math.PI),notFacing=ped(2,0),partner=ped(3,Math.PI);
 Object.assign(lead,{standardScanAt:0,pedScanner:{entities:['player',far,notFacing,partner]},
  vehicleScanner:{entities:[{health:1000,assets:{handling:{values:{monetaryValue:95000}}},car:{body:{translation:()=>({x:0,y:1,z:4})}}}]}});
 crowd.elapsed=0;crowd.clock=0;
 crowd.sim.player.position={x:20,y:0,z:0};
 crowd.onPavement=vi.fn(()=>true);
 crowd.sim.world.castRay=vi.fn(()=>null);
 crowd.playerVehicleVelocity=()=>({x:10.01,y:0,z:0});
 expect(crowd.noticeChatPartner(lead)).toBe(false);
 crowd.playerVehicleVelocity=()=>({x:8,y:6.01,z:0});
 expect(crowd.noticeChatPartner(lead)).toBe(false);
 crowd.playerVehicleVelocity=()=>({x:10,y:0,z:0});
 crowd.riotsHere=()=>true;
 expect(crowd.noticeChatPartner(lead)).toBe(false);
 crowd.riotsHere=()=>false;
 crowd.pendingVehicleModels=()=>6;
 expect(crowd.noticeChatPartner(lead)).toBe(false);
 const observer={...lead};
 crowd.scanStandardWander(observer);
 expect(observer).toHaveProperty('admiredVehicle');
 crowd.pendingVehicleModels=()=>5;
 crowd.sim.world.castRay.mockClear();
 Object.assign(lead,{evacuating:true});
 expect(crowd.noticeChatPartner(lead)).toBe(false);
 Object.assign(lead,{evacuating:false});
 const acquaintance=new NativeAcquaintance();
 acquaintance.set(ACQUAINTANCE_LIKE,1<<nativePedType('CIVMALE')!);
 Object.assign(lead,{acquaintance});
 for(const type of ['CRIMINAL','COP','GANG1','PLAYER1']){
  lead.pedType=type;
  expect(crowd.noticeChatPartner(lead)).toBe(false);
 }
 lead.pedType='CIVFEMALE'; // Only the initiator likes the other native type.
 lead.gait=2; // The previous motion has not yet blended back to the current wander pace.
 crowd.scanStandardWander(lead);
 expect(lead).toMatchObject({order:{kind:'chat',ambient:true,task:{lead:true}},standardScanAt:100});
 expect(partner).toMatchObject({order:{kind:'chat',ambient:true,task:{lead:false}},standardScanAt:100});
 expect(lead).not.toHaveProperty('admiredVehicle');
 expect(crowd.sim.world.castRay).toHaveBeenCalledOnce();
});

test('the inherited wander scan holds only partners with the same wander subtype',()=>{
 const {crowd}=population(),standard={pedType:'CIVMALE'},medic={pedType:'MEDIC'},specialized={pedType:'PROSTITUTE'};
 crowd.elapsed=1;
 crowd.holdWanderScan(standard,medic);
 crowd.holdWanderScan(standard,specialized);
 expect(medic).not.toHaveProperty('standardScanAt');
 expect(specialized).not.toHaveProperty('standardScanAt');
 crowd.holdWanderScan(specialized,standard);
 expect(standard).not.toHaveProperty('standardScanAt');
 crowd.holdWanderScan(specialized,specialized);
 expect(specialized).toHaveProperty('standardScanAt',101);
});

test('standard wander avoids the first group with followers on its side of the next path point',()=>{
 const {crowd}=population(),ped=(z:number,y=0)=>({health:100,actor:{player:{position:{x:0,y,z},heading:0}}});
 const observer=Object.assign(ped(-3),{seed:0,flee:0,target:{position:[0,0,0],width:0},standardScanAt:0});
 const lone=ped(-1),far=ped(-5),above=ped(-3,4),across=ped(1),group=ped(-2);
 const candidate=Object.assign(observer,{pedScanner:{entities:[lone,far,above,across,group]}});
 crowd.people=[observer,lone,far,above,across,group];
 crowd.scriptGroupFollowers=(member:object)=>member===lone?0:member===observer?undefined:1;
 crowd.elapsed=2;crowd.clock=2;
 crowd.noticeChatPartner=vi.fn();
 crowd.onFlee=vi.fn();
 crowd.scanStandardWander(candidate);
 expect(candidate).toMatchObject({standardScanAt:102,event:{type:37,source:group},fleePlayer:{safe:60,tracked:{origin:{x:0,y:1,z:-2}}},lookTarget:group});
 expect(crowd.noticeChatPartner).not.toHaveBeenCalled();
 expect(crowd.onFlee).not.toHaveBeenCalled();
 const burning={...observer,flee:0,event:undefined,fleePlayer:undefined,onFire:1,standardScanAt:0};
 crowd.scriptGroupFollowers=(member:object)=>member===group?1:undefined;
 crowd.scanStandardWander(burning);
 expect(burning).toMatchObject({standardScanAt:102,event:undefined,fleePlayer:undefined});
});

test('camera grace protects expired nearby peds, not off-screen peds at the hard removal boundary',()=>{
 const {crowd}=population();
 const ped=(x:number,extra=false)=>({health:100,actor:{player:{position:{x,y:0,z:0}}},neededUntil:0,alpha:255,cullExtraFarAway:extra,fadeOut:false});
 const nearby=ped(40),far=ped(54.5),extra=ped(64,true),extraFar=ped(65,true),visible=ped(-60);
 Object.assign(crowd,{
  people:[nearby,far,extra,extraFar,visible],busy:true,clock:0,cameraKeepsPeds:()=>true,
  canSpawn:({x}:{x:number})=>x>=0,remove:vi.fn(),
 });
 crowd.update(1000);
 expect(crowd.people).toEqual([nearby,extra,visible]);
 expect(visible.fadeOut).toBe(true);
 expect(crowd.remove.mock.calls).toEqual([[far],[extraFar]]);
 crowd.cameraKeepsPeds=()=>false;
 crowd.update(2000);
 expect(crowd.people).toEqual([visible]);
});

test('the effective native type controls the gang removal allowance',()=>{
 const {crowd}=population();
 const ped={health:100,actor:{player:{position:{x:60,y:0,z:0}}},neededUntil:4,alpha:255,fadeOut:false};
 const gang={...ped,pedType:'GANG2'},civilian={...ped,pedType:'CIVMALE',gang:1};
 Object.assign(crowd,{people:[gang,civilian],busy:true,canSpawn:()=>true,remove:vi.fn()});
 crowd.update(1000);
 expect(crowd.people).toEqual([gang]);
 expect(crowd.remove).toHaveBeenCalledExactlyOnceWith(civilian);
});

test('player group membership protects a ped whose active allocator is not following',()=>{
 const {crowd}=population(),recruit={health:100,follow:false,actor:{player:{position:{x:80,y:0,z:0}}},neededUntil:0,alpha:255};
 let isMember=true;
 Object.assign(crowd,{people:[recruit],busy:true,inPlayerGroup:()=>isMember,remove:vi.fn()});
 crowd.update(1000);
 expect(crowd.people).toEqual([recruit]);
 isMember=false;
 crowd.update(1001);
 expect(crowd.remove).toHaveBeenCalledExactlyOnceWith(recruit);
});

test('street recruits separate in 3D while down without taking over script groups',()=>{
 const {crowd}=population();
 const ped=(y:number)=>({health:100,follow:true,down:2,holdPosition:{x:0,z:0},target:{position:[3,0,y]},
  actor:{player:{position:{x:3,y,z:0}}},neededUntil:4,alpha:255});
 const inside=ped(3.99),edge=ped(4),outside=ped(4.01),interior={...ped(6),areaCode:1},
  protectedPed={...ped(6),flags:{neverLeavesGroup:true}},script=ped(6),mission={...ped(6),mission:true};
 Object.assign(crowd,{people:[inside,edge,outside,interior,protectedPed,script,mission],busy:true,
  groupSeparationRange:5,scriptGroupFollowers:(p:unknown)=>p===script?1:undefined});
 crowd.update(1000);
 expect(outside).toMatchObject({follow:false,down:2,holdPosition:undefined});
 expect(crowd.people.filter((p:{follow:boolean})=>p.follow)).toEqual([inside,edge,interior,protectedPed,script,mission]);
});

test('street recruits measure separation from CJ’s occupied ride, not remote population focus',()=>{
 const {crowd}=population(),position={x:12,y:0,z:0},recruit={health:100,follow:true,
  actor:{player:{position}},target:{position:[12,0,0]},neededUntil:4,alpha:255};
 const ride={position:{x:11,y:0,z:0}};
 Object.assign(crowd,{people:[recruit],busy:true,groupSeparationRange:5,
  playerVehicle:()=>ride,populationVehicleCenter:()=>({x:30,y:0,z:0})});
 crowd.update(1000);
 expect(recruit.follow).toBe(true);
 ride.position.x=18;
 crowd.update(2000);
 expect(recruit.follow).toBe(false);
});

test('retirement uses the pedestrian origin and bound rather than the padded spawn sphere',()=>{
 const {crowd}=population(),camera=new PerspectiveCamera(90,1,.1,200);
 camera.position.y=1;camera.lookAt(0,1,-1);
 const ped=(x:number)=>({health:100,actor:{player:{position:{x,y:0,z:-40}}},neededUntil:0,alpha:255,fadeOut:false});
 const visible=ped(41.3),outside=ped(42);
 Object.assign(crowd,{people:[visible,outside],busy:true,clock:0,remove:vi.fn(),
  canSpawn:(point:{x:number;y:number;z:number},r:number)=>populationOutsideView(camera,point,r)});
 expect(crowd.canSpawn(outside.actor.player.position,2)).toBe(false);
 crowd.update(1000);
 expect(visible.fadeOut).toBe(true);
 expect(crowd.people).toEqual([visible]);
 expect(crowd.remove).toHaveBeenCalledExactlyOnceWith(outside);
});

test.each([false,true])('elapsed death age only fades a settled corpse (gang war: %s)',gangWar=>{
 const {crowd}=population(),threshold=gangWar?8:30;
 const body={health:0,actor:{player:{position:{x:5,y:0,z:0}}},neededUntil:0,alpha:255,fadeOut:false};
 const dying={...body,deathState:'dying',deadTime:threshold+1};
 const settled={...body,deathState:'dead',deadTime:threshold};
 const scriptOwned={...settled,mission:true,deadTime:threshold+1};
 Object.assign(crowd,{people:[dying,settled,scriptOwned],busy:true,gangWarFighting:()=>gangWar,remove:vi.fn()});
 crowd.update(1000);
 expect([dying.fadeOut,settled.fadeOut,scriptOwned.fadeOut]).toEqual([false,false,false]);
 dying.deathState='dead';settled.deadTime+=.001;
 crowd.update(1001);
 expect([dying.fadeOut,settled.fadeOut,scriptOwned.fadeOut]).toEqual([true,true,false]);
 settled.alpha=0;
 crowd.update(1002);
 expect(crowd.remove).toHaveBeenCalledExactlyOnceWith(settled);
});

test('all dismounted crew use distance and grace limits even while their cars are registered',()=>{
 const {crowd}=population(),unit={};
 const ped=(x:number,roadblock:boolean)=>({health:100,actor:{player:{position:{x,y:0,z:0}}},
  crew:{unit,seat:0,roadblock},neededUntil:10,alpha:255,cullExtraFarAway:true,fadeOut:false});
 const guard=ped(40,true),outOfRange=ped(65,true),ordinaryCrew=ped(65,false);
 Object.assign(crowd,{people:[guard,outOfRange,ordinaryCrew],busy:true,clock:0,remove:vi.fn()});
 crowd.update(10000);
 expect(crowd.people).toEqual([guard]);
 crowd.update(10001);
 expect(crowd.people).toEqual([]);
 expect(crowd.remove.mock.calls).toEqual([[outOfRange],[ordinaryCrew],[guard]]);
});

test('a queued criminal scales planar distance before applying the extended hard-cull threshold',()=>{
 const {crowd}=population();
 const suspect=(x:number)=>({health:100,actor:{player:{position:{x,y:0,z:0}}},
  neededUntil:300,alpha:255,cullExtraFarAway:true,removalDistanceMultiplier:.3,fadeOut:false});
 const inside=suspect(216),outside=suspect(217);
 Object.assign(crowd,{people:[inside,outside],busy:true,clock:0,canSpawn:()=>true,remove:vi.fn()});
 crowd.update(1000);
 expect(crowd.people).toEqual([inside]);
 expect(crowd.remove).toHaveBeenCalledExactlyOnceWith(outside);
});

test('management renews grace at the world focus for four seconds, ten for a native cop',()=>{
 const {crowd}=population();
 const ped=(x:number,pedType:string)=>({pedType,health:100,actor:{player:{position:{x,y:0,z:0}}},
  neededUntil:0,alpha:255,fadeOut:false});
 const civilian=ped(80,'CIVMALE'),cop=ped(80,'COP'),far=ped(140,'CIVMALE');
 Object.assign(crowd,{people:[civilian,cop,far],busy:true,clock:0,remove:vi.fn(),canSpawn:()=>false});
 const occupied={x:80,y:0,z:0};
 crowd.populationVehicleCenter=()=>occupied;
 crowd.sim.player.position={x:0,y:0,z:0};
 crowd.update(1000);
 expect([civilian.neededUntil,cop.neededUntil,far.neededUntil]).toEqual([5,11,0]);
 expect(far.fadeOut).toBe(true);
 crowd.canSpawn=()=>true;
 occupied.x=120;
 crowd.update(5000);
 expect(crowd.people).toContain(civilian);
 crowd.update(5001);
 expect(crowd.people).not.toContain(civilian);
 crowd.update(11000);
 expect(crowd.people).toContain(cop);
 crowd.update(11001);
 expect(crowd.people).not.toContain(cop);
});

test('the dealer slot follows demand, zone flags, and the San Fierro override',()=>{
 expect(dealerStreamingSlot(.03,true,3)).toBeUndefined();
 expect(dealerStreamingSlot(1,false,undefined)).toBeUndefined();
 expect([3,2,0].map(races=>dealerStreamingSlot(1,false,races))).toEqual([0,1,2]);
 expect(dealerStreamingSlot(1,true,3)).toBe(3);
});

test('dealer choice scans loaded slots in reverse independently of the requested slot',async()=>{
 const {crowd,createPed}=population();
 const built={source:{},speeds:{},stats:{}},loaded=new Set<string>();
 crowd.catalog.dealers=['dealer_a','dealer_b','dealer_c'];let slot=0;
 crowd.dealerSlot=()=>slot;
 crowd.catalog.loadedCharacter=(model:string)=>loaded.has(model)?built:undefined;
 crowd.catalog.characterRequested=(model:string)=>loaded.has(model);
 crowd.catalog.character=vi.fn(async(model:string)=>{loaded.add(model);return built.source;});
 const first=crowd.requestAmbientDealer();
 expect(crowd.ambientDealerModel()?.model).toBe('dealer_a');
 await first;
 slot=2;
 expect(crowd.ambientDealerModel()?.model).toBe('dealer_a');
 await crowd.requestAmbientDealer();
 await crowd.requestAmbientDealer();
 slot=1;
 await crowd.requestAmbientDealer();
 expect(crowd.catalog.character.mock.calls).toEqual([['dealer_a'],['dealer_c'],['dealer_b']]);
 expect(crowd.ambientDealerModel()?.model).toBe('dealer_c');
 loaded.delete('dealer_c');
 expect(crowd.ambientDealerModel()?.model).toBe('dealer_b');
 const dealer=crowd.ambientDealerModel();
 crowd.pedTargets=()=>undefined;
 crowd.spawnDealer({position:[20,0,0]},{x:0,z:0},dealer);
 expect(createPed).not.toHaveBeenCalled();
 crowd.pedTargets=undefined;
 crowd.limits=()=>({civilians:0,total:0});
 crowd.spawnDealer({position:[20,0,0]},{x:0,z:0},dealer);
 expect(createPed).not.toHaveBeenCalled();
 crowd.populationOutside=()=>false;
 expect(crowd.ambientDealerModel()).toBeUndefined();
});

test('dealer streaming follows frames instead of the pedestrian creation timer',()=>{
 const {crowd}=population(),load=vi.fn(),request=vi.fn();
 Object.assign(crowd.catalog,{loadAround:load});
 Object.assign(crowd,{nextCheck:Infinity,requestAmbientDealer:request});
 crowd.populationStreamingBlocked=()=>true;
 crowd.update(50,1);
 expect(request).not.toHaveBeenCalled();
 crowd.populationStreamingBlocked=()=>false;
 crowd.update(50,0);
 expect(request).not.toHaveBeenCalled();
 crowd.update(80,1);
 expect(request).toHaveBeenCalledOnce();
 expect(load).not.toHaveBeenCalled();
});

test('a full civilian allowance does not prevent an ambient cop from filling its own allowance',async()=>{
 const {crowd}=population();
 const civilian={health:100,actor:{player:{position:{x:0,y:0,z:0}}},view:{},neededUntil:100,alpha:255};
 const node={position:[20,0,0]};
 Object.assign(crowd,{
  people:[civilian],clock:0,busy:false,nextCheck:0,nextId:1,footOfficerLimit:()=>0,
  limits:()=>({civilians:1,total:2}),pedTargets:()=>({other:5,cops:2,dealers:0,gangs:0}),
  roster:{loaded:['civilian'],update:vi.fn()},gangRoster:{update:vi.fn()},allowed:()=>true,
  copModel:()=> 'lapd1',spawnOfficer:vi.fn(async()=>{}),
 });
 Object.assign(crowd.catalog,{loadAround:async()=>{},areas:new Map([[0,{nodes:[node]}]])});
 crowd.update(1000);
 await vi.waitFor(()=>expect(crowd.busy).toBe(false));
 expect(crowd.error).toBeUndefined();
 expect(crowd.spawnOfficer).toHaveBeenCalledOnce();
});

test('an incidental cop seek refreshes the route target each second and ends after facing the target',()=>{
 const {crowd}=population(),origin={x:0,y:0,z:0},target={x:0,y:0,z:6};
 const runner={actor:{player:{position:target}}},state={position:{...origin},heading:0};
 const cop={actor:{player:state},headingChange:12,runSpeed:4,walkSpeed:1.5,
  chase:{target:runner,seconds:30,point:{...target},refresh:1}};
 crowd.seekStep=vi.fn(()=>({dx:0,dz:1}));
 const step=(dt:number)=>crowd.stepCopSeek(cop,dt);
 target.z=8;
 expect(step(.5).speed).toBe(4);
 expect(crowd.seekStep).toHaveBeenLastCalledWith(cop,{x:0,y:0,z:6},.5,{keepUnchangedRoute:true});
 step(.5);
 expect(crowd.seekStep).toHaveBeenLastCalledWith(cop,{x:0,y:0,z:8},.5,{keepUnchangedRoute:true});
 state.position.z=7.5;state.heading=Math.PI;
 expect(step(1/60).speed).toBe(0);
 expect(cop.chase).toMatchObject({finish:'face'});
 for(let i=0;i<60&&cop.chase;i++)expect(step(1/60).speed).toBe(0);
 expect(cop.chase).toBeUndefined();
 expect(Math.cos(state.heading)).toBeGreaterThan(.98);
});

function startupPopulation(hidden:boolean,distance:number){
 const fixture=population(),{crowd,createPed,position}=fixture;
 position.x=distance;
 Object.assign(crowd,{
  initialPopulationPending:true,initialPopulationPass:false,clock:0,busy:false,nextCheck:0,nextId:0,
  footOfficerLimit:()=>0,canSpawn:()=>hidden,chooseTarget:vi.fn(),spawnAtAttractor:vi.fn(async()=>false),
  roster:{loaded:['civilian'],update:vi.fn(),choose:()=> 'civilian'},gangRoster:{update:vi.fn()},
  allowed:()=>true,
 });
 Object.assign(crowd.catalog,{
  models:[{}],modelStats:[{}],modelSpeeds:[{walk:1}],
  loadAround:async()=>{},hasArea:()=>true,areas:new Map([[0,{nodes:[{position:[distance,0,0]}]}]]),
 });
 createPed.mockImplementation(()=>{
  const ped={id:crowd.nextId++,actor:{player:{position,heading:0}}};
  crowd.people.push(ped);
  return ped;
 });
 return fixture;
}

test('ordinary street population publishes one placement and one attractor pass per game frame',async()=>{
 const {crowd,createPed}=startupPopulation(true,20);
 crowd.initialPopulationPending=false;
 crowd.catalog.areas.get(0).nodes.push({position:[-20,0,0]});
 crowd.populationSpawnPosition=(x:number,z:number)=>({x,y:0,z});
 createPed.mockImplementation((config:{dealer?:boolean;position?:{x:number;y:number;z:number}})=>{
  if(!config.position)throw new Error('Expected a street placement position');
  const ped={id:crowd.nextId++,health:100,actor:{player:{position:config.position,heading:0}},neededUntil:0,alpha:255};
  crowd.people.push(ped);
  return ped;
 });
 crowd.update(1000,0);
 expect(crowd.busy).toBe(false);
 expect(createPed).not.toHaveBeenCalled();
 crowd.update(1017,1);
 await vi.waitFor(()=>expect(crowd.busy).toBe(false));
 expect(createPed).toHaveBeenCalledOnce();
 expect(crowd.spawnAtAttractor).toHaveBeenCalledOnce();
 crowd.update(1034,1);
 await vi.waitFor(()=>expect(crowd.busy).toBe(false));
 expect(createPed).toHaveBeenCalledTimes(2);
 expect(crowd.spawnAtAttractor).toHaveBeenCalledTimes(2);
});

test('an empty loaded startup band does not carry batch spawning to the next street',async()=>{
 const {crowd,createPed}=startupPopulation(true,60);
 crowd.update(1000);
 await vi.waitFor(()=>expect(crowd.busy).toBe(false));
 expect(createPed).not.toHaveBeenCalled();
 expect(crowd.initialPopulationPending).toBe(false);
 expect(crowd.spawnAtAttractor).toHaveBeenCalledOnce();
 crowd.catalog.areas.get(0).nodes.push({position:[20,0,0]},{position:[-20,0,0]});
 crowd.update(2000);
 await vi.waitFor(()=>expect(crowd.busy).toBe(false));
 expect(createPed).toHaveBeenCalledOnce();
});

test('a full startup crowd does not defer the startup band until space opens',async()=>{
 const {crowd,createPed}=startupPopulation(false,12);
 crowd.limits=()=>({civilians:1,total:1});
 crowd.people=[{health:100,actor:{player:{position:{x:0,y:0,z:0}}}}];
 crowd.update(1000);
 await vi.waitFor(()=>expect(crowd.busy).toBe(false));
 expect(crowd.initialPopulationPending).toBe(false);
 expect(crowd.spawnAtAttractor).toHaveBeenCalledOnce();
 crowd.people=[];
 crowd.update(2000);
 await vi.waitFor(()=>expect(crowd.busy).toBe(false));
 expect(createPed).not.toHaveBeenCalled();
 expect(crowd.spawnAtAttractor).toHaveBeenCalledOnce();
});

test('an empty startup band does not finish while part of its path coverage is missing',async()=>{
 const {crowd}=startupPopulation(true,60);
 crowd.catalog.hasArea=(x:number)=>x<0;
 crowd.update(1000);
 await vi.waitFor(()=>expect(crowd.busy).toBe(false));
 expect(crowd.initialPopulationPending).toBe(true);
});

test('native street spawns skip ineligible resident models instead of using bundled civilians',async()=>{
 const {crowd,createPed}=startupPopulation(true,20);
 crowd.pedZone=()=>({zoneType:0,city:0,groups:[]});
 crowd.roster.loaded=['MALE01','unavailable','sunbather'];
 crowd.roster.choose=(_:unknown,skip:(model:string)=>boolean)=>crowd.roster.loaded.find((model:string)=>!skip(model));
 crowd.catalog.hasModel=(model:string)=>model!=='unavailable';
 crowd.rainSkip=()=>(model:string)=>model==='sunbather';
 crowd.update(1000);
 await vi.waitFor(()=>expect(crowd.busy).toBe(false));
 expect(createPed).not.toHaveBeenCalled();
 expect(crowd.initialPopulationPending).toBe(true);
 crowd.roster.loaded.push('civilian');
 crowd.update(2500);
 await vi.waitFor(()=>expect(crowd.busy).toBe(false));
 expect(createPed).toHaveBeenCalledWith(expect.objectContaining({modelRef:'civilian'}));
 expect(crowd.initialPopulationPending).toBe(false);
});

test.each(['race mask','city','zone type'] as const)('a pending civilian spawn respects a changed %s',async change=>{
 const {crowd,createPed}=startupPopulation(true,20);
 let zone={zoneType:0,city:0,groups:[],races:1};
 crowd.pedZone=()=>zone;
 crowd.roster.loaded=['BMYTEST'];
 crowd.roster.choose=()=> 'BMYTEST';
 let release!:()=>void;
 crowd.catalog.character=vi.fn(()=>new Promise<void>(resolve=>{release=resolve;}));
 crowd.update(1000);
 await vi.waitFor(()=>expect(crowd.catalog.character).toHaveBeenCalledOnce());
 zone={...zone,...(change==='race mask'?{races:2}:change==='city'?{city:1}:{zoneType:1})};
 release();
 await vi.waitFor(()=>expect(crowd.busy).toBe(false));
 expect(createPed).not.toHaveBeenCalled();
 expect(crowd.initialPopulationPending).toBe(true);
});

test.each([7,false])('ambient police publication (%s) controls the single attractor follow-up',async result=>{
 const {crowd}=startupPopulation(true,20);
 crowd.initialPopulationPending=false;
 crowd.pedTargets=()=>({other:0,cops:3,dealers:0,gangs:0});
 crowd.copModel=()=> 'lapd1';
 crowd.spawnOfficer=vi.fn(async()=>result);
 crowd.update(1000);
 await vi.waitFor(()=>expect(crowd.busy).toBe(false));
 expect(crowd.error).toBeUndefined();
 expect(crowd.spawnOfficer).toHaveBeenCalledOnce();
 expect(crowd.spawnAtAttractor).toHaveBeenCalledTimes(result===false?0:1);
});

test('a dealer publication also gets an attractor follow-up',async()=>{
 const {crowd,createPed}=startupPopulation(true,20);
 crowd.initialPopulationPending=false;
 crowd.pedTargets=()=>({other:0,cops:0,dealers:3,gangs:0});
 crowd.ambientDealerModel=()=>({model:'dealer',built:{source:{},speeds:{},stats:{}}});
 crowd.update(1000);
 await vi.waitFor(()=>expect(crowd.busy).toBe(false));
 expect(crowd.error).toBeUndefined();
 expect(createPed).toHaveBeenCalledOnce();
 expect(createPed.mock.calls[0][0].dealer).toBe(true);
 expect(crowd.spawnAtAttractor).toHaveBeenCalledOnce();
});

test('a pending dealer request does not block a civilian from filling the same population pass',async()=>{
 const {crowd,createPed}=startupPopulation(true,20);
 let finish!:()=>void;
 const load=vi.fn(()=>new Promise<void>(resolve=>{finish=resolve;}));
 Object.assign(crowd.catalog,{dealers:['dealer'],character:load});
 crowd.roster.choose=()=>undefined;
 crowd.pedTargets=()=>({other:2,cops:0,dealers:5,gangs:0});
 crowd.update(1000);
 try{
  await vi.waitFor(()=>expect(crowd.busy).toBe(false));
  expect(load).toHaveBeenCalledWith('dealer');
  expect(createPed).toHaveBeenCalledOnce();
  expect(createPed.mock.calls[0][0].dealer).toBeUndefined();
 }finally{finish();}
});

test('mission peds and retained corpses count by native type, while bums do not fill the civilian target',async()=>{
 const {crowd,createPed}=startupPopulation(true,20);
 const ped=(pedType:string,health=100,mission=false)=>({pedType,health,mission,deadTime:2,
  actor:{player:{position:{x:0,y:0,z:0}}},alpha:255});
 Object.assign(crowd,{
  people:[ped('COP',100,true),ped('COP',0),ped('BUM'),ped('BUM')],
  limits:()=>({civilians:8,total:10}),pedTargets:()=>({other:2,cops:2,dealers:0,gangs:0}),
  copModel:()=> 'lapd1',spawnOfficer:vi.fn(async()=>{}),
 });
 crowd.update(1000);
 await vi.waitFor(()=>expect(crowd.busy).toBe(false));
 expect(crowd.spawnOfficer).not.toHaveBeenCalled();
 expect(createPed).toHaveBeenCalledOnce();
});

test('seated police, civilian and gang occupants reduce the corresponding spawn deficits',async()=>{
 const {crowd,createPed}=startupPopulation(true,20);
 Object.assign(crowd,{
  pedTargets:()=>({other:2,cops:2,dealers:0,gangs:2}),gangTurf:()=>({gang:1,strength:255}),
  seatedPolicePopulation:()=>1,
  seatedPopulation:()=>[{pedType:'COP'},{pedType:'CIVMALE'},{pedType:'CIVFEMALE'},{pedType:'GANG2'},{pedType:'GANG2'}],
  copModel:()=> 'lapd1',spawnOfficer:vi.fn(async()=>{}),
 });
 expect(crowd.populationCounts()).toMatchObject({counted:{civilians:2,cops:2,dealers:0,gangs:2}});
 crowd.update(1000);
 await vi.waitFor(()=>expect(crowd.busy).toBe(false));
 expect(crowd.spawnOfficer).not.toHaveBeenCalled();
 expect(createPed).not.toHaveBeenCalled();
});

test.each([[false,12],[true,35]] as const)('startup fills %s-visible positions at %i units only on its initial pass',async(hidden,distance)=>{
 const {crowd,createPed}=startupPopulation(hidden,distance);
 crowd.update(1000);
 await vi.waitFor(()=>expect(crowd.busy).toBe(false));
 expect(crowd.error).toBeUndefined();
 expect(createPed).toHaveBeenCalledOnce();
 expect(crowd.initialPopulationPending).toBe(false);
 expect(crowd.initialPopulationPass).toBe(false);
 expect(crowd.spawnAtAttractor).toHaveBeenCalledOnce();
 crowd.people=[];
 crowd.update(3000);
 await vi.waitFor(()=>expect(crowd.busy).toBe(false));
 expect(createPed).toHaveBeenCalledOnce();
});

test('startup waits for supporting collision instead of consuming its one-time fill on an empty streamed world',async()=>{
 const {crowd,createPed,position}=startupPopulation(false,12);
 crowd.populationSpawnPosition=()=>undefined;
 crowd.update(1000);
 await vi.waitFor(()=>expect(crowd.busy).toBe(false));
 expect(createPed).not.toHaveBeenCalled();
 expect(crowd.initialPopulationPending).toBe(true);
 crowd.populationSpawnPosition=()=>position;
 crowd.update(3000);
 await vi.waitFor(()=>expect(crowd.busy).toBe(false));
 expect(createPed).toHaveBeenCalledOnce();
 expect(crowd.initialPopulationPending).toBe(false);
});

test('startup runs one attractor sweep after all pending street placements finish',async()=>{
 const {crowd,createPed}=startupPopulation(false,12);
 crowd.catalog.areas.get(0).nodes.push({position:[-12,0,0]});
 crowd.pedZone=()=>({zoneType:0,city:0,groups:[]});
 crowd.roster.loaded=['civilian'];
 crowd.roster.choose=()=> 'civilian';
 let release!:()=>void;
 const model=new Promise<void>(resolve=>{release=resolve;});
 crowd.catalog.character=vi.fn(()=>model);
 crowd.populationSpawnPosition=(x:number,z:number)=>({x,y:0,z});
 createPed.mockImplementation(({position}:{dealer?:boolean;position?:{x:number;y:number;z:number}})=>{
  if(!position)throw new Error('Expected a street placement position');
  const ped={id:crowd.nextId++,actor:{player:{position,heading:0}}};
  crowd.people.push(ped);
  return ped;
 });
 crowd.spawnAtAttractor=vi.fn(async()=>{
  expect(createPed).toHaveBeenCalledTimes(2);
  expect(crowd.initialPopulationPass).toBe(true);
  return false;
 });
 crowd.update(1000);
 await vi.waitFor(()=>expect(crowd.catalog.character).toHaveBeenCalledOnce());
 expect(crowd.spawnAtAttractor).not.toHaveBeenCalled();
 release();
 await vi.waitFor(()=>expect(crowd.busy).toBe(false));
 expect(crowd.error).toBeUndefined();
 expect(crowd.spawnAtAttractor).toHaveBeenCalledOnce();
});

test('a cutscene stops an in-flight ambient fill and the first fill resumes afterwards',async()=>{
 const {crowd,createPed}=startupPopulation(false,12);
 let release!:()=>void,cutscene=false;
 crowd.ambientCreationBlocked=()=>cutscene;
 const load=vi.fn(()=>new Promise<void>(resolve=>{release=resolve;}));
 crowd.catalog.loadAround=load;
 crowd.update(1000);
 expect(load).toHaveBeenCalledOnce();
 cutscene=true;release();
 await vi.waitFor(()=>expect(crowd.busy).toBe(false));
 crowd.update(3000);
 expect(load).toHaveBeenCalledOnce();
 expect(createPed).not.toHaveBeenCalled();
 expect(crowd.initialPopulationPending).toBe(true);
 cutscene=false;crowd.update(3100);release();
 await vi.waitFor(()=>expect(crowd.busy).toBe(false));
 expect(createPed).toHaveBeenCalledOnce();
});

test.each([true,false])('a concurrent actor (mission: %s) does not consume an unsupported ambient startup fill',async mission=>{
 const {crowd,createPed}=startupPopulation(false,12);
 crowd.populationSpawnPosition=()=>undefined;
 crowd.spawnAtAttractor=async()=>{
  crowd.people.push({id:crowd.nextId++,mission});
  return false;
 };
 crowd.update(1000);
 await vi.waitFor(()=>expect(crowd.busy).toBe(false));
 expect(createPed).not.toHaveBeenCalled();
 expect(crowd.initialPopulationPending).toBe(true);
});

test('a successful startup attractor alone consumes the initial fill',async()=>{
 const {crowd,createPed}=startupPopulation(false,12);
 crowd.populationSpawnPosition=()=>undefined;
 crowd.spawnAtAttractor=vi.fn(async()=>true);
 crowd.update(1000);
 await vi.waitFor(()=>expect(crowd.busy).toBe(false));
 expect(createPed).not.toHaveBeenCalled();
 expect(crowd.initialPopulationPending).toBe(false);
});

test.each(['suppressed','no longer streamed','model rotated out'] as const)('a gang still loading is not published when %s',async change=>{
 const {crowd,createPed}=population();
 const roster=new GangPedRoster([['gang','second','third']],()=>0);
 roster.update(1,1);
 crowd.gangRoster=roster;
 crowd.gangWeaponRandom=()=>.99;
 crowd.catalog.character=vi.fn(async()=>({}));
 const pending=crowd.spawnGangParty(0,1,{position:[20,0,0]},{x:0,z:0});
 expect(crowd.catalog.character).toHaveBeenCalledExactlyOnceWith('gang');
 if(change==='suppressed')crowd.dontCreateRandomGangMembers=()=>true;
 if(change==='no longer streamed')crowd.gangsNeeded=()=>0;
 if(change==='model rotated out')roster.update(1,1);
 await pending;
 expect(createPed).not.toHaveBeenCalled();
});

function attractorPopulation(){
 const fixture=population(),{crowd}=fixture;
 crowd.sim.player.position={x:0,y:0,z:0};
 crowd.attractorsNear=()=>[{
  key:'seat',type:PED_ATTRACTOR.seat,position:[20,0,0],forwardDir:[0,1,0],useDir:[0,1,0],queueDir:[1,0,0],
 }];
 crowd.beginAttractor=vi.fn();
 return fixture;
}

test.each(['density','camera','movement','height','time','ground','effect removal'] as const)('attractor publication rechecks %s after model loading',async change=>{
 const {crowd,createPed}=attractorPopulation();
 crowd.mapAttractorExists=()=>true;
 const pending=crowd.spawnAtAttractor({x:0,y:0,z:0});
 if(change==='density')crowd.limits=()=>({civilians:0,total:0});
 if(change==='camera')crowd.canSpawn=()=>false;
 if(change==='movement')crowd.sim.player.position={x:20,y:0,z:0};
 if(change==='height')crowd.sim.player.position={x:0,y:-30,z:0};
 if(change==='time')crowd.sim.timeMinutes=1200;
 if(change==='ground')crowd.sim.world.castRay=()=>null;
 if(change==='effect removal')crowd.mapAttractorExists=()=>false;
 await pending;
 expect(createPed).not.toHaveBeenCalled();
 expect(crowd.attractorQueues.size).toBe(0);
});

test.each(['unchanged','race mask','residency'] as const)('exterior attractor publication checks the current occupation (%s)',async change=>{
 const {crowd,createPed}=attractorPopulation();
 let zone={zoneType:0,city:0,groups:[],races:1};
 crowd.pedZone=()=>zone;
 crowd.roster.loaded=['BMYTEST'];
 crowd.catalog.pedModelStats=()=>({pedType:'CIVMALE'});
 crowd.roster.choose=(_:unknown,skip:(model:string)=>boolean)=>crowd.roster.loaded.find((model:string)=>!skip(model));
 let release!:()=>void;
 crowd.catalog.character=vi.fn(()=>new Promise<void>(resolve=>{release=resolve;}));
 const pending=crowd.spawnAtAttractor({x:0,y:0,z:0});
 await vi.waitFor(()=>expect(crowd.catalog.character).toHaveBeenCalledExactlyOnceWith('BMYTEST'));
 if(change==='race mask')zone={...zone,races:2};
 if(change==='residency')crowd.roster.loaded=[];
 release();
 expect(await pending).toBe(change==='unchanged');
 expect(createPed).toHaveBeenCalledTimes(change==='unchanged'?1:0);
 expect(crowd.attractorQueues.size).toBe(change==='unchanged'?1:0);
});

test('an attractor on another floor uses spatial distance, not just its street-map distance',async()=>{
 const {crowd,createPed}=attractorPopulation();
 crowd.attractorsNear=()=>[{
  key:'balcony',type:PED_ATTRACTOR.seat,position:[20,0,20],forwardDir:[0,1,0],useDir:[0,1,0],queueDir:[1,0,0],
 }];
 expect(await crowd.spawnAtAttractor({x:0,y:0,z:0})).toBe(false);
 expect(createPed).not.toHaveBeenCalled();
});

test.each([150,150.01])('interior attractor placement uses the 150-unit sphere at height offset %s',async offset=>{
 const {crowd,createPed}=attractorPopulation(),[seat]=crowd.attractorsNear();
 const center={x:0,y:1000,z:0},y=center.y+offset;
 crowd.catalog.pedModelStats=()=>({pedType:'CIVMALE'});
 crowd.roster.loaded=['civilian'];
 crowd.attractorsNear=()=>[{...seat,entityOrigin:[0,0,y],position:[0,0,y]}];
 const inRange=offset===150;
 expect(await crowd.spawnAttractorBatch(center,1,{area:1,policeStation:false,canPublish:()=>true})).toBe(Number(inRange));
 expect(createPed).toHaveBeenCalledTimes(Number(inRange));
});
test('an eligible attractor cannot spawn from an owner outside the 3D search radius',async()=>{
 const {crowd,createPed}=attractorPopulation(),[seat]=crowd.attractorsNear();
 crowd.attractorsNear=()=>[
  {...seat,key:'high-owner',entityOrigin:[20,0,47]},
  {...seat,key:'boundary-owner',entityOrigin:[0,0,50.5]},
 ];
 expect(await crowd.spawnAtAttractor({x:0,y:0,z:0})).toBe(true);
 expect(createPed).toHaveBeenCalledOnce();
 expect([...crowd.attractorQueues.keys()]).toEqual(['boundary-owner']);
});

test('ambient attractors refuse the MALE01 fallback before loading or reserving the seat',async()=>{
 const {crowd,createPed}=attractorPopulation();
 crowd.roster.choose=()=> 'MALE01';
 expect(await crowd.spawnAtAttractor({x:0,y:0,z:0})).toBe(false);
 expect(createPed).not.toHaveBeenCalled();
 expect(crowd.attractorQueues.size).toBe(0);
});

test('a seat claimed by an approaching pedestrian stays full after model loading',async()=>{
 const {crowd,createPed}=attractorPopulation();
 const pending=crowd.spawnAtAttractor({x:0,y:0,z:0});
 crowd.people.push({id:9,officer:false,actor:{player:{position:{x:10,y:0,z:0}}},attract:{key:'seat',phase:'go'}});
 const queue=new AttractorQueue(crowd.attractorsNear()[0]);queue.register(9);
 crowd.attractorQueues.set('seat',queue);
 expect(await pending).toBe(false);
 expect(createPed).not.toHaveBeenCalled();
});

test('a supported hidden attractor still admits a civilian in the creation band',async()=>{
 const {crowd,createPed}=attractorPopulation();
 expect(await crowd.spawnAtAttractor({x:0,y:0,z:0})).toBe(true);
 expect(createPed).toHaveBeenCalledOnce();
 expect(crowd.attractorQueues.size).toBe(1);
 expect(createPed.mock.results[0].value).toMatchObject({decisionMaker:2});
});

test('a newly spawned trigger user starts its loaded brain in instant mode, without a street queue',async()=>{
 const {crowd,createPed}=attractorPopulation(),[seat]=crowd.attractorsNear();
 const trigger={...seat,key:'brain',type:PED_ATTRACTOR.triggerScript,scriptName:'PCUSTOM'};
 crowd.attractorsNear=()=>[trigger];
 crowd.onMapAttractorNotice=vi.fn(()=>{crowd.mapAttractorOccupied=()=>true;return true;});
 crowd.mapAttractorOccupied=()=>true;
 const centre={x:0,y:0,z:0};
 expect(await crowd.spawnAtAttractor(centre)).toBe(false);
 expect(createPed).not.toHaveBeenCalled();
 crowd.mapAttractorOccupied=()=>false;
 crowd.attractorsNear=()=>[{...trigger,flags:1}];
 expect(await crowd.spawnAtAttractor(centre)).toBe(false);
 expect(createPed).not.toHaveBeenCalled();
 crowd.attractorsNear=()=>[trigger];
 expect(await crowd.spawnAtAttractor(centre)).toBe(true);
 expect(crowd.onMapAttractorNotice).toHaveBeenCalledExactlyOnceWith(createPed.mock.results[0].value,trigger,true);
 expect(crowd.attractorQueues.size).toBe(0);
});

test('a named trigger with an unavailable brain still places an unassigned pedestrian',async()=>{
 const {crowd,createPed}=attractorPopulation(),[seat]=crowd.attractorsNear();
 const trigger={...seat,type:PED_ATTRACTOR.triggerScript,scriptName:'PCUSTOM'};
 crowd.attractorsNear=()=>[trigger];
 crowd.populationAllows=()=>createPed.mock.calls.length===0;
 crowd.onMapAttractorNotice=vi.fn(()=>false);
 expect(await crowd.spawnAtAttractor({x:0,y:0,z:0})).toBe(true);
 const ped=createPed.mock.results[0].value;
 expect(crowd.onMapAttractorNotice).toHaveBeenCalledExactlyOnceWith(ped,trigger,true);
 expect(ped.attract).toBeUndefined();
 expect(crowd.attractorQueues.size).toBe(0);
});

test.each([false,true])('a named effect does not filter civilian model selection (interior: %s)',async interior=>{
 const {crowd,createPed}=attractorPopulation(),[seat]=crowd.attractorsNear();
 const y=interior?1000:0,center={x:0,y,z:0};
 crowd.sim.player.position=center;
 crowd.catalog.pedModelStats=()=>({pedType:'CIVMALE'});
 crowd.roster.loaded=['civilian'];
 crowd.roster.choose=(_wearing:unknown,skip:(name:string)=>boolean)=>skip('civilian')?undefined:'civilian';
 crowd.attractorsNear=()=>[{...seat,scriptName:'COPSIT',position:[20,0,y]}];
 expect(await crowd.spawnAttractorBatch(center,1,interior?{area:1,policeStation:false,canPublish:()=>true}:undefined)).toBe(1);
 expect(createPed).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({modelRef:'civilian',officer:false}));
});

test('an interior attractor retries with a non-sunbather when model loading crosses the rain threshold',async()=>{
 const {crowd,createPed}=attractorPopulation(),[seat]=crowd.attractorsNear();
 const center={x:0,y:1000,z:0};
 let rain=.099;
 delete crowd.rainSkip;
 crowd.rain=()=>rain;
 crowd.catalog.pedModelStats=()=>({pedType:'CIVMALE'});
 crowd.catalog.sunbather=(model:string)=>model==='sunbather';
 crowd.catalog.character=vi.fn(async()=>({}));
 const roster=new ZonePedRoster([]);
 roster.slots.splice(0,2,'sunbather','civilian');
 crowd.roster=roster;
 crowd.seatedPopulation=()=>[{modelRef:'civilian'}];
 crowd.attractorsNear=()=>[{...seat,position:[20,0,1000]}];
 const random=vi.spyOn(Math,'random').mockReturnValue(0);
 try{
  const pending=crowd.spawnAttractorBatch(center,1,{area:1,policeStation:false,canPublish:()=>true});
  expect(crowd.catalog.character).toHaveBeenCalledExactlyOnceWith('sunbather');
  rain=.1;
  expect(await pending).toBe(1);
  expect(createPed).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({modelRef:'civilian'}));
 }finally{random.mockRestore();}
});

test('each placed entity gets one effect draw per pass before spawn eligibility is checked',async()=>{
 const {crowd,createPed}=attractorPopulation(),[seat]=crowd.attractorsNear();
 crowd.attractorsNear=()=>[
  {...seat,key:'disabled',entityKey:'first',flags:1},
  {...seat,key:'sibling',entityKey:'first'},
  {...seat,key:'other',entityKey:'second'},
 ];
 const random=vi.spyOn(Math,'random').mockReturnValue(0);
 try{
  expect(await crowd.spawnAtAttractor({x:0,y:0,z:0})).toBe(true);
  expect(createPed).toHaveBeenCalledOnce();
  expect([...crowd.attractorQueues.keys()]).toEqual(['other']);
 }finally{random.mockRestore();}
});

test('an entity with an eligible sibling is sampled again, up to twelve passes',async()=>{
 const {crowd,createPed}=attractorPopulation(),[seat]=crowd.attractorsNear();
 crowd.attractorsNear=()=>[{...seat,key:'disabled',entityKey:'first',flags:1},{...seat,entityKey:'first'}];
 const random=vi.spyOn(Math,'random').mockReturnValue(0);
 try{
  expect(await crowd.spawnAtAttractor({x:0,y:0,z:0})).toBe(false);
  expect(random).toHaveBeenCalledTimes(12);
  expect(createPed).not.toHaveBeenCalled();
 }finally{random.mockRestore();}
});

test('a lone free effect consumes its owner draw before it fails the time gate',async()=>{
 const {crowd,createPed}=attractorPopulation();
 crowd.sim.timeMinutes=20*60;
 const random=vi.spyOn(Math,'random').mockReturnValue(.5);
 try{
  expect(await crowd.spawnAtAttractor({x:0,y:0,z:0})).toBe(false);
  expect(random).toHaveBeenCalledTimes(12);
  expect(createPed).not.toHaveBeenCalled();
 }finally{random.mockRestore();}
});

test.each([false,true])('interior fills visit the next owner before resampling siblings (leave after first: %s)',async leaving=>{
 const {crowd,createPed}=attractorPopulation(),[seat]=crowd.attractorsNear();
 const near=vi.fn(()=>[
  {...seat,key:'first',entityKey:'owner-a',position:[20,0,1000]},
  {...seat,key:'sibling',entityKey:'owner-a',position:[21,0,1000]},
  {...seat,key:'second',entityKey:'owner-b',position:[22,0,1000]},
 ]);
 Object.assign(crowd,{attractorsNear:near,interiorCivilianModel:()=> 'civilian'});
 const random=vi.spyOn(Math,'random').mockReturnValue(0);
 try{
  const created=await crowd.spawnAttractorBatch({x:0,y:1000,z:0},2,{
   area:1,policeStation:false,canPublish:()=>!leaving||createPed.mock.calls.length===0,
  });
  expect(created).toBe(leaving?1:3);
  expect(near).toHaveBeenCalledOnce();
  expect([...crowd.attractorQueues.keys()]).toEqual(leaving?['first']:['first','second','sibling']);
 }finally{random.mockRestore();}
});

test.each([
 {attractors:0,civilians:1,station:false,expected:1,cops:0},
 {attractors:0,civilians:2,station:false,expected:0,cops:0},
 {attractors:0,civilians:2,station:true,expected:2,cops:2},
 {attractors:3,civilians:0,station:false,expected:28,cops:0},
])('interior fallback checks the civilian deficit and signed remainder ($expected placements)',async ({attractors,civilians,station,expected,cops})=>{
 const {crowd,createPed}=population();
 const spawnOfficer=vi.fn(async()=>1);
 Object.assign(crowd,{
  spawnAttractorBatch:async()=>attractors,interiorCivilianModel:()=> 'civilian',
  pedTargets:()=>({other:attractors?40:2,cops:8,dealers:8,gangs:8}),
  populationCounts:()=>({counted:{civilians:civilians+createPed.mock.calls.length,cops:0,dealers:0,gangs:0}}),
  copModel:()=> 'lapd1',spawnOfficer,
  });
 crowd.sim.world.castRay=()=>null;
 const random=vi.spyOn(Math,'random').mockReturnValue(.5);
 try{
  expect(await crowd.populateInterior({x:0,y:1000,z:0},1,2,station,()=>true)).toBe(expected);
  expect(spawnOfficer).toHaveBeenCalledTimes(cops);
  expect(createPed).toHaveBeenCalledTimes(expected-attractors-cops);
 }finally{random.mockRestore();}
});

test('interior fallback does not select even a station officer before the current zone is known',async()=>{
 const {crowd,createPed}=population();
 const copModel=vi.fn(()=> 'lapd1');
 Object.assign(crowd,{
  spawnAttractorBatch:async()=>0,pedZone:()=>undefined,
  pedTargets:()=>({other:4,cops:4,dealers:0,gangs:0}),copModel,
 });
 crowd.sim.world.castRay=()=>null;
 const random=vi.spyOn(Math,'random').mockReturnValue(.5);
 try{
  expect(await crowd.populateInterior({x:0,y:1000,z:0},1,1,true,()=>true)).toBe(0);
  expect(copModel).not.toHaveBeenCalled();
  expect(createPed).not.toHaveBeenCalled();
 }finally{random.mockRestore();}
});

test('outdoor attractor sweeps resume after each successful owner',async()=>{
 const {crowd,createPed}=attractorPopulation(),[seat]=crowd.attractorsNear();
 crowd.attractorsNear=()=>Array.from({length:13},(_,i)=>({...seat,key:`seat-${i}`,position:[20+i/4,0,0]}));
 expect(await crowd.spawnAttractorBatch({x:0,y:0,z:0},1)).toBe(12);
 expect(createPed).toHaveBeenCalledTimes(12);
 expect(crowd.attractorQueues.has('seat-12')).toBe(false);
});

test('an outdoor seat can generate a pedestrian without a nearby path node',async()=>{
 const {crowd,createPed}=attractorPopulation();
 crowd.nearestNode=()=>undefined;
 expect(await crowd.spawnAtAttractor({x:0,y:0,z:0})).toBe(true);
 const ped=createPed.mock.results[0].value;
 expect(createPed).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({node:undefined}));
 expect(crowd.attractorQueues.get('seat')?.peds).toEqual([ped.id]);
 expect(crowd.beginAttractor).toHaveBeenCalledWith(ped,'seat',PED_ATTRACTOR.seat,expect.any(Number),0);
});

test('an interior fallback keeps the jogger model but uses the normal gait',async()=>{
 const {crowd,createPed}=population();
 const setAnimGroup=vi.fn(()=>true);
 crowd.sim.world.castRay=()=>null;
 crowd.catalog.animGroupOf=()=> 'jogger';
 Object.assign(crowd,{
  pedTargets:()=>({other:3,cops:0,dealers:0,gangs:0}),interiorCivilianModel:()=> 'wmyjg',setAnimGroup,
 });
 expect(await crowd.populateInterior({x:0,y:1000,z:0},1,1,false,()=>true)).toBe(1);
 expect(createPed).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({modelRef:'wmyjg'}));
 expect(setAnimGroup).toHaveBeenCalledExactlyOnceWith(createPed.mock.results[0].value,'man');
});

test('ordinary interior spawning does not require the attractor occupation flag',async()=>{
 const {crowd,createPed}=attractorPopulation(),[seat]=crowd.attractorsNear();
 const center={x:0,y:1000,z:0};
 crowd.catalog.pedModelStats=()=>({pedType:'CIVMALE'});
 crowd.catalog.onFoot=()=>false;
 const roster=new ZonePedRoster([]);
 roster.slots[0]='civilian';
 crowd.roster=roster;
 crowd.catalog.modelNames=['civilian'];
 crowd.attractorsNear=()=>[{...seat,position:[20,0,1000]}];
 expect(await crowd.spawnAttractorBatch(center,1,{area:1,policeStation:false,canPublish:()=>true})).toBe(0);
 expect(createPed).not.toHaveBeenCalled();
 crowd.pedTargets=()=>({other:3,cops:0,dealers:0,gangs:0});
 crowd.sim.world.castRay=()=>null;
 expect(await crowd.populateInterior(center,1,1,false,()=>true)).toBe(1);
 expect(createPed).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({modelRef:'civilian'}));
});

test('a station officer sets the decision maker for the rest of the interior fill',async()=>{
 const {crowd,createPed}=attractorPopulation(),[seat]=crowd.attractorsNear();
 Object.assign(crowd,{
  attractorsNear:()=>[
   {...seat,key:'cop',scriptName:'COPSIT',position:[20,0,1000]},
   {...seat,key:'civilian',position:[21,0,1000]},
  ],
  copModel:()=> 'lapd1',interiorCivilianModel:()=> 'civilian',
 });
 crowd.catalog.onFoot=(model:string)=>model!=='lapd1';
 crowd.catalog.armedWith=async()=>undefined;
 const random=vi.spyOn(Math,'random').mockReturnValue(0);
 try{
  expect(await crowd.spawnAttractorBatch({x:0,y:1000,z:0},2,{
   area:1,policeStation:true,canPublish:()=>createPed.mock.calls.length<2,
  })).toBe(2);
  expect(createPed.mock.calls.map(([config])=>config)).toEqual([
   expect.objectContaining({officer:true,modelRef:'lapd1'}),
   expect.objectContaining({officer:false,modelRef:'civilian'}),
  ]);
  expect(createPed.mock.results.map(({value})=>value)).toEqual([
   expect.objectContaining({decisionMaker:1}),expect.objectContaining({decisionMaker:1}),
  ]);
  expect([...crowd.attractorQueues.keys()]).toEqual(['civilian']);
  expect(createPed.mock.results[0].value).toMatchObject({interiorWander:{retryAt:0}});
 }finally{random.mockRestore();}
});

test('a station effect with no script name still rolls for a cop but only admits a civilian',async()=>{
 const {crowd,createPed}=attractorPopulation(),[seat]=crowd.attractorsNear();
 const copModel=vi.fn(()=> 'lapd1');
 Object.assign(crowd,{
  attractorsNear:()=>[{...seat,scriptName:'',position:[20,0,1000]}],
  copModel,interiorCivilianModel:()=> 'civilian',
 });

 const random=vi.spyOn(Math,'random').mockReturnValue(.5);
 try{
  expect(await crowd.spawnAttractorBatch({x:0,y:1000,z:0},1,{area:1,policeStation:true,canPublish:()=>true})).toBe(1);
  expect(copModel).toHaveBeenCalledOnce();
  expect(createPed).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({officer:false,modelRef:'civilian'}));
 }finally{random.mockRestore();}
});

test.each([0,1])('station officer trigger admission at wanted level %s',async level=>{
 const {crowd,createPed}=attractorPopulation(),[seat]=crowd.attractorsNear(),notice=vi.fn();
 const effect={...seat,type:PED_ATTRACTOR.triggerScript,scriptName:'COPSIT',position:[20,0,1000]};
 Object.assign(crowd,{attractorsNear:()=>[effect],copModel:()=> 'lapd1',onMapAttractorNotice:notice,law:{level}});
 crowd.catalog.armedWith=async()=>undefined;
 const random=vi.spyOn(Math,'random').mockReturnValue(0);
 try{
  expect(await crowd.spawnAttractorBatch({x:0,y:1000,z:0},1,{
   area:1,policeStation:true,canPublish:()=>createPed.mock.calls.length===0,
  })).toBe(1);
  expect(notice).toHaveBeenCalledTimes(level===0?1:0);
  expect(crowd.attractorQueues.size).toBe(0);
 }finally{random.mockRestore();}
});

test('an attractor at the hidden limit may place a waiting pedestrian just outside the band',async()=>{
 const {crowd,createPed}=attractorPopulation(),[seat]=crowd.attractorsNear();
 crowd.attractorsNear=()=>[{...seat,type:PED_ATTRACTOR.stop,position:[25,0,0]}];
 crowd.attractorQueues.set('seat',{effect:crowd.attractorsNear()[0],hasEmptySlot:true,peds:[9],queueSize:1,nextSlot:()=>1,slotPosition:()=>[26,0,0],slotHeading:()=>0,register:vi.fn(),arrive:()=>[],atHead:()=>false});
 crowd.people.push({id:9,officer:false,actor:{player:{position:{x:25,y:0,z:0}}},attract:{key:'seat',phase:'stand',slot:0}});
 crowd.canSpawn=(point:{y:number})=>point.y===0;
 expect(await crowd.spawnAtAttractor({x:0,y:0,z:0})).toBe(true);
 expect(createPed.mock.calls[0][0]).toMatchObject({position:{x:26}});
});

test.each(['pedestrian','player'] as const)('a %s on the effect point blocks spawn even when the forward offset is clear',async occupant=>{
 const {crowd,createPed}=attractorPopulation(),[seat]=crowd.attractorsNear();
 const position={x:seat.position[0],y:seat.position[2]-1,z:-seat.position[1]};
 if(occupant==='player')crowd.sim.player.position=position;
 else crowd.people.push({id:9,officer:false,actor:{player:{position}}});
 expect(await crowd.spawnAtAttractor({x:0,y:0,z:0})).toBe(false);
 expect(createPed).not.toHaveBeenCalled();
});

test('a seated pedestrian is checked at its seat origin without the on-foot height lift',async()=>{
 const {crowd,createPed}=attractorPopulation(),[seat]=crowd.attractorsNear();
 const origin={x:seat.position[0],y:seat.position[2],z:-seat.position[1]};
 crowd.seatedPedOrigins=()=>[origin];
 expect(await crowd.spawnAtAttractor({x:0,y:0,z:0})).toBe(false);
 expect(createPed).not.toHaveBeenCalled();
 origin.y+=.016;
 expect(await crowd.spawnAtAttractor({x:0,y:0,z:0})).toBe(true);
});

test('a queue tail waiting in the wrong slot does not admit a new pedestrian',async()=>{
 const {crowd,createPed}=attractorPopulation(),[seat]=crowd.attractorsNear();
 crowd.attractorsNear=()=>[{...seat,type:PED_ATTRACTOR.stop}];
 const queue=new AttractorQueue(crowd.attractorsNear()[0]);
 for(const id of [8,9]){queue.register(id);queue.arrive(id);}
 crowd.attractorQueues.set('seat',queue);
 crowd.people.push({id:9,officer:false,actor:{player:{position:{x:10,y:0,z:0}}},attract:{key:'seat',phase:'wait',slot:2}});
 expect(await crowd.spawnAtAttractor({x:0,y:0,z:0})).toBe(false);
 expect(createPed).not.toHaveBeenCalled();
});

test('a disabled map seat does not generate a new pedestrian',async()=>{
 const {crowd,createPed}=attractorPopulation(),[seat]=crowd.attractorsNear();
 crowd.attractorsNear=()=>[{...seat,flags:1}];
 expect(await crowd.spawnAtAttractor({x:0,y:0,z:0})).toBe(false);
 expect(createPed).not.toHaveBeenCalled();
 expect(crowd.attractorQueues.size).toBe(0);
});

test.each(['enabled','disabled','removed','moved'] as const)('ambient spawn rechecks a script prop that becomes %s while loading',async change=>{
 const {crowd,createPed}=attractorPopulation(),[seat]=crowd.attractorsNear();
 const objectSeat={...seat,key:'script-seat',flags:1,objectHandle:60,enableDisabledAttractors:true};
 let effects=[objectSeat];
 crowd.attractorsNear=()=>[];
 crowd.spawnAttractorsNear=()=>effects;
 crowd.mapAttractorExists=()=>false;
 const pending=crowd.spawnAtAttractor({x:0,y:0,z:0});
 if(change==='disabled')effects=[{...objectSeat,enableDisabledAttractors:false}];
 if(change==='removed')effects=[];
 if(change==='moved')effects=[{...objectSeat,position:[100,0,0]}];
 expect(await pending).toBe(change==='enabled');
 expect(createPed).toHaveBeenCalledTimes(change==='enabled'?1:0);
});

test('startup also fills attractors outside the normal hidden creation band',async()=>{
 const {crowd,createPed}=attractorPopulation();
 crowd.initialPopulationPass=true;
 crowd.attractorsNear=()=>[{
  key:'steps',type:PED_ATTRACTOR.step,position:[35,0,0],forwardDir:[0,1,0],useDir:[0,1,0],queueDir:[1,0,0],
 }];
 expect(await crowd.spawnAtAttractor({x:0,y:0,z:0})).toBe(true);
 expect(createPed).toHaveBeenCalledWith(expect.objectContaining({position:expect.objectContaining({x:35})}));
});

test('event chases and script tasks retain their officers until the task releases them',()=>{
 const {crowd}=population(),cop=(x:number)=>({actor:{player:{position:{x,y:0,z:0}}},officer:true,health:100});
 const busy={...cop(2),chase:{seconds:30}},scripted={...cop(3),order:{kind:'followRoute'}},free=cop(9);
 crowd.people=[busy,scripted,free];crowd.pursuers=new Set();
 crowd.law={level:1,native:{maxCopsInPursuit:1}};
 crowd.stepPursuitRoster();
 expect([...crowd.pursuers]).toEqual([free]);
 expect(busy.chase.seconds).toBe(30);
 crowd.clearCopSeek(busy);
 crowd.stepPursuitRoster();
 expect([...crowd.pursuers]).toEqual([busy]);
});

test('pedestrian block culling preserves native north, boundary candidates and the vehicle prefix',()=>{
 const {crowd}=population();
 const nodes=Array.from({length:96},(_,n)=>({kind:n<29?'vehicle':'pedestrian',linkCount:1,
  position:[n<32?10:n<64?1000:25,120,0],switchedOff:n===31}));
 const bounds=[10,1000,25].map(x=>({min:[x,120,0],max:[x,120,0]}));
 const areas=new Map([[1,{vehicleCount:29,nodes,nodeBounds:bounds}]]);
 expect(crowd.spawnNodes(areas,{x:0,z:-120},10,25)).toEqual([nodes[29],nodes[30],...nodes.slice(64)]);
 expect(crowd.spawnNodes(areas,{x:0,z:120},10,25)).toEqual([]);
});

test('street spacing accounts for overpasses and pedestrians arriving while a model loads',async()=>{
 const {crowd,createPed}=startupPopulation(true,20);
 crowd.people=[{actor:{player:{position:{x:20,y:8,z:0}}}}];
 expect(crowd.nearStreetPed(20,0,0)).toBe(false);
 crowd.people=[];
 crowd.catalog.character=async()=>{
  crowd.people.push({actor:{player:{position:{x:21,y:0,z:0}}}});
  return {};
 };
 crowd.update(1000,1);
 await vi.waitFor(()=>expect(crowd.busy).toBe(false));
 expect(crowd.error).toBeUndefined();
 expect(crowd.people).toHaveLength(1);
 expect(createPed).not.toHaveBeenCalled();
});

test('an officer in another area cannot occupy the only active pursuit slot or shoot across an interior transition',()=>{
 const {crowd}=population(),cop=(x:number)=>({actor:{player:{position:{x,y:0,z:0}}},officer:true,health:100,outsideArea:false});
 const street=cop(1),inside=cop(10);
 crowd.people=[street,inside];crowd.pursuers=new Set([street]);
 crowd.law={level:1,native:{maxCopsInPursuit:1}};
 street.outsideArea=true;
 crowd.stepPursuitRoster();
 expect([...crowd.pursuers]).toEqual([inside]);
 expect(crowd.canJoinPursuit(street)).toBe(false);
 expect(crowd.nearStreetPed(1,0,0)).toBe(false);
 crowd.law.level=0;
 Object.assign(inside,{criminalTarget:street,gunFight:{shooting:true}});
 crowd.stepCopCriminalTask(inside);
 expect(inside).not.toHaveProperty('criminalTarget',street);
 expect((inside as any).gunFight).toBeUndefined();
});
