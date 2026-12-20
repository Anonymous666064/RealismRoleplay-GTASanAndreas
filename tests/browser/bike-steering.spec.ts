import {test,expect} from '@playwright/test';
import {writeFileSync} from 'node:fs';

test('all native motorcycle and bicycle forks steer about their vehicles.ide rake axes',async({page})=>{
 test.setTimeout(180000);const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));await page.goto('/models.html');
 const result=await page.evaluate(async()=>{
  const [{openStaticWorld},{openStaticWorldVehicles},{loadFixedWorldBike},{WorldBike},{Simulation},{THREE,RAPIER}]=await Promise.all(['/src/assets/staticWorldArchive.ts','/src/assets/staticWorldVehicles.ts','/src/assets/fixedWorldBike.ts','/src/simulation/WorldBike.ts','/src/simulation/Simulation.ts','/tests/fixtures/native-render-dependencies.ts'].map(p=>import(p)));
  await RAPIER.init();const catalog=await openStaticWorldVehicles(await openStaticWorld(new URL('/play/world/',location.href).href)),out:any[]=[];
  for(const id of [448,461,462,463,468,481,509,510,521,522,523,581,586]){
   const sim=new Simulation(),scene=new THREE.Scene();sim.world.createCollider(RAPIER.ColliderDesc.cuboid(100,.5,100).setTranslation(0,-.5,0));sim.player.position={x:5,y:1,z:0};
   const assets=await loadFixedWorldBike(catalog,{modelId:id,primaryColor:-1,secondaryColor:-1}),bike=new WorldBike(sim,scene,assets,{x:0,y:1.5,z:0},0);
   try{
    const forkIndex=assets.model.frames.findIndex((f:any)=>f.name==='forks_front'),wheelIndex=assets.wheelFrames.front[0];let fork:any,wheel:any;bike.root.traverse((f:any)=>{if(f.userData.nativeFrame===forkIndex)fork=f;if(f.userData.nativeFrame===wheelIndex)wheel=f;});
    if(!fork||!wheel)throw Error(`Missing native fork/wheel ${id}`);
    const tick=(steer=0)=>{bike.beforeStep(1/60,{throttle:0,steer,brake:false});sim.world.step();bike.afterStep();bike.update(1);};for(let i=0;i<40;i++)tick();bike.finishEnter();
    const neutral=[...fork.matrix.elements];for(let i=0;i<25;i++)tick(.8);
    const right=[...fork.matrix.elements],angle=bike.steer*assets.handling.values.steeringLock*Math.PI/180,rake=assets.vehicle.misc*Math.PI/180,q=new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,Math.sin(rake),-Math.cos(rake)),angle),expected=new THREE.Matrix4().makeRotationFromQuaternion(q);expected.setPosition(neutral[12],neutral[13],neutral[14]);
    tick(-.8);bike.update(.5);const half=[...fork.matrix.elements];bike.update(.5);const repeated=[...fork.matrix.elements];
    for(let i=0;i<25;i++)tick(-.8);const left=[...fork.matrix.elements];
    out.push({id,angle,neutral,right,left,expected:[...expected.elements],half,repeated,parent:wheel.parent===fork,sourcePosition:assets.model.frames[forkIndex].matrix.slice(12,15)});
   }finally{bike.dispose();sim.dispose();}
  }
  return out;
 });
 writeFileSync('artifacts/bike-steering.json',JSON.stringify({result,errors},null,2));
 for(const r of result){
  expect(r.parent).toBe(true);expect(r.angle).toBeGreaterThan(.05);
  expect(r.right[4],`${r.id} fork turns right`).toBeGreaterThan(.02);expect(r.left[4],`${r.id} fork turns left`).toBeLessThan(-.02);expect(r.right.slice(12,15)).toEqual(r.sourcePosition);
  r.right.forEach((v:number,i:number)=>expect(v).toBeCloseTo(r.expected[i],6));expect(r.half).toEqual(r.repeated);expect(r.half).not.toEqual(r.right);
  // Native SetUnity resets the imported resting orientation before applying the steering quaternion.
  expect(r.neutral.slice(0,12).map((v:number)=>v===0?0:v)).toEqual([1,0,0,0,0,1,0,0,0,0,1,0]);
 }
 expect(errors).toEqual([]);
});

test('pedal bikes limit the player’s steering at speed in both directions',async({page})=>{
 await page.goto('/models.html');
 const result=await page.evaluate(async()=>{
  const [{openStaticWorld},{openStaticWorldVehicles},{loadFixedWorldBike},{loadWorldRoadMaterials},{WorldBike},{Simulation},{THREE,RAPIER}]=await Promise.all([
   '/src/assets/staticWorldArchive.ts','/src/assets/staticWorldVehicles.ts','/src/assets/fixedWorldBike.ts','/src/assets/worldRoadMaterials.ts',
   '/src/simulation/WorldBike.ts','/src/simulation/Simulation.ts','/tests/fixtures/native-render-dependencies.ts',
  ].map(p=>import(p)));
  await RAPIER.init();
  const base=new URL('/play/world/',location.href).href;
  const [catalog,road]=await Promise.all([openStaticWorldVehicles(await openStaticWorld(base)),loadWorldRoadMaterials(base)]);
  const results=[];
  for(const modelId of [481,509,510]){
   const assets=await loadFixedWorldBike(catalog,{modelId,primaryColor:-1,secondaryColor:-1});
   for(const steer of [-1,1])for(const speed of [3,17]){
    const sim=new Simulation(),scene=new THREE.Scene();
    sim.world.createCollider(RAPIER.ColliderDesc.cuboid(30,.25,30).setTranslation(0,-.25,0));
    const bike=new WorldBike(sim,scene,assets,{x:0,y:1,z:0},0,road);
    try{
     const step=(steer:number)=>{
      bike.beforeStep(1/60,{throttle:0,steer,brake:false});
      sim.world.step();bike.afterStep();bike.update(1);
     };
     for(let i=0;i<45;i++)step(0);
     bike.finishEnter();
     // Start upright. The parked bike had been leaning on its left stand.
     bike.lean=0;
     bike.body.setLinvel({x:0,y:0,z:-speed},true);
     for(let i=0;i<7;i++)step(steer);
     results.push({modelId,speed,input:steer,steer:bike.steer,raw:bike.rawSteer,
      yaw:bike.body.angvel().y,slip:assets.bike.slipSteer,contacts:bike.wheelContacts()});
    }finally{bike.dispose();sim.dispose();}
   }
  }
  return results;
 });
 console.log('bicycle steering',JSON.stringify(result));
 for(const model of [481,509,510])for(const input of [-1,1]){
  const [slow,fast]=result.filter(row=>row.modelId===model&&row.input===input);
  expect(fast.contacts).toEqual({front:true,rear:true});
  expect(fast.slip).toBe(1);
  expect(fast.steer*input).toBeGreaterThan(0);
  expect(Math.abs(fast.steer)).toBeLessThan(Math.abs(slow.steer));
  expect(fast.yaw*input).toBeLessThan(0);
  expect(Math.abs(fast.yaw)).toBeLessThan(2.5);
  expect(slow.steer).toBeCloseTo(slow.raw,5);
 }
});

test('the rear suspension material limits motorcycle steering at speed',async({page})=>{
 await page.goto('/models.html');
 const result=await page.evaluate(async()=>{
  const [{openStaticWorld},{openStaticWorldVehicles},{loadFixedWorldBike},{loadWorldRoadMaterials},{WorldBike},{Simulation},{THREE,RAPIER}]=await Promise.all([
   '/src/assets/staticWorldArchive.ts','/src/assets/staticWorldVehicles.ts','/src/assets/fixedWorldBike.ts','/src/assets/worldRoadMaterials.ts',
   '/src/simulation/WorldBike.ts','/src/simulation/Simulation.ts','/tests/fixtures/native-render-dependencies.ts',
  ].map(p=>import(p)));
  await RAPIER.init();
  const base=new URL('/play/world/',location.href).href;
  const [catalog,road]=await Promise.all([openStaticWorldVehicles(await openStaticWorld(base)),loadWorldRoadMaterials(base)]);
  const assets=await loadFixedWorldBike(catalog,{modelId:461,primaryColor:-1,secondaryColor:-1});
  const results=[];
  for(const [front,rear,speed] of [[1,1,26],[6,1,26],[1,6,26],[1,1,5]]){
   const sim=new Simulation(),scene=new THREE.Scene(),sources=new Map();
   for(const [material,z,brightness] of [[front,-10,0x2c],[rear,10,0x60]]){
    const collider=sim.world.createCollider(RAPIER.ColliderDesc.cuboid(10,.25,10).setTranslation(0,-.25,z));
    sources.set(collider.handle,{source:{kind:'box',index:0,surface:{material,flags:0,brightness,light:0}}});
   }
   const bike=new WorldBike(sim,scene,assets,{x:0,y:1,z:0},0,road);
   try{
    for(let i=0;i<45;i++){bike.beforeStep(1/50,undefined,sources);sim.world.step();bike.afterStep();}
    bike.finishEnter();
    bike.body.setLinvel({x:0,y:0,z:-speed},true);
    const cast=sim.world.castRayAndGetNormal.bind(sim.world);
    let casts=0;
    sim.world.castRayAndGetNormal=(...args:Parameters<typeof cast>)=>{casts++;return cast(...args);};
    bike.beforeStep(1/50,{throttle:0,steer:1,brake:false},sources);
    bike.setLighting([1,1,1],1,0,undefined,[0,0,0]);
    results.push({steer:bike.steer,raw:bike.rawSteer,contacts:bike.wheelContacts(),casts,
     brightness:[bike.contactBrightness(0),bike.contactBrightness(1)],direct:bike.ambient.directMultiplier.value});
   }finally{bike.dispose();sim.dispose();}
  }
  return results;
 });
 const [road,looseFront,looseRear,slow]=result;
 for(const row of result){
  expect(row).toMatchObject({contacts:{front:true,rear:true},casts:4});
  expect(row.brightness[0]).toBeCloseTo(.2,7);expect(row.brightness[1]).toBeCloseTo(4/30,7);
  expect(row.direct).toBeCloseTo(.24,7);
 }
 expect(road.steer).toBeGreaterThan(0);
 expect(road.steer).toBeLessThan(road.raw);
 expect(looseFront.steer).toBeCloseTo(road.steer,6);
 expect(looseRear.steer).toBeCloseTo(road.steer/2,3);
 expect(slow.steer).toBeCloseTo(slow.raw,6);
});

test('motorcycle wheels distinguish rolling, lateral slip and rear handbrake lock',async({page})=>{
 await page.goto('/models.html');
 const result=await page.evaluate(async()=>{
  const [{openStaticWorld},{openStaticWorldVehicles},{loadFixedWorldBike},{WorldBike},{Simulation},{THREE,RAPIER}]=await Promise.all([
   '/src/assets/staticWorldArchive.ts','/src/assets/staticWorldVehicles.ts','/src/assets/fixedWorldBike.ts',
   '/src/simulation/WorldBike.ts','/src/simulation/Simulation.ts','/tests/fixtures/native-render-dependencies.ts',
  ].map(path=>import(path)));
  await RAPIER.init();
  const catalog=await openStaticWorldVehicles(await openStaticWorld(new URL('/play/world/',location.href).href));
  const assets=await loadFixedWorldBike(catalog,{modelId:461,primaryColor:-1,secondaryColor:-1});
  const sim=new Simulation(),scene=new THREE.Scene();
  sim.world.createCollider(RAPIER.ColliderDesc.cuboid(100,.25,100).setTranslation(0,-.25,0));
  const bike=new WorldBike(sim,scene,assets,{x:0,y:1,z:0},0);
  try{
   for(let i=0;i<45;i++){bike.beforeStep(1/50);sim.world.step();bike.afterStep();}
   bike.finishEnter();
   const sample=(lateral:number,brake:boolean)=>{
    bike.body.setLinvel({x:lateral,y:0,z:-15},true);bike.body.setAngvel({x:0,y:0,z:0},true);
    bike.beforeStep(1/50,{throttle:0,steer:0,brake});
    return [...bike.audio.states];
   };
   return {rolling:sample(0,false),handbrake:sample(0,true),slip:sample(10,false)};
  }finally{bike.dispose();sim.dispose();}
 });
 expect(result).toEqual({rolling:['normal','normal'],handbrake:['normal','fixed'],slip:['skidding','skidding']});
});

test('one motorcycle skidding cannot change another motorcycle’s grip',async({page})=>{
 await page.goto('/models.html');
 const result=await page.evaluate(async()=>{
  const [{openStaticWorld},{openStaticWorldVehicles},{loadFixedWorldBike},{WorldBike},{Simulation},{THREE,RAPIER}]=await Promise.all([
   '/src/assets/staticWorldArchive.ts','/src/assets/staticWorldVehicles.ts','/src/assets/fixedWorldBike.ts',
   '/src/simulation/WorldBike.ts','/src/simulation/Simulation.ts','/tests/fixtures/native-render-dependencies.ts',
  ].map(path=>import(path)));
  await RAPIER.init();
  const catalog=await openStaticWorldVehicles(await openStaticWorld(new URL('/play/world/',location.href).href));
  const assets=await loadFixedWorldBike(catalog,{modelId:461,primaryColor:-1,secondaryColor:-1});
  const sim=new Simulation(),scene=new THREE.Scene();
  sim.world.createCollider(RAPIER.ColliderDesc.cuboid(100,.25,100).setTranslation(0,-.25,0));
  const bike=new WorldBike(sim,scene,assets,{x:0,y:1,z:0},0);
  const other=new WorldBike(sim,scene,await loadFixedWorldBike(catalog,{modelId:461,primaryColor:-1,secondaryColor:-1}),{x:6,y:1,z:0},0);
  try{
   for(let i=0;i<45;i++){
    bike.beforeStep(1/50);other.beforeStep(1/50);sim.world.step();bike.afterStep();other.afterStep();
   }
   bike.finishEnter();
   other.autopilot={throttle:0,brake:0,steering:0};
   const p=bike.body.translation(),q=bike.body.rotation();
   const sample=(target:typeof bike,lateral:number)=>{
    target.body.setLinvel({x:lateral,y:0,z:-15},true);
    target.body.setAngvel({x:0,y:0,z:0},true);
    target.beforeStep(1/50,{throttle:0,steer:0,brake:false});
    return {x:target.body.linvel().x,states:[...target.audio.states]};
   };
   const measure=()=>Array.from({length:20},(_,i)=>{
    bike.place(p,q);
    return sample(bike,(i+1)/20);
   });
   const before=measure();
   const skid=sample(other,10);
   sample(other,10);
   return {before,skid,after:measure()};
  }finally{other.dispose();bike.dispose();sim.dispose();}
 });
 console.log('Shared skid',JSON.stringify(result));
 expect(result.skid.states).toEqual(['skidding','skidding']);
 expect(result.after).toEqual(result.before);
});

test('a mission rider changes wheel direction immediately without leaving a held input for the player',async({page})=>{
 await page.goto('/models.html');
 const turns=await page.evaluate(async()=>{
  const [{openStaticWorld},{openStaticWorldVehicles},{loadFixedWorldBike},{WorldBike},{Simulation},{THREE,RAPIER}]=await Promise.all([
   '/src/assets/staticWorldArchive.ts','/src/assets/staticWorldVehicles.ts','/src/assets/fixedWorldBike.ts',
   '/src/simulation/WorldBike.ts','/src/simulation/Simulation.ts','/tests/fixtures/native-render-dependencies.ts',
  ].map(p=>import(p)));
  await RAPIER.init();
  const catalog=await openStaticWorldVehicles(await openStaticWorld(new URL('/play/world/',location.href).href));
  const results=[];
  for(const modelId of [481,521]){
   const sim=new Simulation(),scene=new THREE.Scene(),dt=1/60;
   sim.world.createCollider(RAPIER.ColliderDesc.cuboid(30,.25,30).setTranslation(0,-.25,0));
   sim.player.position={x:10,y:1,z:0};
   const assets=await loadFixedWorldBike(catalog,{modelId,primaryColor:-1,secondaryColor:-1});
   const bike=new WorldBike(sim,scene,assets,{x:0,y:1,z:0},0);
   try{
    const lock=assets.handling.values.steeringLock*Math.PI/180;
    const step=()=>{
     bike.beforeStep(dt,bike.autopilotInput());
     sim.world.step();bike.afterStep();
     return -bike.steer*lock;
    };
    for(let i=0;i<60;i++)step();
    bike.ambientRider=true;
    bike.body.setLinvel({x:0,y:0,z:-9},true);
    const native={steerAngle:.08,gas:0,brake:0,handbrake:false};
    bike.autopilot={throttle:0,brake:0,steering:0,handbrake:false,native};
    for(let i=0;i<6;i++)step();
    native.steerAngle=-.08;
    const reversed=step();
    native.steerAngle=0;
    const straight=step();
    // At 9 m/s the route controller permits .7 rad, past the 35° pad lock.
    native.steerAngle=.7;
    const corner=step();
    native.steerAngle=.08;
    step();
    bike.autopilot=undefined;
    bike.ambientRider=false;
    bike.finishEnter();
    const player=step();
    results.push({modelId,reversed,straight,corner,player});
   }finally{bike.dispose();sim.dispose();}
  }
  return results;
 });
 console.log('Mission steering',JSON.stringify(turns));
 for(const turn of turns){
  expect(turn.reversed).toBeCloseTo(-.08,6);
  expect(turn.straight).toBeCloseTo(0,6);
  expect(turn.corner).toBeCloseTo(.7,6);
  expect(turn.player).toBeCloseTo(0,6);
 }
});
