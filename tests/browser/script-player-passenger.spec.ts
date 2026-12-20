import {test,expect,type Page} from '@playwright/test';
import {endStoryMission} from './freeRoam';

async function enterAsPassenger(page:Page){
 await page.addInitScript(()=>localStorage.setItem('web-gta.progress.v1',JSON.stringify({
  version:1,savedLocation:{x:2495,y:-1665,z:13.5,heading:0,timeMinutes:480},
 })));
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await expect(page.locator('.screen-fade')).toHaveCSS('opacity','0',{timeout:30000});
 const handle=await page.evaluate(()=>(window as any).__game.missionForProfiling().vehicles.create(596,{x:2499,y:-1662,z:-100},0));
 await page.waitForFunction(handle=>{
  const {vehicles}=(window as any).__game.missionForProfiling();
  return vehicles.entity(handle)?.canStepOut()&&vehicles.positionOf(handle).z>-50;
 },handle,{timeout:60000});
 await page.evaluate(handle=>{
  const mission=(window as any).__game.missionForProfiling();
  mission.vehicles.entity(handle).contactBrightness=()=>Math.fround(.203);
  mission.runtime.world.warpPedIntoCarAsPassenger(1,handle,0);
 },handle);
 await page.waitForFunction(handle=>(window as any).__game.missionForProfiling().runtime.world.pedVehicle(1)===handle,handle);
 return handle;
}

test('a passenger gets the moving vehicle radar range and city audio velocity',async({page})=>{
 test.setTimeout(120000);
 const handle=await enterAsPassenger(page);
 const state=await page.evaluate(async handle=>{
  const g=(window as any).__game,body=g.missionForProfiling().vehicles.entity(handle).car.body;
  const path='/src/audio/native/NativeWeatherAudio.ts';
  const {NativeWeatherAudio}=await import(path);
  const proto=NativeWeatherAudio.prototype,service=proto.service;
  let city:any;
  proto.service=function(input:any){city=input.city;return service.call(this,input);};
  try{
   const p=body.translation();
   body.setTranslation({...p,y:p.y+3},true);
   body.setLinvel({x:22,y:0,z:0},true);
   const start=g.gameTimeMs();
   while((!city||g.gameTimeMs()-start<100)&&g.gameTimeMs()-start<500)await new Promise(requestAnimationFrame);
   return {range:g.state().radar.range,city:city?.inVehicle,vx:city?.moveSpeed.x};
  }finally{proto.service=service;}
 },handle);
 console.log('Passenger motion',state);
 expect(state.range).toBeGreaterThan(200);
 expect(state.city).toBe(true);
 expect(state.vx).toBeGreaterThan(.35);
});

test('jumping from a moving passenger seat keeps the door height and the car’s velocity',async({page})=>{
 test.setTimeout(120000);
 const errors:string[]=[];
 page.on('pageerror',error=>errors.push(error.message));
 const handle=await enterAsPassenger(page);
 await expect.poll(()=>page.evaluate(()=>{
  const render=(window as any).__game.render(),ambient=render.lighting.nativeWorldAmbient;
  const brightness=render.contactSurfaceBrightness;
  const expected=(ambient[0]+ambient[1]+ambient[2])/3*.95+Math.fround(.203)*.95+.05;
  return {brightness,shadeApplied:Math.abs(render.nativeCharacter.ambientInput.contact-expected)<1e-6};
 })).toEqual({brightness:Math.fround(.203),shadeApplied:true});
 const before=await page.evaluate(handle=>{
  const game=(window as any).__game,car=game.missionForProfiling().vehicles.entity(handle),body=car.car.body;
  const position=body.translation(),floor=game.groundAt(position.x,position.z,300),time=game.gameTimeMs();
  body.setTranslation({...position,y:position.y+3},true);
  body.setLinvel({x:22,y:5,z:0},true);
  return {floor,time};
 },handle);
 await page.keyboard.press('KeyF');
 await page.waitForFunction(()=>(window as any).__game.missionForProfiling().runtime.world.pedVehicle(1)==null);
 const out=await page.evaluate(handle=>{
  const game=(window as any).__game,car=game.missionForProfiling().vehicles.entity(handle),player=game.sim.player,render=game.render();
  return {time:game.gameTimeMs(),height:player.position.y,carHeight:car.car.body.translation().y,
   grounded:player.grounded,upwardSpeed:player.verticalSpeed,sidewaysSpeed:player.jumpMomentum.x,
   brightness:render.contactSurfaceBrightness,vehicleLight:!!render.contactVehicle};
 },handle);
 expect(out.time-before.time).toBeLessThan(220);
 expect(out.height-before.floor).toBeGreaterThan(2.5);
 expect(Math.abs(out.height-out.carHeight)).toBeLessThan(1);
 expect(out.grounded).toBe(false);
 expect(out.upwardSpeed).toBeGreaterThan(1);
 expect(out.sidewaysSpeed).toBeGreaterThan(16);
 expect(out.brightness).toBe(Math.fround(.203));expect(out.vehicleLight).toBe(false);
 await page.waitForFunction(()=>{
  const game=(window as any).__game;
  return game.sim.player.grounded&&game.render().contactSurfaceBrightness!==Math.fround(.203);
 });
 expect(errors).toEqual([]);
});

/** WARP_CHAR_INTO_CAR_AS_PASSENGER on the player (INTRO seats CJ in the back of Tenpenny's car): he rides in the
 * seat as the car goes, the script sees him in it, and the exit button sets him down beside it. */
test('the player rides a script car as a passenger and gets out beside it',async({page})=>{
 test.setTimeout(240000);const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:120000});
 await page.waitForFunction(()=>(window as any).__game?.state()?.player?.grounded===true,undefined,{timeout:90000});
 await expect.poll(()=>page.evaluate(()=>(window as any).__game.missionForProfiling()?.snapshot()?.started??false),{timeout:60000}).toBe(true);
 await endStoryMission(page);
 const car=await page.evaluate(()=>{const g=(window as any).__game,p=g.state().player.position;return g.missionForProfiling().vehicles.create(596,{x:p.x+6,y:-p.z+7,z:-100},0);});
 await page.waitForFunction(c=>!!(window as any).__game.missionForProfiling().vehicles.entity(c),car,{timeout:60000});
 await page.evaluate(c=>(window as any).__game.missionForProfiling().runtime.world.warpPedIntoCarAsPassenger(1,c,2),car);
 const inside=await page.evaluate(c=>{const w=(window as any).__game.missionForProfiling().runtime.world;return {inCar:w.pedIsInCar?.(1,c),car:w.pedVehicle(1)};},car);
 expect(inside.car).toBe(car);
 // The script's car is asked for at z -100 (placed on the ground when it arrives): move it only once it stands there,
 // or it is carried on from below the world and falls, and the leave below waits for a car that never slows.
 await page.waitForFunction(c=>(window as any).__game.missionForProfiling().vehicles.positionOf(c).z>-50,car,{timeout:30000});
 // The car moves on (set down from a little above, so ground there that rises is not inside it); the player goes with it.
 const target=await page.evaluate(c=>{const m=(window as any).__game.missionForProfiling(),at=m.vehicles.positionOf(c);m.runtime.world.setVehicleCoordinates(c,at.x+25,at.y,at.z+1.5);return {x:at.x+25,y:at.y};},car);
 await expect.poll(async()=>{const p=await page.evaluate(()=>(window as any).__game.state().player.position);return Math.hypot(p.x-target.x,-p.z-target.y);},{timeout:15000}).toBeLessThan(4);
 const centerGap=await page.evaluate(c=>{
  const g=(window as any).__game,body=g.missionForProfiling().vehicles.entity(c).car.body;
  const at=body.translation(),center=g.pedestrians().populationCenter();
  return Math.hypot(center.x-at.x,center.y-at.y,center.z-at.z);
 },car);
 expect(centerGap).toBeLessThan(.001);
 await page.waitForTimeout(800);
 // CTaskSimpleCarWaitToSlowDown: the passenger gets out once the car has settled enough to step out of.
 await page.keyboard.press('KeyF');
 await expect.poll(()=>page.evaluate(()=>(window as any).__game.missionForProfiling().runtime.world.pedVehicle(1)??null),{timeout:20000}).toBeNull();
 const out=await page.evaluate(c=>{const g=(window as any).__game,p=g.state().player.position,at=g.missionForProfiling().vehicles.positionOf(c);return {d:Math.hypot(p.x-at.x,-p.z-at.y),grounded:g.state().player.grounded};},car);
 expect(out.d).toBeLessThan(5);expect(out.d).toBeGreaterThan(1);
 expect(await page.evaluate(()=>{const g=(window as any).__game;return g.pedestrians().populationCenter()===g.sim.player.position;})).toBe(true);
 expect(errors).toEqual([]);
});

/** INTRO's end of the ride: TASK_LEAVE_CAR_IMMEDIATELY takes CJ out of his passenger seat, and a car deleted with
 * him still in it (CPed::FlagToDestroyWhenNextProcessed clears the player's vehicle) leaves him where he sat. */
test('the leave task and a deleted car both put the passenger on foot',async({page})=>{
 test.setTimeout(240000);const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:120000});
 await page.waitForFunction(()=>(window as any).__game?.state()?.player?.grounded===true,undefined,{timeout:90000});
 await expect.poll(()=>page.evaluate(()=>(window as any).__game.missionForProfiling()?.snapshot()?.started??false),{timeout:60000}).toBe(true);
 await endStoryMission(page);
 const make=()=>page.evaluate(()=>{const g=(window as any).__game,p=g.state().player.position;return g.missionForProfiling().vehicles.create(596,{x:p.x+6,y:-p.z+7,z:-100},0);});
 const seat=async(car:number)=>{
  await page.waitForFunction(c=>!!(window as any).__game.missionForProfiling().vehicles.entity(c),car,{timeout:60000});
  await page.evaluate(c=>(window as any).__game.missionForProfiling().runtime.world.warpPedIntoCarAsPassenger(1,c,2),car);
  expect(await page.evaluate(()=>(window as any).__game.missionForProfiling().runtime.world.pedVehicle(1))).toBe(car);
 };
 const first=await make();await seat(first);
 await page.evaluate(c=>(window as any).__game.missionForProfiling().runtime.world.givePedScriptedTask(1,{kind:'leaveCarImmediately',vehicle:c},0x0622),first);
 await expect.poll(()=>page.evaluate(()=>(window as any).__game.missionForProfiling().runtime.world.pedVehicle(1)??null),{timeout:10000}).toBeNull();
 const second=await make();
 await page.waitForFunction(c=>{
  const {vehicles}=(window as any).__game.missionForProfiling();
  return !!vehicles.entity(c)&&vehicles.positionOf(c).z>-50;
 },second,{timeout:60000});
 // Consecutive script commands can warp and delete the car before any physics tick.
 const transition=await page.evaluate(c=>{
  const game=(window as any).__game,mission=game.missionForProfiling(),world=mission.runtime.world;
  const car={...mission.vehicles.entity(c).car.body.translation()},before={...game.sim.player.position};
  world.warpPedIntoCarAsPassenger(1,c,2);
  const occupant=world.pedVehicle(1),seated={...game.sim.player.position};
  world.deleteVehicle(c);
  return {car,before,occupant,seated,exited:{...game.sim.player.position}};
 },second);
 const distance=(position:{x:number;z:number})=>Math.hypot(position.x-transition.car.x,position.z-transition.car.z);
 expect(transition.occupant).toBe(second);
 expect(distance(transition.before)).toBeGreaterThan(4);
 expect(distance(transition.seated)).toBeLessThan(.1);
 expect(distance(transition.exited)).toBeLessThan(.1);
 await expect.poll(()=>page.evaluate(()=>(window as any).__game.missionForProfiling().runtime.world.pedVehicle(1)??null),{timeout:10000}).toBeNull();
 await expect.poll(async()=>distance(await page.evaluate(()=>(window as any).__game.state().player.position))).toBeLessThan(2);
 expect(errors).toEqual([]);
});

/** IsRoomForPedToLeaveCar: a passenger whose own side of the car is walled off gets out on the other side. */
test('a passenger walled in on his side gets out on the other',async({page})=>{
 test.setTimeout(240000);const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:120000});
 await page.waitForFunction(()=>(window as any).__game?.state()?.player?.grounded===true,undefined,{timeout:90000});
 await expect.poll(()=>page.evaluate(()=>(window as any).__game.missionForProfiling()?.snapshot()?.started??false),{timeout:60000}).toBe(true);
 await endStoryMission(page);
 const car=await page.evaluate(()=>{const g=(window as any).__game,p=g.state().player.position;return g.missionForProfiling().vehicles.create(596,{x:p.x+6,y:-p.z+7,z:-100},0);});
 await page.waitForFunction(c=>!!(window as any).__game.missionForProfiling().vehicles.entity(c),car,{timeout:60000});
 await page.waitForFunction(c=>(window as any).__game.missionForProfiling().vehicles.positionOf(c).z>-50,car,{timeout:30000});
 // Rear left seat; a block stands where he would step out on the left.
 await page.evaluate(c=>(window as any).__game.missionForProfiling().runtime.world.warpPedIntoCarAsPassenger(1,c,1),car);
 await page.waitForTimeout(1500);
 const blocked=await page.evaluate(async c=>{
  const dependencies='/tests/fixtures/native-render-dependencies.ts',{RAPIER}=await import(/* @vite-ignore */ dependencies);
  const g=(window as any).__game,v=g.missionForProfiling().vehicles.entity(c),b=v.assets.collision.bounds,half=Math.max(Math.abs(b.min[0]),Math.abs(b.max[0]))+.6;
  // Balls along the car's left flank (y runs along the car in its own frame), clear of its body.
  for(const y of [-1.5,-.75,0,.75,1.5]){const w=v.worldPoint({x:-half,y,z:0});g.sim.world.createCollider(RAPIER.ColliderDesc.ball(.5).setTranslation(w.x,w.y+.5,w.z));}
  const w=v.worldPoint({x:-half,y:0,z:0});return {x:w.x,z:w.z};
 },car);
 await page.keyboard.press('KeyF');
 await expect.poll(()=>page.evaluate(()=>(window as any).__game.missionForProfiling().runtime.world.pedVehicle(1)??null),{timeout:20000}).toBeNull();
 const p=await page.evaluate(()=>(window as any).__game.state().player.position);
 // Out on the far side: well clear of the block.
 expect(Math.hypot(p.x-blocked.x,p.z-blocked.z)).toBeGreaterThan(2.5);
 expect(errors).toEqual([]);
});

/** CTaskSimpleCarWaitToSlowDown's SLOW_ENOUGH_TO_STEP_OR_JUMP for the player: a passenger in a car fast enough to jump
 * from rolls out of it (CTaskSimpleCarJumpOut) rather than riding on until it stops. */
test('the player bails out of a fast car from a passenger seat',async({page})=>{
 test.setTimeout(240000);const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:120000});
 await page.waitForFunction(()=>(window as any).__game?.state()?.player?.grounded===true,undefined,{timeout:90000});
 await expect.poll(()=>page.evaluate(()=>(window as any).__game.missionForProfiling()?.snapshot()?.started??false),{timeout:60000}).toBe(true);
 await endStoryMission(page);
 const car=await page.evaluate(()=>{const g=(window as any).__game,p=g.state().player.position;return g.missionForProfiling().vehicles.create(596,{x:p.x+6,y:-p.z+7,z:-100},0);});
 await page.waitForFunction(c=>!!(window as any).__game.missionForProfiling().vehicles.entity(c),car,{timeout:60000});
 await page.waitForFunction(c=>(window as any).__game.missionForProfiling().vehicles.positionOf(c).z>-50,car,{timeout:30000});
 await page.evaluate(c=>(window as any).__game.missionForProfiling().runtime.world.warpPedIntoCarAsPassenger(1,c,0),car);
 await page.waitForTimeout(1000);
 await page.evaluate(c=>{const v=(window as any).__game.missionForProfiling().vehicles.entity(c);const h=v.heading();v.car.body.setLinvel({x:Math.sin(h)*24,y:0,z:Math.cos(h)*24},true);},car);
 await page.keyboard.press('KeyF');
 await expect.poll(()=>page.evaluate(()=>(window as any).__game.missionForProfiling().runtime.world.pedVehicle(1)??null),{timeout:3000}).toBeNull();
 const out=await page.evaluate(()=>{const g=(window as any).__game;return {reaction:g.render().nativeCharacter?.reactionName??null,knockdown:g.state().knockdown};});
 expect(out.reaction).toMatch(/car_rollout_(lhs|rhs)/);
 expect(out.knockdown).toBeGreaterThan(0);
 expect(errors).toEqual([]);
});
