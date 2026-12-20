import {test,expect} from '@playwright/test';
import {endStoryMission} from './freeRoam';
import {installTerrainReplyGate} from './terrainReplyGate';
/** RestorePlayerStuffDuringResurrection teleports the ped's origin (a unit above its feet) to the restart point plus one:
 * CJ's feet start at the hospital's restart point, and CStreaming holds him while the collision there loads. He used to
 * appear a metre up and drop, landing in FALL_COLLAPSE whenever the streaming hold caught him mid-fall. */
test('Wasted puts CJ on his feet at the hospital, not a metre above it',async({page})=>{
 test.setTimeout(300000);const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:120000});await endStoryMission(page);
 await page.waitForFunction(()=>(window as any).__game?.state()?.player?.grounded===true,undefined,{timeout:90000});
 await page.evaluate(()=>{(window as any).__game.sim.player.health=0;});
 const sample=()=>page.evaluate(()=>{const s=(window as any).__game.state();return {h:s.player.health,g:s.player.grounded,x:s.player.position.x,y:s.player.position.y};});
 let first:{y:number}|undefined;
 await expect.poll(async()=>{const s=await sample();const there=s.h>0&&Math.abs(s.x-2495)>50;if(there&&!first)first=s;return there&&s.g;},{timeout:120000,intervals:[50]}).toBe(true);
 await page.waitForTimeout(1000);
 const standing=await sample();
 expect(Math.abs(first!.y-standing.y)).toBeLessThan(.25);
 expect(errors).toEqual([]);
});

test('the hospital loads while a terrain reply for the place CJ died is still pending',async({page},testInfo)=>{
 test.setTimeout(90000);
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await installTerrainReplyGate(page);
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await endStoryMission(page);
 await page.waitForFunction(()=>{
  const s=(window as any).__game.state();
  return s.player.grounded&&s.fadeAlpha===0&&!s.terrainHold&&s.following?.pending===null;
 });
 await page.evaluate(()=>{
  const host=window as any,g=host.__game,{x,y}=g.state().following.region;
  host.terrainReplyGate.hold=true;
  const position=[{x:x+70,z:-y},{x:x-70,z:-y},{x,z:-y+70},{x,z:-y-70}]
   .map(({x,z})=>({x,z,y:g.groundAt(x,z,28)})).find(p=>p.y!==null&&p.y>5);
  if(!position)throw new Error('No ground at the prefetch boundary');
  g.placePlayer(position.x,position.y+.05,position.z);
 });
 const replies=()=>page.evaluate(()=>(window as any).terrainReplyGate.replies.map((r:{id:number})=>r.id) as number[]);
 await expect.poll(async()=>(await replies()).length,{timeout:15000}).toBe(1);
 const [oldReply]=await replies();
 await page.evaluate(()=>{
  const host=window as any,g=host.__game;
  if(g.state().terrainHold)throw new Error('CJ should still be inside the installed terrain');
  host.sceneBeforeRestart=g.terrainForProfiling();
  g.sim.damagePlayer(1000,true);
 });
 await expect.poll(async()=>(await replies()).length,{timeout:20000}).toBe(2);
 const [,hospitalReply]=await replies();
 expect(hospitalReply).toBeGreaterThan(oldReply);
 await page.evaluate(()=>{(window as any).terrainReplyGate.release();});
 await page.evaluate(()=>new Promise<void>(resolve=>{
  let frames=0;const step=()=>{if(++frames===8)resolve();else requestAnimationFrame(step);};requestAnimationFrame(step);
 }));
 const stillHeld=await page.evaluate(()=>{
  const host=window as any,g=host.__game,s=g.state();
  return {held:s.terrainHold,sameScene:g.terrainForProfiling()===host.sceneBeforeRestart};
 });
 expect(stillHeld).toEqual({held:true,sameScene:true});
 await page.evaluate(()=>{const gate=(window as any).terrainReplyGate;gate.hold=false;gate.release();});
 await expect.poll(()=>page.evaluate(()=>{
  const s=(window as any).__game.state();
  return s.player.health>0&&s.player.grounded&&!s.terrainHold&&s.fadeAlpha===0&&s.following.pending===null;
 }),{timeout:15000}).toBe(true);
 await page.screenshot({path:testInfo.outputPath('hospital-after-delayed-terrain.png')});
 expect(errors).toEqual([]);
});
