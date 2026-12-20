import {expect,test} from '@playwright/test';
import {STAT_CITY_UNLOCKED,STAT_PROGRESS_MADE,STAT_RESPECT_MISSION} from '../../src/engine/ScmGameState';
import {endStoryMission} from './freeRoam';

test('CASINO5 reveals the hostage, runs its closing scene and registers the mission pass',async({page})=>{
 test.setTimeout(210000);
 const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await endStoryMission(page);
 await page.waitForFunction(()=>{
  const game=(window as any).__game;
  return game?.state().player.grounded&&!game.state().terrainHold;
 },undefined,{timeout:45000});
 const initial=await page.evaluate(({city,progress,respect})=>{
  const {runtime}=(window as any).__game.missionForProfiling();
  runtime.game.stats.set(city,3);
  const initial={progress:runtime.game.stats.get(progress),respect:runtime.game.stats.get(respect)};
  runtime.loadAndLaunchMission(89);
  return initial;
 },{city:STAT_CITY_UNLOCKED,progress:STAT_PROGRESS_MADE,respect:STAT_RESPECT_MISSION});

 const opening=()=>page.evaluate(()=>{
  const game=(window as any).__game,mission=game.missionForProfiling(),{runtime}=mission;
  if(runtime.game.cutscene.running)game.skipCutscene();
  const thread=runtime.active.find(({thread}:any)=>thread.name==='CASINO5')?.thread;
  return {ready:!!thread&&thread.ip-thread.base>=979&&mission.playerControl,animation:runtime.game.animBlocks.hasLoaded('GANGS'),
   references:runtime.game.animBlocks.references('GANGS'),gaveUp:mission.snapshot().gaveUp,skipped:mission.snapshot().skipped};
 });
 await expect.poll(opening,{timeout:40000}).toEqual({ready:true,animation:true,references:1,gaveUp:[],skipped:[]});

 // Stage the drive to the native meeting marker. The mission runs its own arrival, dialogue and boarding.
 const vehicle=await page.evaluate(async()=>{
  const mission=(window as any).__game.missionForProfiling(),{world}=mission.runtime;
  const car=world.createCar(400,1604.158,1838.765,9.95);
  if(!await mission.vehicles.whenSettled(car))throw Error('The arrival car could not spawn');
  world.warpPedIntoCar(1,car);
  return car;
 });
 const convoy=()=>page.evaluate(()=>{
  const game=(window as any).__game,mission=game.missionForProfiling(),{runtime}=mission,{world}=runtime;
  const thread=runtime.active.find(({thread}:any)=>thread.name==='CASINO5')?.thread;
  const local=(i:number)=>thread?.locals.getInt32(i*4,true);
  const crews=[0,1,2].map(i=>{
   const vehicle=local(57+i),driver=local(66+i),passenger=local(69+i);
   const car=vehicle!==undefined&&mission.vehicles.entity(vehicle);
   if(!car||!mission.peds.entity(driver)||!mission.peds.entity(passenger))return null;
   return {model:car.modelId,driver:world.vehicleDriver(vehicle)===driver,passenger:mission.peds.occupantOf(vehicle,0)===passenger,
    mission:game.scriptCars().mission(car)};
  });
  return {control:mission.playerControl,vehicle:world.pedVehicle(1),crews,gaveUp:mission.snapshot().gaveUp,skipped:mission.snapshot().skipped};
 });
 const crew={model:416,driver:true,passenger:true,mission:'cruise'};
 await expect.poll(convoy,{timeout:45000}).toEqual({control:true,vehicle,crews:[crew,crew,crew],gaveUp:[],skipped:[]});

 // Record a player hit through the vehicle damage system once the mission starts watching the convoy.
 await page.waitForFunction(()=>{
  const {runtime}=(window as any).__game.missionForProfiling();
  const thread=runtime.active.find(({thread}:any)=>thread.name==='CASINO5')?.thread;
  return !!thread&&thread.ip-thread.base>=3077&&thread.locals.getInt32(74*4,true)===-1;
 });
 await page.evaluate(()=>{
  const mission=(window as any).__game.missionForProfiling();
  const {thread}=mission.runtime.active.find(({thread}:any)=>thread.name==='CASINO5');
  const decoy=mission.vehicles.entity(thread.locals.getInt32(57*4,true));
  decoy.damage(20,undefined,false,undefined,{kind:'bullet',byPlayer:true,weapon:22});
 });
 const hostage=()=>page.evaluate(()=>{
  const mission=(window as any).__game.missionForProfiling(),{runtime,peds}=mission;
  const thread=runtime.active.find(({thread}:any)=>thread.name==='CASINO5')?.thread;
  if(!thread)return null;
  const local=(i:number)=>thread.locals.getInt32(i*4,true);
  const selected=local(74),hostage=local(72);
  if(selected<1||selected>2||!peds.entity(hostage))return null;
  const ambulance=local(57+selected);
  return {model:peds.modelOf(hostage),seated:peds.occupantOf(ambulance,1)===hostage,
   vehicle:runtime.world.pedVehicle(hostage)===ambulance,gaveUp:mission.snapshot().gaveUp,skipped:mission.snapshot().skipped};
 });
 await expect.poll(hostage,{timeout:25000}).toEqual({model:290,seated:true,vehicle:true,gaveUp:[],skipped:[]});

 const rescuedAmbulance=await page.evaluate(()=>{
  const {runtime}=(window as any).__game.missionForProfiling();
  const {thread}=runtime.active.find(({thread}:any)=>thread.name==='CASINO5');
  return thread.locals.getInt32((57+thread.locals.getInt32(74*4,true))*4,true);
 });
 const damage=async(amount:number)=>page.evaluate(({vehicle,amount})=>{
  const mission=(window as any).__game.missionForProfiling();
  mission.vehicles.entity(vehicle).damage(amount,undefined,false,undefined,{kind:'bullet',byPlayer:true,weapon:22});
 },{vehicle:rescuedAmbulance,amount});
 const chase=()=>page.evaluate(()=>{
  const {runtime}=(window as any).__game.missionForProfiling();
  const thread=runtime.active.find(({thread}:any)=>thread.name==='CASINO5')?.thread;
  return {started:thread?.locals.getInt32(80*4,true)===1,damage:thread?.locals.getInt32(92*4,true)??0};
 });
 await damage(20);
 await expect.poll(chase,{timeout:20000}).toMatchObject({started:true});
 // Each of the four scripted vehicle hits contributes 50 to the mission's recovery threshold.
 for(let threshold=50;threshold<=200;threshold+=50){
  await damage(1000);
  await expect.poll(async()=>(await chase()).damage).toBeGreaterThanOrEqual(threshold);
 }
 await page.waitForFunction(()=>{
  const {runtime}=(window as any).__game.missionForProfiling();
  const thread=runtime.active.find(({thread}:any)=>thread.name==='CASINO5')?.thread;
  return !!thread&&thread.ip-thread.base>=8780;
 });
 // Stage boarding and the delivery drive at the native drop-off. The closing scene runs at its own pace.
 await page.evaluate(vehicle=>{
  const {world}=(window as any).__game.missionForProfiling().runtime;
  world.warpPedIntoCar(1,vehicle);
  world.setVehicleCoordinates(vehicle,981.424,2132.469,9.82);
 },rescuedAmbulance);
 await expect.poll(()=>page.evaluate(({progress,respect})=>{
  const mission=(window as any).__game.missionForProfiling(),{runtime}=mission;
  return {passed:runtime.game.missionPassedKey,active:runtime.active.some(({thread}:any)=>thread.name==='CASINO5'),
   control:mission.playerControl,progress:runtime.game.stats.get(progress),respect:runtime.game.stats.get(respect),
   gaveUp:mission.snapshot().gaveUp,skipped:mission.snapshot().skipped};
 },{progress:STAT_PROGRESS_MADE,respect:STAT_RESPECT_MISSION}),{timeout:75000}).toEqual({
  passed:'CASINO5',active:false,control:true,progress:initial.progress+1,respect:initial.respect+5,gaveUp:[],skipped:[],
 });
 expect(errors).toEqual([]);
});
