import {expect,test,type Page} from '@playwright/test';

interface BailoutSample {
 time:number;
 height:number;
 grounded:boolean;
 forwardSpeed:number;
 vehiclePose:string|null;
 reaction:string|null;
 chuteStage:number;
 knockdown:number;
}

async function bailOut(page:Page,seat:string,model:number,parachute:boolean){
 const errors:string[]=[];
 page.on('pageerror',error=>errors.push(error.message));
 await page.addInitScript(()=>localStorage.setItem('web-gta.progress.v1',JSON.stringify({
  version:1,savedLocation:{x:2495,y:-1665,z:13.5,heading:0,timeMinutes:480},
 })));
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await expect(page.locator('.screen-fade')).toHaveCSS('opacity','0',{timeout:30000});
 const handle=await page.evaluate(model=>(window as any).__game.missionForProfiling().vehicles.create(model,{x:2499,y:-1662,z:-100},0),model);
 await page.waitForFunction(handle=>{
  const {vehicles}=(window as any).__game.missionForProfiling();
  return vehicles.entity(handle)?.car.body.isEnabled()&&vehicles.positionOf(handle).z>-50;
 },handle,{timeout:60000});
 await page.evaluate(async({handle,seat,parachute})=>{
  const game=(window as any).__game,mission=game.missionForProfiling(),vehicle=mission.vehicles.entity(handle);
  if(seat==='passenger')mission.runtime.world.warpPedIntoCarAsPassenger(1,handle,0);
  else mission.runtime.world.warpPedIntoCar(1,handle);
  await game.carEntry().clips.load(vehicle.assets.animGroup);
  if(parachute)game.weapons().inventory.give(46,1,false);
  else{
   game.weapons().inventory.clearWeapon(46);
   // Keep the player alive so the same fall can exercise the full get-up sequence.
   game.sim.playerCanBeDamaged=false;
  }
 },{handle,seat,parachute});
 await page.waitForFunction(handle=>(window as any).__game.missionForProfiling().runtime.world.pedVehicle(1)===handle,handle);
 await page.evaluate(handle=>{
  const game=(window as any).__game,mission=game.missionForProfiling(),vehicle=mission.vehicles.entity(handle);
  const body=vehicle.car.body,at=body.translation(),heading=vehicle.heading();
  const samples:BailoutSample[]=[];
  (window as any).__bailoutSamples=samples;
  function sample(){
   const player=game.sim.player,view=game.render(),time=game.gameTimeMs();
   if(time!==samples.at(-1)?.time&&mission.runtime.world.pedVehicle(1)==null){
    samples.push({time,height:player.position.y,grounded:player.grounded,
     forwardSpeed:player.jumpMomentum.x*Math.sin(heading)+player.jumpMomentum.z*Math.cos(heading),
     vehiclePose:view.vehiclePose?.pose.clip??null,reaction:view.nativeCharacter?.reactionName??null,
     chuteStage:mission.runtime.globals.getInt32(1513*4,true),knockdown:game.sim.knockdown});
   }
   if(samples.length<900)requestAnimationFrame(sample);
  }
  body.setTranslation({...at,y:at.y+57},true);
  body.setLinvel({x:26*Math.sin(heading),y:0,z:26*Math.cos(heading)},true);
  requestAnimationFrame(sample);
 },handle);
 await page.keyboard.press('KeyF');
 return {errors,read:()=>page.evaluate(()=>(window as any).__bailoutSamples as BailoutSample[])};
}

for(const [seat,model] of [['driver',596],['passenger',596],['motorcyclist',461]] as const){
 test(`an airborne ${seat} keeps moving and gets up after landing`,async({page})=>{
  test.setTimeout(120000);
  const {errors,read}=await bailOut(page,seat,model,false);
  await page.waitForFunction(()=>(window as any).__bailoutSamples.some((sample:BailoutSample)=>
   sample.grounded&&(sample.vehiclePose??sample.reaction)?.startsWith('getup')),undefined,{timeout:20000});
  const samples=await read();
  const inFlight=samples.find(sample=>sample.time>=samples[0].time+1550);
  expect(samples.some(sample=>/rollout|getoffback/.test(sample.vehiclePose??sample.reaction??''))).toBe(true);
  expect(inFlight).toMatchObject({grounded:false});
  expect(inFlight!.height).toBeGreaterThan(25);
  expect(inFlight!.forwardSpeed).toBeGreaterThan(10);
  expect(samples.filter(sample=>!sample.grounded&&(sample.vehiclePose??sample.reaction)?.startsWith('getup'))).toEqual([]);
  expect(errors).toEqual([]);
 });

 test(`a parachuting ${seat} leaves the rollout behind`,async({page})=>{
  test.setTimeout(120000);
  const {errors,read}=await bailOut(page,seat,model,true);
  await page.waitForFunction(()=>(window as any).__bailoutSamples.some((sample:BailoutSample)=>
   sample.chuteStage===1&&sample.reaction==='fall_skydive'),undefined,{timeout:12000});
  await page.keyboard.down('ControlLeft');
  try{
   await page.waitForFunction(()=>(window as any).__bailoutSamples.some((sample:BailoutSample)=>
    sample.chuteStage===3&&sample.reaction==='para_open'),undefined,{timeout:8000});
  }finally{
   await page.keyboard.up('ControlLeft');
  }
  const samples=await read(),deployment=samples.find(sample=>sample.chuteStage===3&&sample.reaction==='para_open');
  expect(deployment).toMatchObject({grounded:false,vehiclePose:null,knockdown:0});
  await page.waitForFunction(()=>{
   const game=(window as any).__game;
   return game.sim.player.grounded&&!game.weapons().inventory.owned.has(46)&&game.sim.knockdown===0;
  },undefined,{timeout:40000});
  expect(await page.evaluate(()=>(window as any).__game.sim.player.health)).toBeGreaterThan(0);
  expect(errors).toEqual([]);
 });
}
