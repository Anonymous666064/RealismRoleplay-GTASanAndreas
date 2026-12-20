import {expect,test} from '@playwright/test';
import {endStoryMission} from './freeRoam';

test.use({hasTouch:true,isMobile:true,viewport:{width:667,height:375}});

test('one Enter tap at the alley spawn walks to and mounts the tutorial BMX',async({page})=>{
 test.setTimeout(120000);
 await page.goto('/?campaign');
 const tap=(name:string)=>page.getByRole('button',{name,exact:true}).tap({timeout:60000});
 for(const name of ['Start Game','New Game','Start new game','Skip'])await tap(name);
 await page.waitForFunction(()=>{
  const g=(window as any).__game;
  return g?.missionForProfiling()?.playerControl&&g.sim.money===350&&g.sim.player.grounded;
 });
 const enter=page.getByRole('button',{name:'Enter',exact:true});
 await expect(enter.locator('.widget-art')).toHaveAttribute('data-art','hud_bicycle');
 const start=await page.evaluate(()=>{
  const g=(window as any).__game,m=g.missionForProfiling(),handle=m.runtime.globals.getInt32(240,true);
  return {handle,distance:m.vehicles.entity(handle).distance(),ms:g.gameTimeMs()};
 });
 expect(start.distance).toBeGreaterThan(6);
 await enter.tap();
 await page.waitForFunction(()=>!!(window as any).__game.bikeApproach(),undefined,{timeout:3000});
 await page.waitForFunction(()=>(window as any).__game.bikeMount().phase==='mount',undefined,{timeout:5000});
 const elapsed=await page.waitForFunction(handle=>{
  const g=(window as any).__game,m=g.missionForProfiling();
  return m.runtime.world.pedVehicle(1)===handle&&m.vehicles.entity(handle).occupied&&g.gameTimeMs();
 },start.handle,{timeout:5000});
 console.log('First tap',start.distance,(await elapsed.jsonValue())-start.ms);
 await expect(page.locator('.touch-button.gas:visible')).toBeVisible();
});

test('the Enter icon follows the action when a nearer car is behind the player',async({page})=>{
 test.setTimeout(120000);
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).tap({timeout:60000});
 await endStoryMission(page);
 const ids=await page.evaluate(()=>{
  const g=(window as any).__game,m=g.missionForProfiling(),fleet=g.fleet();
  fleet.carDensity=()=>0;fleet.canChangePopulation=()=>false;
  const x=2475,z=1660;
  g.placePlayer(x,g.groundAt(x,z,20)+.05,z);
  const place=(model:number,x:number,z:number)=>m.vehicles.create(model,{x,y:-z,z:g.groundAt(x,z,20)+.6},0);
  return {behind:place(429,x-3,z),front:place(400,x+5,z),bike:place(481,x,z-4)};
 });
 await page.waitForFunction(ids=>{
  const g=(window as any).__game,m=g.missionForProfiling();
  return g.sim.player.grounded&&Object.values(ids).every(h=>!!m.vehicles.entity(h));
 },ids,{timeout:60000});
 await page.evaluate(ids=>{
  const g=(window as any).__game,m=g.missionForProfiling(),fleet=g.fleet();
  const keep=Object.values(ids).map(h=>m.vehicles.entity(h));
  for(const pool of [fleet.cars,fleet.bikes,fleet.boats,fleet.planes])
   for(const vehicle of pool)vehicle.consideredByPlayer=keep.includes(vehicle);
  g.turnPlayer(Math.PI/2);
 },ids);
 const enter=page.getByRole('button',{name:'Enter',exact:true});
 await expect(enter).toBeVisible();
 await page.waitForFunction(()=>{
  const g=(window as any).__game;
  return g.sim.player.grounded&&g.state().fadeAlpha===0&&!g.state().terrainHold;
 });
 const time=await page.evaluate(()=>(window as any).__game.gameTimeMs());
 await page.waitForFunction(ms=>(window as any).__game.gameTimeMs()>ms+500,time);
 const art=await enter.locator('.widget-art').getAttribute('data-art');
 const distances=await page.evaluate(ids=>{
  const g=(window as any).__game,m=g.missionForProfiling();
  return Object.values(ids).map(h=>m.vehicles.entity(h).distance());
 },ids);
 console.log('Parked vehicles',distances,art);
 expect(distances[0]).toBeLessThan(distances[2]);
 expect(distances[2]).toBeLessThan(distances[1]);
 // The bike returns to the pool just after a search picked the car.
 // Its icon must be right on the first draw, even with 125 ms left on the timer.
 const afterSpawn=await enter.evaluate(async(button,handle)=>{
  const g=(window as any).__game,bike=g.missionForProfiling().vehicles.entity(handle);
  const pool=g.fleet().bikes,art=()=>button.querySelector<HTMLElement>('.widget-art')!.dataset.art;
  // The frame limiter can skip an animation callback between game draws.
  const draw=async()=>{
   const frame=g.state().frameProfile.frames;
   do{await new Promise<void>(resolve=>requestAnimationFrame(()=>resolve()));}while(g.state().frameProfile.frames===frame);
  };
  pool.delete(bike);
  try{
   for(let i=0;i<30&&art()==='hud_bicycle';i++)await draw();
   const before=art(),carName=button.getAttribute('aria-description');
   pool.add(bike);
   await draw();
   return {before,after:art(),selected:g.touchEntryVehicle()===bike,carName,bikeName:button.getAttribute('aria-description')};
  }finally{if(!pool.has(bike))pool.add(bike);}
 },ids.bike);
 expect(afterSpawn).toEqual({before:'hud_car',after:'hud_bicycle',selected:true,carName:'Landstalker',bikeName:'BMX'});
 // A turn between prompt refreshes makes the car behind us win a new
 // search. Tap while the Enter widget still offers the bicycle.
 const shown=await enter.evaluate(button=>{
  (window as any).__game.turnPlayer(-Math.PI/2);
  const art=button.querySelector<HTMLElement>('.widget-art')!.dataset.art;
  for(const type of ['pointerdown','pointerup'])button.dispatchEvent(new PointerEvent(type,{
   pointerType:'touch',pointerId:51,bubbles:true
  }));
  return art;
 });
 expect(shown).toBe('hud_bicycle');
 await page.waitForFunction(()=>{
  const g=(window as any).__game;
  return !!g.bikeApproach()||g.carEntry().active||g.bikeMount().active;
 },undefined,{timeout:3000});
 expect(await page.evaluate(()=>(window as any).__game.carEntry().active)).toBe(false);
 await page.waitForFunction(()=>(window as any).__game.bikeMount().phase==='mount',undefined,{timeout:5000});
 // Even if the script removes this bike from the search during the clip,
 // another tap must not begin a competing walk to one of the cars.
 await page.evaluate(handle=>{
  const g=(window as any).__game;
  g.missionForProfiling().runtime.world.setVehicleIsConsideredByPlayer(handle,false);
 },ids.bike);
 await expect(enter.locator('.widget-art')).toHaveAttribute('data-art','hud_bicycle');
 await enter.tap();
 await page.waitForFunction(handle=>{
  const g=(window as any).__game;
  return g.fleet().occupiedBike===g.missionForProfiling().vehicles.entity(handle);
 },ids.bike,{timeout:9000});
 expect(art).toBe('hud_bicycle');
 expect(await page.evaluate(()=>(window as any).__game.carEntry().active)).toBe(false);
});

test('the drop icon takes priority over nearby rides while a jetpack is worn',async({page})=>{
 test.setTimeout(100000);
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).tap({timeout:60000});
 await endStoryMission(page);
 await page.waitForFunction(()=>{
  const g=(window as any).__game;
  return g.sim.player.grounded&&g.state().fadeAlpha===0;
 });
 await page.evaluate(async()=>{
  const g=(window as any).__game,x=2475,z=1660,y=g.groundAt(x,z,20);
  g.placePlayer(x,y+.05,z);
  for(const car of g.fleet().cars)car.consideredByPlayer=false;
  await g.fleet().spawnBike(481,x+2,z,0,y);
 });
 const enter=page.getByRole('button',{name:'Enter',exact:true});
 await expect(enter.locator('.widget-art')).toHaveAttribute('data-art','hud_bicycle');
 await page.evaluate(()=>{(window as any).__game.sim.startJetPack();});
 await expect(enter.locator('.widget-art')).toHaveAttribute('data-art','hud_drop_jetpack');
 await enter.tap();
 await expect.poll(()=>page.evaluate(()=>!!(window as any).__game.sim.jetPack)).toBe(false);
 await expect(enter.locator('.widget-art')).toHaveAttribute('data-art','hud_bicycle');
});
