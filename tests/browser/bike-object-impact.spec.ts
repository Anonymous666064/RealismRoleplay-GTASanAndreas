import {test,expect} from '@playwright/test';

test('loose objects use the moving impact and only motorcycles multiply object damage',async({page})=>{
 await page.goto('/models.html');
 const rows=await page.evaluate(async()=>{
  const [{openStaticWorld},{openStaticWorldVehicles},{loadFixedWorldBike},{WorldBike},{Simulation},{THREE,RAPIER}]=await Promise.all([
   '/src/assets/staticWorldArchive.ts','/src/assets/staticWorldVehicles.ts','/src/assets/fixedWorldBike.ts',
   '/src/simulation/WorldBike.ts','/src/simulation/Simulation.ts','/tests/fixtures/native-render-dependencies.ts'
  ].map(path=>import(/* @vite-ignore */path)));
  await RAPIER.init();
  const catalog=await openStaticWorldVehicles(await openStaticWorld(new URL('/play/world/',location.href).href));
  const rows=[];
  for(const modelId of [481,462,471]){
   const assets=await loadFixedWorldBike(catalog,{modelId,primaryColor:-1,secondaryColor:-1});
   for(const speed of modelId===471?[18,26]:[18])for(const loose of [true,false]){
    const sim=new Simulation(),scene=new THREE.Scene();
    sim.world.createCollider(RAPIER.ColliderDesc.cuboid(100,.5,100).setTranslation(0,-.5,0));
    sim.respawn={x:1.5,y:.55,z:2};sim.resetPlayer();sim.world.step();sim.player.grounded=true;
    const bike=new WorldBike(sim,scene,assets,{x:0,y:1.5,z:0},0);
    try{
     const tick=()=>{bike.beforeStep(1/60);sim.world.step();bike.afterStep();bike.update(1);};
     for(let i=0;i<40;i++)tick();
     bike.interact();
     if(!bike.occupied)throw Error('Rider did not mount '+modelId);
     const post=sim.world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(0,1,-4));
     const collider=sim.world.createCollider(RAPIER.ColliderDesc.cuboid(1,1,.15).setMass(10),post);
     const hits:number[]=[];
     const prop={effect:1,colDamageMultiplier:.01,uprootLimit:loose?0:9999,mass:10,turnMass:10,elasticity:.03,
      state:{health:1000,destroyed:false,exploded:false,renderDamaged:false},
      damaged:({damage}:{damage:number})=>hits.push(damage),
      uproot:(move:unknown,turn:unknown)=>{
       post.setBodyType(RAPIER.RigidBodyType.Dynamic,true);post.setLinvel(move,true);post.setAngvel(turn,true);return true;
      }};
     bike.propFor=(c:{handle:number})=>c.handle===collider.handle?prop:undefined;
     let intensity=0;
     const strongest=bike.strongestCollision.bind(bike);
     bike.strongestCollision=(...args:unknown[])=>{
      const hit=strongest(...args);
      if(hit)intensity=hit.intensity;
      return hit;
     };
     bike.body.setLinvel({x:0,y:0,z:-speed},true);
     for(let i=0;i<30&&!hits.length&&bike.occupied;i++)tick();
     rows.push({modelId,loose,approach:speed,intensity,hits,occupied:bike.occupied,speed:-bike.body.linvel().z,uprooted:bike.propsUprooted});
    }finally{bike.dispose();sim.dispose();}
   }
  }
  return rows;
 });
 console.log('Bike object contacts',JSON.stringify(rows));
 for(const row of rows){
  expect(row.hits,JSON.stringify(row)).toHaveLength(row.loose?1:2);
  if(row.loose){
   const fixed=rows.find(r=>r.modelId===row.modelId&&r.approach===row.approach&&!r.loose)!;
   expect(row.hits[0]).toBeCloseTo(fixed.hits[0],3);
  }else expect.soft(row.hits[0]/row.hits[1],JSON.stringify(row)).toBeCloseTo(row.modelId===462?3:1);
  expect.soft(row.uprooted).toBe(Number(row.loose));
  // The quad scales frontal impacts by .65. Its 18 m/s hit stays
  // below the 75 threshold, the higher speed must still throw the rider.
  const stays=row.loose||row.modelId===471&&row.approach===18;
  expect.soft(row.occupied,JSON.stringify(row)).toBe(stays);
  if(row.modelId===481)expect(row.intensity).toBeCloseTo(row.loose?2.94:26.99,0);
  if(row.loose)expect(row.speed).toBeGreaterThan(12);
 }
});
