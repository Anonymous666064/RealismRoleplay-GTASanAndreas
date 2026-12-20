import {test,expect} from '@playwright/test';
import {endStoryMission} from './freeRoam';
/** CREATE_CAR for a bike, a boat and a helicopter: each is built through its own class and answers the car commands
 * (position, heading, health, deletion), and the boat ANCHOR_BOAT. The sweep's WUZI5, SYN6 and KICKSTA had stopped on vehicles never made. */
test('a script can make a bike, a boat, a helicopter and a car with different front and rear wheels',async({page})=>{
 test.setTimeout(240000);const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:120000});
 await page.waitForFunction(()=>(window as any).__game?.state()?.player?.grounded===true,undefined,{timeout:90000});
 await expect.poll(()=>page.evaluate(()=>(window as any).__game.missionForProfiling()?.snapshot()?.started??false),{timeout:60000}).toBe(true);
 await endStoryMission(page);
 const handles=await page.evaluate(()=>{const g=(window as any).__game,p=g.state().player.position,m=g.missionForProfiling();
  return [461,452,487].map((id,k)=>m.vehicles.create(id,{x:p.x+8+k*12,y:-p.z+10,z:-100},90));});
 for(const h of handles)await page.waitForFunction(h=>!!(window as any).__game.missionForProfiling().vehicles.entity(h),h,{timeout:60000});
 const read=await page.evaluate(hs=>{const m=(window as any).__game.missionForProfiling(),w=m.runtime.world;
  return hs.map((h:number)=>({exists:w.vehicleExists(h),heading:w.vehicleHeading(h),health:w.vehicleHealth?.(h),at:m.vehicles.positionOf(h),train:w.vehicleIsTrain(h)}));},handles);
 for(const r of read){expect(r.exists).toBe(true);expect(Math.abs(((r.heading-90)%360+540)%360-180)).toBeLessThan(5);expect(r.train).toBe(false);}
 // A boat is made anchored (CBoat's constructor); ANCHOR_BOAT lets it go, and is nothing to a bike.
 const anchor=await page.evaluate(([bike,boat])=>{const m=(window as any).__game.missionForProfiling(),w=m.runtime.world,was=m.vehicles.entity(boat).anchored;
  w.anchorBoat(boat,false);w.anchorBoat(bike,true);return {was,now:m.vehicles.entity(boat).anchored,bike:'anchored' in m.vehicles.entity(bike)};},handles);
 expect(anchor).toEqual({was:true,now:false,bike:false});
 await page.evaluate(hs=>{const w=(window as any).__game.missionForProfiling().runtime.world;for(const h of hs)w.deleteVehicle(h);},handles);
 expect(await page.evaluate(hs=>hs.map((h:number)=>(window as any).__game.missionForProfiling().vehicles.exists(h)),handles)).toEqual([false,false,false]);

 // Vigilante can select the Feltzer. Its front and rear wheel meshes are separate in the asset.
 const feltzer=await page.evaluate(()=>{
  const g=(window as any).__game,p=g.state().player.position;
  return g.missionForProfiling().vehicles.create(533,{x:p.x+8,y:-p.z+10,z:-100},90);
 });
 await page.waitForFunction(h=>(window as any).__game.missionForProfiling().vehicles.settledFor(h),feltzer,{timeout:60000});
 const wheels=await page.evaluate(h=>{
  const m=(window as any).__game.missionForProfiling(),car=m.vehicles.entity(h)?.car;
  if(!car)return null;
  return ['wheel_lf_dummy','wheel_rf_dummy','wheel_lb_dummy','wheel_rb_dummy'].map(name=>
   car.root.getObjectByName(name).children.filter((node:any)=>node.isMesh).map((mesh:any)=>mesh.geometry.id) as number[]);
 },feltzer);
 expect(wheels).not.toBeNull();
 expect(wheels!.map(wheel=>wheel.length)).toEqual([1,1,1,1]);
 expect(wheels![0]).toEqual(wheels![1]);expect(wheels![2]).toEqual(wheels![3]);
 expect(wheels![0]).not.toEqual(wheels![2]);
 expect(errors).toEqual([]);
});

/** WARP_CHAR_INTO_CAR onto a script BMX, as INTRO's probe does for the ride to Grove Street: the player is seated at
 * once and IS_CHAR_IN_CAR against the bike's handle holds. */
test('the player warps onto a script bike and the script sees him on it',async({page})=>{
 test.setTimeout(240000);const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:120000});
 await page.waitForFunction(()=>(window as any).__game?.state()?.player?.grounded===true,undefined,{timeout:90000});
 await expect.poll(()=>page.evaluate(()=>(window as any).__game.missionForProfiling()?.snapshot()?.started??false),{timeout:60000}).toBe(true);
 const bike=await page.evaluate(()=>{const g=(window as any).__game,p=g.state().player.position;return g.missionForProfiling().vehicles.create(481,{x:p.x+5,y:-p.z+5,z:-100},0);});
 await page.waitForFunction(h=>!!(window as any).__game.missionForProfiling().vehicles.entity(h),bike,{timeout:60000});
 await page.evaluate(h=>(window as any).__game.missionForProfiling().runtime.world.warpPedIntoCar(1,h),bike);
 const seen=await page.evaluate(h=>{const w=(window as any).__game.missionForProfiling().runtime.world;return {vehicle:w.pedVehicle(1),model:w.pedVehicleModelId(1),police:w.pedVehicleIsLawEnforcement(1)};},bike);
 // R3 asks IS_CHAR_IN_ANY_POLICE_VEHICLE of him on it: a BMX is no law enforcement vehicle.
 expect(seen).toEqual({vehicle:bike,model:481,police:false});
 expect(errors).toEqual([]);
});

test('CREATE_CAR uses the same ground column for each vehicle family and settles it once after streaming',async({page})=>{
 test.setTimeout(120000);
 const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click();
 await endStoryMission(page);
 const samples=await page.evaluate(async()=>{
  const g=(window as any).__game,m=g.missionForProfiling(),w=m.runtime.world;
  const fleet=g.fleet(),{world}=g.sim,R=g.RAPIER;
  const ready=fleet.scriptGroundReady,ground=fleet.isScriptGround,props=new Set<number>();
  const rows=[492,461,452,487,519].map((model,i)=>({model,x:6000+i*12}));
  const z=6000,floor=370;
  let indexed=false;
  fleet.scriptGroundReady=(x:number,z:number)=>x>=6000?indexed:ready(x,z);
  fleet.isScriptGround=(c:any)=>!props.has(c.handle)&&ground(c);
  const add=(x:number,y:number,sensor=false)=>world.createCollider(R.ColliderDesc.cuboid(3,1,3).setTranslation(x,y-1,z).setSensor(sensor));
  const create=(model:number,x:number,y:number)=>w.createCar(model,x,-z,y);
  const height=(handle:number)=>m.vehicles.positionOf(handle).z;
  const status=(handles:number[])=>handles.map(handle=>({height:height(handle),waiting:w.vehicleIsWaitingForWorldCollision(handle),enabled:m.vehicles.entity(handle).car.body.isEnabled()}));
  const step=()=>new Promise<void>(resolve=>{
   const after=g.sim.afterWorldStep;
   g.sim.afterWorldStep=()=>{g.sim.afterWorldStep=after;after();resolve();};
  });
  const pending=rows.map(({model,x})=>create(model,x,-100));
  const warped=create(461,6072,-100);
  w.setVehicleHeading(pending[1],65);
  await Promise.all([...pending,warped].map(handle=>m.vehicles.whenSettled(handle)));
  const before=status(pending);
  w.setVehicleCoordinates(warped,6072,-z,440);
  const warpedHeight=height(warped);
  for(const {x} of rows){add(x,floor);add(x,floor+70,true);props.add(add(x,floor+35).handle);}
  add(6072,floor);
  await step();
  const stillWaiting=status(pending);
  indexed=true;
  await step();
  const settled=status(pending);
  const withTerrain=create(487,rows[3].x,-101),missing=create(452,6084,-100),explicit=create(519,rows[4].x,480);
  await Promise.all([withTerrain,missing,explicit].map(handle=>m.vehicles.whenSettled(handle)));
  const after={withTerrain:height(withTerrain),missing:height(missing),explicit:height(explicit),warp:height(warped)};
  return {before,stillWaiting,settled,after,warpedHeight,floor,heading:w.vehicleHeading(pending[1])};
 });
 expect(samples.stillWaiting).toEqual(samples.before);
 for(const [i,before] of samples.before.entries()){
  expect(before.waiting).toBe(true);
  expect(before.enabled).toBe(false);
  expect(samples.settled[i].waiting).toBe(false);
  expect(samples.settled[i].height-before.height).toBeCloseTo(samples.floor-20,3);
 }
 expect(samples.heading).toBeCloseTo(65,3);
 expect(samples.after.withTerrain).toBeCloseTo(samples.settled[3].height,3);
 expect(samples.after.missing).toBeCloseTo(samples.before[2].height,3);
 expect(samples.after.explicit-samples.before[4].height).toBeCloseTo(480-20,3);
 expect(samples.after.warp).toBeCloseTo(samples.warpedHeight,3);
 expect(errors).toEqual([]);
});
