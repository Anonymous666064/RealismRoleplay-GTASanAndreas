import {test,expect} from '@playwright/test';
import {readFileSync} from 'node:fs';
import {decodeScmInstructions,readScmHeader} from '../../src/assets/scm';
import {endStoryMission} from './freeRoam';
/** CGameLogic's trip skip: SET_UP_SKIP offers it; in a car the HUD shows the skip icon and "Trip Skip" (CHud::DrawTripSkip);
 * CONVERSATION_YES (the D-pad right, Y on the PC) fades out, and three seconds on the car is set down at the skip's
 * point, "Later that day..." (SKIP) in the bottom-right style. */
test('a trip skip takes the player’s car to the point the script set up',async({page})=>{
 test.setTimeout(240000);
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await page.waitForFunction(()=>(window as any).__game?.state()?.player?.grounded===true,undefined,{timeout:60000});
 await expect.poll(async()=>await page.evaluate(()=>(window as any).__game.missionForProfiling()?.snapshot()?.started??false),{timeout:60000}).toBe(true);
 await endStoryMission(page);
 const car=await page.evaluate(()=>{const g=(window as any).__game,p=g.state().player.position;return g.missionForProfiling().vehicles.create(400,{x:p.x+6,y:-p.z+7,z:p.y},90);});
 await page.waitForFunction(car=>!!(window as any).__game.missionForProfiling().vehicles.entity(car),car,{timeout:45000});
 await page.evaluate(car=>(window as any).__game.missionForProfiling().runtime.world.warpPedIntoCar(1,car),car);
 await expect.poll(()=>page.evaluate(()=>!!(window as any).__game.state().nativeCar?.occupied||!!(window as any).__game.state().fleet?.occupied),{timeout:20000}).toBe(true);
 // Grove Street's own road, well away west: 250 units along it.
 const target=await page.evaluate(()=>{const g=(window as any).__game,p=g.state().player.position,w=g.missionForProfiling().runtime.world;
  const node=w.nthClosestVehicleNode(p.x-250,-p.z,p.y,1);w.setUpSkip(node.x,node.y,node.z,90);return node;});
 await expect(page.locator('.trip-skip')).toBeVisible({timeout:10000});
 await expect(page.locator('.trip-skip span')).toHaveText(/trip skip/i);
 // Held a while: the headless page runs few frames a second, and the edge is read a frame after the pad sees the key.
 await page.keyboard.down('KeyY');await page.waitForTimeout(1500);await page.keyboard.up('KeyY');
 await expect.poll(()=>page.evaluate(()=>(window as any).__game.missionForProfiling().runtime.game.messages.big[1][0]?.key??null),{timeout:10000}).toBe('SKIP');
 await expect.poll(()=>page.evaluate(({car,target})=>{const q=(window as any).__game.missionForProfiling().vehicles.positionOf(car);return Math.hypot(q.x-target.x,q.y-target.y);},{car,target}),{timeout:30000}).toBeLessThan(6);
 await expect(page.locator('.trip-skip')).toBeHidden();
 expect(errors).toEqual([]);
});

for(const {model,name} of [{model:461,name:'motorcycle'},{model:481,name:'BMX'},{model:471,name:'quad'}]){
 test(`a trip skip launches a ${name} on the authored road beneath an upper deck`,async({page})=>{
  test.setTimeout(90000);
  const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
  await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click();
  await endStoryMission(page);
  const {handle,expected}=await page.evaluate(async model=>{
   const g=(window as any).__game,m=g.missionForProfiling(),world=m.runtime.world,physics=g.sim.world,R=g.RAPIER;
   const p=world.pedPosition(1),handle=world.createCar(model,p.x+5,p.y+5,p.z);
   await m.vehicles.whenSettled(handle);
   const bike=m.vehicles.entity(handle),body=bike.body;
   world.warpPedIntoCar(1,handle);
   // Heading 90 faces -X. The player's destination is on a 12% grade with a separate level above the probe range.
   const target={x:p.x-46,y:60,z:-p.y},grade=.12,angle=Math.atan(grade);
   physics.createCollider(R.ColliderDesc.cuboid(58,.5,8)
    .setTranslation(target.x,target.y-.5/Math.cos(angle),target.z)
    .setRotation({x:0,y:0,z:-Math.sin(angle/2),w:Math.cos(angle/2)}));
   physics.createCollider(R.ColliderDesc.cuboid(12,.5,8).setTranslation(target.x,target.y+9,target.z));
   physics.createCollider(R.ColliderDesc.cuboid(12,.5,8).setTranslation(target.x,target.y+3,target.z).setSensor(true));
   const {assets}=bike,halfway=(assets.collision.bounds.min[1]+assets.collision.bounds.max[1])/2;
   const front=assets.wheelFrames.front[0],rear=assets.wheelFrames.rear[0];
   const frontFrame=assets.model.frames[front].matrix,rearFrame=assets.model.frames[rear].matrix;
   const {suspensionUpperLimit:upper,suspensionLowerLimit:lower,suspensionForce:force}=assets.handling.values;
   const height=(hubZ:number,diameter:number)=>(upper-lower)*(1-1/(4*force))+diameter/2-(hubZ+upper);
   const frontHub=bike.quad?frontFrame[14]:bike.wheelSupports[0].center.z;
   const frontHeight=height(frontHub,assets.vehicle.frontWheelSize),rearHeight=height(rearFrame[14],assets.vehicle.rearWheelSize);
   const pitch=bike.quad?Math.atan(grade+(frontHeight-rearHeight)/(frontFrame[13]-rearFrame[13])):angle;
   const arrivalX=bike.quad?target.x:target.x-halfway;
   const arrivalY=target.y+(bike.quad?(frontHeight*(-rearFrame[13])+rearHeight*frontFrame[13])/(frontFrame[13]-rearFrame[13]):frontHeight+grade*halfway);
   const setLinvel=body.setLinvel;
   let arrived:unknown;
   body.setLinvel=function(velocity:{x:number;y:number;z:number},wake:boolean){
    const at=this.translation();
    if(arrived===undefined&&Math.abs(at.x-target.x)<2&&Math.hypot(velocity.x,velocity.y,velocity.z)>19.9){
     const q=this.rotation();
     arrived={at,velocity:{...velocity},rightY:2*(q.x*q.y+q.w*q.z),fade:g.state().fadeAlpha};
    }
    return setLinvel.call(this,velocity,wake);
   };
   g.bikeTripSkip=()=>({arrived,health:bike.health,ride:world.pedVehicle(1),fade:g.state().fadeAlpha});
   world.setUpSkipForSpecificVehicle(target.x,-target.z,target.y+.85,90,handle);
   return {handle,expected:{x:arrivalX,y:arrivalY,z:target.z,vx:-20*Math.cos(pitch),vy:20*Math.sin(pitch)}};
  },model);
  await expect(page.locator('.trip-skip')).toBeVisible();
  await page.keyboard.down('KeyY');await page.waitForTimeout(850);await page.keyboard.up('KeyY');
  await expect.poll(()=>page.evaluate(()=>(window as any).__game.bikeTripSkip().arrived),{timeout:30000}).toBeTruthy();
  const {arrived}=await page.evaluate(()=>(window as any).__game.bikeTripSkip());
  expect(arrived.fade).toBe(255);
  expect(arrived.at.x).toBeCloseTo(expected.x,2);
  expect(arrived.at.y).toBeCloseTo(expected.y,2);
  expect(arrived.at.z).toBeCloseTo(expected.z,2);
  expect(arrived.velocity.x).toBeCloseTo(expected.vx,2);
  expect(arrived.velocity.y).toBeCloseTo(expected.vy,2);
  expect(arrived.velocity.z).toBeCloseTo(0,2);
  expect(arrived.rightY).toBeCloseTo(0,4);
  await expect.poll(()=>page.evaluate(()=>{const {health,ride,fade}=(window as any).__game.bikeTripSkip();return {health,ride,fade};}),{timeout:12000})
   .toEqual({health:1000,ride:handle,fade:0});
  expect(errors).toEqual([]);
 });
}

test('MANSON5 loads the destination before moving the buggy and its passenger',async({page})=>{
 test.setTimeout(90000);
 const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 const bytes=new Uint8Array(readFileSync('public/play/world/files/scripts/main.scm'));
 const missionId=105,{start,end}=readScmHeader(bytes).missions[missionId];
 const commands=decodeScmInstructions(bytes,start,end),skip=commands.findIndex(command=>command.name==='SET_UP_SKIP');
 const retry=commands.slice(0,skip).reverse().find(command=>command.name==='IS_INT_VAR_EQUAL_TO_NUMBER'&&command.parameters[1].value===1)!;
 const passenger=commands.find(command=>command.name==='CREATE_CHAR')!.parameters.at(-1)!;
 const [x,y,z]=commands[skip].parameters.map(parameter=>Number(parameter.value));
 const target={x,y,z};
 await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click();
 await endStoryMission(page);
 await page.evaluate(({missionId,retryFlag})=>{
  const r=(window as any).__game.missionForProfiling().runtime;
  r.globals.setInt32(retryFlag,1,true);r.loadAndLaunchMission(missionId);
 },{missionId,retryFlag:Number(retry.parameters[0].value)});
 await page.waitForFunction(()=>{
  const g=(window as any).__game,m=g.missionForProfiling();
  if(m.runtime.game.cutscene.running)g.skipCutscene();
  return m.playerControl&&g.state().fadeAlpha===0&&m.vehicles.handles.some((h:number)=>m.vehicles.entity(h)?.modelId===424);
 });
 await page.keyboard.down('KeyF');await page.waitForTimeout(180);await page.keyboard.up('KeyF');
 await expect(page.locator('.trip-skip')).toBeVisible({timeout:18000});
 const before=await page.evaluate(({target,passengerLocal})=>{
  const g=(window as any).__game,m=g.missionForProfiling(),r=m.runtime,world=r.world;
  const slot=r.active.find((s:any)=>s.thread.name==='MANSON5'),passenger=slot.thread.locals.getInt32(passengerLocal*4,true);
  const ride=world.pedVehicle(1),car=m.vehicles.entity(ride),body=car.car.body,move=body.setTranslation;
  const physics=g.sim.world,castRay=physics.castRay,launch=body.setLinvel;
  const collisionReady=()=>g.sim.collisionLoaded(target.x,-target.y);
  let readyOnArrival:boolean|undefined,roadHit=false,roadHitBeforeLaunch:boolean|undefined;
  body.setTranslation=function(position:{x:number;y:number;z:number},wake:boolean){
   if(readyOnArrival===undefined&&Math.hypot(position.x-target.x,position.z+target.y)<2)readyOnArrival=collisionReady();
   return move.call(this,position,wake);
  };
  physics.castRay=function(ray:{origin:{x:number;y:number;z:number}},length:number,...args:unknown[]){
   const hit=castRay.call(this,ray,length,...args);
   if(readyOnArrival&&roadHitBeforeLaunch===undefined&&length===5&&Math.hypot(ray.origin.x-target.x,ray.origin.z+target.y)<4&&hit)roadHit=true;
   return hit;
  };
  body.setLinvel=function(velocity:{x:number;y:number;z:number},wake:boolean){
   if(readyOnArrival&&roadHitBeforeLaunch===undefined&&Math.hypot(velocity.x,velocity.y,velocity.z)>19.9)roadHitBeforeLaunch=roadHit;
   return launch.call(this,velocity,wake);
  };
  g.tripSkipReplay=()=>({readyOnArrival,roadHitBeforeLaunch,carHealth:car.health,ride:world.pedVehicle(1),passengerRide:world.pedVehicle(passenger),fade:g.state().fadeAlpha});
  return {ride,passengerRide:world.pedVehicle(passenger),collisionReady:collisionReady()};
 },{target,passengerLocal:Number(passenger.value)});
 expect(before.ride).toBeGreaterThan(0);
 expect(before.passengerRide).toBe(before.ride);
 expect(before.collisionReady).toBe(false);
 await page.keyboard.down('KeyY');await page.waitForTimeout(850);await page.keyboard.up('KeyY');
 await expect.poll(()=>page.evaluate(()=>(window as any).__game.tripSkipReplay()),{timeout:30000})
  .toEqual({readyOnArrival:true,roadHitBeforeLaunch:true,carHealth:1000,ride:before.ride,passengerRide:before.ride,fade:0});
 expect(errors).toEqual([]);
});

test('a passenger can take a named trip skip and the vehicle reference clears when deleted',async({page})=>{
 test.setTimeout(90000);
 const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click();
 await endStoryMission(page);
 const {car,other,target}=await page.evaluate(async()=>{
  const g=(window as any).__game,m=g.missionForProfiling(),w=m.runtime.world,p=w.pedPosition(1);
  const car=w.createCar(466,p.x+7,p.y+7,p.z),other=w.createCar(492,p.x+15,p.y+7,p.z);
  await Promise.all([m.vehicles.whenSettled(car),m.vehicles.whenSettled(other)]);
  w.warpPedIntoCarAsPassenger(1,car,0);
  const target=w.nthClosestVehicleNode(p.x-250,p.y,p.z,1);
  w.setUpSkipForSpecificVehicle(target.x,target.y,target.z,90,other);
  return {car,other,target};
 });
 await page.waitForFunction(()=>(window as any).__game.state().fadeAlpha===0);
 await expect(page.locator('.trip-skip')).toBeHidden();
 await page.evaluate(other=>(window as any).__game.missionForProfiling().runtime.world.deleteVehicle(other),other);
 await expect(page.locator('.trip-skip')).toBeVisible();
 await page.evaluate(point=>(window as any).__game.missionForProfiling().runtime.world.setUpSkipForSpecificVehicle(point.x,point.y,point.z,90,-1),target);
 await expect(page.locator('.trip-skip')).toBeVisible();
 await page.evaluate(({car,target})=>(window as any).__game.missionForProfiling().runtime.world.setUpSkipForSpecificVehicle(target.x,target.y,target.z,90,car),{car,target});
 await page.keyboard.down('KeyY');await page.waitForTimeout(850);await page.keyboard.up('KeyY');
 await expect.poll(()=>page.evaluate(({car,target})=>{
  const g=(window as any).__game,m=g.missionForProfiling(),p=m.vehicles.positionOf(car);
  return m.runtime.world.pedVehicle(1)===car&&Math.hypot(p.x-target.x,p.y-target.y)<15;
 },{car,target}),{timeout:30000}).toBe(true);
 expect(errors).toEqual([]);
});

test('SMOKE1 boards the last passenger before the mission fades in from its trip skip',async({page})=>{
 test.setTimeout(90000);
 const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 const bytes=new Uint8Array(readFileSync('public/play/world/files/scripts/main.scm'));
 const missionId=27,{start,end}=readScmHeader(bytes).missions[missionId];
 const commands=decodeScmInstructions(bytes,start,end),skip=commands.findIndex(command=>command.name==='SET_UP_SKIP_FOR_VEHICLE_FINISHED_BY_SCRIPT');
 const retry=commands.slice(0,skip).reverse().find(command=>command.name==='IS_INT_VAR_EQUAL_TO_NUMBER'&&command.parameters[1].value===2)!;
 const [x,y,z]=commands[skip].parameters.map(parameter=>Number(parameter.value));
 await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click();
 await endStoryMission(page);
 await page.evaluate(({missionId,retryFlag,x,y,z})=>{
  const g=(window as any).__game,m=g.missionForProfiling(),r=m.runtime,w=r.world;
  const supportBefore=g.state().following.supportOverrides;
  const setup=w.setUpSkipForVehicleFinishedByScript,waiting=w.isSkipWaitingForScriptToFadeIn;
  const warp=w.warpPedIntoCarAsPassenger,fade=w.fade;
  const events:{action:string;value?:number}[]=[];
  let car:number|undefined,passenger:number|undefined,ready=false;
  w.setUpSkipForVehicleFinishedByScript=function(px:number,py:number,pz:number,heading:number,vehicle:number){
   setup.call(this,px,py,pz,heading,vehicle);
   if(px===x&&py===y&&pz===z)car=vehicle;
  };
  w.isSkipWaitingForScriptToFadeIn=function(){
   const result=waiting.call(this);
   if(result){ready=g.sim.collisionLoaded(x,-y);events.push({action:'arrive',value:g.state().fadeAlpha});}
   return result;
  };
  w.warpPedIntoCarAsPassenger=function(handle:number,vehicle:number,seat:number){
   warp.call(this,handle,vehicle,seat);
   if(events.length&&vehicle===car){passenger=handle;events.push({action:'board'});}
  };
  w.fade=function(duration:number,direction:number,...rest:unknown[]){
   if(events.length&&direction===1)events.push({action:'fade',value:duration});
   return fade.call(this,duration,direction,...rest);
  };
  g.scriptTripSkip=()=>({offered:car!==undefined,ready,events,overrides:g.state().following.supportOverrides-supportBefore,visiblyPlaying:g.state().fadeAlpha===0&&m.playerControl,
   passengerAboard:passenger!==undefined&&w.pedVehicle(passenger)===car&&w.pedVehicle(1)===car});
  r.globals.setInt32(retryFlag,2,true);r.loadAndLaunchMission(missionId);
 },{missionId,retryFlag:Number(retry.parameters[0].value),x,y,z});
 await page.waitForFunction(()=>{
  const g=(window as any).__game;
  if(g.missionForProfiling().runtime.game.cutscene.running)g.skipCutscene();
  return g.scriptTripSkip().offered;
 });
 await expect(page.locator('.trip-skip')).toBeVisible();
 await page.keyboard.down('KeyY');await page.waitForTimeout(850);await page.keyboard.up('KeyY');
 await expect.poll(()=>page.evaluate(()=>(window as any).__game.scriptTripSkip()),{timeout:30000})
  .toEqual({offered:true,ready:true,overrides:0,events:[{action:'arrive',value:255},{action:'board'},{action:'fade',value:1000}],visiblyPlaying:true,passengerAboard:true});
 expect(errors).toEqual([]);
});

test('CASIN10 leaves an after-mission skip for a swimmer and returns the player to dry ground',async({page})=>{
 test.setTimeout(120000);
 const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 const bytes=new Uint8Array(readFileSync('public/play/world/files/scripts/main.scm'));
 const missionId=92,{start,end}=readScmHeader(bytes).missions[missionId];
 const commands=decodeScmInstructions(bytes,start,end);
 const skipIndex=commands.findIndex(command=>command.name==='SET_UP_SKIP_AFTER_MISSION');
 const inWater=commands[skipIndex-2];
 const waterCarLocal=Number(inWater.parameters[0].value);
 const failure=commands.slice(0,skipIndex).reverse().find(command=>command.name==='PRINT_BIG'&&command.parameters[0].value==='M_FAIL')!;
 const failureCall=commands.find(command=>command.name==='GOSUB'&&command.parameters[0].value===start-failure.offset)!;
 const [x,y,z]=commands[skipIndex].parameters.map(parameter=>Number(parameter.value));
 await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click();
 await endStoryMission(page);
 await page.evaluate(()=>(window as any).__game.missionForProfiling().runtime.world.setPedCoordinatesNoOffset(1,2600,-2600,-4));
 await page.waitForFunction(()=>{
  const g=(window as any).__game,s=g.state();
  return !s.terrainHold&&s.following.pending===null&&g.sim.player.swimming&&s.fadeAlpha===0;
 },undefined,{timeout:60000});
 const before=await page.evaluate(async({missionId,failureOffset,waterCarLocal,x,y,z})=>{
  const g=(window as any).__game,m=g.missionForProfiling(),r=m.runtime,w=r.world,sim=g.sim,R=g.RAPIER;
  const p=w.pedPosition(1),car=w.createCar(405,p.x-16,p.y,p.z);
  await m.vehicles.whenSettled(car);
  // A sensor high over the casino parking lot must never serve as the landing surface.
  sim.world.createCollider(R.ColliderDesc.cuboid(4,.5,4).setTranslation(x,z+20,-y).setSensor(true));
  const setTranslation=sim.playerBody.setTranslation,castRay=sim.world.castRay,flush=sim.flushPlayerTasks;
  const ready=()=>sim.collisionLoaded(x,-y);
  let groundQuery:unknown,arrival:unknown,departureHeading:number|undefined;
  sim.world.castRay=function(ray:{origin:{x:number;y:number;z:number}},length:number,...args:unknown[]){
   const hit=castRay.call(this,ray,length,...args);
   if(!arrival&&length>=150&&Math.hypot(ray.origin.x-x,ray.origin.z+y)<.001)
    groundQuery={top:ray.origin.y,length,ground:hit?ray.origin.y-hit.timeOfImpact:undefined};
   return hit;
  };
  sim.flushPlayerTasks=function(){
   if(!arrival&&sim.player.swimming)departureHeading=sim.player.heading;
   return flush.call(this);
  };
  sim.playerBody.setTranslation=function(position:{x:number;y:number;z:number},wake:boolean){
   if(!arrival&&Math.hypot(position.x-x,position.z+y)<.001){
    const p=sim.player;
    arrival={position:{...position},feet:p.position.y,ready:ready(),fade:g.state().fadeAlpha,swimming:p.swimming,
     swimPitch:p.swimPitch,swimVelY:p.swimVelY,verticalSpeed:p.verticalSpeed,heading:p.heading,departureHeading,query:groundQuery};
   }
   return setTranslation.call(this,position,wake);
  };
  g.swimTripSkip=()=>({arrival,swimming:sim.player.swimming,grounded:sim.player.grounded,fade:g.state().fadeAlpha,
   missionFinished:r.game.missionFinished,missionRunning:r.game.alreadyRunningAMissionScript,gaveUp:m.snapshot().gaveUp.filter((error:any)=>error.thread==='CASIN10')});
  r.loadAndLaunchMission(missionId);
  // Play the original failure subroutine and its cleanup from the mission wrapper.
  const thread=r.active.find((slot:any)=>slot.thread.base>0).thread;
  thread.name='CASIN10';thread.ip=thread.base+failureOffset;thread.locals.setInt32(waterCarLocal*4,car,true);
  return {ready:ready()};
 },{missionId,failureOffset:failureCall.offset-start,waterCarLocal,x,y,z});
 expect(before.ready).toBe(false);
 await expect(page.locator('.trip-skip')).toBeVisible({timeout:15000});
 await page.keyboard.down('KeyY');await page.waitForTimeout(850);await page.keyboard.up('KeyY');
 await expect.poll(()=>page.evaluate(()=>(window as any).__game.swimTripSkip().arrival),{timeout:45000}).toBeTruthy();
 const {arrival}=await page.evaluate(()=>(window as any).__game.swimTripSkip());
 expect(arrival).toMatchObject({ready:true,fade:255,swimming:false,swimPitch:0,swimVelY:0,verticalSpeed:0,query:{top:1000,length:2000}});
 expect(arrival.query.ground).toBeCloseTo(z,0);
 expect(arrival.feet).toBeCloseTo(arrival.query.ground,4);
 expect(arrival.position.y).toBeCloseTo(arrival.query.ground+.9,4);
 expect(arrival.heading).toBeCloseTo(arrival.departureHeading,4);
 await expect.poll(()=>page.evaluate(()=>{
  const {arrival,...state}=(window as any).__game.swimTripSkip();return state;
 }),{timeout:15000}).toEqual({fade:0,swimming:false,grounded:true,missionFinished:true,missionRunning:false,gaveUp:[]});
 expect(errors).toEqual([]);
});
