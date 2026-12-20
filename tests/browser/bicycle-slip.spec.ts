import {expect,test} from '@playwright/test';

test('bicycle side impacts, steering and spin resolve through the grip of the loaded tyres',async({page})=>{
 await page.goto('/models.html');
 const rows=await page.evaluate(async()=>{
  const [{openStaticWorld},{openStaticWorldVehicles},{loadFixedWorldBike},{loadWorldRoadMaterials},{WorldBike},{Simulation},{THREE,RAPIER}]=await Promise.all([
   '/src/assets/staticWorldArchive.ts','/src/assets/staticWorldVehicles.ts','/src/assets/fixedWorldBike.ts','/src/assets/worldRoadMaterials.ts',
   '/src/simulation/WorldBike.ts','/src/simulation/Simulation.ts','/tests/fixtures/native-render-dependencies.ts',
  ].map(name=>import(name)));
  await RAPIER.init();
  const url=new URL('/play/world/',location.href).href;
  const [catalog,road]=await Promise.all([openStaticWorldVehicles(await openStaticWorld(url)),loadWorldRoadMaterials(url)]);
  const results=[];
  for(const modelId of [481,509,510]){
   const assets=await loadFixedWorldBike(catalog,{modelId,primaryColor:-1,secondaryColor:-1});
   const sim=new Simulation(),scene=new THREE.Scene();
   sim.player.position={x:5,y:1,z:3};
   sim.world.createCollider(RAPIER.ColliderDesc.cuboid(80,.25,80).setTranslation(0,-.25,0));
   const bike=new WorldBike(sim,scene,assets,{x:0,y:1,z:0},0,road);
   try{
    const dt=1/60;
    for(let i=0;i<60;i++){bike.beforeStep(dt);sim.world.step();bike.afterStep();}
    bike.finishEnter();
    const y=bike.body.translation().y;
    function sample(side:number,turn=0,wet=0,spin=0,steps=1){
     bike.place({x:0,y,z:0},{x:0,y:0,z:0,w:1});
     bike.rawSteer=bike.steer=bike.lean=bike.pedalCoefficient=0;
     bike.body.setLinvel({x:side,y:0,z:-12},true);
     bike.body.setAngvel({x:0,y:spin,z:0},true);
     bike.wetRoads=wet;bike.lineMaterials.fill(1);
     for(let i=0;i<steps;i++){
      bike.beforeStep(dt,{throttle:0,steer:turn,brake:false});
      if(i+1<steps){sim.world.step();bike.afterStep();}
     }
     const v=bike.body.linvel();
     return {x:v.x,z:v.z,yaw:bike.body.angvel().y,lean:bike.lean,states:[...bike.tyreStates],contacts:bike.wheelContacts()};
    }
    const grip={modelId,dry:sample(4),wet:sample(4,0,1),opposite:sample(-4),spin:sample(0,0,0,3),
     right:sample(0,1),left:sample(0,-1),recover:sample(4,0,0,0,20),turn:sample(0,1,0,0,20)};
    const place=(x:number)=>{
     bike.place({x,y,z:0},{x:0,y:0,z:0,w:1});
     bike.rawSteer=bike.steer=bike.lean=bike.pedalCoefficient=0;
     bike.beforeStep(dt,{throttle:0,steer:0,brake:false});
     return bike.body.isEnabled();
    };
    // A placement on unloaded terrain cannot keep a valid placement
    // frozen until the periodic streaming check expires.
    const unloaded=place(95),loaded=place(0);
    // A moving deck with solid terrain below keeps the same grip limit.
    sim.world.createCollider(RAPIER.ColliderDesc.cuboid(10,.5,10).setTranslation(115,-4,0));
    const deck=sim.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicVelocityBased()
     .setTranslation(115,-.25,0).setLinvel(4,0,0));
    sim.world.createCollider(RAPIER.ColliderDesc.cuboid(10,.25,10),deck);
    sim.world.step();
    const enabled=place(115);
    results.push({...grip,stream:{unloaded,loaded,enabled,side:bike.body.linvel().x}});
   }finally{bike.dispose();sim.dispose();}
  }
  return results;
 });
 console.log('Side grip',JSON.stringify(rows));
 for(const r of rows){
  expect(r.stream).toMatchObject({unloaded:false,loaded:true,enabled:true});
  // Two slipping tyres supply 0.27 m/s each on a moving dry surface.
  // The bike itself starts stationary so it has no aerodynamic drag.
  expect(r.stream.side).toBeCloseTo(.54,5);
  expect(r.dry.contacts).toEqual({front:true,rear:true});
  // Both tyres at the dry adhesion limit can correct at most 0.6 m/s
  // in a 60 Hz step. A strike must not lose all lateral momentum.
  expect.soft(r.dry.x).toBeGreaterThanOrEqual(3.399);
  expect.soft(r.dry.x).toBeLessThan(4);
  expect.soft(r.dry.states).toEqual([2,2]);
  expect.soft(r.wet.x).toBeGreaterThan(r.dry.x);
  expect.soft(r.wet.x).toBeLessThan(4);
  expect.soft(r.opposite.x).toBeCloseTo(-r.dry.x,5);
  expect.soft(r.spin.yaw).toBeGreaterThan(0);
  expect.soft(r.spin.yaw).toBeLessThan(3);
  expect.soft(r.right.yaw).toBeLessThan(0);
  expect.soft(r.right.x).toBeGreaterThan(0);
  expect.soft(r.left.x).toBeCloseTo(-r.right.x,5);
  expect.soft(r.left.yaw).toBeCloseTo(-r.right.yaw,5);
  expect.soft(Math.abs(r.recover.x)).toBeLessThan(2);
  expect.soft(r.turn.yaw).toBeLessThan(-.2);
  expect.soft(r.turn.x).toBeGreaterThan(1);
 }
});
