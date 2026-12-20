import { expect, test, vi } from 'vitest';
import {choosePoliceCarModel,chooseRoadblockCarModel,WorldPolice} from '../src/simulation/WorldPolice';
import {NativeWanted} from '../src/simulation/nativeWanted';
import type {PathArea,PathNode} from '../src/assets/pathNodes';

function dispatch(){
 const loadAround=vi.fn(async()=>{}),camera=vi.fn();
 const police=Object.assign(Object.create(WorldPolice.prototype),{
  disposed:false,busy:false,nextCheck:0,units:[],sim:{player:{position:{x:0,y:0,z:0}}},
  paths:{loadAround},fleet:{outside:()=>true,cars:new Set()},camera,
  law:{level:3,native:{chanceOnRoadBlock:0,maxCopCarsInPursuit:2,backOff:false}},
 });
 return {police,loadAround,camera};
}

test('no-police zones suppress dispatch before any paths or vehicles are requested',()=>{
 const {police,loadAround}=dispatch();
 police.noPoliceZone=()=>true;
 police.update(1000);
 expect(loadAround).not.toHaveBeenCalled();
});

test.each([12,20])('a street with %i ambient cars still admits wanted reinforcements',async count=>{
 const {police,loadAround}=dispatch();
 police.fleet.cars=new Set(Array.from({length:count},()=>({})));
 police.update(1000);
 expect(loadAround).toHaveBeenCalledOnce();
 police.law.native.maxCopCarsInPursuit=0;
 await vi.waitFor(()=>expect(police.busy).toBe(false));
 expect(police.error).toBeUndefined();
});

test.each(['backOff','zone','wanted','interior','capacity'] as const)('dispatch rechecks %s after path streaming',async change=>{
 const {police,loadAround,camera}=dispatch();
 police.update(1000);
 expect(loadAround).toHaveBeenCalledOnce();
 if(change==='backOff')police.law.native.backOff=true;
 if(change==='zone')police.noPoliceZone=()=>true;
 if(change==='wanted')police.law.level=0;
 if(change==='interior')police.fleet.outside=()=>false;
 if(change==='capacity')police.law.native.maxCopCarsInPursuit=0;
 await vi.waitFor(()=>expect(police.busy).toBe(false));
 expect(camera).not.toHaveBeenCalled();
});

test.each(['backOff','zone','capacity','bike patrol','stars','force flag','city'] as const)('a police vehicle still loading cannot publish after %s changes',async change=>{
 const {police,camera}=dispatch();
 const nodes:PathNode[]=[80,0].map((x,id)=>({
  address:{area:0,node:id},position:[x,0,0],kind:'vehicle',baseLink:id,linkCount:1,
  width:5,floodFill:0,flags:0,deadEnd:false,switchedOff:false,switchedOffOriginal:false,
  water:false,dontWander:false,spawnProbability:15,behaviour:0,
 }));
 const area:PathArea={area:0,nodes,vehicleCount:2,pedestrianCount:0,linkCount:2,
  navigation:[{position:[40,0],attachedTo:nodes[1].address,direction:[-1,0],width:5,
   sameLanes:1,oppositeLanes:1,trafficLightDirection:false,trafficLightState:0,bridgeLights:false,flags:0}],
  links:[nodes[1].address,nodes[0].address],navigationLinks:[{area:0,node:0},{area:0,node:0}],
  lengths:new Uint8Array([80,80]),intersections:new Uint8Array(2),bytesRead:0};
 police.paths.areas=new Map([[0,area]]);
 camera.mockReturnValue({position:{x:0,z:0},forward:{x:1,z:0}});
 police.law.level=5;
 police.responseResident=()=>true;
 police.random=()=>0;police.level=()=>0;police.canSpawn=()=>true;
 police.fleet.spawnTrafficCar=vi.fn(async(_model:number,_position:object,_heading:number,canPublish:()=>boolean)=>{
  expect(canPublish()).toBe(true);
  if(change==='backOff')police.law.native.backOff=true;
  if(change==='zone')police.noPoliceZone=()=>true;
  if(change==='capacity')police.law.native.maxCopCarsInPursuit=0;
  if(change==='bike patrol')police.activePoliceBikes=()=>police.law.native.maxCopCarsInPursuit;
  if(change==='stars')police.law.level=2;
  if(change==='force flag')police.law.native.forceSwat=true;
  if(change==='city')police.level=()=>1;
  expect(canPublish()).toBe(false);
  return undefined;
 });

 police.update(1000);
 await vi.waitFor(()=>expect(police.busy).toBe(false));
 expect(police.error).toBeUndefined();
 expect(police.fleet.spawnTrafficCar).toHaveBeenCalledOnce();
 expect(police.fleet.spawnTrafficCar.mock.calls[0][0]).toBe(490);
 expect(police.units).toEqual([]);
});

test('forced pursuit and roadblock selection use distinct priorities and fallback rules',()=>{
  const wanted=new NativeWanted(),resident=new Set<number|string>([427,'swat',490,'fbi',432,433,'army']);
  wanted.forceSwat=wanted.forceFbi=wanted.forceArmy=true;
  const ready=(model:number|string)=>resident.has(model);
  expect(choosePoliceCarModel(596,2,()=>.9,ready,wanted)).toBe(427);
  expect(choosePoliceCarModel(596,2,()=>0,ready,wanted)).toBe(596);
  expect(chooseRoadblockCarModel(596,2,ready,wanted)).toBe(433);
  resident.delete('swat');
  expect(choosePoliceCarModel(596,2,()=>.9,ready,wanted)).toBe(490);
  resident.delete(433);
  expect(chooseRoadblockCarModel(596,2,ready,wanted)).toBe(596);
  wanted.reset();
  expect([wanted.forceSwat,wanted.forceFbi,wanted.forceArmy]).toEqual([false,false,false]);
});

test('special pursuit cars require both vehicle and officer assets before using their native draw',()=>{
 const random=vi.fn(()=>.9),resident=new Set<number|string>([427,490,432,'army']);
 const choose=(wanted:number)=>choosePoliceCarModel(596,wanted,random,model=>resident.has(model));
 expect([choose(4),choose(5),choose(6)]).toEqual([596,596,596]);
 expect(random).not.toHaveBeenCalled();
 resident.add('swat').add('fbi').add(433);
 expect([choose(4),choose(5),choose(6)]).toEqual([427,490,432]);
 random.mockReturnValue(0);
 expect([choose(4),choose(6)]).toEqual([596,433]);
});

test('default police cars need a loaded pair, unlike the standalone foot officer',()=>{
 const resident=new Set<number|string>();
 const police=Object.assign(Object.create(WorldPolice.prototype),{level:()=>3,responseResident:(model:number|string)=>resident.has(model)});
 expect(police.defaultPoliceCar()).toBeUndefined();
 expect(police.defaultOfficerModel()).toBeUndefined();
 resident.add('lapdm1');
 expect(police.defaultOfficerModel()).toBe('lapdm1');
 expect(police.defaultPoliceCar()).toBeUndefined();
 resident.add('lapd1').add(596).add('csher').add(599).add('lvpd1');
 expect(police.defaultPoliceCar()).toBe(599);
 expect(police.defaultOfficerModel()).toBe('lvpd1');
 resident.add(598);
 expect(police.defaultPoliceCar()).toBe(598);
});

test('an ambient patrol cannot publish after the traffic spawner closes',async()=>{
 const {police}=dispatch();
 let open=true;
 police.level=()=>1;police.defaultPoliceCar=()=>596;
 police.canSpawn=()=>true;
 police.fleet.spawnTrafficCar=vi.fn(async(_model:number,_position:object,_heading:number,publish:()=>boolean)=>{
  expect(publish()).toBe(true);
  open=false;
  expect(publish()).toBe(false);
  return undefined;
 });
 await expect(police.spawnPatrol({x:0,y:0,z:0},0,0,()=>open)).resolves.toBeUndefined();
 expect(police.units).toEqual([]);
 expect(police.fleet.spawnTrafficCar).toHaveBeenCalledOnce();
});

test('cop-bike selection waits for both models and cycles only in eligible districts',async()=>{
 const release=vi.fn(),loadOfficer=vi.fn(async()=>{}),loadVehicle=vi.fn(async()=>{});
 const police=Object.assign(Object.create(WorldPolice.prototype),{
  level:()=>1,seconds:1,random:()=>.5,copBikeSwitchAt:0,copBikeSelected:false,copBikesDisabled:()=>false,
  law:{level:0,native:{helisRequired:0}},units:[],loadResponseOfficer:loadOfficer,releaseResponseOfficer:release,responseModels:new Map(),
  fleet:{outside:()=>true,bikes:new Set(),cars:new Set(),retainPoliceVehicle:loadVehicle,releasePoliceVehicle:release},
 });
 police.responseResident=(model:number|string)=>police.responseModels.get(model)==='resident';
 police.streamResponseModels();
 expect(police.patrolMotorcycle()).toBeUndefined();
 await vi.waitFor(()=>expect(police.patrolMotorcycle()).toBe(523));
 expect(loadOfficer).toHaveBeenCalledWith('lapdm1');
 expect(police.copBikeSwitchAt).toBe(41);
 police.seconds=41;police.streamResponseModels();
 expect(police.patrolMotorcycle()).toBe(523);
 police.seconds=42;police.responseStreamingBlocked=()=>true;police.streamResponseModels();
 expect(police.patrolMotorcycle()).toBe(523);
 expect(release).not.toHaveBeenCalled();
 police.responseStreamingBlocked=()=>false;police.streamResponseModels();
 expect(police.patrolMotorcycle()).toBeUndefined();
 expect(release).toHaveBeenCalledWith(523);
 police.seconds=83;police.law.level=3;police.streamResponseModels();
 expect(loadVehicle.mock.calls).toEqual([[596],[523]]);
 police.law.level=0;police.level=()=>0;police.streamResponseModels();
 expect(police.patrolMotorcycle()).toBeUndefined();
 police.level=()=>1;police.copBikesDisabled=()=>true;police.streamResponseModels();
 expect(police.patrolMotorcycle()).toBeUndefined();
 police.copBikesDisabled=()=>false;police.streamResponseModels();
 await vi.waitFor(()=>expect(police.patrolMotorcycle()).toBe(523));
});
