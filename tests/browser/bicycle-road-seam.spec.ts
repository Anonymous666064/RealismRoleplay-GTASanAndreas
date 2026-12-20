import {test,expect} from '@playwright/test';

test('a bicycle rolls over a level road join without losing tyre contact',async({page})=>{
 await page.goto('/models.html');
 const runs=await page.evaluate(async()=>{
  const [{openStaticWorld},{openStaticWorldVehicles},{loadFixedWorldBike},{WorldBike},{Simulation},{THREE,RAPIER}]=await Promise.all([
   '/src/assets/staticWorldArchive.ts','/src/assets/staticWorldVehicles.ts','/src/assets/fixedWorldBike.ts',
   '/src/simulation/WorldBike.ts','/src/simulation/Simulation.ts','/tests/fixtures/native-render-dependencies.ts',
  ].map(path=>import(path)));
  await RAPIER.init();
  const catalog=await openStaticWorldVehicles(await openStaticWorld(new URL('/play/world/',location.href).href));
  const assets=await loadFixedWorldBike(catalog,{modelId:481,primaryColor:-1,secondaryColor:-1});
  const runs=[];
  for(const speed of [10,16,20]){
   const sim=new Simulation(),dt=1/60;
   sim.player.position={x:5,y:1,z:3};
   // Like the opening alley. Adjacent horizontal meshes overlap by 8 mm.
   for(const [from,to] of [[20,-.008],[0,-20]]){
    const vertices=new Float32Array([-6,0,from,6,0,from,6,0,to,-6,0,to]);
    sim.world.createCollider(RAPIER.ColliderDesc.trimesh(vertices,new Uint32Array([0,1,2,0,2,3])),sim.world.createRigidBody(RAPIER.RigidBodyDesc.fixed()));
   }
   const bike=new WorldBike(sim,new THREE.Scene(),assets,{x:0,y:1,z:3},0);
   try{
    function step(){
     bike.beforeStep(dt);
     sim.world.step();
     bike.afterStep();
    }
    for(let i=0;i<60;i++)step();
    const height=bike.body.translation().y;
    bike.finishEnter();
    // Move the starting point by fractions of a physics step. The snag
    // depends on where the tyre centre lands relative to the edge.
    for(let phase=0;phase<12;phase++){
     bike.place({x:0,y:height,z:3+phase/12*speed*dt},{x:0,y:0,z:0,w:1});
     bike.body.setLinvel({x:0,y:0,z:-speed},true);
     bike.body.setAngvel({x:0,y:0,z:0},true);
     let up=0,rise=0,air=0;
     for(let i=0;i<45;i++){
      step();
      up=Math.max(up,bike.body.linvel().y);
      rise=Math.max(rise,bike.body.translation().y-height);
      if(bike.airborne)air++;
     }
     runs.push({speed,phase,up,rise,air,z:bike.body.translation().z});
    }
   }finally{bike.dispose();sim.dispose();}
  }
  return runs;
 });
 for(const r of runs){
  expect(r.z,JSON.stringify(r)).toBeLessThan(-1);
  expect(r.air,JSON.stringify(r)).toBe(0);
  expect(r.up,JSON.stringify(r)).toBeLessThan(1);
  expect(r.rise,JSON.stringify(r)).toBeLessThan(.06);
 }
});

test('a straight BMX can brush either side of an open pavement corner without spinning',async({page})=>{
 await page.goto('/models.html');
 const rows=await page.evaluate(async()=>{
  const [{openStaticWorld},{openStaticWorldVehicles},{loadFixedWorldBike},{WorldBike},{Simulation},{THREE,RAPIER}]=await Promise.all([
   '/src/assets/staticWorldArchive.ts','/src/assets/staticWorldVehicles.ts','/src/assets/fixedWorldBike.ts',
   '/src/simulation/WorldBike.ts','/src/simulation/Simulation.ts','/tests/fixtures/native-render-dependencies.ts',
  ].map(path=>import(path)));
  await RAPIER.init();
  const catalog=await openStaticWorldVehicles(await openStaticWorld(new URL('/play/world/',location.href).href));
  const assets=await loadFixedWorldBike(catalog,{modelId:481,primaryColor:-1,secondaryColor:-1});
  const rows=[];
  // Return ride near (2089, -1618), rotated to face down -Z. A 17 cm
  // pavement corner passes just outside the straight steering probe.
  for(const side of [-1,1]){
   const sim=new Simulation(),dt=1/60;
   sim.player.position={x:5,y:1,z:3};
   const vertices=new Float32Array([
    -8,0,8, 8,0,8, 8,0,-30, -8,0,-30,
    side*.03,.17,-1.3, side*1.03,.17,.38, side*3,.17,-3.2, -side*.24,.17,-3.2,
   ]);
   const faces=[0,1,2,0,2,3,...(side>0?[4,5,6,4,6,7]:[4,6,5,4,7,6])];
   sim.world.createCollider(RAPIER.ColliderDesc.trimesh(vertices,new Uint32Array(faces)),sim.world.createRigidBody(RAPIER.RigidBodyDesc.fixed()));
   const bike=new WorldBike(sim,new THREE.Scene(),assets,{x:0,y:1,z:3},0);
   try{
    const tick=()=>{bike.beforeStep(dt,{throttle:1,steer:0,brake:false});sim.world.step();bike.afterStep();};
    for(let i=0;i<60;i++)tick();
    const y=bike.body.translation().y;
    bike.finishEnter();
    for(const z of [0,.08,.16,.24,.32]){
     bike.place({x:0,y,z},{x:0,y:0,z:0,w:1});
     bike.body.setLinvel({x:0,y:0,z:-19},true);
     bike.body.setAngvel({x:0,y:0,z:0},true);
     let spin=0,peak=0;
     for(let i=0;i<48;i++){
      tick();
      spin=Math.max(spin,Math.abs(bike.body.angvel().y));
      peak=Math.max(peak,bike.body.translation().y-y);
     }
     rows.push({side,z,spin,peak,end:bike.body.translation(),occupied:bike.occupied});
    }
   }finally{bike.dispose();sim.dispose();}
  }
  return rows;
 });

 for(const row of rows){
  expect(row.occupied).toBe(true);
  expect(row.spin,JSON.stringify(row)).toBeLessThan(1);
  expect(row.peak).toBeLessThan(.25);
  expect(Math.abs(row.end.x)).toBeLessThan(.75);
  expect(row.end.z).toBeLessThan(-12);
 }
});
