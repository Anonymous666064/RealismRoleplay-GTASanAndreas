import {beforeAll,expect,test,vi} from 'vitest';
import RAPIER from '@dimforge/rapier3d-compat';
import {WorldPedestrians} from '../src/simulation/WorldPedestrians';
import type {DeferredScriptGround} from '../src/simulation/fixedGround';
beforeAll(async()=>{await RAPIER.init();});

test.each([{down:0,radius:.3,centre:.9},{down:Infinity,radius:.3,centre:.3}])('arriving floor collision places a ped using its current body centre ($centre)',({down,radius,centre})=>{
 const world=new RAPIER.World({x:0,y:0,z:0});try{
  world.createCollider(RAPIER.ColliderDesc.cuboid(10,.5,10).setTranslation(0,-.5,0));
  const body=world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(0,centre-.2,0)),collider=world.createCollider(RAPIER.ColliderDesc.ball(radius),body);world.step();
  const p={down,body,collider,actor:{player:{position:{x:0,y:-.2,z:0}}},collisionWait:{seconds:0,reground:false}} as any,host={sim:{world,collisionLoaded:()=>true}};
  expect((WorldPedestrians.prototype as any).collisionArrived.call(host,p,1/30)).toBe(true);expect(p.actor.player.position.y).toBeCloseTo(0,5);expect(body.translation().y).toBeCloseTo(centre,5);expect(collider.translation().y).toBeCloseTo(centre,5);
 }finally{world.free();}
});

test('a teleported group uses the leader’s floor height once, even on different terrain',()=>{
 const world=new RAPIER.World({x:0,y:0,z:0});
 try{
  world.createCollider(RAPIER.ColliderDesc.cuboid(2,.5,2).setTranslation(0,9.5,0));
  world.createCollider(RAPIER.ColliderDesc.cuboid(2,.5,2).setTranslation(6,13.5,0));
  const groundPending:DeferredScriptGround={x:0,z:0,offset:-1};
  const make=(x:number)=>{
   const body=world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(x,20,0));
   const collider=world.createCollider(RAPIER.ColliderDesc.ball(.3),body);
   return {body,collider,down:0,actor:{player:{position:{x,y:19,z:0}}},collisionWait:{seconds:0,reground:true,groundPending}};
  };
  const leader=make(0),follower=make(6);
  world.step();
  const cast=vi.spyOn(world,'castRay');
  const host={sim:{world,collisionLoaded:()=>true}};
  for(const ped of [leader,follower]){
   expect((WorldPedestrians.prototype as any).collisionArrived.call(host,ped,1/30)).toBe(true);
   expect(ped.actor.player.position.y).toBeCloseTo(9,5);
   expect(ped.body.translation().y).toBeCloseTo(9.9,5);
  }
  expect(cast).toHaveBeenCalledTimes(1);
 }finally{world.free();}
});

test('a second collision wait keeps the low-Z spawn lookup and resets its polling delay',()=>{
 const ped={collisionWait:{seconds:.5,reground:true}} as Parameters<WorldPedestrians['waitForCollision']>[0];
 WorldPedestrians.prototype.waitForCollision(ped);
 expect(ped.collisionWait).toEqual({seconds:0,reground:true});
});
