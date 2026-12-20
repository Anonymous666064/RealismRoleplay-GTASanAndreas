import {test,expect} from '@playwright/test';
import {writeFileSync} from 'node:fs';
import {endStoryMission} from './freeRoam';
import {scmOpcode} from '../../src/engine/scmOpcodes';

test('teleporting CJ on a frozen BMX then deleting it in the same script step keeps the destination',async({page})=>{
 test.setTimeout(240000);
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:120000});
 await page.waitForFunction(()=>(window as any).__game?.state()?.player?.grounded===true,undefined,{timeout:90000});
 await endStoryMission(page);
 const h=await page.evaluate(()=>{
  const g=(window as any).__game,m=g.missionForProfiling(),p=g.sim.player.position;
  m.runtime.world.setPlayerControl(0,false);
  return m.vehicles.create(481,{x:p.x+5,y:-p.z,z:p.y+1},0);
 });
 await page.waitForFunction(h=>!!(window as any).__game.missionForProfiling().vehicles.entity(h),h,{timeout:60000});
 await page.evaluate(h=>{const w=(window as any).__game.missionForProfiling().runtime.world;w.freezeVehiclePosition(h,true);w.warpPedIntoCar(1,h);},h);
 await page.waitForFunction(h=>(window as any).__game.missionForProfiling().runtime.world.pedVehicle(1)===h,h);
 // ZERO4's return teleports its still-frozen bicycle and deletes it before another physics step.
 const destination={x:-2244.669,y:132.167,z:34.320};
 const immediate=await page.evaluate(({h,destination})=>{
  const g=(window as any).__game,m=g.missionForProfiling(),w=m.runtime.world;
  const before=w.pedPosition(1);
  w.setVehicleCoordinates(h,before.x,before.y,before.z);
  const vehicleLift=w.vehiclePosition(h).z-before.z;
  w.setPedCoordinates(1,destination.x,destination.y,destination.z);
  const bike=m.vehicles.entity(h),body={...bike.body.translation()},seated=w.pedPosition(1);
  // The BMX frame ends above both solid tyres. Measure the clearance independently
  // of the offset selected by the coordinate command, before the solver can lift it.
  const clearance=Math.max(...bike.wheelSupports.map((wheel:any)=>wheel.radius-wheel.center.z));
  w.deleteVehicle(h);
  return{before,body,clearance,vehicleLift,seated,after:w.pedPosition(1),ride:w.pedVehicle(1)};
 },{h,destination});
 writeFileSync('artifacts/script-player-vehicle-teleport.json',JSON.stringify({destination,immediate,errors},null,2));
 expect(immediate.vehicleLift).toBeCloseTo(immediate.clearance,4);
 expect(immediate.body.y-destination.z).toBeCloseTo(immediate.clearance,4);
 expect(immediate.seated.x).toBeCloseTo(destination.x,3);
 expect(immediate.seated.y).toBeCloseTo(destination.y,3);
 expect(immediate.after.x).toBeCloseTo(destination.x,3);
 expect(immediate.after.y).toBeCloseTo(destination.y,3);
 await page.waitForFunction(destination=>{
  const g=(window as any).__game,s=g.sceneForProfiling(),state=g.state(),p=state.player;
  const floor=g.groundAt(destination.x,-destination.y,p.position.y+.1);
  return s.area===0&&!s.terrainPause&&!s.scriptAreaHold&&!s.savedTransferInstalling&&!s.installingScene&&!s.pendingPrebuild
   &&p.grounded&&state.following?.enabled&&floor!==null&&Math.abs(p.position.y-floor)<.15;
 },destination,{timeout:120000});
 const final=await page.evaluate(()=>{const g=(window as any).__game,m=g.missionForProfiling();return{player:g.state().player,scene:g.sceneForProfiling(),skipped:m.snapshot().skipped,gaveUp:m.snapshot().gaveUp};});
 writeFileSync('artifacts/script-player-vehicle-teleport.json',JSON.stringify({destination,immediate,final,errors},null,2));
 expect(Math.hypot(final.player.position.x-destination.x,final.player.position.z+destination.y)).toBeLessThan(1.5);
 expect(final.player.grounded).toBe(true);
 expect(final.player.position.y).toBeGreaterThan(30);expect(final.player.position.y).toBeLessThan(38);
 expect(final.skipped).toEqual([]);expect(final.gaveUp).toEqual([]);expect(errors).toEqual([]);
});

test('warping CJ out of a car to unloaded ground holds physics and leaves the car behind',async({page})=>{
 test.setTimeout(240000);
 const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:120000});
 await endStoryMission(page);
 await page.waitForFunction(()=>{
  const g=(window as any).__game,s=g.sceneForProfiling();
  const state=g.state();
  return state.player.grounded&&state.following?.pending===null&&s.area===0&&!s.terrainPause&&!s.installingScene&&!s.pendingPrebuild;
 },undefined,{timeout:90000});
 const h=await page.evaluate(()=>{
  const g=(window as any).__game,m=g.missionForProfiling(),p=g.sim.player.position;
  m.runtime.world.setPlayerControl(0,false);
  return m.vehicles.create(400,{x:p.x+5,y:-p.z,z:p.y+1},0);
 });
 await page.waitForFunction(h=>!!(window as any).__game.missionForProfiling().vehicles.entity(h),h,{timeout:60000});
 const destination={x:2165.185,y:1692.317,z:-100};
 const warp=scmOpcode('WARP_CHAR_FROM_CAR_TO_COORD'),wait=scmOpcode('WAIT');
 const immediate=await page.evaluate(async({h,destination,warp,wait})=>{
  const path='/src/engine/ScmThread.ts';
  const {ScmThread}=await import(path);
  const g=(window as any).__game,m=g.missionForProfiling(),w=m.runtime.world;
  // Leave a window in flight for an intermediate destination before the script makes its final move.
  w.setPedCoordinates(1,2074,-1787,12.66);
  const obsoleteRequest=g.state().following.pending;
  w.freezeVehiclePosition(h,true);w.warpPedIntoCar(1,h);
  const body=m.vehicles.entity(h).car.body,start={...body.translation()};
  const overrides=g.state().following.supportOverrides;
  const bytes=new Uint8Array(26),view=new DataView(bytes.buffer);
  view.setUint16(0,warp,true);bytes[2]=1;view.setInt32(3,1,true);
  [destination.x,destination.y,destination.z].forEach((value,i)=>{bytes[7+i*5]=6;view.setFloat32(8+i*5,value,true);});
  view.setUint16(22,wait,true);bytes[24]=4;
  const thread=new ScmThread(bytes,0,0,undefined,m.runtime);
  thread.run(Math.trunc(performance.now()),2);
  const hold=g.sceneForProfiling().terrainPause;
  if(hold){
   const captureRelease=()=>{
    if(g.sceneForProfiling().terrainPause)requestAnimationFrame(captureRelease);
    else (window as any).__warpReleasedHeight=g.sim.player.position.y;
   };
   requestAnimationFrame(captureRelease);
  }
  return {overrides,obsoleteRequest,request:g.state().following.pending,start,car:{...body.translation()},ride:w.pedVehicle(1),feet:{...g.sim.player.position},hold};
 },{h,destination,warp,wait});
 expect(immediate.ride).not.toBe(h);
 expect(immediate.car).toEqual(immediate.start);
 expect(immediate.feet.x).toBeCloseTo(destination.x,3);
 expect(immediate.feet.z).toBeCloseTo(-destination.y,3);
 expect(immediate.feet.y).toBe(20);
 expect(immediate.hold).toBe(true);
 expect(immediate.obsoleteRequest).toBeGreaterThan(0);
 expect(immediate.request).toBeGreaterThan(immediate.obsoleteRequest);
 await page.waitForFunction(()=>{
  const g=(window as any).__game,s=g.sceneForProfiling(),p=g.state().player;
  return !s.terrainPause&&!s.installingScene&&p.grounded&&(window as any).__warpReleasedHeight!==undefined;
 },undefined,{timeout:30000});
 const final=await page.evaluate(destination=>{
  const g=(window as any).__game,s=g.state(),mission=g.missionForProfiling(),m=mission.snapshot();
  const ground=mission.runtime.world.groundZFor3DCoord(destination.x,destination.y,1000);
  return {ground,releasedHeight:(window as any).__warpReleasedHeight,player:s.player,overrides:s.following.supportOverrides,skipped:m.skipped,gaveUp:m.gaveUp};
 },destination);
 expect(Math.hypot(final.player.position.x-destination.x,final.player.position.z+destination.y)).toBeLessThan(1.5);
 expect(Math.abs(final.ground-immediate.feet.y)).toBeGreaterThan(.4);
 expect(Math.abs(final.releasedHeight-final.ground)).toBeLessThan(.15);
 expect(Math.abs(final.player.position.y-final.ground)).toBeLessThan(.15);
 expect(final.overrides).toBe(immediate.overrides);
 expect(final.skipped).toEqual([]);expect(final.gaveUp).toEqual([]);expect(errors).toEqual([]);
});

test('an occupied car placed above unloaded terrain keeps its height until physics resumes',async({page})=>{
 test.setTimeout(120000);
 const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await endStoryMission(page);
 await page.waitForFunction(()=>{
  const g=(window as any).__game,s=g.state();
  return s.player.grounded&&s.following?.pending===null&&!s.terrainHold;
 },undefined,{timeout:45000});
 const car=await page.evaluate(()=>{
  const g=(window as any).__game,mission=g.missionForProfiling(),at=g.sim.player.position;
  mission.runtime.world.setPlayerControl(0,false);
  return mission.vehicles.create(400,{x:at.x+5,y:-at.z,z:at.y+1},0);
 });
 await page.waitForFunction(car=>!!(window as any).__game.missionForProfiling().vehicles.entity(car),car,{timeout:45000});
 const spot={x:2091.2,y:-1788,z:17};
 const transition=await page.evaluate(({car,spot})=>new Promise<{seated:number;initialHold:boolean;held:boolean;released:number;authored:number;overrides:number;retried:boolean}>(resolve=>{
  const g=(window as any).__game,mission=g.missionForProfiling(),world=mission.runtime.world;
  const vehicle=mission.vehicles.entity(car),body=vehicle.car.body,overrides=g.state().following.supportOverrides;
  world.warpPedIntoCar(1,car);
  world.setPedCoordinates(1,spot.x,spot.y,spot.z);
  const initialHold=g.sceneForProfiling().terrainPause,authored=body.translation().y,seated=world.pedVehicle(1);
  let retried=false;
  const started=performance.now();
  const sample=()=>{
   const scene=g.sceneForProfiling();
   retried||=scene.pendingFollowing;
   if(scene.terrainPause&&performance.now()-started<30000){requestAnimationFrame(sample);return;}
   resolve({seated,initialHold,held:scene.terrainPause,authored,released:body.translation().y,
    overrides:g.state().following.supportOverrides-overrides,retried});
  };
  requestAnimationFrame(sample);
 }),{car,spot});
 expect(transition).toMatchObject({seated:car,initialHold:true,held:false,overrides:0,retried:false});
 expect(transition.authored).toBeGreaterThan(spot.z);
 expect(transition.released).toBeCloseTo(transition.authored,2);
 await page.waitForFunction(({car,spot})=>{
  const g=(window as any).__game,mission=g.missionForProfiling(),body=mission.vehicles.entity(car).car.body;
  const p=body.translation(),floor=g.groundAt(p.x,p.z,p.y);
  return mission.runtime.world.pedVehicle(1)===car&&Math.hypot(p.x-spot.x,p.z+spot.y)<2&&floor!==null&&p.y>floor&&p.y-floor<2&&Math.abs(body.linvel().y)<.2;
 },{car,spot},{timeout:20000});
 expect(errors).toEqual([]);
});
test('seated characters move loaded and pending vehicles to the floor in a newly streamed scene',async({page})=>{
 test.setTimeout(180000);
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:120000});
 await endStoryMission(page);
 const loaded=await page.evaluate(()=>{
  const g=(window as any).__game,m=g.missionForProfiling(),w=m.runtime.world,p=g.sim.player.position;
  const vehicle=w.createCar(400,p.x+8,-p.z,p.y);
  return {vehicle,ped:w.createCharInsideCar(vehicle,8,'FAM1','driver')};
 });
 await page.waitForFunction(({vehicle,ped})=>{
  const m=(window as any).__game.missionForProfiling();
  return !!m.vehicles.entity(vehicle)&&!!m.peds.entity(ped);
 },loaded,{timeout:45000});

 const destination={x:-2244.669,y:132.167};
 const cases=await page.evaluate(({loaded,x,y})=>{
  const g=(window as any).__game,m=g.missionForProfiling(),w=m.runtime.world,p=g.sim.player.position;
  const bike=w.createCar(461,p.x+13,-p.z,p.y),rider=w.createCharInsideCar(bike,8,'FAM1','driver');
  const pending=m.vehicles.entity(bike)===undefined;
  w.setPedCoordinatesNoOffset(loaded.ped,x,y,-100);
  w.setPedCoordinates(rider,x-7,y,-100);
  w.setVehicleHeading(bike,90);
  return [{...loaded,x,y,pending:false},{vehicle:bike,ped:rider,x:x-7,y,pending}];
 },{loaded,...destination});
 expect(cases[1].pending).toBe(true);

 await page.waitForFunction(cases=>{
  const m=(window as any).__game.missionForProfiling();
  return cases.every(({vehicle,ped})=>!!m.vehicles.entity(vehicle)&&!!m.peds.entity(ped));
 },cases,{timeout:45000});
 const initial=await page.evaluate(cases=>{
  const g=(window as any).__game,m=g.missionForProfiling(),w=m.runtime.world;
  return cases.map(({vehicle,ped,x,y})=>{
   const v=m.vehicles.entity(vehicle);
   w.freezeVehiclePosition(vehicle,true);
   return {pose:m.vehicles.positionOf(vehicle),floor:g.groundAt(x,-y,1000),offset:v.baseOffset??-(v.nativeBody?.boundsMin.z??v.assets.collision.bounds.min[2]),
    waiting:w.vehicleIsWaitingForWorldCollision(vehicle),ride:w.pedVehicle(ped)};
  });
 },cases);
 for(const [i,{pose,floor,offset,waiting,ride}] of initial.entries()){
  expect(floor).toBeNull();expect(waiting).toBe(true);expect(ride).toBe(cases[i].vehicle);
  expect(pose.x).toBeCloseTo(cases[i].x,2);expect(pose.z).toBeCloseTo(20+offset,3);
 }
 await page.evaluate(({x,y})=>(window as any).__game.missionForProfiling().runtime.world.setPedCoordinates(1,x+5,y,34.61828),destination);
 await expect.poll(()=>page.evaluate(cases=>{
  const g=(window as any).__game,m=g.missionForProfiling(),w=m.runtime.world;
  return cases.map(({vehicle,x,y})=>({position:m.vehicles.positionOf(vehicle),floor:g.groundAt(x,-y,1000),waiting:w.vehicleIsWaitingForWorldCollision(vehicle)}));
 },cases).then(states=>states.every(({position,floor,waiting},i)=>floor>25&&!waiting&&Math.abs(position.z-floor-initial[i].offset)<.04)),
 {timeout:15000}).toBe(true);
 const after=await page.evaluate(cases=>{
  const m=(window as any).__game.missionForProfiling(),w=m.runtime.world;
  return cases.map(({vehicle,ped})=>({ride:w.pedVehicle(ped),heading:w.vehicleHeading(vehicle)}));
 },cases);
 expect(after.map(({ride})=>ride)).toEqual(cases.map(({vehicle})=>vehicle));
 expect(after[1].heading).toBeCloseTo(90,2);
});

test('vehicle coordinate opcodes settle at the loaded floor and apply the model offset only when requested',async({page})=>{
 test.setTimeout(180000);
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:120000});
 await endStoryMission(page);
 const vehicles=await page.evaluate(async()=>{
  const g=(window as any).__game,m=g.missionForProfiling(),w=m.runtime.world,p=g.sim.player.position;
  const handles=[7,14,21].map(dx=>w.createCar(400,p.x+dx,-p.z,p.y));
  await Promise.all(handles.map(handle=>m.vehicles.whenSettled(handle)));
  return handles;
 });
 const target={x:-2244.669,y:132.167};
 const placements=[
  {...target,x:target.x-7,handle:vehicles[0],opcode:scmOpcode('SET_CAR_COORDINATES_NO_OFFSET')},
  {...target,handle:vehicles[1],opcode:scmOpcode('SET_CAR_COORDINATES')},
 ];
 const superseded={x:target.x-14,y:target.y,handle:vehicles[2]};
 const trace=await page.evaluate(async({placements,superseded})=>{
  const path='/src/engine/ScmThread.ts',{ScmThread}=await import(path);
  const g=(window as any).__game,m=g.missionForProfiling(),w=m.runtime.world;
  for(const {handle} of placements)w.freezeVehiclePosition(handle,true);
  // A second position at the same temporary height explicitly replaces the pending ground request.
  w.freezeVehiclePosition(superseded.handle,true);
  w.setCarCoordinatesNoOffset(superseded.handle,superseded.x,superseded.y,-100);
  w.setCarCoordinatesNoOffset(superseded.handle,superseded.x,superseded.y,20);
  const ride=placements[1].handle;
  w.warpPedIntoCar(1,ride);
  const before=g.state().following.supportOverrides;
  const initial=placements.map(({handle,opcode,x,y})=>{
   const bytes=new Uint8Array(24),view=new DataView(bytes.buffer);
   view.setUint16(0,opcode,true);bytes[2]=1;view.setInt32(3,handle,true);
   [x,y,-100].forEach((value,i)=>{bytes[7+i*5]=6;view.setFloat32(8+i*5,value,true);});
   view.setUint16(22,0x4e,true);
   new ScmThread(bytes,0,0,undefined,m.runtime).run(Math.trunc(performance.now()),2);
   return m.vehicles.positionOf(handle).z;
  });
  const held=g.sceneForProfiling().terrainPause;
  w.setVehicleHeading(ride,90);
  const deadline=performance.now()+30000;
  while(g.sceneForProfiling().terrainPause&&performance.now()<deadline)await new Promise(requestAnimationFrame);
  return {held,stillHeld:g.sceneForProfiling().terrainPause,initial,release:g.sim.player.position.y,ride:w.pedVehicle(1),
   base:-m.vehicles.entity(ride).nativeBody.boundsMin.z,heading:w.vehicleHeading(ride),
   overrides:g.state().following.supportOverrides-before};
 },{placements,superseded});
 expect(trace).toMatchObject({held:true,stillHeld:false,ride:vehicles[1],overrides:0});
 expect(trace.initial[0]).toBeCloseTo(20,4);
 expect(trace.initial[1]).toBeCloseTo(20+trace.base,4);
 expect(trace.heading).toBeCloseTo(90,3);
 const floor=await page.evaluate(({x,y})=>(window as any).__game.groundAt(x,-y,1000),target);
 expect(floor).toBeGreaterThan(30);
 expect(trace.release).toBeCloseTo(floor+trace.base,3);
 await expect.poll(()=>page.evaluate(({handle,x,y})=>{
  const g=(window as any).__game,m=g.missionForProfiling(),floor=g.groundAt(x,-y,1000);
  return floor>30&&!m.runtime.world.vehicleIsWaitingForWorldCollision(handle)&&Math.abs(m.vehicles.positionOf(handle).z-floor)<.025;
 },placements[0]),{timeout:10000}).toBe(true);
 const retained=await page.evaluate(({handle,x,y})=>{
  const g=(window as any).__game,m=g.missionForProfiling();
  return {floor:g.groundAt(x,-y,1000),height:m.vehicles.positionOf(handle).z};
 },superseded);
 expect(retained.floor).toBeGreaterThan(25);
 expect(retained.height).toBeCloseTo(20,4);
});
