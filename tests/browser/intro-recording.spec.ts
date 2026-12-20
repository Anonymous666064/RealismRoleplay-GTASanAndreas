import {expect,test} from '@playwright/test';
import {launchIntro1AtJohnsonHouse,skipPrologueScene} from './introTutorial';

test.use({hasTouch:true,isMobile:true,viewport:{width:667,height:375}});
for(const retry of [false,true])test(retry?'Resume retries the interrupted INTRO1 recording before handing over the BMX':
 'a cold car recording cannot let the player walk during the INTRO1B fade',async({page},info)=>{
 test.setTimeout(120000);
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await skipPrologueScene(page,'PROLOG1');
 await page.waitForFunction(()=>{
  const g=(window as any).__game,m=g.missionForProfiling(),r=m.runtime;
  return m.playerControl&&r.game.displayAreaName&&g.sim.money===350&&g.sim.player.grounded;
 });
 const {bike,at}=await page.evaluate(retry=>{
  const g=(window as any).__game,m=g.missionForProfiling(),r=m.runtime;
  const bike=r.globals.getInt32(60*4,true);
  const store=g.carRecordings(),open=store.fetchArchive.bind(store);
  store.fetchArchive=async()=>{
   store.fetchArchive=open;
   await new Promise<void>(resolve=>{g.releaseArchive=resolve;});
   if(retry)throw new TypeError('Interrupted recording download');
   return open();
  };
  return {bike,at:r.world.vehiclePosition(bike)};
 },retry);
 await launchIntro1AtJohnsonHouse(page,bike,at);
 for(const name of ['INTRO1A','INTRO1B']){
  await page.waitForFunction(name=>{
   const scene=(window as any).__game.missionForProfiling().runtime.game.cutscene;
   return scene.name===name&&scene.running&&scene.time>0;
  },name,{timeout:35000});
  await page.keyboard.press('Space',{delay:120});
 }
 await page.waitForFunction(()=>!!(window as any).__game.releaseArchive);
 const sample=()=>page.evaluate(()=>{
  const g=(window as any).__game,m=g.missionForProfiling(),r=m.runtime;
  const t=r.active.find(({thread}:any)=>thread.name==='INTRO1')?.thread;
  return {ip:t?.ip-t?.base,tick:g.state().tick,frames:g.state().frameProfile.frames,
   position:r.world.pedPosition(1),fade:g.state().fadeAlpha,loaded:r.game.vehicleRecordings.hasRecordingFileBeenLoaded(201)};
 });
 const before=await sample();
 await page.keyboard.down('w');
 await expect(page.getByText('Loading mission data…',{exact:true})).toBeVisible({timeout:5000});
 const layout=await page.evaluate(()=>{
  const notice=document.querySelector('.prompt')!.getBoundingClientRect();
  const title=document.querySelector('.mission-title')!.getBoundingClientRect();
  return {gap:title.top-notice.bottom,center:notice.x+notice.width/2-innerWidth/2};
 });
 expect(layout.gap).toBeGreaterThan(4);
 expect(Math.abs(layout.center)).toBeLessThan(1);
 await page.screenshot({path:info.outputPath('loading.png')});
 await page.keyboard.up('w');
 const after=await sample();
 console.log('INTRO1B load',JSON.stringify({before,after}));
 await page.evaluate(()=>(window as any).__game.releaseArchive());
 expect(after).toMatchObject({loaded:false,ip:2448,fade:255});
 expect(after.position).toEqual(before.position);
 expect(after.tick).toBe(before.tick);
 expect(after.frames-before.frames).toBeLessThanOrEqual(8);
 if(retry){
  await expect(page.getByText('Mission data could not be loaded. Resume to retry.')).toBeVisible();
  expect((await sample()).tick).toBe(before.tick);
  await page.getByRole('button',{name:'Resume game',exact:true}).click();
 }
 // The recording is removed before the bike handoff. Observe the
 // moving car while the timeline still owns its playback slot.
 await page.waitForFunction(()=>{
  const r=(window as any).__game.missionForProfiling().runtime;
  return r.game.vehicleRecordings.playbacks.some((p:any)=>p?.fileNumber===201&&p.runningTime>0);
 },undefined,{timeout:30000});
 await page.waitForFunction(()=>{
  const g=(window as any).__game,m=g.missionForProfiling(),r=m.runtime;
  return !r.game.vehicleRecordings.hasRecordingFileBeenLoaded(201)&&m.playerControl&&g.state().fadeAlpha===0&&
   r.active.some(({thread:t}:any)=>t.name==='INTRO1'&&t.ip-t.base===7051);
 },undefined,{timeout:45000});
 await expect(page.locator('.prompt.load-notice')).toHaveCount(0);
});
