import {expect,test} from '@playwright/test';
import {endStoryMission} from './freeRoam';

test('Vigilante route seeds choose the PC exits at a Los Santos junction',async({page})=>{
 test.setTimeout(120000);
 const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:90000});
 await endStoryMission(page);
 await page.evaluate(()=>{
  const g=(window as any).__game;
  const x=2437,z=1719;
  g.placePlayer(x,g.groundAt(x,z,16)??12.6,z);
 });
 // Native PC 1.0 applies the seed's CRT draws to the ordered links of node 15:182.
 // Both runs of seed 1 take the same exit, including with the script's level-transition flag set.
 for(const {seed,avoid,exit} of [{seed:1,avoid:false,exit:593},{seed:5,avoid:true,exit:284},{seed:1,avoid:true,exit:593}]){
  const handle=await page.evaluate(()=>{
   const m=(window as any).__game.missionForProfiling();
   return m.vehicles.create(400,{x:2434.25,y:-1729.55,z:-100},90) as number;
  });
  await page.waitForFunction(h=>(window as any).__game.missionForProfiling().vehicles.entity(h)?.body.isEnabled(),handle);
  const initial=await page.evaluate(({handle,seed,avoid})=>{
   const g=(window as any).__game,m=g.missionForProfiling(),w=m.runtime.world,car=m.vehicles.entity(handle);
   const driver=m.peds.createInCar(4,'MALE01',handle,'driver') as number;
   w.setVehicleCruiseSpeed(handle,25);
   w.setVehicleDrivingStyle(handle,2);
   w.setCarRandomRouteSeed(handle,seed);
   w.setCarAvoidLevelTransitions(handle,!avoid);
   w.setCarAvoidLevelTransitions(handle,avoid);
   w.vehicleWanderRandomly(handle);
   const joined=g.scriptCars().routeNodes(car);
   return {driver,joined:[joined?.starting.address.node,joined?.current.address.node],avoid:car.autopilotFields.avoidLevelTransitions};
  },{handle,seed,avoid});
  expect(initial.joined).toEqual([14,182]);
  expect(initial.avoid).toBe(Number(avoid));
  const branch=await page.waitForFunction(h=>{
   const g=(window as any).__game,m=g.missionForProfiling(),car=m.vehicles.entity(h);
   const nodes=g.scriptCars().routeNodes(car);
   return nodes?.starting.address.node===182&&nodes.current.address.node;
  },handle);
  expect(await branch.jsonValue()).toBe(exit);
  await page.evaluate(({handle,driver})=>{
   const m=(window as any).__game.missionForProfiling();
   m.peds.delete(driver);m.vehicles.delete(handle);
  },{handle,driver:initial.driver});
 }
 expect(errors).toEqual([]);
});
