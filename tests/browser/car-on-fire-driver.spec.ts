import {test,expect} from '@playwright/test';
import {endStoryMission} from './freeRoam';
import {TASK as PED_TASK} from '../../src/ped/nativeDecisionMaker';
import {STAT_KILLS_SINCE_LAST_CHECKPOINT,STAT_PEOPLE_YOUVE_WASTED} from '../../src/engine/ScmGameState';

for(const mode of ['zero health','wrecked status','actual blast'] as const)test(`scripted seats distinguish ${mode} from other ignition paths`,async({page})=>{
 test.setTimeout(120000);
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await endStoryMission(page);
 await page.waitForFunction(()=>{
  const g=(window as any).__game;
  return g.pedestrians()?.snapshot().ready&&g.sim.player.grounded;
 });
 const handles=await page.evaluate(()=>{
  const g=(window as any).__game,m=g.missionForProfiling(),p=g.sim.player.position;
  const car=m.vehicles.create(400,{x:p.x+8,y:-p.z,z:p.y},0);
  return {car,driver:m.peds.createInCar(4,'MALE01',car,'driver'),passenger:m.peds.createInCar(4,'MALE01',car,0)};
 });
 await page.waitForFunction(({car,driver,passenger})=>{
  const m=(window as any).__game.missionForProfiling();
  return m.vehicles.entity(car)?.onIgnition&&m.peds.entity(driver)&&m.peds.entity(passenger);
 },handles);
 await page.evaluate(({car,driver,passenger,mode})=>{
  const g=(window as any).__game,m=g.missionForProfiling(),a=m.adapterRef,c=m.vehicles.entity(car);
  m.peds.entity(driver).decisionMaker=m.peds.entity(passenger).decisionMaker=2;
  a.setCharForceDieInCar(driver,true);
  const group=a.createGroup(0);a.setGroupLeader(group,1);a.setGroupMember(group,passenger);
  const clear=m.world.clearScriptPedEvents;
  m.world.clearScriptPedEvents=()=>{
   const event=a.getCharHighestPriorityEvent(driver);
   if(event===79||event===35)g.__seatedIgnitionEvents=[event,a.getCharHighestPriorityEvent(passenger)];
   clear();
  };
  const ignite=c.onIgnition;
  c.onIgnition=(vehicle:unknown)=>{
   ignite(vehicle);
   g.__driverAtIgnition={health:m.peds.entity(driver).health,event:a.getCharHighestPriorityEvent(driver)};
   if(mode==='wrecked status')c.wrecked=true;
   if(mode==='actual blast')c.blowUp();
  };
  c.holdForEntry=true;
  a.setVehicleHealth(car,mode==='zero health'?0:249);
 },{...handles,mode});
 await expect.poll(()=>page.evaluate(({car,driver,passenger})=>{
  const m=(window as any).__game.missionForProfiling(),c=m.vehicles.entity(car),d=m.peds.entity(driver),p=m.peds.entity(passenger);
  return {driverHealth:d?.health,deathStarted:d?.diedInSeat===true&&d.seatedDeathAt!==undefined,driverScorched:!!d?.renderScorched,driverInCar:m.peds.rideOf(driver)?.vehicle===car,
   passengerHealth:p?.health,passengerScorched:!!p?.renderScorched,passengerInCar:m.peds.rideOf(passenger)?.vehicle===car,wrecked:c.wrecked,blastQueued:c.pendingExplosion};
 },handles)).toEqual({driverHealth:0,deathStarted:true,driverScorched:mode==='actual blast',driverInCar:true,
  // A group follower ignores the fire warning, not the independent VehicleDied response.
  passengerHealth:mode==='zero health'?100:0,passengerScorched:mode!=='zero health',passengerInCar:true,wrecked:mode!=='zero health',blastQueued:false});
 await expect.poll(()=>page.evaluate(driver=>{
  const g=(window as any).__game,a=g.missionForProfiling().adapterRef;
  return {atIgnition:g.__driverAtIgnition,seen:g.__seatedIgnitionEvents,current:a.getCharHighestPriorityEvent(driver)};
 },handles.driver)).toEqual({atIgnition:{health:100,event:0},seen:mode==='actual blast'?[35,35]:[79,0],current:0});
});

for(const mode of ['escape','terminal','moving wreck','stopped wreck','wrecked warning'] as const)test(`gang crew: ${mode}`,async({page})=>{
 test.setTimeout(120000);
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await endStoryMission(page);
 await page.waitForFunction(()=>{
  const g=(window as any).__game;
  return g.driveby()?.snapshot().ready&&g.pedestrians()?.snapshot().ready&&g.sim.player.grounded;
 });
 await page.keyboard.down('KeyW');
 try{await page.waitForTimeout(400);}finally{await page.keyboard.up('KeyW');}
 const vehicle=await page.evaluate(()=>{
  const g=(window as any).__game,m=g.missionForProfiling(),x=2480,z=1668;
  g.sim.playerCanBeDamaged=false;
  return m.vehicles.create(492,{x,y:-z,z:g.groundAt(x,z,50)+.6},0);
 });
 await page.waitForFunction(v=>!!(window as any).__game.missionForProfiling().vehicles.entity(v),vehicle);
 const driver=await page.evaluate(async ({vehicle,mode})=>{
  const g=(window as any).__game,m=g.missionForProfiling(),car=m.vehicles.entity(vehicle);
  if(!car||!g.driveby().adoptAttackCar(car,0))throw new Error('Expected a gang crew in the staged car');
  await g.carEntry().clips.load(car.animGroup);
  const u=g.driveby().units.find((u:any)=>u.car===car);
  u.driverHealth=74;u.shooterHealth=62;
  const driver=m.runtime.world.vehicleDriver(vehicle);
  if(mode==='terminal'||mode==='moving wreck')m.adapterRef.setCharForceDieInCar(driver,true);
  const gang=g.driveby(),fire=gang.vehicleOnFire.bind(gang);
  gang.vehicleOnFire=(candidate:unknown)=>{
   fire(candidate);
   if(candidate===car&&g.__burningGangCar.event===0)g.__burningGangCar.event=m.adapterRef.getCharHighestPriorityEvent(driver);
  };
  const crowd=g.pedestrians(),start=crowd.startVehicleFireFlee.bind(crowd),crew:unknown[]=[];
  crowd.startVehicleFireFlee=(p:any,source:unknown)=>{
   start(p,source);
   if(source===car&&p.lastVehicle===car)crew.push([p.health,p.gang,p.event?.type,p.fleePlayer?.safe]);
  };
  g.__burningGangCar={car,u,crew,event:0,oldPeople:new Set(crowd.people)};
  if(mode==='terminal'){
   const at=car.body.translation();g.placeFleetCar(`handle:${car.body.handle}`,at.x,at.y,at.z,0);car.holdForEntry=true;
  }
  if(mode==='moving wreck'||mode==='stopped wreck'||mode==='wrecked warning'){
   for(let i=0;i<120&&!car.onIgnition;i++)await new Promise(resolve=>requestAnimationFrame(resolve));
   if(!car.onIgnition)throw new Error('Expected the gang car to register its ignition producer');
   car.onIgnition(car);
   if(mode==='wrecked warning')car.wrecked=true;
   else{
    const game=m.runtime.game,models=[...new Set([u.driver,u.shooter.model])].map(model=>crowd.modelIdByName(model));
    const count=()=>models.reduce((sum,model)=>sum+game.modelsKilledByPlayer(model),0);
    const before=count();
    car.blowUp();
    g.__burningGangCar.event=m.adapterRef.getCharHighestPriorityEvent(driver);
    g.__burningGangCar.credits=count()-before;
   }
   if(mode!=='moving wreck'){
    car.body.setLinvel({x:0,y:0,z:0},true);
    car.body.setAngvel({x:0,y:0,z:0},true);
   }
  }else car.health=mode==='terminal'?0:249;
  return driver;
 },{vehicle,mode});
 expect(driver).toBeGreaterThan(1);
 if(mode==='moving wreck'||mode==='stopped wreck'){
  expect(await page.evaluate(()=>(window as any).__game.__burningGangCar.credits)).toBe(2);
 }
 if(mode==='moving wreck'){
  await expect.poll(()=>page.evaluate(driver=>{
   const g=(window as any).__game,m=g.missionForProfiling(),{car,u,event}=g.__burningGangCar,gang=g.driveby();
   const ped=m.peds.entity(driver);
   return {wrecked:car.wrecked,blast:car.pendingExplosion,retained:gang.covers(car),stillRegistered:m.world.scriptPedAlive(ped),
    health:ped?.health,poses:gang.poses().filter((p:any)=>p.car===car&&p.scorched).map((p:any)=>p.clip),
    passengerGone:!!u.shooterGone,shooting:u.shooter.gunState.active,driving:g.scriptCars().driving(car),event};
  },driver),{timeout:8000}).toEqual({wrecked:true,blast:false,retained:true,stillRegistered:true,health:0,
   poses:['car_dead_lhs','car_dead_rhs'],passengerGone:false,shooting:false,driving:false,event:35});
  return;
 }
 if(mode==='stopped wreck'||mode==='wrecked warning'){
  await expect.poll(()=>page.evaluate(({driver,scorched})=>{
   const g=(window as any).__game,m=g.missionForProfiling(),{car,u,event,oldPeople}=g.__burningGangCar;
   const ped=m.peds.entity(driver),position=car.body.translation();
   return {out:car.driverOut,passengerGone:u.shooterGone,event,
    preservedHandle:!!ped?.actor&&ped.health===0&&!!ped.renderScorched===scorched,blast:car.pendingExplosion,
    bodies:g.pedestrians().people.filter((p:any)=>!oldPeople.has(p)&&p.gang===0&&p.health===0&&!!p.renderScorched===scorched&&Math.hypot(p.actor.player.position.x-position.x,p.actor.player.position.z-position.z)<5).length};
  },{driver,scorched:mode==='stopped wreck'}),{timeout:8000}).toEqual({out:true,passengerGone:true,event:mode==='wrecked warning'?79:35,preservedHandle:true,blast:false,bodies:2});
  return;
 }
 if(mode==='terminal'){
  await expect.poll(()=>page.evaluate(driver=>{
   const g=(window as any).__game,{car,u,crew,event,oldPeople}=g.__burningGangCar,m=g.missionForProfiling(),at=car.body.translation();
   const corpse=g.pedestrians().people.some((ped:any)=>{
    const p=ped.actor.player.position;
    return !oldPeople.has(ped)&&ped.gang===0&&ped.health===0&&Math.hypot(p.x-at.x,p.z-at.z)<5;
   });
   return {out:car.driverOut,dead:u.driverDead,health:m.peds.entity(driver)?.health,passengerOut:u.shooterGone,
    corpse,shooting:u.shooter.gunState.active,crew,event,wrecked:car.wrecked,blast:car.pendingExplosion};
  },driver),{timeout:8000}).toEqual({out:false,dead:true,health:0,passengerOut:true,corpse:true,shooting:false,crew:[],event:79,wrecked:false,blast:false});
  return;
 }
 await expect.poll(()=>page.evaluate(driver=>{
  const g=(window as any).__game,{car,u,crew,event}=g.__burningGangCar,m=g.missionForProfiling();
  return {out:car.driverOut,route:g.scriptCars().driving(car),shooting:u.shooter.gunState.active,
   driverHealth:m.peds.entity(driver)?.actor?m.peds.entity(driver).health:null,
   crew:crew.toSorted(),event};
 },driver),{timeout:15000}).toEqual({out:true,route:false,shooting:false,driverHealth:74,crew:[[62,0,79,15],[74,0,79,15]],event:79});
});

test('a traffic driver flees his burning car 15 units; on-foot bystanders without a vehicle stay',async({page})=>{
 test.setTimeout(180000);await page.goto('/models.html');
 const result=await page.evaluate(async()=>{
  const [{WorldTraffic},{WorldFleet},{WorldPedestrians},{WantedSystem},{CarEntry},{VehicleAnimationLibrary},{Simulation},{loadWorldRoadMaterials},{THREE,RAPIER},{EVENT,RELATIONSHIP,makeDecision}]=await Promise.all(['/src/simulation/WorldTraffic.ts','/src/simulation/WorldFleet.ts','/src/simulation/WorldPedestrians.ts','/src/simulation/WantedSystem.ts','/src/simulation/CarEntry.ts','/src/assets/vehicleAnimations.ts','/src/simulation/Simulation.ts','/src/assets/worldRoadMaterials.ts','/tests/fixtures/native-render-dependencies.ts','/src/ped/nativeDecisionMaker.ts'].map(p=>import(/* @vite-ignore */ p)));
  await RAPIER.init();const sim=new Simulation(),scene=new THREE.Scene(),base=new URL('/play/world/',location.href).href;
  sim.world.createCollider(RAPIER.ColliderDesc.cuboid(700,.5,700).setTranslation(2490,12,1680));sim.respawn={x:2495,y:12.55,z:1687};sim.resetPlayer();sim.world.step();sim.player.grounded=true;
  const fleet=new WorldFleet(sim,scene,await loadWorldRoadMaterials(base),undefined,base),traffic=new WorldTraffic(sim,fleet,base);
  const crowd=new WorldPedestrians(sim,scene,base,()=>undefined,new WantedSystem()) as any;
  crowd.pedTargets=()=>({dealers:0,gangs:0,cops:0,other:4,gangStrengths:Array(10).fill(0)});
  const entry=new CarEntry(sim,new VehicleAnimationLibrary(base));
  try{
   for(let i=0;i<300&&(!traffic.snapshot().cars.length||crowd.snapshot().people.length<3);i++){traffic.update(i*2100);crowd.update(i*1600);await new Promise(r=>setTimeout(r,20));}
   if(!fleet.cars.size)throw new Error(JSON.stringify(traffic.snapshot()));
   const car=[...fleet.cars][0] as any;await entry.clips.load(car.animGroup);
   for(const other of [...fleet.cars])if(other!==car)fleet.removeTrafficCar(other);
   const tick=()=>{const at=car.car.body.translation();sim.player.position={x:at.x+10,y:at.y,z:at.z+10};traffic.beforeStep(1/60);entry.step(1/60,{pedal:false,moving:false});crowd.beforeStep(1/60,[...fleet.cars]);for(const c of fleet.cars)c.beforeStep(1/60,{x:0,y:0},false);sim.world.step();for(const c of fleet.cars)c.afterStep(1/60);crowd.afterStep();};
   for(let i=0;i<120;i++)tick();
   // Keep the bystanders out of the driver's exit path and isolate the fire event from other traffic.
   const [gangster,civilian,upstairs]=crowd.people.filter((p:any)=>!p.officer&&p.health>0);
   for(const other of [...crowd.people])if(![gangster,civilian,upstairs].includes(other))crowd.removeCollider(other.collider.handle);
   const stand=(p:any,x:number,z:number,y=12.55)=>{p.actor.player.position={x,y,z};p.loiter=true;p.flee=0;p.fleePlayer=undefined;p.body.setTranslation({x,y:y+.9,z},true);p.body.setNextKinematicTranslation({x,y:y+.9,z});p.collider.setTranslation({x,y:y+.9,z});};
   gangster.gang=upstairs.gang=1;gangster.decisionMaker=upstairs.decisionMaker=0;civilian.gang=undefined;civilian.decisionMaker=2;
   let evicted=0,exitDistance:number|undefined,immediate:any=null,firePoint={x:0,z:0};const fired:number[]=[];
   traffic.onFire=(c:any)=>{
    const at=c.body.translation(),vehicle=()=>c.disposed?undefined:c.body.translation();
    evicted+=entry.evictDriver(c,(position:{x:number;y:number;z:number},heading:number)=>{
     const stoppedAt=c.body.translation();exitDistance=Math.hypot(position.x-stoppedAt.x,position.z-stoppedAt.z);
     return crowd.spawnFleeing(0,position,heading,undefined,{from:at,safe:15,vehicle});
    })?1:0;
   };
   traffic.driverFireTask=()=>makeDecision(crowd.defaultDecisionMaker(2),EVENT.vehicleOnFire,RELATIONSHIP.neutral,true,()=>0);
   car.onIgnition=(c:any)=>{fired.push(c.body.handle);const at=c.body.translation();firePoint={x:at.x,z:at.z};
    traffic.vehicleOnFire(c);
    const front=c.worldPoint({x:5,y:3,z:0}),rear=c.worldPoint({x:5,y:-3,z:0});stand(gangster,front.x,front.z);stand(civilian,rear.x,rear.z);stand(upstairs,front.x,front.z,at.y+12);
    crowd.vehicleOnFire(at);immediate={gangFlee:gangster.flee,civFlee:civilian.flee,upstairsFlee:upstairs.flee,
     gangEvent:gangster.highestEvent?.type??null,civEvent:civilian.highestEvent?.type??null,upstairsEvent:upstairs.highestEvent?.type??null};
    crowd.removeCollider(upstairs.collider.handle);
   };
   const before={fired:fired.length,driverOut:car.driverOut,autopilot:!!car.autopilot,people:crowd.people.length};
   car.health=200;
   car.frozen=true;tick();
   const frozenFire={ignitions:fired.length,evicted};
   car.frozen=false;
   let exitFrames=0,exitClip:string|null=null;
   for(let i=0;i<240;i++){tick();const poses=entry.npcPoses();if(poses.length){exitFrames++;exitClip=poses[0].clip.key;}if(exitFrames&&!poses.length&&i>30)break;}
   const during={fired:fired.length,evicted,driverOut:car.driverOut,autopilot:!!car.autopilot,exitFrames,exitClip,speed:Math.hypot(car.car.body.linvel().x,car.car.body.linvel().z)};
   for(let i=0;i<30;i++)tick();
   const driver=crowd.people.find((p:any)=>p!==gangster&&p!==civilian&&p.fleePlayer?.point);
   const dist=(p:any)=>Math.hypot(p.actor.player.position.x-firePoint.x,p.actor.player.position.z-firePoint.z);
   const start={driver:driver?dist(driver):null,flee:driver?.flee??null,safe:driver?.fleePlayer?.safe??null,civFlee:civilian.flee};
   const travelled=(p:any)=>{const from=p?.fleePlayer?.tracked?.start;return ()=>from?Math.hypot(p.actor.player.position.x-from.x,p.actor.player.position.z-from.z):null;};
   const driverTravel=travelled(driver);
   let driverFleeEnded=-1;
   for(let i=0;i<600;i++){tick();if(driver&&driver.flee<=0&&driverFleeEnded<0)driverFleeEnded=i;if(driverFleeEnded>=0&&gangster.flee<=0)break;}
   const end={driver:driver?dist(driver):null,gangFlee:gangster.flee,civ:dist(civilian),driverFleeEnded,driverTravel:driverTravel()};
   const empty=await fleet.spawnTrafficCar(492,{...sim.player.position},0);
   if(!empty)throw new Error('Could not spawn the empty automobile');
   let emptyIgnitions=0;
   empty.driverOut=true;
   empty.onIgnition=()=>{emptyIgnitions++;};
   const burn=(health:number)=>{empty.health=health;tick();return emptyIgnitions;};
   const emptyFire=[burn(250),burn(249),burn(249),burn(1000),burn(249)];
   const at=empty.body.translation();
   const formerCar=car.body.translation();
   stand(gangster,at.x+4,at.z,at.y-1);
   gangster.lastVehicle=car;
   gangster.event={type:EVENT.damage};gangster.retaliate=1;gangster.highestEvent=undefined;
   crowd.noteEvent(gangster,EVENT.soundQuiet);
   crowd.vehicleOnFire(at);
   const interrupted={flee:gangster.flee,active:gangster.event?.type,recorded:gangster.highestEvent};
   crowd.noteEvent(gangster,EVENT.damage);
   crowd.vehicleOnFire(at);
   const afterDamage=gangster.highestEvent;
   gangster.event=undefined;gangster.retaliate=0;
   crowd.vehicleOnFire(at);
   const trackedFormerCar=gangster.fleePlayer?.tracked?.origin;
   return {before,frozenFire,during,start,end,immediate,interrupted,afterDamage,fired:fired.length,emptyFire,trackedFormerCar,formerCar,exitDistance,
    formerCarDistance:Math.hypot(formerCar.x-at.x,formerCar.z-at.z)};
  }finally{entry.dispose?.();crowd.dispose();traffic.dispose();fleet.dispose();sim.dispose();}
 });
 expect(result.before).toEqual({fired:0,driverOut:false,autopilot:true,people:result.before.people});
 expect(result.frozenFire).toEqual({ignitions:0,evicted:0});
 // The fire is reported once; the driver's car stops and he plays his get-out clip.
 expect(result.during.fired).toBe(1);expect(result.fired).toBe(1);expect(result.during.evicted).toBe(1);
 expect(result.emptyFire).toEqual([0,1,1,1,2]);
 expect(result.formerCarDistance).toBeGreaterThan(1);
 expect(result.trackedFormerCar).toEqual(result.formerCar);
 expect(result.during.driverOut).toBe(true);expect(result.during.autopilot).toBe(false);
 expect(result.during.exitFrames).toBeGreaterThan(20);expect(result.during.exitClip?.toLowerCase()).toContain('getout');
 expect(result.during.speed).toBeLessThan(0.5);
 // The exit task supplies the burning car as its flee source; the on-foot tasks lack a vehicle reference.
 expect(result.start.driver).not.toBeNull();expect(result.exitDistance).toBeLessThan(6);
 expect(result.start.flee).toBeGreaterThan(100);expect(result.start.safe).toBe(15);
 expect(result.immediate.gangFlee).toBe(0);expect(result.immediate.civFlee).toBe(0);expect(result.start.civFlee).toBe(0);
 expect(result.immediate.upstairsFlee).toBe(0);
 expect(result.immediate).toMatchObject({gangEvent:79,civEvent:null,upstairsEvent:null});
 expect(result.interrupted).toEqual({flee:0,active:9,recorded:{type:79,priority:54}});
 expect(result.afterDamage).toEqual({type:9,priority:65});
 // The driver runs past 15 units and stops fleeing there.
 expect(result.end.driverFleeEnded).toBeGreaterThanOrEqual(0);expect(result.end.driver!).toBeGreaterThan(14);
 expect(result.end.gangFlee).toBe(0);
 expect(result.end.driverTravel!).toBeGreaterThan(15);
 expect(Math.abs(result.end.civ-6)).toBeLessThan(1);
});

for(const mode of ['escape','forced death','death exit','forced explosion','stopped explosion','unborrowed explosion','wrecked warning','moving wrecked warning'] as const)test(`traffic ignition: ${mode}`,async({page})=>{
 test.setTimeout(120000);
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:90000});
 await endStoryMission(page);
 await page.evaluate(()=>{const g=(window as any).__game;g.placePlayer(2488,g.groundAt(2488,1666,40)+.05,1666);});
 await page.waitForFunction(({mode,leaveTask,wasted,checkpoint})=>{
  const g=(window as any).__game,t=g.traffic(),crowd=g.pedestrians();
  if(!t||!crowd?.catalog)return false;
  const car=t.drivers.find((d:any)=>{
   const c=d.car;
   return !d.gone&&d.health>0&&!c.disposed&&!c.occupied&&!c.wrecked&&!c.driverOut&&c.autopilot&&c.onIgnition&&t.driverFireTask(c)===leaveTask;
  })?.car;
  if(!car)return false;
  const m=g.missionForProfiling(),game=m.runtime.game;
  if(mode==='unborrowed explosion'){
   const ref=g.occupants().driverModel(car),model=typeof ref==='number'?ref:crowd.modelIdByName(ref);
   if(model===undefined||model<0)throw new Error('Expected an unborrowed traffic driver model ID');
   const counts=()=>[game.stats.get(wasted),game.stats.get(checkpoint),game.modelsKilledByPlayer(model)];
   const before=counts();
   const d=t.drivers.find((d:any)=>d.car===car);
   car.blowUp();
   g.__trafficWreckCredits=counts().map((count:number,index:number)=>count-before[index]);
   g.__unborrowedTrafficDead=d.health===0&&d.dead;
   return true;
  }
  const vehicle=m.vehicles.handleFor(car,car.modelId),driver=m.runtime.world.vehicleDriver(vehicle);
  if(driver<=1)throw new Error('Expected a script handle for the traffic driver');
  if(mode==='forced death'||mode==='forced explosion')m.adapterRef.setCharForceDieInCar(driver,true);
  const fire=t.vehicleOnFire.bind(t);
  t.vehicleOnFire=(candidate:unknown)=>{
   fire(candidate);
   if(candidate===car&&g.__trafficFireEvent===0)g.__trafficFireEvent=m.adapterRef.getCharHighestPriorityEvent(driver);
  };
  g.placeFleetCar(`handle:${car.body.handle}`,2480,g.groundAt(2480,1668,40)+.55,1668,Math.PI/2);
  g.__burningTrafficCar=car;g.__burningTrafficDriver=driver;car.holdForEntry=true;
  g.__trafficFireEvent=0;
  if(mode==='forced explosion'||mode==='stopped explosion'){
   if(mode==='forced explosion')car.autopilot=undefined;
   const model=m.runtime.world.pedModelId(driver);
   if(model<0)throw new Error('Expected the traffic driver model ID');
   const counts=()=>[game.stats.get(wasted),game.stats.get(checkpoint),game.modelsKilledByPlayer(model)];
   const before=counts();
   m.recordSeatedPedEvent(driver,79,54);
   car.onIgnition(car);car.blowUp();
   g.__trafficWreckCredits=counts().map((count:number,index:number)=>count-before[index]);
   g.__trafficFireEvent=m.adapterRef.getCharHighestPriorityEvent(driver);
   if(mode==='stopped explosion'){
    car.body.setLinvel({x:0,y:0,z:0},true);
    car.body.setAngvel({x:0,y:0,z:0},true);
   }
  }
  else if(mode==='wrecked warning'||mode==='moving wrecked warning'){
   const ignite=car.onIgnition;
   car.onIgnition=(vehicle:unknown)=>{
    ignite(vehicle);
    car.wrecked=true;
    car.body.setLinvel({x:mode==='moving wrecked warning'?2:0,y:0,z:0},true);
    car.body.setAngvel({x:0,y:0,z:0},true);
   };
   car.health=249;
  }else car.health=mode==='escape'?249:0;
  return true;
 },{mode,leaveTask:PED_TASK.leaveCarAndFlee,wasted:STAT_PEOPLE_YOUVE_WASTED,checkpoint:STAT_KILLS_SINCE_LAST_CHECKPOINT},{timeout:60000});
 if(mode==='unborrowed explosion'){
  expect(await page.evaluate(()=>[(window as any).__game.__trafficWreckCredits,(window as any).__game.__unborrowedTrafficDead])).toEqual([[1,1,1],true]);
  return;
 }
 if(mode==='forced explosion'||mode==='stopped explosion'){
  expect(await page.evaluate(()=>(window as any).__game.__trafficWreckCredits)).toEqual([1,1,1]);
 }
 if(mode==='forced explosion'){
  await expect.poll(()=>page.evaluate(()=>{
   const g=(window as any).__game,car=g.__burningTrafficCar,m=g.missionForProfiling(),rider=m.peds.entity(g.__burningTrafficDriver);
   const pose=g.occupants().drivers([car])[0];
   return {health:rider?.health,foot:!!rider?.actor,stillInCar:rider?.car===car&&!car.driverOut,scorched:rider?.renderScorched,
    pose:pose?.clip,poseScorched:pose?.scorched,blast:car.pendingExplosion,wrecked:car.wrecked,event:g.__trafficFireEvent,
    current:m.adapterRef.getCharHighestPriorityEvent(g.__burningTrafficDriver)};
  }),{timeout:8000}).toEqual({health:0,foot:false,stillInCar:true,scorched:true,pose:'car_dead_lhs',poseScorched:true,blast:false,wrecked:true,event:35,current:0});
  return;
 }
 if(mode==='forced death'){
  await expect.poll(()=>page.evaluate(()=>{
   const g=(window as any).__game,car=g.__burningTrafficCar,m=g.missionForProfiling();
   const rider=m.peds.entity(g.__burningTrafficDriver);
   return {health:rider?.health,stillInCar:rider?.car===car&&!car.driverOut,dead:car.driverDead,wrecked:car.wrecked,
    blast:car.pendingExplosion,event:g.__trafficFireEvent};
  })).toEqual({health:0,stillInCar:true,dead:true,wrecked:false,blast:false,event:79});
  return;
 }
 if(mode==='death exit'||mode==='stopped explosion'||mode==='wrecked warning'||mode==='moving wrecked warning'){
  if(mode==='moving wrecked warning')await expect.poll(()=>page.evaluate(()=>{
   const g=(window as any).__game,t=g.traffic(),car=g.__burningTrafficCar,driver=t.drivers.find((d:any)=>d.car===car);
   return {dying:!!driver?.dying,inSeat:!car.driverOut,health:driver?.health};
  })).toEqual({dying:true,inSeat:true,health:0});
  await expect.poll(()=>page.evaluate(()=>{
   const g=(window as any).__game,car=g.__burningTrafficCar,m=g.missionForProfiling();
   const ped=m.peds.entity(g.__burningTrafficDriver);
   return {health:ped?.health,foot:!!ped?.actor,out:car.driverOut,wrecked:car.wrecked,blast:car.pendingExplosion,event:g.__trafficFireEvent,scorched:!!ped?.renderScorched};
  }),{timeout:8000}).toEqual({health:0,foot:true,out:true,wrecked:mode!=='death exit',blast:false,event:mode==='stopped explosion'?35:79,scorched:mode==='stopped explosion'});
  return;
 }
 await expect.poll(()=>page.evaluate(()=>{
  const g=(window as any).__game,car=g.__burningTrafficCar;
  const ped=g.pedestrians().people.find((p:any)=>p.lastVehicle===car&&p.health>0&&p.fleePlayer?.safe===15);
  const at=ped?.actor.player.position,start=ped?.fleePlayer.tracked.start;
  return {out:car.driverOut,moved:!!start&&Math.hypot(at.x-start.x,at.z-start.z)>2,event:g.__trafficFireEvent};
 }),{timeout:15000}).toEqual({out:true,moved:true,event:79});
});
