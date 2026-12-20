import {test,expect,type Page} from '@playwright/test';
import {endStoryMission} from './freeRoam';

async function seedQueensCheckpoint(page:Page){
 await page.addInitScript(()=>{
  if(!localStorage.getItem('web-gta.progress.v1'))localStorage.setItem('web-gta.progress.v1',JSON.stringify({
   version:1,money:0,cityUnlocked:3,savedLocation:{x:-2591,y:150,z:13.2,heading:Math.PI,timeMinutes:720},
  }));
 });
}

test('the zone name fades after its few seconds and the vehicle name shows on getting in',async({page})=>{
 test.setTimeout(120000);const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:90000});
 const state=()=>page.evaluate(()=>(window as any).__game.state());
 const zone=page.locator('.location'),vehicle=page.locator('.vehicle-name');
 // INTRO keeps zone names off (DISPLAY_ZONE_NAMES 0) until its end; free roam has them.
 await endStoryMission(page);
 // CHud::DrawAreaName: fade in, hold, fade out, then nothing.
 await expect(zone).toBeVisible({timeout:20000});
 // CPlaceName::Process: the smallest navigation zone at Grove Street is GAN1, whose GXT text is Ganton.
 await expect(zone).toHaveText('Ganton');
 expect(await zone.evaluate(e=>getComputedStyle(e).color)).toBe('rgb(172, 203, 241)');
 await expect(zone).toBeHidden({timeout:20000});
 await expect.poll(async()=>(await state()).player.grounded).toBe(true);
 // The Greenwood streams in after CJ lands; F does nothing until it is there.
 await expect.poll(async()=>(await state()).nativeCar!=null,{timeout:30000}).toBe(true);
 await page.keyboard.press('KeyF');
 await expect.poll(async()=>(await state()).nativeCar?.occupied,{timeout:15000}).toBe(true);
 // CHud::DrawVehicleName in HUD green, and no control prompt.
 await expect(vehicle).toBeVisible({timeout:5000});await expect(vehicle).toHaveText('Greenwood');
 expect(await vehicle.evaluate(e=>getComputedStyle(e).color)).toBe('rgb(54, 104, 44)');
 await expect(page.locator('.prompt')).not.toContainText('W/S drive');
 // DisplayRadioStationName: the station at the top centre in HUD gold for 2.5 s, again on tuning.
 const radio=page.locator('.radio-name');
 await expect(radio).toBeVisible();expect(await radio.evaluate(e=>getComputedStyle(e).color)).toBe('rgb(144, 98, 16)');
 const first=await radio.textContent();await expect(radio).toBeHidden({timeout:4000});
 await page.keyboard.press('KeyN');await expect(radio).toBeVisible();expect(await radio.textContent()).not.toBe(first);
 // The names are the GXT's FEA_R0 to FEA_R10 and FEA_NON: tuning round the dial reaches "RADIO OFF" and "K Rose".
 const seen=new Set<string>();for(let i=0;i<12;i++){await page.keyboard.press('KeyN');await page.waitForTimeout(60);seen.add((await radio.textContent())??'');}
 expect(seen.has('RADIO OFF'),JSON.stringify([...seen])).toBe(true);expect(seen.has('K Rose')).toBe(true);
 await expect(page.locator('.prompt')).not.toContainText('Radio ·');
 await expect(vehicle).toBeHidden({timeout:8000});
 expect(errors).toEqual([]);
});

test('a distant checkpoint shows its own neighborhood before normal zone transitions resume',async({page})=>{
 test.setTimeout(120000);
 const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 await seedQueensCheckpoint(page);
 await page.addInitScript(()=>{
  const titles:string[]=[];
  (window as any).__shownZoneTitles=titles;
  new MutationObserver(()=>{
   const hud=document.querySelector('.game-ui'),zone=hud?.querySelector<HTMLElement>('.location');
   if(!zone||zone.hidden||hud?.classList.contains('screen-faded'))return;
   const title=zone.textContent;
   if(title&&title!==titles.at(-1))titles.push(title);
  }).observe(document,{childList:true,subtree:true,attributes:true,attributeFilter:['class','hidden']});
 });
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:45000});
 await page.waitForFunction(()=>(window as any).__shownZoneTitles.length>0,undefined,{timeout:45000});
 expect(await page.evaluate(()=>(window as any).__shownZoneTitles[0])).toBe('Queens');
 const zone=page.locator('.location');
 await expect(zone).toHaveText('Queens');
 await expect(zone).toHaveCSS('opacity','1');
 await test.info().attach('checkpoint in Queens',{body:await page.screenshot(),contentType:'image/png'});

 await page.evaluate(()=>{
  const g=(window as any).__game,x=-2620,y=150,ground=g.groundAt(x,-y,30);
  if(ground===null)throw new Error('Expected ground in Ocean Flats');
  g.missionForProfiling().runtime.world.setPedCoordinatesNoOffset(1,x,y,ground);
 });
 await expect(zone).toHaveText('Ocean Flats',{timeout:12000});
 await expect(zone).toHaveCSS('opacity','1');
 await test.info().attach('transition to Ocean Flats',{body:await page.screenshot(),contentType:'image/png'});
 await expect(zone).toBeHidden({timeout:12000});
 expect(await page.evaluate(()=>(window as any).__shownZoneTitles)).toEqual(['Queens','Ocean Flats']);

 await page.evaluate(async()=>{
  const path='/src/engine/scmOpcodes.ts',{scmOpcode}=await import(/* @vite-ignore */ path);
  const g=(window as any).__game,runtime=g.missionForProfiling().runtime,code=new Uint8Array(13),view=new DataView(code.buffer);
  view.setUint16(0,scmOpcode('SET_AREA_NAME'),true);code[2]=9;code.set(new TextEncoder().encode('GAN'),3);
  view.setUint16(11,scmOpcode('TERMINATE_THIS_SCRIPT'),true);
  runtime.start(0,[],{space:code}).thread.run(g.gameTimeMs(),100,1);
 });
 await expect(zone).toBeVisible();
 await expect(zone).toHaveText('Ganton');
 await expect(zone).toHaveText('Ocean Flats',{timeout:12000});
 expect(errors).toEqual([]);
});

test('a scripted camera fade holds the area title opacity until the camera clears',async({page})=>{
 test.setTimeout(90000);
 const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 await seedQueensCheckpoint(page);
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click();
 const started=await page.waitForFunction(()=>{
  const g=(window as any).__game,m=g?.missionForProfiling(),zone=g?.hud().names.zone;
  if(!m||m.fade.value!==0||zone?.state!==2||zone.fadeTimer<150)return false;
  m.runtime.world.fade(900,0,g.gameTimeMs());
  return zone.fadeTimer;
 },undefined,{timeout:45000});
 const held=await started.jsonValue();
 const state=()=>page.evaluate(()=>{
  const g=(window as any).__game,m=g.missionForProfiling(),z=g.hud().names.zone;
  return {covered:m.fade.value===255,clear:m.fade.value===0&&!m.fade.fading,fadeTimer:z.fadeTimer,state:z.state};
 });
 await page.waitForFunction(()=>{
  const fade=(window as any).__game.missionForProfiling().fade;
  return fade.value>45&&fade.value<210;
 });
 expect(await state()).toMatchObject({covered:false,fadeTimer:held,state:2});
 const zone=page.locator('.location');
 await expect(zone).toHaveText('Queens');
 await expect.poll(state).toMatchObject({covered:true,fadeTimer:1000,state:3});
 await expect(zone).toHaveCSS('opacity','1');
 await test.info().attach('area title over a covered camera',{body:await page.screenshot(),contentType:'image/png'});

 await page.evaluate(()=>{const g=(window as any).__game;g.missionForProfiling().runtime.world.fade(450,1,g.gameTimeMs());});
 await expect.poll(state).toMatchObject({clear:true,state:3});
 await expect.poll(async()=>(await state()).fadeTimer).toBeLessThan(1000);
 await expect(zone).toBeHidden({timeout:5000});
 expect(errors).toEqual([]);
});

test('a station queued in a widescreen car scene does not follow the player onto a BMX',async({page})=>{
 test.setTimeout(90000);
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await endStoryMission(page);
 const ids=await page.evaluate(()=>{
  const m=(window as any).__game.missionForProfiling(),p=m.runtime.world.pedPosition(1);
  return {car:m.vehicles.create(404,{...p,x:p.x+4},0),bike:m.vehicles.create(481,{...p,x:p.x+8},0)};
 });
 await page.waitForFunction(({car,bike})=>{
  const g=(window as any).__game,m=g.missionForProfiling();
  return g.state().audio.native&&!!m.vehicles.entity(car)&&!!m.vehicles.entity(bike);
 },ids,{timeout:30000});
 const station=page.locator('.radio-name');
 const enter=(handle:number,widescreen:boolean)=>page.evaluate(({handle,widescreen})=>{
  const g=(window as any).__game,r=g.missionForProfiling().runtime;
  r.game.widescreenOn=widescreen;
  r.world.warpPedIntoCar(1,handle);
  return g.gameTimeMs();
 },{handle,widescreen});
 await enter(ids.car,true);
 await expect(station).toHaveText(/K-Jah West/i);
 await expect(station).toBeHidden();
 const at=await enter(ids.bike,false);
 await page.waitForFunction(({bike,at})=>{
  const g=(window as any).__game,r=g.missionForProfiling().runtime;
  return g.gameTimeMs()>at+300&&r.world.pedVehicle(1)===bike;
 },{bike:ids.bike,at});
 await expect(station).toBeHidden({timeout:300});
 await enter(ids.car,false);
 await expect(station).toBeVisible();
});
