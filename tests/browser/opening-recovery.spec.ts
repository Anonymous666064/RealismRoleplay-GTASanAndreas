import {expect,test} from '@playwright/test';

test.use({isMobile:true,hasTouch:true,viewport:{width:844,height:390}});
for(const police of [false,true])test(police?'the first arrest after the BMX restores the house marker':'dying before boarding the BMX leaves the house mission available',async({page},info)=>{
 test.setTimeout(180000);
 if(!police)await page.setViewportSize({width:568,height:320});
 const errors:string[]=[];
 page.on('pageerror',e=>errors.push(e.message));
 const tap=(name:string)=>page.getByRole('button',{name,exact:true}).tap({timeout:60000});
 await page.goto('/?touch=1');
 await tap('Explore San Andreas');
 await tap('Skip');
 await page.waitForFunction(()=>{
  const g=(window as any).__game,m=g.missionForProfiling();
  return m.playerControl&&m.runtime.game.displayAreaName&&g.sim.money===350&&g.sim.player.grounded;
 });
 if(police){
  await tap('Enter');
  await page.waitForFunction(()=>!!(window as any).__game.fleet().occupiedBike);
  await page.waitForFunction(()=>{
   const g=(window as any).__game,r=g.missionForProfiling().runtime;
   return !g.bikeMount().active&&!r.playerOnAMission()&&!r.game.alreadyRunningAMissionScript;
  });
  await tap('Exit');
  await page.waitForFunction(()=>{
   const g=(window as any).__game;
   return !g.bikeMount().active&&!g.fleet().occupiedBike&&g.sim.player.grounded;
  });
 }
 await page.evaluate(arrest=>{
  const g=(window as any).__game;
  if(!arrest){g.sim.killPlayer();return;}
  const p=g.sim.player.position;
  g.setWantedLevel(2);g.sim.knockdown=8;g.placeCop(p.x+1,p.y+.1,p.z);
 },police);
 const prefix=police?'BUST_':'HOSP_';
 // Control can come back briefly before the player collects the tutorial pickup.
 for(let i=1;i<=(police?4:3);i++){
  const transition=await page.waitForFunction(key=>{
   const m=(window as any).__game.missionForProfiling();
   if(m.playerControl||m.runtime.game.help.message!==key)return false;
   // Inspect the first rendered tutorial frame, before a later mode change can hide a stale control.
   const mode=document.querySelector<HTMLElement>('.touch-controls')!.dataset.mode;
   const box=document.querySelector('.help-box')!.getBoundingClientRect();
   const border=document.querySelector('.widescreen-border.top')!.getBoundingClientRect();
   return {mode,belowBars:box.top>=border.bottom,visible:box.width>0&&box.right<=innerWidth};
  },prefix+i,{timeout:65000});
  expect(await transition.jsonValue()).toEqual({mode:'cutscene',belowBars:true,visible:true});
  if(i===1)await page.screenshot({path:info.outputPath('recovery.png')});
 }
 await page.waitForFunction(()=>{
  const g=(window as any).__game;
  return g.missionForProfiling().playerControl&&g.sim.player.grounded&&g.state().fadeAlpha===0;
 });
 const after=await page.evaluate(()=>{
  const g=(window as any).__game,m=g.missionForProfiling(),r=m.runtime;
  const [x,y,z]=[459,460,461].map(i=>r.globals.getFloat32(i*4,true));
  return {cash:g.sim.money,arrests:r.game.stats.get(133),visits:r.game.stats.get(135),on:r.playerOnAMission(),
   marker:m.radarMarkers(false).some((a:any)=>a.kind==='cylinder'&&Math.hypot(a.position[0]-x,a.position[1]-y)<1),
   blip:m.radarBlips().some((a:any)=>Math.hypot(a.x-x,a.z+y)<1),x,y,z};
 });
 expect(after).toMatchObject({cash:police?150:250,arrests:Number(police),visits:Number(!police),on:false,marker:true,blip:true});
 // Isolate the dispatch gate here. Only the return journey is staged.
 await page.evaluate(({x,y,z})=>(window as any).__game.missionForProfiling().runtime.world.setPedCoordinates(1,x,y,z),after);
 await page.waitForFunction(()=>(window as any).__game.missionForProfiling().runtime.active.some(({thread}:any)=>
  thread.name==='INTRO1'&&thread.thisMustBeTheOnlyMissionRunning));
 expect(await page.evaluate(()=>{
  const g=(window as any).__game,m=g.missionForProfiling(),r=m.runtime;
  return {stage:r.globals.getInt32(448*4,true),passes:r.game.stats.get(147),on:r.playerOnAMission(),
   skipped:[...m.skipped.values()],abandoned:m.gaveUp,faults:g.state().subsystemFaults};
 })).toEqual({stage:0,passes:0,on:true,skipped:[],abandoned:[],faults:[]});
 expect(errors).toEqual([]);
});
