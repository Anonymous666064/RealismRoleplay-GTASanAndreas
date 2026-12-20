import {test,expect} from '@playwright/test';
import {endStoryMission} from './freeRoam';

for(const mode of ['script menu','remote control'] as const){
 test('hunger waits during '+mode+' and counts one change after returning',async({page})=>{
  test.setTimeout(90000);
  await page.goto('/');
  await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click();
  await endStoryMission(page);
  await page.waitForFunction(()=>(window as any).__game.sim.player.grounded);
  const tick=async()=>{
   const frame=await page.evaluate(()=>{
    const g=(window as any).__game;
    g.sim.passTime(60);
    return g.gameFrame();
   });
   await page.waitForFunction(previous=>(window as any).__game.gameFrame()>previous+3,frame);
  };
  const state=()=>page.evaluate(()=>{
   const g=(window as any).__game,m=g.missionForProfiling(),game=m.runtime.game;
   return {hours:game.stats.player.hunger.hoursDidntEat,fat:game.stats.get(21),menus:game.menus.numInUse,
    remote:m.runtime.world.isPlayerInRemoteMode(0)};
  });
  await page.evaluate(()=>{
   const m=(window as any).__game.missionForProfiling();
   m.runtime.world.setPlayerControl(0,true);
   m.runtime.game.stats.player.hunger.hoursDidntEat=48;
  });
  await tick();
  expect(await state()).toMatchObject({hours:49,fat:200,menus:0,remote:false});
  const handle=await page.evaluate(mode=>{
   const m=(window as any).__game.missionForProfiling(),{game,world}=m.runtime;
   if(mode==='script menu'){
    const id=game.menus.create(0,'IE09',29,170,180,1,true,true,1);
    game.menus.insertMenu(id,0,undefined,['IE16','IE10','IE11']);
    return id;
   }
   world.setEnableRcDetonate(false);world.setEnableRcDetonateOnContact(false);
   world.giveRemoteControlledModelToPlayer(0,2505,-1680,13.5,180,441);
   return world.getRemoteControlledCar(0);
  },mode);
  if(mode==='remote control')await page.waitForFunction(h=>(window as any).__game.missionForProfiling().vehicles.entity(h)?.remoteControlled===true,handle);
  await tick();await tick();
  expect(await state()).toEqual({hours:49,fat:200,menus:mode==='script menu'?1:0,remote:mode==='remote control'});
  await page.evaluate(({mode,handle})=>{
   const {game,world}=(window as any).__game.missionForProfiling().runtime;
   if(mode==='script menu')game.menus.switchOff(handle);
   else world.removeRCBuggy();
  },{mode,handle});
  await expect.poll(state,{timeout:15000}).toEqual({hours:50,fat:175,menus:0,remote:false});
 });
}
