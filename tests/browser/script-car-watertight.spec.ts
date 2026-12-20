import {test,expect} from '@playwright/test';
import {endStoryMission} from './freeRoam';
/** CAutomobile::ProcessPedInVehicleBuoyancy: a script ped sat in a car that has gone under drowns (WEAPON_DROWNING a
 * health point a 50th of a second), unless SET_CAR_WATERTIGHT (-159, STEAL5, DSKOOL) made the car watertight. */
test('a script ped in a sunk car drowns unless the car is watertight',async({page})=>{
 test.setTimeout(300000);const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:120000});
 await page.waitForFunction(()=>(window as any).__game?.state()?.player?.grounded===true,undefined,{timeout:90000});
 await expect.poll(()=>page.evaluate(()=>(window as any).__game.missionForProfiling()?.snapshot()?.started??false),{timeout:60000}).toBe(true);
 await endStoryMission(page);
 const w=(fn:string,...args:unknown[])=>page.evaluate(({fn,args})=>(window as any).__game.missionForProfiling().runtime.world[fn](...args),{fn,args});
 // On Santa Maria pier, over the sea.
 await w('setPedCoordinates',1,836,-1856,-100);
 await page.waitForFunction(()=>{const st=(window as any).__game.state();return !st.terrainHold&&st.player.grounded;},undefined,{timeout:120000});
 expect(await w('waterHeightAtCoords',850,-1900,false)).toBeCloseTo(0,0);
 const made=await page.evaluate(()=>{const m=(window as any).__game.missionForProfiling();
  const open=m.vehicles.create(400,{x:846,y:-1900,z:2},0),tight=m.vehicles.create(400,{x:856,y:-1900,z:2},0),forced=m.vehicles.create(400,{x:866,y:-1900,z:2},0);
  return {open,tight,forced,a:m.peds.createInCar(4,'MALE01',open,'driver'),b:m.peds.createInCar(4,'MALE01',tight,'driver'),c:m.peds.createInCar(4,'MALE01',forced,'driver')};});
 await page.waitForFunction(m=>{const g=(window as any).__game.missionForProfiling();return [m.open,m.tight,m.forced].every(h=>g.vehicles.entity(h))&&[m.a,m.b,m.c].every(h=>g.peds.entity(h));},made,{timeout:60000});
 await w('setVehicleWatertight',made.tight,true);
 await w('setCharForceDieInCar',made.c,true);
 await expect.poll(()=>page.evaluate(m=>{const g=(window as any).__game.missionForProfiling();return g.vehicles.entity(m.open).drowning&&g.vehicles.entity(m.tight).drowning;},made),{timeout:60000}).toBe(true);
 await expect.poll(()=>w('pedHealth',made.a),{timeout:30000}).toBeLessThan(60);
 expect(await w('pedHealth',made.b)).toBe(100);
 // IS_CAR_DEAD: a drowning car is dead to the script (bIsDrowning), watertight or not.
 expect([await w('vehicleIsDeadForScript',made.open),await w('vehicleIsDeadForScript',made.tight)]).toEqual([true,true]);
 const occupants=()=>page.evaluate(({a,c})=>{
  const m=(window as any).__game.missionForProfiling(),ordinary=m.peds.entity(a),forced=m.peds.entity(c);
  return {ordinary:{dead:m.peds.isDead(a),inCar:!!m.peds.rideOf(a),floating:!!ordinary?.drowned},
   forced:{dead:m.peds.isDead(c),inCar:!!m.peds.rideOf(c),stayedInSeat:!!forced?.diedInSeat}};
 },made);
 await expect.poll(occupants,{timeout:15000}).toEqual({ordinary:{dead:true,inCar:false,floating:true},forced:{dead:true,inCar:true,stayedInSeat:true}});
 expect(errors).toEqual([]);
});
