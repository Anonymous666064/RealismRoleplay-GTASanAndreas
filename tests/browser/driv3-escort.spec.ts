import {expect,test} from '@playwright/test';
import {endStoryMission} from './freeRoam';

test('DRIV3 sends both ridden motorcycles alongside the moving convoy van',async({page},info)=>{
 test.setTimeout(180000);
 const errors:string[]=[];
 page.on('pageerror',error=>errors.push(error.message));
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click();
 await endStoryMission(page);
 await page.evaluate(async()=>{
  const {runtime}=(window as any).__game.missionForProfiling();
  runtime.world.setPedCoordinates(1,-2623.64,1403.9,6.2);
  await runtime.loadAndLaunchMission(66);
 });

 const convoy=()=>page.evaluate(()=>{
  const game=(window as any).__game,mission=game.missionForProfiling(),{runtime,vehicles}=mission;
  const thread=runtime.active.find(({thread}:any)=>thread.name==='DRIV3')?.thread;
  if(runtime.game.cutscene.running)game.skipCutscene();
  const local=(index:number)=>thread?.locals.getInt32(index*4,true);
  const vehicle=(index:number)=>{
   const handle=local(index),entity=handle&&vehicles.entity(handle);
   if(!entity)return null;
   const velocity=entity.car.body.linvel();
   return {handle,model:entity.modelId,at:vehicles.positionOf(handle),kind:game.scriptCars().mission(entity),
    driver:runtime.world.vehicleDriver(handle),moving:Math.hypot(velocity.x,velocity.z)>2};
  };
  const lead=vehicle(35),right=vehicle(36),left=vehicle(37);
  const sideways=(rider:NonNullable<ReturnType<typeof vehicle>>)=>{
   const angle=runtime.world.vehicleHeading(lead!.handle)*Math.PI/180;
   return (rider.at.x-lead!.at.x)*Math.cos(angle)+(rider.at.y-lead!.at.y)*Math.sin(angle);
  };
  return {control:mission.playerControl,contact:vehicle(38),companion:local(53),lead,right,left,
   search:[71,72,73].map(index=>thread?.locals.getFloat32(index*4,true)),assigned:local(95)===1,
   alongside:!!(lead&&right&&left&&sideways(left)<-1&&sideways(right)>1),gaveUp:mission.snapshot().gaveUp};
 });
 await expect.poll(convoy,{timeout:60000}).toMatchObject({control:true,contact:{model:426},companion:expect.any(Number)});
 const start=await convoy();
 // Bring the mission's own car and passenger to the search area. The script creates the convoy there.
 await page.evaluate(({car,companion,search})=>{
  const {world}=(window as any).__game.missionForProfiling().runtime;
  if(world.pedVehicle(companion)!==car)world.warpPedIntoCarAsPassenger(companion,car,0);
  world.warpPedIntoCar(1,car);
  world.setVehicleCoordinates(car,search[0],search[1],search[2]);
 },{car:start.contact!.handle,companion:start.companion,search:start.search});

 await expect.poll(convoy,{timeout:50000}).toMatchObject({lead:{model:482},left:{model:463},right:{model:463}});
 const ready=await convoy();
 // Bring CJ into range and frame the van from above, clear of the walls at all three convoy spawns.
 await page.evaluate(({car,lead,at})=>{
  const {world,game}=(window as any).__game.missionForProfiling().runtime;
  world.setVehicleCoordinates(car,at.x-8,at.y-20,at.z);
  world.setVehicleHeading(car,337);
  game.camera.setCamPositionForFixedMode({x:at.x-10,y:at.y-12,z:at.z+12},{x:0,y:0,z:0});
  world.pointCameraAtVehicle(lead,15,2);
 },{car:start.contact!.handle,lead:ready.lead!.handle,at:ready.lead!.at});

 await expect.poll(convoy,{timeout:40000}).toMatchObject({assigned:true,alongside:true,lead:{moving:true},
  left:{kind:'escort',moving:true},right:{kind:'escort',moving:true},gaveUp:[]});
 const moving=await convoy();
 expect(moving.lead?.driver).toBeGreaterThan(1);
 expect(moving.left?.driver).toBeGreaterThan(1);
 expect(moving.right?.driver).toBeGreaterThan(1);
 expect(errors).toEqual([]);
 await info.attach('Motorcycle escorts alongside the van',{body:await page.screenshot(),contentType:'image/png'});
});
