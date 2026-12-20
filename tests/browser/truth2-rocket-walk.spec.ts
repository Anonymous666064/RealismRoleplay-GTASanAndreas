import {test,expect} from '@playwright/test';
import {endStoryMission} from './freeRoam';
import {missionBotTick} from './missionBot';

test('TRUTH2 completes its rocket, camper and Doherty handoffs',async({page},info)=>{
 test.setTimeout(150000);
 const errors:string[]=[];
 page.on('pageerror',error=>errors.push(error.message));
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click();
 await endStoryMission(page);
 await page.evaluate(()=>(window as any).__game.missionForProfiling().runtime.loadAndLaunchMission(47));
 await page.waitForFunction(()=>{
  const game=(window as any).__game,mission=game.missionForProfiling(),runtime=mission.runtime;
  if(runtime.game.cutscene.running){game.skipCutscene();return false;}
  const thread=runtime.active.find(({thread}:any)=>thread.name==='TRUTH2')?.thread;
  return mission.playerControl&&thread?.locals.getInt32(43*4,true)>0;
 });
 await page.evaluate(()=>{
  const game=(window as any).__game,{runtime}=game.missionForProfiling();
  const {thread}=runtime.active.find(({thread}:any)=>thread.name==='TRUTH2');
  // Stage the post-field checkpoint. The SCM still controls the camper, the walk and the weapon grant.
  new DataView(runtime.scriptSpace.buffer,runtime.scriptSpace.byteOffset).setInt32(7011*4,0,true);
  for(let crop=43;crop<=86;crop++)runtime.game.radar.clearBlip(thread.locals.getInt32(crop*4,true));
  const floor=game.groundAt(-1075.5,1648,79);
  game.placePlayer(-1075.5,floor??75.1,1648);
 });
 const handoff=()=>page.evaluate(()=>{
  const game=(window as any).__game,mission=game.missionForProfiling(),runtime=mission.runtime;
  const thread=runtime.active.find(({thread}:any)=>thread.name==='TRUTH2')?.thread;
  return {stage:thread?.locals.getInt32(88*4,true),control:mission.playerControl,
   ammo:runtime.world.pedWeaponAmmo(1,35),position:game.state().player.position};
 });
 await expect.poll(handoff,{timeout:35000}).toMatchObject({stage:5,control:true,ammo:10});
 await info.attach('Rocket launcher scripted handoff',{body:await page.screenshot(),contentType:'image/png'});
 await page.evaluate(`window.__missionBotTick=${missionBotTick.toString()}`);
 const handles=await page.evaluate(()=>{
  const {runtime}=(window as any).__game.missionForProfiling();
  const {thread}=runtime.active.find(({thread}:any)=>thread.name==='TRUTH2');
  runtime.world.setPedCurrentWeapon(1,35);
  return {camper:thread.locals.getInt32(34*4,true),helicopter:thread.locals.getInt32(35*4,true),truth:thread.globals.getInt32(146*4,true)};
 });
 await page.locator('canvas').first().hover();
 await page.mouse.down({button:'right'});
 try{
  await page.waitForFunction(()=>{
   const weapons=(window as any).__game.weapons();
   return weapons.firstPerson==='rocket'&&weapons.ready;
  });
  await expect.poll(()=>page.evaluate(({camper,helicopter,truth})=>{
   const {runtime}=(window as any).__game.missionForProfiling();
   const thread=runtime.active.find(({thread}:any)=>thread.name==='TRUTH2')?.thread;
   if(!thread)return null;
   const stage=thread.locals.getInt32(87*4,true),helicopterHealth=runtime.world.vehicleHealth(helicopter);
   if(stage===1&&helicopterHealth>0)(window as any).__missionBotTick(.15);
   return {stage,truthVehicle:runtime.world.pedVehicle(truth),
    playerAlive:runtime.world.pedHealth(1)>0,truthHealth:runtime.world.pedHealth(truth),
    camperDriveable:runtime.world.vehicleHealth(camper)>0,helicopterHealth};
  },handles),{timeout:16000,intervals:[150]}).toEqual({stage:2,truthVehicle:handles.camper,
   playerAlive:true,truthHealth:100,camperDriveable:true,helicopterHealth:0});
 }finally{await page.mouse.up({button:'right'});}
 await info.attach('Camper handoff after the helicopter crash',{body:await page.screenshot(),contentType:'image/png'});

 await page.evaluate(camper=>{
  const {world}=(window as any).__game.missionForProfiling().runtime;
  world.warpPedIntoCar(1,camper);
 },handles.camper);
 await page.waitForFunction(()=>{
  const {runtime}=(window as any).__game.missionForProfiling();
  const thread=runtime.active.find(({thread}:any)=>thread.name==='TRUTH2')?.thread;
  return thread?.locals.getInt32(87*4,true)===3;
 });
 await page.evaluate(camper=>{
  const {world}=(window as any).__game.missionForProfiling().runtime;
  // Stage the end of the long drive with both occupants aboard. SCM owns the arrival and final sequence.
  world.setVehicleCoordinates(camper,-2031.3,178.5,27.9);
 },handles.camper);
 await expect.poll(()=>page.evaluate(()=>{
  const mission=(window as any).__game.missionForProfiling();
  return {passed:mission.runtime.game.missionPassedKey,control:mission.playerControl};
 }),{timeout:50000}).toEqual({passed:'TRUTH_2',control:true});
 await info.attach('TRUTH2 completed at Doherty',{body:await page.screenshot(),contentType:'image/png'});
 expect(errors).toEqual([]);
});
