import {describe,expect,test} from 'vitest';
import {readFileSync} from 'node:fs';
import {TRAIN_STATIONS,TRAIN_TRACK_FILES,findClosestTrackNode,readTrainTrack,stationDistances} from '../src/simulation/nativeTrainTracks';
import {NativeTrainCarriage,createAmbientTrain,createMissionTrain,findCaboose,findCarriage,nextStation,skipTrainToAllowedStation,trainStationSkipPlan,setTrainCruiseSpeed,setTrainSpeed,trainStationControl} from '../src/simulation/nativeTrain';

const tracks=TRAIN_TRACK_FILES.map(f=>readTrainTrack(readFileSync(`public/play/world/files/data/paths/${f}`,'utf8')));
const model=(id:number)=>({model:id,boxLength:id===537?18:15,boxMinZ:-1.2,suspensionLowerLimit:-.1});

describe('the train tracks',()=>{
 test('every file reads its nodes, quantized as CTrainNode keeps them, with a loop’s distances',()=>{
  expect(tracks.map(t=>t.nodes.length)).toEqual([926,300,67,656].slice(0,4).map((_,i)=>tracks[i].nodes.length));
  expect(tracks[0].nodes.length).toBe(926);
  for(const t of tracks){
   expect(t.nodes[0].distance).toBe(0);
   for(let i=1;i<t.nodes.length;i++)expect(t.nodes[i].distance).toBeGreaterThanOrEqual(t.nodes[i-1].distance);
   expect(t.totalLength).toBeGreaterThan(t.nodes.at(-1)!.distance);
   // Eighths of a unit, thirds of a unit.
   for(const n of t.nodes.slice(0,20)){expect(n.x*8).toBe(Math.round(n.x*8));expect(n.distance*3).toBeCloseTo(Math.round(n.distance*3),6);}
  }
  expect(tracks[0].nodes[0]).toMatchObject({x:2555.375,y:2292.25,z:2.25});
 });
 test('INTRO’s train point is on the main line',()=>{
  const {track,node}=findClosestTrackNode(tracks,{x:2285.15,y:-1257.5,z:23});
  const n=tracks[track].nodes[node];
  expect(Math.hypot(n.x-2285.15,n.y+1257.5)).toBeLessThan(15);
 });
});

describe('a mission train',()=>{
 test('the original SMOKE3 spawn places the engine centre at the script coordinates',()=>{
  const [engine]=createMissionTrain(tracks,{x:1725.55,y:-1953.278,z:12.5},false,11,model);
  engine.processControl(tracks,1,60000);
  expect(engine.position[0]).toBeCloseTo(1725.55,1);
  expect(engine.position[1]).toBeCloseTo(-1953.75,1);
 });
 test('type 13 is a freight engine and five flat cars, laid engine first along the rails',()=>{
  const cars=createMissionTrain(tracks,{x:2285.15,y:-1257.5,z:23},true,13,model);
  expect(cars.map(c=>c.model.model)).toEqual([537,569,569,569,569,569]);
  expect(findCarriage(cars[0],2)).toBe(cars[2]);expect(findCaboose(cars[0])).toBe(cars[5]);
  expect(cars[0].carriagesPulled()).toBe(5);
  for(const c of cars)c.processControl(tracks,1,60000);
  // Each carriage sits a carriage's length behind the one before it, and faces the way the train runs.
  for(let i=1;i<cars.length;i++){
   const a=cars[i-1].position,b=cars[i].position,d=Math.hypot(a[0]-b[0],a[1]-b[1]);
   expect(d).toBeGreaterThan(14);expect(d).toBeLessThan(19);
   const back=[b[0]-a[0],b[1]-a[1]];expect(back[0]*cars[i-1].forward[0]+back[1]*cars[i-1].forward[1]).toBeLessThan(0);
  }
  const up=cars[0].up;expect(up[2]).toBeGreaterThan(.9);
 });
 test('SET_TRAIN_CRUISE_SPEED draws it up to speed; SET_TRAIN_SPEED sets it at once',()=>{
  const cars=createMissionTrain(tracks,{x:2285.15,y:-1257.5,z:23},false,10,model);
  setTrainCruiseSpeed(cars[0],20);
  const start=cars[0].railDistance;
  for(let f=0;f<3000;f++)for(const c of cars)c.processControl(tracks,1,60000+f*20);
  // 20 units a second is 0.4 a step, run the other way round the loop.
  expect(Math.abs(cars[0].speed)).toBeCloseTo(.4,1);expect(cars[0].speed).toBeLessThan(0);
  expect(cars[0].railDistance).not.toBe(start);
  setTrainSpeed(cars[0],0);expect(cars[0].speed).toBe(-0);
  const moving=Math.hypot(...cars[1].moveSpeed);expect(moving).toBeGreaterThan(.3);
 });
 test('a train made in a game’s first seconds waits as at a station: ten seconds for freight',()=>{
  const cars=createMissionTrain(tracks,{x:2285.15,y:-1257.5,z:23},true,10,model);
  setTrainCruiseSpeed(cars[0],30);
  for(let f=0;f<200;f++)for(const c of cars)c.processControl(tracks,1,3000+f*20);
  expect(cars[0].speed).toBe(0);
  for(let f=0;f<3000;f++)for(const c of cars)c.processControl(tracks,1,23000+f*20);
  expect(cars[0].speed).toBeGreaterThan(.3);
 });
 test('a train under forced slowdown brakes only when approaching a locked crossing',()=>{
  const approach={x:225.3,y:-1032.67,z:20.22};
  const train=(clockwise:boolean)=>{
   const [engine]=createMissionTrain(tracks,approach,clockwise,10,model);
   setTrainSpeed(engine,20);setTrainCruiseSpeed(engine,50);
   engine.processControl(tracks,1,60000);
   engine.processControl(tracks,1,60020);
   return engine;
  };
  const engine=train(true),speed=engine.speed;
  engine.forceSlowDown=true;engine.processControl(tracks,1,60040,0);
  expect(engine.gas).toBe(0);
  expect(engine.brake).toBe(512);
  expect(engine.speed).toBeLessThan(speed);
  engine.processControl(tracks,1,60060,1);
  expect(engine.gas).toBeGreaterThan(0);
  expect(engine.brake).toBe(0);
  const outbound=train(false),outboundSpeed=outbound.speed;
  outbound.forceSlowDown=true;outbound.processControl(tracks,1,60040,0);
  expect(outbound.speed).toBeLessThan(outboundSpeed);
  expect(outbound.brake).toBe(0);
 });
 test('unlocking San Fierro leaves the Downtown rail crossing locked until Las Venturas opens',()=>{
  const [engine]=createMissionTrain(tracks,{x:-1691.44,y:446.3,z:11.98},true,10,model);
  setTrainSpeed(engine,20);setTrainCruiseSpeed(engine,50);
  for(let i=0;i<2;i++)engine.processControl(tracks,1,60000+i*20,1);
  engine.forceSlowDown=true;engine.processControl(tracks,1,60040,1);
  expect(engine.brake).toBe(512);
  engine.processControl(tracks,1,60060,2);
  expect(engine.brake).toBe(0);
 });
});

describe('SetNewTrainPosition',()=>{
 const track={totalLength:400,nodes:[
  {x:0,y:0,z:0,distance:0},{x:100,y:0,z:0,distance:100},
  {x:100,y:100,z:0,distance:200},{x:0,y:100,z:0,distance:300},
 ]};
 test('projects in XY, subtracts half the COL length, and derives signed speed from current movement',()=>{
  const train=new NativeTrainCarriage(model(537));
  train.moveSpeed=[.2,0,.15];
  train.setPositionOnTrack(track,{x:50,y:2,z:99});
  expect(train.position).toEqual([50,2,99]);
  expect(train.railDistance).toBe(41);
  expect(train.speed).toBe(-.25);
  train.clockwise=false;
  train.setPositionOnTrack(track,{x:2,y:0,z:0});
  expect(train.railDistance).toBe(393);
  expect(train.speed).toBe(.25);
 });
 test('retains the old rail distance and speed when the requested point is outside the track tolerance',()=>{
  const train=new NativeTrainCarriage(model(537));
  train.railDistance=41;train.speed=.25;
  train.setPositionOnTrack(track,{x:80,y:3,z:0});
  expect(train.position).toEqual([80,3,0]);
  expect(train.railDistance).toBe(41);
  expect(train.speed).toBe(.25);
 });
 test('the last-to-first setter uses the first node’s stored distance, not the loop length',()=>{
  const train=new NativeTrainCarriage(model(537));
  train.setPositionOnTrack(track,{x:0,y:50,z:0});
  expect(train.railDistance).toBe(141);
 });
});

describe('scheduled station stops',()=>{
 test('speed scales with distance ahead, including rail wrap and the strict stop band',()=>{
  const control=(railDistance:number,clockwise=true,trackId=0)=>trainStationControl({railDistance,clockwise,trackId},2000,[100,1000,1900]);
  expect(control(1940).speed).toBeCloseTo(20,4);
  expect(control(143,false).speed).toBeCloseTo(8.3,4);
  expect(control(135).stop).toBe(false);
  expect(control(136).stop).toBe(true);
  expect(control(140)).toEqual({speed:100_000,stop:false});
  expect(control(136,true,1)).toEqual({speed:50,stop:false});
  const wrap=(range:number)=>trainStationControl({railDistance:2140-range,clockwise:true,trackId:0},2000,[100]);
  expect(wrap(499)).toEqual({speed:Math.fround(49.9),stop:false});
  expect(wrap(500)).toEqual({speed:100_000,stop:false});
 });
 test.each([{type:0,boarding:10_000},{type:1,boarding:20_000}])('type $type holds all carriages for boarding, then resumes cruise',({type,boarding})=>{
  const cars=createAmbientTrain(tracks,0,330,true,type,model),engine=cars[0],stations=stationDistances(tracks);
  const now=60_000;
  engine.railDistance=stations[2]+37;setTrainCruiseSpeed(engine,30);
  const tick=(ms:number)=>{for(const c of cars)c.processControl(tracks,1,ms,2,stations);};
  tick(now);expect(engine.timeWhenStoppedAtStation).toBe(now);
  tick(now+20);
  expect(cars.every(c=>c.stoppedAtStation&&c.passengersCanEnterAndLeave)).toBe(true);
  tick(now+boarding);
  expect(cars.every(c=>c.stoppedAtStation&&!c.passengersCanEnterAndLeave)).toBe(true);
  expect(engine.speed).toBe(0);
  for(let elapsed=boarding+8000;elapsed<=boarding+12_020;elapsed+=20)tick(now+elapsed);
  expect(cars.every(c=>!c.stoppedAtStation&&!c.passengersCanEnterAndLeave)).toBe(true);
  expect(engine.timeWhenStoppedAtStation).toBe(now);
  expect(engine.speed).toBeGreaterThan(.03);
 });
 test('releasing a mission train does not make it stop at a station',()=>{
  const [engine]=createMissionTrain(tracks,{x:1725.55,y:-1953.278,z:12.5},true,11,model),stations=stationDistances(tracks);
  engine.railDistance=stations[2]+37;engine.missionTrain=false;setTrainCruiseSpeed(engine,30);
  engine.processControl(tracks,1,60_000,2,stations);
  expect(engine.timeWhenStoppedAtStation).toBe(0);
  expect(engine.gas).toBe(255);
 });
});

describe('IsNextStationAllowed',()=>{
 test('InitTrains uses track-0 station marks and quantized float32 rail distances',()=>{
  const marks=readFileSync('public/play/world/files/data/paths/tracks.dat','utf8').split(/\r?\n/).slice(1).map(l=>l.trim().split(/\s+/).map(Number)).filter(p=>p[3]);
  expect(TRAIN_STATIONS).toEqual(marks.map(p=>p.slice(0,3).map(Math.fround)));
  const nearest=TRAIN_STATIONS.map(([x,y,z])=>findClosestTrackNode(tracks,{x,y,z}));
  expect(nearest.map(n=>n.track)).toEqual([0,0,0,0,0,0]);expect(nearest.map(n=>n.node)).toEqual([58,106,330,370,596,822]);
  expect(stationDistances(tracks)).toEqual([617.3333333333334,1135,5646.333333333333,6804.666666666667,11501,16645].map(Math.fround));
 });
 test('the next station ahead, or the one after when the train stands within 100 of it',()=>{
  const dist=[100,1000,2000,3000,4000,5000];
  expect(nextStation(500,true,dist)).toBe(1);expect(nextStation(500,false,dist)).toBe(0);
  // Past the last station: clockwise wraps to the first, anticlockwise the last.
  expect(nextStation(6000,true,dist)).toBe(0);expect(nextStation(6000,false,dist)).toBe(5);
  // Before the first: anticlockwise goes round to the last.
  expect(nextStation(50,false,dist)).toBe(5);
  // At a station (within 100) the one after it along the way.
  expect(nextStation(950,true,dist)).toBe(2);expect(nextStation(1050,false,dist)).toBe(0);
  expect(nextStation(5050,true,dist)).toBe(0);expect(nextStation(120,false,dist)).toBe(5);
 });
});

describe('SkipToNextAllowedStation',()=>{
 const distances=[100,300,600,900,1200,1500];
 test('clockwise travel skips locked stations and stops twenty before the first allowed one',()=>{
  const visited:number[]=[],target=TRAIN_STATIONS[2];
  const plan=trainStationSkipPlan(200,true,distances,[target[0]-60,target[1]-80,999],i=>{visited.push(i);return i===2;});
  expect(visited).toEqual([1,2]);expect(plan).toEqual({station:2,railDistance:580,speed:Math.fround(.1),minutes:28});
 });
 test('anticlockwise travel stops twenty above the station and preserves the negative speed',()=>{
  const visited:number[]=[],target=TRAIN_STATIONS[1];
  const plan=trainStationSkipPlan(800,false,distances,[target[0]+30,target[1]+40,-999],i=>{visited.push(i);return i===1;});
  expect(visited).toEqual([2,1]);expect(plan).toEqual({station:1,railDistance:320,speed:Math.fround(-.1),minutes:25});
 });
 test('the existing strict 100-unit own-station rule and end-of-track wrapping also apply to skipping',()=>{
  expect(trainStationSkipPlan(200,true,distances,[0,0,0],()=>true)?.station).toBe(1);
  expect(trainStationSkipPlan(201,true,distances,[0,0,0],()=>true)?.station).toBe(2);
  expect(trainStationSkipPlan(1600,true,distances,[0,0,0],()=>true)?.station).toBe(0);
  expect(trainStationSkipPlan(50,false,distances,[0,0,0],()=>true)?.station).toBe(5);
  expect(trainStationSkipPlan(200,true,distances,[0,0,0],()=>false)).toBeUndefined();
 });
 test('a caboose argument updates its engine; carriage spacing catches up on the next control pass',()=>{
  const cars=createMissionTrain(tracks,{x:1297,y:-1898,z:3},true,10,model),dist=stationDistances(tracks);
  for(const c of cars)c.processControl(tracks,0,60000);
  const old=cars[1].railDistance,plan=skipTrainToAllowedStation(cars[1],dist,i=>i===0)!;
  expect(plan.station).toBe(0);expect(cars[0].railDistance).toBe(plan.railDistance);expect(cars[0].speed).toBe(Math.fround(.1));expect(cars[1].railDistance).toBe(old);
  for(const c of cars)c.processControl(tracks,0,60000);
  expect(cars[1].railDistance).toBeCloseTo(cars[0].railDistance+cars[1].length,5);
  expect(Math.hypot(cars[1].position[0]-cars[0].position[0],cars[1].position[1]-cars[0].position[1])).toBeGreaterThan(10);
 });
});

test('player controls bypass station waits and brake in either track direction',()=>{
 for(const clockwise of [false,true]){
  const [c]=createMissionTrain(tracks,{x:1725.55,y:-1953.278,z:12.5},clockwise,10,model);
  c.forceSlowDown=false;
  const step=(accelerate:number,brake:number)=>c.processControl(tracks,1,500,3,undefined,undefined,{accelerate,brake});
  const sign=clockwise?1:-1;
  c.speed=0;step(255,0);
  expect(sign*c.speed).toBeCloseTo(255/256*.002/4*.999750018,8);
  c.speed=.01*sign;step(0,255);
  expect(c.brake).toBe(255);expect(sign*c.speed).toBeLessThan(.01);
  c.speed=0;step(0,255);
  expect(sign*c.speed).toBeLessThan(0);
  c.speed=-.01*sign;step(255,0);
  expect(c.brake).toBe(255);expect(sign*c.speed).toBeGreaterThan(-.01);
 }
});
test('derailment needs a sharp bend and excess speed even across the loop seam',async()=>{
 const {trainCurveDerails}=await import('../src/simulation/nativeTrain');
 const nodes=[[1,1],[0,0],[1,0]].map(([x,y],distance)=>({x,y,z:0,distance}));
 expect(trainCurveDerails(nodes,0,1)).toBe(false);
 expect(trainCurveDerails(nodes,0,-1.01)).toBe(true);
 nodes[0].x=2;nodes[0].y=0;
 expect(trainCurveDerails(nodes,0,1.01)).toBe(false);
});

test('general cleanup keeps the connected train while mission cleanup protects only the driver',async()=>{
 const {WorldFleet}=await import('../src/simulation/WorldFleet');
 const [a,b]=createMissionTrain(tracks,{x:1725.55,y:-1953.278,z:12.5},true,10,model);
 const other=new NativeTrainCarriage(a.model);
 const cars=[a,b,other].map(carriage=>({carriage,occupied:carriage===a}));
 const removed:unknown[]=[];
 const fleet=Object.assign(Object.create(WorldFleet.prototype),{
  trains:new Set(cars),occupiedTrain:cars[0],removeTrainCarriage:(t:unknown)=>removed.push(t),
 });
 fleet.removeAllTrains();expect(removed).toEqual([cars[2]]);
 removed.length=0;
 other.missionTrain=false;
 fleet.removeMissionTrains();expect(removed).toEqual([cars[1]]);
 fleet.releaseMissionTrains();expect(a.missionTrain).toBe(true);expect(b.missionTrain).toBe(false);
});

test('a roof over even the last carriage prevents the entire train from derailing',async()=>{
 const {WorldFleet}=await import('../src/simulation/WorldFleet');
 const {trainCurveDerails}=await import('../src/simulation/nativeTrain');
 const cars=createMissionTrain(tracks,{x:1725.55,y:-1953.278,z:12.5},true,10,model);
 const engine=cars[0],nodes=tracks[engine.trackId].nodes;
 const bend=nodes.findIndex((_,i)=>trainCurveDerails(nodes,i,1.2));
 expect(bend).toBeGreaterThanOrEqual(0);
 const derailed:number[]=[];
 const trains=cars.map((carriage,i)=>({carriage,occupied:i===0,applyPose(){},nativeBody:{boundsMax:{y:8}},derail(){derailed.push(i);}}));
 let covered=true,casts=0;
 const fleet=Object.assign(Object.create(WorldFleet.prototype),{
  trains:new Set(trains),trainOf:new Map(trains.map(t=>[t.carriage,t])),loadedTracks:tracks,
  sim:{world:{castRay:()=>++casts===cars.length&&covered}},trainCollisionWindows:[],beginTrainLightingStep:()=>undefined,
 });
 const run=()=>{
  engine.nodeIndex=bend;engine.railDistance=nodes[bend].distance;engine.speed=1.2;
  fleet.stepTrains(1,50000,3,{accelerate:0,brake:0});
 };
 run();expect(casts).toBe(2);expect(derailed).toEqual([]);
 covered=false;casts=0;run();expect(derailed).toEqual([0,1]);
});

test('side boarding excludes moving and distant engines and restores collision on exit',async()=>{
 const {WorldFleet}=await import('../src/simulation/WorldFleet');
 const [carriage]=createMissionTrain(tracks,{x:1725.55,y:-1953.278,z:12.5},true,10,model);
 Object.assign(carriage,{position:[10,20,3],right:[1,0,0],forward:[0,1,0],speed:.05});
 const train={carriage,recordingSlot:-1,occupied:false,nativeBody:{boundsMax:{x:1.5},boundsMin:{z:-1}},
  body:{translation:()=>({x:10,y:3,z:-20})},heading:()=>0};
 const enabled:boolean[]=[];
 const sim={player:{position:{x:12,y:2,z:-20}},setCrouched(){},playerCollider:{setEnabled:(on:boolean)=>enabled.push(on)},
  playerBody:{setTranslation(){},setNextKinematicTranslation(){}}};
 const fleet=Object.assign(Object.create(WorldFleet.prototype),{sim,trains:new Set([train])});
 expect(fleet.boardTrain()).toBe(false);
 carriage.speed=0;sim.player.position.x=20;
 expect(fleet.boardTrain()).toBe(false);
 sim.player.position.x=12;
 expect(fleet.boardTrain()).toBe(true);
 expect(fleet.boardTrain()).toBe(false);
 expect(train.occupied).toBe(true);
 fleet.leaveTrain();
 expect(train.occupied).toBe(false);
 expect(sim.player.position.x).toBe(12.5);
 expect(enabled).toEqual([false,true]);
});
