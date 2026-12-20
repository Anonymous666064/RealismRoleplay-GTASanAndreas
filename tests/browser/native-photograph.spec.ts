import {test,expect} from '@playwright/test';
import {endStoryMission} from './freeRoam';
// CWeapon::TakePhotograph: the camera spends film and marks the peds it catches for HAS_CHAR_BEEN_PHOTOGRAPHED.
test('a photo spends film and marks the ped in frame as photographed',async({page})=>{
 test.setTimeout(120000);
 await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:45000});
 const state=()=>page.evaluate(()=>(window as any).__game.state());
 await expect.poll(async()=>(await state()).player.grounded,{timeout:60000}).toBe(true);
 await endStoryMission(page);
 await expect.poll(async()=>(await state()).pedestrians.people.some((p:any)=>!p.officer&&p.health>0),{timeout:60000}).toBe(true);
 await page.keyboard.press('Backquote');await page.locator('[data-weapon="43"]').click();
 await expect.poll(async()=>(await state()).weapons.ready).toBe(true);
 const film=(await state()).weapons.clip;
 await page.mouse.move(720,450);await page.mouse.down({button:'right'});await page.waitForTimeout(1200);
 const id=await page.evaluate(()=>{const g=(window as any).__game,c=g.render().camera,d=c.getWorldDirection(c.position.clone()),p=c.getWorldPosition(c.position.clone());const s=g.state().player.position;return g.placePed(p.x+d.x*12,s.y,p.z+d.z*12);});
 await page.waitForTimeout(800);
 await page.mouse.down();await page.waitForTimeout(80);await page.mouse.up();await page.waitForTimeout(800);
 const photographed=await page.evaluate(id=>((window as any).__game.pedestrians().people as any[]).find(q=>q.id===id)?.photographed??null,id);
 expect(id).not.toBeNull();expect(photographed).toBe(true);
 expect((await state()).weapons.clip).toBe(film-1);
});

test('an authored snapshot gives one reward and stays collected after reload',async({page})=>{
 test.setTimeout(120000);
 const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 await page.addInitScript(()=>{
  if(!localStorage.getItem('web-gta.progress.v1'))localStorage.setItem('web-gta.progress.v1',JSON.stringify({
   version:1,money:2000,cityUnlocked:3,savedLocation:{x:-2591,y:150,z:13.2,heading:Math.PI,timeMinutes:720},
  }));
 });
 const enter=async()=>{
  await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:45000});
  await page.waitForFunction(()=>{
   const g=(window as any).__game,s=g?.state(),r=g?.missionForProfiling()?.runtime;
   return s?.player.grounded&&!s.terrainHold&&s.fadeAlpha===0&&r?.game.stats.get(232)===50;
  },undefined,{timeout:45000});
 };
 const status=()=>page.evaluate(()=>{
  const g=(window as any).__game,{pickups,stats}=g.missionForProfiling().runtime.game;
  const snap=pickups.all.find((p:any)=>p.type===20&&p.position.x===-2591&&p.position.y===162);
  const listing=g.state().pickups.scripted.find((p:any)=>p.id===`script:${snap?.handle}`);
  return {money:g.sim.money,taken:stats.get(231),collected:snap?.collected,drawn:listing?.drawn??false};
 });
 await page.goto('/');await enter();
 await expect.poll(status).toEqual({money:2000,taken:0,collected:false,drawn:false});

 const nightHint=()=>page.evaluate(()=>{
  const g=(window as any).__game,view=g.render(),camera=view.camera;
  const geometry=view.scene.getObjectByName('Native coronas').geometry;
  const point=camera.position.clone().set(-2591,15,-162);
  point.copy(point.clone().sub(camera.position).normalize().multiplyScalar(-1.5).add(point)).project(camera);
  const centers=geometry.getAttribute('center');
  for(let index=0;index<geometry.drawRange.count/6;index++){
   if(Math.hypot(centers.getX(index*4)-point.x,centers.getY(index*4)-point.y)<.012)return true;
  }
  return false;
 });
 await page.evaluate(()=>{const g=(window as any).__game;g.render().pitch=-.65;g.setTime(120);});
 await expect.poll(nightHint,{timeout:8000}).toBe(true);
 await test.info().attach('snapshot at night',{body:await page.screenshot(),contentType:'image/png'});
 await page.evaluate(()=>(window as any).__game.setTime(720));
 await expect.poll(nightHint,{timeout:8000}).toBe(false);

 await page.keyboard.press('Backquote');await page.locator('[data-weapon="43"]').click();
 await page.mouse.move(720,450);await page.mouse.down({button:'right'});
 await page.waitForFunction(()=>(window as any).__game.render().firstPerson==='camera');
 await page.evaluate(()=>{(window as any).__game.render().pitch=-.69;});
 await expect.poll(status).toEqual({money:2000,taken:0,collected:false,drawn:true});
 await test.info().attach('snapshot in viewfinder',{body:await page.screenshot(),contentType:'image/png'});
 await page.mouse.down();await page.waitForTimeout(100);await page.mouse.up();await page.mouse.up({button:'right'});
 await expect.poll(status,{timeout:8000}).toEqual({money:2100,taken:1,collected:true,drawn:false});
 expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('web-gta.progress.v1')!).pickups)).toContain('1253:-2591.0,162.0,15.0');

 await page.reload();await enter();
 await expect.poll(status).toEqual({money:2100,taken:1,collected:true,drawn:false});
 expect(errors).toEqual([]);
});
