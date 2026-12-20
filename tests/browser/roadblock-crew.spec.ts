import {test,expect} from '@playwright/test';
import {endStoryMission} from './freeRoam';

test('roadblock cars use wheel-line pitch rather than the ground normal to accept a slope',async({page})=>{
 test.setTimeout(90000);
 await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await endStoryMission(page);
 await page.waitForFunction(()=>!!(window as any).__game.fleet());
 const placed=await page.evaluate(async()=>{
  const dependencies='/tests/fixtures/native-render-dependencies.ts';
  const {RAPIER}=await import(/* @vite-ignore */ dependencies);
  const g=(window as any).__game,fleet=g.fleet(),world=g.sim.world;
  const ground=(x:number,angle:number)=>world.createCollider(RAPIER.ColliderDesc.cuboid(8,.25,8)
   .setTranslation(x,100,1900).setRotation({x:Math.sin(angle/2),y:0,z:0,w:Math.cos(angle/2)}));
  const shallow=ground(2800,.2),steep=ground(2830,.45);
  world.step();
  const geometry=fleet.isRoadblockMapGeometry;
  fleet.isRoadblockMapGeometry=(collider:{handle:number})=>collider.handle===shallow.handle||collider.handle===steep.handle||geometry(collider);
  const clearance={keepVehicle:()=>false};
  const spawn=async(x:number,heading:number)=>{
   const car=await fleet.spawnTrafficCar(596,{x,y:100,z:1900},heading,()=>true,clearance);
   if(!car)return null;
   const q=car.car.body.rotation();
   const up=1-2*(q.x*q.x+q.z*q.z);
   fleet.removeTrafficCar(car);
   return up;
  };
  try{return {shallow:await spawn(2800,0),downhill:await spawn(2830,0),crosswise:await spawn(2830,Math.PI/2)};}
  finally{fleet.isRoadblockMapGeometry=geometry;world.removeCollider(shallow,false);world.removeCollider(steep,false);}
 });
 expect(placed.shallow).toBeCloseTo(Math.cos(.2),2);
 expect(placed.downhill).toBeNull();
 expect(placed.crosswise).toBeCloseTo(1,2);
});

test('a collision-disabled script prop can still block roadblock clearance',async({page})=>{
 test.setTimeout(120000);
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:90000});
 await endStoryMission(page);
 const handle=await page.evaluate(()=>{
  const g=(window as any).__game,objects=g.missionForProfiling().runtime.game.objects;
  const prop=objects.create('cardboardbox',{x:2490,y:-1680,z:120},{external:false,missionCleanup:false});
  prop.usesCollision=false;prop.isStatic=true;
  return prop.handle as number;
 });
 await expect.poll(()=>page.evaluate(h=>(window as any).__game.scriptObjectViews()?.boundsRadius(h)??0,handle),{timeout:30000}).toBeGreaterThan(0);
 const result=await page.evaluate(h=>{
  const g=(window as any).__game,view=g.scriptObjectViews(),r=view.boundsRadius(h);
  const bounds={min:[-1,-1,-1],max:[1,1,1],center:[0,0,0],radius:2};
  const clear=(x:number)=>g.fleet().clearRoadblockSpace({x,y:120,z:1680},0,bounds,{keepVehicle:()=>false});
  const body=view.bodyOf(h);
  const solid=body&&Array.from({length:body.numColliders()},(_,i)=>body.collider(i).isEnabled()).some(Boolean);
  return {near:clear(2490+1+r-.01),far:clear(2490+1+r+.01),solid:!!solid};
 },handle);
 expect(result).toEqual({near:false,far:true,solid:false});
});

test('a scripted police roadblock forms on foot at zero stars and its guards stay out of the cars',async({page})=>{
 test.setTimeout(120000);
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:90000});
 await endStoryMission(page);
 const state=()=>page.evaluate(()=>(window as any).__game.state());
 await expect.poll(async()=>(await state()).pedestrians?.ready,{timeout:30000}).toBe(true);
 await page.evaluate(()=>{(window as any).__game.placePlayer(2839,14,1850);});
 await expect.poll(()=>page.evaluate(()=>{
  const g=(window as any).__game;
  return [1850,1890].every(z=>typeof g.groundAt(2839,z,60)==='number');
 }),{timeout:30000}).toBe(true);
 const obstruction=await page.evaluate(async()=>{
  const g=(window as any).__game,police=g.police(),z=g.groundAt(2839,1890,60);
  if(z==null)throw new Error('Roadblock ground not loaded');
  g.placePlayer(2839,g.groundAt(2839,1850,60)+.2,1850);
  g.setWantedLevel(0);
  g.missionForProfiling().runtime.game.disableCopBikes=true;
  // Keep the placement fixture at exactly one obstruction; do not race the ambient generators.
  g.traffic().update=()=>{};
  g.fleet().clearCarsInArea({x:2839,z:1890},20);
  g.pedestrians().nextCheck=Infinity;
  g.pedestrians().clearPedsInArea({x:2839,z:1890},20);
  police.canSpawn=()=>true;
  police.random=()=>.25;
  const car=await police.fleet.spawnTrafficCar(401,{x:2836,y:z,z:1890},0);
  if(!car)throw new Error('Test could not place a civilian obstruction');
  const handle=car.car.body.handle;
  police.registerScriptRoadblock({x:2833,y:-1890,z},{x:2845,y:-1890,z},false);
  return handle;
 });
 const readBlock=()=>page.evaluate(()=>{
  const g=(window as any).__game,u=g.police().units.find((u:any)=>u.mission==='roadblock');
  if(!u)return null;
  const car=u.car;
  const guards=g.pedestrians().people.filter((p:any)=>p.crew?.roadblock&&p.crew.unit===u)
   .map((p:any)=>({id:p.id,x:p.actor.player.position.x,z:p.actor.player.position.z}));
  return {handle:car.car.body.handle,abandoned:car.abandoned,engineOn:car.engineOn,seated:u.seats.filter(Boolean).length,
   leaving:u.leaving.length,guards};
 });
 const readPlacement=()=>page.evaluate(()=>{
  const g=(window as any).__game,p=g.police(),s=g.state();
  return {player:s.player.position,law:s.wanted.level,error:p.error,barriers:p.roadblockBarriers.length,
   active:p.roadBlocks?.script.filter((r:{active:boolean})=>r.active).map((r:{safeToCreate:boolean})=>r.safeToCreate),
   units:s.police.units.map((u:{modelId:number;mission:string})=>[u.modelId,u.mission])};
 });
 await expect.poll(async()=>({guards:(await readBlock())?.guards.length??0,placement:await readPlacement()}),{timeout:15000})
  .toMatchObject({guards:2}).catch(async error=>{throw new Error(JSON.stringify(await readPlacement()),{cause:error});});
 const block=(await readBlock())!;
 expect(await page.evaluate(handle=>!!(window as any).__game.police().fleet.carByBody(handle),obstruction)).toBe(false);
 expect((await state()).wanted.level).toBe(0);
 expect(block).toMatchObject({abandoned:true,engineOn:false,seated:0,leaving:0});
 await page.evaluate(({x,z})=>{
  const g=(window as any).__game,nearZ=z+7;
  g.placePlayer(x,(g.groundAt(x,nearZ,60)??14)+.2,nearZ);
 },block.guards[0]);
 await expect.poll(()=>page.evaluate(()=>{
  const g=(window as any).__game,crowd=g.pedestrians();
  return {wanted:g.state().wanted.level,guards:crowd.people.filter((p:any)=>p.crew?.roadblock).map((p:any)=>({
   fired:Number.isFinite(p.gunFight?.lastAttack),pursuing:crowd.pursuers.has(p),
   visible:crowd.spotTarget(p,g.state().player.position,[]).visible,order:p.order?.kind,
  }))};
 })).toMatchObject({wanted:0,guards:expect.arrayContaining([expect.objectContaining({fired:true,pursuing:false})])});
 await page.evaluate(()=>{(window as any).__game.police().law.native.everybodyBackOff=true;});
 const paused=await page.waitForFunction(()=>{
  const crowd=(window as any).__game.pedestrians();
  const guard=crowd.people.find((p:any)=>p.crew?.roadblock&&Number.isFinite(p.gunFight?.lastAttack)&&p.order?.safePauseUntil>crowd.clock&&p.order.safePauseUntil-crowd.clock<1.5);
  return guard&&{id:guard.id,lastAttack:guard.gunFight.lastAttack,ends:guard.order.safePauseUntil};
 });
 const sample=await paused.jsonValue();
 await page.evaluate(()=>{(window as any).__game.police().law.native.everybodyBackOff=false;});
 await expect.poll(()=>page.evaluate(({id,ends})=>{
  const crowd=(window as any).__game.pedestrians(),guard=crowd.people.find((p:any)=>p.id===id);
  return {elapsed:crowd.clock>ends&& !guard?.order,lastAttack:guard?.gunFight?.lastAttack};
 },sample),{timeout:10000}).toEqual({elapsed:true,lastAttack:sample.lastAttack});
 await page.evaluate(()=>{
  const g=(window as any).__game;
  g.placePlayer(2839,(g.groundAt(2839,1850,60)??14)+.2,1850);
 });
 await page.evaluate(()=>(window as any).__game.setWantedLevel(2));
 await page.waitForTimeout(1500);
 expect(await readBlock()).toMatchObject({handle:block.handle,abandoned:true,engineOn:false,seated:0,leaving:0});
 const after=(await readBlock())!;
 for(const guard of block.guards){
  const current=after.guards.find((p:{id:number})=>p.id===guard.id);
  expect(current).toBeDefined();
  expect(Math.hypot(current.x-guard.x,current.z-guard.z)).toBeLessThan(1.5);
 }
 await expect.poll(()=>page.evaluate(()=>(window as any).__game.police().roadblockBarriers.length)).toBeGreaterThan(0);
 const barrier=await page.evaluate(()=>{
  const g=(window as any).__game,police=g.police(),prop=police.roadblockBarriers[0],p=prop.position;
  const ray=()=>g.rayBetween({x:p.x,y:p.y+2,z:p.z},{x:p.x,y:p.y-.1,z:p.z});
  const before=ray();
  for(const barrier of police.roadblockBarriers)barrier.expires=0;
  return {position:p,before};
 });
 expect(barrier.position.z).toBeLessThan(1885.1);
 expect(barrier.before?.at).toBeLessThan(2);
 await expect.poll(()=>page.evaluate(()=>(window as any).__game.police().roadblockBarriers.length)).toBe(0);
 const afterRay=await page.evaluate(p=>(window as any).__game.rayBetween({x:p.x,y:p.y+2,z:p.z},{x:p.x,y:p.y-.1,z:p.z}),barrier.position);
 expect(afterRay===null||afterRay.at>=2).toBe(true);
 const cleared=await page.evaluate(id=>{
  const g=(window as any).__game,crowd=g.pedestrians();
  const guard=crowd.people.find((p:any)=>p.id===id);
  const {x,y,z}=guard.actor.player.position;
  g.missionForProfiling().runtime.world.clearAreaOfPeds({x:x-.5,y:-z-.5,z:y},{x:x+.5,y:-z+.5,z:y+2});
  return !crowd.people.includes(guard);
 },block.guards[0].id);
 expect(cleared).toBe(true);
 expect((await readBlock())?.guards.map((guard:{id:number})=>guard.id)).toEqual([block.guards[1].id]);
 await page.evaluate(()=>{
  const g=(window as any).__game;
  g.setWantedLevel(0);
  g.pedestrians().canSpawn=()=>true;
  g.placePlayer(2839,(g.groundAt(2839,1805,60)??14)+.2,1805);
 });
 await expect.poll(async()=>{
  const unit=await readBlock();
  return unit&&unit.handle===block.handle?unit.guards.length:-1;
 },{timeout:15000}).toBe(0);
 expect(errors).toEqual([]);
});

test('scripted gang roadblocks place standing gang guards and burning wrecks without police barriers',async({page})=>{
 test.setTimeout(120000);
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:90000});
 await endStoryMission(page);
 await expect.poll(()=>page.evaluate(()=>(window as any).__game.state().pedestrians?.ready),{timeout:30000}).toBe(true);
 await page.evaluate(()=>{(window as any).__game.placePlayer(2839,14,1850);});
 await expect.poll(()=>page.evaluate(()=>{
  const g=(window as any).__game;
  return [1850,1873,1882,1890].every(z=>typeof g.groundAt(2839,z,60)==='number');
 }),{timeout:30000}).toBe(true);
 await page.evaluate(async()=>{
  const {GangPedRoster}=await import('/src/simulation/nativePedRoster.ts' as string);
  const g=(window as any).__game,p=g.police(),crowd=g.pedestrians();
  g.placePlayer(2839,g.groundAt(2839,1850,60)+.2,1850);g.setWantedLevel(0);
  g.missionForProfiling().runtime.game.disableCopBikes=true;
  g.traffic().update=()=>{};p.fleet.clearCarsInArea({x:2839,z:1886},24);
  crowd.nextCheck=Infinity;crowd.clearPedsInArea({x:2839,z:1886},24);
  crowd.gangRoster=new GangPedRoster(crowd.catalog.gangs,()=>0);crowd.gangRoster.update(1<<2,1);
  crowd.pedTargets=()=>({gangStrengths:[0,0,100]});crowd.gangWeaponRandom=()=>.1;
  p.fleet.gangCarModel=(index:number)=>index===2?492:undefined;
  p.canSpawn=()=>true;
  // Gang 2, upright, no flip, no jitter, vehicle rather than object, then body damage rather than detonation.
  const rolls=[.2,.8,.8,.5,.8,.1];p.random=()=>rolls.shift()??.8;
  const z=g.groundAt(2839,1890,60);
  p.registerScriptRoadblock({x:2835,y:-1890,z},{x:2843,y:-1890,z},true);
 });
 const read=()=>page.evaluate(()=>{
  const g=(window as any).__game,p=g.police(),crowd=g.pedestrians(),unit=p.units.find((u:any)=>u.roadblockGuards?.gang||u.mission==='roadblock');
  const guards=crowd.people.filter((ped:any)=>ped.flags?.stayInSamePlace&&ped.gang===0)
   .map((ped:any)=>({model:ped.modelRef,weapon:ped.weaponType,officer:ped.officer,task:ped.order?.kind}));
  return {error:p.error,barriers:p.roadblockBarriers.length,wrecks:p.roadblockWrecks.length,guards,
   localModels:crowd.gangRoster.resident(2),
   unit:unit&&{model:unit.car.modelId,wrecked:unit.car.wrecked,police:unit.car.lawEnforcer,engine:unit.car.engineOn,
    damaged:unit.car.damageState.doors.some((status:number)=>status!==0)}};
 });
 await expect.poll(async()=>(await read()).guards.length,{timeout:15000}).toBe(2)
  .catch(async error=>{throw new Error(JSON.stringify(await read()),{cause:error});});
 const block=await read();
 expect(block).toMatchObject({unit:{model:492,wrecked:false,police:false,engine:false,damaged:true},barriers:0,wrecks:0});
 expect(new Set(block.guards.map((guard:{model:string})=>guard.model)).size).toBe(1);
 for(const guard of block.guards){
  expect(block.localModels).toContain(guard.model);
  expect(guard).toMatchObject({weapon:22,officer:false,task:'killPed'});
 }
 await page.evaluate(()=>{
  const g=(window as any).__game,crowd=g.pedestrians();
  const guard=crowd.people.find((p:any)=>p.order?.roadblockGuard&&!p.officer);
  const {x,z}=guard.actor.player.position;
  g.placePlayer(x,(g.groundAt(x,z+7,60)??14)+.2,z+7);
 });
 await expect.poll(()=>page.evaluate(()=>{
  const crowd=(window as any).__game.pedestrians();
  return crowd.people.some((p:any)=>p.order?.roadblockGuard&&!p.officer&&Number.isFinite(p.gunFight?.lastAttack));
 })).toBe(true);
 const sample=await page.evaluate(()=>{
  const g=(window as any).__game,crowd=g.pedestrians();
  const guard=crowd.people.find((p:any)=>p.order?.roadblockGuard&&!p.officer&&Number.isFinite(p.gunFight?.lastAttack));
  // Keep an independent ambient hostility active to exercise the pause against the gang combat allocator.
  guard.turfFoe=true;
  g.police().law.native.everybodyBackOff=true;
  return {id:guard.id,lastAttack:guard.gunFight.lastAttack};
 });
 const pause=await page.waitForFunction(id=>{
  const crowd=(window as any).__game.pedestrians(),guard=crowd.people.find((p:any)=>p.id===id);
  const ends=guard?.order?.safePauseUntil;
  return ends>crowd.clock&&ends-crowd.clock<1.5&&{ends,lastAttack:guard.gunFight.lastAttack,retaliate:guard.retaliate};
 },sample.id);
 const waiting=await pause.jsonValue();
 if(!waiting)throw new Error('Gang guard did not enter its roadblock pause');
 expect(waiting).toMatchObject({lastAttack:sample.lastAttack,retaliate:0});
 await page.evaluate(id=>{
  const g=(window as any).__game,crowd=g.pedestrians(),guard=crowd.people.find((p:any)=>p.id===id);
  guard.turfFoe=false;
  g.police().law.native.everybodyBackOff=false;
 },sample.id);
 await expect.poll(()=>page.evaluate(({id,ends})=>{
  const crowd=(window as any).__game.pedestrians(),guard=crowd.people.find((p:any)=>p.id===id);
  return {elapsed:crowd.clock>ends&& !guard?.order,lastAttack:guard?.gunFight?.lastAttack,standing:guard?.loiter};
 },{id:sample.id,ends:waiting.ends}),{timeout:10000}).toEqual({elapsed:true,lastAttack:sample.lastAttack,standing:true});
 await page.evaluate(()=>{
  const g=(window as any).__game,p=g.police(),z=g.groundAt(2839,1882,60);
  g.placePlayer(2839,(g.groundAt(2839,1850,60)??14)+.2,1850);
  const rolls=[.2,.1,.8,.5];p.random=()=>rolls.shift()??.8;
  p.registerScriptRoadblock({x:2835,y:-1882,z},{x:2843,y:-1882,z},true);
 });
 await expect.poll(async()=>(await read()).wrecks,{timeout:15000}).toBe(1)
  .catch(async error=>{throw new Error(JSON.stringify(await read()),{cause:error});});
 const wreck=await page.evaluate(()=>{
  const g=(window as any).__game,p=g.police(),prop=p.roadblockWrecks[0],pos=prop.position;
  const fire=g.weapons().fires.active.find((f:any)=>Math.hypot(f.position.x-pos.x,f.position.y+pos.z,f.position.z-pos.y)<.1);
  return {barriers:p.roadblockBarriers.length,fire:fire&&{generations:fire.generations,range:fire.removalDistance,strength:fire.strength}};
 });
 expect(wreck).toMatchObject({barriers:0,fire:{generations:2,range:92,strength:1}});
 await page.evaluate(()=>{
  const g=(window as any).__game,p=g.police(),z=g.groundAt(2839,1873,60);
  p.fleet.gangCarModel=()=>undefined;p.fleet.riotRoadblockFallback=()=>undefined;
  const rolls=[.2,.8,.8,.5,.8,.8];p.random=()=>rolls.shift()??.8;
  p.registerScriptRoadblock({x:2835,y:-1873,z},{x:2843,y:-1873,z},true);
 });
 const readFallback=()=>page.evaluate(()=>{
  const g=(window as any).__game,p=g.police(),unit=p.units.find((u:any)=>u.car.wrecked&&u.mission==='roadblock');
  if(!unit)return null;
  const fire=g.weapons().fires.fireOn(unit.car);
  return {barriers:p.roadblockBarriers.length,lawModel:unit.car.lawEnforcer,
   fire:fire&&{generations:fire.generations,range:fire.removalDistance},officers:g.pedestrians().people.filter((ped:any)=>ped.officer&&ped.crew?.unit===unit).length,
   queued:unit.roadblockGuards,position:unit.car.car.body.translation(),player:g.state().player.position,error:p.error};
 });
 await expect.poll(readFallback,{timeout:6000,intervals:[100]}).toMatchObject({barriers:0,lawModel:true,fire:{generations:2,range:92},officers:2})
  .catch(async error=>{throw new Error(JSON.stringify(await readFallback()),{cause:error});});
 expect(errors).toEqual([]);
});
