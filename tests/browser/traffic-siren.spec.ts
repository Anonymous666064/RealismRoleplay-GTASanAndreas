import {test,expect} from '@playwright/test';
import {endStoryMission} from './freeRoam';

test('CJ can toggle the ambulance siren when the native audio banks fail to load',async({page})=>{
 test.setTimeout(120000);
 await page.route('**/play/audio/banks.json',route=>route.fulfill({status:503}));
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await endStoryMission(page);
 await page.waitForFunction(()=>{
  const g=(window as any).__game,s=g?.state();
  return s?.player.grounded&&s.audio.failed>0&&s.audio.native===null&&!!g.traffic()?.sirens;
 },undefined,{timeout:30000});
 const ambulance=await page.evaluate(()=>{
  const g=(window as any).__game,m=g.missionForProfiling();
  return m.vehicles.create(416,{x:2482,y:-1666,z:-100},90);
 });
 await page.waitForFunction(handle=>(window as any).__game.missionForProfiling().vehicles.entity(handle)?.body.isEnabled(),ambulance);
 await page.evaluate(handle=>(window as any).__game.missionForProfiling().runtime.world.warpPedIntoCar(1,handle),ambulance);
 await page.evaluate(async()=>{
  const g=(window as any).__game,canvas=document.querySelector('canvas')!,start=g.gameTimeMs();
  const tap=(type:string)=>canvas.dispatchEvent(new KeyboardEvent(type,{code:'KeyH',key:'h',bubbles:true}));
  tap('keydown');
  await new Promise<void>(resolve=>{
   const release=()=>{if(g.gameTimeMs()-start>=40){tap('keyup');resolve();}else requestAnimationFrame(release);};
   requestAnimationFrame(release);
  });
 });
 await expect.poll(()=>page.evaluate(handle=>{
  const g=(window as any).__game,car=g.missionForProfiling().vehicles.entity(handle),p=car.body.translation();
  return {siren:car.siren,yieldingSignal:g.traffic().sirens().some((s:any)=>Math.hypot(s.position.x-p.x,s.position.z-p.z)<.1)};
 },ambulance)).toEqual({siren:true,yieldingSignal:true});
});

test('a car ahead of a sounding siren swerves and stops, then drives on',async({page})=>{
 test.setTimeout(120000);await page.goto('/models.html');const result=await page.evaluate(async()=>{
  const [{WorldTraffic},{WorldFleet},{Simulation},{loadWorldRoadMaterials},{THREE,RAPIER}]=await Promise.all(['/src/simulation/WorldTraffic.ts','/src/simulation/WorldFleet.ts','/src/simulation/Simulation.ts','/src/assets/worldRoadMaterials.ts','/tests/fixtures/native-render-dependencies.ts'].map(p=>import(p)));
  await RAPIER.init();const sim=new Simulation(),scene=new THREE.Scene(),base=new URL('/play/world/',location.href).href;
  sim.world.createCollider(RAPIER.ColliderDesc.cuboid(700,.5,700).setTranslation(2490,12,1680));sim.respawn={x:2495,y:12.55,z:1687};sim.resetPlayer();sim.world.step();
  const fleet=new WorldFleet(sim,scene,await loadWorldRoadMaterials(base),undefined,base),traffic=new WorldTraffic(sim,fleet,base);
  try{
   // The siren approaches a cruising driver, so keep this fixture on the through road.
   (traffic as any).parkingAvailability=()=>({available:false,approachSide:false});
   for(let i=0;i<300&&!traffic.snapshot().cars.length;i++){traffic.update(i*2100);await new Promise(r=>setTimeout(r,20));}
   if(!fleet.cars.size)throw new Error(JSON.stringify(traffic.snapshot()));
   const car=[...fleet.cars][0] as any;
   const tick=()=>{const at=car.car.body.translation();sim.player.position={x:at.x+10,y:at.y,z:at.z+10};traffic.beforeStep(1/60);for(const c of fleet.cars)c.beforeStep(1/60,{x:0,y:0},false);sim.world.step();for(const c of fleet.cars)c.afterStep();};
   // MakeWayForCarWithSiren only moves cars faster than √0.05 units per frame (11.2 m/s): cruise at 20 CarAI units.
   (traffic as any).drivers[0].cruiseSpeed=20;
   for(let i=0;i<300;i++)tick();
   const rolling=traffic.snapshot().cars[0].speed;
   // A siren 15 units behind, closing at 25 m/s along the car's heading.
   const sirenAt=()=>{const p=car.car.body.translation(),q=car.car.body.rotation(),heading=Math.atan2(2*(q.w*q.y+q.x*q.z),1-2*(q.x*q.x+q.y*q.y)),f={x:-Math.sin(heading),z:-Math.cos(heading)};
    return {position:{x:p.x-f.x*15,y:p.y,z:p.z-f.z*15},velocity:{x:f.x*25,y:0,z:f.z*25}};};
   const siren=sirenAt();traffic.sirens=()=>[siren];tick();traffic.sirens=()=>[];
   const yielding=traffic.snapshot().cars[0];
   for(let i=0;i<160;i++)tick();const swerved=traffic.snapshot().cars[0];
   for(let i=0;i<170;i++)tick();const held=traffic.snapshot().cars[0];
   for(let i=0;i<300;i++)tick();const resumed=traffic.snapshot().cars[0];
   return {rolling,yielding:yielding.temp,stopped:yielding.stopped,afterSwerve:swerved.temp,heldTemp:held.temp,heldSpeed:held.speed,resumedTemp:resumed.temp,resumedSpeed:resumed.speed};
  }finally{traffic.dispose();fleet.dispose();if(scene.children.length)throw new Error('Traffic views leaked');sim.dispose();}
 });

 expect(result.rolling).toBeGreaterThan(11.2);
 // TEMPACT_SWIRVELEFT_STOP for 2.5 s: swerve towards the kerb with no gas (and a 0.001 brake), then TEMPACT_WAIT
 // (brake 0.2) for 4 s, which brings it to a stop.
 expect(result.yielding).toBe('swerveStop');expect(result.stopped).toBe('siren');
 expect(result.afterSwerve).toBe('wait');expect(result.heldTemp).toBe('wait');
 expect(result.heldSpeed).toBeLessThan(result.rolling*.6);
 expect(result.resumedTemp).toBeNull();expect(result.resumedSpeed).toBeGreaterThan(result.heldSpeed);
});

test('a pursuit car that leaves the fleet stops contributing its siren before the next police update',async({page})=>{
 test.setTimeout(120000);
 const retiredBodyWarnings:string[]=[];
 page.on('console',message=>{if(message.text().startsWith('Removed Rapier body used'))retiredBodyWarnings.push(message.text());});
 await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:90000});
 await endStoryMission(page);
 await page.waitForFunction(()=>{const g=(window as any).__game;return !!g.traffic()?.sirens&&!!g.police()&&g.groundAt(2480,1668,40)>10;});
 const sample=await page.evaluate(async()=>{
  const g=(window as any).__game,police=g.police(),fleet=g.fleet(),traffic=g.traffic();
  const canSpawn=police.canSpawn;police.canSpawn=()=>true;
  const car=await police.spawnPatrol({x:2480,y:g.groundAt(2480,1668,40),z:1668},Math.PI/2)
   .finally(()=>{police.canSpawn=canSpawn;});
  const unit=police.units.find((u:any)=>u.car===car);
  if(!car||!unit)throw new Error('The pursuit car did not spawn');
  unit.siren=true;
  const before=traffic.sirens().length;
  fleet.removeTrafficCar(car);
  return {before,after:traffic.sirens().length,disposed:car.disposed,unitStillPresent:police.units.includes(unit)};
 });
 expect(sample).toMatchObject({after:sample.before-1,disposed:true,unitStillPresent:true});
 expect(retiredBodyWarnings).toEqual([]);
});
