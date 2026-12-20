import {test,expect} from '@playwright/test';
import {endStoryMission} from './freeRoam';

test('MUSIC1 dancers stow their weapon before it loads and can draw it later',async({page})=>{
 test.setTimeout(90000);
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click();
 await endStoryMission(page);
 const h=await page.evaluate(()=>{
  const g=(window as any).__game,p=g.sim.player.position;
  return g.missionForProfiling().peds.create(24,22,{x:p.x+5,y:-p.z,z:p.y});
 });
 await page.waitForFunction(h=>(window as any).__game.missionForProfiling().peds.entity(h)?.view!==undefined,h);
 const state=await page.evaluate(async h=>{
  const g=(window as any).__game,m=g.missionForProfiling(),w=m.runtime.world;
  w.givePedWeapon(h,22,15);
  await g.pedestrians().loadHeldWeapon(22);
  w.givePedWeapon(h,29,99999);
  w.setPedCurrentWeapon(h,0);
  await g.pedestrians().loadHeldWeapon(29);
  w.setPedAmmo(h,29,33);
  w.addAmmoToPed(h,29,4);
  w.setPedCurrentWeapon(h,22);
  return [w.pedActiveWeapon(h).type,w.pedHasWeapon(h,29),w.pedWeaponAmmo(h,29),!!m.peds.entity(h).gun];
 },h);
 expect(state).toEqual([0,true,37,false]);
 await page.evaluate(h=>(window as any).__game.missionForProfiling().runtime.world.setPedCurrentWeapon(h,29),h);
 await page.waitForFunction(h=>(window as any).__game.missionForProfiling().peds.entity(h)?.gun?.root.visible,h);
 const after=await page.evaluate(h=>{
  const m=(window as any).__game.missionForProfiling(),w=m.runtime.world;
  const drawn=[w.pedActiveWeapon(h).type,w.pedWeaponAmmo(h,29)];
  w.setPedCurrentWeapon(h,0);
  w.removeWeaponFromPed(h,29);
  w.setPedCurrentWeapon(h,29);
  return [...drawn,w.pedActiveWeapon(h).type,w.pedHasWeapon(h,29),!!m.peds.entity(h).gun];
 },h);
 expect(after).toEqual([29,37,0,false,false]);
});
