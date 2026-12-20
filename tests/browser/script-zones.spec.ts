import {test,expect} from '@playwright/test';
import {endStoryMission} from './freeRoam';
/** CTheZones' info records are the script's. The browser read a copy out of the script's bytes before anything
 * ran them, which is a new game's profile and nothing later; it now reads the live table, so what the script
 * changes while it runs is what the population sees. */
test('the zone the fleet reads is the one the script is holding',async({page})=>{
 test.setTimeout(180000);
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await page.waitForFunction(()=>(window as any).__game?.state()?.player?.grounded===true,undefined,{timeout:60000});
 await expect.poll(async()=>await page.evaluate(()=>(window as any).__game.missionForProfiling()?.snapshot()?.started??false),{timeout:60000}).toBe(true);
 await endStoryMission(page);
 await expect.poll(async()=>await page.evaluate(()=>(window as any).__game.state().fleet?.zone?.zoneInfoIndex??-1),{timeout:30000}).toBeGreaterThanOrEqual(0);

 // At the start the live table and the one read ahead of time agree, which is what running the opening should
 // have produced; the run is only worth making if it lands on the same profile.
 const agreed=await page.evaluate(()=>{
  const game=(window as any).__game,mission=game.missionForProfiling(),zone=game.state().fleet.zone;
  const live=mission.scriptZoneInfo(zone.zoneInfoIndex);
  return {index:zone.zoneInfoIndex,popType:zone.populationType,livePopType:live.popType,
   gang:zone.gangStrength,liveGang:live.gangStrength,noCops:zone.noCops,liveNoCops:live.noCops};
 });
 expect(agreed.livePopType).toBe(agreed.popType);
 expect(agreed.liveGang).toEqual(agreed.gang);
 expect(agreed.liveNoCops).toBe(agreed.noCops);

 // And a change the script makes after it has started reaches the fleet, which the read-ahead copy could not do.
 const changed=await page.evaluate(async({index}:{index:number})=>{
  const game=(window as any).__game,mission=game.missionForProfiling();
  const info=mission.runtime.game.zones.at(index);
  const before=game.state().fleet.zone.dealerStrength;
  info.dealerStrength=200;info.noCops=!info.noCops;
  await new Promise(r=>setTimeout(r,800));
  const after=game.state().fleet.zone;
  info.dealerStrength=before;
  return {before,after:after.dealerStrength,noCops:after.noCops,expectedNoCops:info.noCops};
 },{index:agreed.index});
 expect(changed.after).toBe(200);
 expect(changed.noCops).toBe(changed.expectedNoCops);
 expect(errors).toEqual([]);
});

test('live turf changes replace both gang rosters, and Gang Land adds the first eight gangs',async({page})=>{
 test.setTimeout(120000);
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await endStoryMission(page);
 await page.evaluate(()=>(window as any).__game.missionForProfiling().runtime.world.setPedCoordinates(1,2494,-1678,-100));
 await page.waitForFunction(()=>{
  const g=(window as any).__game,s=g.state();
  return s.player.grounded&&!s.terrainHold&&Math.hypot(s.player.position.x-2494,s.player.position.z-1678)<2&&s.fleet?.zone&&g.pedestrians()?.gangRoster;
 });
 const setGang=(gang:number)=>page.evaluate(gang=>{
  const g=(window as any).__game,zone=g.state().fleet.zone;
  const zones=g.missionForProfiling().runtime.game.zones;
  for(let i=0;i<10;i++)zones.setGangStrength(zone.infoLabel,i,i===gang?100:0);
 },gang);
 const read=()=>page.evaluate(()=>{
  const g=(window as any).__game,crowd=g.pedestrians(),s=g.state(),p=s.player.position;
  return {mask:crowd.gangRoster.loaded,turf:crowd.gangTurf(p.x,p.z)?.gang,cheats:s.cheats.active,
   ballas:typeof g.fleet().gangCarModel(0),grove:typeof g.fleet().gangCarModel(1)};
 });
 await setGang(1);
 await expect.poll(read).toMatchObject({mask:2,turf:1,ballas:'undefined',grove:'number'});
 await setGang(0);
 await expect.poll(read).toMatchObject({mask:1,turf:0,ballas:'number',grove:'undefined'});
 await page.evaluate(()=>{
  const g=(window as any).__game,crowd=g.pedestrians(),p=g.state().player.position;
  g.missionForProfiling().runtime.game.population.onlyCreateRandomGangMembers=true;
  if(crowd.gangsNeeded(p.x,p.z)!==1)throw new Error('The script-only population flag must not add gang roster bits');
 });
 await page.keyboard.type('BIFBUZZ',{delay:30});
 await expect.poll(read).toMatchObject({mask:255,turf:0,cheats:expect.arrayContaining(['gangLand']),ballas:'number',grove:'number'});
 await page.keyboard.type('BIFBUZZ',{delay:30});
 await expect.poll(read).toMatchObject({mask:1,turf:0,ballas:'number',grove:'undefined'});
});

test('Gang Members Everywhere changes resident civilian models without holding territory demand',async({page})=>{
 test.setTimeout(120000);
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await endStoryMission(page);
 await page.evaluate(()=>(window as any).__game.missionForProfiling().runtime.world.setPedCoordinates(1,2494,-1678,-100));
 await page.waitForFunction(()=>{
  const g=(window as any).__game,s=g.state();
  return s.player.grounded&&!s.terrainHold&&Math.hypot(s.player.position.x-2494,s.player.position.z-1678)<2&&s.fleet?.zone&&g.pedestrians()?.gangRoster?.loaded;
 });
 const read=()=>page.evaluate(()=>{
  const g=(window as any).__game,c=g.pedestrians(),s=g.state();
  return {p:s.player.position,cheats:s.cheats.active,slots:[...c.roster.slots],civilianClock:c.roster.timer,
   gangClock:c.gangRoster.timer,mask:c.gangRoster.loaded,
   carGangs:g.fleet().snapshot().gangCars.map(([gang]:[number,number])=>gang)};
 });
 const themed=['ballas1','ballas2','ballas3','fam1','fam2','lsv1','lsv2','lsv3'];
 await page.evaluate(()=>{
  const g=(window as any).__game,zone=g.state().fleet.zone;
  g.missionForProfiling().runtime.game.zones.setPopulationRace(zone.infoLabel,0);
 });
 await page.waitForFunction(()=>(window as any).__game.pedestrians().pedZone()?.races===0);
 const canPublishBallas=()=>page.evaluate(()=>{
  const c=(window as any).__game.pedestrians();
  return c.canPublishZoneCivilian('ballas1',c.pedZone());
 });
 await page.keyboard.type('MROEMZH',{delay:30});
 await expect.poll(read).toMatchObject({cheats:expect.arrayContaining(['gangMembers']),slots:themed});
 expect(await canPublishBallas()).toBe(true);
 const start=await read();
 await page.keyboard.down('KeyW');
 try{
  await expect.poll(async()=>{
   const {p}=await read();return Math.hypot(p.x-start.p.x,p.z-start.p.z);
  }).toBeGreaterThan(1);
 }finally{await page.keyboard.up('KeyW');}
 await page.evaluate(()=>{
  const g=(window as any).__game,zone=g.state().fleet.zone;
  const zones=g.missionForProfiling().runtime.game.zones;
  for(let i=0;i<10;i++)zones.setGangStrength(zone.infoLabel,i,i===2?100:0);
 });
 await expect.poll(read).toMatchObject({mask:4,carGangs:[2],slots:themed,civilianClock:start.civilianClock,gangClock:start.gangClock});
 await page.keyboard.type('MROEMZH',{delay:30});
 await expect.poll(async()=>(await read()).cheats).not.toContain('gangMembers');
 expect(await canPublishBallas()).toBe(false);
 await expect.poll(async()=>(await read()).gangClock).not.toBe(start.gangClock);
});

test('Elvis Everywhere replaces civilian models and holds the roster until toggled off',async({page})=>{
 test.setTimeout(120000);
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await endStoryMission(page);
 await page.waitForFunction(()=>{
  const g=(window as any).__game,c=g.pedestrians();
  return g.sim.player.grounded&&c?.roster?.loaded.length>=4;
 });
 await page.keyboard.type('ASBHGRB',{delay:30});
 const read=()=>page.evaluate(()=>{
  const g=(window as any).__game,c=g.pedestrians();
  return {active:g.state().cheats.active,slots:[...c.roster.slots],clock:c.roster.timer,p:g.sim.player.position,
   visible:c.snapshot().people.some((p:any)=>p.visible&&/^v[hbi]myelv$/i.test(String(p.model)))};
 });
 const slots=['vhmyelv','vbmyelv','vimyelv',undefined,undefined,undefined,undefined,undefined];
 await expect.poll(read).toMatchObject({active:expect.arrayContaining(['elvis']),slots});
 const start=await read();
 await page.keyboard.down('KeyW');
 try{
  await expect.poll(async()=>{
   const {p}=await read();return Math.hypot(p.x-start.p.x,p.z-start.p.z);
  }).toBeGreaterThan(3);
 }finally{await page.keyboard.up('KeyW');}
 await expect.poll(read,{timeout:30000}).toMatchObject({slots,clock:start.clock,visible:true});
 await page.keyboard.type('ASBHGRB',{delay:30});
 await expect.poll(async()=>(await read()).active).not.toContain('elvis');
 await expect.poll(async()=>(await read()).clock).not.toBe(start.clock);
});

test('Beach Party and Countryside Invasion swap the models used for new pedestrians',async({page})=>{
 test.setTimeout(120000);
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await endStoryMission(page);
 await page.waitForFunction(()=>{
  const g=(window as any).__game,c=g.pedestrians();
  return g.sim.player.grounded&&c?.roster?.loaded.length>=4;
 });
 const read=()=>page.evaluate(()=>{
  const g=(window as any).__game,c=g.pedestrians();
  return {active:g.state().cheats.active,slots:[...c.roster.slots],clock:c.roster.timer,p:g.sim.player.position,
   people:c.snapshot().people as {id:number;model:string;visible:boolean}[]};
 });
 const beach=['bmybe','hmybe','wfybe','bfybe','hfybe'];
 const country=['cwfofr','cwfohb','cwfyfr1','cwfyhb','cwmofr','cwmohb1','cwmohb2','cwmyfr'];
 await page.keyboard.type('CIKGCGX',{delay:30});
 await expect.poll(read).toMatchObject({active:expect.arrayContaining(['beachParty']),slots:[...beach,undefined,undefined,undefined]});
 const start=await read();
 await page.keyboard.down('KeyW');
 try{
  await expect.poll(async()=>{
   const {p}=await read();return Math.hypot(p.x-start.p.x,p.z-start.p.z);
  }).toBeGreaterThan(3);
 }finally{await page.keyboard.up('KeyW');}
 await expect.poll(async()=>(await read()).people.some(p=>p.visible&&beach.includes(String(p.model).toLowerCase())),{timeout:30000}).toBe(true);
 await page.keyboard.type('FVTMNBZ',{delay:30});
 const next=await read();
 expect(next.active).toContain('countryTraffic');
 expect(next.active).not.toContain('beachParty');
 expect(next.slots).toEqual(country);
 // The M in the cheat also opens the game's map shortcut.
 const map=page.getByRole('region',{name:'San Andreas map',exact:true});
 await expect(map).toBeVisible();
 await page.keyboard.press('KeyM');
 await expect(map).toBeHidden();
 await page.keyboard.down('KeyS');
 try{
  await expect.poll(async()=>(await read()).people.some(p=>p.visible&&country.includes(String(p.model).toLowerCase())),{timeout:30000}).toBe(true);
 }finally{await page.keyboard.up('KeyS');}
 expect((await read()).clock).toBe(start.clock);
 await page.keyboard.type('CIKGCGX',{delay:30});
 await expect.poll(async()=>(await read()).active).not.toContain('countryTraffic');
 await expect.poll(read).toMatchObject({active:expect.arrayContaining(['beachParty']),slots:[...beach,undefined,undefined,undefined]});
 await page.keyboard.type('CIKGCGX',{delay:30});
 await expect.poll(async()=>(await read()).clock).not.toBe(start.clock);
});

test('Funhouse and Ninja write rosters on deactivation, and Love Conquers All writes on activation',async({page})=>{
 test.setTimeout(120000);
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await endStoryMission(page);
 await page.waitForFunction(()=>(window as any).__game.pedestrians()?.roster?.loaded.length>=4);
 const read=()=>page.evaluate(()=>{
  const g=(window as any).__game,c=g.pedestrians();
  return {active:g.state().cheats.active,slots:[...c.roster.slots],clock:c.roster.timer,p:g.sim.player.position,
   visible:c.snapshot().people.some((p:any)=>p.visible&&p.model==='bmypimp')};
 });
 await page.keyboard.type('ASBHGRB',{delay:30});
 const elvis=await read();
 await page.keyboard.type('PRIEBJ',{delay:30});
 await expect.poll(read).toMatchObject({active:expect.arrayContaining(['elvis','funhouse']),slots:elvis.slots,clock:elvis.clock});
 await page.keyboard.type('CIKGCGX',{delay:30});
 await expect.poll(read).toMatchObject({active:['elvis'],slots:['wmybell','wfyburg','wmoice',...Array(5).fill(undefined)]});
 await page.keyboard.type('AFPHULTL',{delay:30});
 await expect.poll(read).toMatchObject({active:expect.arrayContaining(['ninja']),slots:['wmybell','wfyburg','wmoice',...Array(5).fill(undefined)]});
 await page.keyboard.type('AFPHULTL',{delay:30});
 await expect.poll(read).toMatchObject({active:expect.arrayContaining(['blackTraffic']),slots:['triada','triadb','triboss',...Array(5).fill(undefined)]});
 expect((await read()).active).not.toContain('ninja');
 await page.keyboard.type('BEKKNQV',{delay:30});
 await expect.poll(read).toMatchObject({active:expect.arrayContaining(['loveConquersAll']),slots:['bmypimp','bfypro','hfypro','swfopro','sbfypro','vwfypro','vhfypro',undefined]});
 await page.keyboard.type('ASBHGRB',{delay:30});
 const start=await read();
 await page.keyboard.down('KeyW');
 try{
  await expect.poll(async()=>{
   const {p}=await read();return Math.hypot(p.x-start.p.x,p.z-start.p.z);
  }).toBeGreaterThan(3);
 }finally{await page.keyboard.up('KeyW');}
 await expect.poll(read,{timeout:30000}).toMatchObject({clock:elvis.clock,visible:true});
});

test('Village People holds the existing roster while active and writes its own roster on deactivation',async({page})=>{
 test.setTimeout(120000);
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await endStoryMission(page);
 await page.waitForFunction(()=>{
  const g=(window as any).__game,c=g.pedestrians();
  return g.sim.player.grounded&&c?.roster?.loaded.length>=4&&c.people.some((p:any)=>p.health>0&&!p.mission&&!p.officer);
 });
 const read=()=>page.evaluate(()=>{
  const g=(window as any).__game,c=g.pedestrians();
  return {active:g.state().cheats.active,slots:[...c.roster.slots],clock:c.roster.timer,p:g.sim.player.position,
   hostile:c.people.filter((p:any)=>p.health>0&&c.regardForPlayer(p)===4).map((p:any)=>p.id) as number[]};
 });
 await page.keyboard.type('ASBHGRB',{delay:30});
 await page.keyboard.type('FOOOXFT',{delay:30});
 const start=await read();
 expect(start.active).toContain('everyoneArmed');
 await page.keyboard.type('BGLUAWML',{delay:30});
 await expect.poll(read).toMatchObject({active:expect.arrayContaining(['villagePeople','bounty']),slots:start.slots});
 expect((await read()).active).not.toContain('everyoneArmed');
 await page.keyboard.press('KeyM');
 await expect(page.getByRole('region',{name:'San Andreas map',exact:true})).toBeHidden();
 await page.keyboard.type('ASBHGRB',{delay:30});
 await page.keyboard.down('KeyW');
 try{
  await expect.poll(async()=>{
   const {p}=await read();return Math.hypot(p.x-start.p.x,p.z-start.p.z);
  }).toBeGreaterThan(3);
 }finally{await page.keyboard.up('KeyW');}
 const active=await read();
 expect(active.slots).toEqual(start.slots);
 expect(active.clock).toBe(start.clock);
 expect(active.hostile.length).toBeGreaterThan(start.hostile.length);
 await page.keyboard.type('BGLUAWML',{delay:30});
 await expect.poll(read).toMatchObject({active:['everyoneArmed'],slots:['wmycon','cwmyfr','army','lapdm1','bikerb',undefined,undefined,undefined]});
 await page.keyboard.press('KeyM');
 await expect.poll(async()=>(await read()).clock).not.toBe(start.clock);
});

test('Fast Traffic changes new civilian vehicles without replacing existing drivers',async({page})=>{
 test.setTimeout(120000);
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await endStoryMission(page);
 await page.waitForFunction(()=>{
  const g=(window as any).__game;
  return g.sim.player.grounded&&g.fleet()?.currentZone&&g.traffic()?.drivers.some((d:any)=>!d.gone&&!d.car.disposed);
 });
 const sample=()=>page.evaluate(()=>{
  const g=(window as any).__game,fleet=g.fleet(),traffic=g.traffic();
  return {active:g.state().cheats.active,p:g.sim.player.position,fast:fleet.catalog.carGroups[31].models as number[],
   drivers:traffic.drivers.filter((d:any)=>!d.gone&&!d.car.disposed&&d.car.gang===undefined)
    .map((d:any)=>({id:d.car.car.body.handle,model:d.car.modelId})) as {id:number;model:number}[]};
 });
 const start=await sample();
 await page.keyboard.type('GUSNHDE',{delay:30});
 const enabled=await sample();
 expect(enabled.active).toContain('fastTraffic');
 expect(enabled.drivers.some(d=>start.drivers.some(previous=>previous.id===d.id))).toBe(true);
 await page.keyboard.down('KeyW');
 try{
  await expect.poll(async()=>{
   const {p}=await sample();return Math.hypot(p.x-start.p.x,p.z-start.p.z);
  }).toBeGreaterThan(3);
 }finally{await page.keyboard.up('KeyW');}
 await expect.poll(async()=>(await sample()).drivers.some(d=>enabled.fast.includes(d.model)&&!start.drivers.some(previous=>previous.id===d.id)),{timeout:30000}).toBe(true);
});

test('riot mode changes ambient population targets without changing the hard limits',async({page})=>{
 test.setTimeout(120000);
 await page.goto('/');
 await page.getByRole('button',{name:'Explore San Andreas',exact:true}).click({timeout:60000});
 await endStoryMission(page);
 await page.evaluate(()=>(window as any).__game.missionForProfiling().runtime.world.setPedCoordinates(1,2494,-1678,-100));
 await page.waitForFunction(()=>{
  const g=(window as any).__game,s=g.state();
  return s.player.grounded&&!s.terrainHold&&Math.hypot(s.player.position.x-2494,s.player.position.z-1678)<2&&g.fleet()?.pedTargets();
 });
 const sample=()=>page.evaluate(()=>{
  const g=(window as any).__game,fleet=g.fleet();
  const row=fleet.popRow(),original=fleet.popRow,zone=fleet.currentZone,random=Math.random,gangCar=fleet.gangCarModel;
  try{
   fleet.popRow=()=>({...row,maxPeds:40,dealers:100,gangs:100,cops:100,other:100});
   fleet.currentZone={...zone,populationType:7,livePopulationType:7,gangStrength:[0,100],dealerStrength:0,noCops:false};
   fleet.gangCarModel=(gang:number)=>gang===1?492:undefined;
   const targets=fleet.pedTargets(),limits=fleet.pedLimits();
   Math.random=()=>0.026;
   const patrol=fleet.patrolCarDue();
   Math.random=()=>0.4;
   const gangCarPicked=fleet.trafficPick().gang===1;
   fleet.popRow=()=>({...row,maxPeds:10,dealers:100});
   return {targets,limits,patrol,gangCarPicked,low:fleet.pedTargets().dealers};
  }finally{fleet.popRow=original;fleet.currentZone=zone;fleet.gangCarModel=gangCar;Math.random=random;}
 });
 const before=await sample();
 expect(before).toMatchObject({patrol:true,gangCarPicked:true,low:1});
 await page.keyboard.type('IOJUFZN',{delay:30});
 await page.waitForFunction(()=>(window as any).__game.state().cheats.active.includes('riot'));
 const start=await page.evaluate(()=>(window as any).__game.state().player.position);
 await page.keyboard.down('KeyW');
 try{
  await page.waitForFunction(start=>{
   const p=(window as any).__game.state().player.position;
   return Math.hypot(p.x-start.x,p.z-start.z)>1;
  },start);
 }finally{await page.keyboard.up('KeyW');}
 const during=await sample();
 expect(during).toMatchObject({patrol:false,gangCarPicked:false,limits:before.limits,low:before.low});
 for(const type of ['dealers','gangs','cops','other'])expect(during.targets[type]).toBeCloseTo(before.targets[type]/2,6);
});
