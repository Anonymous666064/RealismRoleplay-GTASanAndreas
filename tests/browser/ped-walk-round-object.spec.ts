import {expect,test} from '@playwright/test';
import {scmOpcode} from '../../src/engine/scmOpcodes';
import {endStoryMission} from './freeRoam';

for(const moving of [false,true])test(moving?'a scripted escort resumes its original task when the obstacle moves':
 'a scripted escort reaches its original waypoint past the freezer prop',async({page},testInfo)=>{
 test.setTimeout(120000);
 const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await endStoryMission(page);
 await page.evaluate(()=>{
  const mission=(window as any).__game.missionForProfiling(),runtime=mission.runtime;
  runtime.game.currentArea=1;
  runtime.world.setPedAreaVisible(1,1);
  runtime.world.setPedCoordinates(1,958.7,2117.2,1010.031);
  runtime.world.setCharHeading(1,255);
 });
 await page.waitForFunction(()=>{
  const g=(window as any).__game,scene=g.sceneForProfiling();
  return scene.area===1&&!scene.installingScene&&!scene.terrainPause&&!scene.scriptAreaHold&&g.state().player.grounded;
 },undefined,{timeout:45000});
 const handles=await page.evaluate(()=>{
  const mission=(window as any).__game.missionForProfiling();
  // Reproduce the contact at the original freezer prop and waypoint without staging the preceding mission.
  const prop=mission.runtime.game.objects.create('AB_CARCASS',{x:962.4035,y:2119.8171,z:1016.288},{external:false,missionCleanup:false});
  prop.areaCode=1;
  return {object:prop.handle,ped:mission.peds.create(23,290,{x:961.414,y:2119.09,z:1010.031})};
 });
 await page.waitForFunction(({object,ped})=>{
  const g=(window as any).__game,entity=g.missionForProfiling().peds.entity(ped);
  return !!g.scriptObjectViews()?.bodyOf(object)&&entity?.groundContactDue;
 },handles,{timeout:45000});
 const goal={x:963.4875,y:2119.2827,z:1010.031};
 const opcode=scmOpcode(moving?'TASK_GO_STRAIGHT_TO_COORD':'TASK_GO_TO_COORD_ANY_MEANS');
 await page.evaluate(({ped,goal,opcode,moving})=>{
  const world=(window as any).__game.missionForProfiling().runtime.world;
  world.setPedAreaVisible(ped,1);world.setCharHeading(ped,270);
  const order=moving?{kind:'goStraightToCoord',...goal,z:-100,speed:4,time:-1}:{kind:'goToCoordAnyMeans',...goal,speed:6,vehicle:-1};
  world.givePedScriptedTask(ped,order,opcode);
 },{ped:handles.ped,goal,opcode,moving});
 if(moving){
  // A straight scripted go-to meets the prop before it can reach this destination.
  await page.waitForFunction(({object,ped,opcode})=>{
   const g=(window as any).__game,mission=g.missionForProfiling(),entity=mission.peds.entity(ped),route=entity?.walkRoundObject;
   if(!route||g.scriptObjectViews().objectForCollider(route.collider)!==object||
      mission.runtime.world.scriptTaskStatus(ped,opcode)!==1)return false;
   const objects=mission.runtime.game.objects;
   const position=objects.at(object).position;
   objects.setPosition(object,{...position,y:position.y+4});
   return true;
  },{...handles,opcode},{timeout:12000});
  await page.waitForFunction(ped=>{
   const mission=(window as any).__game.missionForProfiling(),entity=mission.peds.entity(ped);
   return entity?.walkRoundObject?.pauseUntil!==undefined&&entity.order===entity.walkRoundObject.order;
  },handles.ped,{timeout:3000});
 }
 await expect.poll(()=>page.evaluate(({ped,opcode})=>{
  const mission=(window as any).__game.missionForProfiling(),entity=mission.peds.entity(ped);
  const status=mission.runtime.world.scriptTaskStatus(ped,opcode),detour=entity?.walkRoundObject;
  return status===7&&!detour?'finished':JSON.stringify({status,position:entity?.actor.player.position,heading:entity?.actor.player.heading,
   target:entity?.order?.target,route:detour&&{at:detour.at,points:detour.points,pauseUntil:detour.pauseUntil},blocked:entity?.blocked});
 },{ped:handles.ped,opcode}),{timeout:12000,intervals:[150,300]}).toBe('finished');
 const final=await page.evaluate(ped=>(window as any).__game.missionForProfiling().runtime.world.pedPosition(ped),handles.ped);
 expect(Math.hypot(final.x-goal.x,final.y-goal.y)).toBeLessThan(.55);
 expect(errors).toEqual([]);
 await page.screenshot({path:testInfo.outputPath('escort-reached-waypoint.png')});
});
