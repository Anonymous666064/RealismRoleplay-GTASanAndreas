import {test,expect} from '@playwright/test';

test('a bike ridden into a ped knocks him down and rides on through him',async({page})=>{
 test.setTimeout(180000);const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/models.html');const result=await page.evaluate(async()=>{
  const [{openStaticWorld},{openStaticWorldVehicles},{loadFixedWorldBike},{WorldBike},{WorldPedestrians},{WantedSystem},{Simulation},{THREE,RAPIER}]=await Promise.all(['/src/assets/staticWorldArchive.ts','/src/assets/staticWorldVehicles.ts','/src/assets/fixedWorldBike.ts','/src/simulation/WorldBike.ts','/src/simulation/WorldPedestrians.ts','/src/simulation/WantedSystem.ts','/src/simulation/Simulation.ts','/tests/fixtures/native-render-dependencies.ts'].map(p=>import(/* @vite-ignore */ p)));
  await RAPIER.init();const base=new URL('/play/world/',location.href).href;
  const catalog=await openStaticWorldVehicles(await openStaticWorld(base));
  const sim=new Simulation(),scene=new THREE.Scene();
  sim.world.createCollider(RAPIER.ColliderDesc.cuboid(200,.5,200).setTranslation(2490,12,1680));
  sim.respawn={x:2491.5,y:12.55,z:1702};sim.resetPlayer();sim.world.step();sim.player.grounded=true;
  const law=new WantedSystem(),crowd=new WorldPedestrians(sim,scene,base,()=>undefined,law) as any;
  crowd.pedTargets=()=>({dealers:0,gangs:0,cops:0,other:1,gangStrengths:Array(10).fill(0)});
  const bike=new WorldBike(sim,scene,await loadFixedWorldBike(catalog,{modelId:461,primaryColor:-1,secondaryColor:-1}),{x:2490,y:13.5,z:1700},0);
  crowd.bikes=()=>[{body:bike.body,nativeBody:bike.nativeBody,occupied:bike.occupied,boundRadius:bike.boundRadius}];
  try{
   for(let i=0;i<300&&crowd.snapshot().people.length<1;i++){crowd.update(i*1600);await new Promise(r=>setTimeout(r,20));}
   const ped=crowd.people[0];if(!ped)throw new Error('no ped');
   const stand=(p:any,x:number,z:number)=>{p.actor.player.position={x,y:12.55,z};p.loiter=true;p.flee=0;p.body.setTranslation({x,y:13.45,z},true);p.body.setNextKinematicTranslation({x,y:13.45,z});p.collider.setTranslation({x,y:13.45,z});};
   stand(ped,2490,1685);
   for(let i=0;i<20;i++){crowd.beforeStep(1/60,[]);bike.beforeStep(1/60);sim.world.step();crowd.afterStep();bike.afterStep();}
   bike.interact();
   // Ride at the ped (heading 0 drives toward -z), holding him where he stands until he is struck.
   bike.body.setLinvel({x:0,y:0,z:-12},true);
   let struck=-1,speedAt=0;
   for(let i=0;i<150;i++){
    if(ped.down>0||ped.health<100){struck=i;speedAt=Math.abs(bike.snapshot().speed);break;}
    crowd.beforeStep(1/60,[]);bike.beforeStep(1/60,{throttle:1,steer:0,brake:false});sim.world.step();crowd.afterStep();bike.afterStep();bike.update(1);
    if(ped.down===0)stand(ped,2490,1685);
   }
   return {struck,down:ped.down,health:ped.health,speedAt,bikeZ:bike.body.translation().z,occupied:bike.snapshot().occupied};
  }finally{crowd.dispose?.();bike.dispose();sim.dispose();}
 });
 expect(result.struck).toBeGreaterThanOrEqual(0);
 expect(result.down>0||result.health<100).toBe(true);
 // The ped does not stop the bike dead as a wall would.
 expect(result.speedAt).toBeGreaterThan(5);
 expect(errors).toEqual([]);
});

test('BMX contact uses the pedestrian impact before reporting a crime or charging armour',async({page})=>{
 await page.goto('/models.html');
 const result=await page.evaluate(async()=>{
  const [{openStaticWorld},{openStaticWorldVehicles},{loadFixedWorldBike},{WorldBike},{WorldPedestrians},
   {WantedSystem},{Simulation},{THREE,RAPIER}]=await Promise.all([
   '/src/assets/staticWorldArchive.ts','/src/assets/staticWorldVehicles.ts','/src/assets/fixedWorldBike.ts',
   '/src/simulation/WorldBike.ts','/src/simulation/WorldPedestrians.ts','/src/simulation/WantedSystem.ts',
   '/src/simulation/Simulation.ts','/tests/fixtures/native-render-dependencies.ts',
  ].map(p=>import(p)));
  await RAPIER.init();
  const base=new URL('/play/world/',location.href).href;
  const catalog=await openStaticWorldVehicles(await openStaticWorld(base));
  const assets=await loadFixedWorldBike(catalog,{modelId:481,primaryColor:-1,secondaryColor:-1});
  async function ride(speed:number,proof=false,onlyDamagedByPlayer=false,player=true){
   const sim=new Simulation(),scene=new THREE.Scene(),law=new WantedSystem();
   sim.world.createCollider(RAPIER.ColliderDesc.cuboid(40,.5,40).setTranslation(2490,12,1680));
   sim.respawn={x:2491.5,y:12.55,z:1702};sim.resetPlayer();sim.world.step();sim.player.grounded=true;
   const crowd=new WorldPedestrians(sim,scene,base,()=>undefined,law);
   const bike=new WorldBike(sim,scene,assets,{x:2490,y:13.5,z:1700},0);
   crowd.bikes=()=>[bike];
   try{
    const p=await crowd.spawnScripted('MALE01',{x:2490,y:12.55,z:1697},0);
    Object.assign(p,{collisionWait:undefined,health:100,defendMult:1,armour:8,pedType:'COP',onlyDamagedByPlayer,proofs:{collision:proof}});
    for(let i=0;i<60;i++){bike.beforeStep(1/60);sim.world.step();bike.afterStep();}
    if(player)bike.finishEnter();
    const origin=bike.body.translation();
    bike.body.setLinvel({x:0,y:0,z:-speed},true);
    // Isolate damage reporting. A separate evasive dive by an officer
    // registers its own two events even if the bike misses completely.
    crowd.damageRandom.next=()=>16000;
    // Approach the pedestrian in short steps. Stop at the first actual contact.
    let contacts=0;
    const probe=new RAPIER.Capsule(.6,.42);
    for(let i=0;i<80&&!contacts;i++){
     bike.body.setTranslation({...origin,z:origin.z-.04*i},true);
     sim.world.propagateModifiedBodyPositionsToColliders();
     for(let j=0;j<bike.body.numColliders();j++){
      const c=bike.body.collider(j);
      if(!c.isSensor()&&c.intersectsShape(probe,p.body.translation(),p.body.rotation())){contacts++;break;}
     }
     crowd.beforeStep(1/60,[]);
    }
    const crimes=law.native.crimes.filter(Boolean).map((crime:{type:number})=>crime.type);
    law.tick(2);
    return {contacts,down:p.down>0,health:p.health,armour:p.armour,crimes,stars:law.level};
   }finally{crowd.dispose();bike.dispose();sim.dispose();}
  }
  return {light:await ride(3),firm:await ride(6.5),protected:await ride(6.5,true),fast:await ride(17),
   playerHit:await ride(6.5,false,true),emptyHit:await ride(6.5,false,true,false)};
 });
 console.log('pedestrian impact',JSON.stringify(result));
 expect(result.light).toEqual({contacts:1,down:false,health:100,armour:8,crimes:[],stars:0});
 expect(result.firm).toEqual({contacts:1,down:true,health:78,armour:0,crimes:[11],stars:1});
 expect(result.protected).toEqual(result.light);
 expect(result.emptyHit).toEqual(result.light);
 expect(result.playerHit).toEqual(result.firm);
 expect(result.fast).toMatchObject({health:0,armour:0,crimes:[11],stars:1});
});

test('pedestrians see a ridden BMX before impact, with a single position read per step',async({page})=>{
 await page.goto('/models.html');
 const results=await page.evaluate(async()=>{
  const [{openStaticWorld},{openStaticWorldVehicles},{loadFixedWorldBike},{WorldBike},{WorldPedestrians},
   {Simulation},{THREE,RAPIER}]=await Promise.all([
   '/src/assets/staticWorldArchive.ts','/src/assets/staticWorldVehicles.ts','/src/assets/fixedWorldBike.ts',
   '/src/simulation/WorldBike.ts','/src/simulation/WorldPedestrians.ts',
   '/src/simulation/Simulation.ts','/tests/fixtures/native-render-dependencies.ts',
  ].map(p=>import(p)));
  await RAPIER.init();
  const base=new URL('/play/world/',location.href).href;
  const catalog=await openStaticWorldVehicles(await openStaticWorld(base));
  const assets=await loadFixedWorldBike(catalog,{modelId:481,primaryColor:-1,secondaryColor:-1});
  const sim=new Simulation(),scene=new THREE.Scene();
  sim.world.createCollider(RAPIER.ColliderDesc.cuboid(40,.5,40).setTranslation(2490,12,1680));
  sim.respawn={x:2491.5,y:12.55,z:1702};sim.resetPlayer();sim.world.step();sim.player.grounded=true;
  const crowd=new WorldPedestrians(sim,scene,base,()=>undefined);
  const bike=new WorldBike(sim,scene,assets,{x:2490,y:13.5,z:1700},0);
  crowd.bikes=()=>[bike];
  try{
   const peds:{evade?:{kind:string};down:number}[]=[];
   for(const dx of [.2,4,8,12]){
    const p=await crowd.spawnScripted('MALE01',{x:2490+dx,y:12.55,z:1693},0);
    Object.assign(p,{collisionWait:undefined,order:undefined,loiter:true});
    peds.push(p);
   }
   // Fix the response roll. A rider is still seven metres from the first pedestrian.
   crowd.damageRandom.next=()=>0;
   const body=bike.body,pose=body.translation.bind(body);
   let reads=0;
   body.translation=()=>{reads++;return pose();};
   const step=(speed:number)=>{
    body.setLinvel({x:0,y:0,z:-speed},true);
    reads=0;
    crowd.beforeStep(1/60,[]);
    return {reads,evade:peds.map(p=>p.evade?.kind??null),damage:peds.some(p=>p.down>0)};
   };
   const empty=[step(10),step(10)];
   bike.finishEnter();
   const slow=[step(1),step(1)];
   const moving=[step(10),step(10)];
   return {empty,slow,moving};
  }finally{crowd.dispose();bike.dispose();sim.dispose();}
 });
 console.log('Pedestrian warning',JSON.stringify(results));
 const still=[null,null,null,null];
 for(const step of [...results.empty,...results.slow,results.moving[0]])expect(step.evade).toEqual(still);
 expect(results.moving[1].evade).toEqual(['dive',null,null,null]);
 for(const step of [...results.empty,...results.slow,...results.moving]){
  expect(step.reads).toBe(1);
  expect(step.damage).toBe(false);
 }
});
