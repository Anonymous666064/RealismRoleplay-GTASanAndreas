import {test,expect} from 'vitest';
import {shouldPickNextRacingLink,steerRacingPath,type RacingLink} from '../src/vehicle/nativeRacingCarCtrl';
import {LANE_WIDTH,PATH_DIRECTION,RoadTrafficStandoff,physicsSteerLimit,findPathDirection,findSpeedMultiplier,forcedCarRouteRandom,initialLaneChangeCountdown,isThisAnAppropriateNode,laneChangeCountdown,lanePoint,nextLaneOnLink,oneWayLaneOffset,pickNextNodeRandomly,
 isRoadBarrierModel,ramPlayerCloseTarget,shouldPickNextNode,slowCarDownForBarriers,slowCarDownForCars,slowCarDownForOtherCar,slowCarDownForPeds,standoffApplies,steerFollowPath,steerHeadingForTarget,steerInEscort,weaveForTraffic,weaveObjectOffsets,testFrontBumperCrossing,testFrontCornersEnterRect,carAIJam,newCarAIJamState,tempActionPedals,makeWayForCarWithSiren,type NextCandidate,type TravelLink,type WeaveVehicle} from '../src/vehicle/nativeCarCtrl';

// A road running north (+y) with its link at the origin.
const north=(y=0,laneOffset=.5):TravelLink=>({position:{x:0,y},forward:{x:0,y:1},laneOffset,navigationId:y});
const car=(x:number,y:number,speed=0,heading={x:0,y:1})=>({position:{x,y},forward:heading,moveSpeed:{x:heading.x*speed,y:heading.y*speed,z:0},forward3:{x:heading.x,y:heading.y,z:0}});
const raceLink=(link:TravelLink):RacingLink=>({...link,sameLanes:1,oppositeLanes:1,width:0});

test('an escort limits speed correction to half brake and can brake fully when its station is close behind',()=>{
 const leader=car(3,5,.1),escort=car(0,0,.8);
 const steerTo=(station:{x:number;y:number})=>steerInEscort(escort,station,leader.forward,leader.moveSpeed);
 expect(steerTo(leader.position)).toMatchObject({accel:0,brake:.5,handbrake:false});
 expect(steerTo({x:3,y:-5})).toEqual({swerve:0,accel:0,brake:1,handbrake:false});
});

test('an escort recovering a station directly behind retains both native half-turn directions',()=>{
 for(const x of [1,-1]){
  const self=car(0,0,0,{x,y:0}),leader=car(-20*x,0,0,{x:-x,y:0});
  const weave=(target:number,forward:number)=>weaveForTraffic(target,forward,
   {position:{...self.position,z:0},moveSpeed:self.moveSpeed,halfWidth:1},{});
  for(const adjust of [undefined,weave]){
   const p=steerInEscort(self,leader.position,leader.forward,leader.moveSpeed,adjust);
   expect(p.swerve).toBe(-x*Math.fround(.7));
   expect(p.accel).toBe(Math.fround(.8));
  }
 }
});

test('an escort uses the station as placed in the world before testing the half-metre gap',()=>{
 const self=car(2300,-1660,0,{x:1,y:0}),leader=car(2300,-1660,.3,{x:1,y:0});
 // The smaller offset rounds to the boundary at this coordinate.
 const at=(x:number)=>steerInEscort(self,{x,y:-1660},leader.forward,leader.moveSpeed);
 expect(at(2300.50006)).toMatchObject({swerve:0,accel:0,brake:Math.fround(.1)});
 expect(at(2300.50013)).toMatchObject({swerve:0,accel:1,brake:0});
});

test('racing steers through the bend and scales cruise by the turn and distance',()=>{
 const current=raceLink(north(10)),next=raceLink({...north(20),position:{x:15,y:10},forward:{x:1,y:0}});
 const options={cruiseSpeed:40,stop:false,bicycle:false};
 const approaching=steerRacingPath(car(0,0,.25),[current,next],options);
 expect(approaching.accel).toBeCloseTo(.875);
 expect(approaching.swerve).toBeGreaterThan(.23);
 const fast=steerRacingPath(car(0,0,.4),[current,next],options);
 expect(fast.brake).toBeCloseTo(.1);
 expect(fast.swerve).toBeLessThan(-.2);
});

test('wide roads preserve racing cruise through a sweep and lower it for a sharp bend',()=>{
 const lanes={width:3,sameLanes:2,oppositeLanes:2};
 const current={...north(20),...lanes,laneOffset:oneWayLaneOffset(lanes)};
 const sweep={...current,position:{x:18,y:39},navigationId:1,sameLanes:3,oppositeLanes:1,
  forward:{x:Math.fround(77*Math.fround(.01)),y:Math.fround(64*Math.fround(.01))}};
 const corner={...current,position:{x:20,y:20},navigationId:1,forward:{x:1,y:0}};
 const driver=car(0,10,.2);
 const wideSweep=steerRacingPath(driver,[current,sweep],{cruiseSpeed:19,stop:false,bicycle:false});
 const wideCorner=steerRacingPath(driver,[current,corner],{cruiseSpeed:24,stop:false,bicycle:false});
 expect(wideSweep.accel).toBe(.875);
 expect(wideSweep.swerve).toBeCloseTo(-.4542149305343628,6);
 expect(wideCorner.accel).toBe(.15000009536743164);
 expect(wideCorner.swerve).toBeCloseTo(-.009999752044677734,6);
});

test('racing folds a short link into the next bend and uses the unsigned road width',()=>{
 const current=raceLink(north(20)),shortLink=raceLink(north(33));
 const lanes={width:-6,sameLanes:2,oppositeLanes:1};
 const corner={...lanes,position:{x:6,y:38},navigationId:38,laneOffset:oneWayLaneOffset(lanes),
  forward:{x:Math.fround(80*Math.fround(.01)),y:Math.fround(60*Math.fround(.01))}};
 const pedals=steerRacingPath(car(0,10,.2),[current,shortLink,corner],{cruiseSpeed:24,stop:false,bicycle:false});
 expect(pedals.accel).toBeCloseTo(.7030484676361084,6);
 expect(pedals.swerve).toBeCloseTo(.2637118101119995,6);
});

test('the racing link advance compares the float32 distance to eight units',()=>{
 const current={x:0,y:0},next={x:20,y:0};
 const justOutside={x:-7.999999523162842,y:.0027};
 expect(shouldPickNextRacingLink(justOutside,current,next,false)).toBe(false);
 expect(shouldPickNextRacingLink({x:-7.999,y:.0027},current,next,false)).toBe(true);
 expect(shouldPickNextRacingLink(justOutside,current,current,true)).toBe(true);
});

test('racing lifts the throttle at the steering limit and applies the bicycle braking rule',()=>{
 const links=[raceLink(north(20)),raceLink(north(40))] as const;
 const options={cruiseSpeed:24,stop:false,bicycle:false,weave:(aim:number)=>aim+1.2};
 const clipped=steerRacingPath(car(0,0,.25),links,options);
 expect(clipped).toMatchObject({swerve:Math.fround(Math.fround(.9)-.25),accel:0,brake:0,handbrake:false});
 expect(steerRacingPath(car(0,0,.1),links,options).accel).toBe(1);
 expect(steerRacingPath(car(0,0,.8),links,{...options,bicycle:true}).brake).toBe(1);
});

test('only bicycles request a pedal burst above three AI speed units',()=>{
 const bicycle={...car(0,0),bicycle:true},target={x:0,y:70},current=north(20,0),next=north(40,0);
 const route=[raceLink(current),raceLink(next)] as const;
 for(const cruiseSpeed of [3,4]){
  const options={cruiseSpeed,trafficSpeed:cruiseSpeed,stop:false,bicycle:true};
  expect(steerHeadingForTarget(bicycle,target,cruiseSpeed).bmxPedalBurst).toBe(cruiseSpeed>3?10:undefined);
  expect(steerFollowPath(bicycle,current,0,next,options).bmxPedalBurst).toBe(cruiseSpeed>3?10:undefined);
  expect(steerRacingPath(bicycle,route,options).bmxPedalBurst).toBe(cruiseSpeed>3?15:undefined);
  expect(steerRacingPath(bicycle,route,{...options,stop:true}).bmxPedalBurst).toBeUndefined();
  expect(steerRacingPath(bicycle,route,{...options,bicycle:false}).bmxPedalBurst).toBeUndefined();
 }
 const fastBike={...car(0,0,.25),bicycle:true};
 expect(steerRacingPath(fastBike,route,{cruiseSpeed:40,stop:false,bicycle:true,weave:aim=>aim+1.2}).bmxPedalBurst).toBeUndefined();
});

test('a rammer turns in based on relative speed, and leads an opposing car by its velocity',()=>{
 const self={position:{x:1.8,y:-3},forward:{x:0,y:1,z:0},halfWidth:1,moveSpeed:{x:0,y:.3,z:0}};
 const suspect={forward:self.forward,right:{x:1,y:0},halfWidth:1,moveSpeed:self.moveSpeed};
 const input={seed:3,car:self,player:{x:0,y:0}};
 expect(ramPlayerCloseTarget({...input,playerVehicle:suspect})).toEqual({target:{x:1.8,y:0},turn:undefined});
 expect(ramPlayerCloseTarget({...input,playerVehicle:{...suspect,moveSpeed:{x:0,y:.1,z:0}}}).turn).toBe('left');
 const headOn=ramPlayerCloseTarget({...input,seed:128,playerVehicle:{...suspect,forward:{x:0,y:-1,z:0},moveSpeed:{x:0,y:-.3,z:0}}});
 expect(headOn.target).toEqual({x:0,y:-.006});
});

test('lanes sit to the right of travel: half a lane on two-way roads, spread about the line on one-way roads',()=>{
 expect(oneWayLaneOffset({sameLanes:1,oppositeLanes:1})).toBe(.5);
 // A two-way link's width (sixteenths) pushes its first lane out by the width over a 5.4 lane, read unsigned.
 expect(oneWayLaneOffset({sameLanes:1,oppositeLanes:1,width:4})).toBeCloseTo(.5+64/86.4,5);
 expect(oneWayLaneOffset({sameLanes:1,oppositeLanes:1,width:-1})).toBeCloseTo(.5+240/86.4,5);
 expect(oneWayLaneOffset({sameLanes:2,oppositeLanes:0})).toBe(-.5);
 expect(oneWayLaneOffset({sameLanes:0,oppositeLanes:3})).toBe(-1);
 expect(lanePoint(north(),0)).toEqual({x:LANE_WIDTH/2,y:0});
 expect(lanePoint(north(),1)).toEqual({x:LANE_WIDTH*1.5,y:0});
 // Travelling south, right is west.
 expect(lanePoint({...north(),forward:{x:0,y:-1}},0).x).toBeCloseTo(-LANE_WIDTH/2);
});

test('FindMaxSteerAngle, FindSpeedMultiplier and FindPathDirection',()=>{
 expect([0,.3,.8].map(v=>physicsSteerLimit(Math.fround(v)))).toEqual([Math.fround(.7),Math.fround(.9)-Math.fround(.3),Math.fround(.2)]);
 expect(findSpeedMultiplier(.3,.4,1.2,.4)).toBe(1);
 expect(findSpeedMultiplier(.8,.4,1.2,.4)).toBeCloseTo(.7);
 expect(findSpeedMultiplier(2,.4,1.2,.4)).toBe(.4);
 const prev={x:0,y:-10},cur={x:0,y:0};
 expect(findPathDirection(prev,cur,{x:0,y:10})).toBe(PATH_DIRECTION.STRAIGHT);
 expect(findPathDirection(prev,cur,{x:-10,y:0})).toBe(PATH_DIRECTION.LEFT);
 expect(findPathDirection(prev,cur,{x:10,y:0})).toBe(PATH_DIRECTION.RIGHT);
 // iOS splits at a cosine of 0.4: a 60-degree bend is straight on, a 70-degree one a turn; past 107.5 it is sharp.
 const bend=(deg:number)=>({x:-Math.sin(deg*Math.PI/180)*10,y:Math.cos(deg*Math.PI/180)*10});
 expect(findPathDirection(prev,cur,bend(60))).toBe(PATH_DIRECTION.STRAIGHT);expect(findPathDirection(prev,cur,bend(70))).toBe(PATH_DIRECTION.LEFT);
 const out={sharp:false};expect(findPathDirection(prev,cur,bend(-110),out)).toBe(PATH_DIRECTION.RIGHT);expect(out.sharp).toBe(true);
 findPathDirection(prev,cur,bend(100),out);expect(out.sharp).toBe(false);
 // A dead reverse counts as right.
 expect(findPathDirection(prev,cur,{x:0,y:-10})).toBe(PATH_DIRECTION.RIGHT);
});

test('a car picks its next node near the lane point, or once past it',()=>{
 const current=north(0),next=north(30);
 expect(shouldPickNextNode(car(2.7,-20),current,0,next,0)).toBe(false);
 expect(shouldPickNextNode(car(2.7,-4),current,0,next,0)).toBe(true);
 expect(shouldPickNextNode(car(2.7,6),current,0,next,0)).toBe(true);
 // After a U-turn the next link is the current one, turned round: the car picks again at once.
 const back={...current,forward:{x:0,y:-1}};
 expect(shouldPickNextNode(car(2.7,-20),current,0,back,0)).toBe(true);
 // Distinct navigation links can have the same compressed position.
 expect(shouldPickNextNode(car(2.7,-20),current,0,{...back,navigationId:1024},0)).toBe(false);
});

test('node handoff uses the float32 distance cutoff and the BMX lane offset',()=>{
 const current=north(0,0),next=north(30,0);
 expect(shouldPickNextNode(car(0,-4.9999999),current,0,next,0)).toBe(false);
 expect(shouldPickNextNode(car(0,-4.999999),current,0,next,0)).toBe(true);
 const rider=car(6,-1);
 expect(shouldPickNextNode(rider,current,0,next,0)).toBe(false);
 expect(shouldPickNextNode({...rider,bicycle:true},current,0,next,0)).toBe(true);
});

test('a BMX targets the offset lane until it advances to a new link',()=>{
 const current=north(30,0),next=north(60,0),rider={...car(1.458,0),bicycle:true};
 const options={cruiseSpeed:12,trafficSpeed:12,stop:false};
 expect(steerFollowPath(rider,current,0,next,options).swerve).toBeCloseTo(0,6);
 expect(steerFollowPath(rider,current,0,next,{...options,advanced:true}).swerve).toBeGreaterThan(.07);
});

test('FollowPath steers towards the lane and cruises at the cruise speed on a straight road',()=>{
 const current=north(30),next=north(60);
 // Left of its lane: steer right (negative), capped at 0.7 while slow.
 const slow=steerFollowPath(car(-3,0),current,0,next,{cruiseSpeed:12,trafficSpeed:12,stop:false});
 expect(slow.swerve).toBeLessThan(0);expect(slow.accel).toBeCloseTo(1);expect(slow.brake).toBe(0);
 // At 0.2 units per frame (12 CarAI) in its lane: no correction and no pedal.
 const cruising=steerFollowPath(car(LANE_WIDTH/2,0,.2),current,0,next,{cruiseSpeed:12,trafficSpeed:12,stop:false});
 expect(Math.abs(cruising.swerve)).toBeLessThan(1e-9);expect(cruising.accel).toBeCloseTo(0);expect(cruising.brake).toBeCloseTo(0);
 // FindMaxSteerAngle alone limits it: 0.9 − 0.5 at 0.5 units per frame (iOS has no further 0.2 cap above 0.45).
 const fast=steerFollowPath(car(-8,0,.5),current,0,next,{cruiseSpeed:30,trafficSpeed:30,stop:false});
 expect(fast.swerve).toBeCloseTo(-.4);
 // Over speed, the brake is min(0.5, −difference / 12) (iOS 0x10019a584; Vice City's −difference × 0.05).
 const over=steerFollowPath(car(LANE_WIDTH/2,0,.3),current,0,next,{cruiseSpeed:12,trafficSpeed:6,stop:false});
 expect(over.accel).toBe(0);expect(over.brake).toBeCloseTo(Math.min(.5,(.3*60-6)/12),6);
 // A red light stops the car: a target of zero brakes fully.
 const red=steerFollowPath(car(LANE_WIDTH/2,0,.2),current,0,next,{cruiseSpeed:12,trafficSpeed:12,stop:true});
 expect(red.accel).toBe(0);expect(red.brake).toBe(1);
});

test('FollowPath retains both float32 half-turns when the car faces away from the lane',()=>{
 const east={x:1,y:0},west={x:-1,y:0};
 const options={cruiseSpeed:8,trafficSpeed:8,stop:false};
 const left={...north(0,0),forward:west},right={...left,forward:east};
 const westbound=steerFollowPath(car(8,0,0,east),left,0,{...left,position:{x:-80,y:0},navigationId:1},options);
 const eastbound=steerFollowPath(car(-8,0,0,west),right,0,{...right,position:{x:80,y:0},navigationId:1},options);
 expect(westbound).toEqual({swerve:-Math.fround(.7),accel:Math.fround(.8),brake:0,handbrake:false});
 expect(eastbound).toEqual({...westbound,swerve:Math.fround(.7)});

 const limit=steerFollowPath(car(8,0,.7,east),left,0,{...left,position:{x:-80,y:0},navigationId:1},options);
 const faster=steerFollowPath(car(8,0,.71,east),left,0,{...left,position:{x:-80,y:0},navigationId:1},options);
 expect(limit.swerve).toBe(-Math.fround(Math.fround(.9)-Math.fround(.7)));
 expect(faster.swerve).toBe(-Math.fround(.2));
});

test('direct steering keeps the negative half-turn and brakes only above the float32 movement threshold',()=>{
 const east={x:1,y:0},target={x:-40,y:0};
 const atThreshold=steerHeadingForTarget(car(0,0,.3,east),target,20),above=steerHeadingForTarget(car(0,0,.30000004,east),target,20);
 expect(atThreshold.swerve).toBe(-Math.fround(Math.fround(.9)-Math.fround(.3)));
 expect(atThreshold.handbrake).toBe(false);
 expect(above.handbrake).toBe(true);
});

test('a turn onto the next link lowers the speed near the corner',()=>{
 const current=north(20),east:TravelLink={position:{x:20,y:30},forward:{x:1,y:0},laneOffset:.5,navigationId:30};
 const far=steerFollowPath(car(LANE_WIDTH/2,-30,.2),current,0,east,{cruiseSpeed:12,trafficSpeed:12,stop:false});
 const near=steerFollowPath(car(LANE_WIDTH/2,15,.2),current,0,east,{cruiseSpeed:12,trafficSpeed:12,stop:false});
 expect(far.brake).toBeCloseTo(0);expect(near.brake).toBeGreaterThan(0);
});

test('pedestrian weaving chooses a clear side with strict range and height limits',()=>{
 const native={position:{x:0,y:0,z:0},moveSpeed:{x:0,y:.2},halfWidth:1},north=Math.PI/2;
 const center={position:{x:0,y:5,z:0}};
 expect(weaveForTraffic(north,north,native,{peds:[center]})).toBeCloseTo(north+.32);
 expect(weaveForTraffic(north,north-.3,native,{peds:[center]})).toBeCloseTo(north-.32);
 const outside=[{position:{x:0,y:18,z:0}},{position:{x:0,y:5,z:-4}},{position:{x:0,y:.99,z:0}}];
 expect(weaveForTraffic(north,north,native,{peds:outside})).toBe(north);
 const west={position:{x:-10,y:-.1,z:0}};
 expect(weaveForTraffic(Math.PI,Math.PI,native,{peds:[west]})).toBeCloseTo(-Math.PI+Math.atan(.01)+1.6/Math.hypot(10,.1));
 expect(weaveForTraffic(north,north,native,{peds:[{position:{x:0,y:17.9,z:3.99}}]})).toBeGreaterThan(north);
});

test('objects clip around the pole base but their origin and up vector determine eligibility',()=>{
 const native={position:{x:0,y:0,z:0},moveSpeed:{x:0,y:0},halfWidth:1},north=Math.PI/2;
 const lamp={position:{x:-2.957,y:4.853,z:7.99},point:{x:0,y:5},upZ:1};
 const weave=(object:typeof lamp)=>weaveForTraffic(north,north,native,{objects:[object]});
 expect(weave(lamp)).toBeCloseTo(north+.27);
 expect(weave({...lamp,position:{...lamp.position,z:8}})).toBe(north);
 expect(weave({...lamp,position:{...lamp.position,y:12}})).toBe(north);
 expect(weave({...lamp,upZ:Math.fround(.9)})).toBe(north);
 expect(weave({...lamp,point:{x:0,y:.9}})).not.toBe(north);
 expect(weaveForTraffic(north,north,native,{peds:[{position:{x:0,y:5,z:0}}],objects:[{...lamp,point:{x:-1,y:5}}]})).toBeCloseTo(north-.32);
});

test('the object scan recognizes only the named poles or the IDE tree and palm types',()=>{
 expect(weaveObjectOffsets('TrafficLight1')).toEqual([Math.fround(2.957),Math.fround(.147)]);
 expect(weaveObjectOffsets('veg_tree',0x2000|0x80)).toEqual([0,0]);
 expect(weaveObjectOffsets('veg_palm',0x4000|0x80)).toEqual([0,0]);
 expect(weaveObjectOffsets('mtraffic1')).toBeUndefined();
 expect(weaveObjectOffsets('garage_door',0x800)).toBeUndefined();
 expect(weaveObjectOffsets('tag',0x100000|0x2000)).toBeUndefined();
});

const weaveCar=(x:number,y:number,moveSpeed={x:0,y:0},width=1):WeaveVehicle=>({
 position:{x,y,z:0},centre:{x,y},forward:{x:0,y:1},right:{x:1,y:0},moveSpeed,
 boundsMin:{x:-width,y:-2},boundsMax:{x:width,y:2},collision:true,
});
test('weaving sweeps the facing edges at relative speed in six-degree steps',()=>{
 const driver={},obstacle={},north=Math.PI/2,own=weaveCar(0,0,{x:0,y:.2});
 const steer=(other:WeaveVehicle)=>weaveForTraffic(north,north,{...own,halfWidth:1},
  {vehicles:new Map([[driver,own],[obstacle,other]])},{vehicle:driver,ignorePeds:true})-north;
 const step=Math.PI/30;
 expect(steer(weaveCar(1,10))).toBeCloseTo(2*step,6);
 expect(steer(weaveCar(-1,10))).toBeCloseTo(-2*step,6);
 expect(steer(weaveCar(1,10,{x:0,y:.2}))).toBe(0);
 expect(steer(weaveCar(-7,10,{x:.1,y:0}))).toBeCloseTo(-2*step,6);
 expect(steer(weaveCar(-7,10,{x:-.1,y:0}))).toBe(0);
 expect(steer(weaveCar(0,10,{x:0,y:0},2))).toBeCloseTo(4*step,6);
 expect(steer(weaveCar(0,10))).toBeCloseTo(8*step,6);
 const asymmetric={...weaveCar(3,10),boundsMin:{x:-.7,y:-3},boundsMax:{x:1.2,y:1}};
 expect(steer(asymmetric)).toBe(0);
 expect(steer({...asymmetric,forward:{x:1,y:0},right:{x:0,y:-1}})).toBeCloseTo(2*step,6);
});

test('vehicle weaving gates by the world bound centre, height and mission exclusions',()=>{
 const driver={},obstacle={},north=Math.PI/2,own=weaveCar(0,0,{x:0,y:.2}),parked=weaveCar(1,10);
 const steer=(other:WeaveVehicle,o:{ignorePlayer?:boolean;ignoreVehicle?:object}={})=>
  weaveForTraffic(north,north,{...own,halfWidth:1},{vehicles:new Map([[driver,own],[obstacle,other]])},{vehicle:driver,...o});
 expect(steer(parked)).not.toBe(north);
 expect(steer({...parked,centre:{x:1,y:18}})).toBe(north);
 expect(steer({...parked,position:{...parked.position,z:8}})).toBe(north);
 expect(steer(weaveCar(0,-5))).toBe(north);
 expect(steer({...parked,collision:false})).toBe(north);
 expect(steer({...parked,escortTarget:driver})).toBe(north);
 expect(steer({...parked,player:true},{ignorePlayer:true})).toBe(north);
 expect(steer(parked,{ignoreVehicle:obstacle})).toBe(north);
});

test('the weave changes road steering and close handbrake, without reducing cruise for the detour',()=>{
 const self=car(LANE_WIDTH/2,0,.35),goal={x:self.position.x,y:30};
 const weave=(target:number,forward:number)=>weaveForTraffic(target,forward,
  {position:{...self.position,z:0},moveSpeed:self.moveSpeed,halfWidth:1},{peds:[{position:{...self.position,y:2,z:0}}]});
 const capped=Math.fround(Math.fround(.9)-Math.fround(.35));
 expect(steerHeadingForTarget(self,goal,22,weave)).toMatchObject({swerve:capped,handbrake:true});
 const options={cruiseSpeed:22,trafficSpeed:22,stop:false};
 const direct=steerFollowPath(self,north(30),0,north(60),options),around=steerFollowPath(self,north(30),0,north(60),{...options,weave});
 expect(around).toEqual({...direct,swerve:capped});
 expect(steerHeadingForTarget(self,goal,22,weave).accel).toBeCloseTo(.1,5);
});

const candidate=(x:number,y:number,o:Partial<NextCandidate<string>>={}):NextCandidate<string>=>({value:`${x},${y}`,node:{x,y},uTurn:false,deadEnd:false,switchedOff:false,lanes:1,oppositeLanes:1,...o});
const junction={deadEnd:false,switchedOff:false};
test('PickNextNodeRandomly avoids U-turns, dead ends and wrong-way roads, and falls back to turning round',()=>{
 const base={previous:{x:0,y:-10},current:{x:0,y:0},lanesOnCurrent:1,onOneWayRoad:false,nextLane:0,junction,previousSwitchedOff:false};
 const back=candidate(0,-10,{uTurn:true}),dead=candidate(-10,0,{deadEnd:true}),wrongWay=candidate(10,0,{lanes:0}),ahead=candidate(0,10);
 expect(pickNextNodeRandomly({...base,candidates:[back,dead,wrongWay,ahead],random:()=>0}).choice).toBe(ahead);
 // Pass 2 takes a dead end; pass 3 a switched-off road; the U-turn only when no link has lanes the car's way.
 expect(pickNextNodeRandomly({...base,candidates:[back,dead],random:()=>0}).choice).toBe(dead);
 const off=candidate(10,0,{switchedOff:true});
 expect(pickNextNodeRandomly({...base,candidates:[back,off],random:()=>0})).toEqual({choice:off,uTurn:false});
 expect(pickNextNodeRandomly({...base,candidates:[back,wrongWay],random:()=>0})).toEqual({choice:back,uTurn:true});
});

test('PickNextNodeRandomly walks the links once from a drawn start in a drawn direction',()=>{
 const base={previous:{x:0,y:-10},current:{x:0,y:0},lanesOnCurrent:1,onOneWayRoad:false,nextLane:0,junction,previousSwitchedOff:false};
 const a=candidate(0,10),b=candidate(-10,0),c=candidate(10,0),d=candidate(1,10);
 // One lane: straight on and both turns are allowed, so the first link walked wins.
 const draws=(start:number,onwards:number)=>{const q=[start,onwards];return (count:number)=>q.shift()!%count;};
 expect(pickNextNodeRandomly({...base,candidates:[a,b,c,d],random:draws(2,1)}).choice).toBe(c);
 expect(pickNextNodeRandomly({...base,candidates:[a,b,c,d],random:draws(1,1)}).choice).toBe(b);
 // Walking down from the start: 1, 0, 3, 2.
 const blockedB={...b,deadEnd:true},blockedA={...a,deadEnd:true};
 expect(pickNextNodeRandomly({...base,candidates:[blockedA,blockedB,c,d],random:draws(1,0)}).choice).toBe(d);
 // A ThisVehicleShouldTryNotToTurn model takes only straight on in the first pass.
 expect(pickNextNodeRandomly({...base,candidates:[a,b,c,d],random:draws(1,1),vehicle:{tryNotToTurn:true}}).choice).toBe(d);
 // In the middle lane of three only straight on is allowed; a car on rails refuses a sharp turn.
 const three={...base,lanesOnCurrent:3,nextLane:1};
 expect(pickNextNodeRandomly({...three,candidates:[b,c,a],random:draws(0,1)}).choice).toBe(a);
 const sharp=candidate(10,-5);
 expect(pickNextNodeRandomly({...base,candidates:[sharp,c],random:draws(0,1),vehicle:{onRails:true}}).choice).toBe(c);
 expect(pickNextNodeRandomly({...base,candidates:[sharp,c],random:draws(0,1)}).choice).toBe(sharp);
});

test('seeded junctions use the PC draws and walk across unloaded slots in the original order',()=>{
 const left=candidate(-10,0),back=candidate(0,-10,{uTurn:true}),right=candidate(10,0);
 const base={previous:{x:0,y:-10},current:{x:0,y:0},lanesOnCurrent:1,onOneWayRoad:false,nextLane:0,junction,
  previousSwitchedOff:false,candidates:[left,back,right],random:()=>0};
 // Both seeds start at the blocked middle link, then choose opposite directions.
 expect(pickNextNodeRandomly({...base,seededRandom:forcedCarRouteRandom(6)}).choice).toBe(right);
 expect(pickNextNodeRandomly({...base,seededRandom:forcedCarRouteRandom(7)}).choice).toBe(left);
 // Seed 1 draws 41, so it starts at slot 1 of 4, skips the unavailable link and walks back to slot 0.
 expect(pickNextNodeRandomly({...base,candidates:[left,undefined,right,back],seededRandom:forcedCarRouteRandom(1)}).choice).toBe(left);
});

test('IsThisAnAppropriateNode judges a candidate against the junction',()=>{
 const car={boundsMax:{x:1,y:2.4,z:1}};
 // A dead end or switched-off node is fine from a junction that is one; land to water is not (but for the Vortex).
 expect(isThisAnAppropriateNode(candidate(0,10,{deadEnd:true}),{...junction,deadEnd:true},car)).toBe(true);
 expect(isThisAnAppropriateNode(candidate(0,10,{switchedOff:true}),{...junction,switchedOff:true},car)).toBe(true);
 expect(isThisAnAppropriateNode(candidate(0,10,{water:true}),junction,car)).toBe(false);
 expect(isThisAnAppropriateNode(candidate(0,10,{water:true}),junction,{...car,vortex:true})).toBe(true);
 // Behaviour types 5 and 10 are for tall vehicles and 8 and 9 are for small ones.
 expect(isThisAnAppropriateNode(candidate(0,10,{behaviour:10}),junction,car)).toBe(false);
 expect(isThisAnAppropriateNode(candidate(0,10,{behaviour:10}),junction,{boundsMax:{x:1.3,y:4,z:2.2}})).toBe(true);
 expect(isThisAnAppropriateNode(candidate(0,10,{behaviour:9}),junction,car)).toBe(true);
 expect(isThisAnAppropriateNode(candidate(0,10,{behaviour:9}),junction,{boundsMax:{x:1.3,y:4.5,z:1}})).toBe(false);
 expect(isThisAnAppropriateNode(candidate(0,10,{behaviour:1}),junction,car)).toBe(false);
 const stall=candidate(0,10,{behaviour:2,deadEnd:true,switchedOff:true,parking:{available:true,approachSide:true}});
 expect(isThisAnAppropriateNode(stall,junction,car)).toBe(true);
 expect(isThisAnAppropriateNode({...stall,parking:{available:false,approachSide:true}},junction,car)).toBe(false);
 expect(isThisAnAppropriateNode({...stall,parking:{available:true,approachSide:false}},junction,car)).toBe(false);
 expect(isThisAnAppropriateNode({...stall,lanes:0,parking:{available:true,approachSide:false}},junction,car)).toBe(true);
 // Don't-wander nodes keep out only a mission car cruising.
 expect(isThisAnAppropriateNode(candidate(0,10,{dontWander:true}),junction,car)).toBe(true);
 expect(isThisAnAppropriateNode(candidate(0,10,{dontWander:true}),junction,{...car,missionCruiser:true})).toBe(false);
});

test('the lane-change countdown moves a lane every 4 to 7 long segments',()=>{
 expect(initialLaneChangeCountdown(()=>0x7fffffff)).toBe(9);expect(initialLaneChangeCountdown(()=>0)).toBe(2);
 // A segment of 16 or less leaves it; a longer one counts down, and at 0 a low CRT draw moves the car outwards.
 expect(laneChangeCountdown(3,16,()=>0)).toEqual({countdown:3,change:false,right:false});
 expect(laneChangeCountdown(3,17,()=>0)).toEqual({countdown:2,change:false,right:false});
 const q=[2,16];expect(laneChangeCountdown(1,17,()=>q.shift()!)).toEqual({countdown:6,change:true,right:true});
 const high=[2,0x3fff];expect(laneChangeCountdown(1,17,()=>high.shift()!)).toEqual({countdown:6,change:true,right:false});
 expect(nextLaneOnLink(0,2,true,true)).toBe(1);expect(nextLaneOnLink(0,2,true,false)).toBe(0);expect(nextLaneOnLink(1,1,false,false)).toBe(0);
 // bStayInSlowLane: the outermost lane whatever the draw; a link with no lanes gives lane 0.
 expect(nextLaneOnLink(0,3,true,false,true)).toBe(2);expect(nextLaneOnLink(2,2,false,false,true)).toBe(1);expect(nextLaneOnLink(1,0,false,false)).toBe(0);
 // bStayInFastLane forces lane 0, ahead of bStayInSlowLane (iOS PickNextNodeRandomly).
 expect(nextLaneOnLink(2,3,true,true,false,true)).toBe(0);expect(nextLaneOnLink(1,3,false,false,true,true)).toBe(0);
});

test('the iOS moving-rect tests: corners across the front bumper, and the front corners into the other box',()=>{
 const rect=(x:number,y:number)=>({position:{x,y},front:2.4,back:2.4,halfWidth:1}),north={x:0,y:1};
 // A stopped car 8 ahead, half a unit over: its rear-left corner crosses the bumper 3.2 into the 12-unit closing.
 expect(testFrontBumperCrossing(rect(.5,8),rect(0,0),{x:0,y:-12},north,north)).toBeCloseTo(3.2/12);
 // Squarely ahead its corners run along the bumper's ends, which do not count; nor does a corner beside the car.
 expect(testFrontBumperCrossing(rect(0,8),rect(0,0),{x:0,y:-12},north,north)).toBe(1);
 expect(testFrontBumperCrossing(rect(3,0),rect(0,0),{x:-3,y:0},north,north)).toBe(1);
 // The front corners' slab test: the nose reaches the stopped car's tail 3.2 into the closing.
 expect(testFrontCornersEnterRect(rect(0,0),rect(0,8),{x:0,y:12},north,north)).toBeCloseTo(3.2/12);
 // Only the front corners are tested: backing onto a car behind, they reach its box 8 into the move, where Vice
 // City's rear corners would at 3.2.
 expect(testFrontCornersEnterRect(rect(0,0),rect(0,-8),{x:0,y:-12},north,north)).toBeCloseTo(8/12);
});

test('SlowCarDownForOtherCar crawls within 3 units of contact and stops within 1',()=>{
 const rect=(x:number,y:number)=>({position:{x,y},front:2.4,back:2.4,halfWidth:1});
 const car={...rect(0,0),forward:{x:0,y:1}},stopped=(x:number,y:number)=>({...rect(x,y),forward:{x:0,y:1},moveSpeed:{x:0,y:0}});
 const at8=slowCarDownForOtherCar(car,stopped(0,8),12,12)!;
 expect(at8.speed).toBeCloseTo((3.2/12-.2)*.7692308*12);expect(at8.proximity).toBeCloseTo((3.2/12-.2)*.7692308);
 expect(slowCarDownForOtherCar(car,stopped(0,6.5),12,12)!.speed).toBe(1);
 expect(slowCarDownForOtherCar(car,stopped(0,6.5),.5,12)!.speed).toBe(.5);
 expect(slowCarDownForOtherCar(car,stopped(0,5.5),12,12)!.speed).toBe(0);
 // With no contact projected any vehicle ahead still caps the speed at (1 − 0.2) / 1.3 of curSpeed; one behind is
 // no concern.
 expect(slowCarDownForOtherCar(car,stopped(6,8),12,12)!.speed).toBeCloseTo(.8/1.3*12);
 expect(slowCarDownForOtherCar(car,stopped(0,-8),12,12)).toBeUndefined();
});

test('convoy cars skip one another in the braking scan and still brake for ordinary traffic',()=>{
 const view=(y:number,partOfConvoy:boolean)=>({partOfConvoy,position:{x:0,y,z:0},centre:{x:0,y,z:0},forward:{x:0,y:1,z:0},moveSpeed:{x:0,y:0},front:2.4,back:2.4,halfWidth:1});
 const driver=view(0,true),escort=view(5,true),traffic=view(5,false);
 expect(slowCarDownForCars(driver,[escort],12,12)).toEqual({speed:12,honk:false});
 expect(slowCarDownForCars(driver,[escort,traffic],12,12)).toEqual({speed:0,honk:true});
 expect(slowCarDownForCars(view(0,false),[escort],12,12)).toEqual({speed:0,honk:true});
});

test('SlowCarDownForCarsSectorList takes vehicles by their bound centre in the box and off the slope',()=>{
 const view=(x:number,y:number,z=0,cz=z)=>({position:{x,y,z},forward:{x:0,y:1,z:0},centre:{x,y,z:cz},moveSpeed:{x:0,y:0},front:2.4,back:2.4,halfWidth:1});
 const car=view(0,0);
 expect(slowCarDownForCars(car,[car,view(6,8)],12,12)).toEqual({speed:expect.closeTo(.8/1.3*12),honk:true});
 // Strictly inside ±14, under 10 above and 3 off the road's slope.
 expect(slowCarDownForCars(car,[view(0,14)],12,12)).toEqual({speed:12,honk:false});
 expect(slowCarDownForCars(car,[view(0,8,4)],12,12)).toEqual({speed:12,honk:false});
 const climbing={...car,forward:{x:0,y:.8,z:.6}};
 expect(slowCarDownForCars(climbing,[view(6,8,4)],12,12).honk).toBe(true);
 // The standoff hook sees each vehicle ahead.
 const seen:number[]=[];slowCarDownForCars(car,[view(6,8),view(0,-8)],12,12,(other,_p,speed)=>{seen.push(other.position.y);return speed;});
 expect(seen).toEqual([8]);
 expect(standoffApplies(.3,{now:20000,stillSince:4000,otherStillSince:0,forward:{x:0,y:1,z:0},otherForward:{x:0,y:-1,z:0}})).toBe(true);
 expect(standoffApplies(.3,{now:20000,stillSince:5000,otherStillSince:0,forward:{x:0,y:1,z:0},otherForward:{x:0,y:-1,z:0}})).toBe(false);
 expect(standoffApplies(.3,{now:20000,stillSince:0,otherStillSince:0,forward:{x:0,y:1,z:0},otherForward:{x:1,y:0,z:0}})).toBe(false);
 expect(standoffApplies(.5,{now:20000,stillSince:0,otherStillSince:0,forward:{x:0,y:1,z:0},otherForward:{x:0,y:-1,z:0}})).toBe(false);
});

test('a road standoff grants priority to one car across game-clock rollover and resets on movement',()=>{
 const tracker=new RoadTrafficStandoff();
 const view=(y:number,direction:number)=>({vehicle:{},position:{x:0,y,z:0},centre:{x:0,y,z:0},
  forward:{x:0,y:direction,z:0},moveSpeed:{x:0,y:0},front:2.4,back:2.4,halfWidth:1});
 const first=view(0,1),second=view(5,-1),started=0xfffffff0;
 tracker.observe(first.vehicle,first.moveSpeed,started);
 tracker.observe(second.vehicle,second.moveSpeed,started);
 expect(tracker.canProceed(first,second,.3,(started+15000)>>>0)).toBe(false);
 const now=(started+15001)>>>0;
 expect(tracker.canProceed(first,second,.3,now)).toBe(true);
 expect(tracker.canProceed(second,first,.3,now)).toBe(false);
 tracker.observe(second.vehicle,{x:0,y:-.06},now);
 expect(tracker.canProceed(first,second,.3,now)).toBe(false);
});

test('a pedestrian ahead slows the car to no less than 1, makes it wait within 4 and brake within 2.5',()=>{
 const c={position:{x:0,y:0,z:0},forward:{x:0,y:1,z:0},right:{x:1,y:0,z:0},moveSpeed:{x:0,y:.2,z:0},front:2.4,halfWidth:1};
 const ped=(x:number,y:number,z=0)=>({x,y,z});
 expect(slowCarDownForPeds(c,[ped(0,8)],12,12)).toEqual({speed:expect.closeTo((8-2.4-1)/13*12),honk:true,action:undefined});
 expect(slowCarDownForPeds(c,[ped(0,6)],12,12)).toEqual({speed:expect.closeTo(2.6/13*12),honk:true,action:'wait'});
 expect(slowCarDownForPeds(c,[ped(0,4.5)],12,12)).toEqual({speed:expect.closeTo(1.1/13*12),honk:true,action:'brake'});
 expect(slowCarDownForPeds(c,[ped(0,3)],12,12)).toEqual({speed:1,honk:true,action:'brake'});
 // The last ped in range sets the action.
 expect(slowCarDownForPeds(c,[ped(0,4.5),ped(.5,6)],12,12).action).toBe('wait');
 // Off to the side, beyond 13, off the slope, passed over, or with the car stopped dead: no concern.
 for(const p of [ped(3,8),ped(0,30),ped(0,8,5),{...ped(0,8),ignored:true}])expect(slowCarDownForPeds(c,[p],12,12)).toEqual({speed:12,honk:false,action:undefined});
 expect(slowCarDownForPeds({...c,moveSpeed:{x:0,y:0,z:0}},[ped(0,4)],12,12).honk).toBe(false);
 expect(slowCarDownForPeds(c,[ped(0,8,2)],12,12).honk).toBe(true);
 // A bike's width grows 1.6 times for each ped due within 4 s, over the list.
 const bike={...c,bike:true};
 expect(slowCarDownForPeds(bike,[ped(3,8)],12,12).honk).toBe(false);
 expect(slowCarDownForPeds(bike,[ped(3,8),ped(3,9)],12,12).honk).toBe(true);
});

test('the pedestrian scan uses strict sector bounds and signed forward reach, with an inclusive width',()=>{
 const car={position:{x:0,y:0,z:0},forward:{x:0,y:1,z:0},right:{x:1,y:0,z:0},moveSpeed:{x:0,y:.1,z:0},front:2,halfWidth:1};
 const scan=(y:number,x=0)=>slowCarDownForPeds(car,[{x,y,z:0}],20,20);
 expect(scan(13.99,1.5).honk).toBe(true);
 expect(scan(13.99,1.501).honk).toBe(false);
 expect(scan(14).honk).toBe(false);
 expect(scan(2).honk).toBe(false);
 expect(scan(4.5).action).toBe('wait');
 expect(scan(6).action).toBeUndefined();
 expect(slowCarDownForPeds({...car,moveSpeed:{x:0,y:.05,z:0}},[{x:0,y:12,z:0}],20,20).honk).toBe(false);
 expect(slowCarDownForPeds({...car,moveSpeed:{x:0,y:-1,z:0}},[{x:0,y:6,z:0}],20,20).honk).toBe(false);
});

test('the three road barrier models use the COL centre to enter the scan but the origin to cap speed',()=>{
 for(const name of ['DYN_ROADBARRIER_6','la_fuckcar1','LA_FUCKCAR2'])expect(isRoadBarrierModel(name)).toBe(true);
 for(const name of ['roadworkbarrier1','dyn_roadbarrier_5','trafficlight1'])expect(isRoadBarrierModel(name)).toBe(false);
 const car={position:{x:0,y:0,z:0},forward:{x:0,y:1,z:0},right:{x:1,y:0,z:0},halfWidth:1};
 const centre={x:0,y:9,z:0};
 const cap=(y:number,x=0,c=centre,speed=20)=>slowCarDownForBarriers(car,[{centre:c,position:{x,y,z:0},radius:1}],speed,20);
 expect(cap(17)).toBeCloseTo(60/13);
 expect(cap(17,0,centre,2)).toBe(2);
 expect(cap(6.99,1.99)).toBe(0);
 for(const [x,y] of [[0,0],[0,7],[0,20],[2,6]])expect(cap(y,x)).toBe(20);
 for(const c of [{x:-14,y:4,z:0},{x:0,y:14,z:0},{x:0,y:4,z:3}])expect(cap(6,0,c)).toBe(20);
 const uphill={...car,forward:{x:0,y:.8,z:.6},right:{x:.8,y:-.36,z:.48}};
 expect(slowCarDownForBarriers(uphill,[{centre:{x:0,y:6,z:4},position:{x:0,y:6,z:4},radius:1}],20,20)).toBeCloseTo((1-.2/13)*20);
 expect(slowCarDownForBarriers(uphill,[{centre:{x:0,y:13,z:10},position:{x:0,y:6,z:4},radius:1}],20,20)).toBe(20);
});

const jamInput={moveSpeed:{x:0,y:0},collisionAgeMs:0,seed:3,tempAction:false,style:0,createdBy:1 as const,
 shortRecoveryAllowed:true,cruising:true};
test('iOS traffic recovery requires recent contact and strictly exceeds the seeded wait',()=>{
 const run=(now:number,options:Partial<Parameters<typeof carAIJam>[1]>={})=>
  carAIJam(newCarAIJamState(0),{...jamInput,now,previousNow:now-1,...options});
 expect(run(21500)).toBeUndefined();
 expect(run(21501,{collisionAgeMs:500})).toEqual({action:'reverse',ms:700,horn:true,avoidCars:true});
 expect(run(21501,{collisionAgeMs:501})).toBeUndefined();
 expect(run(21501,{style:4,tempAction:true})).toBeUndefined();
 expect(run(21501,{style:4,moveSpeed:{x:.012,y:0}})).toBeUndefined();
 expect(run(21501,{shortRecoveryAllowed:false})).toBeUndefined();
 const state=newCarAIJamState(0);
 carAIJam(state,{...jamInput,now:5000,previousNow:4980,moveSpeed:{x:.06,y:0}});
 expect(state).toMatchObject({timeToStartMission:5000,timeSwitchedToRealPhysics:5000});
});

test('consecutive mission recoveries use 1500, 4000 and two steered 2500 ms reverses',()=>{
 const state=newCarAIJamState(10000);
 const run=(now:number,tempAction=false)=>carAIJam(state,{...jamInput,now,previousNow:now-1,
  createdBy:2,style:2,cruising:false,tempAction});
 expect(run(11000)).toBeUndefined();
 expect(run(11001)).toEqual({action:'reverse',ms:1500,horn:true,avoidCars:false});
 expect(run(12500,true)).toBeUndefined();
 expect(run(12502)).toMatchObject({action:'reverse',ms:4000});
 expect(run(16503)).toMatchObject({action:'reverseLeft',ms:2500});
 expect(run(19004)).toMatchObject({action:'reverseRight',ms:2500});
 expect(run(29004)).toMatchObject({action:'reverse',ms:1500});
 // TEMPACT_REVERSE mirrors the steer and backs at half gas, braking first while rolling forward.
 expect(tempActionPedals('reverse',500,{follow:{swerve:.3,accel:1,brake:0,handbrake:false},forwardSpeed:0})).toEqual({swerve:-.3,accel:-.5,brake:0,handbrake:false});
 expect(tempActionPedals('reverse',500,{follow:{swerve:.3,accel:1,brake:0,handbrake:false},forwardSpeed:.1})).toMatchObject({accel:0,brake:.5});
});

test('MakeWayForCarWithSiren: fast cars ahead in its line swerve and stop, cars facing it or coming towards it wait',()=>{
 const siren={position:{x:0,y:0,z:0},moveSpeed:{x:0,y:.5}};
 const car=(x:number,y:number,forward:{x:number;y:number},speed:number)=>({position:{x,y,z:0},moveSpeed:{x:forward.x*speed,y:forward.y*speed},forward});
 expect(makeWayForCarWithSiren(car(0,20,{x:0,y:1},.3),siren)).toEqual({action:'swerveStop',ms:2500});
 // Too slow (0.2 units per frame is under √0.05), or too far (45 × 0.5 + 40 units).
 expect(makeWayForCarWithSiren(car(0,20,{x:0,y:1},.2),siren)).toBeUndefined();
 expect(makeWayForCarWithSiren(car(0,70,{x:0,y:1},.3),siren)).toBeUndefined();
 // Oncoming in its line: the flipped swerve becomes a wait.
 expect(makeWayForCarWithSiren(car(0,20,{x:0,y:-1},.3),siren)).toEqual({action:'wait',ms:2500});
 // Off its line and heading towards it.
 expect(makeWayForCarWithSiren(car(20,10,{x:-1,y:0},.3),siren)).toEqual({action:'wait',ms:2000});
 expect(makeWayForCarWithSiren({...car(0,20,{x:0,y:1},.3),current:'swerveStop'},siren)).toBeUndefined();
 // Off its line, a car already waiting or braking is left to it.
 expect(makeWayForCarWithSiren({...car(20,10,{x:-1,y:0},.3),current:'brake'},siren)).toBeUndefined();
 // TEMPACT_SWIRVELEFT_STOP (iOS): 0.25 towards the kerb, the other way over the last 1250 ms, brake 0.001.
 expect(tempActionPedals('swerveStop',2000)).toEqual({swerve:-.25,accel:0,brake:.001,handbrake:false});
 expect(tempActionPedals('swerveStop',1200)).toEqual({swerve:.25,accel:0,brake:.001,handbrake:false});
});

test('the 30 s cruise rule can replace a short reverse and honors a closed bridge',()=>{
 const state={...newCarAIJamState(0),timeSwitchedToRealPhysics:9999};
 const both={...jamInput,now:40000,previousNow:39999,seed:8};
 expect(carAIJam({...state},both)).toEqual({action:'reverse',ms:400,horn:true,avoidCars:true});
 expect(carAIJam({...state},{...both,bridgeStop:true})).toMatchObject({action:'reverse',ms:700});
 expect(carAIJam({...state},{...both,cruising:false})).toMatchObject({action:'reverse',ms:1500});
 expect(carAIJam({...state},{...both,collisionAgeMs:2000})).toMatchObject({action:'reverse',ms:400,horn:false});
 expect(carAIJam({...state},{...both,collisionAgeMs:2000,seed:9})).toBeUndefined();
 expect(tempActionPedals('handbrakeStraight',1500)).toEqual({swerve:0,accel:0,brake:0,handbrake:true});
});

test('a cruise jam clock can cross the game millisecond wrap',()=>{
 const started=(7-30001)>>>0,state=newCarAIJamState(started);
 const recovery=carAIJam(state,{...jamInput,now:7,previousNow:6,seed:0,collisionAgeMs:501});
 expect(recovery).toEqual({action:'reverse',ms:400,horn:false,avoidCars:true});
 expect(state).toMatchObject({timeToStartMission:2007,timeSwitchedToRealPhysics:7});
});
