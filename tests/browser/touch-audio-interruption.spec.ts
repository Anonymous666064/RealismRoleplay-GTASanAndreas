import {test,expect} from '@playwright/test';
import {endStoryMission} from './freeRoam';
/** A call, Siri or an alarm suspends a phone browser's audio mid-game, and the browser does not always start it again
 * (nor lets the page, outside a gesture): the game's sound comes back with the next touch, as the port's own comes back
 * when the interruption ends. The system's suspension is stood in for by suspending the game's context from outside. */
test.use({hasTouch:true,isMobile:true,viewport:{width:844,height:390}});
test.beforeEach(async({page})=>{
 await page.addInitScript(()=>{const Base=window.AudioContext;(window as any).AudioContext=class extends Base{constructor(options?:AudioContextOptions){super(options);(window as any).__context=this;}};});
});
test('the sound a call suspended comes back with the next touch',async({page})=>{
 test.setTimeout(180000);const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/?touch=1');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:120000});
 await page.waitForFunction(()=>(window as any).__game?.state()?.player?.grounded===true,undefined,{timeout:90000});
 await endStoryMission(page);
 const context=()=>page.evaluate(()=>(window as any).__game.state().audio.context as string);
 await expect.poll(context,{timeout:15000}).toBe('running');
 // The interruption: the context is held, and stays so on its own.
 await page.evaluate(()=>(window as any).__context.suspend());
 await expect.poll(context).toBe('suspended');await page.waitForTimeout(1000);expect(await context()).toBe('suspended');
 // A touch on the open screen (a look drag's start) starts it again.
 await page.touchscreen.tap(560,120);
 await expect.poll(context,{timeout:5000}).toBe('running');
 // The game's own pause still suspends it, and a touch on the menu does not start it.
 await page.getByRole('button',{name:'Pause',exact:true}).dispatchEvent('pointerdown',{pointerType:'touch'});
 await expect.poll(context).toBe('suspended');await page.touchscreen.tap(560,300);await page.waitForTimeout(500);expect(await context()).toBe('suspended');
 expect(errors).toEqual([]);
});

test('later touches recover mission audio when the first resume attempts are blocked',async({page})=>{
 test.setTimeout(90000);const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/?touch=1');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).tap({timeout:60000});
 await endStoryMission(page);
 const state=()=>page.evaluate(()=>{
  const host=window as any,s=host.__game.state(),audio=s.audio;
  return {context:audio.context,speechPlayed:audio.speechPlayed,attempts:host.audioRecoveryAttempts as number|undefined,
   playable:!s.paused&&!s.terrainHold&&s.fadeAlpha===0&&s.player.grounded};
 });
 await expect.poll(state,{timeout:30000}).toMatchObject({context:'running',playable:true});
 const line={slot:2,sample:20000};
 await page.evaluate(({slot,sample})=>{
  const runtime=(window as any).__game.missionForProfiling().runtime;
  runtime.game.missionAudio.preload(slot,sample);runtime.world.loadMissionAudio(slot,sample);
 },line);
 await expect.poll(()=>page.evaluate(slot=>(window as any).__game.missionForProfiling().runtime.game.missionAudio.hasLoaded(slot),line.slot)).toBe(true);
 const heard=(await state()).speechPlayed;
 await page.evaluate(async()=>{
  const host=window as any,context:AudioContext=host.__context;
  await context.suspend();
  const resume=context.resume.bind(context);
  host.audioRecoveryAttempts=0;
  context.resume=()=>{
   const attempt=++host.audioRecoveryAttempts;
   if(attempt===1)return Promise.reject(new DOMException('The interruption has not ended.', 'NotAllowedError'));
   if(attempt===2)return new Promise<void>(()=>{});
   return resume();
  };
 });
 await expect.poll(state).toMatchObject({context:'suspended',attempts:0});
 for(const attempts of [1,2]){
  await page.touchscreen.tap(560,120);
  await expect.poll(state,{timeout:5000}).toMatchObject({context:'suspended',attempts,playable:true});
  await page.waitForTimeout(10);
 }
 await page.touchscreen.tap(560,120);
 await expect.poll(state).toMatchObject({context:'running',attempts:3,playable:true});
 await page.evaluate(({slot,sample})=>{
  const {world,game}=(window as any).__game.missionForProfiling().runtime;
  if(game.missionAudio.play(slot,world.missionAudioLengthMs(sample,undefined)))world.playMissionAudio(slot);
 },line);
 await expect.poll(state).toMatchObject({speechPlayed:heard+1});
 expect(errors).toEqual([]);
});
