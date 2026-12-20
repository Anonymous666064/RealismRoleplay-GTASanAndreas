import {test,expect} from '@playwright/test';
import {endStoryMission} from './freeRoam';

test('the den back room has a route out and its map door swings on contact in both directions',async({page})=>{
 test.setTimeout(130000);
 const errors:string[]=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await endStoryMission(page);
 await page.waitForFunction(()=>(window as any).__game.sim.player.grounded);
 await page.evaluate(()=>{
  const g=(window as any).__game,w=g.missionForProfiling().runtime.world;
  w.switchEntryExit('LACRAK',true);
  const e=g.entryExits().pool.find((d:any)=>d.name==='LACRAK'&&d.area===0);
  w.setPedCoordinatesDontWarpGang(1,(e.rect[0]+e.rect[2])/2,(e.rect[1]+e.rect[3])/2,e.entranceZ-.95);
 });
 await page.waitForFunction(()=>{
  const g=(window as any).__game;
  return g.missionForProfiling().runtime.game.currentArea===5&&g.state().fadeAlpha===0&&g.sim.player.grounded;
 },undefined,{timeout:45000});
 const inspect=()=>page.evaluate(()=>{
  const g=(window as any).__game,w=g.missionForProfiling().runtime.world;
  const terrain=g.terrainForProfiling();
  for(const [handle,src] of terrain.sources){
   if(src.modelName!=='gen_doorint04'||Math.abs(src.placement.position[0]-311.914)>.1)continue;
   const b=g.sim.world.getCollider(handle).parent(),p=b.translation();
   return {x:p.x,y:p.y,z:p.z,angle:2*Math.atan2(b.rotation().y,b.rotation().w),
    dynamic:b.isDynamic(),enabled:b.isEnabled(),cj:w.pedPosition(1).x,faults:g.state().subsystemFaults};
  }
  throw Error('Missing den door placement');
 });
 const home=await inspect();
 expect(home).toMatchObject({dynamic:true,enabled:true,angle:0});
 const route=await page.evaluate(()=>{
  const g=(window as any).__game;
  const exit=g.interiorExitNear(311,1120,1083.9,true);
  return g.pedestrians().planNodeRouteFrom({x:311,y:1082.883,z:-1120},
   {x:exit.x,y:exit.z,z:-exit.y},{},5).points;
 });
 // A straight line crosses an empty part of the map. The first leg
 // should lead away from that corner and towards the swinging door.
 expect(route.length).toBeGreaterThan(1);
 expect(-route[0].z).toBeGreaterThan(1121);
 for(const east of [true,false]){
  // Stage the start only. No force, collision override or placement
  // change is allowed during the keyboard crossing.
  await page.evaluate(east=>{
   const w=(window as any).__game.missionForProfiling().runtime.world;
   w.setPedCoordinatesDontWarpGang(1,east?310.6:313.3,1122.36,1082.89);
   w.setCharHeading(1,east?270:90);
   w.setCameraBehindPlayer();
  },east);
  await page.waitForTimeout(400);
  await page.keyboard.down('KeyW');
  try{
   await expect.poll(async()=>{
    const s=await inspect();
    return east?s.cj>313&&s.angle<-.4:s.cj<310.9&&s.angle>.4;
   },{intervals:[50],timeout:8000}).toBe(true);
  }finally{await page.keyboard.up('KeyW');}
  const after=await inspect();
  expect(after).toMatchObject({x:home.x,y:home.y,z:home.z,enabled:true,dynamic:true,faults:[]});
  await expect.poll(async()=>Math.abs((await inspect()).angle),{timeout:12000}).toBeLessThan(.08);
 }
 await test.step('a grouped pedestrian follows around the corner through the same door',async()=>{
  const handle=await page.evaluate(()=>{
   const g=(window as any).__game,m=g.missionForProfiling();
   m.runtime.world.setPedCoordinatesDontWarpGang(1,318.565,1117.8,1082.9);
   return m.peds.create(8,'RYDER',{x:311.4982,y:1119.8148,z:1083.91});
  });
  await page.waitForFunction(h=>!!(window as any).__game.missionForProfiling().peds.entity(h),handle);
  await page.evaluate(h=>(window as any).__game.missionForProfiling().runtime.world.setPedAreaVisible(h,5),handle);
  await page.waitForFunction(h=>{
   const g=(window as any).__game,p=g.missionForProfiling().peds.entity(h);
   return p.areaCode===5&&!p.collisionWait&&p.actor.player.grounded&&g.sim.player.grounded;
  },handle);
  await page.evaluate(h=>{
   const w=(window as any).__game.missionForProfiling().runtime.world;
   w.forcePlayerGroupToAlwaysFollow(0,true);
   w.setGroupMember(w.getPlayerGroup(),h);
  },handle);
  await expect.poll(()=>page.evaluate(h=>{
   const w=(window as any).__game.missionForProfiling().runtime.world;
   return w.pedPosition(h).x;
  },handle),{timeout:18000}).toBeGreaterThan(316);
 });
 expect(errors).toEqual([]);
});

test('the burglary house door clears its box jamb and a scripted exit installs the street below',async({page})=>{
 test.setTimeout(150000);
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await endStoryMission(page);
 await page.evaluate(()=>{
  const r=(window as any).__game.missionForProfiling().runtime;
  r.game.currentArea=8;
  r.world.setPedAreaVisible(1,8);
  r.world.setPedCoordinates(1,2812,-1169.84,1024.58);
 });
 await page.waitForFunction(()=>{
  const g=(window as any).__game;
  return g.terrainForProfiling()?.area===8&&g.sim.player.grounded;
 },undefined,{timeout:40000});
 await page.evaluate(()=>{
  const w=(window as any).__game.missionForProfiling().runtime.world;
  w.setCharHeading(1,270);
  w.setCameraBehindPlayer();
 });
 await page.waitForTimeout(400);
 await page.keyboard.down('KeyW');
 try{
  await page.waitForFunction(()=>(window as any).__game.sim.player.position.x>2814.4,undefined,{timeout:8000});
 }finally{await page.keyboard.up('KeyW');}
 // Home Invasion's daylight failure places the player just below this interior.
 await page.evaluate(()=>{
  const r=(window as any).__game.missionForProfiling().runtime;
  r.world.setPedCoordinates(1,2808.784,-1178.054,24.356);
  r.game.currentArea=0;
  r.world.setPedHasUsedEntryExit(1,2807.776,-1174.782,20);
 });
 await page.waitForFunction(()=>{
  const g=(window as any).__game,p=g.sim.player;
  return g.terrainForProfiling()?.area===0&&p.grounded&&Math.abs(p.position.y-25)<1;
 },undefined,{timeout:30000});
 expect(await page.evaluate(()=>(window as any).__game.state().subsystemFaults)).toEqual([]);
});
