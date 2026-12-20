import {test,expect} from '@playwright/test';
import {endStoryMission} from './freeRoam';

test('an attractor spawn pass on the Grove Street porch steps plays and loops the seat clips',async({page})=>{
 test.setTimeout(180000);const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:90000});
 const state=()=>page.evaluate(()=>(window as any).__game.state());
 await expect.poll(async()=>(await state()).player.grounded).toBe(true);
 await endStoryMission(page);
 await expect.poll(async()=>(await state()).pedestrians.people.some((p:any)=>!p.officer&&p.health>0),{timeout:60000}).toBe(true);
 // The visible position puts both the steps and the house's more distant origin within the spawn query.
 await page.evaluate(()=>{const g=(window as any).__game;g.placePlayer(2512,12.5,1694);g.turnPlayer(Math.PI);});
 const isSeatedOnSteps=(p:any)=>p.attract?.type===9&&['sit','idle'].includes(p.attract.phase);
 await page.waitForFunction(()=>{
  const crowd=(window as any).__game.pedestrians(),focus=crowd.sim.worldFocus;
  return !crowd.busy&&crowd.spawnAttractorsNear(focus.x,-focus.z,50.5,focus.y).some((a:any)=>
   a.type===9&&crowd.attractorSpawnInBand({x:a.position[0],y:a.position[2],z:-a.position[1]}));
 },undefined,{timeout:20000});
 // Stage an eligible slot, not the pedestrian: random civilian and driver assignments can consume every eligible slot.
 const offer=await page.evaluate(async()=>{
  const game=(window as any).__game,crowd=game.pedestrians();
  crowd.removeAllRandomPeds();
  const refs=crowd.populationModelReferences(),model=['bmydj','bmyst','bmost','bfyst'].find(name=>
   !refs.get(name)&&crowd.roster.acceptable(name)&&crowd.catalog.hasModel(name)&&crowd.catalog.onFoot(name)&&
   /^CIV/i.test(crowd.catalog.pedModelStats(name).pedType??''));
  if(!model)throw new Error('No unused Grove Street civilian model for the step fixture');
  crowd.roster.slots.fill(undefined);
  crowd.roster.slots[0]=model;
  crowd.nextCheck=game.gameTimeMs()+1500;
  const spawned=await crowd.spawnAtAttractor(crowd.sim.worldFocus);
  return {spawned,model,attempt:crowd.snapshot().attractorTry,near:game.attractorsNear(60)};
 });
 expect(offer.spawned,`${offer.model}: ${JSON.stringify(offer.attempt)}`).toBe(true);
 await expect.poll(async()=>(await state()).pedestrians.people.some(isSeatedOnSteps)).toBe(true);
 const seatedState=await state();
 const sitter=seatedState.pedestrians.people.find(isSeatedOnSteps);
 // Steps sit on the attractors block's Stepsit clips, not the bench's SEAT clips.
 expect(sitter.reaction).toMatch(/^stepsit_(in|loop|out)$/);
 // The ped sits on the effect point: within a unit of the placed attractor it registered with.
 const at=offer.near.find((a:any)=>a.key===sitter.attract.key);
 expect(at).toBeDefined();
 expect(Math.hypot(sitter.position.x-at.position[0],sitter.position.z+at.position[1])).toBeLessThan(1);
 expect(seatedState.pedestrians.attractors).toBeGreaterThanOrEqual(1);
 await expect.poll(()=>page.evaluate(id=>{
  const p=(window as any).__game.pedestrians().people.find((p:any)=>p.id===id);
  return p?.attract?.phase==='idle'&&p.look?.blendMs===750&&(p.look?.blend??0)>0;
 },sitter.id),{timeout:12000}).toBe(true);
 await expect.poll(()=>page.evaluate(id=>{
  const p=(window as any).__game.pedestrians().people.find((p:any)=>p.id===id);
  return p?.attract?.phase==='idle'&&p.view.reactionName==='stepsit_loop'&&p.view.reactionPlayedOut&&p.view.reactionProgress<.9;
 },sitter.id),{timeout:12000}).toBe(true);
 const phaseAfterBreak=await page.evaluate(id=>{
  const crowd=(window as any).__game.pedestrians(),p=crowd.people.find((p:any)=>p.id===id);
  if(p?.attract?.phase!=='idle')throw new Error('Sitter left before the break fixture');
  let rolls=0;
  crowd.trySeatLook(p,()=>rolls++===0?0:.99);
  const glanceHeight=p.lookAt.y-p.actor.player.position.y;
  const queue=crowd.attractorQueues.get(p.attract.key);
  queue.effect.objectOwner={broken:true};
  crowd.stepAttractor(p,0);
  return {phase:p.attract.phase,clip:p.view.reactionName,registered:queue.peds.includes(id),glanceHeight};
 },sitter.id);
 expect(phaseAfterBreak).toEqual({phase:'up',clip:'stepsit_out',registered:true,glanceHeight:1});
 await expect.poll(()=>page.evaluate(({id,key})=>{
  const crowd=(window as any).__game.pedestrians();
  return crowd.attractorQueues.get(key)?.peds.includes(id)??false;
 },{id:sitter.id,key:sitter.attract.key}),{timeout:10000}).toBe(false);
 expect(errors).toEqual([]);
});

for(const mode of ['normal','locked','interrupted','contended','outOfRange','pullAway'] as const)test({
 normal:'a bus-stop user boards through the passenger door of a stopped bus and credits a fare',
 locked:'a bus-stop user finishes the fare task without opening a locked passenger door',
 interrupted:'a bus-stop user abandons boarding when the bus is removed',
 contended:'two bus-stop users share the passenger door without boarding at the same time',
 outOfRange:'a bus-stop user releases the slot when the bus leaves the 3D approach range',
 pullAway:'a boarding bus-stop user falls when the bus pulls away and finishes the fare task after getting up',
}[mode],async({page})=>{
 test.setTimeout(150000);
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:90000});
 await endStoryMission(page);
 await page.waitForFunction(()=>(window as any).__game.state().pedestrians?.ready,undefined,{timeout:60000});
 const handle=await page.evaluate(async()=>{
  const g=(window as any).__game,fleet=g.fleet();
  const x=2481,z=1666,y=g.groundAt(x,z,40);
  const bus=await fleet.spawnScriptCar(431,{x,y,z},0);
  if(!bus)throw new Error('Could not spawn the bus');
  return bus.body.handle as number;
 });
 if(mode==='normal'){
  await page.locator('canvas.world').focus();
  await page.evaluate(handle=>{
   const g=(window as any).__game,bus=g.fleet().carByBody(handle),at=bus.body.translation(),h=bus.heading();
   const x=at.x+Math.cos(h)*2.6,z=at.z-Math.sin(h)*2.6;
   g.placePlayer(x,g.groundAt(x,z,40)+.05,z);
  },handle);
  await expect.poll(()=>page.evaluate(()=>(window as any).__game.state().player.grounded)).toBe(true);
  await page.keyboard.press('KeyF');
  await expect.poll(()=>page.evaluate(handle=>{
   const g=(window as any).__game,entry=g.carEntry();
   return entry.phase==='seated'&&entry.car?.body.handle===handle?'seated':JSON.stringify(g.state().carEntry);
  },handle),{timeout:15000}).toBe('seated');
 }
 const setup=await page.evaluate(async({mode,handle})=>{
  const g=(window as any).__game,crowd=g.pedestrians(),bus=g.fleet().carByBody(handle);
  const {AttractorQueue}=await import(/* @vite-ignore */ '/src/simulation/nativeAttractors.ts' as string);
  const door=crowd.busPassengerDoor(bus);
  if(!door)throw new Error('Bus has no passenger approach point');
  const startX=door.x+1.5,startY=g.groundAt(startX,door.z,40)+.05;
  const p=await crowd.spawnScripted('bmycr',{x:startX,y:startY,z:door.z},0);
  if(!p)throw new Error('Could not stage the bus-stop pedestrian');
  p.order=undefined;
  p.collisionWait=undefined; // This fixture already resolved the loaded street floor.
  const stop='browser-bus-stop',queue=new AttractorQueue({key:stop,type:2,position:[door.x,-door.z,door.y],queueDir:[1,0,0],useDir:[1,0,0],forwardDir:[1,0,0]});
  crowd.attractorQueues.set(stop,queue);queue.register(p.id);
  crowd.beginAttractor(p,stop,2,0);
  const vehicleSource=crowd.scanVehicles;
  p.vehicleScanner=undefined;
  crowd.scanVehicles=()=>[];
  crowd.stepPedScanners([]);
  crowd.stepBusStop(p,0,[bus]);
  const unscanned={usingStop:!!p.attract,registered:crowd.attractorQueues.has(stop),onFoot:crowd.people.includes(p),fares:g.sim.busFaresCollected};
  queue.register(p.id);crowd.attractorQueues.set(stop,queue);
  crowd.beginAttractor(p,stop,2,0);
  crowd.scanVehicles=()=>[bus];
  for(let i=0;i<17;i++)crowd.stepPedScanners([]);
  crowd.scanVehicles=vehicleSource;
  bus.body.setLinvel({x:0,y:.3,z:0},true);
  crowd.stepBusStop(p,0,[bus]);
  const moving={usingStop:!!p.attract,registered:crowd.attractorQueues.has(stop),onFoot:crowd.people.includes(p),fares:g.sim.busFaresCollected};
  bus.body.setLinvel({x:0,y:0,z:0},true);
  bus.frozen=mode!=='pullAway';
  bus.locked=mode==='locked';
  if(mode==='locked'){
   const openDoor=bus.openDoor.bind(bus);
   bus.openDoor=(door:number,ratio:number)=>{
    if(door===3&&ratio>0)throw new Error('The locked bus door opened during NPC entry');
    return openDoor(door,ratio);
   };
  }
  queue.register(p.id);crowd.attractorQueues.set(stop,queue);
  crowd.beginAttractor(p,stop,2,0);
  if(mode!=='normal')crowd.playerRidesBus=(car:unknown)=>car===bus;
  if(mode==='normal'||mode==='locked'){
   bus.alarmArmed=true;
   const onDoorSound=crowd.onDoorSound;
   const doorSounds:number[]=[];
   crowd.onDoorSound=(source:typeof p,level:number,origin:{x:number;y:number;z:number})=>{
    if(source===p)doorSounds.push(level);
    onDoorSound?.(source,level,origin);
   };
   const step=crowd.stepBusStop.bind(crowd),entry=g.carEntry();
   const seatTaken=entry.scriptPassengerSeatTaken;
   // Leave seat 0 occupied so the native first-free rule must take seat 1.
   entry.scriptPassengerSeatTaken=(car:unknown,seat:number)=>car===bus&&seat===0||seatTaken(car,seat);
   crowd.stepBusStop=(rider:typeof p,...args:unknown[])=>{
    const result=step(rider,...args);
    if(rider===p&&p.attract?.bus?.boarding?.finishing&&!g.__busFinish){
     g.__busFinish={seat:crowd.busSeatTaken(bus,1),sharedSeat:entry.passengerSeatTaken(bus,2),
      collision:p.collider.isEnabled(),visible:p.view.root.visible,pendingRemoval:crowd.people.includes(p),alarm:bus.alarm,doorSounds:[...doorSounds]};
     crowd.onDoorSound=onDoorSound;
    }
    return result;
   };
  }
  let playerDoor;
  if(mode==='normal'){
   const entry=g.carEntry();
   const saved={car:entry.car,phase:entry.phase,side:entry.side};
   try{
    crowd.placeOnGround(p,door.x+.15,door.z+.15,door.y);
    entry.car=bus;entry.phase='getOut';entry.side='right';
    crowd.stepBusStop(p,0,[bus]);
    const waits=!!p.attract?.bus?.waitingForDoor&&!p.attract.bus.boarding;
    entry.side='left';
    crowd.stepBusStop(p,0,[bus]);
    playerDoor={waits,boardsWhenOnlyLeftBusy:!!p.attract?.bus?.boarding};
   }finally{Object.assign(entry,saved);}
  }
  let range;
  if(mode==='outOfRange'){
   crowd.stepBusStop(p,0,[bus]);
   const approached=p.attract?.bus?.car===bus&&!p.attract.bus.boarding;
   const position=bus.body.translation(),originY=p.actor.player.position.y+1;
   bus.body.setTranslation({...position,y:originY+51},true);
   crowd.stepBusStop(p,0,[bus]);
   range={approached,usingStop:!!p.attract,registered:crowd.attractorQueues.has(stop),
    onFoot:crowd.people.includes(p),fare:g.sim.busFaresCollected-unscanned.fares};
  }
  let otherId:number|undefined;
  if(mode==='contended'){
   const other=await crowd.spawnScripted('bmycr',{x:door.x,y:startY,z:door.z+.35},0);
   if(!other)throw new Error('Could not stage the second passenger');
   other.collisionWait=undefined;
   other.order={kind:'standStill',remaining:Infinity};
   otherId=other.id;
  }
  return {unscanned,moving,range,playerDoor,id:p.id,otherId,stop,money:g.sim.money,fares:g.sim.busFaresCollected,door,startY,busHandle:bus.body.handle};
 },{mode,handle});
 expect(setup.unscanned).toEqual({usingStop:false,registered:false,onFoot:true,fares:setup.fares});
 expect(setup.moving).toEqual({usingStop:false,registered:false,onFoot:true,fares:setup.fares});
 if(mode==='normal')expect(setup.playerDoor).toEqual({waits:true,boardsWhenOnlyLeftBusy:true});
 if(mode==='outOfRange'){
  expect(setup.range).toEqual({approached:true,usingStop:false,registered:false,onFoot:true,fare:0});
  return;
 }
 if(mode==='locked'){
  await expect.poll(()=>page.evaluate(({id,stop,fares,money,busHandle})=>{
   const g=(window as any).__game,crowd=g.pedestrians(),bus=g.fleet().carByBody(busHandle);
   return {onFoot:crowd.people.some((p:any)=>p.id===id),queued:crowd.attractorQueues.has(stop),
    doorBusy:crowd.busDoorInUse(bus),door:bus.doors[3].ratio,fare:g.sim.busFaresCollected-fares,cash:g.sim.money-money,
    finish:g.__busFinish&&{seat:g.__busFinish.seat,sharedSeat:g.__busFinish.sharedSeat,collision:g.__busFinish.collision,
     alarm:g.__busFinish.alarm,doorSounds:g.__busFinish.doorSounds}};
  },setup),{timeout:12000}).toEqual({onFoot:false,queued:false,doorBusy:false,door:0,fare:5,cash:0,
   finish:{seat:false,sharedSeat:false,collision:true,alarm:0,doorSounds:[]}});
  expect(errors).toEqual([]);
  return;
 }
 await expect.poll(()=>page.evaluate(id=>{
  const p=(window as any).__game.pedestrians().people.find((p:any)=>p.id===id),entry=p?.attract?.bus?.boarding;
  return entry?.phase==='open'?entry.clips.open?.key?.toLowerCase():undefined;
 },setup.id),{intervals:[40,60,100],timeout:12000}).toBe('bus_open_rhs');
 if(mode==='pullAway'){
  const fallen=await page.evaluate(({id,fares})=>{
   const g=(window as any).__game,crowd=g.pedestrians(),p=crowd.people.find((p:any)=>p.id===id);
   const bus=p?.attract?.bus?.car;
   if(!bus||p.attract.bus.boarding?.phase!=='open')throw new Error('Passenger was not opening the door');
   bus.body.setLinvel({x:5.1,y:0,z:0},true);
   crowd.stepBusStop(p,2,[bus]);
   bus.body.setLinvel({x:0,y:0,z:0},true);
   return {phase:p.attract?.bus?.boarding?.phase,clip:p.fallClip,down:p.down>2,
    doorBusy:crowd.busDoorInUse(bus),fare:g.sim.busFaresCollected-fares};
  },setup);
  expect(fallen).toEqual({phase:'falling',clip:'ko_spin_r',down:true,doorBusy:false,fare:0});
  await expect.poll(()=>page.evaluate(({id,stop,fares})=>{
   const g=(window as any).__game,crowd=g.pedestrians();
   return {onFoot:crowd.people.some((p:any)=>p.id===id),queued:crowd.attractorQueues.has(stop),fare:g.sim.busFaresCollected-fares};
  },setup),{timeout:12000}).toEqual({onFoot:false,queued:false,fare:5});
  expect(errors).toEqual([]);
  return;
 }
 await expect.poll(()=>page.evaluate(({id,stop,fares})=>{
  const g=(window as any).__game,crowd=g.pedestrians(),p=crowd.people.find((p:any)=>p.id===id);
  const entry=p?.attract?.bus?.boarding;
  return {clip:entry?.clips?.[entry.phase]?.key?.toLowerCase(),posed:!!p?.view.inVehiclePose,door:p?.attract?.bus?.car?.doors[3].ratio,
   queued:crowd.attractorQueues.get(stop)?.peds.includes(id)??false,fare:g.sim.busFaresCollected-fares};
 },setup),{intervals:[50,100,150],timeout:12000}).toEqual({clip:'bus_getin_rhs',posed:true,door:1,queued:true,fare:0});
 if(mode==='contended'){
  const waiting=await page.evaluate(async({id,otherId,door})=>{
   const {AttractorQueue}=await import(/* @vite-ignore */ '/src/simulation/nativeAttractors.ts' as string);
   const game=(window as any).__game,crowd=game.pedestrians(),first=crowd.people.find((p:any)=>p.id===id),other=crowd.people.find((p:any)=>p.id===otherId);
   if(!first?.attract?.bus?.boarding||!other)throw new Error('Could not stage contention during the first entry');
   const bus=first.attract.bus.car,stop='second-browser-bus-stop';
   const entry=game.carEntry(),player=game.sim.player,anchor=entry.doorPoint(bus,'right');
   if(!anchor)throw new Error('Could not resolve the player door');
   const saved={car:entry.car,phase:entry.phase,side:entry.side,waitingAtDoor:entry.waitingAtDoor,approachTime:entry.approachTime};
   const position=player.position,point=bus.worldPoint(anchor);
   let playerWaits=false;
   try{
    entry.car=bus;entry.phase='approach';entry.side='right';entry.waitingAtDoor=false;entry.approachTime=0;
    player.position={x:point.x,y:point.y-1,z:point.z};
    const controls={x:0,y:0,cameraYaw:0,jump:false,sprint:false},input={x:0,y:0,quit:false};
    entry.approach(1/60,controls,input);
    entry.approach(31,controls,input);
    playerWaits=entry.phase==='approach'&&entry.waitingAtDoor&&entry.approachTime===1/60;
   }finally{Object.assign(entry,saved);player.position=position;}
   const queue=new AttractorQueue({key:stop,type:2,position:[door.x,-door.z,door.y],queueDir:[1,0,0],useDir:[1,0,0],forwardDir:[1,0,0]});
   queue.register(other.id);crowd.attractorQueues.set(stop,queue);
   const approach=crowd.busPassengerDoor(bus);
   crowd.placeOnGround(other,approach.x+.15,approach.z+.15,approach.y);
   other.order=undefined;
   crowd.beginAttractor(other,stop,2,0);
   other.attract.bus={car:bus,remaining:30};
   crowd.stepBusStop(other,0,[bus]);
   const step=crowd.stepBusStop(other,31,[bus]);
   other.gait=other.actor.player.speed=other.runSpeed;
   crowd.beforeStep(1/60,[bus]);
   return {step,playerWaits,speed:other.actor.player.speed,waitingForDoor:!!other.attract?.bus?.waitingForDoor,
    boarding:!!other.attract?.bus?.boarding,queued:queue.peds.includes(other.id)};
  },setup);
  expect(waiting).toEqual({step:{x:0,z:0},playerWaits:true,speed:0,waitingForDoor:true,boarding:false,queued:true});
 }
 if(mode==='interrupted'){
  await page.evaluate(id=>{
   const g=(window as any).__game,p=g.pedestrians().people.find((p:any)=>p.id===id);
   if(!p?.attract?.bus?.boarding)throw new Error('Passenger was not boarding');
   g.fleet().removeVehicle(p.attract.bus.car);
  },setup.id);
  await expect.poll(()=>page.evaluate(({id,stop,fares})=>{
   const g=(window as any).__game,crowd=g.pedestrians(),p=crowd.people.find((p:any)=>p.id===id);
   return {onFoot:!!p,posed:!!p?.view.inVehiclePose,queued:crowd.attractorQueues.has(stop),fare:g.sim.busFaresCollected-fares};
  },setup)).toEqual({onFoot:true,posed:false,queued:false,fare:0});
  return;
 }
 await expect.poll(async()=>page.evaluate(({id,otherId,stop,money,fares,door,startY,busHandle})=>{
  const g=(window as any).__game,crowd=g.pedestrians();
  const p=crowd.people.find((p:any)=>p.id===id);
  return {fare:g.sim.busFaresCollected-fares,cash:g.sim.money-money,doorRatio:g.fleet().carByBody(busHandle)?.doors[3].ratio,
   waiting:crowd.attractorQueues.get(stop)?.peds.includes(id)??false,onFoot:!!p,secondOnFoot:crowd.people.some((p:any)=>p.id===otherId),
   progress:p&&{door,startY,position:p.actor.player.position,order:p.order,collisionWait:p.collisionWait,remaining:p.attract?.bus?.remaining,loiter:p.loiter,health:p.health}};
 },setup),{timeout:15000}).toEqual({fare:mode==='contended'?10:5,cash:0,doorRatio:0,waiting:false,onFoot:false,secondOnFoot:false,progress:undefined});
 if(mode==='normal'){
  const seated=await page.evaluate(handle=>{
   const g=(window as any).__game,bus=g.fleet().carByBody(handle);
   return {finish:g.__busFinish,seatReleased:!g.carEntry().passengerSeatTaken(bus,2)};
  },setup.busHandle);
  expect(seated).toEqual({finish:{seat:true,sharedSeat:true,collision:false,visible:false,pendingRemoval:true,alarm:15,
   doorSounds:expect.arrayContaining([60])},seatReleased:true});
 }
});

for(const [kind,type] of [['look',6],['shelter',4]] as const)test(`a passer-by uses an enabled live ${kind} prop effect and reacts when it breaks`,async({page})=>{
  test.setTimeout(150000);
  await page.goto('/');
  await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:90000});
  await endStoryMission(page);
  await page.waitForFunction(()=>(window as any).__game.state().pedestrians?.ready,undefined,{timeout:60000});
  const handle=await page.evaluate(()=>{
   const g=(window as any).__game,objects=g.missionForProfiling().runtime.game.objects;
   const x=2488,z=1676,y=g.groundAt(x,z,40);
   const prop=objects.create('cardboardbox',{x,y:-z,z:y},{external:false,missionCleanup:false});
   prop.usesCollision=false;prop.isStatic=true;
   return prop.handle as number;
  });
  await page.waitForFunction(h=>!!(window as any).__game.scriptObjectViews()?.groupFor(h),handle,{timeout:60000});
  const fixture=await page.evaluate(async({handle,type})=>{
   const g=(window as any).__game,crowd=g.pedestrians(),views=g.scriptObjectViews(),prop=g.missionForProfiling().runtime.game.objects.at(handle);
   const geometry=views.views.get(handle).asset.model.geometries[0];
   geometry.effects=[...(geometry.effects??[]),{type:3,position:[1.5,0,0],attractor:{type,queueDir:[1,0,0],useDir:[1,0,0],forwardDir:[1,0,0],scriptName:'',probability:100,lookProbability:0,flags:1}}];
   if(type===4)crowd.rain=()=>.2;
   const p=await crowd.spawnScripted('bmycr',{x:prop.position.x+2.2,y:prop.position.z+.05,z:-prop.position.y},0);
   if(!p)throw new Error('Could not stage the passer-by');
   p.order=undefined;
   const near=crowd.attractorsNear.bind(crowd),decide=crowd.decide;
   crowd.attractorsNear=(...args:[number,number,number])=>near(...args).filter((effect:any)=>effect.objectHandle===handle);
   crowd.decide=()=>233;
   let disabledBlocked=false;
   try{
    crowd.noticeAttractor(p);disabledBlocked=!p.attract;
    prop.enableDisabledAttractors=true;
    crowd.noticeAttractor(p);
   }finally{crowd.attractorsNear=near;crowd.decide=decide;}
   return {id:p.id,disabledBlocked,selected:p.attract?.key??null,goal:p.attract?.goal,heading:p.attract?.heading};
  },{handle,type});
  expect(fixture.disabledBlocked).toBe(true);
  expect(fixture.selected).toBe(`script-object:${handle}:attractor:0`);
  await expect.poll(()=>page.evaluate(({id,goal,heading})=>{
   const p=(window as any).__game.pedestrians().people.find((p:any)=>p.id===id);
   if(p?.attract?.phase!=='stand')return null;
   const state=p.actor.player,delta=state.heading-heading;
   return {positioned:Math.hypot(state.position.x-goal.x,state.position.z-goal.z)<.05,
    facing:Math.abs(Math.atan2(Math.sin(delta),Math.cos(delta)))<.1};
  },fixture),{timeout:10000}).toEqual({positioned:true,facing:true});
  const result=await page.evaluate(async({handle,id,type})=>{
   const g=(window as any).__game,c=g.pedestrians(),p=c.people.find((p:any)=>p.id===id);
   g.missionForProfiling().runtime.game.objects.at(handle).broken=true;
   const frame=()=>new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve())));
   await frame();
   const sheltered=!!p.attract;
   if(type===4){c.rain=()=>.199;await frame();}
   return {sheltered,left:!p.attract};
  },{handle,id:fixture.id,type});
  expect(result).toEqual({sheltered:kind==='shelter',left:true});
});
