import {test,expect} from '@playwright/test';
import {endStoryMission} from './freeRoam';
test('a foot pursuer is displaced by 3D proximity, not just map distance',async({page})=>{
 await page.goto('/models.html');
 const result=await page.evaluate(async()=>{
  const [{WorldPedestrians},{WantedSystem},{Simulation},{THREE,RAPIER}]=await Promise.all(['/src/simulation/WorldPedestrians.ts','/src/simulation/WantedSystem.ts','/src/simulation/Simulation.ts','/tests/fixtures/native-render-dependencies.ts'].map(p=>import(p)));
  await RAPIER.init();
  const sim=new Simulation(),law=new WantedSystem(),origin={x:2490,y:13,z:1680};
  sim.respawn=origin;sim.resetPlayer();
  const crowd=new WorldPedestrians(sim,new THREE.Scene(),new URL('/play/world/',location.href).href,()=>undefined,law);
  try{
   for(let i=0;i<200&&!crowd.catalog;i++)await new Promise(r=>setTimeout(r,20));
   if(!crowd.catalog)throw new Error('Population catalog did not load');
   await crowd.catalog.loadAround(origin.x,origin.z);
   const spawn=async(x:number,y:number)=>{
    const id=await crowd.spawnOfficer('lapd1',22,{x:origin.x+x,y:origin.y+y,z:origin.z},0);
     if(id===false)throw new Error('Officer did not spawn');
    return id;
   };
   const street=await spawn(6,0),above=await spawn(2,12);
   law.setLevel(1);
   const pursuit=()=>{
    crowd.beforeStep(1/60,[]);
    return Array.from(crowd.pursuers,(cop:any)=>cop.id);
   };
   const initial=pursuit(),closer=await spawn(3,0),after=pursuit();
   return {initial,after,street,above,closer};
  }finally{crowd.dispose();sim.dispose();}
 });
 expect(result.initial).toEqual([result.street]);
 expect(result.after).toEqual([result.closer]);
});

test('native police spawn, pursue, respect cover, fire, and bust a suspect who falls beside them',async({page})=>{
 test.setTimeout(120000);await page.goto('/models.html');const result=await page.evaluate(async()=>{
 const [{WorldPedestrians},{WantedSystem},{Simulation},{THREE,RAPIER}]=await Promise.all(['/src/simulation/WorldPedestrians.ts','/src/simulation/WantedSystem.ts','/src/simulation/Simulation.ts','/tests/fixtures/native-render-dependencies.ts'].map(p=>import(p)));
 await RAPIER.init();const sim=new Simulation(),scene=new THREE.Scene(),law=new WantedSystem();sim.world.createCollider(RAPIER.ColliderDesc.cuboid(200,.5,200).setTranslation(2490,12,1680));sim.respawn={x:2490,y:12.55,z:1680};sim.resetPlayer();sim.world.step();law.setLevel(2);
 const crowd=new WorldPedestrians(sim,scene,new URL('/play/world/',location.href).href,()=>undefined,law);let shots=0;crowd.onShot=()=>shots++;
 try{
 for(let i=0;i<200&&!crowd.snapshot().people.some((p:any)=>p.officer);i++){crowd.update(i*1600);await new Promise(r=>setTimeout(r,20));}const initial=crowd.snapshot();
 const tick=()=>{law.tick(1/60);crowd.beforeStep(1/60,[]);sim.world.step();crowd.afterStep();};
 const wall=sim.world.createCollider(RAPIER.ColliderDesc.cuboid(3,4,3).setTranslation(2490,15,1680));sim.world.step();for(let i=0;i<120;i++)tick();const coveredHealth=sim.player.health;sim.world.removeCollider(wall,true);sim.world.step();
 // Bystanders do not block a cop's line of sight (LineOfSightClearForAttack), so a round can meet another cop first.
 // CTaskSimpleGunControl's bursts come every DEFAULT_GUN_ATTACK_PERIOD (2000 ms) × 0.75 to 1.25 / (rate × 0.04).
 for(let i=0;i<2400&&sim.player.health>=100;i++)tick();const fired=shots,health=sim.player.health;
 // Standing still is not an arrest: only a suspect in a fall within 3 units of a cop.
 for(let i=0;i<120;i++)tick();const stillArrested=law.arrested;
 const cop=crowd.snapshot().people.find((p:any)=>p.officer&&p.health>0);const at={x:cop.position.x+1.5,y:cop.position.y,z:cop.position.z};
 // The cops' fire may have killed the suspect by now; a living one is needed for the bust.
 sim.player.health=100;sim.deathRemaining=0;sim.playerBody.setTranslation({x:at.x,y:at.y+.9,z:at.z},true);sim.player.position={...at};sim.knockdown=3;sim.knockdownGetUp=1;
 // The level may have eased while the cops took their time to land a round.
 const levelBefore=law.level;
 for(let i=0;i<30&&!law.arrested;i++)tick();
 return {initial,coveredHealth,fired,health,stillArrested,arrested:law.arrested,level:law.level,levelBefore,knockdown:sim.knockdown};
 }finally{crowd.dispose();sim.dispose();}
 });expect(result.initial.error).toBeNull();expect(result.initial.people.filter((p:any)=>p.officer)).toHaveLength(3);expect(result.coveredHealth).toBe(100);expect(result.fired).toBeGreaterThan(0);expect(result.health).toBeLessThan(100);expect(result.stillArrested).toBe(false);expect(result.arrested).toBe(true);
 // ArrestPlayer keeps the wanted level for the fee, and the suspect is held down.
 expect(result.levelBefore).toBeGreaterThan(0);expect(result.level).toBe(result.levelBefore);expect(result.knockdown).toBeGreaterThan(90);
});
test('at one star a cop hits an unarmed suspect with the three-stage nightstick combo',async({page})=>{
 test.setTimeout(120000);await page.goto('/models.html');const result=await page.evaluate(async()=>{
 const [{WorldPedestrians},{WantedSystem},{Simulation},{THREE,RAPIER}]=await Promise.all(['/src/simulation/WorldPedestrians.ts','/src/simulation/WantedSystem.ts','/src/simulation/Simulation.ts','/tests/fixtures/native-render-dependencies.ts'].map(p=>import(p)));
 await RAPIER.init();const sim=new Simulation(),scene=new THREE.Scene(),law=new WantedSystem();sim.world.createCollider(RAPIER.ColliderDesc.cuboid(200,.5,200).setTranslation(2490,12,1680));sim.respawn={x:2490,y:12.55,z:1680};sim.resetPlayer();sim.world.step();law.setLevel(1);
 const crowd=new WorldPedestrians(sim,scene,new URL('/play/world/',location.href).href,()=>undefined,law);
 crowd.meleeRandom=()=>.25;
 try{
 for(let i=0;i<200&&!crowd.snapshot().people.some((p:any)=>p.officer);i++){crowd.update(i*1600);await new Promise(r=>setTimeout(r,20));}
 const tick=()=>{law.tick(1/60);crowd.beforeStep(1/60,[]);sim.world.step();crowd.afterStep();};
 const hits:{weapon:number;fight?:{combo:string;move:number}}[]=[];
 for(let i=0;i<3600&&!hits.some(h=>h.fight?.move===2);i++){tick();hits.push(...sim.damageEvents.splice(0));}
 const weapons=crowd.snapshot().people.filter((p:any)=>p.officer).map((p:any)=>p.copWeapon);
 return {hits,weapons,health:sim.player.health,arrested:law.arrested};
 }finally{crowd.dispose();sim.dispose();}
 });
 expect(result.weapons).toContain('nightstick');
 // The game applies the reaction after consuming the damage event and resolving its direction.
 expect(result.hits.map(h=>[h.weapon,h.fight?.combo,h.fight?.move])).toEqual([
  [3,'BBALLBAT',0],[3,'BBALLBAT',1],[3,'BBALLBAT',2],
 ]);
 expect(result.health).toBeLessThan(100);
 // This isolated simulation does not consume hit animations or start the fall task.
 expect(result.arrested).toBe(false);
});
test('unwitnessed gunfire adds no CWanted chaos in the playable world, as FIRE_WEAPON only matters when police are near',async({page})=>{
 test.setTimeout(120000);const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));await page.goto('/');await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});const state=()=>page.evaluate(()=>(window as any).__game.state());await page.keyboard.press('Backquote');await page.locator('[data-weapon="22"]').click();await expect.poll(async()=>(await state()).weapons.ready).toBe(true);await expect.poll(async()=>(await state()).pedestrians.ready,{timeout:15000}).toBe(true);expect((await state()).pedestrians.people.filter((p:any)=>p.officer).length).toBe(0);await page.keyboard.press('ControlLeft');await expect.poll(async()=>(await state()).weapons.shots).toBeGreaterThan(0);await page.waitForTimeout(1500);expect((await state()).wanted.level).toBe(0);expect((await state()).wanted.chaos).toBe(0);await expect(page.locator('.wanted-status')).toBeHidden();await page.keyboard.press('Escape');const wanted=(await state()).wanted;await page.waitForTimeout(250);expect((await state()).wanted).toEqual(wanted);expect(errors).toEqual([]);
});
test('a player shot near a living scripted cop earns a star without hitting anyone',async({page})=>{
 test.setTimeout(120000);
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await endStoryMission(page);
 await page.waitForFunction(()=>(window as any).__game.pedestrians()?.snapshot().ready);
 const witness=await page.evaluate(async()=>{
  const g=(window as any).__game,crowd=g.pedestrians(),p=g.sim.player.position,h=g.sim.player.heading;
  const cop=await crowd.spawnScripted('lapd1',{x:p.x+6*Math.cos(h),y:p.y,z:p.z-6*Math.sin(h)},h,false,6);
  if(!cop)throw new Error('Scripted cop did not load');
  cop.frozen=true;
  return {id:cop.id,health:cop.health};
 });
 await page.keyboard.press('Backquote');
 await page.locator('[data-weapon="22"]').click();
 await page.keyboard.press('ControlLeft');
 await expect.poll(()=>page.evaluate(()=>(window as any).__game.state().wanted.level)).toBe(1);
 expect(await page.evaluate(id=>(window as any).__game.state().pedestrians.people.find((p:any)=>p.id===id)?.health,witness.id)).toBe(witness.health);
});
test('a scripted cop riding in a civilian car witnesses a shot fired above it',async({page})=>{
 test.setTimeout(120000);
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await endStoryMission(page);
 const witness=await page.evaluate(()=>{
  const g=(window as any).__game,m=g.missionForProfiling(),p=g.sim.player.position,h=g.sim.player.heading;
  const car=m.vehicles.create(400,{x:p.x+6*Math.cos(h),y:-p.z+6*Math.sin(h),z:p.y},0);
  return m.runtime.world.createCharInsideCar(car,6,'LAPD1','driver');
 });
 await page.waitForFunction(id=>!!(window as any).__game.missionForProfiling().peds.entity(id),witness,{timeout:45000});
 await page.evaluate(id=>{
  const m=(window as any).__game.missionForProfiling();
  m.runtime.world.freezeVehiclePosition(m.peds.rideOf(id).vehicle,true);
 },witness);
 const state=()=>page.evaluate(id=>{
  const g=(window as any).__game,m=g.missionForProfiling(),s=g.state(),p=g.sim.player.position,r=m.peds.entity(id),at=m.peds.positionOf(id);
  return {level:s.wanted.level,ready:s.weapons.ready,shots:s.weapons.shots,pedType:r?.pedType,health:m.peds.healthOf(id),pitch:s.camera.pitch,
   distance:Math.hypot(p.x-at.x,p.y-at.z,p.z+at.y)};
 },witness);
 expect(await state()).toMatchObject({pedType:'COP',distance:expect.any(Number)});
 expect((await state()).distance).toBeLessThan(14);
 await page.keyboard.press('Backquote');
 await page.locator('[data-weapon="22"]').click();
 await expect.poll(async()=>(await state()).ready).toBe(true);
 await page.mouse.move(700,600);
 await page.mouse.down({button:'right'});
 await page.mouse.move(700,100,{steps:10});
 await expect.poll(async()=>(await state()).pitch).toBeLessThan(-.5);
 const {shots,health}=await state();
 expect(health).toBe(100);
 await page.keyboard.press('ControlLeft');
 await expect.poll(async()=>(await state()).shots).toBeGreaterThan(shots);
 await expect.poll(async()=>(await state()).level).toBe(1);
 await page.mouse.up({button:'right'});
 expect(await page.evaluate(id=>(window as any).__game.missionForProfiling().peds.healthOf(id),witness)).toBe(100);
});
test('a scripted Police Maverick counts only once it has a pilot and only within 3D range',async({page})=>{
 test.setTimeout(120000);
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await endStoryMission(page);
 const handle=await page.evaluate(()=>{
  const g=(window as any).__game,m=g.missionForProfiling(),p=g.sim.player.position;
  return m.vehicles.create(497,{x:p.x+8,y:-p.z,z:p.y},0);
 });
 await page.waitForFunction(id=>!!(window as any).__game.missionForProfiling().vehicles.entity(id),handle,{timeout:45000});
 const witness=await page.evaluate(id=>{
  const g=(window as any).__game,m=g.missionForProfiling(),heli=m.vehicles.entity(id),p=g.sim.player.position;
  m.runtime.world.freezeVehiclePosition(id,true);
  heli.body.setTranslation({...p,y:p.y+6},true);
  const before=g.police().law.presence(6);
  const pilot=m.runtime.world.createCharInsideCar(id,4,'MALE01','driver');
  return {before,pilot};
 },handle);
 expect(witness.before).toBe(0);
 await page.waitForFunction(id=>!!(window as any).__game.missionForProfiling().peds.entity(id),witness.pilot,{timeout:45000});
 expect(await page.evaluate(()=>{
  const law=(window as any).__game.police().law;
  return [law.presence(6),law.presence(4)];
 })).toEqual([1,0]);
});
test('two stars do not decay without police witnesses in Los Santos',async({page})=>{
 test.setTimeout(150000);
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:90000});
 await endStoryMission(page);
 await page.waitForFunction(()=>{
  const g=(window as any).__game;return g.police()&&g.traffic()&&g.pedestrians()?.snapshot().ready;
 },undefined,{timeout:30000});
 const start=await page.evaluate(()=>{
  const g=(window as any).__game,crowd=g.pedestrians();
  g.police().canSpawn=()=>false;
  g.traffic().noSpawn=()=>true;
  crowd.limits=()=>({civilians:0,total:0});
  crowd.removeAllRandomPeds();
  g.setWantedLevel(2);
  return g.gameTimeMs();
 });
 let seen=0;
 await expect.poll(async()=>{
  const s=await page.evaluate(()=>{
   const g=(window as any).__game,p=g.sim.player.position,point={x:p.x,y:p.y+1,z:p.z};
   const game=g.missionForProfiling().runtime.game;
   return {time:g.gameTimeMs(),level:game.wanted.level,chaos:game.wanted.chaos,area:game.currentArea,region:g.weather().region,
    witnesses:g.pedestrians().policePresence(point,18)+g.police().presence(point,18)};
  });
  seen=Math.max(seen,s.witnesses);
  return {elapsed:s.time-start>=24000,level:s.level,chaos:s.chaos,area:s.area,region:s.region,witnesses:seen};
 },{intervals:[500],timeout:80000}).toEqual({elapsed:true,level:2,chaos:200,area:0,region:1,witnesses:0});
 await page.evaluate(()=>(window as any).__game.setWantedLevel(1));
 await expect.poll(()=>page.evaluate(()=>{
  const {wanted}=(window as any).__game.missionForProfiling().runtime.game;
  return {level:wanted.level,decayed:wanted.chaos<70};
 }),{timeout:5000}).toEqual({level:1,decayed:true});
});

for(const city of [
 {name:'San Fierro',x:-2000,z:-300,locked:0},
 {name:'Las Venturas',x:2080,z:-2392,locked:1},
])test(`entering locked ${city.name} gives four stars until the story unlocks it`,async({page})=>{
 test.setTimeout(180000);
 const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:90000});
 await endStoryMission(page);
 await page.waitForFunction(()=>{
  const g=(window as any).__game;return g.police()&&g.traffic()&&g.pedestrians()?.snapshot().ready;
 },undefined,{timeout:30000});
 const start=await page.evaluate(({x,z,locked})=>{
  const g=(window as any).__game,game=g.missionForProfiling().runtime.game;
  g.police().canSpawn=()=>false;
  g.traffic().noSpawn=()=>true;
  g.pedestrians().limits=()=>({civilians:0,total:0});
  g.pedestrians().removeAllRandomPeds();
  const before={newGameStat:game.stats.get(181),wanted:game.wanted.level};
  if(locked)game.stats.set(181,locked);
  g.placePlayer(x,120,z);
  return before;
 },city);
 expect(start).toEqual({newGameStat:0,wanted:0});
 await expect.poll(()=>page.evaluate(({x,z})=>{
  const s=(window as any).__game.state();
  const p=s.player.position;
  return {landed:s.player.grounded&&Math.hypot(p.x-x,p.z-z)<20&&p.y<100&&!s.terrainHold,wanted:s.wanted.level};
 },city),{timeout:60000}).toEqual({landed:true,wanted:4});
 const unlockedAt=await page.evaluate(locked=>{
  const g=(window as any).__game,game=g.missionForProfiling().runtime.game;
  game.stats.set(181,locked+1);g.setWantedLevel(0);
  return g.gameTimeMs();
 },city.locked);
 await expect.poll(()=>page.evaluate(({x,z,at})=>{
  const g=(window as any).__game,game=g.missionForProfiling().runtime.game;
  const p=g.sim.player.position;
  return {elapsed:g.gameTimeMs()-at>=2200,wanted:game.wanted.level,stillInCity:Math.hypot(p.x-x,p.z-z)<20};
 },{...city,at:unlockedAt}),{timeout:15000}).toEqual({elapsed:true,wanted:0,stillInCity:true});
 expect(errors).toEqual([]);
});
