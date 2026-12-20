import {test,expect} from '@playwright/test';
import {endStoryMission} from './freeRoam';
/** CREATE_CAR faces the car along the script's heading. TURN_CAR_TO_FACE_COORD turns a car where it stands; GET_MAXIMUM_NUMBER_OF_PASSENGERS counts the model's door
 * frames less one (a Landstalker has four); GET_NUMBER_OF_PASSENGERS counts who sits in the passenger seats. */
test('a script car turns to face a point and reports its seats',async({page})=>{
 test.setTimeout(240000);
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await page.waitForFunction(()=>(window as any).__game?.state()?.player?.grounded===true,undefined,{timeout:60000});
 await expect.poll(async()=>await page.evaluate(()=>(window as any).__game.missionForProfiling()?.snapshot()?.started??false),{timeout:60000}).toBe(true);
 await endStoryMission(page);
 const car=await page.evaluate(()=>{const g=(window as any).__game,p=g.state().player.position;return g.missionForProfiling().vehicles.create(400,{x:p.x+8,y:-p.z,z:p.y},90);});
 await page.waitForFunction(car=>!!(window as any).__game.missionForProfiling().vehicles.entity(car),car,{timeout:45000});
 const w=(fn:string,...args:number[])=>page.evaluate(({fn,args})=>(window as any).__game.missionForProfiling().runtime.world[fn](...args),{fn,args});
 // CREATE_CAR's heading of 90 faces the car west: its front, the body's -z, along native -x.
 const front=await page.evaluate(car=>{const q=(window as any).__game.missionForProfiling().vehicles.entity(car).car.body.rotation();return {x:-2*(q.x*q.z+q.w*q.y),y:1-2*(q.x*q.x+q.y*q.y)};},car);
 expect(front.x).toBeLessThan(-.95);
 expect(await w('vehicleHeading',car)).toBeCloseTo(90,-1);
 const before=await w('vehiclePosition',car);
 // A point due north (script +y) is a heading of nothing; due east is 270.
 await w('turnVehicleToFaceCoord',car,before.x,before.y+20);
 const north=await w('vehicleHeading',car);expect(Math.min(north,360-north)).toBeLessThan(.5);
 await w('turnVehicleToFaceCoord',car,before.x+20,before.y);
 expect(await w('vehicleHeading',car)).toBeCloseTo(270,0);
 const after=await w('vehiclePosition',car);
 expect(Math.hypot(after.x-before.x,after.y-before.y)).toBeLessThan(.5);
 // SET_CAR_COORDINATES to a ground-level point: the car stands on it, lifted by its model's base offset, keeping its
 // heading; ClearSpaceForMissionEntity takes no ped a mission made.
 const offset=await page.evaluate(car=>-(window as any).__game.missionForProfiling().vehicles.entity(car).assets.collision.bounds.min[2],car);
 const bystander=await page.evaluate(({x,y,z})=>(window as any).__game.missionForProfiling().peds.create(4,'male01',{x:x+4,y,z}),after);
 await page.waitForFunction(ped=>!!(window as any).__game.missionForProfiling().peds.entity(ped),bystander,{timeout:45000});
 const ground=after.z-offset;
 await w('setVehicleCoordinates',car,after.x+4,after.y,ground);
 const moved=await w('vehiclePosition',car);
 expect(moved.x).toBeCloseTo(after.x+4,1);expect(Math.abs(moved.z-(ground+offset))).toBeLessThan(.25);
 // The heading it had (settled a little off 270 on the springs) goes with it.
 expect(Math.abs(await w('vehicleHeading',car)-270)).toBeLessThan(5);
 expect(await page.evaluate(ped=>(window as any).__game.missionForProfiling().peds.exists(ped),bystander)).toBe(true);
 expect(await w('vehicleMaximumPassengers',car)).toBe(3);
 expect(await w('vehiclePassengerCount',car)).toBe(0);
 const rider=await page.evaluate(car=>(window as any).__game.missionForProfiling().peds.createInCar(4,'male01',car,0),car);
 await page.waitForFunction(rider=>!!(window as any).__game.missionForProfiling().peds.entity(rider),rider,{timeout:45000});
 expect(await w('vehiclePassengerCount',car)).toBe(1);
 // BURST_CAR_TYRE 0: the front left tyre (eCarWheel 0).
 await w('burstVehicleTyre',car,0);
 expect(await page.evaluate(car=>(window as any).__game.missionForProfiling().vehicles.entity(car).damageState.wheels[0],car)).toBe(1);
 expect(errors).toEqual([]);
});

test('CASINO4’s driver query keeps a traffic driver’s handle through a parking exit',async({page})=>{
 test.setTimeout(120000);
 const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await endStoryMission(page);
 await page.waitForFunction(()=>(window as any).__game?.pedestrians()?.catalog,undefined,{timeout:30000});
 const selected=await page.waitForFunction(()=>{
  const game=(window as any).__game,fleet=game?.fleet(),traffic=game?.traffic();
  if(!fleet||!traffic)return;
  const mission=game.missionForProfiling(),world=mission.runtime.world;
  for(const car of fleet.cars){
   if(car.missionCar||car.occupied||car.driverOut||!car.autopilot||!traffic.driverOf(car))continue;
   const at=car.car.body.translation();
   const handle=world.getRandomCarOfTypeInAreaNoSave(at.x-.3,-at.z-.3,at.x+.3,-at.z+.3,car.modelId);
   if(mission.vehicles.entity(handle)===car)return handle as number;
  }
 },undefined,{timeout:45000});
 const car=await selected.jsonValue();
 if(car===undefined)throw new Error('The borrowed traffic car was unavailable');
 const seated=await page.evaluate(async car=>{
  const threadPath='/src/engine/ScmThread.ts',decoderPath='/src/assets/scm.ts';
  const {ScmThread}=await import(threadPath),{decodeScmInstruction}=await import(decoderPath);
  const bytes=new Uint8Array(await(await fetch('/play/world/files/scripts/main.scm')).arrayBuffer());
  const command=decodeScmInstruction(bytes,2166683);
  if(command.name!=='GET_DRIVER_OF_CAR')throw new Error(`Unexpected CASINO4 opcode ${command.name}`);
  const code=new Uint8Array(command.end-command.offset+2);
  code.set(bytes.subarray(command.offset,command.end));code[code.length-2]=0x4e; // TERMINATE_THIS_SCRIPT
  const game=(window as any).__game,mission=game.missionForProfiling(),runtime=mission.runtime,world=runtime.world;
  const vehicle=mission.vehicles.entity(car),traffic=game.traffic(),original=traffic.driverOf(vehicle),autopilot=vehicle.autopilot;
  const model=game.pedestrians().modelNameForRef(original.model);
  const expectedModelId=game.pedestrians().modelIdByName(model),beforeBodies=game.sim.world.bodies.len();
  const locals=new DataView(new ArrayBuffer(1024*4));locals.setInt32(79*4,car,true);
  const thread=new ScmThread(code,0,0,locals,runtime,runtime.scriptSpace);
  thread.run(10,4);
  const driver=locals.getInt32(303*4,true),again=world.vehicleDriver(car);
  if(driver<0)return {driver,again};
  const pose=world.pedPosition(driver),position=world.vehiclePosition(car);
  const occupant={model:mission.peds.modelOf(driver),modelId:world.pedModelId(driver),vehicle:world.pedVehicle(driver),health:mission.peds.healthOf(driver),atCar:pose.x===position.x&&pose.y===position.y};
  world.setPedHealth(driver,61);mission.peds.setArmour(driver,24);
  const active=traffic.driverOf(vehicle).vitals;
  const sameAutopilot=vehicle.autopilot===autopilot,newBodies=game.sim.world.bodies.len()-beforeBodies;
  world.freezeVehiclePosition(car,true);
  traffic.onParked(vehicle);
  return {driver,again,occupant,original,model,expectedModelId,sameAutopilot,newBodies,active};
 },car);
 expect(seated.driver).toBeGreaterThan(1);
 expect(seated.expectedModelId).toBeGreaterThan(0);
 expect(seated).toMatchObject({again:seated.driver,sameAutopilot:true,newBodies:0,
  occupant:{model:seated.model,modelId:seated.expectedModelId,vehicle:car,health:100,atCar:true},active:{health:61,armour:24}});
 await expect.poll(()=>page.evaluate(({car,driver})=>{
  const mission=(window as any).__game.missionForProfiling(),ped=mission.peds.entity(driver),world=mission.runtime.world;
  if(!ped?.actor)return undefined;
  return {handle:mission.peds.handleOf(ped),carDriver:world.vehicleDriver(car),ride:world.pedVehicle(driver)??null,
   health:mission.peds.healthOf(driver),armour:mission.peds.armourOf(driver),model:mission.peds.modelOf(driver),mission:!!ped.mission};
 },{car,driver:seated.driver}),{timeout:20000}).toEqual({handle:seated.driver,carDriver:-1,ride:null,health:61,armour:24,model:seated.model,mission:false});
 expect(errors).toEqual([]);
});

test('a patrol driver keeps his script handle through exiting and returning to the wheel',async({page})=>{
 test.setTimeout(120000);
 const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await endStoryMission(page);
 await page.waitForFunction(()=>{
  const g=(window as any).__game;
  return g?.police()?.paths&&g.pedestrians()?.catalog&&g.state().player.grounded;
 },undefined,{timeout:45000});
 const driver=await page.evaluate(async()=>{
  const g=(window as any).__game,police=g.police(),mission=g.missionForProfiling(),world=mission.runtime.world;
  police.canSpawn=()=>true;
  const z=1668,x=2480,y=g.groundAt(x,z,40),car=await police.spawnPatrol({x,y,z},Math.PI/2);
  if(!car)throw new Error('The patrol car could not spawn');
  const unit=police.units.find((u:any)=>u.car===car),vehicle=mission.vehicles.handleFor(car,car.modelId);
  world.freezeVehiclePosition(vehicle,true);
  const before=g.sim.world.bodies.len(),ped=world.vehicleDriver(vehicle);
  if(ped<0)return {ped,vehicle,model:unit.member.model};
  const again=world.vehicleDriver(vehicle),model=mission.peds.modelOf(ped),held=world.pedVehicle(ped);
  world.setPedHealth(ped,71);mission.peds.setArmour(ped,23);
  const health=unit.seatHealth[0],armour=unit.seatArmour[0],newBodies=g.sim.world.bodies.len()-before;
  // Start the patrol's own exit task and let the patrol recall its officer after the on-foot check.
  g.policeOfficerReturn=police.crew.list;
  police.crew.list=()=>[];
  police.beginExit(unit,0);
  return {ped,again,model,expected:unit.member.model,vehicle,held,health,armour,newBodies};
 });
 expect(driver.ped).toBeGreaterThan(1);
 expect(driver).toMatchObject({again:driver.ped,model:driver.expected,held:driver.vehicle,health:71,armour:23,newBodies:0});
 const state=()=>page.evaluate(({ped,vehicle})=>{
  const g=(window as any).__game,mission=g.missionForProfiling(),{world}=mission.runtime,entity=mission.peds.entity(ped);
  if(!entity)return undefined;
  return {driver:world.vehicleDriver(vehicle),ride:world.pedVehicle(ped)??null,officer:!!entity.officer,
   health:mission.peds.healthOf(ped),armour:mission.peds.armourOf(ped),model:mission.peds.modelOf(ped),handle:mission.peds.handleOf(entity)};
 },driver);
 await expect.poll(state,{timeout:18000}).toMatchObject({driver:-1,ride:null,officer:true,health:71,armour:23,handle:driver.ped,model:driver.model});
 await page.evaluate(()=>{const g=(window as any).__game;g.police().crew.list=g.policeOfficerReturn;});
 await expect.poll(state,{timeout:22000}).toMatchObject({driver:driver.ped,ride:driver.vehicle,officer:false,health:71,armour:23,handle:driver.ped,model:driver.model});
 await page.evaluate(ped=>(window as any).__game.missionForProfiling().runtime.world.deletePed(ped),driver.ped);
 const deleted=await page.evaluate(({ped,vehicle})=>{
  const g=(window as any).__game,mission=g.missionForProfiling(),{world}=mission.runtime;
  const car=mission.vehicles.entity(vehicle);
  return {driver:world.vehicleDriver(vehicle),seated:g.police().driverSeated(car),exists:mission.peds.exists(ped),autopilot:!!car.autopilot};
 },driver);
 expect(deleted).toEqual({driver:-1,seated:false,exists:false,autopilot:false});
 expect(errors).toEqual([]);
});
