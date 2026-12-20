import {test,expect} from '@playwright/test';
import {endStoryMission} from './freeRoam';

test('an attached player fires from a collision-disabled body and SYN6’s targeting flag exposes its carrier to those shots',async({page})=>{
 test.setTimeout(180000);const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:120000});await page.waitForFunction(()=>(window as any).__game?.state()?.player?.grounded===true,undefined,{timeout:90000});await endStoryMission(page);
 const car=await page.evaluate(()=>{const g=(window as any).__game,m=g.missionForProfiling();m.runtime.world.setPlayerControl(0,true);return m.vehicles.create(400,{x:2490,y:-1668,z:18},0);});await page.waitForFunction(h=>!!(window as any).__game.missionForProfiling().vehicles.entity(h),car,{timeout:60000});
 const ped=await page.evaluate(car=>{const g=(window as any).__game,m=g.missionForProfiling(),w=m.runtime.world,p=w.vehiclePosition(car);w.freezeVehiclePosition(car,true);w.attachPedToCar(1,car,{x:0,y:0,z:-.4},0,Math.PI*2,22);return m.peds.create(4,'MALE01',{x:p.x+12,y:p.y,z:p.z-1});},car);await page.waitForFunction(h=>!!(window as any).__game.missionForProfiling().peds.entity(h),ped,{timeout:60000});
 await page.evaluate(h=>{const g=(window as any).__game,m=g.missionForProfiling();m.runtime.world.freezePedPosition(h,true);m.peds.setHealth(h,1000);},ped);
 await page.waitForFunction(h=>{const p=(window as any).__game.missionForProfiling().peds.entity(h);return p?.view.hasHitSpheres&&!p.collisionWait;},ped);
 const ammo=()=>page.evaluate(()=>{const a=(window as any).__game.weapons().inventory.ammo.get(22);return a.clip+a.reserve;});const beforeInput=await ammo();await page.keyboard.down('ControlLeft');await page.waitForTimeout(250);await page.keyboard.up('ControlLeft');expect(await ammo()).toBeLessThan(beforeInput);
 const shot=()=>page.evaluate(({ped,car})=>{
  const g=(window as any).__game,m=g.missionForProfiling(),p=m.peds.entity(ped),c=m.vehicles.entity(car),w=g.weapons(),at=p.view.bonePosition(3),before=p.health,carBefore=c.health;
  // Keep the traced direction fixed so the carrier flag, not handgun spread, decides the result.
  const spread=w.aimSpread;
  w.aimSpread=(aim:unknown)=>aim;w.inventory.cooldown=0;
  try{
   const fired=g.fireAt(at.x,at.y,at.z);
   return {fired,damage:before-p.health,carDamage:carBefore-c.health,collider:g.sim.playerCollider.isEnabled(),ignored:w.instantHitIgnoredBody?.()?.handle??null,body:c.car.body.handle};
  }finally{w.aimSpread=spread;}
 },{ped,car});
 const clear=await shot();expect(clear.fired).toBe(true);expect(clear.collider).toBe(false);expect(clear.ignored).toBe(clear.body);expect(clear.damage).toBeGreaterThan(0);expect(clear.carDamage).toBe(0);
 await page.evaluate(async car=>{
  const path='/src/assets/scm.ts',{readScmHeader,decodeScmInstructions}=await import(/* @vite-ignore */ path),g=(window as any).__game,m=g.missionForProfiling(),bytes=new Uint8Array(await(await fetch('/play/world/files/scripts/main.scm')).arrayBuffer()),block=readScmHeader(bytes).missions[62],site=decodeScmInstructions(bytes,block.start,block.end).find((i:any)=>i.offset===1637887),code=new Uint8Array(site.end-site.offset+2);code.set(bytes.subarray(site.offset,site.end));code.set([0x4e,0],site.end-site.offset);const slot=m.runtime.start(0,[],{space:code,mission:true});slot.thread.usesMissionCleanup=false;slot.thread.locals.setInt32(149*4,car,true);slot.thread.run(g.gameTimeMs(),100,1);
 },car);
 const blocked=await shot();expect(blocked.fired).toBe(true);expect(blocked.ignored).toBeNull();expect(blocked.damage).toBe(0);expect(blocked.carDamage).toBeGreaterThan(0);
 await page.evaluate(car=>(window as any).__game.missionForProfiling().runtime.world.setVehicleCanBeTargetted(car,false),car);const again=await shot();expect(again).toMatchObject({fired:true,ignored:again.body,carDamage:0});expect(again.damage).toBeGreaterThan(0);
 const end=await page.evaluate(()=>{const m=(window as any).__game.missionForProfiling();m.runtime.world.detachPedFromCar(1);return {skipped:m.snapshot().skipped,gaveUp:m.snapshot().gaveUp};});expect(end).toEqual({skipped:[],gaveUp:[]});expect(errors).toEqual([]);
});
