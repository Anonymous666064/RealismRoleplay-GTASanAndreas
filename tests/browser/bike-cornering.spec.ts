import {expect,test} from '@playwright/test';

test('ground lean follows tyre correction, with separate airborne, damaged tyre and stopped rider responses',async({page})=>{
 await page.goto('/models.html');
 const rows=await page.evaluate(async()=>{
  const [{openStaticWorld},{openStaticWorldVehicles},{loadFixedWorldBike},{WorldBike},{Simulation},{THREE,RAPIER},{VehicleAnimationLibrary}]=await Promise.all([
   '/src/assets/staticWorldArchive.ts','/src/assets/staticWorldVehicles.ts','/src/assets/fixedWorldBike.ts',
   '/src/simulation/WorldBike.ts','/src/simulation/Simulation.ts','/tests/fixtures/native-render-dependencies.ts','/src/assets/vehicleAnimations.ts',
  ].map(p=>import(p)));
  await RAPIER.init();
  const catalog=await openStaticWorldVehicles(await openStaticWorld(new URL('/play/world/',location.href).href));
  const clips=new VehicleAnimationLibrary(new URL('/play/world/',location.href).href);
  WorldBike.riderClipSeconds=(block:string,clip:string)=>clips.peek(block,clip)?.duration;
  const results=[];
  for(const modelId of [481,509,510,461]){
   const assets=await loadFixedWorldBike(catalog,{modelId,primaryColor:-1,secondaryColor:-1});
   await clips.block(assets.vehicle.animation);
   const sim=new Simulation(),scene=new THREE.Scene();
   sim.player.position={x:5,y:1,z:0};
   sim.world.createCollider(RAPIER.ColliderDesc.cuboid(40,.25,40).setTranslation(0,-.25,0));
   const bike=new WorldBike(sim,scene,assets,{x:0,y:1,z:0},0);
   try{
    const dt=1/60;
    const step=(steer:number)=>{
     bike.beforeStep(dt,{steer,throttle:0,brake:false});
     sim.world.step();bike.afterStep();bike.update(1);
    };
    for(let i=0;i<60;i++)step(0);
    bike.finishEnter();
    const y=bike.body.translation().y;
    // Each sample starts upright, before the first integration of the turn.
    // No steering + initial left drift requires a rightward tyre impulse.
    const sample=(x:number,steer:number,air:boolean,front=false,rear=false)=>{
     bike.place({x:0,y:y+(air?5:0),z:0},{x:0,y:0,z:0,w:1});
     bike.body.setLinvel({x,y:0,z:-15},true);
     bike.body.setAngvel({x:0,y:0,z:0},true);
     bike.rawSteer=bike.steer=bike.lean=0;
     bike.audio.burst[0]=front;bike.audio.burst[1]=rear;
     bike.beforeStep(dt,{steer,throttle:0,brake:false});
     return {lean:bike.lean,raw:bike.rawSteer,delta:bike.body.linvel().x-x,contacts:bike.wheelContacts()};
    };
    const straight=sample(0,1,false),left=sample(2,0,false),right=sample(-2,0,false);
    const flatFront=sample(-2,0,false,true),flatRear=sample(-2,0,false,false,true);
    const air=sample(0,1,true);
    bike.body.setTranslation({x:0,y,z:0},true);
    bike.body.setLinvel({x:0,y:0,z:0},true);bike.body.setAngvel({x:0,y:0,z:0},true);
    bike.rawSteer=bike.steer=bike.lean=0;
    for(let i=0;i<160;i++)step(0);
    const still=(bike.bicycleRider??bike.riderAnimation)?.associations.find((a:any)=>a.identifier===195)?.amount;
    results.push({modelId,straight,left,right,flatFront,flatRear,air,still,rest:bike.lean,
     max:assets.bike.maxLean,decay:assets.bike.desLean});
   }finally{bike.dispose();sim.dispose();}
  }
  WorldBike.riderClipSeconds=undefined;
  return results;
 });
 console.log('Bike bank',JSON.stringify(rows));
 for(const r of rows){
  const weight=1-r.decay**(50/60),max=r.max*Math.PI/180;
  expect(r.straight.contacts).toEqual({front:true,rear:true});
  expect(r.straight.raw).toBeGreaterThan(0);
  if(r.modelId===461){
   expect(r.left.lean).toBeLessThan(0);expect(r.right.lean).toBeGreaterThan(0);
   continue;
  }
  // A steered front wheel now provides lateral force on the first
  // loaded step. The resulting lean must match that measured impulse.
  expect.soft(r.straight.delta).toBeGreaterThan(0);
  expect.soft(r.straight.lean).toBeCloseTo(weight*Math.asin(Math.min(Math.sin(max),r.straight.delta/(20/60))),5);
  expect.soft(r.left.lean).toBeCloseTo(-weight*max,6);
  expect.soft(r.right.lean).toBeCloseTo(weight*max,6);
  expect.soft(r.flatFront.lean).toBeCloseTo(weight*Math.asin(.4*Math.sin(max)),6);
  expect.soft(r.flatRear.lean).toBeCloseTo(r.right.lean,6);
  expect(r.air.contacts).toEqual({front:false,rear:false});
  expect.soft(r.air.lean).toBeCloseTo(weight*Math.asin(.5*r.air.raw),6);
  expect.soft(r.still).toBeCloseTo(1,4);
  expect.soft(r.rest).toBeCloseTo(-Math.PI/18,3);
 }
});

test('ordinary riding respects each axle at the end of a ledge, without a lean command',async({page})=>{
 await page.goto('/models.html');
 const rows=await page.evaluate(async()=>{
  const [{openStaticWorld},{openStaticWorldVehicles},{loadFixedWorldBike},{WorldBike},{Simulation},{THREE,RAPIER}]=await Promise.all([
   '/src/assets/staticWorldArchive.ts','/src/assets/staticWorldVehicles.ts','/src/assets/fixedWorldBike.ts',
   '/src/simulation/WorldBike.ts','/src/simulation/Simulation.ts','/tests/fixtures/native-render-dependencies.ts',
  ].map(p=>import(p)));
  await RAPIER.init();
  const catalog=await openStaticWorldVehicles(await openStaticWorld(new URL('/play/world/',location.href).href));
  const results=[];
  for(const modelId of [481,509,510]){
   const assets=await loadFixedWorldBike(catalog,{modelId,primaryColor:-1,secondaryColor:-1});
   const sim=new Simulation(),scene=new THREE.Scene();
   sim.player.position={x:5,y:1,z:3};
   // A lower floor keeps the terrain loaded even beyond the ledge.
   sim.world.createCollider(RAPIER.ColliderDesc.cuboid(30,.25,30).setTranslation(0,-6,0));
   // Level platforms ending under the frame between the two axles.
   for(const [x,z] of [[0,0],[6,-4],[12,4]]){
    sim.world.createCollider(RAPIER.ColliderDesc.cuboid(2,.25,4).setTranslation(x,-.25,z));
   }
   const bike=new WorldBike(sim,scene,assets,{x:0,y:1,z:0},0);
   try{
    for(let i=0;i<60;i++){bike.beforeStep(1/60);sim.world.step();bike.afterStep();}
    bike.finishEnter();
    const y=bike.body.translation().y;
    const sample=(x:number,throttle:number,steer=0,brake=false)=>{
     bike.place({x,y,z:0},{x:0,y:0,z:0,w:1});
     bike.body.setLinvel({x:0,y:0,z:-8},true);
     bike.body.setAngvel({x:0,y:0,z:0},true);
     bike.rawSteer=bike.steer=bike.lean=bike.pedalCoefficient=0;
     bike.beforeStep(1/60,{throttle,steer,brake});
     return {v:-bike.body.linvel().z,yaw:bike.body.angvel().y,contacts:bike.wheelContacts()};
    };
    const axle=(x:number)=>({coast:sample(x,0),drive:sample(x,1),pedal:sample(x,-1),hand:sample(x,0,0,true),turn:sample(x,0,1)});
    const both=axle(0),front=axle(6),rear=axle(12),air=axle(18);
    const locked=sample(0,1,0,true);
    const lockedState=bike.tyreStates[1];
    bike.place({x:0,y,z:0},{x:0,y:0,z:0,w:1});
    const placedState={state:bike.tyreStates[1],wheel:bike.audio.states[1]};
    const stopped=(hand:boolean)=>{
     bike.place({x:0,y,z:0},{x:0,y:0,z:0,w:1});
     bike.body.setLinvel({x:0,y:0,z:0},true);bike.body.setAngvel({x:0,y:0,z:0},true);
     bike.rawSteer=bike.steer=bike.lean=bike.pedalCoefficient=0;
     bike.beforeStep(1/60,{throttle:1,steer:0,brake:hand});
     return {speed:-bike.body.linvel().z,boost:bike.playerBoost};
    };
    const fromRest=stopped(false),held=stopped(true);
    // A small nose-up pitch over the same ledge. Keep every force along
    // the centre line. The extra wheelie roll must clear on release.
    bike.body.setTranslation({x:12,y:y+.05,z:0},true);
    bike.body.setRotation({x:Math.sin(.04),y:0,z:0,w:Math.cos(.04)},true);
    bike.body.setLinvel({x:0,y:0,z:-8},true);
    bike.body.setAngvel({x:0,y:0,z:0},true);
    bike.rawSteer=bike.steer=bike.lean=0;
    bike.beforeStep(1/60,{throttle:0,steer:1,brake:false});
    const wheelie={lean:bike.lean-bike.filteredLean,angle:bike.steer*assets.handling.values.steeringLock*Math.PI/180,contacts:bike.wheelContacts()};
    bike.rawSteer=0;
    bike.beforeStep(1/60,{throttle:0,steer:0,brake:false});
    results.push({modelId,both,front,rear,air,locked,lockedState,placedState,fromRest,held,wheelie,released:bike.lean-bike.filteredLean});
   }finally{bike.dispose();sim.dispose();}
  }
  return results;
 });
 console.log('Bike ledge',JSON.stringify(rows));
 for(const {front,rear,air,both,locked,lockedState,placedState,fromRest,held,wheelie,released} of rows){
  // Each axle coasts at 0.9 * 0.6 / (mass + 200) per game frame above
  // 5 m/s. This sample advances one of two 60 Hz physics substeps.
  expect.soft(air.coast.v-both.coast.v).toBeCloseTo(.09,4);
  expect.soft(air.coast.v-front.coast.v).toBeCloseTo(.045,4);
  // With an unloaded rear wheel the handbrake has no further effect.
  // On the ground the boost remains active, but the rear brake acts
  // on the pedal impulse before the frame is integrated.
  expect(held.boost).toBe(true);
  expect.soft(held.speed).toBeGreaterThan(0);
  expect.soft(held.speed).toBeLessThan(fromRest.speed*.5);
  expect(lockedState).toBe(3);
  expect(placedState).toEqual({state:0,wheel:'normal'});
  expect.soft(locked.v).toBeLessThan(air.coast.v);
  expect(wheelie.contacts).toEqual({front:false,rear:true});
  expect(wheelie.angle).toBeGreaterThan(0);
  expect.soft(wheelie.lean).toBeCloseTo(.1*50/60*wheelie.angle,6);
  expect.soft(released).toBeCloseTo(0,6);
  expect(front.drive.contacts).toEqual({front:true,rear:false});
  expect(rear.drive.contacts).toEqual({front:false,rear:true});
  expect(air.drive.contacts).toEqual({front:false,rear:false});
  expect(both.drive.v).toBeGreaterThan(air.drive.v);
  expect.soft(front.drive.v).toBeLessThanOrEqual(air.drive.v);
  expect.soft(rear.drive.v).toBeCloseTo(both.drive.v,5);
  expect.soft(front.pedal.v).toBeGreaterThan(both.pedal.v);
  expect.soft(rear.pedal.v).toBeGreaterThan(both.pedal.v);
  expect.soft(front.pedal.v+rear.pedal.v).toBeCloseTo(both.pedal.v+air.drive.v,4);
  expect.soft(front.hand.v).toBeCloseTo(front.coast.v,5);
  expect.soft(rear.hand.v).toBeLessThan(rear.coast.v);
  expect.soft(Math.abs(rear.turn.yaw)).toBeLessThan(.1);
  expect.soft(Math.abs(both.turn.yaw)).toBeGreaterThan(.1);
 }
});
