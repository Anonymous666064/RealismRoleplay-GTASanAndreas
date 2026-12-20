import {test,expect} from '@playwright/test';
import {endStoryMission} from './freeRoam';

test('the script wanted flag belongs to the same NPC on foot and in a car',async({page})=>{
 test.setTimeout(120000);
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:90000});
 await endStoryMission(page);
 const made=await page.evaluate(()=>{
  const g=(window as any).__game,m=g.missionForProfiling(),p=g.sim.player.position;
  const at={x:p.x+8,y:-p.z,z:p.y};
  return {ped:m.peds.create(4,'MALE01',at),car:m.vehicles.create(400,{...at,y:at.y+5},0),at};
 });
 await page.waitForFunction(({ped,car})=>{
  const m=(window as any).__game.missionForProfiling();
  return !!m.peds.entity(ped)&&!!m.vehicles.entity(car);
 },made,{timeout:60000});
 const initial=await page.evaluate(({ped,car})=>{
  const g=(window as any).__game,m=g.missionForProfiling(),w=m.runtime.world;
  const stars=g.police().law.level;
  w.setPedWantedByPolice(ped,true);
  const foot=m.peds.entity(ped).wantedByPolice;
  w.warpPedIntoCarAsPassenger(ped,car,0);
  return {foot,stars};
 },made);
 expect(initial.foot).toBe(true);
 const state=()=>page.evaluate(ped=>{
  const g=(window as any).__game,p=g.missionForProfiling().peds.entity(ped);
  return {rider:!!p?.rider,foot:!!p?.actor,wanted:p?.wantedByPolice,stars:g.police().law.level};
 },made.ped);
 await expect.poll(state).toEqual({rider:true,foot:false,wanted:true,stars:initial.stars});
 await page.evaluate(({ped,at})=>{
  const w=(window as any).__game.missionForProfiling().runtime.world;
  w.setPedWantedByPolice(ped,false);
  w.warpPedFromCarToCoord(ped,at.x,at.y,at.z);
 },made);
 await expect.poll(state,{timeout:15000}).toEqual({rider:false,foot:true,wanted:false,stars:initial.stars});
});

test('a wandering cop chases a criminal ahead of him, and stolen cop cars and sounding alarms earn a star',async({page})=>{
 test.setTimeout(180000);await page.goto('/models.html');const result=await page.evaluate(async()=>{
  const [{WorldPedestrians},{WantedSystem},{Simulation},{THREE,RAPIER},{NativeAcquaintance,ACQUAINTANCE_RESPECT}]=await Promise.all(['/src/simulation/WorldPedestrians.ts','/src/simulation/WantedSystem.ts','/src/simulation/Simulation.ts','/tests/fixtures/native-render-dependencies.ts','/src/ped/nativeAcquaintance.ts'].map(p=>import(/* @vite-ignore */ p)));
  await RAPIER.init();const sim=new Simulation(),scene=new THREE.Scene(),base=new URL('/play/world/',location.href).href;
  sim.world.createCollider(RAPIER.ColliderDesc.cuboid(200,.5,200).setTranslation(2490,12,1680));
  sim.respawn={x:2450,y:12.55,z:1720};sim.resetPlayer();sim.world.step();sim.player.grounded=true;
  const law=new WantedSystem(),crowd=new WorldPedestrians(sim,scene,base,()=>undefined,law) as any;
  crowd.pedTargets=()=>({dealers:0,gangs:0,cops:0,other:4,gangStrengths:Array(10).fill(0)});
  try{
   for(let i=0;i<300&&crowd.snapshot().people.length<3;i++){crowd.update(i*1600);await new Promise(r=>setTimeout(r,20));}
   const civilians=crowd.people.filter((p:any)=>!p.officer&&p.health>0);if(civilians.length<3)throw new Error('no peds');
   const tick=()=>{crowd.beforeStep(1/60,[]);sim.world.step();crowd.afterStep();};
   const stand=(p:any,x:number,z:number,heading:number)=>{p.actor.player.position={x,y:12.55,z};p.actor.player.heading=heading;p.loiter=true;p.flee=0;p.retaliate=0;p.body.setTranslation({x,y:13.45,z},true);p.body.setNextKinematicTranslation({x,y:13.45,z});p.collider.setTranslation({x,y:13.45,z});};
   // The farther criminal comes first in the population list. The scanner should choose the nearer one.
   const [farCriminal,criminal,innocent]=civilians;
   farCriminal.pedType=criminal.pedType='CRIMINAL';innocent.pedType='CIVMALE';
   await crowd.spawnOfficer('lapd1',22,{x:2490,y:12.55,z:1680},Math.PI);
   const cop=crowd.people.find((p:any)=>p.officer);if(!cop)throw new Error('no cop');
   stand(cop,2490,1680,Math.PI);stand(criminal,2490,1674,0);stand(innocent,2490,1686,Math.PI);
   stand(farCriminal,2488,1671,0);
   criminal.loiter=innocent.loiter=cop.loiter=false;
   const blocker=sim.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(2490,13.45,1677));
   const prop=sim.world.createCollider(RAPIER.ColliderDesc.cuboid(.5,1,.5),blocker);
   const dummy=sim.world.createCollider(RAPIER.ColliderDesc.cuboid(.5,1,.5).setTranslation(2490,13.45,1677));
   crowd.wanderSightObstacle=(collider:any)=>collider.handle===prop.handle||collider.handle!==dummy.handle&&(collider.parent()?.isFixed()??true);
   sim.world.step();
   const before={chase:cop.chase?.id??null,flee:criminal.flee};
   for(let i=0;i<6;i++)tick();
   const behindProp=!!cop.chase;
   sim.world.removeRigidBody(blocker);sim.world.step();
   criminal.duckTimer=1;
   for(let i=0;i<6;i++)tick();
   const chasedDuckingCriminal=!!cop.chase;
   criminal.duckTimer=undefined;
   criminal.order={kind:'standStill',remaining:Infinity,isDefault:true};
   for(let i=0;i<6;i++)tick();
   const chasedIdleCriminal=!!cop.chase;
   const eventsBeforeSight=[cop.highestEvent?.type??null,criminal.highestEvent?.type??null];
   criminal.order=undefined;
   stand(cop,2490,1680,Math.PI);stand(criminal,2490,1674,0);stand(farCriminal,2488,1671,0);
   cop.loiter=criminal.loiter=farCriminal.loiter=false;
   sim.world.step();
   let found=-1;for(let i=0;i<30;i++){tick();if(cop.chase&&found<0)found=i;}
   sim.world.removeCollider(dummy,false);
   const tracked=criminal.fleePlayer?.tracked;
   const chase={target:cop.chase?.target===criminal?'criminal':cop.chase?.target===innocent?'innocent':null,seconds:cop.chase?.seconds,
    events:[cop.highestEvent,criminal.highestEvent,innocent.highestEvent??null],
    indefiniteFlee:criminal.flee===Infinity,fleeFrom:tracked?.position?.().z===cop.actor.player.position.z,safe:criminal.fleePlayer?.safe,innocentFlee:innocent.flee,wait:cop.criminalsAt-crowd.clock};
   const copStart={...cop.actor.player.position},crimStart={...criminal.actor.player.position};
   for(let i=0;i<90;i++)tick();
   const moved={cop:cop.actor.player.position.z-copStart.z,criminal:criminal.actor.player.position.z-crimStart.z,source:tracked?.origin.z-copStart.z};
   crowd.playerVehicle=()=>({position:cop.body.translation(),alarm:true,law:false,wrecked:false});
   for(let i=0;i<6;i++)tick();
   const chasingThroughAlarm=cop.chase?.target===criminal&&law.level===0;
   law.setLevel(1);
   for(let i=0;i<6;i++)tick();
   const chasingThroughWanted=cop.chase?.target===criminal&&!crowd.pursuers.has(cop);
   if(cop.chase)cop.chase.seconds=1/60;
   for(let i=0;i<6;i++)tick();
   const tired={phase:cop.chase?.finish,animation:cop.view.reactionName,inPursuit:crowd.pursuers.has(cop)};
   for(let i=0;i<60;i++)tick();
   const pursuedAfterSeek=cop.chase===undefined&&crowd.pursuers.has(cop);
   crowd.playerVehicle=undefined;law.clear();
   cop.chase=undefined;cop.goTo={x:2490,z:1690};
   crowd.clock=cop.criminalsAt+1;
   for(let i=0;i<6;i++)tick();
   const chasedOnErrand=!!cop.chase;
   cop.goTo=undefined;stand(cop,2490,1680,Math.PI);stand(farCriminal,2490,1674,0);
   cop.loiter=farCriminal.loiter=false;
   for(let i=0;i<45&&!cop.chase;i++)tick();
   const scannedAfterErrand=cop.chase?.target===farCriminal;
   // Stolen cop car: a clean player in a law enforcer earns a star at the next scan; a sounding alarm 15 m away too,
   // but not 30 m away.
   cop.chase=undefined;law.clear();
   crowd.playerVehicle=()=>({position:{x:2490,y:13,z:1700},alarm:false,law:true,wrecked:false});
   for(let i=0;i<6;i++)tick();const stolen=law.level;const cz=cop.actor.player.position.z;
   law.clear();crowd.playerVehicle=()=>({position:{x:2490,y:13,z:cz+30},alarm:true,law:false,wrecked:false});
   for(let i=0;i<6;i++)tick();const farAlarm=law.level;
   crowd.playerVehicle=()=>({position:{x:2490,y:42,z:cz},alarm:true,law:false,wrecked:false});
   for(let i=0;i<6;i++)tick();const overheadAlarm=law.level;
   crowd.playerVehicle=()=>({position:{x:2490,y:13,z:cz+15},alarm:true,law:false,wrecked:false});
   for(let i=0;i<6;i++)tick();const nearAlarm=law.level;
   law.clear();crowd.playerVehicle=()=>({position:{x:2490,y:13,z:cz+15},alarm:true,law:false,wrecked:true});
   for(let i=0;i<6;i++)tick();const wreckAlarm=law.level;
   await crowd.spawnOfficer('lapd1',22,{x:2491,y:12.55,z:1680},0);
   const incumbent=crowd.people.find((p:any)=>p.officer&&p!==cop);
   if(!incumbent)throw new Error('no pursuit incumbent');
   sim.player.position={x:2490,y:12.55,z:1680};
   stand(incumbent,2491,1680,0);stand(cop,2500,1680,0);stand(criminal,2505,1680,0);
   law.setLevel(1);crowd.pursuers.clear();crowd.pursuers.add(incumbent);
   const shot=()=>crowd.gunShot({x:2505,y:13.55,z:1680},false,criminal.id);
   shot();const fullRosterHeard=cop.criminalTarget===criminal&&incumbent.criminalTarget===undefined;
   cop.criminalTarget=undefined;cop.event=undefined;
   stand(incumbent,2510,1680,0);
   shot();const eligibleIgnored=cop.criminalTarget===undefined;
   const keptRoster=crowd.pursuers.size===1&&crowd.pursuers.has(incumbent);
   law.native.policeBackOff=true;
   shot();const backedOffHeard=cop.criminalTarget===criminal;
   incumbent.highestEvent=undefined;
   crowd.gunShot({x:2490,y:13.55,z:1680},false);
   const incumbentHeardCJ=!!incumbent.highestEvent&&incumbent.criminalTarget===undefined;
   law.clear();cop.highestEvent=undefined;cop.criminalTarget=undefined;cop.event=undefined;
   crowd.gunShot({x:2510,y:13.55,z:1680},false,incumbent.id);
   const heardOtherCop=!!cop.highestEvent&&cop.criminalTarget===undefined;
   criminal.scriptPedType=18; // CREATE_CHAR role overrides the model's CRIMINAL type.
   crowd.damageResponse(cop,22,criminal);
   const protectedMedic=cop.criminalTarget===undefined;
   criminal.scriptPedType=undefined;
   const acquaintance=cop.acquaintance;
   cop.acquaintance=new NativeAcquaintance();
   cop.acquaintance.setAs(ACQUAINTANCE_RESPECT,1<<20); // PED_TYPE_CRIMINAL
   crowd.damageResponse(cop,22,criminal);
   const respectedAttackerIgnored=cop.criminalTarget===undefined;
   cop.acquaintance=acquaintance;
   crowd.damageResponse(cop,22,criminal);
   const targetedAttacker=cop.criminalTarget===criminal;
   crowd.giveWeapon(criminal,22,10);
   for(let i=0;i<100&&!crowd.holdsGun(criminal);i++)await new Promise(r=>setTimeout(r,20));
   if(!crowd.holdsGun(criminal))throw new Error('Could not arm the staged shooter');
   cop.criminalTarget=undefined;cop.event=undefined;cop.copWeapon='unarmed';
   shot();
   const fleeStart=cop.actor.player.position.x;
   const armedShooterFlee=cop.fleePlayer?.safe===60&&cop.criminalTarget===undefined;
   for(let i=0;i<60;i++)tick();
   const fledFromShooter=cop.actor.player.position.x<fleeStart-1;
   cop.copWeapon='pistol';
   crowd.damageResponse(cop,22,criminal);
   const armedOfficerFought=cop.criminalTarget===criminal&&cop.flee===0;
   stand(farCriminal,2508,1684,0);
   crowd.damageResponse(cop,22,farCriminal);
   const queuedAnother=cop.criminalTarget===criminal&&cop.criminalsToKill?.[0]===farCriminal&&farCriminal.wantedByPolice===true;
   cop.cullExtraFarAway=true;cop.removalDistanceMultiplier=.3;cop.neededUntil=crowd.clock+300;
   criminal.health=0;
   tick();
   const handedOff=cop.criminalTarget===farCriminal&&cop.cullExtraFarAway;
   farCriminal.health=0;
   tick();
   const finishedPursuit=cop.criminalTarget===undefined&&!cop.cullExtraFarAway&&cop.removalDistanceMultiplier===undefined&&farCriminal.wantedByPolice===true;
   stand(cop,2502,1680,-Math.PI/2);stand(incumbent,2492,1680,0);
   cop.loiter=false;
   const formerCar=sim.world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(2515,12.55,1680));
   cop.lastVehicle={body:formerCar,boundRadius:1,disposed:false};cop.copWeapon='unarmed';
   law.setLevel(1);crowd.pursuers.clear();crowd.pursuers.add(cop);
   cop.pursuitRetry=incumbent.pursuitRetry=undefined;
   for(let i=0;i<30;i++)tick();
   const displacedChase={slot:crowd.pursuers.has(cop),replacement:crowd.pursuers.has(incumbent),
    moved:cop.actor.player.position.x<2501,armed:cop.copWeapon!=='unarmed'};
   const turnAt={...cop.actor.player.position};
   formerCar.setTranslation({...turnAt,z:turnAt.z+4.5},true);
   for(let i=0;i<90;i++)tick();
   const soughtFormerCar={moved:cop.actor.player.position.z>turnAt.z+1.5,finished:cop.pursuitCarSeek===undefined,slot:crowd.pursuers.has(cop)};
   return {before,behindProp,chasedDuckingCriminal,chasedIdleCriminal,eventsBeforeSight,found,chase,moved,chasingThroughAlarm,chasingThroughWanted,tired,pursuedAfterSeek,chasedOnErrand,scannedAfterErrand,stolen,farAlarm,overheadAlarm,nearAlarm,wreckAlarm,
    fullRosterHeard,eligibleIgnored,keptRoster,backedOffHeard,incumbentHeardCJ,heardOtherCop,protectedMedic,respectedAttackerIgnored,targetedAttacker,
    armedShooterFlee,fledFromShooter,armedOfficerFought,queuedAnother,handedOff,finishedPursuit,displacedChase,soughtFormerCar};
  }finally{crowd.dispose();sim.dispose();}
 });
 expect(result.before.chase).toBeNull();expect(result.before.flee).toBe(0);
 expect(result.chasedDuckingCriminal).toBe(false);
 expect(result.chasedIdleCriminal).toBe(false);
 expect(result.behindProp).toBe(false);
 expect(result.eventsBeforeSight).toEqual([null,null]);
 // The first 50 ms scan finds the criminal ahead, not the innocent behind: a 30 s seek, a for-good flee (100 safe).
 expect(result.found).toBeGreaterThanOrEqual(0);expect(result.found).toBeLessThan(6);
 expect(result.chase.target).toBe('criminal');expect(result.chase.seconds).toBeGreaterThan(29);
 expect(result.chase.events).toEqual([{type:25,priority:1},{type:26,priority:2},null]);
 expect(result.chase.indefiniteFlee).toBe(true);expect(result.chase.fleeFrom).toBe(true);expect(result.chase.safe).toBe(100);
 expect(result.chase.innocentFlee).toBe(0);expect(result.chase.wait).toBeGreaterThan(29);
 // The cop runs after him (north, −z) and the criminal runs off the same way.
 expect(result.moved.cop).toBeLessThan(-1);expect(result.moved.criminal).toBeLessThan(-2);expect(result.moved.source).toBeLessThan(-1);
 expect(result.chasingThroughAlarm).toBe(true);
 expect(result.chasingThroughWanted).toBe(true);
 expect(result.tired).toEqual({phase:'tired',animation:'idle_tired',inPursuit:false});
 expect(result.pursuedAfterSeek).toBe(true);
 expect(result.chasedOnErrand).toBe(false);expect(result.scannedAfterErrand).toBe(true);
 expect(result.stolen).toBe(1);expect(result.farAlarm).toBe(0);expect(result.overheadAlarm).toBe(0);expect(result.nearAlarm).toBe(1);expect(result.wreckAlarm).toBe(0);
 expect(result).toMatchObject({fullRosterHeard:true,eligibleIgnored:true,keptRoster:true,backedOffHeard:true,incumbentHeardCJ:true,
  heardOtherCop:true,protectedMedic:true,respectedAttackerIgnored:true,targetedAttacker:true,armedShooterFlee:true,fledFromShooter:true,armedOfficerFought:true,
  queuedAnother:true,handedOff:true,finishedPursuit:true});
 expect(result.displacedChase).toEqual({slot:false,replacement:true,moved:true,armed:true});
 expect(result.soughtFormerCar).toEqual({moved:true,finished:true,slot:false});
});

test('an active patrol car, but not one forced to stop, hears an alarm while CJ rides as a passenger',async({page})=>{
 test.setTimeout(120000);
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await endStoryMission(page);
 const handles=await page.evaluate(()=>{
  const m=(window as any).__game.missionForProfiling(),w=m.runtime.world,p=w.pedPosition(1);
  return {ride:w.createCar(400,p.x+5,p.y,p.z),patrol:w.createCar(596,p.x+12,p.y,p.z)};
 });
 await page.waitForFunction(({ride,patrol})=>{
  const {vehicles}=(window as any).__game.missionForProfiling();
  return !!vehicles.entity(ride)&&!!vehicles.entity(patrol);
 },handles,{timeout:45000});
 await page.evaluate(({ride,patrol})=>{
  const g=(window as any).__game,m=g.missionForProfiling(),w=m.runtime.world,car=m.vehicles.entity(ride),witness=m.vehicles.entity(patrol);
  const crowd=g.pedestrians();
  crowd.lookForCarAlarms=()=>{};
  crowd.law.clear();
  w.freezeVehiclePosition(ride,true);
  w.freezeVehiclePosition(patrol,true);
  w.warpPedIntoCarAsPassenger(1,ride,0);
  car.alarm=10000;
  witness.driverless=false;
  witness.autopilot={throttle:0,brake:1,steering:0,handbrake:true};
 },handles);
 await page.waitForTimeout(250);
 expect(await page.evaluate(()=>(window as any).__game.state().wanted.level)).toBe(0);
 await page.evaluate(handle=>{
  const car=(window as any).__game.missionForProfiling().vehicles.entity(handle);
  car.lawEnforcer=true;
  car.scriptArrestedDriver={arrested:true,health:100,gone:false};
 },handles.patrol);
 await page.waitForFunction(handle=>{
  const g=(window as any).__game;
  return g.missionForProfiling().vehicles.entity(handle).arrestedDriver;
 },handles.patrol);
 expect(await page.evaluate(()=>(window as any).__game.state().wanted.level)).toBe(0);
 await page.evaluate(handle=>{
  (window as any).__game.missionForProfiling().vehicles.entity(handle).scriptArrestedDriver=undefined;
 },handles.patrol);
 await expect.poll(()=>page.evaluate(()=>(window as any).__game.state().wanted.level)).toBe(1);
});
 test('a patrol detects a passenger in a sounding car but does not join foot pursuit while it speeds past',async({page})=>{
  test.setTimeout(150000);
  await page.goto('/');
  await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:90000});
  await endStoryMission(page);
  const handle=await page.evaluate(()=>{
   const m=(window as any).__game.missionForProfiling(),w=m.runtime.world,p=w.pedPosition(1);
   return w.createCar(400,p.x+5,p.y,p.z);
  });
  await page.waitForFunction(handle=>!!(window as any).__game.missionForProfiling().vehicles.entity(handle),handle);
  const result=await page.evaluate(async handle=>{
   const g=(window as any).__game,m=g.missionForProfiling(),w=m.runtime.world,crowd=g.pedestrians(),car=m.vehicles.entity(handle);
   crowd.removeAllRandomPeds();
   const at=g.sim.player.position;
   const copId=await crowd.spawnOfficer('lapd1',22,{x:at.x,y:at.y,z:at.z+20},0);
   const cop=crowd.people.find((p:any)=>p.id===copId);
   if(!cop)throw new Error('Could not spawn the pursuit officer');
   car.alarm=10000;
   const officer={body:car.body},law=crowd.law;
   law.clear();
   crowd.lookForCarAlarms(officer);
   const onFoot=law.level;
   w.warpPedIntoCarAsPassenger(1,handle,0);
   const passenger=w.pedInPassengerSeat(handle,0);
   crowd.lookForCarAlarms(officer);
   car.body.setLinvel({x:16,y:0,z:0},true);
   crowd.pursuers.clear();
   const start=crowd.clock;
   crowd.beforeStep(1/60,[]);
   const fastPass={joined:crowd.pursuers.has(cop),wait:cop.pursuitRetry-start};
   car.body.setLinvel({x:0,y:0,z:0},true);
   crowd.beforeStep(1/60,[]);
   const immediatelyAfterStop=crowd.pursuers.has(cop);
   crowd.clock+=3;
   crowd.beforeStep(1/60,[]);
   const joinedAfterWait=crowd.pursuers.has(cop);
   car.body.setLinvel({x:16,y:0,z:0},true);
   crowd.beforeStep(1/60,[]);
   const wanted=law.level,keptPursuit=crowd.pursuers.has(cop);
   car.alarm=0;
   car.body.setLinvel({x:0,y:0,z:0},true);
   law.clear();
   const clearedAt=crowd.clock;
   crowd.beforeStep(1/60,[]);
   law.setLevel(1);
   crowd.beforeStep(1/60,[]);
   const immediatelyAfterClear=crowd.pursuers.has(cop);
   const restartDelay=cop.pursuitRetry-clearedAt;
   crowd.clock+=3;
   crowd.beforeStep(1/60,[]);
   return {onFoot,passenger,wanted,fastPass,immediatelyAfterStop,joinedAfterWait,keptPursuit,immediatelyAfterClear,restartDelay,
    joinedAfterClear:crowd.pursuers.has(cop)};
  },handle);
  expect(result).toMatchObject({onFoot:0,passenger:1,wanted:1,fastPass:{joined:false},immediatelyAfterStop:false,joinedAfterWait:true,keptPursuit:true,
   immediatelyAfterClear:false,joinedAfterClear:true});
  expect(result.fastPass.wait).toBeCloseTo(3);
  expect(result.restartDelay).toBeCloseTo(3);
 });

test('INTRO1 can suspend ambient NPC pursuits and allow them again at cleanup',async({page})=>{
 test.setTimeout(90000);
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await endStoryMission(page);
 const result=await page.evaluate(async()=>{
  const path='/src/engine/scmOpcodes.ts',{scmOpcode}=await import(/* @vite-ignore */ path);
  const g=(window as any).__game,r=g.missionForProfiling().runtime,crowd=g.pedestrians();
  const toggle=(enabled:boolean)=>{
   const code=new Uint8Array(6),view=new DataView(code.buffer);
   view.setUint16(0,scmOpcode('ENABLE_AMBIENT_CRIME'),true);
   code[2]=4;code[3]=Number(enabled);
   view.setUint16(4,scmOpcode('TERMINATE_THIS_SCRIPT'),true);
   r.start(0,[],{space:code}).thread.run(g.gameTimeMs(),100,1);
  };
  // Exercise the actual crowd task with a temporary target, without waiting
  // for random traffic or changing the player's wanted level.
  const target={health:100};
  const cop={criminalTarget:target,cullExtraFarAway:true,removalDistanceMultiplier:.3};
  const before=g.police().law.level;
  crowd.people.push(target);
  try{
   crowd.stepCopCriminalTask(cop);
   const active=cop.criminalTarget===target;
   toggle(false);
   crowd.stepCopCriminalTask(cop);
   const stopped=!cop.criminalTarget&&!cop.cullExtraFarAway&&cop.removalDistanceMultiplier===undefined;
   toggle(true);
   cop.criminalTarget=target;
   crowd.stepCopCriminalTask(cop);
   return {active,stopped,resumed:cop.criminalTarget===target,sameLevel:before===g.police().law.level};
  }finally{
   crowd.people.pop();
   if(!r.game.enableAmbientCrime)toggle(true);
  }
 });
 expect(result).toEqual({active:true,stopped:true,resumed:true,sameLevel:true});
});

test('idle police skip combat rays, a clear firing position holds and a wall forces a seek',async({page})=>{
 await page.goto('/models.html');
 const result=await page.evaluate(async()=>{
  const [{WorldPedestrians},{WantedSystem},{Simulation},{THREE,RAPIER}]=await Promise.all([
   '/src/simulation/WorldPedestrians.ts','/src/simulation/WantedSystem.ts','/src/simulation/Simulation.ts','/tests/fixtures/native-render-dependencies.ts',
  ].map(path=>import(/* @vite-ignore */ path)));
  await RAPIER.init();
  const sim=new Simulation(),law=new WantedSystem();
  sim.world.createCollider(RAPIER.ColliderDesc.cuboid(200,.5,200).setTranslation(2490,12,1680));
  sim.respawn={x:2490,y:12.55,z:1670};sim.resetPlayer();sim.world.step();sim.player.grounded=true;
  const crowd=new WorldPedestrians(sim,new THREE.Scene(),new URL('/play/world/',location.href).href,()=>undefined,law);
  try{
   for(let i=0;i<300&&!crowd.catalog;i++)await new Promise(resolve=>setTimeout(resolve,20));
   await crowd.catalog.loadAround(2490,1680);
   const id=await crowd.spawnOfficer('lapd1',22,{x:2490,y:12.55,z:1680},Math.PI,undefined,84);
   const cop=crowd.people.find((p:any)=>p.id===id);
   if(!cop)throw Error('Missing test officer');
   const tick=()=>{crowd.beforeStep(1/60,[]);sim.world.step();crowd.afterStep();};
   const spot=crowd.spotTarget.bind(crowd),seek=crowd.seekStep.bind(crowd);
   let rays=0,seeks=0;
   crowd.spotTarget=(...args:unknown[])=>{rays++;return spot(...args);};
   crowd.seekStep=(...args:unknown[])=>{seeks++;return seek(...args);};
   for(let i=0;i<6;i++)tick();
   const idle=rays;
   law.setLevel(2);
   for(let i=0;i<6;i++)tick();
   const clear={engaged:cop.gunFight?.shooting,seeks,rays};
   sim.world.createCollider(RAPIER.ColliderDesc.cuboid(3,3,.2).setTranslation(2490,14,1675));
   sim.world.step();
   for(let i=0;i<6;i++)tick();
   return {idle,clear,blocked:cop.gunFight?.shooting,seeks,accuracy:cop.gunAccuracy,rate:cop.shootingRate};
  }finally{crowd.dispose();sim.dispose();}
 });
 expect(result).toMatchObject({idle:0,clear:{engaged:true,seeks:0},blocked:false,accuracy:84,rate:30});
 expect(result.clear.rays).toBeGreaterThan(0);
 expect(result.seeks).toBeGreaterThan(0);
});
