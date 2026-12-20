import {test,expect} from '@playwright/test';
import {endStoryMission,stageGroveStreet} from './freeRoam';

test('mission speech and regular mutes are independent and only an active voice counts as talking',async({page})=>{
 test.setTimeout(90000);
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await endStoryMission(page);await stageGroveStreet(page);
 const h=await page.evaluate(()=>{
  const g=(window as any).__game,m=g.missionForProfiling(),p=m.runtime.world.pedPosition(1);
  return m.peds.create(4,'RYDER',{...p,x:p.x+3});
 });
 await page.waitForFunction(h=>{
  const g=(window as any).__game;
  return !!g.missionForProfiling().peds.entity(h)?.actor&&g.state().audio.native?.banks?.slots?.length>0;
 },h);
 const read=()=>page.evaluate(h=>{
  const g=(window as any).__game,w=g.missionForProfiling().runtime.world;
  return {time:g.gameTimeMs(),count:g.state().audio.native.painCries,player:w.pedIsTalking(1),other:w.pedIsTalking(h)};
 },h);
 const trigger=()=>page.evaluate(h=>{
  const g=(window as any).__game,p=g.missionForProfiling().peds.entity(h);
  g.pedestrians().onPain(p,p.actor.player.position);
  g.sim.onPlayerPain('high');
 },h);
 const before=await read();
 await page.evaluate(h=>{
  const w=(window as any).__game.missionForProfiling().runtime.world;
  w.setAllPedSpeechDisabled(true);w.startPedFacialTalk(h,5000);
 },h);
 await trigger();
 await expect.poll(async()=>(await read()).time).toBeGreaterThan(before.time+750);
 expect(await read()).toMatchObject({count:before.count,player:false,other:false});
 const release=await page.evaluate(h=>{
  const g=(window as any).__game,w=g.missionForProfiling().runtime.world;
  w.setAllPedSpeechDisabled(false);
  w.setPedSpeechDisabled(h,true);w.shutPedUpForScriptedSpeech(h,true);w.enablePedSpeech(h);
  w.shutPedUpForScriptedSpeech(1,true);
  return g.gameTimeMs();
 },h);
 await trigger();
 await expect.poll(async()=>(await read()).time).toBeGreaterThan(release+600);
 expect(await read()).toMatchObject({count:before.count,player:false,other:false});
 await page.evaluate(h=>(window as any).__game.missionForProfiling().runtime.world.shutPedUpForScriptedSpeech(h,false),h);
 await trigger();
 await page.waitForFunction(h=>(window as any).__game.missionForProfiling().runtime.world.pedIsTalking(h),h,{timeout:6000});
 const stopped=await page.evaluate(h=>{
  const g=(window as any).__game,w=g.missionForProfiling().runtime.world;
  w.disablePedSpeech(h,true);
  w.shutPedUpForScriptedSpeech(1,false);
  return {count:g.state().audio.native.painCries,other:w.pedIsTalking(h)};
 },h);
 expect(stopped).toEqual({count:before.count+1,other:false});
 await trigger();
 await page.waitForFunction(()=>(window as any).__game.missionForProfiling().runtime.world.pedIsTalking(1),undefined,{timeout:6000});
 await expect.poll(read).toMatchObject({count:before.count+2,player:false,other:false});
});
