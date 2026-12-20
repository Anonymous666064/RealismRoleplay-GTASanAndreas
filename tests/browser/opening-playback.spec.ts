import {expect,test} from '@playwright/test';
import {launchIntro1AtJohnsonHouse,skipPrologueScene} from './introTutorial';

for(const id of [11,12])test(`${id===11?'Big Smoke and Sweet & Kendl':'Ryder'} keeps the camera and speech together through slow frames`,async({page})=>{
 test.setTimeout(320000);
 await page.addInitScript(()=>{
  const frame=window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame=callback=>frame(time=>{
   if((window as any).slowFrames)setTimeout(()=>callback(performance.now()),350);
   else callback(time);
  });
 });
 await page.goto('/?campaign');
 for(const name of ['Start Game','New Game','Start new game'])
  await page.getByRole('button',{name,exact:true}).click({timeout:60000});
 await skipPrologueScene(page,'PROLOG1');
 await page.waitForFunction(()=>{
  const g=(window as any).__game;
  return g.missionForProfiling().playerControl&&g.sim.money===350&&g.sim.player.grounded;
 });
 const {bike,at}=await page.evaluate(id=>{
  const g=(window as any).__game,r=g.missionForProfiling().runtime;
  g.playback=[];g.lines=[];g.cues=[];
  const messages=r.game.messages,say=messages.addMessageJump;
  messages.addMessageJump=function(key:string,...args:any[]){
   if(r.game.cutscene.running)g.cues.push(key);
   return say.call(this,key,...args);
  };
  r.game.cutscene.onPlayback=(scene:any)=>g.playback.push(scene);
  const play=r.world.playMissionAudio;
  r.world.playMissionAudio=function(slot:number){
   play.call(this,slot);
   const link=g.state().audio.native.script.links[slot-1];
   if(link?.playing)g.lines.push(link.event);
  };
  const bike=r.globals.getInt32(60*4,true),at=r.world.vehiclePosition(bike);
  if(id===12){
   // Isolate Ryder without completing the preceding bike chase.
   for(const slot of [...r.active])if(slot.thread.base>0)r.terminateAllWithName(slot.thread.name);
   r.game.alreadyRunningAMissionScript=false;
   r.loadAndLaunchMission(id);
  }
  return {bike,at};
 },id);
 if(id===11)await launchIntro1AtJohnsonHouse(page,bike,at);
 const names=id===11?['INTRO1A','INTRO1B']:['INTRO2A'];
 for(const name of names){
  await page.waitForFunction(name=>{
   const g=(window as any).__game,c=g.cutscene();
   return c?.name===name.toLowerCase()&&c.running&&c.timeMs>1000;
  },name,{timeout:50000});
  await page.evaluate(()=>{(window as any).slowFrames=true;});
  await page.waitForTimeout(3200);
  await page.evaluate(()=>{(window as any).slowFrames=false;});
  await page.waitForTimeout(500);
  const drift=await page.evaluate(()=>{
   const w=window as any,g=w.__game;
   return g.missionForProfiling().runtime.game.cutsceneTrack.stream.playedMs()-g.cutscene().timeMs;
  });
  await page.mouse.move(400,300);await page.mouse.down();await page.mouse.move(480,330);await page.mouse.up();
  await page.waitForTimeout(500);
  expect(await page.evaluate(()=>(window as any).__game.cutscene()?.name)).toBe(name.toLowerCase());
  console.log(name,'audio lead (ms)',drift);
  expect(Math.abs(drift)).toBeLessThan(300);
  if(process.env.SWEEP_FULL_CUTSCENES!=='1')return;
  await page.waitForFunction(name=>(window as any).__game.playback.some((s:any)=>s.name===name),name,{timeout:150000});
 }
 await page.waitForFunction(event=>(window as any).__game.lines.includes(event),id===11?20008:20200);
 const {scenes,lines,cues}=await page.evaluate(()=>{
  const g=(window as any).__game;return {scenes:g.playback,lines:g.lines,cues:g.cues};
 });
 console.log('Opening playback',JSON.stringify({scenes,lines,cues}));
 for(const [prefix,count] of id===11?[['INT1A',15],['INT1B',26]] as const:[['INT2A',11]] as const)
  expect(cues.filter((key:string)=>key.startsWith(prefix))).toHaveLength(count);
 expect(scenes).toEqual(names.map(name=>expect.objectContaining({name,outcome:'finished'})));
 expect(lines.filter((n:number)=>n>=20000&&n<=20200).slice(0,id===11?4:1)).toEqual(id===11?[20001,20002,20016,20000]:[20200]);
});
