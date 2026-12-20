import {test,expect} from '@playwright/test';
import {endStoryMission} from './freeRoam';
import {scmOpcode} from '../../src/engine/scmOpcodes';
/** CStuckCarCheck: a driven car that stays put through its check time is stuck (IS_CAR_STUCK), and one added
 * WITH_WARP is put back on a car node near where it was, once neither it nor the node is on screen. */
test('a stuck script car out of sight is warped onto a road node',async({page})=>{
 test.setTimeout(240000);
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await page.waitForFunction(()=>(window as any).__game?.state()?.player?.grounded===true,undefined,{timeout:60000});
 await expect.poll(async()=>await page.evaluate(()=>(window as any).__game.missionForProfiling()?.snapshot()?.started??false),{timeout:60000}).toBe(true);
 await endStoryMission(page);
 const car=await page.evaluate(()=>{
  const game=(window as any).__game,m=game.missionForProfiling(),p=game.state().player.position;
  return m.vehicles.create(400,{x:p.x,y:-p.z-30,z:p.y},0);
 });
 await page.waitForFunction(car=>!!(window as any).__game.missionForProfiling().vehicles.entity(car),car,{timeout:45000});
 const driver=await page.evaluate(car=>(window as any).__game.missionForProfiling().peds.createInCar(4,'male01',car,'driver'),car);
 await page.waitForFunction(driver=>!!(window as any).__game.missionForProfiling().peds.entity(driver),driver,{timeout:45000});
 const made={car,driver};
 // The car paths stream in once a mission runs.
 await expect.poll(()=>page.evaluate(()=>{const g=(window as any).__game,p=g.state().player.position;return g.missionForProfiling().runtime.world.nthClosestVehicleNode(p.x,-p.z,p.y,1).x!==0;}),{timeout:30000}).toBe(true);
 // Somewhere round the player that the camera does not see.
 const hidden=await page.evaluate(({car})=>{
  const g=(window as any).__game,m=g.missionForProfiling(),w=m.runtime.world,p=g.state().player.position;
  // Neither the car nor the road node nearest it in view (AttemptToWarpVehicle refuses a node the camera sees).
  for(const r of [35,60,90,120])for(let a=0;a<16;a++){
   const at={x:p.x+Math.sin(a/16*2*Math.PI)*r,y:-p.z+Math.cos(a/16*2*Math.PI)*r,z:p.y+1};
   const node=w.carPlacementNode(at,0);if(!node||w.isSphereVisible(node,4))continue;
   m.vehicles.setPosition(car,{...node,z:node.z+1});if(!w.vehicleIsOnScreen(car))return node;
  }
  return undefined;
 },made);
 expect(hidden).toBeDefined();
 expect(await page.evaluate(({car})=>(window as any).__game.missionForProfiling().runtime.world.vehicleHasDriver(car),made)).toBe(true);
 await page.waitForTimeout(1500);
 const before=await page.evaluate(({car})=>(window as any).__game.missionForProfiling().vehicles.positionOf(car),made);
 // ADD_STUCK_CAR_CHECK_WITH_WARP car 1.0 1000 stuck, not flipped, not in water, five nodes.
 await page.evaluate(({car,before})=>{const m=(window as any).__game.missionForProfiling();
  m.runtime.game.stuckCars.add(car,before,0,1,1000,{stuck:true,flipped:false,inWater:false,nodesToCheck:5});},{...made,before});
 await expect.poll(()=>page.evaluate(({car,before})=>{const p=(window as any).__game.missionForProfiling().vehicles.positionOf(car);return Math.hypot(p.x-before.x,p.y-before.y);},{...made,before}),{timeout:20000}).toBeGreaterThan(2);
 const after=await page.evaluate(({car})=>(window as any).__game.missionForProfiling().vehicles.positionOf(car),made);
 // On a road node within reach of where it stood, the right way up.
 const near=await page.evaluate(({after})=>{const w=(window as any).__game.missionForProfiling().runtime.world;
  const nodes=[1,2,3,4,5,6].map(n=>w.nthClosestVehicleNode(after.x,after.y,after.z,n));return Math.min(...nodes.map((q:any)=>Math.hypot(q.x-after.x,q.y-after.y)));},{after});
 expect(near).toBeLessThan(8);
 expect(Math.hypot(after.x-before.x,after.y-before.y)).toBeLessThan(150);

 const recovered=await page.evaluate(({car})=>{
  const g=(window as any).__game,m=g.missionForProfiling(),w=m.runtime.world,p=w.pedPosition(1);
  const vehicle=m.vehicles.entity(car),missions=g.scriptCars(),checks=m.runtime.game.stuckCars;
  checks.remove(car);
  checks.add(car,w.vehiclePosition(car),0,1,1000);
  checks.process(1001,w);
  const stuckBefore=checks.isStuck(car);
  missions.carMission(vehicle,{mission:4,cruise:25,style:2});
  for(let i=0;i<16;i++){
   const angle=i*Math.PI/8;
   const node=w.carPlacementNode({x:p.x+185*Math.cos(angle),y:p.y+185*Math.sin(angle),z:p.z},0);
   if(!node||Math.hypot(node.x-p.x,node.y-p.y)<140||w.isSphereVisible(node,4))continue;
   if(!checks.attemptToWarpVehicle(car,node,node.heading,w))continue;
   const position=w.vehiclePosition(car),route=missions.routeNodes(vehicle);
   return {position,node,stuckBefore,stuckAfter:checks.isStuck(car),registered:checks.has(car),baseOffset:vehicle.baseOffset??-vehicle.nativeBody.boundsMin.z,
    linkDistance:route?Math.hypot(route.starting.position[0]-node.x,route.starting.position[1]-node.y):null};
  }
 },made);
 expect(recovered).toBeDefined();
 expect(recovered).toMatchObject({stuckBefore:true,stuckAfter:false,registered:true});
 expect(recovered!.position.z-recovered!.node.z).toBeCloseTo(recovered!.baseOffset,4);
 expect(recovered!.linkDistance).not.toBeNull();
 expect(recovered!.linkDistance).toBeLessThan(100);
 await expect.poll(()=>page.evaluate(({car,position})=>{
  const m=(window as any).__game.missionForProfiling(),vehicle=m.vehicles.entity(car),at=m.runtime.world.vehiclePosition(car);
  return {moving:Math.hypot(at.x-position.x,at.y-position.y)>5,ghost:vehicle.scriptGhostRoad!==undefined};
 },{car,position:recovered!.position}),{timeout:15000}).toEqual({moving:true,ghost:true});
 expect(errors).toEqual([]);
});

test('script car teleports clear each stuck flag before the next opcode',async({page})=>{
 test.setTimeout(120000);
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await endStoryMission(page);
 const handles=await page.evaluate(()=>{
  const game=(window as any).__game,m=game.missionForProfiling(),w=m.runtime.world,p=game.state().player.position;
  const car=w.createCar(400,p.x+7,-p.z,p.y);
  return {car,driver:w.createCharInsideCar(car,8,'FAM1','driver')};
 });
 await page.waitForFunction(({car,driver})=>{
  const m=(window as any).__game.missionForProfiling();
  return !!m.vehicles.entity(car)&&!!m.peds.entity(driver);
 },handles,{timeout:45000});
 const results=await page.evaluate(async({car,driver,stuck,move,moveRaw,registered,terminate})=>{
  const path='/src/engine/ScmThread.ts',{ScmThread}=await import(path);
  const m=(window as any).__game.missionForProfiling(),r=m.runtime,w=r.world,checks=r.game.stuckCars;
  function run(query:number,teleport?:number){
   const bytes=new Uint8Array(teleport===undefined?9:31),view=new DataView(bytes.buffer);
   const queryAt=teleport===undefined?0:22;
   if(teleport!==undefined){
    view.setUint16(0,teleport,true);bytes[2]=1;view.setInt32(3,car,true);
    const at=w.vehiclePosition(car);
    [at.x+3,at.y,at.z].forEach((value,i)=>{bytes[7+i*5]=6;view.setFloat32(8+i*5,value,true);});
   }
   view.setUint16(queryAt,query,true);bytes[queryAt+2]=1;view.setInt32(queryAt+3,car,true);
   view.setUint16(queryAt+7,terminate,true);
   const thread=new ScmThread(bytes,0,0,undefined,r);
   thread.run(2000,4);
   return thread.condition;
  }
  function markStuck(){
   checks.remove(car);
   for(const radius of [1,2])checks.add(car,w.vehiclePosition(car),0,radius,1000);
   checks.process(2000,w);
   return run(stuck);
  }
  function watchEntries(){
   return checks.cars.filter((entry:any)=>entry.handle===car).map(({carStuck,...entry}:any)=>entry);
  }
  const results=[move,moveRaw].map(opcode=>{
   const before=markStuck(),entries=watchEntries(),after=run(stuck,opcode);
   return {before,after,registered:run(registered),entriesPreserved:JSON.stringify(entries)===JSON.stringify(watchEntries()),
    flags:checks.cars.filter((entry:any)=>entry.handle===car).map((entry:any)=>entry.carStuck)};
  });
  const beforeHeading=markStuck();
  w.setVehicleHeading(car,90);
  const afterHeading=run(stuck),at=w.vehiclePosition(car);
  w.setPedCoordinatesNoOffset(driver,at.x+3,at.y,at.z);
  return {results,beforeHeading,afterHeading,afterCharacterMove:run(stuck),ride:w.pedVehicle(driver)};
 },{...handles,stuck:scmOpcode('IS_CAR_STUCK'),move:scmOpcode('SET_CAR_COORDINATES'),moveRaw:scmOpcode('SET_CAR_COORDINATES_NO_OFFSET'),
  registered:scmOpcode('DOES_CAR_HAVE_STUCK_CAR_CHECK'),terminate:scmOpcode('TERMINATE_THIS_SCRIPT')});
 const cleared={before:true,after:false,registered:true,entriesPreserved:true,flags:[false,false]};
 expect(results).toEqual({results:[cleared,cleared],beforeHeading:true,afterHeading:true,afterCharacterMove:true,ride:handles.car});
});

test('the packaged HEIST5 stuck check uses the driver seat',async({page})=>{
 test.setTimeout(120000);
 const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await endStoryMission(page);
 const stages=await page.evaluate(async()=>{
  const threadPath='/src/engine/ScmThread.ts',decoderPath='/src/assets/scm.ts';
  const {ScmThread}=await import(threadPath);
  const {decodeScmInstruction}=await import(decoderPath);
  const g=(window as any).__game,m=g.missionForProfiling(),r=m.runtime,w=r.world;
  const bytes=new Uint8Array(await(await fetch('/play/world/files/scripts/main.scm')).arrayBuffer());
  const p=g.state().player.position,car=w.createCar(400,p.x+7,-p.z,p.y);
  await m.vehicles.whenSettled(car);
  const locals=new DataView(new ArrayBuffer(1024*4));
  locals.setInt32(114*4,car,true);
  function run(offset:number,name:string){
   const instruction=decodeScmInstruction(bytes,offset);
   if(instruction.name!==name)throw new Error(`Expected ${name}, found ${instruction.name}`);
   const command=bytes.subarray(offset,instruction.end),code=new Uint8Array(command.length+2);
   code.set(command);code[command.length]=0x4e; // TERMINATE_THIS_SCRIPT
   const thread=new ScmThread(code,0,0,locals,r,r.scriptSpace);
   thread.run(10,4);
   return thread.condition!==!!(instruction.opcode&0x8000);
  }
  const checks=r.game.stuckCars;
  function markStuck(){
   checks.remove(car);
   run(2366381,'ADD_STUCK_CAR_CHECK');
   checks.process(5011,w);
   return {driver:w.vehicleDriver(car),hasDriver:w.vehicleHasDriver(car),aliasHasDriver:w.vehicleHasDriver(1),stuck:run(2367210,'IS_CAR_STUCK')};
  }
  w.warpPedIntoCarAsPassenger(1,car,0);
  const passenger=markStuck(),at=w.vehiclePosition(car);
  w.warpPedFromCarToCoord(1,at.x-4,at.y,at.z);
  w.warpPedIntoCar(1,car);
  const driving=markStuck(),before=w.vehiclePosition(car);
  w.setCarCoordinatesNoOffset(1,before.x+3,before.y,before.z+1);
  const moved={x:w.vehiclePosition(car).x-before.x,stuck:run(2367210,'IS_CAR_STUCK'),registered:checks.has(car)};
  w.warpPedFromCarToCoord(1,at.x-4,at.y,at.z);
  w.warpPedIntoCarAsPassenger(1,car,0);
  return {car,passenger,driving,moved,npc:w.createCharInsideCar(car,8,'FAM1','driver')};
 });
 expect(stages.passenger).toEqual({driver:-1,hasDriver:false,aliasHasDriver:false,stuck:false});
 expect(stages.driving).toEqual({driver:1,hasDriver:true,aliasHasDriver:true,stuck:true});
 expect(stages.moved).toEqual({x:3,stuck:false,registered:true});
 await page.waitForFunction(npc=>!!(window as any).__game.missionForProfiling().peds.entity(npc),stages.npc,{timeout:45000});
 const withNpc=await page.evaluate(({car})=>{
  const m=(window as any).__game.missionForProfiling(),w=m.runtime.world,at=w.vehiclePosition(car);
  const before={driver:w.vehicleDriver(car),hasDriver:w.vehicleHasDriver(car),aliasHasDriver:w.vehicleHasDriver(1)};
  w.setCarCoordinatesNoOffset(1,at.x+3,at.y,at.z);
  return {...before,ride:w.pedVehicle(1),x:w.vehiclePosition(car).x-at.x};
 },stages);
 expect(withNpc).toEqual({driver:stages.npc,hasDriver:true,aliasHasDriver:true,ride:stages.car,x:3});
 expect(errors).toEqual([]);
});

test('a stuck check sees the driver of a borrowed traffic car until he exits',async({page})=>{
 test.setTimeout(120000);
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await endStoryMission(page);
 const probe=await page.waitForFunction(()=>{
  const g=(window as any).__game,m=g.missionForProfiling(),traffic=g.traffic(),fleet=g.fleet();
  if(!traffic||!fleet)return;
  const car=[...fleet.cars].find((car:any)=>!car.occupied&&!car.driverOut&&car.autopilot&&traffic.driverOf(car)) as any;
  if(!car)return;
  const {world:w,game}=m.runtime,at=car.car.body.translation();
  const handle=w.getRandomCarOfTypeInAreaNoSave(at.x-.3,-at.z-.3,at.x+.3,-at.z+.3,car.modelId);
  if(m.vehicles.entity(handle)!==car)return;
  function check(){
   game.stuckCars.remove(handle);
   game.stuckCars.add(handle,w.vehiclePosition(handle),0,2,1000);
   game.stuckCars.process(1001,w);
   return {driver:w.vehicleHasDriver(handle),stuck:game.stuckCars.isStuck(handle)};
  }
  const before=check(),left=g.carEntry().evictDriver(car,()=>{}),after=check();
  return {before,left,after,driverOut:car.driverOut};
 },undefined,{timeout:45000});
 expect(await probe.jsonValue()).toEqual({before:{driver:true,stuck:true},left:true,after:{driver:false,stuck:false},driverOut:true});
});
