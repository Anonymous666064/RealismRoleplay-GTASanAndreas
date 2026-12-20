import {test,expect} from '@playwright/test';
import {endStoryMission} from './freeRoam';

const bays=[
 {kind:'perpendicular',area:15,previous:14,approach:184,junction:185,spot:188,at:{x:2479.5,z:1751.625},
  spawn:{x:2470,y:12.5,heading:-Math.PI/2},view:{x:2484,z:1743}},
 {kind:'parallel',area:28,previous:514,approach:510,junction:530,spot:529,at:{x:636.75,z:577.5},
  spawn:{y:15.125,z:567,heading:Math.PI},view:{x:643,z:571},player:{x:680,y:17,z:532}},
] as const;

for(const bay of bays)test(`traffic leaves the rails for a packed ${bay.kind} bay and its driver walks away`,async({page},info)=>{
 test.setTimeout(180000);
 const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await endStoryMission(page);
 if('player' in bay)await page.evaluate(({x,y,z})=>(window as any).__game.placePlayer(x,y,z),bay.player);
 await page.waitForFunction(({area,at})=>{
  const g=(window as any).__game;
  return g.traffic()?.paths?.areas.has(area)&&g.pedestrians()?.catalog&&g.sim.collisionLoaded?.(at.x,at.z);
 },bay,{timeout:90000});
 const entry=await page.evaluate(async bay=>{
  const [{trafficLinks,trafficJunctionLinks,travelLink},{newCarAIJamState,physicsLanePoint},{railCollisionLength}]=await Promise.all([
   '/src/simulation/trafficRoute.ts','/src/vehicle/nativeCarCtrl.ts','/src/vehicle/nativeRailPlacement.ts'].map(path=>import(/* @vite-ignore */ path)));
  const g=(window as any).__game,traffic=g.traffic(),fleet=g.fleet(),areas=traffic.paths.areas,area=areas.get(bay.area);
  traffic.noSpawn=()=>true;
  for(const c of [...fleet.cars] as any[])if(c.trafficOrigin)fleet.removeTrafficCar(c);
  const previous=trafficLinks(areas,area.nodes[bay.previous],true).find((l:any)=>l.to.address.node===bay.approach);
  const incoming=trafficLinks(areas,area.nodes[bay.approach],true).find((l:any)=>l.to.address.node===bay.junction);
  const choices=trafficJunctionLinks(areas,area.nodes[bay.junction]),parkingIndex=choices.findIndex((l:any)=>l?.to.address.node===bay.spot);
  if(!previous||!incoming||parkingIndex<0)throw new Error('The packed parking connection is missing.');
  const lane=physicsLanePoint(travelLink(incoming),0),{heading,y}=bay.spawn;
  const x='x' in bay.spawn?bay.spawn.x:lane.x,z='z' in bay.spawn?bay.spawn.z:-lane.y;
  const car=await fleet.spawnTrafficCar(492,{x,y,z},heading);
  if(!car)throw new Error('The parking test car could not spawn on the street.');
  await g.carEntry().clips.load(car.animGroup);
  const now=traffic.simulationMs>>>0,bounds=car.assets.collision.bounds,groundHeight=y-car.car.roadPose.frontHeight;
  const driver={...newCarAIJamState(now),car,current:previous,next:incoming,currentLane:0,nextLane:0,avoidCars:false,
   laneCountdown:8,cruiseSpeed:13,speedCode:1,speedMult:1,stopped:null,distance:0,last:{x,z},health:76,
   rails:{enteredMs:(now-1000)>>>0,spendMs:1000,speed:5,length:railCollisionLength(bounds.min[1],bounds.max[1]),
    ground:{front:{height:groundHeight},rear:{height:groundHeight},framesSinceWorldHit:0}}};
  g.setTime(22*60);car.engineRunning=true;car.lightsOn=car.lightsFlag=true;
  car.activeRadius=20;car.autopilot={steering:0,throttle:0,brake:0,handbrake:false};
  car.car.body.setLinvel({x:-Math.sin(heading)*4,y:0,z:-Math.cos(heading)*4},true);
  traffic.drivers.push(driver);
  const original=Math.random;
  try{
   Math.random=()=>parkingIndex/0x8000;
   traffic.stepRails(driver,now,1/60,5,false);
  }finally{Math.random=original;}
  const mission=g.missionForProfiling();
  if(bay.kind==='perpendicular'){
   const vehicle=mission.vehicles.handleFor(car,car.modelId);
   (window as any).__parkingDriverHandle=mission.runtime.world.vehicleDriver(vehicle);
  }
  const peds=g.pedestrians(),spawn=peds.spawnParkedDriver;
  peds.spawnParkedDriver=function(model:unknown,position:unknown,heading:unknown,gang:unknown,vitals:unknown,onSettled?:unknown){
   peds.spawnParkedDriver=spawn;
   (window as any).__parkingExit={model,position,vitals};
   return spawn.call(this,model,position,heading,gang,vitals,onSettled);
  };
  (window as any).__parkingDriver=driver;
  const v=car.car.body.linvel();
  return {destination:driver.next?.to.address.node,phase:(driver as any).parking?.phase,rails:!!driver.rails,
   physics:car.inActiveRange(),speed:Math.hypot(v.x,v.z)};
 },bay);
 expect(entry).toEqual({destination:bay.spot,phase:'approach',rails:false,physics:true,speed:4});
 const status=()=>page.evaluate(at=>{
  const w=window as any,g=w.__game,d=w.__parkingDriver,car=d.car,p=car.car.body.translation();
  const exit=w.__parkingExit,walker=exit&&g.pedestrians().people.find((ped:any)=>ped.modelRef===exit.model&&ped.health===76);
  const onFoot=walker?.actor.player.position;
  return {phase:d.parking?.phase,driverOut:car.driverOut,engine:car.engineRunning,lights:car.lightsOn,autopilot:!!car.autopilot,
   parkedDistance:Math.hypot(p.x-at.x,p.z-at.z),position:[p.x,p.y,p.z],
   exit:exit??null,leaving:car.driverLeaving,walked:!!onFoot&&Math.hypot(onFoot.x-exit.position.x,onFoot.z-exit.position.z)>.5};
 },bay.at);
 await expect.poll(status,{timeout:25000}).toMatchObject({phase:'parked',driverOut:true,engine:false,lights:false,autopilot:false});
 expect((await status()).parkedDistance).toBeLessThan(2.5);
 await page.evaluate(({x,z})=>{
  const g=(window as any).__game;g.setTime(8*60);
  g.placePlayer(x,g.groundAt(x,z,17)+.05,z);
 },bay.view);
 await page.waitForFunction(()=>(window as any).__game.state().player.grounded);
 await expect.poll(status,{timeout:12000}).toMatchObject({exit:{vitals:{health:76}},leaving:false,walked:true});
 if(bay.kind==='perpendicular'){
  const ped=await page.evaluate(()=>{
   const w=window as any,m=w.__game.missionForProfiling(),handle=w.__parkingDriverHandle;
   const entity=m.peds.entity(handle);
   return {handle,exists:!!entity?.actor,health:entity?.health,ride:m.runtime.world.pedVehicle(handle)??null};
  });
  expect(ped.handle).toBeGreaterThan(1);
  expect(ped).toMatchObject({exists:true,health:76,ride:null});
 }
 const image=await page.evaluate(({x,z})=>{
  const w=window as any,g=w.__game,r=g.render(),camera=r.camera;
  const oldPosition=camera.position.clone(),oldRotation=camera.quaternion.clone(),at=w.__parkingDriver.car.car.body.translation();
  try{
   camera.position.set(x,g.sim.player.position.y+2.5,z);
   camera.lookAt(at.x,at.y+.35,at.z);camera.updateMatrixWorld(true);
   r.renderer.render(r.scene,camera);
   return r.renderer.domElement.toDataURL('image/png');
  }finally{
   camera.position.copy(oldPosition);camera.quaternion.copy(oldRotation);camera.updateMatrixWorld(true);
  }
 },bay.view);
 await info.attach('Car parked in its bay',{body:Buffer.from(image.split(',')[1],'base64'),contentType:'image/png'});
 expect(errors).toEqual([]);
});
