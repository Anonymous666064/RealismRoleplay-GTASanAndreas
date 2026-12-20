import {expect,test} from '@playwright/test';

test('a desert pursuit takes a direct shortcut and can rejoin the road as a blocker',async({page},info)=>{
 test.setTimeout(85000);
 const errors:string[]=[];
 page.on('pageerror',error=>errors.push(error.message));
 await page.addInitScript(()=>localStorage.setItem('web-gta.progress.v1',JSON.stringify({
  version:1,cityUnlocked:3,ownedProperties:[['3411,20245',80000]],
  savedLocation:{x:640.75,y:2451.375,z:30.05,heading:0,timeMinutes:720},flyingSkill:600,
  flightSchool:{bestScores:Array(10).fill(85),unlocked:12,selected:12,introduced:true,licenceNoticeShown:true},
  flightSchoolStory:{stage:6,hasStoryMarker:true},
 })));
 await page.goto('/?area=verdant-meadows');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:45000});
 await page.waitForFunction(()=>{
  const g=(window as any).__game,s=g?.state();
  return s?.player.grounded&&!s.terrainHold&&s.fadeAlpha===0&&Math.abs(s.player.position.x-640.75)<2&&g.weather().region===4&&
   g.missionForProfiling()&&!g.missionForProfiling().playerOnAMission();
 },undefined,{timeout:30000});
 // The two dirt roads here are close together and connect by a long loop around the slope.
 const start={x:625.125,y:2485.5,heading:169.59228868750995};
 const car=await page.evaluate(({x,y,heading})=>{
  const g=(window as any).__game,m=g.missionForProfiling(),z=g.groundAt(x,-y,60);
  if(z===null)throw new Error('Road has not streamed at the scripted car position.');
  return m.vehicles.create(400,{x,y,z},heading);
 },start);
 await page.waitForFunction(car=>{
  const g=(window as any).__game,m=g.missionForProfiling(),v=m.vehicles.entity(car);
  return v?.car.body.isEnabled()&&!v.waitingForCollision&&g.scriptCars().pathAreas();
 },car,{timeout:25000});
 const driver=await page.evaluate(car=>(window as any).__game.missionForProfiling().peds.createInCar(4,'MALE01',car,'driver'),car);
 await page.waitForFunction(({car,driver})=>{
  const w=(window as any).__game.missionForProfiling().runtime.world;
  return w.pedVehicle(driver)===car&&w.vehicleHasDriver(car);
 },{car,driver},{timeout:15000});
 const launch=await page.evaluate(({car,start})=>{
  const g=(window as any).__game,m=g.missionForProfiling(),{world}=m.runtime;
  const v=m.vehicles.entity(car),missions=g.scriptCars(),z=g.groundAt(start.x,-start.y,60);
  world.setVehicleCoordinates(car,start.x,start.y,z);
  world.setVehicleHeading(car,start.heading);
  const target=world.pedPosition(1),carPosition=world.vehiclePosition(car);
  // Face across the approach so this part exercises the detour rule rather than the head-on rule.
  g.turnPlayer(Math.atan2(carPosition.x-target.x,target.y-carPosition.y)+Math.PI/2);
  world.setVehicleMission(car,4);
  const data=missions.missions.get(v);
  const link=missions.routeNodes(v);
  const areas=missions.pathAreas();
  const cost=data.route.reduce((total:number,link:any)=>{
   const a=areas.get(link.from.address.area);
   for(let slot=link.from.baseLink;slot<link.from.baseLink+link.from.linkCount;slot++){
    const dest=a.links[slot];
    if(dest.area===link.to.address.area&&dest.node===link.to.address.node)return total+a.lengths[slot];
   }
   throw new Error('Missing authored link cost.');
  },0);
  const distance=Math.hypot(target.x-carPosition.x,target.y-carPosition.y);
  return {mission:missions.mission(v),cost,distance,initialNode:link?.current?.address,region:g.weather().region};
 },{car,start});
 expect(launch.region).toBe(4);
 expect(launch.mission).toBe('blockPlayerFar');
 expect(launch.initialNode).toEqual({area:60,node:113});
 expect(launch.distance).toBeGreaterThan(25);
 expect(launch.cost).toBeGreaterThan(3*launch.distance);
 const close=await page.waitForFunction(car=>{
  const g=(window as any).__game,m=g.missionForProfiling(),v=m.vehicles.entity(car),missions=g.scriptCars();
  if(missions.mission(v)!=='blockPlayerClose'||missions.missions.get(v)?.roadControl||!v.car.body.isEnabled())return false;
  const w=m.runtime.world,p=w.pedPosition(1),position=w.vehiclePosition(car);
  return {distance:Math.hypot(p.x-position.x,p.y-position.y)};
 },car,{timeout:8000}).then(handle=>handle.jsonValue());
 expect(close&&close.distance).toBeGreaterThan(25);
 await expect.poll(()=>page.evaluate(car=>{
  const g=(window as any).__game,w=g.missionForProfiling().runtime.world,p=w.pedPosition(1),v=w.vehiclePosition(car);
  return Math.hypot(p.x-v.x,p.y-v.y);
 },car),{timeout:6500}).toBeLessThan(launch.distance-5);
 await page.evaluate(async car=>{
  const g=(window as any).__game,w=g.missionForProfiling().runtime.world,p=w.pedPosition(1),v=w.vehiclePosition(car);
  g.turnPlayer(Math.atan2(v.x-p.x,p.y-v.y));
  await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
 },car);
 await info.attach('The desert car takes the direct pursuit',{body:await page.screenshot(),contentType:'image/png'});

 await test.step('Rejoin from a connected approach while facing away from the player',async()=>{
  await page.evaluate(car=>{
   const g=(window as any).__game,{world}=g.missionForProfiling().runtime;
   const x=644.625,y=2481,z=g.groundAt(x,-y,60);
   if(z===null)throw new Error('Road has not streamed at the second approach.');
   world.setVehicleCoordinates(car,x,y,z);
   world.setVehicleHeading(car,-10.972240237811643);
   world.setVehicleMission(car,5);
   // Hold the car through the first steering frame so the installed route can be inspected before it advances.
   world.setVehicleTempAction(car,1,2000);
  },car);
  await expect.poll(()=>page.evaluate(car=>{
   const g=(window as any).__game,m=g.missionForProfiling(),v=m.vehicles.entity(car),missions=g.scriptCars();
   const link=missions.routeNodes(v);
   return {mission:missions.mission(v),starting:link?.starting.address,current:link?.current.address};
  },car),{timeout:1800,intervals:[30,60,100]}).toEqual({mission:'blockPlayerFar',starting:{area:60,node:97},current:{area:60,node:89}});
 });

 await test.step('Switch to close blocking when the player on foot faces the approaching car',async()=>{
  const at=await page.evaluate(car=>{
   const g=(window as any).__game,{world}=g.missionForProfiling().runtime,p=world.pedPosition(1),v=world.vehiclePosition(car);
   const facing=Math.atan2(v.x-p.x,p.y-v.y),distance=Math.hypot(v.x-p.x,v.y-p.y);
   g.turnPlayer(facing+Math.PI/2);
   world.setVehicleHeading(car,facing*180/Math.PI);
   // Within the five-unit hysteresis band, facing can trigger the switch without an immediate return to the road.
   const closeDistance=Math.floor(distance)-1;
   world.setVehicleStraightLineDistance(car,closeDistance);
   world.setVehicleMission(car,4);
   // Keep both positions fixed while the autopilot decides whether they face each other.
   world.setVehicleTempAction(car,1,3000);
   return {since:g.gameTimeMs(),facing,distance,closeDistance};
  },car);
  expect(at.distance).toBeGreaterThan(at.closeDistance);
  expect(at.distance).toBeLessThan(40);
  await page.waitForFunction(since=>(window as any).__game.gameTimeMs()-since>200,at.since);
  const kind=()=>page.evaluate(car=>{
   const g=(window as any).__game;return g.scriptCars().mission(g.missionForProfiling().vehicles.entity(car));
  },car);
  expect(await kind()).toBe('blockPlayerFar');
  await page.evaluate(facing=>(window as any).__game.turnPlayer(facing),at.facing);
  await expect.poll(kind,{timeout:1400,intervals:[30,60,100]}).toBe('blockPlayerClose');
 });

 await test.step('Use the bicycle chassis facing while the player is mounted',async()=>{
  const bike=await page.evaluate(()=>{
   const m=(window as any).__game.missionForProfiling();return m.vehicles.create(481,m.runtime.world.pedPosition(1));
  });
  await page.waitForFunction(bike=>!!(window as any).__game.missionForProfiling().vehicles.entity(bike),bike,{timeout:15000});
  const at=await page.evaluate(({car,bike})=>{
   const g=(window as any).__game,{world}=g.missionForProfiling().runtime,p=world.vehiclePosition(bike),v=world.vehiclePosition(car);
   const facing=Math.atan2(v.x-p.x,p.y-v.y),distance=Math.hypot(v.x-p.x,v.y-p.y),heading=facing*180/Math.PI;
   world.freezeVehiclePosition(bike,true);
   world.setVehicleHeading(bike,heading);
   world.warpPedIntoCar(1,bike);
   world.setVehicleHeading(car,heading);
   world.setVehicleStraightLineDistance(car,Math.floor(distance)-1);
   world.setVehicleMission(car,4);
   world.setVehicleTempAction(car,1,3000);
   g.turnPlayer(facing);
   return {since:g.gameTimeMs(),heading,facing,distance};
  },{car,bike});
  expect(at.distance).toBeLessThan(40);
  await page.waitForFunction(({bike,since})=>{
   const g=(window as any).__game;
   return g.missionForProfiling().runtime.world.pedVehicle(1)===bike&&g.gameTimeMs()-since>200;
  },{bike,since:at.since});
  const kind=()=>page.evaluate(car=>{
   const g=(window as any).__game;return g.scriptCars().mission(g.missionForProfiling().vehicles.entity(car));
  },car);
  expect(await kind()).toBe('blockPlayerFar');
  await page.evaluate(({bike,heading,facing})=>{
   const g=(window as any).__game;g.missionForProfiling().runtime.world.setVehicleHeading(bike,heading+180);g.turnPlayer(facing+Math.PI/2);
  },{bike,heading:at.heading,facing:at.facing});
  await expect.poll(kind,{timeout:1400,intervals:[30,60,100]}).toBe('blockPlayerClose');
 });

 await test.step('A scripted blocker changes back to road pursuit when its named target gets away',async()=>{
  const target=await page.evaluate(()=>{
   const g=(window as any).__game,x=644.625,y=2466,z=g.groundAt(x,-y,60);
   if(z===null)throw new Error('The target road has not streamed.');
   return g.missionForProfiling().vehicles.create(400,{x,y,z},0);
  });
  await page.waitForFunction(target=>!!(window as any).__game.missionForProfiling().vehicles.entity(target),target,{timeout:15000});
  const opcode=0x06e1;
  const state=()=>page.evaluate(({car,driver,opcode})=>{
   const g=(window as any).__game,m=g.missionForProfiling(),v=m.vehicles.entity(car),missions=g.scriptCars();
   return {kind:missions.mission(v),hasLink:!!missions.routeNodes(v),task:m.runtime.world.scriptTaskStatus(driver,opcode)};
  },{car,driver,opcode});
  await page.evaluate(({car,driver,target,opcode})=>{
   const g=(window as any).__game,{world}=g.missionForProfiling().runtime;
   world.freezeVehiclePosition(target,true);
   world.givePedScriptedTask(driver,{kind:'carMission',vehicle:car,targetVehicle:target,missionId:17,cruiseSpeed:30,drivingStyle:2},opcode);
   world.setVehicleStraightLineDistance(car,20);
   world.setVehicleTempAction(car,1,3000);
  },{car,driver,target,opcode});
  await expect.poll(state,{timeout:1500}).toMatchObject({kind:'blockCarClose',task:1});
  await page.evaluate(target=>{
   const g=(window as any).__game,x=644.625,y=2523,z=g.groundAt(x,-y,60);
   if(z===null)throw new Error('The road ahead has not streamed.');
   g.missionForProfiling().runtime.world.setVehicleCoordinates(target,x,y,z);
  },target);
  await expect.poll(state,{timeout:1500}).toEqual({kind:'blockCarFar',hasLink:true,task:1});
 });
 expect(errors).toEqual([]);
});
