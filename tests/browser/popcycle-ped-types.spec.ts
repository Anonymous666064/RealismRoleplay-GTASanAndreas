import {test,expect} from '@playwright/test';
import {endStoryMission} from './freeRoam';

test('street spawns follow the popcycle ped targets: gang deficits make gang parties, other-only zones make civilians',async({page})=>{
 test.setTimeout(180000);await page.goto('/models.html');const result=await page.evaluate(async()=>{
  const [{WorldPedestrians},{WantedSystem},{Simulation},{THREE,RAPIER}]=await Promise.all(['/src/simulation/WorldPedestrians.ts','/src/simulation/WantedSystem.ts','/src/simulation/Simulation.ts','/tests/fixtures/native-render-dependencies.ts'].map(p=>import(/* @vite-ignore */ p)));
  await RAPIER.init();const sim=new Simulation(),scene=new THREE.Scene(),base=new URL('/play/world/',location.href).href;
  sim.world.createCollider(RAPIER.ColliderDesc.cuboid(200,.5,200).setTranslation(2490,12,1680));
  sim.respawn={x:2490,y:12.55,z:1680};sim.resetPlayer();sim.world.step();sim.player.grounded=true;
  const run=async(targets:any)=>{
   const crowd=new WorldPedestrians(sim,scene,base,()=>undefined,new WantedSystem()) as any;
   crowd.gangTurf=()=>({gang:0,strength:255});crowd.gangsNeeded=()=>1;crowd.pedTargets=()=>targets;
   crowd.pedZone=()=>({zoneType:0,city:0,groups:[100,...Array(17).fill(0)]});
   try{
    for(let i=0;i<300&&crowd.snapshot().people.length<6;i++){crowd.update(i*1600);await new Promise(r=>setTimeout(r,20));}
    const people=crowd.snapshot().people.filter((p:any)=>!p.officer);
    return {count:people.length,gang:people.filter((p:any)=>p.gang===0).length,civilians:people.filter((p:any)=>p.gang===undefined).length};
   }finally{crowd.dispose();}
  };
  try{
   const strengths=[255,...Array(9).fill(0)];
   const gangs=await run({dealers:0,gangs:12,cops:0,other:0,gangStrengths:strengths});
   const civilians=await run({dealers:0,gangs:0,cops:0,other:12,gangStrengths:strengths});
   return {gangs,civilians};
  }finally{sim.dispose();}
 });
 expect(result.gangs.count).toBeGreaterThan(0);
 expect(result.gangs.civilians).toBe(0);
 expect(result.gangs.gang).toBe(result.gangs.count);
 expect(result.civilians.count).toBeGreaterThan(0);
 expect(result.civilians.gang).toBe(0);
});

test('random script passengers choose separate models while their seats are loading',async({page})=>{
 test.setTimeout(90000);
 await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await endStoryMission(page);
 await page.waitForFunction(()=>{const g=(window as any).__game;return g.pedestrians()?.snapshot().ready&&g.sim.player.grounded;});
 const start=await page.evaluate(()=>(window as any).__game.sim.player.position);
 await page.keyboard.down('KeyW');
 try{
  await expect.poll(()=>page.evaluate(p=>{
   const q=(window as any).__game.sim.player.position;
   return Math.hypot(q.x-p.x,q.z-p.z);
  },start)).toBeGreaterThan(1);
 }finally{await page.keyboard.up('KeyW');}
 const result=await page.evaluate(async()=>{
  const g=(window as any).__game,m=g.missionForProfiling(),crowd=g.pedestrians(),p=g.sim.player.position;
  const car=m.vehicles.create(492,{x:p.x+8,y:-p.z,z:-100},0);
  await m.vehicles.whenSettled(car);
  const driver=m.peds.createInCar(4,'male01',car,'driver');
  await m.peds.pool.whenSettled(driver);
  const original=crowd.roster;
  crowd.roster={loaded:['male01','bmyst','wmyst'],acceptable:()=>true,update:()=>{}};
  try{
   const riders=[m.peds.createRandomInCar(car,0),m.peds.createRandomInCar(car,1)];
   const peds=await Promise.all(riders.map(h=>m.peds.pool.whenSettled(h)));
   return {driver:m.peds.entity(driver)?.model,passengers:peds.map(ped=>ped?.model?.toLowerCase()).sort()};
  }finally{crowd.roster=original;}
 });
 expect(result).toEqual({driver:'male01',passengers:['bmyst','wmyst']});
});

test('random script occupants follow the vehicle-specific models, including Streak passengers',async({page})=>{
 test.setTimeout(90000);
 await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await endStoryMission(page);
 await page.waitForFunction(()=>{
  const g=(window as any).__game;
  return g.pedestrians()?.snapshot().ready&&g.police()?.defaultOfficerModel()==='lapd1'&&g.sim.player.grounded;
 });
 const result=await page.evaluate(async()=>{
  const {ZonePedRoster}=await import(/* @vite-ignore */ ('/src/simulation/nativePedRoster.ts' as string));
  const g=(window as any).__game,m=g.missionForProfiling(),crowd=g.pedestrians(),p=g.sim.player.position;
  const models=[596,427,490,416,407];
  const cars=models.map((id,i)=>m.vehicles.create(id,{x:p.x+8+i*6,y:-p.z,z:p.y},0));
  const train=m.runtime.world.createMissionTrain(11,1725.55,-1953.278,12.5,false);
  await Promise.all([...cars,train].map(h=>m.vehicles.whenSettled(h)));
  const carriage=m.runtime.world.trainCarriage(train,1);
  if(m.vehicles.entity(carriage)?.modelId!==570)throw new Error('Expected a Streak carriage');
  const original=crowd.roster,roster=new ZonePedRoster([]);
  roster.slots[0]='swmyst';
  crowd.roster=roster;
  try{
   const references=crowd.populationModelReferences;
   // Give the train test a controlled reference count: the occupation scan is not the ordinary vehicle picker.
   const sampleTrain=async(h:number)=>{
    const ped=m.peds.createRandomInCar(h,0);
    return (await m.peds.pool.whenSettled(ped))?.model?.toLowerCase();
   };
   crowd.populationModelReferences=()=>new Map();
   let trainModel:string|undefined,trainFallback:string|undefined;
   try{
    trainModel=await sampleTrain(carriage);
    crowd.populationModelReferences=()=>new Map([['swmyst',1]]);
    const ped=m.peds.createRandomInCar(carriage,1);
    trainFallback=(await m.peds.pool.whenSettled(ped))?.model?.toLowerCase();
   }finally{crowd.populationModelReferences=references;}
   const riders=[...cars.map(h=>m.peds.createRandomInCar(h,0)),m.peds.createRandomInCar(cars[1],'driver')];
   const peds=await Promise.all(riders.map(h=>m.peds.pool.whenSettled(h)));
   return {models:peds.map(ped=>ped?.model?.toLowerCase()),train:trainModel,trainFallback};
  }finally{crowd.roster=original;}
 });
 expect(result).toEqual({models:['lapd1','swat','fbi','laemt1','lafd1','swat'],train:'swmyst',trainFallback:'male01'});
});

for(const fixture of [{type:16,model:'male01',random:false},{type:13,model:'triada',random:true}])
test(`a scripted rider keeps its population slot when detaching (${fixture.model})`,async({page})=>{
  test.setTimeout(90000);
  await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
  await endStoryMission(page);
  await page.waitForFunction(()=>{const g=(window as any).__game;return g.pedestrians()?.snapshot().ready&&g.sim.player.grounded;});
  const handle=await page.evaluate(()=>{
   const g=(window as any).__game,m=g.missionForProfiling(),p=g.sim.player.position;
   return m.vehicles.create(492,{x:p.x+8,y:-p.z,z:-100},0);
  });
  await page.waitForFunction(h=>!!(window as any).__game.missionForProfiling().vehicles.entity(h),handle);
  const rider=await page.evaluate(({handle,fixture})=>{
   const g=(window as any).__game,m=g.missionForProfiling();
   if(!fixture.random)return m.peds.createInCar(fixture.type,fixture.model,handle,'driver');
   const car=m.vehicles.entity(handle),occupants=g.occupants(),original=occupants.driverModel;
   occupants.driverModel=function(target:unknown){return target===car?fixture.model:original.call(this,target);};
   return m.peds.createRandomInCar(handle,'driver');
  },{handle,fixture});
  await page.waitForFunction(h=>!!(window as any).__game.missionForProfiling().peds.entity(h),rider);
  const counts=await page.evaluate(async ({rider:h,fixture})=>{
   const g=(window as any).__game,crowd=g.pedestrians(),m=g.missionForProfiling(),c=crowd.catalog;
   const count=()=>crowd.populationCounts().byGang[fixture.type-7];
   const original=c.character;
   let finish!:()=>void,requested!:()=>void;
   const load=new Promise<void>(resolve=>{finish=resolve;});
   const started=new Promise<void>(resolve=>{requested=resolve;});
   c.character=async(name:string)=>{if(name.toLowerCase()===fixture.model){requested();await load;}return original.call(c,name);};
   const before=count(),p=g.sim.player.position;
   m.peds.detachFromCar(h,{x:p.x+3,y:-p.z,z:p.y});
   const pending=count(),stillSeated=!!m.peds.rideOf(h);
   await started;
   const held=count();finish();c.character=original;
   return {before,pending,held,stillSeated};
  },{rider,fixture});
  expect(counts).toEqual({before:1,pending:1,held:1,stillSeated:false});
  await expect.poll(()=>page.evaluate(({rider,fixture})=>{
   const g=(window as any).__game,ped=g.missionForProfiling().peds.entity(rider);
   return {count:g.pedestrians().populationCounts().byGang[fixture.type-7],type:ped?.scriptPedType,model:ped?.modelRef?.toLowerCase()};
  },{rider,fixture})).toEqual({count:1,type:fixture.type,model:fixture.model});
});
