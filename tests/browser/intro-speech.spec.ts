import {expect,test} from '@playwright/test';
import {launchIntro1AtJohnsonHouse,skipPrologueScene} from './introTutorial';
import {endStoryMission} from './freeRoam';

test.use({hasTouch:true,isMobile:true,viewport:{width:667,height:375}});

test('late neighborhood speech cannot play over the first chase or strand the house tutorial',async({page})=>{
 test.setTimeout(120000);
 let requests=0;
 let release!:()=>void;
 const pending=new Promise<void>(resolve=>{release=resolve;});
 await page.route('**/play/audio/script/bank-353.bin',async route=>{
  requests++;await pending;await route.continue();
 });
 await page.goto('/?campaign');
 for(const name of ['Start Game','New Game','Start new game'])
  await page.getByRole('button',{name,exact:true}).tap({timeout:60000});
 await skipPrologueScene(page,'PROLOG1');
 await page.waitForFunction(()=>{
  const g=(window as any).__game,m=g.missionForProfiling();
  return m.playerControl&&g.sim.money===350&&g.sim.player.grounded;
 });
 const {bike,at}=await page.evaluate(()=>{
  const g=(window as any).__game,r=g.missionForProfiling().runtime;
  // Sample at PLAY so a slow render cannot hide a short line.
  const start=r.world.playMissionAudio;
  g.openingSpeech=[];
  r.world.playMissionAudio=function(slot:number){
   start.call(this,slot);
   if(r.currentThread?.name!=='INTRO1')return;
   const a=g.state().audio,link=a.native.script.links[slot-1];
   g.openingSpeech.push({requested:r.game.missionAudio.slots[slot-1].audioEvent,heard:a.speechPlayed,
    event:link.event,playing:link.playing,other:a.native.script.links[1].playing,subtitle:r.game.missionAudioSubtitle});
  };
  const bike=r.globals.getInt32(60*4,true);
  return {bike,at:r.world.vehiclePosition(bike)};
 });
 // INTROST starts the two lines on entering the neighborhood. Stage a
 // very short trip and complete the download only inside the first scene.
 await launchIntro1AtJohnsonHouse(page,bike,at);
 await page.waitForFunction(()=>{
  const scene=(window as any).__game.missionForProfiling().runtime.game.cutscene;
  return scene.name==='INTRO1A'&&scene.running&&scene.time>0;
 },undefined,{timeout:35000});
 expect(requests).toBeGreaterThan(0);
 release();
 await page.keyboard.press('Space',{delay:120});
 await page.waitForFunction(()=>{
  const scene=(window as any).__game.missionForProfiling().runtime.game.cutscene;
  return scene.name==='INTRO1B'&&scene.running;
 },undefined,{timeout:45000});
 const state=await page.evaluate(()=>{
  const g=(window as any).__game,r=g.missionForProfiling().runtime;
  return {voices:g.openingSpeech,advanced:r.globals.getInt32(216,true)};
 });
 console.log('Opening speech',JSON.stringify(state));
 expect(state.advanced).toBe(1);
 expect(state.voices).toEqual([20001,20002,20016,20000].map((event,i)=>({
  requested:event,event,heard:i+1,playing:true,other:false,subtitle:['INT1_AB','INT1_AC','INT1_AR','INT1_AA'][i],
 })));
});

test('a playing voice outlives a short estimate and ends when the audio host stops it',async({page})=>{
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click();
 await endStoryMission(page);
 await page.evaluate(()=>{
  const r=(window as any).__game.missionForProfiling().runtime;
  r.game.missionAudio.preload(1,20000);r.world.loadMissionAudio(1,20000);
 });
 await page.waitForFunction(()=>(window as any).__game.missionForProfiling().runtime.game.missionAudio.hasLoaded(1));
 const observed=await page.evaluate(()=>{
  const g=(window as any).__game,r=g.missionForProfiling().runtime,m=r.game.missionAudio;
  const sample=()=>({script:!m.hasFinished(1),sound:g.state().audio.native.script.links[0].playing});
  m.play(1,500);r.world.playMissionAudio(1);
  m.service(600);
  const playing=sample();
  r.world.clearMissionAudio(1);m.service(1);
  const stopped=sample();
  return {playing,stopped};
 });
 expect(observed).toEqual({playing:{script:true,sound:true},stopped:{script:false,sound:false}});
});

test('the custom mission event uses one shared bank and plays silently in all four slots',async({page})=>{
 let requests=0;
 page.on('request',req=>{if(req.url().endsWith('/script/bank-291.bin'))requests++;});
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click();
 await endStoryMission(page);
 await page.evaluate(()=>{
  const r=(window as any).__game.missionForProfiling().runtime;
  for(let slot=1;slot<=4;slot++){
   r.game.missionAudio.preload(slot,0xffff);r.world.loadMissionAudio(slot,0xffff);
  }
 });
 await page.waitForFunction(()=>!(window as any).__game.missionForProfiling().runtime.game.missionAudio.anyLoading);
 const state=await page.evaluate(()=>{
  const g=(window as any).__game,r=g.missionForProfiling().runtime,m=r.game.missionAudio;
  const lengths=[1,2,3,4].map(slot=>{
   const ms=r.world.missionAudioLengthMs(0xffff,undefined,slot);
   if(m.play(slot,ms))r.world.playMissionAudio(slot);
   return ms;
  });
  return {lengths,links:g.state().audio.native.script.links};
 });
 expect(requests).toBe(1);
 for(const ms of state.lengths)expect(ms).toBeGreaterThan(2000);
 for(const link of state.links)expect(link).toMatchObject({playing:true,event:65535,volume:-100});
 await page.waitForFunction(()=>!(window as any).__game.missionForProfiling().runtime.game.missionAudio.anyPlaying);
});
