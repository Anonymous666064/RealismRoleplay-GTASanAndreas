import {test,expect} from '@playwright/test';
import {endStoryMission} from './freeRoam';

test.use({viewport:{width:844,height:390},hasTouch:true,isMobile:true});
test('a distant mission bicycle continues towards the player while terrain streams',async({page})=>{
 test.setTimeout(120000);
 await page.goto('/?touch=1');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await endStoryMission(page);
 await page.evaluate(()=>(window as any).__game.missionForProfiling().runtime.world.setPedCoordinates(1,1419,-1037,23.2));
 await page.waitForFunction(()=>{
  const g=(window as any).__game,p=g.sim.player.position;
  return Math.abs(p.x-1419)<1&&g.sim.player.grounded;
 });
 // Start on the same block as the stopped rider. Move the player far
 // enough ahead to require the route height before contact resumes.
 const pair=await page.evaluate(()=>{
  const m=(window as any).__game.missionForProfiling();
  return {bike:m.vehicles.create(481,{x:1419,y:-1038,z:-100},270),ped:m.peds.create(4,'MALE01',{x:1418,y:-1035,z:23.2})};
 });
 await page.waitForFunction(({bike,ped})=>{
  const m=(window as any).__game.missionForProfiling();
  return m.vehicles.entity(bike)?.body.isEnabled()&&!!m.peds.entity(ped);
 },pair);
 await page.evaluate(({bike,ped})=>{
  (window as any).__game.missionForProfiling().runtime.world.warpPedIntoCar(ped,bike);
 },pair);
 await page.waitForFunction(({bike,ped})=>{const m=(window as any).__game.missionForProfiling();return !!m.peds.entity(ped)&&m.runtime.world.pedVehicle(ped)===bike;},pair,{timeout:10000});
 await page.evaluate(({bike,ped})=>{
  const m=(window as any).__game.missionForProfiling(),w=m.runtime.world;
  w.givePedScriptedTask(ped,{kind:'carDriveToCoord',vehicle:bike,x:1644.77,y:-1051.33,z:23.2,speed:20,driveStyle:0,model:-1,drivingStyle:2},0x05d1);
  w.setPedCoordinates(1,1710,-1060,23.4);
 },pair);
 const result=await page.evaluate(async({bike,ped})=>{
  const g=(window as any).__game,m=g.missionForProfiling(),w=m.runtime.world;
  const b=m.vehicles.entity(bike),start=g.gameTimeMs();
  const inTraffic=()=>g.scriptCars().traffic().some((v:any)=>v.vehicle===b);
  let usingRoad=false,resumed=false,ghostInTraffic=false;
  while(g.gameTimeMs()-start<12000){
   await new Promise(requestAnimationFrame);
   if(!b.body.isEnabled()&&b.scriptGhostRoad!==undefined){usingRoad=true;ghostInTraffic ||= inTraffic();}
   const p=b.body.translation();
   if(usingRoad&&b.body.isEnabled()&&b.scriptGhostRoad===undefined&&p.x>1470&&!b.airborne){
    resumed=true;break;
   }
  }
  return {usingRoad,resumed,ghostInTraffic,inTraffic:inTraffic(),vehicle:w.pedVehicle(ped),rider:w.pedPosition(ped).x,bikeX:b.body.translation().x};
 },pair);
 expect(result).toMatchObject({usingRoad:true,resumed:true,ghostInTraffic:false,inTraffic:true,vehicle:pair.bike});
 expect(result.rider).toBeCloseTo(result.bikeX,3);
});
