import {test,expect,type Page} from '@playwright/test';
import {endStoryMission} from './freeRoam';
import {missionBotTick} from './missionBot';

test('the SWEET4 replay driver starts repositioning rather than idling above a Glen Park target',async({page})=>{
 test.setTimeout(120000);
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await endStoryMission(page);
 await page.evaluate(`window.__missionBotTick=${missionBotTick.toString()}`);
 const upper={x:1977,y:-1222},lower={x:1986.54,y:-1233.03};
 await page.evaluate(({x,y})=>(window as any).__game.placePlayer(x,25,-y),upper);
 await page.waitForFunction(({upper,lower})=>{
  const g=(window as any).__game,a=g.groundAt(upper.x,-upper.y,27),b=g.groundAt(lower.x,-lower.y,21);
  return a!==null&&b!==null&&a-b>3;
 },{upper,lower},{timeout:20000});
 const handles=await page.evaluate(({upper,lower})=>{
  const g=(window as any).__game,m=g.missionForProfiling();
  (window as any).__missionBotTick(.5);
  const car=m.vehicles.create(492,{...upper,z:g.groundAt(upper.x,-upper.y,27)},0);
  const target=m.peds.create(7,'MALE01',{...lower,z:g.groundAt(lower.x,-lower.y,21)});
  return {car,target};
 },{upper,lower});
 await page.waitForFunction(({car,target})=>{
  const m=(window as any).__game.missionForProfiling();
  return m.vehicles.entity(car)?.car.body.isEnabled()&&!!m.peds.entity(target);
 },handles,{timeout:20000});
 const rider=await page.evaluate(car=>(window as any).__game.missionForProfiling().peds.createInCar(7,'MALE01',car,0),handles.car);
 await page.waitForFunction(h=>!!(window as any).__game.missionForProfiling().peds.entity(h),rider,{timeout:20000});
 const start=await page.evaluate(({car,target})=>{
  const w=window as any,{runtime:{world,game}}=w.__game.missionForProfiling();
  world.warpPedIntoCar(1,car);world.freezePedPosition(target,true);
  game.radar.setEntityBlip(2,target,3);
  const bot=w.__missionBotTick(.5,true);
  return {bot,carAt:world.pedPosition(1),targetAt:world.pedPosition(target)};
 },handles);
 expect(start.bot,JSON.stringify(start)).toEqual({action:'drive to a clear angle for the crew',target:handles.target});
 expect(start.carAt.z-start.targetAt.z,JSON.stringify(start)).toBeGreaterThan(3);
 await page.waitForFunction(h=>{
  const g=(window as any).__game,m=g.missionForProfiling(),car=m.vehicles.entity(h);
  return g.scriptCars().mission(car)?.startsWith('gotoCoords')===true;
 },handles.car,{timeout:10000});
 await page.waitForFunction(({car,rider,from})=>{
  const {world}=(window as any).__game.missionForProfiling().runtime,at=world.pedPosition(1);
  return world.pedVehicle(1)===car&&world.pedVehicle(rider)===car&&Math.hypot(at.x-from.x,at.y-from.y)>3;
 },{car:handles.car,rider,from:start.carAt},{timeout:15000});
 expect(errors).toEqual([]);
});

async function stageParkCar(page:Page,start:{x:number;y:number;z:number},heading:number){
 await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await endStoryMission(page);
 await page.evaluate(({x,y,z})=>(window as any).__game.placePlayer(x,z+3,-y),start);
 await page.waitForFunction(({x,y,z})=>{
  const g=(window as any).__game,areas=g.scriptCars().pathAreas({x,z:-y}),ground=g.groundAt(x,-y,z+3);
  return areas?.has(22)&&areas.has(14)&&ground!==null&&ground<=z&&z-ground<2;
 },start,{timeout:30000});
 const car=await page.evaluate(({start,heading})=>(window as any).__game.missionForProfiling().vehicles.create(492,start,heading),{start,heading});
 await page.waitForFunction(car=>(window as any).__game.missionForProfiling().vehicles.entity(car)?.car.body.isEnabled(),car,{timeout:20000});
 const crew=await page.evaluate(car=>[0,1,2].map(seat=>(window as any).__game.missionForProfiling().peds.createInCar(7,'MALE01',car,seat)),car);
 await page.waitForFunction(({car,crew})=>{
  const {world}=(window as any).__game.missionForProfiling().runtime;
  return crew.every(h=>world.pedVehicle(h)===car);
 },{car,crew},{timeout:20000});
 const health=await page.evaluate(({car,start,heading})=>{
  const m=(window as any).__game.missionForProfiling(),{world}=m.runtime;
  world.warpPedIntoCar(1,car);
  world.setCarCoordinatesNoOffset(car,start.x,start.y,start.z);world.setVehicleHeading(car,heading);
  return m.vehicles.entity(car).health as number;
 },{car,start,heading});
 return {car,crew,health};
}

test('the SWEET4 replay finds the narrow sightline west of the Jefferson stall',async({page})=>{
 test.setTimeout(120000);
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 const start={x:2094.5,y:-1214,z:24},goal={x:2101.3,y:-1258.4,z:24};
 const {car,crew}=await stageParkCar(page,start,90);
 const target=await page.evaluate(goal=>(window as any).__game.missionForProfiling().peds.create(7,'MALE01',goal),goal);
 await page.waitForFunction(h=>!!(window as any).__game.missionForProfiling().peds.entity(h),target,{timeout:20000});
 await page.evaluate(`window.__missionBotTick=${missionBotTick.toString()}`);
 const planned=await page.evaluate(({target,goal})=>{
  const w=window as any,g=w.__game,{world,game}=g.missionForProfiling().runtime;
  world.setPedCoordinatesNoOffset(target,goal.x,goal.y,goal.z);world.freezePedPosition(target,true);
  const at=world.pedPosition(target);
  w.__missionBotTick(.5,true);
  // The due-east spot was already tried in the recorded run.
  w.__missionBot.crewPlan={target,at,rejected:[{...at,x:at.x+18}],scanIn:0,best:Infinity,stalled:0};
  game.radar.setEntityBlip(2,target,3);
  const bot=w.__missionBotTick(.5,true),vantage=w.__missionBot.crewPlan.vantage;
  return {at,bot,vantage};
 },{target,goal});
 expect(planned.bot,JSON.stringify(planned)).toEqual({action:'drive to a clear angle for the crew',target});
 expect(planned.vantage).toMatchObject({route:'road'});
 expect(planned.vantage.point.x).toBeLessThan(planned.at.x-17);
 expect(planned.vantage.point.y).toBeLessThan(planned.at.y-3);
 await page.waitForFunction(({car,crew,start})=>{
  const m=(window as any).__game.missionForProfiling(),{world}=m.runtime,at=world.pedPosition(1),e=m.vehicles.entity(car);
  return e&&!e.drowning&&!e.wrecked&&[1,...crew].every(h=>world.pedVehicle(h)===car)&&Math.hypot(at.x-start.x,at.y-start.y)>3;
 },{car,crew,start},{timeout:12000});
 expect(errors).toEqual([]);
});

const garage={x:2067.4,y:-1831.2,z:13.5};

test('a coordinate drive from the recorded SWEET4 departure picks the road south of the park',async({page})=>{
 test.setTimeout(120000);
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 const start={x:2007.51,y:-1230.83,z:20.94},{car,crew}=await stageParkCar(page,start,58.36);
 await page.evaluate(({car,goal})=>{
  const {world}=(window as any).__game.missionForProfiling().runtime;
  world.givePedScriptedTask(1,{kind:'carDriveToCoord',vehicle:car,...goal,speed:22,driveStyle:1,model:-1,drivingStyle:0},0x05d1);
 },{car,goal:garage});
 const route=()=>page.evaluate(car=>{
  const g=(window as any).__game,c=g.missionForProfiling().vehicles.entity(car),pilot=g.scriptCars().missions.get(c);
  return {kind:pilot?.kind,entry:pilot?.link?.to.position,next:pilot?.route[0]?.to.position};
 },car);
 await expect.poll(route,{timeout:5000}).toEqual({
  kind:'gotoCoordsAccurate',entry:[2001.375,-1260.875,22.625],next:[2016.75,-1260.875,22.625],
 });
 await page.waitForFunction(({car,crew,start})=>{
  const m=(window as any).__game.missionForProfiling(),{world}=m.runtime,at=world.pedPosition(1),e=m.vehicles.entity(car);
  return e&&!e.drowning&&!e.wrecked&&[1,...crew].every(h=>world.pedVehicle(h)===car)&&Math.hypot(at.x-start.x,at.y-start.y)>3;
 },{car,crew,start},{timeout:10000});
 expect(errors).toEqual([]);
});

test('the SWEET4 replay driver exits Glen Park before turning toward Pay ’n’ Spray',async({page})=>{
 test.setTimeout(120000);
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 const {car,crew,health}=await stageParkCar(page,{x:1999.65,y:-1227.96,z:20.55},327.52);
 await page.evaluate(`window.__missionBotTick=${missionBotTick.toString()}`);
 const first=await page.evaluate(goal=>{
  const w=window as any,{radar}=w.__game.missionForProfiling().runtime.game;
  w.__missionBotTick(.5,true);
  radar.setSprite(radar.setCoordBlip(4,goal,3),63);
  return w.__missionBotTick(.5,true);
 },garage);
 expect(first).toEqual({action:'take the southern park exit'});
 const handoff=await page.waitForFunction(({car,crew})=>{
  const w=window as any,g=w.__game,m=g.missionForProfiling(),{world}=m.runtime,e=m.vehicles.entity(car);
  const bot=w.__missionBotTick(.5,true);
  if(bot?.action==='take the southern park exit'&&e&&!e.drowning&&!e.wrecked)return false;
  const at=world.pedPosition(1),surface=g.surfaceAt(at.x,-at.y,at.z+.5);
  return {bot,at,surface:surface?.model,health:e?.health,wheels:e?.wheelsOnGround,drowned:!!e?.drowning,
   aboard:[1,...crew].every(h=>world.pedVehicle(h)===car)};
 },{car,crew},{timeout:25000,polling:500});
 expect(await handoff.jsonValue()).toMatchObject({
  bot:{action:'pull away on the southern road'},surface:'laeroad05',health,wheels:4,drowned:false,aboard:true,
 });
 const road=await page.waitForFunction(({car,crew})=>{
  const w=window as any,g=w.__game,m=g.missionForProfiling(),{world}=m.runtime,e=m.vehicles.entity(car);
  const {x,y,z}=world.pedPosition(1),bot=w.__missionBotTick(.5,true);
  if(x<2052&&e&&!e.drowning&&!e.wrecked)return false;
  return {x,y,surface:g.surfaceAt(x,-y,z+.5)?.model,bot,health:e?.health,wheels:e?.wheelsOnGround,
   aboard:[1,...crew].every(h=>world.pedVehicle(h)===car),drowned:!!e?.drowning};
 },{car,crew},{timeout:20000,polling:500});
 expect(await road.jsonValue()).toMatchObject({
  bot:{action:'drive to the respray street'},surface:'laeroad05',health,wheels:4,aboard:true,drowned:false,
 });
 const join=await page.waitForFunction(car=>{
  const g=(window as any).__game,e=g.missionForProfiling().vehicles.entity(car),pilot=g.scriptCars().missions.get(e);
  return pilot?.kind==='gotoCoords'&&pilot.link&&pilot.route.length?{entry:pilot.link.to.position,next:pilot.route[0].to.position}:false;
 },car,{timeout:10000});
 const joined=await join.jsonValue();
 if(!joined)throw new Error('No road links after the Glen Park pull-away');
 expect(joined.entry[0]).toBeGreaterThan(2036);
 // By the time the road task takes the wheel it can already be at the southbound turn.
 expect(joined.next[0]>=joined.entry[0]&&joined.next[1]<=joined.entry[1]).toBe(true);
 expect(errors).toEqual([]);
});

test('the SWEET4 replay exits from a recorded post-ram position north of the park corridor',async({page})=>{
 test.setTimeout(120000);
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 const start={x:2016.73,y:-1206.75,z:20.23};
 const {car,crew,health}=await stageParkCar(page,start,180);
 await page.evaluate(`window.__missionBotTick=${missionBotTick.toString()}`);
 const first=await page.evaluate(goal=>{
  const w=window as any,{radar}=w.__game.missionForProfiling().runtime.game;
  w.__missionBotTick(.5,true);
  radar.setSprite(radar.setCoordBlip(4,goal,3),63);
  return w.__missionBotTick(.5,true);
 },garage);
 expect(first).toEqual({action:'take the southern park exit'});
 const handoff=await page.waitForFunction(({car,crew})=>{
  const w=window as any,g=w.__game,m=g.missionForProfiling(),{world}=m.runtime,e=m.vehicles.entity(car);
  const bot=w.__missionBotTick(.5,true);
  if(bot?.action==='take the southern park exit'&&e&&!e.drowning&&!e.wrecked)return false;
  const at=world.pedPosition(1),surface=g.surfaceAt(at.x,-at.y,at.z+.5);
  return {bot,surface:surface?.model,health:e?.health,drowned:!!e?.drowning,
   aboard:[1,...crew].every(h=>world.pedVehicle(h)===car),at};
 },{car,crew},{timeout:35000,polling:500});
 expect(await handoff.jsonValue()).toMatchObject({
  bot:{action:'pull away on the southern road'},surface:'laeroad05',health,drowned:false,aboard:true,
 });
 expect(errors).toEqual([]);
});

test('the SWEET4 replay drives around the palm on the recorded park exit leg',async({page})=>{
 test.setTimeout(120000);
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 const start={x:2023.2644,y:-1236.5221,z:22.0751},leg={x:2028.9492,y:-1247.4315},road={x:2036.75,y:-1260.875};
 const {car,crew,health}=await stageParkCar(page,start,199.27085);
 await page.evaluate(`window.__missionBotTick=${missionBotTick.toString()}`);
 await page.evaluate(({car,goal,leg,road})=>{
  const w=window as any,m=w.__game.missionForProfiling(),{radar}=m.runtime.game;
  w.__missionBotTick(.5,true);
  w.__missionBot.parkExit={vehicle:car,at:0,legs:[leg,road]};
  radar.setSprite(radar.setCoordBlip(4,goal,3),63);
  w.__missionBotTick(.5,true);
  m.vehicles.entity(car).car.body.setLinvel({x:2.26757,y:.64387,z:5.21159},true);
 },{car,goal:garage,leg,road});
 const exit=await page.waitForFunction(({car,crew,road})=>{
  const w=window as any,g=w.__game,m=g.missionForProfiling(),{world}=m.runtime,e=m.vehicles.entity(car),at=world.pedPosition(1);
  w.__missionBotTick(.25,true);
  if(at.x<road.x-3&&!e?.drowning&&!e?.wrecked)return false;
  return {health:e?.health,drowned:!!e?.drowning,aboard:[1,...crew].every(h=>world.pedVehicle(h)===car)};
 },{car,crew,road},{timeout:24000,polling:250});
 expect(await exit.jsonValue()).toMatchObject({health,drowned:false,aboard:true});
 expect(errors).toEqual([]);
});
