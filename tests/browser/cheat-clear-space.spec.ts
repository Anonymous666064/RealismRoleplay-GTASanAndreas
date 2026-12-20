import {test,expect} from '@playwright/test';
import {endStoryMission} from './freeRoam';

test('a vehicle cheat clears the car and the ped standing where it lands (ClearSpaceForMissionEntity)',async({page})=>{
 test.setTimeout(240000);const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:90000});
 const state=()=>page.evaluate(()=>(window as any).__game.state());
 await expect.poll(async()=>(await state()).player.grounded).toBe(true);
 await expect.poll(async()=>(await state()).pedestrians?.ready,{timeout:30000}).toBe(true);
 await expect.poll(async()=>(await state()).nativeCar!=null,{timeout:30000}).toBe(true);
 await endStoryMission(page);
 // The Rhino cheat lands the tank (bound radius + 2) ahead of CJ: park the Greenwood 6 m ahead and stand a civilian
 // 7.5 m ahead in the open cul-de-sac, both inside the tank's box.
 await expect.poll(async()=>(await state()).pedestrians.people.filter((p:any)=>!p.officer&&p.health>0).length,{timeout:30000}).toBeGreaterThan(0);
 const setup=await page.evaluate(()=>{const g=(window as any).__game;g.placePlayer(2489,g.groundAt(2489,1672,30),1672);g.turnPlayer(Math.PI/2);
  const {position:p,heading:h}=g.state().player;
  const fx=Math.sin(h),fz=Math.cos(h);const cx=p.x+fx*6,cz=p.z+fz*6;const y=g.groundAt(cx,cz,p.y+5)??p.y;
  g.placeFleetCar('starter',cx,y+.6,cz,h);const ped=g.placePed(p.x+fx*7.5,g.groundAt(p.x+fx*7.5,p.z+fz*7.5,p.y+5)??p.y,p.z+fz*7.5);return {ped,px:p.x+fx*7.5,pz:p.z+fz*7.5};});
 await page.waitForTimeout(300);
 const before=await state();
 const greenwood=before.fleet.cars.find((c:any)=>c.modelId===492&&Math.hypot(c.position.x-before.player.position.x,c.position.z-before.player.position.z)<9);
 expect(greenwood).toBeTruthy();
 expect(before.pedestrians.people.some((p:any)=>p.id===setup.ped)).toBe(true);
 await page.keyboard.type('AIWPRTON');
 await expect.poll(async()=>((await state()).fleet?.cars??[]).some((c:any)=>c.modelId===432),{timeout:30000}).toBe(true);
 const after=await state();
 // The clear takes whatever the tank's hull overlaps. The car and the ped this test put there are checked by
 // name below; how many street peds happen to be standing in the box as well is not this test's business, and
 // tying it to an exact count made it depend on which way CJ happened to be facing at the spawn.
 expect(after.fleet.lastClear.cars).toBeGreaterThanOrEqual(1);
 expect(after.fleet.lastClear.peds).toBeGreaterThanOrEqual(1);
 expect(after.fleet.cars.some((c:any)=>c.handle===greenwood.handle)).toBe(false);
 expect(after.pedestrians.people.some((p:any)=>p.id===setup.ped)).toBe(false);
 expect(errors).toEqual([]);
});

test('a script spawn clears a parked motorcycle and keeps the ones with protected riders',async({page})=>{
 test.setTimeout(90000);
 const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click();
 await endStoryMission(page);
 const setup=await page.evaluate(async()=>{
  const g=(window as any).__game,m=g.missionForProfiling(),w=m.runtime.world,p=w.pedPosition(1);
  // Keep the setup off the road so passing traffic and ground contact cannot move the test vehicles.
  const target={x:p.x+20,y:p.y+16,z:p.z+12};
  const handles=[0,1,2].map(i=>w.createCar(461,target.x+8+i*5,target.y,target.z));
  await Promise.all(handles.map(handle=>m.vehicles.whenSettled(handle)));
  const bikes=handles.map(handle=>m.vehicles.entity(handle));
  bikes.forEach((bike:any,i:number)=>{
   w.freezeVehiclePosition(handles[i],true);
   bike.missionCar=false;
   const position={x:target.x+(i-1)*.6,y:bike.body.translation().y,z:-target.y};
   bike.body.setTranslation(position,true);bike.body.setNextKinematicTranslation(position);
  });
  const rider=m.peds.createInCar(4,'MALE01',handles[1],'driver');
  w.warpPedIntoCarAsPassenger(1,handles[2],0);
  g.missionClearance=()=>({removed:bikes.map((bike:any)=>bike.disposed),missionRider:w.pedVehicle(rider),playerRide:w.pedVehicle(1)});
  return {target,handles,rider,bodies:bikes.map((bike:any)=>bike.body.handle)};
 });
 await page.waitForFunction(({bodies,target})=>{
  const g=(window as any).__game,seen=new Set<number>();
  g.sim.world.collidersWithAabbIntersectingAabb({x:target.x,y:target.z+1,z:-target.y},{x:3,y:2,z:3},(c:any)=>{seen.add(c.parent()?.handle);return true;});
  return bodies.every(handle=>seen.has(handle));
 },setup);
 const result=await page.evaluate(async target=>{
  const g=(window as any).__game,m=g.missionForProfiling(),w=m.runtime.world;
  const car=w.createCar(492,target.x,target.y,target.z);
  await m.vehicles.whenSettled(car);
  return {spawned:m.vehicles.entity(car)?.modelId,...g.missionClearance()};
 },setup.target);
 expect(result).toEqual({spawned:492,removed:[true,false,false],missionRider:setup.handles[1],playerRide:setup.handles[2]});
 await page.waitForFunction(rider=>!!(window as any).__game.missionForProfiling().peds.entity(rider),setup.rider);
 expect(errors).toEqual([]);
});

test('mission clearance tests the current collision shape after finding nearby candidates',async({page})=>{
 test.setTimeout(90000);
 await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click();
 await endStoryMission(page);
 const result=await page.evaluate(async()=>{
  const g=(window as any).__game,{world,playerCollider}=g.sim,R=g.RAPIER,fleet=g.fleet();
  const origin={x:0,y:300,z:0},destination={...origin,x:40};
  const source=world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(origin.x,origin.y,origin.z));
  world.createCollider(R.ColliderDesc.capsule(.6,.3),source);
  const ped=(x:number,z:number)=>{
   const body=world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(x,origin.y,z));
   return world.createCollider(R.ColliderDesc.ball(.04).setSolverGroups(playerCollider.solverGroups()),body);
  };
  const overlaps=ped(.31,0),corner=ped(.29,.29),distant=ped(destination.x+.31,0);
  // The normal game step makes the three candidates visible to the broad phase.
  await new Promise<void>(resolve=>{
   const afterStep=g.sim.afterWorldStep;
   g.sim.afterWorldStep=()=>{g.sim.afterWorldStep=afterStep;afterStep();resolve();};
  });
  const removed:number[]=[],clearPed=fleet.clearPed;
  fleet.clearPed=(handle:number)=>{removed.push(handle);return true;};
  fleet.clearSpaceFor(source,destination);
  fleet.clearSpaceFor(source);
  fleet.clearPed=clearPed;
  return {removed,overlaps:overlaps.handle,corner:corner.handle,distant:distant.handle};
 });
 expect(result.removed).toEqual([result.overlaps]);
});
