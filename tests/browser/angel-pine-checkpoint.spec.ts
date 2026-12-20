import {expect,test,type Page} from '@playwright/test';

test.use({isMobile:true,hasTouch:true,viewport:{width:844,height:390}});
async function play(page:Page){
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).tap({timeout:60000});
 await page.waitForFunction(()=>{
  const g=(window as any).__game,s=g?.state(),r=g?.missionForProfiling()?.runtime;
  return s?.player.grounded&&!s.terrainHold&&s.fadeAlpha===0&&r?.active.some(({thread}:any)=>thread.name==='PSAVE1');
 },undefined,{timeout:45000});
}

async function saveAtDisc(page:Page,disc:{x:number;y:number;z:number}){
 await page.evaluate(({x,y,z})=>{
  const g=(window as any).__game;
  g.missionForProfiling().runtime.world.setPedCoordinatesNoOffset(1,x,y,g.groundAt(x,-y,z+2));
 },disc);
 const menu=page.getByRole('dialog',{name:'Save game'});
 await menu.getByRole('button',{name:'Save checkpoint'}).tap({timeout:15000});
 await expect(menu).toBeHidden();
}

async function startAtPine(page:Page,stage:12|13){
 await page.addInitScript(stage=>{
  if(localStorage.getItem('web-gta.progress.v1'))return;
  const intro={stage,ryder:3,smoke:4,loc:5,crash:2,tutorial:3,passes:stage+14,progress:stage+14,respect:159,
   flags:['call19','call9','gymTour','housePartyCall','crashContact','cesarContact','dobermanCall','girlfriendTutorial','raceWon','finaleContact'],
   territory:{zones:[['GLN1',0,0,40,0,0,0,0,0,0,0,0]],taken:1,lost:0,record:18}};
  localStorage.setItem('web-gta.progress.v1',JSON.stringify({version:1,cityUnlocked:stage===12?0:1,savedLocation:{
   x:-2032,y:-2525,z:30.3,heading:0,timeMinutes:690,intro,
  }}));
 },stage);
 await page.goto('/?touch=1');await play(page);
}

test('The Green Sabre enables the Angel Pine disc and the saved game launches Badlands once',async({page})=>{
 test.setTimeout(125000);
 const errors:string[]=[];
 page.on('pageerror',e=>errors.push(e.message));
 await startAtPine(page,12);
 await page.evaluate(async()=>{
  const g=(window as any).__game,r=g.missionForProfiling().runtime;
  if(r.globals.getInt32(1832,true)!==1)throw Error('Missing finale');
  const file=new Uint8Array(await (await fetch('/play/world/files/scripts/main.scm')).arrayBuffer());
  // Use the city unlock and the original post-cinematic pass routine up to RETURN.
  r.game.stats.set(146,33);
  r.start(0,[],{space:Uint8Array.from([...file.slice(1188215,1188222),...file.slice(1188574,1190493),0x4e,0])});
 });
 const state=()=>page.evaluate(()=>{
  const g=(window as any).__game,m=g.missionForProfiling(),r=m.runtime;
  const {radar,stats,pickups}=r.game,at=(n:number)=>r.globals.getInt32(n,true);
  const marker=(n:number)=>radar.traces[radar.index(at(n))];
  const threads=r.active.map(({thread}:any)=>thread.name);
  return {counter:at(1832),badlands:at(1972),passes:stats.get(147),attempts:stats.get(146),progress:stats.get(0),
   title:r.game.missionPassedKey,unlocks:[181,323,340].map(n=>stats.get(n)),wars:g.gangWars().active,
   strength:r.game.zones.gangStrength('GLN1',0),discCount:at(3540),disc:pickups.at(at(3512))?.position,
   save:marker(6920)?.sprite,position:marker(1936)?.position,sweet:marker(1740)?.tracking??false,
   scripts:threads.filter((n:string)=>['BCRASH','MOB_CAT','LA1FIN','TCASH'].includes(n)).sort(),
   faults:g.state().subsystemFaults,abandoned:m.gaveUp,skipped:[...m.skipped.values()]};
 });
 await expect.poll(state,{timeout:12000}).toMatchObject({counter:2,discCount:14,passes:27,save:35,title:'LA1FIN2'});
 const before=await state();
 console.log('Angel Pine pass',JSON.stringify(before));
 await saveAtDisc(page,before.disc);
 const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('web-gta.progress.v1')!).savedLocation);
 console.log('Angel Pine save',JSON.stringify({stage:saved.intro?.stage,unavailable:saved.storyUnavailable,position:[saved.x,saved.y,saved.z]}));
 await page.reload();await play(page);
 console.log('Angel Pine reload',JSON.stringify(await state()));
 expect(saved.intro).toMatchObject({stage:13,passes:27,attempts:33,lastPassed:'LA1FIN2'});
 await expect.poll(state,{timeout:12000}).toMatchObject({counter:2,badlands:0,passes:27,attempts:33,progress:27,title:'LA1FIN2',
  unlocks:[1,1,1],wars:false,strength:40,discCount:14,disc:before.disc,save:35,position:before.position,sweet:false,
  scripts:['BCRASH','MOB_CAT'],faults:[],abandoned:[],skipped:[]});
 await page.evaluate(({x,y,z})=>(window as any).__game.missionForProfiling().runtime.world.setPedCoordinates(1,x,y,z),before.position);
 await page.waitForFunction(()=>{
  const r=(window as any).__game.missionForProfiling().runtime;
  return r.playerOnAMission()&&r.active.filter(({thread}:any)=>thread.name==='BCRASH1'&&thread.thisMustBeTheOnlyMissionRunning).length===1;
 },undefined,{timeout:15000});
 expect((await state()).passes).toBe(27);
 expect(errors).toEqual([]);
});

test('Badlands keeps the pending phone call, then restores the answered Catalina contact',async({page},info)=>{
 test.setTimeout(155000);
 await startAtPine(page,13);
 const read=()=>page.evaluate(()=>{
  const g=(window as any).__game,m=g.missionForProfiling(),r=m.runtime,{stats,radar}=r.game;
  const at=(n:number)=>r.globals.getInt32(n,true);
  const marker=radar.traces[radar.index(at(1932))];
  const active=(name:string)=>r.active.filter(({thread}:any)=>thread.name===name).length;
  return {ms:g.gameTimeMs(),passes:stats.get(147),title:r.game.missionPassedKey,unlocked:stats.get(319),
   stage:at(1972),introduced:at(5424),contact:active('CAT'),phone:active('MOB_CAT'),badlands:active('BCRASH'),
   call:at(5648),marker:marker?.position,sprite:marker?.sprite,help:r.game.help.message,
   disc:r.game.pickups.at(at(3512))?.position,skipped:[...m.skipped.values()],faults:g.state().subsystemFaults,abandoned:m.gaveUp};
 });
 await expect.poll(read).toMatchObject({badlands:1,passes:27,stage:0});
 await page.evaluate(async()=>{
  const r=(window as any).__game.missionForProfiling().runtime;
  const file=new Uint8Array(await (await fetch('/play/world/files/scripts/main.scm')).arrayBuffer());
  r.start(0,[],{space:Uint8Array.from([...file.slice(1204380,1204449),0x4e,0])});
 });
 await expect.poll(read).toMatchObject({badlands:0,passes:28,stage:1,unlocked:1});
 await saveAtDisc(page,(await read()).disc);
 const reload=async()=>{
  const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('web-gta.progress.v1')!).savedLocation.intro);
  expect(saved).toMatchObject({stage:14,passes:28,lastPassed:'BCRASH1'});
  await page.reload();await play(page);
  console.log('Badlands reload',JSON.stringify(await read()));
  await expect.poll(read).toMatchObject({badlands:0,passes:28,stage:1,unlocked:1,title:'BCRASH1',phone:1,skipped:[],faults:[],abandoned:[]});
 };
 await reload();
 expect(await read()).toMatchObject({introduced:0,contact:0});
 const answer=page.getByRole('button',{name:'Action',exact:true});
 await expect(answer).toBeVisible({timeout:40000});
 console.log('Badlands call',JSON.stringify(await read()));
 await page.screenshot({path:info.outputPath('answer.png')});
 await answer.tap();
 await expect.poll(read,{timeout:45000,intervals:[500]}).toMatchObject({introduced:1,contact:1,sprite:37});
 const called=await read();
 console.log('Badlands answered',JSON.stringify(called));
 await saveAtDisc(page,called.disc);
 await reload();
 await expect.poll(read).toMatchObject({introduced:1,contact:1,sprite:37,marker:called.marker});
 await page.evaluate(({x,y,z})=>(window as any).__game.missionForProfiling().runtime.world.setPedCoordinates(1,x,y,z),called.marker);
 await page.waitForFunction(()=>{
  const r=(window as any).__game.missionForProfiling().runtime;
  return r.playerOnAMission()&&r.active.filter(({thread}:any)=>thread.name==='CATALIN'&&thread.thisMustBeTheOnlyMissionRunning).length===1;
 },undefined,{timeout:20000});
 expect((await read()).passes).toBe(28);
});

test('a later campaign counter and the Angel Pine save thread survive a disc save and reload',async({page})=>{
 test.setTimeout(120000);
 page.on('console',msg=>{if(msg.type()==='error')console.log(msg.text().slice(0,550));});
 await startAtPine(page,13);
 const disc=await page.evaluate(()=>{
  const r=(window as any).__game.missionForProfiling().runtime;
  // Stage a value outside the early checkpoint schema without running another mission.
  r.globals.setInt32(1972,2,true);
  r.game.stats.set(147,32);
  return r.game.pickups.at(r.globals.getInt32(3512,true)).position;
 });
 await saveAtDisc(page,disc);
 expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('web-gta.progress.v1')!).savedLocation.campaign?.version)).toBe(1);
 await page.reload();await play(page);
 await expect.poll(()=>page.evaluate(()=>{
  const g=(window as any).__game,r=g.missionForProfiling().runtime;
  return {stage:r.globals.getInt32(1972,true),passes:r.game.stats.get(147),busy:r.playerOnAMission(),
   saves:r.active.filter(({thread}:any)=>thread.name==='PSAVE1').length,
   disc:r.game.pickups.at(r.globals.getInt32(3512,true))?.position,faults:g.state().subsystemFaults};
 }),{timeout:12000}).toMatchObject({stage:2,passes:32,busy:false,saves:1,disc,faults:[]});
});
