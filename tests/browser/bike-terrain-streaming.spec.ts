import {expect,test} from '@playwright/test';
import {endStoryMission} from './freeRoam';

test('the terrain follower checks an occupied motorcycle at its wheels',async({page})=>{
 test.setTimeout(120000);
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:90000});
 await endStoryMission(page);
 await page.evaluate(()=>(window as any).__game.placePlayer(1880,16,1958.5));
 await page.waitForFunction(()=>{
  const g=(window as any).__game,s=g.state(),p=s.player.position;
  return s.player.grounded&&!s.terrainHold&&s.following.pending===null&&Math.hypot(p.x-1880,p.z-1958.5)<3;
 },undefined,{timeout:60000});
 const handle=await page.evaluate(()=>{
  const g=(window as any).__game,m=g.missionForProfiling();
  return m.vehicles.create(468,{x:1880,y:-1958.5,z:g.groundAt(1880,1958.5,17)+.55},0);
 });
 await page.waitForFunction(h=>(window as any).__game.missionForProfiling().vehicles.entity(h)?.body.isEnabled(),handle);
 await page.evaluate(h=>{
  const g=(window as any).__game,m=g.missionForProfiling(),bike=m.vehicles.entity(h);
  m.runtime.world.warpPedIntoCar(1,h);
  bike.body.setRotation({x:0,y:-Math.SQRT1_2,z:0,w:Math.SQRT1_2},true);
 },handle);
 const read=()=>page.evaluate(()=>{
  const g=(window as any).__game,{following,terrainHold}=g.state(),bike=g.fleet().occupiedBike;
  return {region:following.region.x,requests:following.requests,overrides:following.supportOverrides,failures:following.failures,
   hold:terrainHold,pending:following.pending,x:bike?.body.translation().x};
 });
 const before=await read();
 await page.keyboard.down('KeyW');
 try{
  await expect.poll(async()=>{
   const s=await read();
   return {moved:s.x>2000,streamed:s.region>before.region+40,ready:!s.hold&&s.pending===null};
  },{timeout:30000}).toEqual({moved:true,streamed:true,ready:true});
 }finally{await page.keyboard.up('KeyW');}
 const after=await read();
 expect(after.requests).toBeGreaterThan(before.requests);
 expect(after.failures).toBe(before.failures);
 expect(after.overrides).toBe(before.overrides);
});
