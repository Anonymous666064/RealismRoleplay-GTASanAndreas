import {expect,test} from '@playwright/test';

test('a rider brakes for the destination but carries speed through a route point',async({page})=>{
 await page.goto('/models.html');
 const runs=await page.evaluate(async()=>{
  const [{openStaticWorld},{openStaticWorldVehicles},{loadFixedWorldBike},{WorldBike},{Simulation},{ScriptCarMissions},{THREE,RAPIER}]=await Promise.all([
   '/src/assets/staticWorldArchive.ts','/src/assets/staticWorldVehicles.ts','/src/assets/fixedWorldBike.ts','/src/simulation/WorldBike.ts',
   '/src/simulation/Simulation.ts','/src/simulation/ScriptCarMissions.ts','/tests/fixtures/native-render-dependencies.ts',
  ].map(p=>import(p)));
  await RAPIER.init();
  const catalog=await openStaticWorldVehicles(await openStaticWorld(new URL('/play/world/',location.href).href));
  async function run(speed:number,throughPoint=false){
   const sim=new Simulation(),scene=new THREE.Scene(),dt=1/60;
   sim.world.createCollider(RAPIER.ColliderDesc.cuboid(80,.5,80).setTranslation(0,-.5,0));
   sim.player.position={x:14,y:1,z:18};
   const bike=new WorldBike(sim,scene,await loadFixedWorldBike(catalog,{modelId:481,primaryColor:-1,secondaryColor:-1}),{x:0,y:1,z:0},0);
   const ai=new ScriptCarMissions(()=>undefined);
   try{
    for(let i=0;i<60;i++){bike.beforeStep(dt);sim.world.step();bike.afterStep();}
    bike.ambientRider=true;
    bike.body.setLinvel({x:0,y:0,z:-speed},true);
    bike.pedalCoefficient=10;
    const goal={x:0,y:bike.body.translation().y-.509,z:-15};
    const task=ai.startCoordinateTask(bike,goal,{mode:2,cruise:23,style:0,throughPoint});
    let entrySpeed:number|undefined;
    for(let i=0;i<240;i++){
     ai.step(dt);
     if(!task.running())entrySpeed??=-bike.body.linvel().z;
     bike.beforeStep(dt,bike.autopilotInput());sim.world.step();bike.afterStep();
    }
    return {entrySpeed,offset:goal.z-bike.body.translation().z,speed:Math.abs(bike.body.linvel().z)};
   }finally{bike.dispose();sim.dispose();}
  }
  // The marked rider in the opening convoy approached the last point at 20.68 m/s.
  return [await run(20.68),await run(8),await run(20.68,true)];
 });
 console.log('arrival',JSON.stringify(runs));
 for(const run of runs.slice(0,2)){
  expect(run.entrySpeed).toBeDefined();
  expect(Math.abs(run.offset)).toBeLessThan(3);
  expect(run.speed).toBeLessThan(.2);
 }
 expect(runs[2].entrySpeed).toBeGreaterThan(18);
});
