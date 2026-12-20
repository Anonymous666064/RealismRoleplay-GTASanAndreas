import {test,expect} from '@playwright/test';
import {launchIntro1AtJohnsonHouse,rideTutorialToJohnsonHouse,skipPrologueScene} from './introTutorial';

const stagedPass=process.env.SWEEP_STAGED_INTRO1==='1';
const keyboardTravel=process.env.SWEEP_TUTORIAL_KEYBOARD==='1';

for(const scene of ['PROLOG1','PROLOG3',undefined] as const)test(`${scene?`skipping ${scene}`:'playing the full prologue'} hands off to the original BMX tutorial${scene==='PROLOG1'?' and INTRO1 can be retried':keyboardTravel?' and CJ rides it to Grove Street':''}`,async({page})=>{
 test.skip(!scene&&process.env.SWEEP_FULL_PROLOGUE!=='1','set SWEEP_FULL_PROLOGUE=1 to play the full opening');
 test.setTimeout(scene==='PROLOG1'&&stagedPass||scene==='PROLOG3'&&keyboardTravel||!scene?480000:240000);
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 // The staged retry fixture uses automatic saves. Play the uninterrupted
 // prologue through the same explicit campaign menu as a fresh browser.
 await page.goto(scene?'/':'/?campaign');
 const buttons=scene?['Explore San Andreas']:['Start Game','New Game','Start new game'];
 for(const name of buttons)await page.getByRole('button',{name,exact:true}).click({timeout:120000});
 if(scene){
  await skipPrologueScene(page,scene);
  // INTRO checks WAS_CUTSCENE_SKIPPED after CLEAR_CUTSCENE at both sites, then sets $5353 to 1.
  await expect.poll(()=>page.evaluate(()=>{
   const r=(window as any).__game.missionForProfiling().runtime;
   return r.globals.getInt32(5353*4,true);
  }),{timeout:15000}).toBe(1);
 }else{
  await page.waitForFunction(()=>(window as any).__game?.render()?.scriptShake!==undefined);
  await page.evaluate(()=>{
   const g=(window as any).__game,render=g.render(),sample=render.scriptShake;
   const counts:Record<number,number>={};
   render.scriptShake=()=>{
    const angles=sample();
    if(angles&&Math.hypot(angles.pitch,angles.yaw,angles.roll)>0){
     const camera=g.missionForProfiling().runtime.game.camera;
     const duration=Math.round(camera.endShakeTime-camera.startShakeTime);
     counts[duration]=(counts[duration]??0)+1;
    }
    return angles;
   };
   g.introShakeFrames=()=>{render.scriptShake=sample;return counts;};
  });
 }
 await page.waitForFunction(()=>{
  const g=(window as any).__game,m=g?.missionForProfiling();if(!m)return false;
  const r=m.runtime,bike=r.globals.getInt32(60*4,true);
  return m.playerControl&&r.game.displayAreaName&&g.sim.money===350&&r.world.vehicleModel(bike)===481&&m.vehicles.entity(bike)?.body.isEnabled();
 },undefined,{timeout:scene?60000:360000});
 const start=await page.evaluate(()=>{
  const g=(window as any).__game,r=g.missionForProfiling().runtime;
  const bike=r.globals.getInt32(60*4,true),at=r.world.vehiclePosition(bike),cj=r.world.pedPosition(1);
  return {bike,at,cj,area:r.game.currentArea,mission:r.playerOnAMission(),health:g.sim.player.health,branch:r.globals.getInt32(5353*4,true)};
 });
 expect(start).toMatchObject({area:0,mission:true,health:100,branch:scene?1:0});
 if(!scene){
  const frames=await page.evaluate(()=>(window as any).__game.introShakeFrames());
  console.log('Opening camera motion by duration',frames);
  for(const duration of [20000,2500])expect(frames[duration]).toBeGreaterThan(1);
 }
 expect(await page.evaluate(()=>(window as any).__game.render().scriptShake())).toBeUndefined();
 expect(Math.hypot(start.at.x-2246.508,start.at.y+1263.087)).toBeLessThan(2);
 expect(Math.hypot(start.cj.x-2239.367,start.cj.y+1261.939)).toBeLessThan(2);

 if(scene!=='PROLOG1'&&keyboardTravel)await rideTutorialToJohnsonHouse(page,start.bike,start.at);
 else if(scene!=='PROLOG3')await launchIntro1AtJohnsonHouse(page,start.bike,start.at);
 const status=await page.evaluate(()=>(window as any).__game.missionForProfiling().snapshot());
 expect(status.gaveUp).toEqual([]);
 if(scene==='PROLOG1'){
  const skipIntro1Scenes=async()=>{
   for(const name of ['INTRO1A','INTRO1B']){
    await page.waitForFunction(name=>{
     const scene=(window as any).__game.missionForProfiling().runtime.game.cutscene;
     return scene.name===name&&scene.running&&scene.time>0;
    },name,{timeout:35000});
    await page.keyboard.press('Space',{delay:150});
   }
  };
  await test.step('INTRO1 fails at the BMX rendezvous and MAIN offers it again',async()=>{
   await skipIntro1Scenes();
   await page.waitForFunction(()=>{
    const g=(window as any).__game,m=g.missionForProfiling(),r=m.runtime;
    const attempt=r.active.find(({thread}:any)=>thread.name==='INTRO1'&&thread.thisMustBeTheOnlyMissionRunning)?.thread;
    if(!attempt||!m.playerControl||!g.sim.playerCanBeDamaged||g.state().fadeAlpha!==0)return false;
    const bike=attempt.locals.getInt32(37*4,true),cj=r.world.pedPosition(1);
    return r.world.vehicleModel(bike)===481&&Math.hypot(cj.x-970.087,cj.y+1107.776)<6;
   },undefined,{timeout:90000});
   const rewards=await page.evaluate(()=>{
    const g=(window as any).__game,r=g.missionForProfiling().runtime;
    g.intro1Attempt=r.active.find(({thread}:any)=>thread.name==='INTRO1'&&thread.thisMustBeTheOnlyMissionRunning).thread;
    if(!g.sim.damagePlayer(1000,true,{weapon:54})||g.sim.player.health!==0)throw new Error('INTRO1 damage did not make CJ wasted');
    return {respect:r.game.stats.get(224),passes:r.game.stats.get(147)};
   });
   // Inspect the failure screen before hospital cleanup clears all HUD messages.
   const failure=await page.waitForFunction(()=>{
    const g=(window as any).__game;
    if(!g.intro1Attempt.doneDeathArrest||g.sim.player.health!==0)return false;
    return {prompt:document.querySelector('.prompt')!.textContent};
   });
   expect(await failure.jsonValue()).toMatchObject({prompt:expect.not.stringContaining('Get on the bike.')});
   // The original death check takes INTRO1's failure and cleanup path without incrementing $448.
   await page.waitForFunction(()=>{
    const g=(window as any).__game,m=g.missionForProfiling(),r=m.runtime;
    return !r.active.some(({thread}:any)=>thread===g.intro1Attempt)&&!r.playerOnAMission()&&
     !r.game.alreadyRunningAMissionScript&&r.world.isPlayerPlaying(0)&&m.playerControl&&g.sim.player.grounded;
   },undefined,{timeout:90000});
   const after=await page.evaluate(()=>{
    const g=(window as any).__game,r=g.missionForProfiling().runtime;
    const state={respect:r.game.stats.get(224),passes:r.game.stats.get(147),
     progress:r.globals.getInt32(448*4,true),pass:g.intro1Attempt.registeredMissionPass??null};
    const [x,y,z]=[459,460,461].map(i=>r.globals.getFloat32(i*4,true));
    r.world.setPedCoordinates(1,x,y,z);
    return state;
   });
   expect(after).toEqual({...rewards,progress:0,pass:null});
   await page.waitForFunction(()=>{
    const g=(window as any).__game,r=g.missionForProfiling().runtime;
    return r.playerOnAMission()&&r.active.some(({thread}:any)=>
     thread.name==='INTRO1'&&thread.thisMustBeTheOnlyMissionRunning&&thread!==g.intro1Attempt);
   },undefined,{timeout:45000});
   expect(await page.evaluate(()=>(window as any).__game.missionForProfiling().snapshot().gaveUp)).toEqual([]);
  });
  if(stagedPass)await test.step('staged BMX rendezvous register INTRO1 and unlock the original INTRO2 contact',async()=>{
   await skipIntro1Scenes();
   const before=await page.evaluate(()=>{
    const g=(window as any).__game,r=g.missionForProfiling().runtime;
    g.intro1Retry=r.active.find(({thread}:any)=>thread.name==='INTRO1'&&thread.thisMustBeTheOnlyMissionRunning).thread;
    return {cash:r.game.money,respect:r.game.stats.get(224),passes:r.game.stats.get(147)};
   });
   const waitForScript=async(from:number,to:number)=>page.waitForFunction(([from,to])=>{
    const g=(window as any).__game,m=g.missionForProfiling(),t=g.intro1Retry;
    const offset=455276+t.currentInstruction.offset-t.base;
    return m.playerControl&&g.state().fadeAlpha===0&&offset>=from&&offset<to;
   },[from,to],{timeout:90000});
   await waitForScript(462305,464525);
   await page.evaluate(()=>{
    const g=(window as any).__game,r=g.missionForProfiling().runtime,t=g.intro1Retry;
    r.world.warpPedIntoCar(1,t.locals.getInt32(37*4,true));
   });
   const stageRendezvous=async(x:number,y:number,z:number,actors:('CJ'|number)[])=>page.evaluate(({x,y,z,actors})=>{
    const g=(window as any).__game,r=g.missionForProfiling().runtime,t=g.intro1Retry;
    for(const [i,actor] of actors.entries()){
     const ped=actor==='CJ'?1:t.locals.getInt32(actor*4,true);
     const ride=r.world.pedVehicle(ped);
     if(ride>0)r.world.setVehicleCoordinates(ride,x+i*3,y,z);
     else r.world.setPedCoordinates(ped,x+i*3,y,z);
    }
   },{x,y,z,actors});
   // Observe an actual wait after placing CJ alone: the authored gate also requires the other rider.
   const waitForRider=async(file:number,x:number,y:number,local:number,cjX:number,cjY:number,riderRange:number)=>
    page.waitForFunction(({file,x,y,local,cjX,cjY,riderRange})=>{
     const g=(window as any).__game,r=g.missionForProfiling().runtime,t=g.intro1Retry;
     const cj=r.world.pedPosition(1),rider=r.world.pedPosition(t.locals.getInt32(local*4,true));
     return 455276+t.currentInstruction.offset-t.base===file&&Math.abs(cj.x-x)<cjX&&Math.abs(cj.y-y)<cjY&&
      (Math.abs(rider.x-x)>riderRange||Math.abs(rider.y-y)>riderRange)&&!t.registeredMissionPass;
    },{file,x,y,local,cjX,cjY,riderRange},{timeout:15000});
   // The original locate gates and cutscenes run; only travel to the two rendezvous is staged.
   await waitForScript(462506,464525);
   await stageRendezvous(1644.773,-1051.334,22.898,['CJ']);
   await waitForRider(462591,1644.773,-1051.334,67,10,12,12);
   await stageRendezvous(1647.773,-1051.334,22.898,[67]);
   await waitForScript(466766,468865);
   // Let the periodic rider check see Ryder in range before leaving him
   // behind. The mission only freezes a bike on the transition out of range.
   await page.waitForFunction(()=>(window as any).__game.intro1Retry.locals.getInt32(59*4,true)===1,undefined,{timeout:12000});
   await stageRendezvous(2493.820,-1669.910,12.800,['CJ']);
   await waitForRider(466839,2493.820,-1669.910,66,4,3.5,65);
   // Smoke's arrival clears INTRO2J every frame, even with Ryder held
   // across town. The direction stays outside the script's brief queue.
   await stageRendezvous(2490.820,-1669.910,12.800,[65]);
   await page.waitForFunction(()=>{
    const g=(window as any).__game,m=g.missionForProfiling();
    return m.radarBlips().some((b:any)=>b.friendly&&b.waitingRider)&&
     !m.runtime.game.messages.briefs[0]&&!g.intro1Retry.registeredMissionPass;
   },undefined,{timeout:12000});
   const prompt=page.locator('.prompt');
   await expect(prompt).toContainText('Meet Ryder at the blue marker');
   await stageRendezvous(2496.820,-1669.910,12.800,[66,65]);
   await expect(prompt).not.toContainText('Meet Ryder');
   for(const label of [-17756,-18131]){
    await page.waitForFunction(label=>{
     const t=(window as any).__game.intro1Retry;
     return t.sceneSkipIp===label||t.registeredMissionPass==='INTRO_1';
    },label,{timeout:90000});
    await page.keyboard.press('Space',{delay:150});
   }
   await page.waitForFunction(()=>{
    const g=(window as any).__game,m=g.missionForProfiling(),r=m.runtime;
    return g.intro1Retry.registeredMissionPass==='INTRO_1'&&!r.playerOnAMission()&&m.playerControl&&r.game.currentArea===0;
   },undefined,{timeout:45000});
   const after=await page.evaluate(()=>{
    const r=(window as any).__game.missionForProfiling().runtime;
    return {cash:r.game.money,respect:r.game.stats.get(224),passes:r.game.stats.get(147),progress:r.globals.getInt32(448*4,true)};
   });
   expect(after).toEqual({cash:before.cash,respect:before.respect+3,passes:before.passes+1,progress:1});
   // INTROST requires the Johnson house's save tutorial before it recreates the Ryder contact.
   const settledArea=(area:number)=>page.waitForFunction(area=>{
    const s=(window as any).__game.state();
    return s.lighting.area===area&&s.player.grounded&&!s.entryExits.loading&&s.fadeAlpha===0;
   },area,{timeout:90000});
   await page.evaluate(()=>{
    const g=(window as any).__game,r=g.missionForProfiling().runtime;
    if(r.world.pedVehicle(1)>0)r.world.warpPedFromCarToCoord(1,2495.7,-1689,13.5);
    const floor=g.groundAt(2495.33,1690.75,16);
    if(floor===null)throw new Error('The Johnson house porch is not loaded.');
    g.placePlayer(2495.33,floor,1690.75);
   });
   await settledArea(3);
   await page.waitForFunction(()=>{
    const m=(window as any).__game.missionForProfiling(),r=m.runtime;
    return m.playerControl&&r.globals.getInt32(65*4,true)===2;
   },undefined,{timeout:45000});
   // The save tutorial borrows the camera at the narrow interior door.
   // On return the player is still there, with no movement to free the lens.
   await page.waitForFunction(()=>!(window as any).__game.render().fixedCamera);
   const house=await page.evaluate(()=>{
    const r=(window as any).__game.render();
    return {opacity:r.nativeCharacter.alpha,distance:r.followDistance};
   });
   console.log('After house tutorial',house);
   expect(house.opacity).toBe(1);
   if(process.env.SWEEP_SAVE_INTRO1==='1'){
    await page.evaluate(async()=>{
     const path='/src/assets/scmSavePoints.ts',{readInitialSavePoints}=await import(path);
     const bytes=new Uint8Array(await(await fetch('/play/world/files/scripts/main.scm')).arrayBuffer());
     const point=readInitialSavePoints(bytes).find((point:import('../../src/assets/scmSavePoints').ScmSavePoint)=>point.slot===0);
     if(!point)throw new Error('Johnson house save disc missing');
     const [x,y,z]=point.pickup,g=(window as any).__game,floor=g.groundAt(x,-y,z+1);
     if(floor===null)throw new Error('Johnson house save disc has no floor');
     g.missionForProfiling().runtime.world.setPedCoordinatesNoOffset(1,x,y,floor);
    });
    const attempts=await page.evaluate(()=>(window as any).__game.missionForProfiling().runtime.game.stats.get(146));
    expect(attempts).toBeGreaterThanOrEqual(2); // failed rendezvous and successful retry
    await page.getByRole('button',{name:'Save checkpoint',exact:true}).click({timeout:20000});
    await expect(page.locator('.prompt')).toContainText('Game saved.');
    const checkpoint=await page.evaluate(()=>JSON.parse(localStorage.getItem('web-gta.progress.v1')!).savedLocation.intro);
    expect(checkpoint).toMatchObject({passes:after.passes,progress:1,respect:after.respect,tutorial:2,attempts,lastPassed:'INTRO_1'});
    expect(checkpoint.flags).toContain('pedalling');
    await page.reload();
    await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:120000});
    await settledArea(3);
    await expect.poll(()=>page.evaluate(()=>{
     const r=(window as any).__game.missionForProfiling().runtime;
     return {cash:r.game.money,respect:r.game.stats.get(224),passes:r.game.stats.get(147),progress:r.globals.getInt32(448*4,true),
      attempts:r.game.stats.get(146),lastPassed:r.game.missionPassedKey,intro:r.active.some(({thread}:any)=>thread.name==='INTRO'),tutorial:r.globals.getInt32(65*4,true)};
    }),{timeout:45000}).toEqual({...after,intro:false,tutorial:2,attempts,lastPassed:'INTRO_1'});
   }
   await page.evaluate(()=>{
    const g=(window as any).__game,p=g.state().player.position;
    g.placePlayer(2497.5,p.y,1694.5);
   });
   await page.waitForFunction(()=>(window as any).__game.state().entryExits.state===0);
   await page.evaluate(()=>{
    const g=(window as any).__game,floor=g.groundAt(2496.05,1692.73,1016);
    if(floor===null)throw new Error('The Johnson house exit floor is not loaded.');
    g.placePlayer(2496.05,floor,1692.73);
   });
   await settledArea(0);
   await page.waitForFunction(()=>{
    const r=(window as any).__game.missionForProfiling().runtime;
    const contact=r.game.radar.traces[r.game.radar.index(r.globals.getInt32(439*4,true))];
    return r.active.some(({thread}:any)=>thread.name==='INT'&&thread.base===0)&&
     contact?.sprite===r.globals.getInt32(443*4,true);
   },undefined,{timeout:30000});
   await page.evaluate(()=>{
    const r=(window as any).__game.missionForProfiling().runtime;
    const [x,y,z]=[465,466,467].map(i=>r.globals.getFloat32(i*4,true));
    r.world.setPedCoordinates(1,x,y,z);
   });
   await page.waitForFunction(()=>{
    const r=(window as any).__game.missionForProfiling().runtime;
    return r.playerOnAMission()&&r.active.some(({thread}:any)=>thread.name==='INTRO2'&&thread.thisMustBeTheOnlyMissionRunning);
   },undefined,{timeout:45000});
   expect(await page.evaluate(()=>(window as any).__game.missionForProfiling().snapshot().gaveUp)).toEqual([]);
  });
 }
 expect(errors).toEqual([]);
});
