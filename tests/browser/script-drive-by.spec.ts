import {test,expect} from '@playwright/test';
import {endStoryMission,stageGroveStreet} from './freeRoam';
test('a script rider fires its Tec-9 at a car-relative point, spends its ammo, and ends the task outside abort range',async({page})=>{
 test.setTimeout(240000);const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:120000});
 await page.waitForFunction(()=>(window as any).__game?.state()?.player?.grounded===true,undefined,{timeout:90000});
 await expect.poll(()=>page.evaluate(()=>(window as any).__game.missionForProfiling()?.snapshot()?.started??false),{timeout:60000}).toBe(true);
 await endStoryMission(page);
 const made=await page.evaluate(()=>{const g=(window as any).__game,p=g.state().player.position,m=g.missionForProfiling();
  return {car:m.vehicles.create(596,{x:p.x+8,y:-p.z+8,z:-100},0),target:m.vehicles.create(596,{x:p.x+8,y:-p.z+22,z:-100},0),at:{x:p.x+8,y:-p.z+8}};});
 for(const h of [made.car,made.target])await page.waitForFunction(c=>!!(window as any).__game.missionForProfiling().vehicles.entity(c),h,{timeout:60000});
 const rider=await page.evaluate(c=>(window as any).__game.missionForProfiling().peds.createInCar(7,'MALE01',c,0),made.car);
 await page.waitForFunction(h=>!!(window as any).__game.missionForProfiling().peds.entity(h),rider,{timeout:60000});
 const shooting=()=>page.evaluate(h=>(window as any).__game.missionForProfiling().runtime.world.pedIsShooting(h),rider);
 expect(await shooting()).toBe(false);
 const DRIVE_BY=0x0713;
 const health=()=>page.evaluate(t=>(window as any).__game.missionForProfiling().vehicles.entity(t).health,made.target);
 const before=await health();
 const arm=await page.evaluate(({h,c,t,op})=>{
  const m=(window as any).__game.missionForProfiling(),{world:w}=m.runtime;
  w.freezeVehiclePosition(c,true);w.freezeVehiclePosition(t,true);
  const body=m.vehicles.entity(t).car.body,turn={x:0,y:Math.SQRT1_2,z:0,w:Math.SQRT1_2};
  body.setRotation(turn,true);body.setNextKinematicRotation(turn);
  const at=body.translation();
  w.givePedWeapon(h,32,3);w.setPedAccuracy(h,100);
  w.givePedScriptedTask(h,{kind:'driveBy',targetPed:-1,targetVehicle:t,x:.25,y:0,z:0,radius:25,type:4,rightHandCarSeat:true,fireRate:100},op);
  return {type:w.pedActiveWeapon(h).type,ammo:w.pedWeaponAmmo(h,32),aim:{x:at.x,y:at.y,z:at.z-.25}};
 },{h:rider,c:made.car,t:made.target,op:DRIVE_BY});
 expect(arm).toMatchObject({type:32,ammo:3});
 const armedAt=await page.evaluate(()=>(window as any).__game.gameTimeMs() as number);
 await page.waitForFunction(start=>(window as any).__game.gameTimeMs()-start>1000,armedAt);
 expect(await page.evaluate(h=>(window as any).__game.missionForProfiling().peds.entity(h).driveBy.shots,rider)).toBe(0);
 await page.evaluate(({h,t,op})=>{
  const w=(window as any).__game.missionForProfiling().runtime.world;
  w.givePedScriptedTask(h,{kind:'driveBy',targetPed:-1,targetVehicle:t,x:.25,y:0,z:0,radius:25,type:8,rightHandCarSeat:true,fireRate:100},op);
 },{h:rider,t:made.target,op:DRIVE_BY});
 // The shooting flag pulses for one simulation step and can clear before a browser frame observes it.
 await page.waitForFunction(h=>(window as any).__game.missionForProfiling().peds.entity(h)?.driveBy?.shots>0,rider,{timeout:60000});
 const aim=await page.evaluate(h=>(window as any).__game.missionForProfiling().peds.entity(h).driveBy.aimPoint,rider);
 for(const axis of ['x','y','z'] as const)expect(aim[axis]).toBeCloseTo(arm.aim[axis],3);
 await expect.poll(health,{timeout:60000}).toBeLessThan(before);
 const firing=()=>page.evaluate(({h,t})=>{
  const m=(window as any).__game.missionForProfiling(),r=m.peds.entity(h),w=m.runtime.world;
  return {shots:r.driveBy?.shots,ammo:w.pedWeaponAmmo(h,32),damageWeapon:m.vehicles.entity(t).lastWeaponDamage,
   modelReady:!!r.weapon?.asset,byRider:w.vehicleWasDamagedByPed(t,h),byAnyPed:w.vehicleWasDamagedByPed(t,-1),
   byAnyVehicle:w.vehicleWasDamagedByVehicle(t,-1)};
 },{h:rider,t:made.target});
 const spent={shots:3,ammo:0,damageWeapon:32,modelReady:true,byRider:true,byAnyPed:true,byAnyVehicle:false};
 await expect.poll(firing,{timeout:20000}).toEqual(spent);
 await page.waitForTimeout(1000);
 expect(await firing()).toEqual(spent);
 await page.evaluate(t=>{
  const body=(window as any).__game.missionForProfiling().vehicles.entity(t).car.body,at=body.translation(),away={...at,z:at.z-50};
  body.setTranslation(away,true);body.setNextKinematicTranslation(away);
 },made.target);
 await expect.poll(()=>page.evaluate(h=>!!(window as any).__game.missionForProfiling().peds.entity(h).driveBy,rider)).toBe(false);
 expect(await shooting()).toBe(false);
 const faults:string[]=[];page.on('console',m=>{if(m.type()==='error'&&m.text().includes('scriptDriveBys'))faults.push(m.text());});
 const victim=await page.evaluate(({x,y})=>(window as any).__game.missionForProfiling().peds.create(4,'MALE01',{x:x+20,y,z:-100}),made.at);
 await page.waitForFunction(h=>!!(window as any).__game.missionForProfiling().peds.entity(h),victim,{timeout:60000});
 const retasked=await page.evaluate(({h,t,car,op})=>{
  const m=(window as any).__game.missionForProfiling(),w=m.runtime.world,r=m.peds.entity(h);
  const order=(targetPed:number,targetVehicle:number,radius:number)=>w.givePedScriptedTask(h,{
   kind:'driveBy',targetPed,targetVehicle,x:0,y:0,z:0,radius,type:0,rightHandCarSeat:true,fireRate:100,
  },op);
  w.setPedAmmo(h,32,3);
  order(-1,-1,50);const pointTask=r.driveBy;
  order(-1,-1,100);const keptPoint=r.driveBy===pointTask&&r.driveBy.radius===50;
  order(-1,car,50);const keptPointAgainstVehicle=r.driveBy===pointTask;
  w.clearPedTasks(h);const cleared=!r.driveBy;
  order(-1,car,50);const carTask=r.driveBy;
  order(-1,car,100);const replacedCar=r.driveBy!==carTask&&r.driveBy.radius===100;
  order(t,-1,60);const pedTask=r.driveBy;
  order(t,car,100);const keptPed=r.driveBy===pedTask&&r.driveBy.target.handle===t&&r.driveBy.radius===60;
  return {keptPoint,keptPointAgainstVehicle,cleared,replacedCar,keptPed};
 },{h:rider,t:victim,car:made.target,op:DRIVE_BY});
 expect(retasked).toEqual({keptPoint:true,keptPointAgainstVehicle:true,cleared:true,replacedCar:true,keptPed:true});
 await page.evaluate(t=>(window as any).__game.missionForProfiling().runtime.world.deletePed(t),victim);
 await page.evaluate(({rider,car})=>{
  const m=(window as any).__game.missionForProfiling(),{x,y,z}=m.vehicles.positionOf(car);
  m.runtime.world.warpPedFromCarToCoord(rider,x+4,y,z);
 },{rider,car:made.car});
 await expect.poll(()=>page.evaluate(({rider,target})=>{
  const m=(window as any).__game.missionForProfiling();
  return !!m.peds.entity(rider)?.actor&&m.runtime.world.vehicleWasDamagedByPed(target,rider);
 },{rider,target:made.target}),{timeout:15000}).toBe(true);
 await page.waitForTimeout(1500);
 expect(faults).toEqual([]);
 expect(errors).toEqual([]);
});

test('a zero-offset drive-by traces through the live target spine, not its script origin',async({page})=>{
 test.setTimeout(120000);
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await endStoryMission(page);
 const made=await page.evaluate(()=>{
  const g=(window as any).__game,m=g.missionForProfiling(),p=g.sim.player.position,R=g.RAPIER,ground=p.y+20;
  g.sim.world.createCollider(R.ColliderDesc.cuboid(18,.5,5).setTranslation(p.x+8,ground-.5,p.z));
  const car=m.vehicles.create(492,{x:p.x+4,y:-p.z,z:ground},90);
  const target=m.peds.create(7,'MALE01',{x:p.x+16,y:-p.z,z:ground});
  return {car,target};
 });
 await page.waitForFunction(({car,target})=>{
  const m=(window as any).__game.missionForProfiling(),p=m.peds.entity(target);
  return m.vehicles.entity(car)?.car.body.isEnabled()&&p?.view.hasHitSpheres&&!p.collisionWait;
 },made,{timeout:30000});
 const rider=await page.evaluate(car=>(window as any).__game.missionForProfiling().peds.createInCar(8,'MALE01',car,0),made.car);
 await page.waitForFunction(h=>!!(window as any).__game.missionForProfiling().peds.entity(h),rider,{timeout:20000});
 await page.evaluate(({car,target,rider})=>{
  const g=(window as any).__game,m=g.missionForProfiling(),{world}=m.runtime,w=g.weapons();
  world.freezeVehiclePosition(car,true);world.freezePedPosition(target,true);
  const body=m.vehicles.entity(car).car.body,old=w.npcBulletLine;
  w.npcBulletLine=function(...args:any[]){
   if(args[3]?.handle===body.handle){
    const p=m.peds.entity(target),spine=p.view.bonePosition(3),task=m.peds.entity(rider).driveBy;
    g.__targetedRound={from:{...args[0]},direction:{...args[1]},spine,origin:task.aimPoint};
    w.npcBulletLine=old;
   }
   return old.apply(this,args);
  };
  world.givePedWeapon(rider,32,1);world.setPedAccuracy(rider,100);
  world.givePedScriptedTask(rider,{kind:'driveBy',targetPed:target,targetVehicle:-1,x:0,y:0,z:0,radius:40,type:8,rightHandCarSeat:true,fireRate:100},0x0713);
 },{...made,rider});
 const round=await (await page.waitForFunction(()=>(window as any).__game.__targetedRound,undefined,{timeout:15000})).jsonValue();
 const miss=({x,y,z}:{x:number;y:number;z:number})=>{
  const {from,direction}=round,dx=x-from.x,dy=y-from.y,dz=z-from.z;
  return Math.hypot(dy*direction.z-dz*direction.y,dz*direction.x-dx*direction.z,dx*direction.y-dy*direction.x);
 };
 expect(miss(round.spine)).toBeLessThan(.001);
 expect(miss(round.origin)).toBeGreaterThan(.1);
 expect(errors).toEqual([]);
});

test('a scripted drive-by uses the moving player’s speed to calculate incoming shot spread',async({page})=>{
 test.setTimeout(120000);
 await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await endStoryMission(page);
 const car=await page.evaluate(()=>{
  const g=(window as any).__game,m=g.missionForProfiling(),p=g.sim.player.position,R=g.RAPIER,ground=p.y+18;
  g.sim.world.createCollider(R.ColliderDesc.cuboid(36,.5,36).setTranslation(p.x,ground-.5,p.z));
  g.placePlayer(p.x,ground+.05,p.z);
  return m.vehicles.create(492,{x:p.x+11,y:-p.z,z:ground+.6},90);
 });
 await page.waitForFunction(c=>!!(window as any).__game.missionForProfiling().vehicles.entity(c)?.car.body.isEnabled(),car);
 const rider=await page.evaluate(c=>(window as any).__game.missionForProfiling().peds.createInCar(8,'MALE01',c,0),car);
 await page.waitForFunction(h=>!!(window as any).__game.missionForProfiling().peds.entity(h),rider);
 await page.keyboard.down('KeyW');
 try{
  await page.waitForFunction(()=>(window as any).__game.sim.player.speed>1.5);
  await page.evaluate(async({car,rider})=>{
   const gunPath='/src/simulation/npcGun.ts',dataPath='/src/weapons/weaponData.ts';
   const [{npcShotEnd},{nativeWeaponInfo}]=await Promise.all([import(gunPath),import(dataPath)]);
   const g=(window as any).__game,m=g.missionForProfiling(),w=m.runtime.world,weapons=g.weapons();
   const player=w.getPlayerChar(0),offset={x:.1,y:0,z:0},body=m.vehicles.entity(car).car.body;
   w.freezeVehiclePosition(car,true);
   const bulletLine=weapons.npcBulletLine,random=Math.random;
   Math.random=()=>.75;
   weapons.npcBulletLine=function(from:any,direction:any,range:number,ignored:any){
    if(ignored?.handle!==body.handle)return bulletLine.call(this,from,direction,range,ignored);
    Math.random=random;weapons.npcBulletLine=bulletLine;
    const {position}=m.driveByTarget({kind:'ped',handle:player,offset});
    const info=nativeWeaponInfo(weapons.native,32)!,speed=g.sim.player.speed/50;
    const expected=npcShotEnd(from,position,info,25,{targetIsPlayer:true,targetSpeed:speed},()=>.75);
    g.__driveBySpread={speed,error:Math.hypot(from.x+direction.x*range-expected.x,from.y+direction.y*range-expected.y,from.z+direction.z*range-expected.z)};
    return undefined;
   };
   w.givePedWeapon(rider,32,1);w.setPedAccuracy(rider,25);
   w.givePedScriptedTask(rider,{kind:'driveBy',targetPed:player,targetVehicle:-1,...offset,radius:40,type:8,rightHandCarSeat:true,fireRate:100},0x0713);
  },{car,rider});
  const spread=await (await page.waitForFunction(()=>(window as any).__game.__driveBySpread,undefined,{timeout:10000})).jsonValue();
  expect(spread.speed).toBeGreaterThan(.03);
  expect(spread.error).toBeLessThan(.0001);
 }finally{await page.keyboard.up('KeyW');}
});

test('a drive-by sequence waits for boarding and advances when the target leaves abort range',async({page})=>{
 test.setTimeout(120000);
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await endStoryMission(page);
 const made=await page.evaluate(()=>{
  const game=(window as any).__game,mission=game.missionForProfiling(),p=game.state().player.position;
  const car=mission.vehicles.create(400,{x:p.x+8,y:-p.z+8,z:p.y},0);
  const target=mission.vehicles.create(400,{x:p.x+8,y:-p.z+22,z:p.y},0);
  const rider=mission.peds.create(7,'MALE01',{x:p.x+16,y:-p.z+8,z:p.y});
  return {car,target,rider};
 });
 await page.waitForFunction(({car,target,rider})=>{
  const mission=(window as any).__game.missionForProfiling();
  return !!mission.peds.entity(rider)&&[car,target].every(h=>mission.vehicles.entity(h)?.car.body.isEnabled());
 },made,{timeout:45000});

 const initial=await page.evaluate(({car,target,rider})=>{
  const mission=(window as any).__game.missionForProfiling(),{world}=mission.runtime;
  world.freezeVehiclePosition(car,true);world.freezeVehiclePosition(target,true);
  world.givePedWeapon(rider,32,4);
  world.givePedSequence(rider,[
   {kind:'standStill',time:500},
   {kind:'enterCarAsPassenger',vehicle:car,time:1500,seat:0},
   {kind:'driveBy',targetPed:-1,targetVehicle:target,x:0,y:0,z:0,radius:25,type:8,rightHandCarSeat:true,fireRate:100},
   {kind:'standStill',time:-1},
  ],false,0x0618);
  return {progress:world.pedSequenceProgress(rider),seated:!!mission.peds.rideOf(rider),firing:!!mission.peds.entity(rider).driveBy};
 },made);
 expect(initial).toEqual({progress:0,seated:false,firing:false});

 await page.waitForFunction(({car,target,rider})=>{
  const mission=(window as any).__game.missionForProfiling(),{world}=mission.runtime;
  const task=mission.peds.entity(rider)?.driveBy,ride=mission.peds.rideOf(rider);
  return world.pedSequenceProgress(rider)===2&&ride?.vehicle===car&&ride.seat===0&&
   task?.target?.handle===target&&task.shots>0&&world.pedWeaponAmmo(rider,32)<4;
 },made,{timeout:20000});
 await page.evaluate(target=>{
  const mission=(window as any).__game.missionForProfiling(),body=mission.vehicles.entity(target).car.body,p=body.translation();
  const away={x:p.x,y:p.y,z:p.z-50};body.setTranslation(away,true);body.setNextKinematicTranslation(away);
 },made.target);
 const state=()=>page.evaluate(rider=>{
  const mission=(window as any).__game.missionForProfiling(),{world}=mission.runtime;
  return {progress:world.pedSequenceProgress(rider),driveBy:!!mission.peds.entity(rider)?.driveBy,ride:mission.peds.rideOf(rider)};
 },made.rider);
 await expect.poll(state).toEqual({progress:3,driveBy:false,ride:{vehicle:made.car,seat:0}});

 const cancelled=await page.evaluate(({rider,target})=>{
  const mission=(window as any).__game.missionForProfiling(),{world}=mission.runtime;
  world.givePedSequence(rider,[{kind:'driveBy',targetPed:-1,targetVehicle:target,x:0,y:0,z:0,radius:25,type:8,rightHandCarSeat:true,fireRate:100}],false,0x0618);
  const started=!!mission.peds.entity(rider)?.driveBy;
  world.clearPedTasks(rider);
  return {started,progress:world.pedSequenceProgress(rider),driveBy:!!mission.peds.entity(rider)?.driveBy};
 },made);
 expect(cancelled).toEqual({started:true,progress:-1,driveBy:false});
 expect(errors).toEqual([]);
});

for(const [model,expected] of [[481,1],[461,1],[471,3],[400,3]])test('incoming mission event uses the native vehicle class of a player riding '+model,async({page})=>{
 test.setTimeout(90000);
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await endStoryMission(page);
 await stageGroveStreet(page);
 const pair=await page.evaluate(model=>{
  const g=(window as any).__game,m=g.missionForProfiling(),p=g.sim.player.position;
  return {car:m.vehicles.create(492,{x:p.x-10,y:-p.z,z:-100},0),ride:m.vehicles.create(model,{x:p.x,y:-p.z,z:-100},0)};
 },model);
 await page.waitForFunction(({car,ride})=>{
  const {vehicles}=(window as any).__game.missionForProfiling();
  return [car,ride].every(h=>vehicles.entity(h)?.car.body.isEnabled()&&!vehicles.entity(h).waitingForCollision);
 },pair,{timeout:20000});
 const rider=await page.evaluate(({car,ride})=>{
  const m=(window as any).__game.missionForProfiling(),w=m.runtime.world;
  w.warpPedIntoCar(1,ride);
  return m.peds.createInCar(8,'MALE01',car,0);
 },pair);
 await page.waitForFunction(({rider,ride})=>{
  const m=(window as any).__game.missionForProfiling();
  return !!m.peds.entity(rider)&&m.runtime.world.pedVehicle(1)===ride;
 },{rider,ride:pair.ride},{timeout:15000});
 await page.evaluate(async({car,rider})=>{
  const path='/src/weapons/weaponData.ts',{nativeWeaponInfo}=await import(path);
  const g=(window as any).__game,m=g.missionForProfiling(),w=m.runtime.world,data=g.weapons();
  const body=m.vehicles.entity(car).car.body,original=data.npcBulletLine;
  const base=nativeWeaponInfo(data.native,32).weaponRange;
  data.npcBulletLine=function(...args:any[]){
   if(args[3]?.handle!==body.handle)return original.apply(this,args);
   data.npcBulletLine=original;
   g.__classMultiplier=args[2]/base;
   return undefined;
  };
  w.givePedWeapon(rider,32,1);w.setPedAccuracy(rider,100);
  w.givePedScriptedTask(rider,{kind:'driveBy',targetPed:1,targetVehicle:-1,x:0,y:0,z:0,radius:40,type:8,rightHandCarSeat:true,fireRate:100},0x0713);
 },{car:pair.car,rider});
 const actual=await (await page.waitForFunction(()=>(window as any).__game.__classMultiplier,undefined,{timeout:12000})).jsonValue();
 expect(actual).toBeCloseTo(expected,4);
 const bike=await page.evaluate(()=>!!(window as any).__game.pedestrians().playerRide()?.bike);
 expect(bike).toBe(expected===1);
});
