import {test,expect,type Page} from '@playwright/test';

async function startInGanton(page:Page){
 await page.addInitScript(()=>{localStorage.setItem('web-gta.progress.v1',JSON.stringify({version:1,money:0,savedLocation:{x:2495,y:-1680,z:13.3,heading:1,timeMinutes:720}}));});
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await page.waitForFunction(()=>(window as any).__game?.state()?.player?.grounded===true,undefined,{timeout:60000});
 await expect(page.locator('.screen-fade')).toHaveCSS('opacity','0',{timeout:30000});
 // MAIN clears crime state during setup.
 await page.waitForFunction(()=>((window as any).__game.missionForProfiling()?.runtime.active.length??0)>2,undefined,{timeout:60000});
}

const nativeAudio=(page:Page)=>page.evaluate(()=>(window as any).__game.state().audio.native);
/** The police scanner: a crime that raises CJ's wanted level is reported. At Grove Street, on foot, the first list is an
 * opening, the crime's ten-code, "central" and Ganton (banks 150, 151, 149 and 147 of the SCRIPT pack, fetched as
 * they are asked for), then "suspect last seen" ... "on foot"; it is heard, and runs to its end. A saved game starts
 * him there, past the opening's ride, whose widescreen bars would hold any report back. */
test('a crime that raises the wanted level is reported over the police scanner',async({page})=>{
 test.setTimeout(180000);
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 const fetched:string[]=[];page.on('request',r=>{const u=r.url();if(u.includes('/play/audio/script/'))fetched.push(u.split('/play/audio/script/')[1]);});
 await startInGanton(page);
 const native=()=>nativeAudio(page);
 await expect.poll(async()=>(await native())?.banks?.slots?.length??0,{timeout:30000}).toBeGreaterThan(0);
 // CRIME_DESTROY_VEHICLE's 70 chaos is a star; unseen by the police, it is queued and reported 500 ms on.
 await page.evaluate(()=>(window as any).__game.crime(20));
 await expect.poll(async()=>await page.evaluate(()=>(window as any).__game.state().wanted.level),{timeout:15000}).toBe(1);
 await expect.poll(async()=>(await native()).scanner.state,{timeout:5000}).toBeGreaterThan(0);
 const scanner=(await native()).scanner;
 expect(scanner.first.map(([bank]:number[])=>bank)).toEqual([150,151,-1,149,147]);
 expect(scanner.first.slice(3)).toEqual([[149,0],[147,51]]);
 expect(scanner.second).toEqual([[150,7],[-1,-1],[-1,-1],[-1,-1],[150,4]]);
 await expect.poll(async()=>(await native()).scanner.state,{timeout:20000}).toBe(7);
 expect(new Set(fetched)).toEqual(new Set(['script.json','bank-150.bin','bank-151.bin','bank-149.bin','bank-147.bin']));
 await expect.poll(async()=>(await page.evaluate(()=>(window as any).__game.state().audio)).rms,{timeout:5000}).toBeGreaterThan(.0005);
 await expect.poll(async()=>(await native()).scanner.reportsPlayed,{timeout:30000}).toBe(1);
 expect((await native()).scanner.state).toBe(0);
 expect(errors).toEqual([]);
});

for(const {seat,paintjob,colourSound} of [
 {seat:'driver',paintjob:0,colourSound:4},
 {seat:'passenger',paintjob:-1,colourSound:12},
] as const)test(`the scanner describes the ${seat}'s vehicle and its ${paintjob===0?'paint job':'primary color'}`,async({page})=>{
 test.setTimeout(90000);
 const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 await startInGanton(page);
 const handle=await page.evaluate(()=>(window as any).__game.missionForProfiling().vehicles.create(560,{x:2500,y:-1673,z:-100},0));
 await page.waitForFunction(handle=>{
  const {vehicles}=(window as any).__game.missionForProfiling();
  return !!vehicles.entity(handle)&&vehicles.positionOf(handle).z>-50;
 },handle);
 await page.evaluate(({handle,seat,paintjob})=>{
  const game=(window as any).__game,mission=game.missionForProfiling(),world=mission.runtime.world;
  const fleet=game.fleet(),car=mission.vehicles.entity(handle);
  fleet.setRemap(car,0);
  if(paintjob<0){fleet.setRemap(car,-1);fleet.paintCar(car,[3]);}
  if(seat==='driver')world.warpPedIntoCar(1,handle);
  else world.warpPedIntoCarAsPassenger(1,handle,0);
 },{handle,seat,paintjob});
 await expect.poll(()=>page.evaluate(()=>(window as any).__game.missionForProfiling().runtime.world.pedVehicle(1))).toBe(handle);
 const colorBank=seat==='driver'?page.waitForResponse('**/play/audio/script/bank-148.bin',{timeout:20000}):undefined;
 await page.evaluate(()=>(window as any).__game.crime(20));
 await expect.poll(async()=>(await nativeAudio(page)).scanner.state,{timeout:5000}).toBeGreaterThan(0);
 expect((await nativeAudio(page)).scanner.second).toEqual([[150,7],[150,1],[-1,-1],[148,colourSound],[152,1]]);
 if(colorBank){
  expect((await colorBank).ok()).toBe(true);
  await expect.poll(async()=>(await nativeAudio(page)).scanner.reportsPlayed,{timeout:20000}).toBe(1);
 }
 expect(errors).toEqual([]);
});
