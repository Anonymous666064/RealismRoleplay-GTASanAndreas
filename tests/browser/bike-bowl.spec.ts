import {test,expect,type Page} from '@playwright/test';
import {endStoryMission} from './freeRoam';
test('a rider can pedal out of both bowls on the return route',async({page})=>{
 test.setTimeout(150000);
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await endStoryMission(page);
 await page.evaluate(()=>(window as any).__game.missionForProfiling().runtime.world.setPedCoordinates(1,1914,-1389,10));
 await page.waitForFunction(()=>{
  const g=(window as any).__game,p=g.sim.player.position;
  return Math.abs(p.x-1914)<1&&g.groundAt(1957,1428,17)>0&&g.sim.player.grounded;
 });
 for(const [x,z,rim] of [[1903,1387,1921],[1941,1426,1966]]){
  const bike=await page.evaluate(({x,z})=>(window as any).__game.missionForProfiling().vehicles.create(481,{x,y:-z,z:-100},270),{x,z});
  await page.waitForFunction(b=>(window as any).__game.missionForProfiling().vehicles.entity(b)?.body.isEnabled(),bike);
  await page.evaluate(b=>(window as any).__game.missionForProfiling().runtime.world.warpPedIntoCar(1,b),bike);
  await page.waitForFunction(b=>(window as any).__game.missionForProfiling().runtime.world.pedVehicle(1)===b,bike);
  await page.keyboard.down('KeyW');
  const run=await page.evaluate(async(rim)=>{
   const g=(window as any).__game,start=g.gameTimeMs(),b=g.fleet().occupiedBike;
   // The two starts are staged on the floor. From here only the held
   // accelerator can get the rider up the bank and onto the pavement.
   const step=b.stepUp;
   let largestLift=0,landed=false;
   b.stepUp=(...args:unknown[])=>{
    const old=b.body.translation().y;
    const raised=step.apply(b,args);
    largestLift=Math.max(largestLift,b.body.translation().y-old);
    return raised;
   };
   try{
    while(g.gameTimeMs()-start<5000&&b.occupied){
     const p=b.body.translation(),v=b.body.linvel();
     if(p.x>rim&&p.y>12.8&&!b.airborne&&v.x>1&&Math.abs(v.y)<4){
      landed=true;break;
     }
     await new Promise(requestAnimationFrame);
    }
    return {largestLift,landed,occupied:b.occupied,x:b.body.translation().x};
   }finally{b.stepUp=step;}
  },rim);
  await page.keyboard.up('KeyW');
  expect(run.largestLift,JSON.stringify(run)).toBeLessThanOrEqual(.371);
  expect(run,JSON.stringify(run)).toMatchObject({landed:true,occupied:true});
  await page.evaluate(()=>(window as any).__game.missionForProfiling().runtime.world.setPedCoordinates(1,1914,-1389,10));
 }
});

async function mountAtBank(page:Page){
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await endStoryMission(page);
 await page.evaluate(()=>(window as any).__game.missionForProfiling().runtime.world.setPedCoordinates(1,1914,-1389,10));
 await page.waitForFunction(()=>{
  const g=(window as any).__game;
  return Math.abs(g.sim.player.position.x-1914)<1&&g.sim.player.grounded;
 });
 // The north side of the first bowl at 278 s in the cross-ride trace.
 const id=await page.evaluate(()=>(window as any).__game.missionForProfiling().vehicles.create(481,{x:1913.25,y:-1381.24,z:-100},270));
 await page.waitForFunction(id=>(window as any).__game.missionForProfiling().vehicles.entity(id)?.body.isEnabled(),id);
 await page.evaluate(id=>(window as any).__game.missionForProfiling().runtime.world.warpPedIntoCar(1,id),id);
 await page.waitForFunction(id=>(window as any).__game.missionForProfiling().runtime.world.pedVehicle(1)===id,id);
}

test('a stalled rider can back up from the curved north bank and ride out',async({page})=>{
 test.setTimeout(90000);
 await mountAtBank(page);
 // Replay controls at physics boundaries so host load cannot change the
 // turning angle. Leave wheel contacts, sprint energy and gravity live.
 const run=await page.evaluate(async()=>{
  const bike=(window as any).__game.fleet().occupiedBike;
  const before=bike.beforeStep;
  // At 60 Hz turn for one second, reverse for 3.7 seconds, then
  // accelerate straight with seven sprint taps about 180 ms apart.
  const turnEnd=60,launch=turnEnd+222;
  let step=0,landed=false;
  let bank:{x:number}|undefined,floor:{x:number}|undefined;
  bike.beforeStep=function(dt:number,input:object,...args:unknown[]){
   if(step===turnEnd)bank=bike.body.translation();
   if(step===launch)floor=bike.body.translation();
   const reverse=step>=turnEnd&&step<launch;
   const tap=step>=launch&&step<launch+7*11&&(step-launch)%11===0;
   const steer=step<turnEnd?-1:0;
   step++;
   return before.call(this,dt,{...input,steer,brake:false,throttle:reverse?-1:1,
    pedals:{accelerate:+!reverse,reverse:+reverse},sprint:tap,sprintJustPressed:tap},...args);
  };
  try{
   while(step<650&&bike.occupied){
    const at=bike.body.translation();
    if(at.x>1921&&at.y>12.8&&!bike.airborne&&Math.abs(bike.body.linvel().y)<4){landed=true;break;}
    await new Promise(requestAnimationFrame);
   }
   return {bank,floor,exit:bike.body.translation(),mounted:bike.occupied,landed};
  }finally{bike.beforeStep=before;}
 });
 console.log('Bank recovery',JSON.stringify(run));
 expect(run.bank?.x).toBeCloseTo(1913,0);
 expect(run.floor?.x).toBeLessThan(1906);
 expect(run).toMatchObject({landed:true,mounted:true});
});

// Two poses from touch rides at the north rim, where the frame rested
// on the lip and the centre probe missed the road under the rear wheel.
for(const pose of [
 {name:'pedal over the rim',reverse:0,
  position:{x:1918.79248046875,y:13.327958106994629,z:1380.9974365234375},
  rotation:{x:-.0663746223,y:.5476792455,z:-.0444407873,w:-.8328667283}},
 {name:'reverse off the lip and regain speed',reverse:80,
  position:{x:1918.699462890625,y:13.245259284973145,z:1381.986572265625},
  rotation:{x:-.2012601048,y:.4040532708,z:-.0926267356,w:-.8874996305}},
]){
 test('a BMX resting on its frame can '+pose.name,async({page})=>{
  test.setTimeout(90000);
  await mountAtBank(page);
  const run=await page.evaluate(async({position,rotation,reverse})=>{
   const bike=(window as any).__game.fleet().occupiedBike,before=bike.beforeStep;
   let step=0,firstRear=false,low=position.y,cleared=false;
   bike.beforeStep=function(dt:number,input:object,...args:unknown[]){
    if(!step){
     bike.place(position,rotation);
     firstRear=bike.wheelContacts().rear;
    }
    const p=bike.body.translation(),back=step<reverse;
    low=Math.min(low,p.y);
    if(p.x>1921&&p.y>12.8&&!bike.airborne&&Math.abs(bike.body.linvel().y)<4)cleared=true;
    step++;
    return before.call(this,dt,{...input,steer:0,brake:false,throttle:back?-1:1,
     pedals:{accelerate:+!back,reverse:+back}},...args);
   };
   try{
    while(step<420&&bike.occupied&&!cleared)await new Promise(requestAnimationFrame);
    return {firstRear,low,cleared,step,mounted:bike.occupied,at:bike.body.translation()};
   }finally{bike.beforeStep=before;}
  },pose);
  console.log('Rim recovery',JSON.stringify(run));
  expect(run).toMatchObject({mounted:true,firstRear:true,cleared:true});
  if(pose.reverse)expect(run.low).toBeLessThan(10.5);
  else expect(run.low).toBeGreaterThan(12.8);
 });
}
