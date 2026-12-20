import {test,expect,type Page} from '@playwright/test';
import {endStoryMission} from './freeRoam';
async function reachRunway(page:Page){
 await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:120000});
 await page.waitForFunction(()=>(window as any).__game?.state()?.player?.grounded===true,undefined,{timeout:90000});
 await endStoryMission(page);
 // Los Santos airport's south runway, heading east along it.
 await page.evaluate(()=>(window as any).__game.missionForProfiling().runtime.world.setPedCoordinates(1,1500,-2593,13.6));
 await page.waitForFunction(()=>{const s=(window as any).__game.state();return s.player.grounded&&!s.terrainHold;},undefined,{timeout:60000});
}
/** DRIV3 assigns motorcycles to both sides of the convoy van. */
test('a script car rides at the left of the car it escorts',async({page})=>{
 test.setTimeout(180000);const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await reachRunway(page);
 const made=await page.evaluate(()=>{const g=(window as any).__game,m=g.missionForProfiling(),p=g.state().player.position;
  // Heading 270 faces east (+x). The escort starts behind and to the side.
  const lead=m.vehicles.create(400,{x:p.x+6,y:-p.z,z:-100},270),escort=m.vehicles.create(400,{x:p.x-6,y:-p.z+8,z:-100},270),driver=m.peds.create(4,'MALE01',{x:p.x-6,y:-p.z+11,z:p.y+1});
  return {lead,escort,driver};});
 await page.waitForFunction(({lead,escort,driver}:any)=>{const m=(window as any).__game.missionForProfiling();return !!(m.vehicles.entity(lead)&&m.vehicles.entity(escort)&&m.peds.entity(driver));},made,{timeout:45000});
 await page.evaluate(({escort,driver})=>(window as any).__game.missionForProfiling().runtime.world.warpPedIntoCar(driver,escort),made);
 await page.waitForFunction(({driver}:any)=>!!(window as any).__game.missionForProfiling().peds.entity(driver)?.rider,made,{timeout:30000});
 await page.evaluate(({lead})=>(window as any).__game.missionForProfiling().runtime.world.warpPedIntoCar(1,lead),made);
 await expect.poll(()=>page.evaluate(()=>(window as any).__game.state().nativeCar?.occupied),{timeout:15000}).toBe(true);
 await page.evaluate(({escort,lead})=>{const w=(window as any).__game.missionForProfiling().runtime.world;w.setVehicleCruiseSpeed(escort,40);w.setCarEscortCarLeft(escort,lead);},made);
 const positions=()=>page.evaluate(({lead,escort})=>{const v=(window as any).__game.missionForProfiling().vehicles;
  return {lead:v.positionOf(lead),escort:v.positionOf(escort)};
 },made);
 const gap=(at:Awaited<ReturnType<typeof positions>>)=>Math.hypot(at.escort.x-at.lead.x,at.escort.y-at.lead.y);
 // Both cars have the same engine. Accelerate down the runway, then let the escort close as the lead car coasts.
 await page.keyboard.down('KeyW');await page.waitForTimeout(4000);
 const moving=await positions();
 await page.keyboard.up('KeyW');
 expect(moving.lead.x).toBeGreaterThan(1520);
 expect(gap(moving)).toBeLessThan(25);
 await expect.poll(async()=>gap(await positions()),{timeout:12000}).toBeLessThan(15);
 const at=await positions();
 expect(at.escort.y-at.lead.y).toBeGreaterThan(1.5);
 expect(errors).toEqual([]);
});

test('scripted front and rear escorts take positions along the lead car’s heading',async({page})=>{
 test.setTimeout(180000);
 const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 await reachRunway(page);
 const cars=await page.evaluate(()=>{
  const g=(window as any).__game,m=g.missionForProfiling(),p=g.state().player.position;
  const spawn=(offset:number)=>m.vehicles.create(400,{x:p.x+24+offset,y:-p.z,z:-100},270);
  return {lead:spawn(0),front:spawn(7),rear:spawn(-22)};
 });
 await page.waitForFunction(cars=>{
  const g=(window as any).__game,m=g.missionForProfiling();
  return Object.values(cars).every(h=>{const car=m.vehicles.entity(h);return car?.car.body.isEnabled()&&!car.waitingForCollision;});
 },cars,{timeout:45000});
 const drivers=await page.evaluate(({front,rear})=>{
  const m=(window as any).__game.missionForProfiling();
  return {front:m.peds.createInCar(4,'MALE01',front,'driver'),rear:m.peds.createInCar(4,'MALE01',rear,'driver')};
 },cars);
 await page.waitForFunction(({cars,drivers})=>{
  const {world}=(window as any).__game.missionForProfiling().runtime;
  return world.pedVehicle(drivers.front)===cars.front&&world.pedVehicle(drivers.rear)===cars.rear;
 },{cars,drivers},{timeout:30000});
 await page.evaluate(({lead,front,rear})=>{
  const {world}=(window as any).__game.missionForProfiling().runtime;
  world.freezeVehiclePosition(lead,true);
  for(const handle of [front,rear])world.setVehicleStraightLineDistance(handle,255);
  world.setCarEscortCarFront(front,lead);
  world.setCarEscortCarRear(rear,lead);
 },cars);
 await expect.poll(()=>page.evaluate(({lead,front,rear})=>{
  const {vehicles}=(window as any).__game.missionForProfiling(),a=vehicles.positionOf(lead),f=vehicles.positionOf(front),r=vehicles.positionOf(rear);
  return f.x-a.x>9&&f.x-a.x<17&&a.x-r.x>8&&a.x-r.x<17&&Math.abs(f.y-a.y)<1&&Math.abs(r.y-a.y)<1;
 },cars),{timeout:15000}).toBe(true);
 expect(errors).toEqual([]);
});
