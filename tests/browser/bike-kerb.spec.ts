import {test,expect} from '@playwright/test';
import {endStoryMission} from './freeRoam';
import type {Collider} from '@dimforge/rapier3d-compat';

/** CBike rides on suspension lines, which never raise a collision: only the bike's collision model (frame and
 * rider spheres) feeds DamageKnockOffRider. Kerbs and bumps the wheels climb leave the rider on; a wall still
 * throws him. */
test('a BMX rides over kerbs and bumps without throwing the rider, and a wall still does',async({page})=>{
 test.setTimeout(180000);const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/models.html');const result=await page.evaluate(async()=>{
  const [{openStaticWorld},{openStaticWorldVehicles},{loadFixedWorldBike},{WorldBike},{Simulation},{THREE,RAPIER}]=await Promise.all(['/src/assets/staticWorldArchive.ts','/src/assets/staticWorldVehicles.ts','/src/assets/fixedWorldBike.ts','/src/simulation/WorldBike.ts','/src/simulation/Simulation.ts','/tests/fixtures/native-render-dependencies.ts'].map(p=>import(p)));
  await RAPIER.init();const base=new URL('/play/world/',location.href).href;
  const catalog=await openStaticWorldVehicles(await openStaticWorld(base));
  const out:Record<string,unknown>={};
  for(const modelId of [481,462]){
   const sim=new Simulation(),scene=new THREE.Scene();
   sim.world.createCollider(RAPIER.ColliderDesc.cuboid(200,.5,400).setTranslation(0,-.5,0));
   // Kerbs 0.15 high (a raised stretch every 40 units) and 0.15-unit speed bumps between them.
   for(let i=0;i<8;i++){
    const z=-20-i*40;
    sim.world.createCollider(RAPIER.ColliderDesc.cuboid(10,.075,10).setTranslation(0,.075,z));
    sim.world.createCollider(RAPIER.ColliderDesc.cuboid(10,.05,.5).setTranslation(0,0,z-20).setRotation({x:Math.sin(Math.PI/32),y:0,z:0,w:Math.cos(Math.PI/32)}));
   }
   sim.respawn={x:1.5,y:.55,z:2};sim.resetPlayer();sim.world.step();sim.player.grounded=true;
   const bike=new WorldBike(sim,scene,await loadFixedWorldBike(catalog,{modelId,primaryColor:-1,secondaryColor:-1}),{x:0,y:1.5,z:0},0);
   // The playable world enables this lookup, even in steps with no breakable prop.
   bike.propFor=()=>undefined;
   const readPairs=sim.world.contactPairsWith.bind(sim.world);
   let pairReads=0,maxPairReads=0;
   sim.world.contactPairsWith=(collider:Collider,visit:(other:Collider)=>void)=>{
    if(collider.parent()?.handle===bike.body.handle)pairReads++;
    readPairs(collider,visit);
   };
   const r:Record<string,unknown>={};out[modelId]=r;
   try{
    const tick=(input?:{throttle:number;steer:number;brake:boolean})=>{
     pairReads=0;
     bike.beforeStep(1/60,input);sim.world.step();bike.afterStep();bike.update(1);
     maxPairReads=Math.max(maxPairReads,pairReads);
    };
    for(let i=0;i<30;i++)tick();
    bike.interact();
    let top=0;
    const rest=bike.body.translation().y;
    let peak=rest,previous=bike.root.position.y,maxStep=0;
    // A pair of short rail heads after the last raised section.
    for(const z of [-312,-313.5])sim.world.createCollider(RAPIER.ColliderDesc.cuboid(10,.06,.035).setTranslation(0,.06,z));
    for(let i=0;i<900&&bike.snapshot().occupied&&bike.snapshot().position.z>-330;i++){tick({throttle:1,steer:0,brake:false});top=Math.max(top,Math.abs(bike.snapshot().speed));
     const pose=bike.body.translation();
     if(pose.z>-19)peak=Math.max(peak,pose.y);
     if(pose.z>-19||pose.z< -310)maxStep=Math.max(maxStep,bike.root.position.y-previous);
     previous=bike.root.position.y;
    }
    r.maxStep=maxStep;r.kerbRise=peak-rest;
    r.rode=bike.snapshot().occupied;r.z=bike.snapshot().position.z;r.top=top;r.message=bike.message;
    // A wall met at speed still throws him.
    sim.world.createCollider(RAPIER.ColliderDesc.cuboid(5,3,.5).setTranslation(0,3,-360));
    bike.body.setTranslation({x:0,y:1.5,z:-340},true);bike.body.setRotation({x:0,y:0,z:0,w:1},true);bike.body.setLinvel({x:0,y:0,z:-30},true);
    for(let i=0;i<120&&bike.snapshot().occupied;i++)tick({throttle:0,steer:0,brake:false});
    r.wallKnocked=!bike.snapshot().occupied;
    r.pairReads=maxPairReads;r.colliders=bike.body.numColliders();
   }finally{bike.dispose();sim.dispose();}
  }
  return out;
 });
 for(const r of Object.values(result) as any[]){
  expect(r.rode,r.message).toBe(true);
  // Past two raised stretches (four kerbs) and two speed bumps.
  expect(r.z).toBeLessThan(-100);
  expect(r.wallKnocked).toBe(true);
  expect(r.pairReads).toBe(r.colliders);
 }
 // The first 15 cm kerb can lift the bike only once, including clearance and solver tolerance.
 expect((result[481] as any).kerbRise,JSON.stringify(result)).toBeLessThan(.3);
 const bmx=result[481] as any;
 expect(bmx.z,JSON.stringify(bmx)).toBeLessThan(-315);
 expect(bmx.maxStep,JSON.stringify(bmx)).toBeLessThan(.09);
 expect(errors).toEqual([]);
});

test('a spinning BMX keeps its launch direction until its tyres land',async({page})=>{
 await page.goto('/models.html');
 const runs=await page.evaluate(async()=>{
  const [{openStaticWorld},{openStaticWorldVehicles},{loadFixedWorldBike},{WorldBike},{Simulation},{THREE,RAPIER}]=await Promise.all([
   '/src/assets/staticWorldArchive.ts','/src/assets/staticWorldVehicles.ts','/src/assets/fixedWorldBike.ts',
   '/src/simulation/WorldBike.ts','/src/simulation/Simulation.ts','/tests/fixtures/native-render-dependencies.ts'
  ].map(path=>import(/* @vite-ignore */path)));
  await RAPIER.init();
  const catalog=await openStaticWorldVehicles(await openStaticWorld(new URL('/play/world/',location.href).href));
  const assets=await loadFixedWorldBike(catalog,{modelId:481,primaryColor:-1,secondaryColor:-1});
  const sim=new Simulation(),scene=new THREE.Scene();
  sim.world.createCollider(RAPIER.ColliderDesc.cuboid(100,.5,100).setTranslation(0,-.5,0));
  sim.respawn={x:1.5,y:.55,z:2};sim.resetPlayer();sim.world.step();sim.player.grounded=true;
  const bike=new WorldBike(sim,scene,assets,{x:0,y:1.5,z:0},0);
  try{
   const dt=1/60;
   const tick=(throttle=0,steer=0,brake=false)=>{
    bike.beforeStep(dt,{throttle,steer,brake});sim.world.step();bike.afterStep();bike.update(1);
   };
   for(let i=0;i<60;i++)tick();
   if(!bike.interact())throw Error('BMX unavailable');
   for(let i=0;i<60;i++)tick();
   const rest=bike.body.translation().y;
   return [0,1,-1].map(throttle=>{
    bike.body.setTranslation({x:0,y:rest+.55,z:0},true);
    bike.body.setRotation({x:0,y:0,z:0,w:1},true);
    bike.body.setLinvel({x:5,y:4,z:-10},true);
    bike.body.setAngvel({x:0,y:0,z:0},true);
    for(let i=0;i<18;i++)tick(throttle,1,throttle<0);
    const v=bike.body.linvel();
    return {x:v.x,z:v.z,yaw:bike.body.rotation().y,airborne:bike.airborne,occupied:bike.occupied};
   });
  }finally{bike.dispose();sim.dispose();}
 });
 for(const run of runs){
  expect(run.occupied).toBe(true);
  expect(run.airborne).toBe(true);
  expect(Math.abs(run.yaw)).toBeGreaterThan(.01);
  expect(run.x,JSON.stringify(runs)).toBeGreaterThan(4);
  expect(run.x/run.z).toBeCloseTo(-.5,4);
  expect(run.z).toBeCloseTo(runs[0].z,4);
 }
});

test('a stopped BMX can pedal over the open edge of the uphill pavement',async({page})=>{
 test.setTimeout(120000);
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await endStoryMission(page);
 await page.evaluate(()=>(window as any).__game.missionForProfiling().runtime.world.setPedCoordinates(1,1366,-1135,23));
 await page.waitForFunction(()=>{
  const g=(window as any).__game;
  return Math.abs(g.sim.player.position.x-1366)<2&&g.sim.player.grounded;
 });
 const bike=await page.evaluate(()=>(window as any).__game.missionForProfiling().vehicles.create(481,{x:1363.914,y:-1135.26,z:-100},342));
 await page.waitForFunction(b=>(window as any).__game.missionForProfiling().vehicles.entity(b)?.body.isEnabled(),bike);
 await page.evaluate(b=>(window as any).__game.missionForProfiling().runtime.world.warpPedIntoCar(1,b),bike);
 await page.waitForFunction(b=>(window as any).__game.missionForProfiling().runtime.world.pedVehicle(1)===b,bike);
 // Replay the stopped rider's pose from the first uphill turn. The two road
 // surfaces are 17 cm apart and there is no vertical collision face.
 await page.evaluate(()=>{
  const body=(window as any).__game.fleet().occupiedBike.body;
  body.setTranslation({x:1363.914,y:23.165,z:1135.26},true);
  body.setRotation({x:0,y:-Math.sin(Math.PI/20),z:0,w:Math.cos(Math.PI/20)},true);
  body.setLinvel({x:0,y:0,z:0},true);
  body.setAngvel({x:0,y:0,z:0},true);
 });
 await page.keyboard.down('KeyW');
 const run=await page.evaluate(async()=>{
  const g=(window as any).__game,b=g.fleet().occupiedBike,start=g.gameTimeMs();
  let peak=0;
  while(b.occupied&&g.gameTimeMs()-start<2500){
   const p=b.body.translation();
   peak=Math.max(peak,p.y-23.165);
   if(p.z<1132&&p.y>23.29&&!b.airborne)break;
   await new Promise(requestAnimationFrame);
  }
  return {occupied:b.occupied,z:b.body.translation().z,peak,airborne:b.airborne};
 });
 await page.keyboard.up('KeyW');
 expect(run.z,JSON.stringify(run)).toBeLessThan(1132);
 expect(run.peak).toBeLessThan(.38);
 expect(run).toMatchObject({occupied:true,airborne:false});
});

test('a BMX can start from rest against the diagonal kerb on the opening ride',async({page})=>{
 test.setTimeout(120000);
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await endStoryMission(page);
 await page.evaluate(()=>(window as any).__game.missionForProfiling().runtime.world.setPedCoordinates(1,2346,-1389,24));
 await page.waitForFunction(()=>{
  const g=(window as any).__game;
  return Math.abs(g.sim.player.position.x-2346)<1&&g.groundAt(2347.7,1391.8,26)>0&&g.sim.player.grounded;
 });
 // The recorded stop at lae2_roads23. The front wheel meets an 18 cm
 // step at an angle. Leave the controls alone except for the accelerator.
 const bike=await page.evaluate(()=>(window as any).__game.missionForProfiling().vehicles.create(481,{x:2347.52,y:-1391.856,z:-100},227));
 await page.waitForFunction(b=>(window as any).__game.missionForProfiling().vehicles.entity(b)?.body.isEnabled(),bike);
 await page.evaluate(b=>(window as any).__game.missionForProfiling().runtime.world.warpPedIntoCar(1,b),bike);
 await page.waitForFunction(b=>(window as any).__game.missionForProfiling().runtime.world.pedVehicle(1)===b,bike);
 await page.keyboard.down('KeyW');
 const result=await page.evaluate(async()=>{
  const g=(window as any).__game,b=g.fleet().occupiedBike,start=g.gameTimeMs();
  const from=b.body.translation(),base=g.groundAt(from.x,from.z,26);
  // Keep the accelerator down until both tyres cross the pavement.
  // Continuing straight hits the building corner 6 m from the start.
  // The separate wall check above exercises a full-speed collision.
  let lowest=0,rise=0;
  while(g.gameTimeMs()-start<2500&&b.occupied){
   const at=b.body.translation();
   rise=Math.max(rise,(g.groundAt(at.x,at.z,26)??base)-base);
   if(Math.hypot(at.x-from.x,at.z-from.z)>=3)break;
   lowest=Math.min(lowest,b.body.linvel().y);
   await new Promise(requestAnimationFrame);
  }
  const end=b.body.translation();
  return {occupied:b.occupied,dx:end.x-from.x,dz:end.z-from.z,rise,lowest};
 });
 await page.keyboard.up('KeyW');
 console.log('kerb start',JSON.stringify(result));
 expect(Math.hypot(result.dx,result.dz)).toBeGreaterThanOrEqual(3);
 expect(result.occupied).toBe(true);
 expect(result.dx).toBeGreaterThan(1);
 expect(result.dz).toBeGreaterThan(1);
 expect(result.rise).toBeGreaterThan(.1);
});

test('sleeping bikes skip wheel probes and prop scans until an impulse wakes them',async({page})=>{
 await page.goto('/models.html');
 const rows=await page.evaluate(async()=>{
  const [{openStaticWorld},{openStaticWorldVehicles},{loadFixedWorldBike},{WorldBike},{Simulation},{THREE,RAPIER}]=await Promise.all([
   '/src/assets/staticWorldArchive.ts','/src/assets/staticWorldVehicles.ts','/src/assets/fixedWorldBike.ts',
   '/src/simulation/WorldBike.ts','/src/simulation/Simulation.ts','/tests/fixtures/native-render-dependencies.ts',
  ].map(path=>import(path)));
  await RAPIER.init();
  const catalog=await openStaticWorldVehicles(await openStaticWorld(new URL('/play/world/',location.href).href));
  const rows=[];
  for(const modelId of [481,462]){
   const sim=new Simulation(),scene=new THREE.Scene();
   sim.player.position={x:6,y:1,z:0};
   sim.world.createCollider(RAPIER.ColliderDesc.cuboid(10,.5,10).setTranslation(0,-.5,0));
   const assets=await loadFixedWorldBike(catalog,{modelId,primaryColor:-1,secondaryColor:-1});
   const bike=new WorldBike(sim,scene,assets,{x:0,y:1,z:0},0);
   try{
    bike.propFor=()=>undefined;
    sim.world.step();
    bike.place({x:0,y:bike.roadClearance,z:0},{x:0,y:0,z:0,w:1});
    const pairs=sim.world.contactPairsWith.bind(sim.world),cast=sim.world.castRayAndGetNormal.bind(sim.world);
    let reads=0,casts=0;
    sim.world.contactPairsWith=(c:Collider,visit:(other:Collider)=>void)=>{
     if(c.parent()?.handle===bike.body.handle)reads++;
     pairs(c,visit);
    };
    sim.world.castRayAndGetNormal=(...args:Parameters<typeof cast>)=>{casts++;return cast(...args);};
    const tick=()=>{bike.beforeStep(1/60);sim.world.step();bike.afterStep();};
    for(let i=0;i<10;i++)tick();
    reads=casts=0;
    for(let i=0;i<60;i++)tick();
    const idle={reads,casts,sleeping:bike.body.isSleeping()};
    reads=casts=0;
    // Wake during the physics step, after the bike has already skipped its controls.
    bike.beforeStep(1/60);
    bike.body.applyImpulse({x:0,y:0,z:-bike.body.mass()*3},true);
    sim.world.step();bike.afterStep();
    rows.push({modelId,idle,awake:!bike.body.isSleeping(),reads,colliders:bike.body.numColliders()});
   }finally{bike.dispose();sim.dispose();}
  }
  return rows;
 });
 console.log('Parked bike checks',JSON.stringify(rows));
 for(const row of rows){
  expect(row.idle).toEqual({reads:0,casts:0,sleeping:true});
  expect(row.awake).toBe(true);
  expect(row.reads).toBe(row.colliders);
 }
});

test('the BMX can reverse and turn away from the fence on the last street home',async({page},info)=>{
 // Repeat the touch driver's stop without the passing car. Stage only
 // the starting position, then use the normal keyboard controls.
 test.setTimeout(90000);
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await endStoryMission(page);
 await page.evaluate(()=>(window as any).__game.missionForProfiling().runtime.world.setPedCoordinates(1,2288,-1674,14));
 await page.waitForFunction(()=>{
  const g=(window as any).__game;
  return Math.abs(g.sim.player.position.x-2288)<1&&g.sim.player.grounded;
 });
 const bike=await page.evaluate(()=>(window as any).__game.missionForProfiling().vehicles.create(481,{x:2292,y:-1676,z:-100},270));
 await page.waitForFunction(b=>(window as any).__game.missionForProfiling().vehicles.entity(b)?.body.isEnabled(),bike);
 await page.evaluate(b=>(window as any).__game.missionForProfiling().runtime.world.warpPedIntoCar(1,b),bike);
 await page.waitForFunction(b=>(window as any).__game.missionForProfiling().runtime.world.pedVehicle(1)===b,bike);
 const measure=async(ms:number)=>{
  const end=await page.evaluate(dt=>(window as any).__game.gameTimeMs()+dt,ms);
  await page.waitForFunction(t=>(window as any).__game.gameTimeMs()>=t,end);
  return page.evaluate(()=>{
   const b=(window as any).__game.fleet().occupiedBike;
   if(!b)throw new Error('Lost the bike during the fence manoeuvre');
   const {x,z}=b.body.translation();
   return {x,z,speed:b.speed()};
  });
 };
 await page.keyboard.down('KeyW');
 const blocked=await measure(1800);
 await page.screenshot({path:info.outputPath('fence.png')});
 expect(blocked.x).toBeCloseTo(2294.53,0);
 expect(Math.abs(blocked.speed)).toBeLessThan(.3);
 await page.keyboard.up('KeyW');
 await page.keyboard.down('KeyS');
 await page.keyboard.down('ArrowRight');
 const backing=await measure(1700);
 expect(backing.speed).toBeLessThan(-1);
 expect(backing.x).toBeLessThan(blocked.x-1);
 await page.keyboard.up('KeyS');
 await page.keyboard.up('ArrowRight');
 await page.keyboard.down('KeyW');
 const clear=await measure(1800);
 await page.keyboard.up('KeyW');
 await page.screenshot({path:info.outputPath('clear.png')});
 expect(clear.z).toBeLessThan(1672);
 expect(clear.x).toBeLessThan(blocked.x);
 expect(clear.speed).toBeGreaterThan(3);
});
