import {test,expect} from '@playwright/test';
import {endStoryMission} from './freeRoam';
/** TASK_EVERYONE_LEAVE_CAR (RYDER3, LA1FIN2, WUZI1), TASK_LEAVE_CAR_AND_FLEE (MUSIC3, BCRASH1, STEAL1) and
 * TASK_GOTO_CAR (CAT1, SYN2, STEAL4). */
test('everyone leaves a car, a rider leaves and flees a point, and a ped goes to a car',async({page})=>{
 test.setTimeout(300000);const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:120000});
 await page.waitForFunction(()=>(window as any).__game?.state()?.player?.grounded===true,undefined,{timeout:90000});
 await expect.poll(()=>page.evaluate(()=>(window as any).__game.missionForProfiling()?.snapshot()?.started??false),{timeout:60000}).toBe(true);
 await endStoryMission(page);
 const w=(fn:string,...args:unknown[])=>page.evaluate(({fn,args})=>(window as any).__game.missionForProfiling().runtime.world[fn](...args),{fn,args});
 const car=await page.evaluate(()=>{const g=(window as any).__game,p=g.state().player.position;return g.missionForProfiling().vehicles.create(596,{x:p.x+10,y:-p.z,z:-100},0);});
 await page.waitForFunction(c=>!!(window as any).__game.missionForProfiling().vehicles.entity(c),car,{timeout:60000});
 const driver=await page.evaluate(c=>(window as any).__game.missionForProfiling().peds.createInCar(7,'MALE01',c,'driver'),car);
 const passenger=await page.evaluate(c=>(window as any).__game.missionForProfiling().peds.createInCar(7,'MALE01',c,0),car);
 await page.waitForFunction(([a,b])=>{const m=(window as any).__game.missionForProfiling();return !!m.peds.entity(a)&&!!m.peds.entity(b);},[driver,passenger],{timeout:60000});
 expect(await w('pedVehicle',driver)).toBe(car);expect(await w('pedVehicle',passenger)).toBe(car);
 await page.evaluate(handles=>{
  const g=(window as any).__game,m=g.missionForProfiling(),crowd=g.pedestrians();
  const riders=handles.map(handle=>m.peds.entity(handle)),hear=crowd.hearSoundQuiet.bind(crowd);
  g.__riderDoorSounds=[[],[]];
  crowd.hearSoundQuiet=(event:{source:unknown;level:number})=>{
   const i=riders.indexOf(event.source);
   if(i>=0)g.__riderDoorSounds[i].push(event.level);
   hear(event);
  };
 },[driver,passenger]);
 await w('givePedScriptedTask',-1,{kind:'everyoneLeaveCar',vehicle:car},0x0822);
 await expect.poll(async()=>[await w('pedVehicle',driver),await w('pedVehicle',passenger)],{timeout:30000}).toEqual([undefined,undefined]);
 expect(await page.evaluate(()=>(window as any).__game.__riderDoorSounds)).toEqual([[60],[60]]);
 // Back in, then out and away from a point beside the car: 60 units of safe distance.
 // A ped still being built on foot holds the command a frame, as the runtime would.
 await expect.poll(async()=>{try{await w('warpPedIntoCar',driver,car);return true;}catch{return false;}},{timeout:30000}).toBe(true);
 await expect.poll(()=>w('pedVehicle',driver),{timeout:30000}).toBe(car);
 const at=await w('vehiclePosition',car) as {x:number;y:number;z:number};
 await w('givePedScriptedTask',driver,{kind:'leaveCarAndFlee',vehicle:car,x:at.x+2,y:at.y,z:at.z},0x0622);
 await expect.poll(()=>w('pedVehicle',driver),{timeout:30000}).toBeUndefined();
 const away=async()=>{const p=await w('pedPosition',driver) as {x:number;y:number};return Math.hypot(p.x-at.x-2,p.y-at.y);};
 await expect.poll(away,{timeout:60000}).toBeGreaterThan(12);
 // The passenger goes to the car and stops inside the radius.
 await w('givePedScriptedTask',passenger,{kind:'gotoCar',vehicle:car,time:-1,radius:3},0x0799);
 await expect.poll(async()=>{const p=await w('pedPosition',passenger) as {x:number;y:number};return Math.hypot(p.x-at.x,p.y-at.y);},{timeout:60000}).toBeLessThan(4.5);
 expect(errors).toEqual([]);
});

test('a sensible exit waits for its own car and canceling get-out releases the seat',async({page})=>{
 test.setTimeout(180000);
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await endStoryMission(page);
 await page.waitForFunction(()=>(window as any).__game.state().player.grounded,{},{timeout:60000});
 const handles=await page.evaluate(()=>{
  const g=(window as any).__game,m=g.missionForProfiling(),p=g.state().player.position;
  const at={x:p.x+8,y:-p.z+7,z:p.y};
  const car=m.vehicles.create(400,at,90),other=m.vehicles.create(400,{...at,x:at.x-8},90);
  const driver=m.peds.create(4,'MALE01',{...at,x:at.x-4});
  return {car,other,driver};
 });
 await page.waitForFunction(({car,other,driver})=>{
  const m=(window as any).__game.missionForProfiling();
  return m.vehicles.entity(car)&&m.vehicles.entity(other)&&m.peds.entity(driver);
 },handles,{timeout:45000});
 await page.evaluate(({car,driver})=>(window as any).__game.missionForProfiling().runtime.world.warpPedIntoCar(driver,car),handles);
 await page.waitForFunction(({driver})=>(window as any).__game.missionForProfiling().peds.entity(driver)?.rider,handles);
 const waiting=await page.evaluate(({car,other,driver})=>{
  const g=(window as any).__game,m=g.missionForProfiling(),w=m.runtime.world,c=m.vehicles.entity(car);
  w.setVehicleCruiseSpeed(car,15);
  c.car.body.setLinvel({x:-7,y:0,z:0},true);
  w.givePedScriptedTask(driver,{kind:'leaveAnyCar'},0x0633);
  const observed={step:m.runners.get(driver)?.step?.kind,vehicle:w.pedVehicle(driver),cruise:g.scriptCars().autopilotSettings(c).cruiseSpeed};
  w.warpPedIntoCar(driver,other);
  return observed;
 },handles);
 expect(waiting).toEqual({step:'slowing',vehicle:handles.car,cruise:0});
 await expect.poll(()=>page.evaluate(({other,driver})=>{
  const g=(window as any).__game,m=g.missionForProfiling();
  return {seated:m.peds.rideOf(driver)?.vehicle===other&&!!m.peds.entity(driver)?.rider,
   status:m.runtime.world.scriptTaskStatus(driver,0x0633)};
 },handles)).toEqual({seated:true,status:7});
 await page.evaluate(({other,driver})=>(window as any).__game.missionForProfiling().runtime.world.givePedScriptedTask(driver,{kind:'leaveCar',vehicle:other},0x05cd),handles);
 const canceled=await page.waitForFunction(({other,driver})=>{
  const g=(window as any).__game,m=g.missionForProfiling(),w=m.runtime.world,c=m.vehicles.entity(other);
  if(!c.driverLeaving||!g.carEntry().npcPoses().some(({pose}:any)=>pose.car===c&&pose.seconds>0))return;
  w.clearPedTasks(driver);
  return {seated:w.pedVehicle(driver),status:w.scriptTaskStatus(driver,0x05cd),held:c.holdForEntry,leaving:c.driverLeaving,out:c.driverOut};
 },handles,{timeout:15000});
 expect(await canceled.jsonValue()).toEqual({seated:handles.other,status:7,held:false,leaving:false,out:false});
 const immediate=await page.evaluate(({other,driver})=>{
  const m=(window as any).__game.missionForProfiling(),w=m.runtime.world,c=m.vehicles.entity(other);
  c.car.body.setLinvel({x:-7,y:0,z:0},true);
  w.givePedScriptedTask(driver,{kind:'leaveCarImmediately',vehicle:other},0x0622);
  return {step:m.runners.get(driver)?.step?.kind,seated:!!m.peds.rideOf(driver)};
 },handles);
 expect(immediate).toEqual({step:'settle',seated:false});
});
