import {test,expect} from '@playwright/test';
import {endStoryMission,stageGroveStreet} from './freeRoam';

test.beforeEach(async({page})=>{
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await endStoryMission(page);
});

for(const [model,seat] of [[481,'driver'],[492,'passenger']] as const)
 test(`scripts test the motion of the entire vehicle for a ${model} ${seat} and companion`,async({page})=>{
  const car=await page.evaluate(model=>(window as any).__game.missionForProfiling().vehicles.create(model,{x:2483,y:-1682,z:16},35),model);
  await page.waitForFunction(h=>!!(window as any).__game.missionForProfiling().vehicles.entity(h),car);
  // BMX riders each have their own bike. In the car they share a body.
  const other=seat==='passenger'?car:await page.evaluate(()=>
   (window as any).__game.missionForProfiling().vehicles.create(481,{x:2487,y:-1682,z:16},35));
  await page.waitForFunction(h=>!!(window as any).__game.missionForProfiling().vehicles.entity(h),other);
  const rider=await page.evaluate(h=>(window as any).__game.missionForProfiling().peds.createInCar(4,'MALE01',h,'driver'),other);
  await page.waitForFunction(h=>!!(window as any).__game.missionForProfiling().peds.entity(h),rider);
  const rows=await page.evaluate(({car,seat,rider,other})=>{
   const g=(window as any).__game,m=g.missionForProfiling(),w=m.runtime.world,body=m.vehicles.entity(car).car.body;
   if(seat==='driver')w.warpPedIntoCar(1,car);
   else w.warpPedIntoCarAsPassenger(1,car,0);
   return [[0,0,0],[.5,0,0],[.51,0,0],[0,2,0],[3,4,0]].map(([x,y,z])=>{
    body.setLinvel({x,y,z},true);
    if(other!==car)m.vehicles.entity(other).car.body.setLinvel({x,y,z},true);
    return {vehicle:w.vehicleIsStopped(car),player:w.pedIsStopped(1),rider:w.pedIsStopped(rider),
     speed:w.pedSpeed(1)*50,riderSpeed:w.pedSpeed(rider)*50,otherVehicle:w.pedVehicle(rider),mounted:w.pedVehicle(1)};
   });
  },{car,seat,rider,other});
  for(const [i,speed] of [0,.5,.51,2,5].entries()){
   const stopped=speed<=.5;
   expect(rows[i]).toMatchObject({vehicle:stopped,player:stopped,rider:stopped,otherVehicle:other,mounted:car});
   expect(rows[i].speed).toBeCloseTo(speed,5);
   expect(rows[i].riderSpeed).toBeCloseTo(speed,5);
  }
 });

test('a jump from rest does not qualify as stopped during launch or landing',async({page})=>{
 await page.waitForFunction(()=>{
  const g=(window as any).__game;
  return g.sim.player.grounded&&g.render().nativeCharacter&&!g.state().terrainHold&&g.missionForProfiling().playerControl;
 });
 await page.keyboard.press('Space',{delay:80});
 const result=await page.evaluate(async()=>{
  const g=(window as any).__game,w=g.missionForProfiling().runtime.world;
  let air=false,landing=0,wrong=0;
  const until=performance.now()+6000;
  while(performance.now()<until){
   await new Promise(requestAnimationFrame);
   const grounded=g.sim.player.grounded,jumping=g.render().nativeCharacter.jumping;
   if(!grounded)air=true;
   if(air&&grounded&&jumping)landing++;
   if(jumping&&w.pedIsStopped(1))wrong++;
   if(air&&grounded&&!jumping&&w.pedIsStopped(1))return {landing,wrong,done:true};
  }
  return {landing,wrong,done:false};
 });
 expect(result.landing).toBeGreaterThan(0);
 expect(result).toMatchObject({wrong:0,done:true});
});

test('a sprint stop finishes before the player can satisfy a stationary marker',async({page})=>{
 await stageGroveStreet(page);
 await page.keyboard.down('KeyW');await page.keyboard.down('ShiftLeft');
 await page.waitForFunction(()=>{
  const g=(window as any).__game;
  return g.render().nativeCharacter?.moveAnims?.assocs.get('sprint')?.blend>=.95;
 },undefined,{timeout:5000});
 await page.keyboard.up('KeyW');
 await page.waitForFunction(()=>(window as any).__game.render().nativeCharacter.stoppingRun,undefined,{timeout:3000});
 await page.keyboard.up('ShiftLeft');
 const sample=await page.evaluate(async()=>{
  const g=(window as any).__game,w=g.missionForProfiling().runtime.world;
  let still=0,early=0;
  const until=performance.now()+3000;
  while(performance.now()<until&&g.render().nativeCharacter.stoppingRun){
   if(g.sim.player.grounded&&g.sim.player.speed<.01)still++;
   if(w.pedIsStopped(1))early++;
   await new Promise(requestAnimationFrame);
  }
  return {still,early,stopped:w.pedIsStopped(1)};
 });
 expect(sample.still).toBeGreaterThan(0);
 expect(sample).toMatchObject({early:0,stopped:true});
});
