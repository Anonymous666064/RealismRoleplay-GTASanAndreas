import {test,expect} from '@playwright/test';

for(const crossing of [false,true])test(crossing?'a BMX can avoid the crossing car at the skate park exit':'a BMX can pass the oncoming car from the return ride with early steering',async({page})=>{
 await page.goto('/models.html');
 const result=await page.evaluate(async crossing=>{
  const [{openStaticWorld},{openStaticWorldVehicles},{loadFixedWorldBike},{loadFixedWorldCar},
   {loadWorldRoadMaterials},{WorldBike},{WorldCar},{Simulation},{THREE,RAPIER}]=await Promise.all([
   '/src/assets/staticWorldArchive.ts','/src/assets/staticWorldVehicles.ts','/src/assets/fixedWorldBike.ts',
   '/src/assets/fixedWorldCar.ts','/src/assets/worldRoadMaterials.ts','/src/simulation/WorldBike.ts',
   '/src/simulation/WorldCar.ts','/src/simulation/Simulation.ts','/tests/fixtures/native-render-dependencies.ts',
  ].map(path=>import(path)));
  await RAPIER.init();
  const base=new URL('/play/world/',location.href).href;
  const catalog=await openStaticWorldVehicles(await openStaticWorld(base)),road=await loadWorldRoadMaterials(base);
  const load={primaryColor:-1,secondaryColor:-1};
  // Model 405, touch-first-ride-flow at 229066–229866 ms, in the initial rider's
  // frame. Replay only the car's path so both riders see identical braking.
  // Model 566, touch-object-ride at 261816–262716 ms. The car
  // crosses from right to left and brakes to a stop in the rider's path.
  const poses=crossing?[
   [0,6.247,-7.701,1.1833],[8,5.017,-8.2,1.1843],[14,4.102,-8.572,1.1849],
   [22,2.883,-9.051,1.1913],[28,1.972,-9.407,1.1953],[36,.875,-9.831,1.1989],
   [42,.348,-10.033,1.2002],[48,.083,-10.135,1.2007],[54,.047,-10.17,1.1974],
  ]:[
   [0,-2.529,-12.504,-2.720],[6,-2.049,-11.566,-2.695],[14,-1.536,-10.605,-2.674],
   [20,-1.266,-10.111,-2.663],[28,-1.019,-9.666,-2.654],[34,-.913,-9.474,-2.650],
   [42,-.904,-9.463,-2.648],[48,-.927,-9.509,-2.648],
  ];
  async function ride(turnFrames:number,braking=0){
   const sim=new Simulation(),scene=new THREE.Scene(),dt=1/60;
   sim.world.createCollider(RAPIER.ColliderDesc.cuboid(50,.5,50).setTranslation(0,-.5,0));
   sim.respawn={x:1.5,y:.55,z:2};sim.resetPlayer();sim.world.step();sim.player.grounded=true;
   const bike=new WorldBike(sim,scene,await loadFixedWorldBike(catalog,{modelId:481,...load}),{x:0,y:1,z:0},0,road);
   const car=new WorldCar(sim,scene,await loadFixedWorldCar(catalog,{modelId:crossing?566:405,...load}),
    {x:poses[0][1],y:1.3,z:poses[0][2]},road,poses[0][3]);
   try{
    for(let i=0;i<120;i++){
     if(i===60)bike.finishEnter();
     car.beforeStep(dt,{x:0,y:0},false);bike.beforeStep(dt);sim.world.step();
     car.afterStep(dt);bike.afterStep();bike.update(1);
    }
    const body=car.car.body,y=body.translation().y;
    body.setBodyType(RAPIER.RigidBodyType.KinematicPositionBased,true);
    bike.body.setLinvel({x:0,y:0,z:crossing?-8.38:-8.15},true);
    let contacts=0;
    for(let frame=1;frame<=120;frame++){
     if(frame<=poses[poses.length-1][0]){
      const k=poses.findIndex(([t])=>t>=frame),a=poses[k-1],b=poses[k];
      const mix=(i:number)=>a[i]+(b[i]-a[i])*(frame-a[0])/(b[0]-a[0]);
      const yaw=mix(3);
      body.setNextKinematicTranslation({x:mix(1),y,z:mix(2)});
      body.setNextKinematicRotation({x:0,y:Math.sin(yaw/2),z:0,w:Math.cos(yaw/2)});
     }
     const steer=frame<=turnFrames?1:frame<=2*turnFrames?-1:0;
     bike.beforeStep(dt,{throttle:frame<=braking?-1:1,steer,brake:false});sim.world.step();bike.afterStep();bike.update(1);
     if(bike.hasBodyContact(car))contacts++;
    }
    const p=bike.body.translation();
    return {contacts,travel:-p.z,side:p.x,mounted:bike.occupied};
   }finally{bike.dispose();car.dispose();sim.dispose();}
  }
  // Brake for 200 ms as the turn starts, then pedal and countersteer.
  if(crossing)return {straight:await ride(0),brief:await ride(22,12),pass:await ride(28,12),long:await ride(30,12)};
  return {straight:await ride(0),brief:await ride(14),pass:await ride(18),long:await ride(22)};
 },crossing);
 console.log('return traffic',JSON.stringify(result));
 expect(result.straight.contacts).toBeGreaterThan(0);
 expect(result.brief.contacts).toBeLessThan(result.straight.contacts);
 for(const ride of [result.brief,result.pass,result.long]){
  expect(ride.mounted).toBe(true);
  expect(ride.travel).toBeGreaterThan(crossing?10:14);
  expect(Math.abs(ride.side)).toBeLessThan(5.4);
 }
 expect(result.pass.contacts).toBe(0);
 expect(result.long.contacts).toBe(0);
});
