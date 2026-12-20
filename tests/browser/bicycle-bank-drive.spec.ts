import {expect,test} from '@playwright/test';

test('pedalling reaches a tyre resting across a steep bank without extending drive into the air',async({page})=>{
 await page.goto('/models.html');
 const rows=await page.evaluate(async()=>{
  const [{openStaticWorld},{openStaticWorldVehicles},{loadFixedWorldBike},{WorldBike},{Simulation},{THREE,RAPIER}]=await Promise.all([
   '/src/assets/staticWorldArchive.ts','/src/assets/staticWorldVehicles.ts','/src/assets/fixedWorldBike.ts',
   '/src/simulation/WorldBike.ts','/src/simulation/Simulation.ts','/tests/fixtures/native-render-dependencies.ts',
  ].map(path=>import(path)));
  await RAPIER.init();
  const catalog=await openStaticWorldVehicles(await openStaticWorld(new URL('/play/world/',location.href).href));
  const rows=[];
  for(const modelId of [481,509,510]){
   const assets=await loadFixedWorldBike(catalog,{modelId,primaryColor:-1,secondaryColor:-1});
   function start(mode:'flat'|'bank'|'gap'|'air'|'wall'|'steep'|'moved'){
    const sim=new Simulation(),bike=new WorldBike(sim,new THREE.Scene(),assets,{x:0,y:3,z:0},0);
    try{
     const {center,radius}=bike.wheelSupports[1];
     // Both rear suspension lines end 10 cm below the tread. Across
     // this bank a touching sphere holds the centre 12.5 cm higher.
     const steep=mode==='steep'||mode==='moved';
     const up=mode==='flat'?1:mode==='wall'?.3:steep?.58:radius/(radius+.125);
     const normal=new THREE.Vector3(Math.sqrt(1-up*up),up,0);
     const q=new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0),normal);
     sim.world.createCollider(RAPIER.ColliderDesc.cuboid(10,.5,10).setTranslation(-normal.x*.5,-normal.y*.5,0).setRotation(q));
     sim.world.step();
     // At the steeper angle even the centre ray misses. Establish
     // physical contact, then keep or move off the bank before querying.
     if(steep||mode==='wall'){
      bike.place({x:0,y:radius/up-center.z,z:0},{x:0,y:0,z:0,w:1});
      sim.world.step();
     }
     const gap=mode==='gap'||mode==='moved'?.01:mode==='air'?.5:0;
     bike.place({x:0,y:(radius+gap)/up-center.z,z:0},{x:0,y:0,z:0,w:1});
     bike.finishEnter();
     const rear=bike.wheelContacts().rear;
     bike.beforeStep(1/60,{throttle:1,steer:0,brake:false});
     return {speed:-bike.body.linvel().z,rear};
    }finally{bike.dispose();sim.dispose();}
   }
   rows.push({modelId,flat:start('flat'),bank:start('bank'),gap:start('gap'),air:start('air'),wall:start('wall'),steep:start('steep'),moved:start('moved')});
  }
  return rows;
 });
 console.log('Bank drive',JSON.stringify(rows));
 for(const row of rows){
  expect(row.flat.speed).toBeGreaterThan(.2);
  expect(row.bank.rear).toBe(true);
  expect(row.bank.speed).toBeCloseTo(row.flat.speed,4);
  expect(row.gap.rear).toBe(true);
  expect(row.gap.speed).toBeLessThan(row.bank.speed-.1);
  expect(row.steep.rear).toBe(true);
  expect(row.steep.speed).toBeCloseTo(row.flat.speed,4);
  expect(row.moved.rear).toBe(false);
  expect(row.moved.speed).toBeCloseTo(0);
  expect(row.air.speed).toBeCloseTo(0);
  expect(row.wall.speed).toBeCloseTo(0);
 }
});
