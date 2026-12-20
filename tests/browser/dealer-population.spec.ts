import {expect,test} from '@playwright/test';
import {endStoryMission} from './freeRoam';
import {spawnStreetDealer} from './streetDealer';

test('a previously streamed higher dealer slot still spawns and loiters after a regional change',async({page})=>{
 test.setTimeout(120000);
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await endStoryMission(page);
 await page.waitForFunction(()=>{
  const g=(window as any).__game;
  return g.pedestrians()?.catalog&&g.fleet()?.currentZone&&g.sim.player.grounded;
 });
 const start=await page.evaluate(()=>(window as any).__game.sim.player.position);
 await page.keyboard.down('KeyW');
 try{
  await expect.poll(()=>page.evaluate(p=>{
   const q=(window as any).__game.sim.player.position;
   return Math.hypot(q.x-p.x,q.z-p.z);
  },start)).toBeGreaterThan(3);
 }finally{await page.keyboard.up('KeyW');}
 await page.evaluate(()=>{
  const g=(window as any).__game,fleet=g.fleet(),crowd=g.pedestrians(),targets=fleet.pedTargets.bind(fleet);
  fleet.pedTargets=()=>({...targets(),dealers:2});
  crowd.nextCheck=Infinity;
  g.missionForProfiling().runtime.game.zones.setPopulationRace(fleet.currentZone.infoLabel,0);
 });
 await page.waitForFunction(()=>{
  const g=(window as any).__game,c=g.pedestrians(),slot=g.fleet().dealerSlot();
  return slot===2&&!!c.catalog.loadedCharacter(c.catalog.dealers[slot])&&c.nextCheck===Infinity;
 },undefined,{timeout:15000});
 await page.evaluate(()=>{
  const g=(window as any).__game;
  g.missionForProfiling().runtime.game.zones.setPopulationRace(g.fleet().currentZone.infoLabel,1);
 });
 await page.waitForFunction(()=>{
  const g=(window as any).__game,c=g.pedestrians(),slot=g.fleet().dealerSlot();
  return slot===0&&!!c.catalog.loadedCharacter(c.catalog.dealers[slot])&&c.nextCheck===Infinity;
 },undefined,{timeout:15000});
 // Make room for one ambient actor if the initial population filled the zone.
 await page.evaluate(()=>{
  const c=(window as any).__game.pedestrians();
  if(!c.populationAllows('dealer'))c.removeAllRandomPeds();
 });
 expect(await spawnStreetDealer(page)).toMatchObject({requested:0,model:'hmydrug',loiter:true});
});
