import {expect,test} from '@playwright/test';
import {endStoryMission} from './freeRoam';

// Short terrain-only reproductions of three live OG Loc approaches. The original
// chase also has oncoming scripted traffic. These runs isolate the road surface.
for(const approach of [
 {line:'fast',x:1723.92,y:50.32,z:1076.32,yaw:.93,spin:.16,vx:-13.7,vz:10.5,vy:3.7},
 {line:'slow',x:1729.57,y:48.86,z:1072.31,yaw:.98,spin:.41,vx:-9.8,vz:6.4,vy:2.45},
 {line:'offset',x:1761.28,y:43.05,z:1058.85,yaw:1.36,spin:.32,vx:-15.3,vz:3.6,vy:1.75},
])test('PCJ-600 stays mounted on the uphill OG Loc approach, '+approach.line,async({page})=>{
 test.setTimeout(90000);
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await endStoryMission(page);
 await page.evaluate(({x,y,z})=>(window as any).__game.missionForProfiling().runtime.world.setPedCoordinates(1,x-5,-z,y+.5),approach);
 await page.waitForFunction(({x})=>{
  const g=(window as any).__game;
  return Math.abs(g.sim.player.position.x-(x-5))<2&&g.sim.player.grounded;
 },approach);
 const bike=await page.evaluate(({x,z})=>(window as any).__game.missionForProfiling().vehicles.create(461,{x:x-3,y:-z,z:-100},270),approach);
 await page.waitForFunction(b=>(window as any).__game.missionForProfiling().vehicles.entity(b)?.body.isEnabled(),bike);
 await page.evaluate(b=>(window as any).__game.missionForProfiling().runtime.world.warpPedIntoCar(1,b),bike);
 await page.waitForFunction(b=>(window as any).__game.missionForProfiling().runtime.world.pedVehicle(1)===b,bike);
 const result=await page.evaluate(async a=>{
  const g=(window as any).__game,b=g.fleet().occupiedBike,body=b.body;
  const start=g.gameTimeMs(),yaw=Math.PI-a.yaw;
  body.setTranslation({x:a.x,y:a.y,z:a.z},true);
  body.setRotation({x:0,y:Math.sin(yaw/2),z:0,w:Math.cos(yaw/2)},true);
  body.setLinvel({x:a.vx,y:a.vy,z:a.vz},true);
  body.setAngvel({x:0,y:a.spin,z:0},true);
  while(g.gameTimeMs()<start+580)await new Promise(requestAnimationFrame);
  return {occupied:b.occupied,end:body.translation()};
 },approach);
 expect(result.occupied).toBe(true);
 expect(result.end.x).toBeLessThan(approach.x-3);
 expect(result.end.y).toBeGreaterThan(approach.y+.3);
});
