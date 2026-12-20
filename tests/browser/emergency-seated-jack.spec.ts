import {test,expect,type Page} from '@playwright/test';
import {writeFileSync} from 'node:fs';
import {endStoryMission} from './freeRoam';

async function setup(page:Page,model:number,side:'left'|'right'){
 await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:90000});await endStoryMission(page);await page.waitForFunction(()=>{const g=(window as any).__game;return g?.state().player.grounded&&g.emergency()?.snapshot().ready&&g.pedestrians()?.snapshot().ready;},undefined,{timeout:60000});
 const goal=await page.evaluate(model=>{const g=(window as any).__game,p=g.sim.player.position;m(g).runtime.game.allowEmergencyServices=false;g.sim.playerCanBeDamaged=false;const goal={x:p.x+500,y:-p.z,z:p.y};m(g).adapterRef.createEmergencyServicesVehicle(model,goal.x,goal.y,goal.z);return goal;function m(g:any){return g.missionForProfiling();}},model);let asked=Date.now();
 await expect.poll(async()=>{const ready=await page.evaluate(model=>{const g=(window as any).__game,e=g.emergency(),u=[...e.units,...e.trucks].find((u:any)=>u.car.modelId===model);if(!u)return false;g.__emergencyJack=u;return true;},model);if(!ready&&Date.now()-asked>8000){asked=Date.now();await page.evaluate(({model,goal})=>(window as any).__game.missionForProfiling().adapterRef.createEmergencyServicesVehicle(model,goal.x,goal.y,goal.z),{model,goal});}return ready;},{timeout:90000,intervals:[500]}).toBe(true);
 await page.evaluate(async()=>{const g=(window as any).__game,car=g.__emergencyJack.car,m=g.missionForProfiling(),at={x:2480,y:g.groundAt(2480,1668,40)+.7,z:1668};g.placeFleetCar(`handle:${car.car.body.handle}`,at.x,at.y,at.z,Math.PI/2);m.runtime.world.freezeVehiclePosition(m.vehicles.handleFor(car,car.modelId),true);car.holdForEntry=true;await g.carEntry().clips.load(car.animGroup);g.__emergencyJackOldIds=g.pedestrians().people.map((p:any)=>p.id);g.__emergencyJackBodies=0;const old=g.emergency().onCrewDiesOut;g.emergency().onCrewDiesOut=(...args:any[])=>{if(args[0]===car)g.__emergencyJackBodies++;return old(...args);};});
 await page.waitForFunction(()=>{const g=(window as any).__game;return g.weapons().seatedPeds().filter((p:any)=>p.car===g.__emergencyJack.car&&p.head).length===2;},undefined,{timeout:45000});await page.locator('canvas.world').click({position:{x:400,y:300}});await page.evaluate(side=>{const g=(window as any).__game,car=g.__emergencyJack.car,p=car.car.body.translation(),h=car.heading(),k=side==='left'?1:-1;g.placePlayer(p.x+k*Math.cos(h)*2.6,p.y-.5,p.z-k*Math.sin(h)*2.6);},side);await page.waitForTimeout(1200);
 const occupant=await page.evaluate(()=>{
  const g=(window as any).__game,m=g.missionForProfiling(),car=g.__emergencyJack.car,world=m.runtime.world;
  const vehicle=m.vehicles.handleOf(car),before=g.sim.world.bodies.len(),driver=world.vehicleDriver(vehicle);
  return {driver,vehicle,again:world.vehicleDriver(vehicle),bodies:g.sim.world.bodies.len()-before};
 });
 expect(occupant.driver).toBeGreaterThan(1);
 expect(occupant).toMatchObject({again:occupant.driver,bodies:0});
 return occupant;
}
const stats=(page:Page)=>page.evaluate(()=>{const s=(window as any).__game.missionForProfiling().runtime.game.stats;return Object.fromEntries([120,121,176,68].map(id=>[id,s.get(id)]));});

test('a medic hit during door opening is dragged out as the same counted corpse without a later exit body',async({page})=>{
 test.setTimeout(240000);const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));const {driver,vehicle}=await setup(page,416,'left');const before=await stats(page);await page.keyboard.press('KeyF');await page.waitForFunction(()=>(window as any).__game.carEntry().phase==='open',undefined,{timeout:20000});
 const fatal=await page.evaluate(()=>{const g=(window as any).__game,u=g.__emergencyJack,target=g.weapons().seatedPeds().find((t:any)=>t.car===u.car&&t.seat===0);if(!target)throw Error('Medic driver already left');g.weapons().damageSeated(target,25,22,false,9,'remote');g.police().law.setLevel(0);return {at:u.driverDying.at,health:g.emergency().vitals(u,0).health};});expect(fatal.health).toBe(0);const counted=await stats(page);
 await page.waitForFunction(()=>{const g=(window as any).__game;return g.carEntry().phase==='pullout'&&g.__emergencyJack.car.driverOut;},undefined,{timeout:10000});const pulledAt=await page.evaluate(()=>(window as any).__game.emergency().seconds);expect(pulledAt-fatal.at).toBeLessThan(2);
 const during=await page.evaluate(({driver,vehicle})=>{const m=(window as any).__game.missionForProfiling();return {exists:m.peds.exists(driver),driver:m.runtime.world.vehicleDriver(vehicle)};},{driver,vehicle});
 expect(during).toEqual({exists:true,driver:-1});
 await page.waitForFunction(()=>{const g=(window as any).__game,u=g.__emergencyJack;return g.carEntry().phase==='seated'&&!g.carEntry().npcPoses().some((p:any)=>p.car===u.car)&&g.pedestrians().people.some((p:any)=>!g.__emergencyJackOldIds.includes(p.id)&&p.modelRef===u.model&&p.health===0);},undefined,{timeout:45000});
 const body=await page.evaluate(driver=>{const g=(window as any).__game,m=g.missionForProfiling(),ped=m.peds.entity(driver),peds=g.pedestrians().people.filter((p:any)=>!g.__emergencyJackOldIds.includes(p.id)&&p.modelRef===g.__emergencyJack.model);return {dead:peds.filter((p:any)=>p.health===0).map((p:any)=>({health:p.health,cash:p.cash??0,clip:p.fallClip??null})),handle:peds.includes(ped)?m.peds.handleOf(ped):null,extraBodies:g.__emergencyJackBodies};},driver);const after=await stats(page);writeFileSync('artifacts/emergency-medic-jack.json',JSON.stringify({before,counted,after,fatal,pulledAt,body,errors},null,2));expect(counted[120]-before[120]).toBe(1);expect(after).toEqual(counted);expect(body.extraBodies).toBe(0);expect(body.handle).toBe(driver);expect(body.dead).toHaveLength(1);expect(body.dead[0]).toMatchObject({health:0,cash:0});expect(errors).toEqual([]);
});

test('a counted fireman passenger stays dead when dragged out and his living driver retains wounds',async({page})=>{
 test.setTimeout(240000);const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));const {driver}=await setup(page,407,'right');const before=await stats(page);await page.evaluate(()=>{const g=(window as any).__game,w=g.weapons(),targets=w.seatedPeds().filter((p:any)=>p.car===g.__emergencyJack.car);for(const target of targets)w.damageSeated(target,25,22,false,target.seat===1?9:3,'remote');g.police().law.setLevel(0);});const counted=await stats(page);await page.keyboard.press('KeyF');
 await page.waitForFunction(()=>{const g=(window as any).__game,u=g.__emergencyJack;return g.carEntry().phase==='seated'&&!g.carEntry().npcPoses().some((p:any)=>p.car===u.car)&&g.pedestrians().people.filter((p:any)=>!g.__emergencyJackOldIds.includes(p.id)&&p.modelRef===u.model).length===2;},undefined,{timeout:45000});
 const bodies=await page.evaluate(()=>{const g=(window as any).__game;return g.pedestrians().people.filter((p:any)=>!g.__emergencyJackOldIds.includes(p.id)&&p.modelRef===g.__emergencyJack.model).map((p:any)=>({health:p.health,armour:p.armour,cash:p.cash??0,clip:p.fallClip??null}));});const after=await stats(page);writeFileSync('artifacts/emergency-fireman-jack.json',JSON.stringify({before,counted,after,bodies,errors},null,2));expect(counted[120]-before[120]).toBe(1);expect(after).toEqual(counted);expect(bodies.map((p:any)=>p.health).sort((a:number,b:number)=>a-b)).toEqual([0,80]);expect(bodies.find((p:any)=>p.health===0)).toMatchObject({cash:0});expect(errors).toEqual([]);
 const wound=await page.evaluate(driver=>{const m=(window as any).__game.missionForProfiling(),ped=m.peds.entity(driver);return {handle:ped?.actor?m.peds.handleOf(ped):null,health:m.peds.healthOf(driver)};},driver);
 expect(wound).toEqual({handle:driver,health:80});
});

test('the medic driver keeps his script reference while out of the ambulance and when boarding again',async({page})=>{
 test.setTimeout(120000);
 const {driver,vehicle}=await setup(page,416,'left');
 await page.evaluate(driver=>{
  const g=(window as any).__game,e=g.emergency(),u=g.__emergencyJack,m=g.missionForProfiling(),world=m.runtime.world;
  world.setPedHealth(driver,74);m.peds.setArmour(driver,18);
  const crewState=e.crowd.crewState;
  g.__medicCrewState=crewState;
  e.crowd.crewState=(id:number)=>{const state=crewState(id);return state&&id===u.medics[0].id?{...state,down:true}:state;};
  u.mission='crewOut';e.beginExit(u,u.medics[0]);
 },driver);
 const state=()=>page.evaluate(({driver,vehicle})=>{
  const g=(window as any).__game,m=g.missionForProfiling(),world=m.runtime.world,entity=m.peds.entity(driver);
  return {phase:g.__emergencyJack.medics[0].state,driver:world.vehicleDriver(vehicle),vehicle:world.pedVehicle(driver)??null,
   foot:!!entity?.actor,handle:m.peds.handleOf(entity),health:m.peds.healthOf(driver),armour:m.peds.armourOf(driver),model:m.peds.modelOf(driver)};
 },{driver,vehicle});
 const model=await page.evaluate(()=>(window as any).__game.__emergencyJack.model);
 await expect.poll(state,{timeout:15000}).toEqual({phase:'foot',driver:-1,vehicle:null,foot:true,handle:driver,health:74,armour:18,model});
 await page.evaluate(()=>{
  const g=(window as any).__game,e=g.emergency(),u=g.__emergencyJack,onDoorSound=e.onDoorSound;
  // Start this return with a closed door so the medic has to open it himself.
  u.car.openDoor(e.door(0),0);
  g.__medicReturnSounds=[];
  e.onDoorSound=(source:object,level:number,origin:{x:number;y:number;z:number})=>{
   if(u.medics[0].state==='entering'&&source===(u.scriptDriver??e.vitals(u,0)))g.__medicReturnSounds.push(level);
   onDoorSound?.(source,level,origin);
  };
  e.crowd.crewState=g.__medicCrewState;
 });
 await expect.poll(state,{timeout:20000}).toEqual({phase:'seated',driver,vehicle,foot:false,handle:driver,health:74,armour:18,model});
 expect(await page.evaluate(()=>(window as any).__game.__medicReturnSounds)).toEqual([60,120]);
 const removed=await page.evaluate(({driver,vehicle})=>{
  const g=(window as any).__game,m=g.missionForProfiling(),world=m.runtime.world,u=g.__emergencyJack;
  world.deletePed(driver);
  return {driver:world.vehicleDriver(vehicle),exists:m.peds.exists(driver),phase:u.medics[0].state,driving:!!u.car.autopilot,siren:u.car.siren};
 },{driver,vehicle});
 expect(removed).toEqual({driver:-1,exists:false,phase:'gone',driving:false,siren:false});
});
