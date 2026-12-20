import {test,expect} from '@playwright/test';
import {endStoryMission,stageGroveStreet} from './freeRoam';
/** CTaskComplexJump replaces CTaskSimplePlayerOnFoot from the launch to the landing: the aim button pressed mid-jump
 * neither cuts the jump short nor fires until CJ is back on his feet. */
test('aiming and firing wait for the jump to land',async({page})=>{
 test.setTimeout(240000);const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:90000});await endStoryMission(page);
 const state=()=>page.evaluate(()=>{const s=(window as any).__game.state();return {grounded:s.player.grounded,action:s.nativeCharacter?.action,shots:s.weapons.shots};});
 await expect.poll(async()=>(await state()).grounded,{timeout:60000}).toBe(true);
 await page.keyboard.press('Backquote');await page.locator('[data-weapon="22"]').click();
 await expect.poll(()=>page.evaluate(()=>(window as any).__game.state().weapons.ready)).toBe(true);
 await page.mouse.move(700,450);
 await page.keyboard.press('Space');
 await expect.poll(async()=>(await state()).action,{timeout:10000}).toMatch(/^launch/);
 await page.mouse.down({button:'right'});await page.mouse.down({button:'left'});
 // He leaves the ground, and no shot goes off before he is down again.
 await expect.poll(async()=>(await state()).grounded,{timeout:10000}).toBe(false);
 const air:{grounded:boolean;action:string;shots:number}[]=[];
 for(let s=await state();!s.grounded||/^(launch|landing)/.test(s.action)||s.action==='airborne';s=await state()){air.push(s);await page.waitForTimeout(40);}
 expect(air.every(s=>s.shots===0&&s.action!=='gunMove')).toBe(true);
 await expect.poll(async()=>(await state()).action,{timeout:10000}).toBe('gunMove');
 await page.mouse.up({button:'left'});await page.mouse.up({button:'right'});
 expect(errors).toEqual([]);
});

test('a jump blocked overhead emits one quiet event that reaches nearby pedestrians',async({page})=>{
 test.setTimeout(120000);
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await endStoryMission(page);
 await page.waitForFunction(()=>{
  const g=(window as any).__game;
  return g.sim.player.grounded&&g.state().pedestrians?.ready;
 });
 await stageGroveStreet(page);
 const witness=await page.evaluate(()=>{
  const w=(window as any).__game.missionForProfiling().runtime.world,p=w.pedPosition(1);
  return w.createChar(4,7,p.x+4,p.y,p.z);
 });
 await page.waitForFunction(id=>!!(window as any).__game.missionForProfiling().peds.entity(id),witness,{timeout:20000});
 await page.evaluate(async id=>{
  const fixture='/tests/fixtures/native-render-dependencies.ts';
  const {RAPIER}=await import(/* @vite-ignore */ fixture);
  const g=(window as any).__game,crowd=g.pedestrians(),{x,y,z}=g.sim.player.position;
  const ped=g.missionForProfiling().peds.entity(id);
  g.sim.world.createCollider(RAPIER.ColliderDesc.cuboid(3,.15,3).setTranslation(x,y+2.35,z));
  g.__jumpSounds=[];
  const publish=g.sim.onPlayerMovementSound;
  g.sim.onPlayerMovementSound=(level:number,position:{x:number;y:number;z:number})=>{
   const {x,y,z}=g.sim.player.position;
   g.__jumpOrigin={x,y:-z,z:y+1};
   publish(level,position);
  };
  const hear=crowd.hearSoundQuiet.bind(crowd);
  crowd.hearSoundQuiet=(event:any)=>{
   ped.highestEvent=undefined;hear(event);
   g.__jumpSounds.push({source:event.source,level:event.level,position:event.position,heard:ped.highestEvent?.type});
  };
 },witness);
 await expect.poll(()=>page.evaluate(()=>(window as any).__game.sim.checkIfJumpBlocked())).toBe('blocked');
 await page.keyboard.press('Space');
 const heard=()=>page.evaluate(()=>{
  const g=(window as any).__game;
  return g.__jumpSounds.map(({position,...event}:any)=>({...event,atOrigin:position.x===g.__jumpOrigin?.x&&position.y===g.__jumpOrigin?.y&&position.z===g.__jumpOrigin?.z}));
 });
 await expect.poll(heard).toEqual([{source:'player',level:45,atOrigin:true,heard:62}]);
 await expect.poll(()=>page.evaluate(()=>(window as any).__game.sim.hitHead)).toBe(0);
 expect(await heard()).toHaveLength(1);
});
