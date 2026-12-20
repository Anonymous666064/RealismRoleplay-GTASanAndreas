import {test,expect} from '@playwright/test';
import {endStoryMission} from './freeRoam';

test('Grove Street fills with popcycle-typed street peds and cars in the live world',async({page})=>{
 test.setTimeout(180000);
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:90000});
 await endStoryMission(page);
 await page.evaluate(()=>(window as any).__game.missionForProfiling().runtime.world.setPedCoordinates(1,2494,-1678,-100));
 const state=()=>page.evaluate(()=>(window as any).__game.state());
 await expect.poll(async()=>{
  const s=await state();
  return s.player.grounded&&!s.terrainHold&&Math.hypot(s.player.position.x-2494,s.player.position.z-1678)<2;
 }).toBe(true);
 await expect.poll(async()=>(await state()).pedestrians.people.filter((p:any)=>!p.officer).length,{timeout:60000}).toBeGreaterThanOrEqual(4);
 await expect.poll(async()=>(await state()).pedestrians.people.some((p:any)=>p.gang===1&&/^fam[123]$/i.test(p.model)),
  {timeout:60000}).toBe(true);
 const s=await state();
 expect(s.pedestrians.error).toBeNull();
 expect(s.fleet.cars.length).toBeGreaterThan(0);
 await page.keyboard.down('KeyW');
 try{await expect.poll(async()=>{
  const p=(await state()).player.position;
  return Math.hypot(p.x-s.player.position.x,p.z-s.player.position.z);
 }).toBeGreaterThan(1);}finally{await page.keyboard.up('KeyW');}
 await expect.poll(async()=>new Set((await state()).pedestrians.roster).size,{timeout:35000}).toBeGreaterThanOrEqual(5);
 const clocks=()=>page.evaluate(()=>{
  const g=(window as any).__game,crowd=g.pedestrians();
  return {game:g.gameTimeMs(),civilian:crowd.roster.timer,gang:crowd.gangRoster.timer};
 });
 const expectFrozen=async()=>{
  const before=await clocks();
  await expect.poll(async()=>(await clocks()).game).toBeGreaterThan(before.game+250);
  expect(await clocks()).toMatchObject({civilian:before.civilian,gang:before.gang});
 };
 await page.evaluate(()=>{(window as any).__game.missionForProfiling().runtime.game.disableStreaming=true;});
 try{await expectFrozen();}finally{
  await page.evaluate(()=>{(window as any).__game.missionForProfiling().runtime.game.disableStreaming=false;});
 }
 await page.evaluate(()=>{
  const g=(window as any).__game,render=g.render(),p=g.sim.player.position,c=render.camera.position.clone();
  render.fixedCamera={position:c.clone().set(p.x,p.y+85,p.z),target:()=>c.clone().set(p.x,p.y,p.z-.1)};
 });
 try{
  await expect.poll(async()=>(await state()).camera.position[1]).toBeGreaterThan(80);
  await expectFrozen();
 }finally{await page.evaluate(()=>{(window as any).__game.render().fixedCamera=undefined;});}
 const before=await clocks();
 await expect.poll(async()=>(await clocks()).gang).not.toBe(before.gang);
 await page.evaluate(()=>{
  const crowd=(window as any).__game.pedestrians();
  crowd.pendingVehicleModels=()=>6;
 });
 try{await expectFrozen();}finally{
  await page.evaluate(()=>{
   const g=(window as any).__game;
   g.pedestrians().pendingVehicleModels=()=>g.fleet().pendingVehicleModels();
  });
 }
 const afterPressure=await clocks();
 await expect.poll(async()=>(await clocks()).civilian).not.toBe(afterPressure.civilian);
 const retention=await page.evaluate(async()=>{
  const g=(window as any).__game,crowd=g.pedestrians();
  const probe=(distance:number)=>new Promise<{retained:boolean;grace:number}>((resolve,reject)=>{
   const q=g.sim.player.position;
   const started=crowd.spawnParkedDriver('MALE01',{x:q.x+distance,y:q.y,z:q.z},0,undefined,undefined,(ped:any)=>{
    if(!ped){reject(new Error('Could not publish the pedestrian fixture'));return;}
    const onScreen=crowd.onScreen;crowd.onScreen=(candidate:unknown)=>candidate===ped?false:onScreen.call(crowd,candidate);
    const now=g.gameTimeMs();
    try{
     crowd.update(now,0);
     resolve({retained:crowd.people.includes(ped),grace:ped.neededUntil-now/1000});
    }catch(error){reject(error);}finally{crowd.onScreen=onScreen;}
   });
   if(!started)reject(new Error('Could not start the pedestrian fixture'));
  });
  return {far:await probe(35),near:await probe(10)};
 });
 expect(retention.far.retained).toBe(false);
 expect(retention.near.retained).toBe(true);
 expect(retention.near.grace).toBeCloseTo(4,8);
});

test('a walking civilian watches an Infernus only after a movable prop clears the view',async({page})=>{
  test.setTimeout(90000);
  await page.goto('/');
  await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
  await endStoryMission(page);
  await page.evaluate(()=>(window as any).__game.missionForProfiling().runtime.world.setPedCoordinates(1,2494,-1678,-100));
  await page.waitForFunction(()=>{
   const s=(window as any).__game.state();return s.player.grounded&&!s.terrainHold&&Math.abs(s.player.position.x-2494)<2&&s.pedestrians?.ready;
  });
  const setup=await page.evaluate(async()=>{
   const g=(window as any).__game,crowd=g.pedestrians(),p=g.sim.player.position;
   const position={x:p.x+4,y:p.y,z:p.z};
   const car=await g.fleet().spawnScriptCar(411,{...position,z:position.z+4},0);
   if(!car||car.assets.handling.values.monetaryValue<=40000)throw new Error('Expected a high-value Infernus');
   car.canBeDamaged=false;
   const ped=await crowd.spawnScripted('wmyri',position,0);
   if(!ped)throw new Error('Could not spawn the civilian fixture');
   ped.target={address:{area:-1,node:0},position:[position.x,-position.z-18,position.y],width:0};
   const walkSpeed=ped.walkSpeed;ped.walkSpeed=0;
   const prop=g.missionForProfiling().runtime.game.objects.create('cardboardbox',{x:position.x,y:-position.z-1.35,z:position.y+.75},{external:false,missionCleanup:false});
   return {id:ped.id,prop:prop.handle,walkSpeed};
  });
  await page.waitForFunction(prop=>(window as any).__game.scriptObjectViews().bodyOf(prop)?.isKinematic()===true,setup.prop);
  const scanAt=await page.evaluate(id=>{
   const crowd=(window as any).__game.pedestrians(),ped=crowd.people.find((p:any)=>p.id===id);
   const q=ped.actor.player.position;
   crowd.applyOrder(ped,{kind:'lookAtPoint',x:q.x-4,y:-q.z,z:q.y+1,seconds:30});
   return crowd.elapsed;
  },setup.id);
  const watcher=()=>page.evaluate(id=>{
   const g=(window as any).__game,crowd=g.pedestrians(),p=crowd.people.find((ped:any)=>ped.id===id);
   const q=p.actor.player.position,v=p.vehicleScanner?.entities.find((c:any)=>c?.modelId===411);
   const t=v?.car.body.translation(),from={...q,y:q.y+1};
   return p&&{car:p.admiredVehicle?.vehicle.modelId??null,blend:p.look?.blend??0,lookingAtCar:!!p.look&&p.look===p.admiredVehicle?.look,gait:p.gait,z:p.actor.player.position.z,
    scanAt:p.standardScanAt??0,scannedCar:!!v,
    clear:t&&crowd.wanderSightClear(from,t,Math.hypot(t.x-from.x,t.y-from.y,t.z-from.z))};
  },setup.id);
  await expect.poll(async()=>{
   const p=await watcher();
   return p.scannedCar&&p.scanAt>scanAt+.1;
  }).toBe(true);
  expect(await watcher()).toMatchObject({car:null,clear:false});
  await expect.poll(async()=>(await watcher()).blend).toBeGreaterThan(.75);
  await page.evaluate(prop=>(window as any).__game.missionForProfiling().runtime.game.objects.remove(prop),setup.prop);
  await expect.poll(watcher).toMatchObject({car:411,clear:true,lookingAtCar:true});
  await page.evaluate(({id,walkSpeed})=>{
   (window as any).__game.pedestrians().people.find((p:any)=>p.id===id).walkSpeed=walkSpeed;
  },setup);
  await expect.poll(async()=>(await watcher())?.blend).toBeGreaterThan(.25);
  await expect.poll(async()=>(await watcher())?.gait).toBeLessThan(.1);
  const stopped=await watcher();
  await expect.poll(async()=>(await watcher())?.car,{timeout:12000}).toBeNull();
  await expect.poll(async()=>Math.abs((await watcher()).z-stopped.z)).toBeGreaterThan(.5);
});

test('a wanderer avoids the player group near its next path point',async({page})=>{
   test.setTimeout(90000);
   await page.goto('/');
   await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
   await endStoryMission(page);
   await page.evaluate(()=>(window as any).__game.missionForProfiling().runtime.world.setPedCoordinates(1,2494,-1678,-100));
   await page.waitForFunction(()=>{
    const s=(window as any).__game.state();return s.player.grounded&&!s.terrainHold&&Math.abs(s.player.position.x-2494)<2&&s.pedestrians?.ready;
   });
   const follower=await page.evaluate(()=>{
    const g=(window as any).__game,p=g.sim.player.position;
    return g.missionForProfiling().peds.create(8,'fam1',{x:p.x-3,y:-p.z,z:p.y});
   });
   await page.waitForFunction(h=>!!(window as any).__game.missionForProfiling().peds.entity(h),follower,{timeout:15000});
   const {id,z}=await page.evaluate(follower=>{
    const g=(window as any).__game,crowd=g.pedestrians(),m=g.missionForProfiling(),p=g.sim.player.position;
    m.adapterRef.setGroupMember(m.adapterRef.getPlayerGroup(0),follower);
    const at={x:p.x,y:p.y,z:p.z-3};
    return crowd.spawnScripted('wmyri',at,0,false,4).then((ped:any)=>{
     if(!ped)throw new Error('Could not spawn the civilian fixture');
     ped.target={address:{area:-1,node:0},position:[at.x,-at.z-4.5,at.y],width:0};
     ped.scriptWanders=true;ped.order=undefined;
     return {id:ped.id,z:at.z};
    });
   },follower);
   const observer=()=>page.evaluate(id=>{
    const p=(window as any).__game.pedestrians().people.find((ped:any)=>ped.id===id);
    return {event:p.event?.type,safe:p.fleePlayer?.safe,z:p.actor.player.position.z,sprinting:p.gait>p.runSpeed,origin:p.fleePlayer?.tracked?.origin};
   },id);
   await expect.poll(observer,{timeout:8000}).toMatchObject({event:37,safe:60,sprinting:true,origin:{z:expect.closeTo(z+3,1)}});
   await expect.poll(async()=>(await observer()).z).toBeLessThan(z-.8);
   const start=(await observer()).origin;
   await page.keyboard.down('KeyW');
   try{
    await expect.poll(async()=>{
     const {origin}=await observer();
     return origin?Math.hypot(origin.x-start.x,origin.y-start.y,origin.z-start.z):0;
    },{timeout:8000}).toBeGreaterThanOrEqual(1);
   }finally{await page.keyboard.up('KeyW');}
});

test('a stalled sidewalk detour waits and drops its target when that pedestrian is removed',async({page})=>{
 test.setTimeout(90000);
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await endStoryMission(page);
 await page.evaluate(()=>(window as any).__game.missionForProfiling().runtime.world.setPedCoordinates(1,2494,-1678,-100));
 await page.waitForFunction(()=>{
  const s=(window as any).__game.state();return s.player.grounded&&!s.terrainHold&&Math.abs(s.player.position.x-2494)<2&&s.pedestrians?.ready;
 });
 const ids=await page.evaluate(async()=>{
  const g=(window as any).__game,crowd=g.pedestrians(),p=g.sim.player.position;
  const at={x:p.x+3,y:p.y,z:p.z};
  const blocker=await crowd.spawnScripted('wmyri',{...at,z:at.z+2},0,false,4);
  const walker=await crowd.spawnScripted('wmyri',at,0,false,4);
  if(!walker||!blocker)throw new Error('Could not spawn the sidewalk fixtures');
  blocker.frozen=true;
  walker.target={address:{area:-1,node:0},position:[at.x,-at.z-8,at.y],width:0};
  walker.scriptWanders=true;walker.order=undefined;walker.standardScanAt=Infinity;walker.attractScan=Infinity;
  walker.avoid={ped:blocker,detour:{x:at.x+2,z:at.z+2},time:0,stand:0};
  walker.stuck={x:at.x,z:at.z,seconds:1.1};
  return {walker:walker.id,blocker:blocker.id};
 });
 await page.waitForFunction(({walker,blocker})=>{
  const crowd=(window as any).__game.pedestrians(),p=crowd.people.find((ped:any)=>ped.id===walker);
  if(p?.avoid?.ped.id!==blocker||p.avoid.stand<=0)return false;
  crowd.removeScripted(p.avoid.ped);
  return true;
 },ids);
 await page.waitForFunction(({walker,blocker})=>{
  const crowd=(window as any).__game.pedestrians(),p=crowd.people.find((ped:any)=>ped.id===walker);
  return p&&p.avoid?.ped.id!==blocker&&!crowd.people.some((ped:any)=>ped.id===blocker)&&p.scratch===0;
 },ids);
});

test('friendly pavement wanderers stop and take turns chatting',async({page})=>{
  test.setTimeout(90000);
  await page.goto('/');
  await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
  await endStoryMission(page);
  await page.evaluate(()=>(window as any).__game.missionForProfiling().runtime.world.setPedCoordinates(1,2494,-1678,-100));
  await page.waitForFunction(()=>{
   const s=(window as any).__game.state();return s.player.grounded&&!s.terrainHold&&Math.abs(s.player.position.x-2494)<2&&s.pedestrians?.ready;
  });
  const ids=await page.evaluate(async()=>{
   const g=(window as any).__game,crowd=g.pedestrians(),p=g.sim.player.position;
   let pair:{x:number;y:number;z:number}[]|undefined;
   for(let d=3;d<20&&!pair;d++)for(let x=-d;x<=d&&!pair;x++)for(let z=-d;z<=d&&!pair;z++){
    if(Math.max(Math.abs(x),Math.abs(z))!==d)continue;
    const a=g.surfaceAt(p.x+x,p.z+z,p.y+2),b=g.surfaceAt(p.x+x,p.z+z+1.6,p.y+2);
    if(a&&b&&[4,5].includes(a.material)&&[4,5].includes(b.material)&&Math.abs(a.y-b.y)<.1)
     pair=[{x:p.x+x,y:a.y,z:p.z+z},{x:p.x+x,y:b.y,z:p.z+z+1.6}];
   }
   if(!pair)throw new Error('No pair of pavement positions near the player');
   const people=await Promise.all(pair.map((at,i)=>crowd.spawnScripted('wmyri',at,i*Math.PI,false,4)));
   return people.map((ped,i)=>{
    if(!ped)throw new Error('Could not spawn the chat fixture');
    const at=pair![i];
    ped.target={address:{area:-1,node:0},position:[at.x,-at.z+(i?15:-15),at.y],width:0};
    ped.scriptWanders=true;ped.order=undefined;
    return ped.id;
   });
  });
  const pair=()=>page.evaluate(ids=>{
   const crowd=(window as any).__game.pedestrians();
   return ids.map(id=>{
    const p=crowd.people.find((ped:any)=>ped.id===id),o=p.order;
    return {partner:o?.ambient?o.partner.id:null,lead:o?.task?.lead??null,clip:p.view.reactionName??null};
   });
  },ids);
  await expect.poll(async()=>(await pair()).map(p=>p.partner),{timeout:8000}).toEqual([ids[1],ids[0]]);
  const lead=(await pair()).findIndex(p=>p.lead);
  expect(lead).toBeGreaterThanOrEqual(0);
  await expect.poll(async()=>(await pair())[lead].clip,{timeout:10000}).toBe('idle_chat');
  await expect.poll(async()=>(await pair())[1-lead].clip,{timeout:11000}).toBe('idle_chat');
  await page.evaluate(id=>{
   const crowd=(window as any).__game.pedestrians(),ped=crowd.people.find((p:any)=>p.id===id);
   crowd.fleeFromPlayer(ped,60);
  },ids[lead]);
  await expect.poll(async()=>(await pair()).map(p=>[p.partner,p.clip==='idle_chat'])).toEqual([[null,false],[null,false]]);
});
