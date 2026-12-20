import {test,expect} from '@playwright/test';
import {endStoryMission} from './freeRoam';
// CClothesBuilder's blend of CJ's normal, fat and ripped bodies by his fat and muscle (the iOS executable's), put on
// the character in place when the player is rebuilt. Before, CJ kept the slim body whatever he ate.
test("BUILD_PLAYER_MODEL refreshes CJ's body and motion group without replacing his character",async({page})=>{
 test.setTimeout(150000);const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:90000});
 const state=()=>page.evaluate(()=>(window as any).__game.state());
 const body=()=>page.evaluate(()=>(window as any).__game.playerBody());
 await expect.poll(async()=>(await state()).player.grounded,{timeout:90000}).toBe(true);
 await expect.poll(()=>page.evaluate(()=>!!(window as any).__game.missionForProfiling()?.runtime),{timeout:60000}).toBe(true);
 await expect.poll(async()=>(await body()).ratios,{timeout:60000}).not.toBeNull();
 await endStoryMission(page);
 // Thin and weak: the normal body alone.
 await page.evaluate(()=>{const g=(window as any).__game,s=g.missionForProfiling().runtime.game.stats;s.set(21,0);s.set(23,0);g.rebuildPlayerIfNeeded();});
 await expect.poll(async()=>(await body()).ratios,{timeout:30000}).toEqual({normal:1,fat:0,ripped:0});
 await page.waitForTimeout(500);
 const slim=(await body()).extent as number,swaps=(await state()).nativeCharacter.bodySwaps as number;
 await page.screenshot({path:'artifacts/player-body-slim.png'});
 // STAT_FAT 1000, followed by BUILD_PLAYER_MODEL for player 0 and TERMINATE_THIS_SCRIPT.
 await page.evaluate(async()=>{
  const {runtime}=(window as any).__game.missionForProfiling();
  const threadPath='/src/engine/ScmThread.ts',{ScmThread}=await import(/* @vite-ignore */ threadPath);
  runtime.game.stats.set(21,1000);
  const thread=new ScmThread(new Uint8Array([0x0d,0x07,0x04,0,0x4e,0]),0,0,undefined,{startScript(){},game:runtime.game,world:runtime.world});
  thread.run(0,8);
 });
 await expect.poll(async()=>(await body()).ratios,{timeout:30000}).toEqual({normal:0,fat:1,ripped:0});
 await expect.poll(async()=>(await state()).nativeCharacter.bodySwaps,{timeout:30000}).toBe(swaps+1);
 const fat=(await body()).extent as number;
 expect(fat).toBeGreaterThan(slim*1.05);
 await expect.poll(async()=>(await state()).nativeCharacter.motionGroup,{timeout:30000}).toBe('fat');
 await page.waitForTimeout(500);await page.screenshot({path:'artifacts/player-body-fat.png'});
 // Slim again.
 await page.evaluate(()=>{const g=(window as any).__game,s=g.missionForProfiling().runtime.game.stats;s.set(21,0);g.rebuildPlayerIfNeeded();});
 await expect.poll(async()=>(await state()).nativeCharacter.bodySwaps,{timeout:30000}).toBe(swaps+2);
 expect((await body()).extent).toBeCloseTo(slim,4);
 expect(errors).toEqual([]);
});
