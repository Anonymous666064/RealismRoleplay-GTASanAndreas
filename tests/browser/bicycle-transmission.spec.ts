import {expect,test} from '@playwright/test';

test('a turning bicycle uses first gear at rest and shifts before applying rear wheel thrust',async({page})=>{
 await page.goto('/models.html');
 const runs=await page.evaluate(async()=>{
  const [{openStaticWorld},{openStaticWorldVehicles},{loadFixedWorldBike},{WorldBike},{Simulation},{THREE,RAPIER}]=await Promise.all([
   '/src/assets/staticWorldArchive.ts','/src/assets/staticWorldVehicles.ts','/src/assets/fixedWorldBike.ts',
   '/src/simulation/WorldBike.ts','/src/simulation/Simulation.ts','/tests/fixtures/native-render-dependencies.ts',
  ].map(path=>import(path)));
  await RAPIER.init();
  const catalog=await openStaticWorldVehicles(await openStaticWorld(new URL('/play/world/',location.href).href));
  const runs=[];
  for(const modelId of [481,509,510]){
   const assets=await loadFixedWorldBike(catalog,{modelId,primaryColor:-1,secondaryColor:-1});
   const sim=new Simulation(),dt=1/60;
   sim.player.position={x:5,y:1,z:3};
   sim.world.createCollider(RAPIER.ColliderDesc.cuboid(80,.25,80).setTranslation(0,-.25,0));
   const bike=new WorldBike(sim,new THREE.Scene(),assets,{x:0,y:1,z:0},0);
   try{
    for(let i=0;i<60;i++){bike.beforeStep(dt);sim.world.step();bike.afterStep();}
    bike.finishEnter();
    const y=bike.body.translation().y;
    // Steering avoids the extra straight-line pedal impulse. Record the
    // actual rear drive request as well as the resulting change in speed.
    const apply=bike.stepBikeTyres;
    let thrust=0;
    bike.stepBikeTyres=function(...args:any[]){
     thrust=args[6].thrust;
     return apply.apply(this,args);
    };
    function drive(speed:number,throttle:number){
     bike.place({x:0,y,z:0},{x:0,y:0,z:0,w:1});
     bike.gear=1;
     bike.body.setLinvel({x:0,y:0,z:-speed},true);
     bike.body.setAngvel({x:0,y:0,z:0},true);
     bike.beforeStep(dt,{throttle,steer:1,brake:false});
     return {gear:bike.gear,thrust,delta:-bike.body.linvel().z-speed,boost:bike.playerBoost};
    }
    runs.push({modelId,start:drive(0,1),gentle:drive(0,6/255),high:drive(19.75,1),reverse:drive(-1.15,-1)});
   }finally{bike.dispose();sim.dispose();}
  }
  return runs;
 });
 console.log('Bicycle drive',JSON.stringify(runs));
 for(const {modelId,start,gentle,high,reverse} of runs){
  // iOS CalculateDriveAcceleration at 50/60, in native velocity units.
  const mountain=modelId===510;
  expect(start.boost).toBe(false);
  expect(start.thrust).toBe(mountain ? 0.003333332948386669 : 0.0019200000679120421);
  expect(start.delta).toBeCloseTo(start.thrust*50,5);
  expect(gentle.delta).toBeCloseTo(start.delta*6/255,6);
  expect(high.gear).toBe(mountain?3:5);
  expect(high.thrust).toBe(mountain ? 0.0009629628621041775 : 0.00048000001697801054);
  expect(reverse.gear).toBe(0);
  expect(reverse.thrust).toBe(mountain?-.0029999997932463884:-.00215999991632998);
 }
});
