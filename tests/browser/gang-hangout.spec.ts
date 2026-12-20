import {test,expect} from '@playwright/test';
import {endStoryMission} from './freeRoam';

test('a gang uses clear spawn positions beside the storm drain building',async({page},testInfo)=>{
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await endStoryMission(page);
 await page.evaluate(()=>{
  const g=(window as any).__game;
  g.missionForProfiling().runtime.world.setPedCoordinates(1,2600,-1400,-100);
 });
 await page.waitForFunction(()=>{
  const g=(window as any).__game,crowd=g.pedestrians();
  return g.sim.player.grounded&&!g.state().terrainHold&&Math.abs(g.sim.player.position.x-2600)<1&&
   [...crowd.catalog.areas.values()].some((a:any)=>a.nodes.some((n:any)=>n.position[0]===2590.625&&n.position[1]===-1412.375));
 });
 await page.evaluate(()=>{(window as any).__game.pedestrians().nextCheck=Infinity;});
 await page.waitForFunction(()=>!(window as any).__game.pedestrians().busy);
 const spawns=await page.evaluate(async()=>{
  const g=(window as any).__game,crowd=g.pedestrians(),catalog=crowd.catalog;
  const node=[...catalog.areas.values()].flatMap((a:any)=>a.nodes).find((n:any)=>n.position[0]===2590.625&&n.position[1]===-1412.375);
  const gang=catalog.gangs.findIndex((list:string[])=>list.includes('lsv3'));
  const originalRandom=Math.random,oldRoster=crowd.gangRoster,oldCanSpawn=crowd.canSpawn,oldCreate=crowd.createPed;
  // Match the forced roster when the pedestrian model finishes streaming.
  const oldNeeded=crowd.gangsNeeded;
  crowd.gangsNeeded=()=>1<<gang;
  const spawned:{id:number;x:number;y:number;z:number}[]=[];
  // The leader and first follower are on the sidewalk. The second offset puts the ray origin inside hydro3_lae.
  const offsets=[[.64,.72,.2,.8],[.28,.92,.2,.8]];
  let member=0;
  crowd.gangRoster={resident:()=>['lsv3'],choose(){
   const values=offsets[member++-1]?.slice();
   if(values)Math.random=()=>{const value=values.shift()!;if(!values.length)Math.random=originalRandom;return value;};
   return 'lsv3';
  }};
  crowd.canSpawn=()=>true;
  crowd.createPed=function(options:any){
   const p=oldCreate.call(this,options);
   if(options.node===node&&options.gang===gang)spawned.push({id:p.id,...options.position});
   return p;
  };
  try{await crowd.spawnGangParty(gang,3,node,g.sim.player.position);}
  finally{Math.random=originalRandom;crowd.gangRoster=oldRoster;crowd.canSpawn=oldCanSpawn;crowd.createPed=oldCreate;crowd.gangsNeeded=oldNeeded;}
  return spawned;
 });
 expect(spawns.map(p=>p.x)).toEqual([2590.625,2589.395]);
 await page.evaluate(()=>{
  const render=(window as any).__game.render(),camera=render.camera.position;
  render.fixedCamera={position:camera.clone().set(2595,28.8,1410),target:()=>camera.clone().set(2589.8,26.3,1412.9)};
 });
 await page.waitForFunction(spawns=>{
  const crowd=(window as any).__game.pedestrians();
  return spawns.every(({id,y})=>crowd.people.some((p:any)=>p.id===id&&p.alpha>200&&p.actor.player.position.y>y-.75));
 },spawns);
 await page.screenshot({path:testInfo.outputPath('storm-drain-spawn.png')});
});

test('a gang party stands, faces members, gestures, then walks before regrouping at a path node',async({page})=>{
 test.setTimeout(180000);await page.goto('/models.html');const result=await page.evaluate(async()=>{
  const [{WorldPedestrians},{WantedSystem},{Simulation},{THREE,RAPIER}]=await Promise.all(['/src/simulation/WorldPedestrians.ts','/src/simulation/WantedSystem.ts','/src/simulation/Simulation.ts','/tests/fixtures/native-render-dependencies.ts'].map(p=>import(/* @vite-ignore */ p)));
  await RAPIER.init();const sim=new Simulation(),scene=new THREE.Scene(),base=new URL('/play/world/',location.href).href;
  sim.world.createCollider(RAPIER.ColliderDesc.cuboid(300,.5,300).setTranslation(2490,12,1680));
  sim.respawn={x:2450,y:12.55,z:1720};sim.resetPlayer();sim.world.step();sim.player.grounded=true;
  const crowd=new WorldPedestrians(sim,scene,base,()=>undefined,new WantedSystem()) as any;
  const strengths=Array(10).fill(0);strengths[1]=255;
  crowd.canSpawn=()=>true;crowd.gangTurf=()=>({gang:1,strength:255});crowd.gangsNeeded=()=>2;crowd.pedTargets=()=>({dealers:0,gangs:6,cops:0,other:0,gangStrengths:strengths});
  crowd.gangWeaponRandom=()=>.9;
  crowd.gangScanRandom=()=>.9;
  // No walk at the start (.5), then no ambient draws (.9) until the probe asks for them.
  let ambient=.9;crowd.hangoutRandom=()=>ambient;
  try{
   const fixture='/tests/fixtures/gang-party.ts';
   const {spawnStandingParty}=await import(/* @vite-ignore */ fixture);
   const {leader,model,catalog}=await spawnStandingParty(crowd,sim);
   const members=leader.party.members as any[];
   const tick=()=>{crowd.beforeStep(1/60,[]);sim.world.step();crowd.afterStep();for(const p of members)p.view.update(p.actor,1);};
   for(let i=0;i<5;i++)tick();
   const phase=()=>leader.hangout?.phase??null;
   const until=(want:(ph:string|null)=>boolean,cap:number)=>{let i=0;for(;i<cap&&!want(phase());i++)tick();return i;};
   const start={phase:phase(),size:members.length,positions:members.map((m:any)=>({...m.actor.player.position}))};
   // The stand: nobody moves until the leader turns to face a member (the draw of .9 picks the last other member).
   until(ph=>ph!=='stand',1200);
   const drift=Math.max(...members.map((m:any,i:number)=>Math.hypot(m.actor.player.position.x-start.positions[i].x,m.actor.player.position.z-start.positions[i].z)));
   const facePhase=phase(),facing=leader.hangout?.facing;
   let faced=false;for(let i=0;i<300&&!faced&&facing;i++){tick();const d=Math.atan2(facing.actor.player.position.x-leader.actor.player.position.x,facing.actor.player.position.z-leader.actor.player.position.z)-leader.actor.player.heading;faced=Math.abs(Math.atan2(Math.sin(d),Math.cos(d)))<=.25;}
   until(ph=>ph!=='face',300);
   const afterFace=phase();
   // The talk roll is blocked off screen, and above the native full vehicle speed limit.
   const hasTalk=()=>members.some(m=>/^prtial_gngtlk[a-h]$/.test(m.view.reactionName??''));
   let speed=.2,fullSpeedRequested=false;
   crowd.playerVehicleSpeed=(full:boolean)=>{if(full)fullSpeedRequested=true;return speed;};
   ambient=.104;tick();tick();
   const offScreenTalk=hasTalk();
   crowd.canSpawn=()=>false;
   speed=.201;
   tick();tick();
   const fastTalk=hasTalk();
   const pending=crowd.catalog.pendingCharacterModels;
   speed=.2;crowd.catalog.pendingCharacterModels=()=>6;
   tick();tick();
   const busyTalk=hasTalk();
   ambient=.2;tick();tick();
   const busySignal=leader.hangout?.signalDelay!==undefined;
   crowd.catalog.pendingCharacterModels=pending;
   ambient=.104;
   speed=.2;tick();tick();
   // A separate low roll drives the look-at, independent of the talk roll.
   ambient=.005;tick();tick();ambient=.9;
   const talk=members.map((m:any)=>m.view.reactionName??null),looks=members.map((m:any)=>!!m.look&&!!m.lookTarget);
   for(const m of members)m.view.clearReaction();
   ambient=.2;tick();tick();
   const signalDelay=leader.hangout?.signalDelay,signBeforePause=leader.view.reactionName??null;
   ambient=.4;
   for(let i=0;i<30;i++)tick();
   const sign=leader.view.reactionName??null;
   leader.view.clearReaction();
   crowd.giveWeapon(leader,22,20);
   for(let i=0;i<100&&!leader.weapon;i++)await new Promise(resolve=>setTimeout(resolve,10));
   if(!leader.weapon)throw new Error('Gang leader pistol did not load');
   ambient=.2;tick();tick();
   ambient=.4;
   for(let i=0;i<30;i++)tick();
   const armedSign=leader.view.reactionName??null;
   ambient=.9;
   // The next face ends on a low draw: a 15.15 s walk before gang tasks can restart.
   until(ph=>ph==='face',1200);ambient=.01;until(ph=>ph!=='face',300);
   const wander=phase(),wanderTime=leader.hangout?.time;
   for(let i=0;i<14*60;i++)tick();
   const earlyPhase=phase();
   ambient=.9;
   until(ph=>ph!=='wander',1800);
   const regrouped=phase()==='stand'&&members.every(m=>m.party===leader.party&&m.decisionMaker===0);
   const at=leader.actor.player.position;
   // Back out of the group's stare response before exercising its default leader scan.
   sim.player.position={...at,x:at.x-24};
   const candidate=crowd.createPed({position:{...at,x:at.x+4},heading:0,officer:false,gang:1,modelRef:model,
    source:await catalog.character(model),speeds:await catalog.characterSpeeds(model),stats:await catalog.characterStats(model)});
   crowd.gangScanRandom=()=>.20;
   for(let i=0;i<90&&candidate.party!==leader.party;i++)tick();
   const joined=candidate.party===leader.party&&candidate.decisionMaker===0;
   if(!joined)throw new Error(`Gang join did not run: ${JSON.stringify({leader:leader.id,phase:phase(),scanAt:leader.hangout?.scanAt,stare:!!leader.stare,
    members:members.map(m=>m.id),scan:leader.pedScanner?.entities.map((p:any)=>p?.id??p),
    candidate:candidate.id,candidateGroup:candidate.party?.leader.id,decisionMaker:candidate.decisionMaker})}`);
   crowd.gangScanRandom=()=>.9;
   crowd.leaveParty(candidate);
   const followers=members.filter(m=>m!==leader);
   followers[0].down=1;
   tick();
   const downedStillInParty=followers[0].party?.leader===leader;
   leader.health=0;
   crowd.nextCheck=Infinity;
   crowd.update(crowd.clock*1000);
   const promoted=followers[0].party?.leader===followers[0]&&!!followers[0].hangout;
   const keptFollowers=followers.every(m=>m.party?.leader===followers[0]&&m.decisionMaker===0);
   const formerLeaderReleased=!leader.party&&!leader.hangout&&leader.decisionMaker!==0;
   const [newLeader,follower]=followers;
   const anchor=newLeader.actor.player.position;
   follower.actor.player.position={...anchor,y:anchor.y+60};
   crowd.update(crowd.clock*1000);
   const stayedAtBoundary=follower.party===newLeader.party;
   follower.actor.player.position.y+=.125;
   crowd.update(crowd.clock*1000);
   const leftPastBoundary=!follower.party&&follower.decisionMaker!==0;
   return {start:{phase:start.phase,size:start.size},drift,facePhase,facingIsMember:followers.includes(facing),faced,afterFace,offScreenTalk,fastTalk,busyTalk,busySignal,fullSpeedRequested,talk,looks,signalDelay,signBeforePause,sign,armedSign,wander,wanderTime,earlyPhase,regrouped,joined,downedStillInParty,promoted,keptFollowers,formerLeaderReleased,stayedAtBoundary,leftPastBoundary};
  }finally{crowd.dispose();sim.dispose();}
 });
 expect(result.start.size).toBeGreaterThanOrEqual(3);expect(result.start.phase).toBe('stand');
 expect(result.drift).toBeLessThan(0.5);
 expect(result.facePhase).toBe('face');expect(result.facingIsMember).toBe(true);expect(result.faced).toBe(true);
 expect(result.afterFace).toBe('stand');
 expect(result.offScreenTalk).toBe(false);expect(result.fastTalk).toBe(false);expect(result.fullSpeedRequested).toBe(true);
 expect(result.talk.some(t=>t&&/^prtial_gngtlk[a-h]$/.test(t))).toBe(true);
 expect(result.busyTalk).toBe(false);expect(result.busySignal).toBe(false);
 expect(result.looks.some(Boolean)).toBe(true);
 expect(result.signalDelay).toBeGreaterThan(.25);expect(result.signBeforePause).toBeNull();expect(result.sign).toBe('gsign3');expect(result.armedSign).toBe('gsign3lh');
 expect(result.wander).toBe('wander');expect(result.wanderTime).toBeCloseTo(15.15);
 expect(result.earlyPhase).toBe('wander');expect(result.regrouped).toBe(true);
 expect(result).toMatchObject({joined:true,downedStillInParty:true,promoted:true,keptFollowers:true,formerLeaderReleased:true,stayedAtBoundary:true,leftPastBoundary:true});
});

test('only the gang leader approaches an abandoned car, loops the lean, and releases it when it moves',async({page})=>{
 test.setTimeout(180000);await page.goto('/models.html');
 const result=await page.evaluate(async()=>{
  const [{WorldPedestrians},{WorldFleet},{WantedSystem},{Simulation},{loadWorldRoadMaterials},{THREE,RAPIER}]=await Promise.all(['/src/simulation/WorldPedestrians.ts','/src/simulation/WorldFleet.ts','/src/simulation/WantedSystem.ts','/src/simulation/Simulation.ts','/src/assets/worldRoadMaterials.ts','/tests/fixtures/native-render-dependencies.ts'].map(p=>import(/* @vite-ignore */ p)));
  await RAPIER.init();const sim=new Simulation(),scene=new THREE.Scene(),base=new URL('/play/world/',location.href).href;
  sim.world.createCollider(RAPIER.ColliderDesc.cuboid(100,.5,100).setTranslation(2490,12,1680));
  sim.respawn={x:2460,y:12.55,z:1680};sim.resetPlayer();sim.world.step();
  const crowd=new WorldPedestrians(sim,scene,base,()=>undefined,new WantedSystem()) as any;
  const fleet=new WorldFleet(sim,scene,await loadWorldRoadMaterials(base),undefined,base);
  try{
   const car=await fleet.spawnScriptCar(400,{x:2490,y:14,z:1680},0);
   const nearer=await fleet.spawnScriptCar(400,{x:2500,y:14,z:1684},0);
   if(!car||!nearer)throw new Error('Missing Landstalker for the gang lean fixture');
   const body=car.car.body;
   body.setBodyType(RAPIER.RigidBodyType.Fixed,true);
   nearer.car.body.setBodyType(RAPIER.RigidBodyType.Fixed,true);
   nearer.driverless=car.driverless=true;
   const catalog=await crowd.catalogLoad,model=catalog.gangs[1][0],source=await catalog.character(model),speeds=await catalog.characterSpeeds(model),stats=await catalog.characterStats(model);
   const create=(x:number,z:number)=>crowd.createPed({position:{x,y:12.55,z},heading:0,officer:false,gang:1,modelRef:model,source,speeds,stats});
   const leader=create(2496,1681),follower=create(2497,1684),other=create(2496,1677);
   for(const p of [leader,follower,other])p.view.installReactions(catalog.gangClips,true);
   leader.party=follower.party={leader,members:[leader,follower]};other.party={leader:other,members:[other]};
   leader.hangout={phase:'stand',time:5};other.hangout={phase:'stand',time:5,scanAt:Infinity};
   crowd.hangoutRandom=()=>.9;
   let pending=0;catalog.pendingCharacterModels=()=>pending;
   crowd.gangScanRandom=()=>0;
   const tick=()=>{crowd.beforeStep(1/60,fleet.cars);sim.world.step();crowd.afterStep();for(const p of [leader,follower,other])p.view.update(p.actor,1);};
   const until=(done:()=>boolean,max:number)=>{for(let i=0;i<max&&!done();i++)tick();return done();};
   for(let i=0;i<36;i++)tick();
   const ignoredMission=!leader.gangLean&&leader.hangout.scanAt===undefined;
   nearer.missionCar=car.missionCar=false;
   const approached=until(()=>leader.gangLean?.phase==='approach',10);
   const cooldown=leader.hangout.scanAt-crowd.clock;
   const lastCarWon=crowd.gangLeaningCars.get(car)===leader&&!crowd.gangLeaningCars.has(nearer);
   fleet.removeVehicle(nearer);other.hangout.scanAt=0;
   for(let i=0;i<36;i++)tick();
   const reserved=crowd.gangLeaningCars.get(car)===leader&&!follower.gangLean&&!other.gangLean;
   pending=6;
   const waiting=until(()=>leader.gangLean?.phase==='face',420);
   for(let i=0;i<60;i++)tick();
   const heldForAnims=leader.gangLean?.phase==='face'&&!leader.view.reactionName;
   pending=0;
   const leanedIn=until(()=>leader.view.reactionName==='leanin',60);
   const foot=leader.actor.player.position,edge=car.worldPoint({x:car.assets.collision.bounds.max[0]+.5,y:0,z:0});
   const atSide=Math.hypot(foot.x-edge.x,foot.z-edge.z)<=.06&&Math.sin(leader.actor.player.heading)>.99;
   const idled=until(()=>leader.view.reactionName==='leanidle',180);
   const duration=leader.gangLean?.until-crowd.clock;
   const clips=leader.view.reactionDuration('leanidle')??1;
   for(let i=0;i<Math.ceil(clips*60)+2;i++)tick();
   const looped=leader.view.reactionName==='leanidle'&&leader.view.reactionProgress<1;
   const at=body.translation();
   body.setTranslation({...at,z:at.z+.25},true);
   const leanedOut=until(()=>leader.view.reactionName==='leanout',10);
   // Stop the other leader from claiming the car in the first frame after release.
   other.hangout.scanAt=Infinity;
   const released=until(()=>!leader.gangLean,180)&&!crowd.gangLeaningCars.has(car);
   other.hangout.scanAt=0;
   const reacquired=until(()=>crowd.gangLeaningCars.get(car)===other,36);
   fleet.removeVehicle(car);
   const clearedOnRemoval=until(()=>!other.gangLean,10)&&!crowd.gangLeaningCars.has(car);
   return {ignoredMission,approached,cooldown,lastCarWon,reserved,waiting,heldForAnims,leanedIn,atSide,idled,duration,looped,leanedOut,released,reacquired,clearedOnRemoval};
  }finally{crowd.dispose();fleet.dispose();sim.dispose();}
 });
 expect(result).toMatchObject({ignoredMission:true,approached:true,lastCarWon:true,reserved:true,waiting:true,heldForAnims:true,leanedIn:true,atSide:true,idled:true,looped:true,leanedOut:true,released:true,reacquired:true,clearedOnRemoval:true});
 expect(result.cooldown).toBeCloseTo(60);
 expect(result.duration).toBeCloseTo(10);
});
