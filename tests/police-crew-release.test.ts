import {expect,test} from 'vitest';
import {WorldPedestrians} from '../src/simulation/WorldPedestrians';

// CPed::CanBeDeleted holds back only a ped in a vehicle, in the player's group or the script's: once the police drop a
// unit (its car stolen or culled), its officers on foot are ordinary peds the population manager may remove.
test('a dropped police unit releases its crew on foot',()=>{
  const unit={},other={},mine={crew:{unit,seat:0}} as any,theirs={crew:{unit:other,seat:1}} as any;
  (WorldPedestrians.prototype as any).releaseCrew.call({people:[mine,theirs]},unit);
  expect(mine.crew).toBeUndefined();
  expect(theirs.crew?.unit).toBe(other);
});

test.each(['box','radius','all'] as const)('ambient %s cleanup treats dismounted crews as deletable',kind=>{
 const at=(x:number)=>({actor:{player:{position:{x,y:0,z:0}}}});
 const guard={...at(0),crew:{unit:{},seat:0,roadblock:true}};
 const recruit=at(0),wave={...at(0),attackWave:true},mission={...at(0),mission:true},outside=at(2);
 const world=Object.assign(Object.create(WorldPedestrians.prototype),{
  people:[guard,recruit,wave,mission,outside],
  inPlayerGroup:(ped:object)=>ped===recruit,
  remove:()=>{},
 });
 if(kind==='box')expect(world.clearPedsInBox({x:-1,y:0,z:-1},{x:1,y:2,z:1})).toBe(1);
 else if(kind==='radius')expect(world.clearPedsInArea({x:0,z:0},2)).toBe(1);
 else world.removeAllRandomPeds();
 expect(world.people).toEqual(kind==='all'?[recruit,wave,mission]:[recruit,wave,mission,outside]);
});

test('mission spawn clearance preserves active attack-wave actors and player-group members',()=>{
 const guard={collider:{handle:1},crew:{unit:{},seat:0}};
 const recruit={collider:{handle:2},follow:false},wave={collider:{handle:3},attackWave:true};
 const world=Object.assign(Object.create(WorldPedestrians.prototype),{
  people:[guard,recruit,wave],
  inPlayerGroup:(ped:object)=>ped===recruit,
  remove:()=>{},
 });
 expect([1,2,3].map(handle=>world.isDeletableCollider(handle))).toEqual([true,false,false]);
 expect([1,2,3].map(handle=>world.removeDeletableCollider(handle))).toEqual([true,false,false]);
 expect(world.people).toEqual([recruit,wave]);
});
