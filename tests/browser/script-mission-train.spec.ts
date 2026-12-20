import {test,expect} from '@playwright/test';
import {endStoryMission} from './freeRoam';

test('mission train creation recovers after a track download outage', async ({page, context}) => {
 test.setTimeout(180000);
 let requests=0;
 let available=false;
 await context.route('**/play/world/files/data/paths/tracks3.dat',route=>{
  requests++;
  return available?route.continue():route.fulfill({status:503});
 });
 const errors:string[]=[];
 page.on('pageerror',error=>errors.push(error.message));
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:90000});
 await endStoryMission(page);
 const spawnTrain=()=>page.evaluate(async()=>{
  const mission=(window as any).__game.missionForProfiling(),world=mission.runtime.world;
  const engine=world.createMissionTrain(10,2278.18,-1144.88,27.51,true);
  await mission.vehicles.whenSettled(engine);
  const exists=mission.vehicles.exists(engine);
  return {engine:exists,carriage:exists?world.trainCarriage(engine,1):-1};
 });
 expect(await spawnTrain()).toEqual({engine:false,carriage:-1});
 const failedRequests=requests;
 expect(failedRequests).toBeGreaterThan(0);
 available=true;
 const result=await spawnTrain();
 expect(requests).toBeGreaterThan(failedRequests);
 expect(result.engine).toBe(true);
 expect(result.carriage).toBeGreaterThan(0);
 expect(errors).toEqual([]);
});

/** CTrain for CREATE_MISSION_TRAIN: the type's carriages on the nearest track (type 10: a freight engine and one flat
 * car, as RYDER3 makes it), drawn up to the cruise speed along the rails, the carriage a car's length behind. */
test('a mission train runs along its track at its cruise speed',async({page})=>{
 test.setTimeout(240000);const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:120000});
 await page.waitForFunction(()=>(window as any).__game?.state()?.player?.grounded===true,undefined,{timeout:90000});
 await expect.poll(()=>page.evaluate(()=>(window as any).__game.missionForProfiling()?.snapshot()?.started??false),{timeout:60000}).toBe(true);
 await endStoryMission(page);
 const train=await page.evaluate(()=>(window as any).__game.missionForProfiling().runtime.world.createMissionTrain(10,2278.18,-1144.88,27.51,true));
 await page.waitForFunction(h=>!!(window as any).__game.missionForProfiling().vehicles.entity(h),train,{timeout:60000});
 const carriage=await page.evaluate(h=>{const w=(window as any).__game.missionForProfiling().runtime.world;w.setTrainSpeed(h,10);w.setTrainCruiseSpeed(h,20);return w.trainCarriage(h,1);},train);
 expect(carriage).toBeGreaterThan(0);
 const read=()=>page.evaluate(({h,c})=>{const m=(window as any).__game.missionForProfiling(),w=m.runtime.world;
  return {engine:m.vehicles.positionOf(h),carriage:m.vehicles.positionOf(c),isTrain:w.vehicleIsTrain(h),none:w.trainCarriage(h,5),clockwise:w.findTrainDirection(h)};},{h:train,c:carriage});
 const first=await read();
 expect(first.isTrain).toBe(true);expect(first.none).toBe(-1);expect(first.clockwise).toBe(true);
 // On the rails near where it was asked for, and a flat car's length behind the engine.
 expect(Math.hypot(first.engine.x-2278.18,first.engine.y+1144.88)).toBeLessThan(40);
 const gap=Math.hypot(first.engine.x-first.carriage.x,first.engine.y-first.carriage.y);
 expect(gap).toBeGreaterThan(10);expect(gap).toBeLessThan(25);
 // ADD_BLIP_FOR_CAR on the engine (SCRASH2 follows its train so): its cone stands over the carriage's box, which the
 // marker read from a car's assets and threw on every frame.
 await page.evaluate(h=>{const r=(window as any).__game.missionForProfiling().runtime;r.game.radar.setEntityBlip(1,h,3);},train);
 await page.waitForTimeout(6000);
 const markers=await page.evaluate(()=>(window as any).__game.missionForProfiling().radarMarkers(false));
 expect(markers.some((m:any)=>m.kind==='cone')).toBe(true);
 const later=await read();
 expect(Math.hypot(later.engine.x-first.engine.x,later.engine.y-first.engine.y)).toBeGreaterThan(5);
 const gapLater=Math.hypot(later.engine.x-later.carriage.x,later.engine.y-later.carriage.y);
 expect(Math.abs(gapLater-gap)).toBeLessThan(3);
 await page.evaluate(h=>(window as any).__game.missionForProfiling().runtime.world.deleteMissionTrain(h),train);
 expect(await page.evaluate(h=>(window as any).__game.missionForProfiling().vehicles.exists(h),train)).toBe(false);
 expect(errors).toEqual([]);
});

test('the original SMOKE3 reposition opcode places the engine between rail nodes',async({page})=>{
 test.setTimeout(180000);const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:90000});await endStoryMission(page);
 const engine=await page.evaluate(()=>(window as any).__game.missionForProfiling().runtime.world.createMissionTrain(11,1725.55,-1953.278,12.5,false));
 await page.waitForFunction(h=>(window as any).__game.missionForProfiling().vehicles.entity(h)?.carriage.moveSpeed.every((v:number)=>v===0),engine,{timeout:60000});
 const moved=await page.evaluate(async h=>{
  const g=(window as any).__game,m=g.missionForProfiling(),r=m.runtime,path='/src/assets/scm.ts';
  const {readScmHeader,decodeScmInstructions}=await import(/* @vite-ignore */ path);
  const bytes=new Uint8Array(await(await fetch('/play/world/files/scripts/main.scm')).arrayBuffer());
  const block=readScmHeader(bytes).missions[29];
  const site=decodeScmInstructions(bytes,block.start,block.end).find((i:{offset:number;opcode:number})=>i.offset===903016&&i.opcode===0x07c7);
  if(!site)throw new Error('Missing SMOKE3 SET_MISSION_TRAIN_COORDINATES');
  const code=new Uint8Array(site.end-site.offset+2);
  code.set(bytes.subarray(site.offset,site.end));code.set([0x4e,0],site.end-site.offset);
  const t=r.start(0,[],{space:code,mission:true}).thread;
  t.usesMissionCleanup=false;t.locals.setInt32(40*4,h,true);
  t.run(g.gameTimeMs(),100,1);
  const c=m.vehicles.entity(h).carriage;
  return {position:m.vehicles.positionOf(h),centre:c.railDistance+c.model.boxLength/2,carriage:r.world.trainCarriage(h,1)};
 },engine);
 expect(moved.position).toEqual({x:Math.fround(1880.06),y:Math.fround(-1953.67),z:Math.fround(12.44)});
 expect(moved.centre).toBeCloseTo(5491.27,1);
 await expect.poll(async()=>{
  const {front,spacing}=await page.evaluate(({engine,carriage})=>{
   const m=(window as any).__game.missionForProfiling(),front=m.vehicles.positionOf(engine),back=m.vehicles.positionOf(carriage);
   return {front,spacing:Math.hypot(back.x-front.x,back.y-front.y)};
  },{engine,carriage:moved.carriage});
  return Math.abs(front.x-1880.06)<.1&&Math.abs(front.y+1953.75)<.02&&spacing>10&&spacing<25?true:{front,spacing};
 },{timeout:15000}).toBe(true);
 expect(errors).toEqual([]);
});

test('station skip follows a caboose to its engine, bypasses locked cities and advances the clock',async({page})=>{
 test.setTimeout(240000);const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:120000});
 await page.waitForFunction(()=>(window as any).__game?.state()?.player?.grounded===true,undefined,{timeout:90000});await endStoryMission(page);
 const train=await page.evaluate(()=>{const m=(window as any).__game.missionForProfiling();m.runtime.game.stats.set(181,0);return m.runtime.world.createMissionTrain(10,-1944.1,139.877,24.7148,true);});
 await page.waitForFunction(h=>!!(window as any).__game.missionForProfiling().vehicles.entity(h),train,{timeout:60000});
 const result=await page.evaluate(h=>{
  const g=(window as any).__game,m=g.missionForProfiling(),w=m.runtime.world,v=m.vehicles.entity(h),fleet=g.fleet(),caboose=w.getTrainCaboose(h);
  const locked=!w.isNextStationAllowed(h),distance=fleet.stationDist[2],old=v.carriage.position.slice(),before=g.sim.timeMinutes;
  const expectedMinutes=Math.trunc(23+Math.hypot(Math.fround(1725.12)-old[0],Math.fround(-1953.81)-old[1])/20),cj={...g.sim.player.position};
  w.skipTrainToNextStation(caboose);
  return {locked,caboose,railDistance:v.carriage.railDistance,speed:v.carriage.speed,expectedDistance:Math.fround(distance-20),minutes:(g.sim.timeMinutes-before+1440)%1440,expectedMinutes,cj};
 },train);
 expect(result.locked).toBe(true);expect(result.caboose).toBeGreaterThan(0);
 expect(result.railDistance).toBe(result.expectedDistance);expect(result.speed).toBe(Math.fround(.1));expect(result.minutes).toBeCloseTo(result.expectedMinutes,6);
 await expect.poll(()=>page.evaluate(h=>{const p=(window as any).__game.missionForProfiling().vehicles.positionOf(h);return Math.hypot(p.x-1725.12,p.y+1953.81);},train),{timeout:15000}).toBeLessThan(50);
 const end=await page.evaluate(({h,caboose})=>{const g=(window as any).__game,m=g.missionForProfiling(),a=m.vehicles.positionOf(h),b=m.vehicles.positionOf(caboose);return {gap:Math.hypot(a.x-b.x,a.y-b.y),cj:g.sim.player.position};},{h:train,caboose:result.caboose});
 expect(end.gap).toBeGreaterThan(10);expect(end.gap).toBeLessThan(25);
 expect(Math.hypot(end.cj.x-result.cj.x,end.cj.y-result.cj.y,end.cj.z-result.cj.z)).toBeLessThan(.1);expect(errors).toEqual([]);
});

test('a scripted slowdown brakes the mission train at a locked crossing and the unlock releases it',async({page})=>{
 test.setTimeout(180000);const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:90000});await endStoryMission(page);
 const train=await page.evaluate(()=>(window as any).__game.missionForProfiling().runtime.world.createMissionTrain(11,225.3,-1032.67,20.22,true));
 await page.waitForFunction(h=>!!(window as any).__game.missionForProfiling().vehicles.entity(h),train,{timeout:60000});
 await page.evaluate(h=>{
  const g=(window as any).__game,m=g.missionForProfiling(),w=m.runtime.world,c=m.vehicles.entity(h).carriage;
  c.timeWhenStoppedAtStation=(g.gameTimeMs()-40000)>>>0;
  w.setTrainSpeed(h,20);w.setTrainCruiseSpeed(h,50);w.setTrainForcedToSlowDown(h,false);
 },train);
 const read=()=>page.evaluate(h=>{
  const m=(window as any).__game.missionForProfiling(),c=m.vehicles.entity(h).carriage;
  return {gas:c.gas,brake:c.brake,speed:c.speed,towards:c.moveSpeed[0]<-.2,unlock:m.runtime.game.stats.get(181)};
 },train);
 await expect.poll(read).toMatchObject({gas:255,brake:0,towards:true,unlock:0});
 const speed=await page.evaluate(h=>{
  const m=(window as any).__game.missionForProfiling();
  m.runtime.world.setTrainForcedToSlowDown(h,true);return m.vehicles.entity(h).carriage.speed;
 },train);
 await expect.poll(async()=>{const c=await read();return {gas:c.gas,brake:c.brake,slowed:c.speed<speed};}).toEqual({gas:0,brake:512,slowed:true});
 await page.evaluate(()=>(window as any).__game.missionForProfiling().runtime.game.stats.set(181,1));
 await expect.poll(read).toMatchObject({gas:255,brake:0,unlock:1});
 expect(errors).toEqual([]);
});

test('the SMOKE3 freight impact triggers the shipped parked-car explosion beyond player physics range',async({page})=>{
 test.setTimeout(180000);const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:90000});await endStoryMission(page);
 await page.evaluate(()=>(window as any).__game.placePlayer(2204,22,1855));
 await page.waitForFunction(()=>{
  const g=(window as any).__game,s=g.state(),p=s.player.position;
  return s.player.grounded&&!s.terrainHold&&Math.hypot(p.x-2204,p.z-1855)<3&&
   g.sim.collisionLoaded(2200,1732)&&g.sim.collisionLoaded(2144,1740);
 },undefined,{timeout:60000});
 const scene=await page.evaluateHandle(async()=>{
  const g=(window as any).__game,m=g.missionForProfiling(),r=m.runtime;
  const path='/src/assets/scm.ts',{readScmHeader}=await import(/* @vite-ignore */ path);
  const bytes=new Uint8Array(await(await fetch('/play/world/files/scripts/main.scm')).arrayBuffer());
  const base=readScmHeader(bytes).missions[29].start;
  const run=(start:number,end:number,train=0,car=0)=>{
   const code=new Uint8Array(end-base+2);
   code.set(bytes.subarray(start,end),start-base);code.set([0x4e,0],end-base);
   const t=r.start(start-base,[],{space:code,mission:true}).thread;
   t.usesMissionCleanup=false;t.locals.setInt32(40*4,train,true);t.locals.setInt32(57*4,car,true);
   t.run(g.gameTimeMs(),100,1);
   if(t.ip!==code.length)throw new Error(`SMOKE3 fragment stopped at ${base+t.ip}`);
   return t;
  };
  const car=run(907848,907881).locals.getInt32(57*4,true);
  const outside=run(907848,907881).locals.getInt32(57*4,true);
  r.world.setVehicleCoordinates(outside,2144,-1740,12.28);
  const train=r.world.createMissionTrain(11,2199,-1780,12.44,false);
  return {car,train,outside,step:()=>{
   const v=m.vehicles.entity(car),engine=m.vehicles.entity(train);
   const t=run(910174,910265,train,car);
   return {stage:t.locals.getInt32(108*4,true),wrecked:v.wrecked,weapon:v.lastWeaponDamage,
    struckByEngine:v.lastDamagedBy?.car===engine,missionCar:v.missionCar,trainY:engine.carriage.position[1],
    carAt:v.car.body.translation(),health:v.health,enabled:v.car.body.isEnabled(),
    outsideEnabled:m.vehicles.entity(outside).car.body.isEnabled()};
  }};
 });
 const handles=await scene.evaluate(({car,train,outside})=>({car,train,outside}));
 await page.waitForFunction(({car,train,outside})=>{
  const m=(window as any).__game.missionForProfiling(),v=m.vehicles.entity(car);
  return !!m.vehicles.entity(train)&&v&&!v.car.body.isEnabled()&&m.vehicles.entity(outside)?.car.body.isEnabled()===false;
 },handles,{timeout:45000});
 expect(await scene.evaluate(s=>s.step())).toMatchObject({stage:0,wrecked:false,weapon:-1,struckByEngine:false,missionCar:true,enabled:false});
 await page.evaluate(train=>{
  const g=(window as any).__game,m=g.missionForProfiling(),r=m.runtime;
  m.vehicles.entity(train).carriage.timeWhenStoppedAtStation=(g.gameTimeMs()-40000)>>>0;
  r.world.setTrainSpeed(train,15);r.world.setTrainCruiseSpeed(train,15);
 },handles.train);
 await expect.poll(()=>scene.evaluate(s=>s.step()),{timeout:15000})
  .toMatchObject({stage:2,wrecked:true,weapon:49,struckByEngine:true,missionCar:false,health:0,outsideEnabled:false});
 expect(errors).toEqual([]);
});

test('all four SMOKE3 roof attachments are drawn on the moving train and use their scripted pose',async({page})=>{
 test.setTimeout(180000);const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:90000});await endStoryMission(page);
 await page.evaluate(()=>(window as any).__game.placePlayer(1725,24,1932));
 await page.waitForFunction(()=>{const s=(window as any).__game.state();return s.player.grounded&&!s.terrainHold&&s.player.position.x>1700&&s.player.position.x<1750;},undefined,{timeout:60000});
 const {train,peds}=await page.evaluate(()=>{
  const m=(window as any).__game.missionForProfiling();
  return {train:m.runtime.world.createMissionTrain(11,1725.55,-1953.278,12.5,false) as number,
   peds:[108,110,110,110].map((model,i)=>m.peds.create(i===3?27:24,model,{x:1727+2*i,y:-1932,z:16}) as number)};
 });
 await page.waitForFunction(({train,peds})=>{
  const m=(window as any).__game.missionForProfiling();
  return m.vehicles.entity(train)&&peds.every(h=>m.peds.entity(h));
 },{train,peds},{timeout:60000});
 await expect.poll(()=>page.evaluate(h=>{
  const g=(window as any).__game,t=g.missionForProfiling().vehicles.entity(h),rail=g.fleet().trainGround;
  const surfaceLoaded=t.track.nodes.some((node:object)=>rail.trainLights.has(node));
  const ambient=g.render().lighting.nativeWorldAmbient,contact=t.carriage.contactSurfaceBrightness;
  const expected=(ambient.reduce((sum:number,value:number)=>sum+value,0)/3+contact)*.95+.05;
  return {surfaceLoaded,contactApplied:Math.abs(t.ambient.directMultiplier.value-expected)<1e-6,
   reflectionsApplied:Math.abs(t.reflection.state.specIntensity.value-expected*1.85)<2e-6};
 },train),{timeout:15000}).toEqual({surfaceLoaded:true,contactApplied:true,reflectionsApplied:true});
 await page.evaluate(async({train,peds})=>{
  const g=(window as any).__game,m=g.missionForProfiling(),r=m.runtime;
  const bytes=new Uint8Array(await(await fetch('/play/world/files/scripts/main.scm')).arrayBuffer());
  const run=(start:number,end:number)=>{
   const code=new Uint8Array(end-start+2);
   code.set(bytes.subarray(start,end));code.set([0x4e,0],end-start);
   const t=r.start(0,[],{space:code,mission:true}).thread;
   t.usesMissionCleanup=false;t.locals.setInt32(40*4,train,true);
   peds.forEach((h,i)=>t.locals.setInt32((34+i)*4,h,true));
   t.run(g.gameTimeMs(),100,1);
  };
  run(904414,904587); // The first three actors are fire-proof, not bullet-proof.
  run(905158,905173); // The fourth actor is protected until his scripted exit.
  run(908988,909048); // TRAN_STMB is held on the second actor and sets the stage to 3.
  m.vehicles.entity(train).carriage.timeWhenStoppedAtStation=(g.gameTimeMs()-40_000)>>>0;
  r.world.setTrainSpeed(train,8);r.world.setTrainCruiseSpeed(train,8);
 },{train,peds});
 const read=()=>page.evaluate(({train,peds})=>{
  const g=(window as any).__game,m=g.missionForProfiling(),t=m.vehicles.entity(train),occupants=g.occupants();
  const prefix=`script:${t.body.handle}:`,poses=[];
  for(const [key,{view,contactVehicle}] of occupants.views){
   if(!key.startsWith(prefix)||!view.root.visible)continue;
   const position=occupants.positionOf(key),local=t.root.worldToLocal(position.clone());
   poses.push({offset:[local.x,-local.z,local.y],position:position.toArray(),clip:view.vehicleClip,bound:view.hasVehicleClip(view.vehicleClip),inheritsLight:!!contactVehicle});
  }
  const world=m.runtime.world;
  return {trainX:t.body.translation().x,poses:poses.sort((a,b)=>a.offset[1]-b.offset[1]),
   actors:peds.map(h=>world.pedPosition(h)),playing:world.pedIsPlayingAnim(peds[1],'TRAN_STMB'),
   progress:world.pedAnimProgress(peds[1],'TRAN_STMB')};
 },{train,peds});
 await expect.poll(async()=>{const {poses}=await read();return poses.map(p=>p.clip);},{timeout:30000})
  .toEqual(['idle_stance','idle_stance','tran_stmb','idle_stance']);
 const first=await read();
 await expect.poll(async()=>(await read()).trainX-first.trainX,{timeout:15000}).toBeGreaterThan(6);
 await expect.poll(async()=>{const {playing,progress}=await read();return {playing,progress};},{timeout:10000})
  .toEqual({playing:true,progress:1});
 const later=await read();
 for(const [i,y] of [-6.1,-3,2,5].entries()){
  const {offset,position,bound,inheritsLight}=later.poses[i],actor=later.actors[3-i];
  expect(bound).toBe(true);
  expect(inheritsLight).toBe(false);
  expect(offset[0]).toBeCloseTo(0,4);expect(offset[1]).toBeCloseTo(y,4);expect(offset[2]).toBeCloseTo(3,4);
  expect(Math.hypot(position[0]-actor.x,position[1]-actor.z,position[2]+actor.y)).toBeLessThan(.05);
 }
 // Keep the original internal jumps: a missed animation check waits one frame and retries, as in SMOKE3.
 const completion=await page.evaluate(async ped=>{
  const g=(window as any).__game,m=g.missionForProfiling(),r=m.runtime;
  const bytes=new Uint8Array(await(await fetch('/play/world/files/scripts/main.scm')).arrayBuffer());
  const scmpath='/src/assets/scm.ts',{readScmHeader}=await import(/* @vite-ignore */ scmpath);
  const base=readScmHeader(bytes).missions[29].start,start=909048-base,success=909399-base,retry=909453-base;
  const code=new Uint8Array(retry+11);
  code.set(bytes.subarray(909048,909399),start);
  code.set([0x4e,0],success);
  code.set(bytes.subarray(897239,897243),retry); // WAIT 0
  code.set([2,0,1],retry+4); // GOTO back to the held TRAN_STMB check.
  new DataView(code.buffer).setInt32(retry+7,-start,true);
  const t=r.start(start,[],{space:code,mission:true}).thread;
  t.usesMissionCleanup=false;t.locals.setInt32(35*4,ped,true);
  return new Promise<{hang:boolean;stage:number;progress:number;ip:number;success:number}>(resolve=>{
   let hang=false;
   const deadline=performance.now()+40000;
   const check=()=>{
    hang||=r.world.pedIsPlayingAnim(ped,'TRAN_HNG');
    if(t.terminated||performance.now()>=deadline)
     resolve({hang,stage:t.locals.getInt32(105*4,true),progress:t.locals.getFloat32(39*4,true),ip:t.ip,success:success+2});
    else requestAnimationFrame(check);
   };
   requestAnimationFrame(check);
  });
 },peds[1]);
 expect(completion).toMatchObject({hang:true,stage:5,progress:1,ip:completion.success});
 const impacts=await page.evaluate(async({train,peds})=>{
  const dep='/tests/fixtures/native-render-dependencies.ts',probe='/tests/fixtures/fireNpcMountedAt.ts',geometry='/src/combat/nativePedHitSpheres.ts';
  const {RAPIER}=await import(/* @vite-ignore */ dep),{fireNpcMountedAt}=await import(/* @vite-ignore */ probe),{pedSphereHit}=await import(/* @vite-ignore */ geometry);
  const g=(window as any).__game,m=g.missionForProfiling(),w=g.weapons(),r=m.runtime,engine=m.vehicles.entity(train);
  const axes=[{x:0,y:0,z:1},{x:0,y:0,z:-1},{x:1,y:0,z:0},{x:-1,y:0,z:0}];
  const bytes=new Uint8Array(await(await fetch('/play/world/files/scripts/main.scm')).arrayBuffer());
  const runProofs=(start:number,end:number,i:number)=>{
   const code=new Uint8Array(end-start+2);
   code.set(bytes.subarray(start,end));code.set([0x4e,0],end-start);
   const t=r.start(0,[],{space:code,mission:true}).thread;
   t.usesMissionCleanup=false;t.locals.setInt32((34+i)*4,peds[i],true);
   t.run(g.gameTimeMs(),100,1);
  };
  runProofs(909431,909446,1);
  const actors=peds.map(handle=>{
   const rider=m.peds.entity(handle);
   return {rider,spheres:g.occupants().hitSpheresOf(`script:${engine.body.handle}:on:${rider.attachmentId}`)};
  });
  return actors.map(({rider,spheres},i)=>{
   const center=spheres?.find((s:{piece:number})=>s.piece===3)?.center;
   if(!center)throw new Error(`Missing roof actor ${i} collision pose`);
   const ray=axes.map(direction=>({direction,source:{x:center.x-4*direction.x,y:center.y,z:center.z-4*direction.z}})).find(({source,direction})=>{
    const hit=w.npcBulletLine(source,direction,8,g.sim.playerBody);
    const piece=pedSphereHit(source,direction,hit?.timeOfImpact??8,spheres);
    return piece?.piece===3&&!actors.some((other,j)=>i!==j&&other.spheres&&pedSphereHit(source,direction,piece.t,other.spheres));
   });
   if(!ray)throw new Error(`No exposed torso for roof actor ${i}`);
   const {source,direction}=ray,worldHit=w.npcBulletLine(source,direction,8,g.sim.playerBody);
   const contact=g.pedestrians().seatedShot(source,direction,8,g.sim.playerBody,worldHit?.collider.parent(),{distance:worldHit?.timeOfImpact??8,tyre:false});
   const first=rider.health,before=engine.health;
   const fired=fireNpcMountedAt(g,source,direction,RAPIER),after=rider.health;
   const transferred=!!w.seatedHit(source,direction,8,engine.body);
   let afterClearing=after,afterCover=after;
   if(i===3){
    runProofs(909754,909769,3);
    const cover=g.sim.world.createCollider(RAPIER.ColliderDesc.cuboid(.2,.2,.2).setTranslation(source.x+2*direction.x,source.y,source.z+2*direction.z));
    try{g.sim.world.step();fireNpcMountedAt(g,source,direction,RAPIER);afterCover=rider.health;}
    finally{g.sim.world.removeCollider(cover,true);}
    g.sim.world.step();fireNpcMountedAt(g,source,direction,RAPIER);afterClearing=rider.health;
   }
   return {direct:contact?.victim===rider&&contact?.direct===true,fired,first,after,afterCover,afterClearing,trainDamage:before-engine.health,transferred};
  });
 },{train,peds});
 for(const [i,hit] of impacts.entries()){
  expect(hit,`roof actor ${i}`).toMatchObject({direct:true,fired:true,transferred:false,trainDamage:0});
  if(i<3)expect(hit.after).toBeLessThan(hit.first);
  else{expect(hit.after).toBe(hit.first);expect(hit.afterCover).toBe(hit.first);expect(hit.afterClearing).toBeLessThan(hit.first);}
 }
 expect(errors).toEqual([]);
});

test('SMOKE3 Smoke uses the shipped decisions, damages a roof actor and switches targets on the moving train',async({page})=>{
 test.setTimeout(150000);const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:90000});await endStoryMission(page);
 await page.evaluate(()=>(window as any).__game.placePlayer(1880,22,1946));
 await page.waitForFunction(()=>{const s=(window as any).__game.state();return s.player.grounded&&!s.terrainHold&&s.player.position.x>1870&&s.player.position.x<1890;},undefined,{timeout:60000});
 const handles=await page.evaluate(()=>{
  const m=(window as any).__game.missionForProfiling();
  return {train:m.runtime.world.createMissionTrain(11,1880.06,-1953.67,12.44,false) as number,
   bike:m.vehicles.create(468,{x:1880,y:-1946,z:13.3},270) as number,
   smoke:m.peds.create(23,290,{x:1880,y:-1945,z:14}) as number,
   target:m.peds.create(24,108,{x:1882,y:-1945,z:14}) as number};
 });
 await page.waitForFunction(({train,bike,smoke,target})=>{
  const m=(window as any).__game.missionForProfiling();
  return m.vehicles.entity(train)&&m.vehicles.entity(bike)&&m.peds.entity(smoke)&&m.peds.entity(target);
 },handles,{timeout:45000});
 await page.evaluate(async({train,bike,smoke,target})=>{
  const g=(window as any).__game,m=g.missionForProfiling(),r=m.runtime,w=r.world;
  const bytes=new Uint8Array(await(await fetch('/play/world/files/scripts/main.scm')).arrayBuffer());
  const run=(ranges:readonly [number,number][])=>{
   const code=new Uint8Array(ranges.reduce((size,[start,end])=>size+end-start,2));
   let at=0;for(const [start,end] of ranges){code.set(bytes.subarray(start,end),at);at+=end-start;}
   code.set([0x4e,0],at);
   const t=r.start(0,[],{space:code,mission:true}).thread;
   t.usesMissionCleanup=false;t.locals.setInt32(34*4,target,true);t.locals.setInt32(40*4,train,true);
   t.run(g.gameTimeMs(),100,1);
  };
  r.globals.setInt32(130*4,smoke,true);
  run([[896490,896497],[904269,904276],[904414,904429],[904459,904491],[905482,905643]]);
  w.freezeVehiclePosition(bike,true);
  w.warpPedIntoCar(1,bike);
  w.warpPedIntoCarAsPassenger(smoke,bike,0);
 },handles);
 await page.waitForFunction(({smoke,bike,target})=>{
  const g=(window as any).__game,m=g.missionForProfiling();
  return m.peds.entity(smoke)?.car===m.vehicles.entity(bike)&&g.weapons().attachedPeds().some((t:any)=>t.rider===m.peds.entity(target)&&t.hitBounds());
 },handles,{timeout:30000});
 const initial=await page.evaluate(async({train,bike,smoke,target})=>{
  const g=(window as any).__game,m=g.missionForProfiling(),r=m.runtime,w=r.world;
  const dep='/tests/fixtures/native-render-dependencies.ts';
  const {THREE:{Vector3}}=await import(/* @vite-ignore */ dep);
  const weapons=g.weapons(),bikeBody=m.vehicles.entity(bike).body,rider=m.peds.entity(smoke);
  const bulletLine=weapons.npcBulletLine,npcShot=weapons.npcShot,{fireOffset,weaponRange,accuracy}=weapons.native.infos.get('32:1');
  const rays:{clip:string;flashError:number;originDistance:number;extended:boolean}[]=g.__smoke3Rays=[];
  let pending:{clip:string;hand:import('three').Vector3;source:import('three').Vector3;extended:boolean}|undefined;
  weapons.npcBulletLine=function(from:any,direction:any,range:number,own:any){
   if(own===bikeBody&&rider.driveBy?.target?.handle===target){
    const view=g.occupants().views.get(`script:${bikeBody.handle}:pillion`)?.view;
    const matrix=view?.boneMatrix(24);
    // At accuracy 70 the random endpoint stays within the norm of (+/-0.2, +/-0.1, +/-0.2) times the spread.
    const spreadBound=Math.hypot(.2,.1,.2)*30/accuracy;
    if(matrix&&view.vehicleClip?.startsWith('pass_driveby_'))pending={clip:view.vehicleClip,
     hand:new Vector3(...fireOffset as [number,number,number]).applyMatrix4(matrix),source:new Vector3().copy(from),
     extended:Math.abs(range-3*weaponRange)<=spreadBound+.0001};
   }
   return bulletLine.call(this,from,direction,range,own);
  };
  weapons.npcShot=function(from:any,to:any,weapon:number,hit:boolean){
   if(weapon===32&&pending){
    rays.push({clip:pending.clip,flashError:pending.hand.distanceTo(from),originDistance:pending.source.distanceTo(from),extended:pending.extended});
    pending=undefined;
   }
   return npcShot.call(this,from,to,weapon,hit);
  };
  const bytes=new Uint8Array(await(await fetch('/play/world/files/scripts/main.scm')).arrayBuffer());
  const start=906219,end=906252,code=new Uint8Array(end-start+2);
  code.set(bytes.subarray(start,end));code.set([0x4e,0],end-start);
  const t=r.start(0,[],{space:code,mission:true}).thread;t.usesMissionCleanup=false;
  const c=m.vehicles.entity(train).carriage;c.timeWhenStoppedAtStation=(g.gameTimeMs()-40000)>>>0;
  w.setTrainSpeed(train,1);w.setTrainCruiseSpeed(train,1);
  w.setPedMaxHealth(target,1000);w.setPedHealth(target,1000);
  t.run(g.gameTimeMs(),100,1);
  return {accuracy:rider.accuracy,weapon:rider.weapon?.type,x:m.vehicles.positionOf(train).x,health:m.peds.healthOf(target)};
 },handles);
 expect(initial).toMatchObject({weapon:32,accuracy:70,health:1000});
 await expect.poll(()=>page.evaluate(({smoke,target,train,initial})=>{
  const g=(window as any).__game,m=g.missionForProfiling(),task=m.peds.entity(smoke)?.driveBy;
  const traced=g.__smoke3Rays.some((ray:{flashError:number;originDistance:number;extended:boolean})=>ray.flashError<.0001&&ray.originDistance>.05&&ray.extended);
  return {moving:Math.abs(m.vehicles.positionOf(train).x-initial.x)>.15,target:task?.target?.handle,traced,damaged:m.peds.healthOf(target)<initial.health};
 },{...handles,initial}),{timeout:10000}).toEqual({moving:true,target:handles.target,traced:true,damaged:true});
 const next=await page.evaluate(target=>{
  const m=(window as any).__game.missionForProfiling(),p=m.runtime.world.pedPosition(target);
  return m.peds.create(24,108,{x:p.x+12,y:p.y,z:p.z}) as number;
 },handles.target);
 await page.waitForFunction(h=>(window as any).__game.missionForProfiling().peds.entity(h),next);
 await page.evaluate(async({train,next})=>{
  const g=(window as any).__game,r=g.missionForProfiling().runtime;
  const bytes=new Uint8Array(await(await fetch('/play/world/files/scripts/main.scm')).arrayBuffer());
  const start=904491,end=904523,code=new Uint8Array(end-start+2);
  code.set(bytes.subarray(start,end));code.set([0x4e,0],end-start);
  const t=r.start(0,[],{space:code,mission:true}).thread;t.usesMissionCleanup=false;
  t.locals.setInt32(35*4,next,true);t.locals.setInt32(40*4,train,true);t.run(g.gameTimeMs(),100,1);
 },{train:handles.train,next});
 // A long-lived drive-by has already used up the scanner's cooldown by the time this actor dies.
 await page.waitForFunction(({smoke,target})=>{
  const m=(window as any).__game.missionForProfiling(),task=m.peds.entity(smoke)?.driveBy;
  return task?.target?.handle===target&&task.seconds>=3.2&&m.peds.healthOf(target)>0;
 },handles,{timeout:20000});
 const retarget=await page.evaluate(({smoke,target,next})=>{
  const g=(window as any).__game,m=g.missionForProfiling();
  m.runtime.world.setPedHealth(target,0);
  const began=g.gameTimeMs();
  return new Promise<{target:number|undefined;elapsed:number}>(resolve=>{
   const check=()=>{
    const active=m.peds.entity(smoke)?.driveBy?.target?.handle,elapsed=g.gameTimeMs()-began;
    if(active===next||elapsed>=5000)resolve({target:active,elapsed});
    else requestAnimationFrame(check);
   };
   requestAnimationFrame(check);
  });
 },{...handles,next});
 expect(retarget.target).toBe(next);
 expect(retarget.elapsed).toBeLessThan(1000);
 await expect.poll(()=>page.evaluate(h=>(window as any).__game.missionForProfiling().peds.healthOf(h),next),
  {timeout:10000}).toBeLessThan(100);
 expect(errors).toEqual([]);
});

test('SMOKE3 random-train switches gate a Unity Station stop without blocking departure or retirement',async({page})=>{
 test.setTimeout(240000);const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:90000});await endStoryMission(page);
 const switches=await page.evaluate(async()=>{
  const bytes=new Uint8Array(await(await fetch('/play/world/files/scripts/main.scm')).arrayBuffer());
  return {off:[...bytes.slice(896571,896577),0x4e,0],on:[...bytes.slice(916207,916211),0x4e,0]};
 });
 const toggle=(code:number[])=>page.evaluate(code=>{
  const g=(window as any).__game,r=g.missionForProfiling().runtime;
  const thread=r.start(0,[],{space:new Uint8Array(code)}).thread;
  thread.run(g.gameTimeMs(),100,1);
  return r.game.disableRandomTrains;
 },code);
 expect(await toggle(switches.off)).toBe(true);
 await page.evaluate(()=>{
  const g=(window as any).__game,fleet=g.fleet();let i=0;
  // Sample the shipped Unity Station node, then use a clockwise approach and the top cruise roll.
  fleet.trainPopulation.randomInt=()=>[330,1,29][i++%3];
  g.placePlayer(1725,24,1932);
 });
 await page.waitForFunction(()=>{
  const state=(window as any).__game.state(),[x,,z]=state.camera.position;
  return state.player.grounded&&!state.terrainHold&&Math.hypot(x-1725,z-1954)<45;
 },undefined,{timeout:60000});
 const read=()=>page.evaluate(()=>{
  const g=(window as any).__game,fleet=g.fleet();
  const trains=[...fleet.trains].filter((t:any)=>!t.carriage.missionTrain),head=trains.find((t:any)=>t.carriage.isFront) as any;
  return {count:trains.length,position:head?.carriage.position.slice() as [number,number,number]|undefined,speed:head?.carriage.speed,
   cruise:head?.carriage.cruiseSpeed,stop:head?.carriage.timeWhenStoppedAtStation,
   now:g.gameTimeMs(),boarding:trains.filter((t:any)=>t.carriage.passengersCanEnterAndLeave).length,
   stopped:trains.filter((t:any)=>t.carriage.stoppedAtStation).length,
   failures:fleet.snapshot().failures.filter((f:{id:string})=>f.id.includes('train'))};
 });
 const disabledAt=(await read()).now;
 await page.waitForFunction(at=>(window as any).__game.gameTimeMs()>=at+1000,disabledAt);
 expect((await read()).count).toBe(0);
 expect(await toggle(switches.on)).toBe(false);
 await expect.poll(read,{timeout:15000}).toMatchObject({count:3,cruise:44,failures:[]});
 const spawn=await read();
 expect(spawn.position?.[0]).toBeGreaterThan(1850);
 expect(spawn.stop).toBe(0);
 await expect.poll(async()=>{const t=await read();return {arrived:t.stop>0,boarding:t.boarding,count:t.count};},
  {timeout:90000}).toEqual({arrived:true,boarding:3,count:3});
 const arrived=await read();
  expect(arrived.position?.[0]).toBeLessThan(1720);
  expect(arrived.position?.[0]).toBeGreaterThan(1650);
  // Run only SWITCH_RANDOM_TRAINS off this time; the existing train should finish its stop and depart.
 expect(await toggle([...switches.off.slice(0,4),0x4e,0])).toBe(true);
 expect((await read()).count).toBe(3);
  const missionTrain=await page.evaluate(()=>(window as any).__game.missionForProfiling().runtime.world.createMissionTrain(10,2278.18,-1144.88,27.51,true));
  await page.waitForFunction(h=>!!(window as any).__game.missionForProfiling().vehicles.entity(h),missionTrain);
  await expect.poll(async()=>{const t=await read();return {boarding:t.boarding,stopped:t.stopped,still:Math.abs(t.speed)<.002};},
   {timeout:70000}).toEqual({boarding:0,stopped:3,still:true});
  const closed=await read();
  expect(closed.now-closed.stop).toBeGreaterThanOrEqual(20_000);
  expect(closed.now-closed.stop).toBeLessThan(28_000);
  await expect.poll(async()=>{const t=await read();return {boarding:t.boarding,stopped:t.stopped,moving:t.speed>.1};},
   {timeout:45000}).toEqual({boarding:0,stopped:0,moving:true});
  const departed=await read();
  expect(departed.stop).toBe(arrived.stop);
  expect(departed.now-departed.stop).toBeGreaterThanOrEqual(28_000);
 await page.evaluate(()=>(window as any).__game.placePlayer(2480,24,1659));
 await expect.poll(read,{timeout:60000}).toMatchObject({count:0,failures:[]});
  expect(await page.evaluate(h=>(window as any).__game.missionForProfiling().vehicles.exists(h),missionTrain)).toBe(true);
  console.log(JSON.stringify({spawn:{at:spawn.position,speed:spawn.speed},arrived:arrived.position,
   boardingClosedAfterMs:closed.now-arrived.stop,departedAfterMs:departed.now-arrived.stop}));
 expect(errors).toEqual([]);
});

test('a script can seat the player in a stopped engine, drive and leave it',async({page})=>{
 test.setTimeout(120000);
 const errors:string[]=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:90000});
 await endStoryMission(page);
 await page.evaluate(async()=>{
  const g=(window as any).__game,m=g.missionForProfiling(),w=m.runtime.world;
  const h=w.createMissionTrain(10,2278.18,-1144.88,27.51,true);
  await m.vehicles.whenSettled(h);
  w.setTrainSpeed(h,0);w.setTrainCruiseSpeed(h,0);
  w.warpPedIntoCar(1,h);
 });
 const riding=()=>page.evaluate(()=>!!(window as any).__game.fleet().occupiedTrain);
 expect(await riding()).toBe(true);
 await page.keyboard.down('KeyW');
 await page.waitForFunction(()=>Math.abs((window as any).__game.fleet().occupiedTrain?.carriage.speed)>.003,undefined,{timeout:30000});
 await page.keyboard.up('KeyW');
 await page.evaluate(()=>{(window as any).__game.fleet().occupiedTrain.carriage.speed=0;});
 await page.keyboard.press('KeyF');
 await expect.poll(riding).toBe(false);
 expect(await page.evaluate(()=>(window as any).__game.state().subsystemFaults)).toEqual([]);
 expect(errors).toEqual([]);
});
