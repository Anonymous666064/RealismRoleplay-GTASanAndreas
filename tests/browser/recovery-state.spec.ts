import {expect,test,type Page} from '@playwright/test';
import {skipPrologueScene} from './introTutorial';
import {endStoryMission} from './freeRoam';

test.setTimeout(120000);

async function boardTutorialBike(page:Page){
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click();
 await skipPrologueScene(page,'PROLOG1');
 await page.waitForFunction(()=>{
  const g=(window as any).__game,m=g.missionForProfiling();
  return m.playerControl&&m.runtime.game.displayAreaName&&g.sim.money===350&&g.sim.player.grounded;
 });
 await page.keyboard.press('KeyF',{delay:100});
 await page.waitForFunction(()=>{
  const g=(window as any).__game,b=g.fleet()?.occupiedBike;
  return b&&!g.bikeMount().active&&g.bikeMount().ready(b);
 });
}

test('a death without an animation timer leaves the tutorial bike and camera at the hospital on foot',async({page})=>{
 await boardTutorialBike(page);
 await page.evaluate(()=>{
  const g=(window as any).__game;
  if(g.sim.deathRemaining!==0)throw Error('Unexpected death timer');
  g.sim.player.health=0;
 });
 await page.waitForFunction(()=>{
  const g=(window as any).__game;
  return g.sim.player.health>0&&g.sim.player.grounded&&!g.state().terrainHold;
 });
 const result=await page.evaluate(()=>{
  const g=(window as any).__game,r=g.missionForProfiling().runtime,sim=g.sim;
  const p=r.world.pedPosition(1);
  return {riding:!!r.world.pedVehicle(1),occupied:!!g.fleet().occupiedBike,camera:sim.cameraExcludedBody!==undefined,
   collider:sim.playerCollider.isEnabled(),hospital:Math.hypot(p.x-2027.77,p.y+1420.52)<2,
   money:sim.money,visits:r.game.stats.get(135)};
 });
 expect(result).toEqual({riding:false,occupied:false,camera:false,collider:true,hospital:true,money:250,visits:1});
});

test('normal recovery releases script control, pending credit and stale interaction state',async({page})=>{
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click();
 await endStoryMission(page);
 await page.waitForFunction(()=>(window as any).__game.sim.player.grounded);
 await page.evaluate(()=>{
  const g=(window as any).__game,m=g.missionForProfiling(),r=m.runtime,b=r.game;
  m.scriptRestart().overrideNextRestart([2510,-1680,13.1],90);
  r.world.setTimeScale(.75);b.stats.set(176,7);b.playerInfo.drunkenness=65;b.playerInfo.fadeDrunkenness=34;
  b.shopping.loadShop('BARBERS');b.messages.addMessageJump('INTROB',60000,1,false,m.elapsed);
  b.help.set('HELP21',false,true,false,b.messages);
  r.world.setPlayerControl(0,false);b.pads.setPlayerSafe(0,true);b.playerInfo.canBeDamaged=false;
  g.sim.killPlayer();
 });
 await page.waitForFunction(()=>{
  const g=(window as any).__game;
  return g.sim.player.health>0&&g.sim.player.grounded&&g.state().fadeAlpha===0;
 });
 const result=await page.evaluate(()=>{
  const g=(window as any).__game,m=g.missionForProfiling(),b=m.runtime.game;
  return {control:m.playerControl,safe:b.pads.playerSafe[0],damageable:b.playerInfo.canBeDamaged,
   shop:b.shopping.shopLoaded,pending:b.stats.get(176),brief:b.messages.briefs[0]?.key==='INTROB',
   help:b.help.message==='HELP21',scale:g.state().cheats.timeScale,drunk:b.playerInfo.drunkenness,fade:b.playerInfo.fadeDrunkenness};
 });
 expect(result).toEqual({control:true,safe:false,damageable:true,shop:'',pending:0,brief:false,help:false,scale:1,drunk:0,fade:0});
 const distance=()=>page.evaluate(()=>{const p=(window as any).__game.sim.player.position;return Math.hypot(p.x-2510,p.z-1680);});
 await page.keyboard.down('KeyW');
 try{await expect.poll(distance).toBeGreaterThan(2);}finally{await page.keyboard.up('KeyW');}
});

test('a living reset does not count toward the seventh death and the next hospital visit uses the new ceiling',async({page})=>{
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click();
 await endStoryMission(page);
 await page.waitForFunction(()=>(window as any).__game.sim.player.grounded);
 const stats=await page.evaluate(()=>{
  const g=(window as any).__game,m=g.missionForProfiling(),r=m.runtime,b=r.game;
  const values=[];
  for(let i=0;i<7;i++){
   // Synchronous script resets share the health check with a timed death.
   r.world.resetStuffUponResurrection();
   g.sim.player.health=0;
   r.world.resetStuffUponResurrection();
   values.push(b.stats.get(24));
  }
  return values;
 });
 expect(stats).toEqual([569,569,569,569,569,569,579]);
 await page.waitForFunction(()=>{
  const g=(window as any).__game;
  return g.sim.player.grounded&&g.missionForProfiling().runtime.game.playerInfo.maxHealth===101;
 });
 await page.evaluate(()=>{
  const g=(window as any).__game,m=g.missionForProfiling();
  m.scriptRestart().overrideNextRestart([2510,-1680,13.1],90);
  g.sim.killPlayer();
 });
 await page.waitForFunction(()=>{
  const g=(window as any).__game;
  return g.sim.player.health>0&&g.sim.player.grounded&&g.state().fadeAlpha===0;
 });
 expect(await page.evaluate(()=>{
  const g=(window as any).__game,b=g.missionForProfiling().runtime.game;
  return [g.sim.player.health,b.playerInfo.maxHealth,b.stats.get(24),b.stats.get(135)];
 })).toEqual([101,101,579,1]);
});

for(const exiting of [false,true]){
 test(`the tutorial rider cannot ${exiting?'finish':'start'} a dismount while dying`,async({page})=>{
  await boardTutorialBike(page);
  if(exiting){
   await page.keyboard.press('KeyF');
   await page.waitForFunction(()=>(window as any).__game.bikeMount().active);
  }
  const start=await page.evaluate(()=>{const g=(window as any).__game;g.sim.killPlayer();return g.gameTimeMs();});
  if(!exiting)await page.keyboard.press('KeyF',{delay:100});
  await page.waitForFunction(t=>(window as any).__game.gameTimeMs()>t+400,start);
  expect(await page.evaluate(()=>{
   const g=(window as any).__game;
   return {dying:g.sim.deathRemaining>0,mounted:!!g.fleet().occupiedBike,dismounting:g.bikeMount().active};
  })).toEqual({dying:true,mounted:true,dismounting:false});
  // The recovery camera sees the body for several seconds before the hospital fade.
  await page.waitForFunction(t=>{
   const g=(window as any).__game;
   return g.gameTimeMs()>t+4700&&!g.fleet().occupiedBike;
  },start);
  const fallen=await page.evaluate(()=>{
   const g=(window as any).__game,p=g.sim.player.position;
   return {health:g.sim.player.health,y:p.y,ground:g.groundAt(p.x,p.z,p.y+1)};
  });
  expect(fallen.health).toBe(0);
  expect(fallen.ground).not.toBeNull();
  expect(Math.abs(fallen.y-fallen.ground)).toBeLessThan(.15);
  await page.waitForFunction(()=>{
   const g=(window as any).__game;
   return g.sim.player.health>0&&g.sim.player.grounded&&!g.state().terrainHold;
  });
  expect(await page.evaluate(()=>{
   const g=(window as any).__game;
   return {mounted:!!g.fleet().occupiedBike,collider:g.sim.playerCollider.isEnabled(),visits:g.missionForProfiling().runtime.game.stats.get(135)};
  })).toEqual({mounted:false,collider:true,visits:1});
 });
}
