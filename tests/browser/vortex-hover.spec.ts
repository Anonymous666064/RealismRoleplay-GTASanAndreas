import {test,expect} from '@playwright/test';
import {endStoryMission} from './freeRoam';

test('the Vortex propeller drives and turns the hull without wheel contact',async({page})=>{
 await page.goto('/models.html');
 const runs=await page.evaluate(async()=>{
  const [{openStaticWorld},{openStaticWorldVehicles},{loadFixedWorldCar},{WorldCar},{Simulation},{loadWorldRoadMaterials},{THREE,RAPIER}]=await Promise.all([
   '/src/assets/staticWorldArchive.ts','/src/assets/staticWorldVehicles.ts','/src/assets/fixedWorldCar.ts','/src/simulation/WorldCar.ts',
   '/src/simulation/Simulation.ts','/src/assets/worldRoadMaterials.ts','/tests/fixtures/native-render-dependencies.ts',
  ].map(path=>import(path)));
  await RAPIER.init();const base=new URL('/play/world/',location.href).href;
  const assets=await loadFixedWorldCar(await openStaticWorldVehicles(await openStaticWorld(base)),{modelId:539,primaryColor:-1,secondaryColor:-1});
  const road=await loadWorldRoadMaterials(base);
  return [{x:0,y:0},{x:0,y:1},{x:1,y:1},{x:0,y:-1}].map(input=>{
   const sim=new Simulation(),car=new WorldCar(sim,new THREE.Scene(),assets,{x:0,y:45,z:0},road);
   try{
    car.setPedInAsDriver();
    for(let i=0;i<78;i++){car.beforeStep(1/60,input,false);sim.world.step();car.afterStep(1/60);}
    car.car.update(1);
    const blades=car.car.root.getObjectByName('static_prop'),blur=car.car.root.getObjectByName('moving_prop'),skirt=car.car.root.getObjectByName('misc_a');
    return {v:car.car.body.linvel(),turn:car.car.body.angvel().y,drive:car.gasPedal,contacts:car.wheelGround.filter(Boolean).length,
     propeller:car.hovercraftPropellerSpeed,bladeSine:blades?.matrix.elements[8],blurVisible:blur?.visible,skirtRearShear:skirt?.matrix.elements[9]};
   }finally{car.dispose();sim.dispose();}
  });
 });
 const [idle,forward,right,reverse]=runs;
 for(const run of runs)expect(run).toMatchObject({drive:0,contacts:0,blurVisible:false});
 expect(forward.propeller).toBeGreaterThan(idle.propeller);
 expect(reverse.propeller).toBeLessThan(idle.propeller);
 expect(Math.abs(forward.bladeSine)).toBeGreaterThan(.1);
 expect(forward.skirtRearShear).toBeGreaterThan(idle.skirtRearShear);
 expect(reverse.skirtRearShear).toBeLessThan(idle.skirtRearShear);
 expect(forward.v.z-idle.v.z).toBeLessThan(-1);
 expect(right.turn).toBeLessThan(-.03);
 expect(reverse.v.z-idle.v.z).toBeGreaterThan(.5);
});

test('the Vortex rides its suspension across open water and onto the beach',async({page})=>{
 test.setTimeout(240000);const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:90000});await endStoryMission(page);
 const state=()=>page.evaluate(()=>(window as any).__game.state());
 await expect.poll(async()=>(await state()).player.grounded).toBe(true);
 // Spawn a fresh Vortex over Santa Maria Beach and board it using the game's warp-in task.
 const pose={x:560,y:1.5,z:1950,heading:Math.PI};
 await page.evaluate(async({x,y,z,heading})=>{
  const game=(window as any).__game,car=await game.fleet().spawnScriptCar(539,{x,y,z},heading);
  car.frozen=true;game.carEntry().warpIn(car);
 },pose);
 // Hold the spawn until the terrain and water beneath it are ready.
 await expect.poll(()=>page.evaluate(({x,y,z})=>{
  const game=(window as any).__game,car=game.fleet().occupied;
  return car?.modelId===539&&game.groundAt(x,z,55)!=null&&car.waterLevel?.(x,-z,y,false)!=null;
 },pose),{timeout:60000}).toBe(true);
 expect((await state()).nativeCar.health).toBeGreaterThan(250);
 const vortex=(await state()).fleet.cars.find((c:any)=>c.modelId===539&&c.occupied).handle;
 await page.evaluate(({vortex,pose:{x,y,z,heading}})=>{
  const game=(window as any).__game;
  game.placeFleetCar('handle:'+vortex,x,y,z,heading);game.fleet().occupied.frozen=false;
 },{vortex,pose});
 await page.waitForTimeout(4000);
 const settled=(await state()).nativeCar;
 expect(settled.position.y).toBeGreaterThan(-1.2);expect(settled.position.y).toBeLessThan(1.5);
 expect(settled.wrecked).toBe(false);
 const wheelMaterials=()=>page.evaluate(()=>(window as any).__game.fleet().occupied.wheelGround.map((g:any)=>g?.material??null));
 await expect.poll(wheelMaterials).toEqual([39,39,39,39]);
 // Use four simulated seconds so terrain streaming and frame cadence do not shorten the run.
 const driveStart=await page.evaluate(()=>(window as any).__game.gameTimeMs());
 await page.keyboard.down('KeyW');
 try{await page.waitForFunction(start=>(window as any).__game.gameTimeMs()>=start+4000,driveStart,{timeout:20000});}
 finally{await page.keyboard.up('KeyW');}
 const driven=(await state()).nativeCar;
 expect(Math.hypot(driven.position.x-settled.position.x,driven.position.z-settled.position.z)).toBeGreaterThan(3);
 expect(driven.position.y).toBeGreaterThan(-1.2);
 expect(await wheelMaterials()).toContain(39);

 // Approach the real Santa Maria Beach slope from the water, with enough entry speed to reach the dry sand.
 await page.evaluate(handle=>{
  const game=(window as any).__game;
  game.placeFleetCar('handle:'+handle,560,1.5,1916,0);
 },vortex);
 await expect.poll(wheelMaterials).toEqual([39,39,39,39]);
 await page.evaluate(()=>{
  const car=(window as any).__game.fleet().occupied;
  car.car.body.setLinvel({x:0,y:0,z:-8},true);
 });
 await page.keyboard.down('KeyW');
 try{
  await page.waitForFunction(()=>{
   const materials=(window as any).__game.fleet().occupied.wheelGround.map((g:any)=>g?.material);
   return materials.includes(39)&&materials.includes(33);
  },undefined,{timeout:15000});
  await page.waitForFunction(()=>{
   const car=(window as any).__game.fleet().occupied;
   return car.car.body.translation().z<1908&&car.wheelGround.every((g:any)=>g?.material===33);
  },undefined,{timeout:15000});
 }finally{await page.keyboard.up('KeyW');}
 expect((await state()).nativeCar.wrecked).toBe(false);
 expect(errors).toEqual([]);
});
