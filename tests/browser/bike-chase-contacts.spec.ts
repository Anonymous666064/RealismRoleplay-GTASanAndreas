import {expect,test} from '@playwright/test';
import {endStoryMission} from './freeRoam';

// Approximate the last samples before two exits on the return leg of the
// December 16 touch run. The bike approaches the original street geometry.
for(const approach of [
 {object:'newstandnew1',x:1782.83,y:23.38,z:1180.77,yaw:2.507,spin:-2.27,vx:.66,vz:15.4},
 {object:'trafficlight1',x:2350.04,y:13.0,z:1663.76,yaw:-1.621,spin:0,vx:19.91,vz:1},
])test('BMX street impact at '+approach.object,async({page},info)=>{
 test.setTimeout(90000);
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await endStoryMission(page);
 await page.evaluate(({x,y,z})=>(window as any).__game.missionForProfiling().runtime.world.setPedCoordinates(1,x-5,-z,y+.5),approach);
 await page.waitForFunction(({x})=>{
  const g=(window as any).__game;
  return Math.abs(g.sim.player.position.x-(x-5))<2&&g.sim.player.grounded;
 },approach);
 const bike=await page.evaluate(({x,z})=>(window as any).__game.missionForProfiling().vehicles.create(481,{x:x-3,y:-z,z:-100},270),approach);
 await page.waitForFunction(b=>(window as any).__game.missionForProfiling().vehicles.entity(b)?.body.isEnabled(),bike);
 await page.evaluate(b=>(window as any).__game.missionForProfiling().runtime.world.warpPedIntoCar(1,b),bike);
 await page.waitForFunction(b=>(window as any).__game.missionForProfiling().runtime.world.pedVehicle(1)===b,bike);
 const result=await page.evaluate(async a=>{
  const g=(window as any).__game,b=g.fleet().occupiedBike,body=b.body,world=g.sim.world;
  const start=g.gameTimeMs(),hits:{name:string;time:number;intensity:number;solver:number;wheel:boolean;lamp:boolean}[]=[],original=b.strongestCollision;
  const source=(o:any)=>g.terrainForProfiling()?.sources?.get(o.handle)?.modelName;
  b.strongestCollision=function(overrides:any,before:any){
   const hit=original.call(this,overrides,before);
   if(!hit||hit.intensity<1)return hit;
   const c=hit.collider,o=hit.other;
   let solver=0;
   if(c&&o)world.contactPair(c,o,(m:any)=>{
    let impulse=0;
    for(let i=0;i<m.numContacts();i++)impulse+=m.contactImpulse(i);
    solver=Math.max(solver,impulse/50);
   });
   hits.push({time:g.gameTimeMs()-start,name:o&&source(o),wheel:c&&b.isTyreCollider(c.handle),intensity:hit.intensity,solver,lamp:!!(o&&b.propFor(o)?.lampPost)});
   return hit;
  };
  const view=g.render(),draw=view.renderer.render;
  const recovery:{ms:number;distance:number;offset:number}[]=[];
  view.renderer.render=function(scene:unknown,camera:unknown){
   if(scene===view.scene&&camera===view.camera&&!b.occupied&&g.sim.knockdown>0)
    recovery.push({ms:g.gameTimeMs()-start,distance:view.followDistance,offset:view.viewYaw-view.yaw});
   return draw.call(this,scene,camera);
  };
  body.setTranslation({x:a.x,y:a.y,z:a.z},true);
  body.setRotation({x:0,y:Math.sin(a.yaw/2),z:0,w:Math.cos(a.yaw/2)},true);
  body.setLinvel({x:a.vx,y:0,z:a.vz},true);body.setAngvel({x:0,y:a.spin,z:0},true);
  while(g.gameTimeMs()<start+400)await new Promise(requestAnimationFrame);
  view.renderer.render=draw;
  b.strongestCollision=original;
  return {hits,recovery,occupied:b.occupied,end:body.translation(),loose:b.propsUprooted,smashed:b.propsSmashed};
 },approach);
 console.log('Street impact',approach.object,JSON.stringify(result));
 await page.screenshot({path:info.outputPath('street.png')});
 const impact=result.hits.find(hit=>hit.name===approach.object);
 expect(impact).toBeDefined();
 expect(impact!.wheel).toBe(false);
 expect(result).toMatchObject({occupied:approach.object==='newstandnew1',loose:0,smashed:0});
 expect(impact!.intensity).toBeGreaterThan(10);
 expect(Math.abs(impact!.intensity-impact!.solver)).toBeGreaterThan(.1);
 if(approach.object==='trafficlight1'){
  expect(result.recovery.length).toBeGreaterThan(2);
  expect(Math.min(...result.recovery.map(r=>r.distance))).toBeGreaterThan(1.5);
  expect(Math.max(...result.recovery.map(r=>Math.abs(r.offset)))).toBe(0);
 }
});
