import {expect,test} from '@playwright/test';
import {endStoryMission} from './freeRoam';

test('TRUTH2 counts a crop damaged by the flamethrower it issues',async({page},info)=>{
 test.setTimeout(100000);
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click();
 await endStoryMission(page);
 await page.evaluate(()=>(window as any).__game.missionForProfiling().runtime.loadAndLaunchMission(47));
 const crop={x:-1062.1,y:-1631.7,z:75.3};
 await page.waitForFunction(()=>{
  const g=(window as any).__game,m=g.missionForProfiling(),{runtime:r}=m;
  if(r.game.cutscene.running){g.skipCutscene();return false;}
  const t=r.active.find((slot:any)=>slot.thread.name==='TRUTH2')?.thread;
  const marker=t?.locals.getInt32(43*4,true);
  return m.playerControl&&marker>0&&r.game.radar.index(marker)>=0&&r.world.pedWeaponAmmo(1,37)>0;
 },undefined,{timeout:45000});
 await page.evaluate(({x,y,z})=>{
  const g=(window as any).__game;
  g.placePlayer(x-4,z,-y);
 },crop);
 await page.waitForFunction(crop=>{
  const g=(window as any).__game,m=g.missionForProfiling();
  return g.state().player.grounded&&m.world.closestWorldObjectOfType(crop,1,'grassplant');
 },crop,{timeout:20000});
 const sample=(fire:boolean)=>page.evaluate(({crop,fire})=>{
  const g=(window as any).__game,m=g.missionForProfiling(),{game,world,active,scriptSpace}=m.runtime;
  const t=active.find((slot:any)=>slot.thread.name==='TRUTH2')?.thread;
  if(fire){world.setPedCurrentWeapon(1,37);g.fireAt(crop.x,crop.z+.6,-crop.y);}
  const marker=t?.locals.getInt32(43*4,true);
  return {remaining:new DataView(scriptSpace.buffer,scriptSpace.byteOffset).getInt32(7011*4,true),
   damaged:t?.locals.getInt32(91*4,true),marker:marker>0&&game.radar.index(marker)>=0,
   ammo:world.pedWeaponAmmo(1,37),fires:g.emergency().fires.active.length};
 },{crop,fire});
 const before=await sample(false);
 expect(before).toMatchObject({remaining:44,damaged:0,marker:true});
 try{
  await expect.poll(()=>sample(true),{timeout:18000,intervals:[50]}).toMatchObject({remaining:43,damaged:1,marker:false});
 }catch(error){console.log('Final crop state',await sample(false));throw error;}
 await info.attach('Original damaged crop',{body:await page.screenshot(),contentType:'image/png'});
 await page.evaluate(()=>(window as any).__game.missionForProfiling().runtime.game.setIplGroup('TRUTHSFARM',false));
 await page.waitForFunction(crop=>!(window as any).__game.missionForProfiling().world.closestWorldObjectOfType(crop,1,'grassplant'),crop);
 await page.evaluate(()=>(window as any).__game.missionForProfiling().runtime.game.setIplGroup('TRUTHSFARM',true));
 await page.waitForFunction(crop=>{
  const plant=(window as any).__game.missionForProfiling().world.closestWorldObjectOfType(crop,1,'grassplant');
  return plant&&!plant.damaged;
 },crop);
});
