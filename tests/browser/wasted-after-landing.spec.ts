import {test,expect} from '@playwright/test';
import {endStoryMission} from './freeRoam';
/** CGameLogic::Update starts WASTED at PEDSTATE_DEAD: CTaskSimpleDie raises CEventDeath only once the death clip has
 * finished and the body stands (or is in water). CJ killed high in the air falls first; "wasted" waits for the ground. */
test('CJ killed in mid-air is wasted only once he lands',async({page})=>{
 test.setTimeout(240000);const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:90000});await endStoryMission(page);
 await page.waitForFunction(()=>(window as any).__game?.state()?.player?.grounded===true,undefined,{timeout:60000});
 await page.evaluate(()=>{const g=(window as any).__game,p=g.state().player.position;g.placePlayer(p.x,p.y+60,p.z);g.sim.killPlayer();});
 const wasted=page.locator('.white-middle-message');
 // Record, frame by frame, whether "wasted" showed while he was still off the ground.
 const early=await page.evaluate(()=>new Promise<{earlyWasted:boolean;landed:boolean}>(resolve=>{const g=(window as any).__game;let earlyWasted=false;
  const t=performance.now(),f=()=>{const s=g.state(),shown=document.querySelector('.white-middle-message')?.textContent==='wasted';
   if(shown&&!s.player.grounded&&!s.player.swimming)earlyWasted=true;
   if(s.player.grounded||performance.now()-t>60000)resolve({earlyWasted,landed:s.player.grounded});else requestAnimationFrame(f);};requestAnimationFrame(f);}));
 expect(early.landed).toBe(true);
 expect(early.earlyWasted).toBe(false);
 await expect(wasted).toHaveText('wasted',{timeout:60000});
 expect(errors).toEqual([]);
});

for(const {unlocked,hospital} of [
 {unlocked:0,hospital:[2027.77,1420.52]},
 {unlocked:2,hospital:[1578.446,-1770.682]},
])test(`Las Venturas death uses an eligible hospital at story unlock ${unlocked}`,async({page})=>{
 test.setTimeout(180000);const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:90000});await endStoryMission(page);
 await page.waitForFunction(()=>{const g=(window as any).__game;return g.police()&&g.traffic()&&g.pedestrians()?.snapshot().ready;},undefined,{timeout:30000});
 await page.evaluate(unlock=>{
  const g=(window as any).__game;
  g.police().canSpawn=()=>false;
  g.traffic().noSpawn=()=>true;
  g.pedestrians().limits=()=>({civilians:0,total:0});
  g.pedestrians().removeAllRandomPeds();
  g.missionForProfiling().runtime.game.stats.set(181,unlock);
  g.placePlayer(2080,120,-2392);
 },unlocked);
 await page.waitForFunction(()=>{
  const s=(window as any).__game.state(),p=s.player.position;
  return s.player.grounded&&Math.hypot(p.x-2080,p.z+2392)<20&&p.y<100&&!s.terrainHold;
 },undefined,{timeout:60000});
 await page.evaluate(()=>(window as any).__game.sim.killPlayer());
 await expect(page.locator('.white-middle-message')).toHaveText('wasted',{timeout:15000});
 await expect.poll(()=>page.evaluate(([x,z])=>{
  const s=(window as any).__game.state(),p=s.player.position;
  return s.player.health===100&&s.player.grounded&&!s.terrainHold&&Math.hypot(p.x-x,p.z-z)<2;
 },hospital),{timeout:60000}).toBe(true);
 expect(errors).toEqual([]);
});
