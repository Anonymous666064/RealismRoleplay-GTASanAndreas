import {expect,test} from 'vitest';
import {WorldPedestrians,type Pedestrian} from '../src/simulation/WorldPedestrians';
import {scriptedPedOrder} from '../src/simulation/nativeScriptedPedTasks';

const person=(x:number,z:number)=>({health:100,mission:true,flee:0,actor:{player:{position:{x,y:0,z}}}} as Pedestrian);

test('a queued flight starts from the current threat, tracks it and ends at the scripted radius',()=>{
 const people=Object.create(WorldPedestrians.prototype) as WorldPedestrians;
 const runner=person(55,0),threat=person(20,0);
 people.resolveScriptPed=h=>h===3?threat:undefined;
 const flight=scriptedPedOrder({kind:'fleePed',threat:3,radius:50,time:-1},{
  self:()=>({x:55,y:0,z:0}),ped:()=>({x:0,y:0,z:0})
 })!;
 people.giveSequence(runner,[flight,{kind:'standStill',seconds:5}],false);
 expect(people.sequenceProgress(runner)).toBe(0);
 expect(runner.fleeFrom).toEqual({x:20,z:0});
 threat.actor.player.position.x=30;
 runner.actor.player.position.x=71;
 people['stepPlanarFlee'](runner,1);
 expect(runner.fleeFrom).toEqual({x:30,z:0});
 expect(runner.flee).toBeGreaterThan(0);
 runner.actor.player.position.x=80;
 people['stepPlanarFlee'](runner,.1);
 expect(runner.flee).toBe(0);
});

test('a fixed point remains in renderer coordinates and respects the time limit',()=>{
 const people=Object.create(WorldPedestrians.prototype) as WorldPedestrians;
 const runner=person(12,-5);
 runner.flee=100;
 people.giveOrder(runner,{kind:'smartFlee',from:{x:2,y:5},seconds:8,safe:11});
 expect(runner.flee).toBe(8);
 people['stepPlanarFlee'](runner,2);
 expect(runner.fleeFrom).toEqual({x:2,z:-5});
 expect(runner.flee).toBe(8);
 runner.actor.player.position.x++;
 people['stepPlanarFlee'](runner,.1);
 expect(runner.flee).toBe(0);
});

test('ambient panic after explosions and impacts leaves idle mission actors available for their next task',()=>{
 const people=Object.create(WorldPedestrians.prototype) as WorldPedestrians;
 const waiting=person(10,0),crowd=person(10,0);
 crowd.mission=false;
 Object.assign(people,{people:[waiting,crowd]});
 people.frighten({x:0,z:0},45,'explosion');
 expect(waiting.flee).toBe(0);
 expect(crowd.flee).toBe(8);
 const victim=person(1,0);
 Object.assign(people,{people:[waiting,crowd,victim]});
 crowd.flee=0;
 people.frighten({x:0,z:0},12,victim);
 expect(waiting.flee).toBe(0);
 expect(victim.flee).toBe(8);
 expect(crowd.flee).toBe(8);
 people.frighten({x:0,z:0},12);
 expect(waiting.flee).toBe(8);
});
