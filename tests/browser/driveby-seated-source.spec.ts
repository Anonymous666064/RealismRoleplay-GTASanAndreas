import {test,expect} from '@playwright/test';
import {writeFileSync} from 'node:fs';
import {endStoryMission,stageGroveStreet} from './freeRoam';

for(const [response,title] of [
 [911,'a mounted NPC hit names its attacker after the damaged rider gets out'],
 [927,'a seated witness can make its driver flee by car'],
 [726,'a seated witness with FleeScene pursues the attacker instead of cruising'],
 [729,'a seated witness with KillPed pursues the attacker'],
] as const)test(title,async({page})=>{
 const errors:string[]=[];
 page.on('pageerror',error=>errors.push(error.message));
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click();
 await endStoryMission(page);
 await stageGroveStreet(page);
 const cars=await page.evaluate(()=>{
  const g=(window as any).__game,m=g.missionForProfiling(),p=g.sim.player.position;
  return [8,17].map(dz=>m.vehicles.create(492,{x:p.x,y:-p.z+dz,z:p.y+1},0));
 });
 await page.waitForFunction(cars=>cars.every(car=>(window as any).__game.missionForProfiling().vehicles.entity(car)?.car.body.isEnabled()),cars);
 const peds=await page.evaluate(cars=>{
  const m=(window as any).__game.missionForProfiling(),w=m.runtime.world;
  for(const car of cars)w.freezeVehiclePosition(car,true);
  return {victim:m.peds.createInCar(4,'MALE01',cars[0],'driver'),witness:m.peds.createInCar(4,'MALE01',cars[0],0),attacker:m.peds.createInCar(7,'MALE01',cars[1],0)};
 },cars);
 await page.waitForFunction(({victim,attacker})=>{
  const g=(window as any).__game,m=g.missionForProfiling(),rider=m.peds.entity(victim);
  return !!rider&&!!m.peds.entity(attacker)&&g.weapons().seatedPeds().some((seat:any)=>seat.rider===rider&&seat.head);
 },peds);
 const result=await page.evaluate(async({peds,cars,response})=>{
  const g=(window as any).__game,m=g.missionForProfiling(),w=g.weapons(),world=m.runtime.world;
  const {victim,witness,attacker}=peds,rider=m.peds.entity(victim),shooter=m.peds.entity(attacker),other=m.peds.entity(witness),own=m.vehicles.entity(cars[1]);
  world.setPedSuffersCriticalHits(victim,false);
  const target=w.seatedPeds().find((seat:any)=>seat.rider===rider),head={...target.head,y:target.head.y+.1};
  const directions=Array.from({length:8},(_,i)=>({x:Math.cos(i*Math.PI/4),y:0,z:Math.sin(i*Math.PI/4)}));
  const contact=directions.map(direction=>{
   const from={x:head.x-direction.x*6,y:head.y,z:head.z-direction.z*6};
   const shot=w.npcBulletLine(from,direction,20,own.car.body);
   return g.pedestrians().seatedShot(from,direction,20,own,shot?.collider.parent(),{distance:shot?.timeOfImpact??20,tyre:false,shooter});
  }).find(hit=>hit?.victim===rider);
  if(!contact)throw Error('No clear hit on the mission driver.');
  const before=rider.health;
  other.decisionMaker=4;other.armour=40;
  const group=world.createGroup();world.setGroupLeader(group,attacker);world.setGroupMember(group,witness);
  contact.hit(5,28);
  const grouped=world.getCharHighestPriorityEvent(witness);
  world.removeGroup(group);
  contact.hit(30,28);
  const result={before,health:rider.health,source:world.pedLastDamagedBy(victim)?.ped,weapon:world.pedLastWeaponDamage(victim),
   grouped,witness:{event:world.getCharHighestPriorityEvent(witness),health:other.health,armour:other.armour}};
  const defaultDecision=m.decisionMaker.bind(m);
  m.decisionMaker=(slot:number)=>slot===99?new Map([[9,[{task:response,chances:[100,100,100,100],inVehicle:true,onFoot:false}]]]):defaultDecision(slot);
  other.decisionMaker=99;
  contact.hit(5,28);
  const at=m.vehicles.positionOf(cars[0]);
  const drive=m.world.scriptVehicleAutopilotFields(other.car);
  if(response===911)world.warpPedFromCarToCoord(victim,at.x+3,at.y,at.z);
  return {...result,drive};
 },{peds,cars,response});
 expect(result.health).toBeLessThan(result.before);
 expect(result).toMatchObject({source:peds.attacker,weapon:28,grouped:0,witness:{event:9,health:100,armour:40}});
 if(response!==911){
  expect(result.drive).toEqual({cruiseSpeed:40,drivingStyle:3});
  if(response!==927){
   const start=await page.evaluate(([car,source])=>{
    const m=(window as any).__game.missionForProfiling(),at=m.vehicles.entity(car).car.body.translation();
    const body=m.vehicles.entity(source).car.body,goal={x:at.x,y:at.y,z:at.z-30};
    body.setTranslation(goal,true);
    body.setNextKinematicTranslation(goal);
    m.runtime.world.freezeVehiclePosition(car,false);
    return {x:at.x,z:at.z};
   },cars);
   await expect.poll(()=>page.evaluate(({car,start})=>{
    const m=(window as any).__game.missionForProfiling(),c=m.vehicles.entity(car),at=c.car.body.translation();
    return Math.hypot(at.x-start.x,at.z-start.z);
   },{car:cars[0],start})).toBeGreaterThan(.5);
  }
  await page.evaluate(({ped,car})=>{
   const m=(window as any).__game.missionForProfiling(),at=m.vehicles.positionOf(car);
   m.runtime.world.warpPedFromCarToCoord(ped,at.x+3,at.y,at.z);
  },{ped:peds.witness,car:cars[0]});
  await expect.poll(()=>page.evaluate(car=>{
   const m=(window as any).__game.missionForProfiling();
   return m.world.scriptVehicleAutopilotFields(m.vehicles.entity(car)).cruiseSpeed??null;
  },cars[0])).not.toBe(40);
  expect(errors).toEqual([]);
  return;
 }
 await expect.poll(()=>page.evaluate(({victim})=>{
  const m=(window as any).__game.missionForProfiling(),w=m.runtime.world;
  if(!m.peds.entity(victim)?.actor)return null;
  return {source:w.pedLastDamagedBy(victim)?.ped,weapon:w.pedLastWeaponDamage(victim)};
 },peds)).toEqual({source:peds.attacker,weapon:28});
 await expect.poll(()=>page.evaluate(({witness,attacker})=>{
  const g=(window as any).__game,m=g.missionForProfiling(),ped=m.peds.entity(witness);
  if(!ped?.actor)return null;
  const flee=ped.fleePlayer?.tracked,at=ped.actor.player.position;
  const tracked=flee?.position(),source=m.peds.entity(attacker).car.body.translation();
  return {safe:ped.fleePlayer?.safe,health:ped.health,armour:ped.armour,
   tracking:!!tracked&&Math.hypot(tracked.x-source.x,tracked.z-source.z)<.01,
   ran:flee!==undefined&&Math.hypot(at.x-flee.start.x,at.z-flee.start.z)>1};
 },peds)).toEqual({safe:60,health:100,armour:40,tracking:true,ran:true});
 expect(errors).toEqual([]);
});

test('a passenger witnesses an accepted NPC hit on CJ without taking the wound',async({page})=>{
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click();
 await endStoryMission(page);
 const car=await page.evaluate(()=>{
  const g=(window as any).__game,m=g.missionForProfiling(),p=g.sim.player.position;
  return m.vehicles.create(492,{x:p.x+8,y:-p.z,z:p.y+1},0);
 });
 await page.waitForFunction(car=>(window as any).__game.missionForProfiling().vehicles.entity(car)?.body.isEnabled(),car);
 const witness=await page.evaluate(car=>{
  const g=(window as any).__game,m=g.missionForProfiling(),world=m.runtime.world;
  world.freezeVehiclePosition(car,true);
  world.warpPedIntoCar(1,car);
  return m.peds.createInCar(4,'MALE01',car,0);
 },car);
 await page.waitForFunction(witness=>{
  const g=(window as any).__game;
  return !g.sim.playerCollider.isEnabled()&&!!g.missionForProfiling().peds.entity(witness);
 },witness);
 const result=await page.evaluate(({car,witness})=>{
  const g=(window as any).__game,m=g.missionForProfiling(),world=m.runtime.world,w=g.weapons(),vehicle=m.vehicles.entity(car);
  const other=m.peds.entity(witness);other.decisionMaker=4;other.armour=40;
  // Sweep through the driver's head-height band; use the real seated collision and damage callback.
  const p=g.sim.player.position;
  let contact;
  for(let y=p.y;y<=p.y+2&&!contact;y+=.05)for(let i=0;i<8&&!contact;i++){
   const direction={x:Math.cos(i*Math.PI/4),y:0,z:Math.sin(i*Math.PI/4)};
   const from={x:p.x-direction.x*6,y,z:p.z-direction.z*6};
   const shot=w.npcBulletLine(from,direction,20);
   const hit=g.pedestrians().seatedShot(from,direction,20,undefined,shot?.collider.parent(),
    {distance:shot?.timeOfImpact??20,tyre:false,shooter:{pedType:'GANG1'}});
   if(hit?.victim===g.sim.player)contact=hit;
  }
  if(!contact||!vehicle.occupied)throw Error('No mounted hit on CJ');
  g.sim.playerCanBeDamaged=false;
  contact.hit(5,28);
  const rejected=world.getCharHighestPriorityEvent(witness);
  g.sim.playerCanBeDamaged=true;
  const before=g.sim.player.health;
  const accepted=contact.hit(5,28);
  return {rejected,accepted,playerHurt:g.sim.player.health<before,event:world.getCharHighestPriorityEvent(witness),health:other.health,armour:other.armour};
 },{car,witness});
 expect(result).toEqual({rejected:0,accepted:'hit',playerHurt:true,event:9,health:100,armour:40});
});

test('scripted drive-by keeps its ped type when hitting an ambient gang driver',async({page})=>{
 test.setTimeout(240000);const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:90000});await endStoryMission(page);await page.waitForFunction(()=>{const g=(window as any).__game;return g?.state().player.grounded&&g.driveby()?.snapshot().ready&&g.weapons().fx?.effects;},undefined,{timeout:60000});
 const handles=await page.evaluate(()=>{const g=(window as any).__game,m=g.missionForProfiling(),p=g.sim.player.position;g.sim.playerCanBeDamaged=false;return [12,20].map(dx=>m.vehicles.create(492,{x:p.x+dx,y:-p.z,z:p.y+.7},0));});
 await page.waitForFunction(hs=>hs.every(h=>!!(window as any).__game.missionForProfiling().vehicles.entity(h)),handles,{timeout:45000});
 const shooter=await page.evaluate(hs=>{const g=(window as any).__game,m=g.missionForProfiling(),target=m.vehicles.entity(hs[0]);if(!g.driveby().adoptAttackCar(target,0))throw Error('No native gang crew');const p=g.sim.player.position;g.placeFleetCar(`handle:${target.car.body.handle}`,p.x+12,p.y+.7,p.z,0);m.runtime.world.freezeVehiclePosition(hs[0],true);m.runtime.world.freezeVehiclePosition(hs[1],true);return m.peds.createInCar(7,'MALE01',hs[1],0);},handles);
 await page.waitForFunction(({handles,shooter})=>{const g=(window as any).__game,m=g.missionForProfiling();return !!m.peds.entity(shooter)&&g.weapons().seatedPeds().some((t:any)=>t.car===m.vehicles.entity(handles[0])&&t.seat===0&&t.head&&Math.hypot(t.head.x-t.car.car.body.translation().x,t.head.z-t.car.car.body.translation().z)<6);},{handles,shooter},{timeout:45000});
 await page.evaluate(h=>(window as any).__game.missionForProfiling().runtime.world.givePedWeapon(h,28,30000),shooter);
 await page.evaluate(({handles,shooter})=>{const g=(window as any).__game,m=g.missionForProfiling(),w=g.weapons(),car=m.vehicles.entity(handles[0]),source=m.vehicles.entity(handles[1]),target=w.seatedPeds().find((t:any)=>t.car===car&&t.seat===0),head={...target.head,y:target.head.y+.1};
  const ray=Array.from({length:8},(_,i)=>({x:Math.cos(i*Math.PI/4),y:0,z:Math.sin(i*Math.PI/4)})).map(d=>({d,from:{x:head.x-d.x*6,y:head.y,z:head.z-d.z*6}})).find(r=>{const hit=w.npcBulletLine(r.from,r.d,20,source.car.body),seat=w.seatedHit(r.from,r.d,20,hit?.collider.parent(),source);return seat?.target.car===car&&seat.target.seat===0;});if(!ray)throw Error('No gang driver head ray');
  g.placeFleetCar(`handle:${source.car.body.handle}`,ray.from.x-1,ray.from.y-.75,ray.from.z,0);const unit=g.driveby().units.find((u:any)=>u.car===car);unit.driverHealth=5000;g.__drivebySource={head,car,unit,shooter:m.peds.entity(shooter),events:[],traces:[]};const oldLine=w.npcBulletLine;g.__drivebySource.oldLine=oldLine;w.npcBulletLine=function(...args:any[]){const hit=oldLine.apply(this,args);if(args[3]?.handle===source.car.body.handle){Math.random=g.__drivebySource.random;const seat=w.seatedHit(args[0],args[1],args[2],hit?.collider.parent(),source);g.__drivebySource.traces.push({from:{...args[0]},direction:{...args[1]},body:hit?.collider.parent()?.handle,expected:car.car.body.handle,seat:seat&&{kind:seat.target.kind,seat:seat.target.seat},head:w.seatedPeds().find((t:any)=>t.car===car&&t.seat===0)?.head});}return hit;};const old=w.onPedBulletHit;g.__drivebySource.oldAudio=old;w.onPedBulletHit=(...args:any[])=>{g.__drivebySource.events.push({health:unit.driverHealth});old?.(...args);};
 },{handles,shooter});
 const results:any[]=[];
 // Center native dispersion draws for each tested round; the trace hook restores randomness immediately.
 for(const pedType of ['GANG1','GANG2']){
  await page.evaluate(pedType=>{const g=(window as any).__game,m=g.missionForProfiling(),s=g.__drivebySource;s.shooter.pedType=pedType;s.events.length=0;s.traces.length=0;s.random=Math.random;Math.random=()=>.5;m.runtime.world.givePedScriptedTask(m.peds.handleOf(s.shooter),{kind:'driveBy',targetPed:-1,targetVehicle:-1,x:s.head.x,y:-s.head.z,z:s.head.y,radius:100,type:8,rightHandCarSeat:true,fireRate:100},0x0713);},pedType);
  await page.waitForFunction(()=>{const g=(window as any).__game,s=g.__drivebySource;if(!s.shooter.driveBy?.shots)return false;s.lastShots=s.shooter.driveBy.shots;s.shooter.driveBy=undefined;return true;},undefined,{timeout:15000,polling:50});
  results.push(await page.evaluate(()=>{const s=(window as any).__game.__drivebySource;return {type:s.shooter.pedType,health:s.unit.driverHealth,shots:s.lastShots,events:[...s.events],traces:[...s.traces]};}));
 }
 await page.evaluate(({handles,shooter})=>{const g=(window as any).__game,m=g.missionForProfiling();Math.random=g.__drivebySource.random;g.weapons().onPedBulletHit=g.__drivebySource.oldAudio;g.weapons().npcBulletLine=g.__drivebySource.oldLine;m.runtime.world.deletePed(shooter);handles.forEach(h=>m.runtime.world.deleteVehicle(h));},{handles,shooter});
 writeFileSync('artifacts/driveby-seated-source.json',JSON.stringify({results,errors},null,2));for(const r of results){expect(r.traces).toHaveLength(1);expect(r.traces[0].body).toBe(r.traces[0].expected);expect(r.traces[0].seat).toEqual({kind:'driveby',seat:0});}expect(results[0]).toMatchObject({type:'GANG1',health:5000,events:[]});expect(results[0].shots).toBeGreaterThan(0);expect(results[1].health).toBe(0);expect(results[1].events.length).toBeGreaterThan(0);expect(errors).toEqual([]);
});
