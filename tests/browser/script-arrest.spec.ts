import {expect,test,type Page} from '@playwright/test';
import {endStoryMission} from './freeRoam';

async function startWorld(page:Page){
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click();
 await endStoryMission(page);
 await page.waitForFunction(()=>{
  const s=(window as any).__game?.state();return s?.player.grounded&&s.pedestrians?.ready;
 });
}

async function runArrestInstruction(page:Page,site:'MUSIC3'|'TRUTH2',actor:number,target:number){
 return page.evaluate(async({site,actor,target})=>{
  const game=(window as any).__game,{runtime}=game.missionForProfiling();
  const path='/src/assets/scm.ts',{decodeScmInstruction}=await import(/* @vite-ignore */ path);
  const original=new Uint8Array(await (await fetch('/play/world/files/scripts/main.scm')).arrayBuffer());
  const offset=site==='MUSIC3'?1016025:1346098,inst=decodeScmInstruction(original,offset);
  if(inst.name!=='TASK_CHAR_ARREST_CHAR')throw new Error('Expected the original arrest instruction');
  const code=new Uint8Array(inst.end-inst.offset+2);
  code.set(original.subarray(inst.offset,inst.end));code.set([0x4e,0],inst.end-inst.offset);
  const {thread}=runtime.start(0,[],{space:code,mission:true}),global=site==='MUSIC3'?12:584;
  thread.usesMissionCleanup=false;
  thread.thisMustBeTheOnlyMissionRunning=false;
  const previous=runtime.globals.getInt32(global,true);
  // MUSIC3's array operand reads local 55 when its index (local 141) is zero.
  thread.locals.setInt32((site==='MUSIC3'?55:37)*4,actor,true);
  runtime.globals.setInt32(global,target,true);
  try{thread.run(game.gameTimeMs(),100,1);}
  finally{runtime.globals.setInt32(global,previous,true);}
  return runtime.world.scriptTaskStatus(actor,0x6e4);
 },{site,actor,target});
}

test('the MUSIC3 arrest instruction can arrest a fallen player independently of wanted level',async({page})=>{
 test.setTimeout(90000);
 await startWorld(page);
 const actor=await page.evaluate(()=>{
  const game=(window as any).__game,p=game.state().player.position;
  return game.missionForProfiling().peds.create(6,'LAPD1',{x:p.x+2,y:-p.z,z:p.y});
 });
 await page.waitForFunction(actor=>!!(window as any).__game.missionForProfiling().peds.entity(actor),actor);
 await page.evaluate(()=>{const g=(window as any).__game;g.setWantedLevel(0);g.sim.knockdown=5;});
 expect(await runArrestInstruction(page,'MUSIC3',actor,1)).toBe(0);
 await expect.poll(()=>page.evaluate(()=>(window as any).__game.state().wanted.arrested)).toBe(true);
 await expect(page.locator('.white-middle-message')).toHaveText('busted');
 expect(await page.evaluate(()=>(window as any).__game.state().wanted.level)).toBe(0);
});

test('the TRUTH2 arrest instruction opens a driver door and arrests the NPC at the wheel',async({page})=>{
 test.setTimeout(90000);
 await startWorld(page);
 const car=await page.evaluate(()=>{
  const game=(window as any).__game,m=game.missionForProfiling(),at={x:2491,y:-1668,z:12.6};
  // TRUTH2 clears the scene and holds the driver's car with TASK_CAR_TEMP_ACTION 6.
  m.runtime.world.clearExcitingStuffFromArea(at,30,true,true);
  game.placePlayer(2491,game.groundAt(2491,1678,20),1678);
  return m.vehicles.create(492,{...at,z:-100},0);
 });
 await page.waitForFunction(car=>{
  const game=(window as any).__game,vehicle=game.missionForProfiling().vehicles.entity(car);
  return vehicle?.wheelTouchedGround&&!!game.carEntry().doorPoint(vehicle,'left');
 },car,{timeout:30000});
 const {actor,driver}=await page.evaluate(car=>{
  const g=(window as any).__game,m=g.missionForProfiling(),vehicle=m.vehicles.entity(car),entry=g.carEntry();
  const door=vehicle.worldPoint(entry.doorPoint(vehicle,'left')),centre=vehicle.car.body.translation();
  const dx=door.x-centre.x,dz=door.z-centre.z,scale=1.6/Math.hypot(dx,dz);
  const x=door.x+dx*scale,z=door.z+dz*scale,y=g.groundAt(x,z,door.y+5);
  if(y===null)throw new Error('Expected ground by the car door');
  return {actor:m.peds.create(24,283,{x,y:-z,z:y}),driver:m.peds.createInCar(7,'MALE01',car,'driver')};
 },car);
 await page.waitForFunction(({actor,driver})=>{
  const m=(window as any).__game.missionForProfiling();return !!m.peds.entity(actor)&&!!m.peds.entity(driver);
 },{actor,driver},{timeout:30000});
 await page.evaluate(({actor,car,driver})=>{
  const g=(window as any).__game,m=g.missionForProfiling(),{world}=m.runtime;
  const crowd=g.pedestrians(),hear=crowd.hearSoundQuiet.bind(crowd),cop=m.peds.entity(actor);
  g.__arrestDoorSounds=[];
  crowd.hearSoundQuiet=(event:{source:unknown;level:number;position:{x:number;y:number;z:number}})=>{
   if(event.source===cop)g.__arrestDoorSounds.push(event.level);
   hear(event);
  };
  world.givePedWeapon(actor,3,1);
  world.givePedScriptedTask(driver,{kind:'carTempAction',vehicle:car,actionId:6,time:2000000},0x0493);
 },{actor,car,driver});
 expect(await runArrestInstruction(page,'TRUTH2',actor,driver)).toBe(0);
 const state=()=>page.evaluate(({actor,car,driver})=>{
  const g=(window as any).__game,m=g.missionForProfiling(),vehicle=m.vehicles.entity(car);
  const ped=m.peds.entity(actor);
  return {door:Math.abs(vehicle.doors[2].ratio),driving:m.runtime.world.pedVehicle(driver)===car,
   npcArrested:m.runtime.world.hasCharBeenArrested(driver),playerArrested:g.state().wanted.arrested,
   actorClip:ped?.view.reactionName??null,arrestBrake:vehicle.arrestedDriver,task:m.runtime.world.scriptTaskStatus(actor,0x6e4),
   actorAt:ped?.actor.player.position,actorHealth:ped?.health,doorPhase:ped?.order?.door?.phase,speed:vehicle.speed2D()};
 },{actor,car,driver});
 try{
  await expect.poll(state,{timeout:15000}).toMatchObject({door:1,driving:true,npcArrested:true,playerArrested:false,actorClip:'arrestgun',arrestBrake:true,task:1});
 }finally{await test.info().attach('scripted arrest state',{body:JSON.stringify(await state()),contentType:'application/json'});}
 expect(await page.evaluate(()=>(window as any).__game.__arrestDoorSounds)).toEqual([60]);
 await test.info().attach('scripted driver arrest',{body:await page.screenshot(),contentType:'image/png'});
 await page.evaluate(actor=>(window as any).__game.missionForProfiling().runtime.world.clearPedTasks(actor),actor);
 await expect.poll(state).toMatchObject({npcArrested:false,playerArrested:false,arrestBrake:false,task:7});
 // An open door allows the next arrest to proceed directly, and deleting its actor releases the driver too.
 expect(await runArrestInstruction(page,'TRUTH2',actor,driver)).toBe(0);
 await expect.poll(state).toMatchObject({npcArrested:true,arrestBrake:true});
 expect(await page.evaluate(()=>(window as any).__game.__arrestDoorSounds)).toEqual([60]);
 await page.evaluate(actor=>(window as any).__game.missionForProfiling().runtime.world.deletePed(actor),actor);
 await expect.poll(state).toMatchObject({npcArrested:false,arrestBrake:false,task:7});
});
