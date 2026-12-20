import {expect,test} from '@playwright/test';
import {STAT_CITY_UNLOCKED,STAT_FLYING_SKILL,STAT_PROGRESS_MADE,STAT_RESPECT_MISSION} from '../../src/engine/ScmGameState';
import {endStoryMission} from './freeRoam';

for(const skipBoarding of [false,true]){
const title=skipBoarding?'CASINO9 restores cabin controls after skipping the boarding scenes'
 :'CASINO9 runs the offshore boarding, cabin and return flight through mission pass';
test(title,async({page},testInfo)=>{
 test.setTimeout(180000);
 const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await endStoryMission(page);
 const statIds={city:STAT_CITY_UNLOCKED,flying:STAT_FLYING_SKILL,progress:STAT_PROGRESS_MADE,respect:STAT_RESPECT_MISSION};
 const initial=await page.evaluate(({city,flying,progress,respect})=>{
  const game=(window as any).__game,{runtime}=game.missionForProfiling();
  runtime.game.stats.set(city,3);
  runtime.game.stats.set(flying,600);
  const rewards={progress:runtime.game.stats.get(progress),respect:runtime.game.stats.get(respect),money:game.state().money};
  runtime.loadAndLaunchMission(91);
  return rewards;
 },statIds);

 const inspect=()=>page.evaluate(()=>{
  const game=(window as any).__game,mission=game.missionForProfiling(),{runtime}=mission;
  if(runtime.game.cutscene.running)game.skipCutscene();
  const thread=runtime.active.find(({thread}:any)=>thread.name==='CASINO9')?.thread;
  const local=(i:number)=>thread?.locals.getInt32(i*4,true)??0;
  const point=(i:number)=>thread?.locals.getFloat32(i*4,true)??0;
  const state=game.state(),jet=mission.vehicles.entity(local(38));
  return {offset:thread?thread.ip-thread.base:0,control:mission.playerControl,area:runtime.game.currentArea,
   plane:local(34),vehicle:runtime.world.pedVehicle(1),bike:local(37),approach:local(39),jet:jet?.modelId,
   attached:runtime.world.isCharAttachedToAnyCar(1),sceneArea:game.sceneForProfiling().area,
   ring:local(48),ringX:point(59),ringY:point(60),ringZ:point(61),
   boarding:local(72)===1,boardingPhase:local(71),brief:runtime.game.messages.briefs?.[0]?.key,
   cabinActors:[108,109,110,111].map(local).filter(handle=>mission.peds.entity(handle)),cabinActive:local(175)>0,pilot:local(40),
   command:thread?.currentInstruction?.name,clock:game.gameTimeMs(),
   audio:runtime.game.missionAudio.slots[2].audioEvent,paused:state.paused,
   following:state.following&&{enabled:state.following.enabled,failures:state.following.failures,y:state.following.region.y},
   gaveUp:mission.snapshot().gaveUp,skipped:mission.snapshot().skipped};
 });
 await expect.poll(async()=>{const state=await inspect();return state.control&&state.offset>=710&&state.bike>0;},{timeout:45000}).toBe(true);
 // Stage the drive to the airfield and the long flight. The script runs the intercept and boarding.
 await page.evaluate(()=>(window as any).__game.missionForProfiling().runtime.world.setPedCoordinates(1,1707.828,1606.639,9.055));
 await expect.poll(async()=>(await inspect()).plane).toBeGreaterThan(0);
 // Let the airfield terrain and its gate scripts settle before staging the long flight.
 await page.waitForFunction(()=>{
  const game=(window as any).__game,state=game.state();
  return state.player.grounded&&!state.terrainHold&&state.following?.pending===null
   &&game.groundAt(1717.202,-1617.376,16)!==null;
 },undefined,{timeout:30000});
 const {plane}=await inspect();
 await page.evaluate(async handle=>{
  const mission=(window as any).__game.missionForProfiling();
  if(!await mission.vehicles.whenSettled(handle))throw Error('The airfield plane did not spawn');
  const {world}=mission.runtime;
  world.warpPedIntoCar(1,handle);
  world.setVehicleCoordinates(handle,1465,4700,212);
  world.setVehicleHeading(handle,180);
 },plane);
 await expect.poll(inspect,{timeout:30000}).toMatchObject({vehicle:plane,approach:2,jet:519,paused:false,gaveUp:[]});
 await expect.poll(async()=>{
  const {following}=await inspect();
  return following&&{enabled:following.enabled,failures:following.failures,offshore:following.y>4000};
 },{timeout:5000}).toEqual({enabled:true,failures:0,offshore:true});
 await page.evaluate(handle=>(window as any).__game.missionForProfiling().runtime.world.setVehicleCoordinates(handle,1465,4950,212),plane);
 await expect.poll(async()=>(await inspect()).ring).toBeGreaterThan(0);
 const {ringX,ringY,ringZ}=await inspect();
 await page.evaluate(({plane,x,y,z})=>{
  const {world}=(window as any).__game.missionForProfiling().runtime;
  world.setVehicleCoordinates(plane,x,y,z-3);
  world.setVehicleHeading(plane,180);
 },{plane,x:ringX,y:ringY,z:ringZ});
 await expect.poll(inspect,{timeout:15000}).toMatchObject({boarding:true,control:false,audio:16200,paused:false,gaveUp:[]});
 const boarding=await inspect();
 if(skipBoarding){
  expect(boarding.boardingPhase).toBe(0);
  await page.keyboard.press('Enter',{delay:250});
 }
 await expect.poll(inspect,{timeout:20000}).toMatchObject({boardingPhase:5,attached:true,paused:false});
 const attached=await inspect();
 if(skipBoarding){
  expect(attached.clock-boarding.clock).toBeLessThan(3000);
  await expect.poll(async()=>(await inspect()).clock).toBeGreaterThan(attached.clock);
  await page.keyboard.press('Enter',{delay:250});
 }
 await expect.poll(async()=>{
  const state=await inspect();
  return {ready:state.area===1&&state.control&&state.cabinActive,cabinActors:state.cabinActors.length,
   onFoot:!state.vehicle&&!state.attached,sceneArea:state.sceneArea,paused:state.paused,gaveUp:state.gaveUp,skipped:state.skipped};
 },{timeout:50000}).toEqual({ready:true,cabinActors:4,onFoot:true,sceneArea:1,paused:false,gaveUp:[],skipped:[]});
 if(skipBoarding){
  expect((await inspect()).clock-attached.clock).toBeLessThan(6000);
  expect(errors).toEqual([]);return;
 }

 // The script has issued the four cabin actors' first orders. Stage the fight outcomes from here.
 const {cabinActors}=await inspect();
 const defeat=(handles:number[])=>page.evaluate(handles=>{
  const mission=(window as any).__game.missionForProfiling();
  for(const handle of handles)if(mission.peds.exists(handle)&&!mission.peds.isDead(handle))mission.runtime.world.killPed(handle);
 },handles);
 await defeat(cabinActors);
 await expect.poll(async()=>{
  const state=await inspect();
  if(state.offset>=11260&&state.pilot>0&&state.control&&state.area===1&&state.gaveUp.length===0)return 'pilot encounter';
  return state;
 },{timeout:35000}).toBe('pilot encounter');
 await defeat([(await inspect()).pilot]);

 await expect.poll(async()=>{
  const {vehicle:current,area,sceneArea,control,jet,brief,paused,gaveUp}=await inspect();
  return {aboard:current>0&&current!==plane,area,sceneArea,control,jet,brief,paused,gaveUp};
 },{timeout:35000}).toEqual({aboard:true,area:0,sceneArea:0,control:true,jet:519,brief:'CAS9_41',paused:false,gaveUp:[]});
 await page.screenshot({path:testInfo.outputPath('casino9-offshore-return.png')});
 const {vehicle}=await inspect();
 // Stage the last approach with the jet stopped inside the script's landing box.
 await page.evaluate(handle=>{
  const {world}=(window as any).__game.missionForProfiling().runtime;
  world.setVehicleCoordinates(handle,1476.219,1463.623,9.820);
  world.setVehicleForwardSpeed(handle,0);
 },vehicle);
 await expect.poll(()=>page.evaluate(({progress,respect})=>{
  const game=(window as any).__game,mission=game.missionForProfiling(),{runtime}=mission;
  return {passed:runtime.game.missionPassedKey,active:runtime.active.some(({thread}:any)=>thread.name==='CASINO9'),
   control:mission.playerControl,progress:runtime.game.stats.get(progress),respect:runtime.game.stats.get(respect),money:game.state().money,
   gaveUp:mission.snapshot().gaveUp,skipped:mission.snapshot().skipped};
 },statIds),{timeout:35000}).toEqual({
  passed:'CASINO9',active:false,control:true,progress:initial.progress+1,respect:initial.respect+30,money:initial.money+15000,gaveUp:[],skipped:[],
 });
 await expect.poll(()=>page.evaluate(()=>(window as any).__game.groundAt(1476.219,-1463.623,25)??0),{timeout:15000}).toBeGreaterThan(7);
 expect(errors).toEqual([]);
});
}
