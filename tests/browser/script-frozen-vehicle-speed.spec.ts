import {expect,test} from '@playwright/test';
import {endStoryMission} from './freeRoam';

test('a script can read or replace a frozen vehicle’s velocity before the next physics step',async({page})=>{
 test.setTimeout(90000);
 const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:45000});
 await endStoryMission(page);
 const handle=await page.evaluate(async()=>{
  const {runtime,vehicles}=(window as any).__game.missionForProfiling();
  const p=runtime.world.pedPosition(1);
  const car=vehicles.create(400,{x:p.x+12,y:p.y,z:p.z+3},0);
  if(!await vehicles.whenSettled(car))throw new Error('Test vehicle could not spawn.');
  return car;
 });
 const immediate=await page.evaluate(handle=>{
  const game=(window as any).__game,{runtime,vehicles}=game.missionForProfiling(),{world}=runtime;
  const body=vehicles.entity(handle).body;
  const turnSpeed=()=>{const v=body.angvel();return Math.hypot(v.x,v.y,v.z);};
  const speed=()=>world.vehicleSpeed(handle);
  const setSpeed=(value:number)=>world.setVehicleForwardSpeed(handle,value);
  const freeze=(on:boolean)=>world.freezeVehiclePosition(handle,on);
  world.setVehicleHeading(handle,0);
  setSpeed(20);body.setAngvel({x:0,y:.5,z:0},true);
  freeze(true);
  const atFreeze=speed();
  freeze(false);
  const afterFreeze={speed:speed(),turn:turnSpeed()};

  freeze(true);setSpeed(24);
  const written={speed:speed(),vector:world.getCarSpeedVector(handle)};
  freeze(false);
  const released=speed();

  setSpeed(18);body.setAngvel({x:0,y:.5,z:0},true);
  world.freezeVehiclePositionAndDontLoadCollision(handle,true);
  const withoutCollisionLoad=speed();
  world.freezeVehiclePositionAndDontLoadCollision(handle,false);
  const afterWithoutCollisionLoad={speed:speed(),turn:turnSpeed()};

  freeze(true);setSpeed(9);freeze(true);
  const refrozen=speed();
  setSpeed(7);
  return {atFreeze,afterFreeze,written,released,withoutCollisionLoad,afterWithoutCollisionLoad,refrozen,
   lastWrite:speed(),position:{...body.translation()},time:game.gameTimeMs()};
 },handle);
 expect(immediate.atFreeze).toBe(0);
 expect(immediate.afterFreeze).toEqual({speed:0,turn:0});
 expect(immediate.written.speed).toBeCloseTo(24,4);
 expect(immediate.written.vector.x).toBeCloseTo(0,4);
 expect(immediate.written.vector.y).toBeCloseTo(24,4);
 expect(immediate.written.vector.z).toBeCloseTo(0,4);
 expect(immediate.released).toBeCloseTo(24,4);
 expect(immediate.withoutCollisionLoad).toBeCloseTo(18,4);
 expect(immediate.afterWithoutCollisionLoad.speed).toBeCloseTo(18,4);
 expect(immediate.afterWithoutCollisionLoad.turn).toBeCloseTo(.5,4);
 expect(immediate.refrozen).toBe(0);
 expect(immediate.lastWrite).toBeCloseTo(7,4);

 await page.waitForFunction(time=>(window as any).__game.gameTimeMs()>time,immediate.time);
 const later=await page.evaluate(handle=>{
  const {runtime,vehicles}=(window as any).__game.missionForProfiling(),{world}=runtime;
  const body=vehicles.entity(handle).body;
  const held={position:{...body.translation()},speed:world.vehicleSpeed(handle),kinematic:body.isKinematic()};
  world.freezeVehiclePosition(handle,false);
  return {held,released:world.vehicleSpeed(handle),dynamic:body.isDynamic()};
 },handle);
 expect(later.held).toEqual({position:immediate.position,speed:0,kinematic:true});
 expect(later.released).toBe(0);
 expect(later.dynamic).toBe(true);
 expect(errors).toEqual([]);
});
