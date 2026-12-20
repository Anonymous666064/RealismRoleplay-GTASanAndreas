import {test,expect} from '@playwright/test';
import {endStoryMission} from './freeRoam';
// CTaskSimplePlayerOnFoot::PlayIdleAnimations: left untouched for 20 s, CJ plays a playidles.ifp clip (stretch, time,
// shldr or strleg); any input blends it out.
test('CJ plays an idle animation after 20 s untouched and stops on input',async({page})=>{
 test.setTimeout(120000);const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:90000});await endStoryMission(page);
 await page.evaluate(()=>{
  const game=(window as any).__game,state=game.missionForProfiling().runtime.game;
  // Ambient pedestrians can bump the player and reset the untouched timer.
  state.pedDensityMultiplier=0;state.carDensityMultiplier=0;
  game.pedestrians()?.removeAllRandomPeds();
 });
 const reaction=()=>page.evaluate(()=>(window as any).__game.render().nativeCharacter?.reactionName??'none');
 await page.waitForFunction(()=>{
  const game=(window as any).__game;
  return game.sim.player.grounded&&game.render().nativeCharacter?.hasReaction('stretch');
 },undefined,{timeout:60000});
 await page.keyboard.press('KeyQ');
 const start=await page.evaluate(()=>(window as any).__game.gameTimeMs());
 await page.waitForFunction(at=>(window as any).__game.gameTimeMs()>=at,start+15000,{timeout:60000});
 expect(await reaction()).not.toMatch(/^(stretch|time|shldr|strleg)$/);
 await expect.poll(reaction,{timeout:20000}).toMatch(/^(stretch|time|shldr|strleg)$/);
 await page.screenshot({path:'artifacts/player-idle.png'});
 await page.keyboard.press('KeyQ');
 await expect.poll(reaction,{timeout:3000}).not.toMatch(/^(stretch|time|shldr|strleg)$/);
 expect(errors).toEqual([]);
});

test('a held simulation keeps the opening hints and idle timer still while the browser redraws',async({page})=>{
 test.setTimeout(90000);
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await endStoryMission(page);
 await page.waitForFunction(()=>{
  const g=(window as any).__game;
  return g.sim.player.grounded&&g.render().nativeCharacter?.hasReaction('stretch');
 });
 await page.keyboard.press('KeyQ');
 const result=await page.evaluate(async()=>{
  const g=(window as any).__game,world=g.missionForProfiling().runtime.world;
  const request=window.requestAnimationFrame,queue:FrameRequestCallback[]=[];
  window.requestAnimationFrame=callback=>-queue.push(callback);
  world.setTimeScale(0);
  try{
   await new Promise<void>(resolve=>request(()=>resolve()));
   const tick=g.state().tick;
   const start=performance.now();
   let idle=false;
   for(let i=1;i<=210;i++){
    for(const callback of queue.splice(0))callback(start+i*100);
    if(/^(stretch|time|shldr|strleg)$/.test(g.render().nativeCharacter?.reactionName))idle=true;
   }
   return {ticks:g.state().tick-tick,idle,hintsExpired:!!document.querySelector('.playing-long')};
  }finally{
   world.setTimeScale(1);
   window.requestAnimationFrame=request;
   for(const callback of queue)request(callback);
  }
 });
 expect(result).toEqual({ticks:0,idle:false,hintsExpired:false});
});
