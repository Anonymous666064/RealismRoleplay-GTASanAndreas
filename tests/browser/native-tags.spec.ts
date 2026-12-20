import {test,expect} from '@playwright/test';
import {endStoryMission} from './freeRoam';
// CTagManager: Ganton's tag under the freeway starts as the Kilo Tray Ballas tag; spraying it paints CJ's Grove tag in
// over it 8 alpha a shot (CWorld::SprayPaintWorld) and counts it once past 228.
test('spraying a rival tag paints the Grove tag over it',async({page})=>{
 test.setTimeout(240000);const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:90000});
 const state=()=>page.evaluate(()=>(window as any).__game.state());
 await expect.poll(async()=>(await state()).player.grounded,{timeout:60000}).toBe(true);
 await endStoryMission(page);
 await expect.poll(async()=>(await state()).tags?.total,{timeout:30000}).toBe(100);
 expect((await state()).tags.tagged).toBe(0);
 // tag_kilo at native (2422.9, -1682.3, 14.0) faces west: stand 2.6 m west of it, facing east. A spray shot travels
 // 0.05 a step for its 1000 ms lifespan (2.5 m) and paints tags within 0.5 of where it ends.
 await page.evaluate(()=>{const g=(window as any).__game,x=2420.3,z=1682.3;g.placePlayer(x,g.groundAt(x,z,16),z);g.turnPlayer(Math.PI/2);});
 await page.waitForTimeout(1500);
 await page.screenshot({path:'artifacts/native-tags-before.png'});
 await page.keyboard.press('Backquote');await page.locator('[data-weapon="41"]').click();await expect.poll(async()=>(await state()).weapons.ready).toBe(true);
 for(let i=0;i<400&&(await state()).tags.tagged===0;i++){await page.evaluate(()=>(window as any).__game.fireAt(2422.9,14.0,1682.3));await page.waitForTimeout(40);}
 const s=await state();expect(s.tags.tagged).toBe(1);expect(s.tags.sprayed).toBe(1);
 await page.waitForTimeout(1500);
 await page.screenshot({path:'artifacts/native-tags-after.png'});
 expect(errors).toEqual([]);
});

test('a tag at the inclusive range boundary only takes paint in its installed street',async({page})=>{
 test.setTimeout(120000);
 const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await endStoryMission(page);
 await page.waitForFunction(()=>(window as any).__game.state().tags?.total===100);
 const check=()=>page.evaluate(()=>{
  const g=(window as any).__game,{x,y,z,alpha}=g.tagsNear(2422.9,-1682.3,1)[0];
  const paint=(dz:number)=>g.weapons().onSprayPaint([x,y,z+dz],.5).state;
  const outside=paint(.501),edge=paint(.5),center=paint(0);
  return {outside,edge,center,alpha,after:g.tagsNear(x,y,1)[0].alpha};
 });
 const move=async(x:number,y:number)=>{
  await page.evaluate(({x,y})=>(window as any).__game.missionForProfiling().runtime.world.setPedCoordinates(1,x,y,-100),{x,y});
  await page.waitForFunction(({x,y})=>{
   const g=(window as any).__game,p=g.sim.player;
   return !g.sceneForProfiling().terrainPause&&p.grounded&&Math.hypot(p.position.x-x,p.position.z+y)<3;
  },{x,y},{timeout:30000});
 };
 const home=await check();
 await move(975,-1105);
 const away=await check();
 await move(2420.3,-1682.3);
 const back=await check();
 const hit={outside:'notFound',edge:'discovered',center:'discovered'};
 expect({home,away,back}).toEqual({
  home:{...hit,alpha:0,after:16},
  away:{outside:'notFound',edge:'notFound',center:'notFound',alpha:16,after:16},
  back:{...hit,alpha:16,after:32},
 });
 expect(errors).toEqual([]);
});
