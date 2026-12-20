import {test,expect} from '@playwright/test';
import {endStoryMission} from './freeRoam';

/** A traffic car with its driver, and a world stepped around it. */
const setup=`
  const [{WorldTraffic},{WorldFleet},{Simulation},{loadWorldRoadMaterials},{THREE,RAPIER}]=await Promise.all(['/src/simulation/WorldTraffic.ts','/src/simulation/WorldFleet.ts','/src/simulation/Simulation.ts','/src/assets/worldRoadMaterials.ts','/tests/fixtures/native-render-dependencies.ts'].map(p=>import(p)));
  await RAPIER.init();const sim=new Simulation(),scene=new THREE.Scene(),base=new URL('/play/world/',location.href).href;
  sim.world.createCollider(RAPIER.ColliderDesc.cuboid(700,.5,700).setTranslation(2490,12,1680));sim.respawn={x:2495,y:12.55,z:1687};sim.resetPlayer();sim.world.step();sim.player.grounded=true;
  const fleet=new WorldFleet(sim,scene,await loadWorldRoadMaterials(base),undefined,base),traffic=new WorldTraffic(sim,fleet,base);
  for(let i=0;i<300&&!traffic.snapshot().cars.length;i++){traffic.update(i*2100);await new Promise(r=>setTimeout(r,20));}
  if(!fleet.cars.size)throw new Error(JSON.stringify(traffic.snapshot()));
  const car=[...fleet.cars][0];
  const tick=()=>{const at=car.car.body.translation();sim.player.position={x:at.x+10,y:at.y,z:at.z+10};traffic.beforeStep(1/60);for(const c of fleet.cars)c.beforeStep(1/60,{x:0,y:0},false);sim.world.step();for(const c of fleet.cars)c.afterStep?.(1/60);traffic.afterStep?.(1/60);};
  for(let i=0;i<60;i++)tick();
`;

test('road placement returns the closest land vehicle nodes beside city streets and docks',async({page})=>{
 test.setTimeout(90000);await page.goto('/models.html');
 const result=await page.evaluate(async setup=>{
  const run=new Function(`return (async()=>{${setup}
   const nearest=(point,radius,limit)=>{
    const candidates=[...traffic.paths.areas.values()].flatMap(a=>a.nodes).filter(n=>n.kind==='vehicle'&&!n.water);
    const expected=candidates.map(({position:[x,y,height]})=>({x,y:height,z:-y,d:Math.hypot(x-point.x,-y-point.z)}))
     .filter(n=>n.d<=radius).sort((a,b)=>a.d-b.d).slice(0,limit);
    const actual=traffic.roadNodesNear(point,radius,limit);
    const coords=nodes=>nodes.map(({x,y,z})=>[x,y,z]);
    return {expected:coords(expected),actual:coords(actual)};
   };
   try{
    await traffic.paths.loadAround(1450,1740);
    const city=nearest({x:1450,z:1740},30,3);
    const wider=nearest({x:1450,z:1740},400,1);
    await traffic.paths.loadAround(2550,2750);
    const boat=[...traffic.paths.areas.values()].flatMap(a=>a.nodes).find(n=>n.kind==='vehicle'&&n.water);
    if(!boat)throw new Error('Expected a loaded boat path');
    const [x,y]=boat.position;
    return {city,wider,water:nearest({x,z:-y},0,1)};
   }finally{traffic.dispose();fleet.dispose();sim.dispose();}
  })()`);
  return run();
 },setup);
 expect(result.city.expected).toHaveLength(2);
 expect(result.city.actual).toEqual(result.city.expected);
 expect(result.wider.expected).toHaveLength(1);
 expect(result.wider.actual).toEqual(result.wider.expected);
 expect(result.water).toEqual({expected:[],actual:[]});
});

test('a driver shot dead is a corpse from the shot on, even if CJ drags him out at once',async({page})=>{
 test.setTimeout(180000);await page.goto('/models.html');
 const result=await page.evaluate(async setup=>{
  const run=new Function(`return (async()=>{${setup}
   try{const before=car.driverDead;const shot=traffic.driverShot(car,500);return {before:!!before,shot,dead:!!car.driverDead};}
   finally{traffic.dispose();fleet.dispose();sim.dispose();}})()`);
  return run();
 },setup);
 expect(result).toEqual({before:false,shot:'killed',dead:true});
});

test('a running NPC can scare the driver of its nearest car without shooting or damaging it',async({page})=>{
 test.setTimeout(90000);await page.goto('/models.html');
 const result=await page.evaluate(async setup=>{
  const run=new Function(`return (async()=>{${setup}
   const {WorldPedestrians}=await import('/src/simulation/WorldPedestrians.ts');
   const crowd=new WorldPedestrians(sim,scene,base,()=>undefined);
   try{
    const at=car.car.body.translation(),driver=traffic.drivers.find(d=>d.car===car);
    const runner=await crowd.spawnScripted('MALE01',{x:at.x,y:at.y-.9,z:at.z-6},0);
    if(!runner)throw new Error('Fleeing pedestrian unavailable');
    sim.player.position={x:at.x,y:at.y-.9,z:at.z-27};
    runner.frozen=true;runner.collisionWait=undefined;runner.order=undefined;
    traffic.driverDecisionMaker=()=>2;traffic.random=()=>0;
    crowd.scanVehicles=()=>[car];
    crowd.onFleeVehicleThreat=(vehicle,source)=>traffic.fleeVehicleThreat(vehicle,crowd.driverThreatRelationship('CIVMALE',source));
    crowd.startFleeShooting(runner);
    const health=car.health,driverHealth=driver.health;
    for(let i=0;i<6;i++)crowd.beforeStep(1/60,[car]);
    return {fled:driver.fleeScene,unchanged:car.health===health&&driver.health===driverHealth,
     identity:traffic.drivers.find(d=>d.car===car)===driver&&!car.driverOut,
     stillOnFoot:crowd.people.includes(runner)&&runner.flee>0&&!runner.weapon};
   }finally{crowd.dispose();traffic.dispose();fleet.dispose();sim.dispose();}
  })()`);
  return run();
 },setup);
 expect(result).toEqual({fled:true,unchanged:true,identity:true,stillOnFoot:true});
});

test('a fleeing NPC runs toward the car’s original position and resumes flight when the car is wrecked',async({page})=>{
 test.setTimeout(90000);await page.goto('/models.html');
 const result=await page.evaluate(async setup=>{
  const run=new Function(`return (async()=>{${setup}
   const {WorldPedestrians}=await import('/src/simulation/WorldPedestrians.ts');
   const crowd=new WorldPedestrians(sim,scene,base,()=>undefined);
   try{
    const at=car.car.body.translation(),driver=traffic.drivers.find(d=>d.car===car);
    const runner=await crowd.spawnScripted('MALE01',{x:at.x,y:at.y-.9,z:at.z-10},0);
    if(!runner)throw new Error('Fleeing pedestrian unavailable');
    sim.player.position={x:at.x-30,y:at.y-.9,z:at.z-10};
    runner.collisionWait=undefined;runner.order=undefined;
    crowd.scanVehicles=()=>[car];
    crowd.startFleeShooting(runner);
    car.car.body.setLinvel({x:0,y:0,z:0},true);
    const step=()=>{crowd.beforeStep(1/60,[car]);sim.world.step();crowd.afterStep();};
    const shooting=runner.fleePlayer.shooting;
    for(let i=0;i<4&&!shooting.approach;i++)step();
    const first=shooting.approach,position={...runner.actor.player.position};
    if(!first)throw new Error(JSON.stringify({position,at,dot:runner.actor.player.heading,canApproach:crowd.canApproachFleeVehicle(runner),
     scanned:runner.vehicleScanner?.entities[0]===car,near:car.car.body.translation(),flee:runner.flee,wrecked:car.wrecked}));
    car.car.body.setTranslation({...at,x:at.x+20},true);
    for(let i=0;i<24;i++)step();
    const after=runner.actor.player.position;
    const motion={forward:after.z-position.z,lateral:Math.abs(after.x-position.x),running:runner.gait<=runner.runSpeed};
    const snapshot=shooting.approach===first&&first.point.x===at.x&&first.point.z===at.z;
    car.wrecked=true;
    step();
    return {snapshot,motion,resumed:!shooting.approach&&runner.flee>0,
     identity:traffic.drivers.find(d=>d.car===car)===driver&&crowd.people.includes(runner)};
   }finally{crowd.dispose();traffic.dispose();fleet.dispose();sim.dispose();}
  })()`);
  return run();
 },setup);
 expect(result.snapshot).toBe(true);
 expect(result.motion.forward).toBeGreaterThan(.4);
 expect(result.motion.lateral).toBeLessThan(.2);
 expect(result.motion.running).toBe(true);
 expect(result.resumed).toBe(true);
 expect(result.identity).toBe(true);
});

for(const mode of ['empty','locked','occupied','lockedPullout','reclaim','pullAway'] as const)test(mode==='locked'?'locking a car during escape entry releases the door without seating the NPC':
 mode==='lockedPullout'?'locking a car during NPC pullout releases the door and leaves the ejected driver on foot':
 mode==='pullAway'?'a moving car knocks an NPC off the left door after opening it':
 mode==='reclaim'?'an ejected driver can steal their stopped car back from an NPC':
 mode==='occupied'?'an ambient criminal drags a stopped traffic driver out and drives away without wanted stars for CJ':
 'an ambient criminal reaches an empty driver door, takes the seat once, and drives away',async({page})=>{
 test.setTimeout(120000);
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await endStoryMission(page);
 await page.waitForFunction(()=>(window as any).__game.traffic()?.snapshot().ready);
 const staged=await page.evaluate(async mode=>{
  const g=(window as any).__game,traffic=g.traffic(),crowd=g.pedestrians(),fleet=g.fleet(),person=g.sim.player.position;
  const decisionModule='/src/ped/nativeDecisionMaker.ts';
  const {EVENT,TASK}=await import(decisionModule) as typeof import('../../src/ped/nativeDecisionMaker');
  traffic.noSpawn=()=>true;
  const nodes=traffic.roadNodesNear(person,52);
  let car;
  for(const point of nodes){
   if(Math.hypot(point.x-person.x,point.z-person.z)<30)continue;
   car=await fleet.spawnTrafficCar(400,point,0);
   if(car)break;
  }
  if(!car)throw new Error('Empty escape car could not be staged on a nearby road');
  await g.carEntry().clips.load(car.animGroup);
  const door=car.worldPoint(g.carEntry().seatDoorPoint(car,'driver')),at=car.car.body.translation();
  const x=door.x+(door.x-at.x)*3,z=door.z+(door.z-at.z)*3;
  const y=g.groundAt(x,z,at.y+3);
  if(y===undefined)throw new Error('Escape approach ground is unavailable');
  const p=await crowd.spawnScripted('MALE01',{x,y,z},Math.atan2(at.x-x,at.z-z));
  if(!p)throw new Error('Criminal model could not be staged');
  const occupied=mode==='occupied'||mode==='lockedPullout'||mode==='reclaim';
  const old=occupied?await crowd.spawnScripted('MALE01',{x,y,z},0):undefined;
  // Load both actors before releasing the first into the population. The
  // car can still be settling onto its suspension during the asset loads.
  const start=g.gameTimeMs();
  while(!car.canStepOut()&&g.gameTimeMs()-start<3000)await new Promise(requestAnimationFrame);
  if(!car.canStepOut())throw new Error('Escape car is still moving');
  Object.assign(p,{collisionWait:undefined,order:undefined,mission:false,pedType:'CRIMINAL',health:73,armour:11});
  // The flee task needs its threat over 20 m away. Beyond 25 m a newly
  // staged off-screen pedestrian can be culled before their first step.
  const scale=22/Math.hypot(at.x-x,at.z-z),px=x+(at.x-x)*scale,pz=z+(at.z-z)*scale;
  const ground=g.groundAt(px,pz,at.y+5);
  if(ground==null)throw new Error('Escape observer ground is unavailable');
  g.placePlayer(px,ground+.05,pz);
  const keep=crowd.keepEscapeDriver(p);
  car.locked=true;
  const locked=traffic.takeEscapeDriver(car,keep);
  car.locked=false;
  const velocity=car.car.body.linvel();
  car.car.body.setLinvel({x:2,y:0,z:0},true);
  const moving=traffic.takeEscapeDriver(car,keep);
  car.car.body.setLinvel(velocity,true);
  const entry=g.carEntry(),realDoorCheck=entry.isSeatDoorInUse.bind(entry);
  const probe=g.escapeProbe={car,p,at,doorBusy:true,waited:false,victimId:undefined as number|undefined,wanted:g.state().wanted.level};
  if(occupied){
   if(!old)throw new Error('Traffic victim model could not be staged');
   Object.assign(old,{health:58,armour:9});
   if(!traffic.takeEscapeDriver(car,crowd.keepEscapeDriver(old)))throw new Error('Traffic victim could not be seated');
   probe.victimId=old.id;
   crowd.removeScripted(old);
   if(mode==='occupied'||mode==='reclaim'){
    const decide=crowd.decide.bind(crowd);
    crowd.decide=(ped:any,event:number,...args:any[])=>ped.id===old.id&&event===EVENT.draggedOutCar
     ?TASK.killPedOnFoot:decide(ped,event,...args);
    crowd.jackedRandom=()=>mode==='reclaim' ? .2 : .75;
   }
   const victim=traffic.drivers.find((d:any)=>d.car===car);
   const step=traffic.beforeStep.bind(traffic);
   traffic.beforeStep=(...args:any[])=>{
    step(...args);
    const hold=traffic.drivers.includes(victim)||mode==='reclaim'&&traffic.escapeDriverInSeat(car)?.id===p.id;
    if(hold&&!car.driverOut)car.autopilot={steering:0,throttle:0,brake:1,handbrake:true};
   };
  }
  const board=crowd.boardFleeDriver;
  crowd.boardFleeDriver=(vehicle:any,ped:any)=>{
   const result=board(vehicle,ped);
   if(result&&vehicle===car)g.escapeProbe.closedAtBoard=vehicle.doors[2].closed;
   return result;
  };
  entry.isSeatDoorInUse=(vehicle:any,seat:any)=>{
   if(probe.doorBusy&&vehicle===car&&seat==='driver'){probe.waited=true;return true;}
   return realDoorCheck(vehicle,seat);
  };
  crowd.scanVehicles=()=>[car];
  // The first actor can cache unrelated traffic while the victim loads.
  // Start with a fresh scan of the staged scene before the runner turns away.
  p.vehicleScanner=undefined;
  crowd.startFleeShooting(p);
  return {id:p.id,handle:car.car.body.handle,locked,moving,victimId:probe.victimId};
 },mode);
 expect(staged.locked).toBe(false);
 expect(staged.moving).toBe(false);
 await page.waitForFunction(()=>(window as any).__game.escapeProbe.waited,undefined,{timeout:12000});
 expect(await page.evaluate(()=>{
  const g=(window as any).__game,{car,p,victimId}=g.escapeProbe;
  return g.pedestrians().people.includes(p)&&g.traffic().hasDriver(car)===(victimId!==undefined);
 })).toBe(true);
 await page.evaluate(()=>{(window as any).__game.escapeProbe.doorBusy=false;});
 await page.waitForFunction(()=>{
  const g=(window as any).__game,{p,car,victimId}=g.escapeProbe;
  return p.escapeBoarding?.phase==='open'&&p.view.inVehiclePose&&
   g.carEntry().isSeatDoorInUse(car,'driver')&&g.traffic().hasDriver(car)===(victimId!==undefined);
 },undefined,{timeout:8000});
 if(mode==='pullAway'){
  await page.evaluate(()=>{
   const g=(window as any).__game,{car,p}=g.escapeProbe,body=car.car.body,crowd=g.pedestrians();
   const step=crowd.beforeStep.bind(crowd);
   crowd.beforeStep=(...args:any[])=>{
    const task=p.escapeBoarding;
    if(task?.phase==='open'&&task.clips.open.clip.duration-task.time<.1){
     const v=body.linvel(),angle=car.heading();
     body.setLinvel({x:Math.sin(angle)*6,y:v.y,z:Math.cos(angle)*6},true);
    }
    step(...args);
   };
  });
  await expect.poll(()=>page.evaluate(()=>{
   const g=(window as any).__game,{car,p}=g.escapeProbe;
   return {clip:p.fallClip,down:p.down>2,doorOpen:!car.doors[2].closed,
    doorFree:!g.carEntry().isSeatDoorInUse(car,'driver'),boarded:g.traffic().hasDriver(car)};
  }),{timeout:5000}).toEqual({clip:'ko_spin_l',down:true,doorOpen:true,doorFree:true,boarded:false});
  return;
 }
 if(staged.victimId!==undefined)await page.waitForFunction(()=>{
  const g=(window as any).__game,{car,p}=g.escapeProbe;
  return p.escapeBoarding?.phase==='pullout'&&g.carEntry().npcPoses().some(({pose}:any)=>pose.car===car&&/jacked/i.test(pose.clip));
 },undefined,{timeout:8000});
 if(mode==='lockedPullout'){
  await page.evaluate(()=>{(window as any).__game.escapeProbe.car.locked=true;});
  await expect.poll(()=>page.evaluate(()=>{
   const g=(window as any).__game,{p,car,victimId,wanted}=g.escapeProbe;
   const victim=g.pedestrians().people.find((foot:any)=>foot.id===victimId);
   return {boarded:!!g.traffic().scriptDriverInSeat(car),busy:g.carEntry().isSeatDoorInUse(car,'driver'),
    fled:p.flee>0&&!p.escapeBoarding,victimRestored:victim?.health===58&&victim?.armour===9&&victim?.lastVehicle===car,
    starsUnchanged:g.state().wanted.level===wanted};
  }),{timeout:8000}).toEqual({boarded:false,busy:false,fled:true,victimRestored:true,starsUnchanged:true});
  return;
 }
 await page.waitForFunction(()=>{
  const {p,car}=(window as any).__game.escapeProbe;
  return p.escapeBoarding?.phase==='getIn'&&car.doorFullyOpen(2);
 },undefined,{timeout:8000});
 if(mode==='locked'){
  await page.evaluate(()=>{(window as any).__game.escapeProbe.car.locked=true;});
  await expect.poll(()=>page.evaluate(()=>{
   const g=(window as any).__game,{p,car}=g.escapeProbe;
   return {boarded:g.traffic().hasDriver(car),busy:g.carEntry().isSeatDoorInUse(car,'driver'),fled:p.flee>0&&!p.escapeBoarding};
  }),{timeout:3000}).toEqual({boarded:false,busy:false,fled:true});
  return;
 }
  if(mode==='reclaim'){
   await expect.poll(()=>page.evaluate(({id,victimId})=>{
    const g=(window as any).__game,{car,at,wanted}=g.escapeProbe,seat=g.traffic().escapeDriverInSeat(car),q=car.car.body.translation();
    const thief=g.pedestrians().people.find((foot:any)=>foot.id===id);
    return {reclaimed:seat?.id===victimId&&seat?.health===58&&seat?.armour===9,
     thiefOut:thief?.health===73&&thief?.armour===11&&thief?.wantedByPolice===true,
     droveAway:Math.hypot(q.x-at.x,q.z-at.z)>3,starsUnchanged:g.state().wanted.level===wanted};
   },staged),{timeout:15000}).toEqual({reclaimed:true,thiefOut:true,droveAway:true,starsUnchanged:true});
   return;
  }
 await expect.poll(()=>page.evaluate(({id,handle})=>{
  const g=(window as any).__game,{car,closedAtBoard}=g.escapeProbe,drivers=g.traffic().drivers.filter((d:any)=>d.car.car.body.handle===handle);
  return {foot:g.pedestrians().people.some((p:any)=>p.id===id),drivers:drivers.map((d:any)=>({
   id:d.escapeDriver?.id,wanted:d.escapeDriver?.wantedByPolice,health:d.health,armour:d.armour,speed:d.cruiseSpeed})),
   playerOwns:car.occupied,doorFree:!g.carEntry().isSeatDoorInUse(car,'driver'),doorClosed:closedAtBoard};
 },staged),{timeout:10000}).toEqual({foot:false,drivers:[{id:staged.id,wanted:true,health:73,armour:11,speed:40}],playerOwns:false,doorFree:true,doorClosed:true});
 // The ejected driver can stop facing the NPC as soon as the car pulls
 // away. Watch the response from boarding, alongside the departure.
 await Promise.all([
  expect.poll(()=>page.evaluate(()=>{
   const {car,at}=(window as any).__game.escapeProbe,p=car.car.body.translation();
   return Math.hypot(p.x-at.x,p.z-at.z);
  }),{timeout:10000}).toBeGreaterThan(3),
  mode==='occupied'&&expect.poll(()=>page.evaluate(victimId=>{
   const g=(window as any).__game,{car,wanted}=g.escapeProbe;
   const victim=g.pedestrians().people.find((foot:any)=>foot.id===victimId);
   const jacker=victim?.stealBack?.jacker(),seat=car.car.body.translation();
   return victim&&{health:victim.health,armour:victim.armour,lastCar:victim.lastVehicle===car,starsUnchanged:g.state().wanted.level===wanted,
    facesNpc:!!jacker&&Math.hypot(jacker.x-seat.x,jacker.y-seat.y,jacker.z-seat.z)<.01};
  },staged.victimId),{timeout:8000,intervals:[50,100]}).toEqual({health:58,armour:9,lastCar:true,starsUnchanged:true,facesNpc:true}),
 ]);
 await page.evaluate(()=>{
  const g=(window as any).__game,{car}=g.escapeProbe;
  g.traffic().onLeaveCarAndFlee(car);
 });
 await expect.poll(()=>page.evaluate(id=>{
  const g=(window as any).__game,{car}=g.escapeProbe;
  const p=g.pedestrians().people.find((foot:any)=>foot.id===id);
  return p&&{health:p.health,armour:p.armour,wanted:p.wantedByPolice,out:car.driverOut,lastCar:p.lastVehicle===car};
 },staged.id),{timeout:12000}).toEqual({health:73,armour:11,wanted:true,out:true,lastCar:true});
});

test('a rammed driver who draws the kill task drives at CJ, and flees the scene instead while CJ is on a mission',async({page})=>{
 test.setTimeout(180000);await page.goto('/models.html');
 const result=await page.evaluate(async setup=>{
  const run=new Function(`return (async()=>{${setup}
   try{
    const t=traffic,driver=t.drivers.find(d=>d.car===car);
    t.driverDecisionMaker=()=>2;t.random=()=>.9;t.playerOnMission=()=>true;
    t.collisionEvent(driver,20,true);const onMission={chase:!!driver.chase,flee:!!driver.fleeScene};driver.fleeScene=false;
    t.playerOnMission=()=>false;t.collisionEvent(driver,20,true);
    const at=car.car.body.translation(),goal={x:at.x+25,y:at.y,z:at.z};
    const step=()=>{sim.player.position={...goal};t.beforeStep(1/60);for(const c of fleet.cars)c.beforeStep(1/60,{x:0,y:0},false);sim.world.step();for(const c of fleet.cars)c.afterStep?.(1/60);};
    const d0=Math.hypot(at.x-goal.x,at.z-goal.z);for(let i=0;i<180;i++)step();
    const q=car.car.body.translation();
    return {onMission,chase:!!driver.chase,closed:d0-Math.hypot(q.x-goal.x,q.z-goal.z)};
   }finally{traffic.dispose();fleet.dispose();sim.dispose();}})()`);
  return run();
 },setup);
 expect(result.onMission).toEqual({chase:false,flee:true});
 expect(result.chase).toBe(true);
 expect(result.closed).toBeGreaterThan(5);
});

test('traffic drivers hear from the shooter origin and need a clear view of a silenced muzzle',async({page})=>{
 test.setTimeout(180000);await page.goto('/models.html');
 const result=await page.evaluate(async setup=>{
  const run=new Function(`return (async()=>{${setup}
   try{
    const t=traffic,driver=t.drivers.find(d=>d.car===car);t.driverDecisionMaker=()=>3;
    const seat=car.seatPose('driver'),at=car.worldPoint(seat.local),h=car.heading()+(seat.headingOffset??0);
    const offset=d=>({x:at.x+Math.sin(h)*d,y:at.y,z:at.z+Math.cos(h)*d});
    const fire=(origin,muzzle,silent)=>{driver.fleeScene=false;t.gunShot({origin,muzzle,silent,byPlayer:true});return !!driver.fleeScene;};
    const far=fire(offset(46),offset(8),false);
    const near=fire(offset(44),offset(60),false);
    const behind=fire(offset(-8),offset(-8),true);
    const ahead=fire(offset(8),offset(8),true);
    const b=offset(4),obstacle=sim.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(b.x,b.y,b.z));
    sim.world.createCollider(RAPIER.ColliderDesc.cuboid(.5,.5,.5),obstacle);
    sim.world.step();
    const blocked=fire(offset(8),offset(8),true);
    const cruise=driver.cruiseSpeed;
    const [{WorldPedestrians},{readPedRelationships},{ACQUAINTANCE_HATE}]=await Promise.all(['/src/simulation/WorldPedestrians.ts','/src/ped/nativeDecisionMaker.ts','/src/ped/nativeAcquaintance.ts'].map(p=>import(p)));
    const acquaintances=readPedRelationships(await (await fetch(new URL('files/data/ped.dat',base))).text());
    const crowd=Object.assign(Object.create(WorldPedestrians.prototype),{catalog:{acquaintances},typeTables:new Map(),editedTypes:new Set()});
    t.driverStats=()=>({pedType:'GANG2',defend:1});
    t.driverGunshotRelationship=(type,shot)=>crowd.driverGunshotRelationship(type,shot);
    t.random=()=>.3;
    const npcShot=sourcePedType=>{driver.fleeScene=false;t.gunShot({origin:offset(8),muzzle:offset(8),silent:false,byPlayer:false,sourcePedType});return !!driver.fleeScene;};
    t.driverDecisionMaker=()=>2;
    const neutral=npcShot('CIVMALE'),rival=npcShot('GANG3'),friend=npcShot('GANG2');
    crowd.setPedTypeRelationship(ACQUAINTANCE_HATE,8,8,true);
    t.driverDecisionMaker=()=>3;
    const sameType=npcShot('GANG2'),differentType=npcShot('GANG3');
    return {far,near,behind,ahead,blocked,cruise,neutral,rival,friend,sameType,differentType};
   }finally{traffic.dispose();fleet.dispose();sim.dispose();}})()`);
  return run();
 },setup);
 expect(result).toEqual({far:false,near:true,behind:false,ahead:true,blocked:false,cruise:40,
  neutral:false,rival:true,friend:false,sameType:false,differentType:true});
});

test('a driver CJ wounds answers the damage from his decision maker instead of cruising on',async({page})=>{
 test.setTimeout(180000);await page.goto('/models.html');
 const result=await page.evaluate(async setup=>{
  const run=new Function(`return (async()=>{${setup}
   try{
    const t=traffic,driver=t.drivers.find(d=>d.car===car),events=[];t.driverDecisionMaker=()=>3;t.random=()=>.3;
    t.onDriverVehicleEvent=(_car,event)=>events.push(event);
    const shot=t.driverShot(car,10);
    return {shot,flee:!!driver.fleeScene,chase:!!driver.chase,health:driver.health,events};
   }finally{traffic.dispose();fleet.dispose();sim.dispose();}})()`);
  return run();
 },setup);
 expect(result).toEqual({shot:'hit',flee:true,chase:false,health:90,events:[9]});
});

test('a ram from the bike CJ rides provokes the driver as a car\'s does',async({page})=>{
 test.setTimeout(180000);await page.goto('/models.html');
 const result=await page.evaluate(async setup=>{
  const run=new Function(`return (async()=>{${setup}
   try{
    const t=traffic,driver=t.drivers.find(d=>d.car===car);t.driverDecisionMaker=()=>3;t.random=()=>.9;t.playerOnMission=()=>false;
    // Meet the car head-on so the 200 kg stand-in for CJ's bike clears the driver's damage threshold.
    const at=car.worldPoint({x:0,y:6,z:0}),heading=car.heading();
    const bike=sim.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(at.x,at.y,at.z)
     .setLinvel(-32*Math.sin(heading),0,-32*Math.cos(heading)).setGravityScale(0));
    sim.world.createCollider(RAPIER.ColliderDesc.cuboid(.4,.6,1).setMass(200),bike);
    car.playerBikeBody=()=>bike.handle;
    let damage=0;const react=car.onCollisionDamage;
    car.onCollisionDamage=(raw,byPlayer)=>{if(byPlayer)damage=Math.max(damage,raw);react(raw,byPlayer);};
    for(let i=0;i<60&&!driver.chase&&!driver.raged&&!driver.fleeScene;i++){t.beforeStep(1/60);for(const c of fleet.cars)c.beforeStep(1/60,{x:0,y:0},false);sim.world.step();for(const c of fleet.cars)c.afterStep?.(1/60);}
    return {chase:!!driver.chase,damage};
   }finally{traffic.dispose();fleet.dispose();sim.dispose();}})()`);
  return run();
 },setup);
 expect(result.damage).toBeGreaterThan(5);
 expect(result.chase).toBe(true);
});

test('a hard frontal impact interrupts a road driver for four seconds',async({page})=>{
 await page.goto('/models.html');
 const result=await page.evaluate(async setup=>{
  const run=new Function(`return (async()=>{${setup}
   try{
    const driver=traffic.drivers.find(d=>d.car===car);
    const body=car.car.body,q=body.rotation(),forward=new THREE.Vector3(0,0,-1).applyQuaternion(q);
    const other=sim.world.createCollider(RAPIER.ColliderDesc.cuboid(1,1,1).setTranslation(0,-100,0));
    const hit=(ratio,sign=-1)=>{
     car.collisionDamage({point:body.translation(),normal:forward.clone().multiplyScalar(sign),
      collider:body.collider(0),other,intensity:car.nativeBody.mass*ratio});
     return driver.temp?.from;
    };
    driver.temp=undefined;
    const rear=hit(.2,1),light=hit(.1);
    car.missionCar=true;const scripted=hit(.2);car.missionCar=false;
    const front=hit(.2),ms=driver.temp?.until-traffic.elapsed*1000;
    car.steerAngle=0;
    traffic.beforeStep(.02);const first=car.autopilot.native;
    car.steerAngle=-.49;
    traffic.beforeStep(.02);const next=car.autopilot.native;
    traffic.elapsed+=3.95;
    traffic.beforeStep(.02);const last=car.autopilot.native;
    return {ignored:!rear&&!light&&!scripted,front,ms,first,next,last,cleared:!driver.temp};
   }finally{traffic.dispose();fleet.dispose();sim.dispose();}
  })()`);return run();
 },setup);
 expect(result.ignored).toBe(true);
 expect(result.front).toBe('impact');
 expect(result.ms).toBeCloseTo(4000);
 expect(result.first).toMatchObject({steerAngle:Math.fround(-.05),gas:0,brake:0,handbrake:false});
 expect(result.next).toMatchObject({steerAngle:-.5,gas:0,brake:0});
 expect(result.last).toMatchObject({steerAngle:-.5,gas:0,brake:1});
 expect(result.cleared).toBe(true);
});
