import {beforeAll,expect,test,vi} from 'vitest';
import RAPIER from '@dimforge/rapier3d-compat';
import {WorldPedestrians} from '../src/simulation/WorldPedestrians';
import {GangDriveBy} from '../src/simulation/GangDriveBy';

vi.mock('../src/simulation/trafficRoute',()=>({
 trafficLinks:()=>[{start:{x:70,z:0},from:{position:[70,0,0]},dx:1,dz:0}]
}));
beforeAll(async()=>{await RAPIER.init();});

test.each(['parked car','pedestrian','sensor'])('pedestrian standing room with a %s',kind=>{
 const world=new RAPIER.World({x:0,y:0,z:0});
 try{
  world.createCollider(RAPIER.ColliderDesc.cuboid(10,.5,10).setTranslation(0,-.5,0));
  const body=world.createRigidBody((kind==='pedestrian'?RAPIER.RigidBodyDesc.kinematicPositionBased():RAPIER.RigidBodyDesc.dynamic()).setTranslation(0,.95,0));
  const shape=kind==='pedestrian'?RAPIER.ColliderDesc.capsule(.6,.3):RAPIER.ColliderDesc.cuboid(1,.75,2);
  world.createCollider(shape.setSensor(kind==='sensor'),body);
  world.step();
  const crowd=Object.assign(Object.create(WorldPedestrians.prototype),{sim:{world}});
  expect(!!crowd.populationSpawnPosition(0,0,3)).toBe(kind==='sensor');
  expect(crowd.populationSpawnPosition(5,0,3)).toBeDefined();
 }finally{world.free();}
});

function pendingAttack(){
 const car={},addUnit=vi.fn(),removeTrafficCar=vi.fn();
 const host=Object.assign(Object.create(GangDriveBy.prototype),{
  paths:{loadAround:async()=>{},areas:new Map([[0,{nodes:[{position:[70,0,0]}]}]])},
  units:[],gangs:[['a','b']],gunCache:{info:{clip:20}},nextCheck:0,lastAttack:-Infinity,
  sim:{player:{position:{x:0,z:0},health:100}},random:()=>0,addUnit,
  gangTurf:()=>({gang:0,strength:200}),gangResident:()=>['a','b'],gangHatesPlayer:()=>true,
  canSpawn:()=>true,fleet:{cars:[],gangCarModel:()=>400,removeTrafficCar,
   spawnTrafficCar:vi.fn(async(_model:number,_pos:unknown,_angle:number,allow:()=>boolean)=>allow()?car:undefined)},
 });
 return {host,addUnit,removeTrafficCar,car};
}

test.each(['no residents','script suppresses gangs'])('ambient crew cannot bypass population rules: %s',reason=>{
 const {host}=pendingAttack();
 if(reason==='no residents')host.gangResident=()=>[];
 else host.ambientCreationBlocked=()=>true;
 host.update(1000);
 expect(host.busy).toBeFalsy();
});

test.each(['turf','truce','distance','roster','script','unchanged'])('a car finishes streaming after a change to %s',async change=>{
 const {host,addUnit}=pendingAttack();
 host.update(1000);
 await Promise.resolve();
 expect(host.fleet.spawnTrafficCar).toHaveBeenCalledOnce();
 if(change==='turf')host.gangTurf=()=>undefined;
 if(change==='truce')host.gangHatesPlayer=()=>false;
 if(change==='distance')host.sim.player.position.x=68;
 if(change==='roster')host.gangResident=()=>[];
 if(change==='script')host.ambientCreationBlocked=()=>true;
 await vi.waitFor(()=>expect(host.busy).toBe(false),{interval:1});
 expect(host.error).toBeUndefined();
 expect(addUnit).toHaveBeenCalledTimes(change==='unchanged'?1:0);
 if(change!=='unchanged'){
  expect(host.fleet.removeTrafficCar).toHaveBeenCalledOnce();
  expect(host.lastAttack).toBe(-Infinity);
 }
});
