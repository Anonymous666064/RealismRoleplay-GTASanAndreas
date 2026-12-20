import {test,expect} from '@playwright/test';
import {writeFileSync} from 'node:fs';
import {endStoryMission,stageGroveStreet} from './freeRoam';
import {TASK} from '../../src/ped/nativeDecisionMaker';

test('a gang passenger who sees the driver hit leaves the crew and flees unwounded',async({page})=>{
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click();
 await endStoryMission(page);
 await stageGroveStreet(page);
 await page.waitForFunction(()=>(window as any).__game.driveby()?.snapshot().ready);
 const handle=await page.evaluate(()=>{
  const g=(window as any).__game,m=g.missionForProfiling(),p=g.sim.player.position;
  return m.vehicles.create(492,{x:p.x,y:-p.z+8,z:p.y+.7},0);
 });
 await page.waitForFunction(handle=>!!(window as any).__game.missionForProfiling().vehicles.entity(handle),handle);
 expect(await page.evaluate(({handle,task})=>{
  const g=(window as any).__game,m=g.missionForProfiling(),car=m.vehicles.entity(handle),gang=g.driveby();
  m.runtime.world.freezeVehiclePosition(handle,true);
  if(!gang.adoptAttackCar(car,0))throw Error('Missing gang crew');
  const unit=gang.units.find((u:any)=>u.car===car);
  unit.shooterHealth=73;
  const defaultDecision=m.decisionMaker.bind(m);
  m.decisionMaker=(slot:number)=>slot===0?new Map([[9,[{task,chances:[100,100,100,100],inVehicle:true,onFoot:false}]]]):defaultDecision(slot);
  const target=g.weapons().seatedPeds().find((t:any)=>t.car===car&&t.kind==='driveby'&&t.seat===0);
  if(!target)throw Error('Missing gang driver target');
  const result=g.weapons().onSeatedShot(target,20,22,3);
  g.__gangWitnessExit={car,unit};
  return {result,driver:unit.driverHealth,passenger:unit.shooterHealth,gone:unit.shooterGone,firing:unit.shooter.gunState.active};
 },{handle,task:TASK.smartFleeEntity})).toEqual({result:'hit',driver:80,passenger:73,gone:true,firing:false});
 await expect.poll(()=>page.evaluate(()=>{
  const g=(window as any).__game,{car,unit}=g.__gangWitnessExit;
  const ped=g.pedestrians().people.find((p:any)=>p.modelRef===unit.shooter.model&&p.lastVehicle===car);
  if(!ped?.fleePlayer?.tracked)return null;
  const p=ped.actor.player.position,start=ped.fleePlayer.tracked.start;
  return {health:ped.health,safe:ped.fleePlayer.safe,ran:Math.hypot(p.x-start.x,p.z-start.z)>1};
 }),{timeout:10000}).toEqual({health:73,safe:60,ran:true});
});

for(const borrowed of [true,false])test(`an ambient driver flees an attack on their passenger (${borrowed?'borrowed':'unborrowed'})`,async({page})=>{
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click();
 await endStoryMission(page);
 const handles=await page.waitForFunction(borrowed=>{
  const g=(window as any).__game,m=g.missionForProfiling();
  const d=g.traffic()?.drivers.find((d:any)=>g.traffic().damageResponseDriver(d.car)?.canRespond&&d.car.autopilot&&d.car.scriptPassengerCapacity>0&&
   (borrowed||g.pedestrians()?.pedModelStats(g.traffic().driverOf(d.car).model)?.decisionMaker!==undefined));
  if(!d||!g.pedestrians()?.snapshot().ready)return;
  const p=g.sim.player.position,car=d.car;
  g.placeFleetCar(`handle:${car.body.handle}`,p.x+8,p.y+.7,p.z,0);
  const vehicle=m.vehicles.handleFor(car,car.modelId),w=m.runtime.world;
  w.freezeVehiclePosition(vehicle,true);
  const driver=borrowed?w.vehicleDriver(vehicle):null;
  if(driver!==null&&driver<0)throw Error('Ambient driver is not available to scripts');
  const rider=driver===null?undefined:m.peds.entity(driver);
  d.health=82;d.armour=30;
  const decisionSlot=rider?99:g.pedestrians().pedModelStats(g.traffic().driverOf(car).model).decisionMaker;
  const defaultDecision=m.decisionMaker.bind(m);
  m.decisionMaker=(slot:number)=>slot===decisionSlot?new Map([[9,[{task:911,chances:[100,100,100,100],inVehicle:true,onFoot:false}]]]):defaultDecision(slot);
  if(rider)rider.decisionMaker=99;
  return {vehicle,driver,passenger:m.peds.createInCar(4,'MALE01',vehicle,0)};
 },borrowed,{timeout:45000}).then(handle=>handle.jsonValue());
 const {driver,passenger,vehicle}=handles!;
 await page.waitForFunction(passenger=>{
  const g=(window as any).__game,m=g.missionForProfiling();
  const rider=m.peds.entity(passenger);
  return !!rider&&g.weapons().seatedPeds().some((seat:any)=>seat.rider===rider&&seat.head);
 },passenger);
 const observed=await page.evaluate(({driver,passenger,vehicle})=>{
  const g=(window as any).__game,m=g.missionForProfiling(),w=m.runtime.world,car=m.vehicles.entity(vehicle);
  const victim=m.peds.entity(passenger),ref=driver===null?undefined:m.peds.entity(driver);
  w.setPedSuffersCriticalHits(passenger,false);
  const target=g.weapons().seatedPeds().find((t:any)=>t.rider===victim&&t.head);
  g.weapons().onSeatedShot(target,5,28,3,'ped',5);
  return {event:driver===null?null:w.getCharHighestPriorityEvent(driver),left:car.driverOut,victimHurt:victim.health<100,health:ref?.health,armour:ref?.armour};
 },{driver,passenger,vehicle});
 expect(observed).toEqual({event:borrowed?9:null,left:true,victimHurt:true,health:borrowed?82:undefined,armour:borrowed?30:undefined});
 await expect.poll(()=>page.evaluate(({driver,vehicle})=>{
  const g=(window as any).__game,m=g.missionForProfiling(),car=m.vehicles.entity(vehicle);
  const ped=driver===null?g.pedestrians().scanPeds.find((p:any)=>p.lastVehicle===car):m.peds.entity(driver);
  if(!ped?.actor)return null;
  const at=ped.fleePlayer?.tracked?.position(),p=g.sim.player.position;
  return {health:ped.health,armour:ped.armour,safe:ped.fleePlayer?.safe,tracksPlayer:at?.x===p.x&&at?.z===p.z};
 },{driver,vehicle})).toEqual({health:82,armour:30,safe:60,tracksPlayer:true});
});

for(const hitDriver of [false,true])test(`an ambient driver pursues the NPC who hits ${hitDriver?'the driver':'their passenger'}, then resumes traffic`,async({page})=>{
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click();
 await endStoryMission(page);
 const handles=await page.waitForFunction(()=>{
  const g=(window as any).__game,m=g.missionForProfiling(),w=m.runtime.world;
  const d=g.traffic()?.drivers.find((d:any)=>g.traffic().damageResponseDriver(d.car)?.canRespond&&d.car.autopilot&&d.car.scriptPassengerCapacity>0);
  if(!d||!g.pedestrians()?.snapshot().ready)return;
  const x=2510,z=1680,y=g.groundAt(x,z,30),sourceY=g.groundAt(x,z-30,30);
  if(y===null||sourceY===null)return;
  const car=d.car,vehicle=m.vehicles.handleFor(car,car.modelId);
  g.placeFleetCar(`handle:${car.body.handle}`,x,y+.7,z,0);
  w.freezeVehiclePosition(vehicle,true);
  const driver=w.vehicleDriver(vehicle),rider=m.peds.entity(driver);
  if(!rider)throw Error('Ambient driver is not available to scripts');
  rider.health=82;rider.armour=30;rider.decisionMaker=99;
  w.setPedRelationship(driver,4,7);
  const base=m.decisionMaker.bind(m);
  m.decisionMaker=(slot:number)=>slot===99?new Map([[9,[{task:726,chances:[0,100,0,0],inVehicle:true,onFoot:false}]]]):base(slot);
  return {vehicle,driver,passenger:m.peds.createInCar(4,'MALE01',vehicle,0),attacker:m.peds.create(7,'MALE01',{x,y:-z+30,z:sourceY})};
 },undefined,{timeout:45000}).then(handle=>handle.jsonValue());
 await page.waitForFunction(({vehicle,passenger,attacker})=>{
  const g=(window as any).__game,m=g.missionForProfiling(),rider=m.peds.entity(passenger);
  const car=m.vehicles.entity(vehicle);
  const seats=g.weapons().seatedPeds();
  return !!rider&&!!m.peds.entity(attacker)?.actor&&seats.some((seat:any)=>seat.rider===rider&&seat.head)&&
   seats.some((seat:any)=>seat.kind==='traffic'&&seat.car===car&&seat.head);
 },handles!);
 const observed=await page.evaluate(({vehicle,driver,passenger,attacker,hitDriver})=>{
  const g=(window as any).__game,m=g.missionForProfiling(),w=m.runtime.world,weapons=g.weapons(),car=m.vehicles.entity(vehicle);
  const victim=m.peds.entity(passenger),ref=m.peds.entity(driver),shooter=m.peds.entity(attacker);
  w.setPedSuffersCriticalHits(hitDriver?driver:passenger,false);
  const target=weapons.seatedPeds().find((t:any)=>t.head&&(hitDriver?t.car===car&&t.kind==='traffic':t.rider===victim));
  const {head}=target;
  const identity=hitDriver?`traffic:${car.body.handle}:0`:victim;
  let contact;
  for(let i=0;i<8&&!contact;i++){
   const direction={x:Math.cos(i*Math.PI/4),y:0,z:Math.sin(i*Math.PI/4)};
   const from={x:head.x-direction.x*6,y:head.y+.1,z:head.z-direction.z*6};
   const hit=weapons.npcBulletLine(from,direction,20);
   const seat=g.pedestrians().seatedShot(from,direction,20,undefined,hit?.collider.parent(),{distance:hit?.timeOfImpact??20,tyre:false,shooter});
   if(seat?.victim===identity)contact=seat;
  }
  if(!contact||contact.hit(5,28)!=='hit')throw Error('No accepted hit on the intended seat');
  const at=car.body.translation();
  w.freezeVehiclePosition(vehicle,false);
  return {event:w.getCharHighestPriorityEvent(driver),health:ref.health,armour:ref.armour,source:w.pedLastDamagedBy(driver)?.ped,
   drive:m.world.scriptVehicleAutopilotFields(car),z:at.z};
 },{...handles!,hitDriver});
 expect(observed).toMatchObject({event:9,health:82,drive:{cruiseSpeed:40,drivingStyle:3}});
 if(hitDriver){
  expect(observed.armour).toBeLessThan(30);
  expect(observed.source).toBe(handles!.attacker);
 }else expect(observed.armour).toBe(30);
 await expect.poll(()=>page.evaluate(({vehicle,z})=>{
  const car=(window as any).__game.missionForProfiling().vehicles.entity(vehicle);
  return z-car.body.translation().z;
 },{vehicle:handles!.vehicle,z:observed.z})).toBeGreaterThan(.5);
 await page.evaluate(attacker=>(window as any).__game.missionForProfiling().runtime.world.deletePed(attacker),handles!.attacker);
 await expect.poll(()=>page.evaluate(({vehicle,driver})=>{
  const g=(window as any).__game,m=g.missionForProfiling(),car=m.vehicles.entity(vehicle);
  return {ownsSeat:m.runtime.world.vehicleDriver(vehicle)===driver,driving:!!car.autopilot,
   pursuing:m.world.scriptVehicleAutopilotFields(car).drivingStyle===3};
 },handles!)).toEqual({ownsSeat:true,driving:true,pursuing:false});
});

test('NPC muzzle and mounted hits reach ambient seats while cop friendly fire preserves its contact',async({page})=>{
 test.setTimeout(420000);const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:90000});await endStoryMission(page);await page.waitForFunction(()=>{const g=(window as any).__game;return g?.state().player.grounded&&g.pedestrians()?.snapshot().ready&&g.driveby()?.snapshot().ready&&g.emergency()?.snapshot().ready&&g.weapons().fx?.effects;},undefined,{timeout:60000});await page.evaluate(()=>{const g=(window as any).__game;g.sim.playerCanBeDamaged=false;g.missionForProfiling().runtime.game.allowEmergencyServices=false;});const results:any[]=[];
 for(const kind of ['traffic','police','driveby','emergency']){
  if(kind==='traffic')await page.waitForFunction(()=>{const g=(window as any).__game,d=g.traffic().drivers.find((d:any)=>!d.gone&&!d.dead&&!d.dying&&!d.fled&&!d.raged&&!d.car.occupied&&!d.car.driverOut&&!d.car.wrecked&&d.car.autopilot&&g.weapons().seatedPeds().some((t:any)=>t.car===d.car&&t.head));if(!d)return false;g.__npcAmbientCar=d.car;g.__npcAmbientUnit=d;return true;},undefined,{timeout:60000});
  if(kind==='police')await page.evaluate(async()=>{const g=(window as any).__game,p=g.sim.player.position;g.police().canSpawn=()=>true;const car=await g.police().spawnPatrol({x:p.x+12,y:g.groundAt(p.x+12,p.z,p.y+3),z:p.z},0);if(!car)throw Error('No native patrol car');g.__npcAmbientCar=car;g.__npcAmbientUnit=g.police().units.find((u:any)=>u.car===car);});
  if(kind==='driveby'){
   const handle=await page.evaluate(()=>{const g=(window as any).__game,p=g.sim.player.position;return g.missionForProfiling().vehicles.create(492,{x:p.x+12,y:-p.z,z:p.y+.7},0);});await page.waitForFunction(h=>!!(window as any).__game.missionForProfiling().vehicles.entity(h),handle,{timeout:45000});await page.evaluate(h=>{const g=(window as any).__game,car=g.missionForProfiling().vehicles.entity(h);if(!g.driveby().adoptAttackCar(car,0))throw Error('No native gang crew');g.__npcAmbientCar=car;g.__npcAmbientUnit=g.driveby().units.find((u:any)=>u.car===car);},handle);
  }
  if(kind==='emergency'){
   const ask=()=>page.evaluate(()=>{const g=(window as any).__game,p=g.sim.player.position;g.missionForProfiling().adapterRef.createEmergencyServicesVehicle(407,p.x+500,-p.z,p.y);});await ask();let asked=Date.now();await expect.poll(async()=>{const ready=await page.evaluate(()=>{const g=(window as any).__game,u=g.emergency().trucks.find((u:any)=>!u.car.disposed);if(!u)return false;g.__npcAmbientCar=u.car;g.__npcAmbientUnit=u;return true;});if(!ready&&Date.now()-asked>8000){asked=Date.now();await ask();}return ready;},{timeout:90000,intervals:[500]}).toBe(true);
  }
  await page.evaluate(kind=>{const g=(window as any).__game,car=g.__npcAmbientCar,p=g.sim.player.position,m=g.missionForProfiling(),u=g.__npcAmbientUnit;g.placeFleetCar(`handle:${car.car.body.handle}`,p.x+12,p.y+.7,p.z,0);g.__npcAmbientHandle=m.vehicles.handleFor(car,car.modelId);m.runtime.world.freezeVehiclePosition(g.__npcAmbientHandle,true);if(kind==='traffic')u.health=5000;else if(kind==='police')u.seatHealth[0]=5000;else if(kind==='driveby')u.driverHealth=5000;else g.emergency().vitals(u,0).health=5000;},kind);
  await page.waitForFunction(kind=>{const g=(window as any).__game,car=g.__npcAmbientCar,p=car.car.body.translation();return g.weapons().seatedPeds().some((t:any)=>t.car===car&&t.kind===kind&&t.seat===0&&t.head&&Math.hypot(t.head.x-p.x,t.head.z-p.z)<6);},kind,{timeout:45000});
  const witness=await page.evaluate(kind=>{
   const g=(window as any).__game,m=g.missionForProfiling(),car=g.__npcAmbientCar;
   if(kind==='driveby')g.driveby().dragPassenger(car);
   if(kind==='emergency')g.emergency().dragPassenger(car);
   return m.peds.createInCar(4,'MALE01',g.__npcAmbientHandle,0);
  },kind);
  await page.waitForFunction(h=>!!(window as any).__game.missionForProfiling().peds.entity(h),witness);
  const result=await page.evaluate(async ({kind,witness})=>{
   const g=(window as any).__game,w=g.weapons(),crowd=g.pedestrians(),car=g.__npcAmbientCar,u=g.__npcAmbientUnit,m=g.missionForProfiling(),s=m.runtime.game.stats,snapshot=()=>Object.fromEntries([120,121,176,68].map(id=>[id,s.get(id)])),health=()=>kind==='traffic'?u.health:kind==='police'?u.seatHealth[0]:kind==='driveby'?u.driverHealth:g.emergency().vitals(u,0).health,target=w.seatedPeds().find((t:any)=>t.car===car&&t.seat===0),head={...target.head,y:target.head.y+.1};
   const rider=m.peds.entity(witness);rider.decisionMaker=4;rider.armour=40;
   const rays=Array.from({length:8},(_,i)=>({x:Math.cos(i*Math.PI/4),z:Math.sin(i*Math.PI/4)})).map(axis=>({source:{x:head.x-axis.x*6,y:head.y,z:head.z-axis.z*6},direction:{x:axis.x,y:0,z:axis.z}})),ray=rays.find(line=>{const hit=w.npcBulletLine(line.source,line.direction,20,g.sim.playerBody),seat=w.seatedHit(line.source,line.direction,20,hit?.collider.parent(),g.sim.playerBody);return seat?.target.car===car&&seat.target.seat===0;});if(!ray)throw Error(`No ${kind} ambient head line`);
   const first=w.npcBulletLine(ray.source,ray.direction,20,g.sim.playerBody),probe=crowd.seatedShot(ray.source,ray.direction,20,{handle:-9999},first?.collider.parent(),{distance:first?.timeOfImpact??20,tyre:false}),again=crowd.seatedShot(ray.source,ray.direction,20,{handle:-9999},first?.collider.parent(),{distance:first?.timeOfImpact??20,tyre:false});if(!probe||probe.victim===undefined)throw Error(`No ${kind} NPC seat contact`);const stable=probe.victim===again?.victim;
   const id=await crowd.spawnOfficer('lapd1',22,{x:ray.source.x,y:ray.source.y-1.6,z:ray.source.z},0),cop=crowd.people.find((p:any)=>p.id===id);if(!cop?.weapon)throw Error('No native officer muzzle');cop.mission=true;cop.gunAccuracy=100;
   const dep='/tests/fixtures/native-render-dependencies.ts',{RAPIER}=await import(/* @vite-ignore */ dep),mounted='/tests/fixtures/fireNpcMountedAt.ts',{fireNpcMountedAt}=await import(/* @vite-ignore */ mounted),fx=w.fx.effects,oldBlood=fx.blood,oldAudio=w.onPedBulletHit,oldShot=crowd.onShot,oldSeat=crowd.seatedShot,blood:any[]=[],audio:any[]=[],contacts:any[]=[];let shots=0;fx.blood=function(...args:any[]){blood.push({count:args[2],health:health()});return oldBlood.apply(this,args);};w.onPedBulletHit=(...args:any[])=>{audio.push(args);oldAudio?.(...args);};crowd.onShot=(...args:any[])=>{if(args[4]?.id===`ped:${cop.id}`)shots++;oldShot?.(...args);};crowd.seatedShot=(...args:any[])=>{const contact=oldSeat?.(...args);if(contact?.victim===probe.victim)contacts.push({type:args[5]?.shooter?.pedType,id:args[5]?.shooter?.id});return contact;};
   try{const before=snapshot(),carHealth=car.health,aim={...target.head,y:target.head.y+.1},eye={...cop.actor.player.position,y:cop.actor.player.position.y+1.6};for(let i=0;i<180&&shots===0;i++)crowd.stepPedGun(cop,cop.weapon,eye,aim,[car],1/30,true);const gun={shots,contacts:[...contacts],blood:[...blood],audio:audio.length,health:health(),stats:snapshot(),carDamage:carHealth-car.health};crowd.removeScripted(cop);let vehicle;
    const blocked=kind==='police'?m.runtime.world.getCharHighestPriorityEvent(witness):undefined;
    if(kind==='police'){
     w.onSeatedShot(target,5,22,3,'ped',5);
     blood.length=0;audio.length=0;const fired=fireNpcMountedAt(g,ray.source,ray.direction,RAPIER);vehicle={fired,health:health(),blood:[...blood],audio:audio.length,stats:snapshot(),carDamage:carHealth-car.health};
    }
    const observed={event:m.runtime.world.getCharHighestPriorityEvent(witness),health:rider.health,armour:rider.armour,blocked};
    const after=snapshot();w.onSeatedShot(target,1000,22,9,'remote',25);w.onSeatedShot(target,1000,22,9,'remote',25);g.police().law.setLevel(0);return {kind,pedType:target.pedType,stable,before,gun,vehicle,after,repeated:snapshot(),health:health(),observed};
   }finally{fx.blood=oldBlood;w.onPedBulletHit=oldAudio;crowd.onShot=oldShot;crowd.seatedShot=oldSeat;if(crowd.people.includes(cop))crowd.removeScripted(cop);}
  },{kind,witness});results.push(result);writeFileSync('artifacts/npc-ambient-seats-progress.json',JSON.stringify({results},null,2));await page.evaluate(()=>(window as any).__game.missionForProfiling().runtime.world.deleteVehicle((window as any).__game.__npcAmbientHandle));
 }
 for(const r of results)expect(r.observed,r.kind).toEqual({event:9,health:100,armour:40,...(r.kind==='police'?{blocked:0}:{})});
 writeFileSync('artifacts/npc-ambient-seats.json',JSON.stringify({results,errors},null,2));for(const r of results){expect(r.stable).toBe(true);expect(r.gun.shots).toBe(1);expect(r.gun.contacts.some((c:any)=>c.type==='COP')).toBe(true);expect(r.gun.carDamage).toBe(0);if(r.kind==='police'){expect(r.pedType).toBe('COP');expect(r.gun.health).toBe(5000);expect(r.gun.blood).toEqual([]);expect(r.gun.audio).toBe(0);expect(r.gun.stats).toEqual(r.before);expect(r.vehicle).toMatchObject({fired:true,health:0,blood:[{count:32,health:0}],audio:1,carDamage:0});}else{expect(r.gun.health).toBe(0);expect(r.gun.blood).toEqual([{count:32,health:0}]);expect(r.gun.audio).toBe(1);}expect(r.health).toBe(0);expect(r.after[120]-r.before[120]).toBe(1);for(const id of [121,176,68])expect(r.after[id]).toBe(r.before[id]);expect(r.repeated).toEqual(r.after);}expect(errors).toEqual([]);
});
