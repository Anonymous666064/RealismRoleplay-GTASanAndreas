import {expect,test} from '@playwright/test';
import {endStoryMission} from './freeRoam';

test('rain does not thin the civilian target while CJ rides in a taxi on a mission',async({page})=>{
 test.setTimeout(120000);
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await endStoryMission(page);
 await page.waitForFunction(()=>{
  const g=(window as any).__game;
  return g.sim.player.grounded&&g.fleet()?.pedTargets()?.other>0&&g.fleet().rain&&g.weather();
 });
 const taxi=await page.evaluate(()=>{
  const g=(window as any).__game,p=g.sim.player.position;
  return g.missionForProfiling().vehicles.create(420,{x:p.x+5,y:-p.z,z:p.y+1},0);
 });
 await page.waitForFunction(h=>!!(window as any).__game.missionForProfiling().vehicles.entity(h),taxi);
 const result=await page.evaluate(taxi=>{
  const g=(window as any).__game,m=g.missionForProfiling(),w=m.runtime.world,fleet=g.fleet(),weather=g.weather();
  const flag=m.runtime.game.onAMissionFlag;
  const target=()=>fleet.pedTargets().other;
  const dry=target();
  weather.rain=1;
  const wet=target();
  w.warpPedIntoCarAsPassenger(1,taxi,0);
  const freeRoam=target();
  m.runtime.globals.setUint32(flag,1,true);
  return {dry,wet,freeRoam,mission:target(),onMission:m.playerOnAMission(),passenger:w.pedInPassengerSeat(taxi,0),driver:m.vehicles.entity(taxi).occupied};
 },taxi);
 expect(result).toMatchObject({onMission:true,passenger:1,driver:false});
 expect(result.wet).toBeCloseTo(result.dry*.2,6);
 expect(result.freeRoam).toBe(result.wet);
 expect(result.mission).toBe(result.dry);
});
