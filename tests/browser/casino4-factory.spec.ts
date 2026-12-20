import {expect,test} from '@playwright/test';
import {STAT_CITY_UNLOCKED,STAT_PROGRESS_MADE,STAT_RESPECT_MISSION} from '../../src/engine/ScmGameState';
import {endStoryMission} from './freeRoam';

test('CASINO4 boards both passengers, starts the chase and registers the mission pass',async({page},info)=>{
 test.setTimeout(210000);
 const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await endStoryMission(page);
 await page.waitForFunction(()=>{
  const game=(window as any).__game;
  return game?.state().player.grounded&&!game.state().terrainHold;
 },undefined,{timeout:45000});

 const initial=await page.evaluate(stats=>{
  const {runtime}=(window as any).__game.missionForProfiling();
  runtime.game.stats.set(stats.city,3);
  const result={respect:runtime.game.stats.get(stats.respect),progress:runtime.game.stats.get(stats.progress)};
  runtime.loadAndLaunchMission(88);
  return result;
 },{city:STAT_CITY_UNLOCKED,respect:STAT_RESPECT_MISSION,progress:STAT_PROGRESS_MADE});
 await page.waitForFunction(()=>{
  const game=(window as any).__game,mission=game.missionForProfiling(),{runtime}=mission;
  if(runtime.game.cutscene.running)game.skipCutscene();
  const thread=runtime.active.find(({thread}:any)=>thread.name==='CASINO4')?.thread;
  return mission.playerControl&&thread?.locals.getInt32(48*4,true)===1;
 },undefined,{timeout:50000,polling:150});
 // Stage only the drive to the shipped factory marker. The mission runs its own arrival and streaming waits.
 await page.evaluate(()=>{
  const {world}=(window as any).__game.missionForProfiling().runtime;
  world.setPedCoordinates(1,-735,2398.68994140625,126);
 });
 const factory=()=>page.evaluate(()=>{
  const game=(window as any).__game,mission=game.missionForProfiling(),{runtime}=mission;
  if(runtime.game.cutscene.running)game.skipCutscene();
  const thread=runtime.active.find(({thread}:any)=>thread.name==='CASINO4')?.thread;
  return {
   stage:thread?.locals.getInt32(47*4,true),arrived:thread?.locals.getInt32(49*4,true),
   command:thread?.currentInstruction?.name,offset:thread?thread.ip-thread.base:undefined,
   requested:mission.requestedModels.has('346'),modelReady:runtime.world.hasModelLoaded(346),
   colt45:runtime.game.animBlocks.hasLoaded('COLT45'),explicitColt45:runtime.game.animBlocks.references('COLT45'),
   playerControl:mission.playerControl,grounded:game.state().player.grounded,wanted:runtime.game.wanted.level,
   position:runtime.world.pedPosition(1),gaveUp:mission.snapshot().gaveUp,skipped:mission.snapshot().skipped,
  };
 });
 await expect.poll(factory,{timeout:40000,intervals:[200,400]}).toMatchObject({
  stage:1,arrived:1,requested:true,modelReady:true,colt45:true,explicitColt45:0,playerControl:true,grounded:true,wanted:0,gaveUp:[],skipped:[],
 });
 await expect(page.locator('.screen-fade')).toHaveCSS('opacity','0',{timeout:5000});
 const {position}=await factory();
 expect(position.x).toBeCloseTo(-738.0603,1);
 expect(position.y).toBeCloseTo(2388.3464,1);
 await page.screenshot({path:info.outputPath('casino4-factory-control.png')});

 // Bring a four-door car within the pickup radius, facing across both peds' original approach.
 const pickup=await page.evaluate(async()=>{
  const game=(window as any).__game,mission=game.missionForProfiling(),{runtime}=mission,{world}=runtime;
  const thread=runtime.active.find(({thread}:any)=>thread.name==='CASINO4').thread;
  const player=world.pedPosition(1),x=player.x+3,y=player.y+2;
  const ground=game.groundAt(x,-y,140);
  const car=world.createCar(400,x,y,(ground??player.z)+.8);
  await mission.vehicles.whenSettled(car);
  world.warpPedIntoCar(1,car);
  return {car,peds:[71,72].map(i=>thread.locals.getInt32(i*4,true))};
 });
 const boarded=()=>page.evaluate(({car,peds})=>{
  const mission=(window as any).__game.missionForProfiling(),{runtime}=mission;
  const thread=runtime.active.find(({thread}:any)=>thread.name==='CASINO4')?.thread;
  const riders=peds.map(ped=>mission.peds.rideOf(ped)??null);
  return {player:runtime.world.pedVehicle(1),aboard:riders.every(ride=>ride?.vehicle===car&&typeof ride.seat==='number'),
   seats:riders.map(ride=>ride?.seat??null).sort(),ready:[119,120].map(i=>thread?.locals.getInt32(i*4,true)),
   dropoff:thread?.locals.getInt32(52*4,true),
   gaveUp:mission.snapshot().gaveUp,skipped:mission.snapshot().skipped};
 },pickup);
 await expect.poll(boarded,{timeout:16000,intervals:[200,400]}).toMatchObject({
  player:pickup.car,aboard:true,seats:[1,2],ready:[1,1],dropoff:1,gaveUp:[],skipped:[],
 });
 await page.screenshot({path:info.outputPath('casino4-passengers-aboard.png')});

 // Stage the drive to the next shipped checkpoint with the group still in the car. The mission moves the actors,
 // plays the whole scene and starts each pursuing crew's sequence.
 await page.evaluate(car=>{
  const game=(window as any).__game,mission=game.missionForProfiling();
  const {setScriptPedDriveBy}=mission.world;
  const observed:{ped:number;target:number;vehicle:number;seat:number}[]=[];
  game.casino4DriveBys=observed;
  mission.world.setScriptPedDriveBy=(ped:any,task:any)=>{
   const active=setScriptPedDriveBy(ped,task);
   const handle=mission.peds.handleOf(ped),ride=mission.peds.rideOf(handle);
   if(active?.running()&&ride)observed.push({ped:handle,target:task.targetPed,vehicle:ride.vehicle,seat:ride.seat});
   return active;
  };
  const {world}=mission.runtime,givePedSequence=world.givePedSequence;
  const assigned:{ped:number;car:number;target:number}[]=[];
  game.casino4PursuitOrders=assigned;
  world.givePedSequence=(ped:number,tasks:any[],repeat:boolean,opcode:number,from:unknown)=>{
   givePedSequence(ped,tasks,repeat,opcode,from);
   const boarding=tasks.at(-2),attack=tasks.at(-1);
   if(boarding?.kind==='enterCarAsPassenger'&&attack?.kind==='driveBy')assigned.push({ped,car:boarding.vehicle,target:attack.targetPed});
  };
  world.setVehicleCoordinates(car,-24,2331,24);
 },pickup.car);
 await page.waitForFunction(()=>{
  const mission=(window as any).__game.missionForProfiling();
  const thread=mission.runtime.active.find(({thread}:any)=>thread.name==='CASINO4')?.thread;
  return mission.snapshot().gaveUp.length||mission.playerControl&&(thread?.locals.getInt32(51*4,true)??0)>=1;
 },undefined,{timeout:80000,polling:250});
 const chase=()=>page.evaluate(()=>{
  const game=(window as any).__game,mission=game.missionForProfiling(),{runtime}=mission;
  const thread=runtime.active.find(({thread}:any)=>thread.name==='CASINO4')?.thread;
  const local=(i:number)=>thread?.locals.getInt32(i*4,true);
  const crews=[[79,73],[78,74]].map(([vehicle,gunner])=>{
   const car=local(vehicle),ped=local(gunner);
   return {assigned:game.casino4PursuitOrders.some((found:any)=>found.ped===ped&&found.car===car&&found.target===1),
    started:game.casino4DriveBys.some((found:any)=>found.ped===ped&&found.vehicle===car&&found.seat===0&&found.target===1)};
  });
  return {inPursuit:(local(51)??0)>=1,control:mission.playerControl,bothAssigned:crews.every(crew=>crew.assigned),
   fromPassengerSeat:crews.some(crew=>crew.started),gaveUp:mission.snapshot().gaveUp,skipped:mission.snapshot().skipped};
 });
 await expect.poll(chase).toMatchObject({inPursuit:true,control:true,bothAssigned:true,gaveUp:[],skipped:[]});

 // Pull up beside Paul and Maccer as the scene hands back control and hold the brake while they get in.
 await page.evaluate(({car,peds})=>{
  const game=(window as any).__game,{world}=game.missionForProfiling().runtime;
  const [a,b]=peds.map(ped=>world.pedPosition(ped));
  const x=(a.x+b.x)/2+3.5,y=(a.y+b.y)/2-2.5,z=game.groundAt(x,-y,30)??23.13;
  world.setVehicleCoordinates(car,x,y,z);
  world.setVehicleHeading(car,0);
  world.warpPedIntoCar(1,car);
 },pickup);
 await page.keyboard.down('Space');
 try{
  await expect.poll(chase,{timeout:25000,intervals:[200,400]}).toMatchObject({fromPassengerSeat:true,gaveUp:[],skipped:[]});
  await expect.poll(async()=>(await boarded()).aboard,{timeout:30000,intervals:[200,400]}).toBe(true);
 }finally{await page.keyboard.up('Space');}
 await page.screenshot({path:info.outputPath('casino4-snake-farm-chase.png')});

 await page.evaluate(car=>{
  (window as any).__game.missionForProfiling().runtime.world.setVehicleCoordinates(car,2175.210,1679.370,9.850);
 },pickup.car);
 await expect.poll(()=>page.evaluate(stats=>{
  const game=(window as any).__game,mission=game.missionForProfiling(),{runtime}=mission;
  const thread=runtime.active.find(({thread}:any)=>thread.name==='CASINO4')?.thread;
  // If the pursuers survived the chase, the arrival starts a firefight. Wait for their attack orders and
  // stage their defeat through the damage command so the script can register the kills and run its closing movie.
  if(thread&&mission.playerControl){
   const allies=[71,72].map(slot=>mission.peds.entity(thread.locals.getInt32(slot*4,true)));
   for(const slot of [113,114,115,116]){
    const handle=thread.locals.getInt32(slot*4,true),ped=mission.peds.entity(handle);
    if(ped?.health>0&&ped.order?.kind==='killPed'&&ped.order.foe&&allies.includes(ped.order.foe))runtime.world.damagePed(handle,1000,true);
   }
  }
  // Use the normal skip for the closing movie, as for the opening one.
  if(runtime.game.cutscene.running)game.skipCutscene();
  return {passed:runtime.game.missionPassedKey,active:!!thread,
   respect:runtime.game.stats.get(stats.respect),progress:runtime.game.stats.get(stats.progress),control:mission.playerControl,
   gaveUp:mission.snapshot().gaveUp,skipped:mission.snapshot().skipped};
 },{respect:STAT_RESPECT_MISSION,progress:STAT_PROGRESS_MADE}),{timeout:75000,intervals:[300,500]}).toEqual({
  passed:'CASINO4',active:false,respect:initial.respect+5,progress:initial.progress+1,control:true,gaveUp:[],skipped:[],
 });
 expect(errors).toEqual([]);
 await page.screenshot({path:info.outputPath('casino4-mission-passed.png')});
});
