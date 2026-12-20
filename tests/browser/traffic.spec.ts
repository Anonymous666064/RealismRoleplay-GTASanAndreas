import {test,expect} from '@playwright/test';
import {endStoryMission} from './freeRoam';

test('a pedestrian-light link stops a wandering NPC even without the road-crossing flag',async({page})=>{
 test.setTimeout(120000);
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:90000});
 await endStoryMission(page);
 await page.waitForFunction(()=>(window as any).__game.state().pedestrians?.ready);
 const result=await page.evaluate(async()=>{
  const game=(window as any).__game,crowd=game.pedestrians();
  const p=await crowd.spawnScripted('bmycr',{...game.sim.player.position},0);
  if(!p)throw new Error('Could not spawn the crossing pedestrian');
  const {x,z}=p.actor.player.position;
  const copId=await crowd.spawnOfficer('lapd1',22,{...p.actor.player.position,x:x+2},0);
  const cop=crowd.people.find((person:any)=>person.id===copId);
  if(!cop)throw new Error('Could not spawn the crossing officer');
  const area=0xffff,from={area,node:0},to={area,node:1};
  const intersections=new Uint8Array([2]);
  crowd.catalog.areas.set(area,{links:[to],intersections});
  const lightClock=crowd.lightClock;
  const {previousNode,target}=p;
  try{
   p.previousNode={address:from,baseLink:0,linkCount:1};
   p.target={address:to,width:0,position:[x,-z-3,0]};
   const unloaded={area:area-1,node:1};
   crowd.catalog.areas.get(area).links[0]=unloaded;
   p.target.address=unloaded;crowd.startCrossing(p);
   const waitsForLoadedArea=!p.crossing;
   crowd.catalog.areas.get(area).links[0]=to;p.target.address=to;
   crowd.lightClock=()=>0;
   crowd.startCrossing(p);
   if(!p.crossing)return null;
   crowd.stepCrossing(p,0);
   const clip=p.view.reactionName;
   const waits=crowd.stepCrossing(p,p.crossing.standFor)===0&&p.crossing.phase==='stand';
   p.order=undefined;p.loiter=false;p.collisionWait=undefined;
   p.gait=p.actor.player.speed=p.walkSpeed;
   crowd.beforeStep(1/60,[]);
   const stopsWithoutDrifting=p.actor.player.speed===0&&p.crossing?.phase==='stand';
   crowd.stepPedScanners([]);
   const closestPedIncludesPlayer=p.pedScanner?.entities[0]==='player'&&crowd.wanderNodeBlocked(p,{x,z});
   crowd.lightClock=()=>24000;
   const released=crowd.stepCrossing(p,0)===undefined&&!p.crossing;
   intersections[0]=1;
   crowd.lightClock=()=>0;
   crowd.startCrossing(p);
   crowd.stepCrossing(p,0);
   const unsignaled=crowd.stepCrossing(p,p.crossing.standFor)===undefined&&!p.crossing;
   intersections[0]=2;
   const chooseTarget=crowd.chooseTarget,wanderNodeBlocked=crowd.wanderNodeBlocked;
   let rerouted=false;
   try{
    crowd.chooseTarget=(ped:any,blocked:boolean)=>{
     if(ped!==p||!blocked)return chooseTarget.call(crowd,ped,blocked);
     rerouted=true;
    };
    crowd.wanderNodeBlocked=(ped:any,...args:any[])=>ped===p?!rerouted:wanderNodeBlocked.call(crowd,ped,...args);
    p.allNodesBlocked=false;crowd.beforeStep(1/60,[]);
   }finally{crowd.chooseTarget=chooseTarget;crowd.wanderNodeBlocked=wanderNodeBlocked;}
   const rerouteDoesNotStartCrossing=rerouted&&!p.crossing;
   p.allNodesBlocked=true;
   const pos=p.actor.player.position;
   p.target.position=[pos.x,-pos.z,pos.y+1];
   crowd.beforeStep(1/60,[]);
   const blockedArrivalScratches=p.scratch>0&&!p.allNodesBlocked&&!p.crossing;
   p.target.position=[x,-z-3,0];
   const law=crowd.law;
   cop.chase=undefined;cop.criminalTarget=undefined;
   cop.previousNode=p.previousNode;cop.target=p.target;
   crowd.startCrossing(cop);cop.actor.player.heading=cop.crossing.heading;
   const level=law.level,backOff=law.native.policeBackOff;
   try{
    law.native.policeBackOff=true;law.setLevel(1);
    crowd.beforeStep(1/60,[]);
    const patrolStillCrosses=law.level===1&&cop.crossing?.phase==='anim'&&cop.view.reactionName==='roadcross';
    cop.goTo={x:x+5,z,walk:true};
    crowd.beforeStep(1/60,[]);
    const assignmentCancels=!cop.crossing&&cop.view.reactionName!=='roadcross';
    return {clip,waits,stopsWithoutDrifting,closestPedIncludesPlayer,released,unsignaled,waitsForLoadedArea,rerouteDoesNotStartCrossing,blockedArrivalScratches,
     patrolStillCrosses,assignmentCancels};
   }finally{law.native.policeBackOff=backOff;law.setLevel(level);cop.target=undefined;cop.previousNode=undefined;}
  }finally{
   crowd.catalog.areas.delete(area);crowd.lightClock=lightClock;
   p.previousNode=previousNode;p.target=target;p.crossing=undefined;
  }
 });
 expect(result).toEqual({clip:'roadcross',waits:true,stopsWithoutDrifting:true,closestPedIncludesPlayer:true,released:true,unsignaled:true,
  waitsForLoadedArea:true,rerouteDoesNotStartCrossing:true,blockedArrivalScratches:true,patrolStillCrosses:true,assignmentCancels:true});
});

test('a pedestrian at a dead end pauses, looks, scratches, then walks back despite a red signal',async({page})=>{
 test.setTimeout(120000);
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await endStoryMission(page);
 await page.evaluate(()=>(window as any).__game.missionForProfiling().runtime.world.setPedCoordinates(1,2494,-1678,-100));
 await page.waitForFunction(()=>{
  const s=(window as any).__game.state();return s.player.grounded&&!s.terrainHold&&Math.hypot(s.player.position.x-2494,s.player.position.z-1678)<2&&s.pedestrians?.ready;
 });
 const id=await page.evaluate(async()=>{
  const g=(window as any).__game,c=g.pedestrians(),at=g.sim.player.position;
  const q={x:at.x-5,y:at.y,z:at.z+3};
  const p=await c.spawnScripted('bmycr',q,0);
  if(!p)throw new Error('Could not spawn the turnback pedestrian');
  const area=0xffff,back={area,node:0},end={area,node:1};
  const base={kind:'pedestrian',width:0,linkCount:1,water:false,switchedOff:false,dontWander:false};
  const a={...base,address:back,baseLink:0,position:[q.x+6,-q.z,q.y+1]};
  const b={...base,address:end,baseLink:1,position:[q.x,-q.z,q.y+1]};
  c.catalog.areas.set(area,{links:[end,back],nodes:[a,b],intersections:new Uint8Array([2,2])});
  c.lightClock=()=>0;
  p.order=undefined;p.loiter=false;p.previousNode=a;p.target=b;
  return p.id;
 });
 const read=()=>page.evaluate(id=>{
  const p=(window as any).__game.pedestrians().people.find((ped:any)=>ped.id===id);
  return {phase:p?.crossing?.phase,clip:p?.view.reactionName,target:p?.target?.address.node,speed:p?.actor.player.speed};
 },id);
 await expect.poll(read,{intervals:[25]}).toMatchObject({phase:'reversePause',target:0,speed:0});
 await expect.poll(read,{intervals:[25]}).toMatchObject({phase:'reverseAnim',clip:'roadcross',target:0,speed:0});
 await expect.poll(read,{intervals:[25]}).toMatchObject({phase:'reverseScratch',clip:'xpressscratch',target:0,speed:0});
 await expect.poll(async()=>{
  const s=await read();return s.phase===undefined&&s.target===0&&s.speed>0;
 }).toBe(true);
});

test('native traffic follows its lane, slows behind a car and for a pedestrian, and relinquishes control',async({page})=>{
 test.setTimeout(120000);await page.goto('/models.html');
 const result=await page.evaluate(async()=>{
  const [{WorldTraffic},{WorldFleet},{Simulation},{loadWorldRoadMaterials},{THREE,RAPIER},{playHornIfNecessary}]=await Promise.all(['/src/simulation/WorldTraffic.ts','/src/simulation/WorldFleet.ts','/src/simulation/Simulation.ts','/src/assets/worldRoadMaterials.ts','/tests/fixtures/native-render-dependencies.ts','/src/simulation/nativeCarHorn.ts'].map(p=>import(p)));
  await RAPIER.init();const sim=new Simulation(),scene=new THREE.Scene(),base=new URL('/play/world/',location.href).href;
  // Native cruise speeds cover 250 units in the long run: the floor reaches well past it.
  sim.world.createCollider(RAPIER.ColliderDesc.cuboid(700,.5,700).setTranslation(2490,12,1680));sim.respawn={x:2495,y:12.55,z:1687};sim.resetPlayer();sim.world.step();
  const fleet=new WorldFleet(sim,scene,await loadWorldRoadMaterials(base),undefined,base),traffic=new WorldTraffic(sim,fleet,base);
  try{
   // This fixture follows the same cruising driver through the obstacle and lane checks.
   (traffic as any).parkingAvailability=()=>({available:false,approachSide:false});
   for(let i=0;i<300&&!traffic.snapshot().cars.length;i++){traffic.update(i*2100);await new Promise(r=>setTimeout(r,20));}
   if(!fleet.cars.size)throw new Error(JSON.stringify(traffic.snapshot()));
   const car=[...fleet.cars][0] as any;
   // The player keeps up with the car, as the streaming window would: cars beyond 100 units are suspended.
   const tick=()=>{const at=car.car.body.translation();sim.player.position={x:at.x+10,y:at.y,z:at.z+10};traffic.beforeStep(1/60);for(const c of fleet.cars)c.beforeStep(1/60,{x:0,y:0},false);sim.world.step();for(const c of fleet.cars)c.afterStep();};
   const ahead=(distance:number)=>{const p=car.car.body.translation(),q=car.car.body.rotation(),heading=Math.atan2(2*(q.w*q.y+q.x*q.z),1-2*(q.x*q.x+q.y*q.y));
    return {position:{x:p.x-Math.sin(heading)*distance,y:p.y,z:p.z-Math.cos(heading)*distance},heading};};
   for(let i=0;i<360;i++)tick();const moving=traffic.snapshot();
   // A car parked in the lane ahead: SlowCarDownForOtherCar brings the driver to a stop behind it.
   const spot=ahead(14),blocker=await fleet.spawnTrafficCar(492,spot.position,spot.heading);
   // It stops behind the car; on the road it has always just collided, so CCarAI's jam recovery may then back it up,
   // honk and take it round (DRIVINGSTYLE_AVOID_CARS) within the wait. The first stop is what is checked, and the
   // pedestrian comes from there. The last 2 units before the stop 1 unit short are a crawl at 1 CarAI unit (0.83 units
   // a second), so it takes a while.
   let stopped:any;for(let i=0;i<720&&!stopped;i++){tick();const c=traffic.snapshot().cars[0];if(c.stopped==='obstacle'&&c.speed<1)stopped=traffic.snapshot();}
   stopped??=traffic.snapshot();
   fleet.removeTrafficCar(blocker);
   // A jam reverse still running overrides the pedals; the pedestrian comes once the car drives its lane again.
   for(let i=0;i<180&&traffic.snapshot().cars[0].temp;i++)tick();
   // A jam turns the car to DRIVINGSTYLE_AVOID_CARS for good, which steers round rather than slowing; the pedestrian
   // check is for a STOP_FOR_CARS driver, so this one gets that style back.
   for(const d of (traffic as any).drivers)d.avoidCars=false;
   // A pedestrian in the lane: SlowCarDownForPedsSectorList slows the car and raises bHonkAtPed.
   const walker=ahead(7).position;traffic.roadHazards=()=>({peds:[{x:walker.x,y:-walker.z,z:walker.y}],barriers:[]});
   let honked=0,pedHonk=false,closest=Infinity;
   for(let i=0;i<120;i++){tick();pedHonk||=car.honkAtPed;if(i%2===0)playHornIfNecessary(car,()=>106/32768);honked=Math.max(honked,car.horn.counter);
    const p=car.car.body.translation();closest=Math.min(closest,Math.hypot(p.x-walker.x,p.z-walker.z));}
   const blockedByPed={pedHonk,closest};
   traffic.roadHazards=undefined;car.horn.counter=0;
   // Lane keeping on straights: while the car heads along its link (within 11 degrees), not mid-turn onto a new one,
   // following its path (not after a jam's reverse has put it off its lane, nor at the end of its route).
   let maxLaneError=0,alignedSamples=0;for(let i=0;i<1800;i++){tick();const c=traffic.snapshot().cars[0];if(i>300&&c.alignment>.98&&!c.avoidCars&&c.stopped!=='end of route'){alignedSamples++;maxLaneError=Math.max(maxLaneError,c.laneError);}}const longRun=traffic.snapshot();
   car.car.body.setLinvel({x:0,y:0,z:0},true);const at=car.car.body.translation();sim.player.position={x:at.x+2,y:at.y,z:at.z};const entered=car.interact();traffic.beforeStep(1/60);const takeover={occupied:car.occupied,autopilot:car.autopilot??null,entered};
   const exit=car.interact();traffic.beforeStep(1/60);const parked=!car.autopilot;sim.player.position={x:1000,y:13,z:1000};traffic.update(1e8);const retired=fleet.cars.size;
   return {exit,parked,retired,moving,longRun,maxLaneError,alignedSamples,stopped,takeover,blockedByPed,honked};
  }finally{traffic.dispose();fleet.dispose();if(scene.children.length)throw new Error('Traffic views leaked');sim.dispose();}
 });
 expect(result.moving.error).toBeNull();expect(result.moving.cars[0].distance).toBeGreaterThan(5);
 // GenerateOneRandomCar cruise speeds (iOS): 13 to 20 CarAI units (21 at rand()'s very top), three quarters of that
 // for a vehicle over 10 long.
 expect(result.moving.cars[0].cruiseSpeed).toBeGreaterThanOrEqual(9);expect(result.moving.cars[0].cruiseSpeed).toBeLessThanOrEqual(21);
 expect(result.stopped.cars[0].stopped).toBe('obstacle');expect(result.stopped.cars[0].speed).toBeLessThan(1);expect(result.stopped.cars[0].honk.car).toBe(true);
 // The car stops with its nose short of the pedestrian (a Greenwood's front is 2.9 units from its centre).
 expect(result.blockedByPed.pedHonk).toBe(true);expect(result.blockedByPed.closest).toBeGreaterThan(3);expect(result.honked).toBe(45);
 expect(result.longRun.cars[0].distance).toBeGreaterThan(result.stopped.cars[0].distance+15);expect(result.parked).toBe(true);expect(result.exit).toBe('On foot');expect(result.retired).toBe(0);
 // On straights the car keeps to its 5.4-unit lane.
 expect(result.alignedSamples).toBeGreaterThan(100);expect(result.maxLaneError).toBeLessThan(2.7);
 expect(result.takeover.occupied).toBe(true);expect(result.takeover.autopilot).toBeNull();
});

test('ambient cars move in Grove Street and pause with the world',async({page})=>{
 test.setTimeout(120000);const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 const state=()=>page.evaluate(()=>(window as any).__game.state());
 await expect.poll(async()=>(await state()).traffic?.cars.length??0,{timeout:45000}).toBeGreaterThan(0);
 await expect.poll(async()=>Math.max(...(await state()).traffic.cars.map((c:any)=>c.distance)),{timeout:25000}).toBeGreaterThan(5);
 const driverCensus=await page.evaluate(()=>{
  const g=(window as any).__game,crowd=g.pedestrians(),withTraffic=crowd.populationCounts().counted;
  const trafficPopulation=crowd.seatedPopulation;
  const models=[...g.traffic().populationVehicles()].map(car=>crowd.modelNameForRef(g.occupants().driverModel(car))).filter((model):model is string=>typeof model==='string');
  const references=crowd.populationModelReferences();
  try{
   crowd.seatedPopulation=undefined;
   const onFoot=crowd.populationCounts().counted;
   return {count:withTraffic.civilians+withTraffic.gangs-onFoot.civilians-onFoot.gangs,
    referenced:models.filter(model=>references.has(model.toLowerCase())).length};
  }finally{crowd.seatedPopulation=trafficPopulation;}
 });
 expect(driverCensus.count).toBeGreaterThan(0);
 expect(driverCensus.referenced).toBeGreaterThan(0);
 await page.screenshot({path:'artifacts/traffic-grove.png'});
 await page.keyboard.press('Escape');const paused=(await state()).traffic.cars;
 await page.waitForTimeout(300);expect((await state()).traffic.cars).toEqual(paused);
 expect((await state()).traffic.error).toBeNull();expect(errors).toEqual([]);
});

test('packed road hazards stop ambient traffic and patrols but do not cap pursuits',async({page})=>{
 test.setTimeout(120000);await page.goto('/models.html');
 const result=await page.evaluate(async()=>{
  const modules=['/src/simulation/WorldTraffic.ts','/src/simulation/WorldFleet.ts','/src/simulation/Simulation.ts',
   '/src/assets/worldRoadMaterials.ts','/src/assets/staticWorldArchive.ts','/src/assets/ide.ts','/src/simulation/ScriptObjectViews.ts',
   '/src/engine/ScmObjects.ts','/src/simulation/trafficRoute.ts','/src/vehicle/nativeCarCtrl.ts','/tests/fixtures/native-render-dependencies.ts',
   '/src/simulation/WorldPolice.ts','/src/simulation/WantedSystem.ts','/src/assets/vehicleAnimations.ts'];
  const [{WorldTraffic},{WorldFleet},{Simulation},{loadWorldRoadMaterials},{openStaticWorld},{readIdeAssociations},{ScriptObjectViews},
   {ScmObjects},{trafficLinks,travelLink,trafficSignalApproach},{lanePoint},{THREE,RAPIER},{WorldPolice},{WantedSystem},{VehicleAnimationLibrary}]=
   await Promise.all(modules.map(p=>import(p)));
  await RAPIER.init();const sim=new Simulation(),scene=new THREE.Scene(),base=new URL('/play/world/',location.href).href;
  sim.world.createCollider(RAPIER.ColliderDesc.cuboid(200,.5,200).setTranslation(2490,12,1680));sim.respawn={x:2495,y:12.55,z:1687};sim.resetPlayer();sim.world.step();
  const fleet=new WorldFleet(sim,scene,await loadWorldRoadMaterials(base),undefined,base),traffic=new WorldTraffic(sim,fleet,base);
  const law=new WantedSystem(),police=new WorldPolice(sim,fleet,law,new VehicleAnimationLibrary(base),base);
  police.loadResponseOfficer=async()=>{};
  police.beforeStep(1/60);
  const source=await openStaticWorld(base),resource=source.manifest.resources.find((r:{path:string})=>r.path==='ide/generic/dynamic2.ide');
  if(!resource)throw new Error('Barrier IDE not found in the packed world');
  const views=new ScriptObjectViews(scene,base,readIdeAssociations(await(await source.resource(resource)).text()),sim.world),objects=new ScmObjects();
  try{
   fleet.trafficPick=()=>({modelId:492});
   for(let i=0;i<200&&!traffic.snapshot().cars.length;i++){traffic.update(i*2100);await new Promise(r=>setTimeout(r,20));}
   const pilot=traffic as any,d=pilot.drivers[0],car=d?.car,areas=pilot.paths?.areas;
   if(!car||!areas)throw new Error(JSON.stringify(traffic.snapshot()));
   const links=[...areas.values()].flatMap((a:any)=>a.nodes.slice(0,a.vehicleCount)).filter(n=>Math.hypot(n.position[0]-2495,n.position[1]+1687)<60)
    .flatMap(n=>trafficLinks(areas,n)).filter(l=>!l.navigation.bridgeLights&&!l.navigation.trafficLightState&&l.length>10);
   const link=links.find(l=>links.some(n=>n.from===l.to&&l.dx*n.dx+l.dz*n.dz>.9&&l.navigation!==n.navigation));
   const next=link&&links.find(n=>n.from===link.to&&link.dx*n.dx+link.dz*n.dz>.9&&link.navigation!==n.navigation);
   if(!link||!next)throw new Error('No two straight packed road links');
   const tr=travelLink(link),lane=lanePoint(tr,0),{x:fx,y:fy}=tr.forward,yaw=Math.atan2(-fx,fy),p={x:lane.x-fx*8,y:lane.y-fy*8,z:link.from.position[2]+.8};
   const point=(distance:number)=>({x:p.x+fx*distance,y:p.y+fy*distance,z:p.z});
   const at=point(4.5),away=point(30),barrier=objects.create(1459,away,{external:false,missionCleanup:false}).handle;
   objects.setUsesCollision(barrier,false);
   for(let i=0;i<150&&!views.bodyOf(barrier);i++){views.update(objects.all);await new Promise(r=>setTimeout(r,20));}
   const objectBody=views.bodyOf(barrier);
   if(!objectBody)throw new Error('Packed barrier COL did not load');
   const colliders=Array.from({length:objectBody.numColliders()},(_,i)=>objectBody.collider(i).isEnabled());
   let hazardReads=0,peds:{x:number;y:number;z:number}[]=[];
   traffic.roadHazards=()=>{hazardReads++;const barriers:any[]=[];views.appendRoadBarriers(objects.all,barriers);return {peds,barriers};};
   const place=(position:typeof p)=>{objects.setPosition(barrier,position);views.update(objects.all);};
   const pose=(speed:number)=>{
    Object.assign(d,{current:link,next,previous:undefined,currentLane:0,nextLane:0,avoidCars:false,speedCode:1,speedMult:1,rails:undefined,railsLimit:undefined,temp:undefined});
    car.car.body.setTranslation({x:p.x,y:p.z,z:-p.y},true);car.car.body.setRotation({x:0,y:Math.sin(yaw/2),z:0,w:Math.cos(yaw/2)},true);
    car.car.body.setLinvel({x:fx*speed,y:0,z:-fy*speed},true);
   };
   const step=(ms=0)=>traffic.beforeStep(1/50,ms);
   const pedals=()=>car.autopilot.native;
   sim.player.position={x:p.x+10,y:p.z,z:-p.y};pose(0);step();const clearPhysics=pedals();
   place(at);step();const stopPhysics={pedals:pedals(),reason:d.stopped};
   d.avoidCars=true;step();const avoidPhysics=pedals();
   place(away);d.avoidCars=false;step();const resumePhysics=pedals();
   // A stopped driver's deadline belongs to the car. Seed 15 waits 27.5 s.
   car.randomSeed=15;car.collisionAge=0;
   d.timeToStartMission=Math.floor(pilot.elapsed*1000)-27470;
   step();const earlyReverse=d.temp?.action??null;
   step();const dueReverse=d.temp?.action??null;
   d.timeToStartMission=d.timeSwitchedToRealPhysics=Math.floor(pilot.elapsed*1000);
   car.collisionAge=Infinity;
   sim.player.position={x:p.x+120,y:p.z,z:-p.y};pose(4);
   // Two physics steps share one game frame. With seed 15 only frames 41,45,... refresh.
   const frame=(n:number)=>pilot.beforeStep(1/60,Math.floor(n*1000/30),n);
   frame(41);const clearRails=d.railsLimit;
   place(at);
   const retainedBeforeStop=[41,42,42,43,43,44,44].map(n=>{frame(n);return d.railsLimit;});
   frame(45);const stopRails=d.railsLimit;
   frame(45);for(let n=46;n<=53;n++){frame(n);frame(n);}const stoppedSpeed=d.rails.speed;
   place(away);
   frame(55);const retainedAfterRemoval=d.railsLimit;
   frame(56);frame(57);const resumeRails=d.railsLimit;
   for(let i=0;i<12;i++)step();const resumedSpeed=d.rails.speed;
   // Stage a red approach on the next loaded navigation link. The refresh must not execute the full hazard scan.
   const approach=trafficSignalApproach(areas,next),nav=approach.navigation;
   const dot=approach.travelSign===-1?6:-6,[dx,dy]=nav.direction,scale=dot/(dx*dx+dy*dy);
   Object.assign(nav,{trafficLightState:1,trafficLightDirection:true,attachedTo:next.to.address,position:[p.x-scale*dx,p.y-scale*dy]});
   pose(4);const beforeRed=hazardReads;step(14000);const red={limit:d.railsLimit,scans:hazardReads-beforeRed};
   // Between refreshes a close pedestrian can still queue a hold; it does not replace the retained cap.
   nav.trafficLightState=0;nav.bridgeLights=true;pose(4);
   const beforeBridge=hazardReads;step();const bridge={limit:d.railsLimit,scans:hazardReads-beforeBridge};
   nav.bridgeLights=false;pose(4);
   frame(81);const pedBaseline=d.railsLimit;const b=car.car.body,bodyPos=b.translation(),r=b.rotation();
   const forward=new THREE.Vector3(0,0,-1).applyQuaternion(new THREE.Quaternion(r.x,r.y,r.z,r.w));
   const gap=car.nativeBody.boundsMax.y+1.5;
   peds=[{x:bodyPos.x+forward.x*gap,y:-bodyPos.z-forward.z*gap,z:bodyPos.y+forward.y*gap}];frame(82);
   const pedHold={action:d.temp?.action,limit:d.railsLimit,speed:Math.hypot(b.linvel().x,b.linvel().z)};
   traffic.dispose();peds=[];
   for(let i=0;i<200&&police.defaultPoliceCar()===undefined;i++)await new Promise(r=>setTimeout(r,20));
   const patrolCar=await police.spawnPatrol({x:p.x,y:p.z,z:-p.y},yaw),unit=police.units[0];
   if(!patrolCar||!unit)throw new Error('No cruising patrol car');
   Object.assign(police,{paths:pilot.paths,roadHazards:traffic.roadHazards});
   Object.assign(unit,{link,cruiseNext:next});sim.player.position={x:p.x+50,y:p.z,z:-p.y};
   const patrolBody=patrolCar.car.body;
   patrolBody.setTranslation({x:p.x,y:p.z,z:-p.y},true);patrolBody.setRotation({x:0,y:Math.sin(yaw/2),z:0,w:Math.cos(yaw/2)},true);
   const patrolStep=(dt=1/50)=>{police.beforeStep(dt,undefined,0);return patrolCar.autopilot.native;};
   const clearPatrol=patrolStep();
   place(at);const stopPatrol=patrolStep();
   objects.remove(barrier);views.update(objects.all);const resumePatrol=patrolStep();
   peds=[point(patrolCar.nativeBody.boundsMax.y+3)];
   patrolBody.setLinvel({x:fx*4,y:0,z:-fy*4},true);
   patrolStep();const queued={action:unit.pedStop?.action,honk:patrolCar.honkAtPed};
   peds=[];const waitPatrol=patrolStep(),expiredPatrol=patrolStep(4),afterWait=patrolStep();
   peds=[point(patrolCar.nativeBody.boundsMax.y+3)];patrolStep();const beforePursuit=hazardReads,interrupted=unit.pedStop?.action;
   law.setLevel(1);patrolStep();const pursuit={mission:unit.mission,scans:hazardReads-beforePursuit,interrupted,action:unit.pedStop?.action??null};
   return {colliders,clearPhysics,stopPhysics,avoidPhysics,resumePhysics,earlyReverse,dueReverse,clearRails,retainedBeforeStop,stopRails,stoppedSpeed,
    retainedAfterRemoval,resumeRails,resumedSpeed,red,bridge,pedBaseline,pedHold,clearPatrol,stopPatrol,resumePatrol,queued,waitPatrol,expiredPatrol,afterWait,pursuit};
  }finally{views.dispose();traffic.dispose();police.dispose();fleet.dispose();sim.dispose();}
 });
 expect(result.colliders.length).toBeGreaterThan(0);
 expect(result.colliders.every((enabled:boolean)=>!enabled)).toBe(true);
 expect(result.clearPhysics.gas).toBeGreaterThan(0);
 expect(result.stopPhysics).toMatchObject({reason:'barrier',pedals:{gas:0,brake:1}});
 expect(result.avoidPhysics).toEqual(result.clearPhysics);
 expect(result.resumePhysics).toEqual(result.clearPhysics);
 expect(result.clearRails).toBeGreaterThan(0);
 expect.soft(result.earlyReverse).toBeNull();
 expect.soft(result.dueReverse).toBe('reverse');
 expect.soft(result.retainedBeforeStop).toEqual(Array(7).fill(result.clearRails));
 expect(result.stopRails).toBe(0);
 expect(result.stoppedSpeed).toBeLessThan(.02);
 expect(result.retainedAfterRemoval).toBe(0);
 expect(result.resumeRails).toBeGreaterThan(0);
 expect(result.resumedSpeed).toBeGreaterThan(.4);
 expect(result.red).toEqual({limit:0,scans:0});
 expect(result.bridge).toEqual({limit:0,scans:0});
 expect(result.pedBaseline).toBeGreaterThan(0);
 expect(result.pedHold).toEqual({action:'brake',limit:result.pedBaseline,speed:0});
 expect(result.clearPatrol.gas).toBeGreaterThan(0);
 expect(result.stopPatrol).toMatchObject({gas:0,brake:1});
 expect(result.resumePatrol).toEqual(result.clearPatrol);
 expect(result.queued).toEqual({action:'wait',honk:true});
 expect(result.waitPatrol).toMatchObject({gas:0,brake:.2});
 expect(result.expiredPatrol).toEqual(result.waitPatrol);
 expect(result.afterWait.brake).toBe(0);
 expect(result.pursuit).toEqual({mission:'far',scans:0,interrupted:'wait',action:null});
});

test('traffic cars render on the streamed native roadway',async({page})=>{
 test.setTimeout(120000);await page.goto('/models.html');
 const result=await page.evaluate(async()=>{
  const [{WorldTraffic},{WorldFleet},{Simulation},{loadWorldRoadMaterials},{installNativeScene},{THREE:T,RAPIER:R}]=await Promise.all(['/src/simulation/WorldTraffic.ts','/src/simulation/WorldFleet.ts','/src/simulation/Simulation.ts','/src/assets/worldRoadMaterials.ts','/src/simulation/nativeScene.ts','/tests/fixtures/native-render-dependencies.ts'].map(p=>import(p)));
  await R.init();const sim=new Simulation(),scene=new T.Scene(),base=new URL('/play/world/',location.href).href;
  const worker=new Worker('/src/assets/staticWorld.worker.ts',{type:'module'}),receive=(type:string,followId?:number)=>new Promise<any>((resolve,reject)=>{
   worker.onmessage=({data})=>{if(data.type==='error')reject(new Error(data.message));else if(data.type===type&&(followId===undefined||data.followId===followId))resolve(data);};
   worker.onerror=e=>reject(new Error(e.message));
  });
  const data=await (async()=>{
   try{
    const ready=receive('ready');worker.postMessage({action:'initialize',base});await ready;
    const terrain=receive('terrain',1);worker.postMessage({action:'region',id:1,region:{x:2490,y:-1700,radius:160,includeCollisionBounds:true}});return await terrain;
   }finally{worker.terminate();}
  })();
  const terrain=installNativeScene(sim.world,scene,data.parts,{datasetIdentity:data.datasetIdentity});sim.respawn={x:2495,y:13.5,z:1687};sim.resetPlayer();sim.world.step();
  const fleet=new WorldFleet(sim,scene,await loadWorldRoadMaterials(base),undefined,base),traffic=new WorldTraffic(sim,fleet,base);
  const renderer=new T.WebGLRenderer({antialias:true,preserveDrawingBuffer:true});renderer.setSize(1000,650);renderer.setClearColor(0x81b8d1);renderer.domElement.id='traffic-native-road';renderer.domElement.style.cssText='position:fixed;inset:0;z-index:99999';document.body.append(renderer.domElement);
  try{
   for(let i=0;i<300&&!traffic.snapshot().cars.length;i++){traffic.update(i*2100);await new Promise(r=>setTimeout(r,20));}
   if(!fleet.cars.size)throw new Error(JSON.stringify(traffic.snapshot()));
   for(let i=0;i<180;i++){
    traffic.beforeStep(1/60);
    for(const car of fleet.cars)car.beforeStep(1/60,{x:0,y:0},false,terrain.sources);
    sim.world.step();
    for(const car of fleet.cars)car.afterStep(1/60);
   }
   const car=[...fleet.cars][0],p=car.car.body.translation();car.car.update(1);car.setLighting([.7,.7,.7],[.7,.7,.7],1,0);terrain.setTime(720,[.7,.7,.7]);
   const camera=new T.PerspectiveCamera(55,1000/650,.1,300);camera.position.set(p.x+7,p.y+4,p.z+8);camera.lookAt(p.x,p.y,p.z);camera.updateMatrixWorld();terrain.updateView(camera);renderer.render(scene,camera);
   const gl=renderer.getContext(),size=64;
   const pixels=()=>{const rgba=new Uint8Array(size*size*4);gl.readPixels(468,293,size,size,gl.RGBA,gl.UNSIGNED_BYTE,rgba);return rgba;};
   const withCar=pixels();
   car.car.root.visible=false;renderer.render(scene,camera);
   const roadway=pixels();
   car.car.root.visible=true;renderer.render(scene,camera);
   let visiblePixels=0;
   for(let i=0;i<withCar.length;i+=4){
    if(withCar[i]!==roadway[i]||withCar[i+1]!==roadway[i+1]||withCar[i+2]!==roadway[i+2])visiblePixels++;
   }
   return {alpha:car.alpha,visiblePixels};
  }finally{
   traffic.dispose();fleet.dispose();terrain.dispose();sim.dispose();
   (window as any).__disposeTrafficPreview=()=>renderer.dispose();
  }
 });
 expect(result.alpha).toBe(255);
 expect(result.visiblePixels).toBeGreaterThan(64);
 await page.locator('#traffic-native-road').screenshot({path:'artifacts/traffic-native-road.png'});
 await page.evaluate(()=>(window as any).__disposeTrafficPreview());
});

test('traffic rechecks the mission budget and pedestrian clearance when a model arrives',async({page})=>{
 await page.goto('/models.html');
 const result=await page.evaluate(async()=>{
  const [{WorldTraffic},{WorldFleet},{Simulation},{loadWorldRoadMaterials},{THREE,RAPIER}]=await Promise.all(['/src/simulation/WorldTraffic.ts','/src/simulation/WorldFleet.ts','/src/simulation/Simulation.ts','/src/assets/worldRoadMaterials.ts','/tests/fixtures/native-render-dependencies.ts'].map(p=>import(p)));
  await RAPIER.init();
  const sim=new Simulation(),scene=new THREE.Scene(),base=new URL('/play/world/',location.href).href;
  sim.world.createCollider(RAPIER.ColliderDesc.cuboid(700,.5,700).setTranslation(2490,12,1680));
  sim.respawn={x:2495,y:12.55,z:1687};sim.resetPlayer();sim.world.step();
  const fleet=new WorldFleet(sim,scene,await loadWorldRoadMaterials(base),undefined,base),traffic=new WorldTraffic(sim,fleet,base);
  let checks: boolean[]|undefined;
  try{
   let budget=3;
   fleet.trafficDrivers=()=>budget;
   fleet.trafficPick=()=>({modelId:492});
   fleet.spawnTrafficCar=async(_id:number,point:{x:number;y:number;z:number},_angle:number,canPublish:()=>boolean)=>{
    if(checks)return;
    const clear=canPublish();
    budget=0;
    const stopped=canPublish();
    budget=3;
    traffic.creationPeds=()=>[point];
    const occupied=canPublish();
    checks=[clear,stopped,occupied];
   };
   for(let i=0;i<300&&!checks;i++){traffic.update(i*2100);await new Promise(r=>setTimeout(r,20));}
   if(!checks)throw Error(JSON.stringify(traffic.snapshot()));
   return checks;
  }finally{traffic.dispose();fleet.dispose();sim.dispose();}
 });
 expect(result).toEqual([true,false,false]);
});
