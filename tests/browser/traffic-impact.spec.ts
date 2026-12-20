import {test,expect} from '@playwright/test';

test('traffic cars take damage from their closing speed at contact',async({page})=>{
 await page.goto('/models.html');
 const result=await page.evaluate(async()=>{
  const [{openStaticWorld},{openStaticWorldVehicles},{loadFixedWorldCar},
   {loadWorldRoadMaterials},{WorldCar},{Simulation},{THREE,RAPIER}]=await Promise.all([
   '/src/assets/staticWorldArchive.ts','/src/assets/staticWorldVehicles.ts','/src/assets/fixedWorldCar.ts',
   '/src/assets/worldRoadMaterials.ts','/src/simulation/WorldCar.ts','/src/simulation/Simulation.ts',
   '/tests/fixtures/native-render-dependencies.ts',
  ].map(path=>import(path)));
  await RAPIER.init();
  const base=new URL('/play/world/',location.href).href;
  const catalog=await openStaticWorldVehicles(await openStaticWorld(base)),road=await loadWorldRoadMaterials(base);
  const models=await Promise.all([426,492].map(modelId=>loadFixedWorldCar(catalog,{modelId,primaryColor:-1,secondaryColor:-1})));
  function run(speed:number,gap:number,reverse=false){
   const sim=new Simulation(),scene=new THREE.Scene(),dt=1/60;
   sim.world.createCollider(RAPIER.ColliderDesc.cuboid(50,.5,50).setTranslation(0,-.5,0));
   sim.respawn={x:15,y:.55,z:0};sim.resetPlayer();sim.world.step();
   const cars=models.map((model,i)=>new WorldCar(sim,scene,model,{x:0,y:1.3,z:i?-6:6},road,i?Math.PI:0));
   for(const car of cars)car.otherCar=(h:number)=>cars.find(c=>c.car.body.handle===h);
   const order=reverse?[...cars].reverse():cars;
   const step=()=>{
    for(const car of cars)car.beforeStep(dt,{x:0,y:0},false);
    sim.world.step();
    for(const car of order)car.afterStep(dt);
   };
   try{
    for(let i=0;i<120;i++)step();
    cars.forEach(({car:{body}},i)=>{
     body.setTranslation({x:0,y:body.translation().y,z:i?-gap/2:gap/2},true);
     body.setLinvel({x:0,y:0,z:i?speed:-speed},true);
    });
    const peak=[0,0];
    for(let i=0;i<70;i++){
     step();
     cars.forEach((c,j)=>peak[j]=Math.max(peak[j],c.collisionIntensity));
    }
    return {peak,health:cars.map(c=>c.health)};
   }finally{for(const car of cars)car.dispose();sim.dispose();}
  }
  return {stationary:run(0,4),headOn:run(8,6),reverse:run(8,6,true),fast:run(20,6)};
 });
 console.log('impacts',JSON.stringify(result));
 expect(result.stationary.health).toEqual([1000,1000]);
 expect(result.reverse).toEqual(result.headOn);
 // Of the six front bumper contacts the strongest has normal speeds
 // -0.133293 and +0.138600 per 20 ms and effective masses 1360.95 and 1588.41.
 // The impulse distributed to that solver point alone was only 61.38.
 const expected=1.05*(.138600+.133293)/(1/1360.95+1/1588.41);
 for(const value of result.headOn.peak)expect(value).toBeCloseTo(expected,1);
 for(const [i,health] of result.headOn.health.entries()){
  expect(health).toBeLessThan(1000);
  expect(result.fast.health[i]).toBeLessThan(health);
  expect(result.fast.health[i]).toBeGreaterThan(250);
 }
});
