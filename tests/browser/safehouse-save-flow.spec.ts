import {inspectHead} from './inspectHead';
import {test,expect,type Page} from '@playwright/test';
import {writeFileSync} from 'node:fs';
import {endStoryMission} from './freeRoam';
import {ENEX} from '../../src/world/nativeEntryExits';

const play=(page:Page)=>page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:90000});
const saveMenu=(page:Page)=>page.getByRole('dialog',{name:'Save game'});
const confirmSave=(page:Page)=>saveMenu(page).getByRole('button',{name:'Save checkpoint'}).click({timeout:15000});
async function enterHouse(page:Page,url='/',start=play){
 await page.goto(url);await start(page);await endStoryMission(page);
 await page.waitForFunction(()=>{const s=(window as any).__game.state();return s.entryExits?.count===376&&s.player.grounded&&!s.terrainHold;},undefined,{timeout:60000});
 await page.evaluate(()=>{const g=(window as any).__game;g.placePlayer(2495.33,g.groundAt(2495.33,1690.75,16),1690.75);});
 await page.waitForFunction(()=>{const s=(window as any).__game.state();return s.lighting.area===3&&!s.entryExits.loading&&s.player.grounded&&s.fadeAlpha===0;},undefined,{timeout:120000});
 expect(await page.evaluate(()=>(window as any).__game.state().entryExits.stack)).toEqual(['CARLS']);
 const point=await page.evaluate(async()=>{const path='/src/assets/scmSavePoints.ts',{readInitialSavePoints}=await import(path);return readInitialSavePoints(new Uint8Array(await(await fetch('/play/world/files/scripts/main.scm')).arrayBuffer())).find((p:any)=>p.slot===0);});
 expect(point).toBeDefined();return point;
}

test('a safehouse save waits for confirmation and cancellation releases the original script',async({page},testInfo)=>{
 test.setTimeout(120000);
 const point=await enterHouse(page),errors:string[]=[];
 page.on('pageerror',error=>errors.push(error.message));
 const touchDisc=()=>page.evaluate(point=>{
  const game=(window as any).__game,w=game.missionForProfiling().runtime.world,[x,y,z]=point.pickup;
  const floor=game.groundAt(x,-y,z+1);if(floor===null)throw new Error('No floor beneath the save disc.');
  game.sim.player.health=25;
  w.setPedCoordinatesNoOffset(1,x,y,floor);
 },point);
 await touchDisc();
 const menu=saveMenu(page);
 await expect(menu).toBeVisible({timeout:10000});
 await page.screenshot({path:testInfo.outputPath('checkpoint-menu.png')});
 const read=()=>page.evaluate(()=>{
  const game=(window as any).__game,m=game.missionForProfiling(),w=m.runtime.world;
  return {time:game.gameTimeMs(),health:game.sim.player.health,paused:game.state().paused,control:m.playerControl,
   menuFinished:w.hasSaveGameFinished(),saved:!!JSON.parse(localStorage.getItem('web-gta.progress.v1')??'{}').savedLocation};
 });
 const opened=await read();
 expect(opened).toMatchObject({health:25,paused:true,control:false,menuFinished:false,saved:false});
 await page.waitForTimeout(350);
 expect(await read()).toEqual(opened);
 await menu.getByRole('button',{name:'Cancel'}).click();
 await expect(menu).toBeHidden();
 await expect.poll(read,{timeout:10000}).toMatchObject({health:25,paused:false,control:true,menuFinished:true,saved:false});
 await touchDisc();
 await expect(menu).toBeVisible({timeout:10000});
 await page.keyboard.press('Escape');
 await expect(menu).toBeHidden();
 await expect.poll(read,{timeout:10000}).toMatchObject({health:25,paused:false,control:true,menuFinished:true,saved:false});
 expect(errors).toEqual([]);
});

test.describe('campaign checkpoints',()=>{
 test.use({hasTouch:true,isMobile:true,viewport:{width:667,height:375}});
 async function openHouseSlots(page:Page){
  const tap=(name:string)=>page.getByRole('button',{name,exact:true}).tap({timeout:30000});
  const point=await enterHouse(page,'/?campaign&touch=1',async()=>{
   await tap('Start Game');await tap('New Game');await tap('Start new game');
  });
  await page.evaluate(([x,y,z])=>{
   const game=(window as any).__game,floor=game.groundAt(x,-y,z+1);
   if(floor===null)throw Error('No floor at the safehouse save point');
   game.sim.money=523;
   game.missionForProfiling().runtime.world.setPedCoordinatesNoOffset(1,x,y,floor);
  },point.pickup);
  const menu=saveMenu(page);
  await expect(menu).toBeVisible({timeout:15000});
  return {menu,tap};
 }
 test('turning upright in the save slots holds the game on return to the house',async({page})=>{
  test.setTimeout(90000);
  const {menu,tap}=await openHouseSlots(page);
  const rotate=page.locator('.touch-rotate');
  await page.setViewportSize({width:375,height:667});
  await expect(menu).toBeVisible();
  await expect(rotate).toBeHidden();
  await tap('Cancel');
  await expect(menu).toBeHidden();
  await expect(rotate).toBeVisible({timeout:3000});
  const read=()=>page.evaluate(()=>{
   const g=(window as any).__game;
   return {paused:g.state().paused,time:g.gameTimeMs()};
  });
  const held=await read();
  expect(held.paused).toBe(true);
  await page.setViewportSize({width:667,height:375});
  await expect(rotate).toBeHidden();
  expect(await read()).toEqual(held);
  await tap('Resume game');
  await expect.poll(async()=>(await read()).time).toBeGreaterThan(held.time);
  await expect(menu).toBeHidden();
 });
 test('the eighth slot saves and resumes inside the house through the campaign menu',async({page})=>{
  test.setTimeout(150000);
  const {menu,tap}=await openHouseSlots(page);
  await tap('Slot 8 Empty');
  await tap('Save checkpoint');
  await expect(menu).toBeHidden();
  const slot=await page.evaluate(()=>[localStorage.getItem('web-gta.progress.v1'),localStorage.getItem('web-gta.progress.v1.slot8')]);
  expect(slot[0]).toBeNull();
  expect(JSON.parse(slot[1]!).money).toBe(523);
  await page.reload();
  await tap('Start Game');await tap('Load Game');
  await expect(page.getByRole('button',{name:'Slot 1 Empty'})).toBeDisabled();
  await tap('Slot 8 Saved game');await tap('Load selected game');
  await page.waitForFunction(()=>{
   const game=(window as any).__game,s=game?.state(),r=game?.missionForProfiling()?.runtime;
   return s?.lighting.area===3&&s.player.grounded&&!s.terrainHold&&s.fadeAlpha===0&&game.sim.money===523&&
    r&&!r.active.some(({thread}:any)=>thread.name==='INTRO');
  },undefined,{timeout:90000});
  expect(await page.evaluate(()=>localStorage.getItem('web-gta.progress.v1.slot8'))).toBe(slot[1]);
 });
});

test.describe('touch checkpoint',()=>{
 test.use({hasTouch:true,isMobile:true,viewport:{width:844,height:390}});
 test('a confirmed branched save survives the page being hidden and reloads inside the safehouse',async({page})=>{
  test.setTimeout(150000);
  await page.addInitScript(()=>localStorage.setItem('grove-touch-v1',JSON.stringify({steering:'stick',steeringChosen:true})));
  const point=await enterHouse(page,'/?touch=1');
  await page.evaluate(async([x,y,z]:number[])=>{
   const path='/src/engine/ScmGameState.ts';
   const {STAT_MISSIONS_PASSED,STAT_PROGRESS_MADE,STAT_RESPECT_MISSION}=await import(/* @vite-ignore */ path);
   const game=(window as any).__game,floor=game.groundAt(x,-y,z+1);
   if(floor===null)throw new Error('No safehouse floor beneath the save disc.');
   game.sim.money=523;
   const r=game.missionForProfiling().runtime;
   for(const [id,value] of [[65,3],[448,2],[452,5],[453,1],[454,2],[455,1]])r.globals.setInt32(id*4,value,true);
   for(const [stat,value] of [[STAT_MISSIONS_PASSED,11],[STAT_PROGRESS_MADE,11],[STAT_RESPECT_MISSION,41]])r.game.stats.set(stat,value);
   r.world.setPedCoordinatesNoOffset(1,x,y,floor);
  },point.pickup);
  await saveMenu(page).getByRole('button',{name:'Save checkpoint'}).tap({timeout:15000});
  await expect(saveMenu(page)).toBeHidden();
  expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('web-gta.progress.v1')!).savedLocation.intro))
   .toEqual({stage:7,ryder:1,smoke:2,loc:1,tutorial:3,passes:11,progress:11,respect:41});
  await page.evaluate(()=>{
   Object.defineProperty(document,'hidden',{configurable:true,value:true});
   document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.reload();
  await page.getByRole('button',{name:'Explore San Andreas',exact:true}).tap({timeout:90000});
  await page.waitForFunction(()=>{
   const game=(window as any).__game,s=game?.state(),r=game?.missionForProfiling()?.runtime;
   return s?.lighting.area===3&&s.player.grounded&&!s.terrainHold&&s.fadeAlpha===0&&game.sim.money===523&&
    r&&r.globals.getInt32(452*4,true)===5&&r.globals.getInt32(453*4,true)===1&&r.globals.getInt32(454*4,true)===2&&r.globals.getInt32(455*4,true)===1&&
    !r.active.some(({thread}:any)=>thread.name==='INTRO');
  },undefined,{timeout:90000});
  // Leave through CARLS before approaching the outdoor contact. Teleporting from
  // the bedroom to street coordinates leaves the player falling in the interior.
  await page.evaluate(()=>{
   const g=(window as any).__game,floor=g.groundAt(2496.05,1692.73,1016);
   if(floor===null)throw Error('No floor at the interior exit');
   g.placePlayer(2496.05,floor,1692.73);
  });
  await page.waitForFunction(()=>{
   const s=(window as any).__game.state();
   return s.lighting.area===0&&!s.entryExits.stack.length&&!s.entryExits.loading&&s.player.grounded&&s.fadeAlpha===0;
  },undefined,{timeout:45000});
  await page.evaluate(()=>{
   const r=(window as any).__game.missionForProfiling().runtime;
   const [x,y,z]=[465,466,467].map(i=>r.globals.getFloat32(i*4,true));
   r.world.setPedCoordinates(1,x,y,z);
  });
  await page.waitForFunction(()=>{
   const r=(window as any).__game.missionForProfiling().runtime;
   return r.playerOnAMission()&&r.active.some(({thread}:any)=>thread.name==='RYDER3'&&thread.thisMustBeTheOnlyMissionRunning);
  },undefined,{timeout:45000});
 });

 for(const ryder of [2,3] as const)
 test(`${ryder===2?'Catalyst advances to Robbing Uncle Sam':'Robbing Uncle Sam retires the Ryder contact'} after touch reload`,async({page})=>{
  test.setTimeout(150000);
  await page.addInitScript(ryder=>{
   localStorage.setItem('grove-touch-v1',JSON.stringify({steering:'stick',steeringChosen:true}));
   localStorage.setItem('web-gta.progress.v1',JSON.stringify({version:1,savedLocation:{
    x:2495,y:-1680,z:13.3,heading:0,timeMinutes:600,
    intro:{stage:7,ryder,tutorial:3,passes:7+ryder,progress:7+ryder,respect:ryder===2?37:42},
   }}));
  },ryder);
  await page.goto('/?touch=1');
  await page.getByRole('button',{name:'Explore San Andreas',exact:true}).tap({timeout:90000});
  await page.waitForFunction(ryder=>{
   const game=(window as any).__game,s=game?.state(),r=game?.missionForProfiling()?.runtime;
   return s?.player.grounded&&s.fadeAlpha===0&&r?.globals.getInt32(453*4,true)===ryder;
  },ryder,{timeout:90000});
  if(ryder===3){
   expect(await page.evaluate(async()=>{
    const path='/src/simulation/nativeGangWeapons.ts',{gangWeapons}=await import(/* @vite-ignore */ path);
    const r=(window as any).__game.missionForProfiling().runtime;
    return {marker:r.globals.getInt32(436*4,true),upgraded:r.game.stats.get(310),weapons:gangWeapons(1),
     active:r.active.some(({thread}:any)=>thread.name==='RYDER')};
   })).toEqual({marker:0,upgraded:1,weapons:[22,32,0],active:false});
   return;
  }
  await page.evaluate(()=>{
   const r=(window as any).__game.missionForProfiling().runtime;
   const [x,y,z]=[465,466,467].map(i=>r.globals.getFloat32(i*4,true));
   r.world.setPedCoordinates(1,x,y,z);
  });
  await page.waitForFunction(()=>{
   const r=(window as any).__game.missionForProfiling().runtime;
   return r.playerOnAMission()&&r.active.some(({thread}:any)=>thread.name==='RYDER2'&&thread.thisMustBeTheOnlyMissionRunning);
  },undefined,{timeout:45000});
 });

 test('a Wrong Side of the Tracks checkpoint launches Just Business on touch',async({page})=>{
  test.setTimeout(150000);
  await page.addInitScript(()=>{
   localStorage.setItem('grove-touch-v1',JSON.stringify({steering:'stick',steeringChosen:true}));
   localStorage.setItem('web-gta.progress.v1',JSON.stringify({version:1,savedLocation:{
    x:2495,y:-1680,z:13.3,heading:0,timeMinutes:900,
    intro:{stage:6,smoke:3,tutorial:3,passes:9,progress:9,respect:34},
   }}));
  });
  await page.goto('/?touch=1');
  await page.getByRole('button',{name:'Explore San Andreas',exact:true}).tap({timeout:90000});
  await page.waitForFunction(()=>{
   const game=(window as any).__game,s=game?.state(),r=game?.missionForProfiling()?.runtime;
   return s?.player.grounded&&s.fadeAlpha===0&&r?.globals.getInt32(454*4,true)===3;
  },undefined,{timeout:90000});
  await page.evaluate(()=>{
   const r=(window as any).__game.missionForProfiling().runtime;
   const [x,y,z]=[468,469,470].map(i=>r.globals.getFloat32(i*4,true));
   r.world.setPedCoordinates(1,x,y,z);
  });
  await page.waitForFunction(()=>{
   const r=(window as any).__game.missionForProfiling().runtime;
   return r.playerOnAMission()&&r.active.some(({thread}:any)=>thread.name==='DRUGS1'&&thread.thisMustBeTheOnlyMissionRunning);
  },undefined,{timeout:45000});
 });

 for(const loc of [3,4] as const)
 test(`${loc===3?'Management Issues unlocks House Party':'House Party setup resumes at Grove Street'} after touch reload`,async({page})=>{
  test.setTimeout(150000);
  await page.addInitScript(loc=>{
   localStorage.setItem('grove-touch-v1',JSON.stringify({steering:'stick',steeringChosen:true}));
   localStorage.setItem('web-gta.progress.v1',JSON.stringify({version:1,savedLocation:{
    x:2495,y:-1680,z:13.3,heading:0,timeMinutes:loc===4?1380:900,
    intro:{stage:6,smoke:1,loc,tutorial:3,passes:10,progress:10,respect:38},
   }}));
  },loc);
  await page.goto('/?touch=1');
  await page.getByRole('button',{name:'Explore San Andreas',exact:true}).tap({timeout:90000});
  await page.waitForFunction(loc=>{
   const game=(window as any).__game,s=game?.state(),r=game?.missionForProfiling()?.runtime;
   return s?.player.grounded&&s.fadeAlpha===0&&r?.globals.getInt32(455*4,true)===loc&&
    r.globals.getInt32(1939*4,true)===(loc===4?1:0);
  },loc,{timeout:90000});
  await page.evaluate(first=>{
   const r=(window as any).__game.missionForProfiling().runtime;
   const [x,y,z]=[first,first+1,first+2].map(i=>r.globals.getFloat32(i*4,true));
   r.world.setPedCoordinates(1,x,y,z);
  },loc===4?474:471);
  await page.waitForFunction(()=>{
   const r=(window as any).__game.missionForProfiling().runtime;
   return r.playerOnAMission()&&r.active.some(({thread}:any)=>thread.name==='MUSIC5'&&thread.thisMustBeTheOnlyMissionRunning);
  },undefined,{timeout:45000});
 });

 test('a Cesar Vialpando checkpoint keeps the lowrider garages and parked car on touch',async({page})=>{
  test.setTimeout(150000);
  await page.addInitScript(()=>{
   localStorage.setItem('grove-touch-v1',JSON.stringify({steering:'stick',steeringChosen:true}));
   localStorage.setItem('web-gta.progress.v1',JSON.stringify({version:1,savedLocation:{
    x:2495,y:-1680,z:13.3,heading:0,timeMinutes:600,
    intro:{stage:9,tutorial:3,passes:9,progress:9,respect:34},
   }}));
  });
  await page.goto('/?touch=1');
  await page.getByRole('button',{name:'Explore San Andreas',exact:true}).tap({timeout:90000});
  await page.waitForFunction(()=>{
   const game=(window as any).__game,s=game?.state(),r=game?.missionForProfiling()?.runtime;
   return s?.player.grounded&&s.fadeAlpha===0&&r?.globals.getInt32(452*4,true)===7;
  },undefined,{timeout:90000});
  expect(await page.evaluate(()=>{
   const r=(window as any).__game.missionForProfiling().runtime;
   const global=(i:number)=>r.globals.getInt32(i*4,true);
   const icon=(i:number)=>r.game.radar.traces[r.game.radar.index(global(i))]?.sprite;
   const garage=(name:string)=>r.game.garages.garages[r.game.garages.numberByName(name)]?.inactive;
   const generator=r.game.carGenerators.at(global(2789));
   return {markers:[icon(414),icon(408)],garage:[garage('MODLAST'),garage('BODLAWN')],
    sweet:global(435),lowrider:global(195),model:generator.modelId,generating:generator.generateCount>0};
  })).toEqual({markers:[27,27],garage:[false,false],sweet:0,lowrider:1,model:567,generating:true});
 });

 test('a failed Ryder attempt survives the save disc without awarding a pass or losing the retry scene',async({page})=>{
  test.setTimeout(150000);
  await page.addInitScript(()=>localStorage.setItem('grove-touch-v1',JSON.stringify({steering:'stick',steeringChosen:true})));
  const point=await enterHouse(page,'/?touch=1');
  // Stage the first pass and a restart during INTRO2's WAIT at 483096.
  // The real wrapper, failure path and cleanup run on the next game tick.
  const result=await page.evaluate(async()=>{
   const path='/src/engine/ScmGameState.ts';
   const {STAT_MISSIONS_PASSED,STAT_PROGRESS_MADE,STAT_RESPECT_MISSION}=await import(/* @vite-ignore */ path);
   const game=(window as any).__game,m=game.missionForProfiling(),r=m.runtime;
   for(const [i,n] of [[65,3],[448,1]])r.globals.setInt32(i*4,n,true);
   for(const [stat,value] of [[STAT_MISSIONS_PASSED,1],[STAT_PROGRESS_MADE,1],[STAT_RESPECT_MISSION,3]])r.game.stats.set(stat,value);
   r.loadAndLaunchMission(12);
   const t=r.active[0].thread,start=game.gameTimeMs();
   t.name='INTRO2';t.stack.push(t.base+477901-477883);t.ip=t.base+483101-477883;t.wakeTime=start+1000;
   r.globals.setInt32(r.game.onAMissionFlag,1,true);
   const restart=r.world.isPlayerRestarting;
   r.world.isPlayerRestarting=()=>true;
   try{
    while(!t.terminated&&game.gameTimeMs()-start<2000)await new Promise(requestAnimationFrame);
    return {failed:r.globals.getInt32(6056,true),elapsed:game.gameTimeMs()-start,restarted:t.doneDeathArrest,
     pass:r.game.stats.get(STAT_MISSIONS_PASSED),onMission:r.playerOnAMission(),interrupted:!!m.interruptedMission};
   }finally{r.world.isPlayerRestarting=restart;}
  });
  console.log('Ryder restart',result);
  expect(result).toMatchObject({failed:1,restarted:true,pass:1,onMission:false,interrupted:false});
  expect(result.elapsed).toBeLessThan(1000);
  await page.evaluate(([x,y,z]:number[])=>{
   const g=(window as any).__game;
   g.missionForProfiling().runtime.world.setPedCoordinatesNoOffset(1,x,y,g.groundAt(x,-y,z+1));
  },point.pickup);
  await saveMenu(page).getByRole('button',{name:'Save checkpoint'}).tap({timeout:15000});
  await expect(saveMenu(page)).toBeHidden();
  const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('web-gta.progress.v1')!).savedLocation.intro);
  expect(saved).toMatchObject({tutorial:3,passes:1,respect:3,flags:expect.arrayContaining(['ryderFailed'])});
  await page.reload();await play(page);
  await page.waitForFunction(()=>{
   const g=(window as any).__game,s=g?.state(),r=g?.missionForProfiling()?.runtime;
   return s?.lighting.area===3&&s.player.grounded&&s.fadeAlpha===0&&r?.active.some(({thread}:any)=>thread.name==='INT');
  },undefined,{timeout:60000});
  const restored=await page.evaluate(()=>{
   const r=(window as any).__game.missionForProfiling().runtime;
   return {failed:r.globals.getInt32(6056,true),stage:r.globals.getInt32(448*4,true),
    contacts:r.active.filter(({thread}:any)=>thread.name==='INT').length,onMission:r.playerOnAMission()};
  });
  expect(restored).toEqual({failed:1,stage:1,contacts:1,onMission:false});
 });

 test('a legacy save points to Ryder and a call skip beside a car stays on foot',async({page})=>{
  test.setTimeout(150000);
  await page.addInitScript(()=>{
   localStorage.setItem('web-gta.progress.v1',JSON.stringify({version:1,savedLocation:{
    x:2495,y:-1675,z:13.3,heading:0,timeMinutes:600,intro:{tutorial:2,passes:1,progress:1,respect:3},
   }}));
  });
  await page.goto('/?touch=1');
  const tap=(name:string)=>page.getByRole('button',{name,exact:true}).tap({timeout:60000});
  await tap('Explore San Andreas');
  const help=(key:string)=>page.waitForFunction(key=>(window as any).__game?.missionForProfiling()?.runtime.game.help.message===key,key,{timeout:60000});
  await help('RYBLIP');
  // HELP used to overwrite INTROST's directions on the very next update.
  const start=await page.evaluate(()=>(window as any).__game.gameTimeMs());
  await page.waitForFunction(start=>(window as any).__game.gameTimeMs()>start+1000,start);
  const handle=await page.evaluate(()=>{
   const g=(window as any).__game,m=g.missionForProfiling(),p=g.sim.player.position;
   if(m.runtime.game.help.message!=='RYBLIP')throw new Error('Incorrect directions: '+m.runtime.game.help.message);
   return m.vehicles.create(400,{x:p.x+1.7,y:-p.z,z:p.y+.6},0);
  });
  await page.waitForFunction(h=>!!(window as any).__game.missionForProfiling().vehicles.entity(h),handle);
  await help('ANSWER');await tap('Action');await help('CELSKIP');
  const at=await page.evaluate(()=>(window as any).__game.missionForProfiling().runtime.world.pedPosition(1));
  await tap('Enter');
  await page.waitForFunction(()=>(window as any).__game.missionForProfiling().runtime.globals.getInt32(1417*4,true)===2);
  const now=await page.evaluate(()=>(window as any).__game.gameTimeMs());
  await page.waitForFunction(t=>(window as any).__game.gameTimeMs()>t+600,now);
  const after=await page.evaluate(()=>{
   const g=(window as any).__game,w=g.missionForProfiling().runtime.world;
   return {p:w.pedPosition(1),boarding:!!g.carEntry().phase||!!w.pedVehicle(1)};
  });
  expect(after.boarding).toBe(false);
  expect(Math.hypot(at.x-after.p.x,at.y-after.p.y)).toBeLessThan(.2);
  await tap('Enter');
  await page.waitForFunction(h=>(window as any).__game.missionForProfiling().runtime.world.pedVehicle(1)===h,handle,{timeout:12000});
 });

 test('loading after the save tutorial restores the Ryder contact on touch',async({page})=>{
  test.setTimeout(150000);
  await page.addInitScript(()=>{
   localStorage.setItem('grove-touch-v1',JSON.stringify({steering:'stick',steeringChosen:true}));
   localStorage.setItem('web-gta.progress.v1',JSON.stringify({version:1,savedLocation:{
    x:2495,y:-1680,z:13.3,heading:0,timeMinutes:600,intro:{tutorial:3,passes:1,progress:1,respect:3},
   }}));
  });
  await page.goto('/?touch=1');
  await page.getByRole('button',{name:'Explore San Andreas',exact:true}).tap({timeout:90000});
  await page.waitForFunction(()=>{
   const g=(window as any).__game,r=g?.missionForProfiling()?.runtime;
   if(!r||!g.state().player.grounded||g.state().fadeAlpha!==0)return false;
   const marker=r.game.radar.traces[r.game.radar.index(r.globals.getInt32(439*4,true))];
   return r.globals.getInt32(65*4,true)===3&&marker?.display===3&&marker.sprite===r.globals.getInt32(443*4,true)
    &&r.active.some(({thread}:any)=>thread.name==='INT');
  },undefined,{timeout:90000});
  await page.evaluate(()=>{
   const r=(window as any).__game.missionForProfiling().runtime;
   const [x,y,z]=[465,466,467].map(i=>r.globals.getFloat32(i*4,true));
   r.world.setPedCoordinates(1,x,y,z);
  });
  await page.waitForFunction(()=>{
   const r=(window as any).__game.missionForProfiling().runtime;
   return r.playerOnAMission()&&r.active.some(({thread}:any)=>thread.name==='INTRO2'&&thread.thisMustBeTheOnlyMissionRunning);
  },undefined,{timeout:45000});
 });

 test('a location-only campaign checkpoint explains that the story was not restored on touch',async({page})=>{
  await page.addInitScript(()=>{
   localStorage.setItem('web-gta.progress.v1',JSON.stringify({version:1,money:523,savedLocation:{
    x:2495,y:-1680,z:13.3,heading:0,timeMinutes:600,storyUnavailable:true,
   }}));
  });
  await page.goto('/?touch=1');
  await page.getByRole('button',{name:'Explore San Andreas',exact:true}).tap({timeout:60000});
  await expect(page.locator('.prompt')).toHaveText('Your location and stats loaded, but this checkpoint cannot resume the story.',{timeout:30000});
  expect(await page.evaluate(()=>(window as any).__game.sim.money)).toBe(523);
 });

 for(const [stage,passed,next,respect] of [[2,'Ryder','SWEET1',6],[3,'Tagging Up Turf','SWEET1B',9],
  [4,'Cleaning the Hood','SWEET3',12],[5,'Drive-Thru','SWEET2',17],[6,'Nines and AKs','TWAR7',21],
  [8,"Sweet's Girl",'SWEET6',34]] as const)
 test(`loading after ${passed} restores Sweet and the opened shops on touch`,async({page})=>{
  test.setTimeout(150000);
  await page.addInitScript(({stage,respect})=>{
   localStorage.setItem('grove-touch-v1',JSON.stringify({steering:'stick',steeringChosen:true}));
   localStorage.setItem('web-gta.progress.v1',JSON.stringify({version:1,savedLocation:{
    x:2495,y:-1680,z:13.3,heading:0,timeMinutes:600,intro:{stage,tutorial:3,passes:stage,progress:stage,respect},
   }}));
  },{stage,respect});
  await page.goto('/?touch=1');
  await page.getByRole('button',{name:'Explore San Andreas',exact:true}).tap({timeout:90000});
  await page.waitForFunction(()=>{
   const g=(window as any).__game,r=g?.missionForProfiling()?.runtime;
   return g?.state().player.grounded&&g.state().fadeAlpha===0&&r?.active.some(({thread}:any)=>thread.name==='SWEET');
  },undefined,{timeout:90000});
  expect(await page.evaluate(access=>{
   const g=(window as any).__game,r=g.missionForProfiling().runtime;
   const global=(i:number)=>r.globals.getInt32(i*4,true);
   const icon=(i:number)=>r.game.radar.traces[r.game.radar.index(global(i))]?.sprite;
   const shops=['BARBERS','BARBER2','BARBER3','FDPIZA','FDCHICK','FDBURG','TATTOO'];
   const doors=g.entryExits().pool as {name:string;flags:number}[];
   return {intro:global(448),story:global(452),passes:r.game.stats.get(147),respect:r.game.stats.get(224),sweet:icon(435)===global(442),
    barber:icon(1736),pizza:icon(1737),gym:icon(449),gang:r.game.zones.gangStrength('IWD1',0),
    spray:r.game.pickups.at(global(6537))?.ammo,hood:r.game.zones.gangStrength('GAN1',1),driveThru:r.game.stats.get(302),
    smoke:icon(434)===global(445),clothes:global(2656),pistol:r.game.pickups.at(global(32))?.ammo,
    shopsOpen:shops.every(name=>doors.some(door=>door.name.toUpperCase()===name&&(door.flags&access)!==0))};
  },ENEX.ENABLE_ACCESS)).toMatchObject({intro:2,story:stage-2,passes:stage,respect,sweet:true,barber:7,pizza:29,gym:63,
   gang:stage===2?20:30,spray:stage>=3?1000:undefined,...(stage>=4?{hood:40}:{}),driveThru:stage>=5?1:0,
   ...(stage===6?{smoke:true,clothes:1,pistol:16}:{}),shopsOpen:true});
  await page.evaluate(stage=>{
   const r=(window as any).__game.missionForProfiling().runtime;
   const [x,y,z]=(stage===6?[468,469,470]:[462,463,464]).map(i=>r.globals.getFloat32(i*4,true));
   r.world.setPedCoordinates(1,x,y,z);
  },stage);
  await page.waitForFunction(name=>{
   const r=(window as any).__game.missionForProfiling().runtime;
   return r.playerOnAMission()&&r.active.some(({thread}:any)=>thread.name===name&&thread.thisMustBeTheOnlyMissionRunning);
  },next,{timeout:45000});
 });

 test('Doberman pass survives the original save disc and pays the right site before Sweet starts',async({page})=>{
  test.setTimeout(105000);
  await page.addInitScript(()=>localStorage.setItem('grove-touch-v1',JSON.stringify({steering:'stick',steeringChosen:true})));
  const point=await enterHouse(page,'/?touch=1');
  const before=await page.evaluate(async()=>{
   const g=(window as any).__game,r=g.missionForProfiling().runtime;
   const file=new Uint8Array(await (await fetch('/play/world/files/scripts/main.scm')).arrayBuffer());
   // Stage the prerequisites and run the installed pass block from the counter increment to its RETURN.
   for(const [at,value] of [[260,3],[1792,2],[1808,7],[1816,1],[1820,2],[1824,1],[5372,1],[5376,1],[5384,1],[5388,1],[5392,1],[5396,1],[10308,1],[268,0],[2848,1]])r.globals.setInt32(at,value,true);
   const {zones,stats}=r.game;
   stats.set(147,13);stats.set(0,13);stats.set(224,46);stats.set(68,107.5);
   zones.setGangStrength('GLN1',0,0);zones.setGangStrength('GLN1',1,40);
   zones.setGangStrength('GAN1',1,17);zones.setDealerStrength('GAN1',7);
   r.world.setGangWarsActive(true);
   g.gangWars().timeTillNextAttack=25432;
   const errors=g.missionForProfiling().gaveUp.length;
   r.start(0,[],{space:Uint8Array.from([...file.slice(685252,685693),0x4e,0])});
   return errors;
  });
  await page.waitForFunction(()=>{const r=(window as any).__game.missionForProfiling().runtime;
   return r.globals.getInt32(268,true)===1&&r.active.some((s:any)=>s.thread.name==='TCASH');
  },undefined,{timeout:5000});
  const pass=await page.evaluate(([x,y,z]:number[])=>{
   const g=(window as any).__game,m=g.missionForProfiling(),r=m.runtime,floor=g.groundAt(x,-y,z+1);
   if(floor===null)throw Error('No floor beneath the save disc.');
   r.world.setPedCoordinatesNoOffset(1,x,y,floor);
   return {passes:r.game.stats.get(147),sweet:r.globals.getInt32(1808,true),errors:m.gaveUp.length};
  },point.pickup);
  expect(pass).toEqual({passes:14,sweet:8,errors:before});
  await saveMenu(page).getByRole('button',{name:'Save checkpoint'}).tap({timeout:15000});
  await expect(saveMenu(page)).toBeHidden();
  const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('web-gta.progress.v1')!).savedLocation.intro);
  expect(saved).toMatchObject({stage:10,passes:14,respect:86,streetRespect:107.5});
  expect(saved.territory.zones.length).toBeGreaterThan(100);
  await page.reload();
  await page.getByRole('button',{name:'Explore San Andreas',exact:true}).tap({timeout:60000});
  await page.waitForFunction(()=>{
   const g=(window as any).__game,s=g?.state();
   return s?.lighting.area===3&&s.player.grounded&&!s.entryExits.loading&&!s.terrainHold&&s.fadeAlpha===0;
  });
  const check=()=>page.evaluate(()=>{
   const g=(window as any).__game,m=g.missionForProfiling(),r=m.runtime,{zones,stats,pickups,radar}=r.game;
   const at=(offset:number)=>r.globals.getInt32(offset,true);
   const site=pickups.at(at(2840)),contact=radar.traces[radar.index(at(1740))];
   return {sweet:at(1808),passes:stats.get(147),respect:stats.get(224),street:stats.get(68),
    strengths:[zones.gangStrength('GLN1',0),zones.gangStrength('GLN1',1),zones.gangStrength('GAN1',1)],
    active:g.gangWars().active,training:r.game.gangWarsTrainingMission,remaining:g.gangWars().timeTillNextAttack,
    markers:[...pickups.protectionPickups()].filter((p:any)=>Math.abs(p.position.x-2502.1)<.2).length,
    site:site?.position,rate:site?.moneyPerDay,daily:at(2848),share:at(2844),
    tcash:r.active.filter((a:any)=>a.thread.name==='TCASH').length,position:contact?.position,
    errors:m.gaveUp.map((e:any)=>e.command)};
  });
  const state=await check();console.log('turf load',JSON.stringify(state));
  expect(state).toMatchObject({sweet:8,passes:14,respect:86,street:107.5,strengths:[0,40,17],
   active:true,training:false,markers:1,tcash:1,site:{x:expect.closeTo(2502,1)},errors:[]});
  expect(state.remaining).toBeLessThanOrEqual(saved.territory.nextAttackMs);
  expect(state.remaining).toBeGreaterThan(0);
  await expect.poll(async()=>(await check()).share,{timeout:35000}).toBeGreaterThan(0);
  const paid=await check();console.log('turf payout',JSON.stringify(paid));
  expect(paid.rate).toBe(paid.share*50);expect(paid.daily).toBe(paid.rate);
  await page.evaluate(()=>{
   const g=(window as any).__game,floor=g.groundAt(2496.05,1692.73,1016);
   if(floor===null)throw Error('No floor at the interior exit');
   g.placePlayer(2496.05,floor,1692.73);
  });
  await page.waitForFunction(()=>{
   const s=(window as any).__game.state();
   return s.lighting.area===0&&!s.entryExits.stack.length&&!s.entryExits.loading&&s.player.grounded&&s.fadeAlpha===0;
  },undefined,{timeout:30000});
  await page.evaluate(({x,y,z})=>{
   const g=(window as any).__game;g.setTime(690);
   g.missionForProfiling().runtime.world.setPedCoordinates(1,x,y,z);
  },state.position);
  await page.waitForFunction(()=>{
   const r=(window as any).__game.missionForProfiling().runtime;
   return r.playerOnAMission()&&r.active.some(({thread}:any)=>thread.name==='SWEET7'&&thread.thisMustBeTheOnlyMissionRunning);
  },undefined,{timeout:15000});
 });

 for(const [crash,next] of [[1,'DRUGS3'],[2,'CRASH4']] as const)
 test(`an early CRASH checkpoint restores the open contact and launches ${next} on touch`,async({page})=>{
  test.setTimeout(100000);
  await page.addInitScript(crash=>{
   localStorage.setItem('grove-touch-v1',JSON.stringify({steering:'stick',steeringChosen:true}));
   const intro={stage:9,smoke:1,loc:2,crash,tutorial:3,passes:12+crash,progress:12+crash,respect:46,
    flags:['crashContact',...(crash===2?['dobermanCall']:[])]};
   localStorage.setItem('web-gta.progress.v1',JSON.stringify({version:1,savedLocation:{
    x:2495,y:-1680,z:13.3,heading:0,timeMinutes:900,intro,
   }}));
  },crash);
  await page.goto('/?touch=1');
  await page.getByRole('button',{name:'Explore San Andreas',exact:true}).tap({timeout:60000});
  await page.waitForFunction(()=>{
   const g=(window as any).__game;
   return g?.state().player.grounded&&g.state().fadeAlpha===0;
  });
  const state=await page.evaluate(crash=>{
   const r=(window as any).__game.missionForProfiling().runtime;
   const global=(i:number)=>r.globals.getInt32(i*4,true);
   const marker=(i:number)=>r.game.radar.traces[r.game.radar.index(global(i))];
   const active=marker(crash===1?438:435);
   return {count:global(456),introduced:global(1343),open:!!marker(438)?.tracking,
    moved:global(1346),icon:active?.sprite===global(crash===1?444:442),at:active?.position};
  },crash);
  expect(state).toMatchObject({count:crash,introduced:1,open:crash===1,moved:crash===2?1:0,icon:true});
  // Start outside the contact volume. Cross it using the phone stick with the street loaded.
  const start={...state.at,x:state.at.x+(crash===1?3:-3)};
  await page.evaluate(({x,y,z})=>(window as any).__game.placePlayer(x,z+.12,-y),start);
  await page.waitForFunction(({x,y})=>{
   const g=(window as any).__game,p=g.sim.player;
   return p.grounded&&Math.hypot(p.position.x-x,p.position.z+y)<.8;
  },start,{timeout:12000});
  const zone=page.locator('.touch-stick-zone'),rect=(await zone.boundingBox())!;
  const client=await page.context().newCDPSession(page),travel=Number(await zone.getAttribute('data-travel'));
  await page.evaluate(({x,y})=>{
   const g=(window as any).__game,p=g.sim.player.position;
   g.render().yaw=Math.atan2(p.x-x,p.z+y);
  },state.at);
  const stick=(type:'touchStart'|'touchMove'|'touchEnd',delta:number)=>client.send('Input.dispatchTouchEvent',{
   type,touchPoints:type==='touchEnd'?[]:[{id:1,x:rect.x+rect.width*.7,y:rect.y+rect.height*.38-delta}],
  });
  await stick('touchStart',0);await stick('touchMove',travel);
  try{
   await page.waitForFunction(()=>(window as any).__game.missionForProfiling().runtime.playerOnAMission(),undefined,{timeout:7000});
  }finally{await stick('touchEnd',0);}
  await page.waitForFunction(next=>{
   const r=(window as any).__game.missionForProfiling().runtime;
   return r.playerOnAMission()&&r.active.some(({thread}:any)=>thread.name===next&&thread.thisMustBeTheOnlyMissionRunning);
  },next,{timeout:30000});
 });

 for(const [contact,coordinates,next,advanced] of [
  ['Smoke',[468,469,470],'SMOKE2',false],['Loc',[471,472,473],'MUSIC1',false],
  ['Sweet',[462,463,464],'HOODS5',true],['Ryder',[465,466,467],'GUNS1',true],
  ['Smoke',[468,469,470],'SMOKE3',true],['Loc',[471,472,473],'MUSIC2',true],
 ] as const)
 test(`loading ${advanced?'a branched save':'after OG Loc'} restores the original ${contact} mission marker on touch`,async({page})=>{
  test.setTimeout(150000);
  await page.addInitScript(({advanced,timeMinutes})=>{
   localStorage.setItem('grove-touch-v1',JSON.stringify({steering:'stick',steeringChosen:true}));
   const intro=advanced?{stage:7,smoke:2,loc:1,tutorial:3,passes:10,progress:10,respect:38}:
    {stage:6,smoke:1,tutorial:3,passes:7,progress:7,respect:26};
   localStorage.setItem('web-gta.progress.v1',JSON.stringify({version:1,savedLocation:{
    x:2495,y:-1680,z:13.3,heading:0,timeMinutes,intro,
   }}));
  },{advanced,timeMinutes:contact==='Ryder'?900:1380});
  await page.goto('/?touch=1');
  await page.getByRole('button',{name:'Explore San Andreas',exact:true}).tap({timeout:90000});
  await page.waitForFunction(()=>{
   const g=(window as any).__game;
   return g?.state().player.grounded&&g.state().fadeAlpha===0;
  },undefined,{timeout:90000});
  expect(await page.evaluate(()=>{
   const r=(window as any).__game.missionForProfiling().runtime;
   const global=(i:number)=>r.globals.getInt32(i*4,true);
   const icon=(i:number)=>r.game.radar.traces[r.game.radar.index(global(i))]?.sprite;
   return {sweet:global(452),smoke:global(454),loc:global(455),locMarker:icon(437)===global(446),ryderMarker:icon(436)===global(443)};
  })).toEqual(advanced?{sweet:5,smoke:2,loc:1,locMarker:true,ryderMarker:true}:
   {sweet:4,smoke:1,loc:0,locMarker:true,ryderMarker:false});
  await page.evaluate(coordinates=>{
   const r=(window as any).__game.missionForProfiling().runtime;
   const [x,y,z]=coordinates.map(i=>r.globals.getFloat32(i*4,true));
   r.world.setPedCoordinates(1,x,y,z);
  },coordinates);
  await page.waitForFunction(name=>{
   const r=(window as any).__game.missionForProfiling().runtime;
   return r.playerOnAMission()&&r.active.some(({thread}:any)=>thread.name===name&&thread.thisMustBeTheOnlyMissionRunning);
  },next,{timeout:45000});
 });
});

test('the original save disc retains scripted rain and extra colours through checkpoint reload',async({page})=>{
 test.setTimeout(90000);
 const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 const point=await enterHouse(page);
 const commands=await page.evaluate(async()=>{
  const path='/src/assets/scm.ts',{decodeScmInstruction}=await import(path);
  const g=(window as any).__game,mission=g.missionForProfiling();
  const bytes=new Uint8Array(await(await fetch('/play/world/files/scripts/main.scm')).arrayBuffer());
  return [2279569,2336288].map(offset=>{
   const site=decodeScmInstruction(bytes,offset),code=new Uint8Array(site.end-offset+2);
   code.set(bytes.subarray(offset,site.end));code.set([0x4e,0],code.length-2);
   const slot=mission.runtime.start(0,[],{space:code});slot.thread.run(g.gameTimeMs(),100,1);
   return site.name;
  });
 });
 expect(commands).toEqual(['FORCE_WEATHER_NOW','SET_EXTRA_COLOURS']);
 await page.waitForFunction(()=>(window as any).__game.state().weather.rain>.25);
 const environment=()=>page.evaluate(()=>{
  const game=(window as any).__game,{weather,lighting}=game.state();
  return {weather,colour:lighting.extraColour,ambient:lighting.native.ambient,postFx:lighting.native.postFx,waves:game.render().lighting.water.wavyness};
 });
 const before=await environment();
 await page.evaluate(([x,y,z]:number[])=>{
  const g=(window as any).__game,floor=g.groundAt(x,-y,z+1);
  if(floor===null)throw new Error('No safehouse floor at the original disc.');
  g.missionForProfiling().runtime.world.setPedCoordinatesNoOffset(1,x,y,floor);
 },point.pickup);
 await confirmSave(page);
 await expect(page.locator('.prompt')).toContainText('Game saved.',{timeout:15000});
 const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('web-gta.progress.v1')!).savedLocation);
 expect(saved.weather).toMatchObject({old:16,new:16,forced:16,list:expect.any(Number),interpolation:expect.any(Number),rain:expect.any(Number),timeMs:expect.any(Number)});
 expect(saved.weather.rain).toBeGreaterThan(.25);
 expect(saved.extraColour).toEqual({on:true,inter:1,hour:1,weather:21});
 await page.reload();await play(page);
 await page.waitForFunction(()=>{
  const s=(window as any).__game?.state();return s?.lighting.area===3&&!s.entryExits.loading&&s.player.grounded&&!s.terrainHold&&s.fadeAlpha===0;
 },undefined,{timeout:45000});
 const restored=await environment();
 expect(restored.weather).toMatchObject({old:16,new:16,forced:16,list:saved.weather.list,wetRoads:1});
 expect(restored.weather.rain).toBeGreaterThan(.25);
 expect(restored.weather.timeMs).toBeGreaterThanOrEqual(saved.weather.timeMs);
 expect(restored.weather.timeMs-saved.weather.timeMs).toBeLessThan(1500);
 expect(restored.waves).toBe(1);
 expect(restored.colour).toEqual(saved.extraColour);
 expect(restored.ambient).toEqual(before.ambient);expect(restored.postFx).toEqual(before.postFx);
 await page.keyboard.press('Escape');
 await page.waitForFunction(()=>(window as any).__game.state().paused);
 const paused=(await environment()).weather;
 await page.evaluate(()=>new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
 const still=(await environment()).weather;
 expect(still.timeMs).toBe(paused.timeMs);expect(still.windDir).toEqual(paused.windDir);
 expect(errors).toEqual([]);
});

test('a safehouse save restores the mission’s permanent map visibility after MAIN startup',async({page})=>{
 test.setTimeout(180000);
 const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 const point=await enterHouse(page);
 const hiddenFactory=()=>page.evaluate(()=>{
  const game=(window as any).__game,{hidden,solidless}=game.scriptPlacementFlags();
  return hidden.filter((key:string)=>JSON.parse(key)[1]==='sfse.ipl').map((key:string)=>{
   return {row:JSON.parse(key)[3],solidless:solidless.includes(key)};
  }).sort((a:any,b:any)=>a.row-b.row);
 });
 const initial=[{row:287,solidless:true},{row:469,solidless:true}];
 const switched=[{row:219,solidless:true},{row:458,solidless:true}];
 expect(await hiddenFactory()).toEqual(initial);
 const run=async(offsets:number[])=>page.evaluate(async offsets=>{
  const path='/src/assets/scm.ts',{decodeScmInstruction}=await import(path);
  const game=(window as any).__game,mission=game.missionForProfiling();
  const bytes=new Uint8Array(await(await fetch('/play/world/files/scripts/main.scm')).arrayBuffer());
  for(const offset of offsets){
   const site=decodeScmInstruction(bytes,offset);
   if(site.opcode!==0x363)throw new Error(`Unexpected visibility opcode at ${offset}`);
   const code=new Uint8Array(site.end-offset+2);
   code.set(bytes.subarray(offset,site.end));code.set([0x4e,0],code.length-2);
   const slot=mission.runtime.start(0,[],{space:code,mission:true});
   slot.thread.usesMissionCleanup=false;slot.thread.run(game.gameTimeMs(),100,1);
  }
 },offsets);
 await run([1652959,1652985,1653011,1653037]);
 expect(await hiddenFactory()).toEqual(switched);
 await page.evaluate(([x,y,z]:number[])=>{
  const game=(window as any).__game,floor=game.groundAt(x,-y,z+1);
  if(floor===null)throw new Error('No safehouse floor at the save disc.');
  game.missionForProfiling().runtime.world.setPedCoordinatesNoOffset(1,x,y,floor);
 },point.pickup);
 await confirmSave(page);
 await expect(page.locator('.prompt')).toContainText('Game saved.',{timeout:15000});
 await run([1642024,1642050,1642076,1642102]);
 expect(await hiddenFactory()).toEqual(initial);

 await page.reload();await play(page);
 await page.waitForFunction(()=>{const state=(window as any).__game?.state();
  return state?.lighting.area===3&&state.player.grounded&&!state.paused&&!state.terrainHold&&state.fadeAlpha===0;
 },undefined,{timeout:90000});
 expect(await hiddenFactory()).toEqual(switched);
 await page.evaluate(()=>{
  const mission=(window as any).__game.missionForProfiling();
  mission.runtime.game.currentArea=0;
  mission.adapterRef.setPedAreaVisible(1,0);
  mission.adapterRef.setPedCoordinates(1,-2167,-236.5,40);
 });
 await page.waitForFunction(()=>(window as any).__game.terrainForProfiling()?.parts.some((part:any)=>part.name.toLowerCase()==='cf_ext_dem_sfs'),undefined,{timeout:60000});
 const collision=await page.evaluate(()=>{
  const game=(window as any).__game,scene=game.terrainForProfiling();
  return ['crackfact_sfs','cf_ext_dem_sfs'].map(name=>[...scene.sources].filter(([,source]:any)=>source.modelName.toLowerCase()===name)
   .map(([handle]:any)=>game.sim.world.getCollider(handle).isEnabled()));
 });
 expect(collision[0].length).toBeGreaterThan(0);expect(collision[1].length).toBeGreaterThan(0);
 expect(collision[0].every((enabled:boolean)=>!enabled)).toBe(true);
 expect(collision[1].every((enabled:boolean)=>enabled)).toBe(true);
 expect(errors).toEqual([]);
});

test('walking into the original house save disc applies save effects and reloads through its interior entry stack',async({page})=>{
 test.setTimeout(300000);const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));const rows:any[]=[];
 const point=await enterHouse(page);rows.push({mode:'original disc',point});
 rows.push({mode:'approach',...await page.evaluate(async point=>{
  const path='/src/simulation/WorldPickups.ts',{WorldPickups}=await import(path);
  const g=(window as any).__game,{game,world:w}=g.missionForProfiling().runtime,x=point.respawn[0],y=point.respawn[1],floor=g.groundAt(x,-y,point.pickup[2]+1);
  if(floor===null)throw new Error('No original house floor beside the save disc.');
  w.setPedCoordinatesNoOffset(1,x,y,floor);w.setCharHeading(1,180);g.render().yaw=g.sim.player.heading+Math.PI;
  const t=(window as any).__safehouseSave={original:g.sim.passTime,passes:[] as any[],collect:WorldPickups.prototype.collect,collects:[] as any[]};
  WorldPickups.prototype.collect=function(this:any,state:any){if(state.pickup.category==='save')t.collects.push({id:state.pickup.id,position:{...g.sim.player.position},grounded:g.sim.player.grounded});return t.collect.call(this,state);};
  g.sim.passTime=function(this:any,minutes:number){const before=this.timeMinutes,result=t.original.call(this,minutes);t.passes.push({minutes,before,after:this.timeMinutes});return result;};
  game.stats.set(24,1000);g.sim.player.health=25;g.sim.player.stamina=-50;game.stats.set(181,1);w.addArmourToPed(1,37);
  game.stats.set(121,6);game.stats.set(176,2);game.stats.set(177,4);game.stats.pedsKilledOfThisType[20]=2;
  return {floor,position:{...g.sim.player.position},heading:g.sim.player.heading};
 },point)});
 await page.waitForFunction(()=>(window as any).__game.sim.player.grounded);
 try{
  await page.keyboard.down('KeyW');
  await page.waitForFunction(()=>(window as any).__safehouseSave.collects.length>0,undefined,{timeout:30000});await page.keyboard.up('KeyW');
  await confirmSave(page);
  await page.waitForFunction(()=>(window as any).__safehouseSave.passes.length>0,undefined,{timeout:15000});
  await page.waitForFunction(()=>{const g=(window as any).__game,s=g.state(),saved=JSON.parse(localStorage.getItem('web-gta.progress.v1')??'null');return g.missionForProfiling().playerControl&&s.player.grounded&&s.fadeAlpha===0&&saved?.savedLocation?.area===3;},undefined,{timeout:15000});
  const saved=await page.evaluate(()=>{const g=(window as any).__game,s=g.state();return {passes:(window as any).__safehouseSave.passes,save:JSON.parse(localStorage.getItem('web-gta.progress.v1')??'null'),position:{...g.sim.player.position},health:g.sim.player.health,stamina:g.sim.player.stamina,capacity:g.sim.playerSprintCapacity(),grounded:g.sim.player.grounded,stack:s.entryExits.stack,area:s.lighting.area};});
  rows.push({mode:'saved',...saved});expect(saved.passes).toHaveLength(1);expect(saved.passes[0].minutes).toBe(360);expect(saved.passes[0].after).toBe((Math.floor(saved.passes[0].before)+360)%1440);
  expect(saved.health).toBe(176);expect(saved.stamina).toBe(saved.capacity);expect(saved.area).toBe(3);expect(saved.stack).toEqual(['CARLS']);expect(saved.grounded).toBe(true);
  const location=saved.save.savedLocation;expect([location.x,location.y,location.z]).toEqual(point.respawn);expect(location.area).toBe(3);expect(location.enexStack).toHaveLength(1);
  expect(saved.save.cityUnlocked).toBe(1);
  expect(Math.hypot(saved.position.x-point.respawn[0],saved.position.z+point.respawn[1])).toBeLessThan(.75);
  await expect(page.locator('.screen-fade')).toHaveCSS('opacity','0');await page.screenshot({path:'artifacts/safehouse-save-flow.png'});
 }finally{await page.keyboard.up('KeyW');rows.push({mode:'observed',...await page.evaluate(async()=>{const g=(window as any).__game,t=(window as any).__safehouseSave,path='/src/simulation/WorldPickups.ts',{WorldPickups}=await import(path);if(!t)return {};g.sim.passTime=t.original;WorldPickups.prototype.collect=t.collect;return {collects:t.collects,passes:t.passes};})});writeFileSync('artifacts/safehouse-save-flow.json',JSON.stringify({rows,errors},null,2));}
 await page.evaluate(()=>{
  (window as any).__game.sim.player.armour=12;
  window.dispatchEvent(new Event('pagehide'));
 });
 await page.reload();await play(page);
 await page.waitForFunction(()=>{const g=(window as any).__game,s=g.state();return s.lighting.area===3&&!s.entryExits.loading&&g.sim.player.grounded&&g.missionForProfiling()?.runtime.game.stats.get(181)===1;},undefined,{timeout:120000});
 const restored=await page.evaluate(()=>{
  const g=(window as any).__game,s=g.state(),stats=g.missionForProfiling().runtime.game.stats;
  return {position:{...g.sim.player.position},stack:s.entryExits.stack,minutes:g.sim.timeMinutes,area:s.lighting.area,
   health:g.sim.player.health,maxHealth:g.missionForProfiling().runtime.game.playerInfo.maxHealth,armour:g.sim.player.armour,cityUnlocked:stats.get(181),kills:stats.get(121),pendingKills:stats.get(176),careerKills:stats.get(177),criminal:stats.pedsKilledOfThisType[20]};
 });
 rows.push({mode:'restored',...restored});expect(restored.stack).toEqual(['CARLS']);expect(Math.hypot(restored.position.x-point.respawn[0],restored.position.z+point.respawn[1])).toBeLessThan(1);
 expect(restored).toMatchObject({health:176,maxHealth:176,armour:37});
 expect(restored).toMatchObject({kills:6,pendingKills:0,careerKills:6,criminal:2});
 writeFileSync('artifacts/safehouse-save-flow.json',JSON.stringify({rows,errors},null,2));expect(errors).toEqual([]);
});

test('DESERT4 opens the Verdant Meadows offer and ownership survives through the underground save',async({page})=>{
 test.setTimeout(240000);
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.addInitScript(()=>{
  const key='web-gta.progress.v1';
  if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify({version:1,cityUnlocked:3,money:180000,
   savedLocation:{x:429,y:2535.52,z:15.54,heading:0,timeMinutes:720}}));
 });
 const atAirstrip=()=>page.waitForFunction(()=>{
  const g=(window as any).__game,s=g?.state(),mission=g?.missionForProfiling();
  return s?.player.grounded&&!s.terrainHold&&s.fadeAlpha===0&&s.entryExits?.count===376&&
   mission?.runtime.active.length&&!mission.playerOnAMission()&&Math.abs(s.player.position.x-429)<2;
 },undefined,{timeout:90000});
 await page.goto('/?area=verdant-meadows');await play(page);await atAirstrip();
 const purchaseState=()=>page.evaluate(async()=>{
  const path='/src/world/nativeEntryExits.ts',{ENEX}=await import(path);
  const g=(window as any).__game,mission=g.missionForProfiling();
  const entrance=g.entryExits().pool.find((e:any)=>e.name==='DESHOUS'&&e.area===10);
  const pickups=g.state().pickups.scripted;
  const sale=mission.runtime.game.pickups.all.some((p:any)=>p.position.x===426.375&&p.position.y===2530.625&&
   pickups.some((visible:any)=>visible.id===`script:${p.handle}`));
  return {cash:g.sim.money,locked:(entrance.flags&ENEX.ENABLE_ACCESS)===0,spent:mission.runtime.game.stats.get(15),sale,
   school:mission.runtime.active.filter(({thread}:any)=>thread.name==='PSCH').length};
 });
 const offerBlips=()=>page.evaluate(()=>{
  const game=(window as any).__game.missionForProfiling().runtime.game;
  return game.radar.traces.filter((trace:any)=>trace.tracking&&Math.hypot(trace.position.x-426.4972,trace.position.y-2530.689)<.5)
   .map(({sprite,shortRange,display}:any)=>({sprite,shortRange,display}));
 });
 expect(await purchaseState()).toEqual({cash:180000,locked:true,spent:0,sale:true,school:0});
 expect(await offerBlips()).toEqual([{sprite:32,shortRange:true,display:2}]);

 const stageAddress=await page.evaluate(async()=>{
  const path='/src/assets/scm.ts',accessPath='/src/assets/scmPropertyAccess.ts';
  const {readScmHeader,decodeScmInstruction}=await import(path),{readPropertyAccess}=await import(accessPath);
  const bytes=new Uint8Array(await(await fetch('/play/world/files/scripts/main.scm')).arrayBuffer());
  const {missions}=readScmHeader(bytes);
  const story=missions.find((m:any)=>decodeScmInstruction(bytes,m.start,m.end).parameters[0]?.value==='DESERT4');
  const stage=readPropertyAccess(bytes).find((property:any)=>property.offer?.name==='BUY3')?.offer?.progressGlobal;
  if(!story||stage===undefined)throw new Error('The airstrip offer and its mission counter are missing.');
  const runtime=(window as any).__game.missionForProfiling().runtime,space=runtime.scriptSpace;
  // Stage the three preceding missions, then run the mission that increments the counter and creates the offer.
  new DataView(space.buffer,space.byteOffset,space.byteLength).setInt32(stage,3,true);
  runtime.loadAndLaunchMission(story.index);
  return stage as number;
 });
 const storyStage=()=>page.evaluate(address=>{
  const space=(window as any).__game.missionForProfiling().runtime.scriptSpace;
  return new DataView(space.buffer,space.byteOffset,space.byteLength).getInt32(address,true);
 },stageAddress);
 await page.waitForFunction(()=>{
  const g=(window as any).__game,mission=g.missionForProfiling(),{runtime}=mission;
  if(runtime.game.cutscene.running)g.skipCutscene();
  return runtime.game.missionPassedKey==='DESERT4'&&!mission.playerOnAMission()&&g.state().player.grounded&&
   runtime.active.some(({thread}:any)=>thread.name==='BUY3');
 },undefined,{timeout:60000});
 const arrival=await page.evaluate(()=>(window as any).__game.state().player.position);
 expect(Math.hypot(arrival.x+696.0359,arrival.z+948.1198)).toBeLessThan(1);
 expect(await storyStage()).toBe(4);
 expect(await offerBlips()).toEqual([{sprite:31,shortRange:true,display:2}]);

 await page.reload();await play(page);await atAirstrip();
 await expect.poll(offerBlips,{timeout:8000}).toEqual([{sprite:31,shortRange:true,display:2}]);
 expect(await storyStage()).toBe(4);

 // This fixture asks the original script for a second offer after the purchase.
 const startOffer=()=>page.evaluate(async()=>{
  const path='/src/assets/scm.ts',{readScmHeader,decodeScmInstructions}=await import(path);
  const bytes=new Uint8Array(await(await fetch('/play/world/files/scripts/main.scm')).arrayBuffer());
  const {entry,mainSize}=readScmHeader(bytes);
  const buyer=decodeScmInstructions(bytes,entry,mainSize).find((op:any)=>op.name==='SCRIPT_NAME'&&op.parameters[0]?.value==='BUY3');
  if(!buyer)throw new Error('The Verdant Meadows purchase script is missing.');
  (window as any).__game.missionForProfiling().runtime.start(buyer.offset);
 });
 const sale=await page.waitForFunction(()=>{
  const g=(window as any).__game,mission=g.missionForProfiling();
  const pickup=mission.runtime.game.pickups.all.find((p:any)=>p.price===80000&&p.position.x===426.375&&p.position.y===2530.625);
  return pickup&&g.state().pickups.scripted.some((s:any)=>s.id===`script:${pickup.handle}`&&s.drawn)&&pickup.position;
 });
 const salePosition=await sale.jsonValue() as {x:number;y:number;z:number};
 const standAtSale=()=>page.evaluate(({x,y,z})=>{
  const g=(window as any).__game,floor=g.groundAt(x,-y,z+.25);
  if(floor===null)throw new Error('The property pickup has no supporting ground.');
  g.missionForProfiling().runtime.world.setPedCoordinatesNoOffset(1,x,y,floor);
 },salePosition);
 await standAtSale();
 const owned={cash:100000,locked:false,spent:80000,sale:false,school:1};
 await expect.poll(purchaseState,{timeout:15000}).toEqual(owned);
 expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('web-gta.progress.v1')!).ownedProperties)).toEqual([['3411,20245',80000]]);
 await page.reload();await play(page);await atAirstrip();
 expect(await purchaseState()).toEqual(owned);
 expect(await storyStage()).toBe(4);
 expect(await offerBlips()).toEqual([]);
 await startOffer();
 await page.waitForFunction(()=> (window as any).__game.missionForProfiling().runtime.game.pickups.all.some((p:any)=>p.price===80000&&p.position.x===426.375&&p.position.y===2530.625));
 await standAtSale();
 await page.waitForFunction(()=> (window as any).__game.state().player.grounded);
 expect(await purchaseState()).toEqual(owned);

 const door=await page.evaluate(async()=>{
  const path='/src/world/nativeEntryExits.ts',{ENEX,entryExitPosition}=await import(path);
  const g=(window as any).__game,entry=g.entryExits().pool.find((e:any)=>e.name==='DESHOUS'&&e.area===10);
  if(!entry)throw new Error('The Verdant Meadows entrance is missing.');
  const [x,y]=entryExitPosition(entry),floor=g.groundAt(x,-y,25),locked=(entry.flags&ENEX.ENABLE_ACCESS)===0;
  if(floor===null)throw new Error('The Verdant Meadows entrance has no ground.');
  g.placePlayer(x,floor,-y);
  return {x,y,locked};
 });
 expect(door.locked).toBe(false);
 expect(door.x).toBeCloseTo(423.985,3);expect(door.y).toBeCloseTo(2536.49,3);

 const inSafehouse=()=>page.waitForFunction(()=>{
  const s=(window as any).__game?.state();
  return s?.lighting.area===10&&s.entryExits?.stack.join()==='DESHOUS'&&!s.entryExits.loading&&s.player.grounded&&s.fadeAlpha===0;
 },undefined,{timeout:120000});
 await inSafehouse();
 const {point,floor}=await page.evaluate(async()=>{
  const path='/src/assets/scmSavePoints.ts',{readInitialSavePoints}=await import(path);
  const bytes=new Uint8Array(await(await fetch('/play/world/files/scripts/main.scm')).arrayBuffer());
  const point=readInitialSavePoints(bytes).find((p:any)=>p.slot===2);
  if(!point)throw new Error('The Verdant Meadows save coordinates are missing.');
  const g=(window as any).__game,[x,y,z]=point.pickup,floor=g.groundAt(x,-y,z+1);
  if(floor===null)throw new Error('No floor beneath the Verdant Meadows save disc.');
  g.sim.player.health=25;
  g.missionForProfiling().runtime.world.setPedCoordinatesNoOffset(1,x,y,floor);
  return {point,floor};
 });
 expect(floor).toBeCloseTo(9,3);
 await confirmSave(page);
 await expect(page.locator('.prompt')).toContainText('Game saved.',{timeout:15000});
 await inSafehouse();
 const saved=await page.evaluate(()=>({health:(window as any).__game.sim.player.health,
  location:JSON.parse(localStorage.getItem('web-gta.progress.v1')!).savedLocation}));
 expect(saved.health).toBe(100);
 expect(saved.location).toMatchObject({area:10,enexStack:[expect.any(Number)]});
 expect([saved.location.x,saved.location.y,saved.location.z]).toEqual(point.respawn);

 await page.reload();await play(page);await inSafehouse();
 const position=await page.evaluate(()=>(window as any).__game.state().player.position);
 expect(Math.hypot(position.x-point.respawn[0],position.z+point.respawn[1])).toBeLessThan(.35);
 expect(position.y).toBeCloseTo(9,1);
 const [exitX,exitY]=await page.evaluate(async()=>{
  const path='/src/world/nativeEntryExits.ts',{entryExitPosition}=await import(path);
  const g=(window as any).__game,exit=g.entryExits().pool.find((e:any)=>e.name==='DESHOUS'&&e.area===0);
  if(!exit)throw new Error('The Verdant Meadows exit is missing.');
  const [x,y,z]=entryExitPosition(exit),floor=g.groundAt(x,-y,z+1);
  if(floor===null)throw new Error('No floor at the Verdant Meadows exit.');
  g.missionForProfiling().runtime.world.setPedCoordinatesNoOffset(1,x,y,floor);
  return exit.exit;
 });
 expect(exitX).toBeCloseTo(429.157,3);expect(exitY).toBeCloseTo(2535.52,3);
 await page.waitForFunction(()=>{
  const s=(window as any).__game.state();
  return s.lighting.area===0&&s.entryExits.stack.length===0&&!s.entryExits.loading&&s.player.grounded&&s.fadeAlpha===0;
 },undefined,{timeout:120000});
 const outside=await page.evaluate(()=>(window as any).__game.state().player.position);
 expect(Math.hypot(outside.x-exitX,outside.z+exitY)).toBeLessThan(1);
 expect(outside.y).toBeGreaterThan(14);
 await page.evaluate(()=>{
  const g=(window as any).__game,x=415.55,y=2533.57,floor=g.groundAt(x,-y,20.18);
  if(floor===null)throw new Error('The flying-school entrance has no supporting ground.');
  g.missionForProfiling().runtime.world.setPedCoordinatesNoOffset(1,x,y,floor);
 });
 await page.waitForFunction(()=> (window as any).__game.missionForProfiling().runtime.active.some(({thread}:any)=>thread.base>0&&thread.name==='DESERT5'),undefined,{timeout:12000});
 expect(errors).toEqual([]);
});

test('an active scripted primary task blocks the original save disc without healing or advancing six hours',async({page})=>{
 test.setTimeout(240000);const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));const point=await enterHouse(page);
 const before=await page.evaluate(point=>{
  const g=(window as any).__game,w=g.missionForProfiling().runtime.world,x=point.pickup[0],y=point.pickup[1],floor=g.groundAt(x,-y,point.pickup[2]);
  if(floor===null)throw new Error('No original floor at the save disc.');w.setPedCoordinatesNoOffset(1,x,y,floor);
  w.givePedScriptedTask(1,{kind:'standStill',time:60000},0x05ba);g.sim.player.health=25;
  const t=(window as any).__taskSave={original:g.sim.passTime,passes:[] as number[]};g.sim.passTime=function(this:any,minutes:number){t.passes.push(minutes);return t.original.call(this,minutes);};
  return {minute:g.sim.timeMinutes,position:{...g.sim.player.position},task:w.scriptTaskStatus(1,0x05ba)};
 },point);
 try{
  await page.waitForFunction(minute=>{const g=(window as any).__game;return (window as any).__taskSave.passes.length>0||(g.sim.timeMinutes-minute+1440)%1440>=2;},before.minute,{timeout:30000});
  const after=await page.evaluate(()=>{const g=(window as any).__game;return {minute:g.sim.timeMinutes,health:g.sim.player.health,passes:(window as any).__taskSave.passes,task:g.missionForProfiling().runtime.world.scriptTaskStatus(1,0x05ba),savedLocation:JSON.parse(localStorage.getItem('web-gta.progress.v1')??'null')?.savedLocation??null};});
  writeFileSync('artifacts/safehouse-save-task.json',JSON.stringify({point,before,after,errors},null,2));expect(after.passes).toEqual([]);expect(after.health).toBe(25);expect(after.task).toBe(1);expect(after.savedLocation).toBeNull();expect(errors).toEqual([]);
 }finally{await page.evaluate(()=>{const g=(window as any).__game;g.sim.passTime=(window as any).__taskSave.original;g.missionForProfiling().runtime.world.clearPedTasks(1);});}
});

test('a rejected checkpoint preserves the player state and can be retried from the save menu',async({page})=>{
 test.setTimeout(120000);
 const point=await enterHouse(page);
 await page.evaluate(([x,y,z])=>{
  const g=(window as any).__game,original=Storage.prototype.setItem;
  const trial=(window as any).__saveTrial={blocked:true,attempts:0,passTime:g.sim.passTime,minutes:[] as number[]};
  Storage.prototype.setItem=function(key,value){
   if(key==='web-gta.progress.v1'&&JSON.parse(value).savedLocation){trial.attempts++;if(trial.blocked)throw new DOMException('Storage is full','QuotaExceededError');}
   return original.call(this,key,value);
  };
  g.sim.passTime=function(this:any,minutes:number){trial.minutes.push(minutes);return trial.passTime.call(this,minutes);};
  g.sim.player.health=25;
  const stats=g.missionForProfiling().runtime.game.stats;stats.set(176,2);stats.set(177,4);
  const floor=g.groundAt(x,-y,z+1);
  if(floor===null)throw new Error('No safehouse floor at the save disc.');
  g.missionForProfiling().runtime.world.setPedCoordinatesNoOffset(1,x,y,floor);
 },point.pickup);
 await expect(saveMenu(page)).toBeVisible({timeout:15000});
 await page.evaluate(()=>{
  const g=(window as any).__game,{clock,stats}=g.missionForProfiling().runtime.game;
  g.sim.timeMinutes=525.5;g.sim.weekDay=4;
  clock.follow(g.sim.timeMinutes,g.sim.weekDay);clock.days=29;clock.month=2;
  stats.set(134,5);
 });
 const readDate=()=>page.evaluate(()=>{
  const g=(window as any).__game,{clock,stats}=g.missionForProfiling().runtime.game;
  return [clock.days,clock.month,g.sim.weekDay,stats.get(134)];
 });
 await confirmSave(page);
 await expect(saveMenu(page).getByRole('alert')).toHaveText('The game could not be saved.');
 const failed=await page.evaluate(()=>{
  const g=(window as any).__game,t=(window as any).__saveTrial;
  const stats=g.missionForProfiling().runtime.game.stats;
  return {health:g.sim.player.health,position:g.sim.player.position,minutes:t.minutes,paused:g.state().paused,checkpoint:JSON.parse(localStorage.getItem('web-gta.progress.v1')??'{}').savedLocation,
   pendingKills:stats.get(176),careerKills:stats.get(177)};
 });
 expect(failed.health).toBe(25);
 expect(failed.minutes).toEqual([]);
 expect(await readDate()).toEqual([29,2,4,5]);
 expect(failed.paused).toBe(true);
 expect(failed.checkpoint).toBeUndefined();
 expect(failed).toMatchObject({pendingKills:2,careerKills:4});
 expect(Math.hypot(failed.position.x-point.pickup[0],failed.position.z+point.pickup[1])).toBeLessThan(.5);
 expect(await page.evaluate(()=>(window as any).__saveTrial.attempts)).toBe(1);
 await page.evaluate(()=>{(window as any).__saveTrial.blocked=false;});
 await confirmSave(page);
 await expect(saveMenu(page)).toBeHidden();
 await expect(page.locator('.prompt')).toContainText('Game saved.',{timeout:10000});
 const saved=await page.evaluate(()=>{const g=(window as any).__game,t=(window as any).__saveTrial,stats=g.missionForProfiling().runtime.game.stats;
  return {health:g.sim.player.health,attempts:t.attempts,minutes:t.minutes,checkpoint:JSON.parse(localStorage.getItem('web-gta.progress.v1')!).savedLocation,
   pendingKills:stats.get(176),careerKills:stats.get(177)};});
 expect(await readDate()).toEqual([30,2,4,5]);
 expect(saved).toMatchObject({health:100,attempts:2,minutes:[360],checkpoint:{timeMinutes:885,calendar:{days:30,month:2},area:3,enexStack:[expect.any(Number)]},pendingKills:0,careerKills:6});
});

test('safehouse reload keeps the outfit and receipt when shopping.dat arrives late',async({page})=>{
 test.setTimeout(150000);
 const errors:string[]=[];
 page.on('pageerror',error=>errors.push(error.message));
 const point=await enterHouse(page);
 const initialFace=(await inspectHead(page)).face;
 const before=await page.evaluate(([x,y,z]:number[])=>{
  const g=(window as any).__game,{game,world}=g.missionForProfiling().runtime;
  const shop=game.shopping;
  g.sim.money=1000;
  for(const [section,name,type] of [['Clothes','vestblack',4],['Haircuts','hairblue',5],['Tattoos','4spider',6]]){
   shop.loadPrices(section);
   shop.buy(game,shop.getKey(name,type));
  }
  world.buildPlayerModel(0);
  shop.addPriceModifier(shop.getKey('vestblack',4),23);
  game.stats.set(200,11);
  const floor=g.groundAt(x,-y,z+1);
  if(floor===null)throw Error('No disc floor');
  world.setPedCoordinatesNoOffset(1,x,y,floor);
  return {money:g.sim.money,textures:[...game.clothes.textureKeys],models:[...game.clothes.modelKeys],
   purchased:shop.purchasedKeys(),stats:[14,30,31,62,66,80,200].map(id=>game.stats.get(id))};
 },point.pickup);
 expect(before).toMatchObject({money:730,stats:[10,60,200,270,70,20,11]});
 expect(before.purchased).toHaveLength(3);
 await expect.poll(async()=>(await inspectHead(page)).face).not.toBe(initialFace);
 const dyed=(await inspectHead(page)).face;
 await confirmSave(page);
 await expect(saveMenu(page)).toBeHidden();

 let release!:()=>void;
 const ready=new Promise<void>(resolve=>{release=resolve;});
 let requested=false;
 await page.route('**/shopping.dat',async route=>{requested=true;await ready;await route.continue();});
 try{
  await page.reload();await play(page);
  await page.waitForFunction(()=>{
   const g=(window as any).__game,s=g?.state();
   return s?.lighting.area===3&&s.player.grounded&&!s.entryExits.loading&&s.fadeAlpha===0;
  },undefined,{timeout:90000});
  expect(requested).toBe(true);
  await expect.poll(async()=>(await inspectHead(page)).face).toBe(dyed);
  expect(await page.evaluate(()=>{
   const g=(window as any).__game,{game}=g.missionForProfiling().runtime;
   return {money:g.sim.money,textures:[...game.clothes.textureKeys],models:[...game.clothes.modelKeys],
    purchased:game.shopping.purchasedKeys(),stats:[14,30,31,62,66,80,200].map(id=>game.stats.get(id))};
  })).toEqual(before);
 }finally{release();}
 await page.waitForFunction(()=>(window as any).__game.missionForProfiling().runtime.game.shopping.hasBought.filter(Boolean).length===3);
 const restored=await page.evaluate(()=>{
  const g=(window as any).__game,shop=g.missionForProfiling().runtime.game.shopping;
  shop.loadPrices('Clothes');shop.loadShop('bought');
  const vest=shop.getKey('vestblack',4);
  return {money:g.sim.money,vestInWardrobe:shop.shopContents.slice(0,shop.numItemsInShop).includes(vest),
   price:shop.price(vest),owned:[vest,shop.getKey('hairblue',5),shop.getKey('4spider',6)].map(key=>shop.hasPlayerBought(key))};
 });
 expect(restored).toEqual({money:730,vestInWardrobe:true,price:23,owned:[true,true,true]});
 expect(errors).toEqual([]);
});

test('the house keeps the calendar and stored script clock when saving on Sunday night',async({page})=>{
 test.setTimeout(120000);
 const point=await enterHouse(page);
 await page.evaluate(([x,y,z])=>{
  const g=(window as any).__game,floor=g.groundAt(x,-y,z+1);
  if(floor===null)throw Error('No floor beneath the save disc');
  g.missionForProfiling().runtime.world.setPedCoordinatesNoOffset(1,x,y,floor);
 },point.pickup);
 await expect(saveMenu(page)).toBeVisible({timeout:15000});
 // Seed a precise time while paused. The save must discard seconds and
 // advance the weekday and the days-passed stat just once.
 await page.evaluate(()=>{
  const g=(window as any).__game,{clock,stats}=g.missionForProfiling().runtime.game;
  Object.assign(clock,{days:16,month:5,hours:8,minutes:12,seconds:52});
  clock.store();
  g.sim.timeMinutes=22*60+37.75;g.sim.weekDay=7;
  clock.follow(g.sim.timeMinutes,g.sim.weekDay);
  clock.days=31;clock.month=5;
  stats.set(134,11);stats.set(136,2);
  // Workout in progress this month. The machine compares these dates
  // with GET_CURRENT_DATE when the player next tries to train.
  const vars=g.missionForProfiling().runtime.globals;
  [31,5,28,5].forEach((value,i)=>vars.setInt32(21380+i*4,value,true));
  vars.setFloat32(21396,76.5,true);
 });
 const read=()=>page.evaluate(()=>{
  const g=(window as any).__game,{clock,stats}=g.missionForProfiling().runtime.game;
  const checkpoint=JSON.parse(localStorage.getItem('web-gta.progress.v1')!).savedLocation;
  const vars=g.missionForProfiling().runtime.globals;
  const training=[...[21380,21384,21388,21392].map(i=>vars.getInt32(i,true)),vars.getFloat32(21396,true)];
  return {training,time:checkpoint.timeMinutes,weekDay:g.sim.weekDay,scriptWeekDay:clock.currentDay,
   month:clock.month,days:clock.days,stored:clock.stored,passed:stats.get(134),visits:stats.get(136)};
 });
 await confirmSave(page);
 await expect(saveMenu(page)).toBeHidden();
 await expect(page.locator('.prompt')).toContainText('Game saved.',{timeout:10000});
 const saved=await read();
 await page.reload();await play(page);
 await page.waitForFunction(()=>{
  const s=(window as any).__game.state();
  return s.lighting.area===3&&s.player.grounded&&!s.entryExits.loading&&s.fadeAlpha===0;
 },undefined,{timeout:60000});
 const expected={training:[31,5,28,5,76.5],time:277,weekDay:1,scriptWeekDay:1,month:6,days:1,
  stored:{days:16,month:5,hours:8,minutes:12,seconds:0},passed:12,visits:3};
 expect(saved).toEqual({...expected,stored:{...expected.stored,seconds:52}});
 expect(await read()).toEqual(expected);
});

test('the first house reload preserves earned stunt records and the repair bill without another payout',async({page})=>{
 test.setTimeout(120000);
 const point=await enterHouse(page);
 // Simulate wheel contacts and a start, landing and collision
 // against a real script jump. This bypasses driving to the ramp.
 const replayJump=()=>page.evaluate(()=>{
  const g=(window as any).__game;
  const manager=g.stuntJumps(),jump=manager.jumps[0];
  const middle=(box:any)=>box.min.map((a:number,i:number)=>(a+box.max[i])/2);
  const start=middle(jump.start),end=middle(jump.end);
  const frame=(ms:number,[x,y,z]:number[],collided=0)=>manager.update(ms,{
   driving:true,position:{x,y,z},moveSpeed:{x:.5,y:0,z:0},collided,lost:false,
  });
  const before=g.sim.money;
  frame(33,start);frame(110,end);frame(33,end,1);frame(300,end,1);
  return {id:jump.id,payout:g.sim.money-before,reward:jump.reward,state:manager.state};
 });
 const first=await replayJump();
 expect(first.payout).toBeGreaterThan(0);
 expect(first).toMatchObject({payout:first.reward,state:'waiting'});
 await page.evaluate(()=>{
  const game=(window as any).__game.missionForProfiling().runtime.game;
  const wheel=(front:number)=>game.wheelStats.process({timeStep:50/30,vehicle:{
   kind:'bike',ratios:[front,front,.5,.5],damageIntensity:0,movingSpeed:.25,
  }});
  for(let i=0;i<152;i++)wheel(1);
  wheel(.5);
  game.stats.increment(16,100);game.stats.increment(138,1);
 });
 const read=()=>page.evaluate(()=>{
  const g=(window as any).__game,{stats}=g.missionForProfiling().runtime.game,manager=g.stuntJumps();
  return {cash:g.sim.money,found:[...manager.found],done:[...manager.done],
   totals:[144,145,17,10,16,138].map(id=>stats.get(id))};
 });
 const before=await read();
 expect(before).toMatchObject({found:[first.id],done:[first.id],totals:[1,1,5,38,100,1]});
 await page.evaluate(([x,y,z])=>{
  const g=(window as any).__game,floor=g.groundAt(x,-y,z+1);
  if(floor===null)throw Error('No floor beneath the save disc');
  g.missionForProfiling().runtime.world.setPedCoordinatesNoOffset(1,x,y,floor);
 },point.pickup);
 await confirmSave(page);
 await expect(saveMenu(page)).toBeHidden();
 await page.reload();await play(page);
 await page.waitForFunction(()=>{
  const s=(window as any).__game.state();
  return s.lighting.area===3&&s.player.grounded&&!s.entryExits.loading&&s.fadeAlpha===0;
 },undefined,{timeout:60000});
 expect(await read()).toEqual(before);
 expect(await replayJump()).toMatchObject({id:first.id,payout:0,state:'waiting'});
 expect(await read()).toEqual(before);
});
