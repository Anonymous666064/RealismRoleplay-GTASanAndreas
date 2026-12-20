import {test,expect} from '@playwright/test';
import {endStoryMission} from './freeRoam';

/** CJ into the car the hooks placed (the starter car), then its horn and a 12 m/s launch. */
const seatAndLaunch=()=>{
 const g=(window as any).__game,cars=[...g.fleet().cars] as any[],at=(c:any)=>{const p=c.car.body.translation();return Math.hypot(p.x-2491,p.z-1680);};
 g.carEntry().warpIn(cars.sort((a,b)=>at(a)-at(b))[0]);g.setHorn(100);g.launchCar(12);
};

test('a ped in the path of a honking car steps or dives out of the way',async({page})=>{
 test.setTimeout(120000);const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:90000});
 await endStoryMission(page);
 const state=()=>page.evaluate(()=>(window as any).__game.state());
 await expect.poll(async()=>(await state()).player.grounded).toBe(true);
 await expect.poll(async()=>(await state()).pedestrians?.ready,{timeout:30000}).toBe(true);
 // The car hooks move the car nearest CJ, so he stands off to the side, nearer this car than the script's parked ones.
 await page.evaluate(()=>(window as any).__game.placePlayer(2480,12.6,1676));
 await page.evaluate(()=>(window as any).__game.placeCar(2491,13.3,1680,0));
 // Street civilians arrive once the popcycle targets and the zone roster exist; the debug ped is one of them.
 await expect.poll(async()=>(await state()).pedestrians.people.some((p:any)=>!p.officer&&p.health>0),{timeout:60000}).toBe(true);
 const id=await page.evaluate(()=>(window as any).__game.placePed(2491,12.55,1669));
 await page.waitForTimeout(500);
 const start=(await state()).pedestrians.people.find((p:any)=>p.id===id).position;
 // CJ drives the car at the ped with its horn going: nine in ten frames an unwarned ped would stay put. Only a
 // vehicle the player or the AI drives warns the peds in its path (SlowCarDownForPedsSectorList), not an empty one.
 await page.evaluate(seatAndLaunch);
 const seen:string[]=[];let lateralTravel=0;
 for(let i=0;i<40;i++){
  const ped=(await state()).pedestrians.people.find((p:any)=>p.id===id);
  if(ped?.evade&&seen.at(-1)!==ped.evade)seen.push(ped.evade);
  if(ped)lateralTravel=Math.max(lateralTravel,Math.abs(ped.position.x-start.x));
  await page.waitForTimeout(50);
 }
 expect(seen.length,JSON.stringify(seen)).toBeGreaterThan(0);
 // CTaskComplexEvasiveStep or CTaskComplexEvasiveDiveAndGetUp: turn first, then the move.
 expect(seen[0]).toMatch(/^(step|dive):/);expect(seen.some(s=>s.endsWith(':move'))).toBe(true);
 // Measure leaving the lane before the car and camera pass the civilian.
 expect(lateralTravel).toBeGreaterThan(.6);
 expect(errors).toEqual([]);
});

test('a beat cop in the path of a honking car gets out of the way too',async({page})=>{
 test.setTimeout(120000);const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:90000});
 await endStoryMission(page);
 const state=()=>page.evaluate(()=>(window as any).__game.state());
 await expect.poll(async()=>(await state()).player.grounded).toBe(true);
 await expect.poll(async()=>(await state()).pedestrians?.ready,{timeout:30000}).toBe(true);
 await page.evaluate(()=>(window as any).__game.placePlayer(2480,12.6,1676));
 await page.evaluate(()=>(window as any).__game.placeCar(2491,13.3,1680,0));
 // CEventPotentialGetRunOver::AffectsPed asks only for a live ped out of a vehicle: an officer answers it as well.
 expect(await page.evaluate(()=>(window as any).__game.placeCop(2491,12.55,1669))).toBe(true);
 const cop=async()=>(await state()).pedestrians.people.filter((p:any)=>p.officer&&p.health>0).sort((a:any,b:any)=>Math.hypot(a.position.x-2491,a.position.z-1669)-Math.hypot(b.position.x-2491,b.position.z-1669))[0];
 await expect.poll(async()=>{const c=await cop();return c?Math.hypot(c.position.x-2491,c.position.z-1669):99;},{timeout:20000}).toBeLessThan(1.5);
 const id=(await cop()).id;
 await page.evaluate(seatAndLaunch);
 const seen:string[]=[];
 for(let i=0;i<40;i++){
  const ped=(await state()).pedestrians.people.find((p:any)=>p.id===id);
  if(ped?.evade&&seen.at(-1)!==ped.evade)seen.push(ped.evade);
  await page.waitForTimeout(50);
 }
 expect(seen.length,JSON.stringify(seen)).toBeGreaterThan(0);
 expect(seen[0]).toMatch(/^(step|dive):/);
 expect(errors).toEqual([]);
});

test('a ped fighting CJ at the roadside still gets out of a car\'s way',async({page})=>{
 test.setTimeout(120000);const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:90000});
 await endStoryMission(page);
 const state=()=>page.evaluate(()=>(window as any).__game.state());
 await expect.poll(async()=>(await state()).player.grounded).toBe(true);
 await expect.poll(async()=>(await state()).pedestrians?.ready,{timeout:30000}).toBe(true);
 await page.evaluate(()=>(window as any).__game.placePlayer(2489.2,12.6,1669));
 await page.evaluate(()=>(window as any).__game.placeCar(2491,13.3,1680,0));
 await expect.poll(async()=>(await state()).pedestrians.people.some((p:any)=>!p.officer&&p.health>0),{timeout:60000}).toBe(true);
 const id=await page.evaluate(()=>(window as any).__game.placePed(2491,12.55,1669));
 // CEventPotentialGetRunOver (51) outranks the hated sighting's kill task (26): the fight does not keep him in the lane.
 await page.evaluate(async id=>{
  const path='/src/ped/nativeDecisionMaker.ts', {EVENT}=await import(/* @vite-ignore */ path);
  const p=(window as any).__game.pedestrians().people.find((q:any)=>q.id===id);
  p.retaliate=60;p.foe=undefined;p.event={type:EVENT.acquaintancePedHate};
 },id);
 await page.waitForTimeout(300);
 await page.evaluate(seatAndLaunch);
 const seen:string[]=[];
 for(let i=0;i<40;i++){
  const ped=(await state()).pedestrians.people.find((p:any)=>p.id===id);
  if(ped?.evade&&seen.at(-1)!==ped.evade)seen.push(ped.evade);
  await page.waitForTimeout(50);
 }
 expect(seen.length,JSON.stringify(seen)).toBeGreaterThan(0);
 expect(errors).toEqual([]);
});
