import {test,expect} from '@playwright/test';
test('a BMX on a bank keeps tyre contact and coasts under gravity',async({page})=>{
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
  sim.world.createCollider(RAPIER.ColliderDesc.cuboid(10,.5,10).setTranslation(0,-.5,0));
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
   return [0,15,35,45,50,55,-45].map((deg,i)=>{
    const a=deg*Math.PI/180,c=Math.cos(a),s=Math.sin(a),x=30*(i+1);
    const q={x:Math.sin(a/2),y:0,z:0,w:Math.cos(a/2)};
    sim.world.createCollider(RAPIER.ColliderDesc.cuboid(10,.5,50).setTranslation(x,-.5*c,-.5*s).setRotation(q));
    sim.world.step();
    bike.body.setTranslation({x,y:rest*c,z:rest*s},true);
    bike.body.setRotation(q,true);
    bike.body.setLinvel({x:0,y:12*s,z:-12*c},true);
    bike.body.setAngvel({x:0,y:0,z:0},true);
    const start=bike.wheelContacts();
    let flight=0;
    for(let t=0;t<24;t++){tick(); if(bike.airborne)flight++;}
    const v=bike.body.linvel(),p=bike.body.translation();
    return {deg,start,flight,speed:v.y*s-v.z*c,height:p.y*c+p.z*s-rest};
   });
  }finally{bike.dispose();sim.dispose();}
 });
 const flat=runs[0].speed;
 for(const run of runs){
  expect(run.start).toEqual({front:true,rear:true});
  expect(run.flight).toBe(0);
  expect(Math.abs(run.height)).toBeLessThan(.01);
  // Same 12 m/s launch and coast resistance as the flat control. Only
  // gravity along the bank and a small change in air drag should differ.
  const expected=flat-20*(24/60)*Math.sin(run.deg*Math.PI/180);
  expect(Math.abs(run.speed-expected),JSON.stringify(run)).toBeLessThan(.2);
 }
});
