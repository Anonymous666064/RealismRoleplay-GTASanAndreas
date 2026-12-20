import {expect,test,type Page} from '@playwright/test';
import {endStoryMission} from './freeRoam';

async function startSweetContact(page:Page,stage:number){
 const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await endStoryMission(page);
 await page.evaluate(stage=>{
  const g=(window as any).__game,r=g.missionForProfiling().runtime;
  // Seed the campaign position; the original SWEET contact, not the fixture, launches either mission.
  r.globals.setInt32(409*4,0,true);
  r.globals.setInt32(452*4,stage,true);
  r.globals.setInt32(456*4,1,true);
  r.globals.setInt32(1346*4,stage===8?1:0,true);
  const {thread}=r.start(62069);
  if(stage<7){
   const launch=r.loadAndLaunchMission;
   r.loadAndLaunchMission=function(this:typeof r,id:number){
    g.sweetContactLaunch??={id,offset:thread.currentInstruction.offset};
    return launch.call(this,id);
   };
   const [x,y,z]=[462,463,464].map(i=>r.globals.getFloat32(i*4,true));
   r.world.setPedCoordinates(1,x,y,z);
  }
  if(stage===7){
   const target=thread.target.bind(thread);
   thread.target=(label:number)=>{
    if(thread.currentInstruction.offset===62835&&label===62876)g.sweetCrashGateRejected=true;
    return target(label);
   };
   r.world.setPedCoordinates(1,1365.251,-1280.12,12.547);
  }
 },stage);
 return errors;
}

// MAIN 62197–62557. The script names and mission titles do not follow their numeric suffixes.
for(const [stage,block,offset,name] of [
 [0,13,62245,'SWEET1'],[1,14,62297,'SWEET1B'],[2,15,62349,'SWEET3'],[3,16,62401,'SWEET2'],
 [4,17,62453,'SWEET4'],[5,18,62505,'HOODS5'],[6,19,62557,'SWEET6'],
] as const)test(`Sweet’s stage-${stage} contact launches ${name} from MAIN`,async({page})=>{
 test.setTimeout(150000);
 const errors=await startSweetContact(page,stage);
 await expect.poll(()=>page.evaluate(name=>{
  const g=(window as any).__game,r=g.missionForProfiling().runtime;
  return {launch:g.sweetContactLaunch,active:r.active.some(({thread}:any)=>
   thread.name===name&&thread.thisMustBeTheOnlyMissionRunning),onMission:r.playerOnAMission()};
 },name),{timeout:35000}).toEqual({launch:{id:block,offset},active:true,onMission:true});
 expect(errors).toEqual([]);
});

test('Sweet’s stage-7 contact only launches C.R.A.S.H. after the original callback',async({page})=>{
 test.setTimeout(210000);
 const errors=await startSweetContact(page,7);
 await expect.poll(()=>page.evaluate(()=>{
  const g=(window as any).__game,r=g.missionForProfiling().runtime;
  return {rejected:g.sweetCrashGateRejected??false,mission:r.playerOnAMission(),at:r.world.pedPosition(1)};
 }),{timeout:30000}).toMatchObject({rejected:true,mission:false});
 await page.evaluate(()=>{
  const r=(window as any).__game.missionForProfiling().runtime;
  // Prior phone calls are already answered in this seeded campaign. Start the real scheduler if needed.
  for(const global of [1343,1344,1348,1349])r.globals.setInt32(global*4,1,true);
  r.globals.setInt32(1420*4,0,true);
  if(!r.active.some(({thread}:any)=>thread.name==='MOB_LA1'))r.start(180137);
  r.world.setPedCoordinates(1,1365.251,-1285.12,12.547);
 });
 await page.waitForFunction(()=>{
  const {globals}=(window as any).__game.missionForProfiling().runtime;
  return globals.getInt32(1412*4,true)===18&&globals.getInt32(15*4,true)===1&&globals.getInt32(1409*4,true)>0;
 },undefined,{timeout:35000});
 await page.keyboard.press('Tab',{delay:180});
 await expect.poll(()=>page.evaluate(()=>{
  const r=(window as any).__game.missionForProfiling().runtime,{globals,game}=r;
  return {answered:globals.getInt32(1346*4,true),missionFlag:globals.getInt32(409*4,true),
   marker:game.radar.traces[game.radar.index(globals.getUint32(435*4,true))]?.position};
 }),{timeout:90000}).toMatchObject({answered:1,missionFlag:0,marker:{x:expect.closeTo(1365.251,2),y:expect.closeTo(-1280.12,2)}});
 await page.evaluate(()=>(window as any).__game.missionForProfiling().runtime.world.setPedCoordinates(1,1365.251,-1280.12,12.547));
 await page.waitForFunction(()=>{
  const r=(window as any).__game.missionForProfiling().runtime;
  return r.playerOnAMission()&&r.active.some(({thread}:any)=>thread.name==='CRASH4'&&thread.thisMustBeTheOnlyMissionRunning);
 },undefined,{timeout:30000});
 expect(errors).toEqual([]);
});

test('Sweet’s stage-8 contact enforces the respect and hour gates',async({page})=>{
 test.setTimeout(150000);
 const errors=await startSweetContact(page,8);
 const setup=async(hour:number,respect:number)=>page.evaluate(([hour,respect])=>{
  const g=(window as any).__game,r=g.missionForProfiling().runtime;
  r.game.stats.set(224,respect);
  g.sim.timeMinutes=hour*60;
  r.game.clock.setGameClock(hour,0,0,g.gameTimeMs());
  r.game.messages.clearMessages(false);
 },[hour,respect]);
 const brief=(key:string)=>page.waitForFunction(key=>{
  const r=(window as any).__game.missionForProfiling().runtime;
  return !r.playerOnAMission()&&r.game.messages.briefs[0]?.key===key;
 },key,{timeout:30000});
 await setup(12,0);
 await page.evaluate(()=>{
  const r=(window as any).__game.missionForProfiling().runtime;
  const [x,y,z]=[462,463,464].map(i=>r.globals.getFloat32(i*4,true));
  r.world.setPedCoordinates(1,x,y,z);
 });
 await brief('MOREREP');

 for(const hour of [8,17]){
  await setup(hour,100);
  await brief('MTIME3');
 }
 await setup(9,100);
 await page.waitForFunction(()=>{
  const r=(window as any).__game.missionForProfiling().runtime;
  return r.playerOnAMission()&&r.active.some(({thread}:any)=>thread.name==='SWEET7'&&thread.thisMustBeTheOnlyMissionRunning);
 },undefined,{timeout:30000});
 expect(errors).toEqual([]);
});
