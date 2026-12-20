import {expect,test} from '@playwright/test';
import {endStoryMission} from './freeRoam';

test('a scripted convertible roof controls rain during a first-person side look',async({page})=>{
 test.setTimeout(120000);
 const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:90000});
 await endStoryMission(page);
 await page.waitForFunction(()=>{
  const game=(window as any).__game,s=game.state();
  return game.worldFx().ready&&s.player.grounded&&!s.terrainHold&&s.fadeAlpha===0;
 });
 const origin=await page.evaluate(()=>{
  const game=(window as any).__game,worldFx=game.worldFx(),weather=worldFx.weather;
  game.roofWeatherFrames=[];
  worldFx.weather=function(input:any,sheltered:boolean){
   const renderer=game.render();
   if(renderer.bumperView){game.roofWeatherFrames.push({look:renderer.glance,sheltered});}
   return weather.call(this,input,sheltered);
  };
  game.missionForProfiling().runtime.game.forceWeatherNow(16);
  game.weather().rain=.75;
  return {...game.sim.player.position};
 });
 const readFrames=(look:string)=>page.evaluate(look=>(window as any).__game.roofWeatherFrames.filter((f:any)=>f.look===look).slice(-3).map((f:any)=>f.sheltered),look);
 for(const scenario of [{slots:[-1,0],roof:true},{slots:[1,-1],roof:false}]){
  const {handle,greenwood}=await page.evaluate(({origin,slots})=>{
   const mission=(window as any).__game.missionForProfiling(),runtime=mission.runtime;
   // SET_CAR_MODEL_COMPONENTS 439 with the requested two signed extras, then TERMINATE_THIS_SCRIPT.
   const code=Uint8Array.of(0x06,0x05,0x05,0xb7,0x01,0x04,slots[0]&255,0x04,slots[1]&255,0x4e,0);
   const slot=runtime.start(0,[],{space:code});slot.thread.run((window as any).__game.gameTimeMs(),100,1);
   const greenwood=runtime.world.createCar(492,origin.x+10,-origin.z+18,-100);
   return {greenwood,handle:runtime.world.createCar(439,origin.x+5,-origin.z+12,-100)};
  },{origin,slots:scenario.slots});
  await page.waitForFunction(h=>!!(window as any).__game.missionForProfiling().vehicles.entity(h),handle,{timeout:35000});
  const vehicle=await page.evaluate(({h,greenwood})=>{
   const game=(window as any).__game,mission=game.missionForProfiling(),v=mission.vehicles.entity(h);
   const roofFrame=v.car.root.getObjectByName('extra1');
   let roofMesh=false;roofFrame?.traverse((object:any)=>{if(object.isMesh&&object.visible)roofMesh=true;});
   mission.runtime.world.warpPedIntoCar(1,h);mission.runtime.world.freezeVehiclePosition(h,true);
   game.render().cameraSettings.vehicle='bumper';game.roofWeatherFrames=[];
   return {components:v.car.components,hasRoof:v.car.hasRoof,roofMesh,greenwood:mission.vehicles.entity(greenwood).car.components};
  },{h:handle,greenwood});
  expect(vehicle).toEqual({components:scenario.slots,hasRoof:scenario.roof,roofMesh:scenario.roof,greenwood:[-1,-1]});
  await expect.poll(()=>readFrames('none'),{timeout:10000}).toEqual([false,false,false]);
  await page.keyboard.down('KeyQ');
  try{await expect.poll(()=>readFrames('left'),{timeout:10000}).toEqual(Array(3).fill(scenario.roof));}
  finally{await page.keyboard.up('KeyQ');}
  await page.evaluate(({handle,greenwood,origin})=>{
   const world=(window as any).__game.missionForProfiling().runtime.world;
   world.warpPedFromCarToCoord(1,origin.x,-origin.z,origin.y+1);world.deleteVehicle(handle);world.deleteVehicle(greenwood);
  },{handle,greenwood,origin});
 }
 expect(errors).toEqual([]);
});
