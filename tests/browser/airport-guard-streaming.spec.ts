import {expect,test} from '@playwright/test';
import {scmOpcode} from '../../src/engine/scmOpcodes';
import {endStoryMission} from './freeRoam';

test('the airport guard follows the script while the pedestrian path window is empty',async({page})=>{
 test.setTimeout(90000);
 const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:45000});
 await endStoryMission(page);

 await page.evaluate(()=>{
  const {runtime}=(window as any).__game.missionForProfiling();
  runtime.world.setPedCoordinatesNoOffset(1,1465,5200,212);
  runtime.world.freezePedPosition(1,true);
 });
 await page.waitForFunction(()=>{
  const game=(window as any).__game,state=game.state();
  return game.pedestrians()?.catalog?.areas.size===0&&!state.terrainHold&&state.following?.region.y>4000;
 });

 // Run Las Venturas's authored APGUARD branch using the installed script. During a mission
 // its own distance check keeps the guard around until the player returns.
 await page.evaluate(()=>{
  const {runtime}=(window as any).__game.missionForProfiling();
  runtime.globals.setInt32(runtime.game.onAMissionFlag,1,true);
  runtime.start(137680,[3]);
 });
 const guard=()=>page.evaluate(()=>{
  const game=(window as any).__game,mission=game.missionForProfiling(),{runtime}=mission;
  const thread=runtime.active.find(({thread}:any)=>thread.name==='APGUARD')?.thread;
  const handle=thread?.locals.getInt32(4,true),entity=handle&&mission.peds.entity(handle);
  const p=entity?.actor?.player.position;
  return {handle,waiting:!!entity?.collisionWait,configured:entity?.decisionMaker===runtime.game.decisionMakers.actualIndex(65543)&&!!entity?.onlyDamagedByPlayer,
   target:!!entity?.target,x:p?.x,y:p?.y,z:p?.z,paths:game.pedestrians()?.catalog?.areas.size,
   failed:mission.snapshot().gaveUp.filter(({thread}:any)=>thread==='APGUARD')};
 });
 await expect.poll(guard,{timeout:10000}).toMatchObject({handle:expect.any(Number),waiting:true,configured:true,target:false,paths:0,failed:[]});
 const resident=await guard();
 expect(resident.x).toBeCloseTo(1717.202,2);
 expect(resident.y).toBeCloseTo(9.192,2);
 expect(resident.z).toBeCloseTo(-1617.376,2);

 await page.evaluate(({handle,opcode})=>{
  const {runtime}=(window as any).__game.missionForProfiling();
  runtime.world.givePedScriptedTask(handle,{kind:'wanderStandard'},opcode);
  runtime.world.setPedCoordinatesNoOffset(1,1609,1612,-100);
  runtime.world.freezePedPosition(1,false);
 },{handle:resident.handle,opcode:scmOpcode('TASK_WANDER_STANDARD')});
 await expect.poll(guard,{timeout:30000}).toMatchObject({handle:resident.handle,waiting:false,target:true,failed:[]});
 await expect.poll(async()=>{
  const current=await guard();return Math.hypot(current.x-resident.x,current.z-resident.z);
 }).toBeGreaterThan(.25);
 expect(errors).toEqual([]);
});
