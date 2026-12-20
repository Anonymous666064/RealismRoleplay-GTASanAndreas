import {expect,test} from '@playwright/test';
import {endStoryMission} from './freeRoam';

test('MUSIC3 loads the distant rendezvous while CJ stays where the scene left him',async({page},info)=>{
 test.setTimeout(75000);
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click();
 await endStoryMission(page);
 await page.waitForFunction(()=>(window as any).__game.state().player.grounded);
 const rendezvous={x:1305.5,y:-1131.7,z:22.6};
 const setup=await page.evaluate(at=>{
  const g=(window as any).__game,m=g.missionForProfiling(),{game,world}=m.runtime;
  const player=world.pedPosition(1);
  const before=g.groundAt(at.x,-at.y,at.z+4);
  // The late rendezvous in MUSIC3 loads the scene without moving a player too far from the meeting point.
  world.setPlayerControl(0,false);
  world.loadScene(at.x,at.y,at.z);
  game.camera.setCamPositionForFixedMode({x:1292.8,y:-1143.5,z:24.3},{x:0,y:0,z:0});
  game.camera.takeControlNoEntity({x:1302.3,y:-1136.2,z:24},2,1);
  const car=m.vehicles.create(507,{x:1316.5,y:-1137.2,z:22.5},90);
  const driver=m.peds.create(25,24,at);
  return {car,driver,player,before};
 },rendezvous);
 expect(setup.before).toBeNull();
 await page.waitForFunction(({car,driver})=>{
  const m=(window as any).__game.missionForProfiling();
  return !!m.vehicles.entity(car)&&!!m.peds.entity(driver);
 },setup,{timeout:20000});
 await page.evaluate(({car,driver})=>{
  const world=(window as any).__game.missionForProfiling().runtime.world;
  world.givePedScriptedTask(driver,{kind:'enterCarAsDriver',vehicle:car,time:-1},0x05cb);
 },setup);
 await expect.poll(()=>page.evaluate(({setup,at})=>{
  const g=(window as any).__game,m=g.missionForProfiling(),{world}=m.runtime;
  const now=world.pedPosition(1);
  return {boarded:world.pedVehicle(setup.driver)===setup.car,
   sceneReady:g.groundAt(at.x,-at.y,at.z+4)!==null,
   playerKept:Math.hypot(now.x-setup.player.x,now.y-setup.player.y,now.z-setup.player.z)<2};
 },{setup,at:rendezvous}),{timeout:20000}).toEqual({boarded:true,sceneReady:true,playerKept:true});
 await info.attach('Distant rendezvous with the driver seated',{body:await page.screenshot(),contentType:'image/png'});
 await page.evaluate(()=>{
  const {game,world}=(window as any).__game.missionForProfiling().runtime;
  game.camera.restoreWithJumpCut(world.playerCameraState());
  world.setPlayerControl(0,true);
 });
 await page.waitForFunction(at=>(window as any).__game.groundAt(at.x,-at.y,at.z+4)===null,rendezvous,{timeout:10000});
});
