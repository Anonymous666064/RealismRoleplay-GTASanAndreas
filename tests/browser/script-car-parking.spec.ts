import {test,expect} from '@playwright/test';
import {endStoryMission} from './freeRoam';

test('a scripted coordinate drive parks at the routed bay and releases its occupants',async({page},info)=>{
 test.setTimeout(180000);
 const errors:string[]=[];
 page.on('pageerror',error=>errors.push(error.message));
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await endStoryMission(page);
 const goal={x:2479.5,y:-1751.625,z:12.5};
 const spawn={x:2455,y:-1734,z:13.5};
 const view={x:2484,z:1743};
 await page.waitForFunction(({x,y})=>{
  const g=(window as any).__game;
  return g.scriptCars().pathAreas()?.has(15)&&g.sim.collisionLoaded?.(x,-y)&&g.traffic()?.paths?.areas.has(15);
 },spawn,{timeout:90000});
 const handles=await page.evaluate(spawn=>{
  const g=(window as any).__game,m=g.missionForProfiling(),fleet=g.fleet();
  g.traffic().noSpawn=()=>true;
  for(const c of [...fleet.cars] as any[])if(c.trafficOrigin)fleet.removeTrafficCar(c);
  g.setTime(22*60);
  const car=m.vehicles.create(492,spawn,270);
  const driver=m.peds.create(4,'MALE01',{...spawn,x:spawn.x-2});
  const passenger=m.peds.create(4,'MALE01',{...spawn,x:spawn.x-4});
  const reassigned=m.peds.create(4,'MALE01',{...spawn,x:spawn.x-6});
  return {car,driver,passenger,reassigned};
 },spawn);
 await page.waitForFunction(({car,driver,passenger,reassigned})=>{
  const m=(window as any).__game.missionForProfiling();
  return m.vehicles.entity(car)&&m.peds.entity(driver)&&m.peds.entity(passenger)&&m.peds.entity(reassigned);
 },handles,{timeout:45000});
 await page.evaluate(({car,driver,passenger,reassigned})=>{
  const {peds,runtime:{world}}=(window as any).__game.missionForProfiling();
  world.warpPedIntoCar(driver,car);
  world.warpPedIntoCarAsPassenger(passenger,car,1);
  world.warpPedIntoCarAsPassenger(reassigned,car,0);
  peds.setHealth(driver,78);peds.setArmour(passenger,26);
 },handles);
 await page.waitForFunction(({car,driver,passenger,reassigned})=>{
  const m=(window as any).__game.missionForProfiling();
  return m.peds.rideOf(driver)?.vehicle===car&&m.peds.rideOf(passenger)?.vehicle===car&&
   m.peds.entity(driver)?.rider&&m.peds.entity(passenger)?.rider&&m.peds.entity(reassigned)?.rider;
 },handles,{timeout:30000});
 await page.evaluate(({goal,view:{x,z}})=>{
  const g=(window as any).__game,r=g.render(),y=g.groundAt(x,z,17);
  g.placePlayer(x,y+.05,z);
  r.fixedCamera={position:r.camera.position.clone().set(x,y+2.55,z),target:()=>r.camera.position.clone().set(goal.x,goal.z+1,-goal.y)};
 },{goal,view});
 await page.waitForFunction(({x,z})=>{
  const g=(window as any).__game,r=g.render(),p=r.camera.position;
  return g.state().player.grounded&&Math.hypot(p.x-x,p.z-z)<.1&&r.renderer.info.render.triangles>30000;
 },view,{timeout:20000});
 const opcode=0x05d1;
 await page.evaluate(({car,driver,goal,opcode})=>{
  const g=(window as any).__game,m=g.missionForProfiling(),w=m.runtime.world,c=m.vehicles.entity(car);
  w.setVehicleStraightLineDistance(car,1);
  c.engineRunning=true;c.lightsOn=c.lightsFlag=true;
  w.givePedScriptedTask(driver,{kind:'carDriveToCoord',vehicle:car,...goal,speed:13,driveStyle:0,model:-1,drivingStyle:0},opcode);
 },{...handles,goal,opcode});
 const status=()=>page.evaluate(({car,driver,passenger,reassigned,goal,opcode})=>{
  const g=(window as any).__game,m=g.missionForProfiling(),c=m.vehicles.entity(car),drive=g.scriptCars().missions.get(c);
  const at=c.car.body.translation(),ped=m.peds.entity(driver),rider=m.peds.entity(passenger);
  return {kind:drive?.kind,phase:drive?.parking?.phase,link:drive?.link?.to.address.node,
   bay:drive?.parking?.link?.to.address.node,route:drive?.route.map((link:any)=>link.to.address.node),
   parkingActive:g.traffic().scriptParkingActive(),
   cruise:drive?.cruise,engine:c.engineRunning,lights:c.lightsOn,driverOut:c.driverOut,autopilot:!!c.autopilot,
   distance:Math.hypot(at.x-goal.x,at.z+goal.y),speed:c.speed2D(),
   driverSeated:!!m.peds.rideOf(driver),passengerSeated:!!m.peds.rideOf(passenger),
   driverHealth:ped?.health,passengerArmour:rider?.armour,
   exiting:g.carEntry().npcPoses().filter(({pose}:any)=>pose.car===c).map(({pose}:any)=>pose.seat).sort(),
   reassignedSeat:m.peds.rideOf(reassigned)?.seat,reassignedStillRiding:!!m.peds.entity(reassigned)?.rider,
   status:m.runtime.world.scriptTaskStatus(driver,opcode)};
 },{...handles,goal,opcode});
 await expect.poll(status,{timeout:18000}).toMatchObject({kind:'parkPerpendicular',bay:188,parkingActive:true,driverSeated:true,passengerSeated:true,status:1});
 await expect.poll(status,{timeout:35000}).toMatchObject({kind:'stopForever',parkingActive:false,driverSeated:true,passengerSeated:true,exiting:[0,1,2]});
 const open=await page.waitForFunction(({car,reassigned})=>{
  const g=(window as any).__game,r=g.render(),m=g.missionForProfiling(),c=m.vehicles.entity(car);
  if(c.doors[2].ratio<.1||c.doors[3].ratio<.1||c.doors[4].ratio<.1)return;
  const exits=g.carEntry().npcPoses().filter(({pose}:any)=>pose.car===c&&pose.seconds>0);
  if(exits.length!==3)return;
  r.renderer.render(r.scene,r.camera);
  const image=r.renderer.domElement.toDataURL('image/png');
  m.runtime.world.warpPedIntoCarAsPassenger(reassigned,car,2);
  return image;
 },handles,{timeout:6000});
 await info.attach('driver and rear passenger opening their doors',{body:Buffer.from((await open.jsonValue() as string).split(',')[1],'base64'),contentType:'image/png'});
 await expect.poll(status,{timeout:35000}).toMatchObject({kind:'stopForever',parkingActive:false,driverOut:true,engine:false,lights:false,
  driverSeated:false,passengerSeated:false,driverHealth:78,passengerArmour:26,reassignedSeat:2,reassignedStillRiding:true,status:7});
 expect((await status()).distance).toBeLessThan(2.5);
 await page.evaluate(()=>{(window as any).__game.setTime(8*60);});
 const image=await page.evaluate(()=>{
  const {renderer,scene,camera}=(window as any).__game.render();
  renderer.render(scene,camera);
  return renderer.domElement.toDataURL('image/png');
 });
 await info.attach('scripted parking bay',{body:Buffer.from(image.split(',')[1],'base64'),contentType:'image/png'});
 expect(await status()).toMatchObject({kind:'stopForever',engine:false,autopilot:false});
 await page.evaluate(({car,driver})=>{
  const w=(window as any).__game.missionForProfiling().runtime.world;
  w.setVehicleHeading(car,180);w.warpPedIntoCar(driver,car);
 },handles);
 await page.waitForFunction(({car,driver})=>{
  const m=(window as any).__game.missionForProfiling();
  return m.peds.entity(driver)?.rider&&m.peds.rideOf(driver)?.vehicle===car&&!m.vehicles.entity(car)?.driverOut;
 },handles,{timeout:10000});
 await page.evaluate(({car,driver,goal,opcode})=>{
  const w=(window as any).__game.missionForProfiling().runtime.world;
  w.givePedScriptedTask(driver,{kind:'carDriveToCoord',vehicle:car,...goal,y:goal.y+12,speed:8,driveStyle:2,model:-1,drivingStyle:0},opcode);
 },{...handles,goal,opcode});
 await expect.poll(status,{timeout:5000}).toMatchObject({engine:true});
 await expect.poll(async()=>(await status()).distance,{timeout:18000}).toBeGreaterThan(5);
 expect(errors).toEqual([]);
});
