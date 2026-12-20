import {test,expect} from '@playwright/test';
import {endStoryMission} from './freeRoam';

test('a cruising patrol orders its crew out when a wanted player is inside its exit box',async({page})=>{
 test.setTimeout(180000);await page.goto('/models.html');
 const result=await page.evaluate(async()=>{
  const [{WorldTraffic},{WorldFleet},{WorldPolice},{WantedSystem},{VehicleAnimationLibrary},{Simulation},{loadWorldRoadMaterials},{copCarShare},{THREE,RAPIER}]=await Promise.all(['/src/simulation/WorldTraffic.ts','/src/simulation/WorldFleet.ts','/src/simulation/WorldPolice.ts','/src/simulation/WantedSystem.ts','/src/assets/vehicleAnimations.ts','/src/simulation/Simulation.ts','/src/assets/worldRoadMaterials.ts','/src/assets/populationCycle.ts','/tests/fixtures/native-render-dependencies.ts'].map(p=>import(/* @vite-ignore */ p)));
  await RAPIER.init();const sim=new Simulation(),scene=new THREE.Scene(),base=new URL('/play/world/',location.href).href;
  sim.world.createCollider(RAPIER.ColliderDesc.cuboid(700,.5,700).setTranslation(2490,12,1680));sim.respawn={x:2495,y:12.55,z:1687};sim.resetPlayer();sim.world.step();
  const fleet=new WorldFleet(sim,scene,await loadWorldRoadMaterials(base),undefined,base) as any,traffic=new WorldTraffic(sim,fleet,base) as any;
  const law=new WantedSystem(),clips=new VehicleAnimationLibrary(base),police=new WorldPolice(sim,fleet,law,clips,base) as any;
  let spawnSpeedCode:number|undefined;
  traffic.spawnPatrol=(position:any,heading:number,speedCode:number)=>{
   spawnSpeedCode=speedCode;return police.spawnPatrol(position,heading,speedCode);
  };
  try{
   for(let i=0;i<300&&!fleet.catalog;i++){fleet.update(i*100);await new Promise(r=>setTimeout(r,20));}
   if(!fleet.catalog)throw new Error('fleet catalog did not load');
   police.loadResponseOfficer=async()=>{};
   police.beforeStep(1/60);
   for(let i=0;i<200&&police.defaultPoliceCar()===undefined;i++)await new Promise(r=>setTimeout(r,20));
   if(police.defaultPoliceCar()!==596)throw new Error('Los Santos patrol pair did not stream');
   // A rich residential zone at 12:00 with no gangs: cops take a tenth of the population, the row's cop column of the cars.
   sim.timeMinutes=12*60;const zeros=Array(10).fill(0);
   fleet.currentZone={infoLabel:'RICH',textLabel:'RICH',zoneInfoIndex:0,level:1,populationType:4,gangStrength:zeros,dealerStrength:0,noCops:false};
   const share=copCarShare(fleet.popRow(),4,zeros,0);
   const draws=Array.from({length:600},()=>fleet.patrolCarDue()).filter(Boolean).length;
   fleet.currentZone.noCops=true;const noCops=Array.from({length:200},()=>fleet.patrolCarDue()).some(Boolean);
   fleet.currentZone.noCops=false;
   // Force the draw so the spawn path is exercised deterministically.
   fleet.patrolCarDue=()=>true;
   const random=police.random;police.random=()=>.999;
   for(let i=0;i<300&&!police.units.length;i++){traffic.update(i*2100);await new Promise(r=>setTimeout(r,20));}
   police.random=random;
   const unit=police.units[0];if(!unit)throw new Error(JSON.stringify({traffic:traffic.snapshot(),police:police.snapshot()}));
   const spawned={modelId:unit.car.modelId,mission:unit.mission,siren:unit.siren,cruise:unit.cruise,seats:unit.seats.filter(Boolean).length,
    census:police.seatedCopCount(),trafficDrivers:traffic.snapshot().cars.length,speedCode:unit.speedCode,speedMult:unit.speedMult,spawnSpeedCode};
   const tick=()=>{const at=unit.car.car.body.translation();sim.player.position={x:at.x+8,y:at.y,z:at.z+8};traffic.beforeStep(1/60);police.beforeStep(1/60);for(const c of fleet.cars)c.beforeStep(1/60,{x:0,y:0},false);sim.world.step();for(const c of fleet.cars)c.afterStep();};
   // A cruising patrol waits on its brakes until it is joined to a road link, which needs the paths around it loaded
   // (the game's own load is not awaited between these hand-driven ticks).
   {const at=unit.car.car.body.translation();await police.paths.loadAround(at.x,at.z);}
   const cruiseTrafficSpeed=police.cruiseTrafficSpeed.bind(police);
   let steeringCruise:number|undefined;
   police.cruiseTrafficSpeed=(u:any,speed:number,...args:unknown[])=>{
    if(u===unit)steeringCruise=speed/u.speedMult;
    return cruiseTrafficSpeed(u,speed,...args);
   };
   for(let i=0;i<240;i++)tick();
   const start=unit.car.car.body.translation();for(let i=0;i<240;i++)tick();const end=unit.car.car.body.translation();
   const cruised={mission:unit.mission,siren:unit.siren,moved:Math.hypot(end.x-start.x,end.z-start.z)};
   law.setLevel(1);tick();
   const pursuit={mission:unit.mission,wantedNow:law.level,siren:unit.siren};
   return {share,draws,noCops,spawned,cruised,pursuit,steeringCruise};
  }finally{traffic.dispose();police.dispose();fleet.dispose();sim.dispose();}
 });
 expect(result.share).toBeGreaterThan(0);
 expect(Math.abs(result.draws-result.share*600)).toBeLessThan(60);
 expect(result.noCops).toBe(false);
 expect(result.spawned.modelId).toBe(596);
 expect(result.spawned.mission).toBe('cruise');
 expect(result.spawned.siren).toBe(false);
 expect(result.spawned.cruise).toBe(15);
 expect(result.steeringCruise).toBeCloseTo(result.spawned.cruise,4);
 expect(result.spawned.seats).toBeGreaterThanOrEqual(1);
 expect(result.spawned.census).toBe(result.spawned.seats);
 expect(result.spawned.speedCode).toBe(result.spawned.spawnSpeedCode);
 expect(result.spawned.speedMult).toBe([.65,1,2.3,1].map(Math.fround)[result.spawned.speedCode]);
 // The patrol car belongs to the police system, not the traffic driver list.
 expect(result.spawned.trafficDrivers).toBe(0);
 expect(result.cruised.mission).toBe('cruise');
 expect(result.cruised.moved).toBeGreaterThan(3);
 expect(result.pursuit).toEqual({mission:'stopped',wantedNow:1,siren:false});
});

test('a burning cruiser makes its living crew exit and flee even without pedestrian nodes',async({page})=>{
 test.setTimeout(120000);
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await endStoryMission(page);
 await page.waitForFunction(()=>(window as any).__game.police()?.defaultPoliceCar()===596);
 await page.evaluate(async()=>{
  const g=(window as any).__game,p=g.police(),sim=g.sim;
  g.setWantedLevel(2);sim.playerCanBeDamaged=false;
  const where={x:2478,z:1666};
  const ground=g.groundAt(where.x,where.z,60);
  const random=p.random,canSpawn=p.canSpawn;p.random=()=>0;p.canSpawn=()=>true;
  try{
   const car=await p.spawnPatrol({...where,y:ground},0);
   if(!car)throw new Error('Could not spawn the patrol car');
   await p.clips.load(car.animGroup);
   const unit=p.units.find((u:any)=>u.car===car);
   if(unit?.seats.filter(Boolean).length!==2)throw new Error('Expected a driver and partner');
   g.setWantedLevel(0);
   const m=g.missionForProfiling(),a=m.adapterRef,vehicle=m.vehicles.handleFor(car,car.modelId);
   const driver=m.runtime.world.vehicleDriver(vehicle),group=a.createGroup(0);
   if(driver<=1)throw new Error('Expected a script handle for the patrol driver');
   a.setGroupLeader(group,1);a.setGroupMember(group,driver);
   g.__cruiserDriverGroup={group,driver,vehicle};
   const fire=p.vehicleOnFire.bind(p);g.__cruiserFireEvents=[];
   p.vehicleOnFire=(candidate:unknown)=>{
    fire(candidate);
    if(candidate===car)g.__cruiserFireEvents.push(a.getCharHighestPriorityEvent(driver));
   };
   const crowd=g.pedestrians(),hear=crowd.hearSoundQuiet.bind(crowd);
   crowd.nearestNode=()=>undefined;g.__cruiserDoorSounds=[];
   crowd.hearSoundQuiet=(event:{source:{car?:unknown;seat?:number|'driver'};level:number})=>{
    if(event.source.car===car)g.__cruiserDoorSounds.push([event.source.seat==='driver'?0:event.source.seat,event.level]);
    hear(event);
   };
   g.__burningCruiser=car;car.health=249;
  }finally{p.random=random;p.canSpawn=canSpawn;}
 });
 const evac=()=>page.evaluate(()=>{
  const g=(window as any).__game,crowd=g.pedestrians(),car=g.__burningCruiser;
  const cops=crowd.people.filter((ped:any)=>ped.officer&&ped.lastVehicle===car&&ped.fleePlayer?.safe===15&&ped.flee>0);
  return {escaped:cops.filter((p:any)=>Math.hypot(p.actor.player.position.x-p.fleePlayer.tracked.start.x,p.actor.player.position.z-p.fleePlayer.tracked.start.z)>2).length,
   pursuing:cops.some((p:any)=>crowd.pursuers.has(p)),driverOut:car.driverOut};
 });
 await expect.poll(evac,{timeout:15000}).toEqual({escaped:1,pursuing:false,driverOut:false});
 expect(await page.evaluate(()=>{
  const g=(window as any).__game,{driver,vehicle}=g.__cruiserDriverGroup;
  return g.missionForProfiling().runtime.world.pedVehicle(driver)===vehicle;
 })).toBe(true);
 await page.evaluate(()=>{(window as any).__game.__burningCruiser.health=1000;});
 await page.waitForFunction(()=>(window as any).__game.__burningCruiser.burnTimer===0);
 await page.evaluate(()=>{
  const g=(window as any).__game,m=g.missionForProfiling(),{group,driver}=g.__cruiserDriverGroup;
  m.adapterRef.setGroupLeader(group,driver);g.__burningCruiser.health=249;
 });
 await expect.poll(()=>page.evaluate(()=>{
  const g=(window as any).__game,m=g.missionForProfiling(),{driver}=g.__cruiserDriverGroup;
  return {out:g.__burningCruiser.driverOut,materialized:!!m.peds.entity(driver)?.actor,sounds:g.__cruiserDoorSounds.toSorted(),events:g.__cruiserFireEvents};
 }),{timeout:15000}).toEqual({out:true,materialized:true,sounds:[[0,60],[1,60]],events:[0,79]});
});

for(const mode of ['ignition','moving wreck','stopped wreck','wrecked warning'] as const)test(`patrol death tasks during ${mode}`,async({page})=>{
 test.setTimeout(120000);
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await endStoryMission(page);
 await page.waitForFunction(()=>(window as any).__game.police()?.defaultPoliceCar()===596);
 await page.evaluate(async mode=>{
  const g=(window as any).__game,p=g.police(),m=g.missionForProfiling(),a=m.adapterRef;
  g.setWantedLevel(2);g.sim.playerCanBeDamaged=false;
  const where={x:2478,z:1666},ground=g.groundAt(where.x,where.z,60);
  const random=p.random,canSpawn=p.canSpawn;p.random=()=>0;p.canSpawn=()=>true;
  try{
   const car=await p.spawnPatrol({...where,y:ground},0);
   if(!car)throw new Error('Could not spawn the terminal patrol car');
   await p.clips.load(car.animGroup);
   const unit=p.units.find((u:any)=>u.car===car);
   if(unit?.seats.filter(Boolean).length!==2)throw new Error('Expected a driver and partner');
   g.setWantedLevel(0);
   const vehicle=m.vehicles.handleFor(car,car.modelId),driver=m.runtime.world.vehicleDriver(vehicle);
   if(driver<=1)throw new Error('Expected a script handle for the patrol driver');
   a.setCharForceDieInCar(driver,true);
   const release=p.onSeatDiesAfterExit,dispatch=p.vehicleOnFire.bind(p);
   const game=m.runtime.game,model=g.pedestrians().modelIdByName(unit.member.model);
   const before=game.modelsKilledByPlayer(model);
   g.__terminalPatrol={car,unit,driver,oldPeople:new Set(g.pedestrians().people),event:0,exit:undefined,model,before};
   p.onSeatDiesAfterExit=(source:unknown,...args:[unknown,{x:number;y:number;z:number},unknown,unknown])=>{
    if(source===car)g.__terminalPatrol.exit=args[1];
    release(source,...args);
   };
   p.vehicleOnFire=(source:unknown)=>{
    dispatch(source);
    if(source===car&&g.__terminalPatrol.event===0)g.__terminalPatrol.event=a.getCharHighestPriorityEvent(driver);
   };
   g.placeFleetCar(`handle:${car.body.handle}`,where.x,ground+.55,where.z,0);
   car.holdForEntry=true;
   if(mode!=='ignition'){
    for(let i=0;i<120&&!car.onIgnition;i++)await new Promise(resolve=>requestAnimationFrame(resolve));
    if(!car.onIgnition)throw new Error('Expected the patrol car to register its ignition producer');
    car.onIgnition(car);
    if(mode==='wrecked warning')car.wrecked=true;
    else{
     car.blowUp();
     g.__terminalPatrol.event=a.getCharHighestPriorityEvent(driver);
     g.__terminalPatrol.credits=game.modelsKilledByPlayer(model)-before;
    }
    if(mode!=='moving wreck'){
     car.body.setLinvel({x:0,y:0,z:0},true);
     car.body.setAngvel({x:0,y:0,z:0},true);
    }
   }else car.health=0;
  }finally{p.random=random;p.canSpawn=canSpawn;}
 },mode);
 if(mode==='moving wreck'||mode==='stopped wreck'){
  expect(await page.evaluate(()=>(window as any).__game.__terminalPatrol.credits)).toBe(2);
 }
 if(mode==='moving wreck'){
  await expect.poll(()=>page.evaluate(()=>{
   const g=(window as any).__game,{car,unit,driver,event,exit}=g.__terminalPatrol,m=g.missionForProfiling();
   return {health:m.peds.entity(driver)?.health,stillRegistered:m.world.scriptPedAlive(m.peds.entity(driver)),blastQueued:car.pendingExplosion,
    seats:unit.deadSeats.slice(0,2),scorched:g.police().poses().filter((p:any)=>p.car===car&&p.scorched).map((p:any)=>p.seat),
    event,exited:!!exit,wrecked:car.wrecked};
  }),{timeout:8000}).toEqual({health:0,stillRegistered:true,blastQueued:false,seats:[true,true],scorched:[0,1],event:35,exited:false,wrecked:true});
  return;
 }
 await expect.poll(()=>page.evaluate(()=>{
  const g=(window as any).__game,{car,unit,driver,oldPeople,event,exit}=g.__terminalPatrol,m=g.missionForProfiling();
  const corpse=exit&&g.pedestrians().people.find((ped:any)=>{
   const at=ped.actor.player.position;
   return !oldPeople.has(ped)&&ped.pedType==='COP'&&ped.health<=0&&Math.hypot(at.x-exit.x,at.z-exit.z)<1;
  });
  return {seats:unit.seats.slice(0,2),deadSeats:unit.deadSeats.slice(0,2),health:m.peds.entity(driver)?.health,
   driverOut:car.driverOut,blast:car.pendingExplosion,wrecked:car.wrecked,event,corpse:!!corpse,
   scorched:!!corpse?.renderScorched};
 }),{timeout:8000}).toEqual({seats:[true,false],deadSeats:[true,false],health:0,driverOut:false,blast:false,
  wrecked:mode!=='ignition',event:mode==='stopped wreck'?35:79,corpse:true,scorched:mode==='stopped wreck'});
 if(mode==='ignition'){
  expect(await page.evaluate(()=>{
   const g=(window as any).__game,m=g.missionForProfiling(),game=m.runtime.game;
   const {car,driver,model,before}=g.__terminalPatrol;
   const afterIgnition=game.modelsKilledByPlayer(model);
   car.blowUp();
   const afterWreck=game.modelsKilledByPlayer(model);
   car.blowUp();
   return {ignition:afterIgnition-before,wreck:afterWreck-afterIgnition,repeat:game.modelsKilledByPlayer(model)-afterWreck,
    event:m.adapterRef.getCharHighestPriorityEvent(driver)};
  })).toEqual({ignition:0,wreck:1,repeat:0,event:0});
 }
});

test('a new city patrol at three stars has a partner and can carry a shotgun',async({page})=>{
 test.setTimeout(120000);
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await endStoryMission(page);
 await page.waitForFunction(()=>{
  const g=(window as any).__game;
  return g.sim.player.grounded&&g.police()?.defaultPoliceCar()===596;
 });
 const start=await page.evaluate(()=>(window as any).__game.sim.player.position);
 await page.keyboard.down('KeyW');
 try{
  await expect.poll(()=>page.evaluate(p=>{
   const q=(window as any).__game.sim.player.position;
   return Math.hypot(q.x-p.x,q.z-p.z);
  },start)).toBeGreaterThan(3);
 }finally{await page.keyboard.up('KeyW');}
 const crew=await page.evaluate(async()=>{
  const g=(window as any).__game,p=g.police(),law=p.law;
  const random=p.random,canSpawn=p.canSpawn;
  try{
   law.setLevel(3);
   p.random=()=>0;p.canSpawn=()=>true;
   const ground=g.groundAt(2478,1666,60);
   const car=await p.spawnPatrol({x:2478,y:ground,z:1666},0);
   const unit=p.units.find((u:any)=>u.car===car);
   if(!unit)return;
   const at=car.car.body.translation(),before=g.sim.player.position;
   try{
    g.sim.player.position={x:at.x+9,y:at.y,z:at.z+9};
    p.beforeStep(1/60);
    return {model:car.modelId,seats:unit.seats.filter(Boolean).length,shotgun:unit.shotgunSeat,
     mission:unit.mission,driverWait:unit.driverExitAt-unit.seconds};
   }finally{g.sim.player.position=before;}
  }finally{p.random=random;p.canSpawn=canSpawn;}
 });
 expect(crew).toMatchObject({model:596,seats:2,shotgun:0,mission:'stopped'});
 expect(crew?.driverWait).toBeGreaterThan(0);
});

for(const zoneExit of [false,true])test(`a city motorcycle patrol dismounts ${zoneExit?'for a close-camera zone':'during close pursuit'} and the script switch restores car patrols`,async({page})=>{
 test.setTimeout(120000);
 const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await endStoryMission(page);
 await expect.poll(()=>page.evaluate(()=>(window as any).__game.police()?.defaultPoliceCar()),{timeout:30000}).toBe(596);
 await page.evaluate(()=>{
  const g=(window as any).__game,p=g.police(),traffic=g.traffic(),game=g.missionForProfiling().runtime.game;
  g.sim.playerCanBeDamaged=false;
  g.setWantedLevel(0);
  game.disableCopBikes=true;p.streamResponseModels();
  p.copBikeSwitchAt=p.seconds-1;
  game.disableCopBikes=false;p.streamResponseModels();
  p.fleet.patrolCarDue=()=>true;
  for(const car of p.fleet.cars)if(car.trafficOrigin&&!car.occupied)p.fleet.removeTrafficCar(car);
  traffic.nextCheck=0;
 });
 await expect.poll(()=>page.evaluate(()=>(window as any).__game.traffic().snapshot().motorcycles.find((bike:any)=>bike.modelId===523)?.distance??0),{timeout:20000}).toBeGreaterThan(1);
 const rider=await page.evaluate(()=>{
  const g=(window as any).__game,p=g.police();
  const bike=[...p.fleet.bikes].find((bike:any)=>bike.modelId===523&&bike.ambientRider) as any;
  if(!bike)throw new Error('Patrol rider departed before inspection');
  const target=g.weapons().seatedPeds(true,bike.body.handle).find((seat:any)=>seat.car===bike);
  g.missionForProfiling().runtime.game.disableCopBikes=true;
  const ready=p.patrolMotorcycle();
  // Keep the suspect at a controlled planar distance from the live patrol,
  // without teleporting through the streaming boundaries.
  const traffic=g.traffic();
  traffic.realPoliceBikeTarget=traffic.policeBikeTarget;
  traffic.policeBikeTarget=()=>{const p=bike.body.translation();return {wanted:1,chase:true,footSpeed:0,position:{x:p.x+24,y:p.y,z:p.z}};};
  const crowd=g.pedestrians();
  const mountedCops=[...crowd.seatedPopulation()].filter((occupant:any)=>occupant.pedType==='COP').length;
  const point=bike.body.translation(),withBike=p.presence(point,5),asPassenger=p.presence(point,5,bike);
  return {model:g.occupants().driverModel(bike),pedType:target?.pedType,ready,mountedCops,vehicleWitness:withBike-asPassenger,asPassenger};
 });
 expect(rider).toMatchObject({model:'lapdm1',pedType:'COP',ready:undefined,vehicleWitness:1});
 expect(rider.asPassenger).toBeGreaterThanOrEqual(1);
 expect(rider.mountedCops).toBeGreaterThan(0);
 await expect.poll(()=>page.evaluate(()=>(window as any).__game.traffic().snapshot().motorcycles.find((bike:any)=>bike.modelId===523)?.mission)).toBe('far');
 expect(await page.evaluate(()=>[...(window as any).__game.fleet().bikes].find((b:any)=>b.modelId===523&&b.ambientRider)?.siren)).toBe(false);
 await expect.poll(()=>page.evaluate(()=>(window as any).__game.traffic().activePoliceBikes())).toBeGreaterThan(0);
 await page.evaluate(()=>{
  const g=(window as any).__game,traffic=g.traffic(),bike=[...g.fleet().bikes].find((b:any)=>b.modelId===523&&b.ambientRider) as any;
  if(!bike)throw new Error('Pursuing motorcycle disappeared');
  traffic.policeBikeTarget=()=>{const p=bike.body.translation();return {wanted:1,chase:true,footSpeed:0,position:{x:p.x+15,y:p.y,z:p.z}};};
 });
 await expect.poll(()=>page.evaluate(()=>(window as any).__game.traffic().snapshot().motorcycles.find((bike:any)=>bike.modelId===523)?.mission)).toBe('close');
 expect(await page.evaluate(()=>[...(window as any).__game.fleet().bikes].find((b:any)=>b.modelId===523&&b.ambientRider)?.siren)).toBe(true);
 if(!zoneExit){
  const controls=await page.evaluate(()=>{
   const g=(window as any).__game,traffic=g.traffic();
   const bike=[...g.fleet().bikes].find((b:any)=>b.modelId===523&&b.ambientRider) as any;
   const {body}=bike,rotation=body.rotation(),velocity=body.linvel(),p=body.translation();
   const target=traffic.policeBikeTarget,playerVelocity=g.sim.playerVelocity;
   try{
    body.setRotation({x:0,y:0,z:0,w:1},true);
    body.setLinvel({x:0,y:0,z:-11*50/60},true);
    traffic.policeBikeTarget=()=>({...traffic.realPoliceBikeTarget(),wanted:1,chase:true,closeInZone:false,position:{x:p.x,y:p.y,z:p.z-25}});
    const sample=(z:number)=>{
     g.sim.playerVelocity=()=>({x:0,y:0,z});
     traffic.beforeStep(1/60);
     return {...bike.autopilot.native};
    };
    return {standing:sample(0),moving:sample(-5)};
   }finally{
    traffic.policeBikeTarget=target;g.sim.playerVelocity=playerVelocity;
    body.setRotation(rotation,true);body.setLinvel(velocity,true);
   }
  });
  expect(controls.standing).toMatchObject({gas:0,handbrake:false});
  expect(controls.standing.brake).toBeCloseTo(.05,4);
  expect(controls.moving).toMatchObject({brake:0,handbrake:false});
  expect(controls.moving.gas).toBeCloseTo(.2,4);
 }
 await page.evaluate(()=>{
  const g=(window as any).__game,traffic=g.traffic(),bike=[...g.fleet().bikes].find((b:any)=>b.modelId===523&&b.ambientRider) as any;
  if(!bike)throw new Error('Pursuing motorcycle disappeared');
  const p=bike.body.translation(),at={x:p.x+8,y:p.y,z:p.z},center={...at,y:at.y+.9};
  g.sim.player.position=at;
  g.sim.playerBody.setTranslation(center,true);
  g.sim.playerBody.setNextKinematicTranslation(center);
  // Keep the pursuit target in moving-vehicle state to isolate the mounted task.
  traffic.policeBikeTarget=()=>({wanted:1,chase:true,position:g.sim.player.position,footSpeed:0,vehicle:{speed:.1,upsideDown:false}});
  const weapons=g.weapons(),direct=weapons.directRiderHit.bind(weapons);
  weapons.directRiderHit=(...args:any[])=>{
   if(args[3]===bike&&args[5]?.pedType==='COP')g.__mountedPoliceSource=args[5];
   return direct(...args);
  };
  bike.body.setEnabledTranslations(false,false,false,true);
 });
 await expect.poll(()=>page.evaluate(()=>(window as any).__game.traffic().snapshot().motorcycles.find((bike:any)=>bike.modelId===523)?.mountedShots??0),{timeout:15000}).toBeGreaterThan(0);
 expect(await page.evaluate(()=>{
  const g=(window as any).__game,bike=[...g.fleet().bikes].find((b:any)=>b.modelId===523&&b.ambientRider) as any;
  const seat=bike.worldPoint(bike.seat()),source=g.__mountedPoliceSource,point=source?.mountedPosition();
  return !!point&&source.damageSource!==bike&&Math.hypot(point.x-seat.x,point.y-seat.y,point.z-seat.z)<.001;
 })).toBe(true);
 await expect.poll(()=>page.evaluate(()=>{
  const g=(window as any).__game,bike=g.traffic().snapshot().motorcycles.find((b:any)=>b.modelId===523);
  return bike?g.occupants().bonePoseOf(`motorcyclist:${bike.handle}`,24)?.clip:undefined;
 })).toMatch(/^cop_dvby_(ft|l|b|r)$/);
 await page.evaluate(forceZoneExit=>{
  const g=(window as any).__game,traffic=g.traffic(),bike=[...g.fleet().bikes].find((b:any)=>b.modelId===523&&b.ambientRider) as any;
  if(!bike)throw new Error('Pursuing motorcycle disappeared');
  g.__dismountBike=bike;
  bike.body.setLinvel({x:0,y:0,z:0},true);
  bike.body.setAngvel({x:0,y:0,z:0},true);
  bike.body.setEnabledTranslations(true,true,true,true);
  const p=bike.body.translation(),at={x:p.x+5,y:p.y,z:p.z},center={...at,y:at.y+.9};
  g.sim.player.position=at;
  g.sim.playerBody.setTranslation(center,true);
  g.sim.playerBody.setNextKinematicTranslation(center);
  g.setWantedLevel(1);
  traffic.policeBikeTarget=forceZoneExit?()=>({...traffic.realPoliceBikeTarget(),closeInZone:true,
   position:{x:at.x+24,y:at.y,z:at.z},vehicle:{speed:.1,upsideDown:false}}):traffic.realPoliceBikeTarget;
 },zoneExit);
 await expect.poll(()=>page.evaluate(()=>{
  const g=(window as any).__game;
  return g.pedestrians().people.some((ped:any)=>ped.modelRef==='lapdm1'&&ped.officer&&ped.lastVehicle===g.__dismountBike);
 }),{timeout:10000}).toBe(true);
 await expect.poll(()=>page.evaluate(()=>(window as any).__game.traffic().activePoliceBikes())).toBe(0);
 expect(await page.evaluate(()=>{
  const g=(window as any).__game,crowd=g.pedestrians();
  const officer=crowd.people.find((ped:any)=>ped.modelRef==='lapdm1'&&ped.lastVehicle===g.__dismountBike);
  const p=officer.body.translation(),tracked=g.__mountedPoliceSource.mountedPosition();
  return !!tracked&&Math.hypot(p.x-tracked.x,p.y-tracked.y,p.z-tracked.z)<.001;
 })).toBe(true);
 expect(await page.evaluate(()=>{
  const g=(window as any).__game,crowd=g.pedestrians();
  const officer=crowd.people.find((ped:any)=>ped.modelRef==='lapdm1'&&ped.lastVehicle===g.__dismountBike);
  crowd.removeCollider(officer.collider.handle);
  return g.__mountedPoliceSource.mountedPosition();
 })).toBeUndefined();
 expect(await page.evaluate(()=>(window as any).__game.__dismountBike.siren)).toBe(zoneExit);
 await page.evaluate(()=>(window as any).__game.setWantedLevel(0));
 await expect.poll(()=>page.evaluate(()=>(window as any).__game.police().units.some((u:any)=>!u.car.disposed&&u.car.modelId===596&&u.mission==='cruise')),{timeout:15000}).toBe(true);
 expect(errors).toEqual([]);
});
