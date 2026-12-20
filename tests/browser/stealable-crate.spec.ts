import {test,expect,type Page} from '@playwright/test';
import {endStoryMission} from './freeRoam';

const state=(page:Page)=>page.evaluate(()=>(window as any).__game.state());
const crate=(page:Page,handle:number)=>page.evaluate(h=>{const g=(window as any).__game,o=g.missionForProfiling().runtime.game.objects.at(h);
 const lighting=g.scriptObjectViews()?.views.get(h)?.ambient,p=g.render().lighting.nativeWorldAmbient;
 return {held:!!o.heldBy,position:{...o.position},contact:o.contactSurfaceBrightness,direct:lighting?.directMultiplier.value,worldAmbient:p};
},handle);
const setClock=(page:Page,hour:number)=>page.evaluate(hour=>{
 const g=(window as any).__game;g.sim.timeMinutes=hour*60;g.missionForProfiling().runtime.game.clock.setGameClock(hour,0,0,g.gameTimeMs());
},hour);

// SET_OBJECT_AS_STEALABLE (GUNS1's crates): on foot the enter/exit button lifts a stealable object in front of CJ and
// he carries it (IS_CHAR_HOLDING_OBJECT); the button again sets it down before him (AUTHORED: FindObjectToSteal is
// unreversed). The clips are CTaskSimpleHoldEntity's: LIFTUP for a crate on the ground, CRRY_PRTIAL over his walk while
// he carries it, PUTDWN, with the crate leaving his hands at m_fPutDownHeightZ.
test('CJ picks up a stealable crate with the enter/exit button and sets it down again',async({page})=>{
 test.setTimeout(240000);
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:90000});
 await endStoryMission(page);
 await expect.poll(async()=>(await state(page)).player.grounded,{timeout:60000}).toBe(true);
 await setClock(page,12);
 // The ped catalog the clips come from is in.
 await expect.poll(async()=>page.evaluate(async()=>!!(await (window as any).__game.pedestrians().scriptAnimation('PED','IDLE_stance'))),{timeout:60000,intervals:[500]}).toBe(true);
 // GUNS1's DB_AMMO a unit in front of CJ, on the ground, stealable.
 const handle=await page.evaluate(()=>{const g=(window as any).__game,m=g.missionForProfiling(),p=g.sim.player.position,h=g.sim.player.heading;
  const x=p.x+Math.sin(h)*1.1,z=p.z+Math.cos(h)*1.1,ground=g.groundAt(x,z,p.y+2)??p.y;
  const o=m.runtime.game.objects.create('DB_AMMO',{x,y:-z,z:ground},{missionCleanup:false});m.adapterRef.setObjectAsStealable(o.handle,true);return o.handle;});
 // Drawn: its model and collision are in.
 await expect.poll(()=>page.evaluate(h=>!!(window as any).__game.scriptObjectViews()?.groupFor(h),handle),{timeout:60000}).toBe(true);
 await expect.poll(async()=>(await crate(page,handle)).contact).toBe(0.2666666805744171);
 const before=await crate(page,handle);expect(before.held).toBe(false);
 await page.locator('canvas.world').click({position:{x:400,y:300}});
 await page.keyboard.press('KeyF');
 await expect.poll(async()=>(await crate(page,handle)).held,{timeout:10000}).toBe(true);
 const view=()=>page.evaluate(()=>{const v=(window as any).__game.render().nativeCharacter;return {reaction:v?.reactionName??null,carry:v?.carryPoseName??null};});
 await expect.poll(async()=>(await view()).reaction,{timeout:10000}).toBe('liftup');
 await expect.poll(async()=>(await view()).carry,{timeout:10000}).toBe('crry_prtial');
 // Carried before his chest, above where it lay.
 await page.waitForTimeout(800);
 const carried=await crate(page,handle);expect(carried.position.z).toBeGreaterThan(before.position.z+.5);
 expect(carried.contact).toBe(before.contact);
 await setClock(page,23);
 await expect.poll(async()=>(await crate(page,handle)).contact).toBe(0.13333334028720856);
 const night=await crate(page,handle),[red,green,blue]=night.worldAmbient;
 expect(night.direct).toBeCloseTo(((red+green+blue)/3+night.contact)*.95+.05,6);
 expect((await state(page)).carEntry.phase??null).toBeNull();
 await page.evaluate(()=>{const g=(window as any).__game;g.render().yaw=g.sim.player.heading+Math.PI*.6;});await page.waitForTimeout(600);
 await page.screenshot({path:'artifacts/stealable-crate.png'});
 await expect.poll(async()=>(await view()).reaction,{timeout:10000}).not.toBe('liftup');
 await page.keyboard.press('KeyF');
 await expect.poll(async()=>(await view()).reaction,{timeout:10000}).toBe('putdwn');
 expect((await view()).carry).toBeNull();
 await expect.poll(async()=>(await crate(page,handle)).held,{timeout:10000}).toBe(false);
 const down=await crate(page,handle);expect(down.position.z).toBeLessThan(carried.position.z);
 expect(down.contact).toBe(night.contact);
 expect(errors).toEqual([]);
});

test.describe('touch with no active tutorial',()=>{
 test.use({hasTouch:true,viewport:{width:667,height:375}});
 test('the enter button offers a nearby crate and stays available to put it down',async({page})=>{
  test.setTimeout(120000);
  await page.goto('/?touch=1');
  await page.getByRole('button',{name:'Explore San Andreas',exact:true}).tap({timeout:60000});
  await endStoryMission(page);
  await expect.poll(async()=>(await state(page)).player.grounded,{timeout:45000}).toBe(true);
  const handle=await page.evaluate(()=>{
   const g=(window as any).__game,m=g.missionForProfiling(),p=g.sim.player.position,h=g.sim.player.heading;
   const x=p.x+Math.sin(h)*1.1,z=p.z+Math.cos(h)*1.1;
   const o=m.runtime.game.objects.create('DB_AMMO',{x,y:-z,z:g.groundAt(x,z,p.y+2)??p.y},{missionCleanup:false});
   m.adapterRef.setObjectAsStealable(o.handle,true);
   return o.handle;
  });
  const enter=page.getByRole('button',{name:'Enter',exact:true});
  await expect(enter).toHaveAttribute('aria-description','Pick up',{timeout:8000});
  await enter.tap();
  await expect.poll(async()=>(await crate(page,handle)).held).toBe(true);
  await expect(enter).toHaveAttribute('aria-description','Put down');
  await expect.poll(()=>page.evaluate(()=>(window as any).__game.render().nativeCharacter.reactionName!=='liftup')).toBe(true);
  await enter.tap();
  await expect.poll(async()=>(await crate(page,handle)).held).toBe(false);
  expect((await state(page)).carEntry.phase??null).toBeNull();
 });
});
