import {expect,test,type Page} from '@playwright/test';
import {endStoryMission} from './freeRoam';

async function openCourierScenario(page:Page){
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click();
 await endStoryMission(page);
 await page.waitForFunction(()=>{
  const runtime=(window as any).__game.missionForProfiling().runtime;
  return runtime.game.streamedScripts.registered.some((script:any)=>script.filename.toLowerCase()==='bcesar3');
 });
 await page.evaluate(()=>{
  const runtime=(window as any).__game.missionForProfiling().runtime;
  runtime.globals.setInt32(2195*4,1,true); // The story has unlocked the courier and San Fierro.
  runtime.game.stats.set(181,1);
 });
}

async function launchCourier(page:Page,acceptByPhone=false){
 const id=await page.evaluate(()=>{
  const runtime=(window as any).__game.missionForProfiling().runtime;
  const index=runtime.game.streamedScripts.registered.findIndex((script:any)=>script.filename.toLowerCase()==='bcesar3');
  runtime.world.requestStreamedScript(index);
  return runtime.startNewStreamedScript(index)?.id;
 });
 expect(id).toBeDefined();
 if(acceptByPhone){
  await page.waitForFunction(()=>(window as any).__game.missionForProfiling().runtime.globals.getInt32(8392*4,true)===2);
  await page.keyboard.down('KeyY');
  try{
   await page.waitForFunction(()=>(window as any).__game.missionForProfiling().runtime.globals.getInt32(8393*4,true)===1);
  }finally{await page.keyboard.up('KeyY');}
  return id;
 }
 await page.waitForFunction(id=>{
  const runtime=(window as any).__game.missionForProfiling().runtime;
  const thread=runtime.active.find((slot:any)=>slot.id===id&&slot.thread.isExternal)?.thread;
  if(thread?.locals.getInt32(1*4,true)!==2)return false;
  // Stage acceptance at the end of the phone conversation. Its own script puts the phone away.
  runtime.globals.setInt32(8392*4,3,true);
  runtime.globals.setInt32(8393*4,1,true);
  runtime.globals.setInt32(1031*4,0,true);
  thread.locals.setInt32(12*4,4,true);
  thread.locals.setInt32(32*4,1001,true);
  return true;
 },id);
 return id;
}

for(const follow of [true,false])test(`the streamed courier races through checkpoints ${follow?'with CJ nearby':'while CJ stays in Los Santos'}`,async({page})=>{
 test.setTimeout(90_000);
 const errors:string[]=[];
 page.on('pageerror',error=>errors.push(error.message));
 await openCourierScenario(page);
 const id=await launchCourier(page);

 let firstCheckpoint:number|undefined,observerHealth:number|undefined,followed=!follow,sawRacing=false;
 await expect.poll(async()=>{
  const state=await page.evaluate(({id,followed})=>{
   const game=(window as any).__game,mission=game.missionForProfiling(),runtime=mission.runtime;
   const thread=runtime.active.find((slot:any)=>slot.id===id&&slot.thread.isExternal)?.thread;
   const local=(index:number)=>thread?.locals.getInt32(index*4,true);
   const handle=local(17),bike=mission.vehicles.entity(handle),position=bike&&mission.vehicles.positionOf(handle);
   const placed=!followed&&bike?.modelId===468&&!!position;
   // Resolve the observer's ground after its terrain loads. The courier rides an elevated road.
   if(placed)runtime.world.setPedCoordinates(1,position.x+64,position.y,-100);
   const driver=bike&&game.scriptCars().missions.get(bike),velocity=bike?.car.body.linvel();
   const checkpoint:number=local(26)??-1;
   return {name:thread?.name,failures:mission.snapshot().gaveUp,placed,model:bike?.modelId,
    checkpoint,racing:driver?.kind==='gotoCoordsRacing'&&driver.route.length>0,
    physical:bike?.car.body.isEnabled(),playerX:runtime.world.pedPosition(1).x,playerHealth:game.sim.player.health,
    speed:velocity?Math.hypot(velocity.x,velocity.z):0};
  },{id,followed});
  expect(state.failures).toEqual([]);
  if(state.placed)observerHealth=state.playerHealth;
  if(observerHealth!==undefined)expect(state.playerHealth).toBe(observerHealth);
  followed||=state.placed;
  if(state.name!=='COKEC'||state.model!==468||state.checkpoint<=0)return false;
  firstCheckpoint??=state.checkpoint;
  if(!follow)expect(state.playerX).toBeGreaterThan(2000);
  sawRacing||=state.racing&&state.speed>5&&state.physical===follow;
  return sawRacing&&state.checkpoint>=firstCheckpoint+2;
 },{timeout:55_000,intervals:[100,250,500]}).toBe(true);
 expect(errors).toEqual([]);
});

test('the courier pays on collection, registers the odd job once, and cleans up expired packages',async({page})=>{
 test.setTimeout(150_000);
 const errors:string[]=[];
 page.on('pageerror',error=>errors.push(error.message));
 await openCourierScenario(page);
 await page.evaluate(()=>{
  const game=(window as any).__game;
  game.traffic().noSpawn=()=>true;game.police().canSpawn=()=>false;
 });

 for(const outcome of ['first','repeat','expired'] as const){
  const firstPass=outcome==='first',expired=outcome==='expired';
  if(!firstPass){
   await page.evaluate(()=>{
    (window as any).__game.missionForProfiling().runtime.world.setPedCoordinates(1,2495,-1687,14);
   });
   await page.waitForFunction(()=>{
    const player=(window as any).__game.sim.player;
    return player.position.x>2000&&player.grounded;
   });
  }
  const id=await launchCourier(page,firstPass);
  await page.waitForFunction(id=>{
   const mission=(window as any).__game.missionForProfiling();
   const thread=mission.runtime.active.find((slot:any)=>slot.id===id&&slot.thread.isExternal)?.thread;
   return thread?.locals.getInt32(26*4,true)>=2&&!!mission.vehicles.entity(thread.locals.getInt32(17*4,true));
  },id);
  const start=await page.evaluate(id=>{
   const mission=(window as any).__game.missionForProfiling(),runtime=mission.runtime;
   const {thread}=runtime.active.find((slot:any)=>slot.id===id&&slot.thread.isExternal);
   const bike=thread.locals.getInt32(17*4,true),rider=thread.locals.getInt32(18*4,true),object=thread.locals.getInt32(22*4,true);
   const position=mission.vehicles.positionOf(bike),stats=runtime.game.stats;
   runtime.world.setPedCoordinates(1,position.x+27,position.y,position.z+8);
   return {bike,rider,object,money:runtime.game.money,passes:stats.get(147),careerKills:stats.get(177),pendingKills:stats.get(176)};
  },id);
  await page.waitForFunction(({id,bike})=>{
   const game=(window as any).__game,mission=game.missionForProfiling(),runtime=mission.runtime;
   const thread=runtime.active.find((slot:any)=>slot.id===id&&slot.thread.isExternal)?.thread;
   if(thread?.locals.getInt32(24*4,true)!==1||!mission.vehicles.entity(bike)?.body.isEnabled())return false;
   const {x,y,z}=mission.vehicles.positionOf(bike),ground=game.groundAt(x,-y,z);
   return ground!=null&&Math.abs(z-ground)<2;
  },{id,bike:start.bike},{timeout:25_000});

  const wound=(damage:number)=>page.evaluate(({rider,damage})=>{
   const game=(window as any).__game,mission=game.missionForProfiling(),weapons=game.weapons();
   const entity=mission.peds.entity(rider),target=weapons.seatedPeds().find((seat:any)=>seat.rider===entity);
   if(!target)throw Error('Missing the courier’s seated rider.');
   return weapons.damageSeated(target,damage,22,false,3,'ped');
  },{rider:start.rider,damage});
  expect(await wound(30)).toBe('hit');
  await page.waitForFunction(({id,object})=>{
   const mission=(window as any).__game.missionForProfiling();
   const thread=mission.runtime.active.find((slot:any)=>slot.id===id&&slot.thread.isExternal)?.thread;
   const effect=mission.scriptFx.get(thread?.locals.getInt32(20*4,true));
   return effect?.system.name.toLowerCase()==='coke_trail'&&effect.attached?.handle===object;
  },{id,object:start.object});
  expect(await wound(1000)).toBe('killed');

  await expect.poll(()=>page.evaluate(id=>{
   const game=(window as any).__game,mission=game.missionForProfiling(),runtime=mission.runtime;
   const thread=runtime.active.find((slot:any)=>slot.id===id&&slot.thread.isExternal)?.thread;
   return {stage:thread?.locals.getInt32(1*4,true),pickup:!!thread&&runtime.game.pickups.exists(thread.locals.getInt32(21*4,true))};
  },id),{timeout:10_000,message:`${outcome} run drops a package after the rider dies`}).toEqual({stage:5,pickup:true});
  await page.evaluate(id=>{
   const game=(window as any).__game,mission=game.missionForProfiling(),runtime=mission.runtime;
   if(runtime.globals.getInt32(8394*4,true)===1)return;
   const {thread}=runtime.active.find((slot:any)=>slot.id===id&&slot.thread.isExternal);
   const {x,y,z}=runtime.game.pickups.at(thread.locals.getInt32(21*4,true)).position;
   // The script grounds its initial drop only after CJ comes within 50 units.
   runtime.world.setPedCoordinates(1,x+12,y,z+2);
  },id);
  await expect.poll(()=>page.evaluate(id=>{
   const game=(window as any).__game,mission=game.missionForProfiling(),runtime=mission.runtime;
   const thread=runtime.active.find((slot:any)=>slot.id===id&&slot.thread.isExternal)?.thread;
   const pickup=thread?.locals.getInt32(21*4,true);
   return {stage:thread?.locals.getInt32(1*4,true),grounded:runtime.globals.getInt32(8394*4,true)===1,
    drawn:game.state().pickups.scripted.some((state:any)=>state.drawn&&state.id===`script:${pickup}`)};
  },id),{timeout:10_000,message:`${outcome} run grounds and draws the package when CJ approaches`}).toEqual({stage:5,grounded:true,drawn:true});
  const drop=await page.evaluate(({id,expired})=>{
   const game=(window as any).__game,mission=game.missionForProfiling(),runtime=mission.runtime;
   const {thread}=runtime.active.find((slot:any)=>slot.id===id&&slot.thread.isExternal);
   const local=(index:number)=>thread.locals.getInt32(index*4,true);
   const pickup=runtime.game.pickups.at(local(21)),effect=local(20),blip=local(19),reward=local(23);
   game.setWantedLevel(1);
   const wanted=game.state().wanted.level;
   if(expired)thread.locals.setInt32(32*4,180_000,true);
   else{
    const {x,y,z}=pickup.position,ground=game.groundAt(x,-y,z+2);
    if(ground==null)throw Error(`Missing ground beneath the courier pickup at ${x}, ${y}, ${z}.`);
    runtime.world.setPedCoordinatesNoOffset(1,x,y,ground);
   }
   return {handle:pickup.handle,model:pickup.model,type:pickup.type,effect,blip,reward,wanted,
    pendingKills:runtime.game.stats.get(176)};
  },{id,expired});
  expect(drop).toMatchObject({model:'PARA_PACK',type:3,wanted:1,pendingKills:start.pendingKills+1});
  expect(drop.reward).toBeGreaterThan(0);
  expect(drop.reward).toBeLessThanOrEqual(2000);

  await expect.poll(()=>page.evaluate(({id,start,drop})=>{
   const game=(window as any).__game,mission=game.missionForProfiling(),runtime=mission.runtime,stats=runtime.game.stats;
   return {running:runtime.active.some((slot:any)=>slot.id===id&&slot.thread.isExternal),failures:mission.snapshot().gaveUp,
    inProgress:runtime.globals.getInt32(2204*4,true),registered:runtime.globals.getInt32(1515*4,true),
    money:runtime.game.money,passes:stats.get(147),careerKills:stats.get(177),pendingKills:stats.get(176),wanted:game.state().wanted.level,
    bikeReserved:mission.vehicles.entity(start.bike)?.missionCar??false,riderReserved:mission.peds.exists(start.rider),
    object:runtime.game.objects.exists(start.object),trail:mission.scriptFx.has(drop.effect),
    blip:!!runtime.game.radar.trace(drop.blip),pickup:runtime.game.pickups.exists(drop.handle)};
  },{id,start,drop}),{timeout:12_000}).toEqual({
   running:false,failures:[],inProgress:0,registered:1,money:start.money+(expired?0:drop.reward),passes:start.passes+(firstPass?1:0),
   careerKills:start.careerKills+(firstPass?drop.pendingKills:0),pendingKills:firstPass?0:drop.pendingKills,wanted:expired?1:0,
   bikeReserved:false,riderReserved:false,object:false,trail:false,blip:false,pickup:false,
  });
 }
 expect(errors).toEqual([]);
});
