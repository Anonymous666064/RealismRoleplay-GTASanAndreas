import {test,expect} from '@playwright/test';
import {endStoryMission} from './freeRoam';
/** SET_VEHICLE_AIR_RESISTANCE_MULTIPLIER (HOODS5, DESERT9) scales handling drag; IS_THIS_MODEL_A_CAR, _BOAT,
 * _HELI and _PLANE read the model's vehicles.ide type; SET_CAR_STAY_IN_SLOW_LANE (STEAL2, TORENO2) sets the
 * autopilot's flag; IS_GERMAN_GAME is false; SET_CHAR_VELOCITY (DESERT9, HEIST9) throws the player. */
test('a script scales a car\'s drag, reads model types, keeps a car in the slow lane and throws the player',async({page})=>{
 test.setTimeout(300000);const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:120000});
 await page.waitForFunction(()=>(window as any).__game?.state()?.player?.grounded===true,undefined,{timeout:90000});
 await expect.poll(()=>page.evaluate(()=>(window as any).__game.missionForProfiling()?.snapshot()?.started??false),{timeout:60000}).toBe(true);
 await endStoryMission(page);
 const w=(fn:string,...args:unknown[])=>page.evaluate(({fn,args})=>(window as any).__game.missionForProfiling().runtime.world[fn](...args),{fn,args});
 // Model types: a Glendale is a car, a Speeder a boat, a Maverick a heli, a Dodo a plane; a monster truck is no car.
 await expect.poll(()=>w('isThisModelACar',466).catch(()=>'pending'),{timeout:60000}).toBe(true);
 expect([await w('modelIsBoat',452),await w('modelIsHeli',487),await w('modelIsPlane',593)]).toEqual([true,true,true]);
 expect([await w('isThisModelACar',444),await w('modelIsBoat',466),await w('modelIsHeli',593),await w('modelIsPlane',487),await w('isThisModelACar',1337)]).toEqual([false,false,false,false,false]);
 expect(await w('gameIsGerman')).toBe(false);
 // GET_MODEL_DIMENSIONS: a police car's collision box, about 5 long and 2 wide, round its centre (the thread waits
 // while the model loads).
 const box=await expect.poll(()=>w('modelDimensions',596).catch(()=>null),{timeout:30000}).not.toBeNull().then(()=>w('modelDimensions',596));
 expect(box.max.y-box.min.y).toBeGreaterThan(4);expect(box.max.y-box.min.y).toBeLessThan(6.5);
 expect(box.max.x-box.min.x).toBeGreaterThan(1.6);expect(box.min.x).toBeLessThan(0);expect(box.max.x).toBeGreaterThan(0);
 // Two cars made on the airport's runway the moment the player is put there, before its collision is in:
 // CreateCarForScript sets them at FindGroundZForCoord's 20 waiting for collision (static), and they are set down
 // on the runway (12.55) when it arrives.
 const cars=await page.evaluate(()=>{const m=(window as any).__game.missionForProfiling();m.runtime.world.setPedCoordinates(1,1530,-2503,13.6);
  return [m.vehicles.create(596,{x:1510,y:-2493,z:-100},90),m.vehicles.create(596,{x:1510,y:-2513,z:-100},90)];});
 await page.waitForFunction(h=>h.every((c:number)=>!!(window as any).__game.missionForProfiling().vehicles.entity(c)),cars,{timeout:60000});
 await page.waitForFunction(()=>{const st=(window as any).__game.state();return !st.terrainHold&&st.player.grounded;},undefined,{timeout:120000});
 await expect.poll(async()=>[await w('vehicleIsWaitingForWorldCollision',cars[0]),await w('vehicleIsWaitingForWorldCollision',cars[1])],{timeout:20000}).toEqual([false,false]);
 await page.waitForTimeout(1500);
 for(const c of cars){const at=await w('vehiclePosition',c);expect(at.z).toBeGreaterThan(12.5);expect(at.z).toBeLessThan(14.5);}
 expect(await page.evaluate(()=>(window as any).__game.state().player.position.y)).toBeGreaterThan(12);
 await w('setVehicleAirResistanceMultiplier',cars[0],.1);await w('setVehicleAirResistanceMultiplier',cars[1],5);
 expect(await page.evaluate(h=>h.map((c:number)=>(window as any).__game.missionForProfiling().vehicles.entity(c).airResistanceMultiplier),cars)).toEqual([Math.fround(.1),5]);
 for(const c of cars)await w('setVehicleForwardSpeed',c,30);
 await page.waitForTimeout(1500);
 const [light,heavy]=[await w('vehicleSpeed',cars[0]),await w('vehicleSpeed',cars[1])];
 expect(heavy).toBeLessThan(light);
 // DESERT9 applies 0.2–2 to a PCJ-600. Compare both settings with the same speed and orientation.
 const bikes=await page.evaluate(()=>{
  const {vehicles}=(window as any).__game.missionForProfiling();
  return [-2489,-2517].map(y=>vehicles.create(461,{x:1510,y,z:12.55},90));
 });
 await page.waitForFunction(handles=>{
  const {vehicles}=(window as any).__game.missionForProfiling();
  return handles.every((handle:number)=>vehicles.entity(handle)?.body.isEnabled());
 },bikes,{timeout:30000});
 await page.evaluate(([light,heavy])=>{
  const {world}=(window as any).__game.missionForProfiling().runtime;
  world.setVehicleAirResistanceMultiplier(light,.2);
  world.setVehicleAirResistanceMultiplier(heavy,2);
  for(const bike of [light,heavy])world.setVehicleForwardSpeed(bike,30);
 },bikes);
 await expect.poll(()=>page.evaluate(([light,heavy])=>{
  const {world}=(window as any).__game.missionForProfiling().runtime;
  return world.vehicleSpeed(light)-world.vehicleSpeed(heavy);
 },bikes),{timeout:4000}).toBeGreaterThan(1);
 // The slow-lane flag goes to the autopilot.
 await w('setVehicleStayInSlowLane',cars[0],true);
 expect(await page.evaluate(c=>(window as any).__game.missionForProfiling().vehicles.entity(c).autopilotFields.stayInSlowLane,cars[0])).toBe(1);
 // Thrown up at 10 a second the player leaves the ground and rises.
 const y0=await page.evaluate(()=>(window as any).__game.state().player.position.y);
 await w('setPedVelocity',1,{x:0,y:0,z:.2});
 await expect.poll(()=>page.evaluate(()=>(window as any).__game.state().player.position.y),{timeout:5000}).toBeGreaterThan(y0+1);
 // A script ped receives the same impulse, with native Y mapped to negative world Z.
 const ped=await page.evaluate(()=>{const g=(window as any).__game,p=g.state().player.position;return g.missionForProfiling().peds.create(4,'MALE01',{x:p.x+4,y:-p.z-3,z:p.y});});
 await page.waitForFunction(h=>{
  const p=(window as any).__game.missionForProfiling().peds.entity(h);
  return p&&!p.collisionWait&&!p.air;
 },ped,{timeout:60000});
 const origin=await page.evaluate(h=>{
  const w=(window as any).__game.missionForProfiling().runtime.world,at=w.pedPosition(h);
  w.setPedVelocity(h,{x:.02,y:.04,z:.24});
  return {at,v:w.pedVelocity(h)};
 },ped);
 expect(origin.v).toEqual({x:.02,y:.04,z:.24});
 await page.waitForFunction(({ped,at})=>{
  const p=(window as any).__game.missionForProfiling().runtime.world.pedPosition(ped);
  return p.z-at.z>1&&p.x-at.x>.1&&p.y-at.y>.2;
 },{ped,at:origin.at},{timeout:5000});
 expect(errors).toEqual([]);
});
