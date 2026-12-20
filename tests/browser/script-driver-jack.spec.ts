import {expect,test} from '@playwright/test';
import {endStoryMission} from './freeRoam';

for(const side of ['left','right'] as const)test(`car entry from the ${side} preserves the displaced script occupants`,async({page},info)=>{
 test.setTimeout(90000);
 const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click();
 await endStoryMission(page);
 await page.waitForFunction(()=>(window as any).__game.state().pedestrians?.ready);
 const {car,driver,passenger}=await page.evaluate(side=>{
  const g=(window as any).__game,m=g.missionForProfiling(),at={x:2491,y:-1668,z:12.6};
  m.runtime.world.clearExcitingStuffFromArea(at,30,true,true);
  const car=m.vehicles.create(507,{...at,z:-100},0);
  return {car,driver:m.peds.createInCar(25,'MALE01',car,'driver'),
   passenger:side==='right'?m.peds.createInCar(25,'WMYBU',car,0):null};
 },side);
 const setup={car,driver,passenger,side};
 await page.waitForFunction(({car,driver,passenger,side})=>{
  const g=(window as any).__game,m=g.missionForProfiling(),vehicle=m.vehicles.entity(car);
  return vehicle?.wheelTouchedGround&&m.peds.entity(driver)&&(passenger===null||m.peds.entity(passenger))&&g.carEntry().doorPoint(vehicle,side);
 },setup,{timeout:30000});
 await page.evaluate(({car,driver,passenger,side})=>{
  const g=(window as any).__game,m=g.missionForProfiling(),vehicle=m.vehicles.entity(car),entry=g.carEntry();
  m.runtime.world.setPedHealth(driver,61);m.peds.setArmour(driver,27);
  if(passenger!==null){m.runtime.world.setPedHealth(passenger,74);m.peds.setArmour(passenger,19);}
  const door=vehicle.worldPoint(entry.doorPoint(vehicle,side)),centre=vehicle.car.body.translation();
  const dx=door.x-centre.x,dz=door.z-centre.z,scale=.8/Math.hypot(dx,dz);
  const x=door.x+dx*scale,z=door.z+dz*scale,y=g.groundAt(x,z,door.y+4);
  if(y===null)throw new Error('Missing ground by the scripted car');
  g.placePlayer(x,y,z);
 },setup);
 await page.waitForFunction(()=>(window as any).__game.state().player.grounded);
 if(side==='left'){
  const protect=(enabled:boolean)=>page.evaluate(({driver,enabled})=>{
   (window as any).__game.missionForProfiling().runtime.world.setPedCantBeDraggedOut(driver,enabled);
  },{driver,enabled});
  await protect(true);
  await page.keyboard.press('KeyF');
  await page.waitForFunction(()=>(window as any).__game.carEntry().phase==='open');
  await page.waitForFunction(()=>{
   const entry=(window as any).__game.carEntry();return !entry.active||entry.seated;
  });
  expect(await page.evaluate(({car,driver})=>{
   const g=(window as any).__game,m=g.missionForProfiling();
   return {seated:g.carEntry().seated,protectedDriver:m.runtime.world.pedVehicle(driver)===car};
  },setup)).toEqual({seated:false,protectedDriver:true});
  await protect(false);
 }
 await page.keyboard.press('KeyF');
 const drag=await page.waitForFunction(({car,driver,passenger})=>{
  const g=(window as any).__game,m=g.missionForProfiling(),rider=m.peds.entity(passenger??driver);
  return g.carEntry().npcPoses().find(({pose}:any)=>pose.car===m.vehicles.entity(car)&&pose.who?.model===rider?.model)?.pose.clip;
 },setup);
 expect(await drag.jsonValue()).toMatch(side==='left'?/jacked.*lhs/i:/jacked.*rhs/i);
 const state=()=>page.evaluate(({car,driver,passenger})=>{
  const g=(window as any).__game,m=g.missionForProfiling();
  const ped=(handle:number)=>({vehicle:m.runtime.world.pedVehicle(handle)??null,actorOnFoot:!!m.peds.entity(handle)?.actor,
   health:m.peds.healthOf(handle),armour:m.peds.armourOf(handle)});
  return {seated:g.carEntry().seated&&g.carEntry().car===m.vehicles.entity(car),
   driver:ped(driver),passenger:passenger===null?null:ped(passenger),
   hasDriver:m.peds.driverOf(car)!==undefined,passengers:m.peds.passengersOf(car)};
 },setup);
 await expect.poll(state,{timeout:15000}).toEqual({seated:true,hasDriver:false,passengers:0,
  driver:{vehicle:null,actorOnFoot:true,health:61,armour:27},
  passenger:passenger===null?null:{vehicle:null,actorOnFoot:true,health:74,armour:19}});
 await info.attach('Script occupants at the end of entry',{body:await page.screenshot(),contentType:'image/png'});
 expect(errors).toEqual([]);
});
