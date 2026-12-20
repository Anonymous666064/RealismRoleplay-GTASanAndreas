import {test,expect} from '@playwright/test';
import {writeFileSync} from 'node:fs';
import {endStoryMission} from './freeRoam';
import {missionBotTick} from './missionBot';

const arrivals=[
 {name:'from the aligned apron',x:2074,y:-1831.43,heading:90,firstAction:'drive into respray bay'},
 {name:'from the north with the plain approach marker live',x:2080,y:-1819,heading:180,firstAction:'line up with the respray bay'},
 {name:'from the north at pursuit speed',x:2090,y:-1750,heading:180,speed:21.2,firstAction:'drive to the respray street'},
 {name:'after braking for a fast approach at the turn',x:2079.3,y:-1809.61,heading:183.4,speed:14.9,firstAction:'brake before the respray turn'},
 {name:'from the street south of the pole',x:2083,y:-1846,heading:0,firstAction:'line up with the respray bay'},
];
for(const arrival of arrivals)test(`SWEET4 registers the original respray ${arrival.name}`,async({page})=>{
 test.setTimeout(240000);
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:90000});
 await endStoryMission(page);
 await page.evaluate(`window.__missionBotTick=${missionBotTick.toString()}`);
 const before=await page.evaluate(()=>{
  const w=window as any,g=w.__game,{runtime:r}=g.missionForProfiling(),{game}=r;
  const baseline={money:game.money,resprays:game.stats.get(138),evaded:game.stats.get(132),passes:game.stats.get(147),
   respect:game.stats.get(224),maxWanted:game.wanted.maximumWantedLevel};
  // Isolate the approach from random rams and gunfire without supplying a wanted witness.
  const police=g.police();
  police.canSpawn=()=>false;
  g.traffic().noSpawn=()=>true;
  const crowd=g.pedestrians();
  crowd.limits=()=>({civilians:0,total:0});
  crowd.removeAllRandomPeds();
  w.__missionBotTick(.5);
  r.loadAndLaunchMission(17);
  return baseline;
 });
 const made=await page.waitForFunction(()=>{
  const g=(window as any).__game,m=g.missionForProfiling(),r=m.runtime;
  if(r.game.cutscene.running){g.skipCutscene();return false;}
  const t=r.active.find((s:any)=>s.thread.name==='SWEET4')?.thread;
  const car=t?.locals.getInt32(543*4,true);
  return m.playerControl&&m.vehicles.entity(car)?car:false;
 },undefined,{timeout:90000});
 const car=await made.jsonValue() as number;
 await page.evaluate(car=>(window as any).__game.missionForProfiling().runtime.world.warpPedIntoCar(1,car),car);
 await page.waitForFunction(car=>{
  const {runtime:r}=(window as any).__game.missionForProfiling();
  const t=r.active.find((s:any)=>s.thread.name==='SWEET4')?.thread;
  return t?.locals.getInt32(43*4,true)===2&&[1,...[394,401,408].map(i=>t.locals.getInt32(i*4,true))]
   .every(h=>r.world.pedVehicle(h)===car);
 },car,{timeout:60000});

 // The script created and boarded its own crew. Skip the Glen Park section by resuming at its pursuit setup
 // (file offset 584891, SET_FREE_RESPRAYS). Remove the Glen Park marker as the skipped code would (578310).
 const crew=await page.evaluate(car=>{
  const g=(window as any).__game,{runtime:r}=g.missionForProfiling(),t=r.active.find((s:any)=>s.thread.name==='SWEET4').thread;
  const start=t.base+(584891-568600);
  if(new DataView(r.scriptSpace.buffer,r.scriptSpace.byteOffset).getUint16(start,true)!==0x0335)
   throw new Error('SWEET4 pursuit entry is not SET_FREE_RESPRAYS');
  r.game.radar.clearBlip(t.locals.getInt32(57*4,true));
  t.ip=start;
  r.world.setVehicleCoordinates(car,2081,-1831,12.5);
  return [394,401,408].map(i=>t.locals.getInt32(i*4,true));
 },car);
 const state=()=>page.evaluate(({car,crew})=>{
  const g=(window as any).__game,m=g.missionForProfiling(),{runtime:r}=m,{game,world}=r;
  const t=r.active.find((s:any)=>s.thread.name==='SWEET4')?.thread;
  const garage=game.garages.garages.find((a:any)=>a.name==='sprLAe'&&a.box.base[0]>2000);
  const vars=new DataView(r.scriptSpace.buffer,r.scriptSpace.byteOffset);
  return {
   running:game.alreadyRunningAMissionScript,stage:vars.getInt32(6637*4,true),returnStep:t?.locals.getInt32(43*4,true),
   door:garage.doorState,garageUsed:garage.usedRespray,resprays:game.stats.get(138),evaded:game.stats.get(132),
   wanted:game.wanted.level,parole:game.wanted.levelBeforeParole,maxWanted:game.wanted.maximumWantedLevel,free:game.freeResprays,
   aboard:[1,...crew].every(h=>world.pedVehicle(h)===car),healthyCrew:crew.every(h=>m.peds.exists(h)&&world.pedHealth(h)>0),
   carHealth:m.vehicles.entity(car)?.health,control:m.playerControl,frozen:g.sim.playerFrozen,
   money:game.money,respect:game.stats.get(224),passes:game.stats.get(147),passed:game.missionPassedKey,
   skipped:m.snapshot().skipped.filter((e:any)=>e.thread==='SWEET4'),gaveUp:m.snapshot().gaveUp.filter((e:any)=>e.thread==='SWEET4'),
  };
 },{car,crew});
 await expect.poll(state,{timeout:30000}).toMatchObject({
  stage:6,wanted:2,free:true,maxWanted:before.maxWanted,aboard:true,healthyCrew:true,carHealth:1450,resprays:before.resprays,
 });
 if(arrival.heading!==90)await page.waitForFunction(()=>(window as any).__game.missionForProfiling().runtime.game.radar.traces
  .some((b:any)=>b.tracking&&b.sprite===0&&Math.hypot(b.position.x-2075.55,b.position.y+1831.09)<.5),undefined,{timeout:30000});
 await page.waitForFunction(({x,y})=>{const z=(window as any).__game.groundAt(x,-y,15.5);return z>12&&z<14;},arrival,{timeout:30000});
 const decision=await page.evaluate(({car,arrival:{x,y,heading,speed}})=>{
  const w=window as any,g=w.__game,m=g.missionForProfiling(),{world,game}=m.runtime;
  const respray=game.garages.respray,parked=respray.playerCarParkedInside;
  respray.playerCarParkedInside=(garage:any)=>{
   const accepted=parked(garage);
   if(accepted&&garage.name==='sprLAe'&&garage.box.base[0]>2000&&world.pedVehicle(1)===car){
    const entity=m.vehicles.entity(car),v=entity.car.body.linvel();
    w.__sweet4Parked={wheels:entity.wheelsOnGround,speed:Math.hypot(v.x,v.y,v.z),health:entity.health};
   }
   return accepted;
  };
  world.setVehicleCoordinates(car,x,y,g.groundAt(x,-y,15.5));world.setVehicleHeading(car,heading);
  if(speed!==undefined){
   const rad=heading*Math.PI/180;
   m.vehicles.entity(car).car.body.setLinvel({x:-Math.sin(rad)*speed,y:0,z:-Math.cos(rad)*speed},true);
  }
  return {bot:w.__missionBotTick(.5,true),health:m.vehicles.entity(car).health,
   blips:game.radar.traces.filter((t:any)=>t.tracking&&!t.shortRange&&t.display!==0)
    .map((t:any)=>({type:t.type,sprite:t.sprite,at:t.position}))};
 },{car,arrival});
 expect(decision.bot,JSON.stringify(decision.blips)).toEqual({action:arrival.firstAction});
 const approachSample=()=>page.evaluate(car=>{
  const w=window as any,g=w.__game,m=g.missionForProfiling(),{game,world}=m.runtime;
  const garage=game.garages.garages.find((a:any)=>a.name==='sprLAe'&&a.box.base[0]>2000);
  const entity=m.vehicles.entity(car),v=entity.car.body.linvel(),{x,y,z}=world.vehiclePosition(car);
  const bot=garage.doorState===2?null:w.__missionBotTick(.25,true);
  const order=w.__missionBot?.drive,pilot=g.scriptCars().missions.get(entity);
  return {at:[x,y,z],door:garage.doorState,gameTimeMs:g.gameTimeMs(),wheels:entity.wheelsOnGround,speed:Math.hypot(v.x,v.y,v.z),
   heading:world.vehicleHeading(car),health:entity.health,parked:w.__sweet4Parked as {wheels:number;speed:number;health:number}|undefined,
   bot,requestedCruise:order?.vehicle===car?order.requestedCruise:null,cruise:pilot?.cruise??null,style:pilot?.style??null,
   roadControl:pilot?.roadControl??null,lastWeaponDamage:entity.lastWeaponDamage,
   playerDrivingTask:entity.occupied&&entity.scriptDriven,pedals:{gas:entity.gasPedal,brake:entity.audio.brakePedal,handbrake:entity.audio.handbrake}};
 },car);
 const trail:Awaited<ReturnType<typeof approachSample>>[]=[];
 try{
  await expect.poll(async()=>{
   const sample=await approachSample();trail.push(sample);
   // Allow a full 32.768s signal cycle plus the approach and parking in game time.
   if(sample.door!==2&&sample.gameTimeMs-trail[0].gameTimeMs>50_000)
    throw new Error(`Greenwood did not reach the bay in 50 game seconds: ${JSON.stringify(sample)}`);
   return sample.door;
  },{intervals:[250],timeout:90000}).toBe(2);
 }finally{
  const path=test.info().outputPath('respray-approach.json');
  writeFileSync(path,JSON.stringify(trail));
  await test.info().attach('respray approach',{path,contentType:'application/json'});
 }
 if(arrival.speed!==undefined){
  const turn=trail.find(sample=>sample.bot?.action==='line up with the respray bay');
  expect(turn?.speed).toBeLessThan(10);
  expect(Math.min(...trail.map(sample=>sample.at[1]))).toBeGreaterThan(-1840);
 }
 const stop=trail[trail.length-1].parked;
 if(!stop)throw new Error('No accepted Greenwood parking sample');
 expect(stop.wheels).toBe(4);
 expect(stop.speed).toBeLessThanOrEqual(.5);
 expect(stop.health,JSON.stringify(stop)).toBeGreaterThanOrEqual(decision.health-40);
 await expect.poll(state,{timeout:25000}).toMatchObject({
  stage:7,wanted:0,parole:2,garageUsed:true,aboard:true,healthyCrew:true,
  resprays:before.resprays+1,evaded:before.evaded+2,money:before.money,
 });
 await expect.poll(state,{timeout:30000}).toMatchObject({stage:7,returnStep:4,door:4,free:false,control:true,aboard:true});
 if(arrival.heading!==90){expect(errors).toEqual([]);return;}
 await expect.poll(()=>page.evaluate(()=>(window as any).__missionBotTick(.5,true),undefined),{timeout:5000})
  .toEqual({action:'back out of the respray bay'});
 await expect.poll(()=>page.evaluate(car=>{
  const w=window as any,m=w.__game.missionForProfiling(),{game,world}=m.runtime;
  const garage=game.garages.garages.find((a:any)=>a.name==='sprLAe'&&a.box.base[0]>2000);
  const {x,y}=world.vehiclePosition(car),wheels=m.vehicles.entity(car).wheelsOnGround;
  if(x<2078)w.__missionBotTick(.25,true);
  return {clear:x>=2078&&Math.abs(y+1831.43)<3,door:garage.doorState,wheels};
 },car),{intervals:[250],timeout:15000}).toEqual({clear:true,door:1,wheels:4});
 await page.evaluate(car=>{
  const {runtime:r}=(window as any).__game.missionForProfiling(),t=r.active.find((s:any)=>s.thread.name==='SWEET4').thread;
  const [x,y,z]=[545,546,547].map(i=>t.locals.getFloat32(i*4,true));
  r.world.setVehicleCoordinates(car,x,y,z);
 },car);
 await expect.poll(state,{timeout:60000}).toMatchObject({
  running:false,passed:'SWEET_4',money:before.money+500,respect:before.respect+6,passes:before.passes+1,
  wanted:0,maxWanted:before.maxWanted,free:false,control:true,frozen:false,skipped:[],gaveUp:[],
 });
 expect(errors).toEqual([]);
});
