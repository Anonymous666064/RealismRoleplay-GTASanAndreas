import {test,expect} from '@playwright/test';

test('a parked car survives the opening alley approach band, then retires off screen',async({page})=>{
 await page.goto('/models.html');
 const result=await page.evaluate(async()=>{
  const [{WorldFleet},{Simulation},{loadWorldRoadMaterials},{THREE,RAPIER}]=await Promise.all([
   '/src/simulation/WorldFleet.ts','/src/simulation/Simulation.ts','/src/assets/worldRoadMaterials.ts','/tests/fixtures/native-render-dependencies.ts'
  ].map(path=>import(/* @vite-ignore */ path)));
  await RAPIER.init();
  const sim=new Simulation(),base=new URL('/play/world/',location.href).href;
  sim.world.createCollider(RAPIER.ColliderDesc.cuboid(300,.5,300).setTranslation(2200,23.5,1200));
  sim.respawn={x:2239.367,y:24.05,z:1261.939};sim.resetPlayer();sim.world.step();
  const fleet=new WorldFleet(sim,new THREE.Scene(),await loadWorldRoadMaterials(base),undefined,base);
  let now=0;
  const id='alley';
  fleet.setGenerators([{id,source:'alley.ipl',sourceIndex:0,position:[2134.79,-1140.93,24],angle:0,modelId:549,
   primaryColor:-1,secondaryColor:-1,flags:0,alarmChance:0,doorLockChance:0,minDelay:0,maxDelay:0}]);
  const update=async()=>{
   fleet.update(now+=134);
   while(fleet.busy)await new Promise(r=>setTimeout(r,1));
   return fleet.carById(id);
  };
  try{
   await fleet.catalogReady;
   const original=await update();
   if(!original)throw Error('Missing original car');
   // Keep the player still through several passes after the start window.
   fleet.closeCounter=0;
   let replaced=0;
   for(let i=0;i<12;i++)if(await update()!==original)replaced++;
   const inBand={replaced,disposed:original.disposed};
   // Approach, back out across the edge, then leave the area.
   sim.player.position.x-=18;
   await update();
   sim.player.position.x+=20;
   const edge=await update()===original;
   sim.player.position.x+=60;
   fleet.canChangePopulation=()=>false;
   const visible=await update()===original;
   fleet.canChangePopulation=()=>true;
   const retired=await update()===undefined&&original.disposed;
   sim.player.position.x=2239.367;
   const next=await update();
   return {inBand,edge,visible,retired,recreated:!!next&&next!==original};
  }finally{fleet.dispose();sim.dispose();}
 });
 expect(result).toEqual({inBand:{replaced:0,disposed:false},edge:true,visible:true,retired:true,recreated:true});
});

test('a late BMX respects the driveway clear and every parked vehicle uses one slot',async({page})=>{
 await page.goto('/models.html');
 const result=await page.evaluate(async()=>{
  const [{WorldFleet},{Simulation},{loadWorldRoadMaterials},{THREE,RAPIER}]=await Promise.all([
   '/src/simulation/WorldFleet.ts','/src/simulation/Simulation.ts','/src/assets/worldRoadMaterials.ts','/tests/fixtures/native-render-dependencies.ts'
  ].map(path=>import(/* @vite-ignore */ path)));
  await RAPIER.init();
  const sim=new Simulation(),base=new URL('/play/world/',location.href).href;
  sim.world.createCollider(RAPIER.ColliderDesc.cuboid(120,.5,120).setTranslation(0,-.5,0));
  sim.respawn={x:0,y:.05,z:0};sim.resetPlayer();sim.world.step();
  sim.timeMinutes=12*60;
  const fleet=new WorldFleet(sim,new THREE.Scene(),await loadWorldRoadMaterials(base),undefined,base);
  const record=(modelId:number,x:number)=>({id:'spot'+x,source:'test.ipl',sourceIndex:x,position:[x,0,0],angle:0,
   modelId,primaryColor:-1,secondaryColor:-1,flags:0,alarmChance:0,doorLockChance:0,minDelay:0,maxDelay:0});
  const settle=async()=>{
   for(let i=0;i<500&&fleet.busy;i++)await new Promise(r=>setTimeout(r,5));
  };
  try{
   await fleet.catalogReady;
   let remaining=1;
   fleet.setGenerators([record(481,12),{...record(481,18),position:[18,22,0]},
    {...record(481,24),generateCount:()=>remaining}]);
   fleet.update(200);
   const pending=fleet.busy;
   fleet.clearCarsInArea({x:12,z:0},5);
   // A box clear uses renderer coordinates. A separate spot shuts off
   // while the same model is in flight.
   fleet.clearCarsInBox({x:20,y:3,z:-20},{x:16,y:-2,z:-24});
   remaining=0;
   await settle();
   const afterClear=fleet.bikes.size;
   // A visible boat can be generated out to 240 m.
   fleet.waterLevel=()=>0;fleet.sphereVisible=()=>true;
   const first=[record(430,200),record(476,32),record(481,55)];
   fleet.setGenerators(first);fleet.update(400);
   await settle();
   const loaded={boats:fleet.boats.size,planes:fleet.planes.size,bikes:fleet.bikes.size,busy:fleet.busy};
   // The plane must not count as both pending and parked. Of the three
   // new spots only two fit under the daytime cap of five.
   fleet.setGenerators([...first,record(549,65),record(549,75),{...record(549,85),flags:1}]);
   fleet.update(600);
   await settle();
   const cars=fleet.cars.size;
   const bike=Array.from<any>(fleet.bikes).find(b=>Math.round(b.body.translation().x)===55);
   if(!bike)throw Error('Missing parked bike');
   // Take the bike after the close-spawn window. The high priority spot remains eligible.
   fleet.closeCounter=0;bike.occupied=true;fleet.update(800);await settle();
   return {pending,afterClear,loaded,cars,afterMount:fleet.cars.size,bikes:fleet.bikes.size};
  }finally{fleet.dispose();sim.dispose();}
 });
 expect(result).toEqual({pending:true,afterClear:0,loaded:{boats:1,planes:1,bikes:1,busy:false},cars:2,afterMount:3,bikes:1});
});
