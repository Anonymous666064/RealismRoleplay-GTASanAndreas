import {test,expect,type Page} from '@playwright/test';
import {writeFileSync} from 'node:fs';
import {endStoryMission} from './freeRoam';

type Point={x:number;y:number;z:number};
type AccidentClaim={treated:boolean;ped?:{id:number}};
const state=(page:Page)=>page.evaluate(()=>(window as any).__game.state());
const emergency=(page:Page)=>page.evaluate(()=>(window as any).__game.state().emergency);

// CCarCtrl::GenerateEmergencyServicesCar (iOS) with SA's CAccidentManager and the reversed medic tasks: two dead in the
// street bring an ambulance with its siren on; its medics get out inside 10 units of the accident, give CPR (MEDIC CPR)
// and the body gets up (ComputeReviveResponse).
test('two dead in Grove Street bring an ambulance whose medics revive one',async({page})=>{
 test.setTimeout(420000);
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:90000});
 await endStoryMission(page);
 await expect.poll(async()=>(await state(page)).player.grounded,{timeout:60000}).toBe(true);
 await expect.poll(async()=>(await emergency(page))?.ready,{timeout:60000}).toBe(true);
 // Two street peds near CJ die where they stand.
 let killed:number[]=[];
 await expect.poll(async()=>{
  killed=await page.evaluate(()=>{
   const g=(window as any).__game,s=g.state(),me=s.player.position;
   const near=s.pedestrians.people.filter((p:any)=>p.health>0&&!p.officer&&Math.hypot(p.position.x-me.x,p.position.z-me.z)<25).slice(0,2);
   if(near.length<2)return [];
   for(const p of near)g.killPed(p.id);
   return near.map((p:any)=>p.id);
  });
  return killed.length;
 },{timeout:120000,intervals:[2000]}).toBe(2);
 await expect.poll(async()=>(await emergency(page)).accidents.length,{timeout:20000}).toBeGreaterThanOrEqual(2);
 // The ambulance comes, siren on: at the next 4096 ms tick once 30 s of play have passed (LastTimeAmbulanceCreated is
 // 0 at Init). The bodies' 30 s to fading (CPopulation::ManagePed) is held here meanwhile.
 // Let the native cooldown elapse before starting the arrival budget. Headless rendering can advance only about
 // half a game second per wall second; 60 wall seconds previously ended before the first eligible dispatch tick.
 await page.waitForFunction(ids=>{const g=(window as any).__game,e=g.emergency();for(const id of ids)g.pedestrians().holdDead(id);return e.units.length>0||e.seconds*1000>e.lastAmbulanceMs+30000;},killed,{timeout:120000});
 await expect.poll(async()=>page.evaluate(ids=>{const g=(window as any).__game;for(const id of ids)g.pedestrians().holdDead(id);
  const e=g.emergency();return {units:e.units.length,seconds:e.seconds,enabled:e.enabled(),wanted:e.wanted(),outside:e.outside(),busy:e.gameLogicBusy(),level:e.level(),cars:g.fleet().cars.size,free:e.accidents.numberOfFree(),error:e.error??null};},killed).then(s=>{writeFileSync('artifacts/emergency-ambulance-dispatch.json',JSON.stringify(s,null,2));return s.units;}),{timeout:60000,intervals:[1000]}).toBeGreaterThan(0);
 const unit=(await emergency(page)).units[0];
 expect(unit.modelId).toBe(416);expect(unit.siren).toBe(true);
 // Its crew get out and one of them treats an accident.
 // The bodies' 30 s to fading (CPopulation::ManagePed) is held here until a medic starts on one, so the test does not
 // hang on how far off the ambulance was made; CTaskComplexTreatAccident resets the clock itself once he does.
 const treatment=await page.waitForFunction(ids=>{const g=(window as any).__game,e=g.state().emergency;
  const medic=e.units[0]?.medics.find((m:any)=>m.task==='treat');
  const crowd=g.pedestrians();
  if(!medic){for(const id of ids)crowd.holdDead(id);return false;}
  const body=crowd.deadPeds().find((p:any)=>p.id===medic.accident);
  const actor=crowd.people.find((p:any)=>p.id===medic.id);
  const head=crowd.people.find((p:any)=>p.id===medic.accident)?.view.headPosition();
  const tracked=actor?.trackedLook;
  return {target:medic.target,thighs:body?.treatmentPoint,origin:body?.position,head,
   keepsLastVehicle:actor?.lastVehicle===g.emergency().units[0]?.car,
   gaze:tracked?.position(),gazeRemaining:tracked?.task.endTime-crowd.clock*1000};
 },killed,{timeout:150000});
 const sample=await treatment.jsonValue();
 if(!sample||!sample.target||!sample.thighs||!sample.origin||!sample.head||!sample.gaze)throw new Error('Treatment did not expose a posed casualty and medic gaze');
 const {target,thighs,origin,head,gaze,gazeRemaining}=sample;
 const distance=(a:Point,b:Point)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);
 expect(distance(target,thighs)).toBeLessThanOrEqual(.5);
 expect(distance(target,origin)).toBeGreaterThan(.05);
 expect(sample.keepsLastVehicle).toBe(true);
 expect(distance(gaze,head)).toBeLessThan(.01);
 expect(gazeRemaining).toBeGreaterThan(4500);
 expect(gazeRemaining).toBeLessThanOrEqual(5000);
 await page.waitForFunction(()=>{
  const e=(window as any).__game.state().emergency;
  return e.units[0]?.medics.some((m:any)=>m.treatmentPhase==='cpr'&&e.accidents.some((a:any)=>a.id===m.accident&&!a.revived));
 },undefined,{timeout:20000});
 const lightHit=await page.evaluate(()=>{
  const g=(window as any).__game,crowd=g.pedestrians(),unit=g.emergency().snapshot().units[0];
  const treating=unit.medics.find((m:any)=>m.treatmentPhase==='cpr');
  const medic=crowd.people.find((p:any)=>p.id===treating?.id);
  if(!medic)throw new Error('No medic performing CPR');
  const order=medic.order,hp=medic.health;
  crowd.damageCollider(medic.collider.handle,5,{x:1,z:0},'bullet',{weapon:22,byPlayer:false});
  return {wounded:medic.health<hp,sameOrder:medic.order===order,doingCPR:medic.order?.cprInitialHealth!==undefined};
 });
 expect(lightHit).toEqual({wounded:true,sameOrder:true,doingCPR:true});
 // The camera turned to the medic at work for the record.
 await page.evaluate(()=>{const g=(window as any).__game,e=g.state().emergency,m=e.units[0].medics.find((m:any)=>m.task==='treat'),me=g.state().player.position;
  const p=g.state().pedestrians.people.find((q:any)=>q.id===m?.id)?.position??e.units[0].position;g.render().yaw=Math.atan2(p.x-me.x,p.z-me.z)+Math.PI;});
 await page.waitForTimeout(1500);
 await page.screenshot({path:'artifacts/emergency-ambulance-cpr.png'});
 // CPR ends in a revive: the accident is marked revived and the ped stands up alive.
 await expect.poll(async()=>(await emergency(page)).accidents.some((a:any)=>a.revived),{timeout:60000,intervals:[1000]}).toBe(true);
 const revived=(await emergency(page)).accidents.find((a:any)=>a.revived).id;
 await expect.poll(async()=>(await state(page)).pedestrians.people.find((p:any)=>p.id===revived)?.health,{timeout:20000}).toBe(100);
 await page.screenshot({path:'artifacts/emergency-ambulance-revived.png'});
 expect(errors).toEqual([]);
});

test('a scripted ambulance switches to road patrol without a casualty and its crew escapes a fire',async({page})=>{
 test.setTimeout(240000);
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:90000});
 await endStoryMission(page);
 await expect.poll(async()=>(await state(page)).player.grounded,{timeout:60000}).toBe(true);
 await expect.poll(async()=>(await emergency(page))?.ready,{timeout:60000}).toBe(true);
 const goal=await page.evaluate(()=>{
  const p=(window as any).__game.sim.player.position;
  return {x:p.x-20,y:-p.z,z:p.y};
 });
 await expect.poll(async()=>page.evaluate(goal=>{
  const g=(window as any).__game,e=g.emergency();
  if(e.units.length===0)g.missionForProfiling().adapterRef.createEmergencyServicesVehicle(416,goal.x,goal.y,goal.z);
  return e.snapshot().units[0]?.mission;
 },goal),{timeout:60000,intervals:[5000]}).toBe('toPoint');
 const initial=(await emergency(page)).units[0];
 expect(initial.siren).toBe(true);
 await expect.poll(async()=>(await emergency(page)).units.find((u:any)=>u.handle===initial.handle),
  {timeout:120000,intervals:[1000]}).toMatchObject({mission:'wander',drive:'cruise',siren:false});
 await page.evaluate(handle=>{
  const g=(window as any).__game,car=g.emergency().units.find((u:any)=>u.car.body.handle===handle)?.car;
  if(!car)throw new Error('Ambulance disappeared before ignition');
  g.__burningAmbulance=car;car.health=249;
 },initial.handle);
 await expect.poll(()=>page.evaluate(()=>{
  const g=(window as any).__game,car=g.__burningAmbulance;
  const medics=g.pedestrians().people.filter((p:any)=>p.lastVehicle===car&&!p.crew&&p.fleePlayer?.safe===15&&p.flee>0);
  return {out:car.driverOut,fleeing:medics.filter((p:any)=>Math.hypot(p.actor.player.position.x-p.fleePlayer.tracked.start.x,
   p.actor.player.position.z-p.fleePlayer.tracked.start.z)>2).length};
 }),{timeout:15000}).toEqual({out:true,fleeing:2});
});

test('a vehicle over a casualty makes an approaching medic move on to the next accident',async({page})=>{
 test.setTimeout(90000);
 await page.goto('/models.html');
 const result=await page.evaluate(async()=>{
  const [{WorldEmergency},{WorldFleet},{ScriptCarMissions},{VehicleAnimationLibrary},{Simulation},{loadWorldRoadMaterials},{THREE,RAPIER}]
   =await Promise.all(['/src/simulation/WorldEmergency.ts','/src/simulation/WorldFleet.ts','/src/simulation/ScriptCarMissions.ts','/src/assets/vehicleAnimations.ts',
    '/src/simulation/Simulation.ts','/src/assets/worldRoadMaterials.ts','/tests/fixtures/native-render-dependencies.ts'].map(p=>import(/* @vite-ignore */ p)));
  await RAPIER.init();
  const sim=new Simulation(),scene=new THREE.Scene(),base=new URL('/play/world/',location.href).href;
  sim.world.createCollider(RAPIER.ColliderDesc.cuboid(50,.5,50).setTranslation(2490,12,1680));
  sim.world.step();
  const fleet=new WorldFleet(sim,scene,await loadWorldRoadMaterials(base),undefined,base);
  const emergency=new WorldEmergency(sim,fleet,new VehicleAnimationLibrary(base),new ScriptCarMissions(()=>undefined),base);
  try{
   const blocker=await fleet.spawnTrafficCar(492,{x:2490,y:13,z:1680},Math.PI/4);
   if(!blocker)throw new Error('Could not spawn the car over the casualty');
   const first={x:2490,y:12.6,z:1680},second={x:2496,y:12.6,z:1680};
   const dead=[first,second].map((position,index)=>({id:index+1,position,treatmentPoint:position,mission:false,allowMedics:true,submerged:false,headless:false,fading:false}));
   const orders:{kind:string;moveState?:number;radius?:number;moveStateRadius?:number}[]=[];
   emergency.crowd={
    dead:()=>dead,exists:()=>true,orders:(_id:number,next:typeof orders)=>orders.push(...next),
    crewState:()=>({position:{x:2486,y:12.5,z:1680},alive:true,busy:true,down:false}),
   };
   const step=(obstructed:boolean,alternate=true)=>{
    const [a,b]=emergency.accidents.accidents;a.treated=true;b.revived=!alternate;b.treated=false;
    const medic:{state:string;seat:number;id:number;task?:string}={state:'foot',seat:0,id:3};
    orders.length=0;
    blocker.body.setTranslation({x:obstructed?first.x:first.x+20,y:13,z:first.z},true);
    emergency.goToAccident(medic,a);
    emergency.stepMedic({car:blocker},medic,1/60);
    return {firstStillClaimed:a.treated,secondClaimed:b.treated,task:medic.task,
     approaches:orders.map(o=>[o.moveState,o.radius,o.moveStateRadius])};
   };
   emergency.refreshAccidents();
   const clear=step(false),blocked=step(true),noAlternate=step(true,false);
   const van=await fleet.spawnTrafficCar(416,{x:2500,y:13,z:1680},0);
   if(!van)throw new Error('Could not spawn the ambulance');
   await emergency.clips.load(van.animGroup);
   const medics=[0,2].map(seat=>({seat,state:'seated',time:0,leftOnce:false,clip:undefined}));
   const unit={car:van,mission:'stop',medics};
   emergency.stepUnit(unit,1/60);
   const firstStop=medics.map(m=>m.state);
   for(const m of medics){m.state='seated';m.clip=undefined;}
   emergency.stepUnit(unit,1/60);
   unit.mission='stop';
   emergency.stepUnit(unit,1/60);
   const secondStop=medics.map(m=>m.state);
   for(const a of emergency.accidents.accidents)if(a.ped)a.treated=true;
   const resume=(partnerState:string)=>{
    emergency.driving.clear(van);
    Object.assign(unit,{mission:'crewOut'});
    Object.assign(medics[0],{state:'seated',clip:undefined});
    Object.assign(medics[1],{state:partnerState,clip:undefined});
    emergency.stepUnit(unit,1/60);
    return {unit:unit.mission,road:emergency.driving.mission(van)};
   };
   const partnerOnFoot=resume('foot'),partnerMissing=resume('gone'),partnerAboard=resume('seated');
   const accident=emergency.accidents.accidents[0];
   const missing={state:'foot',seat:0,id:3,accident,time:0};
   emergency.crowd.crewState=()=>undefined;
   emergency.stepMedic(unit,missing,1/60);
   const claimAfterRemoval=accident.treated;
   const driver=medics[0];
   Object.assign(driver,{state:'seated',clip:undefined,accident});
   accident.treated=true;
   const departed={...accident.ped,id:6};
   emergency.accidents.report(departed);
   const lost=emergency.accidents.of(departed);
   emergency.accidents.forget(departed);
   Object.assign(unit,{mission:'toAccident',accident:lost,goal:first});
   emergency.driving.gotoCoords(van,first,{cruise:30,style:2});
   van.siren=true;
   emergency.stepUnit(unit,1/60);
   const driveAfterRemoval={mission:emergency.driving.mission(van),siren:van.siren};
   emergency.units.push(unit);
   const killed=emergency.crewShot(van,0,1000);
   const claimAfterDriverDeath=accident.treated;
   emergency.units.pop();
   const treating={state:'foot',seat:0,id:4,accident,time:0,task:'treat',treatmentPhase:'heading'};
   const poseCalls:{kind:string;id:number;value:number}[]=[];
   let finishCPR:(()=>void)|undefined,revived:number|undefined;
   emergency.crowd.crewState=()=>({position:first,alive:true,busy:false,down:false});
   emergency.crowd.holdDead=()=>{};
   emergency.crowd.lookAtCasualty=(id:number,casualty:number)=>poseCalls.push({kind:'look',id,value:casualty});
   emergency.crowd.setCrewHeading=(id:number,yaw:number)=>poseCalls.push({kind:'heading',id,value:yaw});
   emergency.crowd.orders=(_id:number,next:{onClipFinished?:()=>void}[])=>{finishCPR=next[0]?.onClipFinished;};
   emergency.crowd.revive=(id:number)=>{revived=id;return true;};
   emergency.treat(treating);
   emergency.deadNow.get(accident.ped.id).facingPoint={...first,x:first.x-1};
   emergency.stepMedic(unit,treating,1/60);
   if(!finishCPR)throw new Error('Treatment did not start CPR');
   const replacement={...emergency.accidents.accidents[1].ped,id:5};
   emergency.accidents.forget(accident.ped);
   emergency.accidents.report(replacement);
   finishCPR();
   const replacementInOldSlot=emergency.accidents.accidents[0].ped===replacement;
   for(const {ped} of emergency.accidents.accidents)if(ped)emergency.accidents.forget(ped);
   const report=(id:number,p:Point)=>emergency.accidents.report({...replacement,id,position:()=>({x:p.x,y:-p.z,z:p.y})});
   const cab=van.worldPoint(van.seatPosition('driver')),center=van.body.translation();
   report(7,center);report(8,cab);
   const probeMedics=[0,2].map(seat=>({seat,state:'seated',time:0,leftOnce:false}));
   const probe={car:van,model:'laemt1',mission:'wander',medics:probeMedics};
   emergency.driverFindsAccident(probe);
   const driverTarget=emergency.accidents.accidents.find((a:AccidentClaim)=>a.treated&&a.ped)?.ped?.id;
   for(const {ped} of emergency.accidents.accidents)if(ped)emergency.accidents.forget(ped);
   const passenger=probeMedics[1],door=van.worldPoint(emergency.doorPoint(van,passenger.seat)!);
   const feet={x:door.x+1,y:door.y,z:door.z};
   report(9,door);report(10,{...feet,y:feet.y+1});
   emergency.crowd.spawnCrew=async()=>11;
   emergency.crowd.crewState=()=>({position:feet,alive:true,busy:false,down:false});
   await emergency.finishExit(probe,passenger);
   const passengerTarget=emergency.accidents.accidents.find((a:AccidentClaim)=>a.treated&&a.ped)?.ped?.id;
   report(12,feet);report(13,{...feet,y:feet.y+1});
   emergency.dealWithNext(probe,passenger);
   const alternateTarget=emergency.accidents.accidents.find((a:AccidentClaim)=>a.treated&&(a.ped?.id??0)>=12)?.ped?.id;
   return {clear,blocked,noAlternate,firstStop,secondStop,partnerOnFoot,partnerMissing,partnerAboard,claimAfterRemoval,driveAfterRemoval,killed,claimAfterDriverDeath,poseCalls,replacementRevived:revived??null,replacementInOldSlot,driverTarget,passengerTarget,alternateTarget};
  }finally{emergency.dispose();fleet.dispose();sim.dispose();}
 });
 expect(result.clear).toEqual({firstStillClaimed:true,secondClaimed:false,task:'goTo',approaches:[[6,.125,2],[4,.5,2]]});
 expect(result.blocked).toEqual({firstStillClaimed:true,secondClaimed:true,task:'goTo',approaches:[[6,.125,2],[6,.5,2]]});
 expect(result.noAlternate).toMatchObject({firstStillClaimed:true,secondClaimed:false,task:'return'});
 expect(result.firstStop).toEqual(['leaving','leaving']);
 expect(result.secondStop).toEqual(['leaving','seated']);
 expect(result.partnerOnFoot).toEqual({unit:'crewOut',road:'none'});
 expect(result.partnerMissing).toEqual({unit:'crewOut',road:'none'});
 expect(result.partnerAboard).toEqual({unit:'wander',road:'cruise'});
 expect(result.claimAfterRemoval).toBe(false);
 expect(result.driveAfterRemoval).toEqual({mission:'cruise',siren:false});
 expect(result.killed).toBe('killed');
 expect(result.claimAfterDriverDeath).toBe(false);
 expect(result.poseCalls).toEqual([{kind:'look',id:4,value:1},{kind:'heading',id:4,value:-Math.PI/2}]);
 expect(result.replacementInOldSlot).toBe(true);
 expect(result.replacementRevived).toBeNull();
 expect(result.driverTarget).toBe(8);
 expect(result.passengerTarget).toBe(10);
 expect(result.alternateTarget).toBe(13);
});
