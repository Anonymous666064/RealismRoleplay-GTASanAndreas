import {test,expect} from '@playwright/test';
import {endStoryMission,stageGroveStreet} from './freeRoam';
for(const knockdown of [false,true])test("Smoke boards his parked BMX on INTRO1's opening slope"+(knockdown?' after a knockdown':''),async({page})=>{
 test.setTimeout(150000);
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await endStoryMission(page);
 await page.evaluate(()=>{
  const g=(window as any).__game,w=g.missionForProfiling().runtime.world;
  w.setPedCoordinates(1,975,-1105,23.5);
 });
 await page.waitForFunction(()=>{
  const g=(window as any).__game,p=g.sim.player.position;
  return Math.abs(p.x-975)<1&&Math.abs(p.z-1105)<1&&g.sim.player.grounded;
 },undefined,{timeout:30000});
 const made=await page.evaluate(()=>{
  const m=(window as any).__game.missionForProfiling();
  return {bike:m.vehicles.create(481,{x:971.4,y:-1110.5,z:23.3},110),
   ped:m.peds.create(24,'SMOKE',{x:957.073,y:-1106.504,z:22.715})};
 });
 await page.waitForFunction(({bike,ped})=>{
  const m=(window as any).__game.missionForProfiling(),b=m.vehicles.entity(bike);
  return b?.body.isEnabled()&&!!m.peds.entity(ped);
 },made,{timeout:30000});
 await page.evaluate(({ped,bike})=>{
  const w=(window as any).__game.missionForProfiling().runtime.world;
  w.givePedScriptedTask(ped,{kind:'enterCarAsDriver',vehicle:bike,time:-1},0x05cb);
 },made);
 if(knockdown){
  await page.waitForFunction(({ped})=>{
   const m=(window as any).__game.missionForProfiling(),p=m.peds.entity(ped);
   return p?.order?.kind==='enterCar'&&p.order.seek<29.7&&p.down===0;
  },made,{timeout:10000});
  await page.evaluate(({ped})=>{
   const g=(window as any).__game,p=g.missionForProfiling().peds.entity(ped);
   g.pedestrians().hit(p,-1,1,2,'ko_skid_front',1000);
   if(!(p.down>0))throw Error('Knockdown did not start');
  },made);
  await page.waitForFunction(({ped})=>{
   const p=(window as any).__game.missionForProfiling().peds.entity(ped);
   return p?.down===0;
  },made,{timeout:15000});
  const recovered=await page.evaluate(({ped})=>{
   const p=(window as any).__game.missionForProfiling().peds.entity(ped);
   return {task:p.order?.kind,flee:p.flee};
  },made);
  expect(recovered).toEqual({task:'enterCar',flee:0});
 }
 await expect.poll(()=>page.evaluate(({ped,bike})=>{
  const m=(window as any).__game.missionForProfiling(),p=m.runtime.world.vehiclePosition(bike);
  return {seated:m.runtime.world.pedVehicle(ped)===bike,near:Math.hypot(p.x-971.4,p.y+1110.5)<2};
 },made),{timeout:15000}).toEqual({seated:true,near:true});
});

/** INTRO1's homies get on their BMXs by TASK_ENTER_CAR_AS_DRIVER and ride them by TASK_CAR_DRIVE_TO_COORD. Resolving
 * a bike for a ped's enter task used to read a car's frames off it and threw every frame, which stopped every street
 * and script ped; and the driving tasks did nothing on a bike. */
test('a script ped gets on a script BMX and rides it to a point, and the peds keep stepping',async({page})=>{
 test.setTimeout(300000);const errors:string[]=[],faults:string[]=[];
 page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error'&&m.text().includes('Subsystem fault'))faults.push(m.text());});
 await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:120000});
 await page.waitForFunction(()=>(window as any).__game?.state()?.player?.grounded===true,undefined,{timeout:90000});
 await expect.poll(()=>page.evaluate(()=>(window as any).__game.missionForProfiling()?.snapshot()?.started??false),{timeout:60000}).toBe(true);
 await endStoryMission(page);
 const made=await page.evaluate(()=>{
  const g=(window as any).__game,m=g.missionForProfiling(),p=g.state().player.position;
  return {bike:m.vehicles.create(481,{x:p.x+8,y:-p.z,z:-100},90),ped:m.peds.create(4,'MALE01',{x:p.x+6,y:-p.z+3,z:p.y})};
 });
 await page.waitForFunction(({bike,ped})=>{const m=(window as any).__game.missionForProfiling();return !!m.vehicles.entity(bike)&&!!m.peds.entity(ped);},made,{timeout:60000});
 await page.evaluate(({ped,bike})=>(window as any).__game.missionForProfiling().runtime.world.givePedScriptedTask(ped,{kind:'enterCarAsDriver',vehicle:bike,time:-1},0x05cb),made);
 await expect.poll(()=>page.evaluate(({ped,bike})=>(window as any).__game.missionForProfiling().runtime.world.pedVehicle(ped)===bike,made),{timeout:60000}).toBe(true);
 // CAutoPilot takes the rider's pedals: TASK_CAR_DRIVE_TO_COORD to a point 60 units off, at cruise speed 10, rides
 // the bike away along the roads.
 const start=await page.evaluate(bike=>(window as any).__game.missionForProfiling().runtime.world.vehiclePosition(bike),made.bike);
 await page.evaluate(({ped,bike,start})=>(window as any).__game.missionForProfiling().runtime.world.givePedScriptedTask(ped,{kind:'carDriveToCoord',vehicle:bike,x:start.x+60,y:start.y,z:start.z,speed:10,driveStyle:0,model:-1,drivingStyle:2},0x05d1),{...made,start});
 const moved=()=>page.evaluate(({bike,start})=>{const p=(window as any).__game.missionForProfiling().runtime.world.vehiclePosition(bike);return Math.hypot(p.x-start.x,p.y-start.y);},{...made,start});
 await expect.poll(moved,{timeout:60000}).toBeGreaterThan(10);
 // A drive task naming no car (-1) drives the one the ped is on (CTaskComplexCarDrive::CreateFirstSubTask).
 await page.evaluate(({ped,start})=>(window as any).__game.missionForProfiling().runtime.world.givePedScriptedTask(ped,{kind:'carDriveToCoord',vehicle:-1,x:start.x-60,y:start.y,z:start.z,speed:10,driveStyle:0,model:-1,drivingStyle:2},0x05d1),{...made,start});
 await expect.poll(()=>page.evaluate(({bike,start})=>{const g=(window as any).__game,b=g.missionForProfiling().vehicles.entity(bike),m=g.scriptCars().missions.get(b);return m&&Math.round(m.goal.x-start.x);},{...made,start})).toBe(-60);
 // The rider is drawn on the saddle with the BMX group's clip.
 await expect.poll(()=>page.evaluate(bike=>{const g=(window as any).__game,b=g.missionForProfiling().vehicles.entity(bike);return [...g.occupants().views.keys()].includes(`script:${b.car.body.handle}:driver`);},made.bike),{timeout:30000}).toBe(true);
 // TASK_PLAY_ANIM does not take the rider off: INTRO1's homies wave BMX_COMEON (MISC) from their saddles and ride on.
 const gaveUp=()=>page.evaluate(()=>(window as any).__game.missionForProfiling().snapshot().gaveUp.length);
 const before=await gaveUp();
 await page.evaluate(({ped})=>(window as any).__game.missionForProfiling().runtime.world.givePedScriptedTask(ped,{kind:'playAnim',animationName:'BMX_COMEON',animationFile:'MISC',blendSpeed:4,loop:false,lockX:false,lockY:false,keepLastFrame:false,time:-1,interruptable:true},0x0605),made);
 const seated=()=>page.evaluate(({ped,bike})=>(window as any).__game.missionForProfiling().runtime.world.pedVehicle(ped)===bike,made);
 const drawn=()=>page.evaluate(bike=>{const g=(window as any).__game,b=g.missionForProfiling().vehicles.entity(bike);return g.occupants().views.get(`script:${b.car.body.handle}:driver`)?.view.snapshot().vehicleClip??null;},made.bike);
 await expect.poll(drawn,{timeout:30000}).toBe('bmx_comeon');
 expect(await seated()).toBe(true);
 // The clip ends and the task with it, the rider still on the saddle and back in its riding pose.
 await expect.poll(()=>page.evaluate(({ped})=>(window as any).__game.missionForProfiling().runtime.world.scriptTaskStatus(ped,0x0605),{ped:made.ped}),{timeout:30000}).toBe(7);
 expect(await seated()).toBe(true);
 await expect.poll(drawn,{timeout:10000}).not.toBe('bmx_comeon');
 // A walking task does take him off, at the bike's left, where a car's door frames used to be read off the bike.
 const at=await page.evaluate(({bike})=>(window as any).__game.missionForProfiling().runtime.world.vehiclePosition(bike),made);
 await page.evaluate(({ped,at})=>(window as any).__game.missionForProfiling().runtime.world.givePedScriptedTask(ped,{kind:'goStraightToCoord',x:at.x+4,y:at.y+4,z:at.z,speed:4,time:-1},0x05d3),{...made,at});
 await expect.poll(seated,{timeout:30000}).toBe(false);
 expect(await gaveUp()).toBe(before);
 expect(faults).toEqual([]);expect(errors).toEqual([]);
});

/** TASK_ENTER_CAR_AS_DRIVER on the player and a bike: TWAR7 sends CJ to a PCJ-600 behind the Ballas' house and waits
 * for him on it. The player's enter task knew only cars, ended at once on the bike, and the mission waited for good. */
test('a script puts the player on a bike, then sends him to a point on foot',async({page})=>{
 test.setTimeout(240000);const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:120000});
 await page.waitForFunction(()=>(window as any).__game?.state()?.player?.grounded===true,undefined,{timeout:90000});
 await expect.poll(()=>page.evaluate(()=>(window as any).__game.missionForProfiling()?.snapshot()?.started??false),{timeout:60000}).toBe(true);
 await endStoryMission(page);
 const bike=await page.evaluate(()=>{const g=(window as any).__game,m=g.missionForProfiling(),p=g.state().player.position;return m.vehicles.create(461,{x:p.x+6,y:-p.z+2,z:-100},90);});
 await page.waitForFunction(b=>!!(window as any).__game.missionForProfiling().vehicles.entity(b),bike,{timeout:60000});
 await page.waitForTimeout(1000);
 await page.evaluate(b=>(window as any).__game.missionForProfiling().runtime.world.givePedScriptedTask(1,{kind:'enterCarAsDriver',vehicle:b,time:-1},0x05cb),bike);
 await expect.poll(()=>page.evaluate(b=>(window as any).__game.missionForProfiling().runtime.world.pedVehicle(1)===b,bike),{timeout:30000}).toBe(true);
 // The task is over once he is on (GET_SCRIPT_TASK_STATUS reads finished).
 await expect.poll(()=>page.evaluate(()=>(window as any).__game.missionForProfiling().runtime.world.scriptTaskStatus(1,0x05cb)),{timeout:10000}).toBe(7);
 const target=await page.evaluate(()=>{
  const world=(window as any).__game.missionForProfiling().runtime.world,p=world.pedPosition(1);
  const target={x:p.x-5,y:p.y+2,z:-100};
  world.setPlayerControl(0,false);
  world.givePedScriptedTask(1,{kind:'goStraightToCoord',...target,speed:4,time:-1},0x05d3);
  return target;
 });
 await expect.poll(()=>page.evaluate(({x,y})=>{
  const world=(window as any).__game.missionForProfiling().runtime.world,p=world.pedPosition(1);
  return !world.pedVehicle(1)&&Math.hypot(p.x-x,p.y-y)<1&&world.scriptTaskStatus(1,0x05d3)===7;
 },target),{timeout:20000}).toBe(true);
 expect(errors).toEqual([]);
});

/** The pillion (pPassengers[0] of a bike) sits at the model's ped_backseat holding the ride group's BIKE_PASSENGER.
 * TWAR7's OG Loc rode CJ's PCJ-600 unseen: the occupant drawing skipped every bike rider but the driver. */
test('a script ped on the back of a bike is drawn there, in the passenger clip',async({page})=>{
 test.setTimeout(240000);const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:120000});
 await page.waitForFunction(()=>(window as any).__game?.state()?.player?.grounded===true,undefined,{timeout:90000});
 await expect.poll(()=>page.evaluate(()=>(window as any).__game.missionForProfiling()?.snapshot()?.started??false),{timeout:60000}).toBe(true);
 await endStoryMission(page);
 const made=await page.evaluate(()=>{
  const g=(window as any).__game,m=g.missionForProfiling(),p=g.state().player.position;
  return {bike:m.vehicles.create(461,{x:p.x+6,y:-p.z,z:-100},90),ped:m.peds.create(4,'MALE01',{x:p.x+4,y:-p.z+3,z:p.y})};
 });
 await page.waitForFunction(({bike,ped})=>{const m=(window as any).__game.missionForProfiling();return !!m.vehicles.entity(bike)&&!!m.peds.entity(ped);},made,{timeout:60000});
 await page.evaluate(({ped,bike})=>(window as any).__game.missionForProfiling().runtime.world.warpPedIntoCarAsPassenger(ped,bike,0),made);
 const drawn=()=>page.evaluate(bike=>{const g=(window as any).__game,b=g.missionForProfiling().vehicles.entity(bike),v=g.occupants().views.get(`script:${b.car.body.handle}:pillion`);
  if(!v)return null;const seat=b.backSeat(),root=v.view.root.position,at=b.car.root.localToWorld(root.clone().set(seat.x,seat.z,-seat.y));
  return {clip:v.view.snapshot().vehicleClip,visible:v.view.root.visible,off:Math.hypot(root.x-at.x,root.y-at.y,root.z-at.z)};},made.bike);
 await expect.poll(async()=>(await drawn())?.clip??null,{timeout:30000}).toBe('bikes_passenger');
 const pose=await drawn();expect(pose!.visible).toBe(true);expect(pose!.off).toBeLessThan(.05);
 expect(errors).toEqual([]);
});

/** WARP_CHAR_FROM_CAR_TO_COORD on a player riding a bike sets him down at the point, as off a car. It gave the thread
 * up ("a player on a bike, boat or plane"). */
test('a script warps the player off a bike to a point',async({page})=>{
 test.setTimeout(240000);const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:120000});
 await page.waitForFunction(()=>(window as any).__game?.state()?.player?.grounded===true,undefined,{timeout:90000});
 await expect.poll(()=>page.evaluate(()=>(window as any).__game.missionForProfiling()?.snapshot()?.started??false),{timeout:60000}).toBe(true);
 await endStoryMission(page);
 const bike=await page.evaluate(()=>{const g=(window as any).__game,m=g.missionForProfiling(),p=g.state().player.position;return m.vehicles.create(481,{x:p.x+5,y:-p.z,z:-100},90);});
 await page.waitForFunction(b=>!!(window as any).__game.missionForProfiling().vehicles.entity(b),bike,{timeout:60000});
 await page.evaluate(b=>(window as any).__game.missionForProfiling().runtime.world.warpPedIntoCar(1,b),bike);
 await expect.poll(()=>page.evaluate(b=>(window as any).__game.missionForProfiling().runtime.world.pedVehicle(1)===b,bike),{timeout:10000}).toBe(true);
 const out=await page.evaluate(b=>{const g=(window as any).__game,w=g.missionForProfiling().runtime.world,at=w.vehiclePosition(b);
  w.warpPedFromCarToCoord(1,at.x+4,at.y,at.z);const p=g.state().player.position;return {vehicle:w.pedVehicle(1)??null,riding:!!g.fleet().occupiedBike,dx:p.x-(at.x+4),dy:-p.z-at.y};},bike);
 expect(out.vehicle).toBe(null);expect(out.riding).toBe(false);expect(Math.abs(out.dx)).toBeLessThan(.05);expect(Math.abs(out.dy)).toBeLessThan(.05);
 expect(errors).toEqual([]);
});

test('seated targets skip a rider as soon as the bike leaves the world',async({page})=>{
 test.setTimeout(120000);
 const staleBodies:string[]=[];
 page.on('console',m=>{if(m.text().startsWith('Removed Rapier body used'))staleBodies.push(m.text());});
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await page.waitForFunction(()=>{const g=(window as any).__game;return g?.state()?.player?.grounded&&g.missionForProfiling()?.snapshot()?.started;},undefined,{timeout:60000});
 await endStoryMission(page);
 const bike=await page.evaluate(()=>{
  const g=(window as any).__game,p=g.sim.player.position;
  return g.missionForProfiling().vehicles.create(461,{x:p.x+8,y:-p.z,z:-100},90);
 });
 await page.waitForFunction(h=>!!(window as any).__game.missionForProfiling().vehicles.entity(h),bike);
 const rider=await page.evaluate(h=>(window as any).__game.missionForProfiling().peds.createInCar(4,'MALE01',h,'driver'),bike);
 await page.waitForFunction(h=>!!(window as any).__game.missionForProfiling().peds.entity(h),rider);
 const result=await page.evaluate(({bike,rider})=>{
  const g=(window as any).__game,m=g.missionForProfiling(),v=m.vehicles.entity(bike),p=m.peds.entity(rider),weapons=g.weapons();
  const before=weapons.seatedPeds(true,v.body.handle).some((target:any)=>target.rider===p);
  g.fleet().removeVehicle(v);
  // The weapon scan may run before the occupant renderer removes the stale rider on its next update.
  const after=weapons.seatedPeds(true).some((target:any)=>target.rider===p);
  return {before,after,disposed:v.disposed};
 },{bike,rider});
 expect(result).toEqual({before:true,after:false,disposed:true});
 expect(staleBodies.filter(message=>message.includes('seatedPeds'))).toEqual([]);
});

test('an on-foot companion finds a free bike and resumes an unnamed drive task',async({page})=>{
 test.setTimeout(100000);
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await endStoryMission(page);
 await stageGroveStreet(page);
 const actors=await page.evaluate(()=>{
  const g=(window as any).__game,m=g.missionForProfiling();
  return {
   player:m.vehicles.create(481,{x:2510,y:-1680,z:-100},270),
   bike:m.vehicles.create(481,{x:2517,y:-1680,z:-100},90),
   ped:m.peds.create(24,'SMOKE',{x:2512,y:-1681,z:g.sim.player.position.y}),
  };
 });
 await page.waitForFunction(({player,bike,ped})=>{
  const m=(window as any).__game.missionForProfiling(),seen=m.peds.entity(ped)?.vehicleScanner?.entities;
  return [player,bike].every(h=>m.vehicles.entity(h)?.body.isEnabled()&&seen?.includes(m.vehicles.entity(h)));
 },actors,{timeout:20000});
 const start=await page.evaluate(({player,bike,ped})=>{
  const g=(window as any).__game,m=g.missionForProfiling(),w=m.runtime.world;
  w.warpPedIntoCar(1,player);
  const start=w.vehiclePosition(bike);
  w.givePedScriptedTask(ped,{kind:'carDriveToCoord',vehicle:-1,x:start.x-45,y:start.y,z:start.z,speed:10,driveStyle:0,model:-1,drivingStyle:2},0x05d1);
  return {order:m.peds.entity(ped)?.order?.vehicle,from:start.x,driver:w.pedVehicle(ped)};
 },actors);
 expect(start.order).toBe(actors.bike);
 expect(start.driver).not.toBe(actors.bike);
 await page.waitForFunction(({actors:{bike,ped},from})=>{
  const g=(window as any).__game,m=g.missionForProfiling(),w=m.runtime.world;
  const goal=g.scriptCars().missions.get(m.vehicles.entity(bike))?.goal;
  return w.pedVehicle(ped)===bike&&goal?.x===from-45&&w.vehiclePosition(bike).x<from-5;
 },{actors,from:start.from},{timeout:25000});
 expect(await page.evaluate(()=>(window as any).__game.missionForProfiling().runtime.world.pedVehicle(1))).toBe(actors.player);
});

for(const occupied of [false,true])test(occupied?'an unnamed drive with no free seat continues on foot':'an unnamed destination survives loss of the last available driver seat',async({page})=>{
 test.setTimeout(90000);
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await endStoryMission(page);
 await stageGroveStreet(page);
 const actors=await page.evaluate(()=>{
  const g=(window as any).__game,m=g.missionForProfiling();
  return {bike:m.vehicles.create(481,{x:2510,y:-1680,z:-100},90),
   ped:m.peds.create(24,'SMOKE',{x:2515,y:-1681,z:g.sim.player.position.y})};
 });
 await page.waitForFunction(({ped,bike})=>{
  const m=(window as any).__game.missionForProfiling(),b=m.vehicles.entity(bike);
  return b?.body.isEnabled()&&m.peds.entity(ped)?.vehicleScanner?.entities?.includes(b);
 },actors);
 const target=await page.evaluate(({ped,bike,occupied})=>{
  const m=(window as any).__game.missionForProfiling(),w=m.runtime.world;
  if(occupied)w.warpPedIntoCar(1,bike);
  w.givePedScriptedTask(ped,{kind:'carDriveToCoord',vehicle:-1,x:2501,y:-1673,z:13,speed:10,driveStyle:0,model:-1,drivingStyle:2},0x05d1);
  const chosen=m.peds.entity(ped).order?.vehicle;
  // Lose the seat between selection and boarding.
  if(!occupied)w.warpPedIntoCar(1,bike);
  return chosen;
 },{...actors,occupied});
 expect(target).toBe(occupied?undefined:actors.bike);
 await expect.poll(()=>page.evaluate(({ped})=>{
  const m=(window as any).__game.missionForProfiling(),order=m.peds.entity(ped)?.order;
  return [order?.kind,order?.target?.x,order?.target?.z,order?.moveState];
 },actors)).toEqual(['followNodeRoute',2501,1673,6]);
 await page.waitForFunction(ped=>(window as any).__game.missionForProfiling().runtime.world.pedPosition(ped).x<2512,actors.ped,{timeout:15000});
 expect(await page.evaluate(()=>(window as any).__game.missionForProfiling().runtime.world.pedVehicle(1))).toBe(actors.bike);
});
