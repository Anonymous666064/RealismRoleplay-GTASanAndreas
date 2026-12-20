import {test,expect,type Page} from '@playwright/test';
import type {Pedestrian} from '../../src/simulation/WorldPedestrians';

async function clearPhotoScene(page:Page){
 await page.evaluate(()=>{
  const g=(window as any).__game,fleet=g.fleet(),{game,world}=g.missionForProfiling().runtime;
  // Nearby cars and gang fights can interrupt the script's requirement to stand still.
  game.carDensityMultiplier=0;
  game.pedDensityMultiplier=0;
  for(const car of fleet.cars)if(!car.missionCar&&!car.occupied)fleet.removeTrafficCar(car);
  g.pedestrians().removeAllRandomPeds();
  world.freezePedPosition(1,true);
 });
}
/* camera.scm starts while CJ holds the camera and offers to have a nearby group member take his picture. */
test('beside a homie with the camera, CJ is offered his picture taken',async({page})=>{
 test.setTimeout(300000);const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 // A saved game, so INTRO's opening is ended as it starts.
 await page.addInitScript(()=>{localStorage.setItem('web-gta.progress.v1',JSON.stringify({version:1,money:0,savedLocation:{x:2510,y:-1680,z:13.2,heading:1,timeMinutes:720}}));});
 await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:90000});
 await page.waitForFunction(()=>(window as any).__game?.state()?.player?.grounded===true,undefined,{timeout:90000});
 await page.waitForFunction(()=>{
  const g=(window as any).__game;
  return g?.pedestrians()?.catalog&&g.missionForProfiling()?.runtime.active.length>2;
 },undefined,{timeout:60000});
 await clearPhotoScene(page);
 const snapshot=()=>page.evaluate(()=>{const m=(window as any).__game.missionForProfiling(),s=m.snapshot();return {threads:s.threads.map((t:any)=>String(t.name).toLowerCase()),gaveUp:s.gaveUp,help:m.runtime.game.help.message};});
 // A Grove homie in CJ's group, a step from him.
 const homie=await page.evaluate(()=>{const m=(window as any).__game.missionForProfiling(),a=m.adapterRef,p=a.pedPosition(1);return m.peds.create(8,'FAM1',{x:p.x+1,y:p.y,z:p.z-1});});
 await page.waitForFunction(h=>!!(window as any).__game.missionForProfiling().peds.entity(h),homie,{timeout:60000});
 await page.evaluate(h=>{const a=(window as any).__game.missionForProfiling().adapterRef;a.setGroupMember(a.getPlayerGroup(0),h);},homie);
 await page.evaluate(()=>{const w=(window as any).__game.weapons();w.inventory.give(43,36);w.inventory.select(43);});
 await expect.poll(async()=>(await snapshot()).threads,{timeout:60000}).toContain('camera');
 // Standing still beside him (within 1.5 of CJ, where a follower keeps further off), the script offers the picture.
 await expect.poll(async()=>{
  await page.evaluate(h=>{
   const g=(window as any).__game,p=g.sim.player.position,member=g.missionForProfiling().peds.entity(h);
   g.pedestrians().placeScriptedPed(member,{x:p.x+.9,y:p.y,z:p.z+.15,recoverFromOverlap:true});
  },homie);
  return (await snapshot()).help;
 },{timeout:40000}).toBe('CAM_001');
 expect((await snapshot()).gaveUp).toEqual([]);
 expect(errors).toEqual([]);
});

test('a street recruit takes and saves CJ’s picture while keeping his group membership',async({page})=>{
 test.setTimeout(120000);
 const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 await page.addInitScript(()=>localStorage.setItem('web-gta.progress.v1',JSON.stringify({
  version:1,money:0,savedLocation:{x:2510,y:-1680,z:13.2,heading:1,timeMinutes:720},
 })));
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:90000});
 await page.waitForFunction(()=>{
  const g=(window as any).__game;
  return g?.sim.player.grounded&&g.pedestrians()?.catalog&&g.missionForProfiling()?.runtime.active.length>2;
 },undefined,{timeout:90000});
 await clearPhotoScene(page);
 const joined=await page.evaluate(async()=>{
  const g=(window as any).__game,m=g.missionForProfiling(),crowd=g.pedestrians(),p=g.sim.player.position;
  const {playerInfo,stats}=m.runtime.game;
  // Stage the respect and recruitment permission earned in the story.
  stats.set(68,400);stats.set(64,400);playerInfo.groupStuffDisabled=false;
  const homie=await new Promise<Pedestrian|undefined>((resolve,reject)=>{
   const spawned=crowd.spawnParkedDriver('FAM1',{x:p.x+.9,y:p.y,z:p.z+.4},0,1,undefined,resolve);
   if(!spawned)reject(new Error('The Families member could not be placed.'));
  });
  if(!homie)throw new Error('The Families member did not stream in.');
  (window as any).__photoRecruit=homie;
  const q=homie.actor.player.position;
  g.turnPlayer(Math.atan2(q.x-p.x,q.z-p.z));
  const result=g.groupButton(),inventory=g.weapons().inventory;
  inventory.give(43,36);inventory.select(43);
  return result;
 });
 expect(joined).toBe('joined');
 await expect.poll(()=>page.evaluate(()=>{
  const g=(window as any).__game,m=g.missionForProfiling(),world=m.adapterRef,p=g.sim.player.position;
  const homie=(window as any).__photoRecruit,group=world.getPlayerGroup(0),member=world.groupMember(group,0);
  g.pedestrians().placeScriptedPed(homie,{x:p.x+.9,y:p.y,z:p.z+.15,recoverFromOverlap:true});
  return {member:member===m.peds.handleOf(homie)&&world.pedIsInGroup(member,group),
   size:world.groupSize(group).members,missionPed:!!homie.mission,help:m.runtime.game.help.message};
 }),{timeout:25000}).toEqual({member:true,size:1,missionPed:false,help:'CAM_001'});
 await page.keyboard.press('Tab',{delay:130});
 const photoState=()=>page.evaluate(()=>{
  const g=(window as any).__game,m=g.missionForProfiling(),weapons=g.weapons(),homie=(window as any).__photoRecruit;
  const film=weapons.inventory.ammo.get(43);
  return {help:m.runtime.game.help.message,effect:weapons.photoCameraEffect,hasCamera:weapons.inventory.owned.has(43),
   frozen:!!homie.frozen,hidden:!!homie.hidden,film:film.clip+film.reserve};
 });
 await expect.poll(photoState,{timeout:10000}).toEqual({help:'CAM_002',effect:true,hasCamera:false,frozen:true,hidden:true,film:0});
 const download=page.waitForEvent('download',{timeout:15000});
 await page.keyboard.press('Tab',{delay:130});
 const picture=await download;
 expect(picture.suggestedFilename()).toMatch(/^San-Andreas-.*\.png$/);
 expect(await picture.failure()).toBeNull();
 await expect.poll(photoState,{timeout:10000}).toMatchObject({effect:false,hasCamera:true,frozen:false,hidden:false,film:36});
 const dismissed=await page.evaluate(()=>{
  const g=(window as any).__game,m=g.missionForProfiling(),world=m.adapterRef,group=world.getPlayerGroup(0);
  const member=world.groupMember(group,0);
  g.pedestrians().disbandGroup();
  return {member:world.groupMember(group,0),inGroup:world.pedIsInGroup(member,group),size:world.groupSize(group).members};
 });
 expect(dismissed).toEqual({member:-1,inGroup:false,size:0});
 expect(errors).toEqual([]);
});
