import {test,expect} from '@playwright/test';
import {endStoryMission} from './freeRoam';
/** CAutomobile::VehicleDamage: a car another vehicle crashes into keeps it as m_pLastDamageEntity, by
 * WEAPON_RAMMEDBYCAR. HAS_CAR_BEEN_DAMAGED_BY_CAR names it, HAS_CAR_BEEN_DAMAGED_BY_CHAR does not name the player,
 * and CLEAR_CAR_LAST_DAMAGE_ENTITY forgets it. */
test('a script car rammed by another knows which car hit it',async({page})=>{
 test.setTimeout(240000);
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await page.waitForFunction(()=>(window as any).__game?.state()?.player?.grounded===true,undefined,{timeout:60000});
 await expect.poll(async()=>await page.evaluate(()=>(window as any).__game.missionForProfiling()?.snapshot()?.started??false),{timeout:60000}).toBe(true);
 await endStoryMission(page);
 // Put the two cars on a clear platform above Grove Street, away from dynamic fences.
 const made=await page.evaluate(async()=>{
  const dependency='/tests/fixtures/native-render-dependencies.ts';
  const {RAPIER}=await import(/* @vite-ignore */ dependency) as typeof import('../fixtures/native-render-dependencies');
  const game=(window as any).__game,m=game.missionForProfiling(),p=game.state().player.position;
  const ground=p.y+20;
  game.sim.world.createCollider(RAPIER.ColliderDesc.cuboid(18,.5,5).setTranslation(p.x+8,ground-.5,p.z));
  const struck=m.vehicles.create(400,{x:p.x+8,y:-p.z,z:ground},90),rammer=m.vehicles.create(400,{x:p.x+16,y:-p.z,z:ground},90);
  return {struck,rammer};
 });
 await page.waitForFunction(({struck,rammer})=>{
  const m=(window as any).__game.missionForProfiling();
  return [struck,rammer].every(handle=>m.vehicles.entity(handle)?.car.body.isEnabled());
 },made,{timeout:45000});
 const world=(fn:string,...args:number[])=>page.evaluate(({fn,args})=>(window as any).__game.missionForProfiling().runtime.world[fn](...args),{fn,args});
 expect(await world('vehicleLastWeaponDamage',made.struck)).toBe(-1);
 expect(await world('vehicleWasDamagedByVehicle',made.struck,made.rammer)).toBe(false);
 // The rammer goes at the struck car at 15 m/s, west (browser -x).
 await page.evaluate(({rammer})=>{const car=(window as any).__game.missionForProfiling().vehicles.entity(rammer);car.car.body.setLinvel({x:-15,y:0,z:0},true);},made);
 await expect.poll(()=>world('vehicleWasDamagedByVehicle',made.struck,made.rammer),{timeout:10000}).toBe(true);
 expect(await world('vehicleLastWeaponDamage',made.struck)).toBe(49);
 expect(await world('vehicleWasDamagedByVehicle',made.struck,-1)).toBe(true);
 expect(await world('vehicleWasDamagedByPed',made.struck,-1)).toBe(false);
 expect(await world('vehicleWasDamagedByPed',made.struck,1)).toBe(false);
 await world('clearVehicleLastDamageEntity',made.struck);
 expect(await world('vehicleWasDamagedByVehicle',made.struck,made.rammer)).toBe(false);
 expect(await world('vehicleWasDamagedByVehicle',made.struck,-1)).toBe(false);
 // The weapon stays until CLEAR_CAR_LAST_WEAPON_DAMAGE.
 expect(await world('vehicleLastWeaponDamage',made.struck)).toBe(49);
 await world('clearCarLastWeaponDamage',made.struck);
 expect(await world('vehicleLastWeaponDamage',made.struck)).toBe(-1);
 expect(errors).toEqual([]);
});
