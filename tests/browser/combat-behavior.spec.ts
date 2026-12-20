import {test,expect} from '@playwright/test';
test('peds only appear in view far out, bullets cause damage without universal knockdown, one-star police hold fire until the suspect holds a gun',async({page})=>{
 test.setTimeout(90000);await page.goto('/models.html');
 const result=await page.evaluate(async()=>{
  const [{WorldPedestrians},{WantedSystem},{Simulation},{THREE,RAPIER}]=await Promise.all(['/src/simulation/WorldPedestrians.ts','/src/simulation/WantedSystem.ts','/src/simulation/Simulation.ts','/tests/fixtures/native-render-dependencies.ts'].map(p=>import(p)));
  await RAPIER.init();const sim=new Simulation(),scene=new THREE.Scene(),law=new WantedSystem();sim.world.createCollider(RAPIER.ColliderDesc.cuboid(200,.5,200).setTranslation(2490,12,1680));sim.respawn={x:2490,y:12.55,z:1680};sim.resetPlayer();sim.world.step();
  const crowd=new WorldPedestrians(sim,scene,new URL('/play/world/',location.href).href,()=>undefined,law);crowd.canSpawn=()=>false;
  try{
   for(let i=0;i<200&&!crowd.snapshot().ready;i++)await new Promise(r=>setTimeout(r,20));
   crowd.update(0);await new Promise(r=>setTimeout(r,200));const p0=sim.player.position,hidden=crowd.snapshot().people.filter((p:any)=>Math.hypot(p.position.x-p0.x,p.position.z-p0.z)<42).length;
   crowd.canSpawn=()=>true;
   for(let i=1;i<200&&!crowd.targets().length;i++){crowd.update(i*1600);await new Promise(r=>setTimeout(r,20));}
   const target=crowd.targets()[0];crowd.damageCollider(target.handle,10,{x:0,z:1},'bullet');const hurt=crowd.snapshot().people.find((p:any)=>p.id===0);
   law.setLevel(2);for(let i=300;i<500&&!crowd.snapshot().people.some((p:any)=>p.officer);i++){crowd.update(i*1600);await new Promise(r=>setTimeout(r,20));}
   let shots=0;crowd.onShot=()=>shots++;law.setLevel(1);
   for(let i=0;i<180;i++){crowd.beforeStep(1/60,[]);sim.world.step();crowd.afterStep();}const oneStar=shots;
   // CTaskComplexPolicePursuit::SetWeapon: at one star the pistol comes out once the suspect holds a gun.
   // (Raising the level instead would not do it: a cop keeps a drawn nightstick above one star.)
   crowd.playerArmed=()=>true;sim.player.health=1000;
   for(let i=0;i<600;i++){crowd.beforeStep(1/60,[]);sim.world.step();crowd.afterStep();}
   return {hidden,hurt,oneStar,shots,error:crowd.snapshot().error};
  }finally{crowd.dispose();sim.dispose();}
 });
 // CPopulation::Update: a spot the camera sees only takes a ped 42.5 to 50.5 units out.
 expect(result.hidden).toBe(0);expect(result.hurt.health).toBe(90);expect(result.hurt.state).toBe('flee');expect(result.oneStar).toBe(0);expect(result.shots).toBeGreaterThan(2);expect(result.error).toBeNull();
});

test('a pending gang spawn is discarded if the camera turns toward its nearby node',async({page})=>{
 await page.goto('/models.html');
 const result=await page.evaluate(async()=>{
  const [{WorldPedestrians},{Simulation},{GangPedRoster},{THREE,RAPIER}]=await Promise.all(['/src/simulation/WorldPedestrians.ts','/src/simulation/Simulation.ts','/src/simulation/nativePedRoster.ts','/tests/fixtures/native-render-dependencies.ts'].map(p=>import(p)));
  await RAPIER.init();const sim=new Simulation();
  sim.world.createCollider(RAPIER.ColliderDesc.cuboid(40,.5,40).setTranslation(2490,12,1680));
  sim.respawn={x:2490,y:12.55,z:1680};sim.resetPlayer();sim.world.step();
  const crowd=new WorldPedestrians(sim,new THREE.Scene(),new URL('/play/world/',location.href).href,()=>undefined);
  try{
   for(let i=0;i<200&&!crowd.snapshot().ready;i++)await new Promise(r=>setTimeout(r,20));
   if(!crowd.snapshot().ready)throw new Error('Pedestrian catalog did not load');
   const catalog=crowd.catalog,character=catalog.character.bind(catalog);
   crowd.gangRoster=new GangPedRoster(catalog.gangs,()=>0);crowd.gangRoster.update(1,1);
   const node={address:{area:-1,node:0},position:[2490,-1660,12.5],kind:'pedestrian',linkCount:0};
   let hidden=true,loading=false,release!:()=>void;
   const gate=new Promise<void>(resolve=>{release=resolve;});
   crowd.canSpawn=()=>hidden;
   catalog.character=async(model:string)=>{loading=true;await gate;return character(model);};
   const pending=crowd.spawnGangParty(0,1,node,sim.worldFocus);
   if(!loading){release();throw new Error('The candidate did not reach the model loader');}
   hidden=false;release();await pending;
   const visible=crowd.snapshot().people.length;
   hidden=true;await crowd.spawnGangParty(0,1,node,sim.worldFocus);
   return {visible,hidden:crowd.snapshot().people.length};
  }finally{crowd.dispose();sim.dispose();}
 });
 expect(result).toEqual({visible:0,hidden:1});
});

test('gangs and dealers use the same visible and hidden creation bands as other street peds',async({page})=>{
 await page.goto('/models.html');
 const result=await page.evaluate(async()=>{
  const [{WorldPedestrians},{Simulation},{GangPedRoster},{THREE,RAPIER}]=await Promise.all(['/src/simulation/WorldPedestrians.ts','/src/simulation/Simulation.ts','/src/simulation/nativePedRoster.ts','/tests/fixtures/native-render-dependencies.ts'].map(p=>import(p)));
  await RAPIER.init();const sim=new Simulation();
  sim.world.createCollider(RAPIER.ColliderDesc.cuboid(100,.5,100).setTranslation(2490,12,1680));
  sim.respawn={x:2490,y:12.55,z:1680};sim.resetPlayer();sim.world.step();
  const crowd=new WorldPedestrians(sim,new THREE.Scene(),new URL('/play/world/',location.href).href,()=>undefined);
  try{
   for(let i=0;i<200&&!crowd.snapshot().ready;i++)await new Promise(r=>setTimeout(r,20));
   if(!crowd.snapshot().ready)throw new Error('Pedestrian catalog did not load');
   crowd.gangRoster=new GangPedRoster(crowd.catalog.gangs,()=>0);crowd.gangRoster.update(1,1);
   const dealerModel=crowd.catalog.dealers.find((model:string)=>crowd.catalog.hasModel(model));
   if(!dealerModel)throw new Error('No dealer model in the pedestrian catalog');
   await crowd.catalog.retainCharacter(dealerModel);
   const dealer=crowd.ambientDealerModel();
   if(!dealer)throw new Error('Dealer model is not resident');
   const run=async(kind:'gang'|'dealer',distance:number,hidden:boolean)=>{
    crowd.canSpawn=()=>hidden;
    const node={address:{area:-1,node:0},position:[2490,-(1680+distance),12.5],kind:'pedestrian',linkCount:0};
    const before=crowd.people.length;
    if(kind==='gang')await crowd.spawnGangParty(0,1,node,sim.worldFocus);
    else crowd.spawnDealer(node,sim.worldFocus,dealer);
    return crowd.people.length-before;
   };
   return {
    gangNearVisible:await run('gang',20,false),gangFarVisible:await run('gang',46,false),gangNearHidden:await run('gang',20,true),
    dealerNearVisible:await run('dealer',20,false),dealerFarVisible:await run('dealer',46,false),dealerNearHidden:await run('dealer',20,true),
   };
  }finally{crowd.dispose();sim.dispose();}
 });
 expect(result).toEqual({gangNearVisible:0,gangFarVisible:1,gangNearHidden:1,dealerNearVisible:0,dealerFarVisible:1,dealerNearHidden:1});
});

test('a scripted sprint uses a sprint clip and covers more ground than a run',async({page})=>{
 await page.goto('/models.html');
 const result=await page.evaluate(async()=>{
  const [{WorldPedestrians},{Simulation},{THREE,RAPIER}]=await Promise.all(['/src/simulation/WorldPedestrians.ts','/src/simulation/Simulation.ts','/tests/fixtures/native-render-dependencies.ts'].map(p=>import(p)));
  await RAPIER.init();const sim=new Simulation();
  sim.world.createCollider(RAPIER.ColliderDesc.cuboid(40,.5,40).setTranslation(2490,12,1680));
  sim.respawn={x:2490,y:12.55,z:1670};sim.resetPlayer();sim.world.step();
  const crowd=new WorldPedestrians(sim,new THREE.Scene(),new URL('/play/world/',location.href).href,()=>undefined);
  try{
   const peds=await Promise.all([2488,2492].map(x=>crowd.spawnScripted('MALE01',{x,y:12.55,z:1680},0)));
   for(const [i,ped] of peds.entries()){
    if(!ped)throw new Error('Scripted pedestrian did not load');
    crowd.giveOrder(ped,{kind:'goToPoint',x:ped.actor.player.position.x,y:-1710,z:13.55,moveState:i?7:6,radius:.5,moveStateRadius:2,seconds:10});
   }
   const tick=()=>{crowd.beforeStep(1/60,[]);sim.world.step();crowd.afterStep();};
   for(let i=0;i<60;i++)tick();
   const start=peds.map(ped=>ped.actor.player.position.z);
   for(let i=0;i<60;i++)tick();
   return peds.map((ped,i)=>({action:ped.view.currentAction,metres:ped.actor.player.position.z-start[i]}));
  }finally{crowd.dispose();sim.dispose();}
 });
 expect(result.map(p=>p.action)).toEqual(['run','sprint']);
 expect(result[0].metres).toBeGreaterThan(3.5);
 expect(result[1].metres).toBeGreaterThan(result[0].metres+1);
});

test('vehicle spawn revalidates authorization after model load and keeps distant low-detail cars visible',async({page})=>{
 test.setTimeout(90000);await page.goto('/models.html');const result=await page.evaluate(async()=>{
 const [{WorldFleet},{Simulation},{loadWorldRoadMaterials},{THREE,RAPIER}]=await Promise.all(['/src/simulation/WorldFleet.ts','/src/simulation/Simulation.ts','/src/assets/worldRoadMaterials.ts','/tests/fixtures/native-render-dependencies.ts'].map(p=>import(p)));
 await RAPIER.init();const sim=new Simulation(),scene=new THREE.Scene(),base=new URL('/play/world/',location.href).href;sim.world.createCollider(RAPIER.ColliderDesc.cuboid(200,.5,200).setTranslation(0,-.5,0));sim.respawn={x:20,y:0,z:20};sim.resetPlayer();sim.world.step();
 const fleet=new WorldFleet(sim,scene,await loadWorldRoadMaterials(base),undefined,base);
 try{
  let publish=true;const pending=fleet.spawnTrafficCar(596,{x:0,y:0,z:0},0,()=>publish);publish=false;const canceled=await pending;
  const rejected=canceled===undefined&&fleet.cars.size===0;
  const car=await fleet.spawnTrafficCar(596,{x:0,y:0,z:0},0);if(!car)throw Error('No car');sim.player.position={x:0,y:0,z:150};car.beforeStep(1/60,{x:0,y:0},false);
  const low=car.car.setViewDistance(150**2,1),visible=car.car.root.visible,far=car.car.setViewDistance(220**2,1);
  return {rejected,visible,low:low.detail,far:far.detail};
 }finally{fleet.dispose();sim.dispose();}
 });expect(result).toEqual({rejected:true,visible:true,low:'low',far:'culled'});
});
