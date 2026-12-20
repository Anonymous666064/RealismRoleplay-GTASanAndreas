import {expect,test} from '@playwright/test';

test('righting a pitched bicycle in the air does not steer it',async({page})=>{
 await page.goto('/models.html');
 const samples=await page.evaluate(async()=>{
  const [{openStaticWorld},{openStaticWorldVehicles},{loadFixedWorldBike},{WorldBike},{Simulation},{THREE,RAPIER}]=await Promise.all([
   '/src/assets/staticWorldArchive.ts','/src/assets/staticWorldVehicles.ts','/src/assets/fixedWorldBike.ts',
   '/src/simulation/WorldBike.ts','/src/simulation/Simulation.ts','/tests/fixtures/native-render-dependencies.ts',
  ].map(p=>import(p)));
  await RAPIER.init();
  const catalog=await openStaticWorldVehicles(await openStaticWorld(new URL('/play/world/',location.href).href));
  const rows=[];
  for(const modelId of [481,509,510]){
   const assets=await loadFixedWorldBike(catalog,{modelId,primaryColor:-1,secondaryColor:-1});

   const sim=new Simulation(),scene=new THREE.Scene();
   sim.world.createCollider(RAPIER.ColliderDesc.cuboid(100,.5,100).setTranslation(0,-.5,0));
   sim.respawn={x:1.5,y:.55,z:2};sim.resetPlayer();sim.world.step();sim.player.grounded=true;
   const bike=new WorldBike(sim,scene,assets,{x:0,y:1.5,z:0},0);
   try{
    const tick=()=>{bike.beforeStep(1/60);sim.world.step();bike.afterStep();bike.update(1);};
    for(let i=0;i<60;i++)tick();
    bike.interact();
    // A bank leaves the bike nose-up and leaning. With no steering or
    // contact, the upright correction should rotate only around forward.
    for(const pitch of [.55,-.55])for(const roll of [.2,-.2]){
     const q=new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch,.8,roll,'YXZ'));
     const forward=new THREE.Vector3(0,0,-1).applyQuaternion(q);
     bike.body.setTranslation({x:0,y:30,z:0},true);
     bike.body.setRotation(q,true);
     bike.body.setLinvel({x:0,y:0,z:0},true);
     bike.body.setAngvel({x:0,y:0,z:0},true);
     let drift=0;
     for(let i=0;i<30;i++){
      tick();
      const heading=new THREE.Vector3(0,0,-1).applyQuaternion(bike.body.rotation());
      drift=Math.max(drift,heading.angleTo(forward));
     }
     const right=new THREE.Vector3(1,0,0).applyQuaternion(bike.body.rotation());
     rows.push({modelId,pitch,roll,drift:drift*180/Math.PI,tilt:right.y,mounted:bike.occupied});
    }
   }finally{bike.dispose();sim.world.free();}
  }
  return rows;
 });
 console.log('Airborne roll',JSON.stringify(samples));
 for(const row of samples){
  expect(row.mounted).toBe(true);
  expect(Math.abs(row.tilt)).toBeLessThan(.02);
  expect(row.drift).toBeLessThan(.01);
 }
});

test('the first unsteered BMX landing on a steep bank does not amplify the impact',async({page})=>{
 await page.goto('/models.html');
 const sample=await page.evaluate(async()=>{
  const [{openStaticWorld},{openStaticWorldVehicles},{loadFixedWorldBike},{WorldBike},{Simulation},{THREE,RAPIER}]=await Promise.all([
   '/src/assets/staticWorldArchive.ts','/src/assets/staticWorldVehicles.ts','/src/assets/fixedWorldBike.ts',
   '/src/simulation/WorldBike.ts','/src/simulation/Simulation.ts','/tests/fixtures/native-render-dependencies.ts',
  ].map(p=>import(p)));
  await RAPIER.init();
  const catalog=await openStaticWorldVehicles(await openStaticWorld(new URL('/play/world/',location.href).href));
  const assets=await loadFixedWorldBike(catalog,{modelId:481,primaryColor:-1,secondaryColor:-1});
  const sim=new Simulation(),bike=new WorldBike(sim,new THREE.Scene(),assets,{x:0,y:10,z:0},0);
  try{
   bike.finishEnter();
   // One tangent plane from the north bank. Drop from the same attitude
   // and speed without any prior contacts or a neighbouring triangle.
   const n=new THREE.Vector3(-.572432,.585779,.573746).normalize();
   const rotation=new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0),n);
   const origin=new THREE.Vector3(0,10,0).addScaledVector(n,-1.28);
   sim.world.createCollider(RAPIER.ColliderDesc.cuboid(10,.5,10).setTranslation(origin.x,origin.y,origin.z).setRotation(rotation));
   sim.world.step();// Register the bank for the ground probe.
   const body=bike.body;
   body.setTranslation({x:0,y:10,z:0},true);
   body.setRotation({x:-.1408701,y:.8558881,z:-.3914503,w:-.3072101},true);
   body.setLinvel({x:.4,y:-5.66,z:.59},true);
   body.setAngvel({x:-.013,y:-1.018,z:.011},true);
   const spin=()=>{const w=body.angvel();return Math.hypot(w.x,w.y,w.z);};
   for(let step=0;step<20;step++){
    bike.beforeStep(1/60);
    sim.world.step();
    bike.afterStep();
    if(bike.collisionAge===0){
     const impact=spin();
     bike.beforeStep(1/60);
     return {step,impact,controlled:spin(),mounted:bike.occupied};
    }
   }
   throw Error('BMX missed the test bank');
  }finally{bike.dispose();sim.dispose();}
 });
 console.log('Bank landing',JSON.stringify(sample));
 expect(sample.mounted).toBe(true);
 expect(sample.step).toBeGreaterThan(0);
 expect(sample.impact).toBeGreaterThan(2);
 expect(sample.controlled).toBeLessThanOrEqual(sample.impact);
});
