import {expect,test,vi} from 'vitest';
import {ScriptCarMissions,scriptTempActionPedals,TEMPACT} from '../src/simulation/ScriptCarMissions';
import type {WorldCar} from '../src/simulation/WorldCar';
import type {NavigationNode,PathArea,PathNode} from '../src/assets/pathNodes';
import type {WeaveVehicle} from '../src/vehicle/nativeCarCtrl';
import {WEATHER_REGION} from '../src/world/weatherRegion';
import * as trafficRoute from '../src/simulation/trafficRoute';

/** A car at a renderer point facing native north (-z), at rest. */
function car(x:number,z:number){
 const at={x,y:0,z};
 const c={randomSeed:0,disposed:false,wrecked:false,occupied:false,collisionAge:Infinity,autopilot:undefined as unknown,
  nativeBody:{boundsMax:{x:1,y:2.4,z:1}},honkAtPed:false,stoppedForLight:false,
  car:{body:{translation:()=>at,rotation:()=>({x:0,y:0,z:0,w:1}),linvel:()=>({x:0,y:0,z:-5}),angvel:()=>({x:0,y:0,z:0})}}};
 return {car:c as unknown as WorldCar,at,raw:c};
}

test('with no road route the car drives straight at the point and stops inside 3 units',()=>{
 const missions=new ScriptCarMissions(()=>undefined),{car:c,at,raw}=car(0,0);
 missions.gotoCoords(c,{x:0,y:0,z:-50},{cruise:20,style:0});
 expect(missions.mission(c)).toBe('gotoCoordsStraight');expect(missions.driving(c)).toBe(true);
 missions.step(1/50);
 const drive=raw.autopilot as {native:{gas:number;steerAngle:number}};
 expect(drive.native.gas).toBeGreaterThan(0);expect(Math.abs(drive.native.steerAngle)).toBeLessThan(.01);
 at.z=-47.5;missions.step(1/50);
 expect(missions.mission(c)).toBe('none');expect(missions.driving(c)).toBe(false);
 expect(raw.autopilot).toEqual({steering:0,throttle:0,brake:0,handbrake:false,native:{steerAngle:0,gas:0,brake:.5,handbrake:true}});
});

test('the accurate mission only clears inside 1 unit',()=>{
 const missions=new ScriptCarMissions(()=>undefined),{car:c,at}=car(0,0);
 missions.gotoCoords(c,{x:0,y:0,z:-50},{cruise:20,style:0,accurate:true});
 expect(missions.mission(c)).toBe('gotoCoordsStraightAccurate');
 at.z=-47.5;missions.step(1/50);expect(missions.mission(c)).toBe('gotoCoordsStraightAccurate');
 at.z=-49.5;missions.step(1/50);expect(missions.mission(c)).toBe('none');
});

function coordinateMissions(setup?:(area:PathArea)=>void,random?:()=>number){
 const nodes:PathNode[]=[12,-4,-19,-60].map((y,id)=>({address:{area:0,node:id},position:[0,y,0],kind:'vehicle',
  baseLink:id===0?0:2*id-1,linkCount:id===0||id===3?1:2,width:5,floodFill:0,flags:0,deadEnd:false,
  switchedOff:false,switchedOffOriginal:false,water:false,dontWander:false,spawnProbability:15,behaviour:0}));
 const area:PathArea={area:0,nodes,vehicleCount:4,pedestrianCount:0,linkCount:6,
  navigation:[{position:[0,0],attachedTo:nodes[1].address,direction:[0,1],width:5,sameLanes:1,oppositeLanes:1,
   trafficLightDirection:false,trafficLightState:0,bridgeLights:false,flags:0}],
  links:[1,0,2,1,3,2].map(n=>nodes[n].address),navigationLinks:Array.from({length:6},()=>({area:0,node:0})),
  lengths:new Uint8Array([16,16,15,15,41,41]),intersections:new Uint8Array(6),bytesRead:0};
 setup?.(area);
 const paths={areas:new Map([[0,area]]),loadAround:async()=>{}};
 return new ScriptCarMissions(()=>paths,random);
}

test('seated flight drives on the road until the occupant response ends or a script takes over',()=>{
 const missions=coordinateMissions(),{car:c,raw}=car(0,-2);
 let active=true;
 missions.fleeByCar(c,()=>active);
 missions.step(1/50);
 expect((raw.autopilot as NonNullable<WorldCar['autopilot']>).native?.gas).toBeGreaterThan(0);
 active=false;
 missions.step(1/50);
 expect(raw.autopilot).toBeUndefined();
 active=true;
 missions.wander(c,{cruise:17,style:1});
 missions.clear(c);
 missions.fleeByCar(c,()=>active);
 active=false;
 missions.step(1/50);
 expect(missions.autopilotSettings(c)).toEqual({cruiseSpeed:17,drivingStyle:1});
 active=true;
 missions.fleeByCar(c,()=>active);
 missions.gotoCoords(c,{x:50,y:0,z:0},{cruise:20,style:0,straight:true});
 active=false;
 missions.step(1/50);
 expect(missions.mission(c)).toBe('gotoCoordsStraight');
});

test('seated retaliation steers at the live ped and follows the PC switch boundary',()=>{
 const missions=new ScriptCarMissions(()=>undefined),{car:c,raw}=car(0,0);
 let target:{x:number;y:number;z:number}|undefined={x:0,y:0,z:-25};
 missions.pursuePedByCar(c,()=>true,()=>target,()=>30);
 expect(missions.mission(c)).toBe('killPedFar');
 missions.step(1/50);
 expect(missions.mission(c)).toBe('killPedClose');
 target={x:10,y:0,z:-10};
 missions.step(1/50);
 const steer=()=>(raw.autopilot as NonNullable<WorldCar['autopilot']>).native!.steerAngle;
 const right=steer();
 target.x=-10;
 missions.step(1/50);
 expect(right*steer()).toBeLessThan(0);
 target={x:0,y:100,z:-25};
 missions.step(1/50);
 expect(missions.mission(c)).toBe('killPedFar');
 target=undefined;
 missions.step(1/50);
 expect(raw.autopilot).toBeUndefined();
});

function signalMissions(links:Partial<NavigationNode>[],random?:()=>number){
 return coordinateMissions(area=>{
  const template=area.navigation[0];
  area.navigation=[-8,-18,-40].map((y,i)=>({...template,position:[0,y],width:0,attachedTo:area.nodes[i+1].address,trafficLightDirection:true,...links[i]}));
  area.navigationLinks=[0,0,1,1,2,2].map(node=>({area:0,node}));
 },random);
}
function signalDriver(){
 const driver=car(-2.7,0);
 driver.raw.car.body.rotation=()=>({x:0,y:1,z:0,w:0});
 driver.raw.car.body.linvel=()=>({x:0,y:0,z:5});
 return driver;
}

test('a scripted cruiser uses each reached road speed code starting on the following step',()=>{
 const missions=signalMissions([],()=>.5),{car:c,at}=signalDriver(),areas=missions.pathAreas()!;
 const nodes=areas.get(0)!.nodes;
 nodes[1].flags=0x801000; // A slow node, even though its ordinary speed code is 1.
 const drive=missions.wander(c,{cruise:20,style:0});
 drive.link=trafficRoute.trafficLinks(areas,nodes[0])[0];
 at.z=-2;
 missions.step(.02);
 expect(drive.link?.to).toBe(nodes[1]);
 expect(drive.roadControl?.trafficSpeed).toBeCloseTo(19.8);
 for(let i=0;i<39;i++)missions.step(.02);
 expect(drive.roadControl?.trafficSpeed).toBeCloseTo(13);
 at.z=8;missions.step(.02);
 expect(drive.link?.from).toBe(nodes[1]);
 expect(drive.roadControl?.trafficSpeed).toBeCloseTo(13);
 missions.step(.02);
 expect(drive.roadControl?.trafficSpeed).toBeCloseTo(12.8);
 for(let i=0;i<19;i++)missions.step(.02);
 expect(drive.roadControl?.trafficSpeed).toBe(10);
});

test('a scripted cruiser with a route seed chooses its branch independently of other random draws',()=>{
 const random=vi.fn(()=>.99);
 const missions=coordinateMissions(area=>{
  const junction=area.nodes[1],branch={...area.nodes[3],address:{area:0,node:4},position:[13,-24,0] as [number,number,number],baseLink:7};
  area.nodes.push(branch);area.vehicleCount++;
  junction.linkCount=3;area.nodes[2].baseLink=4;area.nodes[3].baseLink=6;
  area.links.splice(3,0,branch.address);area.links.push(junction.address);
  area.navigationLinks.push({area:0,node:0},{area:0,node:0});
  area.lengths=new Uint8Array([16,16,15,24,15,41,41,24]);area.intersections=new Uint8Array(8);area.linkCount=8;
 },random);
 const areas=missions.pathAreas()!,nodes=areas.get(0)!.nodes;
 const drivers=[7,1,7].map(seed=>{
  const driver=signalDriver();
  Object.assign(driver.car,{forcedRandomRouteSeed:seed});
  driver.at.z=-12;
  const drive=missions.wander(driver.car,{cruise:20,style:0});
  drive.link=trafficRoute.trafficLinks(areas,nodes[0])[0];
  drive.laneCountdown=7;
  return drive;
 });
 missions.step(.02);
 expect(drivers.map(drive=>drive.link?.to.address.node)).toEqual([2,4,2]);
 expect(random).not.toHaveBeenCalled();
});

test.each([[3,1],[1,0]])('a seeded coordinate drive uses native lane draws for seed %i',(seed,lane)=>{
 const random=vi.fn(()=>.99),missions=signalMissions([{}, {}, {position:[0,-35],sameLanes:2,oppositeLanes:2}],random);
 const driver=signalDriver();
 Object.assign(driver.car,{forcedRandomRouteSeed:seed});
 const order=missions.gotoCoords(driver.car,{x:0,y:0,z:60},{cruise:45,style:2,accurate:true});
 driver.at.z=8;
 missions.step(1/50);
 expect(order.link?.to.position[1]).toBe(-19);
 expect(order.nextLane).toBe(lane);
 expect(random).not.toHaveBeenCalled();
});

test('distance retirement protects only convoy vehicles with a live assigned leader',()=>{
 const missions=new ScriptCarMissions(()=>undefined),{car:follower}=car(0,0),{car:leader}=car(0,-12);
 missions.followCar(follower,leader,20);
 expect(missions.keepsConvoyVehicle(follower)).toBe(false);
 Object.assign(follower,{partOfConvoy:true});
 expect(missions.keepsConvoyVehicle(follower)).toBe(true);
 leader.disposed=true;
 expect(missions.keepsConvoyVehicle(follower)).toBe(false);
 leader.disposed=false;
 Object.assign(follower,{partOfConvoy:false});
 expect(missions.keepsConvoyVehicle(follower)).toBe(false);
});

test('a replacement coordinate order eases a previous cruise multiplier back to one',()=>{
 const missions=signalMissions([]),{car:c}=signalDriver(),goal={x:0,y:0,z:60};
 const first=missions.gotoCoords(c,goal,{cruise:20,style:0});
 missions.step(.02);
 expect(first.roadControl?.trafficSpeed).toBe(20);
 const wandering=missions.wander(c,{cruise:20,style:0});
 for(let i=0;i<40;i++)missions.step(.02);
 expect(wandering.roadControl?.trafficSpeed).toBeCloseTo(13);
 const order=missions.gotoCoords(c,goal,{cruise:20,style:0});
 missions.step(.02);
 expect(order.roadControl?.trafficSpeed).toBeCloseTo(13.2);
 for(let i=0;i<40;i++)missions.step(.02);
 expect(order.roadControl?.trafficSpeed).toBe(20);
});

test.each([[-34,0,0],[-34.125,1,2]])('coordinate lane changes use the distance between navigation anchors (%s)',
 (nextY,expectedLane,expectedDraws)=>{
  const random=vi.fn(()=>.1);
  const missions=signalMissions([{}, {}, {position:[0,nextY],sameLanes:2,oppositeLanes:2}],random);
  const driver=signalDriver();
  const order=missions.gotoCoords(driver.car,{x:0,y:0,z:60},{cruise:45,style:2,accurate:true});
  driver.at.z=8;
  missions.step(1/50);
  expect(order.link?.to.position[1]).toBe(-19);
  expect(order.nextLane).toBe(expectedLane);
  expect(random).toHaveBeenCalledTimes(expectedDraws);
 });

test.each([
 {behaviour:2,accurate:false,expected:'parkPerpendicular'},
 {behaviour:2,accurate:true,expected:'parkPerpendicular'},
 {behaviour:1,accurate:false,expected:'gotoCoords'},
 {behaviour:0,accurate:true,expected:'gotoCoordsAccurate'},
])('a coordinate path checks the behaviour of its newly queued node ($behaviour, accurate $accurate)',({behaviour,accurate,expected})=>{
 const missions=signalMissions([{}, {}, {}]),driver=signalDriver();
 missions.pathAreas()!.get(0)!.nodes[3].behaviour=behaviour;
 const order=missions.gotoCoords(driver.car,{x:0,y:0,z:60},{cruise:13,style:2,accurate});
 driver.at.z=8;
 missions.step(1/50,undefined,0xffff_ff00);
 expect(order.kind).toBe(expected);
 expect(order.link?.to.address.node).toBe(2);
 expect(order.parking?.link.to.address.node).toBe(behaviour===2?3:undefined);
 if(behaviour===2)expect(order.jam).toMatchObject({timeToStartMission:1744,timeSwitchedToRealPhysics:0xffff_ff00});
});

test.each([0,1])('a seated drive-to-point order preserves parking only in ordinary mode (%s)',mode=>{
 const missions=signalMissions([{}, {}, {}]),driver=signalDriver();
 const c=Object.assign(driver.car,{parkingManeuver:false,parkingBrake:false,engineRunning:true});
 missions.pathAreas()!.get(0)!.nodes[3].behaviour=2;
 const drive=missions.startCoordinateTask(c,{x:0,y:0,z:60},{cruise:13,style:2,mode,driverSeated:()=>true});
 missions.step(1/50);
 driver.at.z=8;missions.step(1/50);
 expect(missions.mission(c)).toBe('parkPerpendicular');
 expect(c.parkingManeuver).toBe(true);
 expect(missions.hasActiveParking()).toBe(true);
 Object.assign(driver.at,{x:0,z:58.1});
 const parked=vi.fn();missions.onParked=parked;
 missions.step(1/50);
 if(mode===0){
  expect(missions.mission(c)).toBe('stopForever');
  expect(c.parkingBrake).toBe(true);
  expect(c.engineRunning).toBe(false);
  expect(parked).not.toHaveBeenCalled();
 }else{
  expect(missions.mission(c)).toBe('gotoCoordsStraightAccurate');
  expect(c.parkingManeuver).toBe(false);
  expect(c.engineRunning).toBe(true);
 }
 expect(missions.hasActiveParking()).toBe(false);
 drive.cancel();missions.step(1/50);
 expect(c.parkingManeuver).toBe(false);
 expect(c.parkingBrake).toBe(false);
 expect(parked).not.toHaveBeenCalled();
});

test('a parking route losing its path area stops without ordering the occupants out',()=>{
 const missions=signalMissions([{}, {}, {}]),driver=signalDriver();
 const c=Object.assign(driver.car,{parkingManeuver:false,parkingBrake:false,engineRunning:true});
 const areas=missions.pathAreas() as Map<number,PathArea>;
 areas.get(0)!.nodes[3].behaviour=2;
 const order=missions.gotoCoords(c,{x:0,y:0,z:60},{cruise:13,style:2});
 driver.at.z=8;
 missions.step(1/50);
 expect(order.kind).toBe('parkPerpendicular');
 const leave=vi.fn();missions.onParked=leave;
 areas.clear();
 missions.step(1/50);
 expect(order.kind).toBe('stopForever');
 expect(c.autopilot?.native).toEqual({steerAngle:0,gas:0,brake:0,handbrake:false});
 expect(c.parkingManeuver).toBe(false);
 expect(c.engineRunning).toBe(true);
 expect(leave).not.toHaveBeenCalled();
});

test('a coordinate driver pushed sideways keeps the navigation link it already selected',()=>{
 const missions=signalMissions([{}, {}, {}]),driver=signalDriver();
 const order=missions.gotoCoords(driver.car,{x:0,y:0,z:60},{cruise:45,style:2,accurate:true});
 driver.at.z=8;
 missions.step(1/50);
 const current=order.link;
 expect(current?.to.position[1]).toBe(-19);
 Object.assign(driver.at,{x:-28,z:1});
 missions.step(1/50);
 expect(order.link).toBe(current);
 expect(order.route[0]?.to.position[1]).toBe(-60);
});

test('a failed route search keeps the known road height while path areas are streaming',()=>{
 const missions=signalMissions([{}, {}, {}]),driver=signalDriver();
 const ghost=Object.assign(driver.car,{needsGhostRoad:()=>true});
 const order=missions.gotoCoords(ghost,{x:0,y:0,z:60},{cruise:45,style:2,accurate:true});
 driver.at.z=41;
 missions.step(1/50);
 expect(order.kind).toBe('gotoCoordsStraightAccurate');
 const current=order.link;
 const areas=missions.pathAreas() as Map<number,PathArea>;
 const remote=signalMissions([{}, {}, {}]).pathAreas()!.get(0)!;
 for(const node of remote.nodes){node.position[1]+=1000;node.position[2]=150;}
 for(const node of remote.navigation)node.position[1]+=1000;
 areas.set(0,remote);
 driver.at.z=32;
 for(let i=0;i<7;i++)missions.step(1/50);
 expect(order.kind).toBe('gotoCoordsStraightAccurate');
 expect(order.link).toBe(current);
 expect(ghost.scriptGhostRoad).toBe(0);
});

test('a road pursuit takes the continuation towards its target once the route is exhausted',()=>{
 const missions=signalMissions([{}, {}, {}]);
 const driver=signalDriver();
 const area=missions.pathAreas()!.get(0)!;
 const junction=area.nodes[3];
 const east={...junction,address:{area:0,node:4},position:[50,-60,0] as PathNode['position'],baseLink:8,linkCount:1};
 const south={...junction,address:{area:0,node:5},position:[0,-120,0] as PathNode['position'],baseLink:9,linkCount:1};
 junction.linkCount=3;
 area.nodes.push(east,south);
 area.vehicleCount=6;
 area.linkCount=10;
 area.links.push(east.address,south.address,junction.address,junction.address);
 area.navigation.push({...area.navigation[2],position:[25,-60],direction:[-1,0],attachedTo:east.address},
  {...area.navigation[2],position:[0,-90],attachedTo:south.address});
 area.navigationLinks.push(...[3,4,3,4].map(node=>({area:0,node})));
 area.lengths=new Uint8Array([...area.lengths,50,60,50,60]);
 area.intersections=new Uint8Array(area.linkCount);
 Object.assign(driver.at,{x:15,z:60});
 missions.player=()=>({position:{x:19,y:0,z:60},velocity:{x:0,y:0,z:0}});
 missions.setStraightLineDistance(driver.car,3);
 expect(missions.carMission(driver.car,{mission:4,cruise:20,style:0})).toBe(true);
 expect(missions.routeNodes(driver.car)?.current).toBe(junction);
 missions.step(1/50);
 expect(missions.routeNodes(driver.car)).toEqual({starting:junction,current:east});
 expect(missions.mission(driver.car)).toBe('blockPlayerFar');
});

test.each([[2,'ramPlayerFar','ramPlayerClose'],[4,'blockPlayerFar','blockPlayerClose']] as const)(
 'mission %i switches strictly inside its close distance and sets the siren for a siren-equipped car',(mission,far,close)=>{
  const missions=signalMissions([{}, {}, {}]),driver=car(0,0),position={x:0,y:0,z:20};
  const equipped=Object.assign(driver.car,{modelId:596,siren:false,horn:{counter:3}});
  missions.player=()=>({position,heading:Math.PI/2,velocity:{x:0,y:0,z:0}});
  missions.carMission(equipped,{mission,cruise:20,style:0});
  missions.step(1/50);
  expect(missions.mission(equipped)).toBe(far);
  expect(equipped.siren).toBe(false);
  position.z=19.75;
  missions.step(1/50);
  expect(missions.mission(equipped)).toBe(close);
  expect(equipped.siren).toBe(true);
  position.z=60;
  missions.step(1/50);
  expect(missions.mission(equipped)).toBe(far);
  expect(equipped.siren).toBe(false);
  expect(equipped.horn.counter).toBe(0);
 });

test.each([[2,'ramPlayerFar','ramPlayerClose'],[4,'blockPlayerFar','blockPlayerClose']] as const)(
 'mission %i closes on a head-on player on foot within 40 units using three-dimensional alignment',(mission,far,close)=>{
  const missions=new ScriptCarMissions(()=>undefined),driver=car(0,0);
  const player={position:{x:0,y:0,z:-40},heading:0,velocity:{x:0,y:0,z:0}};
  missions.player=()=>player;
  missions.carMission(driver.car,{mission,cruise:20,style:0});
  missions.step(1/50);
  expect(missions.mission(driver.car)).toBe(far);
  player.position.z=-30;player.position.y=30;
  missions.step(1/50);
  expect(missions.mission(driver.car)).toBe(far);
  player.position.y=0;player.heading=Math.PI/2;
  missions.step(1/50);
  expect(missions.mission(driver.car)).toBe(far);
  player.heading=0;
  missions.step(1/50);
  expect(missions.mission(driver.car)).toBe(close);
 });

test('head-on blocking uses the player vehicle orientation instead of the seated player heading',()=>{
 const missions=new ScriptCarMissions(()=>undefined),driver=car(0,0),ridden=car(0,-32);
 const player={position:ridden.at,vehicle:ridden.car,heading:0,velocity:{x:0,y:0,z:0}};
 missions.player=()=>player;
 missions.carMission(driver.car,{mission:4,cruise:20,style:0});
 missions.step(1/50);
 expect(missions.mission(driver.car)).toBe('blockPlayerFar');
 ridden.raw.car.body.rotation=()=>({x:0,y:1,z:0,w:0});player.heading=Math.PI;
 missions.step(1/50);
 expect(missions.mission(driver.car)).toBe('blockPlayerClose');
});

test.each([[2,'ramPlayerClose'],[4,'blockPlayerClose'],[15,'ramCarClose'],[17,'blockCarClose'],[65,'escort']] as const)(
 'rural pursuit mission %i goes direct when the target has no nearby road node', (mission,close)=>{
  const missions=signalMissions([{}, {}, {}]),driver=signalDriver(),target=car(200,40);
  missions.weatherRegion=()=>WEATHER_REGION.desert;
  missions.player=()=>({position:target.at,velocity:{x:0,y:0,z:0}});
  driver.at.z=40;
  expect(missions.carMission(driver.car,{mission,target:target.car,cruise:20,style:0})).toBe(true);
  expect(missions.routeNodes(driver.car)?.current.position[1]).toBe(-60);
  missions.step(1/50);
  expect(missions.mission(driver.car)).toBe(close);
 });

test.each([[WEATHER_REGION.default,108,false],[WEATHER_REGION.default,109,true],[WEATHER_REGION.la,109,false]] as const)(
 'region %i applies the three-times-direct-distance cutoff to encoded road cost %i', (region,cost,direct)=>{
  const missions=signalMissions([{}, {}, {}]),driver=signalDriver();
  missions.weatherRegion=()=>region;
  missions.pathAreas()!.get(0)!.lengths.set([16,16,69,69,cost-69,cost-69]);
  missions.player=()=>({position:{x:driver.at.x,y:0,z:4},velocity:{x:0,y:0,z:0}});
  driver.at.z=40;
  expect(missions.carMission(driver.car,{mission:4,cruise:20,style:0})).toBe(true);
  expect(missions.routeNodes(driver.car)?.current.position[1]).toBe(-60);
  missions.step(1/50);
  expect(missions.mission(driver.car)).toBe(direct?'blockPlayerClose':'blockPlayerFar');
 });

test('a rural pursuit keeps the road until the physics driver reaches a node decision',()=>{
 const missions=signalMissions([{}, {}, {}]),driver=signalDriver();
 let ghost=false;
 driver.car.needsGhostRoad=()=>ghost;
 missions.weatherRegion=()=>WEATHER_REGION.desert;
 missions.player=()=>({position:{x:200,y:0,z:40},velocity:{x:0,y:0,z:0}});
 driver.at.z=1;
 missions.carMission(driver.car,{mission:4,cruise:20,style:0});
 expect(missions.routeNodes(driver.car)?.current.position[1]).toBe(-19);
 missions.step(1/50);
 expect(missions.mission(driver.car)).toBe('blockPlayerFar');
 driver.at.z=18;ghost=true;
 missions.step(1/50);
 expect(missions.mission(driver.car)).toBe('blockPlayerFar');
 expect(driver.car.scriptGhostRoad).toBe(0);
 driver.at.z=18;ghost=false;
 missions.step(1/50);
 expect(missions.mission(driver.car)).toBe('blockPlayerClose');
});

test.each([[3,'ramPlayerFar'],[5,'blockPlayerFar'],[29,'escortFar']] as const)(
 'close mission %i rejoins on the route toward the player from the car’s current position',(mission,far)=>{
  const missions=signalMissions([{}, {}, {}]),driver=car(0,0),escortTarget=car(0,35);
  const [north,junction]=missions.pathAreas()!.get(0)!.nodes;
  missions.player=()=>({position:{x:0,y:0,z:60},velocity:{x:0,y:0,z:0}});
  expect(missions.carMission(driver.car,{mission,target:escortTarget.car,cruise:20,style:0})).toBe(true);
  missions.step(1/50);
  expect(missions.mission(driver.car)).toBe(far);
  expect(missions.routeNodes(driver.car)).toEqual({starting:north,current:junction});
 });

test('a close pursuit replaces the old road link when the player pulls away in the opposite direction',()=>{
 const missions=signalMissions([{}, {}, {}]),driver=car(0,0),player={x:0,y:0,z:-12};
 const [north,junction]=missions.pathAreas()!.get(0)!.nodes;
 missions.player=()=>({position:player,velocity:{x:0,y:0,z:0}});
 missions.carMission(driver.car,{mission:2,cruise:20,style:0});
 missions.step(1/50);
 expect(missions.mission(driver.car)).toBe('ramPlayerClose');
 expect(missions.routeNodes(driver.car)).toEqual({starting:junction,current:north});
 missions.tempAction(driver.car,TEMPACT.wait,.5);
 player.z=60;
 missions.step(1/50);
 expect(missions.mission(driver.car)).toBe('ramPlayerFar');
 expect(missions.routeNodes(driver.car)).toEqual({starting:north,current:junction});
});

test('a close pursuit stays direct when the car already passed the only usable start node',()=>{
 const missions=signalMissions([{}, {}, {}]),driver=car(0,8);
 missions.setStraightLineDistance(driver.car,3);
 missions.player=()=>({position:{x:0,y:0,z:19},velocity:{x:0,y:0,z:0}});
 missions.carMission(driver.car,{mission:3,cruise:20,style:0});
 missions.step(1/50);
 expect(missions.mission(driver.car)).toBe('ramPlayerClose');
});

test.each([[16,'ramCarClose','ramCarFar'],[18,'blockCarClose','blockCarFar'],[53,'followCarClose','followCarFar'],
 [60,'driveByClose','driveByFar']] as const)('mission %i rejoins once using the target’s current position',(mission,close,far)=>{
 const missions=signalMissions([{}, {}, {}]),driver=sized(0,0),target=car(0,-25);
 const areas=missions.pathAreas()!,north=areas.get(0)!.nodes[0];
 missions.carMission(driver.car,{mission,target:target.car,cruise:20,style:2});
 missions.step(.02);expect(missions.mission(driver.car)).toBe(close);

 const route=vi.spyOn(trafficRoute,'findTrafficRoute');
 try{
  target.at.z=60;
  missions.step(.02);
  expect(missions.mission(driver.car)).toBe(far);
  expect(route).toHaveBeenCalledExactlyOnceWith(areas,north,target.at);
 }finally{route.mockRestore();}
});

test('a close rammer starts cruising in the frame its target is removed',()=>{
 const missions=signalMissions([{}, {}, {}]),driver=sized(0,0),target=car(0,-15);
 missions.carMission(driver.car,{mission:16,target:target.car,cruise:20,style:0});
 missions.step(.02);expect(missions.mission(driver.car)).toBe('ramCarClose');
 target.raw.disposed=true;
 const readTarget=vi.spyOn(target.raw.car.body,'translation').mockImplementation(()=>{throw new Error('Vehicle body was removed');});
 missions.step(.02);
 expect(readTarget).not.toHaveBeenCalled();
 expect(missions.mission(driver.car)).toBe('cruise');
 expect(missions.routeNodes(driver.car)?.current).toBeDefined();
});

test.each([[17,'blockCarFar','blockCarClose'],[61,'driveByFar','driveByClose'],[65,'escortFar','escort']] as const)(
 'mission %i switches only strictly inside the close distance',(mission,far,close)=>{
  const missions=new ScriptCarMissions(()=>undefined),driver=car(0,0),target=car(0,-20);
  missions.player=()=>({position:target.at,velocity:{x:0,y:0,z:0}});
  missions.carMission(driver.car,{mission,target:target.car,cruise:20,style:0});
  missions.step(.02);expect(missions.mission(driver.car)).toBe(far);
  target.at.z=-19.99;
  missions.step(.02);expect(missions.mission(driver.car)).toBe(close);
 });

test('a siren-equipped target blocker turns the siren on when it closes and clears it on road rejoin',()=>{
 const missions=signalMissions([{}, {}, {}]),driver=car(0,0),target=car(0,-12);
 const equipped=Object.assign(driver.car,{modelId:596,siren:false,horn:{counter:3}});
 missions.carMission(equipped,{mission:17,target:target.car,cruise:20,style:0});
 missions.step(.02);
 expect(missions.mission(equipped)).toBe('blockCarClose');
 expect(equipped.siren).toBe(true);
 target.at.z=60;
 missions.step(.02);
 expect(missions.mission(equipped)).toBe('blockCarFar');
 expect(equipped.siren).toBe(false);
 expect(equipped.horn.counter).toBe(0);
});

test('only a vehicle assigned to law enforcement uses the 50-unit road-rejoin distance',()=>{
 const missions=signalMissions([{}, {}, {}]),target=car(0,36);
 const patrol=Object.assign(car(0,0).car,{modelId:596,lawEnforcer:true});
 const scriptCar=Object.assign(car(0,0).car,{modelId:596,lawEnforcer:false});
 missions.carMission(patrol,{mission:53,target:target.car,cruise:20,style:0});
 missions.carMission(scriptCar,{mission:53,target:target.car,cruise:20,style:0});
 missions.step(.02);
 expect(missions.mission(patrol)).toBe('followCarClose');
 expect(missions.mission(scriptCar)).toBe('followCarFar');
 target.at.z=50;missions.step(.02);
 expect(missions.mission(patrol)).toBe('followCarClose');
 target.at.z=50.01;missions.step(.02);
 expect(missions.mission(patrol)).toBe('followCarFar');
});

test('assigning a leader keeps the temporary action and uses the truncated follow distance',()=>{
 const missions=signalMissions([{}, {}, {}]),driver=sized(0,0),leader=sized(0,-5);
 Object.assign(driver.car,{autopilotFields:{cruiseSpeed:3,drivingStyle:4}});
 missions.tempAction(driver.car,TEMPACT.wait,.5);
 // An entity with a rigid body can be followed even if it has no car handling or steering data.
 missions.followCar(driver.car,{car:leader.car.car,disposed:false},258.75);
 expect(missions.mission(driver.car)).toBe('followCarFar');
 expect(missions.autopilotSettings(driver.car)).toEqual({cruiseSpeed:6,drivingStyle:4});
 expect(missions.routeNodes(driver.car)?.current).toBeDefined();
 const pedals=()=>(driver.raw.autopilot as NonNullable<WorldCar['autopilot']>).native;
 missions.step(.02);
 expect(missions.mission(driver.car)).toBe('followCarClose');
 expect(pedals()).toMatchObject({gas:0,brake:.2,handbrake:false});
 missions.step(.5);
 const leadPosition=vi.spyOn(leader.raw.car.body,'translation'),ownPosition=vi.spyOn(driver.raw.car.body,'translation');
 const player=vi.fn(()=>({position:{x:0,y:0,z:0},velocity:{x:0,y:0,z:0}}));
 missions.player=player;
 missions.step(.02);
 expect(pedals()?.gas).toBeCloseTo(.3);
 expect(leadPosition).toHaveBeenCalledTimes(1);
 expect(ownPosition).toHaveBeenCalledTimes(1);
 expect(player).not.toHaveBeenCalled();
});

test('follow and escort assignments with a missing named vehicle never chase the player',()=>{
 const missions=signalMissions([{}, {}, {}]),driver=sized(0,0);
 const player=vi.fn(()=>({position:{x:0,y:0,z:-10},velocity:{x:0,y:0,z:0}}));
 missions.player=player;
 const route=vi.spyOn(trafficRoute,'findTrafficRoute');
 try{
  missions.followCar(driver.car,undefined,5);
  expect(missions.mission(driver.car)).toBe('followCarFar');
  expect(missions.routeNodes(driver.car)?.current).toBeDefined();
  missions.step(.02);
  expect(missions.mission(driver.car)).toBe('none');
  missions.escortCar(driver.car,undefined,'front');
  missions.step(.02);
  expect(missions.mission(driver.car)).toBe('none');
  expect(route).not.toHaveBeenCalled();
  expect(player).not.toHaveBeenCalled();
 }finally{route.mockRestore();}
});

test('changing an escort station preserves its cruise, driving style, and temporary action',()=>{
 const missions=signalMissions([{}, {}, {}]),driver=sized(0,0),leader=sized(0,-17);
 missions.carMission(driver.car,{mission:29,target:leader.car,cruise:30,style:3});
 missions.tempAction(driver.car,TEMPACT.wait,.5);
 missions.escortCar(driver.car,leader.car,'rear');
 missions.step(.02);
 expect(missions.mission(driver.car)).toBe('escort');
 expect(missions.autopilotSettings(driver.car)).toEqual({cruiseSpeed:30,drivingStyle:3});
 expect(missions.inTempAction(driver.car)).toBe(true);
 expect(missions.weaveEscortTarget(driver.car)).toBe(leader.car);
});

test('an escort rejoins only after the player crosses the far distance',()=>{
 const missions=coordinateMissions(),driver=car(0,0),escort=car(0,36),player={x:0,y:0,z:25};
 missions.player=()=>({position:player,velocity:{x:0,y:0,z:0}});
 missions.carMission(driver.car,{mission:29,target:escort.car,cruise:20,style:0});
 missions.step(1/50);
 expect(missions.mission(driver.car)).toBe('escort');
 player.z=25.01;
 missions.step(1/50);
 expect(missions.mission(driver.car)).toBe('escortFar');
});

test.each([[0,true],[1,true],[2,false],[3,false],[4,false],[5,true],[6,true]] as const)(
 'road style %i obeys the shared signal clock: %s',(style,obeys)=>{
  const missions=signalMissions([{trafficLightState:1}]),{car:c}=signalDriver();
  missions.gotoCoords(c,{x:0,y:0,z:60},{cruise:20,style});
  missions.step(1/50,undefined,12000);
  expect(c.autopilot?.native?.brake).toBe(obeys?1:0);
  if(obeys)expect(c.autopilot?.native?.gas).toBe(0);
  else expect(c.autopilot?.native?.gas).toBeGreaterThan(0);
  missions.step(1/50,undefined,32768);
  expect(c.autopilot?.native?.brake).toBe(0);
  expect(c.autopilot?.native?.gas).toBeGreaterThan(0);
 });

test('a routed car checks the next signal unless an applicable current light is green',()=>{
 for(const trafficLightState of [0,2]){
  const missions=signalMissions([{trafficLightState},{position:[0,-10],trafficLightState:1}]),{car:c}=signalDriver();
  missions.gotoCoords(c,{x:0,y:0,z:60},{cruise:20,style:0});
  missions.step(1/50,undefined,12000);
  expect(c.autopilot?.native?.brake).toBe(trafficLightState===0?1:0);
 }
});

test('the previous signal still brakes a physics driver after the route advances',()=>{
 const missions=signalMissions([{trafficLightState:1}]),{car:c,at}=signalDriver();
 const drive=missions.gotoCoords(c,{x:0,y:0,z:60},{cruise:20,style:0});
 missions.step(1/50,undefined,0);
 const first=drive.link;
 at.z=4;
 missions.step(1/50,undefined,12000);
 expect(drive.link).not.toBe(first);
 expect(drive.previousLink).toBe(first);
 expect(c.autopilot?.native?.brake).toBe(1);
 missions.rejoinRoads(c);
 expect(drive.previousLink).toBeUndefined();
});

test.each([false,true])('a bridge blocks an ignore-lights driver only on entry (current flagged: %s)',current=>{
 const missions=signalMissions([{trafficLightState:1,bridgeLights:current},{bridgeLights:true}]),{car:c}=signalDriver();
 missions.gotoCoords(c,{x:0,y:0,z:60},{cruise:20,style:4});
 missions.step(1/50,undefined,12000);
 expect(c.autopilot?.native?.brake).toBe(current?0:1);
});

test('racing ignores red lights but still follows the bridge stop',()=>{
 const missions=signalMissions([{trafficLightState:1},{bridgeLights:true}]),{car:c}=signalDriver();
 missions.roadHazards=()=>{throw new Error('Racing should not scan road hazards');};
 const drive=missions.gotoCoords(c,{x:0,y:0,z:60},{cruise:20,style:0,racing:'always'});
 missions.step(1/50,undefined,12000);
 expect(c.autopilot?.native?.brake).toBe(1);
 drive.route[0].navigation.bridgeLights=false;
 missions.step(1/50,undefined,12000);
 expect(c.autopilot?.native?.gas).toBeGreaterThan(0);
 expect(c.autopilot?.native?.brake).toBe(0);
});

test.each([false,true])('an approach with an unloaded far endpoint uses its loaded bridge navigation (racing: %s)',racing=>{
 const missions=signalMissions([{position:[0,-10],direction:[0,-1]},{bridgeLights:true}]);
 const area=missions.pathAreas()!.get(0)!;
 area.links[1]={area:35,node:0};
 const {car:c}=signalDriver();
 const drive=missions.gotoCoords(c,{x:0,y:0,z:60},{cruise:20,style:0,racing:racing?'always':undefined});
 expect(drive.link?.approachReference?.navigationAddress).toEqual({area:0,node:0});
 const next=drive.route[0];
 missions.step(1/50);
 expect(drive.route[0]).toBe(next);
 expect(c.autopilot?.native).toMatchObject({gas:0,brake:1,handbrake:false});
});

test.each([false,true])('a missing approach record waits for the local rectangle before rejoining (racing: %s)',racing=>{
 const area=signalMissions([{position:[0,-10],direction:[0,-1]}]).pathAreas()!.get(0)!;
 const approachNode={...area.nodes[0],address:{area:35,node:0}};
 area.links[1]=approachNode.address;
 area.navigationLinks[1]={area:35,node:0};
 const areas=new Map([[0,area]]),missions=new ScriptCarMissions(()=>({areas,loadAround:async()=>{}}));
 const {car:c}=signalDriver();
 const drive=missions.gotoCoords(c,{x:0,y:0,z:60},{cruise:20,style:0,racing:racing?'always':undefined});
 const next=drive.route[0];
 expect(drive.link?.approachReference?.navigationAddress).toEqual({area:35,node:0});
 const wait=missions.tempAction(c,TEMPACT.wait,1);
 missions.step(1/50);
 expect(c.autopilot?.native).toMatchObject({gas:0,brake:.2,handbrake:false});
 expect(drive.waitingForApproach).toBeUndefined();
 wait.cancel();
 missions.step(1/50);
 expect(c.autopilot?.native).toMatchObject({steerAngle:0,gas:0,brake:0,handbrake:false});
 missions.step(1/50);
 expect(c.autopilot?.native).toMatchObject({steerAngle:0,gas:0,brake:Math.fround(.2),handbrake:false});
 expect(drive.route[0]).toBe(next);

 const approachArea={...area,area:35,nodes:[approachNode],vehicleCount:1,linkCount:1,links:[area.nodes[1].address],
  navigation:[area.navigation[0]],navigationLinks:[{area:35,node:0}]};
 areas.set(35,approachArea);
 missions.step(1/50);
 expect(c.autopilot?.native?.brake).toBe(Math.fround(.2));
 expect(drive.route[0]).toBe(next);
 for(const id of [27,28,36])areas.set(id,{...area,area:id,nodes:[],vehicleCount:0,navigation:[],links:[],navigationLinks:[],linkCount:0});
 missions.step(1/50);
 expect(c.autopilot?.native?.brake).toBe(Math.fround(.2));
 expect(drive.link?.navigationAddress).toEqual({area:35,node:0});
 expect(drive.link?.from).toBe(approachNode);
 missions.step(1/50);
 expect(c.autopilot?.native?.gas).toBeGreaterThan(0);
});

test('racing advances from the navigation anchor before reaching the ordinary lane point',()=>{
 const missions=signalMissions([{}, {}, {}]),driver=signalDriver();
 driver.at.x=0;
 const racing=missions.gotoCoords(driver.car,{x:0,y:0,z:60},{cruise:40,style:0,racing:'always'});
 driver.at.z=.5;
 missions.step(1/50);
 expect(racing.link?.to.position[1]).toBe(-19);
 expect(racing.kind).toBe('gotoCoordsRacing');
 driver.at.z=10.5;
 missions.step(1/50);
 expect(racing.kind).toBe('gotoCoordsStraight');
});

test('a racing task with no initial path keeps its local road and drives straight after the refill fails',()=>{
 const missions=coordinateMissions(area=>{
  area.nodes.splice(2);
  area.nodes[1].linkCount=1;
  area.vehicleCount=2;
  area.links.splice(2);
  area.navigationLinks.splice(2);
  area.linkCount=2;
 });
 const driver=car(0,2),target={x:6,y:0,z:0};
 driver.raw.car.body.rotation=()=>({x:0,y:1,z:0,w:0});
 const racing=missions.gotoCoords(driver.car,target,{cruise:20,style:2,racing:'always'});
 expect(racing.kind).toBe('gotoCoordsRacing');
 expect(racing.route).toHaveLength(1);
 expect(racing.link?.navigationAddress).toEqual(racing.route[0].navigationAddress);
 missions.step(1/50);
 expect(racing.kind).toBe('gotoCoordsStraight');
 expect(driver.car.autopilot?.native?.gas).toBeGreaterThan(0);
 expect(driver.car.autopilot?.native?.handbrake).toBe(false);
});

test('racing drops the bad start within its eight-node window and refills from the staged node',()=>{
 const nodes:PathNode[]=Array.from({length:16},(_,node)=>({address:{area:0,node},position:[0,node*20,0],kind:'vehicle',
  baseLink:Math.max(0,node*2-1),linkCount:node===0||node===15?1:2,width:5,floodFill:0,flags:0,deadEnd:node===0||node===15,
  switchedOff:false,switchedOffOriginal:false,water:false,dontWander:false,spawnProbability:15,behaviour:0}));
 const navigation:NavigationNode[]=nodes.slice(1).map((node,i)=>({position:[0,i*20+10],attachedTo:node.address,direction:[0,1],
  width:0,sameLanes:1,oppositeLanes:1,trafficLightDirection:false,trafficLightState:0,bridgeLights:false,flags:0}));
 const linkCount=navigation.length*2;
 const area={area:0,nodes,navigation,vehicleCount:nodes.length,pedestrianCount:0,linkCount,
  links:navigation.flatMap((_,i)=>[nodes[i+1].address,nodes[i].address]),navigationLinks:navigation.flatMap((_,node)=>[{area:0,node},{area:0,node}]),
  lengths:new Uint8Array(linkCount).fill(20),intersections:new Uint8Array(linkCount),bytesRead:0};
 const areas=new Map([[0,area]]),missions=new ScriptCarMissions(()=>({areas,loadAround:async()=>{}}));
 const driver=car(0,-5),racing=missions.gotoCoords(driver.car,{x:0,y:0,z:-300},{cruise:20,style:2,racing:'always'});
 expect(racing.link?.to).toBe(nodes[1]);
 expect(racing.route.map(link=>link.to.address.node)).toEqual([2,3,4,5,6,7]);
 for(const z of [-10,-30,-50]){driver.at.z=z;missions.step(1/50);}
 expect(racing.link?.to).toBe(nodes[4]);
 expect(racing.route.map(link=>link.to.address.node)).toEqual([5,6,7,8,9,10,11]);
 expect(racing.route[0].from).toBe(racing.link?.to);

 areas.delete(0);
 missions.step(1/50);
 expect(driver.car.autopilot?.native).toMatchObject({gas:0,handbrake:true});
 expect(racing.link?.to).toBe(nodes[4]);
 areas.set(0,area);
 missions.step(1/50);
 expect(driver.car.autopilot?.native?.gas).toBeGreaterThan(0);
 expect(racing.kind).toBe('gotoCoordsRacing');
});

test('racing uses the wide obstacle scan even with the ordinary stop-for-cars style',()=>{
 const missions=signalMissions([{}, {}, {}]),driver=signalDriver();
 driver.at.x=0;
 missions.gotoCoords(driver.car,{x:0,y:0,z:60},{cruise:40,style:0,racing:'always'});
 missions.step(1/50);
 const clear=driver.car.autopilot!.native!.steerAngle;
 missions.weaveTraffic=()=>({peds:[{position:{x:0,y:-27,z:0}}]});
 missions.step(1/50);
 expect(Math.abs(driver.car.autopilot!.native!.steerAngle-clear)).toBeGreaterThan(.03);
});

test('direct steering does not scan for signals or traffic hazards on an earlier road route',()=>{
 const missions=signalMissions([{trafficLightState:1},{bridgeLights:true}]),{car:c}=signalDriver(),goal={x:0,y:0,z:60};
 missions.roadHazards=()=>{throw new Error('Direct steering should not scan road hazards');};
 missions.gotoCoords(c,goal,{cruise:20,style:0});
 missions.gotoCoords(c,goal,{cruise:20,style:0,straight:true});
 missions.step(1/50,undefined,12000);
 expect(c.autopilot?.native?.brake).toBe(0);
 expect(c.autopilot?.native?.gas).toBeGreaterThan(0);
});

test.each([
 {name:'joins its destination route even when pointed away',y:0,goalY:-60,kind:'gotoCoordsAccurate',link:[0,1]},
 {name:'skips the first node when the car has passed it',y:-6,goalY:-60,kind:'gotoCoordsAccurate',link:[1,2]},
 {name:'drives straight when pruning leaves only the target node',y:-6,goalY:-19,kind:'gotoCoordsStraightAccurate',link:[2,1]},
])('a coordinate drive $name',({y,goalY,kind,link})=>{
 const missions=coordinateMissions(),{car:c}=car(0,-y);
 missions.gotoCoords(c,{x:0,y:0,z:-goalY},{cruise:20,style:0,accurate:true});
 expect(missions.mission(c)).toBe(kind);
 const route=missions.routeNodes(c);
 expect([route?.starting.address.node,route?.current.address.node]).toEqual(link);
});

test.each([
 {accurate:false,road:'gotoCoords',straight:'gotoCoordsStraight',stop:3},
 {accurate:true,road:'gotoCoordsAccurate',straight:'gotoCoordsStraightAccurate',stop:1},
])('a $road mission switches and arrives strictly inside the respective distances',({accurate,road,straight,stop})=>{
 const missions=coordinateMissions(),{car:c,at,raw}=car(0,0);
 missions.gotoCoords(c,{x:0,y:0,z:60},{cruise:20,style:0,accurate,straightLineDistance:60});
 missions.step(1/50);
 expect(missions.mission(c)).toBe(road);
 at.z=.125;missions.step(1/50);
 expect(missions.mission(c)).toBe(straight);
 missions.tempAction(c,9,10);
 at.z=60-stop;missions.step(1/50);
 expect(missions.mission(c)).toBe(straight);
 expect(missions.inTempAction(c)).toBe(true);
 at.z+=.125;missions.step(1/50);
 expect(missions.mission(c)).toBe('none');
 expect(missions.inTempAction(c)).toBe(false);
 expect(raw.autopilot).toMatchObject({native:{gas:0,brake:.5,handbrake:true}});
});

test('a straight drive rejoins strictly past the far distance on the eighth frame and cancels its temp action',()=>{
 const missions=coordinateMissions(),{car:c,at}=car(0,0);
 missions.gotoCoords(c,{x:0,y:0,z:60},{cruise:20,style:0,straight:true,straightLineDistance:55});
 missions.tempAction(c,9,10);
 for(let i=0;i<8;i++)missions.step(1/50);
 expect(missions.mission(c)).toBe('gotoCoordsStraight');
 expect(missions.inTempAction(c)).toBe(true);
 at.z=-.125;
 for(let i=0;i<7;i++)missions.step(1/50);
 expect(missions.mission(c)).toBe('gotoCoordsStraight');
 expect(missions.inTempAction(c)).toBe(true);
 missions.step(1/50);
 expect(missions.mission(c)).toBe('gotoCoords');
 expect(missions.inTempAction(c)).toBe(false);
});

test('a seated coordinate task only finishes inside 3 units in 3D after the autopilot clears',()=>{
 const missions=new ScriptCarMissions(()=>undefined),{car:c,at}=car(0,0);
 missions.startCoordinateTask(c,{x:0,y:3,z:-12},{mode:0,cruise:10,style:2});
 missions.step(1/50);
 at.z=-12;missions.step(1/50);
 expect(missions.mission(c)).toBe('none');
 expect(missions.carTaskRunning(c)).toBe(true);
 missions.step(1/50);
 expect(missions.carTaskRunning(c)).toBe(true);
 at.y=.125;missions.step(1/50);
 expect(missions.carTaskRunning(c)).toBe(false);
});

test.each([
 {requested:266.75,setup:10,refill:10},
 {requested:256.75,setup:0,refill:0},
 {requested:0,setup:31,refill:0},
 {requested:-2.75,setup:31,refill:254},
])('a seated drive with speed $requested writes only its cruise byte without clamping or overriding live speed',({requested,setup,refill})=>{
 const missions=new ScriptCarMissions(()=>undefined),{car:c}=car(0,0),goal={x:0,y:0,z:-50};
 const autopilot=missions.gotoCoords(c,goal,{straight:true,cruise:31,style:2});
 missions.startCoordinateTask(c,goal,{mode:2,cruise:requested,style:2});
 expect(autopilot.cruise).toBe(setup);
 missions.step(1/50);
 expect(autopilot.cruise).toBe(setup);
 missions.setAutopilotField(c,'cruise',21);
 missions.step(1/50);
 expect(autopilot.cruise).toBe(21);
 missions.setAutopilotField(c,'cruise',0);
 missions.step(1/50);
 expect(autopilot.cruise).toBe(refill);
});

test('a finished coordinate order restores the original mission, speed and style without restoring its old destination',()=>{
 const missions=new ScriptCarMissions(()=>undefined),{car:c,at}=car(0,0);
 missions.gotoCoords(c,{x:10,y:0,z:-50},{straight:true,accurate:true,cruise:31,style:4});
 const task=missions.startCoordinateTask(c,{x:0,y:0,z:-12},{mode:2,cruise:10,style:2});
 missions.step(1/50);
 at.z=-10;missions.step(1/50);missions.step(1/50);
 expect(task.running()).toBe(false);
 expect(missions.mission(c)).toBe('gotoCoordsStraightAccurate');
 expect(missions.autopilotSettings(c)).toEqual({cruiseSpeed:31,drivingStyle:4});
 at.z=-12;missions.step(1/50);
 expect(missions.mission(c)).toBe('none');
});

test('the blocker is checked after refill and ends the seat task without dispatching the blocked destination',()=>{
 const missions=new ScriptCarMissions(()=>undefined),{car:c,at}=car(0,-20),goal={x:0,y:0,z:-25},prior={x:10,y:0,z:-50};
 const autopilot=missions.gotoCoords(c,prior,{straight:true,accurate:true,cruise:31,style:4});
 const task=missions.startCoordinateTask(c,goal,{mode:2,cruise:10,style:2,targetBlocked:point=>{
  expect(point).toEqual(goal);
  expect(autopilot.cruise).toBe(10);
  return true;
 }});
 missions.setAutopilotField(c,'cruise',0);
 missions.step(1/50);
 expect(task.running()).toBe(false);
 expect(missions.mission(c)).toBe('gotoCoordsStraightAccurate');
 expect(missions.autopilotSettings(c)).toEqual({cruiseSpeed:31,drivingStyle:4});
 Object.assign(at,prior);missions.step(1/50);
 expect(missions.mission(c)).toBe('none');
});

test('the normal seated arrival finishes before looking at blockers',()=>{
 const missions=new ScriptCarMissions(()=>undefined),{car:c}=car(0,0);
 const task=missions.startCoordinateTask(c,{x:0,y:0,z:-2},{mode:2,cruise:10,style:2,targetBlocked:()=>{
  throw new Error('an arrived task should not query blockers');
 }});
 missions.step(1/50);expect(task.running()).toBe(false);
});

test('a superseded driver cannot restore over the next order, and handing the car to CJ keeps its autopilot inactive',()=>{
 const missions=new ScriptCarMissions(()=>undefined),{car:c,raw}=car(0,0);
 missions.carMission(c,{mission:11,cruise:31,style:4});
 raw.occupied=true;c.scriptDriven=true;
 const first=missions.startCoordinateTask(c,{x:0,y:0,z:-50},{mode:2,cruise:10,style:2});
 missions.step(1/50);
 const second=missions.startCoordinateTask(c,{x:0,y:0,z:-60},{mode:2,cruise:20,style:1});
 missions.step(1/50);first.cancel();
 expect(first.running()).toBe(false);
 expect(second.running()).toBe(true);
 expect(missions.autopilotSettings(c)).toEqual({cruiseSpeed:20,drivingStyle:1});
 second.cancel();missions.releasePlayerCar(c);
 missions.step(1/50);
 expect(second.running()).toBe(false);
 expect(missions.mission(c)).toBe('stopForever');
 expect(missions.autopilotSettings(c)).toEqual({cruiseSpeed:31,drivingStyle:4});
 expect(raw.autopilot).toBeUndefined();
 raw.occupied=false;missions.step(1/50);
 expect(raw.autopilot).toBeUndefined();
 missions.gotoCoords(c,{x:0,y:0,z:-50},{straight:true,cruise:20,style:2});
 missions.step(1/50);
 expect(raw.autopilot).toMatchObject({native:{gas:expect.any(Number)}});
});

test('a seated straight task reasserts its mode after the car rejoins the roads',()=>{
 const missions=coordinateMissions(),{car:c}=car(0,0);
 missions.setStraightLineDistance(c,55);
 missions.startCoordinateTask(c,{x:0,y:0,z:60.125},{mode:2,cruise:10,style:2});
 for(let i=0;i<8;i++)missions.step(1/50);
 expect(missions.mission(c)).toBe('gotoCoords');
 missions.step(1/50);
 expect(missions.mission(c)).toBe('gotoCoordsStraight');
 missions.clear(c); // CAR_SET_IDLE does not remove the ped's task.
 expect(missions.carTaskRunning(c)).toBe(true);
 missions.step(1/50);
 expect(missions.mission(c)).toBe('gotoCoordsStraight');
 missions.cancelCarTask(c);
 missions.step(1/50);
 expect(missions.mission(c)).toBe('none');
 expect(missions.carTaskRunning(c)).toBe(false);
});

test.each([
 {mode:0,offset:5,retasked:false},
 {mode:0,offset:5.125,retasked:true},
 {mode:1,offset:2,retasked:false},
 {mode:1,offset:2.125,retasked:true},
])('seated mode $mode compares each horizontal axis against its strict retask threshold ($offset)',({mode,offset,retasked})=>{
 const missions=new ScriptCarMissions(()=>undefined),{car:c,at}=car(0,0);
 missions.gotoCoords(c,{x:0,y:0,z:-12},{accurate:mode===1,cruise:8,style:2});
 missions.tempAction(c,9,10);
 missions.startCoordinateTask(c,{x:offset,y:0,z:-12-offset},{mode,cruise:10,style:2});
 missions.step(1/50);
 // A large ordinary retask joins roads and clears the temporary action. An accurate retask changes only the goal.
 expect(missions.inTempAction(c)).toBe(mode===1||!retasked);
 at.x=retasked?offset:0;at.z=retasked?-12-offset:-12;missions.step(1/50);
 expect(missions.mission(c)).toBe('none');
});

test('an unsupported drive mode leaves the autopilot mission alone',()=>{
 const missions=new ScriptCarMissions(()=>undefined),{car:c}=car(0,0);
 missions.startCoordinateTask(c,{x:0,y:0,z:-30},{mode:4,cruise:10,style:2});
 missions.step(1/50);
 expect(missions.mission(c)).toBe('none');
 expect(missions.carTaskRunning(c)).toBe(true);
});

test('a seated racing task joins in racing mode and leaves an existing compatible straight mission alone',()=>{
 const missions=coordinateMissions(),{car:c,at}=car(0,0),goal={x:0,y:0,z:60};
 missions.startCoordinateTask(c,goal,{mode:3,cruise:10,style:2});
 missions.step(1/50);
 expect(missions.mission(c)).toBe('gotoCoordsRacing');
 at.z=50;
 missions.gotoCoords(c,goal,{straight:true,cruise:10,style:2});
 missions.tempAction(c,9,10);
 missions.step(1/50);
 expect(missions.mission(c)).toBe('gotoCoordsStraight');
 expect(missions.inTempAction(c)).toBe(true);
});

test('a wrecked, taken or removed car drops its mission',()=>{
 const missions=new ScriptCarMissions(()=>undefined),{car:c,raw}=car(0,0);
 missions.gotoCoords(c,{x:0,y:0,z:-50},{cruise:20,style:0});
 raw.occupied=true;missions.step(1/50);expect(missions.driving(c)).toBe(false);
 missions.gotoCoords(c,{x:0,y:0,z:-50},{cruise:20,style:0});raw.occupied=false;raw.disposed=true;missions.step(1/50);
 expect(missions.mission(c)).toBeUndefined();
});

test.each(['occupied','wrecked','released'] as const)('road telemetry does not survive a car becoming %s',state=>{
 const missions=signalMissions([{trafficLightState:1}]),{car:c,raw}=signalDriver();
 const drive=missions.gotoCoords(c,{x:0,y:0,z:60},{cruise:20,style:0});
 missions.step(1/50,undefined,12000);
 expect(drive.roadControl).toMatchObject({light:true,signalMs:12000});
 if(state==='released')missions.releasePlayerCar(c);
 else{raw[state]=true;missions.step(1/50,undefined,12020);}
 expect(drive.roadControl).toBeUndefined();
});

test('a temporary action runs for its time over the mission, then the mission (or the brakes) comes back',()=>{
 const missions=new ScriptCarMissions(()=>undefined),{car:c,raw}=car(0,0);
 missions.tempAction(c,6,.1);
 expect(missions.inTempAction(c)).toBe(true);
 missions.step(.05);
 expect(raw.autopilot).toMatchObject({native:{steerAngle:0,gas:0,brake:0,handbrake:true}});
 missions.step(.06);expect(missions.inTempAction(c)).toBe(false);
 missions.step(.02);expect(raw.autopilot).toEqual({steering:0,throttle:0,brake:0,handbrake:false,native:{steerAngle:0,gas:0,brake:.5,handbrake:true}});
});

test('a swerve to a stop waits 4 s as it runs out',()=>{
 const missions=new ScriptCarMissions(()=>undefined),{car:c,raw}=car(0,0);
 missions.tempAction(c,20,2);missions.step(.05);
 expect(raw.autopilot).toMatchObject({native:{steerAngle:-.25,brake:.001}});
 missions.step(1);expect(raw.autopilot).toMatchObject({native:{steerAngle:.25,brake:.001}});
 missions.step(1);expect(missions.inTempAction(c)).toBe(true);
 missions.step(.05);expect(raw.autopilot).toMatchObject({native:{steerAngle:0,gas:0,brake:.2}});
 missions.step(4);expect(missions.inTempAction(c)).toBe(false);
});

test('the temporary actions the scripts use',()=>{
 expect(scriptTempActionPedals(9,0,{forwardSpeed:0})).toEqual({swerve:0,accel:.5,brake:0,handbrake:false});
 // The swerves: TEMPACT_SWIRVELEFT(_STOP) −0.25, _RIGHT +0.25, turned back over the last 1250 ms.
 expect(scriptTempActionPedals(10,2000,{forwardSpeed:0})).toEqual({swerve:-.25,accel:0,brake:.001,handbrake:false});
 expect(scriptTempActionPedals(21,1000,{forwardSpeed:0})).toEqual({swerve:-.25,accel:0,brake:.001,handbrake:false});
 expect(scriptTempActionPedals(7,0,{forwardSpeed:0})).toEqual({swerve:1,accel:1,brake:0,handbrake:false});
 expect(scriptTempActionPedals(4,0,{forwardSpeed:0})).toEqual({swerve:1,accel:0,brake:0,handbrake:true});
 // Reversing brakes first while the car still rolls forward.
 expect(scriptTempActionPedals(22,0,{forwardSpeed:.1})).toEqual({swerve:0,accel:0,brake:.5,handbrake:false});
 expect(scriptTempActionPedals(14,0,{forwardSpeed:0})).toEqual({swerve:-1,accel:-.5,brake:0,handbrake:false});
 expect(scriptTempActionPedals(99,0,{forwardSpeed:0})).toBeUndefined();
});

/** A car with a body's bounds, for the missions that read its size. */
function sized(x:number,z:number,velocity={x:0,y:0,z:0}){
 const made=car(x,z),contacts=new Set<WorldCar>();
 Object.assign(made.raw,{nativeBody:{boundsMax:{x:1,y:2.5,z:1},boundsMin:{x:-1,y:-2.5,z:-1}},hasBodyContact:(other:WorldCar)=>contacts.has(other)});
 made.raw.car.body.linvel=()=>velocity;
 return {...made,contacts};
}

test('scripted avoid-cars styles weave around peds and objects, with their own ped exclusions',()=>{
 const missions=new ScriptCarMissions(()=>undefined),rider=sized(0,0),at={x:0,y:0,z:-5};
 const steer=()=>{
  missions.step(.02);return (rider.raw.autopilot as NonNullable<WorldCar['autopilot']>).native?.steerAngle;
 };
 let player=true,lamp=false;
 const position={x:at.x,y:-at.z,z:at.y};
 missions.weaveTraffic=()=>({peds:[{position,player}],objects:lamp?[{position,point:position,upZ:1}]:[]});
 missions.gotoCoords(rider.car,{x:0,y:0,z:-30},{straight:true,cruise:20,style:2});
 expect(steer()).toBeCloseTo(.32);
 missions.setAutopilotField(rider.car,'style',5);
 expect(steer()).toBeCloseTo(.32);
 missions.setAutopilotField(rider.car,'style',6);
 expect(steer()).toBe(0);
 lamp=true;expect(steer()).toBeCloseTo(.27);
 missions.setAutopilotField(rider.car,'style',0);
 expect(steer()).toBe(0);
 lamp=false;
 missions.player=()=>({position:at,velocity:{x:0,y:0,z:0}});
 missions.carMission(rider.car,{mission:3,cruise:20,style:2});
 expect(steer()).toBe(0);
 player=false;expect(steer()).toBeCloseTo(.32);
});

test('close ram and follow missions weave around other cars but not their own target',()=>{
 const missions=new ScriptCarMissions(()=>undefined),rider=sized(0,0,{x:0,y:0,z:-10}),target=sized(1,-10),other=sized(1,-10);
 const sample=(x:number,y:number,speed=0):WeaveVehicle=>({
  position:{x,y,z:0},centre:{x,y},forward:{x:0,y:1},right:{x:1,y:0},
  moveSpeed:{x:0,y:speed},boundsMin:{x:-1,y:-2},boundsMax:{x:1,y:2},collision:true,
 });
 const vehicles=new Map([[rider.car,sample(0,0,.2)],[target.car,sample(1,10)]]);
 missions.weaveTraffic=()=>({vehicles});
 for(const mission of [16,53]){
  missions.carMission(rider.car,{mission,target:target.car,cruise:20,style:6});
  missions.step(.02);expect(missions.mission(rider.car)).toBe(mission===16?'ramCarClose':'followCarClose');
  const pedals=()=>(rider.raw.autopilot as NonNullable<WorldCar['autopilot']>).native;
  const direct=pedals();
  expect(direct?.steerAngle).toBeCloseTo(-Math.atan(.1),6);
  vehicles.set(other.car,sample(1,10));
  missions.step(.02);
  expect(Math.abs(pedals()!.steerAngle-direct!.steerAngle)).toBeGreaterThan(.1);
  expect(pedals()).toMatchObject({gas:direct?.gas,brake:direct?.brake});
  vehicles.delete(other.car);
 }
});

test('TASK_CAR_MISSION’s numbers name the eCarMission kinds, and the escorts their sides',async()=>{
 const {CAR_MISSION,escortSide}=await import('../src/simulation/ScriptCarMissions');
 expect([CAR_MISSION[2],CAR_MISSION[4],CAR_MISSION[17],CAR_MISSION[29],CAR_MISSION[11]]).toEqual(['ramPlayerFar','blockPlayerFar','blockCarFar','escort','stopForever']);
 expect([29,30,31,32].map(escortSide)).toEqual(['left','right','rear','front']);
 expect(CAR_MISSION[20]).toBeUndefined();
 // The FARAWAY escorts are 65-68 (eCarMission, and iOS's chase strategy table); 57-59 are no escort, 60 the close drive-by.
 expect([65,66,67,68].map(n=>CAR_MISSION[n])).toEqual(['escortFar','escortFar','escortFar','escortFar']);
 expect([65,66,67,68].map(escortSide)).toEqual(['left','right','rear','front']);
 expect([57,58,59,60,61].map(n=>CAR_MISSION[n])).toEqual([undefined,undefined,undefined,'driveByClose','driveByFar']);
});

test('the block aims where the target will be, its speed counted up to 0.13 a frame',async()=>{
 const {blockTargetPoint}=await import('../src/simulation/ScriptCarMissions');
 expect(blockTargetPoint({x:0,y:0},{x:.1,y:0})).toEqual({x:6,y:0});
 const fast=blockTargetPoint({x:0,y:0},{x:.26,y:0});expect(fast.x).toBeCloseTo(7.8,6);
});

test('the escort stations beside, behind or ahead of the car it escorts',async()=>{
 const {escortStation}=await import('../src/simulation/ScriptCarMissions');
 const target={position:{x:0,y:0},right:{x:1,y:0},forward:{x:0,y:1},moveSpeed:{x:0,y:.25},halfWidth:1,halfLength:2.5};
 const own={halfWidth:1,halfLength:2.5};
 const at=(side:'left'|'right'|'rear'|'front')=>{const p=escortStation(side,target,own);return {x:p.x+0,y:p.y+0};};
 expect(at('left')).toEqual({x:-4,y:.25});expect(at('right')).toEqual({x:4,y:.25});
 expect(at('rear')).toEqual({x:0,y:-11.75});expect(at('front')).toEqual({x:0,y:12.25});
 expect(escortStation('left',{...target,right:{x:.5,y:0}},own)).toEqual({x:-2,y:.25});
 // The first addition rounds to 2300.125 before the leader advances.
 // Rounding the combined result instead would put it at exactly 2300.5.
 const moving={...target,position:{x:2304.125,y:0},halfWidth:1.0001,moveSpeed:{x:.37518,y:0}};
 expect(escortStation('left',moving,own).x).toBe(2300.500244140625);
});

test('a ram on the player closes in within the straight-line distance, and a block stops in front of a target car',()=>{
 const missions=new ScriptCarMissions(()=>undefined),{car:c}=sized(0,0);
 missions.player=()=>({position:{x:0,y:0,z:-100},velocity:{x:0,y:0,z:0}});
 expect(missions.carMission(c,{mission:2,cruise:30,style:2})).toBe(true);
 missions.step(1/50);expect(missions.mission(c)).toBe('ramPlayerFar');
 missions.player=()=>({position:{x:0,y:0,z:-15},velocity:{x:0,y:0,z:0}});
 missions.step(1/50);expect(missions.mission(c)).toBe('ramPlayerClose');
 // A car mission needs its target car.
 const other=sized(0,-8),blocker=sized(0,0);
 expect(missions.carMission(blocker.car,{mission:17,cruise:30,style:2})).toBe(false);
 expect(missions.carMission(blocker.car,{mission:17,target:other.car,cruise:30,style:2})).toBe(true);
 missions.step(1/50);expect(missions.mission(blocker.car)).toBe('blockCarClose');
 // Inside 5 units of where the target will be it holds the handbrake; past 10 it blocks again.
 other.at.z=-4;missions.step(1/50);expect(missions.mission(blocker.car)).toBe('blockCarStop');
 other.at.z=-12;missions.step(1/50);expect(missions.mission(blocker.car)).toBe('blockCarClose');
 // The target gone, the mission ends.
 other.raw.disposed=true;missions.step(1/50);expect(missions.mission(blocker.car)).toBe('none');
});

test('a close RAMCAR reverses only after hitting its own target below the 3D speed limit',()=>{
 const missions=new ScriptCarMissions(()=>undefined),velocity={x:0,y:0,z:0},rammer=sized(0,0,velocity),target=sized(0,-20);
 const pedals=()=>((rammer.raw.autopilot as NonNullable<WorldCar['autopilot']>).native!);
 missions.carMission(rammer.car,{mission:15,target:target.car,cruise:20,style:2});
 rammer.contacts.add(target.car);
 missions.step(.02);expect(missions.mission(rammer.car)).toBe('ramCarFar');
 target.at.x=3;target.at.z=-6;missions.step(.02);
 expect(missions.mission(rammer.car)).toBe('ramCarClose');
 expect(missions.inTempAction(rammer.car)).toBe(false);
 rammer.contacts.clear();rammer.contacts.add(sized(0,-4).car);
 missions.step(.02);expect(missions.inTempAction(rammer.car)).toBe(false);
 const steer=pedals().steerAngle;
 rammer.contacts.add(target.car);
 velocity.y=2;missions.step(.02);expect(missions.inTempAction(rammer.car)).toBe(false);
 velocity.y=0;missions.tempAction(rammer.car,7,1);missions.step(.02);
 expect(pedals()).toMatchObject({gas:-.5,brake:0,handbrake:false});
 expect(pedals().steerAngle).toBeCloseTo(-steer,5);
 missions.step(.4);rammer.contacts.clear();
 missions.step(.79);expect(missions.inTempAction(rammer.car)).toBe(true);
 missions.step(.02);expect(missions.inTempAction(rammer.car)).toBe(false);
 missions.step(.02);expect(pedals().gas).toBeGreaterThan(0);
 expect(missions.mission(rammer.car)).toBe('ramCarClose');
 target.at.x=0;target.at.z=-25;missions.step(.02);expect(missions.mission(rammer.car)).toBe('ramCarClose');
 target.at.z=-25.01;missions.step(.02);expect(missions.mission(rammer.car)).toBe('ramCarFar');
});

test('a scripted player ram lets the side turn finish, then reverses briefly only if the player vehicle is moving',()=>{
 const missions=new ScriptCarMissions(()=>undefined),velocity={x:0,y:0,z:0},own={x:0,y:0,z:0},player=sized(0,-1,velocity),rammer=sized(1.8,0,own);
 rammer.raw.randomSeed=3;
 const pedals=()=>((rammer.raw.autopilot as NonNullable<WorldCar['autopilot']>).native!);
 missions.player=()=>({position:player.at,vehicle:player.car,velocity});
 missions.carMission(rammer.car,{mission:3,cruise:20,style:2});
 missions.step(.02);expect(missions.inTempAction(rammer.car)).toBe(true);
 expect(pedals().steerAngle).not.toBe(1);
 rammer.contacts.add(player.car);missions.step(.02);
 expect(pedals()).toMatchObject({steerAngle:1,gas:1});
 missions.step(.24);expect(pedals().gas).toBe(1);
 velocity.y=2.5;own.z=-3;missions.step(.02);expect(pedals()).toMatchObject({gas:0,brake:.5,handbrake:false});
 rammer.contacts.clear();own.z=0;
 missions.step(.04);expect(missions.inTempAction(rammer.car)).toBe(true);
 missions.step(.02);expect(missions.inTempAction(rammer.car)).toBe(false);
 rammer.contacts.add(player.car);velocity.y=0;missions.step(.02);expect(pedals().gas).toBe(-.5);
 rammer.contacts.clear();missions.step(.79);expect(missions.inTempAction(rammer.car)).toBe(true);
 missions.step(.02);expect(missions.inTempAction(rammer.car)).toBe(false);
});

test('a close rammer backs out of a recent collision after a one-second jam and keeps its mission',()=>{
 const missions=new ScriptCarMissions(()=>undefined),rammer=sized(0,0);
 const pedals=()=>((rammer.raw.autopilot as NonNullable<WorldCar['autopilot']>).native!);
 missions.player=()=>({position:{x:4,y:0,z:-8},velocity:{x:0,y:0,z:0}});
 missions.carMission(rammer.car,{mission:3,cruise:20,style:2});
 missions.step(2,undefined,20000);missions.step(2,undefined,22000);
 expect(missions.inTempAction(rammer.car)).toBe(false);
 const steer=pedals().steerAngle;
 rammer.raw.collisionAge=.5;
 missions.step(1,undefined,23000);
 expect(missions.inTempAction(rammer.car)).toBe(false);
 missions.step(.25,undefined,23250);
 expect(missions.inTempAction(rammer.car)).toBe(true);
 expect(pedals()).toMatchObject({steerAngle:-steer,gas:-.5,brake:0});
 expect(missions.mission(rammer.car)).toBe('ramPlayerClose');
 missions.step(1.5,undefined,24750);
 expect(missions.inTempAction(rammer.car)).toBe(true);
 rammer.raw.collisionAge=.51;
 missions.step(.25,undefined,25000);missions.step(.25,undefined,25250);
 expect(missions.inTempAction(rammer.car)).toBe(false);
 expect(pedals().gas).toBeGreaterThan(0);
});

test('close following and stop-for-cars rams do not use the one-second jam recovery',()=>{
 const missions=new ScriptCarMissions(()=>undefined),follower=sized(0,0),rammer=sized(0,0),target=sized(0,-6);
 rammer.raw.randomSeed=3;
 follower.raw.collisionAge=rammer.raw.collisionAge=0;
 missions.player=()=>({position:target.at,velocity:{x:0,y:0,z:0}});
 missions.carMission(follower.car,{mission:53,target:target.car,cruise:20,style:2});
 missions.carMission(rammer.car,{mission:3,cruise:20,style:0});
 missions.step(.25);missions.step(1.25);
 expect(missions.inTempAction(follower.car)).toBe(false);
 expect(missions.inTempAction(rammer.car)).toBe(false);
 missions.step(20.25);
 expect(missions.inTempAction(rammer.car)).toBe(false);
 missions.step(.25);
 expect(missions.inTempAction(rammer.car)).toBe(true);
 expect(missions.inTempAction(follower.car)).toBe(false);
});

test.each([[0,0],[4,7]])('a blocked coordinate drive waits for the native jam deadline in style %i with seed %i',(style,seed)=>{
 const missions=new ScriptCarMissions(()=>undefined),driver=sized(0,0);
 Object.assign(driver.raw,{randomSeed:seed,collisionAge:.1});
 const start=10000,duration=20000+500*seed,drive=missions.gotoCoords(driver.car,{x:0,y:0,z:-18},{straight:true,cruise:8,style});
 const tick=(now:number)=>{missions.step(.02,undefined,now);return driver.car.autopilot?.native?.gas;};
 expect(tick(start)).toBeGreaterThan(0);
 expect(tick(start+1001)).toBeGreaterThan(0);
 expect(tick(start+duration)).toBeGreaterThan(0);
 expect(tick(start+duration+1)).toBe(-.5);
 expect(drive.temp?.action).toBe(TEMPACT.reverse);
 expect(drive.style).toBe(style);
 expect(missions.mission(driver.car)).toBe('gotoCoordsStraight');
});

test.each(['escort','wander'] as const)('starting a seated %s task starts a working engine and gives the new order its own wait',kind=>{
 const missions=new ScriptCarMissions(()=>undefined),driver=sized(0,0),bike=sized(0,-12);
 const c=Object.assign(driver.car,{engineRunning:false,engineBroken:false,collisionAge:0});
 missions.gotoCoords(c,{x:0,y:0,z:-25},{straight:true,cruise:10,style:0});
 missions.step(.02,undefined,1000);
 missions.step(.02,undefined,19500);
 const start=()=>kind==='escort'
  ?missions.carMission(c,{mission:29,target:bike.car,cruise:30.5,style:2})
  :missions.wander(c,{cruise:20.5,style:2});
 start();
 expect(c.engineRunning).toBe(true);
 expect(missions.autopilotSettings(c)).toEqual({cruiseSpeed:kind==='escort'?30:20,drivingStyle:2});
 missions.step(.02,undefined,19520);
 expect(missions.inTempAction(c)).toBe(false);
 c.engineBroken=true;
 start();
 expect(c.engineRunning).toBe(false);
});

test('a new coordinate order resets the jam deadline for the same stopped car',()=>{
 const missions=new ScriptCarMissions(()=>undefined),driver=sized(0,0);
 driver.raw.collisionAge=0;
 const order=(z:number)=>missions.gotoCoords(driver.car,{x:0,y:0,z},{straight:true,cruise:8,style:0});
 order(-18);missions.step(.02,undefined,10000);
 missions.step(.02,undefined,29000);
 order(-16);missions.step(.02,undefined,30001);
 expect(driver.car.autopilot?.native?.gas).toBeGreaterThan(0);
 missions.step(.02,undefined,49001);
 expect(driver.car.autopilot?.native?.gas).toBe(-.5);
});

test('an escort catches up independently of cruise and brakes when the station falls behind',()=>{
 const missions=new ScriptCarMissions(()=>undefined);
 const leader=sized(0,-20,{x:0,y:0,z:-10}),escort=sized(0,0,{x:0,y:0,z:-20});
 missions.player=()=>({position:{x:0,y:0,z:-20},velocity:{x:0,y:0,z:0}});
 expect(missions.carMission(escort.car,{mission:31,target:leader.car,cruise:1,style:0})).toBe(true);
 const pedals=()=>{
  missions.step(1/50);
  return (escort.raw.autopilot as NonNullable<WorldCar['autopilot']>).native;
 };
 // The controller caps catch-up at the leader's speed plus ten even when the cruise speed is one.
 expect(pedals()).toMatchObject({gas:0,brake:Math.fround(.1),steerAngle:0,handbrake:false});
 expect(missions.mission(escort.car)).toBe('escort');
 escort.at.z=9;expect(pedals()).toMatchObject({gas:0,brake:Math.fround(.1),steerAngle:0,handbrake:false});
 escort.raw.car.body.linvel=()=>({x:0,y:0,z:-5});
 expect(pedals()).toMatchObject({gas:1,brake:0,steerAngle:0,handbrake:false});
 escort.at.z=-4;expect(pedals()?.gas).toBeCloseTo(.96);
 escort.raw.car.body.linvel=()=>({x:0,y:0,z:-20});
 expect(pedals()?.brake).toBeCloseTo(.42);
 escort.at.z=-8;expect(pedals()).toMatchObject({gas:0,brake:Math.fround(.1),steerAngle:0,handbrake:false});
 escort.at.z=-12;expect(pedals()).toMatchObject({gas:0,brake:1,steerAngle:0,handbrake:false});
});

test('a script freeze does not count as a jam or cancel a drive when the vehicle is released',()=>{
 const missions=new ScriptCarMissions(()=>undefined),driver=sized(0,0);
 Object.assign(driver.raw,{randomSeed:0,collisionAge:.1});
 const drive=missions.gotoCoords(driver.car,{x:0,y:0,z:-18},{straight:true,cruise:8,style:0});
 missions.step(.02,undefined,10000);
 driver.car.frozen=true;
 missions.step(.02,undefined,31000);
 expect(drive.temp).toBeUndefined();
 expect(driver.car.autopilot?.native?.gas).toBeGreaterThan(0);
 driver.car.frozen=false;
 missions.step(.02,undefined,31020);
 expect(driver.car.autopilot?.native?.gas).toBeGreaterThan(0);
 expect(missions.mission(driver.car)).toBe('gotoCoordsStraight');
});

test('a car that makes no headway through every recovery is set down on its route, out of the player\'s sight',()=>{
 const player={position:{x:0,y:0,z:200},velocity:{x:0,y:0,z:0}};
 const missions=new ScriptCarMissions(()=>undefined),{car:c,raw}=car(0,0);missions.player=()=>player as never;
 let at={x:0,y:0,z:0},rotation={x:0,y:0,z:0,w:1};
 raw.car.body={translation:()=>at,rotation:()=>rotation,linvel:()=>({x:0,y:0,z:0}),setTranslation:(p:any)=>{at={...p};},setRotation:(q:any)=>{rotation={...q};},setLinvel(){},setAngvel(){}} as never;
 missions.gotoCoords(c,{x:0,y:0,z:-500},{cruise:20,style:0});
 const m=(missions as any).missions.get(c);
 // A route link running native north from (0,20) to (0,40).
 const link={from:{position:[0,20,5]},to:{position:[0,40,5]},navigationAddress:{area:0,node:0},
  navigation:{position:[0,30],direction:[0,1],sameLanes:1,oppositeLanes:1},start:{x:0,z:-20},end:{x:0,z:-40},length:20,dx:0,dz:-20};
 m.kind='gotoCoords';m.link=link;m.route=[];
 // A distant companion can be held by the mission for longer than the recovery deadline.
 c.frozen=true;
 for(let i=0;i<50*10;i++)missions.step(1/50);
 expect(missions.unstuck).toBe(0);
 expect(at).toEqual({x:0,y:0,z:0});
 c.frozen=false;
 for(let i=0;i<50*7;i++)missions.step(1/50);
 expect(at).toEqual({x:0,y:0,z:0});
 for(let i=0;i<50*2;i++)missions.step(1/50);
 // On the link's lane point, a unit over the road, facing along it.
 expect(at.y).toBe(6);expect(Math.abs(at.z+30)).toBeLessThan(.01);
 expect((missions as any).unstuck).toBe(1);
 // Within sight of the player it waits.
 player.position={x:0,y:0,z:-5};at={x:0,y:0,z:0};
 for(let i=0;i<50*10;i++)missions.step(1/50);
 expect((missions as any).unstuck).toBe(1);
 // Out of sight but with no collision streamed in under the lane point, it waits too; with some, it is set on it.
 player.position={x:0,y:0,z:200};at={x:0,y:0,z:0};m.link=link;m.route=[];
 const asked:number[]=[];missions.ground=(_x,_z,from)=>{asked.push(from);return undefined;};
 for(let i=0;i<50*10;i++)missions.step(1/50);
 expect((missions as any).unstuck).toBe(1);expect(asked[0]).toBe(9);
 missions.ground=()=>7.5;
 for(let i=0;i<50*10;i++)missions.step(1/50);
 expect((missions as any).unstuck).toBe(2);expect(at.y).toBe(8.5);
 // If only a distant area is loaded, its nearest road is not a recovery point.
 at={x:-2000,y:0,z:0};
 for(let i=0;i<50*10;i++)missions.step(1/50);
 expect(at).toEqual({x:-2000,y:0,z:0});
 expect(missions.unstuck).toBe(2);
});

test.each([[0,0,0],[1,10,10],[2,20,20],[3,20,20],[4,0,0],[5,20,20],[6,10,20]])(
 'road style %i applies the pedestrian and barrier cap (%i) independently of a parked car (%i)',(style,withBarrier,withVehicle)=>{
  const missions=signalMissions([]),{car:c}=signalDriver(),point=(y:number)=>({x:-2.7,y:-y,z:0});
  const rect=(y:number)=>({position:point(y),centre:point(y),front:2.4,back:2.4,halfWidth:1,forward:{x:0,y:-1,z:0},moveSpeed:{x:0,y:0}});
  const drive=missions.gotoCoords(c,{x:0,y:0,z:60},{cruise:20,style});
  const driveLimit=()=>{missions.step(1/50);return drive.roadControl?.trafficSpeed;};
  missions.traffic=()=>[{vehicle:c,...rect(0)},{vehicle:{},...rect(5)}];
  expect(driveLimit()).toBe(withVehicle);
  missions.traffic=undefined;
  missions.roadHazards=()=>({peds:[point(8)],barriers:[]});
  const cap=20*4.6/13;
  expect(driveLimit()).toBeCloseTo(withBarrier===0?cap:withBarrier===10?(20+cap)/2:20);
  expect(c.honkAtPed).toBe(withBarrier<20);
  missions.roadHazards=()=>({peds:[point(8)],barriers:[{position:point(6),centre:point(6),radius:1}]});
  expect(driveLimit()).toBe(withBarrier);
 });

test.each([false,true])('a mission car resolves a head-on standoff at a red light with player blocker %s',(playerBlocker)=>{
 const missions=signalMissions([{trafficLightState:1}]),{car:c,raw}=signalDriver(),blocker=car(-2.7,5).car;
 raw.car.body.linvel=()=>({x:0,y:0,z:0});
 const rect=(nativeY:number,direction:number,vehicle:WorldCar)=>{
  const point={x:-2.7,y:nativeY,z:0};
  return {vehicle,position:point,centre:point,forward:{x:0,y:direction,z:0},moveSpeed:{x:0,y:0},front:2.4,back:2.4,halfWidth:1};
 };
 missions.traffic=()=>[rect(0,-1,c),rect(-5,1,blocker)];
 missions.player=()=>({position:{x:0,y:0,z:0},vehicle:playerBlocker?blocker:undefined,velocity:{x:0,y:0,z:0}});
 const drive=missions.gotoCoords(c,{x:0,y:0,z:60},{cruise:20,style:0});
 missions.step(.02,undefined,12000);
 expect(drive.roadControl).toMatchObject({light:true,trafficSpeed:0});
 missions.step(.02,undefined,27000);
 expect(drive.roadControl?.trafficSpeed).toBe(0);
 missions.step(.02,undefined,27001);
 expect(drive.roadControl?.trafficSpeed).toBeCloseTo(playerBlocker?0:12);
 expect(drive.roadControl?.light).toBe(playerBlocker);
 expect(missions.autopilotSettings(c)?.drivingStyle).toBe(playerBlocker?0:2);
});

test('mission road scans share one live traffic sample per step',()=>{
 const missions=signalMissions([]),first=signalDriver().car,second=signalDriver().car;
 const rect=(x:number,vehicle:WorldCar)=>{
  const point={x,y:0,z:0};
  return {vehicle,position:point,centre:point,forward:{x:0,y:-1,z:0},moveSpeed:{x:0,y:0},front:2.4,back:2.4,halfWidth:1};
 };
 const traffic=vi.fn(()=>[rect(-2.7,first),rect(2.7,second)]);
 missions.traffic=traffic;
 const drives=[first,second].map(c=>missions.gotoCoords(c,{x:0,y:0,z:60},{cruise:20,style:0}));
 missions.step(.02);
 expect(drives.every(drive=>drive.roadControl!==undefined)).toBe(true);
 expect(traffic).toHaveBeenCalledTimes(1);
 missions.step(.02);
 expect(traffic).toHaveBeenCalledTimes(2);
});

test.each([[6,0.2],[4.5,1]])('a pedestrian %f ahead queues brake %f for four seconds after the road scan',(distance,brake)=>{
 const missions=signalMissions([]),{car:c}=signalDriver();
 const drive=missions.gotoCoords(c,{x:0,y:0,z:60},{cruise:20,style:6});
 missions.roadHazards=()=>({peds:[{x:-2.7,y:-distance,z:0}],barriers:[]});
 missions.step(.5);
 expect(drive.roadControl?.trafficSpeed).toBeLessThan(20);
 expect(c.honkAtPed).toBe(true);
 expect(missions.inTempAction(c)).toBe(true);
 missions.roadHazards=undefined;
 missions.step(4); // At expiration the action is still selected.
 expect(c.autopilot?.native).toEqual({steerAngle:0,gas:0,brake,handbrake:false});
 expect(drive.roadControl).toBeUndefined();
 expect(c.honkAtPed).toBe(false);
 expect(missions.inTempAction(c)).toBe(true);
 missions.step(.5);
 expect(c.autopilot?.native?.brake).toBe(brake);
 expect(missions.inTempAction(c)).toBe(false);
 missions.step(.5);
 expect(drive.roadControl?.trafficSpeed).toBe(20);
 expect(c.autopilot?.native?.gas).toBeGreaterThan(0);
});

test('only a reverse action that invokes road following can queue a pedestrian stop, applied next frame',()=>{
 const missions=signalMissions([]),{car:c}=signalDriver();
 missions.gotoCoords(c,{x:0,y:0,z:60},{cruise:20,style:0});
 missions.roadHazards=()=>({peds:[{x:-2.7,y:-4.5,z:0}],barriers:[]});
 missions.tempAction(c,TEMPACT.reverse,2);
 missions.step(1/50);
 expect(c.autopilot?.native?.brake).toBe(.5);
 missions.step(1/50);
 expect(c.autopilot?.native?.brake).toBe(1);
});

test('the traffic scan keeps its last accepted vehicle reference and the next physics frame clears it',()=>{
 const missions=signalMissions([]),{car:c}=signalDriver(),rect={front:2.4,back:2.4,halfWidth:1,forward:{x:0,y:-1,z:0},moveSpeed:{x:0,y:0}},at=(y:number)=>({position:{x:-2.7,y:-y,z:0},centre:{x:-2.7,y:-y,z:0},...rect}),near={},last={},goal={x:0,y:0,z:60};
 missions.traffic=()=>[{vehicle:c,...at(0)},{vehicle:near,...at(5)},{vehicle:last,...at(10)}];
 missions.gotoCoords(c,goal,{cruise:20,style:0});missions.step(1/50);expect(c.obstructingEntity).toBe(last);
 // Reading the reference does not redo the scan: moving a target takes effect at the next controller frame.
 missions.traffic=()=>[{vehicle:c,...at(0)},{vehicle:last,...at(-10)}];expect(c.obstructingEntity).toBe(last);missions.step(1/50);expect(c.obstructingEntity).toBeUndefined();
 missions.traffic=()=>[{vehicle:c,...at(0)},{vehicle:near,...at(5)}];missions.step(1/50);expect(c.obstructingEntity).toBe(near);
 missions.gotoCoords(c,goal,{cruise:20,style:2});missions.step(1/50);expect(c.obstructingEntity).toBeUndefined();
 missions.gotoCoords(c,goal,{cruise:20,style:0,straight:true});missions.step(1/50);expect(c.obstructingEntity).toBeUndefined();
});

test('the racing mission never turns straight near the point; the racing command does without a road route',()=>{
 const missions=new ScriptCarMissions(()=>undefined),{car:c,at}=car(0,0);
 // CCarAI::GetCarToGoToCoorsRacing: MISSION_GOTOCOORDINATES_RACING whatever JoinCarWithRoadSystemGotoCoors answers.
 missions.gotoCoords(c,{x:0,y:0,z:-50},{cruise:20,style:0,racing:'always'});
 expect(missions.mission(c)).toBe('gotoCoordsRacing');
 // UpdateCarAI has no case for it: inside the straight-line distance, and inside 3 units, it is still racing.
 at.z=-45;missions.step(1/50);expect(missions.mission(c)).toBe('gotoCoordsRacing');
 at.z=-49;missions.step(1/50);expect(missions.mission(c)).toBe('gotoCoordsRacing');
 // CAR_GOTO_COORDINATES_RACING: STRAIGHTLINE when the join finds no road route.
 const other=car(0,0);
 missions.gotoCoords(other.car,{x:0,y:0,z:-50},{cruise:20,style:0,racing:'orStraight'});
 expect(missions.mission(other.car)).toBe('gotoCoordsStraight');
});

test.each([3,60])('reassigning mission %i keeps the same vehicle on the same side of the rider',mission=>{
 let draw=0;
 const missions=new ScriptCarMissions(()=>undefined,()=>((draw++)%2)/32768);
 const even=sized(0,0),odd=sized(0,0),leader=sized(0,-15);
 even.raw.randomSeed=0;
 odd.raw.randomSeed=3;
 missions.player=()=>({position:leader.at,velocity:{x:0,y:0,z:-5},vehicle:leader.car});
 const steer=(driver:typeof even)=>{
  expect(missions.carMission(driver.car,{mission,cruise:20,style:2,targetPlayer:true})).toBe(true);
  missions.step(1/50);
  return (driver.raw.autopilot as {native:{steerAngle:number}}).native.steerAngle;
 };
 const first=steer(even),second=steer(even),other=steer(odd);
 expect(second).toBeCloseTo(first);
 expect(other*first).toBeLessThan(0);
});

test('the drive-by missions close in at the switch distance and drive 10 units off the target (iOS 0x100199968)',()=>{
 const missions=new ScriptCarMissions(()=>undefined),{car:c,at}=car(0,0);
 const player={position:{x:0,y:0,z:-60},velocity:{x:0,y:0,z:0}};
 missions.player=()=>player as never;
 // DO_DRIVEBY_FARAWAY with no target car or player clears; at the player it drives.
 expect(missions.carMission(c,{mission:61,cruise:20,style:2})).toBe(false);
 expect(missions.carMission(c,{mission:61,cruise:20,style:2,targetPlayer:true})).toBe(true);
 expect(missions.mission(c)).toBe('driveByFar');
 at.z=-45;missions.step(1/50);expect(missions.mission(c)).toBe('driveByClose');
 // Back past the far distance (the straight-line distance and 5) it is FARAWAY again.
 at.z=40;missions.step(1/50);expect(missions.mission(c)).toBe('driveByFar');
});

test.each([[-2,-1],[2,1]])('a braking escort clears a pedalling bicycle at z=%i only after sustained contact',(z,direction)=>{
 const missions=new ScriptCarMissions(()=>undefined),driver=sized(0,0),bike=sized(0,z);
 Object.assign(bike.raw,{modelId:481,gasPedal:0});
 missions.player=()=>({position:bike.at,vehicle:bike.car,velocity:{x:0,y:0,z:0}});
 missions.carMission(driver.car,{mission:31,target:bike.car,cruise:30,style:3});
 const gas=(frames:number)=>{
  for(let i=0;i<frames;i++)missions.step(.02);
  return driver.car.autopilot!.native!.gas;
 };
 driver.contacts.add(bike.car);
 expect(gas(75)).toBe(0);
 bike.car.gasPedal=1;
 expect(gas(40)).toBe(0);
 driver.contacts.clear();
 expect(gas(20)).toBe(0);
 driver.contacts.add(bike.car);
 expect(gas(40)).toBe(0);
 expect(gas(15)*direction).toBeGreaterThan(0);
 driver.contacts.clear();
 expect(gas(50)).toBe(0);
 expect(missions.mission(driver.car)).toBe('escort');
});

test.each([30,60,120])('a stalled side escort does not pulse the throttle into the rider at %i Hz',hz=>{
 const ai=new ScriptCarMissions(()=>undefined),car=sized(0,0),bike=sized(1.57,-.4);
 Object.assign(bike.raw,{modelId:481,gasPedal:1});
 ai.player=()=>({position:bike.at,vehicle:bike.car,velocity:{x:0,y:0,z:0}});
 ai.carMission(car.car,{mission:29,target:bike.car,cruise:30,style:3});
 const step=(z:number)=>{
  bike.at.z=z;
  ai.step(1/hz);
  return car.car.autopilot!.native!;
 };
 // Crossing the half-metre threshold normally starts the car.
 expect(step(-.6).gas).toBeGreaterThan(0);
 car.contacts.add(bike.car);
 for(let i=0;i<hz;i++){
  const pedals=step(i%2?-.6:-.4);
  expect(pedals.gas).toBe(0);
  expect(pedals.brake).toBeGreaterThan(0);
 }
 step(-.6);
 expect(step(-.6).gas).toBeLessThan(0);
});

test('a creeping side escort counts the squeeze but brakes before reversing',()=>{
 const ai=new ScriptCarMissions(()=>undefined),velocity={x:0,y:0,z:-.8};
 const car=sized(0,0,velocity),bike=sized(1.57,-.4,{...velocity});
 Object.assign(bike.raw,{modelId:481,gasPedal:1});
 ai.player=()=>({position:bike.at,vehicle:bike.car,velocity:bike.car.car.body.linvel()});
 ai.carMission(car.car,{mission:29,target:bike.car,cruise:30,style:3});
 car.contacts.add(bike.car);
 const step=()=>{
  ai.step(.02);
  return car.car.autopilot!.native!;
 };
 for(let i=0;i<60;i++){
  const controls=step();
  expect(controls.gas).toBe(0);
  expect(controls.brake).toBeGreaterThan(0);
 }
 // The rider should not have to spend another second wedged here.
 velocity.z=0;
 expect(step().gas).toBeLessThan(0);
});

test('pedal taps count towards clearing an escort, a sustained release cancels the request',()=>{
 const missions=new ScriptCarMissions(()=>undefined),driver=sized(0,0),bike=sized(0,2);
 Object.assign(bike.raw,{modelId:481,gasPedal:0});
 driver.contacts.add(bike.car);
 missions.player=()=>({position:bike.at,vehicle:bike.car,velocity:{x:0,y:0,z:0}});
 missions.carMission(driver.car,{mission:31,target:bike.car,cruise:30,style:3});
 const step=(frames:number,pedal:number)=>{
  bike.car.gasPedal=pedal;
  for(let i=0;i<frames;i++)missions.step(.02);
  return driver.car.autopilot!.native!.gas;
 };
 expect(step(40,1)).toBe(0);
 expect(step(20,0)).toBe(0);
 for(let i=0;i<3;i++){
  expect(step(10,1)).toBe(0);
  expect(step(4,0)).toBe(0);
 }
 expect(step(14,1)).toBeGreaterThan(0);
});

test('a side escort yields at a crossing before it enters the path of a moving bicycle',()=>{
 // Recorded near the first junction. The bike was travelling east at 19.9 m/s.
 // The southbound car was closing from the left and reached the same spot.
 const predict=(x:number,y:number,vx:number,vy:number,height=0,model=481,speed=19.9)=>{
  const missions=new ScriptCarMissions(()=>undefined),bike=sized(0,0,{x:speed,y:0,z:0});
  bike.raw.car.body.rotation=()=>({x:0,y:-Math.SQRT1_2,z:0,w:Math.SQRT1_2});
  Object.assign(bike.raw,{modelId:model,nativeBody:{boundsMax:{x:.4,y:1,z:1}}});
  const driver=sized(x,-y,{x:vx,y:0,z:-vy});
  driver.at.y=height;
  driver.raw.car.body.rotation=()=>({x:0,y:1,z:0,w:0});
  missions.player=()=>({position:bike.at,vehicle:bike.car,velocity:{x:speed,y:0,z:0}});
  missions.carMission(driver.car,{mission:29,target:bike.car,cruise:30,style:3});
  missions.step(.02);
  return driver.car.autopilot!.native!;
 };
 expect(predict(15.5,11,4.3,-12.7)).toMatchObject({gas:0,brake:1,handbrake:false});
 expect(predict(9.2,5.8,-.2,-13.6).brake).toBe(1);
 // A slow uphill rider can still be directly in the path of the bumper.
 expect(predict(2.8,8,0,-8,0,481,2.4).brake).toBe(1);
 // The nose arrives within the prediction window, but the cyclist only
 // reaches the junction later. Stopping now would block the intersection.
 expect(predict(29,14,0,-10).brake).toBeLessThan(1);
 // Different decks, a crossing behind the bike, a vehicle moving away and
 // an ordinary car in formation all retain the standard steering decision.
 expect(predict(15.5,11,4.3,-12.7,5).brake).toBeLessThan(1);
 expect(predict(-3,11,4.3,-12.7).brake).toBeLessThan(1);
 expect(predict(15.5,11,4.3,12.7).brake).toBeLessThan(1);
 expect(predict(15.5,11,4.3,-12.7,0,426).brake).toBeLessThan(1);
});

test('a fast side escort leaves space for a sharp turn without braking in ordinary formation',()=>{
 const drive=(gap:number,speed:number,ahead=3.8,height=0)=>{
  const ai=new ScriptCarMissions(()=>undefined),car=sized(-gap,ahead,{x:0,y:0,z:-speed});
  const velocity={x:0,y:0,z:-5};
  const bike=sized(0,0,velocity);
  Object.assign(bike.raw,{modelId:481,nativeBody:{boundsMax:{x:.4,y:1,z:1}}});
  car.at.y=height;
  ai.player=()=>({position:bike.at,vehicle:bike.car,velocity});
  ai.carMission(car.car,{mission:29,target:bike.car,cruise:30,style:3});
  ai.step(1/60);
  return car.car.autopilot!.native!;
 };
 expect(drive(2.75,10)).toMatchObject({gas:0,brake:1});
 expect(drive(2.75,6).brake).toBeLessThan(1);
 expect(drive(4,10).brake).toBeLessThan(1);
 expect(drive(2.75,10,7).brake).toBeLessThan(1);
 expect(drive(2.75,10,3.8,5).brake).toBeLessThan(1);
});

test('only a converging side escort corrects its heading alongside a moving bicycle',()=>{
 const steer=(x:number,vx:number,z=.1,height=0,model=481,speed=16)=>{
  const missions=new ScriptCarMissions(()=>undefined);
  const velocity={x:0,y:0,z:-speed},bike=sized(0,0,velocity);
  Object.assign(bike.raw,{modelId:model,nativeBody:{boundsMax:{x:.4,y:1,z:1}}});
  const driver=sized(x,z,{x:vx,y:0,z:-speed});
  driver.at.y=height;
  missions.player=()=>({position:bike.at,vehicle:bike.car,velocity});
  missions.carMission(driver.car,{mission:x<0?29:30,target:bike.car,cruise:30,style:3});
  missions.step(.02);
  return driver.car.autopilot!.native!.steerAngle;
 };
 expect(steer(-2.2,2.8)).toBeGreaterThan(0);
 expect(steer(2.2,-2.8)).toBeLessThan(0);
 expect(steer(-2.2,0)).toBe(0);
 expect(steer(-2.2,-2.8)).toBe(0);
 expect(steer(-5,2.8)).toBe(0);
 expect(steer(-2.2,2.8,-5)).toBe(0);
 expect(steer(-2.2,2.8,.1,5)).toBe(0);
 expect(steer(-2.2,2.8,.1,0,426)).toBe(0);
 expect(steer(-2.2,2.8,.1,0,481,0)).toBe(0);
});

test('a jammed rider can request release without wheel torque, but braking cancels it',()=>{
 const missions=new ScriptCarMissions(()=>undefined),driver=sized(0,0),bike=sized(0,2);
 const pressures={accelerate:1,reverse:0};
 Object.assign(bike.raw,{modelId:481,gasPedal:0,pedalPressures:pressures});
 missions.player=()=>({position:bike.at,vehicle:bike.car,velocity:{x:0,y:0,z:0}});
 missions.carMission(driver.car,{mission:31,target:bike.car,cruise:30,style:3});
 const hold=(frames:number,contact=true)=>{
  if(contact)driver.contacts.add(bike.car);else driver.contacts.clear();
  for(let i=0;i<frames;i++)missions.step(.02);
  return driver.car.autopilot!.native!.gas;
 };
 expect(hold(40)).toBe(0);
 pressures.reverse=1;expect(hold(30)).toBe(0);
 pressures.reverse=0;expect(hold(36)).toBe(0);
 expect(hold(3,false)).toBe(0);
 expect(hold(15)).toBeGreaterThan(0);
});

test('a mission bicycle leaves space only for a rider closing into its path',()=>{
 const approach=(x:number,vx:number,speed=7.4,height=0,model=481,z=-5)=>{
  const missions=new ScriptCarMissions(()=>undefined);
  const velocity={x:vx,y:0,z:-speed};
  const rider=sized(0,0,{x:0,y:0,z:-15.7}),lead=sized(x,z,velocity);
  for(const bike of [rider,lead])Object.assign(bike.raw,{modelId:481,nativeBody:{boundsMax:{x:.35,y:1,z:1},boundsMin:{x:-.35,y:-1,z:-.5}}});
  Object.assign(lead.raw,{modelId:model});lead.at.y=height;
  missions.player=()=>({position:lead.at,vehicle:lead.car,velocity});
  missions.gotoCoords(rider.car,{x:0,y:0,z:-100},{straight:true,cruise:30,style:3});
  missions.step(1/60);
  return (rider.raw.autopilot as {native:{brake:number;gas:number;bmxPedalBurst?:number}}).native;
 };
 for(const pedals of [approach(0,0),approach(2,-4),approach(-2,4)]){
  expect(pedals.brake).toBe(1);
  expect(pedals.gas).toBe(0);
  expect(pedals.bmxPedalBurst).toBeUndefined();
 }
 for(const pedals of [approach(2,0),approach(-2,-3),approach(0,0,18),approach(0,0,0),approach(0,0,-8),
  approach(0,0,7,4),approach(0,0,7,0,412),approach(0,0,7,0,481,5),approach(0,0,7,0,481,-19)]){
  expect(pedals.brake).toBeLessThan(1);
 }
});

test.each([[29,1],[30,-1]])('a side escort clears the wheel then moves toward its own side for mission %i',(mission,side)=>{
 const missions=new ScriptCarMissions(()=>undefined),driver=sized(0,0),bike=sized(0,3.5);
 Object.assign(bike.raw,{modelId:481,gasPedal:1});
 missions.player=()=>({position:bike.at,vehicle:bike.car,velocity:{x:0,y:0,z:0}});
 missions.carMission(driver.car,{mission,target:bike.car,cruise:30,style:3});
 driver.contacts.add(bike.car);
 const after=(frames:number)=>{
  for(let i=0;i<frames;i++)missions.step(.02);
  return driver.car.autopilot!.native!;
 };
 expect(after(54)).toMatchObject({gas:.65,steerAngle:0});
 driver.contacts.clear();
 expect(after(12).steerAngle*side).toBeGreaterThan(0);
 expect(after(48).gas).toBe(0);
});

test('a side escort gives a braking bicycle time to turn and resumes normal steering',()=>{
 const missions=new ScriptCarMissions(()=>undefined);
 const driver=sized(-4,1,{x:0,y:0,z:-16.84}),bike=sized(0,0,{x:0,y:0,z:-15.2});
 Object.assign(bike.raw,{modelId:481,brake:false});
 missions.player=()=>({position:bike.at,vehicle:bike.car,velocity:bike.raw.car.body.linvel()});
 missions.carMission(driver.car,{mission:29,target:bike.car,cruise:30,style:3});
 const step=()=>{
  missions.step(.02);
  return driver.car.autopilot!.native!;
 };
 const normal=step();
 expect(normal.brake).toBeLessThan(1);
 Object.assign(bike.raw,{brake:true});
 expect(step().brake).toBe(1);
 Object.assign(bike.raw,{brake:false});
 expect(step().brake).toBe(1);
 for(let i=0;i<50;i++)step();
 expect(step()).toEqual(normal);
 Object.assign(bike.raw,{brake:true});expect(step().brake).toBe(1);
 Object.assign(bike.raw,{brake:false});
 missions.escortCar(driver.car,bike.car,'right');
 expect(step().brake).toBeLessThan(1);
});

test('a braking rider can slow below 3 m/s without the escort restarting mid-turn',()=>{
 const missions=new ScriptCarMissions(()=>undefined);
 const velocity={x:0,y:0,z:-15},driver=sized(-4,1,{x:0,y:0,z:-16}),bike=sized(0,0,velocity);
 Object.assign(bike.raw,{modelId:481,brake:true});
 missions.carMission(driver.car,{mission:29,target:bike.car,cruise:30,style:3});
 const step=()=>{missions.step(.02);return driver.car.autopilot!.native!.brake;};
 expect(step()).toBe(1);
 Object.assign(bike.raw,{brake:false});
 velocity.z=-2;
 for(let i=0;i<25;i++)expect(step()).toBe(1);
 bike.at.z=-9;
 expect(step()).toBeLessThan(1);
 bike.at.z=0;
 expect(step()).toBeLessThan(1);
});

test('a head-on collision turns away from centre, coasts for its duration and brakes once on expiry',()=>{
 const missions=new ScriptCarMissions(()=>undefined),{car:c,raw}=car(0,0);
 missions.tempAction(c,19,.5);
 Object.assign(raw,{steerAngle:.15});
 missions.step(.125);
 expect(raw.autopilot).toMatchObject({native:{steerAngle:Math.fround(Math.fround(.15)+.05*6.25),gas:0,brake:0,handbrake:false}});
 Object.assign(raw,{steerAngle:.48});
 missions.step(.375);
 expect(raw.autopilot).toMatchObject({native:{steerAngle:.5,gas:0,brake:0}});
 expect(missions.inTempAction(c)).toBe(true);
 missions.step(.02);
 expect(raw.autopilot).toMatchObject({native:{steerAngle:.5,gas:0,brake:1}});
 expect(missions.inTempAction(c)).toBe(false);
 missions.step(.02);
 expect(raw.autopilot).toMatchObject({native:{steerAngle:0,gas:0,brake:.5,handbrake:true}});
});

test.each(['leader','side','order','freeze','collision wait','dismount'] as const)(
 'a change of %s cancels an escort backing away from a wall',change=>{
  const ai=new ScriptCarMissions(()=>undefined),car=sized(0,0).car;
  const rear=vi.fn(()=>true);
  Object.assign(car,{frontBlocked:true,reverseClear:rear});
  const makeBike=()=>Object.assign(sized(0,-8).car,{modelId:481});
  let bike=makeBike(),mounted=true;
  ai.player=()=>({position:{x:0,y:0,z:-8},velocity:{x:0,y:0,z:0},vehicle:mounted?bike:undefined});
  ai.carMission(car,{mission:29,target:bike,cruise:30,style:3});
  const gas=(ticks:number)=>{
   for(let i=0;i<ticks;i++)ai.step(.02);
   return car.autopilot!.native!.gas;
  };
  expect(gas(15)).toBeGreaterThan(0);
  expect(rear).not.toHaveBeenCalled();
  expect(gas(5)).toBeLessThan(0);
  expect(rear).toHaveBeenCalled();
  if(change==='leader'){bike=makeBike();ai.escortCar(car,bike,'left');}
  if(change==='side')ai.escortCar(car,bike,'right');
  if(change==='order')ai.tempAction(car,TEMPACT.wait,.1);
  if(change==='freeze')car.frozen=true;
  if(change==='collision wait')car.waitingForCollision=true;
  if(change==='dismount')mounted=false;
  rear.mockClear();
  expect(gas(1)).toBeGreaterThanOrEqual(0);
  car.frontBlocked=false;car.frozen=false;car.waitingForCollision=false;mounted=true;
  expect(gas(10)).toBeGreaterThan(0);
  expect(rear).not.toHaveBeenCalled();
 });

test('a stationary bicycle formation waits at the wall without probing or reversing',()=>{
 const ai=new ScriptCarMissions(()=>undefined),car=sized(-4,0).car;
 const bike=Object.assign(sized(0,0).car,{modelId:481});
 const rear=vi.fn(()=>true);
 Object.assign(car,{frontBlocked:true,reverseClear:rear});
 ai.player=()=>({position:{x:0,y:0,z:0},velocity:{x:0,y:0,z:0},vehicle:bike});
 ai.carMission(car,{mission:29,target:bike,cruise:30,style:3});
 for(let i=0;i<250;i++){
  ai.step(.02);
  expect(car.autopilot!.native!.gas).toBe(0);
 }
 expect(rear).not.toHaveBeenCalled();
});

test('the side escort reads both positions once per tick and follows fresh positions next tick',()=>{
 const missions=new ScriptCarMissions(()=>undefined),driver=sized(-4,0),bike=sized(0,0);
 Object.assign(bike.raw,{modelId:481});
 missions.player=()=>({position:bike.at,vehicle:bike.car,velocity:{x:0,y:0,z:0}});
 missions.carMission(driver.car,{mission:29,target:bike.car,cruise:30,style:3});
 const reads=[driver,bike].map(({raw})=>vi.spyOn(raw.car.body,'translation'));
 for(const z of [0,-8,0]){
  bike.at.z=z;
  missions.step(1/60);
  expect(driver.car.autopilot!.native!.gas>0).toBe(z<0);
  expect.soft(reads.map(read=>read.mock.calls.length)).toEqual([1,1]);
  for(const read of reads)read.mockClear();
 }
});

test('an escort switches to the road using the player even when its leader stays close',()=>{
 const missions=coordinateMissions(),driver=sized(0,0),leader=sized(0,-8),player=sized(0,40);
 missions.player=()=>({position:leader.at,vehicle:player.car,velocity:{x:0,y:0,z:0}});
 missions.carMission(driver.car,{mission:29,target:leader.car,cruise:30,style:3});
 missions.step(1/60);
 expect(missions.mission(driver.car)).toBe('escortFar');
 player.at.z=-10;
 missions.step(1/60);
 expect(missions.mission(driver.car)).toBe('escort');
});

test('yielding to a bicycle drifting across the lane ends an old reverse maneuver',()=>{
 const ai=new ScriptCarMissions(()=>undefined),car=sized(0,0).car;
 const rear=vi.fn(()=>true),velocity={x:0,y:0,z:0},bike=sized(0,-8,velocity);
 Object.assign(car,{frontBlocked:true,reverseClear:rear});
 Object.assign(bike.raw,{modelId:481});
 ai.player=()=>({position:bike.at,velocity,vehicle:bike.car});
 ai.carMission(car,{mission:29,target:bike.car,cruise:30,style:3});
 for(let i=0;i<20;i++)ai.step(.02);
 expect(car.autopilot!.native!.gas).toBeLessThan(0);
 car.frontBlocked=false;
 rear.mockClear();
 Object.assign(bike.at,{x:2.7,z:0});
 Object.assign(velocity,{x:-2,z:-4});
 ai.step(.02);
 expect(car.autopilot!.native!.steerAngle).not.toBe(0);
 expect(car.autopilot!.native!.gas).toBe(0);
 Object.assign(bike.at,{x:0,z:-8});
 Object.assign(velocity,{x:0,z:0});
 ai.step(.02);
 expect(car.autopilot!.native!.gas).toBeGreaterThan(0);
 expect(rear).not.toHaveBeenCalled();
});
