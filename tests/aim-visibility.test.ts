import {expect,test} from 'vitest';
import RAPIER from '@dimforge/rapier3d-compat';
import {aimVisible} from '../src/input/aimVisibility';
import {pickAimTarget} from '../src/input/aimAssist';

test('touch aim releases a pedestrian behind a car but preserves the seat and wall checks',async()=>{
 await RAPIER.init();
 const world=new RAPIER.World({x:0,y:0,z:0});
 try{
  const car=world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(0,1,4));
  world.createCollider(RAPIER.ColliderDesc.cuboid(.65,1,1),car);
  const origin={x:0,y:1,z:0},ray={origin,direction:{x:0,y:0,z:1}};
  const blocked={handle:1,position:{x:0,y:1,z:10}},clear={handle:2,position:{x:2.8,y:1,z:10}};
  const vehicle=(h:number)=>h===car.handle;
  world.step();
  expect(pickAimTarget([blocked,clear],ray,origin,40,1,c=>aimVisible(world,origin,c,vehicle))).toBe(clear);
  const seated={...blocked,vehicleBody:car.handle,position:{x:0,y:1,z:4}};
  expect(aimVisible(world,origin,seated,vehicle)).toBe(true);
  world.createCollider(RAPIER.ColliderDesc.cuboid(2,2,.1).setTranslation(0,1,2));
  world.step();
  expect(aimVisible(world,origin,seated,vehicle)).toBe(false);
 }finally{world.free();}
});
