import {test,expect,type Page} from '@playwright/test';
import {endStoryMission} from './freeRoam';

const state=(page:Page)=>page.evaluate(()=>(window as any).__game.state());
const car=(page:Page,handle:number)=>page.evaluate(handle=>{const c=(window as any).__game.missionForProfiling().vehicles.entity(handle);if(!c)return undefined;const t=c.car.body.translation();return {x:t.x,z:t.z,broken:c.engineBroken,running:c.engineRunning,wheels:c.wheelsOnGround};},handle);

// SET_CAR_ENGINE_BROKEN (the iOS handler; valet.scm uses it): CJ can get in, but the engine stays off and the car
// does not drive (CAutomobile::ProcessControlInputs: no gas, a 0.05 brake). Before, the command had no handler and the
// script gave up.
test('a car whose engine a script broke will not drive',async({page})=>{
 test.setTimeout(300000);
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:90000});
 await endStoryMission(page);
 await expect.poll(async()=>(await state(page)).player.grounded,{timeout:60000}).toBe(true);
 await expect.poll(()=>page.evaluate(()=>!!(window as any).__game.fleet()),{timeout:60000}).toBe(true);
 await page.evaluate(()=>{(window as any).__game.missionForProfiling().runtime.world.setPedCoordinatesNoOffset(1,1823.2,-1858.1,12.55);});
 await expect.poll(async()=>{const s=await state(page);return !s.terrainHold&&s.player.grounded&&s.player.health>0;},{timeout:120000}).toBe(true);
 const handle=await page.evaluate(()=>{
  const g=(window as any).__game,m=g.missionForProfiling();
  return m.vehicles.create(400,{x:1825.5,y:-1858.1,z:g.groundAt(1825.5,1858.1,20)},0);
 });
 await expect.poll(async()=>(await car(page,handle))?.wheels,{timeout:60000}).toBe(4);
 await page.evaluate(handle=>{
  const g=(window as any).__game,m=g.missionForProfiling();
  m.runtime.world.setVehicleEngineBroken(handle,true);
  g.carEntry().enter(m.vehicles.entity(handle));
 },handle);
 await page.locator('canvas.world').focus();
 await expect.poll(async()=>(await state(page)).carEntry.phase,{timeout:60000}).toBe('seated');
 const before=(await car(page,handle))!;expect(before).toMatchObject({broken:true,running:false});
 await page.keyboard.down('KeyW');await page.waitForTimeout(2500);
 const held=(await car(page,handle))!;await page.keyboard.up('KeyW');
 expect(Math.hypot(held.x-before.x,held.z-before.z)).toBeLessThan(.5);expect(held.running).toBe(false);
 // Repairing the engine does not switch it on. The occupied car still obeys the script's engine switch.
 await page.evaluate(handle=>{const world=(window as any).__game.missionForProfiling().runtime.world;world.setVehicleEngineBroken(handle,false);world.setVehicleEngineOn(handle,false);},handle);
 await page.keyboard.down('KeyW');
 try{await page.waitForTimeout(1700);}finally{await page.keyboard.up('KeyW');}
 const switchedOff=(await car(page,handle))!;
 expect(switchedOff).toMatchObject({broken:false,running:false});
 expect(Math.hypot(switchedOff.x-held.x,switchedOff.z-held.z)).toBeLessThan(.5);
 await page.evaluate(handle=>(window as any).__game.missionForProfiling().runtime.world.setVehicleEngineOn(handle,true),handle);
 await page.keyboard.down('KeyW');await page.waitForTimeout(2500);
 const driven=(await car(page,handle))!;await page.keyboard.up('KeyW');
 expect(Math.hypot(driven.x-held.x,driven.z-held.z)).toBeGreaterThan(2);
 expect(errors).toEqual([]);
});
