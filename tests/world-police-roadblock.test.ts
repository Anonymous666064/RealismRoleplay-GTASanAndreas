import {beforeAll,expect,test,vi} from 'vitest';
import RAPIER from '@dimforge/rapier3d-compat';
import {WorldFleet,type RoadblockClearance} from '../src/simulation/WorldFleet';
import type {ColModel} from '../src/assets/col';
import {chooseRoadblockCarModel,roadblockCrewPlacements,ROADBLOCK_PLACEMENTS,ROADBLOCK_SPECIAL_PLACEMENTS,WorldPolice} from '../src/simulation/WorldPolice';
import {NativeRoadBlocks,riotRoadblockCar,roadblockBarrierSlots,roadblockVehicleSlots} from '../src/police/nativeRoadBlocks';
import {PED_SOLVER_GROUPS} from '../src/simulation/solverGroups';

beforeAll(()=>RAPIER.init());
const collision={bounds:{radius:.3,center:[0,0,0]}};

test('roadblock clearance counts bodies, retains a pending guard car, and removes no entities if more than two overlap',()=>{
 const world=new RAPIER.World({x:0,y:0,z:0});
 try{
  function vehicle(x:number){
   const body=world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(x,0,0));
   world.createCollider(RAPIER.ColliderDesc.ball(.15),body);
   world.createCollider(RAPIER.ColliderDesc.ball(.15).setTranslation(0,.2,0),body);
   return {car:{body},assets:{collision},missionCar:false};
  }
  const ambient=vehicle(-1),pending=vehicle(0),mission=vehicle(1),removeVehicle=vi.fn();
  mission.missionCar=true;
  const fleet=Object.assign(Object.create(WorldFleet.prototype),{
   sim:{world},nativeVehicles:()=>[ambient,pending,mission].map(vehicle=>({vehicle})),removeVehicle,
  });
  const options:RoadblockClearance={keepVehicle:v=>v.car.body===pending.car.body};
  const bounds:ColModel['bounds']={min:[-1.5,-1,-1],max:[1.5,1,1],center:[0,0,0],radius:2};
  const clear=()=>fleet.clearRoadblockSpace({x:0,y:0,z:0},0,bounds,options);
  world.step();
  expect(clear()).toBe(false);
  expect(removeVehicle).not.toHaveBeenCalled();
  world.removeRigidBody(pending.car.body);world.step();
  mission.missionCar=false;
  options.keepVehicle=v=>v.car.body===mission.car.body;
  expect(clear()).toBe(true);
  expect(removeVehicle.mock.calls).toEqual([[ambient]]);
 }finally{world.free();}
});

test('roadblock clearance keeps earlier removals but does not pass a protected entity',()=>{
 const world=new RAPIER.World({x:0,y:0,z:0});
 try{
  const ped=world.createCollider(RAPIER.ColliderDesc.ball(.25).setTranslation(2.5,0,0).setSolverGroups(PED_SOLVER_GROUPS));
  const body=world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(-1,0,0));
  world.createCollider(RAPIER.ColliderDesc.ball(.25),body);
  const vehicle={car:{body},assets:{collision},missionCar:false},removeVehicle=vi.fn(),clearPed=vi.fn();
  const fleet=Object.assign(Object.create(WorldFleet.prototype),{
   sim:{world,playerCollider:{handle:ped.handle}},nativeVehicles:()=>[{vehicle}],removeVehicle,clearPed,canClearPed:()=>true,
   roadblockPeds:()=>[{handle:ped.handle,position:ped.translation()}],
  });

  const bounds:ColModel['bounds']={min:[-1.5,-1,-1],max:[1.5,1,1],center:[0,0,0],radius:2};
  const clear=()=>fleet.clearRoadblockSpace({x:0,y:0,z:0},0,bounds,{keepVehicle:()=>false});
  world.step();
  expect(clear()).toBe(false);
  expect(removeVehicle.mock.calls).toEqual([[vehicle]]);
  expect(clearPed).not.toHaveBeenCalled();
  fleet.sim.playerCollider.handle=-1;vehicle.missionCar=true;removeVehicle.mockClear();
  expect(clear()).toBe(false);
  expect(removeVehicle).not.toHaveBeenCalled();
  expect(clearPed).not.toHaveBeenCalled();
  vehicle.missionCar=false;
  ped.setTranslation({x:2.51,y:0,z:0});
  expect(clear()).toBe(true);
  expect(clearPed).not.toHaveBeenCalled();
 }finally{world.free();}
});

test('roadblock clearance counts a vehicle whose native radius touches the cube without shape contact',()=>{
 const world=new RAPIER.World({x:0,y:0,z:0});
 try{
  const body=world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(2,0,0));
  world.createCollider(RAPIER.ColliderDesc.ball(.1),body);
  const vehicle={car:{body},assets:{collision:{bounds:{radius:.5,center:[0,0,0]}}},missionCar:true};
  const fleet=Object.assign(Object.create(WorldFleet.prototype),{sim:{world},nativeVehicles:()=>[{vehicle}]});
  const bounds:ColModel['bounds']={min:[-1.5,-1,-1],max:[1.5,1,1],center:[0,0,0],radius:2};
  const clear=()=>fleet.clearRoadblockSpace({x:0,y:0,z:0},0,bounds,{keepVehicle:()=>false});
  world.step();
  expect(clear()).toBe(false);
  body.setTranslation({x:2.01,y:0,z:0},true);
  expect(clear()).toBe(true);
 }finally{world.free();}
});

test('a protected ped in an earlier sector prevents removal of a vehicle in a later sector',()=>{
 const world=new RAPIER.World({x:0,y:0,z:0});
 try{
  const body=world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(0,0,-2));
  const vehicle={car:{body},assets:{collision},missionCar:false},removeVehicle=vi.fn();
  const fleet=Object.assign(Object.create(WorldFleet.prototype),{
   sim:{world,playerCollider:{handle:99}},nativeVehicles:()=>[{vehicle}],removeVehicle,
   roadblockPeds:()=>[{handle:99,position:{x:0,y:0,z:2}}],
  });
  const bounds:ColModel['bounds']={min:[-1,-3,-1],max:[1,3,1],center:[0,0,0],radius:3};
  const clear=()=>fleet.clearRoadblockSpace({x:0,y:0,z:0},0,bounds,{keepVehicle:()=>false});
  expect(clear()).toBe(false);
  expect(removeVehicle).not.toHaveBeenCalled();
  body.setTranslation({x:0,y:0,z:2},true);
  expect(clear()).toBe(false);
  expect(removeVehicle).toHaveBeenCalledExactlyOnceWith(vehicle);
 }finally{world.free();}
});

test('roadblock clearance skips mapped buildings and dummies but still protects game objects',()=>{
 const world=new RAPIER.World({x:0,y:0,z:0});
 try{
  const collider=(x:number)=>world.createCollider(RAPIER.ColliderDesc.ball(.25).setTranslation(x,0,0));
  const building=collider(-1),dummy=collider(0),object=collider(1);
  const fleet=Object.assign(Object.create(WorldFleet.prototype),{
   sim:{world},nativeVehicles:()=>[],
   isRoadblockMapGeometry:(c:RAPIER.Collider)=>c.handle===building.handle||c.handle===dummy.handle,
  });
  const bounds:ColModel['bounds']={min:[-1.5,-1,-1],max:[1.5,1,1],center:[0,0,0],radius:2};
  const clear=()=>fleet.clearRoadblockSpace({x:0,y:0,z:0},0,bounds,{keepVehicle:()=>false});
  world.step();
  expect(clear()).toBe(false);
  world.removeCollider(object,false);world.step();
  expect(clear()).toBe(true);
 }finally{world.free();}
});

test('a temporary wreck is removable when only its native radius touches the cube',()=>{
 const world=new RAPIER.World({x:0,y:0,z:0});
 try{
  const body=world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(2,0,0));
  world.createCollider(RAPIER.ColliderDesc.ball(.1),body);
  const remove=vi.fn(),fleet=Object.assign(Object.create(WorldFleet.prototype),{sim:{world},nativeVehicles:()=>[]});
  const bounds:ColModel['bounds']={min:[-1.5,-1,-1],max:[1.5,1,1],center:[0,0,0],radius:2};
  const clear=(radius:number)=>fleet.clearRoadblockSpace({x:0,y:0,z:0},0,bounds,{
   keepVehicle:()=>false,temporaryObjects:()=>[{bodyHandle:body.handle,position:body.translation(),radius,remove}],
  });
  world.step();
  expect(clear(.49)).toBe(true);
  expect(remove).not.toHaveBeenCalled();
  expect(clear(.5)).toBe(true);
  expect(remove).toHaveBeenCalledOnce();
 }finally{world.free();}
});

test('barrier spacing fills the span independently of vehicles and caps the row at eight',()=>{
 expect(roadblockBarrierSlots(2.49,2)).toEqual([]);
 expect(roadblockBarrierSlots(8,2)).toEqual([1.375,4,6.625]);
 expect(roadblockBarrierSlots(50,2)).toHaveLength(8);
});

test('distance cleanup honors roadblock and set-piece grace without protecting ordinary patrol cars',()=>{
 const car=()=>({disposed:false,occupied:false,car:{body:{translation:()=>({x:300,y:0,z:0})}}});
 const block={car:car(),mission:'roadblock',seconds:6.999},patrol={car:car(),mission:'patrol',seconds:0};
 const slow={car:car(),mission:'slowly1',seconds:24.999,setPieceKeepSeconds:25};
 const quick={car:car(),mission:'close',seconds:9.999,setPieceKeepSeconds:10};
 const removeTrafficCar=vi.fn();
 const police=Object.assign(Object.create(WorldPolice.prototype),{
  paths:{},nextCheck:0,units:[block,slow,quick,patrol],law:{level:0},canSpawn:()=>true,
  sim:{player:{position:{x:0,y:0,z:0}}},
  fleet:{cars:new Set([block.car,slow.car,quick.car,patrol.car]),outside:()=>false,removeTrafficCar},
 });
 police.update(0);
 expect(removeTrafficCar.mock.calls).toEqual([[patrol.car]]);
 block.seconds=7;
 police.update(1000);
 expect(removeTrafficCar.mock.calls).toEqual([[patrol.car],[block.car]]);
 quick.seconds=10;slow.seconds=25;
 police.update(2000);
 expect(removeTrafficCar.mock.calls).toEqual([[patrol.car],[block.car],[quick.car],[slow.car]]);
});

test('roadblock barriers can reach ground far below the road node but not below native height -1000',()=>{
 const world=new RAPIER.World({x:0,y:0,z:0});
 try{
  const ground=world.createCollider(RAPIER.ColliderDesc.cuboid(10,.5,10).setTranslation(0,12.5,0));
  const object=world.createCollider(RAPIER.ColliderDesc.cuboid(10,.5,10).setTranslation(0,20,0));
  world.createCollider(RAPIER.ColliderDesc.cuboid(10,.5,10).setTranslation(0,-1002,0));
  world.createCollider(RAPIER.ColliderDesc.cuboid(10,.5,10).setTranslation(0,22,0).setSensor(true));
  world.step();
  const police=Object.assign(Object.create(WorldPolice.prototype),{
   sim:{world},fleet:{clearRoadblockSpace:()=>true,isScriptGround:(c:RAPIER.Collider)=>c.handle!==object.handle},seconds:0,random:()=>.5,
   roadblockBarriers:[],roadblockWrecks:[],
  });
  const bounds:ColModel['bounds']={min:[-1,-.5,-.25],max:[1,.5,.75],center:[0,0,.25],radius:2};
  const place=vi.fn(()=>({dispose:()=>{}}));
  const build=()=>police.placeRoadblockBarriers({bounds,place},{x:-1.5,y:0,z:24},{x:1.5,y:0,z:24},3,1,()=>true);
  build();
  expect(place).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({y:expect.closeTo(13.25)}),expect.any(Number));
  world.removeCollider(ground,false);world.step();
  place.mockClear();
  build();
  expect(place).not.toHaveBeenCalled();
 }finally{world.free();}
});

test('roadblock packing uses the chosen orientation and native half-length advance',()=>{
 const rolls=[true,false,true];
 const slots=roadblockVehicleSlots(14.2,2,5.8,true,()=>rolls.shift()??false);
 expect(slots.map(slot=>slot.across)).toEqual([true,false,true]);
 expect(slots.map(slot=>slot.distance)).toEqual([expect.closeTo(2.05),expect.closeTo(8.1),expect.closeTo(13.15)]);
});

test('a roadblock rejects an undersized span, caps rows at five and keeps Barracks aligned',()=>{
 expect(roadblockVehicleSlots(5.9,2,5.8,false,()=>true)).toEqual([]);
 const slots=roadblockVehicleSlots(40,2,5.8,false,()=>{throw new Error('Barracks does not roll its orientation');});
 expect(slots).toHaveLength(5);
 expect(slots.every(slot=>!slot.across)).toBe(true);
});

test('gang blocks never roll for across parking and require the extra half unit per car',()=>{
 const coin=vi.fn(()=>true);
 expect(roadblockVehicleSlots(12,2,5.8,true,coin,true)).toEqual([{across:false,distance:6}]);
 expect(coin).not.toHaveBeenCalled();
});

test('riot roadblocks start at the rolled gang index and defer the fallback until valid slots run out',()=>{
 const model=vi.fn((gang:number)=>gang===8?492:undefined),fallback=vi.fn(()=>596);
 expect(riotRoadblockCar(model,fallback,()=>.62)).toBe(492);
 expect(model.mock.calls).toEqual([[6],[7],[8]]);
 expect(fallback).not.toHaveBeenCalled();
 expect(riotRoadblockCar(model,fallback,()=>.99)).toBe(596);
 expect(model.mock.lastCall).toEqual([9]);
});
test('roadblock crews stand at GenerateRoadBlockPedsForCar\'s placements, scaled by the car\'s radius',()=>{
 expect(ROADBLOCK_PLACEMENTS[0]).toEqual([-1.5,1.9]);expect(ROADBLOCK_SPECIAL_PLACEMENTS[0]).toEqual([0,3.2]);
 expect(roadblockCrewPlacements(0,2,1,false)).toEqual([{x:-1.5,y:1.9},{x:-1.5,y:-2.6}]);
 expect(roadblockCrewPlacements(1,2,1,false)).toEqual([{x:1.5,y:1.9},{x:1.5,y:-2.6}]);
 expect(roadblockCrewPlacements(2,2,2,false)).toEqual([{x:-3,y:0},{x:3,y:0}]);
 expect(roadblockCrewPlacements(2,1,1,false)).toEqual([{x:-1.5,y:0}]);
 expect(roadblockCrewPlacements(2,2,1,true)).toEqual([{x:-1.5,y:0},{x:1.5,y:0}]);
});
test('CRoadBlocks::GenerateRoadBlocks selects Enforcer/FBI Rancher/Barracks at 4/5/6 stars',()=>{
 const resident=new Set([427,490,433]);
 const choose=(wanted:number)=>chooseRoadblockCarModel(596,wanted,id=>resident.has(id));
 expect([choose(3),choose(4),choose(5),choose(6)]).toEqual([596,427,490,433]);
 resident.delete(433);
 expect(choose(6)).toBe(596);
});

test.each(['clear','leave'] as const)('script roadblock does not publish if the player triggers %s during model streaming',async action=>{
 const bounds={min:[-1,-2,-1],max:[1,2,1],radius:3};
 let finish!: (value:typeof bounds)=>void;
 const load=new Promise<typeof bounds>(resolve=>{finish=resolve;});
 const trafficCarBounds=vi.fn(()=>load),spawnTrafficCar=vi.fn(async()=>undefined);
 const position={x:0,y:0,z:0},roadBlocks=new NativeRoadBlocks([]);
 const police=Object.assign(Object.create(WorldPolice.prototype),{
  roadBlocks,roadblockQueue:[],frame:0,sim:{player:{position}},paths:{areas:new Map()},
  fleet:{outside:()=>true,trafficCarBounds,spawnTrafficCar},law:{level:0,native:{chanceOnRoadBlock:0}},
  level:()=>1,random:()=>.25,canSpawn:()=>true,responseResident:()=>false,defaultPoliceCar:()=>596,
 });
  police.registerScriptRoadblock({x:-4,y:20,z:0},{x:4,y:20,z:0},false);
  police.generateRoadBlocks(false);
  expect(trafficCarBounds).toHaveBeenCalledOnce();
  if(action==='clear')police.clearScriptRoadblocks();else position.x=120;
  finish(bounds);
  await vi.waitFor(()=>expect(police.roadblockBusy).toBe(false));
  expect(spawnTrafficCar).not.toHaveBeenCalled();
  expect(police.error).toBeUndefined();
});

 test('roadblock guards spawn once, inside 54.5 units in three dimensions',()=>{
  const spawnOfficer=vi.fn(),player={x:54,y:8,z:0},center={x:0,y:0,z:0};
  const castRay=vi.fn((ray:RAPIER.Ray)=>({timeOfImpact:ray.origin.x>.05?.25:4}));
  const police=Object.assign(Object.create(WorldPolice.prototype),{
   spawnOfficer,sim:{player:{position:player},world:{castRay}},
   crewVitals:()=>({health:100,armour:0}),
   units:[],
  });
  const unit={
   car:{modelId:596,car:{body:{translation:()=>center}},worldPoint:()=>center},
   member:{model:'lapd1',weapon:22,accuracy:60},roadblockGuards:{count:2,type:2,radiusRatio:1},
  };
  police.units.push(unit);
  police.placeRoadblockCrew(unit);
  expect(spawnOfficer).not.toHaveBeenCalled();
  player.x=54.5;player.y=-1;police.placeRoadblockCrew(unit);
  expect(spawnOfficer).not.toHaveBeenCalled();
  player.x=54.49;player.y=1;police.placeRoadblockCrew(unit);
  expect(spawnOfficer).not.toHaveBeenCalled();
  police.roadblockPlayerCentre=()=>({x:54.49,y:0,z:0});
  police.placeRoadblockCrew(unit);police.placeRoadblockCrew(unit);
  expect(spawnOfficer).toHaveBeenCalledTimes(2);
  const [, ,position,heading,,,,,,canCreate]=spawnOfficer.mock.calls[0];
  expect(position.y).toBeCloseTo(.25);
  expect(heading).toBe(Math.PI/2);
  expect(castRay.mock.calls.slice(0,2).map(([ray])=>ray.origin)).toEqual([{x:0,y:.5,z:0},{x:.1,y:.5,z:-.1}]);
  expect(canCreate()).toBe(true);
  police.units.length=0;
  expect(canCreate()).toBe(false);
 });

 test('roadblock guards preserve their native origin if neither probe finds valid ground',()=>{
  const spawnOfficer=vi.fn(),center={x:0,y:-4,z:0};
  const police=Object.assign(Object.create(WorldPolice.prototype),{
   spawnOfficer,sim:{player:{position:center},world:{castRay:()=>({timeOfImpact:96})}},
   crewVitals:()=>({health:100,armour:0}),
  });
  police.placeRoadblockCrew({
   car:{modelId:596,car:{body:{translation:()=>center}},worldPoint:()=>center},
   member:{model:'lapd1',weapon:22,accuracy:60},roadblockGuards:{count:1,type:2,radiusRatio:1},
  });
  expect(spawnOfficer.mock.calls[0][2]).toEqual({x:0,y:-5,z:0});
 });
