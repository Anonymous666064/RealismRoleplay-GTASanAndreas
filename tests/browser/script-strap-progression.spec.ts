import {expect,test} from '@playwright/test';
import {endStoryMission} from './freeRoam';

test('MUSIC5 moves the contact on the first visit and only relaunches at night',async({page})=>{
 test.setTimeout(150000);
 const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await endStoryMission(page);
 const before=await page.evaluate(()=>{
  const g=(window as any).__game,r=g.missionForProfiling().runtime,{globals,game}=r;
  globals.setInt32(409*4,0,true);
  globals.setInt32(455*4,3,true);
  globals.setInt32(1939*4,0,true);
  if(!r.active.some(({thread}:any)=>thread.name==='STRAP'))r.start(63814);
  const [x,y,z]=[471,472,473].map(i=>globals.getFloat32(i*4,true));
  r.world.setPedCoordinates(1,x,y,z);
  return {passes:game.stats.get(147),respect:game.stats.get(224)};
 });
 await page.waitForFunction(()=>{
  const g=(window as any).__game,r=g.missionForProfiling().runtime;
  const first=r.active.find(({thread}:any)=>thread.name==='MUSIC5'&&thread.base>0)?.thread;
  if(first)g.__music5First=first;
  if(r.game.cutscene.running)g.skipCutscene();
  return g.__music5First&&r.globals.getInt32(1939*4,true)===1&&!r.playerOnAMission();
 },undefined,{timeout:90000});
 const first=await page.evaluate(()=>{
  const g=(window as any).__game,r=g.missionForProfiling().runtime,{globals,game}=r;
  const [x,y,z]=[474,475,476].map(i=>globals.getFloat32(i*4,true));
  const marker=game.radar.traces[game.radar.index(globals.getUint32(437*4,true))];
  return {stage:globals.getInt32(455*4,true),pass:g.__music5First.registeredMissionPass??null,
   passes:game.stats.get(147),respect:game.stats.get(224),tracking:marker?.tracking,
   distance:Math.hypot(marker.position.x-x,marker.position.y-y,marker.position.z-z)};
 });
 expect(first).toMatchObject({...before,stage:4,pass:null,tracking:true});
 expect(first.distance).toBeLessThan(.01);
 const visit=async(hour:number)=>page.evaluate(hour=>{
  const g=(window as any).__game,r=g.missionForProfiling().runtime,{globals,game}=r;
  g.sim.timeMinutes=hour*60;
  game.clock.setGameClock(hour,0,0,g.gameTimeMs());
  game.messages.clearMessages(false);
  const [x,y,z]=[474,475,476].map(i=>globals.getFloat32(i*4,true));
  r.world.setPedCoordinates(1,x,y,z);
 },hour);
 await visit(19);
 await page.waitForFunction(()=>{
  const r=(window as any).__game.missionForProfiling().runtime;
  return !r.playerOnAMission()&&r.game.messages.briefs[0]?.key==='MTIME1';
 },undefined,{timeout:20000});
 await visit(20);
 await page.waitForFunction(()=>{
  const g=(window as any).__game,r=g.missionForProfiling().runtime;
  return r.playerOnAMission()&&r.active.some(({thread}:any)=>thread.name==='MUSIC5'&&thread.base>0&&thread!==g.__music5First);
 },undefined,{timeout:20000});
 expect(errors).toEqual([]);
});
