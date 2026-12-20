import {test,expect} from '@playwright/test';
import {endStoryMission} from './freeRoam';
/** TASK_PICK_UP_OBJECT with no clip: CTaskSimpleHoldEntity puts the object in the ped's hand (PED_NODE_RIGHT_HAND,
 * the bone's own matrix with HOLD_ENTITY_UPDATE_TRANSLATION_ONLY) and takes its collision; IS_CHAR_HOLDING_OBJECT
 * says so; DROP_OBJECT sets it down under the ped with its collision back. */
test('the player holds a script object in his hand and drops it',async({page})=>{
 test.setTimeout(240000);const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:120000});
 await page.waitForFunction(()=>(window as any).__game?.state()?.player?.grounded===true,undefined,{timeout:90000});
 await expect.poll(()=>page.evaluate(()=>(window as any).__game.missionForProfiling()?.snapshot()?.started??false),{timeout:60000}).toBe(true);
 await endStoryMission(page);
 const handle=await page.evaluate(()=>{
  const g=(window as any).__game,p=g.state().player.position,m=g.missionForProfiling();
  const object=m.runtime.game.objects.create('cardboardbox',{x:p.x+1,y:-p.z,z:p.y},{external:false,missionCleanup:false});
  m.runtime.world.givePedScriptedTask(1,{kind:'pickUpObject',object:object.handle,offset:{x:0,y:0,z:0},bone:6,orientation:16,animationName:'NULL',animationFile:'NULL',time:-1},0x0687);
  return object.handle;
 });
 const read=()=>page.evaluate(h=>{
  const g=(window as any).__game,m=g.missionForProfiling(),o=m.runtime.game.objects.at(h),p=g.state().player.position;
  return {held:m.runtime.world.pedIsHoldingObject(1,h),collision:o.usesCollision,d:Math.hypot(o.position.x-p.x,o.position.y+p.z),dz:o.position.z-p.y,hasMatrix:!!o.matrix};
 },handle);
 await expect.poll(async()=>(await read()).hasMatrix,{timeout:20000}).toBe(true);
 const held=await read();
 expect(held.held).toBe(true);expect(held.collision).toBe(false);
 // The right hand is beside him, about a metre above his feet (the dev state's position).
 expect(held.d).toBeLessThan(.8);expect(held.dz).toBeGreaterThan(.3);expect(held.dz).toBeLessThan(1.6);
 await page.evaluate(()=>(window as any).__game.missionForProfiling().runtime.world.setPedDropsObject(1,true));
 const dropped=await read();
 // Set down under him: its base on the ground his feet stand on.
 expect(dropped.held).toBe(false);expect(dropped.collision).toBe(true);expect(dropped.dz).toBeGreaterThan(-.1);expect(dropped.dz).toBeLessThan(.6);
 expect(errors).toEqual([]);
});

test('queued pickups wait for their step and a skipped step never takes the object',async({page})=>{
 test.setTimeout(120000);
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await endStoryMission(page);
 const npc=await page.evaluate(()=>{
  const m=(window as any).__game.missionForProfiling(),p=m.runtime.world.pedPosition(1);
  return m.peds.create(8,'FAM1',{x:p.x+2,y:p.y,z:p.z-1});
 });
 await page.waitForFunction(h=>!!(window as any).__game.missionForProfiling().peds.entity(h),npc);
 const items=await page.evaluate(h=>{
  const m=(window as any).__game.missionForProfiling(),w=m.runtime.world;
  return [1,h].map(ped=>{
   const p=w.pedPosition(ped),o=m.runtime.game.objects.create('cardboardbox',{x:p.x+1,y:p.y,z:p.z},{external:false,missionCleanup:false});
   const tasks=[{kind:'pause',time:900},{kind:'pickUpObject',object:o.handle,offset:{x:0,y:0,z:0},bone:6,
    orientation:16,animationName:'NULL',animationFile:'NULL',time:-1},{kind:'pause',time:2000}];
   const status=()=>[w.pedIsHoldingObject(ped,o.handle),o.usesCollision,w.pedSequenceProgress(ped)];
   w.givePedSequence(ped,[tasks[0],{...tasks[1],animationName:'IDLE_chat',animationFile:'PED'},tasks[2]],false,0x618,{task:2,subTask:0});
   const skipped=status();
   w.givePedSequence(ped,tasks,false,0x618);
   return {ped,handle:o.handle,skipped,pending:status()};
  });
 },npc);
 for(const item of items){
  expect(item.skipped).toEqual([false,true,2]);
  expect(item.pending).toEqual([false,true,0]);
 }
 await expect.poll(()=>page.evaluate(items=>{
  const r=(window as any).__game.missionForProfiling().runtime,w=r.world;
  return items.map(({ped,handle})=>[w.pedIsHoldingObject(ped,handle),r.game.objects.at(handle).usesCollision,w.pedSequenceProgress(ped)]);
 },items),{timeout:15000,intervals:[100]}).toEqual([[true,false,2],[true,false,2]]);
 expect(errors).toEqual([]);
});

test('a driver picks up the object only after finishing the vehicle exit',async({page})=>{
 test.setTimeout(90000);
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await endStoryMission(page);
 const driver=await page.evaluate(()=>{
  const m=(window as any).__game.missionForProfiling(),p=m.runtime.world.pedPosition(1);
  const car=m.vehicles.create(400,{x:p.x+6,y:p.y,z:p.z},0);
  return m.peds.createInCar(4,'MALE01',car,'driver');
 });
 await page.waitForFunction(h=>!!(window as any).__game.missionForProfiling().peds.entity(h),driver);
 const before=await page.evaluate(ped=>{
  const m=(window as any).__game.missionForProfiling(),r=m.runtime,w=r.world,p=w.pedPosition(ped);
  const o=r.game.objects.create('cardboardbox',{x:p.x-2,y:p.y,z:p.z},{external:false,missionCleanup:false});
  w.givePedSequence(ped,[{kind:'pause',time:500},{kind:'leaveAnyCar'},
   {kind:'pickUpObject',object:o.handle,offset:{x:0,y:0,z:0},bone:6,orientation:16,animationName:'NULL',animationFile:'NULL',time:-1},
   {kind:'pause',time:3000}],false,0x618);
  return {handle:o.handle,riding:!!m.peds.rideOf(ped),held:!!o.heldBy,collision:o.usesCollision};
 },driver);
 expect(before).toMatchObject({riding:true,held:false,collision:true});
 await expect.poll(()=>page.evaluate(({ped,handle})=>{
  const m=(window as any).__game.missionForProfiling(),r=m.runtime,o=r.game.objects.at(handle);
  return [!!m.peds.rideOf(ped),o.heldBy?.ped,o.usesCollision,r.world.pedSequenceProgress(ped)];
 },{ped:driver,handle:before.handle}),{timeout:20000}).toEqual([false,driver,false,3]);
 expect(errors).toEqual([]);
});
