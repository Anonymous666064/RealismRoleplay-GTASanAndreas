import {test,expect} from '@playwright/test';
/** INTRO starts CJ with fists only and its REMOVE_ALL_CHAR_WEAPONS leaves him that way. */
test('a new game starts unarmed and INTRO clears weapons normally',async({page})=>{
 test.setTimeout(240000);const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:120000});
 const loadout=()=>page.evaluate(()=>{const g=(window as any).__game,inv=g.weapons().inventory;
  return {owned:[...inv.owned].sort((a,b)=>a-b),selected:inv.selected,armour:g.state().player.armour};});
 const start=await loadout();
 expect(start).toEqual({owned:[0],selected:0,armour:0});
 await expect.poll(()=>page.evaluate(()=>(window as any).__game.missionForProfiling()?.runtime.active.some((a:any)=>a.thread.base>0&&a.thread.name==='INTRO')??false),{timeout:90000}).toBe(true);
 // INTRO's clear-out, run from the INTRO thread as the script runs it.
 await page.evaluate(()=>{const r=(window as any).__game.missionForProfiling().runtime,intro=r.active.find((a:any)=>a.thread.name==='INTRO').thread;
  const previous=r.currentThread;r.currentThread=intro;try{r.world.removeAllPedWeapons(1);}finally{r.currentThread=previous;}});
 expect(await loadout()).toEqual(start);
 // The script can grant and remove a weapon after the opening.
 await page.evaluate(()=>(window as any).__game.missionForProfiling().runtime.world.givePedWeapon(1,22,34));
 expect((await loadout()).owned).toEqual([0,22]);
 await page.evaluate(()=>(window as any).__game.missionForProfiling().runtime.world.removeAllPedWeapons(1));
 expect(await loadout()).toEqual(start);
 expect(errors).toEqual([]);
});

test('a checkpoint restores weapons earned before saving',async({page})=>{
 await page.addInitScript(()=>localStorage.setItem('web-gta.progress.v1',JSON.stringify({
  version:1,owned:[0,22],ammo:[[22,17,34]],selected:22,
  savedLocation:{x:2495,y:-1665,z:13.5,heading:0,timeMinutes:480},
 })));
 await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:120000});
 await expect(page.locator('.screen-fade')).toHaveCSS('opacity','0',{timeout:30000});
 const restored=await page.evaluate(()=>{const inv=(window as any).__game.weapons().inventory;return {
  owned:[...inv.owned].sort((a,b)=>a-b),selected:inv.selected,ammo:inv.ammo.get(22),
 };});
 expect(restored).toEqual({owned:[0,22],selected:22,ammo:{clip:17,reserve:34}});
});
