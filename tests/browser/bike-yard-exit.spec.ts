import {expect,test} from '@playwright/test';
import {endStoryMission} from './freeRoam';

test('the motorcycle can leave the TWAR7 yard using normal gamepad inputs',async({page},info)=>{
 test.setTimeout(90000);
 const errors:string[]=[];
 page.on('pageerror',error=>errors.push(error.message));
 await page.addInitScript(()=>{
  const pad={connected:true,mapping:'standard',axes:[0,0,0,0],buttons:Array.from({length:17},()=>({pressed:false,value:0}))};
  Object.defineProperty(navigator,'getGamepads',{configurable:true,value:()=>[pad]});
 });
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await endStoryMission(page);
 await page.evaluate(()=>(window as any).__game.placePlayer(2470,29.4,1286));
 await page.waitForFunction(()=>{
  const game=(window as any).__game;
  return game.state().player.grounded&&game.sim.collisionLoaded(2471,1285);
 },undefined,{timeout:45000});
 const handle=await page.evaluate(()=>{
  const mission=(window as any).__game.missionForProfiling();
  return mission.vehicles.create(461,{x:2471,y:-1285.1,z:28.3},272.5) as number;
 });
 await page.waitForFunction(handle=>!!(window as any).__game.missionForProfiling().vehicles.entity(handle),handle);
 const result=await page.evaluate(async handle=>{
  const game=(window as any).__game,mission=game.missionForProfiling(),world=mission.runtime.world;
  const bike=mission.vehicles.entity(handle),axes=(navigator.getGamepads()[0]!.axes as number[]);
  world.warpPedIntoCar(1,handle);
  // Go around the hedge before turning down the street.
  const waypoints=[[2484,1284],[2488.7,1279.8],[2494,1278.1],[2501,1277.7],[2504.9,1278.9],
   [2503.8,1294.5],[2509,1315],[2512,1335],[2512.8,1352]];
  const gameStart=game.gameTimeMs(),wallStart=performance.now();
  let target=0;
  try{
   while(target<waypoints.length&&game.gameTimeMs()-gameStart<33000&&performance.now()-wallStart<40000){
    await new Promise(resolve=>requestAnimationFrame(resolve));
    if(world.pedVehicle(1)!==handle)break;
    const position=bike.body.translation(),[x,z]=waypoints[target],dx=x-position.x,dz=z-position.z;
    if(Math.hypot(dx,dz)<2){target++;continue;}
    const angle=Math.atan2(dx,dz)-bike.heading(),error=Math.atan2(Math.sin(angle),Math.cos(angle));
    const speed=bike.speed(),targetSpeed=Math.abs(error)>.55?4:target<=4?6:12;
    axes[0]=Math.max(-1,Math.min(1,-error*2.5));
    axes[1]=speed>targetSpeed+.8?.36:speed>targetSpeed?-.24:-.72;
   }
  }finally{axes[0]=axes[1]=0;}
  return {remaining:waypoints.length-target,seat:world.pedVehicle(1),position:bike.body.translation()};
 },handle);
 expect(result.remaining,`position ${JSON.stringify(result.position)}`).toBe(0);
 expect(result.seat).toBe(handle);
 await page.screenshot({path:info.outputPath('yard-exit.png')});
 expect(errors).toEqual([]);
});
